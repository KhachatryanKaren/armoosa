// Field contract for template-origin.json: which Rules-Template commit a project was created from or last updated to.
// Pure function, no I/O, so it can be tested with synthetic objects.

const allowedFields = ['version', 'repository', 'tag', 'commit', 'recordedAt', 'protectedPaths'];
const semverTag = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// C0 controls (including line breaks and tab), DEL and C1 controls. The update block in
// docs/reference/template-updates/README.md inlines the same pattern and path contract.
export const controlCharacters = /[\u0000-\u001f\u007f-\u009f]/;

// JSON.stringify leaves DEL and C1 controls unescaped; make them visible in error messages.
function visible(value) {
  return String(JSON.stringify(value)).replace(/[\u007f-\u009f]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function isSafeRelativePath(value) {
  return typeof value === 'string' && value.trim() === value && value.length > 0 && !controlCharacters.test(value) && !value.startsWith('/') && !/^[A-Za-z]:/.test(value) && !value.startsWith('./') && !value.includes('\\') && !value.split('/').includes('..');
}

function dateErrors(value, today) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ['recordedAt must be null or use YYYY-MM-DD.'];
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return ['recordedAt must be a real calendar date.'];
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (parsed.getTime() > todayUtc) return ['recordedAt must not be in the future.'];
  return [];
}

export function templateOriginErrors(data, today = new Date()) {
  if (!isObject(data)) return ['JSON root must be an object.'];
  const errors = [];
  for (const field of Object.keys(data)) if (!allowedFields.includes(field)) errors.push(`Unsupported field: ${field}.`);
  for (const field of allowedFields) if (!(field in data)) errors.push(`Missing required field: ${field}.`);
  if (data.version !== 1) errors.push('version must be 1.');
  if (typeof data.repository !== 'string' || !/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+?(?:\.git)?$/.test(data.repository)) errors.push('repository must be an HTTPS GitHub URL.');
  if (data.commit !== null && (typeof data.commit !== 'string' || !/^[0-9a-f]{40}$/.test(data.commit))) errors.push('commit must be null or a full 40-character lowercase hexadecimal SHA.');
  if (data.tag !== null && (typeof data.tag !== 'string' || !semverTag.test(data.tag))) errors.push('tag must be null or a SemVer tag such as v1.2.3.');
  if (data.tag !== null && data.commit === null) errors.push('tag requires the exact commit it points to.');
  if (data.recordedAt !== null && 'recordedAt' in data) errors.push(...dateErrors(data.recordedAt, today));
  if ((data.commit === null) !== (data.recordedAt === null)) errors.push('commit and recordedAt must be recorded together.');
  if (!Array.isArray(data.protectedPaths)) errors.push('protectedPaths must be an array.');
  else {
    if (new Set(data.protectedPaths).size !== data.protectedPaths.length) errors.push('protectedPaths contains duplicates.');
    for (const path of data.protectedPaths) if (!isSafeRelativePath(path)) errors.push(`protectedPaths entry must be a safe repository-relative path: ${visible(path)}.`);
  }
  return errors;
}

// The update guide lists template-owned and shared paths twice: in the ownership table and in TEMPLATE_PATHS of the
// update block. The block applies only TEMPLATE_PATHS, so both lists must be identical.
export function templatePathListErrors(guideSource) {
  const source = String(guideSource).replace(/\r\n?/g, '\n');
  const errors = [];
  const tablePaths = [];
  for (const className of ['Template-owned', 'Shared']) {
    const row = source.split('\n').find((line) => line.startsWith(`| ${className} |`));
    if (!row) {
      errors.push(`Ownership table has no ${className} row.`);
      continue;
    }
    const cell = row.split('|')[2] ?? '';
    tablePaths.push(...[...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]));
  }
  const block = source.match(/^TEMPLATE_PATHS=\(\n([\s\S]*?)\n\)$/m);
  if (!block) return [...errors, 'Update block has no TEMPLATE_PATHS=( … ) list.'];
  const blockPaths = block[1].split('\n').map((line) => line.replace(/#.*$/, '').trim()).filter(Boolean).flatMap((line) => line.split(/\s+/));
  if (blockPaths.length === 0) errors.push('TEMPLATE_PATHS is empty.');
  for (const [label, list] of [['ownership table', tablePaths], ['TEMPLATE_PATHS', blockPaths]]) {
    if (new Set(list).size !== list.length) errors.push(`${label} contains duplicate paths.`);
    for (const path of list) if (!isSafeRelativePath(path)) errors.push(`${label} path is not a safe repository-relative path: ${path}.`);
  }
  const table = new Set(tablePaths);
  const listed = new Set(blockPaths);
  for (const path of table) if (!listed.has(path)) errors.push(`Ownership table path is missing from TEMPLATE_PATHS: ${path}.`);
  for (const path of listed) if (!table.has(path)) errors.push(`TEMPLATE_PATHS path is missing from the ownership table: ${path}.`);
  return errors;
}
