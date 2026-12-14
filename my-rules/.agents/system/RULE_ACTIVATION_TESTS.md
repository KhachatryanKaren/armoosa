# Rule activation tests

The validator proves that every Rule's frontmatter parses and that `globs` uses the repository array form (`globs: ["**/*.ts"]`, `[]` allowed). It does not prove that Cursor attaches a Rule to a matching file. Only Cursor can show that, so the owner runs this manual check and records the result as evidence by commit SHA.

Run it after any change to `globs` or `alwaysApply` in `.cursor/rules/*.mdc`, after a Cursor upgrade that changes Rule handling, and before a template release.

## Procedure

1. Make a throwaway clone of this repository at the commit under test. Record its full SHA (`git rev-parse HEAD`) and the Cursor version (Help → About).
2. In the clone, create the empty probe files from the table below. Do not commit them; delete the clone afterwards. `.env.example` and `.github/workflows/agent-config-validation.yml` already exist.
3. Open the clone in Cursor. In Cursor Settings → Rules, confirm every Project Rule is listed and none shows a parse error. Rules with non-empty `globs` and `alwaysApply: false` should show as applied to specific files (the exact label depends on the Cursor version).
4. For each row, start a new Agent chat, make the **match probe** the only open and referenced file (`@` the file), and send: `Read this file and do not change anything.` Open the context or Rules indicator for that message and record which Project Rules were attached.
5. Repeat step 4 in another new chat with the **non-match probe**.
6. Use Cursor's own indicator of attached Rules as evidence. A model answer to "which rules do you see?" is not evidence on its own.

## Expected result

- Match probe: the row's Rule is attached.
- Non-match probe: the row's Rule is not attached.
- `00-core` (`alwaysApply: true`) is attached in every chat.
- `01-architecture` and `13-git-workflow` (`globs: []`) are never attached automatically by a probe; they load only when the Agent requests them for a relevant task.

A failed row means Cursor does not honor that pattern or the array form as written. Record it as `fail`; do not change the `globs` format in Rules on your own, because the array form is the validator contract (`scripts/agent-validation/frontmatter.mjs`). Open a follow-up that changes the Rules, the validator, and its tests together.

| Rule | Match probe | Non-match probe |
| --- | --- | --- |
| `03-typescript` | `src/lib/probe.ts` | `docs/probe.md` |
| `04-react-nextjs` | `src/app/probe/page.tsx` | `src/lib/probe.ts` |
| `05-backend-nestjs` | `apps/api/src/probe.service.ts` | `src/lib/probe.ts` |
| `06-database` | `src/db/probe.ts` | `src/lib/probe.ts` |
| `07-api-design` | `apps/api/src/probe.controller.ts` | `src/lib/probe.ts` |
| `08-security` | `.env.example` (dotfile; checks `**/.env*`) | `src/lib/probe.ts` |
| `09-figma-design` | `src/components/ui/Probe.tsx` | `src/lib/probe.ts` |
| `10-testing` | `src/lib/probe.test.ts` | `src/lib/probe.ts` |
| `11-documentation` | `docs/probe.md` | `src/lib/probe.ts` |
| `12-error-handling` | `src/lib/probe.ts` | `docs/probe.md` |
| `14-ops` | `apps/api/src/probe.service.ts` | `src/lib/probe.ts` |
| `15-performance` | `src/app/probe/page.tsx` | `src/lib/probe.ts` |
| `16-state-management` | `src/features/probe/probe.ts` | `src/lib/probe.ts` |
| `17-cicd` | `.github/workflows/agent-config-validation.yml` | `src/lib/probe.ts` |
| `20-i18n` | `locales/en/probe.json` | `src/lib/probe.ts` |

The probe paths follow the WhiteShop layouts (`src/app`, `src/features`, `src/lib`, `src/db`; `apps/api/src`, `apps/web/src`). The table was pre-checked against the current `globs` with Node.js `path.matchesGlob`; Cursor's matcher can differ, especially for dotfiles, which is what this test detects. When a Rule's `globs` change, update its row so the match probe still matches and the non-match probe still does not.

## Recording evidence

Record the result in the `Evidence` section of the pull request that changes the Rules ([PR template](../../.github/PULL_REQUEST_TEMPLATE.md)), or for a release in the release-audit Release Readiness Summary, using the same canon as `.cursor/rules/17-cicd.mdc`: checked SHA, pass/fail/N/A with reason, and output without sensitive data.

```text
SHA: <full SHA of the tested commit>
| Cursor Rule activation (globs) | Cursor <version>, manual | pass | 15/15 Rules: match probe attached, non-match probe not attached; 00-core always; 01, 13 never auto-attached |
```

For a failure, list the failing Rules and probes in the output column. Screenshots of the Rules indicator are optional; they must not show secrets, client data, or unrelated files.
