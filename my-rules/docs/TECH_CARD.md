# Tech card: NEMT platform

**Project:** NEMT platform (name to be decided)
**Size:** C
**Date:** 2026-12-14
**Status:** APPROVED by the project owner on 2026-12-14. Items marked ❓ are still open.

Functional scope: [NEMT_PRODUCT_ANALYSIS.md](NEMT_PRODUCT_ANALYSIS.md)

| Mark | Meaning |
|---|---|
| ✅ | Decided by the project owner |
| ❓ | Open question |

Versions were checked on npm on 2026-12-14. Exact versions are pinned when the project is created.

---

## 1. Foundation

| # | Item | Decision | Status | Note |
|---|---|---|---|---|
| 1.1 | Size | C | ✅ | 50+ features, three apps, shared code |
| 1.2 | Architecture | Monorepo | ✅ | One repository for web, API and driver app |
| 1.3 | Package manager | pnpm 12, `pnpm-workspace.yaml` | ✅ | |
| 1.4 | Start command | `pnpm run dev` from the root | ✅ | See section 3 |
| 1.5 | Language | TypeScript only: `.ts` and `.tsx` | ✅ | See section 4 |
| 1.6 | TypeScript | 6.0.3, `strict: true` | ✅ | Not 7: typescript-eslint supports below 6.1, NestJS Swagger supports 5.5+ and 6 |
| 1.7 | Node.js | 24 LTS | ✅ | |
| 1.8 | Task runner | Turborepo 2 | ✅ | Starts and builds all apps together |
| 1.9 | Git | Feature branches, Conventional Commits | ✅ | Template standard |
| 1.10 | Secrets | One `.env` file for the whole project, holding all secrets | ✅ | Kept in the root folder, never committed. No `.env` files inside apps or packages |

## 2. Folder layout

```text
armoosa/
  package.json              root commands
  pnpm-workspace.yaml       list of apps and packages
  turbo.json
  docker-compose.yml        local Redis (and optional local PostgreSQL)
  apps/
    web/                    Next.js office app
    api/                    NestJS API and WebSockets
    worker/                 NestJS background jobs
    mobile/                 Expo driver app (phase 4)
  packages/
    contracts/              Zod schemas and types shared by all apps
    domain/                 business rules: pricing, no-show, statuses
    database/               Prisma schema, migrations, client
    ui/                     shared web components
    config/                 shared TypeScript and ESLint settings
  my-rules/                 rules and documentation (unchanged)
```

- Apps may use packages. Packages never import from apps.
- `domain` has no Next.js, NestJS or database imports, so money rules are easy to test.

## 3. Commands

| Command | What it does |
|---|---|
| `pnpm install` | Installs everything |
| `pnpm run dev` | Starts web (port 3000) and API (port 4000) with live reload; the worker joins when it is added |
| `pnpm run dev:mobile` | Starts the driver app; separate because Expo needs its own interactive terminal |
| `pnpm run build` | Builds all apps |
| `pnpm run typecheck` / `lint` / `test` | Quality checks |
| `pnpm run db:migrate` | Applies migrations to the **development** database only |

## 4. TypeScript rule

- All application code, tests, scripts and seed data are `.ts` or `.tsx`. No `.js` or `.jsx`.
- `any` is not allowed without a written reason.
- Files that cannot be TypeScript: JSON, YAML, CSS, SQL migrations, and a tool's config file if that tool does not accept TypeScript.

### Version limits found during setup

| Tool | Version | Reason |
|---|---|---|
| ESLint | 9 | Plugins used by eslint-config-next do not support 10 yet. Version 9 is marked deprecated, so move when they do |
| New releases | Short waiting period | pnpm refuses packages published too recently, as protection against hacked releases |

## 5. Frontend (office web)

| # | Item | Decision | Status |
|---|---|---|---|
| 5.1 | Framework | Next.js 16.5 (App Router), React 19 | ✅ |
| 5.2 | Styling | Tailwind CSS 4 (Turbopack plugin) + shadcn/ui, own design | ✅ |
| 5.3 | Server data | TanStack Query | ✅ |
| 5.4 | Local state | React state; Zustand only where needed | ✅ |
| 5.5 | Forms | React Hook Form + Zod | ✅ |
| 5.6 | Languages | English first, translation-ready (next-intl) | ❓ |
| 5.7 | Theme | Light and dark | ✅ |

Next.js contains no business logic and never connects to the database. It calls the API.

## 6. Backend

| # | Item | Decision | Status | Note |
|---|---|---|---|---|
| 6.1 | Framework | NestJS 12 | ✅ | |
| 6.2 | API | REST + Swagger | ✅ | |
| 6.3 | Validation | Zod 4 from `packages/contracts` | ✅ | One schema for web, API and mobile |
| 6.4 | Live updates | WebSockets | ✅ | Dispatch board, driver position |
| 6.5 | Background jobs | BullMQ + Redis | ✅ | Alerts, recurring trips, PDFs, email |
| 6.6 | Rate limiting | NestJS Throttler | ✅ | |

## 7. Database

| # | Item | Decision | Status | Note |
|---|---|---|---|---|
| 7.1 | Database | Neon PostgreSQL | ✅ | Scale plan + BAA before real US patient data |
| 7.2 | ORM | Prisma 7.10 | ✅ | npm "latest" is an 8.0 release candidate, so not used |
| 7.3 | Map data | PostGIS | ✅ | Distances and nearby vehicles |
| 7.4 | Company separation | `companyId` on every table, checked in the API and by PostgreSQL row-level security | ✅ | |
| 7.5 | Environments | Separate Neon branch for development | ✅ | Production data is never copied to development |
| 7.6 | Production migrations | Deploy job only | ✅ | Never from a laptop |

## 8. Login and permissions

| # | Item | Decision | Status |
|---|---|---|---|
| 8.1 | Login | Own login in NestJS: short access token + rotating refresh token | ✅ |
| 8.2 | Passwords | argon2 | ✅ |
| 8.3 | Two-factor login | Required for owners and admins | ✅ |
| 8.4 | Roles | Owner, Admin, Employee, Driver + view/edit/delete per area | ✅ |
| 8.5 | Audit log | Append-only, from the first version | ✅ |

Auth.js, the template default, is not proposed because the driver app uses the same login.

## 9. File storage

| # | Item | Decision | Status |
|---|---|---|---|
| 9.1 | Storage | Cloudflare R2 | ✅ |
| 9.2 | Files with patient data | AWS S3, unless Cloudflare confirms R2 under a BAA in writing | ❓ |
| 9.3 | Access | Private buckets, short-lived signed links | ✅ |

Both use the S3 API, so the code has one storage module and only the settings differ.

## 10. Driver app

| # | Item | Decision | Status |
|---|---|---|---|
| 10.1 | Framework | React Native with Expo, TypeScript | ✅ |
| 10.2 | Must have | Background GPS, offline trip steps, camera, signature, push | ✅ |

## 11. Services and hosting

| # | Item | Decision | Status | Note |
|---|---|---|---|---|
| 11.1 | Web hosting | To choose | ❓ | Depends on US patient data |
| 11.2 | API and worker hosting | Always-running containers, AWS proposed | ❓ | Not serverless |
| 11.3 | Redis | Local Docker in development; production to choose | ❓ | |
| 11.4 | Maps and routing | To choose | ❓ | Compare price and traffic data |
| 11.5 | Email and SMS | To choose | ❓ | No patient details in messages |
| 11.6 | Error tracking | Sentry, patient data removed | ✅ | |
| 11.7 | CI | None, checks run locally | ✅ | GitHub Actions removed 2026-12-19 |

Every service that receives US patient data needs a signed BAA first.

## 12. Testing

| # | Item | Decision | Status |
|---|---|---|---|
| 12.1 | Unit tests | Vitest, with strong coverage of pricing, no-show and permission rules | ✅ |
| 12.2 | API tests | Real test database | ✅ |
| 12.3 | Browser tests | Playwright for the main flows | ✅ |

## 13. Phase 1 scope

1. Monorepo with web, API, worker and shared packages, started by `pnpm run dev`
2. Database connection and first migration
3. Company registration, login, invitations
4. Roles and permissions
5. Audit log
6. Office layout: menu, header, settings page

## 14. Open questions

1. Launch country or US states? (9.2, 11.1, 11.2)
2. React Native with Expo for the driver app? (10.1)
3. Interface languages at launch? (5.6)
4. Product name?
