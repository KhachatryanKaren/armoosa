import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { classes } from './classes';

interface FileDropProps {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly hint: string;
  /** Endings that the window of the computer offers, for example `.xlsx,.csv`. */
  readonly accept?: string;
  readonly disabled?: boolean;
  readonly onFile: (file: File) => void;
}

/** A place to choose one file, or to drop it. */
export function FileDrop({ icon: Icon, label, hint, accept, disabled, onFile }: FileDropProps) {
  const [isOver, setIsOver] = useState(false);
  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        const file = event.dataTransfer.files[0];
        if (file !== undefined && disabled !== true) {
          onFile(file);
        }
      }}
      className={classes(
        'focus-within:outline-accent flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center focus-within:outline-2 focus-within:outline-offset-2',
        isOver ? 'border-accent bg-accent-soft' : 'border-line hover:bg-canvas',
      )}
    >
      <Icon aria-hidden className="text-accent size-8" />
      <span className="font-medium">{label}</span>
      <span className="text-muted text-xs">{hint}</span>
      <input
        type="file"
        accept={accept}
        className="sr-only"
        disabled={disabled}
        onChange={({ target }) => {
          const file = target.files?.[0];
          // The same file can be chosen again after it was corrected.
          target.value = '';
          if (file !== undefined) {
            onFile(file);
          }
        }}
      />
    </label>
  );
}
