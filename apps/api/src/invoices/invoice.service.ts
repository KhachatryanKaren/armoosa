import {
  invoiceDocumentSchema,
  type CreatedInvoices,
  type Invoice,
  type InvoiceDocument,
  type InvoicePage,
  type InvoicePreview,
  type InvoicePreviewQuery,
  type InvoiceQuery,
  type NewInvoiceInput,
  type NewPaymentInput,
  type OpenedInvoice,
} from '@armoosa/contracts';
import { together, type Prisma, type Transaction } from '@armoosa/database';
import {
  billsEachPassenger,
  CHARGED_STATUSES,
  dueDay,
  invoiceNumber,
  invoiceState,
  postalAddress,
  toLocal,
  type ChargeLineType,
  type InvoiceStatus,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { personName } from '../trips/trip-data.js';

const PAGE_SIZE = 50;
/** More than a busy payer has in a month. Keeps an invoice printable. */
const MOST_TRIPS = 2000;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const optionalDayOf = (date: Date | null) => date && dayOf(date);

const INVOICE_INCLUDE = { payer: true, member: true } as const satisfies Prisma.InvoiceInclude;
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

const CHARGE_INCLUDE = {
  lines: { orderBy: { position: 'asc' } },
  trip: { include: { member: true, levelOfService: true, authorization: true } },
} as const satisfies Prisma.TripChargeInclude;
type ChargeRow = Prisma.TripChargeGetPayload<{ include: typeof CHARGE_INCLUDE }>;

const placeOf = (label: string | null, address: string) =>
  label === null ? address : `${label}, ${address}`;

const toItem = ({
  trip,
  lines,
  total,
  isOutdated,
}: ChargeRow): InvoiceDocument['items'][number] => ({
  tripId: trip.id,
  tripNumber: trip.number,
  payerTripNumber: trip.payerTripNumber,
  serviceDate: dayOf(trip.serviceDate),
  status: trip.status,
  memberName: personName(trip.member),
  memberNumber: trip.member.memberNumber,
  levelOfService: trip.levelOfService.name,
  from: placeOf(trip.pickupLabel, trip.pickupAddress),
  to: placeOf(trip.dropoffLabel, trip.dropoffAddress),
  authorizationNumber: trip.authorization?.number ?? null,
  lines: lines.map(({ type, code, units, rate, amount }) => ({
    type: type as ChargeLineType,
    code,
    units: units.toFixed(2),
    rate: rate.toFixed(2),
    amount: amount.toFixed(2),
  })),
  amount: total.toFixed(2),
  isOutdated,
});

function toInvoice(
  row: InvoiceRow,
  today: string,
  /** Counted from the charges, only for a draft. */
  draft?: { readonly trips: number; readonly total: Prisma.Decimal | null },
): Invoice {
  const total = draft === undefined ? row.total : (draft.total ?? row.total);
  const dueOn = optionalDayOf(row.dueOn);
  return {
    id: row.id,
    number: row.number,
    state: invoiceState(row.status as InvoiceStatus, dueOn, today),
    payerId: row.payerId,
    payerName: row.payer.name,
    memberName: row.member && personName(row.member),
    from: dayOf(row.periodFrom),
    to: dayOf(row.periodTo),
    issuedOn: optionalDayOf(row.issuedOn),
    dueOn,
    trips: draft?.trips ?? row.tripCount,
    total: total.toFixed(2),
    paid: row.paid.toFixed(2),
    balance: row.status === 'VOID' ? '0.00' : total.minus(row.paid).toFixed(2),
  };
}

const serviceDays = ({ from, to }: Pick<InvoicePreviewQuery, 'from' | 'to'>) => ({
  serviceDate: { gte: new Date(from), lte: new Date(to) },
});

/** Checked prices that are not on another invoice or on an insurance claim. */
const billable = (
  companyId: string,
  currency: string,
  { payerId, from, to }: InvoicePreviewQuery,
): Prisma.TripChargeWhereInput => ({
  companyId,
  payerId,
  currency,
  invoiceId: null,
  claimId: null,
  isOutdated: false,
  total: { gt: 0 },
  trip: serviceDays({ from, to }),
});

@Injectable()
export class InvoiceService {
  constructor(private readonly audit: AuditService) {}

  list(member: Member, { state, page }: InvoiceQuery): Promise<InvoicePage> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { today } = await this.company(tx, companyId);
      const late = { status: 'ISSUED', dueOn: { lt: new Date(today) } };
      const where: Prisma.InvoiceWhereInput = {
        companyId,
        ...(state === 'OVERDUE' && late),
        ...(state === 'UNPAID' && { status: 'ISSUED' }),
        ...((state === 'DRAFT' || state === 'PAID' || state === 'VOID') && { status: state }),
      };
      const owed = async (which: Prisma.InvoiceWhereInput) => {
        const { _count, _sum } = await tx.invoice.aggregate({
          where: { companyId, ...which },
          _count: true,
          _sum: { total: true, paid: true },
        });
        return { count: _count, amount: _sum.total?.minus(_sum.paid ?? 0).toFixed(2) ?? '0.00' };
      };
      const [total, rows, invoices, unpaid, overdue] = await together(
        () => tx.invoice.count({ where }),
        () =>
          tx.invoice.findMany({
            where,
            include: INVOICE_INCLUDE,
            orderBy: { id: 'desc' },
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
        () => tx.invoice.count({ where: { companyId } }),
        () => owed({ status: 'ISSUED' }),
        () => owed(late),
      );
      const drafts = await tx.tripCharge.groupBy({
        by: ['invoiceId'],
        where: {
          companyId,
          invoiceId: { in: rows.filter(({ status }) => status === 'DRAFT').map(({ id }) => id) },
        },
        _count: true,
        _sum: { total: true },
      });
      return {
        items: rows.map((row) => {
          const draft = drafts.find(({ invoiceId }) => invoiceId === row.id);
          return toInvoice(
            row,
            today,
            row.status === 'DRAFT'
              ? { trips: draft?._count ?? 0, total: draft?._sum.total ?? null }
              : undefined,
          );
        }),
        total,
        pageSize: PAGE_SIZE,
        invoices,
        balanceDue: unpaid.amount,
        overdue: overdue.amount,
        overdueInvoices: overdue.count,
      };
    });
  }

  preview(member: Member, query: InvoicePreviewQuery): Promise<InvoicePreview> {
    const { companyId } = member;
    const { payerId, from, to } = query;
    return member.run(async (tx) => {
      const { currency } = await this.company(tx, companyId);
      const payer = await this.payer(tx, companyId, payerId);
      const { _count, _sum } = await tx.tripCharge.aggregate({
        where: billable(companyId, currency, query),
        _count: true,
        _sum: { total: true },
      });
      const notReady = await tx.trip.count({
        where: {
          companyId,
          payerId,
          serviceDate: { gte: new Date(from), lte: new Date(to) },
          status: { in: [...CHARGED_STATUSES] },
          OR: [{ charge: { is: null } }, { charge: { isOutdated: true } }],
        },
      });
      return {
        trips: _count,
        total: _sum.total?.toFixed(2) ?? '0.00',
        notReady,
        passengers: billsEachPassenger(payer)
          ? await this.passengers(tx, billable(companyId, currency, query))
          : [],
      };
    });
  }

  open(member: Member, id: string): Promise<OpenedInvoice> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { today } = await this.company(tx, companyId);
      const row = await tx.invoice.findFirst({
        where: { id, companyId },
        include: { ...INVOICE_INCLUDE, payments: { orderBy: [{ paidOn: 'asc' }, { id: 'asc' }] } },
      });
      if (row === null) {
        throw notFound();
      }
      await this.audit.record(tx, member, { action: 'READ', entityType: 'invoice', entityId: id });

      const isDraft = row.status === 'DRAFT';
      const charges = isDraft ? await this.charges(tx, companyId, id) : [];
      return {
        invoice: toInvoice(
          row,
          today,
          isDraft ? { trips: charges.length, total: this.sum(charges) } : undefined,
        ),
        currency: row.currency,
        termDays: row.termDays,
        note: row.note,
        voidReason: row.voidReason,
        document: isDraft
          ? await this.document(tx, row, charges)
          : invoiceDocumentSchema.parse(row.document),
        payments: row.payments.map((payment) => ({
          id: payment.id,
          paidOn: dayOf(payment.paidOn),
          amount: payment.amount.toFixed(2),
          method: payment.method as OpenedInvoice['payments'][number]['method'],
          reference: payment.reference,
          savedBy: payment.savedByName,
          cancelReason: payment.cancelReason,
        })),
      };
    });
  }

  /** One draft for the payer, or one for each private client. */
  create(member: Member, input: NewInvoiceInput): Promise<CreatedInvoices> {
    const { companyId } = member;
    const { payerId, memberId, from, to, termDays, note } = input;
    return member.run(async (tx) => {
      const payer = await this.payer(tx, companyId, payerId);
      const { currency } = await this.company(tx, companyId);
      const charges = await tx.tripCharge.findMany({
        where: {
          ...billable(companyId, currency, input),
          ...(memberId !== null && { trip: { memberId, ...serviceDays(input) } }),
        },
        select: { id: true, trip: { select: { memberId: true } } },
      });
      if (charges.length === 0) {
        throw conflict('invoice_empty', 'There is nothing to bill');
      }
      if (charges.length > MOST_TRIPS) {
        throw conflict('invoice_too_long', `An invoice has at most ${MOST_TRIPS} trips`);
      }

      const people = billsEachPassenger(payer)
        ? [...new Set(charges.map(({ trip }) => trip.memberId))]
        : [null];
      const drafts = await tx.invoice.createManyAndReturn({
        data: people.map((id) => ({
          companyId,
          payerId,
          memberId: id,
          status: 'DRAFT',
          periodFrom: new Date(from),
          periodTo: new Date(to),
          termDays,
          note,
          currency,
        })),
        select: { id: true, memberId: true },
      });
      // Two people who bill at the same time cannot both get the same trip.
      const count = await tx.$executeRaw`
        UPDATE "trip_charge" c
        SET "invoice_id" = i.id, "updated_at" = now()
        FROM "invoice" i, "trip" t
        WHERE c.id = ANY(${charges.map(({ id }) => id)}::uuid[])
          AND c."invoice_id" IS NULL AND c."claim_id" IS NULL AND NOT c."is_outdated"
          AND t.id = c."trip_id" AND t."company_id" = c."company_id"
          AND i.id = ANY(${drafts.map(({ id }) => id)}::uuid[])
          AND i."company_id" = c."company_id"
          AND (i."member_id" IS NULL OR i."member_id" = t."member_id")`;
      if (count !== charges.length) {
        throw conflict('invoice_changed', 'Another person has just billed or changed a trip');
      }
      await this.audit.recordMany(
        tx,
        member,
        drafts.map((draft) => ({
          action: 'CREATE',
          entityType: 'invoice',
          entityId: draft.id,
          after: {
            payerId,
            memberId: draft.memberId,
            from,
            to,
            termDays,
            note,
            count: charges.filter(
              ({ trip }) => draft.memberId === null || trip.memberId === draft.memberId,
            ).length,
          },
        })),
      );
      return { ids: drafts.map(({ id }) => id) };
    });
  }

  deleteDraft(member: Member, id: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, id, ['DRAFT']);
      const { count } = await tx.tripCharge.updateMany({
        where: { companyId, invoiceId: id },
        data: { invoiceId: null },
      });
      await tx.invoice.delete({ where: { id, companyId } });
      await this.audit.record(tx, member, {
        action: 'DELETE',
        entityType: 'invoice',
        entityId: id,
        before: {
          payerId: row.payerId,
          from: dayOf(row.periodFrom),
          to: dayOf(row.periodTo),
          count,
        },
      });
    });
  }

  removeTrip(member: Member, id: string, tripId: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await this.lock(tx, companyId, id, ['DRAFT']);
      const { count } = await tx.tripCharge.updateMany({
        where: { companyId, invoiceId: id, tripId },
        data: { invoiceId: null },
      });
      if (count === 0) {
        throw notFound();
      }
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'invoice',
        entityId: id,
        before: { tripId },
        after: { tripId: null },
      });
    });
  }

  /** Gives the invoice its number and saves everything on it for good. */
  issue(member: Member, id: string, expectedTotal: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, id, ['DRAFT']);
      // A correction of one of the trips waits, and is refused afterwards.
      await tx.$queryRaw`
        SELECT id FROM "trip_charge" WHERE "invoice_id" = ${id}::uuid ORDER BY id FOR UPDATE`;
      const charges = await this.charges(tx, companyId, id);
      const total = this.sum(charges);
      if (total === null) {
        throw conflict('invoice_empty', 'There is nothing to bill');
      }
      if (charges.some(({ isOutdated }) => isOutdated)) {
        throw conflict('invoice_needs_check', 'A trip was corrected after its price was saved');
      }
      if (total.toFixed(2) !== expectedTotal) {
        throw conflict('invoice_changed', 'A price has just changed');
      }

      const { today } = await this.company(tx, companyId);
      const year = Number(today.slice(0, 4));
      const { lastNumber } = await tx.invoiceCounter.upsert({
        where: { companyId_year: { companyId, year } },
        create: { companyId, year, lastNumber: 1 },
        update: { lastNumber: { increment: 1 } },
      });
      const number = invoiceNumber(year, lastNumber);
      const dueOn = dueDay(today, row.termDays);
      await tx.invoice.update({
        where: { id, companyId },
        data: {
          status: 'ISSUED',
          number,
          issuedOn: new Date(today),
          dueOn: new Date(dueOn),
          tripCount: charges.length,
          total,
          document: await this.document(tx, row, charges),
        },
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'invoice',
        entityId: id,
        before: { status: 'DRAFT' },
        after: { status: 'ISSUED', number, dueOn, total: total.toFixed(2), count: charges.length },
      });
    });
  }

  /** For a wrong invoice. It keeps its number and its trips can be billed again. */
  makeVoid(member: Member, id: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, id, ['ISSUED', 'PAID']);
      if (!row.paid.isZero()) {
        throw conflict('invoice_has_payments', 'Cancel the payments first');
      }
      await tx.tripCharge.updateMany({
        where: { companyId, invoiceId: id },
        data: { invoiceId: null },
      });
      await tx.invoice.update({
        where: { id, companyId },
        data: { status: 'VOID', voidReason: reason },
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'invoice',
        entityId: id,
        before: { status: row.status },
        after: { status: 'VOID' },
        reason,
      });
    });
  }

  addPayment(member: Member, id: string, input: NewPaymentInput): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, id, ['ISSUED']);
      const { today } = await this.company(tx, companyId);
      if (input.paidOn > today) {
        throw invalid({ paidOn: 'future_date' });
      }
      const paid = row.paid.plus(input.amount);
      if (paid.gt(row.total)) {
        throw invalid({ amount: 'more_than_balance' });
      }
      const { id: paymentId } = await tx.payment.create({
        data: {
          ...input,
          companyId,
          invoiceId: id,
          paidOn: new Date(input.paidOn),
          savedByName: member.actorName,
        },
      });
      await tx.invoice.update({
        where: { id, companyId },
        data: { paid, status: paid.equals(row.total) ? 'PAID' : 'ISSUED' },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'payment',
        entityId: paymentId,
        after: { number: row.number, ...input },
      });
    });
  }

  cancelPayment(member: Member, id: string, paymentId: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, id, ['ISSUED', 'PAID']);
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, companyId, invoiceId: id },
      });
      if (payment === null) {
        throw notFound();
      }
      if (payment.cancelReason !== null) {
        throw conflict('payment_cancelled', 'The payment is cancelled already');
      }
      await tx.payment.update({
        where: { id: paymentId, companyId },
        data: { cancelReason: reason },
      });
      await tx.invoice.update({
        where: { id, companyId },
        data: { paid: row.paid.minus(payment.amount), status: 'ISSUED' },
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'payment',
        entityId: paymentId,
        before: { number: row.number, amount: payment.amount.toFixed(2) },
        after: { number: row.number, amount: null },
        reason,
      });
    });
  }

  /** Other changes of the same invoice wait until this one is finished. */
  private async lock(
    tx: Transaction,
    companyId: string,
    id: string,
    allowed: readonly InvoiceStatus[],
  ): Promise<InvoiceRow> {
    await tx.$queryRaw`SELECT id FROM "invoice" WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.invoice.findFirst({ where: { id, companyId }, include: INVOICE_INCLUDE });
    if (row === null) {
      throw notFound();
    }
    if (!allowed.some((status) => status === row.status)) {
      throw conflict('invoice_step_not_allowed', `This is not possible: ${row.status}`);
    }
    return row;
  }

  private charges(tx: Transaction, companyId: string, invoiceId: string): Promise<ChargeRow[]> {
    return tx.tripCharge.findMany({
      where: { companyId, invoiceId },
      include: CHARGE_INCLUDE,
      orderBy: [
        { trip: { serviceDate: 'asc' } },
        { trip: { pickupAt: 'asc' } },
        { trip: { number: 'asc' } },
      ],
    });
  }

  /** `null` without any charge. Decimal adds exactly. */
  private sum([first, ...others]: readonly ChargeRow[]): Prisma.Decimal | null {
    return first === undefined
      ? null
      : others.reduce((sum, { total }) => sum.plus(total), first.total);
  }

  private async payer(tx: Transaction, companyId: string, id: string) {
    const payer = await tx.payer.findFirst({ where: { id, companyId } });
    if (payer === null) {
      throw invalid({ payerId: 'unknown_reference' });
    }
    return payer;
  }

  /** What each private client has to pay, by name. */
  private async passengers(
    tx: Transaction,
    where: Prisma.TripChargeWhereInput,
  ): Promise<InvoicePreview['passengers']> {
    const charges = await tx.tripCharge.findMany({
      where,
      select: { total: true, trip: { select: { member: true } } },
      orderBy: [
        { trip: { member: { lastName: 'asc' } } },
        { trip: { member: { firstName: 'asc' } } },
        { trip: { memberId: 'asc' } },
      ],
    });
    const people = new Map<string, { name: string; trips: number; total: Prisma.Decimal }>();
    for (const { total, trip } of charges) {
      const known = people.get(trip.member.id);
      people.set(trip.member.id, {
        name: personName(trip.member),
        trips: (known?.trips ?? 0) + 1,
        total: known?.total.plus(total) ?? total,
      });
    }
    return [...people].map(([memberId, person]) => ({
      memberId,
      ...person,
      total: person.total.toFixed(2),
    }));
  }

  private async document(
    tx: Transaction,
    { companyId, payer, member }: InvoiceRow,
    charges: readonly ChargeRow[],
  ): Promise<InvoiceDocument> {
    const { name, settings } = await tx.company.findUniqueOrThrow({
      where: { id: companyId },
      include: { settings: true },
    });
    return {
      company: {
        name,
        address: settings?.billingAddress ?? null,
        phone: settings?.billingPhone ?? null,
        email: settings?.billingEmail ?? null,
        taxId: settings?.taxId ?? null,
        paymentInstructions: settings?.paymentInstructions ?? null,
      },
      payer:
        member === null
          ? { name: payer.name, address: payer.mailingAddress, contact: payer.contact }
          : { name: personName(member), address: postalAddress(member), contact: null },
      items: charges.map(toItem),
    };
  }

  private async company(tx: Transaction, companyId: string) {
    const { currency, timezone } = await tx.companySettings.findUniqueOrThrow({
      where: { companyId },
    });
    return { currency, today: toLocal(new Date(), timezone).day };
  }
}
