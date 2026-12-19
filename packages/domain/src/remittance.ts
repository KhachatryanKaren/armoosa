/** Reads the answer of a payer to claims: the X12 file 835, version 005010X221A1. */

export interface PaymentAdjustment {
  /** For example `WO`, when the payer takes back an overpayment. */
  readonly code: string;
  readonly reference: string | null;
  /** A positive amount makes the payment smaller. */
  readonly amount: string;
}

export interface RemittedClaim {
  /** Our number of the claim. */
  readonly number: string;
  readonly patient: string;
  /** How the payer handled it. It does not say whether the payer pays. */
  readonly status: string;
  readonly charged: string;
  readonly paid: string;
  readonly payerNumber: string | null;
  /** Codes of the payer, for example `CO-45 12.50; N130`. */
  readonly reasons: string | null;
}

/** One check or bank transfer, or a message without money, with the claims that it answers. */
export interface Remittance {
  readonly reference: string | null;
  /** For example `ACH` for a bank transfer, `CHK` for a check and `NON` without money. */
  readonly method: string;
  readonly paidOn: string | null;
  readonly amount: string;
  readonly payerName: string;
  readonly payeeName: string;
  readonly payeeNpi: string | null;
  readonly payeeTaxId: string | null;
  readonly adjustments: readonly PaymentAdjustment[];
  /** Whether the claims and adjustments add up to the payment. */
  readonly isBalanced: boolean;
  /** Whether the payer counted as many rows as there are. Some payers count wrong. */
  readonly hasAllRows: boolean;
  readonly claims: readonly RemittedClaim[];
}

export const REMITTANCE_PROBLEMS = ['not_an_answer_file', 'damaged_file'] as const;
export type RemittanceProblem = (typeof REMITTANCE_PROBLEMS)[number];

export class RemittanceError extends Error {
  constructor(readonly problem: RemittanceProblem) {
    super(problem);
  }
}

/** An answer can have a note of 300 signs, and the status of the claim may come first. */
const MOST_REASONS = 280;

/** Like `toHundredths`, but a payer also writes `-20.5` and `.5`. */
export function toCents(value: string): bigint {
  const match = /^(-?)(\d{0,12})(?:\.(\d{0,2})0*)?$/.exec(value);
  if (match === null || value === '' || value === '-' || value === '.') {
    throw new RemittanceError('damaged_file');
  }
  const [, sign, whole = '', part = ''] = match;
  const cents = BigInt(whole || '0') * 100n + BigInt(part.padEnd(2, '0'));
  return sign === '-' ? -cents : cents;
}

export function fromCents(cents: bigint): string {
  const size = cents < 0n ? -cents : cents;
  const text = `${size / 100n}.${String(size % 100n).padStart(2, '0')}`;
  return cents < 0n ? `-${text}` : text;
}

function toDay(value: string): string | null {
  const day = value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  const date = new Date(`${day}T00:00:00Z`);
  return day.length === 10 && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day)
    ? day
    : null;
}

interface Segment {
  readonly name: string;
  /** The value at a position, counted like in the guides: the first one after the name is 1. */
  readonly at: (position: number) => string;
  readonly size: number;
}

/** Every file says in its first row which signs divide it. */
function divide(text: string): { segments: Segment[]; component: string } {
  // It also removes the invisible sign that some programs put first.
  const content = text.trimStart();
  const element = content[3];
  // A text never has the sign zero, and the database cannot save it.
  if (
    content.includes('\0') ||
    !content.startsWith('ISA') ||
    element === undefined ||
    /[\w\s]/.test(element)
  ) {
    throw new RemittanceError('not_an_answer_file');
  }
  const [component, end] = content.split(element, 17)[16] ?? '';
  if (component === undefined || end === undefined) {
    throw new RemittanceError('damaged_file');
  }
  // Some programs put every row on its own line, and others break the text at any place.
  const isLineEnd = end === '\r' || end === '\n';
  const rows = isLineEnd ? content.split(/[\r\n]+/) : content.replace(/[\r\n]+/g, '').split(end);
  const segments = rows
    .map((row) => row.trim())
    .filter((row) => row !== '')
    .map((row) => {
      const values = row.split(element);
      return {
        name: values[0] ?? '',
        at: (position: number) => (values[position] ?? '').trim(),
        size: values.length - 1,
      };
    });
  return { segments, component };
}

/** The same reason is often on several lines of a claim, so its amounts are added. */
class Reasons {
  private readonly amounts = new Map<string, bigint>();
  private readonly remarks = new Set<string>();

  addAdjustments({ at, size }: Segment): void {
    // One group with up to six reasons: the code, the amount and a quantity.
    for (let position = 2; position <= size; position += 3) {
      if (at(position) !== '') {
        const code = `${at(1)}-${at(position)}`;
        this.amounts.set(code, (this.amounts.get(code) ?? 0n) + toCents(at(position + 1)));
      }
    }
  }

  addRemark(code: string): void {
    if (code !== '') {
      this.remarks.add(code);
    }
  }

  toText(): string | null {
    const parts = [
      ...[...this.amounts].map(([code, cents]) => `${code} ${fromCents(cents)}`),
      ...this.remarks,
    ];
    let text = '';
    for (const part of parts) {
      const next = text === '' ? part : `${text}; ${part}`;
      if (next.length > MOST_REASONS) {
        break;
      }
      text = next;
    }
    return text === '' ? null : text;
  }
}

function readClaim(segments: readonly Segment[]): RemittedClaim {
  const [head] = segments;
  if (head === undefined || head.at(1) === '' || head.at(2) === '') {
    throw new RemittanceError('damaged_file');
  }
  const reasons = new Reasons();
  let patient = '';
  for (const segment of segments) {
    const { name, at } = segment;
    if (name === 'CAS') {
      reasons.addAdjustments(segment);
    } else if (name === 'NM1' && at(1) === 'QC') {
      patient = [at(4), at(3)].filter(Boolean).join(' ');
    } else if (name === 'LQ' && at(1) === 'HE') {
      reasons.addRemark(at(2));
    } else if (name === 'MOA') {
      [3, 4, 5, 6, 7].forEach((position) => reasons.addRemark(at(position)));
    }
  }
  return {
    number: head.at(1),
    patient,
    status: head.at(2),
    charged: fromCents(toCents(head.at(3))),
    paid: fromCents(toCents(head.at(4))),
    payerNumber: head.at(7) || null,
    reasons: reasons.toText(),
  };
}

function readAdjustments({ at, size }: Segment, component: string): PaymentAdjustment[] {
  const found: PaymentAdjustment[] = [];
  // After the number of the company and the end of its year come pairs of a code and an amount.
  for (let position = 3; position <= size; position += 2) {
    if (at(position) !== '') {
      const [code = '', ...reference] = at(position).split(component);
      found.push({
        code,
        reference: reference.join(' ').trim() || null,
        amount: fromCents(toCents(at(position + 1))),
      });
    }
  }
  return found;
}

/** Everything between `ST` and `SE`. */
function readPayment(
  segments: readonly Segment[],
  component: string,
): Omit<Remittance, 'hasAllRows'> {
  const starts = segments.flatMap(({ name }, index) => (name === 'CLP' ? [index] : []));
  const closing = segments.findIndex(({ name }) => name === 'PLB');
  const end = closing === -1 ? segments.length : closing;
  const head = segments.slice(0, starts[0] ?? end);
  const claims = starts.map((start, index) =>
    readClaim(segments.slice(start, starts[index + 1] ?? end)),
  );
  const adjustments = segments
    .filter(({ name }) => name === 'PLB')
    .flatMap((segment) => readAdjustments(segment, component));

  const payment = head.find(({ name }) => name === 'BPR');
  if (payment === undefined) {
    throw new RemittanceError('damaged_file');
  }
  const trace = head.find(({ name, at }) => name === 'TRN' && at(1) === '1');
  const madeOn = head.find(({ name, at }) => name === 'DTM' && at(1) === '405');
  const payer = head.find(({ name, at }) => name === 'N1' && at(1) === 'PR');
  const payeeStart = head.findIndex(({ name, at }) => name === 'N1' && at(1) === 'PE');
  const payee = payeeStart === -1 ? [] : head.slice(payeeStart);
  const taxNumber = payee.find(({ name, at }) => name === 'REF' && at(1) === 'TJ');
  const [named] = payee;

  const amount = toCents(payment.at(2));
  const ofClaims = claims.reduce((sum, { paid }) => sum + toCents(paid), 0n);
  const adjusted = adjustments.reduce((sum, next) => sum + toCents(next.amount), 0n);
  return {
    reference: trace?.at(2) || null,
    method: payment.at(4),
    paidOn: toDay(payment.at(16)) ?? toDay(madeOn?.at(2) ?? ''),
    amount: fromCents(amount),
    payerName: payer?.at(2) ?? '',
    payeeName: named?.at(2) ?? '',
    payeeNpi: named?.at(3) === 'XX' ? named.at(4) || null : null,
    payeeTaxId: (named?.at(3) === 'FI' ? named.at(4) : taxNumber?.at(2)) || null,
    adjustments,
    isBalanced: ofClaims - adjusted === amount,
    claims,
  };
}

/** A file can have several payments. A file that is cut off is refused as a whole. */
export function read835(text: string): Remittance[] {
  const { segments, component } = divide(text);
  const payments: Remittance[] = [];
  let start: number | null = null;
  segments.forEach(({ name, at }, index) => {
    if (name === 'ST') {
      if (at(1) !== '835') {
        throw new RemittanceError('not_an_answer_file');
      }
      if (start !== null) {
        throw new RemittanceError('damaged_file');
      }
      start = index;
    } else if (name === 'SE') {
      if (start === null) {
        throw new RemittanceError('damaged_file');
      }
      payments.push({
        ...readPayment(segments.slice(start + 1, index), component),
        // It has the number of rows from `ST` to here.
        hasAllRows: Number(at(1)) === index - start + 1,
      });
      start = null;
    }
  });
  if (payments.length === 0 && start === null) {
    throw new RemittanceError('not_an_answer_file');
  }
  if (start !== null || segments.at(-1)?.name !== 'IEA') {
    throw new RemittanceError('damaged_file');
  }
  return payments;
}
