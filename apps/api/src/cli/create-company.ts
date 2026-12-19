import { emailSchema, textSchema } from '@armoosa/contracts';
import { createDatabaseClient, isUniqueViolation } from '@armoosa/database';
import { ALL_PERMISSIONS } from '@armoosa/domain';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { createSecretToken, hashToken } from '../auth/tokens.js';
import { newCompany, RESERVED_SLUGS } from '../companies/new-company.js';
import { env } from '../config/env.js';

const USAGE = `Usage:
  pnpm run company:create --name "City Transport" --slug city-transport \\
    --email owner@example.com --first Anna --last Petrosyan [--timezone America/Los_Angeles]
`;

const inputSchema = z.object({
  name: textSchema(),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .refine((value) => !RESERVED_SLUGS.includes(value), { message: 'This slug is reserved' }),
  email: emailSchema,
  first: textSchema(60),
  last: textSchema(60),
  timezone: z.string().default('America/Los_Angeles'),
});

/** Creates a company for someone else, and the invitation link of its owner. */
async function main(): Promise<void> {
  const string = { type: 'string' } as const;
  const { values } = parseArgs({
    options: {
      name: string,
      slug: string,
      email: string,
      first: string,
      last: string,
      timezone: string,
    },
  });
  const input = inputSchema.safeParse(values);
  if (!input.success) {
    process.stderr.write(`${z.prettifyError(input.error)}\n\n${USAGE}`);
    process.exitCode = 1;
    return;
  }

  const { name, slug, email, first, last, timezone } = input.data;
  const token = createSecretToken();
  // Runs outside of the API and its limited role, so this needs the owner link.
  const { DIRECT_URL } = process.env;
  if (!DIRECT_URL) {
    process.stderr.write('DIRECT_URL is needed in .env\n');
    process.exitCode = 1;
    return;
  }
  const client = createDatabaseClient(DIRECT_URL);
  try {
    await client.company.create({
      data: {
        ...newCompany({ name, slug, timezone }),
        invitations: {
          create: {
            email,
            firstName: first,
            lastName: last,
            role: 'OWNER',
            permissions: [...ALL_PERMISSIONS],
            tokenHash: hashToken(token),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        },
      },
    });
    process.stdout.write(
      `Company "${name}" is ready. Owner link, valid for 24 hours:\n${env.WEB_URL}/invite#${token}\n`,
    );
  } catch (error) {
    process.stderr.write(
      isUniqueViolation(error) ? `The slug "${slug}" is already used\n` : 'Could not save\n',
    );
    process.exitCode = 1;
  } finally {
    await client.$disconnect();
  }
}

await main();
