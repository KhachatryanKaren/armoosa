import { expect, it } from 'vitest';
import { isMyWork } from './dispatchers.js';

it.each([
  ['nobody is responsible', [], [], true],
  ['the driver is mine', [], ['me'], true],
  ['the driver is of another person', [], ['other'], false],
  ['the trip is mine, the driver is not', ['me'], ['other'], true],
  ['the driver is mine, the trip is not', ['other'], ['me'], false],
])('decides whose work it is: %s', (_, own, inherited, expected) => {
  expect(isMyWork(own, inherited, 'me')).toBe(expected);
});
