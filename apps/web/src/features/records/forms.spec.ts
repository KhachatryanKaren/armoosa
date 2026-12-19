import { RECORD_KINDS, recordDefinition } from '@armoosa/contracts';
import { WEEKDAYS } from '@armoosa/domain';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import messages from '../../../messages/en.json';
import { fieldsOf, fromFormValues, RECORD_FORMS, toFormValues } from './forms';
import { JOINED } from './joined';
import { SECTIONS } from './sections';

describe.each(RECORD_KINDS)('form of %s', (kind) => {
  const { shape } = recordDefinition(kind).input;
  const fields = fieldsOf(kind);

  it('has every field of the API exactly once', () => {
    expect(fields.map(({ name }) => name).sort()).toEqual(Object.keys(shape).sort());
  });

  it('shows only known columns and never a secret one', () => {
    const { columns, counted = [] } = RECORD_FORMS[kind];
    const { counted: countedByApi = [] } = recordDefinition(kind);
    expect(counted.map(({ name }) => name)).toEqual(countedByApi);
    expect(countedByApi.filter((name) => !(name in messages.fields))).toEqual([]);
    const secret = recordDefinition(kind).secret ?? [];
    const known = [...Object.keys(shape), ...countedByApi];
    const shown = columns.flatMap((name) => JOINED[name]?.fields ?? [name]);
    expect(shown.filter((name) => !known.includes(name) || secret.includes(name))).toEqual([]);
    const labels = columns.map((name) => JOINED[name]?.label ?? name);
    expect(labels.filter((name) => !(name in messages.fields))).toEqual([]);
  });

  it('has a text for every section, field and choice', () => {
    const choices = fields.flatMap(({ name, options = [] }) => {
      const schema = shape[name];
      return schema instanceof z.ZodEnum ? schema.options.map(String) : options;
    });
    if (fields.some(({ type }) => type === 'weekdays')) {
      choices.push(...WEEKDAYS);
    }
    const missing = [
      ...RECORD_FORMS[kind].sections.filter(({ title }) => !(title in messages.recordSections)),
      ...fields.filter(({ name }) => !(name in messages.fields)),
      ...choices.filter((value) => !(value in messages.choices)),
    ];
    expect(missing).toEqual([]);
    expect(messages.recordKinds).toHaveProperty(kind);
  });

  it('uses the right control for lists, links and switches', () => {
    for (const { name, type } of fields) {
      const schema = shape[name];
      expect(type === 'choice', name).toBe(schema instanceof z.ZodEnum);
      expect(type === 'check', name).toBe(schema instanceof z.ZodBoolean);
      expect(type === 'reference', name).toBe(name in (recordDefinition(kind).references ?? {}));
    }
  });

  it('is on exactly one page', () => {
    const pages = Object.values(SECTIONS).filter((kinds: readonly string[]) =>
      kinds.includes(kind),
    );
    expect(pages).toHaveLength(1);
  });
});

describe('form values', () => {
  it('turns empty and typed texts into API values', () => {
    const values = {
      ...toFormValues('maintenance'),
      service: ' Oil ',
      odometer: '1200',
      cost: '89.9',
    };
    expect(fromFormValues('maintenance', values)).toMatchObject({
      service: 'Oil',
      odometer: 1200,
      cost: '89.9',
      nextDueOn: null,
      vehicleId: null,
      notes: '',
    });
  });

  it('keeps the values of an opened record', () => {
    const item = { name: 'Two chairs', vehicleId: 'a', ambulatorySeats: 2, maxOccupancy: 4 };
    expect(
      fromFormValues('vehicleConfigurations', toFormValues('vehicleConfigurations', item)),
    ).toMatchObject(item);
  });

  it('keeps several choices as one text', () => {
    expect(toFormValues('authorizations').ambulanceConditions).toEqual([]);
    const saved = { ambulanceConditions: 'NEEDS_AMBULANCE,BED_CONFINED' };
    const values = toFormValues('authorizations', saved);
    expect(values.ambulanceConditions).toEqual(['NEEDS_AMBULANCE', 'BED_CONFINED']);
    expect(fromFormValues('authorizations', values)).toMatchObject(saved);
    expect(fromFormValues('authorizations', toFormValues('authorizations'))).toMatchObject({
      ambulanceConditions: '',
      ambulanceReason: 'NO_AMBULANCE',
      isOwnNumber: false,
    });
  });

  it('keeps the chosen weekdays', () => {
    expect(toFormValues('runSchedules').weekdays).toEqual([]);
    const values = toFormValues('runSchedules', { weekdays: ['MON', 'FRI'] });
    expect(fromFormValues('runSchedules', values).weekdays).toEqual(['MON', 'FRI']);
  });

  it('shows the breaks of a night run in the order of the shift', () => {
    expect(toFormValues('runs').breaks).toEqual([]);
    const saved = { startTime: '19:00', breaks: ['01:00-01:15', '22:00-22:30'] };
    const values = toFormValues('runs', saved);
    expect(values.breaks).toEqual(['22:00-22:30', '01:00-01:15']);
    expect(fromFormValues('runs', values).breaks).toEqual(values.breaks);
  });

  it('does not turn a wrong number into an empty value', () => {
    const values = { ...toFormValues('fuel'), odometer: '12x' };
    expect(fromFormValues('fuel', values).odometer).toBeNaN();
  });
});
