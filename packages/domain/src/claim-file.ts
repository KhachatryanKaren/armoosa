import {
  AMBULANCE_CONDITIONS,
  AMBULANCE_REASONS,
  cleanText,
  type ClaimAddress,
  type ClaimAmbulance,
  type ClaimContent,
  type ClaimIdType,
  type ClaimPlace,
  type ClaimType,
} from './claims.js';

/** Everything in one file of claims. Saved with the batch, so it can be written again. */
export interface ClaimFile {
  /** Counts the files of the company. The receiver uses it to find a file sent twice. */
  readonly number: number;
  /** `YYYY-MM-DDTHH:mm` on the clock of the company. */
  readonly createdAt: string;
  readonly isTest: boolean;
  readonly sender: {
    readonly name: string;
    readonly npi: string;
    readonly taxId: string;
    readonly taxonomy: string;
    readonly address: ClaimAddress;
    readonly contactName: string;
    readonly phone: string;
    readonly email: string | null;
    readonly submitterIdType: ClaimIdType;
    readonly submitterId: string;
    readonly receiverIdType: ClaimIdType;
    readonly receiverId: string;
    readonly receiverName: string;
  };
  readonly payer: {
    readonly name: string;
    readonly identifier: string;
    readonly claimType: ClaimType;
    readonly placeOfService: string;
    /** Number that the payer gave to the company, besides the NPI. */
    readonly providerNumber: string | null;
    readonly sendsAddresses: boolean;
  };
  readonly claims: readonly (ClaimContent & {
    readonly number: string;
    /** Cancels the claim in `replaces`. Everything else must be the same as in that claim. */
    readonly isVoid: boolean;
  })[];
}

const VERSION = '005010X222A1';

const FILING_CODES: Readonly<Record<ClaimType, string>> = {
  NO_CLAIMS: 'ZZ',
  CLAIM_MEDICAID: 'MC',
  CLAIM_MEDICARE: 'MB',
  CLAIM_HMO: 'HM',
  CLAIM_COMMERCIAL: 'CI',
  CLAIM_OTHER: 'ZZ',
};

const ID_TYPES: Readonly<Record<ClaimIdType, string>> = { MUTUAL: 'ZZ', TAX_ID: '30', DUNS: '01' };

/** What a claim does with the one before it. Box 22 of the paper form has the same codes. */
export const claimFrequency = ({
  replaces,
  isVoid,
}: Pick<ClaimFile['claims'][number], 'replaces' | 'isVoid'>): '1' | '7' | '8' =>
  isVoid ? '8' : replaces === null ? '1' : '7';

/** One row has at most five conditions. */
const CONDITIONS_PER_ROW = 5;

const digits = (text: string) => text.replace(/\D/g, '');
/** Numbers have no zeros at the end: `50.00` is `50`. */
const number = (value: string) => value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

/**
 * Writes the claims as an 837P file, the standard electronic form for claims of services (X12
 * 005010X222A1). A `*` separates the values, a `:` the parts of a value, and a `~` ends a row.
 */
export function write837P(file: ClaimFile): string {
  const { sender, payer } = file;
  const rows: string[] = [];
  const add = (...values: (string | null | undefined)[]) => {
    const row = values.map((value) => value ?? '');
    while (row.at(-1) === '') {
      row.pop();
    }
    rows.push(row.join('*'));
  };
  const text = (value: string | null, most: number) =>
    cleanText(value ?? '')
      .slice(0, most)
      .trim();

  const address = ({ street, unit, city, state, zip }: ClaimAddress) => {
    add('N3', text(street, 55), text(unit, 55));
    add('N4', text(city, 30), state, digits(zip));
  };
  const place = (kind: 'PW' | '45', { name, address: where }: ClaimPlace) => {
    // Only the last address may have a name.
    add('NM1', kind, '2', kind === '45' ? text(name, 60) : '');
    address(where);
  };

  const ambulanceRide = (ambulance: ClaimAmbulance, miles: string | null) => {
    const { weightLb, reason, stretcherPurpose } = ambulance;
    add(
      'CR1',
      weightLb === null ? '' : 'LB',
      weightLb === null ? '' : String(weightLb),
      '',
      AMBULANCE_REASONS[reason],
      'DH',
      number(miles ?? '0'),
      '',
      '',
      '',
      text(stretcherPurpose, 80),
    );
  };

  const [day = '', time = ''] = file.createdAt.split('T').map(digits);
  const control = String(file.number).padStart(9, '0');
  const submitterId = text(sender.submitterId, 15);
  const receiverId = text(sender.receiverId, 15);

  // The only row with a fixed width.
  rows.push(
    [
      'ISA',
      '00',
      ' '.repeat(10),
      '00',
      ' '.repeat(10),
      ID_TYPES[sender.submitterIdType],
      submitterId.padEnd(15),
      ID_TYPES[sender.receiverIdType],
      receiverId.padEnd(15),
      day.slice(2),
      time,
      '^',
      '00501',
      control,
      '1',
      file.isTest ? 'T' : 'P',
      ':',
    ].join('*'),
  );
  add('GS', 'HC', submitterId, receiverId, day, time, String(file.number), 'X', VERSION);
  const start = rows.length;
  add('ST', '837', '0001', VERSION);
  add('BHT', '0019', '00', String(file.number), day, time, 'CH');

  add('NM1', '41', '2', text(sender.name, 60), '', '', '', '', '46', submitterId);
  const email = sender.email === null ? '' : text(sender.email, 256);
  add(
    'PER',
    'IC',
    text(sender.contactName, 60),
    'TE',
    digits(sender.phone).replace(/^1(?=\d{10}$)/, ''),
    email && 'EM',
    email,
  );
  add('NM1', '40', '2', text(sender.receiverName, 60), '', '', '', '', '46', receiverId);

  add('HL', '1', '', '20', '1');
  add('PRV', 'BI', 'PXC', sender.taxonomy);
  add('NM1', '85', '2', text(sender.name, 60), '', '', '', '', 'XX', sender.npi);
  address(sender.address);
  add('REF', 'EI', sender.taxId);

  file.claims.forEach((claim, index) => {
    const { patient, diagnoses, trips, ambulance } = claim;
    const [first] = trips;
    add('HL', String(index + 2), '1', '22', '0');
    add('SBR', 'P', '18', '', '', '', '', '', '', FILING_CODES[payer.claimType]);
    add(
      'NM1',
      'IL',
      '1',
      text(patient.lastName, 60),
      text(patient.firstName, 35),
      text(patient.middleName, 25),
      '',
      '',
      'MI',
      text(patient.id, 80),
    );
    address(patient.address);
    const sex = { FEMALE: 'F', MALE: 'M' }[patient.sex as 'FEMALE' | 'MALE'] ?? 'U';
    add('DMG', 'D8', digits(patient.birthDate), sex);
    add('NM1', 'PR', '2', text(payer.name, 60), '', '', '', '', 'PI', text(payer.identifier, 80));
    if (payer.providerNumber !== null) {
      add('REF', 'G2', text(payer.providerNumber, 50));
    }

    add(
      'CLM',
      claim.number,
      number(claim.total),
      '',
      '',
      `${payer.placeOfService}:B:${claimFrequency(claim)}`,
      'Y',
      'A',
      'Y',
      'Y',
    );
    if (claim.authorization !== null) {
      add('REF', 'G1', text(claim.authorization, 50));
    }
    if (claim.replaces !== null) {
      add('REF', 'F8', text(claim.replaces, 50));
    }
    if (ambulance !== null && first !== undefined) {
      ambulanceRide(ambulance, first.miles);
      const codes = ambulance.conditions.map((name) => AMBULANCE_CONDITIONS[name]);
      for (let at = 0; at < codes.length; at += CONDITIONS_PER_ROW) {
        add('CRC', '07', 'Y', ...codes.slice(at, at + CONDITIONS_PER_ROW));
      }
    }
    add('HI', ...diagnoses.map((code, position) => `${position === 0 ? 'ABK' : 'ABF'}:${code}`));
    if (claim.referrer !== null) {
      const { lastName, firstName, npi } = claim.referrer;
      add('NM1', 'DN', '1', text(lastName, 60), text(firstName, 35), '', '', '', 'XX', npi);
    }
    // For an ambulance they are never optional.
    const sendsAddresses = payer.sendsAddresses || ambulance !== null;
    if (sendsAddresses && first !== undefined) {
      place('PW', first.from);
      place('45', first.to);
    }

    const pointers = diagnoses.slice(0, 4).map((_code, position) => position + 1);
    let position = 0;
    for (const trip of trips) {
      for (const line of trip.lines) {
        position += 1;
        add('LX', String(position));
        add(
          'SV1',
          ['HC', line.code, ...line.modifiers].join(':'),
          number(line.amount),
          'UN',
          number(line.units),
          '',
          '',
          pointers.join(':'),
        );
        // Only what is different from the claim is written again.
        if (ambulance !== null && trip.miles !== first?.miles) {
          ambulanceRide(ambulance, trip.miles);
        }
        add('DTP', '472', 'D8', digits(trip.serviceDate));
        add('REF', '6R', `${claim.number}-${position}`);
        if (line.note !== null) {
          add('NTE', 'ADD', text(line.note, 80));
        }
        // The addresses of the claim are those of its first trip.
        if (sendsAddresses && trip !== first) {
          place('PW', trip.from);
          place('45', trip.to);
        }
      }
    }
  });

  add('SE', String(rows.length - start + 1), '0001');
  add('GE', '1', String(file.number));
  add('IEA', '1', control);
  return rows.map((row) => `${row}~`).join('');
}
