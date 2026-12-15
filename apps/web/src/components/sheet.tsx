'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface SheetProps {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** A panel over the page. It opens when it is rendered and asks to close through `onClose`. */
export function Sheet({ title, closeLabel, onClose, children }: SheetProps) {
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
      className="bg-surface border-line m-0 ml-auto h-dvh max-h-none w-full max-w-2xl border-l p-0 shadow-xl"
    >
      <div className="flex h-full flex-col">
        <header className="border-line flex items-center justify-between gap-4 border-b px-5 py-3.5">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="text-muted hover:text-ink hover:bg-canvas -mr-2 rounded-md p-2"
          >
            <X aria-hidden className="size-5" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
