import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { classes } from '@/components/classes';
import { Panel } from '@/components/layout';

interface BoxProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly count?: number | undefined;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}

export function Box({ icon: Icon, title, count, aside, children }: BoxProps) {
  return (
    <Panel className="overflow-hidden">
      <header className="border-line flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-5 py-2.5">
        <h2 className="flex items-center gap-2.5 text-base font-semibold">
          <Icon aria-hidden className="text-accent size-4.5 shrink-0" />
          {title}
          {count !== undefined && (
            <span className="bg-canvas min-w-6 rounded-full px-2 text-center text-xs leading-5 tabular-nums">
              {count}
            </span>
          )}
        </h2>
        {aside}
      </header>
      {children}
    </Panel>
  );
}

interface OpenRowProps {
  readonly summary: ReactNode;
  readonly isOpen?: boolean;
  readonly children: ReactNode;
}

/** A row that shows more when somebody opens it. */
export function OpenRow({ summary, isOpen = false, children }: OpenRowProps) {
  return (
    <details open={isOpen} className="group">
      <summary
        className={classes(
          'hover:bg-canvas/60 flex cursor-pointer list-none items-center gap-3 px-5 py-3.5',
          '[&::-webkit-details-marker]:hidden',
        )}
      >
        <ChevronRight
          aria-hidden
          className="text-muted size-4 shrink-0 transition-transform group-open:rotate-90"
        />
        {summary}
      </summary>
      {children}
    </details>
  );
}
