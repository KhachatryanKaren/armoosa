# Architecture

**Size:** C, monorepo
**Updated:** 2026-12-14

## Overview

```text
Office web (Next.js) ----\
                          >--- API (NestJS) --- PostgreSQL (Neon)
Driver app (Expo, later) -/         |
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
| `packages/database` | Connected, no tables yet | Prisma schema, migrations, client |
| `packages/ui` | Next | Shared web components |
| `packages/domain` | With trips and billing | Pricing, no-show and status rules |
| `apps/worker` | When the first background job is needed | Alerts, recurring trips, PDFs |
| `apps/mobile` | Phase 4 | Driver app |

Apps depend on packages, never the other way round.

## How web and API talk

- The web server calls the API at `API_URL`.
- The browser calls `/api/v1/...` on the web app's own address, and Next.js forwards it to the API. Login cookies therefore stay on one site.
- Both use `getJson()` in `apps/web/src/lib/api-client.ts`, which checks every answer against a schema from `packages/contracts`.

## Database connection

- `DATABASE_URL` is the pooled Neon link, used by the API. `DIRECT_URL` is the direct link, used only for migrations.
- `GET /v1/health` says the API runs. `GET /v1/health/ready` also checks the database, and answers 503 when it is down.
- The current login is the database owner, which skips row-level security. Before the first company data is stored, the API needs its own limited login.

## Environment variables

- The only file is `.env` in the repository root. `loadRootEnv()` from `@armoosa/config` finds and loads it.
- Values already set by a hosting platform win over the file.
- The API checks its variables with Zod and refuses to start when one is wrong.
- `.env.example` lists the names without secrets.

## Security basics in place

- Security headers, and only the web app's address may call the API from a browser
- Login tokens and cookies are removed from logs, and request bodies are not logged
- Package install scripts are blocked

## Rules for the next modules

- Every company-owned table has `companyId`. The API checks it on every read and write, and the database checks it again.
- Trip status changes and the audit log are append-only.
- Interface texts live in `apps/web/messages`, not in components.
