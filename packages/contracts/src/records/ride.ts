import type { z } from 'zod';
import { optionalTextSchema as optionalText, textSchema as text } from '../common.js';
import {
  optionalReference,
  optionalTime,
  optionalWholeNumber,
  reference,
  wholeNumber,
} from './fields.js';

/** What a single trip and a repeating trip have in common. */
export const rideFields = {
  memberId: reference,
  /** Empty: the company setting. */
  windowMinutes: optionalWholeNumber(0, 240),
  appointmentTime: optionalTime,
  pickupFacilityId: optionalReference,
  pickupLabel: optionalText(60),
  pickupAddress: text(300),
  dropoffFacilityId: optionalReference,
  dropoffLabel: optionalText(60),
  dropoffAddress: text(300),
  levelOfServiceId: reference,
  payerId: optionalReference,
  authorizationId: optionalReference,
  escorts: wholeNumber(0, 10),
  careAttendants: wholeNumber(0, 10),
  notes: optionalText(2000),
};

export const RETURN_TRIPS = ['NONE', 'WILL_CALL', 'TIMED'] as const;
export type ReturnTrip = (typeof RETURN_TRIPS)[number];

interface RideTimes {
  readonly pickupTime: string | null;
  readonly appointmentTime: string | null;
}

const problem = (context: z.RefinementCtx, field: string, message: string) =>
  context.addIssue({ code: 'custom', path: [field], message });

export function checkAppointment(ride: RideTimes, context: z.RefinementCtx): void {
  const { pickupTime, appointmentTime } = ride;
  if (pickupTime !== null && appointmentTime !== null && appointmentTime <= pickupTime) {
    problem(context, 'appointmentTime', 'appointment_before_pickup');
  }
}

export function checkReturn(
  ride: RideTimes & { readonly returnTrip: ReturnTrip; readonly returnTime: string | null },
  context: z.RefinementCtx,
): void {
  const { pickupTime, appointmentTime, returnTrip, returnTime } = ride;
  if (returnTrip !== 'TIMED') {
    return;
  }
  if (returnTime === null) {
    problem(context, 'returnTime', 'invalid_type');
  } else if (pickupTime !== null && returnTime <= pickupTime) {
    problem(context, 'returnTime', 'return_before_pickup');
  } else if (appointmentTime !== null && returnTime <= appointmentTime) {
    problem(context, 'returnTime', 'return_before_appointment');
  }
}
