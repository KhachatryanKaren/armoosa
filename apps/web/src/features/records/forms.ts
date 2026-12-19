import type { RecordKind } from '@armoosa/contracts';
import { AMBULANCE_CONDITIONS, sortBreaks } from '@armoosa/domain';

export type FieldType =
  | 'text'
  | 'area'
  | 'number'
  | 'money'
  | 'date'
  | 'time'
  | 'choice'
  | 'check'
  | 'reference'
  | 'color'
  | 'weekdays'
  | 'breaks'
  /** Several of the `options`. The API has their names in one text, with commas. */
  | 'several'
  /** Counts down to zero. Only in lists. */
  | 'left';

export interface FieldSpec {
  readonly name: string;
  readonly type: FieldType;
  /** A future date that is worth a warning when it is near or over. */
  readonly deadline?: boolean;
  readonly options?: readonly string[];
  /** Two places of the row, or the whole row. Long texts always get the whole row. */
  readonly width?: 'double' | 'full';
  /** Another label or hint than the one with the name of the field. */
  readonly label?: string;
  readonly hint?: string;
  /** Not asked for a new record, because it always starts the same. */
  readonly onlySaved?: boolean;
}

interface FormSection {
  readonly title: string;
  readonly fields: readonly FieldSpec[];
  /** Only for the office. Shown with a lock. */
  readonly isPrivate?: boolean;
}

interface RecordForm {
  /** Three fields in a row, for a long form. */
  readonly isWide?: boolean;
  readonly sections: readonly FormSection[];
  /** Fields or `JOINED` columns shown in the list. The first one opens the record. */
  readonly columns: readonly string[];
  /** Columns that the API counts. They are not in the form. */
  readonly counted?: readonly FieldSpec[];
  /** Values of a new record. Everything else starts empty. */
  readonly defaults: Readonly<Record<string, string | boolean>>;
}

const of =
  (type: FieldType) =>
  (...names: string[]): FieldSpec[] =>
    names.map((name) => ({ name, type }));

const text = of('text');
const area = of('area');
const number = of('number');
const money = of('money');
const date = of('date');
const choice = of('choice');
const check = of('check');
const reference = of('reference');
const time = of('time');
const weekdays = of('weekdays');
const several = (name: string, options: readonly string[]): FieldSpec[] => [
  { name, type: 'several', options },
];
const deadline = (...names: string[]): FieldSpec[] =>
  names.map((name) => ({ name, type: 'date', deadline: true }));
const section = (title: string, ...fields: FieldSpec[][]): FormSection => ({
  title,
  fields: fields.flat(),
});

/** The crew and the car of a run, in the order in which they fill in each other. */
const CREW = [
  ...reference('driverId', 'vehicleId'),
  ...number('attendants'),
  ...reference('vehicleGroupId', 'garageId'),
];
const HOURS: FieldSpec[] = [...time('startTime', 'endTime'), { name: 'breaks', type: 'breaks' }];

const wide = (name: string, width: 'double' | 'full'): FieldSpec[] => [
  { name, type: 'text', width },
];

const ADDRESS = [...wide('street', 'double'), ...text('unit', 'city', 'state', 'zip')];
const ACTIVE = { status: 'ACTIVE' };
const placeFields = (side: 'pickup' | 'dropoff') => [
  reference(`${side}FacilityId`),
  wide(`${side}Label`, 'full'),
  wide(`${side}Address`, 'full'),
];

export const RECORD_FORMS: Readonly<Record<RecordKind, RecordForm>> = {
  members: {
    isWide: true,
    columns: [
      'member',
      'birthDate',
      'memberNumber',
      'phone',
      'levelOfServiceId',
      'payerId',
      'status',
    ],
    defaults: {
      ...ACTIVE,
      sex: 'UNKNOWN',
      requiresAttendant: false,
      escorts: '0',
      careAttendants: '0',
    },
    sections: [
      section(
        'identity',
        text('firstName', 'middleName', 'lastName', 'memberNumber'),
        date('birthDate'),
        choice('sex'),
        text('language'),
        choice('status'),
      ),
      section('contact', text('phone', 'mobile'), ADDRESS, wide('mailingAddress', 'full')),
      section(
        'transport',
        reference('levelOfServiceId'),
        number('weightLb'),
        check('requiresAttendant'),
        number('escorts', 'careAttendants'),
        area('mobilityNotes'),
      ),
      section('coverage', reference('payerId'), text('policyNumber'), reference('homeFacilityId')),
      section('alerts', wide('alert', 'full')),
      { ...section('staffOnly', area('privateComment', 'medicalNotes')), isPrivate: true },
    ],
  },
  drivers: {
    columns: ['driver', 'phone', 'usualVehicleId', 'licenseExpiresOn', 'status', 'driverApp'],
    counted: of('check')('hasLogin'),
    defaults: { ...ACTIVE, urgentButton: true },
    sections: [
      section(
        'identity',
        text('firstName', 'lastName', 'employeeNumber'),
        choice('status'),
        text('phone', 'email'),
        date('hiredOn'),
      ),
      section('license', text('licenseNumber', 'licenseClass'), deadline('licenseExpiresOn')),
      section(
        'assignment',
        reference('homeGarageId', 'usualVehicleId'),
        check('urgentButton'),
        area('notes'),
      ),
    ],
  },
  driverCredentials: {
    columns: ['type', 'driverId', 'reference', 'issuedOn', 'expiresOn'],
    defaults: {},
    sections: [
      section(
        'details',
        reference('driverId'),
        choice('type'),
        text('reference', 'issuedBy'),
        date('issuedOn'),
        deadline('expiresOn'),
        area('notes'),
      ),
    ],
  },
  vehicles: {
    columns: [
      'fleetNumber',
      'plate',
      'capacity',
      'hasLift',
      'groupId',
      'garageId',
      'inspectionDueOn',
      'status',
    ],
    defaults: {
      ...ACTIVE,
      fuelType: 'GASOLINE',
      hasLift: false,
      ambulatorySeats: '0',
      wheelchairPositions: '0',
      stretcherPositions: '0',
    },
    sections: [
      section(
        'identity',
        text('fleetNumber', 'plate', 'make', 'model'),
        number('year'),
        text('vin'),
        choice('status'),
      ),
      section(
        'capacity',
        number('ambulatorySeats', 'wheelchairPositions', 'stretcherPositions'),
        check('hasLift'),
      ),
      section(
        'assignment',
        reference('groupId', 'garageId'),
        number('odometer'),
        choice('fuelType'),
      ),
      section(
        'compliance',
        deadline('insuranceExpiresOn', 'registrationExpiresOn', 'inspectionDueOn'),
        area('notes'),
      ),
    ],
  },
  vehicleConfigurations: {
    columns: [
      'name',
      'vehicleId',
      'ambulatorySeats',
      'wheelchairPositions',
      'stretcherPositions',
      'maxOccupancy',
    ],
    defaults: { ambulatorySeats: '0', wheelchairPositions: '0', stretcherPositions: '0' },
    sections: [
      section('details', reference('vehicleId'), text('name')),
      section(
        'capacity',
        number('ambulatorySeats', 'wheelchairPositions', 'stretcherPositions', 'maxOccupancy'),
      ),
    ],
  },
  garages: {
    columns: ['name', 'type', 'address', 'spaces'],
    defaults: { type: 'GARAGE' },
    sections: [
      section('details', text('name'), choice('type'), number('spaces')),
      section('address', ADDRESS),
      section('contact', text('contact', 'phone', 'hours'), area('notes')),
    ],
  },
  vehicleGroups: {
    columns: ['name', 'color', 'notes'],
    defaults: { color: '#5f5f69' },
    sections: [section('details', text('name'), of('color')('color'), area('notes'))],
  },
  facilities: {
    columns: ['name', 'type', 'address', 'phone', 'status'],
    defaults: ACTIVE,
    sections: [
      section('details', text('name'), choice('type', 'status'), number('stopMinutes')),
      section('address', ADDRESS),
      section('contact', text('contact', 'phone', 'hours', 'claimLetter'), area('notes')),
    ],
  },
  levelsOfService: {
    columns: [
      'name',
      'code',
      'positionType',
      'capacityUnits',
      'requiresLift',
      'requiresAttendant',
      'status',
    ],
    defaults: {
      ...ACTIVE,
      capacityUnits: '1',
      sortOrder: '0',
      requiresLift: false,
      requiresAttendant: false,
    },
    sections: [
      section(
        'details',
        text('name', 'code'),
        choice('positionType'),
        number('capacityUnits', 'maxWeightLb', 'sortOrder'),
        choice('status'),
        check('requiresLift', 'requiresAttendant', 'isAmbulance'),
      ),
    ],
  },
  noShowReasons: {
    columns: ['label', 'code', 'billable', 'status'],
    defaults: { ...ACTIVE, billable: false, sortOrder: '0' },
    sections: [
      section(
        'details',
        text('label', 'code'),
        number('sortOrder'),
        choice('status'),
        check('billable'),
      ),
    ],
  },
  payers: {
    columns: ['name', 'type', 'requiresAuthorization', 'rateScheduleId', 'phone', 'status'],
    defaults: {
      ...ACTIVE,
      requiresAuthorization: false,
      paysNoShow: false,
      noShowWaitFrom: 'WINDOW_OPEN',
      noShowLateGraceMinutes: '0',
      noShowEvidence: 'NONE',
      noShowWithoutArrival: 'NEVER',
      claimType: 'NO_CLAIMS',
      claimPlaceOfService: '41',
      claimPerDay: false,
      claimPlaceLetters: false,
      claimNightModifier: false,
      claimAddresses: true,
      claimTimes: true,
      claimNeedsReferrer: false,
    },
    sections: [
      section(
        'details',
        text('name'),
        choice('type'),
        text('payerIdentifier'),
        reference('rateScheduleId'),
        choice('status'),
        check('requiresAuthorization'),
      ),
      section('contact', text('contact', 'phone', 'email'), [
        { name: 'mailingAddress', type: 'text', width: 'full', hint: 'payerMailingAddress' },
      ]),
      section(
        'noShow',
        check('paysNoShow'),
        number('noShowMinWaitMinutes'),
        choice('noShowWaitFrom'),
        number('noShowLateGraceMinutes'),
        choice('noShowEvidence', 'noShowWithoutArrival'),
      ),
      section(
        'claims',
        choice('claimType'),
        text('claimPlaceOfService', 'claimProviderNumber', 'claimDefaultDiagnosis'),
        check(
          'claimPerDay',
          'claimAddresses',
          'claimTimes',
          'claimNeedsReferrer',
          'claimPlaceLetters',
          'claimNightModifier',
        ),
      ),
      section('notes', area('billingNotes')),
    ],
  },
  levelRates: {
    columns: ['payerId', 'levelOfServiceId', 'rateScheduleId'],
    defaults: {},
    sections: [section('details', reference('payerId', 'levelOfServiceId', 'rateScheduleId'))],
  },
  rateSchedules: {
    columns: ['name', 'baseFare', 'perLoadedMile', 'perWaitMinute', 'noShowFee', 'status'],
    defaults: {
      ...ACTIVE,
      baseFare: '0',
      perLoadedMile: '0',
      perDeadheadMile: '0',
      minimumFare: '0',
      freeWaitMinutes: '0',
      perWaitMinute: '0',
      noShowFee: '0',
      lateCancelFee: '0',
      escortFee: '0',
      mileRounding: 'EXACT',
      waitBlockMinutes: '1',
    },
    sections: [
      section('details', text('name'), choice('status')),
      section(
        'prices',
        money('baseFare', 'minimumFare', 'perLoadedMile', 'perDeadheadMile'),
        choice('mileRounding'),
        number('freeWaitMinutes'),
        money('perWaitMinute'),
        number('waitBlockMinutes'),
        money('escortFee', 'noShowFee', 'lateCancelFee'),
      ),
      section(
        'billingCodes',
        text('baseCode', 'mileageCode', 'deadheadCode', 'waitCode', 'escortCode', 'noShowCode'),
        area('notes'),
      ),
    ],
  },
  authorizations: {
    columns: ['memberId', 'number', 'payerId', 'validTo', 'authorizedTrips', 'validity'],
    counted: of('left')('tripsLeft'),
    defaults: { isOwnNumber: false, ambulanceReason: 'NO_AMBULANCE' },
    sections: [
      section(
        'details',
        reference('memberId', 'payerId'),
        text('number'),
        check('isOwnNumber'),
        reference('levelOfServiceId'),
        date('validFrom'),
        date('validTo'),
        number('tripsAuthorized'),
        text('diagnosisCodes'),
        area('notes'),
      ),
      section('referrer', text('referrerFirstName', 'referrerLastName', 'referrerNpi')),
      section(
        'ambulance',
        choice('ambulanceReason'),
        text('stretcherPurpose'),
        several('ambulanceConditions', Object.keys(AMBULANCE_CONDITIONS)),
      ),
    ],
  },
  maintenance: {
    columns: ['doneOn', 'vehicleId', 'service', 'cost', 'vendor', 'nextDueOn'],
    defaults: {},
    sections: [
      section(
        'details',
        reference('vehicleId'),
        date('doneOn'),
        text('service', 'vendor'),
        money('cost'),
        number('odometer'),
        deadline('nextDueOn'),
        number('nextDueOdometer'),
        area('notes'),
      ),
    ],
  },
  fuel: {
    columns: ['filledOn', 'vehicleId', 'driverId', 'gallons', 'cost', 'odometer', 'station'],
    defaults: {},
    sections: [
      section(
        'details',
        reference('vehicleId', 'driverId'),
        date('filledOn'),
        text('gallons'),
        money('cost'),
        number('odometer'),
        text('station'),
        area('notes'),
      ),
    ],
  },
  incidents: {
    columns: ['description', 'happenedOn', 'type', 'severity', 'vehicleId', 'driverId', 'status'],
    defaults: { status: 'OPEN', severity: 'LOW' },
    sections: [
      section(
        'details',
        date('happenedOn'),
        choice('type', 'severity', 'status'),
        reference('vehicleId', 'driverId'),
        area('description', 'actionTaken'),
        text('reportedTo'),
      ),
    ],
  },
  runs: {
    columns: ['name', 'unitId', 'runDate', 'workHours', 'driverId', 'vehicleId', 'status'],
    defaults: { status: 'PLANNED', attendants: '0', startTime: '07:00', endTime: '15:00' },
    sections: [
      section(
        'details',
        [{ name: 'unitId', type: 'reference', hint: 'unitOfRun' }],
        text('name'),
        [{ name: 'serviceDate', type: 'date', label: 'runDate' }],
        CREW,
        [{ name: 'status', type: 'choice', onlySaved: true }],
      ),
      section('hours', HOURS, area('notes')),
    ],
  },
  units: {
    columns: ['number', 'driverId', 'vehicleId', 'garageId', 'status'],
    defaults: ACTIVE,
    sections: [
      section('details', text('number'), choice('status')),
      section('usual', reference('driverId', 'vehicleId', 'garageId'), area('notes')),
    ],
  },
  standingOrders: {
    columns: [
      'memberId',
      'weekdays',
      'pickupTime',
      'appointmentTime',
      'destination',
      'wayBack',
      'status',
    ],
    defaults: { ...ACTIVE, returnTrip: 'NONE', escorts: '0', careAttendants: '0' },
    sections: [
      section('who', reference('memberId'), choice('status')),
      section('days', weekdays('weekdays'), date('validFrom'), deadline('validTo')),
      section('when', time('pickupTime', 'appointmentTime'), number('windowMinutes')),
      section('back', choice('returnTrip'), time('returnTime')),
      section('pickup', ...placeFields('pickup')),
      section('dropoff', ...placeFields('dropoff')),
      section(
        'coverage',
        reference('levelOfServiceId', 'payerId', 'authorizationId'),
        number('escorts', 'careAttendants'),
        area('notes'),
      ),
    ],
  },
  runSchedules: {
    columns: ['name', 'creation', 'weekdays', 'workHours', 'driverId', 'unitId', 'status'],
    defaults: {
      ...ACTIVE,
      creation: 'AUTOMATIC',
      attendants: '0',
      startTime: '07:00',
      endTime: '15:00',
    },
    sections: [
      section('details', wide('name', 'full'), choice('creation', 'status')),
      section('days', weekdays('weekdays'), date('validFrom'), deadline('validTo')),
      section('hours', HOURS),
      section(
        'assignment',
        [{ name: 'unitId', type: 'reference', hint: 'unitOfRun' }],
        CREW,
        area('notes'),
      ),
    ],
  },
  expenses: {
    columns: ['category', 'spentOn', 'amount', 'vehicleId', 'driverId', 'vendor'],
    defaults: {},
    sections: [
      section(
        'details',
        choice('category'),
        date('spentOn'),
        money('amount'),
        text('vendor'),
        reference('vehicleId', 'driverId'),
        area('notes'),
      ),
    ],
  },
};

export const fieldsOf = (kind: RecordKind): FieldSpec[] =>
  RECORD_FORMS[kind].sections.flatMap(({ fields }) => fields);

export type FormValues = Record<string, string | boolean | string[]>;

/** The breaks of a run or a template, in the order of its shift. */
export const breaksOf = (item: Readonly<Record<string, unknown>> = {}): string[] =>
  Array.isArray(item.breaks) ? sortBreaks(String(item.startTime), item.breaks.map(String)) : [];

/** Texts for the form. Missing values become empty fields. */
export function toFormValues(
  kind: RecordKind,
  item?: Readonly<Record<string, unknown>>,
): FormValues {
  const values: FormValues = {};
  for (const { name, type } of fieldsOf(kind)) {
    const value = item === undefined ? RECORD_FORMS[kind].defaults[name] : item[name];
    if (type === 'check') {
      values[name] = value === true;
    } else if (type === 'weekdays') {
      values[name] = Array.isArray(value) ? value.map(String) : [];
    } else if (type === 'breaks') {
      values[name] = breaksOf(item);
    } else if (type === 'several') {
      values[name] = typeof value === 'string' && value !== '' ? value.split(',') : [];
    } else {
      values[name] = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    }
  }
  return values;
}

/** Values for the API. An empty field means "no value". */
export function fromFormValues(kind: RecordKind, values: FormValues): Record<string, unknown> {
  return Object.fromEntries(
    fieldsOf(kind).map(({ name, type }): [string, unknown] => {
      const value = values[name];
      if (Array.isArray(value)) {
        return [name, type === 'several' ? value.join(',') : value];
      }
      if (typeof value !== 'string') {
        return [name, value === true];
      }
      const clean = value.trim();
      if (clean === '') {
        // Required texts and choices must fail as "empty", not as "wrong type".
        return [name, type === 'text' || type === 'area' ? '' : null];
      }
      return [name, type === 'number' ? Number(clean) : clean];
    }),
  );
}
