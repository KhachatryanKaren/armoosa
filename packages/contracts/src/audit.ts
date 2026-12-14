import { z } from 'zod';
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
});
export type AuditPage = z.infer<typeof auditPageSchema>;
