import type { Report } from '@armoosa/contracts';
import { together, type Prisma } from '@armoosa/database';
import {
  billsEachPassenger,
  CHARGED_STATUSES,
  CLAIM_DUE_DAYS,
  debtAge,
  DEBT_AGES,
  dueDay,
  toLocal,
  type DebtAge,
} from '@armoosa/domain';
import { personName } from '../trips/trip-data.js';
import {
  countedCharge,
  dayOf,
  hundredths,
  toReport,
  toText,
  type Column,
  type ReportContext,
} from './table.js';

const OWED = ['toBill', ...DEBT_AGES, 'refusedClaims'] as const;

interface Debtor {
  readonly payerId: string | null;
  /** Only for a private client who gets own invoices. */
  readonly memberId: string | null;
  withoutPrice: number;
  readonly amounts: Record<(typeof OWED)[number], number>;
}

/**
 * Money that has not come yet, as it is today: not billed, sent, late, and refused by the payer.
 * A claim that is paid in part is closed, because an insurance often pays its own price.
 */
export async function unpaidReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, currency, timezone } = context;
  const today = toLocal(new Date(), timezone).day;

  const isBilled = {
    OR: [{ claimId: { not: null } }, { invoice: { is: { status: { not: 'DRAFT' } } } }],
  } satisfies Prisma.TripChargeWhereInput;
  const openClaims = {
    companyId,
    cancelReason: null,
    OR: [{ answer: null }, { answer: { not: 'PAID' } }],
  } satisfies Prisma.ClaimWhereInput;
  const ownBatches = { companyId, currency, isTest: false, isVoid: false };

  const [payers, withoutPrice, charges, invoices, claims, batches] = await together(
    () =>
      tx.payer.findMany({
        where: { companyId },
        select: { id: true, name: true, type: true, mailingAddress: true },
      }),
    () =>
      tx.trip.groupBy({
        by: ['payerId', 'memberId'],
        where: {
          companyId,
          status: { in: [...CHARGED_STATUSES] },
          NOT: { charge: { is: countedCharge(context) } },
        },
        _count: true,
      }),
    () =>
      tx.tripCharge.findMany({
        where: { ...countedCharge(context), total: { gt: 0 }, NOT: isBilled },
        select: { payerId: true, total: true, trip: { select: { memberId: true } } },
      }),
    () =>
      tx.invoice.groupBy({
        by: ['payerId', 'memberId', 'dueOn'],
        where: { companyId, currency, status: 'ISSUED' },
        _sum: { total: true, paid: true },
      }),
    () =>
      tx.claim.groupBy({
        by: ['batchId', 'answer'],
        where: { ...openClaims, batch: ownBatches },
        _sum: { total: true },
      }),
    () =>
      tx.claimBatch.findMany({
        where: { ...ownBatches, claims: { some: openClaims } },
        select: { id: true, payerId: true, sentAt: true },
      }),
  );

  const payerOf = new Map(payers.map((payer) => [payer.id, payer]));
  const debtors = new Map<string, Debtor>();
  const debtorOf = (payerId: string | null, memberId: string | null): Debtor => {
    const key = `${payerId} ${memberId}`;
    const known = debtors.get(key);
    if (known !== undefined) return known;
    const debtor: Debtor = {
      payerId,
      memberId,
      withoutPrice: 0,
      amounts: Object.fromEntries(OWED.map((name) => [name, 0])) as Debtor['amounts'],
    };
    debtors.set(key, debtor);
    return debtor;
  };
  /** Who will get the invoice of a trip that is not billed yet. */
  const futureDebtor = (payerId: string | null, memberId: string) => {
    const payer = payerId === null ? undefined : payerOf.get(payerId);
    return debtorOf(payerId, payer !== undefined && billsEachPassenger(payer) ? memberId : null);
  };

  for (const { payerId, memberId, _count } of withoutPrice) {
    futureDebtor(payerId, memberId).withoutPrice += _count;
  }
  for (const { payerId, total, trip } of charges) {
    futureDebtor(payerId, trip.memberId).amounts.toBill += hundredths(total);
  }
  for (const { payerId, memberId, dueOn, _sum } of invoices) {
    debtorOf(payerId, memberId).amounts[debtAge(dayOf(dueOn) ?? today, today)] +=
      hundredths(_sum.total ?? 0) - hundredths(_sum.paid ?? 0);
  }
  const batchOf = new Map(batches.map((batch) => [batch.id, batch]));
  for (const { batchId, answer, _sum } of claims) {
    const batch = batchOf.get(batchId);
    if (batch === undefined) continue;
    const { payerId, sentAt } = batch;
    const place =
      sentAt === null
        ? 'toBill'
        : answer === 'REFUSED'
          ? 'refusedClaims'
          : debtAge(dueDay(toLocal(sentAt, timezone).day, CLAIM_DUE_DAYS), today);
    debtorOf(payerId, null).amounts[place] += hundredths(_sum.total ?? 0);
  }

  const memberIds = [...debtors.values()].flatMap(({ memberId }) => memberId ?? []);
  const members = await tx.member.findMany({
    where: { companyId, id: { in: memberIds } },
    select: { id: true, firstName: true, lastName: true },
  });
  const nameOf = new Map(members.map((member) => [member.id, personName(member)]));

  const owedOf = ({ amounts }: Pick<Debtor, 'amounts'>) =>
    DEBT_AGES.reduce((sum, age) => sum + amounts[age], 0);
  const rows = [...debtors.values()]
    .map((debtor) => ({
      ...debtor,
      payer: debtor.payerId === null ? null : (payerOf.get(debtor.payerId)?.name ?? null),
      passenger: debtor.memberId === null ? null : (nameOf.get(debtor.memberId) ?? null),
      owed: owedOf(debtor),
    }))
    // The largest debt is the most important one.
    .sort(
      (one, other) =>
        other.owed - one.owed ||
        other.amounts.toBill - one.amounts.toBill ||
        (one.payer ?? '').localeCompare(other.payer ?? '') ||
        (one.passenger ?? '').localeCompare(other.passenger ?? ''),
    );
  type Row = (typeof rows)[number];

  const sumOf = (value: (row: Row) => number) => rows.reduce((sum, row) => sum + value(row), 0);
  const money = (name: Column<Row>['name'], value: (row: Row) => number): Column<Row> => ({
    name,
    type: 'money',
    // A dash is easier to skip than many zeros.
    value: (row) => (value(row) === 0 ? null : toText(value(row))),
    total: toText(sumOf(value)),
    isMoney: true,
  });
  const amount = (name: 'toBill' | DebtAge | 'refusedClaims') =>
    money(name, ({ amounts }) => amounts[name]);

  const tripsWithoutPrice = sumOf((row) => row.withoutPrice);
  const unpriced: Column<Row> = {
    name: 'withoutPrice',
    type: 'number',
    value: (row) => row.withoutPrice || null,
    total: tripsWithoutPrice,
  };

  const columns: Column<Row>[] = [
    { name: 'payer', type: 'text', value: ({ payer }) => payer },
    ...(memberIds.length === 0
      ? []
      : [{ name: 'passenger', type: 'text', value: ({ passenger }: Row) => passenger } as const]),
    money('owed', ({ owed }) => owed),
    ...DEBT_AGES.map(amount),
    ...(sumOf(({ amounts }) => amounts.refusedClaims) === 0 ? [] : [amount('refusedClaims')]),
    amount('toBill'),
    ...(tripsWithoutPrice === 0 ? [] : [unpriced]),
  ];
  const late = sumOf(({ owed, amounts }) => owed - amounts.notDue);
  return toReport(context, columns, rows, {
    withoutPrice: tripsWithoutPrice,
    cards: ['owed', 'notDue', { name: 'late', type: 'money', value: toText(late) }, 'toBill'],
  });
}
