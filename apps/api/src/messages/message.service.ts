import type {
  Conversation,
  ConversationQuery,
  DriverMessageInput,
  MessageThread,
  OfficeMessageInput,
  ReadMessagesInput,
} from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import type { Member } from '../auth/access.js';
import { conflict, notFound } from '../common/app-error.js';
import { decrypt, encrypt } from '../common/encryption.js';
import { personName } from '../trips/trip-data.js';

/** People write about passengers here, so the text is encrypted like a note. */
const textPlace = (companyId: string) => `${companyId}:driver_message:text`;

interface LastRow {
  readonly driverId: string;
  readonly byDriver: boolean;
  readonly text: string;
  readonly createdAt: Date;
}

/** The newest message of each driver. The database reads only one for each. */
const lastMessages = (tx: Transaction, companyId: string) =>
  tx.$queryRaw<LastRow[]>`
    SELECT d.id AS "driverId", m.by_driver AS "byDriver", m.text, m.created_at AS "createdAt"
    FROM "driver" d
    CROSS JOIN LATERAL (
      SELECT * FROM "driver_message"
      WHERE company_id = d.company_id AND driver_id = d.id
      ORDER BY id DESC
      LIMIT 1
    ) m
    WHERE d.company_id = ${companyId}::uuid`;

/** How many messages of the office this driver has not read. */
export const unreadByDriver = (
  tx: Transaction,
  companyId: string,
  driverId: string,
): Promise<number> =>
  tx.driverMessage.count({ where: { companyId, driverId, byDriver: false, readAt: null } });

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
              OR: [{ status: 'ACTIVE', membership: { isNot: null } }, { messages: { some: {} } }],
            },
            include: { membership: { select: { id: true } } },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
          }),
        () => lastMessages(tx, companyId),
        () =>
          tx.driverMessage.groupBy({
            by: ['driverId'],
            where: { companyId, byDriver: true, readAt: null },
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
                    text: decrypt(message.text, textPlace(companyId)),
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
    { count }: ConversationQuery,
  ): Promise<Conversation> {
    return run(async (tx) => {
      await this.checkDriver(tx, companyId, driverId);
      const rows = await tx.driverMessage.findMany({
        where: { companyId, driverId },
        orderBy: { id: 'desc' },
        take: count + 1,
      });
      return {
        messages: rows
          .slice(0, count)
          .reverse()
          .map((row) => ({
            id: row.id,
            byDriver: row.byDriver,
            authorName: row.authorName,
            text: decrypt(row.text, textPlace(companyId)),
            sentAt: row.createdAt.toISOString(),
            readAt: row.readAt?.toISOString() ?? null,
            readByName: row.readByName,
          })),
        hasMore: rows.length > count,
      };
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
      await this.save(tx, member, driverIds, false, { requestId, text });
    });
  }

  sendToOffice(member: Member, driverId: string, input: DriverMessageInput): Promise<void> {
    return member.run((tx) => this.save(tx, member, [driverId], true, input));
  }

  /** `byDriver`: whose messages were read, and not who reads them. */
  async read(
    { companyId, actorName, run }: Member,
    driverId: string,
    byDriver: boolean,
    { lastId }: ReadMessagesInput,
  ): Promise<void> {
    await run((tx) =>
      tx.driverMessage.updateMany({
        where: { companyId, driverId, byDriver, readAt: null, id: { lte: lastId } },
        data: { readAt: new Date(), readByName: actorName },
      }),
    );
  }

  private async save(
    tx: Transaction,
    { companyId, userId, actorName }: Member,
    driverIds: readonly string[],
    byDriver: boolean,
    { requestId, text }: DriverMessageInput,
  ): Promise<void> {
    await tx.driverMessage.createMany({
      data: driverIds.map((driverId) => ({
        companyId,
        driverId,
        byDriver,
        authorId: userId,
        authorName: actorName,
        text: encrypt(text, textPlace(companyId)),
        requestId,
      })),
      skipDuplicates: true,
    });
  }

  private async checkDriver(tx: Transaction, companyId: string, id: string): Promise<void> {
    if ((await tx.driver.count({ where: { companyId, id } })) === 0) {
      throw notFound();
    }
  }
}
