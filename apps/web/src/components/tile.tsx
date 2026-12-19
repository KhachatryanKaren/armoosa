import { classes } from './classes';
import { Panel } from './layout';

interface TileProps {
  readonly label: string;
  readonly value: string;
  readonly aside?: string;
  readonly isBad?: boolean;
}

/** One important figure. Put it in a `dl`. */
export function Tile({ label, value, aside, isBad = false }: TileProps) {
  return (
    <Panel className="px-4 py-3">
      <dt className="text-muted text-xs font-semibold">{label}</dt>
      <dd className="mt-0.5 flex items-baseline justify-between gap-3 tabular-nums">
        <span className={classes('text-xl font-semibold', isBad && 'text-danger')}>{value}</span>
        {aside !== undefined && <span className="text-danger font-medium">{aside}</span>}
      </dd>
    </Panel>
  );
}
