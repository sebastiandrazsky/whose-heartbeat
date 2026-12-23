import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LEAST, truthOf } from '../src/core/moments';
import { MixupNet } from '../src/core/net';
import { parseFhrm } from '../src/core/recording';
import { checkAll } from '../src/core/run';
import { Session } from '../src/core/session';
import type { Library } from '../src/core/store';
import { filled, FINISHED } from '../src/ui/example';

// The eleven births of the site, read by the networks of the site.
const data = new URL('../public/data/', import.meta.url),
  json = (f: string) => JSON.parse(readFileSync(new URL(f, data), 'utf8'));
const library = json('library.json') as Library,
  manifest = json('model.json'),
  raw = readFileSync(new URL('model.bin', data)),
  weights = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;

test('in every listed moment the second that is shown fits the sentence above it', () => {
  let listed = 0,
    slow = 0;
  for (const c of library.clips) {
    const file = readFileSync(new URL(`clips/${c.file}`, data)),
      recording = parseFhrm(
        file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
      ),
      net = new MixupNet(manifest, weights, c.model);
    const s = new Session(
        recording,
        manifest.delay,
        library.policy,
        checkAll(net, library.policy, recording),
      ),
      deaf = s.deaf();
    for (const m of s.moments().filter((x) => x.sure || deaf)) {
      const k = s.check(m),
        kind = truthOf(k),
        where = `${c.id} at ${m.from}`;
      listed++;
      expect(k.at, where).toBeGreaterThanOrEqual(m.from);
      expect(k.at, where).toBeLessThan(m.to);
      if (k.read < LEAST) continue;
      if (kind === 'wrong' || kind === 'part') expect(Math.abs(k.screen - k.baby), where).toBeGreaterThan(19);
      if (kind === 'right') expect(Math.abs(k.screen - k.baby), where).toBeLessThan(9);
      if (k.slow >= 5 && (kind === 'wrong' || kind === 'part')) {
        slow++;
        expect(k.baby, where).toBeLessThan(110);
        expect(k.screen, where).toBeGreaterThanOrEqual(110);
        expect(Math.abs(k.baby - k.slowAt), where).toBeLessThan(25);
      }
    }
  }
  expect(listed).toBeGreaterThan(100);
  expect(slow).toBeGreaterThan(20);
}, 120_000);

const recorded = (id: string) => {
  const file = readFileSync(new URL(`clips/${library.clips.find((c) => c.id === id)!.file}`, data));
  return parseFhrm(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
};
test('the slow heart was most likely not counted twice: the numbers the first page names are in the recording', () => {
  const { belt, electrode, mother } = recorded('DopMHRTrain0157'),
    values = (line: Float32Array, from: number, to: number) =>
      [...line.slice(from * 4, to * 4)].filter((v) => v > 0);
  expect(Math.round(values(electrode, 7160, 7161)[0]!)).toBe(61);
  // The baby came back to about 100 at 1:59:26 and from 1:59:30 to 1:59:32. The screen stayed near 130.
  const back = [...values(electrode, 7166, 7167), ...values(electrode, 7170, 7173)],
    screen = [...values(belt, 7166, 7167), ...values(belt, 7170, 7173)];
  expect(back.length).toBeGreaterThan(8);
  expect(Math.min(...back)).toBeGreaterThan(91);
  expect(Math.max(...back)).toBeLessThan(105);
  expect(Math.min(...screen)).toBeGreaterThan(120);
  expect(Math.max(...screen)).toBeLessThan(134);
  expect(values(mother, 7165, 7166)[0]).toBe(134);
});

test('the example fills every stretch of its birth, and nothing someone has decided', () => {
  const [, query] = FINISHED.split('?'),
    id = new URLSearchParams(query).get('birth')!,
    recording = recorded(id),
    net = new MixupNet(manifest, weights, library.clips.find((c) => c.id === id)!.model),
    s = new Session(recording, manifest.delay, library.policy, checkAll(net, library.policy, recording)),
    list = s.moments().filter((m) => m.sure),
    all = [...list, ...s.outside(list).stretches.map((g) => ({ ...g, at: g.from }))].sort(
      (a, b) => a.from - b.from,
    );
  const said = filled(id, new Map(), all);
  expect(all.map((m) => said.get(m.from)?.decision)).toEqual([
    'mother',
    'mother',
    'unclear',
    'mother',
    'neither',
    'neither',
    'changed',
    'mother',
    'mother',
    'mother',
    'mother',
    'mother',
  ]);
  // Where the electrode can check, no example says something else.
  const checked = all.map((m) => [truthOf(s.check(m)), said.get(m.from)!.decision]);
  expect(checked.filter(([truth]) => truth !== 'none')).toEqual([
    ['part', 'changed'],
    ['wrong', 'mother'],
    ['part', 'mother'],
    ['part', 'mother'],
  ]);
  // The record of this birth names three stretches, and every slow second has its place in the sentence below.
  const slow = all.filter((m) => s.check(m).slow >= LEAST),
    n = s.slow(slow);
  expect(n.hidden).toBe(slow.reduce((k, m) => k + s.check(m).slow, 0));
  expect(n).toEqual({
    read: 878,
    slow: 187,
    low: 32,
    none: 43,
    hidden: 76,
    brief: 12,
    near: 24,
    stretches: 3,
  });
  expect(s.beyond(list)).toEqual([36, 418]);
  expect([...said.values()].every((k) => k.example)).toBe(true);
  const own = new Map([[all[0]!.from, { at: 1, decision: 'baby' as const }]]),
    both = filled(id, own, all);
  expect(both.get(all[0]!.from)).toEqual({ at: 1, decision: 'baby' });
  expect(both.size).toBe(all.length);
  expect(own.size).toBe(1);
  expect(filled('another birth', new Map(), all).size).toBe(0);
});
