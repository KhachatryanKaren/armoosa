import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findWorkspaceRoot, loadRootEnv } from './load-root-env.js';

const KEY = 'ARMOOSA_LOAD_ROOT_ENV_TEST';

describe('loadRootEnv', () => {
  let root: string;
  let appDir: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'armoosa-env-'));
    appDir = join(root, 'apps', 'api');
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(root, 'pnpm-workspace.yaml'), '');
    delete process.env[KEY];
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    delete process.env[KEY];
  });

  it('finds the workspace root from a nested app folder', () => {
    expect(findWorkspaceRoot(appDir)).toBe(root);
  });

  it('loads the root file and ignores an env file inside an app', () => {
    writeFileSync(join(root, '.env'), `${KEY}=root`);
    writeFileSync(join(appDir, '.env'), `${KEY}=app`);

    expect(loadRootEnv(appDir)).toBe(join(root, '.env'));
    expect(process.env[KEY]).toBe('root');
  });

  it('keeps a value that the environment already provides', () => {
    process.env[KEY] = 'hosting';
    writeFileSync(join(root, '.env'), `${KEY}=file`);

    loadRootEnv(appDir);
    expect(process.env[KEY]).toBe('hosting');
  });

  it('does nothing when there is no env file', () => {
    expect(loadRootEnv(appDir)).toBeUndefined();
  });
});
