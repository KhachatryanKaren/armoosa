export const OVERVIEW_BOXES = ['PROBLEMS', 'TODAY', 'FLEET', 'PICKUPS', 'DEADLINES'] as const;
export type OverviewBoxName = (typeof OVERVIEW_BOXES)[number];

export interface OverviewBox {
  readonly name: OverviewBoxName;
  readonly isShown: boolean;
  /** The whole width of the page. The others stand side by side on a large screen. */
  readonly isWide: boolean;
}

const NARROW: readonly OverviewBoxName[] = ['PICKUPS', 'DEADLINES'];

/** The boxes as a person arranged them. A box that is newer than their choice comes at the end. */
export function arrangeBoxes(chosen: readonly OverviewBox[]): OverviewBox[] {
  const missing = OVERVIEW_BOXES.filter((name) => !chosen.some((box) => box.name === name));
  return [
    ...chosen,
    ...missing.map((name) => ({ name, isShown: true, isWide: !NARROW.includes(name) })),
  ];
}

/** Puts one box at another place. The others keep their order. */
export function moveBox(
  boxes: readonly OverviewBox[],
  name: OverviewBoxName,
  place: number,
): OverviewBox[] {
  const moved = boxes.find((box) => box.name === name);
  if (moved === undefined || place < 0 || place >= boxes.length) {
    return [...boxes];
  }
  return boxes.filter((box) => box !== moved).toSpliced(place, 0, moved);
}
