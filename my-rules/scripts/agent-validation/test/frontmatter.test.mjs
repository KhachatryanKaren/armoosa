// Synthetic fixtures only (inline strings); no repository files are created or modified.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseFrontmatter, ruleFieldErrors, skillFieldErrors } from '../frontmatter.mjs';

const body = '\n# Synthetic\n';

test('valid Rule and Skill frontmatter pass parsing and field contracts', () => {
  const rule = parseFrontmatter(
    '---\ndescription: "Synthetic rule. Checklist: docs/example.md"\nglobs: ["**/example/**", "**/*.example"]\nalwaysApply: false\n---' + body,
  );
  assert.equal(rule.ok, true);
  assert.deepEqual(rule.data, {
    description: 'Synthetic rule. Checklist: docs/example.md',
    globs: ['**/example/**', '**/*.example'],
    alwaysApply: false,
  });
  assert.deepEqual(ruleFieldErrors(rule.data, rule.document), []);

  const skill = parseFrontmatter('---\nname: synthetic-skill\ndescription: Synthetic workflow. Use when testing the validator.\n---' + body);
  assert.equal(skill.ok, true);
  assert.deepEqual(skillFieldErrors(skill.data), []);
});

test('regression: unquoted ": " inside a plain value is rejected with a position and no content', () => {
  const syntheticSecretLike = 'sk_synthetic_0000000000';
  const result = parseFrontmatter(`---\ndescription: Synthetic rule. Checklist: ${syntheticSecretLike}\nglobs: []\n---` + body);
  assert.equal(result.ok, false);
  assert.match(result.reason, /^YAML frontmatter is invalid \([A-Z_]+\) at line 2, column \d+\.$/);
  assert.ok(!result.reason.includes(syntheticSecretLike));
  assert.ok(!result.reason.includes('Checklist'));
});

test('regression: duplicate keys are rejected', () => {
  const result = parseFrontmatter('---\nname: synthetic-skill\nname: synthetic-skill-2\ndescription: Synthetic. Use when testing.\n---' + body);
  assert.equal(result.ok, false);
  assert.match(result.reason, /\(DUPLICATE_KEY\) at line 3, column \d+\./);
});

test('regression: globs as a string instead of an array fails the Rule contract', () => {
  const result = parseFrontmatter('---\ndescription: Synthetic rule\nglobs: "**/example/**"\nalwaysApply: false\n---' + body);
  assert.equal(result.ok, true);
  assert.deepEqual(ruleFieldErrors(result.data, result.document), ['globs must use the repository array form, including [] for task-relevant Rules.']);

  const blockStyle = parseFrontmatter('---\ndescription: Synthetic rule\nglobs:\n  - "**/example/**"\n---' + body);
  assert.equal(blockStyle.ok, true);
  assert.equal(ruleFieldErrors(blockStyle.data, blockStyle.document).length, 1);
});

test('regression: alias to a missing anchor is reported by position without the alias name', () => {
  const missing = 'missing_anchor_synthetic';
  let result;
  assert.doesNotThrow(() => {
    result = parseFrontmatter(`---\nname: synthetic-skill\ndescription: *${missing}\n---` + body);
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'YAML frontmatter is invalid (UNRESOLVED_ALIAS) at line 3, column 14.');
  assert.ok(!result.reason.includes(missing));

  const resolved = parseFrontmatter('---\nname: &n synthetic-skill\ndescription: Synthetic workflow. Use when testing aliases.\nalias: *n\n---' + body);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.data.alias, 'synthetic-skill');
});

test('regression: closing delimiter at EOF without a trailing newline is accepted', () => {
  const result = parseFrontmatter('---\nname: synthetic-skill\ndescription: Synthetic workflow. Use when testing EOF handling.\n---');
  assert.equal(result.ok, true);
  assert.equal(result.data.name, 'synthetic-skill');
  assert.deepEqual(skillFieldErrors(result.data), []);
  assert.equal(parseFrontmatter('---\nname: synthetic-skill\n').ok, false);
});
