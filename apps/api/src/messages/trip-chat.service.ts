import type {
  ConversationQuery,
  DriverMessageInput,
  DriverTripChat,
  OpenedTripChat,
  ReadMessagesInput,
  TripChat,
  TripMessageInput,
} from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import type { Member } from '../auth/access.js';
import { conflict, notFound } from '../common/app-error.js';
import { personName } from '../trips/trip-data.js';
import {
  decryptMessage,
  markRead,
  readMessages,
  saveMessages,
  toEvent,
  toMessage,
} from './message.service.js';

/** After that a chat leaves the list. It still opens from its trip. */
const DAYS_IN_LIST = 14;

const DRIVER = { include: { membership: { select: { id: true } } } } as const;
const WITH_DRIVER = { driver: DRIVER, run: { include: { driver: DRIVER } } } as const;

interface ChatRow {
  readonly tripId: string;
  readonly number: number;
  readonly authorName: string;
  readonly event: string | null;
  readonly text: string;
  readonly createdAt: Date;
  readonly unread: number;
}

/**
 * The newest message of each trip. With a driver only the messages of that driver, and as unread
 * the ones of the office.
 */
export const tripChats = (tx: Transaction, companyId: string, driverId: string | null) =>
  tx.$queryRaw<ChatRow[]>`
    SELECT m.trip_id AS "tripId", t.number, m.author_name AS "authorName", m.event, m.text,
      m.created_at AS "createdAt", m.unread
    FROM (
      SELECT DISTINCT ON (trip_id) *,
        (COUNT(*) FILTER (WHERE by_driver = ${driverId === null} AND read_at IS NULL)
          OVER (PARTITION BY trip_id))::int AS unread
      FROM "driver_message"
      WHERE company_id = ${companyId}::uuid AND trip_id IS NOT NULL
        AND (${driverId}::uuid IS NULL OR driver_id = ${driverId}::uuid)
      ORDER BY trip_id, id DESC
    ) m
    JOIN "trip" t ON t.company_id = m.company_id AND t.id = m.trip_id
    WHERE m.unread > 0 OR m.created_at >= now() - make_interval(days => ${DAYS_IN_LIST}::int)
    ORDER BY m.id DESC`;

/** Messages between the office and the driver of one trip. The whole office shares them. */
@Injectable()
export class TripChatService {
  list({ companyId, run }: Member): Promise<TripChat[]> {
    return run(async (tx) => {
      const rows = await tripChats(tx, companyId, null);
      const trips = await tx.trip.findMany({
        where: { companyId, id: { in: rows.map(({ tripId }) => tripId) } },
        include: WITH_DRIVER,
      });
      const driverOf = new Map(trips.map((trip) => [trip.id, trip.driver ?? trip.run?.driver]));
      return rows.map(({ tripId, number, authorName, event, text, createdAt, unread }) => {
        const driver = driverOf.get(tripId);
        return {
          tripId,
          number,
          driverName: driver == null ? null : personName(driver),
          unread,
          last: {
            authorName,
            event: toEvent(event),
            text: decryptMessage(companyId, text),
            sentAt: createdAt.toISOString(),
          },
        };
      });
    });
  }

  open(
    { companyId, run }: Member,
    tripId: string,
    query: ConversationQuery,
  ): Promise<OpenedTripChat> {
    return run(async (tx) => {
      const { number, driver } = await this.find(tx, companyId, tripId);
      const { rows, hasMore, pins } = await readMessages(tx, companyId, { tripId }, query);
      const drivers = await tx.driver.findMany({
        where: { companyId, id: { in: [...new Set(rows.map(({ driverId }) => driverId))] } },
      });
      const nameOf = new Map(drivers.map((one) => [one.id, personName(one)]));
      return {
        number,
        driver:
          driver === null
            ? null
            : {
                id: driver.id,
                name: personName(driver),
                phone: driver.phone,
                hasLogin: driver.membership !== null,
              },
        messages: rows.map((row) => ({
          ...toMessage(companyId, row),
          driverId: row.driverId,
          driverName: nameOf.get(row.driverId) ?? '',
        })),
        hasMore,
        pins,
      };
    });
  }

  write(member: Member, tripId: string, { driverId, ...input }: TripMessageInput): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { driver } = await this.find(tx, companyId, tripId);
      if (driver?.id !== driverId) {
        throw conflict('trip_driver_changed', 'The trip has another driver now');
      }
      if (driver.membership === null) {
        throw conflict('driver_without_login', 'A driver has no login and cannot read messages');
      }
      await saveMessages(tx, member, [{ driverId, tripId }], false, input);
    });
  }

  read(member: Member, tripId: string, input: ReadMessagesInput): Promise<void> {
    return member.run((tx) => markRead(tx, member, { tripId }, true, input));
  }

  openForDriver(
    { companyId, run }: Member,
    driverId: string,
    tripId: string,
    query: ConversationQuery,
  ): Promise<DriverTripChat> {
    return run(async (tx) => {
      const { driver } = await this.find(tx, companyId, tripId);
      const { rows, hasMore, pins } = await readMessages(
        tx,
        companyId,
        { driverId, tripId },
        query,
      );
      const mayWrite = driver?.id === driverId;
      // A driver learns nothing about a trip of somebody else.
      if (!mayWrite && rows.length === 0) {
        throw notFound();
      }
      return { messages: rows.map((row) => toMessage(companyId, row)), hasMore, pins, mayWrite };
    });
  }

  writeForDriver(
    member: Member,
    driverId: string,
    tripId: string,
    input: DriverMessageInput,
  ): Promise<void> {
    return member.run(async (tx) => {
      const { driver } = await this.find(tx, member.companyId, tripId);
      if (driver?.id !== driverId) {
        throw notFound();
      }
      await saveMessages(tx, member, [{ driverId, tripId }], true, input);
    });
  }

  readForDriver(
    member: Member,
    driverId: string,
    tripId: string,
    input: ReadMessagesInput,
  ): Promise<void> {
    return member.run((tx) => markRead(tx, member, { driverId, tripId }, false, input));
  }

  /** A finished trip keeps who did it. Before that it is the driver of its run. */
  private async find(tx: Transaction, companyId: string, id: string) {
    const trip = await tx.trip.findUnique({
      where: { companyId_id: { companyId, id } },
      include: WITH_DRIVER,
    });
    if (trip === null) {
      throw notFound();
    }
    return { number: trip.number, driver: trip.driver ?? trip.run?.driver ?? null };
  }
}
