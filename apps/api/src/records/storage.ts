import type { RecordKind } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { AUTHORIZED_STATUSES } from '@armoosa/domain';

export type Row = Record<string, unknown> & { id: string; updatedAt: Date };

/** The few database operations that every kind of record needs. */
interface RecordTable {
  findMany(args: object): Promise<Row[]>;
  count(args: object): Promise<number>;
  findFirst(args: object): Promise<Row | null>;
  create(args: object): Promise<Row>;
  update(args: object): Promise<Row>;
  delete(args: object): Promise<Row>;
}

type TableName = Extract<
  keyof Transaction,
  | 'levelOfService'
  | 'noShowReason'
  | 'facility'
  | 'garage'
  | 'vehicleGroup'
  | 'vehicle'
  | 'vehicleConfiguration'
  | 'driver'
  | 'driverCredential'
  | 'rateSchedule'
  | 'payer'
  | 'levelRate'
  | 'member'
  | 'authorization'
  | 'maintenance'
  | 'fuel'
  | 'incident'
  | 'expense'
  | 'run'
  | 'unit'
  | 'runSchedule'
  | 'standingOrder'
>;

type Direction = 'asc' | 'desc';

interface Storage {
  readonly table: TableName;
  /** Name in the audit history. */
  readonly entityType: string;
  /** Columns that together form a readable name. */
  readonly label: readonly string[];
  /** Columns to search. `driver.lastName` searches in a connected record. */
  readonly search: readonly string[];
  /** `{ member: { lastName: 'asc' } }` orders by a connected record. */
  readonly orderBy: readonly Readonly<Record<string, Direction | Record<string, Direction>>>[];
  /** The day of a record, for lists that begin today. */
  readonly day?: string;
  /** Field to blame when a value that must be unique already exists. */
  readonly unique?: readonly string[];
  /** Opening a record or a list is written to the audit history. */
  readonly logReads?: boolean;
  /** Counts the `counted` fields for the rows of one page, by id. */
  readonly count?: (
    tx: Transaction,
    companyId: string,
    rows: readonly Row[],
  ) => Promise<ReadonlyMap<string, Readonly<Record<string, number | boolean | null>>>>;
}

/** `null` when the payer gave no limit. */
async function countTripsLeft(tx: Transaction, companyId: string, rows: readonly Row[]) {
  const used = await tx.trip.groupBy({
    by: ['authorizationId'],
    where: {
      companyId,
      authorizationId: { in: rows.map(({ id }) => id) },
      status: { in: [...AUTHORIZED_STATUSES] },
    },
    _count: true,
  });
  const usedBy = new Map(used.map((group) => [group.authorizationId, group._count]));
  return new Map(
    rows.map(({ id, tripsAuthorized }) => [
      id,
      {
        tripsLeft:
          typeof tripsAuthorized === 'number' ? tripsAuthorized - (usedBy.get(id) ?? 0) : null,
      },
    ]),
  );
}

/** Which drivers can open the driver app. */
async function findLogins(tx: Transaction, companyId: string, rows: readonly Row[]) {
  const ids = rows.map(({ id }) => id);
  const logins = await tx.membership.findMany({
    where: { companyId, driverId: { in: ids } },
    select: { driverId: true },
  });
  return new Map(ids.map((id) => [id, { hasLogin: logins.some((row) => row.driverId === id) }]));
}

const VEHICLE_SEARCH = ['vehicle.fleetNumber', 'vehicle.plate'];

export const STORAGE: Readonly<Record<RecordKind, Storage>> = {
  levelsOfService: {
    table: 'levelOfService',
    entityType: 'level_of_service',
    label: ['name'],
    search: ['name', 'code'],
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    unique: ['name'],
  },
  noShowReasons: {
    table: 'noShowReason',
    entityType: 'no_show_reason',
    label: ['label'],
    search: ['code', 'label'],
    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    unique: ['code'],
  },
  facilities: {
    table: 'facility',
    entityType: 'facility',
    label: ['name'],
    search: ['name', 'street', 'city', 'phone'],
    orderBy: [{ name: 'asc' }],
  },
  garages: {
    table: 'garage',
    entityType: 'garage',
    label: ['name'],
    search: ['name', 'street', 'city'],
    orderBy: [{ name: 'asc' }],
    unique: ['name'],
  },
  vehicleGroups: {
    table: 'vehicleGroup',
    entityType: 'vehicle_group',
    label: ['name'],
    search: ['name'],
    orderBy: [{ name: 'asc' }],
    unique: ['name'],
  },
  vehicles: {
    table: 'vehicle',
    entityType: 'vehicle',
    label: ['fleetNumber', 'plate'],
    search: ['fleetNumber', 'plate', 'make', 'model', 'vin'],
    orderBy: [{ fleetNumber: 'asc' }],
    unique: ['fleetNumber', 'plate'],
  },
  vehicleConfigurations: {
    table: 'vehicleConfiguration',
    entityType: 'vehicle_configuration',
    label: ['name'],
    search: ['name', ...VEHICLE_SEARCH],
    orderBy: [{ name: 'asc' }],
    unique: ['name'],
  },
  drivers: {
    table: 'driver',
    entityType: 'driver',
    label: ['firstName', 'lastName'],
    search: ['firstName', 'lastName', 'employeeNumber', 'phone', 'email'],
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    unique: ['employeeNumber'],
    count: findLogins,
  },
  driverCredentials: {
    table: 'driverCredential',
    entityType: 'driver_credential',
    label: ['type'],
    search: ['reference', 'issuedBy', 'driver.firstName', 'driver.lastName'],
    orderBy: [{ expiresOn: 'asc' }],
  },
  rateSchedules: {
    table: 'rateSchedule',
    entityType: 'rate_schedule',
    label: ['name'],
    search: ['name'],
    orderBy: [{ name: 'asc' }],
    unique: ['name'],
  },
  payers: {
    table: 'payer',
    entityType: 'payer',
    label: ['name'],
    search: ['name', 'payerIdentifier', 'contact'],
    orderBy: [{ name: 'asc' }],
    unique: ['name'],
  },
  levelRates: {
    table: 'levelRate',
    entityType: 'level_rate',
    // No form offers these records for choosing.
    label: [],
    search: ['payer.name', 'levelOfService.name', 'rateSchedule.name'],
    orderBy: [{ payer: { name: 'asc' } }, { levelOfService: { sortOrder: 'asc' } }],
    unique: ['levelOfServiceId'],
  },
  members: {
    table: 'member',
    entityType: 'member',
    label: ['firstName', 'lastName'],
    search: ['firstName', 'lastName', 'memberNumber', 'phone', 'mobile'],
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    logReads: true,
  },
  authorizations: {
    table: 'authorization',
    entityType: 'authorization',
    label: ['number'],
    search: ['number', 'member.firstName', 'member.lastName', 'payer.name'],
    orderBy: [{ validTo: 'desc' }],
    unique: ['number'],
    logReads: true,
    count: countTripsLeft,
  },
  maintenance: {
    table: 'maintenance',
    entityType: 'maintenance',
    label: ['service'],
    search: ['service', 'vendor', ...VEHICLE_SEARCH],
    orderBy: [{ doneOn: 'desc' }],
  },
  fuel: {
    table: 'fuel',
    entityType: 'fuel',
    label: ['station'],
    search: ['station', ...VEHICLE_SEARCH],
    orderBy: [{ filledOn: 'desc' }],
  },
  incidents: {
    table: 'incident',
    entityType: 'incident',
    label: ['description'],
    search: ['description', 'driver.lastName', ...VEHICLE_SEARCH],
    orderBy: [{ happenedOn: 'desc' }],
  },
  expenses: {
    table: 'expense',
    entityType: 'expense',
    label: ['category'],
    search: ['vendor', 'notes', ...VEHICLE_SEARCH],
    orderBy: [{ spentOn: 'desc' }],
  },
  runs: {
    table: 'run',
    entityType: 'run',
    label: ['name'],
    search: ['name', 'driver.firstName', 'driver.lastName', ...VEHICLE_SEARCH],
    orderBy: [{ serviceDate: 'desc' }, { startTime: 'asc' }],
    day: 'serviceDate',
    unique: ['name'],
  },
  units: {
    table: 'unit',
    entityType: 'unit',
    label: ['number'],
    search: ['number', 'driver.firstName', 'driver.lastName', ...VEHICLE_SEARCH],
    orderBy: [{ number: 'asc' }],
    unique: ['number'],
  },
  standingOrders: {
    table: 'standingOrder',
    entityType: 'standing_order',
    label: ['pickupTime', 'dropoffAddress'],
    search: ['member.firstName', 'member.lastName', 'pickupAddress', 'dropoffAddress'],
    orderBy: [{ member: { lastName: 'asc' } }, { pickupTime: 'asc' }],
    logReads: true,
  },
  runSchedules: {
    table: 'runSchedule',
    entityType: 'run_schedule',
    label: ['name'],
    search: ['name', 'unit.number', 'driver.firstName', 'driver.lastName', ...VEHICLE_SEARCH],
    orderBy: [{ name: 'asc' }],
    unique: ['name'],
  },
};

/**
 * All tables share these operations, but their generated types differ.
 * The values are safe: they are checked by the input schema of the kind before they arrive here.
 */
export function tableOf(tx: Transaction, kind: RecordKind): RecordTable {
  return tx[STORAGE[kind].table];
}

interface ManyRows {
  createManyAndReturn(args: { data: readonly object[] }): Promise<Row[]>;
}

/** Saves many rows with one trip to the database. The rows are checked like for `tableOf`. */
export function createMany(
  tx: Transaction,
  kind: RecordKind,
  data: readonly object[],
): Promise<Row[]> {
  return (tx[STORAGE[kind].table] as unknown as ManyRows).createManyAndReturn({ data });
}

export function labelOf(kind: RecordKind, row: Row): string {
  return STORAGE[kind].label
    .map((column) => row[column])
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .join(' ');
}
