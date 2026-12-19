import { answerApprovalSchema, type OpenedCharge } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, Textarea } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { useApproval } from './queries';

/** A second person decides about a no-show without a saved arrival. */
export function ApprovalBox({ opened }: { opened: OpenedCharge }) {
  const t = useTranslations('charges.approval');
  const errorText = useErrorText();
  const format = useFormat();
  const { can } = useCompany();
  const { approval, notBilledReason, trip } = opened;
  const save = useApproval(trip.id);
  const [text, setText] = useState('');

  const isNeeded = notBilledReason === 'needs_approval';
  if (!isNeeded && (notBilledReason !== null || approval?.status !== 'APPROVED')) {
    return null;
  }
  const isAsked = approval?.status === 'ASKED';
  const mayAnswer = isAsked && can('tripCorrections:edit') && !approval.isOwn;
  const mayAsk = isNeeded && !isAsked && can('invoices:edit');
  const send = (rest: string, body: object) =>
    save.mutate({ rest, body }, { onSuccess: () => setText('') });
  const answer = (approve: boolean) => send('/answer', { approve, answer: text });

  return (
    <section className="border-line flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="font-semibold">{t('title')}</h3>
      {approval !== null && (
        <div>
          <p>{t('asked', { name: approval.askedBy, reason: approval.reason })}</p>
          <p className="text-muted text-xs">{format.moment(approval.askedAt)}</p>
          {approval.answeredBy !== null && (
            <p className="mt-2">
              {t(approval.status === 'APPROVED' ? 'approved' : 'refused', {
                name: approval.answeredBy,
              })}{' '}
              {approval.answer}
            </p>
          )}
        </div>
      )}
      {isAsked && !mayAnswer && <p className="text-muted">{t('waiting')}</p>}
      {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
      {(mayAsk || mayAnswer) && (
        <>
          <Field
            id="approval"
            label={t(mayAsk ? 'reason' : 'answer')}
            required={mayAsk}
            hint={t(mayAsk ? 'reasonHint' : 'answerHint')}
          >
            <Textarea
              id="approval"
              rows={2}
              maxLength={300}
              aria-describedby="approval-note"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            {mayAsk && (
              <Button
                busy={save.isPending}
                disabled={text.trim() === ''}
                onClick={() => send('', { reason: text })}
              >
                {t('ask')}
              </Button>
            )}
            {mayAnswer && (
              <>
                <Button
                  variant="danger"
                  busy={save.isPending}
                  disabled={
                    !answerApprovalSchema.safeParse({ approve: false, answer: text }).success
                  }
                  onClick={() => answer(false)}
                >
                  {t('refuse')}
                </Button>
                <Button variant="primary" busy={save.isPending} onClick={() => answer(true)}>
                  {t('approve')}
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
