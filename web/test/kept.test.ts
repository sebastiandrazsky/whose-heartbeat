import { expect, test } from 'vitest';
import type { Decision } from '../src/core/moments';
import { answer, showed, wasShown, whatStays, type Kept } from '../src/ui/kept';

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

test('an answer that came after the electrode’s says so, and an earlier one does not', () => {
  expect(answer('mother', 7, undefined, true)).toEqual({ at: 7, decision: 'mother', seen: true });
  // Whoever decided first and saw the replay later keeps an answer of their own, also when they change it.
  const mine = answer('mother', 7, undefined),
    changed = answer('baby', 9, mine, true);
  expect(mine).toEqual({ at: 7, decision: 'mother' });
  expect(changed).toEqual({ at: 7, decision: 'baby', first: 'mother' });
  // A mark once made stays, and whoever replaces an example has seen the whole finished record.
  expect(answer('baby', 9, answer('mother', 7, undefined, true))).toMatchObject({
    first: 'mother',
    seen: true,
  });
  expect(answer('baby', 9, { ...mine, example: true }, true)).toEqual({
    at: 7,
    decision: 'baby',
    seen: true,
  });
});

test('what was on the screen before is remembered for each birth, and grows with the replay', () => {
  expect(wasShown('a')).toBe(false);
  showed('a', 100, 161);
  expect([wasShown('a', 90, 100), wasShown('a', 90, 101), wasShown('a', 160, 200)]).toEqual([
    false,
    true,
    true,
  ]);
  expect(wasShown('a', 161, 200)).toBe(false);
  showed('a', 100, 400);
  showed('a', 120, 130);
  expect([wasShown('a', 399, 500), wasShown('a', 400, 500), wasShown('b')]).toEqual([true, false, false]);
});
