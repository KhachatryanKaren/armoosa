import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { classes } from './classes';

interface FormSectionProps {
  readonly title: string;
  readonly text?: string;
  /** Three only in a wide window. */
  readonly columns?: 2 | 3;
  /** Drivers and passengers never see these fields. */
  readonly isPrivate?: boolean;
  readonly children: ReactNode;
}

/** A part of a form, with a small title over a line. */
export function FormSection({
  title,
  text,
  columns = 2,
  isPrivate = false,
  children,
}: FormSectionProps) {
  return (
    <section>
      <h3 className="text-muted border-line mb-4 flex items-center gap-2 border-b pb-2 text-xs font-semibold tracking-wider uppercase">
        {isPrivate && <Lock aria-hidden className="size-3.5" />}
        {title}
      </h3>
      {text !== undefined && <p className="text-muted -mt-1 mb-3 text-xs">{text}</p>}
      <div className={classes('grid gap-4 sm:grid-cols-2', columns === 3 && 'md:grid-cols-3')}>
        {children}
      </div>
    </section>
  );
}
