import { expect, test } from 'vitest';
import type { Decision } from '../src/core/moments';
import { answer, whatStays, type Kept } from '../src/ui/kept';

test('what the page says about a changed answer is what the record keeps', () => {
  const mine: Kept = { at: 7, decision: 'baby' };
  for (const checked of [true, false]) {
    expect(answer('baby', 7, undefined, checked)).toEqual(mine);
    const kept = answer('mother', 9, mine, checked);
    // The second stays the one of the first look.
    expect([kept.at, kept.decision]).toEqual([7, 'mother']);
    expect(whatStays(mine, checked)).toBe(
      kept.first ? 'Your first answer stays in the record.' : 'Your new answer replaces the first one.',
    );
  }
  // The electrode had answered: the first answer stays, however often it is changed.
  const steps = (['mother', 'neither', 'baby'] as Decision[]).reduce<Kept[]>(
    (all, d) => [...all, answer(d, 9, all.at(-1), true)],
    [mine],
  );
  expect(steps.map((k) => k.first)).toEqual([undefined, 'baby', 'baby', 'baby']);
  // No electrode could answer, or nobody had answered yet: nothing is left of it.
  expect(answer('mother', 9, mine, false)).toEqual({ at: 7, decision: 'mother' });
  const example: Kept = { ...mine, example: true };
  expect(answer('mother', 9, example, true)).toEqual({ at: 7, decision: 'mother' });
  expect(whatStays(example, true)).toBe('Your answer replaces the example.');
});
