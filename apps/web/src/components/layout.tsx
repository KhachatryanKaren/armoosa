import type { ReactNode } from 'react';
import { classes } from './classes';

interface PageProps {
  /** Read by screen readers. On the screen the tabs and controls of a page say enough. */
  readonly title: string;
  readonly text?: string;
  /** Links to the other parts of the page, above the first row. */
  readonly tabs?: ReactNode;
  /** Search and filters, on the left of the first row. */
  readonly toolbar?: ReactNode;
  /** Buttons, on the right of the first row. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

/** `false` or `null` when the person may not use any of it. */
const isShown = (node: ReactNode) => node !== undefined && node !== null && node !== false;

export function Page({ title, text, tabs, toolbar, actions, children }: PageProps) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 p-4 md:p-8">
      {tabs}
      <header
        className={classes(
          'flex flex-wrap items-center gap-2',
          !isShown(toolbar) && !isShown(actions) && 'sr-only',
        )}
      >
        <div className="sr-only">
          <h1>{title}</h1>
          {text !== undefined && <p>{text}</p>}
        </div>
        {toolbar}
        {isShown(actions) && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={classes(
        'border-line bg-surface rounded-2xl border shadow-xs shadow-black/3',
        className,
      )}
    >
      {children}
    </section>
  );
}
