'use client';

import { permissionsToChoose, REPORT_STATUSES, type RecordKind } from '@armoosa/contracts';
import { REPORTS, type ReportFilter, type ReportName } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Select } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useRunNames } from './queries';

/** An empty text is the same as no filter. */
export type ReportFilterValues = Readonly<Partial<Record<ReportFilter, string>>>;

/** The chosen filters that this report has. A status of another report does not count here. */
export function usedFilters(name: ReportName, values: ReportFilterValues): ReportFilterValues {
  const filters: readonly ReportFilter[] = REPORTS[name].filters;
  const statuses = REPORT_STATUSES[name] ?? [];
  return Object.fromEntries(
    filters.flatMap((filter) => {
      const value = values[filter] ?? '';
      const isUsed = value !== '' && (filter !== 'status' || statuses.includes(value));
      return isUsed ? [[filter, value]] : [];
    }),
  );
}

/** Filters that choose one record, with the column that gives them a name. */
const REFERENCES = {
  driverId: { kind: 'drivers', label: 'driver' },
  vehicleId: { kind: 'vehicles', label: 'vehicle' },
  payerId: { kind: 'payers', label: 'payer' },
  levelOfServiceId: { kind: 'levelsOfService', label: 'levelOfService' },
} as const satisfies Partial<Record<ReportFilter, { kind: RecordKind; label: string }>>;

interface ReportFiltersProps {
  readonly names: readonly ReportFilter[];
  readonly statuses: readonly { readonly value: string; readonly label: string }[];
  /** Runs are offered only when they are in this period. */
  readonly range: { readonly from: string; readonly to: string } | undefined;
  readonly value: ReportFilterValues;
  readonly onChange: (change: ReportFilterValues) => void;
}

export function ReportFilters({ names, statuses, range, value, onChange }: ReportFiltersProps) {
  const t = useTranslations('reports.columns');
  const { can } = useCompany();
  const hasRuns = names.includes('run') && can('runs:view');
  const runs = useRunNames(hasRuns ? range : undefined).data ?? [];
  const run = value.run ?? '';

  return names.map((name) => {
    if (name === 'run') {
      return (
        hasRuns && (
          <Select
            key={name}
            aria-label={t('run')}
            className="max-w-40"
            value={run}
            onChange={(event) => onChange({ run: event.target.value })}
          >
            <option value="">{t('run')}</option>
            {/* A chosen run stays visible when the new period does not have it. */}
            {[...new Set([...(run === '' ? [] : [run]), ...runs])].map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        )
      );
    }
    if (name === 'status') {
      return (
        <Select
          key={name}
          aria-label={t('status')}
          className="max-w-40"
          value={value.status ?? ''}
          onChange={(event) => onChange({ status: event.target.value })}
        >
          <option value="">{t('status')}</option>
          {statuses.map((status) => (
            <option key={status.value} value={status.value}>
              {status.label}
            </option>
          ))}
        </Select>
      );
    }
    const { kind, label } = REFERENCES[name];
    return (
      permissionsToChoose(kind).some(can) && (
        <div key={name} className="w-40">
          <ReferencePicker
            id={`filter-${name}`}
            kind={kind}
            filterName={t(label)}
            value={value[name] ?? ''}
            savedName=""
            required={false}
            onChange={(id) => onChange({ [name]: id })}
          />
        </div>
      )
    );
  });
}
