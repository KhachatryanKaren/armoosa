import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Codes of authenticator apps (RFC 6238), with the values that every such app supports.
const STEP_SECONDS = 30;
const DIGITS = 6;
/** A phone clock can be a little wrong, and typing takes time. */
const STEPS_AROUND = [0, -1, 1];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Base32, the form in which authenticator apps read a secret. */
export function toBase32(bytes: Uint8Array): string {
  const bits = Array.from(bytes, (byte) => byte.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((part) => LETTERS.charAt(parseInt(part.padEnd(5, '0'), 2)))
    .join('');
}

function fromBase32(text: string): Buffer {
  const bits = Array.from(text, (letter) =>
    LETTERS.indexOf(letter).toString(2).padStart(5, '0'),
  ).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export const createTotpSecret = (): string => toBase32(randomBytes(20));

export const stepAt = (time: number): number => Math.floor(time / 1000 / STEP_SECONDS);

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', fromBase32(secret)).update(counter).digest();
  const offset = digest.readUInt8(digest.length - 1) & 15;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** The step this code belongs to, or `null` when it is wrong or not newer than `lastStep`. */
export function matchingStep(
  secret: string,
  code: string,
  lastStep: number,
  now = Date.now(),
): number | null {
  const given = Buffer.from(code);
  const matches = (step: number) => {
    const expected = Buffer.from(totpCode(secret, step));
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
  return (
    STEPS_AROUND.map((distance) => stepAt(now) + distance).find(
      (step) => step > lastStep && matches(step),
    ) ?? null
  );
}

/** Opened by the authenticator app when it reads the QR code. */
export function totpUri(secret: string, email: string, product: string): string {
  const query = new URLSearchParams({ secret, issuer: product }).toString();
  return `otpauth://totp/${encodeURIComponent(product)}:${encodeURIComponent(email)}?${query}`;
}
