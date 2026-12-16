import { emailSchema } from '@armoosa/contracts';
import { createDatabaseClient } from '@armoosa/database';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { twoStepResetEmail } from '../email/email-texts.js';
import { EmailService } from '../email/email.service.js';
import { resetLogin } from './reset-login.js';

const USAGE = `Usage:
  pnpm run two-step:reset --email person@example.com

Make sure first that the request really comes from this person, for example with a call
to a number that you already know.
`;

const ANSWERS = {
  done: 'Two-step login is off, and the person is signed out everywhere. They can sign in with the password.\n',
  unknown: 'Nobody has a login with this email\n',
  already_off: 'This person does not use two-step login\n',
};

/** For a person who lost both the phone and the recovery codes. */
async function main(): Promise<void> {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  const input = z.object({ email: emailSchema }).safeParse(values);
  if (!input.success) {
    process.stderr.write(`${z.prettifyError(input.error)}\n\n${USAGE}`);
    process.exitCode = 1;
    return;
  }
  // Runs outside of the API and its limited role, so this needs the owner link.
  const { DIRECT_URL } = process.env;
  if (!DIRECT_URL) {
    process.stderr.write('DIRECT_URL is needed in .env\n');
    process.exitCode = 1;
    return;
  }

  const { email } = input.data;
  const client = createDatabaseClient(DIRECT_URL);
  try {
    const result = await resetLogin(client, email);
    if (result === 'done') {
      await new EmailService().send(email, twoStepResetEmail('Our support'));
      process.stdout.write(ANSWERS.done);
    } else {
      process.stderr.write(ANSWERS[result]);
      process.exitCode = 1;
    }
  } catch {
    process.stderr.write('Could not save. Nothing was changed\n');
    process.exitCode = 1;
  } finally {
    await client.$disconnect();
  }
}

await main();
