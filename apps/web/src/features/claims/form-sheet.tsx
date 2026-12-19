import type { FormMark } from '@armoosa/domain';
import { classes } from '@/components/classes';
import type { PrintOffset } from './print-offset';

/** Where the first print position of the form begins, in inches from the left edge of the paper. */
const LEFT = 0.25;

const left = (column: number) => `${LEFT + (column - 1) / 10}in`;
const top = (line: number) => `${(line - 1) / 6}in`;

/** The first text of each box. Boxes 24, 33a and 33b have no room for a label above them. */
function labelsOf(marks: readonly FormMark[]): FormMark[] {
  const labels = new Map<string, FormMark>();
  for (const mark of marks) {
    if (!['', '24', '33a', '33b'].includes(mark.box) && !labels.has(mark.box)) {
      labels.set(mark.box, mark);
    }
  }
  return [...labels.values()];
}

interface FormSheetProps {
  readonly marks: readonly FormMark[];
  readonly offset: PrintOffset;
  readonly className?: string;
}

/**
 * One sheet with the text for the red form. Its size and places are in inches, because they must
 * be the same on every screen and printer. The numbers of the boxes are only on the screen.
 */
export function FormSheet({ marks, offset, className }: FormSheetProps) {
  return (
    <div
      className={classes(
        'claim-sheet relative h-[11in] w-[8.5in] shrink-0 overflow-hidden bg-white text-black',
        className,
      )}
    >
      <div
        className="absolute inset-0 print:translate-x-(--right) print:translate-y-(--down)"
        style={{ '--right': `${offset.right}mm`, '--down': `${offset.down}mm` } as object}
      >
        {labelsOf(marks).map(({ box, line, column }) => (
          <span
            key={box}
            aria-hidden
            className="absolute font-sans text-[7pt] leading-[calc(1in/6)] text-neutral-400 print:hidden"
            // The titles of section 24 are in one row.
            style={{ left: left(column), top: top(box.startsWith('24') ? 44 : line - 1) }}
          >
            {box}
          </span>
        ))}
        {marks.map(({ line, column, text }) => (
          <span
            key={`${line} ${column}`}
            className="claim-text absolute whitespace-pre"
            style={{ left: left(column), top: top(line) }}
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
