import { expect, test } from 'vitest';
import type { Decision } from '../src/core/moments';
import { answer, whatStays, type Kept } from '../src/ui/kept';

test('what the page says about a changed answer is what the record keeps', () => {
  const mine: Kept = { at: 7, decision: 'baby' };
  expect(answer('baby', 7, undefined)).toEqual(mine);
  // The AI had answered: the first answer stays, however often it is changed. The second stays the one of the first look.
  const steps = (['mother', 'neither', 'baby'] as Decision[]).reduce<Kept[]>(
    (all, d) => [...all, answer(d, 9, all.at(-1))],
    [mine],
  );
  expect(steps.map((k) => [k.at, k.decision, k.first])).toEqual([
    [7, 'baby', undefined],
    [7, 'mother', 'baby'],
    [7, 'neither', 'baby'],
    [7, 'baby', 'baby'],
  ]);
  expect(whatStays(mine)).toBe('Your first answer stays in the record.');
  // The example is nobody's answer, so nothing is left of it.
  const example: Kept = { ...mine, example: true };
  expect(answer('mother', 9, example)).toEqual({ at: 7, decision: 'mother' });
  expect(whatStays(example)).toBe('Your answer replaces the example.');
});
