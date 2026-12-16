import { Injectable, Logger } from '@nestjs/common';
import { summarize, summaryText, type ErrorSummary } from '../common/error-summary.js';
import { env } from '../config/env.js';
import { errorEmail } from '../email/email-texts.js';
import { EmailService } from '../email/email.service.js';

type Source = 'server' | 'website';

const HOUR_MS = 60 * 60_000;
/** In one hour. Anybody can send reports of the website, so they have their own limit. */
const MOST_EMAILS = 5;

/** Writes unexpected errors into the log, and tells the person who runs the server by email. */
@Injectable()
export class ErrorReports {
  private readonly logger = new Logger(ErrorReports.name);
  /** When an email about an error was sent last. Forgotten when the server stops. */
  private readonly sent: Record<Source, Map<string, number>> = {
    server: new Map(),
    website: new Map(),
  };

  constructor(private readonly email: EmailService) {}

  /** `what` says in words which work failed. */
  failed(what: string, error: unknown): void {
    this.report('server', what, summarize(error));
  }

  report(source: Source, what: string, summary: ErrorSummary): void {
    this.logger.error(`${what}: ${summaryText(summary)}`);
    if (env.OPERATOR_EMAIL !== undefined && this.isNew(source, summary)) {
      // Never throws, and nobody has to wait for it.
      void this.email.send(env.OPERATOR_EMAIL, errorEmail(source, what, summary));
    }
  }

  private isNew(source: Source, { type, code, place }: ErrorSummary): boolean {
    const now = Date.now();
    const sent = this.sent[source];
    for (const [key, time] of sent) {
      if (now - time >= HOUR_MS) {
        sent.delete(key);
      }
    }
    const key = [type, code, place[0]].join('|');
    if (sent.has(key) || sent.size >= MOST_EMAILS) {
      return false;
    }
    sent.set(key, now);
    return true;
  }
}
