'use client';

import { MAX_ANSWER_FILE_BYTES, type AnswerFileResult } from '@armoosa/contracts';
import type { RemittedState } from '@armoosa/domain';
import { ArrowLeft, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Badge, EmptyState, Notice } from '@/components/feedback';
import { FileDrop } from '@/components/file-drop';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { ApiError } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { ClaimReasons } from './claim-reasons';
import { ClaimAnswerBadge } from './claim-state';
import { useAnswerFile } from './queries';

type Payment = AnswerFileResult['payments'][number];
type Line = Payment['lines'][number];

/** Nobody has to do anything about these. */
const DONE: readonly RemittedState[] = ['NEW', 'KNOWN', 'NO_CHANGE'];
type OpenState = Exclude<RemittedState, 'NEW' | 'KNOWN' | 'NO_CHANGE'>;
const isOpenState = (state: RemittedState): state is OpenState => !DONE.includes(state);
const needsPerson = ({ state }: Line) => isOpenState(state);

const SHOWN_LINES = 100;

const METHODS = ['ACH', 'CHK', 'NON'] as const;
const ADJUSTMENTS = ['WO', 'CS', 'FB', 'L6', '72'] as const;

const FILE_PROBLEMS = ['not_an_answer_file', 'damaged_file', 'too_many_claims'] as const;

export function AnswerFilePage() {
  const t = useTranslations('claims');
  const records = useTranslations('records');
  const { can, company } = useCompany();

  if (!can('claims:edit')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <Page
      title={t('answerFile.title')}
      text={t('answerFile.text')}
      actions={
        <Link
          href={`/${company.slug}/claims`}
          className="text-muted hover:text-ink flex items-center gap-1.5 font-medium"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {t('title')}
        </Link>
      }
    >
      <AnswerFile />
    </Page>
  );
}

interface Checked {
  readonly content: string;
  readonly result: AnswerFileResult;
}

function AnswerFile() {
  const t = useTranslations('claims.answerFile');
  const errorText = useErrorText();
  const check = useAnswerFile();
  const save = useAnswerFile();
  const [checked, setChecked] = useState<Checked | null>(null);

  const problemText = (error: unknown) => {
    const code = error instanceof ApiError ? error.fields['content'] : undefined;
    const problem = FILE_PROBLEMS.find((known) => known === code);
    return problem === undefined ? errorText(error) : t(`problems.${problem}`);
  };

  if (checked === null) {
    return (
      <Panel className="flex flex-col gap-4 p-5">
        {check.isError && <Notice tone="danger">{problemText(check.error)}</Notice>}
        <FileDrop
          icon={FileText}
          label={t(check.isPending ? 'reading' : 'choose')}
          hint={t('hint')}
          disabled={check.isPending}
          onFile={(file) =>
            check.mutate(
              {
                save: false,
                read: async () => {
                  if (file.size > MAX_ANSWER_FILE_BYTES) {
                    throw new ApiError('too_large');
                  }
                  return file.text();
                },
              },
              { onSuccess: setChecked },
            )
          }
        />
        <p className="text-muted">{t('where')}</p>
      </Panel>
    );
  }

  const { payments } = checked.result;
  const lines = payments.flatMap((payment) => payment.lines);
  const ready = lines.filter(({ state }) => state === 'NEW').length;
  const open = lines.filter(needsPerson).length;
  const { data: saved } = save;
  const otherFile = () => {
    check.reset();
    save.reset();
    setChecked(null);
  };

  return (
    <>
      {save.isError && <Notice tone="danger">{problemText(save.error)}</Notice>}
      {saved === undefined ? (
        <Notice tone={open > 0 ? 'warning' : ready > 0 ? 'good' : 'neutral'}>
          {t('checked', { ready, open })}
        </Notice>
      ) : (
        <Notice tone={open > 0 ? 'warning' : 'good'}>
          {t('saved', { count: saved.result.saved, open })}
        </Notice>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button disabled={save.isPending} onClick={otherFile}>
          {t('otherFile')}
        </Button>
        {saved === undefined && (
          <Button
            variant="primary"
            busy={save.isPending}
            disabled={ready === 0}
            onClick={() =>
              save.mutate(
                { save: true, read: () => Promise.resolve(checked.content) },
                // Another person may have entered something since the check.
                { onSuccess: setChecked },
              )
            }
          >
            {t('save', { count: ready })}
          </Button>
        )}
      </div>
      {payments.map((payment, index) => (
        <PaymentPanel key={index} payment={payment} isSaved={saved !== undefined} />
      ))}
    </>
  );
}

function PaymentPanel({ payment, isSaved }: { payment: Payment; isSaved: boolean }) {
  const t = useTranslations('claims.answerFile');
  const format = useFormat();
  const [showAll, setShowAll] = useState(false);
  const method = METHODS.find((known) => known === payment.method);
  const paidForClaims = payment.lines.reduce((sum, { paid }) => sum + Number(paid), 0);
  // What a person must look at comes first. The rest keeps the order of the payer.
  const lines = [
    ...payment.lines.filter(needsPerson),
    ...payment.lines.filter((line) => !needsPerson(line)),
  ];

  return (
    <Panel className="overflow-hidden">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 p-5">
        <div className="min-w-0">
          <h2 className="font-semibold break-words">{payment.payerName || t('noName')}</h2>
          <p className="text-muted break-words">
            {[
              method !== undefined && t(`methods.${method}`),
              payment.reference,
              payment.paidOn !== null && format.day(payment.paidOn),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <p className="text-xl font-semibold tabular-nums">{format.money(payment.amount)}</p>
      </header>
      <div className="flex flex-col gap-3 px-5 pb-5 empty:hidden">
        {!payment.isOurs && (
          <Notice tone="danger">{t('otherCompany', { name: payment.payeeName })}</Notice>
        )}
        {!payment.isBalanced && <Notice tone="warning">{t('notBalanced')}</Notice>}
        {!payment.hasAllRows && <Notice tone="warning">{t('rowsMissing')}</Notice>}
        {payment.adjustments.length > 0 && (
          <div>
            <p>{t('adjusted', { amount: format.money(paidForClaims.toFixed(2)) })}</p>
            <ul className="text-muted mt-1 flex flex-col gap-0.5">
              {payment.adjustments.map(({ code, reference, amount }, index) => {
                const known = ADJUSTMENTS.find((name) => name === code);
                return (
                  <li key={index} className="break-words tabular-nums">
                    {/* The payer writes a deduction as a positive amount. */}
                    {format.money(String(-Number(amount)))}{' '}
                    {known === undefined ? t('adjustment', { code }) : t(`adjustments.${known}`)}
                    {reference !== null && ` · ${reference}`}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      {lines.length > 0 && (
        <div className="border-line overflow-x-auto border-t">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('claim')}</th>
                <th scope="col">{t('patient')}</th>
                <th scope="col">{t('payerSays')}</th>
                <th scope="col" className="md:text-right">
                  {t('charged')}
                </th>
                <th scope="col" className="md:text-right">
                  {t('paid')}
                </th>
                <th scope="col">{t('result')}</th>
              </tr>
            </thead>
            <tbody>
              {lines.slice(0, showAll ? undefined : SHOWN_LINES).map((line, index) => (
                <LineRow key={index} line={line} isSaved={isSaved} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lines.length > SHOWN_LINES && !showAll && (
        <div className="border-line border-t p-3 text-center">
          <Button onClick={() => setShowAll(true)}>{t('showAll', { count: lines.length })}</Button>
        </div>
      )}
    </Panel>
  );
}

function LineRow({ line, isSaved }: { line: Line; isSaved: boolean }) {
  const t = useTranslations('claims.answerFile');
  const { company } = useCompany();
  const format = useFormat();
  return (
    <tr>
      <td className="whitespace-nowrap">
        {line.batchId === null ? (
          <span className="font-medium">{line.number}</span>
        ) : (
          <Link
            href={`/${company.slug}/claims/${line.batchId}`}
            prefetch={false}
            className="link font-medium"
          >
            {line.number}
          </Link>
        )}
      </td>
      <td data-label={t('patient')}>{line.patient || '–'}</td>
      <td data-label={t('payerSays')}>
        <div className="flex flex-col items-end gap-1 text-right md:items-start md:text-left">
          {line.kind === null ? (
            <Badge tone="warning">{t('unclear')}</Badge>
          ) : (
            <ClaimAnswerBadge answer={line.kind} />
          )}
          {line.note !== null && (
            <div className="text-muted max-w-sm text-xs whitespace-normal">
              <ClaimReasons note={line.note} />
            </div>
          )}
        </div>
      </td>
      <td data-label={t('charged')} className="tabular-nums md:text-right">
        {format.money(line.charged)}
      </td>
      <td data-label={t('paid')} className="tabular-nums md:text-right">
        {format.money(line.paid)}
      </td>
      <td data-label={t('result')}>
        <div className="flex flex-col items-end gap-1 text-right md:items-start md:text-left">
          <p className={classes('font-medium', needsPerson(line) && 'text-warning')}>
            {t(`states.${line.state === 'NEW' && isSaved ? 'SAVED' : line.state}`)}
          </p>
          {isOpenState(line.state) && (
            <p className="text-muted max-w-xs text-xs whitespace-normal">
              {t(`help.${line.state}`)}
            </p>
          )}
        </div>
      </td>
    </tr>
  );
}
