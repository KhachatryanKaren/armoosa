import { INSPECTION_ITEMS, INSPECTION_PHASES } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, textSchema } from './common.js';

export const INSPECTION_FILTERS = ['OPEN', 'DEFECTS', 'ALL'] as const;

export const inspectionQuerySchema = z.object({
  show: z.enum(INSPECTION_FILTERS).default('OPEN'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type InspectionQuery = z.infer<typeof inspectionQuerySchema>;

export const inspectionSchema = z.object({
  id: idSchema,
  vehicleName: z.string(),
  driverName: z.string(),
  runName: z.string(),
  phase: z.enum(INSPECTION_PHASES),
  defects: z.array(z.enum(INSPECTION_ITEMS)),
  note: z.string().nullable(),
  isSafe: z.boolean(),
  inspectedAt: z.iso.datetime(),
  resolution: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
});
export type Inspection = z.infer<typeof inspectionSchema>;

export const inspectionPageSchema = z.object({
  items: z.array(inspectionSchema),
  total: z.int(),
  pageSize: z.int(),
});
export type InspectionPage = z.infer<typeof inspectionPageSchema>;

export const resolveInspectionSchema = z.object({ resolution: textSchema(1000) });
export type ResolveInspectionInput = z.infer<typeof resolveInspectionSchema>;
