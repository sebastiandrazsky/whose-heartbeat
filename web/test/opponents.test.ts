import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('what the protocol says about the other methods on the test births is the stored result', () => {
  const later = JSON.parse(read('results/opponents_test.json')) as {
      same_false_flags: { caught: Record<string, number> }[];
      model_minus: Record<string, [number, number]>;
    },
    { caught } = later.same_false_flags[0]!,
    protocol = read('docs/PROTOCOL.md'),
    share = (who: string) => `${Math.round(caught[who]! * 100)}%`,
    [low, high] = later.model_minus['Decision trees']!.map((v) => Math.round(v * 100)) as [number, number];
  expect(protocol).toContain(
    `the rule noticed ${share('Patient rule')} of the wrong seconds, the trees ${share('Decision trees')} and the model ${share('This model')}`,
  );
  expect(protocol).toContain(`goes from ${low} to +${high} points`);
  // The page shows this range. While it includes zero, no text may call the lead over the trees certain.
  expect(low).toBeLessThan(0);
  expect(high).toBeGreaterThan(0);
});
