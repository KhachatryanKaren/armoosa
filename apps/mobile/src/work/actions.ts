import {
  signatureSchema,
  type DriverRun,
  type DriverTrip,
  type DriverWork,
} from '@armoosa/contracts';
import {
  DRIVER_STEP_NAMES,
  INSPECTION_ITEMS,
  INSPECTION_PHASES,
  MOST_SECONDS_AGO,
  TRIP_STATUSES,
} from '@armoosa/domain';
import { z } from 'zod';

const base = {
  id: z.uuid(),
  runId: z.uuid(),
  /** Milliseconds on the clock of the phone. */
  at: z.number(),
};

const shiftActionSchema = z.object({
  ...base,
  kind: z.enum(['start', 'finish']),
  odometer: z.int().nullable(),
});

const inspectActionSchema = z.object({
  ...base,
  kind: z.literal('inspect'),
  phase: z.enum(INSPECTION_PHASES),
  defects: z.array(z.enum(INSPECTION_ITEMS)),
  note: z.string().nullable(),
  isSafe: z.boolean(),
});
export type InspectAction = z.infer<typeof inspectActionSchema>;

const stepActionSchema = z.object({
  ...base,
  kind: z.literal('step'),
  tripId: z.uuid(),
  from: z.enum(TRIP_STATUSES),
  to: z.enum(DRIVER_STEP_NAMES),
  noShowReasonId: z.uuid().nullable(),
  note: z.string().nullable(),
  calledAt: z.number().nullable(),
  location: z
    .object({ latitude: z.number(), longitude: z.number(), accuracy: z.number() })
    .nullable(),
  signature: signatureSchema.nullable(),
});

/** Something the driver did that the server may not know yet. */
export const actionSchema = z.discriminatedUnion('kind', [
  shiftActionSchema,
  inspectActionSchema,
  stepActionSchema,
]);
export type Action = z.infer<typeof actionSchema>;
export type StepAction = z.infer<typeof stepActionSchema>;

/** An action that the server refused. The driver has to know, so it stays until it is read. */
export const refusalSchema = z.object({ action: actionSchema, code: z.string() });
export type Refusal = z.infer<typeof refusalSchema>;

/** The request for an action. The age is measured when it is sent. */
export function toRequest(action: Action, now: number): { path: string; body: object } {
  const ago = (moment: number) =>
    Math.min(Math.max(Math.round((now - moment) / 1000), 0), MOST_SECONDS_AGO);
  const secondsAgo = ago(action.at);
  if (action.kind === 'inspect') {
    const { runId, phase, defects, note, isSafe } = action;
    return {
      path: `driver/runs/${runId}/inspection`,
      body: { phase, secondsAgo, defects, note, isSafe },
    };
  }
  if (action.kind !== 'step') {
    return {
      path: `driver/runs/${action.runId}/${action.kind}`,
      body: { secondsAgo, odometer: action.odometer },
    };
  }
  const { id, tripId, from, to, noShowReasonId, note, calledAt, location, signature } = action;
  return {
    path: `driver/trips/${tripId}/step`,
    body: {
      requestId: id,
      from,
      to,
      secondsAgo,
      calledSecondsAgo: calledAt === null ? null : ago(calledAt),
      noShowReasonId,
      note,
      location,
      signature,
    },
  };
}

const iso = (moment: number) => new Date(moment).toISOString();

function applyToRun(run: DriverRun, action: Action): DriverRun {
  if (run.id !== action.runId) {
    return run;
  }
  if (action.kind === 'start') {
    // The server may have it already, if only its answer was lost.
    const shift = {
      startedAt: iso(action.at),
      endedAt: null,
      startOdometer: action.odometer,
      inspected: [],
    };
    return { ...run, shift: run.shift ?? shift };
  }
  if (action.kind === 'inspect') {
    const { shift } = run;
    const inspected = [...new Set([...(shift?.inspected ?? []), action.phase])];
    return { ...run, shift: shift && { ...shift, inspected } };
  }
  if (action.kind !== 'step') {
    return { ...run, shift: run.shift && { ...run.shift, endedAt: iso(action.at) } };
  }
  const { tripId, from, to, at } = action;
  const step = (trip: DriverTrip): DriverTrip =>
    trip.id === tripId && trip.status === from
      ? { ...trip, status: to, arrivedAt: to === 'ARRIVED' ? iso(at) : trip.arrivedAt }
      : trip;
  return { ...run, trips: run.trips.map(step) };
}

/** What the driver sees: the last answer of the server with everything that waits to be sent. */
export const withActions = (work: DriverWork, actions: readonly Action[]): DriverWork =>
  actions.reduce(
    (result, action) => ({ ...result, runs: result.runs.map((run) => applyToRun(run, action)) }),
    work,
  );

/** The later steps of a trip make no sense without the refused one, and neither does its shift. */
export function refuse(
  actions: readonly Action[],
  refused: Action,
  code: string,
): { waiting: Action[]; refusals: Refusal[] } {
  const depends = (action: Action) =>
    action.id === refused.id ||
    // Nothing depends on a check of the vehicle.
    (refused.kind !== 'inspect' &&
      (refused.kind === 'step'
        ? action.kind === 'step' && action.tripId === refused.tripId
        : action.runId === refused.runId));
  return {
    waiting: actions.filter((action) => !depends(action)),
    refusals: actions.filter(depends).map((action) => ({ action, code })),
  };
}
