import type {
  Conversation,
  ConversationQuery,
  DriverMessageInput,
  Message,
  MessageThread,
  OfficeMessageInput,
  ReadMessagesInput,
} from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Member } from '../auth/access.js';
import { conflict, notFound } from '../common/app-error.js';
import { decrypt, encrypt } from '../common/encryption.js';
import { personName } from '../trips/trip-data.js';
import { beginningOf, checkPins, toPin } from './pins.js';

/** One driver, one trip, or one driver on one trip. `tripId: null` leaves out all trips. */
export interface MessagesOf {
  readonly driverId?: string;
  readonly tripId: string | null;
}

/** People write about passengers here, so the text is encrypted like a note. */
const textPlace = (companyId: string) => `${companyId}:driver_message:text`;

interface LastRow {
  readonly driverId: string;
  readonly byDriver: boolean;
  readonly authorName: string;
  readonly event: string | null;
  readonly text: string;
  readonly createdAt: Date;
}

/** The newest message of each driver. The database reads only one for each. */
const lastMessages = (tx: Transaction, companyId: string) =>
  tx.$queryRaw<LastRow[]>`
    SELECT d.id AS "driverId", m.by_driver AS "byDriver", m.author_name AS "authorName",
      m.event, m.text, m.created_at AS "createdAt"
    FROM "driver" d
    CROSS JOIN LATERAL (
      SELECT * FROM "driver_message"
      WHERE company_id = d.company_id AND driver_id = d.id AND trip_id IS NULL
      ORDER BY id DESC
      LIMIT 1
    ) m
    WHERE d.company_id = ${companyId}::uuid`;

/** How many messages of the office this driver has not read. Also those about trips. */
export const unreadByDriver = (
  tx: Transaction,
  companyId: string,
  driverId: string,
  trips: { readonly tripId?: null } = {},
): Promise<number> =>
  tx.driverMessage.count({
    where: { companyId, driverId, byDriver: false, readAt: null, ...trips },
  });

export const toEvent = (event: string | null): Message['event'] =>
  event === 'PINNED' ? event : null;

export const decryptMessage = (companyId: string, text: string): string =>
  decrypt(text, textPlace(companyId));

/** The newest messages, the oldest of them first. */
export async function readMessages(
  tx: Transaction,
  companyId: string,
  of: MessagesOf,
  { count }: ConversationQuery,
) {
  const [rows, pinned] = await together(
    () =>
      tx.driverMessage.findMany({
        where: { companyId, ...of },
        orderBy: { id: 'desc' },
        take: count + 1,
      }),
    () =>
      tx.driverMessage.findMany({
        where: { companyId, ...of, pinnedAt: { not: null } },
        orderBy: { pinnedAt: 'desc' },
      }),
  );
  return {
    rows: rows.slice(0, count).reverse(),
    hasMore: rows.length > count,
    pins: pinned.map((row) => toPin(row, decryptMessage(companyId, row.text))),
  };
}

export const toMessage = (
  companyId: string,
  row: Awaited<ReturnType<typeof readMessages>>['rows'][number],
): Message => ({
  id: row.id,
  byDriver: row.byDriver,
  authorName: row.authorName,
  event: toEvent(row.event),
  text: decryptMessage(companyId, row.text),
  sentAt: row.createdAt.toISOString(),
  readAt: row.readAt?.toISOString() ?? null,
  readByName: row.readByName,
});

export async function saveMessages(
  tx: Transaction,
  { companyId, userId, actorName }: Member,
  to: readonly { readonly driverId: string; readonly tripId: string | null }[],
  byDriver: boolean,
  { requestId, text }: DriverMessageInput,
): Promise<void> {
  await tx.driverMessage.createMany({
    data: to.map((place) => ({
      ...place,
      companyId,
      byDriver,
      authorId: userId,
      authorName: actorName,
      text: encrypt(text, textPlace(companyId)),
      requestId,
    })),
    skipDuplicates: true,
  });
}

/** `byDriver`: whose messages were read, and not who reads them. */
export async function markRead(
  tx: Transaction,
  { companyId, actorName }: Member,
  of: MessagesOf,
  byDriver: boolean,
  { lastId }: ReadMessagesInput,
): Promise<void> {
  await tx.driverMessage.updateMany({
    where: { companyId, ...of, byDriver, readAt: null, id: { lte: lastId } },
    data: { readAt: new Date(), readByName: actorName },
  });
}

/** Messages between the office and one driver. The whole office shares them. */
@Injectable()
export class MessageService {
  threads({ companyId, run }: Member): Promise<MessageThread[]> {
    return run(async (tx) => {
      const [drivers, last, unread] = await together(
        () =>
          tx.driver.findMany({
            where: {
              companyId,
              OR: [
                { status: 'ACTIVE', membership: { isNot: null } },
                { messages: { some: { tripId: null } } },
              ],
            },
            include: { membership: { select: { id: true } } },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          }),
        () => lastMessages(tx, companyId),
        () =>
          tx.driverMessage.groupBy({
            by: ['driverId'],
            where: { companyId, tripId: null, byDriver: true, readAt: null },
            _count: true,
          }),
      );
      const lastOf = new Map(last.map((message) => [message.driverId, message]));
      const unreadOf = new Map(unread.map(({ driverId, _count }) => [driverId, _count]));
      return drivers
        .map((driver) => {
          const message = lastOf.get(driver.id);
          return {
            driverId: driver.id,
            driverName: personName(driver),
            phone: driver.phone,
            hasLogin: driver.membership !== null,
            unread: unreadOf.get(driver.id) ?? 0,
            last:
              message === undefined
                ? null
                : {
                    byDriver: message.byDriver,
                    authorName: message.authorName,
                    event: toEvent(message.event),
                    text: decryptMessage(companyId, message.text),
                    sentAt: message.createdAt.toISOString(),
                  },
          };
        })
        .sort((one, other) => (other.last?.sentAt ?? '').localeCompare(one.last?.sentAt ?? ''));
    });
  }

  conversation(
    { companyId, run }: Member,
    driverId: string,
    query: ConversationQuery,
  ): Promise<Conversation> {
    return run(async (tx) => {
      if ((await tx.driver.count({ where: { companyId, id: driverId } })) === 0) {
        throw notFound();
      }
      const { rows, hasMore, pins } = await readMessages(
        tx,
        companyId,
        { driverId, tripId: null },
        query,
      );
      return { messages: rows.map((row) => toMessage(companyId, row)), hasMore, pins };
    });
  }

  sendToDrivers(member: Member, { driverIds, requestId, text }: OfficeMessageInput): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const drivers = await tx.driver.findMany({
        where: { companyId, id: { in: driverIds } },
        select: { membership: { select: { id: true } } },
      });
      if (drivers.length < driverIds.length) {
        throw notFound();
      }
      if (drivers.some(({ membership }) => membership === null)) {
        throw conflict('driver_without_login', 'A driver has no login and cannot read messages');
      }
      const to = driverIds.map((driverId) => ({ driverId, tripId: null }));
      await saveMessages(tx, member, to, false, { requestId, text });
    });
  }

  sendToOffice(member: Member, driverId: string, input: DriverMessageInput): Promise<void> {
    return member.run((tx) => saveMessages(tx, member, [{ driverId, tripId: null }], true, input));
  }

  read(
    member: Member,
    driverId: string,
    byDriver: boolean,
    input: ReadMessagesInput,
  ): Promise<void> {
    return member.run((tx) => markRead(tx, member, { driverId, tripId: null }, byDriver, input));
  }

  /** Also a message about a trip. Both sides see it on top of their conversation. */
  pin(member: Member, id: string): Promise<void> {
    const { companyId, userId, actorName } = member;
    return member.run(async (tx) => {
      const message = await tx.driverMessage.findFirst({ where: { companyId, id, event: null } });
      if (message === null) {
        throw notFound();
      }
      const { driverId, tripId } = message;
      checkPins(
        await tx.driverMessage.count({
          where: { companyId, driverId, tripId, pinnedAt: { not: null } },
        }),
      );
      const now = new Date();
      const { count } = await tx.driverMessage.updateMany({
        where: { companyId, id, pinnedAt: null },
        data: { pinnedAt: now, pinnedByName: actorName },
      });
      // Somebody else was faster.
      if (count === 0) {
        return;
      }
      await tx.driverMessage.create({
        data: {
          companyId,
          driverId,
          tripId,
          byDriver: false,
          authorId: userId,
          authorName: actorName,
          event: 'PINNED',
          text: encrypt(beginningOf(decryptMessage(companyId, message.text)), textPlace(companyId)),
          requestId: randomUUID(),
          // Nobody has to read it, so it never counts as a new message.
          createdAt: now,
          readAt: now,
        },
      });
    });
  }

  async unpin({ companyId, run }: Member, id: string): Promise<void> {
    await run((tx) =>
      tx.driverMessage.updateMany({
        where: { companyId, id },
        data: { pinnedAt: null, pinnedByName: null },
      }),
    );
  }
}
