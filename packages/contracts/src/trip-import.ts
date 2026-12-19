import { z } from 'zod';
import { idSchema, optionalTextSchema as optionalText, textSchema as text } from './common.js';
import { birthDate, optionalPhone, optionalReference } from './records/fields.js';
import { importResultSchema, importSchema } from './records/import.js';
import { checkTripTimes, tripFields } from './trips.js';

/** One trip of a list from a broker. It names the passenger, because a list has no ids of ours. */
export const listedTripSchema = tripFields
  .omit({
    memberId: true,
    payerId: true,
    authorizationId: true,
    windowMinutes: true,
    pickupFacilityId: true,
    dropoffFacilityId: true,
    stops: true,
  })
  .extend({
    firstName: text(60),
    middleName: optionalText(60),
    lastName: text(60),
    memberNumber: optionalText(40),
    birthDate,
    phone: optionalPhone,
    /** Empty: the usual one of the passenger. */
    levelOfServiceId: optionalReference,
    /** The payer has cancelled it. Such a row is never saved. */
    isCancelled: z.boolean(),
  });
export type ListedTrip = z.infer<typeof listedTripSchema>;
export const checkedTripSchema = listedTripSchema.superRefine(checkTripTimes);

export const tripImportSchema = importSchema.extend({
  /** Who sent the list and pays for its trips. */
  payerId: idSchema,
});
export type TripImportInput = z.infer<typeof tripImportSchema>;

export const tripImportResultSchema = importResultSchema.extend({
  /** Passengers of the good rows that a person should look at, each of them once. */
  passengers: z.array(
    z.object({
      row: z.int(),
      /** Name of the saved passenger that fits only by name or number. `null`: a new passenger. */
      savedAs: z.string().nullable(),
    }),
  ),
});
export type TripImportResult = z.infer<typeof tripImportResultSchema>;
