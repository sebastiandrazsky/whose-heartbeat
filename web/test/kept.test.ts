import { expect, test } from 'vitest';
import type { Decision } from '../src/core/moments';
import { answer, showed, wasShown, whatStays, type Kept } from '../src/ui/kept';

test('what the page says about a changed answer is what the record keeps', () => {
  const mine: Kept = { decision: 'baby' };
  expect(answer('baby', undefined)).toEqual(mine);
  // The AI had answered: the first answer stays, however often it is changed.
  const steps = (['mother', 'neither', 'baby'] as Decision[]).reduce<Kept[]>(
    (all, d) => [...all, answer(d, all.at(-1))],
    [mine],
  );
  expect(steps.map((k) => [k.decision, k.first])).toEqual([
    ['baby', undefined],
    ['mother', 'baby'],
    ['neither', 'baby'],
    ['baby', 'baby'],
  ]);
  expect(whatStays(mine)).toBe('Your first answer stays in the record.');
  // The example is nobody's answer, so nothing is left of it.
  const example: Kept = { ...mine, example: true };
  expect(answer('mother', example)).toEqual({ decision: 'mother' });
  expect(whatStays(example)).toBe('Your answer replaces the example.');
});

test('an answer that came after the electrode’s says so, and an earlier one does not', () => {
  expect(answer('mother', undefined, true)).toEqual({ decision: 'mother', seen: true });
  // Whoever decided first and saw the replay later keeps an answer of their own, also when they change it.
  const mine = answer('mother', undefined),
    changed = answer('baby', mine, true);
  expect(mine).toEqual({ decision: 'mother' });
  expect(changed).toEqual({ decision: 'baby', first: 'mother' });
  // A mark once made stays, and whoever replaces an example has seen the whole finished record.
  expect(answer('baby', answer('mother', undefined, true))).toMatchObject({
    first: 'mother',
    seen: true,
  });
  expect(answer('baby', { ...mine, example: true }, true)).toEqual({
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
