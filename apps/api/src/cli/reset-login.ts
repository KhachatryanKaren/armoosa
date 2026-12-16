import type { PrismaClient } from '@armoosa/database';
import { AuditService, systemActor } from '../audit/audit.service.js';
import { clearTwoStep, endSessions } from '../auth/clear-two-step.js';

/**
 * Turns two-step login off for a person whom no company owner can help: an owner, or somebody
 * who works in several companies. Every company of the person sees it in its history.
 */
export function resetLogin(
  client: PrismaClient,
  email: string,
): Promise<'done' | 'unknown' | 'already_off'> {
  const audit = new AuditService();
  return client.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { email }, include: { memberships: true } });
    if (user === null) {
      return 'unknown';
    }
    if (!(await clearTwoStep(tx, user.id))) {
      return 'already_off';
    }
    await endSessions(tx, user.id);
    for (const { id, companyId } of user.memberships) {
      await audit.record(tx, systemActor(companyId), {
        action: 'UPDATE',
        entityType: 'team_member',
        entityId: id,
        before: { email, twoStep: true },
        after: { email, twoStep: false, signedOut: true },
      });
    }
    return 'done';
  });
}
