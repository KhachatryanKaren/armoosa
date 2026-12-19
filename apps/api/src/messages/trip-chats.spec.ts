import {
  createdInvitationSchema,
  driverChatsSchema,
  driverTripChatSchema,
  driverWorkSchema,
  messageThreadsSchema,
  openedTripChatSchema,
  recordSchema,
  tripChatsSchema,
  tripSchema,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = new Date().toISOString().slice(0, 10);

interface Driver {
  readonly id: string;
  readonly runId: string;
  readonly phone: Browser;
}

describe('the chat of a trip', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let dan: Driver;
  let eva: Driver;
  let tripId: string;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;
  const codeOf = (response: { body: unknown }) =>
    (response.body as { error: { code: string } }).error.code;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  async function join(access: object, firstName = 'New'): Promise<Browser> {
    const response = await owner
      .post(path('team/invitations'))
      .send({
        email: `${randomUUID()}@example.com`,
        firstName,
        lastName: 'Person',
        permissions: [],
        ...access,
      })
      .expect(201);
    return api.join(createdInvitationSchema.parse(response.body).token, firstName);
  }

  const employee = (permissions: Permission[]) => join({ role: 'EMPLOYEE', permissions });

  const addDriver = (firstName: string) =>
    add('drivers', { firstName, lastName: 'Driver', urgentButton: false, status: 'ACTIVE' });

  const addRun = (driverId: string | null) =>
    add('runs', {
      name: `Run ${randomUUID()}`,
      serviceDate: DAY,
      startTime: '00:00',
      endTime: '23:59',
      driverId,
      vehicleId: null,
      attendants: 0,
      status: 'PLANNED',
    });

  async function driver(firstName: string): Promise<Driver> {
    const id = await addDriver(firstName);
    const phone = await join({ role: 'DRIVER', driverId: id }, firstName);
    return { id, phone, runId: await addRun(id) };
  }

  const giveTo = (runId: string | null) =>
    owner
      .put(path(`trips/${tripId}/run`))
      .send({ runId })
      .expect(200);

  const tell = (text: string, change: object = {}, by = owner) =>
    by
      .post(path(`trip-chats/${tripId}`))
      .send({ requestId: randomUUID(), driverId: dan.id, text, ...change });
  const answer = (by: Driver, text: string) =>
    by.phone.post(path(`driver/trip-chats/${tripId}`)).send({ requestId: randomUUID(), text });
  const list = async () =>
    tripChatsSchema.parse((await owner.get(path('trip-chats')).expect(200)).body);
  const open = async (by = owner) =>
    openedTripChatSchema.parse((await by.get(path(`trip-chats/${tripId}`)).expect(200)).body);
  const openAs = async (by: Driver) =>
    driverTripChatSchema.parse(
      (await by.phone.get(path(`driver/trip-chats/${tripId}`)).expect(200)).body,
    );
  const chatsOf = async (by: Driver) =>
    driverChatsSchema.parse((await by.phone.get(path('driver/chats')).expect(200)).body);
  const unreadInApp = async (by: Driver) =>
    driverWorkSchema.parse((await by.phone.get(path('driver/work')).expect(200)).body)
      .unreadMessages;

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`trip-chats-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    const levelOfServiceId = await add('levelsOfService', {
      name: 'Ambulatory',
      positionType: 'AMBULATORY',
      capacityUnits: 1,
      requiresLift: false,
      isAmbulance: false,
      requiresAttendant: false,
      sortOrder: 0,
      status: 'ACTIVE',
    });
    const memberId = await add('members', {
      firstName: 'Rose',
      lastName: 'Stone',
      sex: 'UNKNOWN',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    const response = await owner.post(path('trips')).send({
      memberId,
      serviceDate: DAY,
      willCall: false,
      pickupTime: '09:00',
      pickupAddress: '1 Main St, Glendale',
      dropoffAddress: '2 Oak Ave, Burbank',
      stops: [],
      levelOfServiceId,
      escorts: 0,
      careAttendants: 0,
      returnTrip: 'NONE',
    });
    tripId = z.array(tripSchema).parse(response.body)[0]?.id ?? expect.fail('no trip');
    dan = await driver('Dan');
    eva = await driver('Eva');
    await giveTo(dan.runId);
  });

  it('goes both ways, apart from the other messages of the driver', async () => {
    expect(await open()).toMatchObject({
      number: 1,
      driver: { id: dan.id, name: 'Dan Driver', hasLogin: true },
      messages: [],
    });
    expect(await list()).toEqual([]);

    const requestId = randomUUID();
    await tell('She waits at the back door', { requestId }).expect(204);
    await tell('She waits at the back door', { requestId }).expect(204);
    expect(await unreadInApp(dan)).toBe(1);
    expect(await chatsOf(dan)).toMatchObject({
      officeUnread: 0,
      trips: [{ tripId, number: 1, unread: 1 }],
    });
    const { messages, mayWrite } = await openAs(dan);
    expect(mayWrite).toBe(true);
    expect(messages).toMatchObject([{ byDriver: false, text: 'She waits at the back door' }]);
    await dan.phone
      .post(path(`driver/trip-chats/${tripId}/read`))
      .send({ lastId: messages[0]?.id })
      .expect(204);
    expect(await unreadInApp(dan)).toBe(0);

    await answer(dan, 'I see her').expect(204);
    expect(await list()).toMatchObject([
      {
        tripId,
        number: 1,
        driverName: 'Dan Driver',
        unread: 1,
        last: { authorName: 'Dan Person', text: 'I see her' },
      },
    ]);
    const opened = (await open()).messages;
    expect(opened).toMatchObject([
      { byDriver: false, readByName: 'Dan Person', driverName: 'Dan Driver' },
      { byDriver: true, readAt: null },
    ]);
    await owner
      .post(path(`trip-chats/${tripId}/read`))
      .send({ lastId: opened[1]?.id })
      .expect(204);
    expect((await list())[0]?.unread).toBe(0);

    // Nothing of it is among the messages that are not about a trip.
    const threads = messageThreadsSchema.parse((await owner.get(path('messages'))).body);
    expect(threads).toMatchObject([
      { unread: 0, last: null },
      { unread: 0, last: null },
    ]);
  });

  it('shows a new driver nothing of the one before', async () => {
    await tell('Call me, Dan').expect(204);
    await answer(dan, 'My back hurts').expect(204);
    const pinnedId = (await open()).messages[0]?.id;
    await eva.phone.get(path(`driver/trip-chats/${tripId}`)).expect(404);
    await answer(eva, 'Hello').expect(404);

    await giveTo(eva.runId);
    // The page of the office still showed the old driver.
    expect(codeOf(await tell('Gate code 1234').expect(409))).toBe('trip_driver_changed');
    await tell('Gate code 1234', { driverId: eva.id }).expect(204);
    await owner.put(path(`message-pins/${pinnedId}`)).expect(204);
    expect(await openAs(eva)).toMatchObject({ messages: [{ text: 'Gate code 1234' }], pins: [] });
    expect((await open()).pins).toMatchObject([{ text: 'Call me, Dan' }]);

    // The driver before still reads the own messages, but writes no more.
    expect(await openAs(dan)).toMatchObject({
      mayWrite: false,
      messages: [{ text: 'Call me, Dan' }, { text: 'My back hurts' }, { event: 'PINNED' }],
      pins: [{ text: 'Call me, Dan' }],
    });
    await answer(dan, 'Who has it now?').expect(404);
    // The office sees everything.
    expect((await open()).messages.map(({ driverName }) => driverName)).toEqual([
      'Dan Driver',
      'Dan Driver',
      'Eva Driver',
      'Dan Driver',
    ]);

    await giveTo(null);
    expect((await open()).driver).toBeNull();
    await tell('Hello').expect(409);
  });

  it('needs a driver who can read it', async () => {
    const ned = await addDriver('Ned');
    await giveTo(await addRun(ned));
    expect((await open()).driver).toMatchObject({ name: 'Ned Driver', hasLogin: false });
    expect(codeOf(await tell('Hello', { driverId: ned }).expect(409))).toBe('driver_without_login');
  });

  it('leaves the list after two weeks, but never with something unread', async () => {
    await tell('Thanks').expect(204);
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
    await api.client.driverMessage.updateMany({ where: { tripId }, data: { createdAt: old } });
    expect(await list()).toEqual([]);
    expect((await chatsOf(dan)).trips).toHaveLength(1);
    expect((await open()).messages).toHaveLength(1);
  });

  it('follows the rights, and stays inside the company', async () => {
    await answer(dan, 'Flat tire').expect(204);
    const viewer = await employee(['dispatch:view']);
    const biller = await employee(['invoices:view']);
    const { messages } = await open(viewer);
    await tell('Hello', {}, viewer).expect(403);
    await viewer
      .post(path(`trip-chats/${tripId}/read`))
      .send({ lastId: messages[0]?.id })
      .expect(403);
    await biller.get(path('trip-chats')).expect(403);
    await biller.get(path(`trip-chats/${tripId}`)).expect(403);
    await dan.phone.get(path(`trip-chats/${tripId}`)).expect(403);
    await owner.get(path(`driver/trip-chats/${tripId}`)).expect(403);

    const other = await api.createCompany(`trip-chats-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.get(path(`trip-chats/${tripId}`, other.companyId)).expect(404);
    await stranger
      .post(path(`trip-chats/${tripId}`, other.companyId))
      .send({ requestId: randomUUID(), driverId: dan.id, text: 'Hello' })
      .expect(404);
    expect((await list())[0]?.unread).toBe(1);
  });
});
