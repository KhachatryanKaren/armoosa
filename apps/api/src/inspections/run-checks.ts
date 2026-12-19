import type { Prisma, Transaction } from '@armoosa/database';
import {
  INSPECTION_PHASES,
  usualForm,
  type InspectionForm,
  type InspectionItem,
  type InspectionPhase,
  type StartCheck,
} from '@armoosa/domain';

type Check = Prisma.VehicleInspectionGetPayload<object>;

interface CheckedRun {
  readonly driverId: string | null;
  readonly vehicleId: string | null;
  readonly uncheckedBy: string | null;
  readonly shifts: readonly { readonly driverId: string; readonly vehicleId: string }[];
  readonly inspections: readonly Check[];
}

/** The forms of the company, always both. */
export async function formsOf(
  tx: Transaction,
  companyId: string,
): Promise<Record<InspectionPhase, InspectionForm>> {
  const rows = await tx.inspectionForm.findMany({ where: { companyId } });
  const formOf = (phase: InspectionPhase): InspectionForm => {
    const row = rows.find((form) => form.phase === phase);
    return row === undefined
      ? usualForm(phase)
      : {
          phase,
          isActive: row.isActive,
          isRequired: row.isRequired,
          items: row.items as InspectionItem[],
          questions: row.questions,
        };
  };
  return { BEFORE: formOf('BEFORE'), AFTER: formOf('AFTER') };
}

/** The vehicle that the driver of the run has to check: of the shift, or of the plan before it. */
export const vehicleToCheck = ({ driverId, vehicleId, shifts }: CheckedRun): string | null =>
  shifts.find((shift) => shift.driverId === driverId)?.vehicleId ?? vehicleId;

/** The checks that count. After a change of the driver or the vehicle a new one is needed. */
export function checksOf(run: CheckedRun): Record<InspectionPhase, Check | null> {
  const vehicleId = vehicleToCheck(run);
  const find = (phase: InspectionPhase) =>
    run.inspections.find(
      (check) =>
        check.phase === phase && check.driverId === run.driverId && check.vehicleId === vehicleId,
    ) ?? null;
  return { BEFORE: find('BEFORE'), AFTER: find('AFTER') };
}

export function startCheckOf(
  run: CheckedRun,
  { isActive, isRequired }: InspectionForm,
): StartCheck {
  const { BEFORE: check } = checksOf(run);
  const isUnsafe = check !== null && !check.isSafe && check.resolvedAt === null;
  return {
    // Nobody can let the driver start with a vehicle that is known as unsafe.
    needsCheck: isActive && isRequired && (run.uncheckedBy === null || isUnsafe),
    isChecked: check !== null,
    isUnsafe,
  };
}

export const checkedPhases = (run: CheckedRun): InspectionPhase[] => {
  const checks = checksOf(run);
  return INSPECTION_PHASES.filter((phase) => checks[phase] !== null);
};
