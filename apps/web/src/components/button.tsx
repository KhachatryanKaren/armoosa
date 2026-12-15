import type { ComponentProps } from 'react';
import { classes } from './classes';

const VARIANTS = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover',
  secondary: 'border border-line bg-surface hover:bg-canvas',
  quiet: 'text-muted hover:bg-accent-soft hover:text-ink',
  danger: 'border border-danger text-danger hover:bg-danger-soft',
};

interface ButtonProps extends ComponentProps<'button'> {
  readonly variant?: keyof typeof VARIANTS;
  readonly busy?: boolean;
  /** A square button for a single icon. Give it an `aria-label`. */
  readonly iconOnly?: boolean;
}

export function Button({
  variant = 'secondary',
  busy = false,
  iconOnly = false,
  type = 'button',
  disabled,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className={classes(
        'inline-flex min-h-9 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-55',
        iconOnly ? 'w-9 shrink-0' : 'px-3.5',
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
