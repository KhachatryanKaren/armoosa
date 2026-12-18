import { Info } from 'lucide-react';

interface InfoHintProps {
  /** Of the text, so the control can name it as its description. */
  readonly id: string;
  readonly label: string;
  readonly text: string;
}

/** A small sign that explains a label while the mouse, the finger or the keyboard is on it. */
export function InfoHint({ id, label, text }: InfoHintProps) {
  return (
    <span className="group relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        className="text-muted hover:text-ink -my-1.5 p-1.5"
      >
        <Info aria-hidden className="size-4" />
      </button>
      <span
        id={id}
        role="tooltip"
        className="bg-ink text-surface pointer-events-none invisible absolute bottom-full left-1/2 z-10 mb-1 w-max max-w-60 -translate-x-1/2 rounded-lg px-3 py-2 text-xs font-normal shadow-lg group-focus-within:visible group-hover:visible"
      >
        {text}
      </span>
    </span>
  );
}
