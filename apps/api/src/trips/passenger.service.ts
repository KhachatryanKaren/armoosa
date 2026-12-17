import type { Coverage, CoverageQuery, PassengerRide } from '@armoosa/contracts';
import { AUTHORIZED_STATUSES } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { notFound } from '../common/app-error.js';

/** The few facts about a passenger that the form of a trip needs. */
@Injectable()
export class PassengerService {
  constructor(private readonly audit: AuditService) {}

  ride(member: Member, id: string): Promise<PassengerRide> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await tx.member.findFirst({
        where: { id, companyId },
        include: { levelOfService: true, payer: true },
      });
      if (row === null) {
        throw notFound();
      }
      await this.audit.record(tx, member, { action: 'READ', entityType: 'member', entityId: id });
      const { street, unit, city, state, zip, escorts, careAttendants } = row;
      const named = [row.levelOfService, row.payer].filter((record) => record !== null);
      return {
        street,
        unit,
        city,
        state,
        zip,
        levelOfServiceId: row.levelOfServiceId,
        payerId: row.payerId,
        escorts,
        careAttendants,
        names: Object.fromEntries(named.map((record) => [record.id, record.name])),
      };
    });
  }

  coverage(
    { companyId, run }: Member,
    memberId: string,
    { payerId, day }: CoverageQuery,
  ): Promise<Coverage> {
    return run(async (tx) => {
      const payer = await tx.payer.findFirst({ where: { id: payerId, companyId } });
      if (payer === null) {
        throw notFound();
      }
      const date = new Date(day);
      const rows = await tx.authorization.findMany({
        where: {
          companyId,
          memberId,
          payerId,
          validFrom: { lte: date },
          validTo: { gte: date },
        },
        include: {
          _count: {
            select: { trips: { where: { companyId, status: { in: [...AUTHORIZED_STATUSES] } } } },
          },
        },
        orderBy: [{ validTo: 'asc' }, { id: 'asc' }],
      });
      return {
        needsAuthorization: payer.requiresAuthorization,
        authorizations: rows
          .filter(
            ({ tripsAuthorized, _count }) =>
              tripsAuthorized === null || _count.trips < tripsAuthorized,
          )
          .map(({ id, number }) => ({ id, number })),
      };
    });
  }
}
