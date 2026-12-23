import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { FeatureStream } from '../src/core/features';
import { MixupNet, type ModelManifest } from '../src/core/net';
import { parseFhrm } from '../src/core/recording';
import { checkAll } from '../src/core/run';
import type { Library } from '../src/core/store';

const at = (f: string) => new URL(`./fixtures/${f}`, import.meta.url);
const fx = JSON.parse(readFileSync(at('parity.json'), 'utf8'));
const bytes = (url: URL): ArrayBuffer => {
  const b = readFileSync(url);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const weights = bytes(at('parity.bin'));

test('the browser computes the same inputs and answers as the training code, on a made-up recording', () => {
  const stream = new FeatureStream(),
    net = new MixupNet(fx.manifest, weights);
  let worstInput = 0,
    worstAnswer = 0;
  for (let s = 0; s < fx.toco.length; s++) {
    const x = stream.push(fx.belt.slice(s * 4, s * 4 + 4), fx.mother.slice(s * 4, s * 4 + 4), fx.toco[s]);
    const row = fx.rows.indexOf(s);
    if (row >= 0)
      fx.features[row].forEach((v: number, i: number) => {
        const d = Math.abs(v - x[i]);
        if (d > 1e-3) console.log('input', s, i, v, x[i]);
        worstInput = Math.max(worstInput, d);
      });
    worstAnswer = Math.max(worstAnswer, Math.abs(net.push(x) - fx.p[s]));
  }
  expect(worstInput).toBeLessThan(1e-3);
  expect(worstAnswer).toBeLessThan(1e-3);
});

test('the six networks of the site give the same answers in the browser as in the training code, on 25 minutes of a real design birth', () => {
  const data = (f: string) => new URL(`../public/data/${f}`, import.meta.url),
    json = <T>(url: URL) => JSON.parse(readFileSync(url, 'utf8')) as T;
  const manifest = json<ModelManifest>(data('model.json')),
    shipped = bytes(data('model.bin')),
    { policy } = json<Library>(data('library.json')),
    recording = parseFhrm(bytes(at('design-birth.fhrm'))),
    expected = Object.values(json<Record<string, number[]>>(at('shipped.json')));
  expect(expected).toHaveLength(manifest.count);
  expect(recording.seconds).toBe(25 * 60);
  expected.forEach((python, index) => {
    const here = checkAll(new MixupNet(manifest, shipped, index), policy, recording),
      shown = here.flatMap((r, s) => (Number.isNaN(r.p) ? [] : [s]));
    expect(python).toHaveLength(recording.seconds);
    expect(shown.length).toBeGreaterThan(600);
    expect(Math.max(...shown.map((s) => Math.abs(here[s].p - python[s])))).toBeLessThan(1e-3);
    // Both sides of the threshold occur, so this is no comparison of zeros.
    for (const flagged of [true, false])
      expect(shown.filter((s) => here[s].p > policy.flag === flagged).length).toBeGreaterThan(20);
  });
}, 120_000);
