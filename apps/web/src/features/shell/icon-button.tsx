export const iconButton =
  'text-muted hover:bg-canvas hover:text-ink relative grid size-9 shrink-0 place-items-center rounded-lg transition-colors';

/** The red number on an icon of the top bar. */
export function Count({ count, label }: { count: number; label: string }) {
  return (
    count > 0 && (
      <span className="bg-danger text-surface absolute -top-0.5 -right-1 min-w-5 rounded-full px-1 text-center text-[0.6875rem] leading-5 font-bold tabular-nums">
        {count > 9 ? '9+' : count}
        <span className="sr-only">{` ${label}`}</span>
      </span>
    )
  );
}
