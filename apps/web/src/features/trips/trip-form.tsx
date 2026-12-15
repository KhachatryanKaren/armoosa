'use client';

import {
  newTripSchema,
  outsideTripSchema,
  RETURN_TRIPS,
  tripInputSchema,
  type NewTripInput,
  type OpenedTrip,
  type OutsideTripInput,
  type RecordKind,
  type TripInput,
} from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Controller, useWatch, type Path } from 'react-hook-form';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Checkbox, Field, fieldAria, Input, Select, Textarea } from '@/components/field';
import { Question } from '@/components/question';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useFilling } from '@/features/records/use-filling';
import { useRecordText } from '@/features/records/use-record-text';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { useSaveOutsideTrip, useSaveTrip } from './queries';
import { TripStops, type StopValues } from './trip-stops';

const TEXT_FIELDS = [
  'memberId',
  'serviceDate',
  'pickupTime',
  'windowMinutes',
  'appointmentTime',
  'pickupFacilityId',
  'pickupLabel',
  'pickupAddress',
  'dropoffFacilityId',
  'dropoffLabel',
  'dropoffAddress',
  'levelOfServiceId',
  'payerId',
  'authorizationId',
  'escorts',
  'careAttendants',
  'notes',
  'dropoffTime',
  'driverId',
  'vehicleId',
] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type TripOutput = NewTripInput | TripInput | OutsideTripInput;

export type TripValues = Record<TextField | 'returnTrip' | 'returnTime', string> & {
  willCall: boolean;
  stops: StopValues[];
};

function toValues(input: OpenedTrip['input'] | null, day: string): TripValues {
  // A saved trip has no values for the fields of an outside trip.
  const saved: Partial<Record<TextField, string | number | null>> | null = input;
  const texts = Object.fromEntries(
    TEXT_FIELDS.map((name) => [name, String(saved?.[name] ?? '')]),
  ) as Record<TextField, string>;
  return {
    ...texts,
    ...(input === null && { serviceDate: day, escorts: '0', careAttendants: '0' }),
    willCall: input?.willCall ?? false,
    stops: (input?.stops ?? []).map(({ facilityId, label, address }) => ({
      facilityId: facilityId ?? '',
      label: label ?? '',
      address,
    })),
    returnTrip: 'NONE',
    returnTime: '',
  };
}

const numberOf = (value: string) => (value.trim() === '' ? null : Number(value));

interface TripFormProps {
  /** `null` for a new trip. */
  readonly opened: OpenedTrip | null;
  /** A new trip that was already done outside the system. */
  readonly outside?: boolean;
  readonly day?: string | undefined;
  readonly onDone: () => void;
  readonly onCancel: () => void;
  /** The person tries to leave with unsaved changes. */
  readonly asksToDiscard: boolean;
  readonly onKeepEditing: () => void;
  readonly onDirtyChange: (dirty: boolean) => void;
}

export function TripForm({
  opened,
  outside = false,
  day,
  onDone,
  onCancel,
  asksToDiscard,
  onKeepEditing,
  onDirtyChange,
}: TripFormProps) {
  const t = useTranslations('trips');
  const records = useTranslations('records');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const [names, setNames] = useState<Readonly<Record<string, string>>>(opened?.names ?? {});
  const [filled, setFilled] = useState(false);
  const savePlan = useSaveTrip(opened?.trip.id ?? null);
  const saveOutside = useSaveOutsideTrip();
  const save = outside ? saveOutside : savePlan;
  const isNew = opened === null && !outside;
  const planSchema = isNew ? newTripSchema : tripInputSchema;

  const form = useZodForm<TripValues, TripOutput>({
    schema: outside ? outsideTripSchema : planSchema,
    defaultValues: toValues(opened?.input ?? null, day ?? format.today),
    prepare: (values) => ({
      ...values,
      // A hidden old time must not be saved with a will-call.
      pickupTime: values.willCall ? '' : values.pickupTime,
      windowMinutes: numberOf(values.windowMinutes),
      escorts: numberOf(values.escorts),
      careAttendants: numberOf(values.careAttendants),
    }),
  });
  const { register, control } = form;
  const [memberId, willCall, returnTrip, stops] = useWatch({
    control,
    name: ['memberId', 'willCall', 'returnTrip', 'stops'],
  });
  const { errors } = form.formState;
  const problem = (name: Path<TripValues>) =>
    fieldError(form.getFieldState(name, form.formState).error?.message);
  const hasFieldErrors = Object.keys(errors).length > 0;

  const filling = useFilling({
    form,
    onNames: (more) => setNames((known) => ({ ...known, ...more })),
  });

  const picker = (
    name:
      | 'memberId'
      | 'pickupFacilityId'
      | 'dropoffFacilityId'
      | 'levelOfServiceId'
      | 'payerId'
      | 'authorizationId'
      | 'driverId'
      | 'vehicleId',
    kind: RecordKind,
    onPick?: (id: string) => Promise<void>,
  ) => {
    const required = name === 'memberId' || name === 'levelOfServiceId';
    return (
      <Field
        id={name}
        label={name === 'memberId' ? t('passenger') : text.field(name)}
        required={required}
        error={problem(name)}
      >
        <Controller
          name={name}
          control={control}
          render={({ field }) => (
            <ReferencePicker
              {...fieldAria(name, problem(name))}
              kind={kind}
              value={field.value}
              savedName={names[field.value] ?? ''}
              required={required}
              {...(name === 'authorizationId' && memberId !== '' && { memberId })}
              onChange={(id, label) => {
                setNames((known) => ({ ...known, [id]: label }));
                field.onChange(id);
                onDirtyChange(true);
                void onPick?.(id);
              }}
            />
          )}
        />
      </Field>
    );
  };

  const input = (
    name: Exclude<keyof TripValues, 'willCall' | 'stops'>,
    type: 'text' | 'date' | 'time' | 'number' = 'text',
    { hint, required = false }: { hint?: string; required?: boolean } = {},
  ) => (
    <Field id={name} label={text.field(name)} required={required} hint={hint} error={problem(name)}>
      <Input type={type} {...fieldAria(name, problem(name), hint)} {...register(name)} />
    </Field>
  );

  const place = (side: 'pickup' | 'dropoff') => (
    <FormSection title={t(`sections.${side}`)}>
      {picker(`${side}FacilityId`, 'facilities', (id) => filling.fromFacility(side, id))}
      {input(`${side}Label`, 'text', { hint: t('labelHint') })}
      <div className="sm:col-span-2">{input(`${side}Address`, 'text', { required: true })}</div>
    </FormSection>
  );

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onChange={() => onDirtyChange(true)}
      onSubmit={(event) =>
        void form.handleSubmit((values) =>
          // The schema that checked the values belongs to the same choice.
          save.mutate(values as never, { onSuccess: onDone, onError: form.showApiProblems }),
        )(event)
      }
    >
      <div className="flex flex-1 flex-col gap-7 overflow-y-auto p-5">
        {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
        {hasFieldErrors && !save.isError && <Notice tone="danger">{records('checkFields')}</Notice>}
        {outside && <p className="text-muted">{t('outside.text')}</p>}
        <FormSection title={t('sections.who')}>
          {picker('memberId', 'members', async (id) => {
            if (await filling.fromMember(id)) {
              setFilled(true);
            }
          })}
          {input('serviceDate', 'date', { required: true })}
          {filled && (
            <p role="status" className="text-muted text-xs sm:col-span-2">
              {t('memberFilled')}
            </p>
          )}
        </FormSection>
        <FormSection title={t('sections.when')}>
          {!outside && (
            <Checkbox
              className="sm:col-span-2"
              label={t('willCallText')}
              {...register('willCall')}
            />
          )}
          {!willCall && input('pickupTime', 'time', { required: true })}
          {outside && input('dropoffTime', 'time', { required: true })}
          {!willCall && !outside && input('windowMinutes', 'number', { hint: t('windowHint') })}
          {input('appointmentTime', 'time')}
        </FormSection>
        {place('pickup')}
        <TripStops
          form={form}
          names={names}
          problem={problem}
          onFacility={(index, id, label) => {
            setNames((known) => ({ ...known, [id]: label }));
            void filling.fromStopFacility(index, id);
          }}
          onChange={() => onDirtyChange(true)}
        />
        {place('dropoff')}
        {outside && (
          <FormSection title={t('sections.crew')}>
            {picker('driverId', 'drivers')}
            {picker('vehicleId', 'vehicles')}
          </FormSection>
        )}
        <FormSection title={t('sections.coverage')}>
          {picker('levelOfServiceId', 'levelsOfService')}
          {picker('payerId', 'payers')}
          {picker('authorizationId', 'authorizations')}
          {input('escorts', 'number')}
          {input('careAttendants', 'number')}
          <Field
            id="notes"
            label={text.field('notes')}
            hint={t('notesHint')}
            error={problem('notes')}
            className="sm:col-span-2"
          >
            <Textarea
              {...fieldAria('notes', problem('notes'), t('notesHint'))}
              {...register('notes')}
            />
          </Field>
        </FormSection>
        {isNew && (
          <FormSection title={t('sections.back')}>
            <Field id="returnTrip" label={text.field('returnTrip')}>
              <Select id="returnTrip" {...register('returnTrip')}>
                {RETURN_TRIPS.map((name) => (
                  <option key={name} value={name}>
                    {t(`return.${name}`)}
                  </option>
                ))}
              </Select>
            </Field>
            {returnTrip === 'TIMED' && input('returnTime', 'time', { required: true })}
            {returnTrip !== 'NONE' && stops.length > 0 && (
              <p className="text-muted text-xs sm:col-span-2">{t('stops.notBack')}</p>
            )}
          </FormSection>
        )}
      </div>
      <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
        {asksToDiscard ? (
          <Question text={records('discardQuestion')}>
            <Button onClick={onKeepEditing}>{records('keepEditing')}</Button>
            <Button variant="danger" onClick={onCancel}>
              {records('discard')}
            </Button>
          </Question>
        ) : (
          <>
            <Button onClick={onCancel}>{t('cancel')}</Button>
            <Button type="submit" variant="primary" busy={save.isPending}>
              {t('save')}
            </Button>
          </>
        )}
      </footer>
    </form>
  );
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 font-semibold">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
