import { fromHundredths, toHundredths, type ChargeLine, type ChargeLineType } from './charges.js';
import { US_STATES } from './states.js';

/** Which kind of insurance a payer is for a claim. `NO_CLAIMS` gets invoices only. */
export const CLAIM_TYPES = [
  'NO_CLAIMS',
  'CLAIM_MEDICAID',
  'CLAIM_MEDICARE',
  'CLAIM_HMO',
  'CLAIM_COMMERCIAL',
  'CLAIM_OTHER',
] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

/**
 * Whether a file can correct or cancel a claim. Medicare refuses every claim that is not an
 * original. It must be asked to open a claim again.
 */
export const takesClaimChanges = (type: ClaimType): boolean => type !== 'CLAIM_MEDICARE';

/** How a sender or receiver of claim files is identified. */
export const CLAIM_ID_TYPES = ['MUTUAL', 'TAX_ID', 'DUNS'] as const;
export type ClaimIdType = (typeof CLAIM_ID_TYPES)[number];

/** `TEST` is only for trying out a connection: the payer does not pay it. */
export const CLAIM_BATCH_STATES = ['TEST', 'READY', 'SENT', 'CANCELLED'] as const;
export type ClaimBatchState = (typeof CLAIM_BATCH_STATES)[number];

export interface ClaimAddress {
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly state: string;
  /** Five digits, or nine with a hyphen. */
  readonly zip: string;
}

/** The company as the sender and receiver of the money. */
export interface ClaimSetup {
  readonly name: string | null;
  readonly npi: string | null;
  readonly taxId: string | null;
  readonly taxonomy: string | null;
  readonly street: string | null;
  readonly unit: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly zip: string | null;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly submitterIdType: ClaimIdType;
  readonly submitterId: string | null;
  readonly receiverIdType: ClaimIdType;
  readonly receiverId: string | null;
  readonly receiverName: string | null;
  readonly signaturesOnFile: boolean;
}

/** Transport for patients that is not an ambulance: "Non-emergency Medical Transport (VAN)". */
export const NEMT_TAXONOMY = '343900000X';

/** Why an ambulance went to this place, with the code of X12. The payer wants exactly one. */
export const AMBULANCE_REASONS = {
  NEAREST_FACILITY: 'A',
  PREFERRED_DOCTOR: 'B',
  NEAR_FAMILY: 'C',
  SPECIALIST: 'D',
  REHABILITATION: 'E',
} as const;
export type AmbulanceReason = keyof typeof AMBULANCE_REASONS;

/** What was true about the passenger in an ambulance, with the code of X12. */
export const AMBULANCE_CONDITIONS = {
  NEEDS_AMBULANCE: '09',
  BED_CONFINED: '12',
  MOVED_BY_STRETCHER: '04',
  HOSPITAL_ADMISSION: '01',
  UNCONSCIOUS: '05',
  RESTRAINED: '07',
  EMERGENCY: '06',
  BLEEDING: '08',
} as const;
export type AmbulanceCondition = keyof typeof AMBULANCE_CONDITIONS;

const isOneOf = <T extends object>(names: T, name: string): name is Extract<keyof T, string> =>
  Object.hasOwn(names, name);

/** Splits `BED_CONFINED,NEEDS_AMBULANCE`. `null` when one of them is unknown. */
export function parseConditions(text: string): AmbulanceCondition[] | null {
  const names = text
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
  const known = Object.keys(AMBULANCE_CONDITIONS) as AmbulanceCondition[];
  return names.every((name) => isOneOf(AMBULANCE_CONDITIONS, name))
    ? known.filter((name) => names.includes(name))
    : null;
}

/** The tenth digit of an NPI is a check digit, so most typing mistakes are found. */
export function isNpi(value: string): boolean {
  if (!/^[12]\d{9}$/.test(value)) {
    return false;
  }
  // The Luhn check with the prefix 80840, which adds 24.
  const sum = [...value].reduce((total, digit, index) => {
    const doubled = Number(digit) * (index % 2 === 0 ? 2 : 1);
    return total + (doubled > 9 ? doubled - 9 : doubled);
  }, 24);
  return sum % 10 === 0;
}

const isPostBox = (street: string) => /\bP\.?\s*O\.?\s*BOX\b/i.test(street);

export type ClaimSetupField = Exclude<keyof ClaimSetup, 'unit' | 'email'>;

/** Every field that a claim needs and that is empty or not usable yet. */
export function missingForClaims(setup: ClaimSetup): ClaimSetupField[] {
  const filled = (value: string | null) => value !== null && cleanText(value) !== '';
  const checks: Readonly<Record<ClaimSetupField, boolean>> = {
    name: filled(setup.name),
    npi: setup.npi !== null && isNpi(setup.npi),
    taxId: setup.taxId !== null && /^\d{9}$/.test(setup.taxId),
    taxonomy: setup.taxonomy !== null && /^[0-9A-Z]{10}$/.test(setup.taxonomy),
    // Claims refuse a post box as the address of the company.
    street: filled(setup.street) && !isPostBox(setup.street ?? ''),
    city: filled(setup.city),
    state: setup.state !== null && US_STATES.includes(setup.state),
    // The file needs all nine digits.
    zip: setup.zip !== null && /^\d{5}-\d{4}$/.test(setup.zip),
    contactName: filled(setup.contactName),
    phone: filled(setup.phone),
    submitterIdType: true,
    submitterId: filled(setup.submitterId),
    receiverIdType: true,
    receiverId: filled(setup.receiverId),
    receiverName: filled(setup.receiverName),
    signaturesOnFile: setup.signaturesOnFile,
  };
  return (Object.keys(checks) as ClaimSetupField[]).filter((field) => !checks[field]);
}

/** What a payer wants in its claims. */
export interface ClaimRules {
  readonly claimType: ClaimType;
  readonly payerIdentifier: string | null;
  readonly requiresAuthorization: boolean;
  /** Adds two letters for the kind of the first and the last address, for example `RJ`. */
  readonly claimPlaceLetters: boolean;
  /** Adds `UJ` to a pickup between 7 p.m. and 7 a.m. */
  readonly claimNightModifier: boolean;
  readonly claimTimes: boolean;
  readonly claimNeedsReferrer: boolean;
  /** For trips without a diagnosis in their authorization. */
  readonly claimDefaultDiagnosis: string | null;
}

export const CLAIM_PAYER_PROBLEMS = ['no_claims', 'payer_identifier'] as const;
export type ClaimPayerProblem = (typeof CLAIM_PAYER_PROBLEMS)[number];

export function claimPayerProblems(
  rules: Pick<ClaimRules, 'claimType' | 'payerIdentifier'>,
): ClaimPayerProblem[] {
  if (rules.claimType === 'NO_CLAIMS') {
    return ['no_claims'];
  }
  return cleanText(rules.payerIdentifier ?? '') === '' ? ['payer_identifier'] : [];
}

/** Letters and signs that every receiver can read. Separators of the file are taken out. */
export function cleanText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7e]|[*~:^|`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const ADDRESS = /^(.+?),\s*([^,\d]+),?\s+([A-Za-z]{2})\.?,?\s+(\d{5})(?:-?(\d{4}))?(?:,\s*USA?)?$/;

/** Reads `1 Main St, Apt 4, Glendale, CA 91204`. `null` when a part is missing. */
export function parseAddress(text: string): ClaimAddress | null {
  const match = ADDRESS.exec(text.replace(/\s+/g, ' ').trim());
  if (match === null) {
    return null;
  }
  const [, before = '', city = '', state = '', zip = '', plus] = match;
  const [street = '', ...rest] = before.split(',').map((part) => part.trim());
  const unit = rest.join(', ');
  const isComplete = US_STATES.includes(state.toUpperCase()) && cleanText(street) !== '';
  return isComplete
    ? {
        street,
        unit: unit === '' ? null : unit,
        city: city.trim(),
        state: state.toUpperCase(),
        zip: plus === undefined ? zip : `${zip}-${plus}`,
      }
    : null;
}

const isSamePlace = (one: ClaimAddress, other: ClaimAddress) =>
  cleanText(one.street) === cleanText(other.street) &&
  one.zip.slice(0, 5) === other.zip.slice(0, 5);

/** Splits `A0130-UJ`. `null` when it is not a HCPCS code with modifiers. */
export function parseServiceCode(text: string): { code: string; modifiers: string[] } | null {
  const [code = '', ...modifiers] = text.toUpperCase().split(/[\s:-]+/);
  const isValid =
    /^[A-Z0-9]{5}$/.test(code) &&
    modifiers.length <= 4 &&
    modifiers.every((modifier) => /^[A-Z0-9]{2}$/.test(modifier));
  return isValid ? { code, modifiers } : null;
}

/** Splits `N18.6, Z99.2` into codes without dots. `null` when one of them is not ICD-10. */
export function parseDiagnoses(text: string): string[] | null {
  const codes = text
    .toUpperCase()
    .split(/[\s,;]+/)
    .filter((code) => code !== '')
    .map((code) => code.replace('.', ''));
  return codes.every((code) => /^[A-Z]\d[0-9A-Z]{1,5}$/.test(code))
    ? // A claim has at most twelve.
      [...new Set(codes)].slice(0, 12)
    : null;
}

export interface ClaimPlace {
  /** For example `Clinic`. */
  readonly name: string | null;
  readonly address: ClaimAddress;
}

export interface ClaimLine {
  readonly code: string;
  readonly modifiers: readonly string[];
  readonly units: string;
  readonly amount: string;
  readonly note: string | null;
}

/** One ride inside a claim. */
export interface ClaimTrip {
  readonly tripId: string;
  readonly tripNumber: number;
  readonly serviceDate: string;
  readonly from: ClaimPlace;
  readonly to: ClaimPlace;
  /** How far an ambulance drove with the passenger. `null` for other vehicles. */
  readonly miles: string | null;
  readonly lines: readonly ClaimLine[];
}

/** What a claim tells about the passenger of an ambulance. */
export interface ClaimAmbulance {
  readonly weightLb: number | null;
  readonly reason: AmbulanceReason;
  readonly conditions: readonly AmbulanceCondition[];
  readonly stretcherPurpose: string | null;
  /** Only when the payer wants it in box 23 of the paper form. */
  readonly pickupZip: string | null;
}

export interface ClaimPatient {
  readonly id: string;
  readonly firstName: string;
  readonly middleName: string | null;
  readonly lastName: string;
  readonly birthDate: string;
  readonly sex: string;
  readonly address: ClaimAddress;
}

/** The doctor who ordered the transport. */
export interface ClaimReferrer {
  readonly firstName: string | null;
  readonly lastName: string;
  readonly npi: string;
}

export interface ClaimContent {
  /** The number at the payer of the claim that this one replaces. */
  readonly replaces: string | null;
  readonly patient: ClaimPatient;
  readonly diagnoses: readonly string[];
  readonly authorization: string | null;
  readonly referrer: ClaimReferrer | null;
  /** `null` when no ambulance was used. */
  readonly ambulance: ClaimAmbulance | null;
  readonly trips: readonly ClaimTrip[];
  readonly total: string;
}

export interface ClaimPlaceFacts {
  readonly label: string | null;
  readonly address: string;
  /** Of a saved facility. `null` for an address that somebody typed. */
  readonly facility: { readonly type: string; readonly claimLetter: string | null } | null;
}

export interface ClaimFacts {
  readonly tripId: string;
  readonly tripNumber: number;
  readonly serviceDate: string;
  /** Set when the trip was on a claim that is being corrected. */
  readonly replaces: string | null;
  /** `HH:mm` on the clock of the company. */
  readonly pickedUpAt: string | null;
  readonly droppedOffAt: string | null;
  readonly isAmbulance: boolean;
  readonly member: {
    readonly firstName: string;
    readonly middleName: string | null;
    readonly lastName: string;
    readonly memberNumber: string | null;
    readonly policyNumber: string | null;
    readonly birthDate: string | null;
    readonly sex: string;
    readonly weightLb: number | null;
    readonly street: string | null;
    readonly unit: string | null;
    readonly city: string | null;
    readonly state: string | null;
    readonly zip: string | null;
  };
  readonly authorization: {
    readonly number: string;
    /** The payer does not know this number. The company needs it only to save the order. */
    readonly isOwnNumber: boolean;
    readonly diagnoses: string | null;
    readonly referrer: {
      readonly firstName: string | null;
      readonly lastName: string | null;
      readonly npi: string | null;
    };
    readonly ambulance: {
      readonly reason: string;
      readonly conditions: string | null;
      readonly stretcherPurpose: string | null;
    };
  } | null;
  readonly from: ClaimPlaceFacts;
  readonly to: ClaimPlaceFacts;
  /** The saved price. `null` when nobody has entered it. */
  readonly charge: {
    readonly isOutdated: boolean;
    readonly loadedMiles: string;
    readonly waitBlockMinutes: number;
    readonly lines: readonly ChargeLine[];
  } | null;
  /** Codes of the rate schedule of today, for prices that were saved without one. */
  readonly codes: Readonly<Partial<Record<ChargeLineType, string | null>>>;
}

export const CLAIM_TRIP_PROBLEMS = [
  'no_price',
  'price_check',
  'member_name',
  'birth_date',
  'member_number',
  'member_address',
  'authorization',
  'diagnosis',
  'referrer',
  'ambulance_reason',
  'ambulance_miles',
  'pickup_address',
  'dropoff_address',
  'pickup_letter',
  'dropoff_letter',
  'pickup_time',
  'base_code',
  'mileage_code',
  'deadhead_code',
  'wait_code',
  'escort_code',
  'no_show_code',
  // Found later, when all trips of a corrected claim are compared.
  'correction',
  // The old claim is cancelled, but the payer does not know it yet.
  'cancellation',
] as const;
export type ClaimTripProblem = (typeof CLAIM_TRIP_PROBLEMS)[number];

const CODE_PROBLEMS: Readonly<Record<ChargeLineType, ClaimTripProblem>> = {
  BASE: 'base_code',
  MINIMUM: 'base_code',
  LOADED_MILES: 'mileage_code',
  DEADHEAD_MILES: 'deadhead_code',
  WAIT: 'wait_code',
  ESCORT: 'escort_code',
  NO_SHOW: 'no_show_code',
  LATE_CANCEL: 'no_show_code',
};

/** The codes of HCPCS for the two ends of a ride. */
const isPlaceLetter = (letter: string) => /^[DEGHIJNPRSX]$/.test(letter);

const isNight = (time: string) => time < '07:00' || time >= '19:00';

function memberAddress(member: ClaimFacts['member']): ClaimAddress | null {
  const { street, unit, city, state, zip } = member;
  return street !== null && city !== null && state !== null && zip !== null
    ? { street, unit, city, state, zip }
    : null;
}

/** `null` when the name or the number is missing, because payers refuse half of it. */
function completeReferrer(authorization: ClaimFacts['authorization']): ClaimReferrer | null {
  const { firstName = null, lastName = null, npi = null } = authorization?.referrer ?? {};
  return lastName !== null && cleanText(lastName) !== '' && npi !== null && isNpi(npi)
    ? { firstName, lastName, npi }
    : null;
}

/**
 * Miles as Medicare wants them: up to the next tenth, and from 100 miles up to the next whole mile.
 * More than four digits are refused.
 */
function ambulanceMiles(charge: NonNullable<ClaimFacts['charge']>): string {
  const billed = charge.lines.find(({ type }) => type === 'LOADED_MILES')?.units;
  const miles = toHundredths(billed ?? charge.loadedMiles);
  const step = miles >= 10_000n ? 100n : 10n;
  return fromHundredths(((miles + step - 1n) / step) * step);
}

/** The letter for the kind of a place. `null` when nobody can know it. */
function placeLetter(
  { facility }: ClaimPlaceFacts,
  address: ClaimAddress | null,
  home: ClaimAddress | null,
): string | null {
  if (facility !== null) {
    const letter =
      facility.claimLetter ??
      { RESIDENCE: 'R', HOSPITAL: 'H' }[facility.type as 'RESIDENCE' | 'HOSPITAL'];
    return letter !== undefined && isPlaceLetter(letter) ? letter : null;
  }
  return address !== null && home !== null && isSamePlace(address, home) ? 'R' : null;
}

/** Prepares one trip for a claim, or tells everything that is missing for it. */
export function prepareClaim(
  facts: ClaimFacts,
  rules: ClaimRules,
):
  | { readonly content: ClaimContent; readonly problems: readonly [] }
  | { readonly content: null; readonly problems: readonly ClaimTripProblem[] } {
  const { member, authorization, charge } = facts;
  if (charge === null || charge.isOutdated) {
    // Everything else can still change together with the price.
    return { content: null, problems: [charge === null ? 'no_price' : 'price_check'] };
  }
  const problems = new Set<ClaimTripProblem>();
  const need = <T>(value: T | null, problem: ClaimTripProblem): T | null => {
    if (value === null) {
      problems.add(problem);
    }
    return value;
  };

  if (cleanText(member.firstName) === '' || cleanText(member.lastName) === '') {
    problems.add('member_name');
  }
  const birthDate = need(member.birthDate, 'birth_date');
  const id = need(
    cleanText(member.policyNumber ?? '') || cleanText(member.memberNumber ?? '') || null,
    'member_number',
  );
  const home = need(memberAddress(member), 'member_address');
  const authorizationNumber =
    authorization === null || authorization.isOwnNumber ? null : authorization.number;
  if (rules.requiresAuthorization) {
    need(authorizationNumber, 'authorization');
  }
  const diagnoses = need(
    parseDiagnoses(authorization?.diagnoses?.trim() || (rules.claimDefaultDiagnosis ?? '')),
    'diagnosis',
  );
  if (diagnoses?.length === 0) {
    problems.add('diagnosis');
  }
  const referrer = completeReferrer(authorization);
  if (rules.claimNeedsReferrer) {
    need(referrer, 'referrer');
  }
  const from = need(parseAddress(facts.from.address), 'pickup_address');
  const to = need(parseAddress(facts.to.address), 'dropoff_address');

  const miles = facts.isAmbulance ? ambulanceMiles(charge) : null;
  let ambulance: ClaimAmbulance | null = null;
  if (facts.isAmbulance) {
    const {
      reason = '',
      conditions = null,
      stretcherPurpose = null,
    } = authorization?.ambulance ?? {};
    if (isOneOf(AMBULANCE_REASONS, reason)) {
      ambulance = {
        weightLb: member.weightLb,
        reason,
        conditions: parseConditions(conditions ?? '') ?? [],
        stretcherPurpose,
        pickupZip: rules.claimType === 'CLAIM_MEDICARE' ? (from?.zip ?? null) : null,
      };
    } else {
      problems.add('ambulance_reason');
    }
  }

  const ends: string[] = [];
  if (rules.claimPlaceLetters) {
    const first = need(placeLetter(facts.from, from, home), 'pickup_letter');
    const last = need(placeLetter(facts.to, to, home), 'dropoff_letter');
    ends.push(`${first ?? ''}${last ?? ''}`);
  }
  const wasDriven = charge.lines.some(({ type }) => type === 'BASE');
  if (miles === '0.00' && wasDriven) {
    problems.add('ambulance_miles');
  }
  if (rules.claimNightModifier && wasDriven) {
    need(facts.pickedUpAt, 'pickup_time');
  }
  const atNight = rules.claimNightModifier && isNight(facts.pickedUpAt ?? '12:00');
  const times =
    rules.claimTimes && facts.pickedUpAt !== null && facts.droppedOffAt !== null
      ? `PU ${facts.pickedUpAt.replace(':', '')} DO ${facts.droppedOffAt.replace(':', '')}`
      : null;

  const lines: ClaimLine[] = [];
  let total = 0n;
  // What is added up to the lowest fare belongs to the base fare.
  const minimum = charge.lines.find(({ type }) => type === 'MINIMUM')?.amount ?? '0';
  for (const line of charge.lines) {
    const isBase = line.type === 'BASE';
    const amount = toHundredths(line.amount) + (isBase ? toHundredths(minimum) : 0n);
    if (line.type === 'MINIMUM' || amount === 0n) {
      continue;
    }
    const service = need(
      parseServiceCode(line.code ?? facts.codes[line.type] ?? ''),
      CODE_PROBLEMS[line.type],
    );
    const modifiers = [
      ...new Set([...ends, ...(service?.modifiers ?? []), ...(isBase && atNight ? ['UJ'] : [])]),
    ];
    if (modifiers.length > 4) {
      problems.add(CODE_PROBLEMS[line.type]);
    }
    const units = toHundredths(line.units);
    total += amount;
    lines.push({
      code: service?.code ?? '',
      modifiers,
      // Waiting is counted in blocks. Other lines already have the units of the payer.
      units: fromHundredths(line.type === 'WAIT' ? units / BigInt(charge.waitBlockMinutes) : units),
      amount: fromHundredths(amount),
      note: lines.length === 0 ? times : null,
    });
  }

  if (
    problems.size > 0 ||
    birthDate === null ||
    id === null ||
    home === null ||
    diagnoses === null ||
    from === null ||
    to === null
  ) {
    return { content: null, problems: CLAIM_TRIP_PROBLEMS.filter((name) => problems.has(name)) };
  }
  const { firstName, middleName, lastName, sex } = member;
  return {
    problems: [],
    content: {
      replaces: facts.replaces,
      patient: { id, firstName, middleName, lastName, birthDate, sex, address: home },
      diagnoses,
      authorization: authorizationNumber,
      referrer,
      ambulance,
      total: fromHundredths(total),
      trips: [
        {
          tripId: facts.tripId,
          tripNumber: facts.tripNumber,
          serviceDate: facts.serviceDate,
          from: { name: facts.from.label, address: from },
          to: { name: facts.to.label, address: to },
          miles,
          lines,
        },
      ],
    },
  };
}

/** The most lines that one claim can have. */
const MOST_LINES = 50;

/**
 * Puts the trips of one passenger and one day together, when the payer wants it. They must have
 * the same authorization, diagnoses, doctor and details of an ambulance, because a claim has these
 * only once.
 * A corrected claim always has all its trips again, because it replaces the old one as a whole.
 */
export function joinClaims(
  claims: readonly { readonly memberId: string; readonly content: ClaimContent }[],
  perDay: boolean,
): { memberId: string; content: ClaimContent }[] {
  const joined: { key: string; memberId: string; content: ClaimContent }[] = [];
  const linesOf = ({ trips }: ClaimContent) =>
    trips.reduce((count, { lines }) => count + lines.length, 0);
  for (const { memberId, content } of claims) {
    const { authorization, diagnoses, referrer, ambulance, replaces, trips } = content;
    const day = trips[0]?.serviceDate;
    const key = JSON.stringify([
      [replaces, memberId, day, authorization],
      [diagnoses, referrer, ambulance],
    ]);
    const index =
      perDay || replaces !== null
        ? joined.findIndex(
            (other) => other.key === key && linesOf(other.content) + linesOf(content) <= MOST_LINES,
          )
        : -1;
    const other = joined[index];
    if (other === undefined) {
      joined.push({ key, memberId, content });
    } else {
      joined[index] = {
        ...other,
        content: {
          ...other.content,
          trips: [...other.content.trips, ...trips],
          total: addAmounts([other.content.total, content.total]),
        },
      };
    }
  }
  return joined.map(({ memberId, content }) => ({ memberId, content }));
}

/** Adds exact amounts such as `12.50`. */
export const addAmounts = (amounts: readonly string[]): string =>
  fromHundredths(amounts.reduce((sum, amount) => sum + toHundredths(amount), 0n));
