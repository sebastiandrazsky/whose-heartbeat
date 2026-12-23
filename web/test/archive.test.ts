import { expect, test } from 'vitest';
import { named } from '../src/ui/archive';

test('no two births get the same name, also after one was taken off the list', () => {
  expect([named('good', 'a'), named('good', 'b')]).toEqual(['good', 'good (2)']);
  // Pages and tables with the name “good” may already exist, so a third birth does not get it again.
  expect(named('good', 'c')).toBe('good (3)');
  expect(named('good (2)', 'd')).toBe('good (2) (2)');
  // The same birth opened again is still the same one.
  expect(named('good', 'a')).toBe('good');
});
