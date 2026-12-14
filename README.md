# NEMT platform

Dispatch and billing for medical transportation companies.

## Start

Needs Node.js 24 and pnpm 12.

```bash
pnpm install
cp .env.example .env   # then fill in DATABASE_URL and DIRECT_URL
pnpm run dev
```

- Web: http://localhost:3000
- API: http://localhost:4000/v1/health

## Commands

| Command              | What it does                        |
| -------------------- | ----------------------------------- |
| `pnpm run dev`       | Starts web and API with live reload |
| `pnpm run build`     | Builds everything                   |
| `pnpm run lint`      | Checks code rules                   |
| `pnpm run typecheck` | Checks TypeScript                   |
| `pnpm run test`      | Runs unit tests                     |
| `pnpm run format`    | Formats all files                   |

## Environment

There is one `.env` file, in this folder. Do not create others inside `apps` or `packages`, and never commit it.

## Documents

- [Brief](my-rules/docs/BRIEF.md)
- [Tech card](my-rules/docs/TECH_CARD.md)
- [Architecture](my-rules/docs/01-ARCHITECTURE.md)
- [Progress](my-rules/docs/PROGRESS.md)
- [Product analysis](my-rules/docs/NEMT_PRODUCT_ANALYSIS.md)
