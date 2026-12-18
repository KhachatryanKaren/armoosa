'use client';

import {
  correctDetailsSchema,
  newTripSchema,
  outsideTripSchema,
  RETURN_TRIPS,
  tripInputSchema,
  type CorrectDetailsInput,
  type NewTripInput,
  type OpenedTrip,
  type OutsideTripInput,
  type RecordKind,
  type TripInput,
} from '@armoosa/contracts';
import { keepsCrew } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Controller, useWatch, type Path } from 'react-hook-form';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input, Select, SwitchField, Textarea } from '@/components/field';
import { FormSection } from '@/components/form-section';
import { PlaceNames } from '@/components/place-names';
import { Question } from '@/components/question';
import { AuthorizationHelp } from '@/features/records/authorization-help';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useFilling } from '@/features/records/use-filling';
import { useRecordText } from '@/features/records/use-record-text';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { useCorrectDetails, useSaveOutsideTrip, useSaveTrip } from './queries';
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
  'payerTripNumber',
  'payerMiles',
  'escorts',
  'careAttendants',
  'notes',
  'dropoffTime',
  'driverId',
  'vehicleId',
  'pickedUpAt',
  'droppedOffAt',
  'pickupOdometer',
  'dropoffOdometer',
  'unsignedReason',
  'noShowReasonId',
  'reason',
  'version',
] as const;
type TextField = (typeof TEXT_FIELDS)[number];

export type TripOutput = NewTripInput | TripInput | OutsideTripInput | CorrectDetailsInput;

/**
 * - `plan`: a new trip or the plan of a saved one
 * - `outside`: a new trip that was already done outside the system
 * - `correct`: the details of a finished trip
 */
export type TripFormMode = 'plan' | 'outside' | 'correct';

export type TripValues = Record<TextField | 'returnTrip' | 'returnTime', string> & {
  willCall: boolean;
  stops: StopValues[];
};

function toValues(
  opened: OpenedTrip | null,
  day: string,
  dayTime: (moment: string) => string,
): TripValues {
  const input = opened?.input ?? null;
  const saved: Partial<Record<TextField, string | number | null>> | null = opened && {
    ...opened.input,
    ...opened.done,
    pickedUpAt: opened.done.pickedUpAt && dayTime(opened.done.pickedUpAt),
    droppedOffAt: opened.done.droppedOffAt && dayTime(opened.done.droppedOffAt),
    version: opened.version,
  };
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
  readonly mode?: TripFormMode;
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
  mode = 'plan',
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
  const saveCorrection = useCorrectDetails(opened?.trip.id ?? '');
  const save = { plan: savePlan, outside: saveOutside, correct: saveCorrection }[mode];
  const isPlan = mode === 'plan';
  const outside = mode === 'outside';
  const corrected = mode === 'correct' ? opened : null;
  const isNew = opened === null && isPlan;

  const form = useZodForm<TripValues, TripOutput>({
    schema: {
      plan: isNew ? newTripSchema : tripInputSchema,
      outside: outsideTripSchema,
      correct: correctDetailsSchema,
    }[mode],
    defaultValues: toValues(opened, day ?? format.today, format.dayTime),
    prepare: (values) => ({
      ...values,
      // A hidden old time must not be saved with a will-call.
      pickupTime: values.willCall ? '' : values.pickupTime,
      windowMinutes: numberOf(values.windowMinutes),
      payerMiles: values.payerMiles.trim().replace(',', '.'),
      escorts: numberOf(values.escorts),
      careAttendants: numberOf(values.careAttendants),
      pickupOdometer: numberOf(values.pickupOdometer),
      dropoffOdometer: numberOf(values.dropoffOdometer),
    }),
  });
  const { register, control } = form;
  const [memberId, payerId, authorizationId, serviceDate, willCall, returnTrip, stops] = useWatch({
    control,
    name: [
      'memberId',
      'payerId',
      'authorizationId',
      'serviceDate',
      'willCall',
      'returnTrip',
      'stops',
    ],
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
      | 'vehicleId'
      | 'noShowReasonId',
    kind: RecordKind,
    onPick?: (id: string) => Promise<void>,
  ) => {
    const required = ['memberId', 'levelOfServiceId', 'noShowReasonId'].includes(name);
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
    type: 'text' | 'date' | 'time' | 'datetime-local' | 'number' = 'text',
    { hint, required = false }: { hint?: string; required?: boolean } = {},
  ) => (
    <Field id={name} label={text.field(name)} required={required} hint={hint} error={problem(name)}>
      <Input type={type} {...fieldAria(name, problem(name), hint)} {...register(name)} />
    </Field>
  );

  const place = (side: 'pickup' | 'dropoff') => (
    <FormSection title={t(`sections.${side}`)} columns={3}>
      {picker(`${side}FacilityId`, 'facilities', (id) => filling.fromFacility(side, id))}
      <div className="col-span-full flex flex-col gap-2">
        {input(`${side}Label`, 'text', { hint: t('labelHint') })}
        <PlaceNames
          onPick={(name) => {
            form.setValue(`${side}Label`, name, { shouldDirty: true });
            onDirtyChange(true);
          }}
        />
      </div>
      <div className="col-span-full">{input(`${side}Address`, 'text', { required: true })}</div>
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
        {corrected !== null && (
          <>
            <p className="text-muted">{t('correct.detailsText')}</p>
            <FormSection title={t('sections.reason')} columns={3}>
              <Field
                id="reason"
                label={t('correct.why')}
                required
                error={problem('reason')}
                className="col-span-full"
              >
                <Input
                  maxLength={300}
                  {...fieldAria('reason', problem('reason'))}
                  {...register('reason')}
                />
              </Field>
            </FormSection>
            {keepsCrew(corrected.trip.status) && (
              <FormSection title={t('sections.done')} columns={3}>
                {corrected.trip.status === 'COMPLETED' && (
                  <>
                    {input('pickedUpAt', 'datetime-local', {
                      required: corrected.done.pickedUpAt !== null,
                    })}
                    {input('droppedOffAt', 'datetime-local', {
                      required: corrected.done.droppedOffAt !== null,
                    })}
                    {input('pickupOdometer', 'number')}
                    {input('dropoffOdometer', 'number')}
                    {corrected.signatures.length === 0 &&
                      input('unsignedReason', 'text', { hint: t('unsignedHint') })}
                  </>
                )}
                {picker('driverId', 'drivers')}
                {picker('vehicleId', 'vehicles')}
                {corrected.trip.status === 'NO_SHOW' && picker('noShowReasonId', 'noShowReasons')}
              </FormSection>
            )}
          </>
        )}
        {corrected === null && (
          <FormSection title={t('sections.who')} columns={3}>
            {picker('memberId', 'members', async (id) => {
              if (await filling.fromMember(id)) {
                setFilled(true);
              }
            })}
            {input('serviceDate', 'date', { required: true })}
            {isNew && (
              <Field id="returnTrip" label={text.field('returnTrip')}>
                <Select id="returnTrip" {...register('returnTrip')}>
                  {RETURN_TRIPS.map((name) => (
                    <option key={name} value={name}>
                      {t(`return.${name}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {isNew && returnTrip === 'TIMED' && input('returnTime', 'time', { required: true })}
            {isNew && returnTrip !== 'NONE' && stops.length > 0 && (
              <p className="text-muted col-span-full text-xs">{t('stops.notBack')}</p>
            )}
            {filled && (
              <p role="status" className="text-muted col-span-full text-xs">
                {t('memberFilled')}
              </p>
            )}
          </FormSection>
        )}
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
        {corrected === null && (
          <FormSection title={t('sections.when')} columns={3}>
            {isPlan && (
              <SwitchField
                className="col-span-full"
                label={t('willCallText')}
                {...register('willCall')}
              />
            )}
            {!willCall && input('pickupTime', 'time', { required: true })}
            {outside && input('dropoffTime', 'time', { required: true })}
            {!willCall && isPlan && input('windowMinutes', 'number', { hint: t('windowHint') })}
            {input('appointmentTime', 'time')}
          </FormSection>
        )}
        {outside && (
          <FormSection title={t('sections.crew')} columns={3}>
            {picker('driverId', 'drivers')}
            {picker('vehicleId', 'vehicles')}
            {input('pickupOdometer', 'number')}
            {input('dropoffOdometer', 'number')}
            {input('unsignedReason', 'text', { hint: t('unsignedHint') })}
          </FormSection>
        )}
        <FormSection title={t('sections.coverage')} columns={3}>
          {picker('levelOfServiceId', 'levelsOfService')}
          {picker('payerId', 'payers')}
          <div>
            {picker('authorizationId', 'authorizations')}
            <AuthorizationHelp
              memberId={memberId}
              payerId={payerId}
              day={serviceDate}
              value={authorizationId}
              isSaved={opened !== null}
              onUse={(id, number) => {
                setNames((known) => ({ ...known, [id]: number }));
                form.setValue('authorizationId', id, { shouldDirty: true });
              }}
            />
          </div>
          {input('payerTripNumber')}
          {input('payerMiles', 'text', { hint: t('milesHint') })}
          {input('escorts', 'number')}
          {input('careAttendants', 'number')}
        </FormSection>
        <FormSection title={t('sections.notes')} columns={3}>
          <Field
            id="notes"
            label={text.field('notes')}
            hint={t('notesHint')}
            error={problem('notes')}
            className="col-span-full"
          >
            <Textarea
              {...fieldAria('notes', problem('notes'), t('notesHint'))}
              {...register('notes')}
            />
          </Field>
        </FormSection>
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
            <Button variant="plain" onClick={onCancel}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="primary" busy={save.isPending}>
              {corrected === null ? t('save') : t('correct.save')}
            </Button>
          </>
        )}
      </footer>
    </form>
  );
}
