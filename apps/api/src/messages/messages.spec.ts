import {
  conversationSchema,
  createdInvitationSchema,
  driverWorkSchema,
  messageThreadsSchema,
  MOST_PINS,
  recordSchema,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

describe('messages between the office and drivers', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let dan: { readonly id: string; readonly phone: Browser };

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function join(access: object): Promise<Browser> {
    const response = await owner
      .post(path('team/invitations'))
      .send({
        email: `${randomUUID()}@example.com`,
        firstName: 'New',
        lastName: 'Person',
        permissions: [],
        ...access,
      })
      .expect(201);
    return api.join(createdInvitationSchema.parse(response.body).token);
  }

  async function addDriver(firstName: string): Promise<string> {
    const response = await owner
      .post(path('records/drivers'))
      .send({ firstName, lastName: 'Driver', urgentButton: false, status: 'ACTIVE' })
      .expect(201);
    return recordSchema.parse(response.body).id;
  }

  async function driver(firstName: string) {
    const id = await addDriver(firstName);
    return { id, phone: await join({ role: 'DRIVER', driverId: id }) };
  }

  const tell = (driverIds: string[], text: string, requestId = randomUUID(), by = owner) =>
    by.post(path('messages')).send({ driverIds, text, requestId });
  const answer = (by: Browser, text: string, requestId = randomUUID()) =>
    by.post(path('driver/messages')).send({ text, requestId });
  const threads = async (by = owner) =>
    messageThreadsSchema.parse((await by.get(path('messages')).expect(200)).body);
  const open = async (by: Browser, rest: string) =>
    conversationSchema.parse((await by.get(path(rest)).expect(200)).body);
  const unreadInApp = async (by: Browser) =>
    driverWorkSchema.parse((await by.get(path('driver/work')).expect(200)).body).unreadMessages;

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`messages-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    dan = await driver('Dan');
  });

  it('go both ways, and each side sees what the other one has read', async () => {
    const requestId = randomUUID();
    await tell([dan.id], ' Gate code is 1234 ', requestId).expect(204);
    // The answer was lost, so it is sent again.
    await tell([dan.id], 'Gate code is 1234', requestId).expect(204);
    expect(await unreadInApp(dan.phone)).toBe(1);
    expect(await threads()).toMatchObject([
      {
        driverId: dan.id,
        driverName: 'Dan Driver',
        hasLogin: true,
        unread: 0,
        last: { byDriver: false, text: 'Gate code is 1234' },
      },
    ]);

    const [first] = (await open(dan.phone, 'driver/messages')).messages;
    expect(first).toMatchObject({ byDriver: false, readAt: null });
    await dan.phone.post(path('driver/messages/read')).send({ lastId: first?.id }).expect(204);
    expect(await unreadInApp(dan.phone)).toBe(0);

    await answer(dan.phone, 'Thanks.\nI am there').expect(204);
    expect(await threads()).toMatchObject([{ unread: 1, last: { byDriver: true } }]);
    const { messages, hasMore } = await open(owner, `messages/${dan.id}`);
    expect(hasMore).toBe(false);
    expect(messages).toMatchObject([
      {
        text: 'Gate code is 1234',
        readByName: 'Test Person',
        readAt: expect.any(String) as string,
      },
      { text: 'Thanks.\nI am there', byDriver: true, authorName: 'Test Person', readAt: null },
    ]);

    // A message that came after opening the page stays unread.
    await answer(dan.phone, 'One more thing').expect(204);
    const read = (by: Browser, lastId = messages[1]?.id) =>
      by.post(path(`messages/${dan.id}/read`)).send({ lastId });
    await read(owner).expect(204);
    expect((await threads())[0]?.unread).toBe(1);

    const page = await open(owner, `messages/${dan.id}?count=1`);
    expect(page).toMatchObject({ hasMore: true, messages: [{ text: 'One more thing' }] });
  });

  it('can be pinned by the office, and both sides see it on top', async () => {
    await answer(dan.phone, 'The gate code is 1234.\nUse the side door').expect(204);
    await tell([dan.id], 'Thanks').expect(204);
    const [first] = (await open(owner, `messages/${dan.id}`)).messages;
    const pin = (by = owner) => by.put(path(`message-pins/${first?.id}`));
    await pin().expect(204);
    // Another click changes nothing.
    await pin().expect(204);

    const pinned = {
      id: first?.id,
      authorName: 'Test Person',
      text: 'The gate code is 1234.\nUse the side door',
      pinnedByName: 'Test Person',
    };
    const opened = await open(dan.phone, 'driver/messages');
    expect(opened.pins).toMatchObject([pinned]);
    expect(opened.messages).toMatchObject([
      { event: null },
      { text: 'Thanks', readAt: null },
      { event: 'PINNED', text: 'The gate code is 1234. Use the side door' },
    ]);
    // The line about it is not a new message.
    expect(await unreadInApp(dan.phone)).toBe(1);
    expect(await threads()).toMatchObject([{ unread: 1, last: { event: 'PINNED' } }]);

    // Only a written message can be pinned, and only by people who may write.
    await owner.put(path(`message-pins/${opened.messages[2]?.id}`)).expect(404);
    await pin(await join({ role: 'EMPLOYEE', permissions: ['dispatch:view'] })).expect(403);
    await pin(dan.phone).expect(403);
    const other = await api.createCompany(`messages-pins-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.put(path(`message-pins/${first?.id}`, other.companyId)).expect(404);
    await stranger.delete(path(`message-pins/${first?.id}`, other.companyId)).expect(204);
    expect((await open(owner, `messages/${dan.id}`)).pins).toHaveLength(1);

    await owner.delete(path(`message-pins/${first?.id}`)).expect(204);
    expect((await open(dan.phone, 'driver/messages')).pins).toEqual([]);
  });

  it('have room for twenty pins', async () => {
    for (let number = 0; number <= MOST_PINS; number += 1) {
      await tell([dan.id], `Rule ${number}`).expect(204);
    }
    const { messages } = await open(owner, `messages/${dan.id}`);
    const pin = (index: number) => owner.put(path(`message-pins/${messages[index]?.id}`));
    for (let index = 0; index < MOST_PINS; index += 1) {
      await pin(index).expect(204);
    }
    const refused = await pin(MOST_PINS).expect(409);
    expect(refused.body).toMatchObject({ error: { code: 'too_many_pins' } });
    expect((await open(owner, `messages/${dan.id}`)).pins[0]?.text).toBe(`Rule ${MOST_PINS - 1}`);
  });

  it('are encrypted in the database, and nobody can change a sent one', async () => {
    await tell([dan.id], 'Mrs. Stone is at the back door').expect(204);
    const saved = await api.client.driverMessage.findFirstOrThrow({ where: { companyId } });
    expect(saved.text).not.toContain('Stone');
    await expect(
      api.client.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL ROLE "armoosa_api"`;
        await tx.$executeRaw`UPDATE "driver_message" SET "text" = 'x'`;
      }),
    ).rejects.toThrow(/denied/);
  });

  it('can be sent to many drivers, and each sees only the own ones', async () => {
    const eva = await driver('Eva');
    const noLogin = await addDriver('Ned');
    await tell([dan.id, eva.id], 'Snow today, drive slowly').expect(204);
    await answer(eva.phone, 'Ok').expect(204);
    expect((await open(dan.phone, 'driver/messages')).messages).toHaveLength(1);
    expect((await open(eva.phone, 'driver/messages')).messages).toHaveLength(2);
    // The driver with the newest message is the first one.
    expect((await threads()).map(({ driverName }) => driverName)).toEqual([
      'Eva Driver',
      'Dan Driver',
    ]);

    const refused = await tell([dan.id, noLogin], 'Hello').expect(409);
    expect(refused.body).toMatchObject({ error: { code: 'driver_without_login' } });
    expect((await open(dan.phone, 'driver/messages')).messages).toHaveLength(1);
    await tell([dan.id, dan.id], 'Hello').expect(400);
    await tell([dan.id], '  ').expect(400);
    await tell([randomUUID()], 'Hello').expect(404);
  });

  it('follow the rights, and stay inside the company', async () => {
    const employee = (permissions: Permission[]) => join({ role: 'EMPLOYEE', permissions });
    const viewer = await employee(['dispatch:view']);
    const biller = await employee(['invoices:view']);
    await answer(dan.phone, 'Flat tire').expect(204);
    const { messages } = await open(viewer, `messages/${dan.id}`);
    await tell([dan.id], 'Hello', randomUUID(), viewer).expect(403);
    await viewer
      .post(path(`messages/${dan.id}/read`))
      .send({ lastId: messages[0]?.id })
      .expect(403);
    await biller.get(path('messages')).expect(403);
    await dan.phone.get(path('messages')).expect(403);
    await owner.get(path('driver/messages')).expect(403);

    const other = await api.createCompany(`messages-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.get(path(`messages/${dan.id}`, other.companyId)).expect(404);
    await stranger
      .post(path('messages', other.companyId))
      .send({ driverIds: [dan.id], text: 'Hello', requestId: randomUUID() })
      .expect(404);
  });
});
