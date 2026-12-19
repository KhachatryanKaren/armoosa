import type { Report } from '@armoosa/contracts';
import { dayOf, rowLimit, toReport, type Column, type ReportContext } from './table.js';

export async function vehiclesReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, query } = context;
  const where = {
    companyId,
    ...(query.status !== undefined && { status: query.status }),
  };
  const rows = await tx.vehicle.findMany({
    where,
    include: { group: { select: { name: true } }, garage: { select: { name: true } } },
    orderBy: [{ fleetNumber: 'asc' }, { id: 'asc' }],
    take: rowLimit(context),
  });
  const columns: Column<(typeof rows)[number]>[] = [
    { name: 'fleetNumber', type: 'text', value: (row) => row.fleetNumber },
    { name: 'plate', type: 'text', value: (row) => row.plate },
    { name: 'make', type: 'text', value: (row) => row.make },
    { name: 'model', type: 'text', value: (row) => row.model },
    { name: 'year', type: 'plainNumber', value: (row) => row.year },
    { name: 'vin', type: 'text', value: (row) => row.vin },
    { name: 'group', type: 'text', value: (row) => row.group?.name ?? null },
    { name: 'garage', type: 'text', value: (row) => row.garage?.name ?? null },
    { name: 'ambulatorySeats', type: 'number', value: (row) => row.ambulatorySeats },
    { name: 'wheelchairPositions', type: 'number', value: (row) => row.wheelchairPositions },
    { name: 'stretcherPositions', type: 'number', value: (row) => row.stretcherPositions },
    { name: 'hasLift', type: 'yesNo', value: (row) => row.hasLift },
    { name: 'fuelType', type: 'choice', value: (row) => row.fuelType },
    { name: 'odometer', type: 'number', value: (row) => row.odometer },
    { name: 'insuranceExpiresOn', type: 'day', value: (row) => dayOf(row.insuranceExpiresOn) },
    {
      name: 'registrationExpiresOn',
      type: 'day',
      value: (row) => dayOf(row.registrationExpiresOn),
    },
    { name: 'inspectionDueOn', type: 'day', value: (row) => dayOf(row.inspectionDueOn) },
    { name: 'status', type: 'choice', value: (row) => row.status },
  ];
  return toReport(context, columns, rows, {
    count: await tx.vehicle.count({ where }),
  });
}

/** Contact and coverage. Medical notes and private comments never leave the system this way. */
export async function membersReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, query } = context;
  const { payerId, levelOfServiceId, status } = query;
  const where = {
    companyId,
    ...(payerId !== undefined && { payerId }),
    ...(levelOfServiceId !== undefined && { levelOfServiceId }),
    ...(status !== undefined && { status: status }),
  };
  const rows = await tx.member.findMany({
    where,
    omit: { medicalNotes: true, privateComment: true },
    include: { levelOfService: { select: { name: true } }, payer: { select: { name: true } } },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    take: rowLimit(context),
  });
  const columns: Column<(typeof rows)[number]>[] = [
    { name: 'lastName', type: 'text', value: (row) => row.lastName },
    { name: 'firstName', type: 'text', value: (row) => row.firstName },
    { name: 'memberNumber', type: 'text', value: (row) => row.memberNumber },
    { name: 'birthDate', type: 'day', value: (row) => dayOf(row.birthDate) },
    { name: 'phone', type: 'text', value: (row) => row.phone },
    { name: 'mobile', type: 'text', value: (row) => row.mobile },
    {
      name: 'street',
      type: 'text',
      value: (row) => [row.street, row.unit].filter(Boolean).join(', ') || null,
    },
    { name: 'city', type: 'text', value: (row) => row.city },
    { name: 'state', type: 'text', value: (row) => row.state },
    { name: 'zip', type: 'text', value: (row) => row.zip },
    { name: 'levelOfService', type: 'text', value: (row) => row.levelOfService?.name ?? null },
    { name: 'payer', type: 'text', value: (row) => row.payer?.name ?? null },
    { name: 'policyNumber', type: 'text', value: (row) => row.policyNumber },
    { name: 'status', type: 'choice', value: (row) => row.status },
  ];
  return toReport(context, columns, rows, {
    count: await tx.member.count({ where }),
  });
}
