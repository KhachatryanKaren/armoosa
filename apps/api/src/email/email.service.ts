import type { EmailDelivery } from '@armoosa/contracts';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize, summaryText } from '../common/error-summary.js';
import { env } from '../config/env.js';
import { renderEmail } from './render-email.js';

export interface EmailContent {
  readonly subject: string;
  readonly paragraphs: readonly string[];
  readonly button?: { readonly label: string; readonly url: string };
  readonly footer?: string;
}

/** In the root of the project, and ignored by Git: the emails contain login links. */
const TEST_FOLDER = fileURLToPath(new URL('../../../../.emails/', import.meta.url));

/**
 * Sends emails. No email service is connected yet, so nothing leaves this computer:
 * in development the emails become files, and in production they are off.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  /** What will happen to an email now. */
  readonly mode: Extract<EmailDelivery, 'test' | 'off'> =
    env.NODE_ENV === 'production' ? 'off' : 'test';

  /** Never throws: the work that the email tells about is already saved. */
  async send(to: string, content: EmailContent): Promise<EmailDelivery> {
    if (this.mode === 'off') {
      return 'off';
    }
    try {
      await mkdir(TEST_FOLDER, { recursive: true, mode: 0o700 });
      const name = `${new Date().toISOString().replaceAll(':', '-')}-${randomUUID().slice(0, 8)}`;
      await writeFile(join(TEST_FOLDER, `${name}.html`), renderEmail(to, content), { mode: 0o600 });
      return 'test';
    } catch (error) {
      this.logger.error(`An email could not be written: ${summaryText(summarize(error))}`);
      return 'failed';
    }
  }
}
