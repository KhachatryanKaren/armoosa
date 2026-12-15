import type { RecordItem } from '@armoosa/contracts';

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** One readable line from the address columns of a member or facility. */
export function addressOf({ street, unit, city, state, zip }: RecordItem): string {
  const region = [state, zip].map(textOf).filter(Boolean).join(' ');
  return [...[street, unit, city].map(textOf), region].filter(Boolean).join(', ');
}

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
export function rideOfMember(member: RecordItem, place: Translate): Record<string, unknown> {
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
