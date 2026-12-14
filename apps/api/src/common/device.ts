import type { Request } from 'express';

/** Where a request came from. Saved with sessions and audit events. */
export interface Device {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

export function deviceOf(request: Request): Device {
  return { ip: request.ip ?? null, userAgent: request.get('user-agent')?.slice(0, 300) ?? null };
}
