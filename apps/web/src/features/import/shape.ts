import { recordDefinition, type ImportKind } from '@armoosa/contracts';
import { z } from 'zod';
import {
  fieldsOf,
  fromFormValues,
  RECORD_FORMS,
  toFormValues,
  type FieldSpec,
} from '@/features/records/forms';

/** What the rows of a file can become. */
export interface ImportShape {
  readonly fields: readonly FieldSpec[];
  /** Fields that every row needs, because there is no usual value. */
  readonly needed: readonly string[];
  /** Values of empty cells, and of fields without a column. */
  readonly usual: Readonly<Record<string, unknown>>;
  /** The possible answers of the fields with a choice. */
  readonly options: Readonly<Record<string, readonly string[]>>;
  /** Other usual titles of the fields, without spaces and signs. */
  readonly alsoCalled: Readonly<Record<string, readonly string[]>>;
}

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

export function shapeOf(kind: ImportKind): ImportShape {
  const fields = fieldsOf(kind);
  const { shape } = recordDefinition(kind).input;
  const { defaults } = RECORD_FORMS[kind];
  return {
    fields,
    needed: fields
      .filter(
        ({ name, type }) =>
          type !== 'check' &&
          !(name in defaults) &&
          !(shape[name]?.safeParse(null).success ?? true),
      )
      .map(({ name }) => name),
    usual: fromFormValues(kind, toFormValues(kind)),
    options: Object.fromEntries(
      fields.flatMap(({ name }) => {
        const schema = shape[name];
        return schema instanceof z.ZodEnum ? [[name, schema.options.map(String)]] : [];
      }),
    ),
    alsoCalled: ALSO_CALLED,
  };
}
