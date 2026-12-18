import { MAX_STOPS } from '@armoosa/contracts';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Controller, useFieldArray, type Path, type UseFormReturn } from 'react-hook-form';
import { Button } from '@/components/button';
import { Field, fieldAria, Input } from '@/components/field';
import { FormSection } from '@/components/form-section';
import { PlaceNames } from '@/components/place-names';
import { ReferencePicker } from '@/features/records/reference-picker';
import type { TripOutput, TripValues } from './trip-form';

export type StopValues = Record<'facilityId' | 'label' | 'address', string>;

interface TripStopsProps {
  readonly form: Pick<
    UseFormReturn<TripValues, unknown, TripOutput>,
    'control' | 'register' | 'setValue'
  >;
  /** Names of the chosen facilities. */
  readonly names: Readonly<Record<string, string>>;
  readonly problem: (name: Path<TripValues>) => string | undefined;
  readonly onFacility: (index: number, id: string, label: string) => void;
  /** A stop was added, moved, named or removed. */
  readonly onChange: () => void;
}

/** The places between pickup and drop-off. */
export function TripStops({
  form: { control, register, setValue },
  names,
  problem,
  onFacility,
  onChange,
}: TripStopsProps) {
  const t = useTranslations('trips');
  const { fields, append, remove, swap } = useFieldArray({ control, name: 'stops' });

  return (
    <FormSection title={t('stops.title')} text={t('stops.text')}>
      {fields.length > 0 && (
        <ol className="col-span-full flex flex-col gap-3">
          {fields.map(({ id: key }, index) => {
            const number = index + 1;
            const facility = `stops.${index}.facilityId` as const;
            const label = `stops.${index}.label` as const;
            const address = `stops.${index}.address` as const;
            return (
              <li key={key} className="border-line rounded-lg border p-4">
                <div className="mb-3 flex items-center gap-1">
                  <h4 className="mr-auto font-medium">{t('stops.one', { number })}</h4>
                  <Button
                    iconOnly
                    variant="quiet"
                    disabled={index === 0}
                    aria-label={t('stops.earlier', { number })}
                    onClick={() => {
                      swap(index, index - 1);
                      onChange();
                    }}
                  >
                    <ChevronUp aria-hidden className="size-4" />
                  </Button>
                  <Button
                    iconOnly
                    variant="quiet"
                    disabled={number === fields.length}
                    aria-label={t('stops.later', { number })}
                    onClick={() => {
                      swap(index, index + 1);
                      onChange();
                    }}
                  >
                    <ChevronDown aria-hidden className="size-4" />
                  </Button>
                  <Button
                    iconOnly
                    variant="quiet"
                    aria-label={t('stops.remove', { number })}
                    onClick={() => {
                      remove(index);
                      onChange();
                    }}
                  >
                    <X aria-hidden className="size-4" />
                  </Button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id={facility} label={t('stops.facility')} error={problem(facility)}>
                    <Controller
                      name={facility}
                      control={control}
                      render={({ field }) => (
                        <ReferencePicker
                          {...fieldAria(facility, problem(facility))}
                          kind="facilities"
                          value={field.value}
                          savedName={names[field.value] ?? ''}
                          required={false}
                          onChange={(id, name) => {
                            field.onChange(id);
                            onChange();
                            onFacility(index, id, name);
                          }}
                        />
                      )}
                    />
                  </Field>
                  <Field
                    id={label}
                    label={t('stops.place')}
                    hint={t('labelHint')}
                    error={problem(label)}
                  >
                    <Input
                      {...fieldAria(label, problem(label), t('labelHint'))}
                      {...register(label)}
                    />
                  </Field>
                  <div className="col-span-full">
                    <PlaceNames
                      onPick={(name) => {
                        setValue(label, name, { shouldDirty: true });
                        onChange();
                      }}
                    />
                  </div>
                  <Field
                    id={address}
                    label={t('stops.address')}
                    required
                    error={problem(address)}
                    className="sm:col-span-2"
                  >
                    <Input {...fieldAria(address, problem(address))} {...register(address)} />
                  </Field>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {fields.length < MAX_STOPS && (
        <Button
          className="justify-self-start"
          onClick={() => {
            append({ facilityId: '', label: '', address: '' });
            onChange();
          }}
        >
          <Plus aria-hidden className="size-4" />
          {t('stops.add')}
        </Button>
      )}
    </FormSection>
  );
}
