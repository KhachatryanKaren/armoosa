import { describe, expect, it } from 'vitest';
import { write837P, type ClaimFile } from './claim-file.js';
import {
  AMBULANCE_CONDITIONS,
  claimPayerProblems,
  cleanText,
  isNpi,
  joinClaims,
  missingForClaims,
  NEMT_TAXONOMY,
  parseAddress,
  parseConditions,
  parseDiagnoses,
  parseServiceCode,
  prepareClaim,
  type AmbulanceCondition,
  type ClaimContent,
  type ClaimFacts,
  type ClaimRules,
  type ClaimSetup,
} from './claims.js';

describe('texts of a claim', () => {
  it('knows a correct NPI by its check digit', () => {
    expect(isNpi('1234567893')).toBe(true);
    expect(isNpi('1234567890')).toBe(false);
    expect(isNpi('1234576893')).toBe(false);
    expect(isNpi('3234567893')).toBe(false);
    expect(isNpi('123456789')).toBe(false);
  });

  it('writes only letters and signs that every receiver can read', () => {
    expect(cleanText(' José  Nuñez ')).toBe('JOSE NUNEZ');
    expect(cleanText('A*B~C:D^E|F')).toBe('A B C D E F');
    expect(cleanText('Արամ')).toBe('');
  });

  it('reads an address from one line', () => {
    const address = {
      street: '1 Main St',
      unit: null,
      city: 'Glendale',
      state: 'CA',
      zip: '91204',
    };
    expect(parseAddress('1 Main St, Glendale, CA 91204')).toEqual(address);
    expect(parseAddress(' 1 Main St,  Glendale CA  91204, USA')).toEqual(address);
    expect(parseAddress('1 Main St, Apt 4, Los Angeles, ca 90001-1234')).toEqual({
      ...address,
      unit: 'Apt 4',
      city: 'Los Angeles',
      zip: '90001-1234',
    });
    expect(parseAddress('1 Main St, Glendale')).toBeNull();
    expect(parseAddress('1 Main St, Glendale, CA')).toBeNull();
    expect(parseAddress('Glendale, CA 91204')).toBeNull();
    expect(parseAddress('1 Main St, Glendale, XX 91204')).toBeNull();
  });

  it('splits service codes and diagnoses', () => {
    expect(parseServiceCode('a0130-uj')).toEqual({ code: 'A0130', modifiers: ['UJ'] });
    expect(parseServiceCode('A0130')).toEqual({ code: 'A0130', modifiers: [] });
    expect(parseServiceCode('A013')).toBeNull();
    expect(parseServiceCode('A0130-U')).toBeNull();
    expect(parseServiceCode('')).toBeNull();
    expect(parseDiagnoses('N18.6, z99.2;N18.6')).toEqual(['N186', 'Z992']);
    expect(parseDiagnoses('kidney')).toBeNull();
    expect(parseDiagnoses('')).toEqual([]);
  });
});

const setup: ClaimSetup = {
  name: 'Sun Rides LLC',
  npi: '1234567893',
  taxId: '123456789',
  taxonomy: NEMT_TAXONOMY,
  street: '10 Sunset Blvd',
  unit: 'Suite 2',
  city: 'Glendale',
  state: 'CA',
  zip: '91204-1234',
  contactName: 'Billing Office',
  phone: '+18185550100',
  email: 'billing@example.com',
  submitterIdType: 'TAX_ID',
  submitterId: '123456789',
  receiverIdType: 'MUTUAL',
  receiverId: 'CLEARING01',
  receiverName: 'Clearing House',
  signaturesOnFile: true,
};

describe('set-up for claims', () => {
  it('lists every field that is missing or wrong', () => {
    expect(missingForClaims(setup)).toEqual([]);
    expect(missingForClaims({ ...setup, unit: null, email: null })).toEqual([]);
    expect(
      missingForClaims({
        ...setup,
        npi: '1234567890',
        taxId: null,
        street: 'P.O. Box 12',
        zip: '91204',
        signaturesOnFile: false,
      }),
    ).toEqual(['npi', 'taxId', 'street', 'zip', 'signaturesOnFile']);
  });

  it('knows which payers get claims', () => {
    expect(claimPayerProblems({ claimType: 'NO_CLAIMS', payerIdentifier: null })).toEqual([
      'no_claims',
    ]);
    expect(claimPayerProblems({ claimType: 'CLAIM_HMO', payerIdentifier: ' ' })).toEqual([
      'payer_identifier',
    ]);
    expect(claimPayerProblems({ claimType: 'CLAIM_HMO', payerIdentifier: 'X1' })).toEqual([]);
  });
});

const rules: ClaimRules = {
  claimType: 'CLAIM_MEDICAID',
  payerIdentifier: '610442',
  requiresAuthorization: true,
  claimPlaceLetters: false,
  claimNightModifier: false,
  claimTimes: true,
  claimNeedsReferrer: false,
  claimDefaultDiagnosis: null,
};
const referrer = { firstName: 'Ana', lastName: 'Ruiz', npi: '1234567893' };
const facts: ClaimFacts = {
  tripId: 'trip-1',
  tripNumber: 17,
  serviceDate: '2026-12-15',
  replaces: null,
  pickedUpAt: '09:15',
  droppedOffAt: '09:50',
  isAmbulance: false,
  member: {
    firstName: 'José',
    middleName: null,
    lastName: 'Nuñez',
    memberNumber: '90000000A',
    policyNumber: null,
    birthDate: '1950-02-03',
    sex: 'MALE',
    weightLb: 154,
    street: '1 Main St',
    unit: null,
    city: 'Glendale',
    state: 'CA',
    zip: '91204',
  },
  authorization: {
    number: 'PA-77',
    isOwnNumber: false,
    diagnoses: 'N18.6, Z99.2',
    referrer,
    ambulance: { reason: 'NO_AMBULANCE', conditions: null, stretcherPurpose: null },
  },
  from: { label: 'Home', address: '1 Main St, Glendale, CA 91204', facility: null },
  to: {
    label: 'Clinic',
    address: '5 Oak Ave, Floor 2, Burbank, CA 91502',
    facility: { type: 'DIALYSIS', claimLetter: 'J' },
  },
  charge: {
    isOutdated: false,
    loadedMiles: '6.30',
    waitBlockMinutes: 30,
    lines: [
      { type: 'BASE', code: 'A0130', units: '1.00', rate: '50.00', amount: '50.00' },
      { type: 'LOADED_MILES', code: 'A0380', units: '6.30', rate: '3.00', amount: '18.90' },
      { type: 'MINIMUM', code: null, units: '1.00', rate: '11.10', amount: '11.10' },
      { type: 'WAIT', code: 'T2007', units: '60.00', rate: '0.50', amount: '30.00' },
    ],
  },
  codes: { ESCORT: 'A0424' },
};
const prepare = (change: Partial<ClaimFacts> = {}, wishes: Partial<ClaimRules> = {}) =>
  prepareClaim({ ...facts, ...change }, { ...rules, ...wishes });
const contentOf = (...args: Parameters<typeof prepare>): ClaimContent => {
  const { content, problems } = prepare(...args);
  if (content === null) {
    throw new Error(problems.join());
  }
  return content;
};
const codesOf = (content: ClaimContent) =>
  content.trips.flatMap(({ lines }) =>
    lines.map(({ code, modifiers }) => [code, ...modifiers].join('-')),
  );

describe('a trip on a claim', () => {
  it('puts what is added up to the lowest fare on the base fare, and waiting in blocks', () => {
    const content = contentOf();
    expect(content).toMatchObject({ total: '110.00', diagnoses: ['N186', 'Z992'] });
    expect(content.trips[0]?.lines).toEqual([
      { code: 'A0130', modifiers: [], units: '1.00', amount: '61.10', note: 'PU 0915 DO 0950' },
      { code: 'A0380', modifiers: [], units: '6.30', amount: '18.90', note: null },
      { code: 'T2007', modifiers: [], units: '2.00', amount: '30.00', note: null },
    ]);
  });

  it('adds the letters of the places and the night modifier only when the payer wants them', () => {
    expect(codesOf(contentOf({}, { claimPlaceLetters: true }))).toEqual([
      'A0130-RJ',
      'A0380-RJ',
      'T2007-RJ',
    ]);
    const night = (pickedUpAt: string) =>
      codesOf(contentOf({ pickedUpAt }, { claimNightModifier: true }))[0];
    expect(night('06:59')).toBe('A0130-UJ');
    expect(night('07:00')).toBe('A0130');
    expect(night('18:59')).toBe('A0130');
    expect(night('19:00')).toBe('A0130-UJ');
  });

  it('does not write the same modifier twice', () => {
    const lines = [
      { type: 'BASE', code: 'A0130-UJ', units: '1.00', rate: '50.00', amount: '50.00' },
    ] as const;
    const charge = { ...facts.charge!, waitBlockMinutes: 1, lines };
    expect(
      codesOf(contentOf({ charge, pickedUpAt: '20:00' }, { claimNightModifier: true })),
    ).toEqual(['A0130-UJ']);
  });

  it('takes a code of today when the price was saved without one', () => {
    const escort = { type: 'ESCORT', code: null, units: '1.00', rate: '10.00', amount: '10.00' };
    const charge = { ...facts.charge!, waitBlockMinutes: 1, lines: [escort] };
    expect(codesOf(contentOf({ charge: charge as ClaimFacts['charge'] }))).toEqual(['A0424']);
    expect(prepare({ charge: charge as ClaimFacts['charge'], codes: {} }).problems).toEqual([
      'escort_code',
    ]);
  });

  it('tells everything that is missing at once', () => {
    expect(prepare({ charge: null }).problems).toEqual(['no_price']);
    expect(
      prepare(
        {
          member: {
            ...facts.member,
            lastName: 'Արամ',
            birthDate: null,
            memberNumber: null,
            zip: null,
          },
          authorization: null,
          to: { label: 'Clinic', address: 'the clinic', facility: null },
          pickedUpAt: null,
        },
        { claimPlaceLetters: true, claimNightModifier: true },
      ).problems,
    ).toEqual([
      'member_name',
      'birth_date',
      'member_number',
      'member_address',
      'authorization',
      'diagnosis',
      'dropoff_address',
      'pickup_letter',
      'dropoff_letter',
      'pickup_time',
    ]);
  });

  it('asks for the doctor only when the payer needs one, and never sends half of one', () => {
    const withDoctor = (change: object) => ({
      authorization: {
        ...facts.authorization!,
        referrer: { firstName: null, lastName: 'Ruiz', npi: '1234567893', ...change },
      },
    });
    const needed = { claimNeedsReferrer: true };
    expect(contentOf(withDoctor({}), needed).referrer).toEqual({
      firstName: null,
      lastName: 'Ruiz',
      npi: '1234567893',
    });
    for (const missing of [{ lastName: null }, { npi: null }, { npi: '1234567890' }]) {
      expect(prepare(withDoctor(missing), needed).problems).toEqual(['referrer']);
      expect(contentOf(withDoctor(missing)).referrer).toBeNull();
    }
    const usual = { requiresAuthorization: false, claimDefaultDiagnosis: 'Z02.9' };
    expect(prepare({ authorization: null }, { ...usual, ...needed }).problems).toEqual([
      'referrer',
    ]);
  });

  it('uses the usual diagnosis of the payer only when the authorization has none', () => {
    const usual = { claimDefaultDiagnosis: 'Z02.9', requiresAuthorization: false };
    expect(contentOf({}, usual).diagnoses).toEqual(['N186', 'Z992']);
    expect(contentOf({ authorization: null }, usual)).toMatchObject({
      diagnoses: ['Z029'],
      authorization: null,
    });
    expect(
      contentOf({ authorization: { ...facts.authorization!, diagnoses: null } }, usual).diagnoses,
    ).toEqual(['Z029']);
  });

  it('keeps a number of the company to itself', () => {
    const own = { authorization: { ...facts.authorization!, isOwnNumber: true } };
    expect(contentOf(own, { requiresAuthorization: false })).toMatchObject({
      authorization: null,
      diagnoses: ['N186', 'Z992'],
    });
    expect(prepare(own).problems).toEqual(['authorization']);
  });

  it('prefers the policy number over the member number', () => {
    const member = { ...facts.member, policyNumber: 'P-5' };
    expect(contentOf({ member }).patient.id).toBe('P-5');
    expect(contentOf().patient.id).toBe('90000000A');
  });
});

const back = contentOf({
  tripId: 'trip-2',
  tripNumber: 18,
  pickedUpAt: '13:00',
  droppedOffAt: '13:40',
  from: { ...facts.to },
  to: { ...facts.from },
});

describe('one claim for a day', () => {
  const one = { memberId: 'a', content: contentOf() };
  const two = { memberId: 'a', content: back };

  it('joins trips of the same passenger, day and authorization', () => {
    expect(joinClaims([one, two], false)).toHaveLength(2);
    const [joined, ...others] = joinClaims([one, two], true);
    expect(others).toEqual([]);
    expect(joined?.content.total).toBe('220.00');
    expect(joined?.content.trips.map(({ tripNumber }) => tripNumber)).toEqual([17, 18]);
  });

  it('always joins the trips of a corrected claim, and only them', () => {
    const corrected = (content: ClaimContent) => ({
      memberId: 'a',
      content: { ...content, replaces: 'ICN1' },
    });
    const trips = [corrected(contentOf()), corrected(back), one];
    expect(joinClaims(trips, false).map(({ content }) => content.trips.length)).toEqual([2, 1]);
    expect(joinClaims(trips, true).map(({ content }) => content.trips.length)).toEqual([2, 1]);
  });

  it('keeps apart what cannot be on one claim', () => {
    const otherDay = contentOf({ serviceDate: '2026-12-16' });
    const otherNumber = contentOf({
      authorization: { ...facts.authorization!, number: 'PA-78' },
    });
    for (const other of [
      { memberId: 'b', content: back },
      { memberId: 'a', content: otherDay },
      { memberId: 'a', content: otherNumber },
      { memberId: 'a', content: { ...one.content, referrer: null } },
    ]) {
      expect(joinClaims([one, other], true)).toHaveLength(2);
    }
    // 17 trips with 3 lines each are more than the 50 lines of a claim.
    const many = Array.from({ length: 17 }, () => one);
    expect(joinClaims(many, true).map(({ content }) => content.trips.length)).toEqual([16, 1]);
  });
});

describe('an ambulance', () => {
  const order = {
    reason: 'SPECIALIST',
    conditions: 'BED_CONFINED,NEEDS_AMBULANCE',
    stretcherPurpose: 'Cannot sit up',
  };
  const byAmbulance = (change: Partial<ClaimFacts> = {}) => ({
    isAmbulance: true,
    authorization: { ...facts.authorization!, ambulance: order },
    ...change,
  });
  const milesOf = (units: string) =>
    contentOf(byAmbulance({ charge: { ...facts.charge!, lines: [], loadedMiles: units } })).trips[0]
      ?.miles;

  it('tells why it was needed and how far it drove', () => {
    const content = contentOf(byAmbulance());
    expect(content.ambulance).toEqual({
      weightLb: 154,
      reason: 'SPECIALIST',
      conditions: ['NEEDS_AMBULANCE', 'BED_CONFINED'],
      stretcherPurpose: 'Cannot sit up',
      pickupZip: null,
    });
    expect(content.trips[0]?.miles).toBe('6.30');
    expect(contentOf(byAmbulance({ isAmbulance: false }))).toMatchObject({
      ambulance: null,
      trips: [{ miles: null }],
    });
    expect(contentOf(byAmbulance(), { claimType: 'CLAIM_MEDICARE' }).ambulance?.pickupZip).toBe(
      '91204',
    );
  });

  it('rounds the miles up like Medicare', () => {
    expect(['0.01', '12.30', '12.31', '99.99', '100.01'].map(milesOf)).toEqual([
      '0.10',
      '12.30',
      '12.40',
      '100.00',
      '101.00',
    ]);
  });

  it('needs a reason, and miles when it drove', () => {
    expect(prepare({ isAmbulance: true }).problems).toEqual(['ambulance_reason']);
    expect(prepare({ isAmbulance: true, authorization: null }).problems).toContain(
      'ambulance_reason',
    );
    const lines = facts.charge!.lines.slice(0, 1);
    const charge = { ...facts.charge!, lines, loadedMiles: '0.00' };
    expect(prepare(byAmbulance({ charge })).problems).toEqual(['ambulance_miles']);
    expect(prepare({ charge }).problems).toEqual([]);
  });

  it('is never on one claim with another vehicle', () => {
    const one = { memberId: 'a', content: contentOf(byAmbulance()) };
    expect(joinClaims([one, one], true)).toHaveLength(1);
    expect(joinClaims([one, { memberId: 'a', content: contentOf() }], true)).toHaveLength(2);
  });

  it('knows the names of conditions', () => {
    expect(parseConditions('')).toEqual([]);
    expect(parseConditions('BED_CONFINED,HUNGRY')).toBeNull();
    expect(parseConditions('toString')).toBeNull();
  });
});

describe('837P file', () => {
  const file: ClaimFile = {
    number: 12,
    createdAt: '2026-12-17T09:05',
    isTest: false,
    sender: {
      name: 'Sun Rides LLC',
      npi: '1234567893',
      taxId: '123456789',
      taxonomy: NEMT_TAXONOMY,
      address: {
        street: '10 Sunset Blvd',
        unit: 'Suite 2',
        city: 'Glendale',
        state: 'CA',
        zip: '91204-1234',
      },
      contactName: 'Billing Office',
      phone: '+18185550100',
      email: 'billing@example.com',
      submitterIdType: 'TAX_ID',
      submitterId: '123456789',
      receiverIdType: 'MUTUAL',
      receiverId: 'CLEARING01',
      receiverName: 'Clearing House',
    },
    payer: {
      name: 'Medi-Cal',
      identifier: '610442',
      claimType: 'CLAIM_MEDICAID',
      placeOfService: '41',
      providerNumber: null,
      sendsAddresses: true,
    },
    claims: [{ ...contentOf(), number: 'C000031', isVoid: false }],
  };
  const rowsOf = (change: Partial<ClaimFile> = {}) => write837P({ ...file, ...change }).split('~');

  it('writes a complete file', () => {
    expect(rowsOf()).toEqual([
      'ISA*00*          *00*          *30*123456789      *ZZ*CLEARING01     *261217*0905*^*00501*000000012*1*P*:',
      'GS*HC*123456789*CLEARING01*20261217*0905*12*X*005010X222A1',
      'ST*837*0001*005010X222A1',
      'BHT*0019*00*12*20261217*0905*CH',
      'NM1*41*2*SUN RIDES LLC*****46*123456789',
      'PER*IC*BILLING OFFICE*TE*8185550100*EM*BILLING@EXAMPLE.COM',
      'NM1*40*2*CLEARING HOUSE*****46*CLEARING01',
      'HL*1**20*1',
      'PRV*BI*PXC*343900000X',
      'NM1*85*2*SUN RIDES LLC*****XX*1234567893',
      'N3*10 SUNSET BLVD*SUITE 2',
      'N4*GLENDALE*CA*912041234',
      'REF*EI*123456789',
      'HL*2*1*22*0',
      'SBR*P*18*******MC',
      'NM1*IL*1*NUNEZ*JOSE****MI*90000000A',
      'N3*1 MAIN ST',
      'N4*GLENDALE*CA*91204',
      'DMG*D8*19500203*M',
      'NM1*PR*2*MEDI-CAL*****PI*610442',
      'CLM*C000031*110***41:B:1*Y*A*Y*Y',
      'REF*G1*PA-77',
      'HI*ABK:N186*ABF:Z992',
      'NM1*DN*1*RUIZ*ANA****XX*1234567893',
      'NM1*PW*2',
      'N3*1 MAIN ST',
      'N4*GLENDALE*CA*91204',
      'NM1*45*2*CLINIC',
      'N3*5 OAK AVE*FLOOR 2',
      'N4*BURBANK*CA*91502',
      'LX*1',
      'SV1*HC:A0130*61.1*UN*1***1:2',
      'DTP*472*D8*20261215',
      'REF*6R*C000031-1',
      'NTE*ADD*PU 0915 DO 0950',
      'LX*2',
      'SV1*HC:A0380*18.9*UN*6.3***1:2',
      'DTP*472*D8*20261215',
      'REF*6R*C000031-2',
      'LX*3',
      'SV1*HC:T2007*30*UN*2***1:2',
      'DTP*472*D8*20261215',
      'REF*6R*C000031-3',
      'SE*42*0001',
      'GE*1*12',
      'IEA*1*000000012',
      '',
    ]);
  });

  it('gives the second trip of a claim its own addresses', () => {
    const [joined] = joinClaims(
      [
        { memberId: 'a', content: contentOf() },
        { memberId: 'a', content: back },
      ],
      true,
    );
    const rows = rowsOf({ claims: [{ ...joined!.content, number: 'C1', isVoid: false }] });
    expect(rows.filter((row) => row.startsWith('CLM'))).toEqual(['CLM*C1*220***41:B:1*Y*A*Y*Y']);
    const second = rows.indexOf('LX*4');
    expect(rows.slice(second, second + 11)).toEqual([
      'LX*4',
      'SV1*HC:A0130*61.1*UN*1***1:2',
      'DTP*472*D8*20261215',
      'REF*6R*C1-4',
      'NTE*ADD*PU 1300 DO 1340',
      'NM1*PW*2',
      'N3*5 OAK AVE*FLOOR 2',
      'N4*BURBANK*CA*91502',
      'NM1*45*2*HOME',
      'N3*1 MAIN ST',
      'N4*GLENDALE*CA*91204',
    ]);
  });

  it('replaces another claim at the payer', () => {
    const claimOf = (isVoid: boolean) => {
      const claims = [{ ...contentOf(), replaces: 'ICN-1', number: 'C2', isVoid }];
      return rowsOf({ claims }).filter((row) => /^(CLM|REF\*(G1|F8))/.test(row));
    };
    expect(claimOf(false)).toEqual(['CLM*C2*110***41:B:7*Y*A*Y*Y', 'REF*G1*PA-77', 'REF*F8*ICN-1']);
    // A cancellation has the same content, only with another code.
    expect(claimOf(true)).toEqual(['CLM*C2*110***41:B:8*Y*A*Y*Y', 'REF*G1*PA-77', 'REF*F8*ICN-1']);
  });

  it('writes the details of an ambulance between the numbers and the diagnoses', () => {
    const ambulance = {
      weightLb: 154,
      reason: 'SPECIALIST',
      conditions: ['NEEDS_AMBULANCE', 'BED_CONFINED'],
      stretcherPurpose: 'Cannot sit up',
      pickupZip: null,
    } as const;
    const first = contentOf();
    const trips = [
      { ...first.trips[0]!, miles: '6.30' },
      { ...back.trips[0]!, miles: '6.30' },
      { ...back.trips[0]!, miles: '7.00' },
    ];
    const claimOf = (change: object) =>
      rowsOf({
        payer: { ...file.payer, sendsAddresses: false },
        claims: [
          { ...first, trips, ambulance: { ...ambulance, ...change }, number: 'C1', isVoid: false },
        ],
      });
    const rows = claimOf({});
    const start = rows.findIndex((row) => row.startsWith('CLM*'));
    expect(rows.slice(start + 1, start + 6)).toEqual([
      'REF*G1*PA-77',
      'CR1*LB*154**D*DH*6.3****CANNOT SIT UP',
      'CRC*07*Y*09*12',
      'HI*ABK:N186*ABF:Z992',
      'NM1*DN*1*RUIZ*ANA****XX*1234567893',
    ]);
    // The addresses are always sent, and the distance again only where it is different.
    expect(rows.filter((row) => row.startsWith('NM1*PW'))).toHaveLength(1 + 2 * 3);
    const third = rows.indexOf('LX*7');
    expect(rows.slice(third + 1, third + 4)).toEqual([
      'SV1*HC:A0130*61.1*UN*1***1:2',
      'CR1*LB*154**D*DH*7****CANNOT SIT UP',
      'DTP*472*D8*20261215',
    ]);
    expect(rows.filter((row) => row.startsWith('CR1'))).toHaveLength(4);

    const all = Object.keys(AMBULANCE_CONDITIONS) as AmbulanceCondition[];
    const little = { weightLb: null, stretcherPurpose: null };
    expect(
      claimOf({ ...little, conditions: all }).filter((row) => /^(CR1\*\*.*6|CRC)/.test(row)),
    ).toEqual(['CR1****D*DH*6.3', 'CRC*07*Y*09*12*04*01*05', 'CRC*07*Y*07*06*08']);
    const none = claimOf({ ...little, conditions: [] });
    expect(none.filter((row) => row.startsWith('CRC'))).toEqual([]);
  });

  it('follows the wishes of the payer', () => {
    const rows = rowsOf({
      isTest: true,
      payer: {
        ...file.payer,
        sendsAddresses: false,
        providerNumber: 'NMT01',
        claimType: 'CLAIM_HMO',
      },
    });
    expect(rows[0]).toMatch(/\*1\*T\*:$/);
    expect(rows).toContain('SBR*P*18*******HM');
    expect(rows).toContain('REF*G2*NMT01');
    expect(rows.filter((row) => /^NM1\*(PW|45)/.test(row))).toEqual([]);
  });

  it('has a first row with a fixed width, and counts its rows', () => {
    const rows = rowsOf({ claims: [file.claims[0]!, { ...file.claims[0]!, number: 'C2' }] });
    expect(rows[0]).toHaveLength(105);
    const start = rows.findIndex((row) => row.startsWith('ST*'));
    const end = rows.findIndex((row) => row.startsWith('SE*'));
    expect(rows[end]).toBe(`SE*${end - start + 1}*0001`);
    expect(rows.filter((row) => row.startsWith('HL*'))).toEqual([
      'HL*1**20*1',
      'HL*2*1*22*0',
      'HL*3*1*22*0',
    ]);
  });

  it('cannot be broken by a sign inside a text', () => {
    const { patient } = file.claims[0]!;
    const rows = rowsOf({
      claims: [{ ...file.claims[0]!, patient: { ...patient, lastName: 'Lee~*GE*1:2' } }],
    });
    expect(rows).toContain('NM1*IL*1*LEE GE 1 2*JOSE****MI*90000000A');
  });
});
