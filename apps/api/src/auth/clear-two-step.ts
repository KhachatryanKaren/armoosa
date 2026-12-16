import type { Transaction } from '@armoosa/database';

/**
 * Lets the person sign in with the password alone. The old codes stop working.
 * Answers `false` when two-step login was already off.
 */
export async function clearTwoStep(tx: Transaction, userId: string): Promise<boolean> {
  const turnedOff = await tx.user.updateMany({
    where: { id: userId, twoStepAt: { not: null } },
    data: { twoStepAt: null },
  });
  if (turnedOff.count === 0) {
    return false;
  }
  await tx.twoStep.deleteMany({ where: { userId } });
  await tx.recoveryCode.deleteMany({ where: { userId } });
  return true;
}

/** Ends the login on every device. */
export async function endSessions(tx: Transaction, userId: string): Promise<void> {
  await tx.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
