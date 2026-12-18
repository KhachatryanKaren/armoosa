import { openedRecordSchema, passengerRideSchema, type RecordKind } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FieldValues, Path, PathValue, UseFormReturn } from 'react-hook-form';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { breaksOf } from './forms';
import { addressOf, placeNameOf, rideOfMember } from './places';

/** Fields where "nothing" is written as zero. */
const COUNTERS = new Set(['escorts', 'careAttendants']);
/** What a run takes from its template. */
const OF_TEMPLATE = [
  'name',
  'startTime',
  'endTime',
  'unitId',
  'driverId',
  'vehicleId',
  'attendants',
  'vehicleGroupId',
  'garageId',
  'notes',
] as const;
/** The chosen template. It is in the form, but it is not saved with the run. */
export const TEMPLATE_FIELD = 'templateId';

interface FillingOptions<Values extends FieldValues> {
  readonly form: Pick<UseFormReturn<Values>, 'getValues' | 'setValue'>;
  /** Names of the records that the filled fields point to. */
  readonly onNames: (names: Readonly<Record<string, string>>) => void;
  /** Values that the form started with and nobody typed. */
  readonly starts?: Readonly<Record<string, string>> | undefined;
}

/**
 * Fills a form from a record that was just chosen in it.
 * Without access to that record nothing is filled, and the person types the values.
 */
export function useFilling<Values extends FieldValues>({
  form,
  onNames,
  starts = {},
}: FillingOptions<Values>) {
  const place = useTranslations('trips.places');
  const dispatch = useTranslations('dispatch');
  const { path } = useCompany();
  /** What was filled before. It belongs to the record that was chosen before. */
  const [filled, setFilled] = useState<Readonly<Record<string, unknown>>>(starts);

  const get = (name: string): unknown => form.getValues(name as Path<Values>);
  const set = (name: string, value: string | string[]) => {
    const field = name as Path<Values>;
    form.setValue(field, value as PathValue<Values, Path<Values>>, { shouldDirty: true });
  };

  /** `null` when the answer cannot be read, or another record was chosen while it was loading. */
  const load = async <T>(id: string, field: string, ask: () => Promise<T>): Promise<T | null> => {
    try {
      const answer = await ask();
      return get(field) === id ? answer : null;
    } catch {
      return null;
    }
  };

  const read = async (kind: RecordKind, id: string, field: string) => {
    const opened = await load(id, field, () =>
      api.get(path(`records/${kind}/${id}`), openedRecordSchema),
    );
    if (opened !== null) {
      onNames(opened.names);
    }
    return opened?.item ?? null;
  };

  /** Changes only empty fields and fields that still have an older filled value, or all of them. */
  const fill = (values: Readonly<Record<string, unknown>>, replacesTyped = false) => {
    const written: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(values)) {
      const current = get(name);
      const nothing = COUNTERS.has(name) ? '0' : '';
      if (replacesTyped || current === '' || current === nothing || current === filled[name]) {
        const next = Array.isArray(value)
          ? value.map(String)
          : typeof value === 'string' || typeof value === 'number'
            ? String(value)
            : nothing;
        written[name] = next;
        set(name, next);
      }
    }
    // One choice can fill in twice, so the first values must not get lost.
    setFilled((before) => ({ ...before, ...written }));
  };

  /** Its group and garage, and the garage of the unit when that has one. */
  const fillVehicle = async (id: string, garageId: unknown = null) => {
    const vehicle = id === '' ? null : await read('vehicles', id, 'vehicleId');
    if (vehicle !== null) {
      fill({ vehicleGroupId: vehicle.groupId, garageId: garageId ?? vehicle.garageId });
    }
  };

  const fillPlace = async (id: string, field: string, label: string, address: string) => {
    const facility = id === '' ? null : await read('facilities', id, field);
    if (facility !== null) {
      set(address, addressOf(facility));
      set(label, place(placeNameOf(facility)));
    }
  };

  return {
    /** Tells whether something was filled. */
    fromMember: async (id: string): Promise<boolean> => {
      // An authorization belongs to one member.
      set('authorizationId', '');
      const ride =
        id === ''
          ? null
          : await load(id, 'memberId', () =>
              api.get(path(`passengers/${id}/ride`), passengerRideSchema),
            );
      if (ride !== null) {
        onNames(ride.names);
        fill(rideOfMember(ride, place));
      }
      return ride !== null;
    },
    fromFacility: (side: 'pickup' | 'dropoff', id: string) =>
      fillPlace(id, `${side}FacilityId`, `${side}Label`, `${side}Address`),
    fromStopFacility: (index: number, id: string) =>
      fillPlace(id, `stops.${index}.facilityId`, `stops.${index}.label`, `stops.${index}.address`),
    /** A person who chooses a template wants its values, so they replace everything. */
    fromTemplate: async (id: string): Promise<void> => {
      set(TEMPLATE_FIELD, id);
      const template = id === '' ? null : await read('runSchedules', id, TEMPLATE_FIELD);
      if (template !== null) {
        const values = Object.fromEntries(OF_TEMPLATE.map((name) => [name, template[name]]));
        fill({ ...values, breaks: breaksOf(template) }, true);
      }
    },
    fromUnit: async (id: string): Promise<void> => {
      const unit = id === '' ? null : await read('units', id, 'unitId');
      if (unit !== null) {
        const { number, driverId, vehicleId, garageId } = unit;
        fill({
          name: dispatch('unit', { number: typeof number === 'string' ? number : '' }),
          driverId,
          vehicleId,
          garageId,
        });
        await fillVehicle(typeof vehicleId === 'string' ? vehicleId : '', garageId);
      }
    },
    fromVehicle: (id: string) => fillVehicle(id),
  };
}
