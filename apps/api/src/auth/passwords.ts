import { hash, verify } from '@node-rs/argon2';

// argon2id with the cost recommended by OWASP: 19 MiB of memory, 2 passes.
const COST = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, COST);
}

let unknownUserHash: Promise<string> | undefined;

/** Takes the same time for an unknown person, so emails cannot be guessed by timing. */
export async function verifyPassword(
  passwordHash: string | undefined,
  password: string,
): Promise<boolean> {
  unknownUserHash ??= hashPassword('nobody has this password');
  const matches = await verify(passwordHash ?? (await unknownUserHash), password);
  return matches && passwordHash !== undefined;
}
