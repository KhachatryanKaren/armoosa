import {
  idSchema,
  inspectionQuerySchema,
  resolveInspectionSchema,
  type Inspection,
  type InspectionPage,
  type InspectionQuery,
  type ResolveInspectionInput,
} from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { conflict, notFound } from '../common/app-error.js';
import { isoOf, personName, vehicleName } from '../trips/trip-data.js';

const PAGE_SIZE = 50;
const INCLUDE = {
  vehicle: true,
  shift: { include: { driver: true, run: true } },
} as const satisfies Prisma.VehicleInspectionInclude;

/** Defects that nobody has repaired yet. */
export const OPEN_DEFECTS = { defects: { isEmpty: false }, resolvedAt: null } as const;

const FILTERS: Record<InspectionQuery['show'], Prisma.VehicleInspectionWhereInput> = {
  OPEN: OPEN_DEFECTS,
  DEFECTS: { defects: { isEmpty: false } },
  ALL: {},
};

const toInspection = (
  row: Prisma.VehicleInspectionGetPayload<{ include: typeof INCLUDE }>,
): Inspection => ({
  id: row.id,
  vehicleName: vehicleName(row.vehicle),
  driverName: personName(row.shift.driver),
  runName: row.shift.run.name,
  phase: row.phase as Inspection['phase'],
  defects: row.defects as Inspection['defects'],
  note: row.note,
  isSafe: row.isSafe,
  inspectedAt: row.inspectedAt.toISOString(),
  resolution: row.resolution,
  resolvedBy: row.resolvedBy,
  resolvedAt: isoOf(row.resolvedAt),
});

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
