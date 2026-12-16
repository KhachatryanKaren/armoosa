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
