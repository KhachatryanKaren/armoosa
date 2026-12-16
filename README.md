# NEMT platform

Dispatch and billing for medical transportation companies.

## Start

Needs Node.js 24 and pnpm 12.

```bash
pnpm install
cp .env.example .env   # then fill in the empty values
pnpm run db:migrate
pnpm run db:login      # the API stops using the owner of the database
pnpm run dev
```

- Web: http://localhost:3000
- API: http://localhost:4000/v1/health

## Commands

| Command                   | What it does                         |
| ------------------------- | ------------------------------------ |
| `pnpm run dev`            | Starts web and API with live reload  |
| `pnpm start`              | Builds, then starts the fast version |
| `pnpm run build`          | Builds everything                    |
| `pnpm run lint`           | Checks code rules                    |
| `pnpm run typecheck`      | Checks TypeScript                    |
| `pnpm run test`           | Runs unit tests                      |
| `pnpm run format`         | Formats all files                    |
| `pnpm run db:migrate`     | Applies new database migrations      |
| `pnpm run db:login`       | Gives the API its own database login |
| `pnpm run server:check`   | Says what a server still needs       |
| `pnpm run company:create` | Creates a company and its owner link |
| `pnpm run two-step:reset` | Turns off somebody's two-step login  |

## Environment

There is one `.env` file, in this folder. Do not create others inside `apps` or `packages`, and never commit it.

## Documents

- [Brief](my-rules/docs/BRIEF.md)
- [Tech card](my-rules/docs/TECH_CARD.md)
- [Architecture](my-rules/docs/01-ARCHITECTURE.md)
- [Tasks: done and not done](my-rules/docs/TASKS.md)
- [Progress](my-rules/docs/PROGRESS.md)
- [Running on a real server](my-rules/docs/SERVER.md)
- [Product analysis](my-rules/docs/NEMT_PRODUCT_ANALYSIS.md)
