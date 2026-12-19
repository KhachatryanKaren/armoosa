import type { ErrorResponse } from '@armoosa/contracts';
import {
  Catch,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ErrorReports } from '../errors/error-reports.js';
import { AppError } from './app-error.js';

const HTTP_CODES: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'bad_request',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'too_large',
  [HttpStatus.TOO_MANY_REQUESTS]: 'too_many_requests',
};

/** Gives every error the same shape. Unexpected errors are reported and never shown. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(private readonly reports: ErrorReports) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.describe(error);
    response.status(status).json(body);
  }

  private describe(error: unknown): { status: number; body: ErrorResponse } {
    if (error instanceof AppError) {
      const { status, code, message, fields } = error;
      return { status, body: { error: { code, message, ...(fields && { fields }) } } };
    }
    if (error instanceof HttpException && error.getStatus() < 500) {
      const status = error.getStatus();
      const code = HTTP_CODES[status] ?? 'request_failed';
      return { status, body: { error: { code, message: 'The request was refused' } } };
    }

    this.reports.failed('A request failed', error);
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { error: { code: 'internal', message: 'Something went wrong' } },
    };
  }
}
