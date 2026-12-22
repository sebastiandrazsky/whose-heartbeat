import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { MixupNet } from '../src/core/net';
import { dropHolds, HZ, type Recording } from '../src/core/recording';
import { checkAll, readAlong, type Reading } from '../src/core/run';
import type { Policy } from '../src/core/verdict';

const at = (f: string) => new URL(`./fixtures/${f}`, import.meta.url);
const manifest = JSON.parse(readFileSync(at('parity.json'), 'utf8')).manifest;
const raw = readFileSync(at('parity.bin')), weights = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
const net = () => new MixupNet(manifest, weights), policy: Policy = { flag: 0.5, doubt: 0.1, motherSilent: 60 };

/** Made-up numbers with gaps, frozen values and a sensor that comes and goes. Before the clean-up that the app does. */
function noise(seconds: number): { belt: Float32Array; mother: Float32Array; toco: Float32Array } {
  let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const belt = new Float32Array(seconds * HZ), mother = belt.slice(), toco = belt.slice();
  let frozen = 0;
  for (let i = 0; i < belt.length; i++) {
    if (frozen === 0 && random() < 0.004) frozen = 6 + Math.floor(random() * 30);
    if (frozen > 0) { frozen--; belt[i] = belt[i - 1] ?? 140; } else belt[i] = random() < 0.02 ? 0 : 130 + 25 * Math.sin(i / 300) + 6 * random();
    mother[i] = Math.floor(i / 900) % 3 === 1 ? 0 : 85 + 10 * Math.sin(i / 500);
    toco[i] = 20 + 18 * Math.sin(i / 160);
  }
  return { belt, mother, toco };
}
const upTo = (n: ReturnType<typeof noise>, samples: number): Recording => ({ belt: dropHolds(n.belt.slice(0, samples)), mother: n.mother.slice(0, samples), toco: n.toco.slice(0, samples), electrode: new Float32Array(samples), seconds: Math.floor(samples / HZ) });
const same = (a: Reading, b: Reading) => { expect(a.verdict).toBe(b.verdict); expect(Math.min(a.motherAge, 1e6)).toBe(Math.min(b.motherAge, 1e6)); if (Number.isNaN(b.p)) expect(a.p).toBeNaN(); else expect(a.p).toBeCloseTo(b.p, 4); };

describe('reading along', () => {
  const numbers = noise(2400), whole = upTo(numbers, numbers.belt.length), full = checkAll(net(), policy, whole);

  test('an answer never needs anything recorded more than 18 seconds after the second it is about', () => {
    for (const t of [700, 811, 933, 1044, 1200, 1311]) same(checkAll(net(), policy, upTo(numbers, (t + 1 + 18) * HZ), t, t + 1)[t], full[t]);
  }, 60_000);

  test('starting in the middle gives the same answers as listening from the beginning', () => {
    const late = checkAll(net(), policy, whole, 1700, 1760);
    for (let t = 1700; t < 1760; t++) same(late[t], full[t]);
  }, 60_000);

  test('reading in slices gives the same answers, and stops when told to', async () => {
    const out: Reading[] = [], live = new AbortController();
    expect(await readAlong(net(), policy, whole, out, live.signal, { until: 400 })).toBe(true);
    expect(out.length).toBe(400); for (let t = 0; t < 400; t += 7) same(out[t], full[t]);
    const cut: Reading[] = [], job = readAlong(net(), policy, whole, cut, live.signal); live.abort();
    expect(await job).toBe(false); expect(cut.length).toBeLessThan(200);
  }, 60_000);
});
