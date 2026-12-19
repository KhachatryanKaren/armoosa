import {
  newClaimAnswerSchema,
  type NewClaimAnswerInput,
  type OpenedClaimBatch,
} from '@armoosa/contracts';
import { CLAIM_ANSWERS, type ClaimAnswerKind } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input, Select } from '@/components/field';
import { ReasonForm } from '@/components/reason-form';
import { Sheet } from '@/components/sheet';
import { toDecimal, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { ClaimReasons } from './claim-reasons';
import { useClaimStep } from './queries';

interface FormValues {
  kind: ClaimAnswerKind;
  answeredOn: string;
  amount: string;
  payerNumber: string;
  reference: string;
  note: string;
}

export type SavedClaim = OpenedClaimBatch['claims'][number];

interface ClaimAnswerSheetProps {
  readonly batchId: string;
  readonly currency: string;
  /** The claims ask the payer to cancel others, so nobody pays for them. */
  readonly isVoid: boolean;
  /** One claim, or all claims that wait for the same answer. */
  readonly claims: readonly SavedClaim[];
  readonly onClose: () => void;
}

export function ClaimAnswerSheet({
  batchId,
  currency,
  isVoid,
  claims,
  onClose,
}: ClaimAnswerSheetProps) {
  const t = useTranslations('claims.answer');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const step = useClaimStep(batchId);
  const [first] = claims;
  const single = claims.length === 1 ? first : undefined;
  const left = single === undefined ? '' : (Number(single.total) - Number(single.paid)).toFixed(2);

  const { register, handleSubmit, formState, showApiProblems, watch } = useZodForm<
    FormValues,
    NewClaimAnswerInput
  >({
    schema: newClaimAnswerSchema,
    defaultValues: {
      kind: isVoid ? 'ACCEPTED' : 'PAID',
      answeredOn: format.today,
      amount: left,
      payerNumber: single?.payerNumber ?? '',
      reference: '',
      note: '',
    },
    prepare: (values) => ({
      ...values,
      claimIds: claims.map(({ id }) => id),
      amount: single !== undefined && values.kind === 'PAID' ? toDecimal(values.amount) : null,
      payerNumber: single === undefined ? null : values.payerNumber,
      reference: values.kind === 'PAID' ? values.reference : null,
    }),
  });
  const kind = watch('kind');
  type Name = 'kind' | 'answeredOn' | 'amount' | 'payerNumber' | 'reference' | 'note';
  const problem = (name: Name) => fieldError(formState.errors[name]?.message);
  const isDone = single !== undefined && Number(left) === 0;
  const kinds = CLAIM_ANSWERS.filter((name) => !isVoid || name !== 'PAID');
  const kindText = (name: ClaimAnswerKind) =>
    t(isVoid && name !== 'PAID' ? `voidKinds.${name}` : `kinds.${name}`);
  const kindHint = t(isVoid && kind !== 'PAID' ? `voidHints.${kind}` : `kindHints.${kind}`);

  return (
    <Sheet
      title={
        single === undefined
          ? t('titleAll', { count: claims.length })
          : t('title', { number: single.number })
      }
      closeLabel={t('close')}
      onClose={onClose}
    >
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) =>
          void handleSubmit((body) =>
            step.mutate(
              { rest: '/answers', body },
              { onSuccess: onClose, onError: showApiProblems },
            ),
          )(event)
        }
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
          {single !== undefined && (
            <p>
              {single.memberName}, {format.day(single.serviceDate)}
              {!isVoid && (
                <span className="text-muted block">
                  {t('paidOf', {
                    paid: format.money(single.paid, currency),
                    total: format.money(single.total, currency),
                  })}
                </span>
              )}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="kind" label={t('kind')} hint={kindHint} error={problem('kind')}>
              <Select {...fieldAria('kind', problem('kind'), kindHint)} {...register('kind')}>
                {kinds.map((name) => (
                  <option key={name} value={name} disabled={name === 'PAID' && isDone}>
                    {kindText(name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="answeredOn" label={t('answeredOn')} required error={problem('answeredOn')}>
              <Input
                type="date"
                {...fieldAria('answeredOn', problem('answeredOn'))}
                {...register('answeredOn')}
              />
            </Field>
            {single !== undefined && kind === 'PAID' && (
              <Field id="amount" label={t('amount')} required error={problem('amount')}>
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  {...fieldAria('amount', problem('amount'))}
                  {...register('amount')}
                />
              </Field>
            )}
            {kind === 'PAID' && (
              <Field
                id="reference"
                label={t('reference')}
                hint={t('referenceHint')}
                error={problem('reference')}
              >
                <Input
                  autoComplete="off"
                  {...fieldAria('reference', problem('reference'), t('referenceHint'))}
                  {...register('reference')}
                />
              </Field>
            )}
            {single !== undefined && (
              <Field
                id="payerNumber"
                label={t('payerNumber')}
                hint={t('payerNumberHint')}
                error={problem('payerNumber')}
              >
                <Input
                  autoComplete="off"
                  {...fieldAria('payerNumber', problem('payerNumber'), t('payerNumberHint'))}
                  {...register('payerNumber')}
                />
              </Field>
            )}
            <Field
              id="note"
              label={t('note')}
              hint={t('noteHint')}
              required={kind === 'REFUSED'}
              error={problem('note')}
              className="sm:col-span-2"
            >
              <Input
                autoComplete="off"
                {...fieldAria('note', problem('note'), t('noteHint'))}
                {...register('note')}
              />
            </Field>
          </div>
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('close')}</Button>
          <Button type="submit" variant="primary" busy={step.isPending}>
            {t('save')}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}

interface ClaimAnswersProps {
  readonly batchId: string;
  readonly currency: string;
  readonly claim: SavedClaim;
  readonly mayChange: boolean;
}

/** Everything that the payer said about one claim, also the entries that were wrong. */
export function ClaimAnswers({ batchId, currency, claim, mayChange }: ClaimAnswersProps) {
  const t = useTranslations('claims.answer');
  const errorText = useErrorText();
  const format = useFormat();
  const step = useClaimStep(batchId);
  const [cancelling, setCancelling] = useState<string | null>(null);

  return (
    <details className="text-xs">
      <summary className="text-muted">{t('history', { count: claim.answers.length })}</summary>
      <ul className="mt-1 flex max-w-sm flex-col gap-1.5 whitespace-normal">
        {claim.answers.map((answer) => {
          const isCancelled = answer.cancelReason !== null;
          return (
            <li key={answer.id}>
              <span className={classes('font-medium', isCancelled && 'text-muted line-through')}>
                {[
                  format.day(answer.answeredOn),
                  t(`kinds.${answer.kind}`),
                  answer.amount !== null && format.money(answer.amount, currency),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <span className="text-muted block">
                {[answer.payerNumber, answer.reference, answer.savedBy].filter(Boolean).join(' · ')}
              </span>
              {answer.note !== null && (
                <div className="text-muted">
                  <ClaimReasons note={answer.note} />
                </div>
              )}
              {answer.cancelReason !== null && (
                <span className="text-muted block">
                  {t('wrongBecause', { reason: answer.cancelReason })}
                </span>
              )}
              {mayChange && !isCancelled && cancelling !== answer.id && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    step.reset();
                    setCancelling(answer.id);
                  }}
                >
                  {t('takeBack')}
                </button>
              )}
              {cancelling === answer.id && (
                <div className="mt-2 flex flex-col gap-2 text-sm">
                  <ReasonForm
                    label={t('takeBackQuestion')}
                    action={t('takeBack')}
                    placeholder={t('reason')}
                    closeLabel={t('close')}
                    busy={step.isPending}
                    onClose={() => setCancelling(null)}
                    onSave={(reason) =>
                      step.mutate(
                        { rest: `/answers/${answer.id}/cancel`, body: { reason } },
                        { onSuccess: () => setCancelling(null) },
                      )
                    }
                  />
                  {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
