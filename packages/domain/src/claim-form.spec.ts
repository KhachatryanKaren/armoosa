import { describe, expect, it } from 'vitest';
import type { ClaimFile } from './claim-file.js';
import { ALIGNMENT_MARKS, fillClaimForms, type ClaimForm, type FormMark } from './claim-form.js';
import type { ClaimContent, ClaimLine, ClaimTrip } from './claims.js';

const ride = (amount: string, change: Partial<ClaimLine> = {}): ClaimLine => ({
  code: 'A0130',
  modifiers: [],
  units: '1.00',
  amount,
  note: null,
  ...change,
});

const trip = (lines: ClaimLine[], change: Partial<ClaimTrip> = {}): ClaimTrip => ({
  tripId: '01900000-0000-7000-8000-000000000000',
  tripNumber: 7,
  serviceDate: '2026-01-20',
  from: {
    name: null,
    address: { street: '1 Main St.', unit: '#4', city: 'Glendale', state: 'CA', zip: '91204' },
  },
  to: {
    name: 'Clinic',
    address: { street: '2 Oak Ave', unit: null, city: 'Burbank', state: 'CA', zip: '91502-1111' },
  },
  miles: null,
  lines,
  ...change,
});

const claim = (change: Partial<ClaimContent> = {}): ClaimFile['claims'][number] => ({
  number: 'C000031',
  isVoid: false,
  replaces: null,
  patient: {
    id: '90000000A',
    firstName: 'Rosé',
    middleName: 'anna',
    lastName: "O'Neil-Stone",
    birthDate: '1950-02-03',
    sex: 'FEMALE',
    address: {
      street: '1 Main St.',
      unit: '#4',
      city: 'Glendale',
      state: 'CA',
      zip: '91204-5678',
    },
  },
  diagnoses: ['N186', 'Z992', 'I10', 'E119', 'R269'],
  authorization: 'PA-77 01',
  referrer: { firstName: 'Ana M.', lastName: 'Ruiz-Vega', npi: '1234567893' },
  ambulance: null,
  trips: [
    trip([
      ride('50.00', { modifiers: ['RJ', 'UJ'], note: 'PU 0900 DO 1030' }),
      ride('1234.50', { code: 'A0380', modifiers: ['RJ'], units: '12.50' }),
    ]),
  ],
  total: '1284.50',
  ...change,
});

const file = (claims: ClaimFile['claims'], payer: Partial<ClaimFile['payer']> = {}): ClaimFile => ({
  number: 12,
  createdAt: '2026-02-01T10:30',
  isTest: false,
  sender: {
    name: 'Sun Rides, LLC',
    npi: '1234567893',
    taxId: '123456789',
    taxonomy: '343900000X',
    address: {
      street: '10 Sunset Blvd',
      unit: 'Suite 2',
      city: 'Glendale',
      state: 'CA',
      zip: '91204-1234',
    },
    contactName: 'Billing Office',
    phone: '+18185550100',
    email: null,
    submitterIdType: 'TAX_ID',
    submitterId: '123456789',
    receiverIdType: 'MUTUAL',
    receiverId: 'CLEARING01',
    receiverName: 'Clearing House',
  },
  payer: {
    name: 'Golden Plan',
    identifier: '610442',
    claimType: 'CLAIM_MEDICAID',
    placeOfService: '41',
    providerNumber: null,
    sendsAddresses: false,
    ...payer,
  },
  claims,
});

const ADDRESS = 'PO Box 15, Sacramento, CA 95814-0015';

/** The sheet like a typewriter writes it. Two texts in the same place are a mistake. */
function typed(marks: readonly FormMark[]): string[] {
  const rows = Array.from({ length: 66 }, () => Array.from({ length: 79 }, () => ' '));
  for (const { line, column, text } of marks) {
    expect(column + text.length - 1, text).toBeLessThanOrEqual(79);
    [...text].forEach((letter, index) => {
      const row = rows[line - 1] ?? [];
      const place = Math.round(column) - 1 + index;
      expect(row[place], `${text} in line ${line}`).toBe(' ');
      row[place] = letter;
    });
  }
  return rows.map((row) => row.join('').trimEnd());
}

const only = (forms: ClaimForm[]): ClaimForm => {
  expect(forms).toHaveLength(1);
  const [form] = forms;
  if (form === undefined) {
    throw new Error('No form');
  }
  return form;
};
const at = (form: ClaimForm, line: number) => typed(form.marks)[line - 1];
const boxOf = (form: ClaimForm, box: string) =>
  form.marks.filter((mark) => mark.box === box).map(({ text }) => text);

describe('fillClaimForms', () => {
  it('puts every value at its place on the form', () => {
    const form = only(fillClaimForms(file([claim()]), ADDRESS));
    expect(form).toMatchObject({ claimNumber: 'C000031', page: 1, pages: 1, byHand: [] });
    const rows = typed(form.marks);
    const filled = rows.flatMap((text, index) => (text === '' ? [] : [[index + 1, text]]));
    expect(filled).toEqual([
      [4, '                                     GOLDEN PLAN'],
      [5, '                                     PO BOX 15'],
      [7, '                                     SACRAMENTO CA 958140015'],
      [10, '       X                                         90000000A'],
      [12, "O'NEIL-STONE, ROSE, A         02 03 1950      X  O'NEIL-STONE, ROSE, A"],
      [14, '1 MAIN ST 4                     X                1 MAIN ST 4'],
      [16, 'GLENDALE                 CA                      GLENDALE                CA'],
      [18, '912045678                                        912045678'],
      [22, '                                        X'],
      [24, '                                        X'],
      [26, '                                        X'],
      [32, '       SIGNATURE ON FILE                                SIGNATURE ON FILE'],
      [36, 'DN ANA M RUIZ-VEGA             1234567893'],
      [39, '                                         0'],
      [40, '  N186         Z992         I10          E119'],
      [41, '  R269'],
      [42, '                                                 PA7701'],
      [45, '  PU 0900 DO 1030'],
      [46, '01 20 26 01 20 26 41    A0130   RJ UJ       ABCD     5000 1'],
      [48, '01 20 26 01 20 26 41    A0380   RJ          ABCD   12345012.5'],
      [58, '123456789         X   C000031        X               128450'],
      [59, '                                                                 818 5550100'],
      [60, '                                                 SUN RIDES LLC'],
      [61, '                                                 10 SUNSET BLVD SUITE 2'],
      [62, '                                                 GLENDALE CA 912041234'],
      [63, '                                                  1234567893 ZZ343900000X'],
    ]);
  });

  it('names the claim that it replaces', () => {
    const form = only(fillClaimForms(file([claim({ replaces: 'icn-2026 001' })]), null));
    expect(boxOf(form, '22')).toEqual(['7', 'ICN-2026 001']);
    const cancelled = { ...claim({ replaces: 'ICN-1' }), isVoid: true };
    expect(boxOf(only(fillClaimForms(file([cancelled]), null)), '22')).toEqual(['8', 'ICN-1']);
    const long = only(fillClaimForms(file([claim({ replaces: '9'.repeat(19) })]), null));
    expect(long.byHand).toEqual([{ box: '22', text: '9'.repeat(19) }]);
  });

  it('leaves box 17 empty without a doctor', () => {
    const form = only(fillClaimForms(file([claim({ referrer: null })]), null));
    expect(['17', '17b'].flatMap((box) => boxOf(form, box))).toEqual([]);
  });

  it('has the ZIP code of the pickup in box 23 when the payer wants it for an ambulance', () => {
    const ambulance = {
      weightLb: 154,
      reason: 'SPECIALIST',
      conditions: [],
      stretcherPurpose: null,
      pickupZip: '91204-5678',
    } as const;
    const box = (pickupZip: string | null) =>
      boxOf(
        only(fillClaimForms(file([claim({ ambulance: { ...ambulance, pickupZip } })]), null)),
        '23',
      );
    expect(box('91204-5678')).toEqual(['91204']);
    expect(box(null)).toEqual(['PA7701']);
  });

  it('follows Medicare, which wants the boxes of another insurance empty', () => {
    const form = only(
      fillClaimForms(
        file([claim()], { claimType: 'CLAIM_MEDICARE', providerNumber: 'AB-9' }),
        null,
      ),
    );
    expect(at(form, 10)?.[0]).toBe('X');
    expect(['4', '6', '7'].flatMap((box) => boxOf(form, box))).toEqual([]);
    expect(boxOf(form, '33b')).toEqual(['G2AB9']);
    expect(boxOf(form, '')).toEqual(['GOLDEN PLAN']);
  });

  it('writes addresses above the services, and in box 19 when there is no room', () => {
    const withAddresses = (lines: ClaimLine[], change: Partial<ClaimTrip> = {}) =>
      only(
        fillClaimForms(
          file([claim({ trips: [trip(lines, change)] })], { sendsAddresses: true }),
          null,
        ),
      );
    const long = (street: string) => ({
      name: null,
      address: { street, unit: null, city: 'Glendale', state: 'CA', zip: '91204' },
    });
    const note = 'PU 0900 DO 1030';

    const short = withAddresses([ride('50.00', { note }), ride('5.00')]);
    expect(boxOf(short, '24')).toEqual([
      'PU 0900 DO 1030   FROM 1 MAIN ST 91204   TO 2 OAK AVE 91502',
    ]);
    const to = long('54321 San Fernando Road');
    expect(boxOf(withAddresses([ride('50.00', { note }), ride('5.00')], { to }), '24')).toEqual([
      'PU 0900 DO 1030   FROM 1 MAIN ST 91204',
      'TO 54321 SAN FERNANDO ROAD 91204',
    ]);
    const one = withAddresses([ride('50.00', { note })], { to });
    expect(boxOf(one, '24')).toEqual(['PU 0900 DO 1030   FROM 1 MAIN ST 91204']);
    expect(boxOf(one, '19')).toEqual(['NTEADDTO 54321 SAN FERNANDO ROAD 91204']);

    const streets = {
      from: long('12345 North Hollywood Boulevard East'),
      to: long('54321 South San Fernando Road West'),
    };
    const full = withAddresses([ride('50.00', { note })], streets);
    expect(boxOf(full, '24')).toEqual([note]);
    expect(boxOf(full, '19')).toEqual([]);
    expect(full.byHand).toEqual([
      {
        box: '19',
        text: 'FROM 12345 NORTH HOLLYWOOD BOULEVARD EAST 91204 TO 54321 SOUTH SAN FERNANDO ROAD WEST 91204',
      },
    ]);
  });

  it('continues on another sheet and keeps the services of a trip together', () => {
    const three = [ride('50.00'), ride('10.25'), ride('5.00')];
    const forms = fillClaimForms(
      file([
        claim({ trips: [trip([...three, ride('1.00')]), trip(three), trip(three)] }),
        claim({ trips: [trip([...three, ...three, ...three])] }),
      ]),
      null,
    );
    const counts = forms.map((form) => [form.page, form.pages, boxOf(form, '24D').length]);
    expect(counts).toEqual([
      [1, 2, 4],
      [2, 2, 6],
      [1, 2, 6],
      [2, 2, 3],
    ]);
    expect(forms.map((form) => boxOf(form, '28')[0]?.trim())).toEqual([
      '6625',
      '13050',
      '13050',
      '6525',
    ]);
    expect(forms.map((form) => at(form, 8)?.trim())).toEqual([
      'Page 01 of 02',
      'Page 02 of 02',
      'Page 01 of 02',
      'Page 02 of 02',
    ]);
    // The diagnoses are repeated on each sheet.
    expect(forms.every((form) => boxOf(form, '21').length === 6)).toBe(true);
  });

  it('cuts long names, but never a number', () => {
    const { patient } = claim();
    const form = only(
      fillClaimForms(
        file([
          claim({
            patient: { ...patient, lastName: 'A'.repeat(40), id: '1'.repeat(30), sex: 'UNKNOWN' },
            trips: [trip([ride('1234567.00', { units: '120.50' })])],
          }),
        ]),
        null,
      ),
    );
    expect(boxOf(form, '2')).toEqual(['A'.repeat(28)]);
    expect(boxOf(form, '3')).toEqual(['02', '03', '1950']);
    expect(form.byHand).toEqual([
      { box: '1a', text: '1'.repeat(30) },
      { box: '24F', text: '1234567.00' },
      { box: '24G', text: '120.5' },
    ]);
    expect(boxOf(form, '28')).toEqual(['123456700']);
  });

  it('fills twelve diagnoses and six services without two texts in one place', () => {
    const diagnoses = Array.from(
      { length: 12 },
      (_, index) => `S7200${String.fromCharCode(65 + index)}A`,
    );
    const modifiers = ['RJ', 'UJ', 'TN', 'QN'];
    const lines = Array.from({ length: 6 }, () =>
      ride('999999.99', { modifiers, units: '999.00' }),
    );
    const form = only(fillClaimForms(file([claim({ diagnoses, trips: [trip(lines)] })]), ADDRESS));
    expect(form.byHand).toEqual([]);
    const rows = typed(form.marks);
    expect(rows[41]?.slice(0, 48)).toBe('  S7200IA      S7200JA      S7200KA      S7200LA');
    expect(rows[55]).toBe('01 20 26 01 20 26 41    A0130   RJ UJ TN QN ABCD 99999999 999');
  });

  it('has marks to align the printer', () => {
    expect(typed(ALIGNMENT_MARKS)[7]).toHaveLength(79);
  });
});
