import type { ErrorReport } from '@armoosa/contracts';
import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EmailContent, EmailService } from '../email/email.service.js';
import { startTestApi, type TestApi } from '../testing.js';
import { ErrorReports } from './error-reports.js';

describe('error reports', () => {
  beforeAll(() => Logger.overrideLogger(false));
  afterEach(() => vi.useRealTimers());

  const start = () => {
    const emails: EmailContent[] = [];
    const service: Pick<EmailService, 'send'> = {
      send: (_, content) => {
        emails.push(content);
        return Promise.resolve('test');
      },
    };
    return { emails, reports: new ErrorReports(service as EmailService) };
  };
  const errorAt = (line: number) =>
    Object.assign(new Error('Duplicate key: maria@example.com'), {
      code: 'P2002',
      stack: `Error: Duplicate key: maria@example.com\n    at save (file:///app/a.js:${line}:1)`,
    });

  it('tell where an error happened, and never its text', () => {
    const { emails, reports } = start();
    reports.failed('A request failed', errorAt(1));
    expect(emails[0]?.paragraphs).toEqual([
      'A request failed.',
      'Error (P2002)',
      '  at save (file:///app/a.js:1:1)',
    ]);
    expect(JSON.stringify(emails)).not.toContain('maria');
  });

  it('send the same error once an hour, and only a few others', () => {
    vi.useFakeTimers();
    const { emails, reports } = start();
    reports.failed('A request failed', errorAt(1));
    reports.failed('A request failed', errorAt(1));
    expect(emails).toHaveLength(1);
    for (let line = 2; line < 20; line += 1) {
      reports.failed('A request failed', errorAt(line));
    }
    expect(emails).toHaveLength(5);
    // Reports of the website cannot push out those of the server, and the other way round.
    reports.report('website', 'A page', { type: 'Error', code: null, place: [] });
    expect(emails).toHaveLength(6);
    vi.advanceTimersByTime(60 * 60_000);
    reports.failed('A request failed', errorAt(1));
    expect(emails).toHaveLength(7);
  });

  describe('of the website', () => {
    let api: TestApi;
    beforeAll(async () => (api = await startTestApi()));
    afterAll(() => api.close());

    const report: ErrorReport = {
      type: 'TypeError',
      code: null,
      place: ['at save (/_next/static/chunks/a1.js:1:200)'],
      page: '/oakview/invoices/0198b5a0-0000-7000-8000-000000000001',
    };
    const send = (body: object) => api.browser().post('/api/v1/error-reports').send(body);

    it('come without a login, and ids are taken out', async () => {
      await send(report).expect(204);
      expect(api.emails).toMatchObject([
        { to: 'operator@example.com', subject: 'Something broke on the website' },
      ]);
      expect(api.emails[0]?.paragraphs[0]).toBe('The page /oakview/invoices/:id stopped working.');
    });

    it('cannot carry other texts', async () => {
      await send({ ...report, type: 'Maria Alvarez, born 1950' }).expect(400);
      await send({ ...report, page: '/trips?search=Maria' }).expect(400);
      await send({ ...report, place: ['Maria Alvarez'] }).expect(400);
    });
  });
});
