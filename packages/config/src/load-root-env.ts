import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const WORKSPACE_MARKER = 'pnpm-workspace.yaml';
const ENV_FILE = '.env';

/** Walks up from `startDir` to the folder that contains `pnpm-workspace.yaml`. */
export function findWorkspaceRoot(startDir: string): string | undefined {
  if (existsSync(join(startDir, WORKSPACE_MARKER))) {
    return startDir;
  }
  const parent = dirname(startDir);
  return parent === startDir ? undefined : findWorkspaceRoot(parent);
}

/**
 * Loads the single `.env` file from the repository root into `process.env`.
 *
 * Variables that are already set win, so hosting platforms can provide their own values.
 * A missing file is not an error: deployed environments do not have one.
 *
 * @returns the path of the loaded file, or `undefined` when there is none.
 */
export function loadRootEnv(startDir: string = process.cwd()): string | undefined {
  const root = findWorkspaceRoot(startDir);
  if (root === undefined) {
    return undefined;
  }
  const envPath = join(root, ENV_FILE);
  if (!existsSync(envPath)) {
    return undefined;
  }
  process.loadEnvFile(envPath);
  return envPath;
}
