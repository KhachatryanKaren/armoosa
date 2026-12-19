import { fromHundredths, toHundredths } from './charges.js';

/** What a payer says about a claim. `ACCEPTED` means only that the payer will decide later. */
export const CLAIM_ANSWERS = ['ACCEPTED', 'REFUSED', 'PAID'] as const;
export type ClaimAnswerKind = (typeof CLAIM_ANSWERS)[number];

export interface ClaimAnswer {
  readonly kind: ClaimAnswerKind;
  readonly amount: string | null;
  /** The number of the claim at the payer. */
  readonly payerNumber: string | null;
}

export interface ClaimStanding {
  readonly answer: ClaimAnswerKind | null;
  readonly paid: string;
  readonly payerNumber: string | null;
}

/** Where a claim stands after all its answers, oldest first and without the wrong ones. */
export function claimStanding(answers: readonly ClaimAnswer[]): ClaimStanding {
  let answer: ClaimAnswerKind | null = null;
  let payerNumber: string | null = null;
  let paid = 0n;
  for (const next of answers) {
    payerNumber = next.payerNumber ?? payerNumber;
    if (next.kind === 'PAID') {
      paid += toHundredths(next.amount ?? '0');
      answer = 'PAID';
    } else if (next.kind === 'REFUSED') {
      // A payer that refuses a paid claim takes its money back.
      paid = 0n;
      answer = 'REFUSED';
    } else if (answer !== 'PAID') {
      answer = 'ACCEPTED';
    }
  }
  return { answer, paid: fromHundredths(paid), payerNumber };
}
