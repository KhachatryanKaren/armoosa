'use client';

import { MAX_IMPORT_ROWS } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Field, Select } from '@/components/field';
import { FileDrop } from '@/components/file-drop';
import { useRecordText } from '@/features/records/use-record-text';
import { useFormat } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { readTable, type Table } from '@/lib/table/read-table';
import { TableError } from '@/lib/table/table-error';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { createXlsx } from '@/lib/xlsx';
import { withMatch, type Matches, type TableHead } from './columns';
import { FULL_NAME, hasPersonName, isFullName, LAST_NAME_FIRST, NAME_PARTS } from './names';
import type { ProblemGroup } from './problems';
import type { ImportShape } from './shape';
import type { Checked, ImportFlow } from './use-import';
import type { ImportRow } from './values';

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

interface ChooseFileProps {
  /** What the file has, for example the members. Also the name of the empty file. */
  readonly name: string;
  readonly text: string;
  readonly shape: ImportShape;
  readonly disabled?: boolean;
  readonly onClose: () => void;
  readonly onRead: (tables: readonly Table[]) => void;
  /** Something to choose before the file. */
  readonly children?: ReactNode;
}

export function ChooseFile({
  name,
  text: about,
  shape,
  disabled = false,
  onClose,
  onRead,
  children,
}: ChooseFileProps) {
  const t = useTranslations('import');
  const errorText = useErrorText();
  const text = useRecordText();
  const format = useFormat();
  const read = useMutation({ mutationFn: readTable, onSuccess: onRead });
  const template = useMutation({
    mutationFn: async () => {
      const columns = shape.fields.map((spec) => ({
        title: text.field(spec.name),
        type: 'text' as const,
      }));
      const currency = format.currencySign();
      saveFile(await createXlsx({ name, currency, columns, rows: [] }), `${name}.xlsx`);
    },
  });

  return (
    <Step buttons={<Button onClick={onClose}>{t('close')}</Button>}>
      <p>{about}</p>
      {read.isError && (
        <Notice tone="danger">
          {read.error instanceof TableError
            ? t(`fileProblems.${read.error.code}`)
            : errorText(read.error)}
        </Notice>
      )}
      {children}
      <FileDrop
        icon={FileSpreadsheet}
        label={read.isPending ? t('reading') : t('choose')}
        hint={t('limits', { rows: MAX_IMPORT_ROWS })}
        accept=".xlsx,.xlsm,.csv,.txt"
        disabled={disabled || read.isPending}
        onFile={read.mutate}
      />
      <section className="flex flex-col items-start gap-2">
        <h3 className="font-semibold">{t('templateTitle')}</h3>
        <p className="text-muted">
          {t('templateText', { fields: shape.needed.map(text.field).join(', ') })}
        </p>
        <Button busy={template.isPending} onClick={() => template.mutate()}>
          {t('template')}
        </Button>
      </section>
    </Step>
  );
}

interface SheetChoiceProps {
  readonly tables: readonly Table[];
  readonly value: number;
  readonly onChange: (sheet: number) => void;
}

/** Only for a file with several sheets. */
function SheetChoice({ tables, value, onChange }: SheetChoiceProps) {
  const t = useTranslations('import');
  return (
    <>
      {tables.length > 1 && (
        <Field id="sheet" label={t('sheet')} className="max-w-xs">
          <Select
            id="sheet"
            value={value}
            onChange={({ target }) => onChange(Number(target.value))}
          >
            {tables.map(({ name }, index) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </>
  );
}

interface ColumnListProps {
  readonly shape: ImportShape;
  readonly head: TableHead;
  readonly matches: Matches;
  readonly onChange: (matches: Matches) => void;
}

/** What every column of the file means. */
export function ColumnList({ shape, head, matches, onChange }: ColumnListProps) {
  const t = useTranslations('import');
  const text = useRecordText();
  return (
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
            onChange={({ target }) => onChange(withMatch(matches, index, target.value))}
          >
            <option value="">{t('leaveOut')}</option>
            {hasPersonName(shape) &&
              [FULL_NAME, LAST_NAME_FIRST].map((name) => (
                <option key={name} value={name}>
                  {text.field(name)}
                </option>
              ))}
            {shape.fields.map(({ name }) => (
              <option key={name} value={name}>
                {text.field(name)}
              </option>
            ))}
          </Select>
        </li>
      ))}
    </ul>
  );
}

interface MatchStepProps {
  readonly flow: Pick<ImportFlow, 'check'>;
  readonly tables: readonly Table[];
  readonly sheet: number;
  readonly onSheet: (sheet: number) => void;
  readonly rows: readonly ImportRow[];
  /** Names of what the person still has to choose. */
  readonly missing: readonly string[];
  readonly onOtherFile: () => void;
  readonly children: ReactNode;
}

/** The person says what the file means. The check is possible when nothing is missing. */
export function MatchStep({
  flow: { check },
  tables,
  sheet,
  onSheet,
  rows,
  missing,
  onOtherFile,
  children,
}: MatchStepProps) {
  const t = useTranslations('import');
  const errorText = useErrorText();
  const isTooLong = rows.length > MAX_IMPORT_ROWS;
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
            disabled={missing.length > 0 || rows.length === 0 || isTooLong}
            onClick={() => check.mutate()}
          >
            {t('check')}
          </Button>
        </>
      }
    >
      {check.isError && <Notice tone="danger">{errorText(check.error)}</Notice>}
      <SheetChoice tables={tables} value={sheet} onChange={onSheet} />
      <p>{t('matchText', { count: rows.length })}</p>
      {isTooLong && <Notice tone="danger">{t('tooManyRows', { rows: MAX_IMPORT_ROWS })}</Notice>}
      {missing.length > 0 && (
        <Notice tone="warning">{t('missing', { fields: missing.join(', ') })}</Notice>
      )}
      {children}
    </Step>
  );
}

interface ResultStepProps {
  readonly flow: ImportFlow;
  readonly shape: ImportShape;
  readonly groups: readonly ProblemGroup[];
  readonly leftOut: ProblemsProps['leftOut'];
  readonly onClose: () => void;
  /** What else a person should look at before saving. */
  readonly children?: ReactNode;
}

/** What the check found. The good rows can be saved from here. */
export function ResultStep({ flow, shape, groups, leftOut, onClose, children }: ResultStepProps) {
  const t = useTranslations('import');
  const errorText = useErrorText();
  const { check, save, good, isSaved } = flow;
  const bad = leftOut.checked.result.problems.length;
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
        <Notice tone="good">{t('saved', { count: save.data?.saved ?? 0 })}</Notice>
      ) : (
        <Notice tone={bad === 0 ? 'good' : 'warning'}>
          {t('checked', { good: good.length, bad })}
        </Notice>
      )}
      {children}
      {groups.length > 0 && (
        <Problems
          shape={shape}
          groups={groups}
          isSaved={isSaved}
          hasGoodRows={good.length > 0}
          leftOut={leftOut}
        />
      )}
    </Step>
  );
}

/** The text of the file for a field with a problem. */
export function textIn(table: Table, matches: Matches, index: number, field: string): string {
  const column = Object.keys(matches).find((key) => {
    const match = matches[Number(key)];
    return match === field || (NAME_PARTS.includes(field) && isFullName(match));
  });
  return table.rows[index]?.[Number(column)] ?? '';
}

const MAX_NAMES = 20;

/** `Mary Ann Stone` can be divided in two ways, so the person sees how it will be saved. */
export function UnclearNames({ rows }: { rows: readonly ImportRow[] }) {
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
  readonly shape: ImportShape;
  readonly groups: readonly ProblemGroup[];
  readonly isSaved: boolean;
  readonly hasGoodRows: boolean;
  readonly leftOut: { readonly table: Table; readonly titles: number; readonly checked: Checked };
}

function Problems({ shape, groups, isSaved, hasGoodRows, leftOut }: ProblemsProps) {
  const t = useTranslations('import');
  const text = useRecordText();
  const fieldError = useFieldErrorText();
  const format = useFormat();

  const sentence = ({ field, code }: ProblemGroup) => {
    const options = shape.options[field];
    if (
      code === 'invalid_format' &&
      shape.fields.some((spec) => spec.name === field && spec.type === 'date')
    ) {
      return t('notADay');
    }
    return code === 'invalid_value' && options !== undefined
      ? t('options', {
          options: options.map(text.choice).join(', '),
        })
      : fieldError(code);
  };

  const download = useMutation({
    mutationFn: async () => {
      const { table, titles, checked } = leftOut;
      const rows = checked.result.problems.flatMap(({ row }) => {
        const index = checked.rows[row]?.index;
        const reasons = groups
          .filter((group) => index !== undefined && group.rows.includes(index + 1))
          .map((group) => `${text.field(group.field)}: ${sentence(group) ?? ''}`);
        return index === undefined || reasons.length === 0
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
