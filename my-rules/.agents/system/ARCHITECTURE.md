# Rules, Skills, and References architecture

## Purpose

Separate permanent coding standards from repeatable task workflows and optional detailed knowledge. This keeps everyday context focused while making procedures portable across supported agents.

## Rules

Cursor-specific Rules live in `.cursor/rules/*.mdc`. They define how code must be written or changed globally, for matching files, or when a task makes the Rule relevant. Technology, architecture, security, testing, and delivery constraints remain Rules because they continuously govern implementation.

Empty `globs` can be intentional for task-relevant Rules; it is not automatically a configuration error. Rules should remain project-aware and must not turn template technology recommendations into universal requirements.

## Skills

Portable task workflows live only in `.agents/skills/<skill-name>/SKILL.md`. Both Cursor and Codex can discover this Agent Skills layout. Each Skill has one job, clear trigger and non-trigger boundaries, ordered work, verification, stop conditions where needed, and an output contract.

Add or revise Skills according to [`SKILL_AUTHORING_GUIDE.md`](SKILL_AUTHORING_GUIDE.md). Do not keep a duplicate `.cursor/skills/` tree.

## References

Skill-local `references/` contain detailed knowledge needed only during that workflow. Repository-wide templates, operational checklists, examples, and platform materials remain under `docs/reference/`. References are not automatically applied as permanent Rules.

## Catalog and lifecycle

- `.agents/catalog/catalog.json` registers curated Skill metadata and activation state.
- `.agents/catalog/profiles.json` composes project-oriented Skill sets through inheritance.
- `.agents/catalog/sources.lock.json` records immutable provenance for accepted external Skills.
- `.agents/skills/` contains active, agent-discoverable Skills.
- `.agents/library/` contains curated inactive Skills. Their presence in a profile does not make them discoverable.

Skill behavior remains in `SKILL.md`; catalog files do not duplicate workflow instructions. External Skills must pass [the intake policy](EXTERNAL_SKILL_POLICY.md) before catalog registration or installation.

## Decision guide

| Question | Type |
| --- | --- |
| “Always do it this way” | Rule |
| “For this task, perform these steps” | Skill |
| “Open this detailed information when needed” | Reference |

## Current structure

```text
.cursor/
└── rules/
    └── *.mdc

.agents/
├── README.md
├── skills/
│   ├── project-onboarding/
│   ├── debug-first/
│   ├── verify-before-completion/
│   ├── safe-database-migration/
│   ├── setup-production-migrations/
│   └── figma-to-production/
├── library/
│   ├── code-review/
│   ├── security-review/
│   ├── react-performance-review/
│   └── ui-accessibility-review/
├── catalog/
│   ├── README.md
│   ├── catalog.json
│   ├── profiles.json
│   └── sources.lock.json
└── system/
    ├── ARCHITECTURE.md
    ├── ROADMAP.md
    ├── DECISIONS.md
    ├── PHASE_STATUS.md
    ├── EXTERNAL_SKILL_POLICY.md
    ├── SKILL_AUTHORING_GUIDE.md
    ├── SKILL_TRIGGER_TESTS.md
    └── RULE_ACTIVATION_TESTS.md

docs/
├── BRIEF.md
├── TECH_CARD.md
├── 01-ARCHITECTURE.md
└── reference/

scripts/
├── validate-agent-config.mjs
└── agent-validation/
    ├── package.json
    ├── package-lock.json
    ├── frontmatter.mjs
    ├── template-origin.mjs
    └── test/

template-origin.json
```

## Validation

Run the structural validator after changing Rules, Skills, or their local links:

```bash
npm ci --ignore-scripts --no-audit --no-fund --prefix scripts/agent-validation
node scripts/validate-agent-config.mjs
node --test scripts/agent-validation/test/frontmatter.test.mjs scripts/agent-validation/test/template-origin.test.mjs
```

The validator checks Skill and Rule metadata, catalog registration, profile inheritance, external provenance, the `template-origin.json` field contract (see [template updates](../../docs/reference/template-updates/README.md)), governance files, canonical paths, and local Markdown links. Rule and Skill frontmatter is parsed with a strict YAML 1.2 parser (`yaml`, pinned in the isolated `scripts/agent-validation/` lockfile; not an application dependency), so syntax errors and duplicate keys fail validation with a file path and line/column only. Catalog JSON still uses the Node.js standard library. Warnings identify maintainability concerns without failing validation.

The same commands run on every pull request in `.github/workflows/agent-config-validation.yml` (read-only, no deployment). A successful strict parse checks syntax and the field contract; it does not prove Cursor rule activation. Verify `globs` activation manually in Cursor with [`RULE_ACTIVATION_TESTS.md`](RULE_ACTIVATION_TESTS.md) and record the result by commit SHA.

## Composition versus activation

```text
Active
→ package exists in .agents/skills/ and is discoverable now

Library
→ curated package exists in .agents/library/ but is inactive

Profile
→ desired composition of active and library packages

Installer
→ future mechanism that will activate selected library packages
```

The first three library packages are internal. `ui-accessibility-review` is external-adapted and carries pinned source metadata and the reviewed source license inside its package.
