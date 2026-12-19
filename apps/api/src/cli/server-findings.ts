export interface Finding {
  /** A `problem` has to be solved before real companies use the server. */
  readonly state: 'ok' | 'warning' | 'problem';
  readonly text: string;
}

/** `null` means that nobody could find out. */
export interface Facts {
  readonly isProduction: boolean;
  readonly webUrl: string;
  readonly operatorEmail: boolean;
  readonly isEnvFileOpen: boolean;
  /** How far the clocks of this server and of the database are apart. */
  readonly clockSeconds: number | null;
  readonly isDatabaseOwner: boolean | null;
  readonly missingMigrations: readonly string[] | null;
  readonly websiteAnswers: boolean;
  readonly apiAnswers: boolean;
}

/** Codes of two-step login change every 30 seconds. */
const MOST_CLOCK_SECONDS = 10;

const ok = (text: string): Finding => ({ state: 'ok', text });
const warning = (text: string): Finding => ({ state: 'warning', text });
const problem = (text: string): Finding => ({ state: 'problem', text });

export function judge(facts: Facts): Finding[] {
  const { clockSeconds, isDatabaseOwner, missingMigrations, webUrl } = facts;
  return [
    facts.isProduction
      ? ok('The app runs in production mode')
      : problem('NODE_ENV in .env is not "production". Login cookies are not protected'),
    webUrl.startsWith('https://')
      ? ok(`The address is encrypted: ${webUrl}`)
      : problem(`WEB_URL has no https: ${webUrl}`),
    facts.isEnvFileOpen
      ? problem('Other users of this computer can read .env. Solve it with: chmod 600 .env')
      : ok('Only its owner can read .env'),
    clockSeconds === null
      ? problem('The database does not answer')
      : clockSeconds <= MOST_CLOCK_SECONDS
        ? ok('The database answers, and the clocks are the same')
        : problem(
            `The clock of this server is ${Math.round(clockSeconds)} seconds wrong. Two-step login needs the right time`,
          ),
    ...(isDatabaseOwner === null
      ? []
      : [
          isDatabaseOwner
            ? problem('The API uses the owner of the database. Solve it with: pnpm run db:login')
            : ok('The API has its own database login'),
        ]),
    missingMigrations === null
      ? warning('Nobody could check the database changes, because DIRECT_URL is missing or wrong')
      : missingMigrations.length === 0
        ? ok('All database changes are applied')
        : problem(`Database changes are missing: ${missingMigrations.join(', ')}`),
    facts.websiteAnswers
      ? ok('The website answers')
      : problem(`The website does not answer at ${webUrl}`),
    facts.apiAnswers
      ? ok('The API answers through the website')
      : problem('The API does not answer through the website'),
    facts.operatorEmail
      ? ok('Somebody is told about errors')
      : warning('OPERATOR_EMAIL is empty, so nobody is told about errors'),
    warning('No email service is connected: invitations and new passwords do not arrive'),
  ];
}
