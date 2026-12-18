'use client';

import { Ellipsis, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { buttonClasses } from './button';
import { classes } from './classes';

/** A small square button in a row of a table. */
export const rowButton = buttonClasses('quiet', 'size-9 shrink-0');

/**
 * The last cell of a row. It stays visible while the table is moved sideways. Its line is a shadow,
 * because a border of a cell would move away with the table.
 */
export const ACTIONS_CELL =
  'md:bg-surface md:sticky md:right-0 md:z-1 md:w-0 md:py-1.5! md:shadow-[inset_1px_0_var(--color-line)]';

interface RowMenuProps {
  readonly label: string;
  readonly children: ReactNode;
}

/** More than a menu of this height never opens downwards at the end of the screen. */
const ROOM = 240;
const GAP = 4;

/**
 * More things to do with one row. The browser shows it above everything, closes it with Escape or
 * a click next to it, and gives the keyboard back to the button.
 */
export function RowMenu({ label, children }: RowMenuProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    // Otherwise it would stay in its place while the row moves away.
    const close = () => menu.current?.hidePopover();
    window.addEventListener('scroll', close, { capture: true, once: true });
    window.addEventListener('resize', close, { once: true });
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        title={label}
        aria-label={label}
        className={rowButton}
      >
        <Ellipsis aria-hidden className="size-4" />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="border-line bg-surface text-ink fixed inset-auto m-0 min-w-52 rounded-xl border p-1.5 text-left shadow-xl"
        onBeforeToggle={({ newState, currentTarget: { style } }) => {
          if (newState === 'open' && button.current !== null) {
            const place = button.current.getBoundingClientRect();
            const opensUp = place.bottom + ROOM > window.innerHeight && place.top > ROOM;
            style.right = `${document.documentElement.clientWidth - place.right}px`;
            style.top = opensUp ? 'auto' : `${place.bottom + GAP}px`;
            style.bottom = opensUp ? `${window.innerHeight - place.top + GAP}px` : 'auto';
            setIsOpen(true);
          }
        }}
        // Not earlier: the browser gives the keyboard back only while the links still exist.
        onToggle={({ newState }) => setIsOpen(newState === 'open')}
      >
        {isOpen && children}
      </div>
    </>
  );
}

interface RowMenuLinkProps {
  readonly href: string;
  readonly icon: LucideIcon;
  readonly isDanger?: boolean;
  readonly children: ReactNode;
}

export function RowMenuLink({ href, icon: Icon, isDanger = false, children }: RowMenuLinkProps) {
  return (
    <Link
      href={href}
      scroll={false}
      prefetch={false}
      className={classes(
        'flex min-h-10 items-center gap-3 rounded-lg px-3 font-medium whitespace-nowrap',
        isDanger ? 'text-danger hover:bg-danger-soft' : 'hover:bg-canvas',
      )}
      onClick={({ currentTarget }) =>
        currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
      }
    >
      <Icon aria-hidden className={classes('size-4', !isDanger && 'text-muted')} />
      {children}
    </Link>
  );
}
