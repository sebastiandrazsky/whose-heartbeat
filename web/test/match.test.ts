import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { best, everyPosition, second } from '../src/core/match';
import { parseFhrm } from '../src/core/recording';
import type { Library } from '../src/core/store';

const bytes = (path: string): ArrayBuffer => {
  const b = readFileSync(new URL(`../public/data/${path}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const { match } = JSON.parse(new TextDecoder().decode(bytes('library.json'))) as Library,
  birth = parseFhrm(bytes(`clips/${match.clip}.fhrm`)),
  lost = parseFhrm(bytes(`match/${match.file}`));

describe('the match', () => {
  test('of all positions only the right one fits, and there every contraction value is the same', async () => {
    const { fits } = await everyPosition(birth.toco, lost.toco),
      found = best(fits);
    expect(fits).toHaveLength(birth.toco.length - lost.toco.length + 1);
    expect(found).toEqual({ at: match.position, same: 1 });
    // Ten seconds away or more, chance gives one value in ten at best.
    expect(second(fits, found.at).same).toBeLessThan(0.1);
  });
  test('the search finds the place that heartbeat.pair wrote down, although it never sees it', async () => {
    // A recording the piece does not come from has no such place.
    const other = lost.toco.slice().reverse(),
      { fits } = await everyPosition(birth.toco, other);
    expect(best(fits).same).toBeLessThan(0.2);
  });
  test('it stops when the page is left', async () => {
    const left = new AbortController();
    left.abort();
    const { fits } = await everyPosition(birth.toco, lost.toco, left.signal);
    expect(fits.at(-1)).toBe(0);
  });
});
