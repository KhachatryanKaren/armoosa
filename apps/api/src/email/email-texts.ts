import { summaryText, type ErrorSummary } from '../common/error-summary.js';
import type { EmailContent } from './email.service.js';

const IGNORE = 'If you did not ask for this, you can ignore this email.';

export const resetEmail = (url: string): EmailContent => ({
  subject: 'Choose a new password',
  paragraphs: ['Somebody asked for a new password for your login.'],
  button: { label: 'Choose a new password', url },
  footer: `The link works once, for 30 minutes. ${IGNORE} Your password stays the same.`,
});

export const passwordChangedEmail = (): EmailContent => ({
  subject: 'Your password was changed',
  paragraphs: [
    'The password of your login was changed, and your other devices were signed out.',
    'If this was not you, ask for a new password on the sign-in page at once and tell the administrator of your company.',
  ],
});

export const twoStepResetEmail = (who: string): EmailContent => ({
  subject: 'Your two-step login was turned off',
  paragraphs: [
    `${who} turned off your two-step login, and all your devices were signed out.`,
    'Sign in with your password, and turn on two-step login again with your new phone.',
    'If you did not ask for this, change your password at once and tell the administrator of your company.',
  ],
});

interface InvitationNames {
  readonly firstName: string;
  readonly companyName: string;
}

export const invitationEmail = (
  { firstName, companyName }: InvitationNames,
  url: string,
): EmailContent => ({
  subject: `Join ${companyName}`,
  paragraphs: [`Hello ${firstName},`, `${companyName} invites you to join its team.`],
  button: { label: 'Open the invitation', url },
  footer: 'The link works once, for 24 hours. Do not give it to anybody else.',
});

export const historyChangedEmail = (
  companyName: string,
  days: readonly string[],
  url: string,
): EmailContent => ({
  subject: `The change history of ${companyName} was changed`,
  paragraphs: [
    'The daily check found events that do not fit their seal. The app never changes saved events, so somebody may have changed them directly in the database.',
    `Days (UTC): ${days.slice(0, 10).join(', ')}${days.length > 10 ? ` and ${days.length - 10} more` : ''}.`,
    'Open the change history to see the details, and tell the people who run your server.',
  ],
  button: { label: 'Open the change history', url },
});

/** For the person who runs the server. It has no names and no data of companies. */
export const errorEmail = (
  source: 'server' | 'website',
  what: string,
  summary: ErrorSummary,
): EmailContent => ({
  subject: `Something broke on the ${source}`,
  paragraphs: [`${what}.`, ...summaryText(summary).split('\n')],
  footer:
    'The same error is sent again after an hour at the earliest. The server log has every error.',
});
