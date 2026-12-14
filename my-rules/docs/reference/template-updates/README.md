# Template versioning and updates

How a project created from Rules-Template records exactly which template commit it came from, where to read what changed since then, and how to apply a newer template version by hand without losing the project's own settings, data, or branding.

- Origin record: [`template-origin.json`](../../../template-origin.json) at the repository root.
- Template change log: [`CHANGELOG.md`](CHANGELOG.md) in this directory.
- Commands below need Git, Node.js, and Bash (Linux, macOS, or Git Bash on Windows). The two longer blocks run in their own `bash` process and stop with `STOP: …` before changing anything when a precondition fails.

Nothing here deploys, migrates a database, or touches secrets. Updating the template is an ordinary reviewed pull request in the project repository.

## 1. Versions

Status: **adopted** by owner decision on 2026-11-23. The first release is `v0.1.0`. `template-origin.json` records the exact commit SHA and, for projects created from or updated to a release, its tag.

Policy: [Semantic Versioning](https://semver.org/) with annotated Git tags `vMAJOR.MINOR.PATCH` on `main`. The version describes the template's contract with projects created from it:

| Bump | When | Examples |
| --- | --- | --- |
| MAJOR | A project must change something to keep working after the update. | A Rule, Skill, or documented path is removed or renamed; the validator starts rejecting previously valid configuration; the `template-origin.json` schema changes incompatibly; a workflow needs a new or renamed secret or variable. |
| MINOR | New capability, backward compatible. | New Rule, Skill, library package, reference, checklist, or optional validator warning. |
| PATCH | Corrections without new obligations. | Wording, broken links, validator bug fixes that do not add new failures. |

Every release follows these rules:

1. Every user-visible change adds a line under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) in the same pull request.
2. A release is a pull request that renames `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` and opens a new empty `## [Unreleased]`.
3. After that pull request is merged, a maintainer tags the merge commit. Tags are never moved or reused.

### Initial version

The first release is **`v0.1.0`** (owner decision, 2026-11-23). A 0.x version leaves room for breaking changes while the update procedure is tried on real projects; `v1.0.0` is a later, separate decision.

To tag a release merge commit, a maintainer with tag permission runs:

```bash
git fetch origin main
git log -1 --format='%H %s' origin/main   # confirm this is the approved release merge commit
git tag -a v0.1.0 <full-sha-of-that-merge-commit> -m "Rules-Template v0.1.0"
git push origin v0.1.0
```

Projects created before the first tag keep only a commit SHA (`"tag": null`); that is valid and exact.

## 2. Record the origin in a new project

Do this once, right after the project repository is created, in the first commit after the template snapshot.

Add the template as a remote. Its tags go to `refs/template-tags/` so they never collide with the project's own release tags:

```bash
git remote add template https://github.com/neetrino/Rules-Template.git
git config remote.template.tagOpt --no-tags
git config --add remote.template.fetch '+refs/tags/*:refs/template-tags/*'
git fetch template
```

Run the record block from the repository root. A project created by cloning the template is matched by shared history (`git merge-base`). A project created with GitHub “Use this template” has no shared history, but its first commit has exactly the template's file tree, so it is matched by tree hash. The block writes `template-origin.json` only when the commit is a full SHA, exists, and belongs to `template/main`:

```bash
bash -s <<'RECORD'
set -euo pipefail
export GIT_PAGER=cat
stop() { echo "STOP: $*" >&2; exit 1; }
git rev-parse --verify --quiet 'template/main^{commit}' >/dev/null || stop "template/main is missing; add and fetch the template remote"
SHA=${1:-}
if [ -z "$SHA" ]; then
  if SHA=$(git merge-base HEAD template/main 2>/dev/null); then
    echo "Matched by shared history."
  else
    ROOT_TREE=$(git rev-parse "$(git rev-list --max-parents=0 HEAD | tail -n 1)^{tree}")
    SHA=$(git log --format='%H %T' template/main | awk -v t="$ROOT_TREE" '$2 == t && !f { print $1; f = 1 }')
    [ -z "$SHA" ] || echo "Matched by first-commit tree."
  fi
fi
[[ $SHA =~ ^[0-9a-f]{40}$ ]] || stop "no exact template commit found; verify a candidate and pass it: bash -s -- <full-sha>"
git cat-file -e "$SHA^{commit}" 2>/dev/null || stop "$SHA is not a commit in this repository"
git merge-base --is-ancestor "$SHA" template/main || stop "$SHA is not in template/main history"
TAG=$(git for-each-ref --points-at="$SHA" --sort=-v:refname --count=1 --format='%(refname:lstrip=2)' 'refs/template-tags/v*')
node -e 'const fs = require("fs"); const [sha, tag] = process.argv.slice(1); const f = "template-origin.json"; const o = JSON.parse(fs.readFileSync(f, "utf8")); Object.assign(o, { tag: tag || null, commit: sha, recordedAt: new Date().toISOString().slice(0, 10) }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + "\n");' "$SHA" "$TAG"
echo "Recorded template commit $SHA ${TAG:-(no release tag)}."
RECORD
```

If the block stops with `no exact template commit found`, the first commit is not an unmodified template snapshot. Do not guess: list candidates with `git log --format='%H %cs %s' template/main`, inspect `git diff --stat <candidate> "$(git rev-list --max-parents=0 HEAD | tail -n 1)"`, and pass a candidate (replace `bash -s` with `bash -s -- <full-sha>` in the first line) only when the remaining differences are explained. Mention the reasoning in the commit message.

Add project-specific paths that must never be overwritten by an update (brand assets, customized Rules, deployment settings the project changed) to `protectedPaths`. An entry is a file or a directory (everything inside it is protected), matched literally. The defaults are the project's own `README.md`, `LICENSE`, `list.md`, and `docs/BRIEF.md`. `template-origin.json` itself is always excluded.

Validate and commit:

```bash
npm ci --ignore-scripts --no-audit --no-fund --prefix scripts/agent-validation
node scripts/validate-agent-config.mjs
git add template-origin.json
git commit -m "chore: record Rules-Template origin"
```

**Existing project without `template-origin.json`.** Create it from the template first (`git show template/main:template-origin.json > template-origin.json`), then run the record block, passing a verified candidate if needed. If no template commit can be verified, the project cannot be updated by this procedure; port changes by reading the change log instead.

## 3. Where to read changes

From the project, after `git fetch template`:

```bash
OLD=$(node -p 'require("./template-origin.json").commit')
TARGET=template/main                     # or a release: refs/template-tags/v0.1.0
git --no-pager diff "$OLD" "$TARGET" -- docs/reference/template-updates/CHANGELOG.md   # human summary
git --no-pager log --oneline --first-parent "$OLD..$TARGET"                            # merged pull requests
git --no-pager diff --stat "$OLD" "$TARGET"                                            # changed files
```

On GitHub the same comparison is `https://github.com/neetrino/Rules-Template/compare/<OLD>...<NEW>`. Read every MAJOR entry before updating.

## 4. Who owns which path

The update applies only the Template-owned and Shared paths in this table. They must stay identical to `TEMPLATE_PATHS` in the update block in section 5; the validator fails when they differ.

| Class | Paths | Update behaviour |
| --- | --- | --- |
| Template-owned | `.cursor/rules/`, `.agents/`, `scripts/validate-agent-config.mjs`, `scripts/agent-validation/`, `docs/reference/` (including payment integration references), `.github/workflows/agent-config-validation.yml`, `.github/ISSUE_TEMPLATE/`, `.github/dependabot.yml` | Applied with a three-way merge; local edits are kept and overlapping edits become conflicts. |
| Shared | `AGENTS.md`, `.github/workflows/deploy-vercel.yml`, `.github/PULL_REQUEST_TEMPLATE.md`, `.env.example`, `.gitignore`, `.editorconfig`, `.prettierignore`, `prettier.config.cjs`, `.commitlintrc.json` | Same three-way merge, reviewed line by line. Project values (Vercel variables, extra env names, local ignores) must survive. |
| Project-owned | Everything in `protectedPaths` (even inside the paths above) and `template-origin.json`; `docs/TECH_CARD.md`, `docs/01-ARCHITECTURE.md`, `docs/PROGRESS.md`, and other project docs; application code; brand assets; `prisma/` and migrations; `.env*` files other than `.env.example` | Never written by the update. Template changes to protected paths are listed and ported by hand if useful. |
| Unclassified | Any other template path, including new top-level files or workflows that a template version adds outside the list | Never written by the update; listed as unclassified. Port by hand, or classify it in a template pull request first. |

Files that exist only in the project are never in the template diff, so they are untouched automatically. Secrets stay where they are: the update never adds repository secrets (for Vercel the organization secret `VERCEL_DEPLOY_TOKEN` must not be shadowed by a repository secret) and never edits `.env`.

## 5. Apply an update by hand

Create a branch and fetch:

```bash
git switch -c chore/template-update
git fetch template
```

Take the update block from the guide of the version you update to, because a newer template may classify more paths: `git show template/main:docs/reference/template-updates/README.md`. Run it from the repository root; the argument is the target (`template/main` or a release such as `refs/template-tags/v0.1.0`).

The block stops before writing anything when the index or working tree is not clean (untracked files included), when `template-origin.json` has no full, resolvable commit, when the target does not resolve or is not in `template/main` history, when the recorded commit is not an ancestor of the target, or when `protectedPaths` is missing, not an array, contains duplicates, or contains an entry that is not a safe repository-relative path (absolute, `./`, `..`, backslash, leading or trailing whitespace, control characters or line breaks; spaces inside a path are fine). `template-origin.json` is always excluded. Otherwise it applies only Template-owned and Shared paths with a three-way merge, skips `protectedPaths`, lists protected and unclassified changes, and records the target in `template-origin.json`:

```bash
bash -s -- template/main <<'UPDATE'
set -euo pipefail
export GIT_PAGER=cat
stop() { echo "STOP: $*" >&2; exit 1; }
TARGET=${1:?pass the target, e.g. template/main or refs/template-tags/v0.1.0}
# Template-owned and Shared paths; keep identical to the table in section 4 (checked by the validator).
TEMPLATE_PATHS=(
  .cursor/rules/
  .agents/
  scripts/validate-agent-config.mjs
  scripts/agent-validation/
  docs/reference/
  .github/workflows/agent-config-validation.yml
  .github/ISSUE_TEMPLATE/
  .github/dependabot.yml
  AGENTS.md
  .github/workflows/deploy-vercel.yml
  .github/PULL_REQUEST_TEMPLATE.md
  .env.example
  .gitignore
  .editorconfig
  .prettierignore
  prettier.config.cjs
  .commitlintrc.json
)
[ -z "$(git status --porcelain --untracked-files=all)" ] || stop "index or working tree is not clean; commit or stash first"
OLD=$(node -p 'require("./template-origin.json").commit') || stop "cannot read template-origin.json"
[[ $OLD =~ ^[0-9a-f]{40}$ ]] || stop "template-origin.json has no exact commit; record the origin first (section 2)"
git cat-file -e "$OLD^{commit}" 2>/dev/null || stop "recorded commit $OLD is not available; fetch the template remote"
NEW=$(git rev-parse --verify --quiet "$TARGET^{commit}") || stop "cannot resolve $TARGET to a commit"
git merge-base --is-ancestor "$NEW" template/main || stop "$TARGET is not in template/main history"
git merge-base --is-ancestor "$OLD" "$NEW" || stop "recorded commit $OLD is not an ancestor of $TARGET"
[ "$OLD" != "$NEW" ] || stop "already at $NEW"
# Same safe-path contract as scripts/agent-validation/template-origin.mjs, inlined so older validators are not needed.
PROTECTED_LINES=$(node -e '
const fail = (reason) => { console.error("protectedPaths: " + reason); process.exit(1); };
const show = (p) => JSON.stringify(p).replace(/[\u007f-\u009f]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const list = JSON.parse(require("fs").readFileSync("template-origin.json", "utf8")).protectedPaths;
if (!Array.isArray(list)) fail("must be an array of paths");
for (const p of list) {
  if (typeof p !== "string" || p.length === 0 || p.trim() !== p || /[\u0000-\u001f\u007f-\u009f]/.test(p) || p.startsWith("/") || /^[A-Za-z]:/.test(p) || p.startsWith("./") || p.includes("\\") || p.split("/").includes("..")) fail("unsafe entry " + show(p));
}
if (new Set(list).size !== list.length) fail("contains duplicates");
console.log([...list.filter((p) => p !== "template-origin.json"), "template-origin.json"].join("\n"));
') || stop "protectedPaths in template-origin.json is missing or invalid; nothing applied"
PROTECTED=()
while IFS= read -r p; do PROTECTED+=("$p"); done <<<"$PROTECTED_LINES"
# Pathspecs, not `git apply --exclude`: --exclude does not match files inside a protected directory.
PROTECT_ONLY=()
PROTECT_SPECS=()
for p in "${PROTECTED[@]}"; do PROTECT_ONLY+=(":(literal)$p"); PROTECT_SPECS+=(":(exclude,literal)$p"); done
SKIP_SPECS=("${PROTECT_SPECS[@]}")
for p in "${TEMPLATE_PATHS[@]}"; do SKIP_SPECS+=(":(exclude)$p"); done
echo "OLD=$OLD"
echo "NEW=$NEW"
echo "Protected, not applied (port by hand if useful):"
git diff --name-only "$OLD" "$NEW" -- "${PROTECT_ONLY[@]}" | sed 's/^/  /'
echo "Unclassified, not applied:"
git diff --name-only "$OLD" "$NEW" -- . "${SKIP_SPECS[@]}" | sed 's/^/  /'
PATCH="$(git rev-parse --git-dir)/template-update.patch"
git diff --binary --full-index "$OLD" "$NEW" -- "${TEMPLATE_PATHS[@]}" "${PROTECT_SPECS[@]}" > "$PATCH"
rc=0
if [ -s "$PATCH" ]; then git apply --3way "$PATCH" || rc=$?; fi
CONFLICTS=$(git diff --name-only --diff-filter=U)
[ "$rc" -eq 0 ] || [ -n "$CONFLICTS" ] || stop "git apply failed (exit $rc). Inspect git status, git diff and git diff --cached before any retry."
TAG=$(git for-each-ref --points-at="$NEW" --sort=-v:refname --count=1 --format='%(refname:lstrip=2)' 'refs/template-tags/v*')
node -e 'const fs = require("fs"); const [sha, tag] = process.argv.slice(1); const f = "template-origin.json"; const o = JSON.parse(fs.readFileSync(f, "utf8")); Object.assign(o, { tag: tag || null, commit: sha, recordedAt: new Date().toISOString().slice(0, 10) }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + "\n");' "$NEW" "$TAG"
echo "Applied $OLD..$NEW ${TAG:-(no release tag)}; template-origin.json updated."
[ -z "$CONFLICTS" ] || { echo "Resolve conflicts in:"; sed 's/^/  /' <<<"$CONFLICTS"; }
UPDATE
```

Then:

1. Resolve conflicts. `Applied patch to '<path>' with conflicts.` is expected when the project and the template edited the same lines; `git diff --name-only --diff-filter=U` lists those files. Keep the project's intent and the template's new requirement; when unsure, keep the project version and note it in the pull request.
2. Review the listed protected and unclassified paths with `git diff <OLD> <NEW> -- <path>` (values printed by the block) and port useful lines by hand.
3. Validate: `npm ci --ignore-scripts --no-audit --no-fund --prefix scripts/agent-validation`, `node scripts/validate-agent-config.mjs`, `npm test --prefix scripts/agent-validation`, plus the project's own lint, typecheck, tests, and build.
4. Commit and open a pull request whose description lists `OLD`, `NEW`, the tag (if any), resolved conflicts, and ported or skipped paths.

**When the block stops at `git apply failed`.** Typical causes are `does not exist in index` (the project deleted a path the template changed) and `already exists in working directory` (the project created a path the template now adds). Do not assume that nothing was applied. Before any retry, inspect `git status`, `git diff`, and `git diff --cached`. Because the block refused to start on a dirty tree, every change shown there came from this attempt; review it, then discard it explicitly (for example `git restore --source=HEAD --staged --worktree -- <paths>`, and delete untracked files only after confirming they came from the patch). Decide what to do with the offending path, add it to `protectedPaths` if the project keeps its own version or its deletion, commit, and run the block again.

Do not use `git merge --allow-unrelated-histories` or check out the whole template tree: both overwrite project files. Do not force-push, deploy, or run production migrations as part of a template update.

## Verification

- `template-origin.json` passes the validator and its `commit` resolves in the template remote: `git cat-file -e "$(node -p 'require("./template-origin.json").commit')^{commit}"`.
- `git diff --stat <NEW> HEAD -- .cursor/rules .agents scripts` shows only intentional project customizations.
- Protected and unclassified paths are unchanged by the update commit except for hand-ported lines.
