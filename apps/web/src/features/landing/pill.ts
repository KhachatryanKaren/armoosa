import { classes } from '@/components/classes';

const VARIANTS = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover',
  dark: 'bg-ink text-surface hover:opacity-85',
};

/** The round buttons of the public pages. */
export const pill = (variant: keyof typeof VARIANTS, size: string): string =>
  classes(
    'inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap transition',
    size,
    VARIANTS[variant],
  );
