import { fieldProblems } from '@armoosa/contracts';
import { set, useForm, type DefaultValues, type FieldValues, type Path } from 'react-hook-form';
import type { z } from 'zod';
import { ApiError } from './api-client';

interface ZodFormOptions<Values extends FieldValues, Output> {
  readonly schema: z.ZodType<Output>;
  readonly defaultValues: DefaultValues<Values>;
  /** Turns the texts of the form into the values that the schema expects. */
  readonly prepare?: (values: Values) => unknown;
}

/** A form checked by the same schema as the API. Error messages are problem codes. */
export function useZodForm<Values extends FieldValues, Output extends FieldValues>({
  schema,
  defaultValues,
  prepare = (values) => values,
}: ZodFormOptions<Values, Output>) {
  const form = useForm<Values, unknown, Output>({
    defaultValues,
    resolver: (values) => {
      const result = schema.safeParse(prepare(values));
      if (result.success) {
        return { values: result.data, errors: {} };
      }
      const errors = {};
      for (const [field, code] of Object.entries(fieldProblems(result.error.issues))) {
        // Nested for fields in lists, such as `stops.0.address`.
        set(errors, field, { type: code, message: code });
      }
      return { values: {}, errors: errors as never };
    },
  });

  /** Shows problems found by the API next to their fields. */
  const showApiProblems = (error: unknown) => {
    if (error instanceof ApiError) {
      for (const [field, code] of Object.entries(error.fields)) {
        form.setError(field as Path<Values>, { type: code, message: code });
      }
    }
  };
  return { ...form, showApiProblems };
}
