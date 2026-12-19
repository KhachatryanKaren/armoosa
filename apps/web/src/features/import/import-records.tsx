'use client';

import { importResultSchema, type ImportKind } from '@armoosa/contracts';
import { FileUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import type { Table } from '@/lib/table/read-table';
import { headOf, matchColumns, missingFields, type Matches } from './columns';
import { ChooseFile, ColumnList, MatchStep, ResultStep, textIn, UnclearNames } from './parts';
import { groupProblems } from './problems';
import { shapeOf } from './shape';
import { useImport } from './use-import';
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
        <ChooseFile
          name={kinds(`${kind}.title`)}
          text={t('text')}
          shape={shapeOf(kind)}
          onClose={onClose}
          onRead={setTables}
        />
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

interface ImportTableProps extends StepProps {
  readonly tables: readonly Table[];
  readonly onOtherFile: () => void;
}

function ImportTable({ kind, tables, onClose, onOtherFile }: ImportTableProps) {
  const text = useRecordText();
  const { path } = useCompany();

  const [sheet, setSheet] = useState(0);
  const table = tables[sheet] ?? { name: '', rows: [] };
  const shape = shapeOf(kind);
  const head = headOf(table, shape, text.field);
  /** What the person has changed. Until then the first guess counts. */
  const [changed, setChanged] = useState<Matches | null>(null);
  const matches = changed ?? matchColumns(head, shape, text.field);
  const rows = rowsOf(table, head, shape, matches, text.choice);
  const missing = missingFields(shape, matches);

  const url = path(`records/${kind}/import`);
  const send = (chosen: readonly ImportRow[], save: boolean) =>
    api.submit('POST', url, { rows: chosen.map(({ values }) => values), save }, importResultSchema);
  const flow = useImport(rows, send);
  const { check, good, isSaved } = flow;
  if (check.data !== undefined) {
    const groups = groupProblems(shape, check.data, (index, field) =>
      textIn(table, matches, index, field),
    );
    return (
      <ResultStep
        flow={flow}
        shape={shape}
        groups={groups}
        leftOut={{ table, titles: head.firstRow - 1, checked: check.data }}
        onClose={onClose}
      >
        {!isSaved && <UnclearNames rows={good} />}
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
      }}
      rows={rows}
      missing={missing.map(text.field)}
      onOtherFile={onOtherFile}
    >
      <ColumnList shape={shape} head={head} matches={matches} onChange={setChanged} />
    </MatchStep>
  );
}
