'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { classes } from './classes';

const WIDTHS = { small: 'md:max-w-160', medium: 'md:max-w-3xl', large: 'md:max-w-220' } as const;

interface SheetProps {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  /** `side` covers one edge of the screen, for the menu on a phone. */
  readonly variant?: 'window' | 'side';
  /** `small` for two fields in a row, `large` for three. */
  readonly size?: keyof typeof WIDTHS;
  readonly children: ReactNode;
}

/** A panel over the page. It opens when it is rendered and asks to close through `onClose`. */
export function Sheet({
  title,
  closeLabel,
  onClose,
  variant = 'window',
  size = 'medium',
  children,
}: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Otherwise the browser starts on the close button.
    element?.querySelector<HTMLElement>('form input, form select, form textarea')?.focus();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        // The browser closes the panel by force when Escape is pressed again and again.
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
      onClose={({ currentTarget }) => {
        // Closed by the browser, for example with the back button of a phone.
        if (!currentTarget.open) {
          currentTarget.showModal();
          onClose();
        }
      }}
      className={classes(
        'bg-surface p-0 shadow-2xl',
        variant === 'side'
          ? 'border-line m-0 ml-auto h-dvh max-h-none w-full max-w-sm border-l'
          : 'm-auto h-dvh max-h-none w-full max-w-none md:h-fit md:max-h-[min(48rem,calc(100dvh-4rem))] md:w-[calc(100%-3rem)] md:rounded-2xl',
        variant === 'window' && WIDTHS[size],
      )}
    >
      <div
        className={classes(
          'flex flex-col',
          variant === 'side' ? 'h-full' : 'h-full md:h-auto md:max-h-[inherit]',
        )}
      >
        <header className="border-line flex items-center justify-between gap-4 border-b px-6 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="text-muted hover:text-ink hover:bg-canvas -mr-2 rounded-lg p-2"
          >
            <X aria-hidden className="size-5" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
