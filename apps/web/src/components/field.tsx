import type { ComponentProps, ReactNode } from 'react';
import { classes } from './classes';

export const controlClass =
  'border-line bg-surface placeholder:text-muted/70 aria-invalid:border-danger min-h-9 w-full rounded-md border px-3 py-1.5 disabled:opacity-60';

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly required?: boolean;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  readonly className?: string;
  readonly children: ReactNode;
}

/** Label, control, hint and error. The control should use `fieldAria` with the same id. */
export function Field({ id, label, required, hint, error, className, children }: FieldProps) {
  return (
    <div className={classes('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="font-medium">
        {label}
        {required && (
          <span aria-hidden className="text-danger">
            {' *'}
          </span>
        )}
      </label>
      {children}
      {error !== undefined ? (
        <p id={`${id}-note`} className="text-danger text-xs">
          {error}
        </p>
      ) : (
        hint !== undefined && (
          <p id={`${id}-note`} className="text-muted text-xs">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** Connects a control with its label, hint and error for screen readers. */
export function fieldAria(id: string, error: string | undefined, hint?: string) {
  return {
    id,
    'aria-invalid': error !== undefined || undefined,
    'aria-describedby': error !== undefined || hint !== undefined ? `${id}-note` : undefined,
  } as const;
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={classes(controlClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea rows={3} className={classes(controlClass, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={classes(controlClass, className)} {...props} />;
}

interface CheckboxProps extends ComponentProps<'input'> {
  readonly label: ReactNode;
}

export function Checkbox({ label, className, ...props }: CheckboxProps) {
  return (
    <label className={classes('flex min-h-9 items-center gap-2.5', className)}>
      <input type="checkbox" className="accent-accent size-4 shrink-0" {...props} />
      <span>{label}</span>
    </label>
  );
}
