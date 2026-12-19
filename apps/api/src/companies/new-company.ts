import { randomBytes } from 'node:crypto';
import { LEVELS_OF_SERVICE, NO_SHOW_REASONS } from './starter-data.js';

const SLUG_LENGTH = 40;

/** Addresses of the web app itself, now or probably later, which a company cannot take. */
export const RESERVED_SLUGS = [
  'about',
  'admin',
  'api',
  'app',
  'blog',
  'companies',
  'contact',
  'forgot-password',
  'help',
  'invite',
  'login',
  'pricing',
  'privacy',
  'register',
  'reset-password',
  'security',
  'status',
  'support',
  'terms',
];

interface NewCompany {
  readonly name: string;
  readonly slug: string;
  readonly timezone: string;
}

/** What every new company starts with. */
export const newCompany = ({ name, slug, timezone }: NewCompany) => ({
  name,
  slug,
  settings: { create: { timezone } },
  levelsOfService: { create: LEVELS_OF_SERVICE },
  noShowReasons: { create: NO_SHOW_REASONS },
});

/** Web address made from the company name. Empty when the name has no Latin letters or digits. */
export const slugOf = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');

/** The plain address first; after that, or when it cannot be used, one with a random ending. */
export function slugForAttempt(name: string, attempt: number): string {
  const slug = slugOf(name);
  return attempt === 0 && slug !== '' && !RESERVED_SLUGS.includes(slug)
    ? slug
    : `${slug || 'company'}-${randomBytes(3).toString('hex')}`;
}
