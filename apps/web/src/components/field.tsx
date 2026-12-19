import { ChevronDown, Search } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { classes } from './classes';

export const controlClass =
  'border-line bg-surface placeholder:text-muted/70 aria-invalid:border-danger min-h-10 w-full rounded-lg border px-3 py-1.5 disabled:opacity-60';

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
      <label htmlFor={id} className="font-semibold">
        {label}
        {required && (
          <span aria-hidden className="text-danger">
            {' *'}
          </span>
        )}
      </label>
      {children}
      <FieldNote id={id} hint={hint} error={error} />
    </div>
  );
}

/** The error, or else the hint. */
export function FieldNote({ id, hint, error }: Pick<FieldProps, 'id' | 'hint' | 'error'>) {
  const text = error ?? hint;
  return (
    text !== undefined && (
      <p
        id={`${id}-note`}
        className={classes('text-xs', error === undefined ? 'text-muted' : 'text-danger')}
      >
        {text}
      </p>
    )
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
  return (
    <span className={classes('relative block w-full', className)}>
      <select
        className={classes(
          controlClass,
          'appearance-none truncate pr-9',
          // Nothing is chosen yet, or everything is shown.
          "has-[option[value='']:checked]:text-muted [&_option]:text-ink",
        )}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="text-muted pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
      />
    </span>
  );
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

interface SearchInputProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

/** The search field over a list, with its magnifier. */
export function SearchInput({ label, value, onChange }: SearchInputProps) {
  return (
    <div className="relative w-full max-w-xs">
      <Search
        aria-hidden
        className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        className="pl-9"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/** A switch with its name, for yes or no in a form. */
export function SwitchField({ label, className, ...props }: Omit<CheckboxProps, 'type'>) {
  return (
    <label className={classes('flex min-h-10 cursor-pointer items-center gap-2.5', className)}>
      <Switch {...props} />
      <span className="font-medium">{label}</span>
    </label>
  );
}

/** An on/off control. Put it inside a label that names it. */
export function Switch({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <span className={classes('relative inline-flex shrink-0', className)}>
      <input type="checkbox" role="switch" className="peer sr-only" {...props} />
      <span
        aria-hidden
        className="bg-line peer-checked:bg-accent peer-focus-visible:outline-accent h-6 w-11 rounded-full transition-colors peer-disabled:opacity-55 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2"
      />
      <span
        aria-hidden
        className="bg-surface pointer-events-none absolute top-0.5 left-0.5 size-5 rounded-full shadow-sm transition-transform peer-checked:translate-x-5"
      />
    </span>
  );
}
