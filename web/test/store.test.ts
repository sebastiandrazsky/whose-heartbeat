import { expect, test } from 'vitest';
import { together } from '../src/core/store';

test('the time of several readings counts every moment once, and no wait between them', () => {
  expect(together([])).toBe(0);
  // Three at once, one of them inside another.
  expect(
    together([
      [0, 4000],
      [0, 1000],
      [500, 5000],
    ]),
  ).toBe(5000);
  // One was read alone a minute later, whatever the order in the list.
  expect(
    together([
      [60_000, 61_000],
      [0, 4000],
    ]),
  ).toBe(5000);
});
