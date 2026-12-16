import { z } from 'zod';
import { loginSchema } from './auth.js';
import { idSchema } from './common.js';

export const auditActionSchema = z.enum(['CREATE', 'UPDATE', 'DELETE', 'READ']);

export const auditQuerySchema = z.object({
  cursor: idSchema.optional(),
  action: auditActionSchema.optional(),
  entityType: z.string().max(40).optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const auditEventSchema = z.object({
  id: idSchema,
  actorName: z.string(),
  action: auditActionSchema,
  entityType: z.string(),
  entityId: z.string(),
  before: z.record(z.string(), z.json()).nullable(),
  after: z.record(z.string(), z.json()).nullable(),
  reason: z.string().nullable(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const auditPageSchema = z.object({
  items: z.array(auditEventSchema),
  nextCursor: idSchema.nullable(),
  /** Then the password is needed again. */
  closesInSeconds: z.int(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;

/** The password again, and a code when the person uses two-step login. */
export const openHistorySchema = loginSchema.pick({ password: true, code: true });
export type OpenHistoryInput = z.infer<typeof openHistorySchema>;

/** A day whose events do not fit its seal any more. */
export const historyProblemSchema = z.object({
  day: z.iso.date(),
  /** Missing when the seal itself is gone. */
  sealedEvents: z.int().nullable(),
  foundEvents: z.int(),
});
export type HistoryProblem = z.infer<typeof historyProblemSchema>;

export const historyCheckSchema = z.object({
  /** The last sealed day in UTC. Missing in a new company. */
  sealedUntil: z.iso.date().nullable(),
  events: z.int(),
  problems: z.array(historyProblemSchema),
});
export type HistoryCheck = z.infer<typeof historyCheckSchema>;
