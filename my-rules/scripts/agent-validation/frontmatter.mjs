// Strict YAML 1.2 frontmatter parsing and field contracts for Cursor Rules (.mdc) and Agent Skills (SKILL.md).
// Errors carry only a code and a line/column position; document content and values are never included.

import { isSeq, parseDocument, visit } from 'yaml';

const OPEN = '---\n';
// Closing delimiter may be followed by a newline or be the last line of the file (EOF without newline).
const BLOCK = /^---\n(?:([\s\S]*?)\n)?---(?:\n|$)/;

function lineColumn(text, offset) {
  const before = text.slice(0, Math.max(0, offset));
  const line = before.split('\n').length;
  return { line, column: offset - before.lastIndexOf('\n') };
}

/**
 * @param {string} source File content with LF line endings.
 * @returns {{ ok: true, data: Record<string, unknown>, document: import('yaml').Document }
 *   | { ok: false, reason: string }}
 */
export function parseFrontmatter(source) {
  if (!source.startsWith(OPEN)) return { ok: false, reason: 'YAML frontmatter is missing.' };
  const match = BLOCK.exec(source);
  if (!match) return { ok: false, reason: 'YAML frontmatter is not closed.' };
  const text = match[1] ?? '';
  const document = parseDocument(text, {
    version: '1.2',
    schema: 'core',
    strict: true,
    uniqueKeys: true,
    prettyErrors: false,
    logLevel: 'silent',
  });
  const problem = document.errors[0] ?? document.warnings[0];
  if (problem) {
    const { line, column } = lineColumn(text, problem.pos?.[0] ?? 0);
    // +1: frontmatter text starts on line 2 of the file, after the opening delimiter.
    return { ok: false, reason: `YAML frontmatter is invalid (${problem.code ?? 'YAML_ERROR'}) at line ${line + 1}, column ${column}.` };
  }
  // An alias to a missing anchor parses without errors but makes toJS() throw; report it by position only.
  let unresolved;
  visit(document, {
    Alias(_, node) {
      if (node.resolve(document) === undefined) {
        unresolved = node;
        return visit.BREAK;
      }
    },
  });
  if (unresolved) {
    const { line, column } = lineColumn(text, unresolved.range?.[0] ?? 0);
    return { ok: false, reason: `YAML frontmatter is invalid (UNRESOLVED_ALIAS) at line ${line + 1}, column ${column}.` };
  }
  let data;
  try {
    data = document.toJS(); // default parser limits (e.g. maxAliasCount) stay in force
  } catch {
    return { ok: false, reason: 'YAML frontmatter could not be converted (YAML_TO_JS).' };
  }
  if (data === null || data === undefined) return { ok: false, reason: 'YAML frontmatter is empty.' };
  if (typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'YAML frontmatter must be a mapping.' };
  return { ok: true, data, document };
}

/** Skill contract: name and description are required strings. */
export function skillFieldErrors(data) {
  const reasons = [];
  for (const field of ['name', 'description']) {
    if (!(field in data)) reasons.push(`Frontmatter field "${field}" is required.`);
    else if (typeof data[field] !== 'string') reasons.push(`Frontmatter field "${field}" must be a string.`);
    else if (!data[field].trim()) reasons.push(`Frontmatter field "${field}" is required.`);
  }
  return reasons;
}

/**
 * Rule contract: description is a string when present; alwaysApply is a boolean when present;
 * globs, when present, is a flow-style array of strings (the repository form, [] allowed).
 */
export function ruleFieldErrors(data, document) {
  const reasons = [];
  if ('description' in data && typeof data.description !== 'string') reasons.push('description must be a string when present.');
  if ('alwaysApply' in data && typeof data.alwaysApply !== 'boolean') reasons.push('alwaysApply must be true or false when present.');
  if ('globs' in data) {
    const node = document.get('globs', true);
    const valid = isSeq(node) && node.flow === true && Array.isArray(data.globs) && data.globs.every((glob) => typeof glob === 'string');
    if (!valid) reasons.push('globs must use the repository array form, including [] for task-relevant Rules.');
  }
  return reasons;
}
