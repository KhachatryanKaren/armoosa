import { addressLine } from '@armoosa/domain';
import type { FieldSpec } from '@/features/records/forms';
import { plain } from './columns';
import type { ImportShape } from './shape';
import type { ImportRow } from './values';

const SIDES = ['pickup', 'dropoff'] as const;
type Side = (typeof SIDES)[number];

const SIDE_NAMES: Readonly<Record<Side, readonly string[]>> = {
  pickup: ['pickup', 'pu', 'origin', 'from', 'start'],
  dropoff: ['dropoff', 'do', 'destination', 'dest', 'to', 'end', 'delivery'],
};
const ADDRESS_PARTS: Readonly<Record<string, readonly string[]>> = {
  Address: ['address', 'address1', 'addressline1', 'street', 'streetaddress', 'location', ''],
  Unit: ['unit', 'apt', 'suite', 'address2', 'addressline2'],
  City: ['city'],
  State: ['state', 'st'],
  Zip: ['zip', 'zipcode', 'postalcode'],
};
const PERSON_WORDS = ['member', 'patient', 'passenger', 'client', 'rider', 'recipient'];
const ofPerson = (...titles: readonly string[]) => [
  ...titles,
  ...PERSON_WORDS.flatMap((person) => titles.map((title) => `${person}${title}`)),
];

const spec = (type: FieldSpec['type'], ...names: readonly string[]): FieldSpec[] =>
  names.map((name) => ({ name, type }));
const addressFields = (side: Side) => Object.keys(ADDRESS_PARTS).map((part) => `${side}${part}`);

/** The trips of a broker, a clinic or another payer. Every sender has its own titles. */
export const LISTED_TRIPS: ImportShape = {
  fields: [
    ...spec('text', 'payerTripNumber', 'tripLeg', 'listStatus'),
    ...spec('date', 'serviceDate'),
    ...spec('time', 'pickupTime', 'appointmentTime'),
    ...spec('text', 'firstName', 'middleName', 'lastName', 'memberNumber'),
    ...spec('date', 'birthDate'),
    ...spec('text', 'phone', ...addressFields('pickup'), 'pickupLabel'),
    ...spec('text', ...addressFields('dropoff'), 'dropoffLabel', 'levelOfServiceId'),
    ...spec('money', 'payerMiles'),
    ...spec('number', 'escorts', 'careAttendants'),
    ...spec('area', 'notes'),
  ],
  needed: ['serviceDate', 'firstName', 'lastName', 'pickupAddress', 'dropoffAddress'],
  usual: { escorts: 0, careAttendants: 0 },
  options: {},
  alsoCalled: {
    payerTripNumber: [
      'tripnumber',
      'tripid',
      'tripno',
      'trip',
      'confirmation',
      'confirmationnumber',
      'job',
      'jobid',
      'jobnumber',
      'rideid',
      'reservation',
      'reservationid',
      'reservationnumber',
    ],
    tripLeg: ['leg', 'legid', 'legnumber', 'ab'],
    listStatus: ['status', 'tripstatus'],
    serviceDate: [
      'tripdate',
      'servicedate',
      'dateofservice',
      'dos',
      'appointmentdate',
      'apptdate',
      'pickupdate',
      'ridedate',
      'traveldate',
    ],
    pickupTime: [
      'putime',
      'requestedpickuptime',
      'scheduledpickuptime',
      'scheduledpickup',
      'estimatedpickuptime',
      'readytime',
    ],
    appointmentTime: ['appttime', 'appointment', 'appt', 'dropofftime', 'dotime', 'arrivaltime'],
    firstName: ofPerson('firstname', 'first', 'fname'),
    middleName: ofPerson('middlename', 'middleinitial', 'mi'),
    lastName: ofPerson('lastname', 'last', 'lname'),
    memberNumber: [
      ...ofPerson('id', 'number', 'no', 'idnumber'),
      'medicaidid',
      'medicaidnumber',
      'medicaid',
      'cin',
    ].filter((title) => !['id', 'number', 'no'].includes(title)),
    birthDate: ofPerson('dob', 'dateofbirth', 'birthdate', 'birthday'),
    phone: ofPerson('phone', 'phonenumber', 'phone1', 'telephone', 'mobile', 'cellphone'),
    ...Object.fromEntries(
      SIDES.flatMap((side) =>
        Object.entries(ADDRESS_PARTS).map(([part, words]) => [
          `${side}${part}`,
          SIDE_NAMES[side].flatMap((name) => words.map((word) => `${name}${word}`)),
        ]),
      ),
    ),
    levelOfServiceId: [
      'los',
      'service',
      'servicelevel',
      'servicetype',
      'mobility',
      'mobilitytype',
      'transporttype',
      'transportationtype',
      'transportmode',
      'vehicletype',
      'spacetype',
      'levelofcare',
    ],
    payerMiles: [
      'miles',
      'mileage',
      'distance',
      'tripmiles',
      'loadedmiles',
      'estimatedmiles',
      'estmiles',
      'approvedmiles',
      'authorizedmiles',
    ],
    escorts: ['escort', 'companions', 'companion', 'additionalpassengers', 'numberofescorts'],
    careAttendants: ['attendant', 'attendants', 'pca', 'aide'],
    notes: [
      'note',
      'comment',
      'comments',
      'tripnotes',
      'instructions',
      'specialinstructions',
      'remarks',
    ],
  },
};

/** Words for a service, as a key: `W/C` and `wc` are the same. */
export const wordOf = (row: ImportRow): string => {
  const { levelOfServiceId: word } = row.values;
  return typeof word === 'string' ? plain(word) : '';
};

const SERVICE_WORDS: readonly { readonly word: RegExp; readonly name: RegExp }[] = [
  { word: /^(wheelchair.*|whlchr|wchair|wc\w?|wh?c|wch\w*|wav|w)$/, name: /wheelchair/ },
  { word: /^(ambulatory.*|ambul|amb|a|curbtocurb|walk\w*|sedan)$/, name: /ambulatory/ },
  { word: /^(stretcher.*|gurney.*|str|gur|litter|s)$/, name: /stretcher|gurney/ },
];

interface Service {
  readonly id: string;
  readonly name: string;
}

/** The service with this name, or the only one that the usual short word can mean. */
export function guessService(word: string, services: readonly Service[]): string {
  const same = services.find(({ name }) => plain(name) === word);
  if (same !== undefined || word === '') {
    return same?.id ?? '';
  }
  const pattern = SERVICE_WORDS.find((known) => known.word.test(word))?.name;
  const fitting = services.filter(({ name }) => pattern?.test(plain(name)) === true);
  const exact = fitting.filter(({ name }) =>
    ['wheelchair', 'ambulatory', 'stretcher', 'gurney'].includes(plain(name)),
  );
  const [only, ...others] = exact.length > 0 ? exact : fitting;
  return only !== undefined && others.length === 0 ? only.id : '';
}

const WILL_CALL = /^(wc|will ?call|call)$/;
/** Many brokers write one minute before midnight when the passenger will call. */
const isWillCall = (time: unknown) =>
  typeof time === 'string' &&
  (time === '23:59' ||
    WILL_CALL.test(
      time
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, '')
        .trim(),
    ));

const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** Two decimals are enough. Zero means that the payer has not counted them. */
const milesOf = (text: string) =>
  /^\d*\.?\d+$/.test(text) ? Number(Number(text).toFixed(2)).toString().replace(/^0$/, '') : text;
const CLOCK = /^(\d\d):(\d\d)$/;

/** The time some minutes earlier on the same day, or `null` when there is none. */
export function earlier(time: string, minutes: number): string | null {
  const match = CLOCK.exec(time);
  const start = match === null ? -1 : Number(match[1]) * 60 + Number(match[2]) - minutes;
  return start < 0
    ? null
    : [Math.floor(start / 60), start % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

interface Rules {
  /** Our service for every word of the file. */
  readonly services: Readonly<Record<string, string>>;
  /** For trips that have only the time of the appointment. */
  readonly minutesBefore: number;
}

const hasAppointmentOnly = ({ values }: ImportRow) =>
  textOf(values.pickupTime) === '' && !['', '00:00'].includes(textOf(values.appointmentTime));
export const countAppointmentOnly = (rows: readonly ImportRow[]) =>
  rows.filter(hasAppointmentOnly).length;

/** What the API expects. Nothing is corrected silently: a text that does not fit stays. */
export function toListedTrip(
  row: ImportRow,
  { services, minutesBefore }: Rules,
): Record<string, unknown> {
  const { values } = row;
  // Some lists write midnight when there is no appointment.
  const appointmentTime = ['', '00:00'].includes(textOf(values.appointmentTime))
    ? null
    : values.appointmentTime;
  const number = textOf(values.payerTripNumber);
  const leg = textOf(values.tripLeg);
  const willCall =
    isWillCall(values.pickupTime) || (textOf(values.pickupTime) === '' && appointmentTime === null);
  const pickupTime = hasAppointmentOnly(row)
    ? earlier(textOf(appointmentTime), minutesBefore)
    : values.pickupTime;
  const address = (side: Side) => {
    const part = (name: string) => textOf(values[`${side}${name}`]) || null;
    const street = part('Address');
    return street === null
      ? ''
      : addressLine({
          street,
          unit: part('Unit'),
          city: part('City'),
          state: part('State'),
          zip: part('Zip'),
        });
  };
  return {
    payerTripNumber: [number, leg].filter(Boolean).join('-') || null,
    isCancelled: /cancel|cxl|void/i.test(textOf(values.listStatus)),
    serviceDate: values.serviceDate,
    willCall,
    pickupTime: willCall ? null : pickupTime,
    appointmentTime,
    firstName: values.firstName ?? '',
    middleName: values.middleName,
    lastName: values.lastName ?? '',
    memberNumber: values.memberNumber,
    birthDate: values.birthDate,
    phone: values.phone,
    pickupLabel: values.pickupLabel,
    pickupAddress: address('pickup'),
    dropoffLabel: values.dropoffLabel,
    dropoffAddress: address('dropoff'),
    levelOfServiceId: services[wordOf(row)] || null,
    payerMiles: milesOf(textOf(values.payerMiles).replace(/mi(les)?\.?$/i, '')),
    escorts: values.escorts,
    careAttendants: values.careAttendants,
    notes: values.notes,
  };
}
