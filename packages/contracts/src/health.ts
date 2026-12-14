import { z } from 'zod';

/** Response of `GET /v1/health`: the API process is running. */
export const healthSchema = z.object({
  status: z.literal('ok'),
  time: z.iso.datetime(),
});

export type Health = z.infer<typeof healthSchema>;

/** Response of `GET /v1/health/ready`: the API can do its work. */
export const readinessSchema = z.object({
  database: z.enum(['up', 'down']),
});

export type Readiness = z.infer<typeof readinessSchema>;
