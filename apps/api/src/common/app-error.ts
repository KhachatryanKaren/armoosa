import { HttpStatus } from '@nestjs/common';

/** An expected problem with a stable code that the apps can translate. */
export class AppError extends Error {
  override readonly name = 'AppError';

  constructor(
    readonly status: HttpStatus,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const unauthenticated = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'unauthenticated', 'Sign in first');

export const forbidden = (message = 'You do not have access to this action') =>
  new AppError(HttpStatus.FORBIDDEN, 'forbidden', message);

/** Also used when the record belongs to another company, so its existence is not revealed. */
export const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'not_found', 'Not found');

export const conflict = (code: string, message: string, fields?: Record<string, string>) =>
  new AppError(HttpStatus.CONFLICT, code, message, fields);

export const invalid = (fields: Record<string, string>) =>
  new AppError(HttpStatus.BAD_REQUEST, 'validation_failed', 'Some values are not valid', fields);
