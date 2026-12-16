'use client';

import {
  importResultSchema,
  MAX_IMPORT_ROWS,
  recordDefinition,
  type ImportKind,
  type ImportResult,
} from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet, FileUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Field, Select } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { fieldsOf } from '@/features/records/forms';
import { useRefresh } from '@/features/records/queries';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { readTable, type Table } from '@/lib/table/read-table';
import { TableError } from '@/lib/table/table-error';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { createXlsx } from '@/lib/xlsx';
import { headOf, isNeeded, matchColumns, missingFields, withMatch, type Matches } from './columns';
import { FULL_NAME, hasPersonName, isFullName, LAST_NAME_FIRST, NAME_PARTS } from './names';
import { groupProblems, type ProblemGroup } from './problems';
import { rowsOf, type ImportRow } from './values';

/** Button of a list that adds many records from a file. */
export function ImportRecords({ kind }: { kind: ImportKind }) {
  const t = useTranslations('import');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <FileUp aria-hidden className="size-4" />
        {t('open')}
      </Button>
      {open && <ImportSheet kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}

interface StepProps {
  readonly kind: ImportKind;
  readonly onClose: () => void;
}

function ImportSheet({ kind, onClose }: StepProps) {
  const t = useTranslations('import');
  const kinds = useTranslations('recordKinds');
  const [tables, setTables] = useState<readonly Table[] | null>(null);
  return (
    <Sheet
      title={t('title', { kind: kinds(`${kind}.title`) })}
      closeLabel={t('close')}
      onClose={onClose}
    >
      {tables === null ? (
        <ChooseFile kind={kind} onClose={onClose} onRead={setTables} />
      ) : (
        <ImportTable
          kind={kind}
          tables={tables}
          onClose={onClose}
          onOtherFile={() => setTables(null)}
        />
      )}
    </Sheet>
  );
}

function Step({ children, buttons }: { children: ReactNode; buttons: ReactNode }) {
  return (
    <>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">{children}</div>
      <footer className="border-line flex flex-wrap justify-end gap-2 border-t px-5 py-3.5">
        {buttons}
      </footer>
    </>
  );
}

interface ChooseFileProps extends StepProps {
  readonly onRead: (tables: readonly Table[]) => void;
}

function ChooseFile({ kind, onClose, onRead }: ChooseFileProps) {
  const t = useTranslations('import');
  const kinds = useTranslations('recordKinds');
  const errorText = useErrorText();
  const text = useRecordText();
  const format = useFormat();
  const [isOver, setIsOver] = useState(false);
  const read = useMutation({ mutationFn: readTable, onSuccess: onRead });
  const template = useMutation({
    mutationFn: async () => {
      const name = kinds(`${kind}.title`);
      const columns = fieldsOf(kind).map((spec) => ({
        title: text.field(spec.name),
        type: 'text' as const,
      }));
      const currency = format.currencySign();
      saveFile(await createXlsx({ name, currency, columns, rows: [] }), `${name}.xlsx`);
    },
  });
  const needed = fieldsOf(kind).filter((spec) => isNeeded(kind, spec));

  return (
    <Step buttons={<Button onClick={onClose}>{t('close')}</Button>}>
      <p>{t('text')}</p>
      {read.isError && (
        <Notice tone="danger">
          {read.error instanceof TableError
            ? t(`fileProblems.${read.error.code}`)
            : errorText(read.error)}
        </Notice>
      )}
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsOver(false);
          const file = event.dataTransfer.files[0];
          if (file !== undefined) {
            read.mutate(file);
          }
        }}
        className={classes(
          'focus-within:outline-accent flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center focus-within:outline-2 focus-within:outline-offset-2',
          isOver ? 'border-accent bg-accent-soft' : 'border-line hover:bg-canvas',
        )}
      >
        <FileSpreadsheet aria-hidden className="text-accent size-8" />
        <span className="font-medium">{read.isPending ? t('reading') : t('choose')}</span>
        <span className="text-muted text-xs">{t('limits', { rows: MAX_IMPORT_ROWS })}</span>
        <input
          type="file"
          accept=".xlsx,.xlsm,.csv,.txt"
          className="sr-only"
          disabled={read.isPending}
          onChange={({ target }) => {
            const file = target.files?.[0];
            // The same file can be chosen again after it was corrected.
            target.value = '';
            if (file !== undefined) {
              read.mutate(file);
            }
          }}
        />
      </label>
      <section className="flex flex-col items-start gap-2">
        <h3 className="font-semibold">{t('templateTitle')}</h3>
        <p className="text-muted">
          {t('templateText', { fields: needed.map(({ name }) => text.field(name)).join(', ') })}
        </p>
        <Button busy={template.isPending} onClick={() => template.mutate()}>
          {t('template')}
        </Button>
      </section>
    </Step>
  );
}

interface ImportTableProps extends StepProps {
  readonly tables: readonly Table[];
  readonly onOtherFile: () => void;
}

interface Checked {
  readonly rows: readonly ImportRow[];
  readonly result: ImportResult;
}

function ImportTable({ kind, tables, onClose, onOtherFile }: ImportTableProps) {
  const t = useTranslations('import');
  const text = useRecordText();
  const errorText = useErrorText();
  const { path } = useCompany();
  const refresh = useRefresh();

  const [sheet, setSheet] = useState(0);
  const table = tables[sheet] ?? { name: '', rows: [] };
  const head = headOf(table, kind, text.field);
  /** What the person has changed. Until then the first guess counts. */
  const [changed, setChanged] = useState<Matches | null>(null);
  const matches = changed ?? matchColumns(head, kind, text.field);
  const rows = rowsOf(table, head, kind, matches, text.choice);
  const missing = missingFields(kind, matches);

  const url = path(`records/${kind}/import`);
  const send = (chosen: readonly ImportRow[], save: boolean) =>
    api.submit('POST', url, { rows: chosen.map(({ values }) => values), save }, importResultSchema);
  const check = useMutation({
    mutationFn: async (): Promise<Checked> => ({ rows, result: await send(rows, false) }),
  });
  const good = goodRows(check.data);
  const save = useMutation({
    mutationFn: () => send(good, true),
    onSuccess: async (result) => {
      await refresh();
      if (result.saved === 0) {
        // Something has changed since the check, so the person sees the new problems first.
        check.mutate();
      }
    },
  });

  const isSaved = save.data !== undefined && save.data.saved > 0;
  if (check.data !== undefined) {
    const { problems } = check.data.result;
    const groups = groupProblems(kind, check.data, (index, field) => {
      const column = Object.keys(matches).find((key) => {
        const match = matches[Number(key)];
        return match === field || (NAME_PARTS.includes(field) && isFullName(match));
      });
      return table.rows[index]?.[Number(column)] ?? '';
    });
    return (
      <Step
        buttons={
          isSaved ? (
            <Button variant="primary" onClick={onClose}>
              {t('close')}
            </Button>
          ) : (
            <>
              <Button
                disabled={save.isPending}
                onClick={() => {
                  check.reset();
                  save.reset();
                }}
              >
                {t('back')}
              </Button>
              <Button
                variant="primary"
                busy={save.isPending || check.isPending}
                disabled={good.length === 0}
                onClick={() => save.mutate()}
              >
                {t('save', { count: good.length })}
              </Button>
            </>
          )
        }
      >
        {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
        {isSaved ? (
          <Notice tone="good">{t('saved', { count: save.data.saved })}</Notice>
        ) : (
          <Notice tone={problems.length === 0 ? 'good' : 'warning'}>
            {t('checked', { good: good.length, bad: problems.length })}
          </Notice>
        )}
        {!isSaved && <UnclearNames rows={good} />}
        {groups.length > 0 && (
          <Problems
            kind={kind}
            groups={groups}
            isSaved={isSaved}
            hasGoodRows={good.length > 0}
            leftOut={{ table, titles: head.firstRow - 1, checked: check.data }}
          />
        )}
      </Step>
    );
  }

  return (
    <Step
      buttons={
        <>
          <Button disabled={check.isPending} onClick={onOtherFile}>
            {t('otherFile')}
          </Button>
          <Button
            variant="primary"
            busy={check.isPending}
            disabled={missing.length > 0 || rows.length === 0 || rows.length > MAX_IMPORT_ROWS}
            onClick={() => check.mutate()}
          >
            {t('check')}
          </Button>
        </>
      }
    >
      {check.isError && <Notice tone="danger">{errorText(check.error)}</Notice>}
      {tables.length > 1 && (
        <Field id="sheet" label={t('sheet')} className="max-w-xs">
          <Select
            id="sheet"
            value={sheet}
            onChange={({ target }) => {
              setSheet(Number(target.value));
              setChanged(null);
            }}
          >
            {tables.map(({ name }, index) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <p>{t('matchText', { count: rows.length })}</p>
      {rows.length > MAX_IMPORT_ROWS && (
        <Notice tone="danger">{t('tooManyRows', { rows: MAX_IMPORT_ROWS })}</Notice>
      )}
      {missing.length > 0 && (
        <Notice tone="warning">
          {t('missing', { fields: missing.map((name) => text.field(name)).join(', ') })}
        </Notice>
      )}
      <ul className="border-line divide-line divide-y rounded-lg border">
        {head.columns.map(({ index, title, sample }) => (
          <li key={index} className="grid items-center gap-x-4 gap-y-2 p-3 sm:grid-cols-2">
            <label htmlFor={`column-${index}`} className="min-w-0">
              <span className="block truncate font-medium">{title || t('noTitle')}</span>
              <span className="text-muted block truncate text-xs">
                {sample === '' ? t('noValues') : t('sample', { value: sample })}
              </span>
            </label>
            <Select
              id={`column-${index}`}
              value={matches[index] ?? ''}
              className={classes(matches[index] === undefined && 'text-muted')}
              onChange={({ target }) => setChanged(withMatch(matches, index, target.value))}
            >
              <option value="">{t('leaveOut')}</option>
              {hasPersonName(kind) &&
                [FULL_NAME, LAST_NAME_FIRST].map((name) => (
                  <option key={name} value={name}>
                    {text.field(name)}
                  </option>
                ))}
              {fieldsOf(kind).map(({ name }) => (
                <option key={name} value={name}>
                  {text.field(name)}
                </option>
              ))}
            </Select>
          </li>
        ))}
      </ul>
    </Step>
  );
}

function goodRows(checked: Checked | undefined): readonly ImportRow[] {
  const bad = new Set(checked?.result.problems.map(({ row }) => row));
  return checked?.rows.filter((_, row) => !bad.has(row)) ?? [];
}

const MAX_NAMES = 20;

/** `Mary Ann Stone` can be divided in two ways, so the person sees how it will be saved. */
function UnclearNames({ rows }: { rows: readonly ImportRow[] }) {
  const t = useTranslations('import');
  const text = useRecordText();
  const unclear = rows.flatMap(({ index, name }) =>
    name === undefined || name.isClear ? [] : [{ index, name }],
  );
  if (unclear.length === 0) {
    return null;
  }
  const parts = ['firstName', 'middleName', 'lastName'] as const;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('names', { count: unclear.length })}</h3>
      <p className="text-muted">{t('namesText')}</p>
      <ul className="border-line divide-line divide-y rounded-lg border">
        {unclear.slice(0, MAX_NAMES).map(({ index, name }) => (
          <li key={index} className="p-3">
            <p className="font-medium break-words">{name.text}</p>
            <p className="break-words">
              {parts
                .filter((part) => name[part] !== '')
                .map((part) => t('fieldValue', { field: text.field(part), value: name[part] }))
                .join(' · ')}
            </p>
          </li>
        ))}
      </ul>
      {unclear.length > MAX_NAMES && (
        <p className="text-muted">{t('moreNames', { count: unclear.length - MAX_NAMES })}</p>
      )}
    </section>
  );
}

const MAX_GROUPS = 50;
const MAX_NUMBERS = 8;

interface ProblemsProps {
  readonly kind: ImportKind;
  readonly groups: readonly ProblemGroup[];
  readonly isSaved: boolean;
  readonly hasGoodRows: boolean;
  readonly leftOut: { readonly table: Table; readonly titles: number; readonly checked: Checked };
}

function Problems({ kind, groups, isSaved, hasGoodRows, leftOut }: ProblemsProps) {
  const t = useTranslations('import');
  const text = useRecordText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { shape } = recordDefinition(kind).input;

  const sentence = ({ field, code }: ProblemGroup) => {
    const schema = shape[field];
    if (
      code === 'invalid_format' &&
      fieldsOf(kind).some((spec) => spec.name === field && spec.type === 'date')
    ) {
      return t('notADay');
    }
    return code === 'invalid_value' && schema instanceof z.ZodEnum
      ? t('options', {
          options: schema.options.map((option) => text.choice(String(option))).join(', '),
        })
      : fieldError(code);
  };

  const download = useMutation({
    mutationFn: async () => {
      const { table, titles, checked } = leftOut;
      const rows = checked.result.problems.flatMap(({ row, fields }) => {
        const index = checked.rows[row]?.index;
        const reasons = groups
          .filter((group) => index !== undefined && group.rows.includes(index + 1))
          .map((group) => `${text.field(group.field)}: ${sentence(group) ?? ''}`);
        return index === undefined || Object.keys(fields).length === 0
          ? []
          : [{ cells: table.rows[index] ?? [], reasons: reasons.join(' ') }];
      });
      const width = Math.max(
        table.rows[titles]?.length ?? 0,
        ...rows.map(({ cells }) => cells.length),
      );
      const name = t('leftOutName');
      const file = await createXlsx({
        name,
        currency: format.currencySign(),
        columns: [
          ...Array.from({ length: width }, (_, index) => ({
            title: table.rows[titles]?.[index] ?? '',
            type: 'text' as const,
          })),
          { title: t('problem'), type: 'text' },
        ],
        rows: rows.map(({ cells, reasons }) => [
          ...Array.from({ length: width }, (_, index) => cells[index] || null),
          reasons,
        ]),
      });
      saveFile(file, `${name}.xlsx`);
    },
  });

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t(isSaved ? 'leftOut' : 'problems')}</h3>
        <Button busy={download.isPending} onClick={() => download.mutate()}>
          {t('download')}
        </Button>
      </div>
      <p className="text-muted">{t(!isSaved && hasGoodRows ? 'problemsText' : 'leftOutText')}</p>
      <ul className="border-line divide-line divide-y rounded-lg border">
        {groups.slice(0, MAX_GROUPS).map((group) => (
          <li key={`${group.field} ${group.code} ${group.value}`} className="p-3">
            <p className="font-medium break-words">
              {group.value === ''
                ? text.field(group.field)
                : t('fieldValue', { field: text.field(group.field), value: group.value })}
            </p>
            <p>{sentence(group)}</p>
            <p className="text-muted text-xs">
              {t('rows', {
                count: group.rows.length,
                numbers: group.rows.slice(0, MAX_NUMBERS).join(', '),
                more: Math.max(0, group.rows.length - MAX_NUMBERS),
              })}
            </p>
          </li>
        ))}
      </ul>
      {groups.length > MAX_GROUPS && (
        <p className="text-muted">{t('moreProblems', { count: groups.length - MAX_GROUPS })}</p>
      )}
    </section>
  );
}
