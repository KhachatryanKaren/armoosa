import type { AuditPage, AuditQuery, HistoryCheck, OpenHistoryInput } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Member } from '../auth/access.js';
import { TwoStepService } from '../auth/two-step.service.js';
import { AppError } from '../common/app-error.js';
import { AuditService } from './audit.service.js';
import { SealService } from './seal.service.js';

const PAGE_SIZE = 50;
const OPEN_MS = 15 * 60_000;
/** The event that opens the history. It belongs to one device, named by its session. */
const OPENED = 'history';

/** Reading the change history. It needs the password again, also on a signed-in device. */
@Injectable()
export class HistoryService {
  constructor(
    private readonly audit: AuditService,
    private readonly seals: SealService,
    private readonly twoStep: TwoStepService,
  ) {}

  /** Opens it for this device and company. Who opened it is a part of the history too. */
  async open(
    member: Member,
    sessionId: string,
    { password, code }: OpenHistoryInput,
  ): Promise<void> {
    await this.twoStep.identify(member.userId, password, code);
    await member.run((tx) =>
      this.audit.record(tx, member, { action: 'READ', entityType: OPENED, entityId: sessionId }),
    );
  }

  check(member: Member, sessionId: string): Promise<HistoryCheck> {
    return member.run(async (tx) => {
      await this.secondsLeft(tx, member, sessionId);
      return this.seals.check(tx, member.companyId);
    });
  }

  list(
    member: Member,
    sessionId: string,
    { cursor, action, entityType }: AuditQuery,
  ): Promise<AuditPage> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const closesInSeconds = await this.secondsLeft(tx, member, sessionId);
      const rows = await tx.auditEvent.findMany({
        // Ids are time-ordered (UUID version 7), so the id is also the position in the list.
        where: { companyId, action, entityType, ...(cursor && { id: { lt: cursor } }) },
        orderBy: { id: 'desc' },
        take: PAGE_SIZE + 1,
      });
      const items = rows.slice(0, PAGE_SIZE);
      return {
        items: items.map((row) => ({
          id: row.id,
          actorName: row.actorName,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          before: row.before as AuditPage['items'][number]['before'],
          after: row.after as AuditPage['items'][number]['after'],
          reason: row.reason,
          ip: row.ip,
          userAgent: row.userAgent,
          createdAt: row.createdAt.toISOString(),
        })),
        nextCursor: rows.length > PAGE_SIZE ? (items.at(-1)?.id ?? null) : null,
        closesInSeconds,
      };
    });
  }

  private async secondsLeft(
    tx: Transaction,
    { companyId, userId }: Member,
    sessionId: string,
  ): Promise<number> {
    const opened = await tx.auditEvent.findFirst({
      where: {
        companyId,
        entityType: OPENED,
        entityId: sessionId,
        actorId: userId,
        createdAt: { gt: new Date(Date.now() - OPEN_MS) },
      },
      orderBy: { id: 'desc' },
    });
    if (opened === null) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'password_needed',
        'Enter the password again to open the change history',
      );
    }
    return Math.ceil((opened.createdAt.getTime() + OPEN_MS - Date.now()) / 1000);
  }
}
