import type { PassengerRide, RecordItem } from '@armoosa/contracts';
import { addressLine } from '@armoosa/domain';

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** One readable line from the address columns of a member or facility. */
export const addressOf = (record: Readonly<Record<string, unknown>>): string =>
  addressLine({
    street: textOf(record.street),
    unit: textOf(record.unit),
    city: textOf(record.city),
    state: textOf(record.state),
    zip: textOf(record.zip),
  });

export type PlaceName = 'home' | 'clinic' | 'hospital' | 'pharmacy';

const PLACE_OF_TYPE: Partial<Record<string, PlaceName>> = {
  RESIDENCE: 'home',
  HOSPITAL: 'hospital',
  PHARMACY: 'pharmacy',
};

/**
 * Neutral name of a facility. Its real name can tell what illness a passenger has.
 * Everything that is not listed is a clinic.
 */
export const placeNameOf = (facility: RecordItem): PlaceName =>
  PLACE_OF_TYPE[textOf(facility.type)] ?? 'clinic';

type Translate = (name: PlaceName) => string;

/** What a member brings to a trip. */
export function rideOfMember(member: PassengerRide, place: Translate): Record<string, unknown> {
  const home = addressOf(member);
  return {
    pickupLabel: home === '' ? '' : place('home'),
    pickupAddress: home,
    levelOfServiceId: member.levelOfServiceId,
    payerId: member.payerId,
    escorts: member.escorts,
    careAttendants: member.careAttendants,
  };
}
