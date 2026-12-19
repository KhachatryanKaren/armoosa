import { SIGNATURE_SIZE } from '@armoosa/domain';
import { classes } from './classes';

interface DrawingProps {
  readonly drawing: string;
  readonly label: string;
  readonly className?: string;
}

/** A signature that somebody has drawn on a screen. */
export function Drawing({ drawing, label, className }: DrawingProps) {
  return (
    <svg
      viewBox={`0 0 ${SIGNATURE_SIZE.width} ${SIGNATURE_SIZE.height}`}
      role="img"
      aria-label={label}
      className={classes('fill-none stroke-current', className)}
      strokeWidth={6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={drawing} />
    </svg>
  );
}
