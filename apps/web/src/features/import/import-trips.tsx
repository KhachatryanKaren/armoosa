'use client';

import { tripImportResultSchema, type TripImportResult } from '@armoosa/contracts';
import { FileUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input, Select } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useRecordOptions } from '@/features/records/queries';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import type { Table } from '@/lib/table/read-table';
import { useFieldErrorText } from '@/lib/use-error-text';
import { headOf, matchColumns, missingFields, type Matches } from './columns';
import {
  countAppointmentOnly,
  guessService,
  LISTED_TRIPS,
  toListedTrip,
  wordOf,
} from './listed-trips';
import { readMemory, saveMemory, withMemory } from './list-memory';
import { ChooseFile, ColumnList, MatchStep, ResultStep, textIn, UnclearNames } from './parts';
import { groupProblems } from './problems';
import { useImport, type Checked } from './use-import';
import { rowsOf, type ImportRow } from './values';

const DEFAULT_MINUTES = 60;

/** Adds the trips of a list that a broker, a clinic or another payer has sent. */
export function ImportTrips() {
  const t = useTranslations('import');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <FileUp aria-hidden className="size-4" />
        {t('open')}
      </Button>
      {open && <TripsSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function TripsSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations('import');
  const trips = useTranslations('trips');
  const [payer, setPayer] = useState({ id: '', name: '' });
  const [tables, setTables] = useState<readonly Table[] | null>(null);
  const hint = t('trips.payerHint');
  return (
    <Sheet title={t('title', { kind: trips('title') })} closeLabel={t('close')} onClose={onClose}>
      {tables === null ? (
        <ChooseFile
          name={trips('title')}
          text={t('trips.text')}
          shape={LISTED_TRIPS}
          disabled={payer.id === ''}
          onClose={onClose}
          onRead={setTables}
        >
          <Field id="listPayer" label={t('trips.payer')} required hint={hint}>
            <ReferencePicker
              {...fieldAria('listPayer', undefined, hint)}
              kind="payers"
              value={payer.id}
              savedName={payer.name}
              required
              onChange={(id, name) => setPayer({ id, name })}
            />
          </Field>
        </ChooseFile>
      ) : (
        <TripsTable
          payerId={payer.id}
          tables={tables}
          onClose={onClose}
          onOtherFile={() => setTables(null)}
        />
      )}
    </Sheet>
  );
}

interface TripsTableProps {
  readonly payerId: string;
  readonly tables: readonly Table[];
  readonly onClose: () => void;
  readonly onOtherFile: () => void;
}

function TripsTable({ payerId, tables, onClose, onOtherFile }: TripsTableProps) {
  const t = useTranslations('import');
  const text = useRecordText();
  const { path } = useCompany();
  const services = useRecordOptions('levelsOfService', '', true).data ?? [];
  const [memory] = useState(() => readMemory(payerId));

  const [sheet, setSheet] = useState(0);
  const table = tables[sheet] ?? { name: '', rows: [] };
  const head = headOf(table, LISTED_TRIPS, text.field);
  const [changed, setChanged] = useState<Matches | null>(null);
  const guessed = matchColumns(head, LISTED_TRIPS, text.field);
  const matches = changed ?? withMemory(guessed, head, memory);
  const rows = rowsOf(table, head, LISTED_TRIPS, matches, text.choice);

  /** What the person has chosen for a word of the file. */
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  const [minutes, setMinutes] = useState(String(memory.minutesBefore ?? DEFAULT_MINUTES));
  const words = [...new Set(rows.map(wordOf))].sort();
  const serviceOf = (word: string) => {
    const remembered = memory.services[word] ?? '';
    const isThere = services.some(({ id }) => id === remembered);
    return chosen[word] ?? (isThere ? remembered : guessService(word, services));
  };
  const byWord = Object.fromEntries(words.map((word) => [word, serviceOf(word)]));
  const appointmentOnly = countAppointmentOnly(rows);
  const minutesBefore = /^\d{1,3}$/.test(minutes) ? Number(minutes) : null;

  const missing = [
    ...missingFields(LISTED_TRIPS, matches).map(text.field),
    ...(words.some((word) => word !== '' && byWord[word] === '')
      ? [text.field('levelOfServiceId')]
      : []),
    ...(appointmentOnly > 0 && minutesBefore === null ? [t('trips.minutes')] : []),
  ];

  const toRow = (row: ImportRow) =>
    toListedTrip(row, { services: byWord, minutesBefore: minutesBefore ?? DEFAULT_MINUTES });
  const send = (list: readonly ImportRow[], save: boolean) =>
    api.submit(
      'POST',
      path('trips/import'),
      { payerId, rows: list.map(toRow), save },
      tripImportResultSchema,
    );
  const flow = useImport(rows, send, () =>
    saveMemory(payerId, {
      // A file without titles would leave the data of a passenger in this browser.
      columns: Object.keys(guessed).length < 3 ? {} : columnsByTitle(head.columns, matches),
      services: { ...memory.services, ...byWord },
      minutesBefore,
    }),
  );
  const { check, good, isSaved } = flow;

  if (check.data !== undefined) {
    const { rows: checked, result } = check.data;
    const isNews = (fields: Readonly<Record<string, string>>) =>
      Object.values(fields).some((code) => NEWS.has(code));
    const problems = result.problems.filter(({ fields }) => !isNews(fields));
    const groups = groupProblems(
      LISTED_TRIPS,
      { rows: checked, result: { problems } },
      (index, field) => textIn(table, matches, index, SHOWN_AS[field] ?? field),
    );
    const willCalls = good.filter((row) => toRow(row).willCall === true).length;
    return (
      <ResultStep
        flow={flow}
        shape={LISTED_TRIPS}
        groups={groups}
        leftOut={{ table, titles: head.firstRow - 1, checked: check.data }}
        onClose={onClose}
      >
        <ChangedTrips checked={check.data} toRow={toRow} isNews={isNews} />
        {!isSaved && (
          <>
            {willCalls > 0 && <p>{t('trips.willCalls', { count: willCalls })}</p>}
            <Passengers checked={check.data} />
            <UnclearNames rows={good} />
          </>
        )}
      </ResultStep>
    );
  }

  return (
    <MatchStep
      flow={flow}
      tables={tables}
      sheet={sheet}
      onSheet={(index) => {
        setSheet(index);
        setChanged(null);
        setChosen({});
      }}
      rows={rows}
      missing={missing}
      onOtherFile={onOtherFile}
    >
      {appointmentOnly > 0 && (
        <Field
          id="minutesBefore"
          label={t('trips.minutes')}
          hint={t('trips.minutesHint', { count: appointmentOnly })}
        >
          <Input
            id="minutesBefore"
            type="number"
            min={0}
            max={600}
            className="max-w-32"
            value={minutes}
            onChange={({ target }) => setMinutes(target.value)}
          />
        </Field>
      )}
      <ColumnList shape={LISTED_TRIPS} head={head} matches={matches} onChange={setChanged} />
      {rows.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="font-semibold">{t('trips.services')}</h3>
          <p className="text-muted">{t('trips.servicesText')}</p>
          <ul className="border-line divide-line divide-y rounded-lg border">
            {words.map((word) => (
              <li key={word} className="grid items-center gap-x-4 gap-y-2 p-3 sm:grid-cols-2">
                <label htmlFor={`service-${word}`} className="font-medium break-words">
                  {word === '' ? t('trips.noService') : textOfWord(rows, word)}
                </label>
                <Select
                  id={`service-${word}`}
                  value={byWord[word] ?? ''}
                  className={classes(byWord[word] === '' && 'text-muted')}
                  onChange={({ target }) => setChosen({ ...chosen, [word]: target.value })}
                >
                  <option value="">{t(word === '' ? 'trips.usualService' : 'trips.choose')}</option>
                  {services.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        </section>
      )}
    </MatchStep>
  );
}

/** The word as it is written in the file. */
const textOfWord = (rows: readonly ImportRow[], word: string) => {
  const text = rows.find((row) => wordOf(row) === word)?.values.levelOfServiceId;
  return typeof text === 'string' ? text : word;
};

/** The API names our field, and the file has the value in another column. */
const SHOWN_AS: Readonly<Record<string, string>> = { isCancelled: 'listStatus' };

/** The payer has changed a trip that is saved here already. */
const NEWS: ReadonlySet<string> = new Set(['changed_at_payer', 'cancelled_at_payer']);

const columnsByTitle = (
  columns: readonly { readonly index: number; readonly title: string }[],
  matches: Matches,
) => Object.fromEntries(columns.map(({ index, title }) => [title, matches[index] ?? '']));

const MAX_SHOWN = 50;
const nameOf = ({ values }: ImportRow) =>
  [values.firstName, values.middleName, values.lastName].filter(Boolean).join(' ');

interface ChangedTripsProps {
  readonly checked: Checked<TripImportResult>;
  readonly toRow: (row: ImportRow) => Record<string, unknown>;
  readonly isNews: (fields: Readonly<Record<string, string>>) => boolean;
}

/** A newer list of the same trips. The app changes nothing by itself: a driver can have the trip. */
function ChangedTrips({ checked: { rows, result }, toRow, isNews }: ChangedTripsProps) {
  const t = useTranslations('import');
  const text = useRecordText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const changes = result.problems.flatMap(({ row, fields }) => {
    const listed = rows[row];
    return listed !== undefined && isNews(fields) ? [{ listed, fields }] : [];
  });
  if (changes.length === 0) {
    return null;
  }
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('trips.changed', { count: changes.length })}</h3>
      <p className="text-muted">{t('trips.changedText')}</p>
      <ul className="border-line divide-line divide-y rounded-lg border">
        {changes.slice(0, MAX_SHOWN).map(({ listed, fields }) => {
          const values = toRow(listed);
          const day = String(values.serviceDate);
          const valueOf = (field: string) => {
            const value = values[field];
            return field === 'serviceDate'
              ? format.day(day)
              : typeof value !== 'string'
                ? t('trips.nothing')
                : field.endsWith('Time')
                  ? format.clockTime(value)
                  : value;
          };
          return (
            <li key={listed.index} className="p-3">
              <p className="font-medium break-words">
                {[nameOf(listed), /^\d{4}-/.test(day) && format.day(day), values.payerTripNumber]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {Object.entries(fields).map(([field, code]) => (
                <p key={field} className="break-words">
                  {code === 'cancelled_at_payer'
                    ? fieldError(code)
                    : t('fieldValue', { field: text.field(field), value: valueOf(field) })}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
      {changes.length > MAX_SHOWN && (
        <p className="text-muted">{t('trips.more', { count: changes.length - MAX_SHOWN })}</p>
      )}
    </section>
  );
}

/** Two people must never become one, so a person looks at every doubt. */
function Passengers({ checked: { rows, result } }: { checked: Checked<TripImportResult> }) {
  const t = useTranslations('import');
  const people = result.passengers.flatMap(({ row, savedAs }) => {
    const listed = rows[row];
    return listed === undefined ? [] : [{ id: listed.index, name: nameOf(listed), savedAs }];
  });
  const unsure = people.filter(({ savedAs }) => savedAs !== null);
  const added = people.filter(({ savedAs }) => savedAs === null);
  return (
    <>
      {unsure.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="font-semibold">{t('trips.unsure', { count: unsure.length })}</h3>
          <Notice tone="warning">{t('trips.unsureText')}</Notice>
          <ul className="border-line divide-line divide-y rounded-lg border">
            {unsure.slice(0, MAX_SHOWN).map(({ id, name, savedAs }) => (
              <li key={id} className="p-3 break-words">
                {t('trips.sameAs', { name, saved: savedAs ?? '' })}
              </li>
            ))}
          </ul>
          {unsure.length > MAX_SHOWN && (
            <p className="text-muted">{t('trips.more', { count: unsure.length - MAX_SHOWN })}</p>
          )}
        </section>
      )}
      {added.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">{t('trips.added', { count: added.length })}</h3>
          <p className="text-muted">{t('trips.addedText')}</p>
          <p className="break-words">
            {added
              .slice(0, MAX_SHOWN)
              .map(({ name }) => name)
              .join(', ')}
            {added.length > MAX_SHOWN && ` ${t('trips.more', { count: added.length - MAX_SHOWN })}`}
          </p>
        </section>
      )}
    </>
  );
}
