import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

const KEY = Buffer.from(env.DATA_KEY, 'base64');
const ALGORITHM = 'aes-256-gcm';
/** Written in front of every value, so the key or method can change later. */
const VERSION = 'v1';

/**
 * Encrypts a text. `place` (company, kind, field) is sealed with it,
 * so a value copied to another company or field cannot be read there.
 */
export function encrypt(text: string, place: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, KEY, iv).setAAD(Buffer.from(place));
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [VERSION, ...[iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url'))].join(
    '.',
  );
}

export function decrypt(sealed: string, place: string): string {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== VERSION || iv === undefined || tag === undefined || data === undefined) {
    throw new Error('Unknown format of an encrypted value');
  }
  const decipher = createDecipheriv(ALGORITHM, KEY, Buffer.from(iv, 'base64url'))
    .setAAD(Buffer.from(place))
    .setAuthTag(Buffer.from(tag, 'base64url'));
  return decipher.update(data, 'base64url', 'utf8') + decipher.final('utf8');
}

/**
 * Signs a text, so a later change is noticed. Each purpose has its own key.
 * With another DATA_KEY all older signatures are wrong.
 */
export function sign(text: string, purpose: string): string {
  const key = Buffer.from(hkdfSync('sha256', KEY, '', purpose, 32));
  return createHmac('sha256', key).update(text).digest('base64url');
}
