# Rules-Template change log

User-visible changes to the template, newest first. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow the SemVer policy in [`README.md`](README.md#1-versions). Changes made before the first release tag are recorded only in Git history and merged pull requests.

This file describes the template. A project created from the template keeps its own release notes elsewhere.

## [Unreleased]

## [0.1.0] - 2026-11-23

### Changed

- SemVer release policy adopted by owner decision (2026-11-23); this is the first tagged release, `v0.1.0`.

### Added

- `template-origin.json` records the exact template commit (and release tag, when one exists) a project was created from or last updated to, plus project paths an update must never overwrite.
- Template versioning and manual update guide in `docs/reference/template-updates/README.md`: proposed SemVer policy (not adopted; `v0.1.0` is the recommended first-tag candidate after a separate decision), origin recording, and a fail-closed update block that applies only an explicit list of template-owned and shared paths and refuses to apply when `protectedPaths` is missing, scalar, duplicated, or has unsafe or control-character entries.
- The Agent configuration validator checks `template-origin.json` and that the guide's ownership table matches the update block's path list; new tests cover both.
- PR template `Evidence` section (also line 10 of the release-audit Release Readiness Summary): checked SHA, pass/fail/N/A with reason, and a link to output without sensitive data for CI, e2e, dependency audit, secret scan, and Agent config validation, with a synthetic example.
- `.gitignore` ignores private material and key files: `Private/`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, SSH private keys, credentials / service-account / client_secret JSON, `*.env`, `.envrc` (`.env.example` stays tracked).
- `.gitignore` ignores `docs/reference/payment integration/official-api-integration-docs/`, so payment-provider documents are not re-added to the template by accident.
- Dependabot watches the validator's npm dependencies in `scripts/agent-validation` (weekly, at most 2 open PRs).
- `.agents/system/RULE_ACTIVATION_TESTS.md`: manual Cursor procedure with match / non-match probe files for every Rule with `globs`, recorded as PR or release evidence by commit SHA.

### Changed

- CI policy is stated the same way in `README.md`, `17-cicd.mdc`, `08-security.mdc`, `ci-quality.yml.example`, `ci.yml.example` (now labelled as a structure check, not app CI), and the security, project-quality, and release-audit checklists: app CI runs only on `pull_request` with lint (format check included), typecheck, unit tests, and build; e2e, dependency audit, and secret scan run locally; the Rules-Template Agent config validator and the Vercel deploy workflow are separate. Workflow triggers, deploy settings, permissions, and Rule globs are unchanged.
- Schema change order is explicit in `06-database.mdc`, `production-database-migrations.md`, and the migration risk guide: expand → deploy code → backfill → contract in a later release; `CREATE INDEX CONCURRENTLY` runs out-of-band because transactional runners (Drizzle) cannot execute it; duplicates are checked read-only before a unique index; data is never deleted to make a migration pass.
- Idram, EHDM, and Arca payment guides and the payment testing guide follow the verified-confirmation rule (`01-GENERAL-RULES.md` §2.1): Idram compares amounts exactly (no tolerance) and finds the payment attempt by `EDP_BILL_NO`; EHDM prints only after a verified `paid`, never after a manual admin mark; a missing Arca `currency` is `needs_review`.

### Removed

- Payment-provider documents in `docs/reference/payment integration/official-api-integration-docs/` (vendor PDF, DOCX, ZIP and HTML manuals, their Markdown transcriptions, and the FastShift handover note), by owner decision of 2026-11-23. Providers supply the current documents for each project; they are kept outside the template. The payment guides now cite each document as `provider specification <name, version>` instead of a file path or line number, and `00-INDEX.md` lists the versions the guides are based on. Git history is not rewritten, so the files remain in earlier commits.

### Fixed

- Rule `globs`: `08-security` also matches dotfile env files (`**/.env*`, e.g. `.env`, `.env.example`), which `**/*.env*` misses under standard glob dot rules; `06-database` also matches Drizzle Kit's default migrations folder (`**/drizzle/**`).
- Template update block: entries in `protectedPaths` that are directories are now really skipped (previously `git apply --exclude` merged files inside them).

### Security

- The EHDM guide no longer contains a client's tax identifiers, certificate file names, or project path; they are replaced by `<TIN>`, `<CRN>`, `<project-path>` placeholders. Git history still contains the old values.
- The committed FastShift test credential in the provider handover note was replaced by a placeholder, and the note itself is now removed with the other provider documents. The owner has revoked the token; Git history still contains the old value.
