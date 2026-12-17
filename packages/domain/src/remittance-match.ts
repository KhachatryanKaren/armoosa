import { claimStanding, type ClaimAnswerKind, type ClaimStanding } from './claim-answers.js';
import { toCents, type Remittance, type RemittedClaim } from './remittance.js';

export const REMITTED_STATES = [
  /** Can be saved. */
  'NEW',
  /** Somebody has entered it already, or the file is here for the second time. */
  'KNOWN',
  /** Nothing happens to the claim, for example when the payer reverses a refusal. */
  'NO_CHANGE',
  /** The payment is for another company. */
  'OTHER_COMPANY',
  'NOT_FOUND',
  'NOT_SENT',
  /** Also when it was corrected. */
  'CANCELLED',
  /** The payer decided about another price than the one of the claim. */
  'OTHER_PRICE',
  'MORE_THAN_CLAIM',
  /** The payer takes back another amount than the one that is paid. */
  'OTHER_TAKE_BACK',
  /** A code for rare cases, which a person must read. */
  'UNKNOWN_STATUS',
] as const;
export type RemittedState = (typeof REMITTED_STATES)[number];

/** Problems of one answer that also stop the other answers for the same claim. */
const STOPPING: readonly RemittedState[] = [
  'OTHER_PRICE',
  'MORE_THAN_CLAIM',
  'OTHER_TAKE_BACK',
  'UNKNOWN_STATUS',
];

const PROCESSED = ['1', '2', '3', '4'];
/** Processed, and sent on to another insurance of the patient. */
const FORWARDED = ['19', '20', '21'];
const REVERSAL = '22';

export interface DatedAnswer {
  readonly kind: ClaimAnswerKind;
  readonly amount: string | null;
  readonly payerNumber: string | null;
  readonly reference: string | null;
  readonly answeredOn: string;
}

export interface SavedClaimState {
  readonly number: string;
  readonly total: string;
  readonly state: 'OPEN' | 'NOT_SENT' | 'CANCELLED';
  /** It asks the payer to cancel another claim. */
  readonly isVoid: boolean;
  /** The number of our claim that asks the payer to cancel this one. */
  readonly voidedBy: string | null;
  /** The ones that count, oldest first. */
  readonly answers: readonly DatedAnswer[];
}

export interface NewAnswer extends DatedAnswer {
  readonly note: string | null;
}

export interface MatchedLine {
  readonly claim: RemittedClaim;
  readonly state: RemittedState;
  /** What the payer says. `null` when the app does not understand it. */
  readonly kind: ClaimAnswerKind | null;
  readonly note: string | null;
}

export interface MatchedPayment {
  readonly payment: Remittance;
  readonly isOurs: boolean;
  readonly lines: readonly MatchedLine[];
}

export interface RemittanceMatch {
  readonly payments: readonly MatchedPayment[];
  /** Answers to save, in the order of the file, and where each claim stands after all of them. */
  readonly changes: ReadonlyMap<
    string,
    { readonly answers: readonly NewAnswer[]; readonly standing: ClaimStanding }
  >;
}

/** The place of an answer, because it can be entered later than the next one. */
export function placeOf(answers: readonly { answeredOn: string }[], answeredOn: string): number {
  const later = answers.findIndex((other) => other.answeredOn > answeredOn);
  return later === -1 ? answers.length : later;
}

const digits = (value: string) => value.replace(/\D/g, '');

/** Claim numbers start with 1 in every company, so a file of another company would fit. */
function isOwn(payment: Remittance, setup: { npi: string | null; taxId: string | null }): boolean {
  const pairs = [
    [payment.payeeNpi, setup.npi],
    [payment.payeeTaxId, setup.taxId],
  ] as const;
  const known = pairs.flatMap(([theirs, ours]) =>
    theirs === null || ours === null ? [] : [digits(theirs) === digits(ours)],
  );
  return known.length === 0 || known.includes(true);
}

function kindOf({ status, paid }: RemittedClaim): ClaimAnswerKind | null {
  const cents = toCents(paid);
  if (status === REVERSAL) {
    return cents <= 0n ? 'REFUSED' : null;
  }
  const isForwarded = FORWARDED.includes(status);
  if (cents < 0n || !(isForwarded || PROCESSED.includes(status))) {
    return null;
  }
  // A refused claim is also "processed". Only the amount tells the difference.
  return cents > 0n ? 'PAID' : isForwarded ? 'ACCEPTED' : 'REFUSED';
}

/** A refusal always has a reason, at least the status. */
function noteOf({ status, reasons }: RemittedClaim, kind: ClaimAnswerKind | null): string | null {
  const isPlain = kind === 'PAID' || (PROCESSED.includes(status) && reasons !== null);
  return [isPlain ? null : `CLP-${status}`, reasons].filter(Boolean).join('; ') || null;
}

/** A payer may divide a claim into parts, which together have its price. */
function hasSamePrice(claim: RemittedClaim, payment: Remittance, total: string): boolean {
  const size = claim.status === REVERSAL ? -toCents(total) : toCents(total);
  const parts = payment.claims.filter(
    ({ number, status }) =>
      number === claim.number && (status === REVERSAL) === (claim.status === REVERSAL),
  );
  return (
    toCents(claim.charged) === size ||
    parts.reduce((sum, { charged }) => sum + toCents(charged), 0n) === size
  );
}

/**
 * A person often enters a payment before its file comes, without its number or as `Check 7`. It is
 * safer to show a payment as known than to save it twice.
 */
function isSame(saved: DatedAnswer, answer: DatedAnswer, isReversal: boolean): boolean {
  if (saved.kind !== answer.kind || saved.amount !== answer.amount) {
    return false;
  }
  const [one, other] = [saved.reference, answer.reference];
  return (
    one === other ||
    (!isReversal && (one === null || other === null || one.includes(other) || other.includes(one)))
  );
}

class ClaimBook {
  /** Saved answers that the file has not mentioned yet. */
  private readonly unseen: DatedAnswer[];
  private readonly all: DatedAnswer[];
  readonly added: NewAnswer[] = [];
  problem: RemittedState | null = null;

  constructor(readonly saved: SavedClaimState) {
    this.unseen = [...saved.answers];
    this.all = [...saved.answers];
  }

  standing(): ClaimStanding {
    return claimStanding(this.all);
  }

  /** The payer has done what a cancellation asks for. */
  confirm(answer: NewAnswer): RemittedState {
    if (this.standing().answer === 'ACCEPTED') {
      return 'KNOWN';
    }
    this.all.splice(placeOf(this.all, answer.answeredOn), 0, answer);
    this.added.push(answer);
    return 'NEW';
  }

  add(answer: NewAnswer, isReversal: boolean, reversed: bigint): RemittedState {
    const known = this.unseen.findIndex((other) => isSame(other, answer, isReversal));
    if (known !== -1) {
      this.unseen.splice(known, 1);
      return 'KNOWN';
    }
    const place = placeOf(this.all, answer.answeredOn);
    const paid = toCents(claimStanding(this.all.slice(0, place)).paid);
    if (isReversal && paid !== reversed) {
      return 'OTHER_TAKE_BACK';
    }
    if (paid === 0n ? isReversal : !isReversal && answer.kind === 'REFUSED') {
      // Only a reversal takes money back. A second insurance can pay nothing after the first one.
      return 'NO_CHANGE';
    }
    this.all.splice(place, 0, answer);
    if (toCents(this.standing().paid) > toCents(this.saved.total)) {
      return 'MORE_THAN_CLAIM';
    }
    this.added.push(answer);
    return 'NEW';
  }
}

/** Finds our claims in the payments, and decides for each answer whether it can be saved. */
export function matchRemittances(
  payments: readonly Remittance[],
  claims: readonly SavedClaimState[],
  setup: { readonly npi: string | null; readonly taxId: string | null },
  today: string,
): RemittanceMatch {
  const books = new Map(claims.map((claim) => [claim.number, new ClaimBook(claim)]));

  const stateOf = (
    book: ClaimBook | undefined,
    claim: RemittedClaim,
    kind: ClaimAnswerKind | null,
    payment: Remittance,
  ): RemittedState => {
    if (book === undefined) {
      return 'NOT_FOUND';
    }
    const isReversal = claim.status === REVERSAL;
    if (book.saved.state !== 'OPEN') {
      // A payer reverses the old claim when it accepts the corrected one.
      return book.saved.state === 'CANCELLED' && isReversal ? 'NO_CHANGE' : book.saved.state;
    }
    if (kind === null) {
      return 'UNKNOWN_STATUS';
    }
    if (!hasSamePrice(claim, payment, book.saved.total)) {
      return 'OTHER_PRICE';
    }
    const paidOn = payment.paidOn ?? today;
    const answer = {
      kind,
      amount: kind === 'PAID' ? claim.paid : null,
      payerNumber: claim.payerNumber,
      reference: payment.reference,
      // A bank transfer can be a few days ahead, but the payer has answered already.
      answeredOn: paidOn > today ? today : paidOn,
      note: noteOf(claim, kind),
    };
    return book.saved.isVoid
      ? book.confirm(answer)
      : book.add(answer, isReversal, -toCents(claim.paid));
  };

  const read = (claim: RemittedClaim) => {
    const named = books.get(claim.number);
    const isReversal = claim.status === REVERSAL;
    // The payer names the old claim, but it is the cancellation that waits for this answer.
    const book =
      (isReversal && named !== undefined && books.get(named.saved.voidedBy ?? '')) || named;
    const kind = book?.saved.isVoid === true ? (isReversal ? 'ACCEPTED' : null) : kindOf(claim);
    return { book, kind, note: noteOf(claim, kind) };
  };

  const first = payments.map((payment) => {
    const isOurs = isOwn(payment, setup);
    const lines = payment.claims.map((claim) => {
      const { book, kind, note } = read(claim);
      const state = isOurs ? stateOf(book, claim, kind, payment) : 'OTHER_COMPANY';
      if (book !== undefined && STOPPING.includes(state)) {
        book.problem ??= state;
      }
      return { book, line: { claim, kind, state, note } };
    });
    return { payment, isOurs, lines };
  });

  return {
    payments: first.map((matched) => ({
      ...matched,
      lines: matched.lines.map(({ book, line }) => ({
        ...line,
        // Half of the answers would leave a claim with a wrong amount. The first problem is the cause.
        state:
          line.state === 'NEW' || STOPPING.includes(line.state)
            ? (book?.problem ?? line.state)
            : line.state,
      })),
    })),
    changes: new Map(
      [...books].flatMap(([number, book]) =>
        book.problem !== null || book.added.length === 0
          ? []
          : [[number, { answers: book.added, standing: book.standing() }] as const],
      ),
    ),
  };
}
