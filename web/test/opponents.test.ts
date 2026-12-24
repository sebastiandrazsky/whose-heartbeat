import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import onTest from '../src/core/data/opponents_on_test.json';

test('what the Evidence page says about the stronger opponents on the test births stands in the protocol', () => {
  const protocol = readFileSync(new URL('../../docs/PROTOCOL.md', import.meta.url), 'utf8'),
    share = (v: number) => `${Math.round(v * 100)}%`,
    [low, high] = onTest.model_minus_trees_95.map((v) => Math.round(v * 100)) as [number, number];
  expect(protocol).toContain(
    `the rule noticed ${share(onTest.caught['Patient rule'])} of the wrong seconds, the trees ${share(onTest.caught['Decision trees'])} and the model 58%`,
  );
  expect(protocol).toContain(`goes from ${low} to +${high} points`);
  // The page says that the lead over the trees could be chance. That holds only while the range includes zero.
  expect(low).toBeLessThan(0);
  expect(high).toBeGreaterThan(0);
});
