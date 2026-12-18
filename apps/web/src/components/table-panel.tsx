'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from './button';
import { classes } from './classes';
import { Panel } from './layout';

interface TablePanelProps {
  /** Still shows the rows from before, while new ones are loading. */
  readonly isOld?: boolean;
  /** Usually a `Pager`. */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

/** A list that fills the page down to the bottom. A wide table scrolls sideways inside it. */
export function TablePanel({ isOld = false, footer, children }: TablePanelProps) {
  return (
    <Panel className="flex min-w-0 flex-1 flex-col overflow-clip">
      <div className={classes('flex flex-1 flex-col overflow-x-auto', isOld && 'opacity-70')}>
        {children}
      </div>
      {footer}
    </Panel>
  );
}

interface PagerProps {
  readonly page: number;
  readonly pageSize: number;
  /** Rows of all pages. */
  readonly total: number;
  /** Rows on this page. */
  readonly shown: number;
  readonly onPage: (page: number) => void;
  /** Rows that stand together in a few lines at the top of the first page. */
  readonly grouped?: { readonly rows: number; readonly lines: number };
}

const NOT_GROUPED = { rows: 0, lines: 0 };

/** The lower edge of a list: which rows are shown, and the way to the others. */
export function Pager({ grouped = NOT_GROUPED, ...props }: PagerProps) {
  const { page, pageSize, total, shown, onPage } = props;
  const t = useTranslations('records');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const all = total + grouped.rows;
  const first = page === 1 ? 0 : grouped.rows + (page - 1) * pageSize;
  const last = grouped.rows + (page - 1) * pageSize + shown;
  return (
    <div className="border-line flex min-h-11 flex-wrap items-center justify-end gap-3 border-t px-4 py-2">
      <p role="status" className="text-muted mr-auto text-xs tabular-nums">
        {all === 0
          ? t('total', { count: 0 })
          : t('showing', { from: first + 1, to: last, total: all })}
        {grouped.lines > 0 && ` · ${t('recurring', { count: grouped.lines })}`}
      </p>
      {pages > 1 && (
        <>
          <span className="text-muted text-xs tabular-nums">{t('pageOf', { page, pages })}</span>
          <Button disabled={page <= 1} onClick={() => onPage(page - 1)}>
            {t('previous')}
          </Button>
          <Button disabled={page >= pages} onClick={() => onPage(page + 1)}>
            {t('next')}
          </Button>
        </>
      )}
    </div>
  );
}
