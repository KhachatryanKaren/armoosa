import type { ReactNode } from 'react';
import { classes } from './classes';

interface PageProps {
  readonly title: string;
  readonly text?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

export function Page({ title, text, actions, children }: PageProps) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {text !== undefined && <p className="text-muted mt-1 max-w-2xl">{text}</p>}
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={classes(
        'border-line bg-surface rounded-xl border shadow-xs shadow-black/3',
        className,
      )}
    >
      {children}
    </section>
  );
}
