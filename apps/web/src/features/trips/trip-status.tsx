'use client';

import type { Trip } from '@armoosa/contracts';
import type { TripStatus } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Badge, type Tone } from '@/components/feedback';

const TONES: Record<TripStatus, Tone> = {
  WILL_CALL: 'warning',
  SCHEDULED: 'warning',
  ASSIGNED: 'neutral',
  EN_ROUTE: 'good',
  ARRIVED: 'good',
  ON_BOARD: 'good',
  COMPLETED: 'neutral',
  NO_SHOW: 'danger',
  CANCELLED: 'neutral',
  LATE_CANCEL: 'danger',
};

export function TripStatusBadge({ status }: { status: TripStatus }) {
  const t = useTranslations('trips.status');
  return <Badge tone={TONES[status]}>{t(status)}</Badge>;
}

/** A place name with its address, for example "Clinic, 2 Oak Ave". */
export const placeOf = (label: string | null, address: string): string =>
  label === null ? address : `${label}, ${address}`;

export const companionsOf = ({ escorts, careAttendants }: Trip): number => escorts + careAttendants;
