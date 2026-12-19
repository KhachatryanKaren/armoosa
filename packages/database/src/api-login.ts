import { inContext } from './context.js';
import type { PrismaClient } from './generated/client.js';

/**
 * The database login of the API. It has no rights of its own: without switching to the limited role
 * `armoosa_api`, as every transaction does, it cannot read a single table.
 */
export const API_LOGIN = 'armoosa_login';

/** The password becomes a part of SQL text, so only characters without a meaning there. */
const SAFE_PASSWORD = /^[A-Za-z0-9_-]{40,}$/;

/** Creates the login, or gives it a new password. Needs the connection of the owner. */
export async function prepareApiLogin(owner: PrismaClient, password: string): Promise<void> {
  if (!SAFE_PASSWORD.test(password)) {
    throw new Error('The password must have at least 40 letters, digits, "_" or "-"');
  }
  await owner.$transaction(async (tx) => {
    const found = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM pg_roles WHERE rolname = ${API_LOGIN}`;
    await tx.$executeRawUnsafe(
      found.length === 0
        ? `CREATE ROLE "${API_LOGIN}" LOGIN NOINHERIT NOBYPASSRLS PASSWORD '${password}'`
        : `ALTER ROLE "${API_LOGIN}" LOGIN NOINHERIT PASSWORD '${password}'`,
    );
    await tx.$executeRawUnsafe(
      `GRANT "armoosa_api" TO "${API_LOGIN}" WITH INHERIT FALSE, SET TRUE`,
    );
  });
}

/** The same address with the login of the API. */
export function withApiLogin(connectionString: string, password: string): string {
  const url = new URL(connectionString);
  url.username = API_LOGIN;
  url.password = password;
  return url.toString();
}

/** Whether this connection could read tables without row-level security, like the owner can. */
export async function hasOwnRights(client: Pick<PrismaClient, '$queryRaw'>): Promise<boolean> {
  const [row] = await client.$queryRaw<{ strong: boolean }[]>`
    SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb
      OR has_table_privilege(session_user, 'company', 'SELECT') AS strong
    FROM pg_roles WHERE rolname = session_user`;
  return row?.strong !== false;
}

/** Throws unless the login can work for the API, and can do nothing more than that. */
export async function checkApiLogin(client: PrismaClient): Promise<void> {
  if (await hasOwnRights(client)) {
    throw new Error('The login has more rights than it needs');
  }
  const companies = await inContext(client, {}, (tx) => tx.company.count());
  if (companies !== 0) {
    throw new Error('The login sees companies without a context');
  }
}
