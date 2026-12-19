import {
  idSchema,
  inspectionDayQuerySchema,
  inspectionPhaseSchema,
  inspectionQuerySchema,
  resolveInspectionSchema,
  saveInspectionFormSchema,
  startWithoutSchema,
  type DayCheck,
  type Inspection,
  type InspectionDay,
  type InspectionDayQuery,
  type InspectionPage,
  type InspectionQuery,
  type ResolveInspectionInput,
  type SaveInspectionFormInput,
  type StartWithoutInput,
} from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { can, INSPECTION_PHASES, type InspectionForm, type InspectionPhase } from '@armoosa/domain';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AuditService, changedValues } from '../audit/audit.service.js';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { conflict, forbidden, notFound } from '../common/app-error.js';
import { isoOf, personName, vehicleName } from '../trips/trip-data.js';
import { checksOf, formsOf } from './run-checks.js';

const PAGE_SIZE = 50;
const INCLUDE = {
  vehicle: true,
  driver: true,
  run: true,
} as const satisfies Prisma.VehicleInspectionInclude;

const DEFECTS = {
  OR: [{ defects: { isEmpty: false } }, { ownDefects: { isEmpty: false } }],
} satisfies Prisma.VehicleInspectionWhereInput;

/** Defects that nobody has repaired yet. */
export const OPEN_DEFECTS = { ...DEFECTS, resolvedAt: null };

const FILTERS: Record<InspectionQuery['show'], Prisma.VehicleInspectionWhereInput> = {
  OPEN: OPEN_DEFECTS,
  DEFECTS,
  ALL: {},
};

const toInspection = (
  row: Prisma.VehicleInspectionGetPayload<{ include: typeof INCLUDE }>,
): Inspection => ({
  id: row.id,
  vehicleName: vehicleName(row.vehicle),
  driverName: personName(row.driver),
  runName: row.run.name,
  phase: row.phase as Inspection['phase'],
  defects: row.defects as Inspection['defects'],
  ownDefects: row.ownDefects,
  note: row.note,
  isSafe: row.isSafe,
  inspectedAt: row.inspectedAt.toISOString(),
  resolution: row.resolution,
  resolvedBy: row.resolvedBy,
  resolvedAt: isoOf(row.resolvedAt),
});

const toDayCheck = (row: Prisma.VehicleInspectionGetPayload<object> | null): DayCheck | null =>
  row && {
    inspectedAt: row.inspectedAt.toISOString(),
    defects: row.defects.length + row.ownDefects.length,
    isSafe: row.isSafe,
    isResolved: row.resolvedAt !== null,
  };

@Controller('companies/:companyId/inspections')
export class InspectionController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Requires('vehicles:view')
  list(
    @CurrentMember() { companyId, run }: Member,
    @Query({ schema: inspectionQuerySchema }) { show, page }: InspectionQuery,
  ): Promise<InspectionPage> {
    const where = { companyId, ...FILTERS[show] };
    return run(async (tx) => {
      const total = await tx.vehicleInspection.count({ where });
      const rows = await tx.vehicleInspection.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ inspectedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      });
      return { items: rows.map(toInspection), total, pageSize: PAGE_SIZE };
    });
  }

  /** Which vehicles of a day are checked already. */
  @Get('day')
  @Requires('vehicles:view')
  day(
    @CurrentMember() member: Member,
    @Query({ schema: inspectionDayQuerySchema }) { day }: InspectionDayQuery,
  ): Promise<InspectionDay> {
    if (!can(member, 'runs:view')) {
      throw forbidden();
    }
    const { companyId } = member;
    return member.run(async (tx) => {
      const forms = await formsOf(tx, companyId);
      const runs = await tx.run.findMany({
        where: { companyId, serviceDate: new Date(day), status: { not: 'CANCELLED' } },
        include: { unit: true, driver: true, vehicle: true, shifts: true, inspections: true },
        orderBy: [{ startTime: 'asc' }, { name: 'asc' }],
      });
      return {
        phases: INSPECTION_PHASES.filter((phase) => forms[phase].isActive),
        isRequired: forms.BEFORE.isActive && forms.BEFORE.isRequired,
        runs: runs.map((run) => {
          const checks = checksOf(run);
          return {
            id: run.id,
            name: run.name,
            unitName: run.unit?.number ?? null,
            status: run.status,
            driverName: run.driver && personName(run.driver),
            vehicleName: run.vehicle && vehicleName(run.vehicle),
            startTime: run.startTime,
            hasStarted: run.shifts.some(({ driverId }) => driverId === run.driverId),
            uncheckedBy: run.uncheckedBy,
            BEFORE: toDayCheck(checks.BEFORE),
            AFTER: toDayCheck(checks.AFTER),
          };
        }),
      };
    });
  }

  /** The driver may start the shift without the check, or needs it again. */
  @Post('day/:runId/start-without')
  @Requires('runs:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  startWithout(
    @CurrentMember() member: Member,
    @Param('runId', { schema: idSchema }) runId: string,
    @Body({ schema: startWithoutSchema }) { allowed }: StartWithoutInput,
  ): Promise<void> {
    const { companyId, actorName } = member;
    return member.run(async (tx) => {
      const run = await tx.run.findFirst({ where: { id: runId, companyId } });
      if (run === null) {
        throw notFound();
      }
      if ((run.uncheckedBy !== null) === allowed) {
        return;
      }
      const uncheckedBy = allowed ? actorName : null;
      await tx.run.update({ where: { id: runId, companyId }, data: { uncheckedBy } });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'run',
        entityId: runId,
        before: { startsWithoutCheck: !allowed },
        after: { startsWithoutCheck: allowed },
      });
    });
  }

  @Get('forms')
  @Requires('vehicles:view')
  forms(@CurrentMember() { companyId, run }: Member): Promise<InspectionForm[]> {
    return run(async (tx) => {
      const forms = await formsOf(tx, companyId);
      return INSPECTION_PHASES.map((phase) => forms[phase]);
    });
  }

  @Put('forms/:phase')
  @Requires('vehicles:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  saveForm(
    @CurrentMember() member: Member,
    @Param('phase', { schema: inspectionPhaseSchema }) phase: InspectionPhase,
    @Body({ schema: saveInspectionFormSchema }) input: SaveInspectionFormInput,
  ): Promise<void> {
    const { companyId } = member;
    const form = { ...input, isRequired: input.isRequired && input.isActive && phase === 'BEFORE' };
    return member.run(async (tx) => {
      const before = (await formsOf(tx, companyId))[phase];
      const texts = ({
        isActive,
        isRequired,
        items,
        questions,
      }: Omit<InspectionForm, 'phase'>) => ({
        isActive,
        isRequired,
        items: items.join(', '),
        questions: questions.join(', '),
      });
      const changes = changedValues(texts(before), texts(form));
      if (changes === null) {
        return;
      }
      const { id } = await tx.inspectionForm.upsert({
        where: { companyId_phase: { companyId, phase } },
        create: { companyId, phase, ...form },
        update: form,
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'inspection_form',
        entityId: id,
        ...changes,
      });
    });
  }

  /** The defects are repaired, or somebody decided that no repair is needed. */
  @Post(':id/resolve')
  @Requires('vehicles:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  resolve(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: resolveInspectionSchema }) { resolution }: ResolveInspectionInput,
  ): Promise<void> {
    const { companyId, actorName } = member;
    return member.run(async (tx) => {
      const exists = await tx.vehicleInspection.count({
        where: { id, companyId, ...FILTERS.DEFECTS },
      });
      if (exists === 0) {
        throw notFound();
      }
      // The condition makes sure that only one of two people saves the repair.
      const { count } = await tx.vehicleInspection.updateMany({
        where: { id, companyId, resolvedAt: null },
        data: { resolution, resolvedBy: actorName, resolvedAt: new Date() },
      });
      if (count === 0) {
        throw conflict('already_resolved', 'The defects are resolved already');
      }
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'vehicle_inspection',
        entityId: id,
        after: { resolution },
      });
    });
  }
}
