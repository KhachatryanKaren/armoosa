'use client';

import { inspectionFormsSchema, MOST_QUESTIONS } from '@armoosa/contracts';
import {
  INSPECTION_ITEMS,
  inspectionItems,
  type InspectionForm,
  type InspectionItem,
} from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Field, FieldNote, Input, SwitchField } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useErrorText } from '@/lib/use-error-text';

const WITHOUT_LIFT: ReadonlySet<InspectionItem> = new Set(inspectionItems(false));

/** What drivers check before and after the shift. */
export function FormsPage({ tabs }: { readonly tabs: ReactNode }) {
  const t = useTranslations('inspections');
  const errorText = useErrorText();
  const { path } = useCompany();
  const url = path('inspections');
  const forms = useQuery({
    queryKey: [url, 'forms'],
    queryFn: () => api.get(`${url}/forms`, inspectionFormsSchema),
  });
  return (
    <Page title={t('title')} text={t('text')} tabs={tabs}>
      {forms.isError && <Notice tone="danger">{errorText(forms.error)}</Notice>}
      {forms.isPending && <Skeleton />}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {forms.data?.map((form) => (
          <FormCard key={form.phase} saved={form} url={url} />
        ))}
      </div>
    </Page>
  );
}

function FormCard({ saved, url }: { readonly saved: InspectionForm; readonly url: string }) {
  const t = useTranslations('inspections.form');
  const items = useTranslations('inspections.items');
  const errorText = useErrorText();
  const { can } = useCompany();
  const client = useQueryClient();
  // Kept apart from the saved form, so a change of another person does not remove it.
  const [draft, setDraft] = useState<InspectionForm | null>(null);
  const [question, setQuestion] = useState('');
  const form = draft ?? saved;
  const { phase, isActive, isRequired, questions } = form;
  const mayEdit = can('vehicles:edit');
  const change = (values: Partial<InspectionForm>) => {
    save.reset();
    setDraft({ ...form, ...values });
  };
  const save = useMutation({
    mutationFn: () => api.send('PUT', `${url}/forms/${phase}`, form),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [url] });
      setDraft(null);
    },
  });
  const added = question.trim();
  const isTwice = questions.includes(added);
  const isEmpty = isActive && form.items.length + questions.length === 0;
  const add = () => {
    if (added !== '' && !isTwice) {
      change({ questions: [...questions, added] });
      setQuestion('');
    }
  };

  return (
    <Panel>
      <header className="border-line border-b px-5 py-4">
        <h2 className="text-base font-semibold">{t(phase)}</h2>
        <p className="text-muted mt-0.5">{t(`${phase}Text`)}</p>
      </header>
      <form
        className="flex flex-col gap-5 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <fieldset disabled={!mayEdit} className="contents">
          <div className="flex flex-col gap-1">
            <SwitchField
              label={t('isActive')}
              checked={isActive}
              onChange={(event) => change({ isActive: event.target.checked })}
            />
            {phase === 'BEFORE' && isActive && (
              <>
                <SwitchField
                  label={t('isRequired')}
                  aria-describedby="required-note"
                  checked={isRequired}
                  onChange={(event) => change({ isRequired: event.target.checked })}
                />
                <FieldNote id="required" hint={t('isRequiredText')} error={undefined} />
              </>
            )}
          </div>
          {isActive && (
            <>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 font-semibold">{t('items')}</legend>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  {INSPECTION_ITEMS.map((item) => (
                    <Checkbox
                      key={item}
                      label={
                        <>
                          {items(item)}
                          {!WITHOUT_LIFT.has(item) && (
                            <span className="text-muted block text-xs">{t('liftText')}</span>
                          )}
                        </>
                      }
                      checked={form.items.includes(item)}
                      onChange={(event) =>
                        change({
                          // Always in the same order.
                          items: INSPECTION_ITEMS.filter((other) =>
                            other === item ? event.target.checked : form.items.includes(other),
                          ),
                        })
                      }
                    />
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-col gap-2">
                <h3 className="font-semibold">{t('questions')}</h3>
                {questions.length > 0 && (
                  <ul className="border-line divide-line divide-y rounded-lg border">
                    {questions.map((text) => (
                      <li key={text} className="flex min-h-10 items-center gap-2 py-1 pr-1 pl-3">
                        <span className="min-w-0 flex-1 wrap-break-word">{text}</span>
                        {mayEdit && (
                          <Button
                            variant="quiet"
                            iconOnly
                            aria-label={t('remove', { name: text })}
                            onClick={() =>
                              change({ questions: questions.filter((other) => other !== text) })
                            }
                          >
                            <X aria-hidden className="size-4" />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {mayEdit && questions.length < MOST_QUESTIONS && (
                  <Field
                    id={`question-${phase}`}
                    label={t('question')}
                    hint={t('questionsText')}
                    error={isTwice ? t('twice') : undefined}
                  >
                    <div className="flex gap-2">
                      <Input
                        id={`question-${phase}`}
                        aria-describedby={`question-${phase}-note`}
                        maxLength={120}
                        value={question}
                        onChange={(event) => setQuestion(event.target.value)}
                        onKeyDown={(event) => {
                          // Adds the point and does not save the form yet.
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            add();
                          }
                        }}
                      />
                      <Button disabled={added === '' || isTwice} onClick={add}>
                        {t('add')}
                      </Button>
                    </div>
                  </Field>
                )}
              </div>
            </>
          )}
        </fieldset>
        {isEmpty && <Notice tone="warning">{t('needsItems')}</Notice>}
        {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
        {mayEdit && (
          <div className="flex items-center justify-end gap-2">
            {save.isSuccess && draft === null && (
              <span role="status" className="text-accent mr-2 font-medium">
                {t('saved')}
              </span>
            )}
            {draft !== null && (
              <Button
                onClick={() => {
                  save.reset();
                  setDraft(null);
                }}
              >
                {t('undo')}
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              busy={save.isPending}
              disabled={draft === null || isEmpty}
            >
              {t('save')}
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}
