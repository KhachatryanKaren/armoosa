import { RECORDS, type RecordKind } from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';

/** Pages that show records. Kinds that belong together are tabs of one page. */
export const SECTIONS = {
  runs: ['runs', 'units'],
  scheduling: ['standingOrders', 'runSchedules'],
  members: ['members'],
  drivers: ['drivers', 'driverCredentials'],
  vehicles: ['vehicles', 'vehicleConfigurations', 'garages', 'vehicleGroups'],
  costs: ['maintenance', 'fuel', 'incidents', 'expenses'],
  payers: ['payers', 'rateSchedules', 'levelRates'],
  authorizations: ['authorizations'],
  facilities: ['facilities'],
  reference: ['levelsOfService', 'noShowReasons'],
} as const satisfies Record<string, readonly RecordKind[]>;

export type Section = keyof typeof SECTIONS;

export function isSection(value: string): value is Section {
  return Object.hasOwn(SECTIONS, value);
}

/** All kinds of one section share the same permission area. */
export const viewPermission = (section: Section): Permission =>
  `${RECORDS[SECTIONS[section][0]].area}:view`;
