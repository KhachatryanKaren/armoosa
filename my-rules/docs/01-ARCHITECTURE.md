# Architecture

**Size:** C, monorepo
**Updated:** 2026-12-15

## Overview

```text
Office web (Next.js) ----\
                          >--- API (NestJS) --- PostgreSQL (Neon)
Driver app (Expo) -------/         |
                                    +--- Worker + Redis (later)
                                    +--- File storage (later)
```

Style: modular monolith. One API with a separate module per business area. This is simpler to run than many services, and modules can be split out later if needed.

## Folders

| Folder | Status | Purpose |
|---|---|---|
| `apps/web` | Ready | Office web app. Calls the API; never opens the database |
| `apps/api` | Ready | Business logic, permissions, REST under `/v1` |
| `packages/contracts` | Ready | Zod schemas and types used by both sides |
| `packages/config` | Ready | Shared TypeScript settings and the `.env` loader |
| `packages/database` | Ready | Prisma schema, migrations, client, in-memory database for tests |
| `packages/domain` | Ready | Pure rules without a database: permissions, trip steps, assignment checks, timezones |
| `apps/worker` | When the first background job is needed | Alerts, recurring trips, PDFs |
| `apps/mobile` | Built, not tried on a phone | Driver app (Expo). Three screens, no routing library |

Apps depend on packages, never the other way round.

## How web and API talk

- The web server calls the API at `API_URL`.
- The browser calls `/api/v1/...` on the web app's own address, and Next.js forwards it to the API. Login cookies therefore stay on one site.
- `apps/web/src/lib/api-client.ts` checks every answer against a schema from `packages/contracts`, and renews an expired login once before it gives up.
- Forms and the API use the same schemas. Every error has the shape `{ error: { code, message, fields? } }`, and the web app translates the codes.

## How the driver app works

- It uses the same login. `POST /v1/auth/app/login` gives the tokens in the answer, and the app sends them in the `Authorization` header. The refresh token is in the Keychain or Keystore.
- Before a login is renewed, the device saves a random `renewalId` and sends it along. If the answer is lost, it repeats the request with the same id and gets the same new token. An old token with another id still ends the session after 30 seconds, because it may be stolen. The website does the same.
- All its routes are under `/v1/companies/:id/driver` and need the role Driver with a connected driver record. A driver sees only their own runs.
- Every action is first saved on the phone and then sent in order. An action is removed only after the server has answered. `requestId` makes a repeated step harmless.
- The phone sends how many seconds ago a step happened, so a wrong clock does not matter. The API saves it as `happenedAt` of the trip event.
- A step that the server refuses stays visible for the driver until they confirm it.
- While the app is open, it keeps a connection to `driver/changes`. The server says there only that the office has changed something, and the app asks for its plan again. On the website all tabs share one connection. The app also asks every 20 seconds, so it works without this connection too.
- The app saves the last plan that the driver has confirmed and compares each new plan with it (`plan-changes.ts`). Each run has a `version`, a hash of everything that the driver has to know. The app sends back the version that the driver has read, and the board compares it with the version of now. Steps of the driver do not change it.
- The plan and the waiting steps are encrypted with a key from the Keychain or Keystore, because they contain patient data.
- The website shows the same screens to a driver who signs in there (`@armoosa/mobile/web`). A file `name.web.ts` replaces `name.ts` on the website: the login is the cookie of the website, the key for saved data is in IndexedDB, and the location works only while the page is open.
- `pnpm run dev:mobile` starts it. In development it finds the API on the same computer. A build for phones needs `DRIVER_API_URL` from the build service.

## Database connection

- `DATABASE_URL` is the pooled Neon link, used by the API. `DIRECT_URL` is the direct link of the owner, used only for migrations and commands.
- The API has its own login `armoosa_login`. It has no rights of its own and can only switch to the limited role `armoosa_api`, so a query outside of `DatabaseService.run` reads nothing. `pnpm run db:login` creates the login, checks it and saves the link in `.env`. Running it again changes the password
- The time of a page is mostly the number of trips to the database, so they are kept few. Reads that do not need each other use `together(...)`. `FastClient` sends BEGIN with the first query and does not wait for the COMMIT of a transaction that has only read. The context of row-level security is always confirmed before the first query of the work
- `GET /v1/health` says the API runs. `GET /v1/health/ready` also checks the database, and answers 503 when it is down.
- Queries run only through `DatabaseService.run(context, work)`. It opens a transaction, switches to the limited role `armoosa_api`, and sets the company and user for row-level security. Both end with the transaction.
- Links between records contain the company, so a record cannot point to another company.
- `pnpm run db:migrate` applies new migrations.

## Main parts of the API

| Part | Purpose |
|---|---|
| `auth` | Login, refresh, invitations, and the guard. A route without a declared right is closed |
| `records` | One engine for all simple lists. A new kind needs a schema in `contracts`, a table, and a form definition in the web app |
| `trips` | Trips, steps, assignment and the dispatch board |
| `schedules` | Creates trips and runs from standing orders and run schedules. Used days are saved, so a day is never created twice. The runs are also created every night |
| `changes` | Tells open pages that something in their company has changed, never what. The page then asks again with its own rights. All tabs of a browser share one connection. `QuietChange` marks writes that come too often |
| `errors` | Unexpected errors of the API and the website: log, and email to `OPERATOR_EMAIL`. Only kind and place, never the text of an error |
| `audit` | History of changes, saved in the same transaction as the change |

## Environment variables

- The only file is `.env` in the repository root. `loadRootEnv()` from `@armoosa/config` finds and loads it.
- Values already set by a hosting platform win over the file.
- The API checks its variables with Zod and refuses to start when one is wrong.
- `.env.example` lists the names without secrets.

## Security basics in place

- Security headers, and only the web app's address may call the API from a browser
- Login tokens and cookies are removed from logs, and request bodies are not logged
- Medical notes, trip notes and diagnosis codes are encrypted with `DATA_KEY` before they reach the database. Losing this key means losing those texts
- Passwords use argon2id. Refresh and invitation tokens are stored only as hashes
- Package install scripts are blocked

## Rules for the next modules

- Every company-owned table has `companyId`. The API checks it on every read and write, and the database checks it again.
- Trip status changes and the audit log are append-only.
- Shortly after midnight (UTC) the API seals the events of each finished day in `audit_seal` and checks all older days. A seal is signed with a key derived from `DATA_KEY` and includes the seal before it. With another `DATA_KEY` all older seals stop fitting.
- What goes into a seal must never change. A test keeps one fixed seal for this.
- A wrong day is written into the history once, and the owners get an email. Seals are also written to the server log, because somebody with full access to the database could delete all of them there.
- The history opens for 15 minutes per device and company after the password. The event `READ history` is the proof, so there is no other place to store it.
- Interface texts live in `apps/web/messages`, not in components.
