import {
  AMBULANCE_REASONS,
  breakProblem,
  CLAIM_TYPES,
  isNpi,
  MILE_ROUNDINGS,
  parseConditions,
  parseDiagnoses,
  SEVERITIES,
  type AmbulanceReason,
} from '@armoosa/domain';
import { z } from 'zod';
import { optionalTextSchema as optionalText, textSchema as text } from '../common.js';
import {
  birthDate,
  breaks,
  choice,
  clockTime,
  date,
  inOrder,
  money,
  optionalDate,
  optionalEmail,
  optionalMoney,
  optionalPhone,
  optionalOdometer,
  optionalReference,
  optionalTime,
  optionalWholeNumber,
  pastDate,
  quantity,
  reference,
  weekdays,
  wholeNumber,
} from './fields.js';
import { checkAppointment, checkReturn, RETURN_TRIPS, rideFields } from './ride.js';

const NOTES = 2000;
const activeStatus = choice(['ACTIVE', 'INACTIVE']);
const positionType = choice(['AMBULATORY', 'WHEELCHAIR', 'STRETCHER']);
const notes = optionalText(NOTES);

export const address = {
  street: optionalText(160),
  unit: optionalText(40),
  city: optionalText(80),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .nullish()
    .transform((value) => value || null)
    .refine((value) => value === null || /^[A-Z]{2}$/.test(value), { message: 'invalid_state' }),
  zip: z
    .string()
    .trim()
    .nullish()
    .transform((value) => value || null)
    .refine((value) => value === null || /^\d{5}(-\d{4})?$/.test(value), {
      message: 'invalid_zip',
    }),
};

export const levelOfServiceSchema = z.object({
  name: text(60),
  code: optionalText(20),
  positionType,
  capacityUnits: wholeNumber(1, 10),
  requiresLift: z.boolean(),
  requiresAttendant: z.boolean(),
  /** Claims of its trips have the details of an ambulance. */
  isAmbulance: z.boolean(),
  maxWeightLb: optionalWholeNumber(50, 1500),
  sortOrder: wholeNumber(0, 999),
  status: activeStatus,
});

export const noShowReasonSchema = z.object({
  code: text(20),
  label: text(80),
  billable: z.boolean(),
  sortOrder: wholeNumber(0, 999),
  status: activeStatus,
});

export const facilitySchema = z.object({
  name: text(),
  type: choice([
    'DIALYSIS',
    'HOSPITAL',
    'CLINIC',
    'IMAGING',
    'PHARMACY',
    'RESIDENCE',
    'ADULT_DAY_CARE',
    'REHAB',
    'OTHER',
  ]),
  ...address,
  phone: optionalPhone,
  contact: optionalText(),
  hours: optionalText(200),
  stopMinutes: optionalWholeNumber(0, 240),
  claimLetter: z
    .string()
    .trim()
    .toUpperCase()
    .nullish()
    .transform((value) => value || null)
    .refine((value) => value === null || /^[A-Z]$/.test(value), { message: 'one_letter' }),
  notes,
  status: activeStatus,
});

export const garageSchema = z.object({
  name: text(),
  type: choice(['GARAGE', 'PARKING_LOT', 'DEPOT', 'WORKSHOP', 'OTHER']),
  ...address,
  spaces: optionalWholeNumber(0, 10_000),
  phone: optionalPhone,
  contact: optionalText(),
  hours: optionalText(200),
  notes,
});

export const vehicleGroupSchema = z.object({
  name: text(60),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  notes,
});

export const vehicleSchema = z.object({
  fleetNumber: text(20),
  plate: text(15).transform((value) => value.toUpperCase()),
  make: optionalText(40),
  model: optionalText(40),
  year: optionalWholeNumber(1980, 2100),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .nullish()
    .transform((value) => value || null)
    // A VIN never contains I, O or Q.
    .refine((value) => value === null || /^[A-HJ-NPR-Z0-9]{17}$/.test(value), {
      message: 'invalid_vin',
    }),
  ambulatorySeats: wholeNumber(0, 60),
  wheelchairPositions: wholeNumber(0, 20),
  stretcherPositions: wholeNumber(0, 10),
  hasLift: z.boolean(),
  groupId: optionalReference,
  garageId: optionalReference,
  odometer: optionalOdometer,
  fuelType: choice(['GASOLINE', 'DIESEL', 'HYBRID', 'ELECTRIC', 'CNG', 'OTHER']),
  insuranceExpiresOn: optionalDate,
  registrationExpiresOn: optionalDate,
  inspectionDueOn: optionalDate,
  notes,
  status: choice(['ACTIVE', 'OUT_OF_SERVICE', 'RETIRED']),
});

export const vehicleConfigurationSchema = z.object({
  vehicleId: reference,
  name: text(60),
  ambulatorySeats: wholeNumber(0, 60),
  wheelchairPositions: wholeNumber(0, 20),
  stretcherPositions: wholeNumber(0, 10),
  maxOccupancy: wholeNumber(1, 60),
});

export const driverSchema = z.object({
  firstName: text(60),
  lastName: text(60),
  employeeNumber: optionalText(30),
  phone: optionalPhone,
  email: optionalEmail,
  hiredOn: optionalDate,
  licenseNumber: optionalText(40),
  licenseClass: optionalText(10),
  licenseExpiresOn: optionalDate,
  homeGarageId: optionalReference,
  usualVehicleId: optionalReference,
  urgentButton: z.boolean(),
  notes,
  status: choice(['ACTIVE', 'ON_LEAVE', 'INACTIVE']),
});

export const driverCredentialSchema = z
  .object({
    driverId: reference,
    type: choice([
      'DRIVER_LICENSE',
      'MEDICAL_EXAMINER',
      'DRUG_SCREEN',
      'DEFENSIVE_DRIVING',
      'CPR_FIRST_AID',
      'BACKGROUND_CHECK',
      'TB_TEST',
      'HIPAA_TRAINING',
      'OTHER',
    ]),
    reference: optionalText(60),
    issuedBy: optionalText(),
    issuedOn: optionalDate,
    expiresOn: date,
    notes,
  })
  .refine((value) => inOrder(value.issuedOn, value.expiresOn), {
    path: ['expiresOn'],
    message: 'end_before_start',
  });

export const rateScheduleSchema = z.object({
  name: text(),
  baseFare: money,
  perLoadedMile: money,
  perDeadheadMile: money,
  mileRounding: choice(MILE_ROUNDINGS),
  minimumFare: money,
  freeWaitMinutes: wholeNumber(0, 600),
  perWaitMinute: money,
  waitBlockMinutes: wholeNumber(1, 60),
  noShowFee: money,
  lateCancelFee: money,
  escortFee: money,
  baseCode: optionalText(12),
  mileageCode: optionalText(12),
  waitCode: optionalText(12),
  deadheadCode: optionalText(12),
  escortCode: optionalText(12),
  noShowCode: optionalText(12),
  notes,
  status: activeStatus,
});

export const payerSchema = z.object({
  name: text(),
  type: choice([
    'MEDICAID',
    'MEDICARE',
    'MANAGED_CARE',
    'BROKER',
    'FACILITY',
    'PRIVATE_PAY',
    'OTHER',
  ]),
  payerIdentifier: optionalText(40),
  requiresAuthorization: z.boolean(),
  rateScheduleId: optionalReference,
  contact: optionalText(),
  phone: optionalPhone,
  email: optionalEmail,
  mailingAddress: optionalText(300),
  paysNoShow: z.boolean(),
  noShowMinWaitMinutes: optionalWholeNumber(0, 240),
  noShowWaitFrom: choice(['WINDOW_OPEN', 'ARRIVAL']),
  noShowLateGraceMinutes: wholeNumber(0, 240),
  noShowEvidence: choice(['NONE', 'LOCATION', 'CONTACT_ATTEMPT', 'BOTH']),
  noShowWithoutArrival: choice(['NEVER', 'WITH_APPROVAL', 'ALWAYS']),
  claimType: choice(CLAIM_TYPES),
  claimPlaceOfService: z
    .string()
    .trim()
    .regex(/^\d{2}$/),
  claimPerDay: z.boolean(),
  claimPlaceLetters: z.boolean(),
  claimNightModifier: z.boolean(),
  claimAddresses: z.boolean(),
  claimTimes: z.boolean(),
  claimNeedsReferrer: z.boolean(),
  claimDefaultDiagnosis: optionalText(40).refine(
    (value) => value === null || parseDiagnoses(value) !== null,
    { message: 'invalid_diagnosis' },
  ),
  claimProviderNumber: optionalText(50),
  billingNotes: notes,
  status: activeStatus,
});

/** Takes the place of the rate schedule of the payer for one level of service. */
export const levelRateSchema = z.object({
  payerId: reference,
  levelOfServiceId: reference,
  rateScheduleId: reference,
});

export const memberSchema = z.object({
  firstName: text(60),
  middleName: optionalText(60),
  lastName: text(60),
  memberNumber: optionalText(40),
  birthDate,
  sex: choice(['FEMALE', 'MALE', 'UNKNOWN']),
  language: optionalText(40),
  phone: optionalPhone,
  mobile: optionalPhone,
  ...address,
  mailingAddress: optionalText(300),
  levelOfServiceId: optionalReference,
  weightLb: optionalWholeNumber(1, 1500),
  requiresAttendant: z.boolean(),
  escorts: wholeNumber(0, 10),
  careAttendants: wholeNumber(0, 10),
  mobilityNotes: notes,
  homeFacilityId: optionalReference,
  payerId: optionalReference,
  policyNumber: optionalText(40),
  alert: optionalText(300),
  privateComment: notes,
  medicalNotes: notes,
  status: activeStatus,
});

export const authorizationSchema = z
  .object({
    memberId: reference,
    payerId: reference,
    number: text(60),
    /** The payer gave no number, so claims do not have it. */
    isOwnNumber: z.boolean(),
    levelOfServiceId: optionalReference,
    validFrom: date,
    validTo: date,
    tripsAuthorized: optionalWholeNumber(1, 10_000),
    diagnosisCodes: optionalText(200),
    referrerFirstName: optionalText(35),
    referrerLastName: optionalText(60),
    referrerNpi: optionalText(20)
      .transform((value) => value?.replace(/[\s-]/g, '') ?? null)
      .refine((value) => value === null || isNpi(value), { message: 'invalid_npi' }),
    ambulanceReason: choice([
      'NO_AMBULANCE',
      ...(Object.keys(AMBULANCE_REASONS) as AmbulanceReason[]),
    ]),
    /** Names with commas, because secret fields are texts. */
    ambulanceConditions: optionalText(200)
      .refine((value) => value === null || parseConditions(value) !== null, { message: 'invalid' })
      .transform((value) => (value === null ? null : (parseConditions(value) ?? []).join(','))),
    stretcherPurpose: optionalText(80),
    notes,
  })
  .refine((value) => inOrder(value.validFrom, value.validTo), {
    path: ['validTo'],
    message: 'end_before_start',
  });

export const maintenanceSchema = z
  .object({
    vehicleId: reference,
    doneOn: pastDate,
    service: text(160),
    odometer: optionalOdometer,
    cost: optionalMoney,
    vendor: optionalText(),
    nextDueOn: optionalDate,
    nextDueOdometer: optionalOdometer,
    notes,
  })
  .refine((value) => inOrder(value.doneOn, value.nextDueOn), {
    path: ['nextDueOn'],
    message: 'end_before_start',
  });

/** Larger than any van or minibus tank. */
const MAX_GALLONS = 150;
/** Outside these limits one of the two numbers is a typing mistake. */
const GALLON_PRICE = { min: 0.5, max: 15 };

export const fuelSchema = z
  .object({
    vehicleId: reference,
    driverId: optionalReference,
    filledOn: pastDate,
    gallons: quantity.refine((value) => Number(value) > 0 && Number(value) <= MAX_GALLONS, {
      message: 'unlikely_amount',
    }),
    cost: money,
    odometer: optionalOdometer,
    station: optionalText(),
    notes,
  })
  .refine(
    ({ gallons, cost }) => {
      const price = Number(cost) / Number(gallons);
      return price >= GALLON_PRICE.min && price <= GALLON_PRICE.max;
    },
    { path: ['cost'], message: 'unlikely_price' },
  );

export const incidentSchema = z.object({
  happenedOn: pastDate,
  vehicleId: optionalReference,
  driverId: optionalReference,
  type: choice([
    'COLLISION',
    'BREAKDOWN',
    'MEDICAL_EMERGENCY',
    'PASSENGER_INJURY',
    'VEHICLE_DAMAGE',
    'DRIVER_ABSENT',
    'DELAY',
    'COMPLAINT',
    'EQUIPMENT_FAILURE',
    'OTHER',
  ]),
  severity: choice(SEVERITIES),
  description: text(NOTES),
  actionTaken: notes,
  reportedTo: optionalText(),
  status: choice(['OPEN', 'RESOLVED']),
});

/** What a run has in common with its template. An end before the start means the next day. */
const runFields = {
  name: text(60),
  startTime: clockTime,
  endTime: clockTime,
  breaks,
  unitId: optionalReference,
  driverId: optionalReference,
  vehicleId: optionalReference,
  attendants: wholeNumber(0, 5),
  vehicleGroupId: optionalReference,
  garageId: optionalReference,
  notes,
};
function checkBreaks(
  run: { startTime: string; endTime: string; breaks: readonly string[] },
  context: z.RefinementCtx,
): void {
  const message = breakProblem(run.startTime, run.endTime, run.breaks);
  if (message !== null) {
    context.addIssue({ code: 'custom', path: ['breaks'], message });
  }
}

/** One working day of one driver and vehicle. */
export const runSchema = z
  .object({
    ...runFields,
    serviceDate: date,
    status: choice(['PLANNED', 'ACTIVE', 'FINISHED', 'CANCELLED']),
  })
  .superRefine(checkBreaks);

/** Permanent number for dispatching, with the driver and vehicle that usually work under it. */
export const unitSchema = z.object({
  number: text(20),
  driverId: optionalReference,
  vehicleId: optionalReference,
  garageId: optionalReference,
  notes,
  status: activeStatus,
});

const period = { validFrom: date, validTo: optionalDate };
function checkPeriod(
  { validFrom, validTo }: { validFrom: string; validTo: string | null },
  context: z.RefinementCtx,
): void {
  if (!inOrder(validFrom, validTo)) {
    context.addIssue({ code: 'custom', path: ['validTo'], message: 'end_before_start' });
  }
}

/** Creates the same run on the chosen weekdays. */
export const runScheduleSchema = z
  .object({
    ...runFields,
    /** Automatic ones create their runs every night, manual ones only when somebody asks. */
    creation: choice(['AUTOMATIC', 'MANUAL']),
    weekdays,
    ...period,
    status: activeStatus,
  })
  .superRefine((schedule, context) => {
    checkPeriod(schedule, context);
    checkBreaks(schedule, context);
  });

/** Creates the same trip on the chosen weekdays, for example for dialysis. */
export const standingOrderSchema = z
  .object({
    ...rideFields,
    weekdays,
    ...period,
    pickupTime: clockTime,
    returnTrip: choice(RETURN_TRIPS),
    returnTime: optionalTime,
    status: activeStatus,
  })
  .superRefine((order, context) => {
    checkPeriod(order, context);
    checkAppointment(order, context);
    checkReturn(order, context);
  });

export const expenseSchema = z.object({
  spentOn: pastDate,
  category: choice([
    'INSURANCE',
    'TOLLS',
    'PARKING',
    'CLEANING',
    'SUPPLIES',
    'TRAINING',
    'FINES',
    'OTHER',
  ]),
  amount: money.refine((value) => Number(value) > 0, { message: 'unlikely_amount' }),
  vehicleId: optionalReference,
  driverId: optionalReference,
  vendor: optionalText(),
  notes,
});
