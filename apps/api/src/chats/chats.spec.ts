import {
  chatPeopleSchema,
  chatsSchema,
  createdChatSchema,
  createdInvitationSchema,
  driverChatsSchema,
  driverWorkSchema,
  openedChatSchema,
  recordSchema,
  teamSchema,
} from '@armoosa/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

describe('groups and messages between colleagues', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<string, string>;
  let dan: Browser;
  let eva: Browser;
  let cleo: Browser;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function join(firstName: string, access: object): Promise<Browser> {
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
    const browser = await api.join(createdInvitationSchema.parse(response.body).token, firstName);
    return browser;
  }

  async function driver(firstName: string): Promise<Browser> {
    const response = await owner
      .post(path('records/drivers'))
      .send({ firstName, lastName: 'Driver', urgentButton: false, status: 'ACTIVE' })
      .expect(201);
    return join(firstName, { role: 'DRIVER', driverId: recordSchema.parse(response.body).id });
  }

  const chats = async (by = owner) =>
    chatsSchema.parse((await by.get(path('chats')).expect(200)).body);
  const driverChats = async (by: Browser) =>
    driverChatsSchema.parse((await by.get(path('driver/chats')).expect(200)).body);
  const open = async (by: Browser, rest: string) =>
    openedChatSchema.parse((await by.get(path(rest)).expect(200)).body);
  const write = (by: Browser, rest: string, text: string, requestId = randomUUID()) =>
    by.post(path(`${rest}/messages`)).send({ requestId, text });
  const create = async (name: string, ...people: string[]) => {
    const response = await owner
      .post(path('chats'))
      .send({ name, userIds: people.map((person) => ids[person]) })
      .expect(201);
    return createdChatSchema.parse(response.body).id;
  };
  const change = (id: string, name: string, people: string[], by = owner) =>
    by.put(path(`chats/${id}`)).send({ name, userIds: people.map((person) => ids[person]) });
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
    const company = await api.createCompany(`chats-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token, 'Olga');
    dan = await driver('Dan');
    eva = await driver('Eva');
    cleo = await join('Cleo', { role: 'EMPLOYEE', permissions: ['invoices:view'] });
    const people = chatPeopleSchema.parse((await cleo.get(path('chats/people'))).body);
    ids = Object.fromEntries(
      people.map(({ name, userId }): [string, string] => [name.split(' ')[0] ?? name, userId]),
    );
    expect(people.map(({ isDriver }) => isDriver)).toEqual([false, true, true, false]);
  });

  it('pins stay on top for everybody in the group, also for new people', async () => {
    const id = await create('Drivers', 'Dan');
    await write(dan, `driver/chats/${id}`, 'Always check the lift').expect(204);
    const { messages } = await open(owner, `chats/${id}`);
    const pins = (messageId = messages[1]?.id) => path(`chats/${id}/pins/${messageId}`);
    await owner.put(pins()).expect(204);
    await owner.put(pins()).expect(204);
    // The line that the group was created.
    await owner.put(pins(messages[0]?.id)).expect(404);
    await cleo.put(pins()).expect(404);
    await cleo.delete(pins()).expect(404);
    await dan.put(pins()).expect(403);
    expect(await chats()).toMatchObject([
      { unread: 1, last: { event: 'PINNED', isOwn: true, text: 'Always check the lift' } },
    ]);
    expect(await unreadInApp(dan)).toBe(0);

    await change(id, 'Drivers', ['Dan', 'Eva', 'Cleo']).expect(204);
    const pinned = [
      { text: 'Always check the lift', authorName: 'Dan Person', pinnedByName: 'Olga Person' },
    ];
    expect((await open(eva, `driver/chats/${id}`)).pins).toMatchObject(pinned);
    // Others in the group can take it off.
    expect((await open(cleo, `chats/${id}`)).pins).toMatchObject(pinned);
    await cleo.delete(pins()).expect(204);
    expect((await open(dan, `driver/chats/${id}`)).pins).toEqual([]);
  });

  it('a group reaches its people and nobody else', async () => {
    const id = await create(' Drivers ', 'Dan', 'Cleo');
    const requestId = randomUUID();
    await write(owner, `chats/${id}`, 'Heavy traffic on I-405', requestId).expect(204);
    // The answer was lost, so it is sent again.
    await write(owner, `chats/${id}`, 'Heavy traffic on I-405', requestId).expect(204);
    await write(dan, `driver/chats/${id}`, 'Thanks').expect(204);

    expect(await chats()).toMatchObject([
      {
        id,
        name: 'Drivers',
        others: [
          { name: 'Cleo Person', isDriver: false },
          { name: 'Dan Person', isDriver: true },
        ],
        unread: 1,
        last: { authorName: 'Dan Person', isOwn: false, event: null, text: 'Thanks' },
      },
    ]);
    expect(await chats(cleo)).toMatchObject([{ id, unread: 2 }]);
    expect(await unreadInApp(dan)).toBe(1);
    expect(await driverChats(dan)).toMatchObject({ officeUnread: 0, chats: [{ id, unread: 1 }] });
    expect(await driverChats(eva)).toEqual({ officeUnread: 0, trips: [], chats: [] });
    expect(await unreadInApp(eva)).toBe(0);
    await eva.get(path(`driver/chats/${id}`)).expect(404);
    await write(eva, `driver/chats/${id}`, 'Hello').expect(404);

    const { messages, reads } = await open(cleo, `chats/${id}`);
    expect(messages).toMatchObject([
      { event: 'CREATED', text: 'Drivers', authorName: 'Olga Person' },
      { event: null, text: 'Heavy traffic on I-405' },
      { text: 'Thanks' },
    ]);
    expect(reads.map(({ lastId }) => lastId)).toEqual([null, null]);
    const read = (by: Browser, rest: string, lastId: string | undefined) =>
      by.post(path(`${rest}/read`)).send({ lastId });
    await read(dan, `driver/chats/${id}`, messages[1]?.id).expect(204);
    expect(await unreadInApp(dan)).toBe(0);
    await read(cleo, `chats/${id}`, messages[2]?.id).expect(204);
    // An older page tells it later.
    await read(cleo, `chats/${id}`, messages[1]?.id).expect(204);
    expect((await chats(cleo))[0]?.unread).toBe(0);
    await read(cleo, `chats/${id}`, randomUUID()).expect(404);
    expect(new Set((await open(owner, `chats/${id}`)).reads)).toEqual(
      new Set([
        { name: 'Dan Person', lastId: messages[1]?.id },
        { name: 'Cleo Person', lastId: messages[2]?.id },
      ]),
    );
    expect(await open(owner, `chats/${id}?count=1`)).toMatchObject({
      hasMore: true,
      messages: [{ text: 'Thanks' }],
    });
  });

  it('people who join later do not see what was written before', async () => {
    const id = await create('Night', 'Dan');
    await write(owner, `chats/${id}`, 'Only for Dan').expect(204);
    await change(id, 'Nights', ['Eva', 'Cleo']).expect(204);
    await write(owner, `chats/${id}`, 'Welcome').expect(204);

    await dan.get(path(`driver/chats/${id}`)).expect(404);
    expect((await driverChats(dan)).chats).toEqual([]);
    const events = [
      { event: 'RENAMED', text: 'Nights' },
      { event: 'REMOVED', text: 'Dan Person' },
      { event: 'ADDED', text: 'Cleo Person, Eva Person' },
    ];
    const all = (await open(owner, `chats/${id}`)).messages;
    expect(all).toMatchObject([
      { event: 'CREATED' },
      { text: 'Only for Dan' },
      ...events,
      { text: 'Welcome' },
    ]);
    const seen = (await open(eva, `driver/chats/${id}`)).messages;
    expect(seen.map(({ text }) => text)).not.toContain('Only for Dan');
    expect(seen.at(-1)).toMatchObject({ text: 'Welcome' });
    expect((await driverChats(eva)).chats).toMatchObject([{ name: 'Nights', unread: 1 }]);
  });

  it('somebody from the office stays in a group with drivers', async () => {
    const id = await create('Drivers', 'Dan', 'Cleo');
    await cleo.post(path(`chats/${id}/leave`)).expect(204);
    expect(await chats(cleo)).toEqual([]);
    const refused = await owner.post(path(`chats/${id}/leave`)).expect(409);
    expect(refused.body).toMatchObject({ error: { code: 'group_needs_office' } });
    expect((await open(owner, `chats/${id}`)).messages.at(-1)).toMatchObject({ event: 'LEFT' });
    // The person who saves a group cannot lose it by mistake.
    await change(id, 'Drivers', ['Eva']).expect(204);
    expect((await chats())[0]?.others).toMatchObject([{ name: 'Eva Person' }]);
  });

  it('two colleagues have one chat, also after one of them was away', async () => {
    const start = async (by: Browser, person: string) =>
      createdChatSchema.parse(
        (await by.post(path('chats/pairs')).send({ userId: ids[person] }).expect(201)).body,
      ).id;
    const id = await start(owner, 'Cleo');
    expect(await start(cleo, 'Olga')).toBe(id);
    await write(cleo, `chats/${id}`, 'Can you check this invoice?').expect(204);
    expect(await chats()).toMatchObject([
      { name: null, others: [{ name: 'Cleo Person' }], unread: 1 },
    ]);
    await change(id, 'Group', ['Dan']).expect(404);
    await owner.post(path(`chats/${id}/leave`)).expect(404);
    for (const person of ['Dan', 'Olga']) {
      const answer = await owner.post(path('chats/pairs')).send({ userId: ids[person] });
      expect([400, 404]).toContain(answer.status);
    }

    const team = teamSchema.parse((await owner.get(path('team')).expect(200)).body);
    const member = team.members.find(({ firstName }) => firstName === 'Cleo');
    await owner.delete(path(`team/${member?.id}`)).expect(204);
    expect(await chats()).toMatchObject([{ id, others: [], last: { isOwn: false } }]);
  });

  it('follow the rights, and stay inside the company', async () => {
    const id = await create('Drivers', 'Dan', 'Cleo');
    await cleo
      .post(path('chats'))
      .send({ name: 'Mine', userIds: [ids['Dan']] })
      .expect(403);
    await change(id, 'Mine', ['Dan'], cleo).expect(403);
    await dan.get(path('chats')).expect(403);
    await dan.get(path('chats/people')).expect(403);
    await owner.get(path('driver/chats')).expect(403);
    await owner
      .post(path('chats'))
      .send({ name: ' ', userIds: [ids['Dan']] })
      .expect(400);
    await owner.post(path('chats')).send({ name: 'Empty', userIds: [] }).expect(400);

    const other = await api.createCompany(`chats-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    const theirs = (rest: string) => path(rest, other.companyId);
    await stranger.get(path(`chats/${id}`)).expect(404);
    await stranger.get(theirs(`chats/${id}`)).expect(404);
    await stranger
      .post(theirs('chats'))
      .send({ name: 'Spies', userIds: [ids['Dan']] })
      .expect(400);
    await stranger.post(theirs('chats/pairs')).send({ userId: ids['Cleo'] }).expect(404);
  });

  it('are encrypted in the database, and nobody can change a sent one', async () => {
    const id = await create('Drivers', 'Dan');
    await write(owner, `chats/${id}`, 'Mrs. Stone is at the back door').expect(204);
    const saved = await api.client.chatMessage.findMany({ where: { companyId } });
    expect(JSON.stringify(saved)).not.toContain('Stone');
    for (const command of [
      `UPDATE "chat_message" SET "text" = 'x'`,
      `DELETE FROM "chat_message"`,
      `DELETE FROM "chat"`,
    ]) {
      await expect(
        api.client.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL ROLE "armoosa_api"`;
          await tx.$executeRawUnsafe(command);
        }),
        command,
      ).rejects.toThrow(/denied/);
    }
    // Pins may be added to the row, but not even the owner of the database changes the text.
    await expect(api.client.$executeRaw`UPDATE "chat_message" SET "text" = 'x'`).rejects.toThrow(
      /chat_message/,
    );
  });
});
