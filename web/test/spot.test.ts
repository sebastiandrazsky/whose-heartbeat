import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { brokeOff, spedUp, stageAt } from '../src/core/clues';
import { MixupNet } from '../src/core/net';
import { parseFhrm, type Recording } from '../src/core/recording';
import { checkAll } from '../src/core/run';
import { Session } from '../src/core/session';
import type { Library } from '../src/core/store';
import { LESSON, OPEN, ROUNDS } from '../src/ui/spot';

// What the practice page says about its births has to be what the recordings and the networks of the site say.
const data = new URL('../public/data/', import.meta.url),
  library = JSON.parse(readFileSync(new URL('library.json', data), 'utf8')) as Library,
  manifest = JSON.parse(readFileSync(new URL('model.json', data), 'utf8')),
  raw = readFileSync(new URL('model.bin', data)),
  weights = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer,
  clip = (id: string) => library.clips.find((c) => c.id === id)!;

function read(id: string, gone: ('mother' | 'toco' | 'electrode')[] = []): Session {
  const file = readFileSync(new URL(`clips/${id}.fhrm`, data)),
    recording: Recording = parseFhrm(
      file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
    );
  for (const g of gone) recording[g] = new Float32Array(recording[g].length);
  const net = new MixupNet(manifest, weights, clip(id).model);
  return new Session(recording, manifest.delay, library.policy, checkAll(net, library.policy, recording));
}
const tally = (s: Session, [a, z]: [number, number]) => ({
  flagged: s
    .drawn()
    .slice(a, z)
    .filter((d) => d === 'likely').length,
  unsure: s
    .drawn()
    .slice(a, z)
    .filter((d) => d === 'unclear').length,
  alarm: [...s.alarm.slice(a, z)].filter(Boolean).length,
});

test('the electrode confirms the answer of every round', () => {
  const expected = [
    { ...{ flagged: 37, unsure: 2, alarm: 30 }, screen: 121, baby: 81, stage: 'second' },
    { ...{ flagged: 0, unsure: 0, alarm: 0 }, screen: 86, baby: 87, stage: 'first' },
    { ...{ flagged: 10, unsure: 16, alarm: 0 }, screen: 0, baby: 0, stage: 'second' },
  ];
  ROUNDS.forEach((r, k) => {
    const s = read(r.clip),
      [from, to] = r.judge,
      c = s.check({ from, to, at: r.at }),
      n = s.numbers(r.at),
      want = expected[k];
    expect(c.read, r.clip).toBeGreaterThan(20);
    if (r.truth !== 'baby') {
      expect(c.wrong / c.read, r.clip).toBeGreaterThan(0.9);
      expect(n.screen - n.baby, r.clip).toBeGreaterThan(20);
      expect(n.baby, r.clip).toBeLessThan(110);
      expect(brokeOff(s, from - 60, to), r.clip).not.toBeNull();
    } else {
      expect(c.wrong, r.clip).toBe(0);
      expect(Math.abs(n.screen - n.baby), r.clip).toBeLessThan(8);
      expect(brokeOff(s, from, to), r.clip).toBeNull();
    }
    if (want.screen) expect([n.screen, n.baby], r.clip).toEqual([want.screen, want.baby]);
    expect(tally(s, r.judge), r.clip).toEqual({
      flagged: want.flagged,
      unsure: want.unsure,
      alarm: want.alarm,
    });
    expect(stageAt(from, clip(r.clip).secondStage), r.clip).toBe(want.stage);
  });
}, 200_000);

test('the round that stays open: her pulse or the baby’s slow heart counted twice, and no sensor can say which', () => {
  const r = ROUNDS[2],
    s = read(r.clip),
    { mother, belt } = s.recording;
  // Inside the stretch her sensor gives nothing or an impossible 240, so the alarm has nothing to compare.
  const inside = mother.slice(r.judge[0] * 4, r.judge[1] * 4);
  expect(inside.some((v) => v > 238)).toBe(true);
  expect(inside.some((v) => v > 0 && v < 238)).toBe(false);
  let last = 0;
  for (let i = (r.judge[0] - 20) * 4; i < r.judge[0] * 4; i++) if (mother[i] > 0) last = mother[i];
  const first = belt.slice(r.judge[0] * 4, r.judge[1] * 4).find((v) => v > 0)!;
  expect(Math.abs(last - first)).toBeLessThan(5);
  expect(Math.round(last)).toBe(116);
  // The monitor's number is about double the electrode's in most of these seconds.
  const { electrode } = s.recording,
    twice: number[] = [];
  for (let i = r.judge[0] * 4; i < r.judge[1] * 4; i++)
    if (belt[i] > 0 && electrode[i] > 0) twice.push(belt[i] / electrode[i]);
  twice.sort((a, b) => a - b);
  expect(twice[twice.length >> 1]).toBeGreaterThan(2);
  expect(twice[twice.length >> 1]).toBeLessThan(2.25);
  const n = s.numbers(r.at);
  expect([n.screen, n.baby], r.why[0]).toEqual([149, 75]);
}, 60_000);

test('no electrode gives a number in the stretch that nobody can check', () => {
  const s = read(OPEN.clip),
    [a, z] = OPEN.judge;
  let last = 0;
  for (let i = 0; i < a * 4; i++) if (s.recording.electrode[i] > 0) last = i / 4;
  expect(s.recording.electrode.slice(a * 4, z * 4).some((v) => v > 0)).toBe(false);
  expect(Math.round((a - last) / 60)).toBeGreaterThanOrEqual(10);
  expect(tally(s, OPEN.judge)).toMatchObject({ flagged: 94, alarm: 38 });
}, 60_000);

test('taking a sensor away changes the answer as the page says', () => {
  const of = (...gone: ('mother' | 'toco' | 'electrode')[]) => tally(read(LESSON.clip, gone), LESSON.judge);
  expect(of()).toEqual({ flagged: 29, unsure: 2, alarm: 3 });
  // The AI never sees the electrode, so nothing may change without it.
  expect(of('electrode')).toEqual({ flagged: 29, unsure: 2, alarm: 3 });
  expect(of('toco')).toEqual({ flagged: 10, unsure: 21, alarm: 3 });
  const alone = read(LESSON.clip, ['mother']);
  expect(tally(alone, LESSON.judge)).toEqual({ flagged: 0, unsure: 31, alarm: 0 });
  // The network itself still suspects them. The rule of the site turns that into "unsure".
  expect(alone.readings.slice(...LESSON.judge).filter((r) => r.p > library.policy.flag)).toHaveLength(30);
}, 200_000);

test('a break in the line counts only when the belt comes back at another number', () => {
  const made = (belt: number[]) =>
    new Session(
      {
        seconds: belt.length / 4,
        belt: Float32Array.from(belt),
        mother: new Float32Array(belt.length),
        toco: new Float32Array(belt.length),
        electrode: new Float32Array(belt.length),
      } as Recording,
      manifest.delay,
      library.policy,
      [],
    );
  const row = (v: number, seconds: number) => Array<number>(seconds * 4).fill(v);
  expect(brokeOff(made([...row(130, 30), ...row(0, 4), ...row(100, 30)]), 34, 60)).toEqual({
    at: 30,
    jump: -30,
    quiet: 4,
  });
  // A silence that began long before the stretch counts from the last number the belt gave.
  expect(brokeOff(made([...row(133, 30), ...row(0, 33), ...row(175, 30)]), 63, 90)).toEqual({
    at: 30,
    jump: 42,
    quiet: 33,
  });
  expect(brokeOff(made([...row(0, 60), ...row(100, 30)]), 60, 90)).toBeNull();
  expect(brokeOff(made([...row(130, 30), ...row(0, 4), ...row(125, 30)]), 34, 60)).toBeNull();
  expect(brokeOff(made([...row(130, 30), ...row(0, 1), ...row(90, 30)]), 31, 60)).toBeNull();
});

test('a number speeds up when it is 15 beats higher for 15 seconds', () => {
  const made = (belt: number[]) =>
      new Session(
        {
          seconds: belt.length / 4,
          belt: Float32Array.from(belt),
          mother: new Float32Array(belt.length),
          toco: new Float32Array(belt.length),
          electrode: new Float32Array(belt.length),
        } as Recording,
        manifest.delay,
        library.policy,
        [],
      ),
    row = (v: number, seconds: number) => Array<number>(seconds * 4).fill(v);
  expect(spedUp(made([...row(120, 30), ...row(135, 15)]), 30, 45)).toBe(true);
  expect(spedUp(made([...row(120, 30), ...row(135, 14)]), 30, 44)).toBe(false);
  expect(spedUp(made([...row(120, 30), ...row(134, 40)]), 30, 70)).toBe(false);
  expect(spedUp(made([...row(150, 30), ...row(120, 40)]), 30, 70)).toBe(false);
  // A baby’s heart that recovers from a dip rises too. That is no acceleration.
  expect(spedUp(made([...row(85, 30), ...row(128, 40)]), 30, 70)).toBe(false);
  expect(spedUp(made([...row(85, 10), ...row(112, 30), ...row(130, 40)]), 40, 80)).toBe(false);
});

test('the stage of labour is said only where the data set notes it', () => {
  expect(stageAt(10, null)).toBeNull();
  expect(stageAt(10, undefined)).toBeNull();
  expect([stageAt(10, 11), stageAt(11, 11)]).toEqual(['first', 'second']);
  expect(library.clips.filter((c) => c.secondStage != null)).toHaveLength(8);
});
