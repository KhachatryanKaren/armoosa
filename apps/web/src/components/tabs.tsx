import Link from 'next/link';
import { classes } from './classes';

interface Tab {
  readonly name: string;
  readonly label: string;
  readonly href: string;
}

interface TabsProps {
  readonly label: string;
  readonly tabs: readonly Tab[];
  readonly current: string;
}

/** Many tabs do not fit on a phone, and the open one can be far to the right. */
function showTab(link: HTMLAnchorElement | null): void {
  const row = link?.parentElement;
  if (link != null && row != null) {
    row.scrollLeft = link.offsetLeft - row.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
  }
}

/** Links to the parts of one page. The address says which one is open. */
export function Tabs({ label, tabs, current }: TabsProps) {
  return (
    <nav
      aria-label={label}
      className="border-line bg-surface flex max-w-full gap-1 self-start overflow-x-auto rounded-xl border p-1 [scrollbar-width:none]"
    >
      {tabs.map(({ name, label: text, href }) => (
        <Link
          key={name}
          ref={name === current ? showTab : undefined}
          href={href}
          scroll={false}
          aria-current={name === current ? 'page' : undefined}
          className={classes(
            'rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap transition-colors',
            name === current
              ? 'bg-accent text-accent-ink'
              : 'text-muted hover:bg-hover hover:text-ink',
          )}
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}
