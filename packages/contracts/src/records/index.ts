import type { Area, Permission } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema } from '../common.js';
import * as schemas from './schemas.js';

export type RecordFields = Record<string, z.core.util.JSONType>;

interface RecordDefinition {
  /** Permission area that opens this kind of record. */
  readonly area: Area;
  readonly input: z.ZodObject<Readonly<Record<string, z.ZodType>>>;
  /** Fields that point to another kind of record. */
  readonly references?: Readonly<Record<string, string>>;
  /** Encrypted in the database. Returned only when one record is opened, never in lists. */
  readonly secret?: readonly string[];
  /** Numbers that the API counts for lists. They are never saved. */
  readonly counted?: readonly string[];
}

/** Every kind of record that is listed and edited in the same simple way. */
const RUN_REFERENCES = {
  unitId: 'units',
  driverId: 'drivers',
  vehicleId: 'vehicles',
  vehicleGroupId: 'vehicleGroups',
  garageId: 'garages',
} as const;

export const RECORDS = {
  levelsOfService: { area: 'reference', input: schemas.levelOfServiceSchema },
  noShowReasons: { area: 'reference', input: schemas.noShowReasonSchema },
  facilities: { area: 'facilities', input: schemas.facilitySchema },
  garages: { area: 'vehicles', input: schemas.garageSchema },
  vehicleGroups: { area: 'vehicles', input: schemas.vehicleGroupSchema },
  vehicles: {
    area: 'vehicles',
    input: schemas.vehicleSchema,
    references: { groupId: 'vehicleGroups', garageId: 'garages' },
  },
  vehicleConfigurations: {
    area: 'vehicles',
    input: schemas.vehicleConfigurationSchema,
    references: { vehicleId: 'vehicles' },
  },
  drivers: {
    area: 'drivers',
    input: schemas.driverSchema,
    counted: ['hasLogin'],
    references: { homeGarageId: 'garages', usualVehicleId: 'vehicles' },
  },
  driverCredentials: {
    area: 'drivers',
    input: schemas.driverCredentialSchema,
    references: { driverId: 'drivers' },
  },
  rateSchedules: { area: 'payers', input: schemas.rateScheduleSchema },
  payers: {
    area: 'payers',
    input: schemas.payerSchema,
    references: { rateScheduleId: 'rateSchedules' },
  },
  levelRates: {
    area: 'payers',
    input: schemas.levelRateSchema,
    references: {
      payerId: 'payers',
      levelOfServiceId: 'levelsOfService',
      rateScheduleId: 'rateSchedules',
    },
  },
  members: {
    area: 'members',
    input: schemas.memberSchema,
    references: {
      levelOfServiceId: 'levelsOfService',
      homeFacilityId: 'facilities',
      payerId: 'payers',
    },
    secret: ['mobilityNotes', 'privateComment', 'medicalNotes'],
  },
  authorizations: {
    area: 'authorizations',
    input: schemas.authorizationSchema,
    references: { memberId: 'members', payerId: 'payers', levelOfServiceId: 'levelsOfService' },
    secret: ['diagnosisCodes', 'ambulanceConditions', 'stretcherPurpose'],
    counted: ['tripsLeft'],
  },
  maintenance: {
    area: 'costs',
    input: schemas.maintenanceSchema,
    references: { vehicleId: 'vehicles' },
  },
  fuel: {
    area: 'costs',
    input: schemas.fuelSchema,
    references: { vehicleId: 'vehicles', driverId: 'drivers' },
  },
  incidents: {
    area: 'costs',
    input: schemas.incidentSchema,
    references: { vehicleId: 'vehicles', driverId: 'drivers' },
  },
  expenses: {
    area: 'costs',
    input: schemas.expenseSchema,
    references: { vehicleId: 'vehicles', driverId: 'drivers' },
  },
  units: {
    area: 'runs',
    input: schemas.unitSchema,
    references: { driverId: 'drivers', vehicleId: 'vehicles', garageId: 'garages' },
  },
  runs: {
    area: 'runs',
    input: schemas.runSchema,
    references: RUN_REFERENCES,
  },
  standingOrders: {
    area: 'schedules',
    input: schemas.standingOrderSchema,
    references: {
      memberId: 'members',
      pickupFacilityId: 'facilities',
      dropoffFacilityId: 'facilities',
      levelOfServiceId: 'levelsOfService',
      payerId: 'payers',
      authorizationId: 'authorizations',
    },
    secret: ['notes'],
  },
  runSchedules: {
    area: 'schedules',
    input: schemas.runScheduleSchema,
    references: RUN_REFERENCES,
  },
} as const satisfies Record<string, RecordDefinition>;

export type RecordKind = keyof typeof RECORDS;
export const RECORD_KINDS = Object.keys(RECORDS) as RecordKind[];

export function recordDefinition(kind: RecordKind): RecordDefinition {
  return RECORDS[kind];
}

/** What is chosen in forms that are not a simple record. */
const CHOSEN_WITH: Partial<Record<Permission, readonly RecordKind[]>> = {
  'trips:edit': [
    'members',
    'facilities',
    'levelsOfService',
    'payers',
    'authorizations',
    'drivers',
    'vehicles',
  ],
  // A finished trip is corrected in the same form.
  'tripCorrections:edit': [
    'facilities',
    'levelsOfService',
    'payers',
    'authorizations',
    'drivers',
    'vehicles',
    'noShowReasons',
  ],
  'dispatch:edit': ['drivers', 'vehicles', 'noShowReasons'],
  'invoices:edit': ['payers'],
  'claims:edit': ['payers'],
  'team:edit': ['drivers'],
};

/**
 * Who may choose a record of this kind by its name. Besides the people who see the records, these
 * are the people who fill in a form that needs one. They get the names and nothing else.
 */
export function permissionsToChoose(kind: RecordKind): Permission[] {
  const forms = RECORD_KINDS.filter((form) =>
    Object.values(recordDefinition(form).references ?? {}).includes(kind),
  ).map((form) => `${recordDefinition(form).area}:edit` as Permission);
  const others = (Object.keys(CHOSEN_WITH) as Permission[]).filter((permission) =>
    CHOSEN_WITH[permission]?.includes(kind),
  );
  return [...new Set([`${recordDefinition(kind).area}:view` as Permission, ...forms, ...others])];
}

export function isRecordKind(value: string): value is RecordKind {
  return Object.hasOwn(RECORDS, value);
}

/** Records that are no longer used. Lists hide them, and forms do not offer them. */
export const RETIRED_STATUSES = ['INACTIVE', 'RETIRED'] as const;
export type RetiredStatus = (typeof RETIRED_STATUSES)[number];

/** The status that a record of this kind gets when it is no longer used. */
export function retiredStatusOf(kind: RecordKind): RetiredStatus | undefined {
  const { status } = recordDefinition(kind).input.shape;
  return status instanceof z.ZodEnum
    ? RETIRED_STATUSES.find((name) => status.options.includes(name))
    : undefined;
}

export const RECORD_PERIODS = ['UPCOMING', 'ALL'] as const;
export type RecordPeriod = (typeof RECORD_PERIODS)[number];

export const recordQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.string().max(30).optional(),
  /** Leaves out what is no longer used, when no status is asked for. */
  retired: z.enum(['SHOW', 'HIDE']).default('SHOW'),
  /** Only records of this member, for kinds that belong to a member. */
  memberId: idSchema.optional(),
  /** Also what is no longer used, when choosing from a short list. For looking back. */
  withRetired: z.stringbool().default(false),
  /** Only runs of this schedule, or runs without one. */
  runScheduleId: z.union([idSchema, z.literal('NONE')]).optional(),
  /** For kinds with a day: from today on, the nearest first. */
  period: z.enum(RECORD_PERIODS).default('ALL'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type RecordQuery = z.infer<typeof recordQuerySchema>;

const recordFieldsSchema = z.record(z.string(), z.json());

/** `id` is always present. The other fields follow the input schema of the kind. */
export const recordSchema = z.looseObject({ id: idSchema }).and(recordFieldsSchema);
export type RecordItem = z.infer<typeof recordSchema>;

export const recordPageSchema = z.object({
  items: z.array(recordSchema),
  total: z.int(),
  pageSize: z.int(),
  /** How many more there are that are no longer used. 0 when they are in the list. */
  hidden: z.int(),
  /** Readable names of the records that the items point to, by id. */
  names: z.record(z.string(), z.string()),
});
export type RecordPage = z.infer<typeof recordPageSchema>;

export const recordOptionsSchema = z.array(z.object({ id: idSchema, name: z.string() }));
export type RecordOptions = z.infer<typeof recordOptionsSchema>;

/** One opened record, with its secret fields. */
export const openedRecordSchema = z.object({
  item: recordSchema,
  names: z.record(z.string(), z.string()),
  /** When it was last changed. Sent back with the changes. */
  version: z.iso.datetime(),
});
export type OpenedRecord = z.infer<typeof openedRecordSchema>;

/** With the version that was opened, a change by another person in between is never overwritten. */
export const recordVersionSchema = z.object({ version: z.iso.datetime().optional() });
export type RecordVersion = z.infer<typeof recordVersionSchema>;
