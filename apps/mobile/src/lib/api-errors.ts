/** The server answered that it cannot do this. Sending it again does not help. */
export class RefusedError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

/** No internet, or the server has a problem. Worth another try later. */
export class UnreachableError extends Error {}

/** The login has ended. The person has to sign in again. */
export class SignedOutError extends Error {}
