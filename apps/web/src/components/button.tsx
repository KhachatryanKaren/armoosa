import type { ComponentProps } from 'react';
import { classes } from './classes';

const VARIANTS = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover font-semibold shadow-xs',
  secondary: 'border border-line bg-surface hover:bg-canvas',
  /** Next to the main button, for the way out. */
  plain: 'hover:bg-canvas',
  quiet: 'text-muted hover:bg-accent-soft hover:text-ink',
  danger: 'border border-danger text-danger hover:bg-danger-soft',
};

interface ButtonProps extends ComponentProps<'button'> {
  readonly variant?: keyof typeof VARIANTS;
  readonly busy?: boolean;
  /** A square button for a single icon. Give it an `aria-label`. */
  readonly iconOnly?: boolean;
}

/** The look of a button, also for a link that leads to the next step. */
export const buttonClasses = (variant: keyof typeof VARIANTS, size: string): string =>
  classes(
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:opacity-55',
    size,
    VARIANTS[variant],
  );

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
        buttonClasses(variant, iconOnly ? 'min-h-9 w-9 shrink-0' : 'min-h-9 px-3.5'),
        className,
      )}
      {...props}
    />
  );
}
