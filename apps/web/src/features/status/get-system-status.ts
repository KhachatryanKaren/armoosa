import { readinessSchema } from '@armoosa/contracts';
import { ApiError, getJson } from '@/lib/api-client';

const SERVICE_UNAVAILABLE = 503;

export interface SystemStatus {
  readonly api: boolean;
  readonly database: boolean;
}

/** Asks the API whether it and its database work. Being unreachable is a valid answer here. */
export async function getSystemStatus(apiBase: string): Promise<SystemStatus> {
  try {
    const { database } = await getJson(`${apiBase}/health/ready`, readinessSchema, {
      acceptStatuses: [SERVICE_UNAVAILABLE],
    });
    return { api: true, database: database === 'up' };
  } catch (error) {
    if (error instanceof ApiError) {
      return { api: false, database: false };
    }
    throw error;
  }
}
