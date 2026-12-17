import { describe, expect, it } from 'vitest';
import { arrangeBoxes, moveBox, OVERVIEW_BOXES, type OverviewBox } from './overview.js';

const names = (boxes: readonly OverviewBox[]) => boxes.map(({ name }) => name);

describe('the boxes of the overview', () => {
  it('are all shown before a person chooses', () => {
    const boxes = arrangeBoxes([]);
    expect(names(boxes)).toEqual(OVERVIEW_BOXES);
    expect(boxes.every(({ isShown }) => isShown)).toBe(true);
  });

  it('keep the choice, and a newer box comes at the end', () => {
    const chosen = arrangeBoxes([])
      .filter(({ name }) => name !== 'TODAY')
      .map((box) => ({ ...box, isShown: false }))
      .reverse();
    const boxes = arrangeBoxes(chosen);
    expect(boxes.slice(0, 4)).toEqual(chosen);
    expect(boxes.slice(4)).toEqual([{ name: 'TODAY', isShown: true, isWide: true }]);
  });

  it('move to another place, but not out of the list', () => {
    const boxes = arrangeBoxes([]);
    expect(names(moveBox(boxes, 'TODAY', 2))).toEqual([
      'ROUTES',
      'TRIPS',
      'TODAY',
      'ATTENTION',
      'FLEET',
    ]);
    expect(names(moveBox(boxes, 'FLEET', 0))[0]).toBe('FLEET');
    expect(moveBox(boxes, 'TODAY', -1)).toEqual(boxes);
    expect(moveBox(boxes, 'FLEET', 5)).toEqual(boxes);
  });
});
