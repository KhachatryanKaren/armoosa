import { accountSchema, storageName, type Account } from '../lib/account';
import { forget, forgetAccount, load, save } from '../lib/storage';
import { endRecording, sendPositions } from './recorder';

/** A sign-out does not wait longer for a bad connection. */
const MOST_MS = 3000;

const forgetPlan = async (account: Account) => {
  await forget(storageName(account, 'work'));
  await forget(storageName(account, 'seen'));
};

/** Remembers whose work is open here. */
export async function enter(account: Account): Promise<void> {
  const previous = await load('account', accountSchema);
  if (previous !== null && previous.userId !== account.userId) {
    // The steps of the other driver wait for their next login. Their plan does not.
    await forgetPlan(previous);
  }
  await save('account', account);
}

/**
 * Signs out. Steps and positions that are not sent yet stay here for the next login.
 * Nothing changes when the sign-out itself fails.
 */
export async function leave(
  account: Account,
  hasSteps: boolean,
  signOut: () => Promise<void>,
): Promise<void> {
  await Promise.race([
    sendPositions(account).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, MOST_MS)),
  ]);
  await signOut();
  const hasPositions = await endRecording(account);
  await forget('account');
  if (hasSteps || hasPositions) {
    await forgetPlan(account);
  } else {
    await forgetAccount(account);
  }
}
