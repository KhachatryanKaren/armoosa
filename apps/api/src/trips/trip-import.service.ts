import {
  checkedTripSchema,
  fieldProblems,
  recordDefinition,
  type ListedTrip,
  type TripImportInput,
  type TripImportResult,
  type TripInput,
} from '@armoosa/contracts';
import { isReferenceViolation, type Prisma, type Transaction } from '@armoosa/database';
import {
  AUTHORIZED_STATUSES,
  can,
  isCancelled,
  passengerFinder,
  PLANNED_STATUSES,
  toLocal,
  type TripStatus,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { invalid } from '../common/app-error.js';
import { toAudit, toItem, toRow } from '../records/convert.js';
import { createMany } from '../records/storage.js';
import { saveNewTrips, type NewTrip } from './new-trips.js';
import { hideNotes, personName, toTripData, toTripValues, type CompanyRules } from './trip-data.js';

type Problems = Readonly<Record<string, string>>;
type SavedTrip = Pick<
  Prisma.TripGetPayload<object>,
  | 'id'
  | 'status'
  | 'serviceDate'
  | 'memberId'
  | 'payerTripNumber'
  | 'pickupAt'
  | 'appointmentAt'
  | 'pickupAddress'
  | 'dropoffAddress'
  | 'payerMiles'
>;

interface Person {
  readonly id: string;
  /** `null` for a new passenger. */
  readonly saved: { readonly name: string; readonly levelOfServiceId: string | null } | null;
  readonly isSure: boolean;
}
interface GoodTrip {
  readonly row: number;
  readonly listed: ListedTrip;
  readonly person: Person;
  readonly levelOfServiceId: string;
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const plain = (text: unknown) =>
  typeof text === 'string'
    ? text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
    : '';
const isPlanned = (status: TripStatus) => PLANNED_STATUSES.some((planned) => planned === status);

function grouped<T>(items: readonly T[], keyOf: (item: T) => string): ReadonlyMap<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  }
  return groups;
}

/** Adds the trips of a list from a broker, together with the passengers that are not here yet. */
@Injectable()
export class TripImportService {
  constructor(private readonly audit: AuditService) {}

  /** Checks every row. Saves them only together, and only when no row has a problem. */
  async run(member: Member, { payerId, rows, save }: TripImportInput): Promise<TripImportResult> {
    const { companyId } = member;
    try {
      return await member.run(async (tx) => {
        const rules = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
        const payer = await tx.payer.findFirst({ where: { id: payerId, companyId } });
        if (payer === null) {
          throw invalid({ payerId: 'unknown_reference' });
        }
        if (save) {
          // The same list sent by two people at once: the second one finds the trips of the first.
          await tx.$queryRaw`SELECT id FROM "payer" WHERE id = ${payerId}::uuid FOR UPDATE`;
        }
        const { good, problems } = await this.check(tx, member, payerId, rows, rules);
        const asked = new Set<string>();
        const people = good.filter(({ person }) => {
          const isFirst = !person.isSure && !asked.has(person.id);
          asked.add(person.id);
          return isFirst;
        });
        const passengers = people.map(({ row, person }) => ({
          row,
          savedAs: person.saved?.name ?? null,
        }));
        if (!save || problems.length > 0) {
          return { saved: 0, problems, passengers };
        }
        await this.addPassengers(
          tx,
          member,
          payerId,
          people.filter(({ person }) => person.saved === null),
        );
        const authorizationOf = await this.authorizations(tx, companyId, payer, good);
        await this.addTrips(tx, member, rules, good, (trip) => ({
          payerId,
          authorizationId: authorizationOf(trip),
        }));
        return { saved: good.length, problems, passengers };
      });
    } catch (error) {
      if (isReferenceViolation(error)) {
        throw invalid({ levelOfServiceId: 'unknown_reference' });
      }
      throw error;
    }
  }

  private async check(
    tx: Transaction,
    member: Member,
    payerId: string,
    rows: TripImportInput['rows'],
    rules: CompanyRules,
  ): Promise<{ good: GoodTrip[]; problems: TripImportResult['problems'] }> {
    const { companyId } = member;
    const personOf = await this.people(tx, companyId);
    const today = toLocal(new Date(), rules.timezone).day;

    const read = rows.map((values) => {
      const result = checkedTripSchema.safeParse(values);
      return result.success
        ? { values, listed: result.data, person: personOf(result.data), problems: {} }
        : {
            values,
            listed: null,
            person: null,
            problems: fieldProblems(result.error.issues),
          };
    });
    const compare = await this.savedTrips(tx, companyId, payerId, read, rules);

    const good: GoodTrip[] = [];
    const problems: TripImportResult['problems'] = [];
    const seen = new Set<string>();
    read.forEach(({ values, listed, person, problems: wrong }, row) => {
      const refuse = (fields: Problems) => problems.push({ row, fields });
      const found = compare(values, listed, typeof person === 'object' ? (person?.id ?? '') : '');
      // A cancelled row often has no times, and nobody needs them.
      if (values.isCancelled === true) {
        refuse({
          isCancelled:
            found !== null && isPlanned(found.trip.status)
              ? 'cancelled_at_payer'
              : 'cancelled_in_list',
        });
        return;
      }
      if (listed === null || person === null) {
        refuse(wrong);
        return;
      }
      if (found !== null) {
        refuse(found.problems);
        return;
      }
      if (listed.serviceDate < today) {
        refuse({ serviceDate: 'past_date' });
        return;
      }
      if (typeof person === 'string') {
        refuse(
          person === 'SEVERAL'
            ? { lastName: 'several_passengers' }
            : { memberNumber: 'other_passenger' },
        );
        return;
      }
      if (person.saved === null && !can(member, 'members:edit')) {
        refuse({ lastName: 'new_passenger' });
        return;
      }
      const levelOfServiceId = listed.levelOfServiceId ?? person.saved?.levelOfServiceId ?? null;
      if (levelOfServiceId === null) {
        refuse({ levelOfServiceId: 'missing' });
        return;
      }
      const key = JSON.stringify([
        person.id,
        listed.serviceDate,
        plain(listed.payerTripNumber) || (listed.willCall ? '' : listed.pickupTime),
        plain(listed.pickupAddress),
      ]);
      if (seen.has(key)) {
        refuse({
          [listed.payerTripNumber === null ? 'pickupTime' : 'payerTripNumber']: 'twice_in_table',
        });
        return;
      }
      seen.add(key);
      good.push({ row, listed, person, levelOfServiceId });
    });
    return { good, problems };
  }

  /** The passenger of a row. A new one is the same person in all later rows. */
  private async people(tx: Transaction, companyId: string) {
    const members = await tx.member.findMany({
      where: { companyId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        memberNumber: true,
        birthDate: true,
        phone: true,
        mobile: true,
        levelOfServiceId: true,
      },
    });
    const saved = new Map(members.map((row) => [row.id, row]));
    const finder = passengerFinder(
      members.map(({ birthDate, phone, mobile, ...person }) => ({
        ...person,
        birthDate: birthDate && dayOf(birthDate),
        phones: [phone, mobile].filter((number) => number !== null),
      })),
    );
    return (listed: ListedTrip): Person | 'SEVERAL' | 'OTHER_PERSON' => {
      const match = finder.find(listed);
      if (match === 'NEW') {
        const id = randomUUID();
        finder.add({ ...listed, id, phones: listed.phone === null ? [] : [listed.phone] });
        return { id, saved: null, isSure: false };
      }
      if (typeof match === 'string') {
        return match;
      }
      const row = saved.get(match.id);
      return {
        ...match,
        saved: row ? { name: personName(row), levelOfServiceId: row.levelOfServiceId } : null,
      };
    };
  }

  /** Finds the saved trip of a row, and tells what the list says differently. */
  private async savedTrips(
    tx: Transaction,
    companyId: string,
    payerId: string,
    rows: readonly {
      readonly values: Readonly<Record<string, unknown>>;
      readonly listed: ListedTrip | null;
      readonly person: Person | string | null;
    }[],
    { timezone }: CompanyRules,
  ) {
    const numbers = [
      ...new Set(
        rows.flatMap(({ values: { payerTripNumber } }) =>
          typeof payerTripNumber === 'string' && payerTripNumber.trim() !== ''
            ? [payerTripNumber.trim()]
            : [],
        ),
      ),
    ];
    const people = rows.flatMap(({ person }) =>
      person !== null && typeof person === 'object' && person.saved !== null ? [person.id] : [],
    );
    const days = [...new Set(rows.flatMap(({ listed }) => listed?.serviceDate ?? []))];
    const trips: SavedTrip[] = await tx.trip.findMany({
      where: {
        companyId,
        OR: [
          { payerId, payerTripNumber: { in: numbers } },
          {
            memberId: { in: [...new Set(people)] },
            serviceDate: { in: days.map((day) => new Date(day)) },
          },
        ],
      },
    });
    const byNumber = grouped(trips, ({ payerTripNumber }) => payerTripNumber ?? '');
    const byPerson = grouped(
      trips,
      ({ memberId, serviceDate }) => `${memberId} ${dayOf(serviceDate)}`,
    );
    const timeOf = (moment: Date | null) => moment && toLocal(moment, timezone).time;

    return (
      values: Readonly<Record<string, unknown>>,
      listed: ListedTrip | null,
      personId: string,
    ): { trip: SavedTrip; problems: Problems } | null => {
      const from = plain(values.pickupAddress);
      const number =
        typeof values.payerTripNumber === 'string' ? values.payerTripNumber.trim() : '';
      const numbered = number === '' ? [] : (byNumber.get(number) ?? []);
      // Some payers use one number for both ways, so the way back is not the same trip.
      const trip =
        numbered.find(({ pickupAddress }) => plain(pickupAddress) === from) ??
        numbered.find(({ dropoffAddress }) => from === '' || plain(dropoffAddress) !== from);
      if (trip !== undefined) {
        const differs: Record<string, string> = {};
        if (listed !== null && isPlanned(trip.status)) {
          const compare = (field: keyof ListedTrip, saved: string | null, isSame?: boolean) => {
            if (!(isSame ?? saved === listed[field])) {
              differs[field] = 'changed_at_payer';
            }
          };
          compare('serviceDate', dayOf(trip.serviceDate));
          compare(
            'pickupTime',
            timeOf(trip.pickupAt),
            // The office plans a time as soon as the passenger calls.
            listed.willCall ? true : undefined,
          );
          compare('appointmentTime', timeOf(trip.appointmentAt));
          // Earlier lists of the same payer can be without miles.
          const isUnknown = trip.payerMiles === null || listed.payerMiles === null;
          compare(
            'payerMiles',
            null,
            isUnknown || Number(trip.payerMiles) === Number(listed.payerMiles),
          );
          compare('pickupAddress', null, plain(trip.pickupAddress) === from);
          compare(
            'dropoffAddress',
            null,
            plain(trip.dropoffAddress) === plain(listed.dropoffAddress),
          );
        }
        return {
          trip,
          problems:
            Object.keys(differs).length > 0 ? differs : { payerTripNumber: 'already_saved' },
        };
      }
      if (listed === null) {
        return null;
      }
      // The same trip added by hand, or a list without numbers.
      const same = byPerson
        .get(`${personId} ${listed.serviceDate}`)
        ?.find(
          ({ status, payerTripNumber, pickupAddress, pickupAt }) =>
            !isCancelled(status) &&
            (payerTripNumber === null || number === '') &&
            plain(pickupAddress) === from &&
            timeOf(pickupAt) === (listed.willCall ? null : listed.pickupTime),
        );
      return same === undefined ? null : { trip: same, problems: { pickupTime: 'already_saved' } };
    };
  }

  private async addPassengers(
    tx: Transaction,
    member: Member,
    payerId: string,
    trips: readonly GoodTrip[],
  ): Promise<void> {
    if (trips.length === 0) {
      return;
    }
    const { companyId } = member;
    const { input: schema } = recordDefinition('members');
    const saved = await createMany(
      tx,
      'members',
      trips.map(({ listed, person, levelOfServiceId }) => ({
        ...toRow(
          companyId,
          'members',
          schema.parse({
            firstName: listed.firstName,
            middleName: listed.middleName,
            lastName: listed.lastName,
            memberNumber: listed.memberNumber,
            birthDate: listed.birthDate,
            phone: listed.phone,
            sex: 'UNKNOWN',
            requiresAttendant: false,
            escorts: 0,
            careAttendants: 0,
            levelOfServiceId,
            payerId,
            status: 'ACTIVE',
          }),
        ),
        id: person.id,
        companyId,
      })),
    );
    await this.audit.recordMany(
      tx,
      member,
      saved.map((row) => ({
        action: 'CREATE',
        entityType: 'member',
        entityId: row.id,
        after: toAudit('members', toItem(companyId, 'members', row, { withSecrets: true })),
      })),
    );
  }

  /** The only valid authorization of a passenger, when the payer wants one. */
  private async authorizations(
    tx: Transaction,
    companyId: string,
    payer: { readonly id: string; readonly requiresAuthorization: boolean },
    trips: readonly GoodTrip[],
  ): Promise<(trip: GoodTrip) => string | null> {
    if (!payer.requiresAuthorization) {
      return () => null;
    }
    const rows = await tx.authorization.findMany({
      where: {
        companyId,
        payerId: payer.id,
        memberId: { in: [...new Set(trips.map(({ person }) => person.id))] },
      },
      include: {
        _count: {
          select: { trips: { where: { companyId, status: { in: [...AUTHORIZED_STATUSES] } } } },
        },
      },
    });
    const left = new Map(
      rows.map(({ id, tripsAuthorized, _count }) => [
        id,
        tripsAuthorized === null ? Infinity : tripsAuthorized - _count.trips,
      ]),
    );
    return ({ person, listed: { serviceDate } }) => {
      const [valid, ...others] = rows.filter(
        ({ id, memberId, validFrom, validTo }) =>
          memberId === person.id &&
          dayOf(validFrom) <= serviceDate &&
          dayOf(validTo) >= serviceDate &&
          (left.get(id) ?? 0) > 0,
      );
      if (valid === undefined || others.length > 0) {
        return null;
      }
      left.set(valid.id, (left.get(valid.id) ?? 0) - 1);
      return valid.id;
    };
  }

  private async addTrips(
    tx: Transaction,
    member: Member,
    rules: CompanyRules,
    trips: readonly GoodTrip[],
    coverageOf: (trip: GoodTrip) => Pick<TripInput, 'payerId' | 'authorizationId'>,
  ): Promise<void> {
    const { companyId } = member;
    const wayOf = (memberId: string, day: string, from: string, to: string) =>
      JSON.stringify([memberId, day, plain(from), plain(to)]);

    const added = trips.map((trip) => {
      const { listed, person, levelOfServiceId } = trip;
      const input: TripInput = {
        memberId: person.id,
        serviceDate: listed.serviceDate,
        willCall: listed.willCall,
        pickupTime: listed.willCall ? null : listed.pickupTime,
        windowMinutes: null,
        appointmentTime: listed.appointmentTime,
        pickupFacilityId: null,
        pickupLabel: listed.pickupLabel,
        pickupAddress: listed.pickupAddress,
        dropoffFacilityId: null,
        dropoffLabel: listed.dropoffLabel,
        dropoffAddress: listed.dropoffAddress,
        stops: [],
        levelOfServiceId,
        ...coverageOf(trip),
        payerTripNumber: listed.payerTripNumber,
        payerMiles: listed.payerMiles,
        escorts: listed.escorts,
        careAttendants: listed.careAttendants,
        notes: listed.notes,
      };
      return { id: randomUUID(), input };
    });
    const ways = grouped(added, ({ input }) =>
      wayOf(input.memberId, input.serviceDate, input.pickupAddress, input.dropoffAddress),
    );
    /** The way there, so the office hears about a way back that nobody needs any more. */
    const thereOf = (input: TripInput): string | null => {
      const { memberId, serviceDate, pickupAddress, dropoffAddress, pickupTime } = input;
      const opposite = ways.get(wayOf(memberId, serviceDate, dropoffAddress, pickupAddress)) ?? [];
      const earlier = opposite.filter(
        ({ input: there }) =>
          there.pickupTime !== null && (pickupTime === null || there.pickupTime < pickupTime),
      );
      return earlier.length === 1 ? (earlier[0]?.id ?? null) : null;
    };
    const links = new Map<string, string | null>(
      added.map(({ id, input }) => [id, thereOf(input)]),
    );
    // Between the same two places all day: only a first way can have a way back.
    const linkOf = (id: string) => {
      const there = links.get(id) ?? null;
      return there !== null && links.get(there) === null ? there : null;
    };

    const rows = added.map(({ id, input }): NewTrip => ({
      ...toTripData(companyId, input, rules).columns,
      id,
      companyId,
      number: 0,
      status: input.willCall ? 'WILL_CALL' : 'SCHEDULED',
      outboundTripId: linkOf(id),
    }));
    await saveNewTrips(tx, member, rows);
    await this.audit.recordMany(
      tx,
      member,
      added.map(({ id, input }) => ({
        action: 'CREATE',
        entityType: 'trip',
        entityId: id,
        after: hideNotes(toTripValues(input)),
      })),
    );
  }
}
