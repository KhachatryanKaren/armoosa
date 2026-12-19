'use client';

import { recordDefinition, type OpenedRecord, type RecordKind } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Controller, useWatch, type Control, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import {
  Checkbox,
  Field,
  fieldAria,
  FieldNote,
  Input,
  Select,
  SwitchField,
  Textarea,
} from '@/components/field';
import { FormSection } from '@/components/form-section';
import { PlaceNames } from '@/components/place-names';
import { Question } from '@/components/question';
import { Weekdays } from '@/components/weekdays';
import { useCompany } from '@/features/auth/session';
import { BreaksField } from '@/features/runs/breaks-field';
import { ApiError } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import {
  fromFormValues,
  RECORD_FORMS,
  toFormValues,
  type FieldSpec,
  type FormValues,
} from './forms';
import { useDeleteRecord, useSaveRecord } from './queries';
import { AuthorizationHelp } from './authorization-help';
import { ReferencePicker } from './reference-picker';
import { TEMPLATE_FIELD, useFilling } from './use-filling';
import { useRecordText } from './use-record-text';

interface RecordFormProps {
  readonly kind: RecordKind;
  /** `null` for a new record. */
  readonly opened: OpenedRecord | null;
  /** The first values of a new record, instead of the usual ones. */
  readonly starts?: Readonly<Record<string, string>> | undefined;
  readonly onClose: () => void;
  /** Another person has changed the record. Shows it as it is now. */
  readonly onReload: () => void;
  /** Without it the form closes after saving. */
  readonly onSaved?: (() => void) | undefined;
  /** The form tells when it has unsaved changes and the person tries to leave. */
  readonly asksToDiscard: boolean;
  readonly onKeepEditing: () => void;
  readonly onDirtyChange: (dirty: boolean) => void;
  /** Starts with the question whether to delete the record. */
  readonly startsWithDelete?: boolean;
}

/** A field is required when the API does not accept an empty value for it. */
function isRequired(kind: RecordKind, { name, type }: FieldSpec): boolean {
  const schema = recordDefinition(kind).input.shape[name] as z.ZodType;
  return type !== 'check' && !schema.safeParse(null).success;
}

export function RecordForm({
  kind,
  opened,
  starts,
  onClose,
  onReload,
  onSaved = onClose,
  asksToDiscard,
  onKeepEditing,
  onDirtyChange,
  startsWithDelete = false,
}: RecordFormProps) {
  const t = useTranslations('records');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const { can } = useCompany();
  const [names, setNames] = useState<Readonly<Record<string, string>>>(opened?.names ?? {});

  const id = opened?.item.id ?? null;
  const { area, input: schema } = recordDefinition(kind);
  const mayEdit = can(`${area}:edit` as never);
  const mayDelete = id !== null && can(`${area}:delete` as never);
  const [asksToDelete, setAsksToDelete] = useState(startsWithDelete && mayDelete);
  const { sections, isWide = false } = RECORD_FORMS[kind];

  const form = useZodForm<FormValues, Record<string, unknown>>({
    schema,
    defaultValues: { ...toFormValues(kind, opened?.item), ...starts },
    prepare: (values) => fromFormValues(kind, values),
  });
  const filling = useFilling({
    form,
    onNames: (more) => setNames((known) => ({ ...known, ...more })),
    starts,
  });
  const isRun = kind === 'runs' || kind === 'runSchedules';
  const onPick = (name: string, value: string) => {
    onDirtyChange(true);
    if (name === 'unitId') {
      void filling.fromUnit(value);
    } else if (name === 'vehicleId' && isRun) {
      void filling.fromVehicle(value);
    } else if (kind === 'standingOrders') {
      if (name === 'memberId') {
        void filling.fromMember(value);
      } else if (name === 'pickupFacilityId' || name === 'dropoffFacilityId') {
        void filling.fromFacility(name === 'pickupFacilityId' ? 'pickup' : 'dropoff', value);
      }
    }
  };
  const save = useSaveRecord(kind, opened);
  const remove = useDeleteRecord(kind, id);
  const errors = form.formState.errors as Partial<Record<string, { message?: string }>>;
  const hasFieldErrors = Object.keys(errors).length > 0;

  const submit = form.handleSubmit((input) =>
    save.mutate(input, { onSuccess: onSaved, onError: form.showApiProblems }),
  );

  let footer: ReactNode;
  if (asksToDelete) {
    footer = (
      <Question text={t('deleteQuestion')}>
        <Button onClick={() => setAsksToDelete(false)}>{t('keep')}</Button>
        <Button
          variant="danger"
          busy={remove.isPending}
          onClick={() => {
            remove.mutate(undefined, {
              onSuccess: onClose,
              onError: () => setAsksToDelete(false),
            });
          }}
        >
          {t('delete')}
        </Button>
      </Question>
    );
  } else if (asksToDiscard) {
    footer = (
      <Question text={t('discardQuestion')}>
        <Button onClick={onKeepEditing}>{t('keepEditing')}</Button>
        <Button variant="danger" onClick={onClose}>
          {t('discard')}
        </Button>
      </Question>
    );
  } else {
    footer = (
      <>
        {mayDelete && (
          <Button variant="quiet" className="mr-auto" onClick={() => setAsksToDelete(true)}>
            {t('delete')}
          </Button>
        )}
        <Button variant="plain" onClick={onClose}>
          {mayEdit ? t('cancel') : t('close')}
        </Button>
        {mayEdit && (
          <Button type="submit" variant="primary" busy={save.isPending}>
            {t('save')}
          </Button>
        )}
      </>
    );
  }

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onChange={() => onDirtyChange(true)}
      onSubmit={(event) => void submit(event)}
    >
      {/* A fieldset that scrolls itself makes the whole window scroll too. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <fieldset disabled={!mayEdit} className="flex flex-col gap-7 p-5">
          {hasFieldErrors && <Notice tone="danger">{t('checkFields')}</Notice>}
          {save.isError && !hasFieldErrors && (
            <Notice tone="danger">
              <p>{errorText(save.error)}</p>
              {save.error instanceof ApiError && save.error.code === 'edited_meanwhile' && (
                <Button className="mt-2" onClick={onReload}>
                  {t('reload')}
                </Button>
              )}
            </Notice>
          )}
          {remove.isError && <Notice tone="danger">{errorText(remove.error)}</Notice>}
          {sections.map(({ title, fields, isPrivate = false }) => (
            <FormSection
              key={title}
              title={text.section(title)}
              columns={isWide ? 3 : 2}
              isPrivate={isPrivate}
            >
              {kind === 'runs' && title === 'details' && id === null && can('schedules:view') && (
                <RunTemplate
                  control={form.control}
                  onChoose={(template) => {
                    onDirtyChange(true);
                    void filling.fromTemplate(template);
                  }}
                />
              )}
              {fields
                .filter(({ onlySaved = false }) => !onlySaved || id !== null)
                .map((spec) => (
                  <RecordField
                    key={spec.name}
                    kind={kind}
                    spec={spec}
                    error={fieldError(errors[spec.name]?.message)}
                    register={form.register}
                    control={form.control}
                    names={names}
                    onPick={onPick}
                    onFill={(value) => {
                      form.setValue(spec.name, value, { shouldDirty: true });
                      onDirtyChange(true);
                    }}
                  />
                ))}
              {kind === 'standingOrders' && title === 'coverage' && (
                <div className="col-span-full empty:hidden">
                  <StandingOrderHelp
                    control={form.control}
                    isSaved={id !== null}
                    onUse={(authorizationId, number) => {
                      setNames((known) => ({ ...known, [authorizationId]: number }));
                      form.setValue('authorizationId', authorizationId, { shouldDirty: true });
                    }}
                  />
                </div>
              )}
            </FormSection>
          ))}
        </fieldset>
      </div>
      <footer className="border-line bg-surface flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5">
        {footer}
      </footer>
    </form>
  );
}

interface RunTemplateProps {
  readonly control: Control<FormValues, unknown, Record<string, unknown>>;
  readonly onChoose: (id: string) => void;
}

/** Fills a new run from one of the repeating runs. */
function RunTemplate({ control, onChoose }: RunTemplateProps) {
  const text = useRecordText();
  const value = useWatch({ control, name: TEMPLATE_FIELD });
  const hint = text.hint(TEMPLATE_FIELD);
  return (
    <Field
      id="run-template"
      label={text.field(TEMPLATE_FIELD)}
      hint={hint}
      className="col-span-full"
    >
      <ReferencePicker
        {...fieldAria('run-template', undefined, hint)}
        kind="runSchedules"
        value={typeof value === 'string' ? value : ''}
        savedName=""
        required={false}
        onChange={onChoose}
      />
    </Field>
  );
}

interface StandingOrderHelpProps {
  readonly control: Control<FormValues, unknown, Record<string, unknown>>;
  readonly isSaved: boolean;
  readonly onUse: (id: string, number: string) => void;
}

/** Every trip of the order gets its authorization, so it is checked for the first day. */
function StandingOrderHelp({ control, ...props }: StandingOrderHelpProps) {
  const { today } = useFormat();
  const [memberId, payerId, validFrom, value] = useWatch({
    control,
    name: ['memberId', 'payerId', 'validFrom', 'authorizationId'],
  }).map((field) => (typeof field === 'string' ? field : ''));
  return (
    <AuthorizationHelp
      memberId={memberId ?? ''}
      payerId={payerId ?? ''}
      day={validFrom !== undefined && validFrom > today ? validFrom : today}
      value={value ?? ''}
      {...props}
    />
  );
}

interface RecordFieldProps {
  readonly kind: RecordKind;
  readonly spec: FieldSpec;
  readonly error: string | undefined;
  readonly register: UseFormRegister<FormValues>;
  readonly control: Control<FormValues, unknown, Record<string, unknown>>;
  readonly names: Readonly<Record<string, string>>;
  readonly onPick: (name: string, value: string) => void;
  /** A button next to the field gives its value. */
  readonly onFill: (value: string) => void;
}

function RecordField({
  kind,
  spec,
  error,
  register,
  control,
  names,
  onPick,
  onFill,
}: RecordFieldProps) {
  const t = useTranslations('records');
  const text = useRecordText();
  const { name, type } = spec;
  const id = `field-${name}`;
  const required = isRequired(kind, spec);
  const label = text.field(spec.label ?? name);
  const hint = text.hint(spec.hint ?? name);
  const aria = fieldAria(id, error, hint);

  // An authorization can be used only for its own member.
  const memberId = useWatch({ control, name: 'memberId' });
  const ofMember = name === 'authorizationId' && typeof memberId === 'string' && memberId !== '';

  if (type === 'check') {
    return <SwitchField label={label} className="self-start sm:mt-6.5" {...register(name)} />;
  }
  if (type === 'weekdays') {
    return (
      <Controller
        name={name}
        control={control}
        render={({ field }) => (
          <Weekdays
            id={id}
            label={label}
            value={Array.isArray(field.value) ? field.value : []}
            error={error}
            onChange={(days) => {
              field.onChange(days);
              onPick(name, '');
            }}
          />
        )}
      />
    );
  }

  if (type === 'breaks') {
    return (
      <Controller
        name={name}
        control={control}
        render={({ field }) => (
          <BreaksField
            id={id}
            label={label}
            value={Array.isArray(field.value) ? field.value : []}
            error={error}
            onChange={(breaks) => {
              field.onChange(breaks);
              onPick(name, '');
            }}
          />
        )}
      />
    );
  }

  if (type === 'several') {
    return (
      <Controller
        name={name}
        control={control}
        render={({ field }) => {
          const chosen = Array.isArray(field.value) ? field.value : [];
          return (
            <fieldset className="col-span-full" aria-describedby={aria['aria-describedby']}>
              <legend className="mb-1 font-semibold">{label}</legend>
              <div className="grid gap-x-4 sm:grid-cols-2">
                {(spec.options ?? []).map((option) => (
                  <Checkbox
                    key={option}
                    label={text.choice(option)}
                    checked={chosen.includes(option)}
                    onChange={({ target }) =>
                      field.onChange(
                        target.checked
                          ? [...chosen, option]
                          : chosen.filter((other) => other !== option),
                      )
                    }
                  />
                ))}
              </div>
              <FieldNote id={id} hint={hint} error={error} />
            </fieldset>
          );
        }}
      />
    );
  }

  let input: ReactNode;
  switch (type) {
    case 'area':
      input = <Textarea {...aria} {...register(name)} />;
      break;
    case 'choice': {
      const schema = recordDefinition(kind).input.shape[name];
      const options = schema instanceof z.ZodEnum ? schema.options : [];
      input = (
        <Select {...aria} {...register(name)}>
          <option value="" disabled>
            {t('choose')}
          </option>
          {options.map((option) => (
            <option key={option} value={option}>
              {text.choice(String(option))}
            </option>
          ))}
        </Select>
      );
      break;
    }
    case 'reference':
      input = (
        <Controller
          name={name}
          control={control}
          render={({ field }) => (
            <ReferencePicker
              {...aria}
              kind={recordDefinition(kind).references?.[name] as RecordKind}
              value={String(field.value)}
              savedName={names[String(field.value)] ?? ''}
              required={required}
              {...(ofMember && { memberId })}
              onChange={(value) => {
                field.onChange(value);
                onPick(name, value);
              }}
            />
          )}
        />
      );
      break;
    case 'number':
    case 'money':
      input = (
        <Input
          inputMode={type === 'number' ? 'numeric' : 'decimal'}
          className="tabular-nums"
          {...aria}
          {...register(name)}
        />
      );
      break;
    case 'text':
    case 'date':
    case 'time':
    case 'color':
      input = <Input type={type} {...aria} {...register(name)} />;
  }

  return (
    <Field
      id={id}
      label={label}
      required={required}
      hint={hint}
      error={error}
      className={classes(
        (type === 'area' || spec.width === 'full') && 'col-span-full',
        spec.width === 'double' && 'sm:col-span-2 sm:col-start-1',
      )}
    >
      {input}
      {(name === 'pickupLabel' || name === 'dropoffLabel') && <PlaceNames onPick={onFill} />}
    </Field>
  );
}
