import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { FeatureStream } from '../src/core/features';
import { MixupNet } from '../src/core/net';

const at = (f: string) => new URL(`./fixtures/${f}`, import.meta.url);
const fx = JSON.parse(readFileSync(at('parity.json'), 'utf8'));
const raw = readFileSync(at('parity.bin'));
const weights = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;

test('the browser computes the same inputs and answers as the training code', () => {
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
