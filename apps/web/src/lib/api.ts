import 'server-only';
import { healthSchema } from '@armoosa/contracts';

const DEFAULT_API_URL = 'http://localhost:4000';
const HEALTH_TIMEOUT_MS = 2000;

export async function isApiReachable(): Promise<boolean> {
  const url = new URL('/v1/health', process.env.API_URL ?? DEFAULT_API_URL);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    return response.ok && healthSchema.safeParse(await response.json()).success;
  } catch {
    // Unreachable is an expected answer here, and the page shows it.
    return false;
  }
}
