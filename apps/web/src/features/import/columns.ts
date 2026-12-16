import { recordDefinition, type ImportKind } from '@armoosa/contracts';
import type { z } from 'zod';
import { fieldsOf, RECORD_FORMS, type FieldSpec } from '@/features/records/forms';
import type { Table } from '@/lib/table/read-table';
import { FULL_NAME, hasPersonName, isFullName, LAST_NAME_FIRST, NAME_PARTS } from './names';

/** Other usual titles, written like `plain` writes them. */
const ALSO_CALLED: Readonly<Record<string, readonly string[]>> = {
  memberNumber: [
    'membernumber',
    'memberno',
    'medicaidid',
    'medicaidnumber',
    'patientid',
    'clientid',
  ],
  birthDate: ['dob', 'birthday', 'birthdate'],
  sex: ['gender'],
  phone: ['phonenumber', 'telephone', 'homephone', 'tel'],
  mobile: ['cell', 'cellphone', 'mobilenumber'],
  email: ['emailaddress'],
  street: ['address', 'streetaddress', 'address1', 'homeaddress'],
  unit: ['apt', 'apartment', 'suite', 'address2'],
  zip: ['zipcode', 'postalcode'],
  levelOfServiceId: ['los', 'servicelevel', 'service', 'mobility'],
  weightLb: ['weight'],
  payerId: ['insurance', 'healthplan', 'plan'],
  policyNumber: ['policy', 'insuranceid'],
  homeFacilityId: ['facility'],
  licenseNumber: ['driverlicense', 'driverslicense', 'dl', 'dlnumber'],
  licenseExpiresOn: ['licenseexpiration', 'licenseexpires', 'dlexpiration'],
  employeeNumber: ['employeeid'],
  hiredOn: ['hiredate'],
  usualVehicleId: ['vehicle'],
  homeGarageId: ['garage'],
  fleetNumber: ['vehiclenumber', 'unitnumber', 'vehicleid', 'van', 'vannumber'],
  plate: ['licenseplate', 'platenumber', 'tag'],
  ambulatorySeats: ['ambulatory', 'seatcount'],
  wheelchairPositions: ['wheelchairs', 'wheelchairspots'],
  stretcherPositions: ['stretchers'],
  odometer: ['mileage'],
  insuranceExpiresOn: ['insuranceexpiration', 'insuranceexpires'],
  registrationExpiresOn: ['registrationexpiration', 'registrationexpires'],
  inspectionDueOn: ['inspection', 'nextinspection'],
  number: ['authorizationnumber', 'authnumber', 'authorization', 'auth'],
  validFrom: ['startdate', 'start', 'effectivedate'],
  validTo: ['enddate', 'end', 'expirationdate'],
  expiresOn: ['expirationdate', 'expires', 'expiration'],
  issuedOn: ['issuedate'],
  tripsAuthorized: ['trips', 'authorizedtrips', 'units'],
  memberId: ['patient', 'client', 'membername', 'patientname'],
  driverId: ['drivername'],
  notes: ['comments', 'comment', 'note'],
  contact: ['contactname'],
};

/** Titles of a column with the whole name. The same words are other fields in other tables. */
const FULL_NAME_TITLES: Readonly<Record<string, readonly string[]>> = {
  [FULL_NAME]: [
    'fullname',
    'name',
    'member',
    'membername',
    'patient',
    'patientname',
    'client',
    'clientname',
    'passenger',
    'passengername',
    'rider',
    'ridername',
    'driver',
    'drivername',
    'employeename',
    'firstlast',
    'firstnamelastname',
    'firstandlastname',
  ],
  [LAST_NAME_FIRST]: ['lastfirst', 'lastnamefirstname', 'lastnamefirst', 'namelastfirst'],
};

const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export interface TableColumn {
  readonly index: number;
  readonly title: string;
  /** The first value, so that a person recognizes the column. */
  readonly sample: string;
}

export interface TableHead {
  readonly columns: readonly TableColumn[];
  /** Index of the first row with values. */
  readonly firstRow: number;
}

/** For every column of the file the name of our field, or nothing. */
export type Matches = Readonly<Record<number, string>>;
type LabelOf = (field: string) => string;

/** The field with this title. The exact name always wins over another usual title. */
function fieldCalled(title: string, specs: readonly FieldSpec[], labelOf: LabelOf) {
  const wanted = plain(title);
  return wanted === ''
    ? undefined
    : (specs.find(({ name }) => plain(labelOf(name)) === wanted || plain(name) === wanted) ??
        specs.find(({ name }) => ALSO_CALLED[name]?.includes(wanted) === true));
}

/** Like `fieldCalled`, for the whole name of a person. */
function fullNameCalled(title: string, kind: ImportKind): string | undefined {
  return hasPersonName(kind)
    ? Object.keys(FULL_NAME_TITLES).find((name) => FULL_NAME_TITLES[name]?.includes(plain(title)))
    : undefined;
}

/** Some files start with a name or an empty line, so the titles are where most of them fit. */
const ROWS_TO_SEARCH = 10;

export function headOf({ rows }: Table, kind: ImportKind, labelOf: LabelOf): TableHead {
  const specs = fieldsOf(kind);
  let best = { index: rows.findIndex((row) => row.length > 0), found: 0 };
  rows.slice(0, ROWS_TO_SEARCH).forEach((row, index) => {
    const found = row.filter(
      (title) =>
        fieldCalled(title, specs, labelOf) !== undefined ||
        fullNameCalled(title, kind) !== undefined,
    ).length;
    if (found > best.found) {
      best = { index, found };
    }
  });
  const firstRow = best.index + 1;
  const values = rows.slice(firstRow);
  const width = Math.max(...rows.slice(best.index).map((row) => row.length));
  const columns = Array.from({ length: width }, (_, index) => ({
    index,
    title: rows[best.index]?.[index] ?? '',
    sample: values.find((row) => (row[index] ?? '') !== '')?.[index] ?? '',
  }));
  return {
    firstRow,
    columns: columns.filter(({ title, sample }) => title !== '' || sample !== ''),
  };
}

/** A first guess. Every field is used only once. */
export function matchColumns({ columns }: TableHead, kind: ImportKind, labelOf: LabelOf): Matches {
  const matches: Record<number, string> = {};
  let left = fieldsOf(kind);
  for (const { index, title } of columns) {
    const spec = fieldCalled(title, left, labelOf);
    if (spec !== undefined) {
      matches[index] = spec.name;
      left = left.filter((other) => other !== spec);
    }
  }
  // Separate columns for the first and last name are always better than a whole name.
  const used = Object.values(matches);
  const fullName = columns.find(
    ({ index, title }) => matches[index] === undefined && fullNameCalled(title, kind) !== undefined,
  );
  if (fullName !== undefined && !NAME_PARTS.some((name) => used.includes(name))) {
    matches[fullName.index] = fullNameCalled(fullName.title, kind) ?? FULL_NAME;
  }
  return matches;
}

/** A field belongs to one column, and a whole name takes the place of its parts. */
export function withMatch(matches: Matches, index: number, field: string): Matches {
  const isReplaced = (other: string) =>
    other === field ||
    (isFullName(field) && (isFullName(other) || NAME_PARTS.includes(other))) ||
    (NAME_PARTS.includes(field) && isFullName(other));
  const others = Object.entries(matches).filter(
    ([key, name]) => Number(key) !== index && !isReplaced(name),
  );
  return Object.fromEntries(field === '' ? others : [...others, [index, field]]);
}

/** Needed for every record, and without a usual value. */
export function isNeeded(kind: ImportKind, { name, type }: FieldSpec): boolean {
  const schema = recordDefinition(kind).input.shape[name] as z.ZodType;
  return (
    type !== 'check' && !(name in RECORD_FORMS[kind].defaults) && !schema.safeParse(null).success
  );
}

export function missingFields(kind: ImportKind, matches: Matches): string[] {
  const chosen = Object.values(matches);
  const used = chosen.some(isFullName) ? [...chosen, ...NAME_PARTS] : chosen;
  return fieldsOf(kind)
    .filter((spec) => isNeeded(kind, spec) && !used.includes(spec.name))
    .map(({ name }) => name);
}
