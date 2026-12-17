import { describe, expect, it } from 'vitest';
import { byUrgency, needsCall, tripAlerts } from './alerts.js';
import type { TripStatus } from './trips.js';

const at = (time: string) => new Date(`2027-01-20T${time}:00Z`);
const rules = {
  onTimeToleranceMinutes: 15,
  pickupSoonMinutes: 30,
  appointmentRiskMinutes: 45,
  willCallExpiryHours: 6,
};
const kinds = (status: TripStatus, now: string, change: object = {}) =>
  tripAlerts(
    {
      status,
      pickupAt: at('09:00'),
      pickupUntil: at('09:15'),
      appointmentAt: at('10:00'),
      broughtAt: null,
      missedAt: null,
      ...change,
    },
    rules,
    at(now),
  ).map(({ kind }) => kind);

describe('alerts of a trip', () => {
  it('warn before a pickup when nobody has left for it', () => {
    expect(kinds('SCHEDULED', '08:29')).toEqual([]);
    expect(kinds('SCHEDULED', '08:30')).toEqual(['PICKUP_SOON']);
    expect(kinds('ASSIGNED', '08:30')).toEqual(['PICKUP_SOON']);
    expect(kinds('EN_ROUTE', '08:30')).toEqual([]);
  });

  it('become late after the window and the tolerance', () => {
    expect(kinds('ASSIGNED', '09:14')).toEqual(['PICKUP_SOON']);
    expect(kinds('ASSIGNED', '09:31', { appointmentAt: null })).toEqual(['LATE']);
    expect(kinds('EN_ROUTE', '09:31', { appointmentAt: null })).toEqual(['LATE']);
    expect(kinds('ARRIVED', '09:31', { appointmentAt: null })).toEqual([]);
  });

  it('warn when the passenger is not on board shortly before the appointment', () => {
    expect(kinds('ARRIVED', '09:15')).toEqual(['APPOINTMENT_RISK']);
    expect(kinds('EN_ROUTE', '09:31')).toEqual(['LATE', 'APPOINTMENT_RISK']);
    expect(kinds('ON_BOARD', '09:31')).toEqual([]);
    expect(kinds('COMPLETED', '10:31')).toEqual([]);
  });

  it('remind of a passenger who waits too long for the way back', () => {
    const willCall = { pickupAt: null, pickupUntil: null, appointmentAt: null };
    expect(kinds('WILL_CALL', '16:00', { ...willCall, broughtAt: at('10:00') })).toEqual([
      'WILL_CALL',
    ]);
    expect(kinds('WILL_CALL', '15:59', { ...willCall, broughtAt: at('10:00') })).toEqual([]);
    expect(kinds('WILL_CALL', '23:00', willCall)).toEqual([]);
  });

  it('ask about the way back of a passenger who was not taken there', () => {
    const missed = { missedAt: at('07:00') };
    expect(kinds('ASSIGNED', '07:30', missed)).toEqual(['WAY_BACK']);
    expect(kinds('WILL_CALL', '07:30', { ...missed, pickupAt: null })).toEqual(['WAY_BACK']);
    expect(kinds('EN_ROUTE', '07:30', missed)).toEqual([]);
    expect(kinds('CANCELLED', '07:30', missed)).toEqual([]);
  });

  it('can be turned off', () => {
    const off = { ...rules, pickupSoonMinutes: 0, appointmentRiskMinutes: 0 };
    const trip = {
      status: 'SCHEDULED' as const,
      pickupAt: at('09:00'),
      pickupUntil: null,
      appointmentAt: at('09:00'),
      broughtAt: null,
      missedAt: null,
    };
    expect(tripAlerts(trip, off, at('12:00'))).toEqual([]);
  });

  it('show the most urgent and oldest first', () => {
    const sorted = [
      { kind: 'PICKUP_SOON', moment: at('09:00') },
      { kind: 'LATE', moment: at('09:00') },
      { kind: 'LATE', moment: at('08:00') },
    ] as const;
    expect([...sorted].sort(byUrgency)).toEqual([sorted[2], sorted[1], sorted[0]]);
  });
});

describe('a change that the driver has not read', () => {
  const asks = (now: string, change: object = {}) =>
    needsCall(
      { changedAt: at('08:00'), isOnShift: false, pickups: [at('09:30')], ...change },
      at(now),
    );

  it('needs a call when a pickup is near, and not in the first minutes', () => {
    expect(asks('08:29')).toBe(false);
    expect(asks('08:30')).toBe(true);
    expect(asks('08:30', { changedAt: at('08:21') })).toBe(false);
    // The driver may be on the way to a trip that was cancelled.
    expect(asks('10:30')).toBe(true);
    expect(asks('10:31')).toBe(false);
  });

  it('needs a call during a shift, also when no trip is left', () => {
    expect(asks('08:09', { isOnShift: true, pickups: [] })).toBe(false);
    expect(asks('08:10', { isOnShift: true, pickups: [] })).toBe(true);
    expect(asks('08:10', { pickups: [] })).toBe(false);
  });
});
