import type { ReactNode } from 'react';

/** A question in the footer of a form, with its answers as buttons. */
export function Question({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div role="alert" className="flex w-full flex-wrap items-center justify-end gap-2">
      <p className="mr-auto font-medium">{text}</p>
      {children}
    </div>
  );
}
