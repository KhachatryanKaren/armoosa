// Synthetic fixtures only (inline objects, OS temp directories); no repository files are created or modified.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { controlCharacters, templateOriginErrors, templatePathListErrors } from '../template-origin.mjs';

const today = new Date('2026-06-15T12:00:00Z');
const sha = '0123456789abcdef0123456789abcdef01234567';
const unrecorded = {
  version: 1,
  repository: 'https://github.com/example/template',
  tag: null,
  commit: null,
  recordedAt: null,
  protectedPaths: ['README.md', 'docs/BRIEF.md', 'docs/reference/payment integration/local-notes.md'],
};

test('template source state (nothing recorded) is valid', () => {
  assert.deepEqual(templateOriginErrors(unrecorded, today), []);
});

test('recorded commit, with or without a release tag, is valid', () => {
  assert.deepEqual(templateOriginErrors({ ...unrecorded, commit: sha, recordedAt: '2026-06-15' }, today), []);
  assert.deepEqual(templateOriginErrors({ ...unrecorded, commit: sha, tag: 'v1.0.0', recordedAt: '2026-06-01' }, today), []);
  assert.deepEqual(templateOriginErrors({ ...unrecorded, commit: sha, tag: 'v2.1.0-rc.1', recordedAt: '2026-06-01' }, today), []);
});

test('short, uppercase, or branch-name commits are rejected', () => {
  for (const commit of ['0123456', sha.toUpperCase(), 'main', 42]) {
    const errors = templateOriginErrors({ ...unrecorded, commit, recordedAt: '2026-06-01' }, today);
    assert.ok(errors.some((reason) => reason.startsWith('commit must be')), String(commit));
  }
});

test('tag must be SemVer and must not stand without a commit', () => {
  assert.ok(templateOriginErrors({ ...unrecorded, commit: sha, tag: '1.0.0', recordedAt: '2026-06-01' }, today).some((reason) => reason.startsWith('tag must be')));
  assert.ok(templateOriginErrors({ ...unrecorded, commit: sha, tag: 'v1.0', recordedAt: '2026-06-01' }, today).some((reason) => reason.startsWith('tag must be')));
  assert.ok(templateOriginErrors({ ...unrecorded, tag: 'v1.0.0' }, today).includes('tag requires the exact commit it points to.'));
});

test('recordedAt must be a real, non-future date recorded together with the commit', () => {
  assert.ok(templateOriginErrors({ ...unrecorded, commit: sha, recordedAt: '2026-02-30' }, today).includes('recordedAt must be a real calendar date.'));
  assert.ok(templateOriginErrors({ ...unrecorded, commit: sha, recordedAt: '2026-06-16' }, today).includes('recordedAt must not be in the future.'));
  assert.ok(templateOriginErrors({ ...unrecorded, commit: sha }, today).includes('commit and recordedAt must be recorded together.'));
  assert.ok(templateOriginErrors({ ...unrecorded, recordedAt: '2026-06-01' }, today).includes('commit and recordedAt must be recorded together.'));
});

test('unsafe protected paths, unknown fields, and missing fields are rejected', () => {
  for (const path of ['../outside', '/etc/passwd', './README.md', 'docs\\BRIEF.md', '', ' README.md']) {
    const errors = templateOriginErrors({ ...unrecorded, protectedPaths: [path] }, today);
    assert.ok(errors.some((reason) => reason.startsWith('protectedPaths entry')), JSON.stringify(path));
  }
  assert.ok(templateOriginErrors({ ...unrecorded, protectedPaths: ['README.md', 'README.md'] }, today).includes('protectedPaths contains duplicates.'));
  assert.ok(templateOriginErrors({ ...unrecorded, branch: 'main' }, today).includes('Unsupported field: branch.'));
  const { protectedPaths, ...missing } = unrecorded;
  assert.ok(templateOriginErrors(missing, today).includes('Missing required field: protectedPaths.'));
  assert.ok(templateOriginErrors({ ...unrecorded, repository: 'http://github.com/example/template' }, today).includes('repository must be an HTTPS GitHub URL.'));
  assert.deepEqual(templateOriginErrors([], today), ['JSON root must be an object.']);
});

const guide = (templateRow, sharedRow, list) => [
  '| Class | Paths | Update behaviour |',
  '| --- | --- | --- |',
  `| Template-owned | ${templateRow} | Applied. |`,
  `| Shared | ${sharedRow} | Applied. |`,
  '| Project-owned | `README.md`, `docs/BRIEF.md` | Never written. |',
  '',
  '```bash',
  'TEMPLATE_PATHS=(',
  ...list.map((path) => `  ${path}`),
  ')',
  '```',
].join('\n');

test('ownership table and TEMPLATE_PATHS in sync pass; project-owned paths are not part of the list', () => {
  assert.deepEqual(templatePathListErrors(guide('`.cursor/rules/`, `docs/reference/` (notes)', '`AGENTS.md`', ['.cursor/rules/', 'docs/reference/', 'AGENTS.md'])), []);
});

test('drift between the table and the update block is reported in both directions', () => {
  const extraInBlock = templatePathListErrors(guide('`.cursor/rules/`', '`AGENTS.md`', ['.cursor/rules/', 'AGENTS.md', 'README.md']));
  assert.ok(extraInBlock.includes('TEMPLATE_PATHS path is missing from the ownership table: README.md.'));
  const missingInBlock = templatePathListErrors(guide('`.cursor/rules/`, `.agents/`', '`AGENTS.md`', ['.cursor/rules/', 'AGENTS.md']));
  assert.ok(missingInBlock.includes('Ownership table path is missing from TEMPLATE_PATHS: .agents/.'));
});

test('missing rows, missing block, duplicates and unsafe paths are rejected', () => {
  assert.ok(templatePathListErrors('no table').includes('Ownership table has no Template-owned row.'));
  assert.ok(templatePathListErrors(guide('`a/`', '`b`', ['a/', 'b']).replace('TEMPLATE_PATHS=(', 'PATHS=(')).includes('Update block has no TEMPLATE_PATHS=( … ) list.'));
  assert.ok(templatePathListErrors(guide('`a/`', '`b`', ['a/', 'b', 'b'])).includes('TEMPLATE_PATHS contains duplicate paths.'));
  assert.ok(templatePathListErrors(guide('`../a/`', '`b`', ['../a/', 'b'])).some((reason) => reason.startsWith('ownership table path is not a safe')));
});

test('regression: protectedPaths entries with control characters or line breaks are rejected; inner spaces are allowed', () => {
  for (const path of ['docs/a\nb.md', 'a\r', 'a\tb', 'a\u0000b', 'a\u001bb', 'a\u007fb', 'a\u0085b']) {
    const errors = templateOriginErrors({ ...unrecorded, protectedPaths: [path] }, today);
    assert.ok(errors.some((reason) => reason.startsWith('protectedPaths entry')), JSON.stringify(path));
  }
  assert.deepEqual(templateOriginErrors({ ...unrecorded, protectedPaths: ['public/brand assets/logo final.svg'] }, today), []);
  assert.ok(templatePathListErrors(guide('`a/`', '`b`', ['a/', 'b']).replace('`a/`', '`a/\u0001`')).some((reason) => reason.includes('not a safe')));
});

// The update block in the guide inlines the protectedPaths check so that older project validators are not needed.
const guideFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'reference', 'template-updates', 'README.md');
const guideSource = readFileSync(guideFile, 'utf8');
const inlineCheck = guideSource.match(/^PROTECTED_LINES=\$\(node -e '\n([\s\S]*?)\n'\) \|\| stop /m)?.[1];

function runInlineCheck(origin) {
  const directory = mkdtempSync(join(tmpdir(), 'template-origin-'));
  try {
    writeFileSync(join(directory, 'template-origin.json'), typeof origin === 'string' ? origin : JSON.stringify(origin));
    return { ok: true, lines: execFileSync(process.execPath, ['-e', inlineCheck], { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\n$/, '').split('\n') };
  } catch (error) {
    return { ok: false, stderr: String(error.stderr) };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('update block inlines the same control-character pattern as the validator', () => {
  assert.ok(inlineCheck, 'PROTECTED_LINES=$(node -e ...) || stop block not found in the guide');
  assert.ok(inlineCheck.includes(`/${controlCharacters.source}/`), 'guide pattern differs from controlCharacters');
});

test('regression: update block refuses missing, scalar, duplicate, unsafe and control-character protectedPaths', () => {
  const cases = [
    ['missing list', (({ protectedPaths, ...rest }) => rest)(unrecorded)],
    ['scalar string', { ...unrecorded, protectedPaths: 'README.md' }],
    ['null', { ...unrecorded, protectedPaths: null }],
    ['duplicates', { ...unrecorded, protectedPaths: ['README.md', 'README.md'] }],
    ['non-string entry', { ...unrecorded, protectedPaths: [42] }],
    ['line break', { ...unrecorded, protectedPaths: ['README.md\n.cursor/rules/'] }],
    ['carriage return', { ...unrecorded, protectedPaths: ['README.md\r'] }],
    ['tab', { ...unrecorded, protectedPaths: ['a\tb'] }],
    ['NUL', { ...unrecorded, protectedPaths: ['a\u0000b'] }],
    ['C1 control', { ...unrecorded, protectedPaths: ['a\u0085b'] }],
    ['parent segment', { ...unrecorded, protectedPaths: ['../outside'] }],
    ['absolute', { ...unrecorded, protectedPaths: ['/etc/passwd'] }],
    ['leading space', { ...unrecorded, protectedPaths: [' README.md'] }],
    ['invalid JSON', '{ "protectedPaths": [ }'],
  ];
  for (const [name, origin] of cases) {
    const result = runInlineCheck(origin);
    assert.equal(result.ok, false, name);
    if (typeof origin !== 'string') assert.ok(templateOriginErrors(origin, today).length > 0, `validator must also reject: ${name}`);
  }
  assert.match(runInlineCheck({ ...unrecorded, protectedPaths: 'README.md' }).stderr, /protectedPaths: must be an array of paths/);
  assert.match(runInlineCheck({ ...unrecorded, protectedPaths: ['a\nb'] }).stderr, /protectedPaths: unsafe entry "a\\nb"/);
  assert.ok(runInlineCheck({ ...unrecorded, protectedPaths: ['a\u0085b'] }).stderr.includes('unsafe entry "a\\u0085b"'));
  assert.ok(templateOriginErrors({ ...unrecorded, protectedPaths: ['a\u0085b'] }, today).includes('protectedPaths entry must be a safe repository-relative path: "a\\u0085b".'));
});

test('update block keeps inner spaces and always excludes template-origin.json exactly once', () => {
  const spaced = 'docs/reference/payment integration/official-api-integration-docs/FastShift/logo_colored.png';
  assert.deepEqual(runInlineCheck({ ...unrecorded, protectedPaths: ['README.md', spaced] }).lines, ['README.md', spaced, 'template-origin.json']);
  assert.deepEqual(runInlineCheck({ ...unrecorded, protectedPaths: [] }).lines, ['template-origin.json']);
  assert.deepEqual(runInlineCheck({ ...unrecorded, protectedPaths: ['template-origin.json', 'LICENSE'] }).lines, ['LICENSE', 'template-origin.json']);
});
