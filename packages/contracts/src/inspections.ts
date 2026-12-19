import { INSPECTION_ITEMS, INSPECTION_PHASES } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, textSchema } from './common.js';

export const MOST_QUESTIONS = 20;
export const questionSchema = textSchema(120);

const noneTwice = (values: readonly string[]) => new Set(values).size === values.length;
const itemsSchema = z.array(z.enum(INSPECTION_ITEMS)).refine(noneTwice, 'invalid_value');
const questionsSchema = z
  .array(questionSchema)
  .max(MOST_QUESTIONS)
  .refine(noneTwice, 'invalid_value');

/** What the office can change in a form. */
export const saveInspectionFormSchema = z
  .object({
    isActive: z.boolean(),
    isRequired: z.boolean(),
    items: itemsSchema,
    questions: questionsSchema,
  })
  .refine(({ isActive, items, questions }) => !isActive || items.length + questions.length > 0, {
    path: ['items'],
    message: 'missing',
  });
export type SaveInspectionFormInput = z.infer<typeof saveInspectionFormSchema>;

export const inspectionPhaseSchema = z.enum(INSPECTION_PHASES);
export const inspectionFormSchema = z.object({
  phase: inspectionPhaseSchema,
  isActive: z.boolean(),
  isRequired: z.boolean(),
  items: z.array(z.enum(INSPECTION_ITEMS)),
  questions: z.array(z.string()),
});
export const inspectionFormsSchema = z.array(inspectionFormSchema);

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
  ownDefects: z.array(z.string()),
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

export const inspectionDayQuerySchema = z.object({ day: z.iso.date() });
export type InspectionDayQuery = z.infer<typeof inspectionDayQuerySchema>;

const dayCheckSchema = z.object({
  inspectedAt: z.iso.datetime(),
  defects: z.int(),
  isSafe: z.boolean(),
  /** Nothing is left to repair. */
  isResolved: z.boolean(),
});
export type DayCheck = z.infer<typeof dayCheckSchema>;

/** The runs of one day and the checks of their vehicles. */
export const inspectionDaySchema = z.object({
  /** Which checks the company wants. */
  phases: z.array(inspectionPhaseSchema),
  isRequired: z.boolean(),
  runs: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      unitName: z.string().nullable(),
      status: z.string(),
      driverName: z.string().nullable(),
      vehicleName: z.string().nullable(),
      startTime: z.string(),
      hasStarted: z.boolean(),
      /** Who let the driver start without the check. */
      uncheckedBy: z.string().nullable(),
      BEFORE: dayCheckSchema.nullable(),
      AFTER: dayCheckSchema.nullable(),
    }),
  ),
});
export type InspectionDay = z.infer<typeof inspectionDaySchema>;

export const startWithoutSchema = z.object({ allowed: z.boolean() });
export type StartWithoutInput = z.infer<typeof startWithoutSchema>;
