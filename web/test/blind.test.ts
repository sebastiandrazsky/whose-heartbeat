import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { MixupNet, type ModelManifest } from '../src/core/net';
import { HZ, parseFhrm, type Recording } from '../src/core/recording';
import { Session } from '../src/core/session';
import { checkAll, type Reading } from '../src/core/run';
import type { Library } from '../src/core/store';

/**
 * What the model cannot know. A real design birth goes through the shipped network, and then the hidden parts of the
 * file are changed: the electrode on the baby, and everything that had not been recorded yet. No answer may move.
 */
const bytes = (path: string): ArrayBuffer => {
  const b = readFileSync(new URL(path, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const json = <T>(path: string): T => JSON.parse(new TextDecoder().decode(bytes(path))) as T;
const data = '../public/data/',
  manifest = json<ModelManifest>(`${data}model.json`),
  weights = bytes(`${data}model.bin`),
  { policy } = json<Library>(`${data}library.json`);
const file = bytes('./fixtures/design-birth.fhrm'),
  LATE = manifest.delay + 3;

const read = (r: Recording, from = 0, until = r.seconds) =>
  checkAll(new MixupNet(manifest, weights, 0), policy, r, from, until);
const said = (all: Reading[], from: number, until: number) =>
  all.slice(from, until).map((x) => `${x.p} ${x.verdict} ${x.motherAge}`);

/** The same file with the chosen fields overwritten by other plausible numbers from second `from` on. */
function changed(fields: ('belt' | 'electrode' | 'mother' | 'toco')[], from = 0): Recording {
  const copy = file.slice(0),
    v = new DataView(copy, 4),
    n = v.byteLength / 8;
  for (let i = from * HZ; i < n; i++) {
    const other = 4 * (60 + ((i * 37) % 120));
    if (fields.includes('belt')) v.setUint16(i * 8, other, true);
    if (fields.includes('electrode')) v.setUint16(i * 8 + 2, other, true);
    if (fields.includes('mother')) v.setUint16(i * 8 + 4, other, true);
    if (fields.includes('toco')) v.setUint8(i * 8 + 6, other % 200);
  }
  return parseFhrm(copy);
}

/** The same recording with the mother's sensor taken off at second 900. */
const silent = (r: Recording): Recording => ({
  ...r,
  mother: r.mother.map((v, i) => (i < 900 * HZ ? v : 0)),
});

describe('what the model cannot know', () => {
  const original = parseFhrm(file),
    N = original.seconds;
  let full: Reading[];
  beforeAll(() => {
    full = read(original);
  }, 60_000);

  test('the excerpt is a fair one: gaps, flags, doubts and quiet seconds all occur', () => {
    for (const v of ['no-signal', 'not-the-baby', 'cannot-tell', 'no-mixup-found'] as const)
      expect(full.filter((x) => x.verdict === v).length).toBeGreaterThan(20);
    expect(original.electrode.some((x) => x > 0)).toBe(true);
  });

  test('changing the electrode on the baby changes no answer', () => {
    const other = changed(['electrode']);
    expect(Array.from(other.electrode)).not.toEqual(Array.from(original.electrode));
    expect(said(read(other), 0, N)).toEqual(said(full, 0, N));
    expect(said(read({ ...original, electrode: new Float32Array(N * HZ) }), 0, N)).toEqual(said(full, 0, N));
  }, 60_000);

  test(`changing everything recorded more than ${LATE} seconds after a second does not change the answer about it`, () => {
    for (const t of [400, 777, 1111]) {
      const other = changed(['belt', 'electrode', 'mother', 'toco'], t + LATE + 1);
      expect(said(read(other, 0, t + 1), 0, t + 1)).toEqual(said(full, 0, t + 1));
      // The test can see a leak: numbers from inside the allowed time do matter.
      expect(said(read(changed(['belt', 'mother'], t - 5), 0, t + 1), 0, t + 1)).not.toEqual(
        said(full, 0, t + 1),
      );
    }
  }, 90_000);

  test('the same holds after jumping to a later moment', () => {
    const other = changed(['belt', 'electrode', 'mother', 'toco'], 1200 + LATE + 1);
    expect(said(read(other, 1150, 1201), 1150, 1201)).toEqual(said(full, 1150, 1201));
  }, 60_000);

  test('taking her sensor off changes nothing that was already said, and no electrode fills the gap', () => {
    const off = silent(original),
      answers = read(off);
    expect(said(answers, 0, 900 - LATE)).toEqual(said(full, 0, 900 - LATE));
    expect(said(read(silent(changed(['electrode']))), 0, N)).toEqual(said(answers, 0, N));
    const later = answers.slice(900 + policy.motherSilent + 1);
    expect(later.some((x) => x.verdict === 'no-mixup-found')).toBe(false);
  }, 60_000);

  test('the shown number, too, is the one a monitor could have shown at that second', () => {
    const all = new Session(original, manifest.delay, policy);
    for (let s = 5; s < N; s += 3)
      expect(
        new Session(parseFhrm(file.slice(0, 4 + (s + 1) * HZ * 8)), manifest.delay, policy).screenAt(s),
      ).toBe(all.screenAt(s));
  }, 60_000);
});
