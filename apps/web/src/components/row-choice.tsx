'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from './button';
import { Notice } from './feedback';

interface Row {
  readonly id: string;
}

export interface RowChoice<T extends Row> {
  readonly rows: readonly T[];
  /** Only rows on the screen, so nobody changes something that they do not see. */
  readonly chosen: readonly T[];
  readonly mark: (ids: readonly string[], isOn: boolean) => void;
  readonly clear: () => void;
  /** Says what was done with the chosen rows, until others are chosen. */
  readonly finish: (result: string) => void;
  readonly result: string | null;
}

/** Rows of a table that are chosen with their checkboxes, to change them together. */
export function useRowChoice<T extends Row>(rows: readonly T[]): RowChoice<T> {
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [result, setResult] = useState<string | null>(null);
  const end = (text: string | null) => {
    setMarked(new Set());
    setResult(text);
  };
  return {
    rows,
    chosen: rows.filter(({ id }) => marked.has(id)),
    mark: (ids, isOn) => {
      setResult(null);
      // A row that has left the list is forgotten, and does not come back chosen.
      setMarked((before) => {
        const kept = rows.map(({ id }) => id).filter((id) => before.has(id) && !ids.includes(id));
        return new Set(isOn ? [...kept, ...ids] : kept);
      });
    },
    clear: () => end(null),
    finish: end,
    result,
  };
}

const BOX = 'relative z-1 -m-3 flex cursor-pointer p-3';

/** The first cell of the heading. It chooses the whole page. */
export function ChoiceHead<T extends Row>({ choice }: { choice: RowChoice<T> }) {
  const t = useTranslations('records.choice');
  const { rows, chosen, mark } = choice;
  const isAll = chosen.length === rows.length && rows.length > 0;
  return (
    <th scope="col" className="choice-cell">
      <label className={BOX}>
        <input
          type="checkbox"
          aria-label={t('all')}
          className="accent-accent size-4 max-md:mt-1"
          ref={(box) => {
            if (box !== null) {
              box.indeterminate = chosen.length > 0 && !isAll;
            }
          }}
          disabled={rows.length === 0}
          checked={isAll}
          onChange={() =>
            mark(
              rows.map(({ id }) => id),
              !isAll,
            )
          }
        />
      </label>
    </th>
  );
}

interface ChoiceCellProps<T extends Row> {
  readonly choice: RowChoice<T>;
  /** One row, or the rows that stand together in this line. Without any there is no box. */
  readonly ids: readonly string[];
  readonly name: string;
}

/** The first cell of a row. */
export function ChoiceCell<T extends Row>({ choice, ids, name }: ChoiceCellProps<T>) {
  const t = useTranslations('records.choice');
  const count = choice.chosen.filter(({ id }) => ids.includes(id)).length;
  const isAll = count === ids.length;
  if (ids.length === 0) {
    return <td className="choice-cell" />;
  }
  return (
    <td className="choice-cell">
      <label className={BOX}>
        <input
          type="checkbox"
          aria-label={t('row', { name })}
          className="accent-accent size-4 max-md:mt-1"
          ref={(box) => {
            if (box !== null) {
              box.indeterminate = count > 0 && !isAll;
            }
          }}
          checked={isAll}
          onChange={() => choice.mark(ids, !isAll)}
        />
      </label>
    </td>
  );
}

interface ChoiceBarProps<T extends Row> {
  readonly choice: RowChoice<T>;
  /** Buttons for the chosen rows. */
  readonly children: ReactNode;
}

/** Stays at the lower edge of the screen while rows are chosen, however long the table is. */
export function ChoiceBar<T extends Row>({ choice, children }: ChoiceBarProps<T>) {
  const t = useTranslations('records.choice');
  const { rows, chosen, mark, clear, result } = choice;
  if (chosen.length === 0) {
    return (
      result !== null && (
        <div className="sticky bottom-4 z-10">
          <Notice tone="good">
            <span className="flex items-start gap-4">
              {result}
              <button type="button" aria-label={t('close')} onClick={clear}>
                <X aria-hidden className="mt-0.5 size-4" />
              </button>
            </span>
          </Notice>
        </div>
      )
    );
  }
  return (
    <div
      role="group"
      aria-label={t('title')}
      className="border-line bg-surface sticky bottom-4 z-10 flex flex-wrap items-center gap-2 rounded-xl border p-2.5 pl-4 shadow-lg shadow-black/10"
    >
      <p role="status" className="mr-auto font-medium">
        {t('count', { count: chosen.length })}
      </p>
      {chosen.length < rows.length && (
        // The heading with its checkbox is not shown on a phone.
        <Button
          variant="quiet"
          className="md:hidden"
          onClick={() =>
            mark(
              rows.map(({ id }) => id),
              true,
            )
          }
        >
          {t('allShort')}
        </Button>
      )}
      <Button variant="quiet" onClick={clear}>
        {t('none')}
      </Button>
      {children}
    </div>
  );
}
