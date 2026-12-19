'use client';

import type { ClaimForms } from '@armoosa/contracts';
import { ALIGNMENT_MARKS } from '@armoosa/domain';
import { ArrowLeft, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { classes } from '@/components/classes';
import { Field, fieldAria, Input, Select } from '@/components/field';
import { Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useErrorText } from '@/lib/use-error-text';
import { FormSheet } from './form-sheet';
import { MOST_OFFSET, savePrintOffset, usePrintOffset } from './print-offset';
import { useClaimForms } from './queries';

export function ClaimFormsPage({ id }: { id: string }) {
  const t = useTranslations('claims.forms');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can, company } = useCompany();
  const [page, setPage] = useState(1);
  const opened = useClaimForms(id, page);

  if (!can('claims:edit')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 md:p-8 print:block print:max-w-none print:p-0">
      <Link
        href={`/${company.slug}/claims/${id}`}
        className="text-muted hover:text-ink flex items-center gap-1.5 self-start font-medium print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t('back')}
      </Link>
      {opened.isError && <Notice tone="danger">{errorText(opened.error)}</Notice>}
      {opened.isPending && <Skeleton rows={10} />}
      {opened.data !== undefined && (
        <PaperForms opened={opened.data} page={page} onPage={setPage} />
      )}
    </div>
  );
}

interface PaperFormsProps {
  readonly opened: ClaimForms;
  readonly page: number;
  readonly onPage: (page: number) => void;
}

function PaperForms({ opened, page, onPage }: PaperFormsProps) {
  const t = useTranslations('claims.forms');
  const offset = usePrintOffset();
  const [isAlignment, setAlignment] = useState(false);
  const { forms, notes, total, pageSize } = opened;
  const pages = Math.ceil(total / pageSize);
  const byHand = forms.flatMap(({ claimNumber, byHand: values }) =>
    values.map((value) => ({ claimNumber, ...value })),
  );

  const printAlignment = () => {
    // The browser prints what is on the page at this moment, so the change cannot wait.
    flushSync(() => setAlignment(true));
    window.addEventListener('afterprint', () => setAlignment(false), { once: true });
    window.print();
  };

  return (
    <>
      <div className="flex flex-col gap-5 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {t('title', { number: String(opened.number) })}
            </h1>
            <p className="text-muted mt-1">
              {t('count', { payer: opened.payerName, claims: total, sheets: forms.length })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {pages > 1 && (
              <Select
                aria-label={t('choose')}
                className="w-auto"
                value={page}
                onChange={(event) => onPage(Number(event.target.value))}
              >
                {Array.from({ length: pages }, (_, index) => (
                  <option key={index} value={index + 1}>
                    {t('range', {
                      from: index * pageSize + 1,
                      to: Math.min(total, (index + 1) * pageSize),
                      total,
                    })}
                  </option>
                ))}
              </Select>
            )}
            <Button variant="primary" onClick={() => window.print()}>
              <Printer aria-hidden className="size-4" />
              {t('print')}
            </Button>
          </div>
        </div>
        <Panel className="p-5">
          <h2 className="font-semibold">{t('beforeTitle')}</h2>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
            {(['paper', 'settings', 'sign', 'accident'] as const).map((step) => (
              <li key={step}>{t(`before.${step}`)}</li>
            ))}
            {notes.map((note) => (
              <li key={note} className="text-warning">
                {t(`notes.${note}`)}
              </li>
            ))}
          </ol>
        </Panel>
        {byHand.length > 0 && (
          <Notice tone="warning">
            <p className="font-medium">{t('byHand')}</p>
            <ul className="mt-1">
              {byHand.map(({ claimNumber, box, text }, index) => (
                <li key={index} className="break-words">
                  {t('byHandItem', { number: claimNumber, box, text })}
                </li>
              ))}
            </ul>
          </Notice>
        )}
        <Alignment onPrint={printAlignment} />
      </div>
      {isAlignment && (
        <FormSheet marks={ALIGNMENT_MARKS} offset={offset} className="hidden print:block" />
      )}
      {forms.map((form) => (
        <section
          key={`${form.claimNumber} ${form.page}`}
          aria-label={t('sheet', {
            number: form.claimNumber,
            page: form.page,
            pages: form.pages,
          })}
          className={classes(
            'border-line overflow-x-auto rounded-xl border bg-white',
            isAlignment ? 'print:hidden' : 'print:contents',
          )}
        >
          <FormSheet marks={form.marks} offset={offset} className="mx-auto" />
        </section>
      ))}
    </>
  );
}

function Alignment({ onPrint }: { onPrint: () => void }) {
  const t = useTranslations('claims.forms');
  const offset = usePrintOffset();
  return (
    <Panel className="p-5">
      <details>
        <summary className="font-semibold">{t('alignTitle')}</summary>
        <p className="text-muted mt-2 max-w-2xl">{t('alignText')}</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          {(['right', 'down'] as const).map((side) => (
            <Field key={side} id={`offset-${side}`} label={t(`offset.${side}`)} className="w-40">
              <Input
                {...fieldAria(`offset-${side}`, undefined)}
                type="number"
                step="0.5"
                min={-MOST_OFFSET}
                max={MOST_OFFSET}
                defaultValue={offset[side]}
                onChange={(event) => {
                  // Empty while somebody types a minus.
                  if (event.target.value !== '') {
                    savePrintOffset({ ...offset, [side]: event.target.valueAsNumber });
                  }
                }}
              />
            </Field>
          ))}
          <Button onClick={onPrint}>
            <Printer aria-hidden className="size-4" />
            {t('printAlign')}
          </Button>
        </div>
        <p className="text-muted mt-2 text-xs">{t('offsetHint')}</p>
      </details>
    </Panel>
  );
}
