import { describe, expect, it } from 'vitest';
import { invitationEmail, passwordChangedEmail } from './email-texts.js';
import { renderEmail } from './render-email.js';

describe('renderEmail', () => {
  it('shows names as text, never as a part of the page', () => {
    const names = { firstName: '<img src=x>', companyName: 'Rides & "More"' };
    const html = renderEmail(
      'a-->b@example.com',
      invitationEmail(names, 'https://x.test/invite#t'),
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('a-->b');
    expect(html).toContain('Rides &amp; &quot;More&quot;');
    expect(html).toContain('href="https://x.test/invite#t"');
  });

  it('has no link when there is nothing to open', () => {
    expect(renderEmail('a@example.com', passwordChangedEmail())).not.toContain('href');
  });
});
