import { useStored, writeStored } from '@/lib/browser-storage';

/** Every printer takes the paper a little differently, so each computer has its own offset. */
const KEY = 'claim-form-offset';
export const MOST_OFFSET = 10;

/** Millimeters to the right and down. */
export interface PrintOffset {
  readonly right: number;
  readonly down: number;
}

const limited = (value: number) =>
  Number.isFinite(value) ? Math.min(MOST_OFFSET, Math.max(-MOST_OFFSET, value)) : 0;

export function parseOffset(stored: string | null): PrintOffset {
  const [right, down] = (stored ?? '').split(' ').map(Number);
  return { right: limited(right ?? 0), down: limited(down ?? 0) };
}

export const usePrintOffset = (): PrintOffset => parseOffset(useStored(KEY));

export const savePrintOffset = ({ right, down }: PrintOffset): void =>
  writeStored(KEY, `${limited(right)} ${limited(down)}`);
