import { fieldProblems, MAX_ANSWER_FILE_BYTES, MAX_IMPORT_BYTES } from '@armoosa/contracts';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { IncomingMessage } from 'node:http';
import helmet from 'helmet';
import { invalid } from './common/app-error.js';
import { ErrorFilter } from './common/error.filter.js';
import { env } from './config/env.js';
import { ErrorReports } from './errors/error-reports.js';

const jsonAt =
  (address: RegExp) =>
  ({ url = '', headers }: IncomingMessage) =>
    address.test(url) && headers['content-type']?.startsWith('application/json') === true;
const isImport = jsonAt(/^\/v1\/companies\/[^/]+\/(records\/[^/]+|trips)\/import$/);
const isAnswerFile = jsonAt(/^\/v1\/companies\/[^/]+\/claims\/answer-file$/);

/** Settings shared by the running API and the tests. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('v1');
  // The web server runs on the same machine and passes on the visitor's address.
  app.set('trust proxy', 'loopback');
  app.use(helmet());
  // Only these files may be large. Everything else keeps the usual limit of 100 KB.
  app.useBodyParser('json', { limit: MAX_IMPORT_BYTES, type: isImport });
  // Some signs, like the end of a line, are longer in JSON than in the file.
  app.useBodyParser('json', { limit: 1.25 * MAX_ANSWER_FILE_BYTES, type: isAnswerFile });
  app.useBodyParser('json');
  app.use(cookieParser());
  app.enableCors({ origin: [env.WEB_URL], credentials: true });
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) => invalid(fieldProblems(issues)),
    }),
  );
  app.useGlobalFilters(new ErrorFilter(app.get(ErrorReports)));
  app.enableShutdownHooks();
}
