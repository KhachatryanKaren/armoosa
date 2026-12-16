import { CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { classes } from './classes';

const TONES = {
  neutral: 'bg-canvas text-muted',
  good: 'bg-accent-soft text-accent',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={classes(
        'inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONES[tone],
      )}
    >
      {/* Good and neutral are both grey, so the dot makes the difference. */}
      {tone === 'good' && (
        <span
          aria-hidden
          className="mr-1.5 inline-block size-1.5 rounded-full bg-current align-middle"
        />
      )}
      {children}
    </span>
  );
}

/** A message inside a page or form. Errors are read aloud at once. */
export function Notice({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={classes(
        'rounded-md px-3.5 py-2.5',
        tone === 'good' && 'flex items-start gap-2.5',
        TONES[tone],
      )}
    >
      {tone === 'good' ? (
        <>
          <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0">{children}</div>
        </>
      ) : (
        children
      )}
    </div>
  );
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-hidden className="flex flex-col gap-3 p-4">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="bg-line/60 h-5 animate-pulse rounded" />
      ))}
    </div>
  );
}

interface EmptyStateProps {
  readonly title: string;
  readonly text?: string;
  readonly children?: ReactNode;
}

export function EmptyState({ title, text, children }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <p className="text-base font-medium">{title}</p>
      {text !== undefined && <p className="text-muted max-w-sm">{text}</p>}
      {children !== undefined && <div className="mt-2">{children}</div>}
    </div>
  );
}
