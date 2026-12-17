import { describe, expect, it } from 'vitest';
import { read835, RemittanceError } from './remittance.js';

const ISA =
  'ISA*00*          *00*          *ZZ*PAYER          *ZZ*SUN01          *260210*1200*^*00501*000000001*0*P*:';
const HEAD = [
  'BPR*I*95.5*C*ACH*CCP*01*888999777*DA*24681012*1935665544**01*111333555*DA*144444*20260212',
  'TRN*1*71700666555*1935665544',
  'DTM*405*20260210',
  'N1*PR*GOLDEN PLAN',
  'N3*1 PLAN ST',
  'N4*LOS ANGELES*CA*90001',
  'N1*PE*SUN RIDES LLC*XX*1234567893',
  'REF*TJ*123456789',
  'LX*1',
];
const CLAIMS = [
  'CLP*C000001*1*70*55.5*4.5*MC*ICN-1*41*1',
  'NM1*QC*1*STONE*ROSE****MI*90000000A',
  'SVC*HC:A0130*50*40.5**1',
  'DTM*472*20260120',
  'CAS*CO*45*5**96*.5',
  'CAS*PR*3*4',
  'SVC*HC:A0380*20*15**10',
  'CAS*CO*45*4.5',
  'CAS*PR*3*.5',
  'LQ*HE*N130',
  'CLP*C000002*1*60*0*0*MC*ICN-2*41*1',
  'NM1*QC*1*HILL*TOM',
  'CAS*CO*197*60',
  'MOA***N54*MA01',
  'CLP*C000003*1*60*60*0*MC*ICN-3*41*1',
];
const PLB = 'PLB*1234567893*20261231*WO:ICN-9*25*L6*-5';

const transaction = (rows: readonly string[]) => [
  'ST*835*0001',
  ...rows,
  `SE*${rows.length + 2}*0001`,
];
const file = (rows: readonly string[], end = '~') =>
  [
    ISA,
    'GS*HP*PAYER*SUN01*20260210*1200*1*X*005010X221A1',
    ...rows,
    'GE*1*1',
    'IEA*1*000000001',
    '',
  ].join(end);
const FILE = file(transaction([...HEAD, ...CLAIMS, PLB]));

const problemOf = (text: string) => {
  try {
    read835(text);
  } catch (error) {
    return error instanceof RemittanceError ? error.problem : error;
  }
  return null;
};

describe('read835', () => {
  it('reads payments, claims with their reasons, and other amounts', () => {
    expect(read835(FILE)).toEqual([
      {
        reference: '71700666555',
        method: 'ACH',
        paidOn: '2026-02-12',
        amount: '95.50',
        payerName: 'GOLDEN PLAN',
        payeeName: 'SUN RIDES LLC',
        payeeNpi: '1234567893',
        payeeTaxId: '123456789',
        adjustments: [
          { code: 'WO', reference: 'ICN-9', amount: '25.00' },
          { code: 'L6', reference: null, amount: '-5.00' },
        ],
        // 55.50 and 60.00 without 25.00 and with 5.00.
        isBalanced: true,
        hasAllRows: true,
        claims: [
          {
            number: 'C000001',
            patient: 'ROSE STONE',
            status: '1',
            charged: '70.00',
            paid: '55.50',
            payerNumber: 'ICN-1',
            reasons: 'CO-45 9.50; CO-96 0.50; PR-3 4.50; N130',
          },
          {
            number: 'C000002',
            patient: 'TOM HILL',
            status: '1',
            charged: '60.00',
            paid: '0.00',
            payerNumber: 'ICN-2',
            reasons: 'CO-197 60.00; N54; MA01',
          },
          {
            number: 'C000003',
            patient: '',
            status: '1',
            charged: '60.00',
            paid: '60.00',
            payerNumber: 'ICN-3',
            reasons: null,
          },
        ],
      },
    ]);
  });

  it('accepts other signs, and line breaks at any place', () => {
    const expected = read835(FILE);
    expect(read835(FILE.replaceAll('~', '~\r\n'))).toEqual(expected);
    expect(read835(file(transaction([...HEAD, ...CLAIMS, PLB]), '\n'))).toEqual(expected);
    expect(read835(file(transaction([...HEAD, ...CLAIMS, PLB]), '\r\n'))).toEqual(expected);
    expect(read835(FILE.replace(/.{80}/g, '$&\n'))).toEqual(expected);
    expect(
      read835(`${String.fromCharCode(0xfeff)}${FILE.replaceAll('*', '|').replaceAll(':', '>')}`),
    ).toEqual(expected);
  });

  it('reads several payments, also without money or claims', () => {
    const second = ['BPR*H*0*C*NON************20260213', 'TRN*1*0002*1', 'N1*PR*GOLDEN PLAN'];
    const payments = read835(file([...transaction([...HEAD, ...CLAIMS]), ...transaction(second)]));
    expect(payments).toMatchObject([
      { isBalanced: false, adjustments: [] },
      { reference: '0002', method: 'NON', amount: '0.00', isBalanced: true, claims: [] },
    ]);
    expect(payments[1]).toMatchObject({ payeeName: '', payeeNpi: null, payeeTaxId: null });
  });

  it('refuses other files, and files that are cut off or changed', () => {
    for (const text of [
      '',
      'Claim;Paid',
      '%PDF-1.7',
      'ISA',
      `${FILE}\0`,
      file(['ST*999*1', 'SE*2*1']),
    ]) {
      expect(problemOf(text), text.slice(0, 20)).toBe('not_an_answer_file');
    }
    for (const text of [
      FILE.slice(0, 60),
      FILE.slice(0, 700),
      FILE.slice(0, FILE.indexOf('GE*')),
      FILE.replace('CLP*C000002*1*60*0', 'CLP*C000002*1*60*O'),
      FILE.replace('CLP*C000002*1', 'CLP**1'),
    ]) {
      expect(problemOf(text), text.slice(-20)).toBe('damaged_file');
    }
  });

  it('warns when rows or money are missing', () => {
    expect(read835(FILE.replace('CAS*CO*197*60~', ''))).toMatchObject([
      { isBalanced: true, hasAllRows: false },
    ]);
    expect(read835(FILE.replace('CLP*C000003*1*60*60*0*MC*ICN-3*41*1~', ''))).toMatchObject([
      { isBalanced: false, hasAllRows: false },
    ]);
  });

  it('keeps the reasons short enough to save', () => {
    const many = Array.from({ length: 60 }, (_, index) => `CAS*CO*${index + 1}*1`);
    const [payment] = read835(file(transaction([...HEAD, 'CLP*C1*1*60*0', ...many])));
    const reasons = payment?.claims[0]?.reasons ?? '';
    expect(reasons.length).toBeLessThanOrEqual(280);
    expect(reasons).toMatch(/^CO-1 1\.00; .* 1\.00$/);
  });
});
