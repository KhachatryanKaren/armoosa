import type { Area } from '@armoosa/domain';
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
    references: { unitId: 'units', driverId: 'drivers', vehicleId: 'vehicles' },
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
    references: { unitId: 'units', driverId: 'drivers', vehicleId: 'vehicles' },
  },
} as const satisfies Record<string, RecordDefinition>;

export type RecordKind = keyof typeof RECORDS;
export const RECORD_KINDS = Object.keys(RECORDS) as RecordKind[];

export function recordDefinition(kind: RecordKind): RecordDefinition {
  return RECORDS[kind];
}

export function isRecordKind(value: string): value is RecordKind {
  return Object.hasOwn(RECORDS, value);
}

export const recordQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.string().max(30).optional(),
  /** Only records of this member, for kinds that belong to a member. */
  memberId: idSchema.optional(),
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
