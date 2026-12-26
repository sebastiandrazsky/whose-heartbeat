import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LEAST, fits, truthOf } from '../src/core/moments';
import { isLow } from '../src/core/verdict';
import { MixupNet } from '../src/core/net';
import { parseFhrm, type Recording } from '../src/core/recording';
import { checkAll } from '../src/core/run';
import { Session } from '../src/core/session';
import type { Library } from '../src/core/store';
import { filled, FINISHED, OFFERED, UNSEEN } from '../src/ui/example';
import { count, lastStretch, silence, spoken } from '../src/ui/tail';

// The eleven births of the site, read by the networks of the site.
const data = new URL('../public/data/', import.meta.url),
  json = (f: string) => JSON.parse(readFileSync(new URL(f, data), 'utf8'));
const library = json('library.json') as Library,
  manifest = json('model.json'),
  raw = readFileSync(new URL('model.bin', data)),
  weights = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;

/** Every birth is read once, for the first two tests together. */
const births = new Map<string, Session>();
function birth(id: string): Session {
  if (!births.has(id)) {
    const recording = recorded(id),
      net = new MixupNet(manifest, weights, library.clips.find((c) => c.id === id)!.model),
      answers = checkAll(net, library.policy, recording);
    births.set(id, new Session(recording, manifest.delay, library.policy, answers));
  }
  return births.get(id)!;
}

test('in every listed moment the second that is shown fits the sentence above it', () => {
  let listed = 0,
    slow = 0;
  for (const c of library.clips) {
    const s = birth(c.id),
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
}, 400_000);

test('the answer to a listed moment and the count below it never contradict each other', () => {
  let unsure = 0;
  for (const c of library.clips) {
    const s = birth(c.id),
      deaf = s.deaf();
    for (const m of s.moments().filter((x) => x.sure || deaf)) {
      const where = `${c.id} at ${m.from}`,
        n = count(s, m.from, m.to),
        says = s.about(m.at, s.check(m).at).headline;
      if (says.endsWith('?')) continue;
      if (says.startsWith('Likely')) expect(n.flagged, where).toBeGreaterThan(0);
      // Here the review counts the unsure seconds instead of saying that none was flagged.
      if (!n.flagged) {
        expect(m.sure, where).toBe(false);
        expect(n.unsure, where).toBeGreaterThan(0);
        unsure++;
      }
    }
  }
  expect(unsure).toBeGreaterThan(0);
}, 400_000);

test('what the lists of the eleven births hold is stored in results/demo_list.json', async () => {
  const n = {
    what: 'Counted by web/test/births.test.ts from the answers the demo ships, for the lists as they are first shown. `npx vitest run births -u` in web/ writes this file again. A stretch is left out if the electrode shows the screen wrong for at least 15 seconds outside every listed moment.',
    births: library.clips.length,
    moments: 0,
    the_electrode_can_judge: 0,
    stretches_left_out: 0,
    minutes: 0,
    minutes_on_the_list: 0,
    minutes_marked_cannot_tell: 0,
    five_minute_marks: { look_again: 0, cannot_tell: 0, no_mixup_found: 0 },
  };
  let seconds = 0,
    held = 0,
    open = 0;
  for (const c of library.clips) {
    const s = birth(c.id),
      deaf = s.deaf(),
      list = s.moments().filter((m) => m.sure || deaf);
    n.moments += list.length;
    n.the_electrode_can_judge += list.filter((m) => s.check(m).read >= LEAST).length;
    held += list.reduce((t, m) => t + m.to - m.from, 0);
    n.stretches_left_out += s.outside(list).stretches.length;
    seconds += s.recording.seconds;
    for (const b of s.record()) {
      n.five_minute_marks[
        ({ look: 'look_again', open: 'cannot_tell', clear: 'no_mixup_found' } as const)[b.state]
      ]++;
      if (b.state === 'open') open += b.to - b.from;
    }
  }
  n.minutes = seconds / 60;
  n.minutes_on_the_list = held / 60;
  n.minutes_marked_cannot_tell = open / 60;
  await expect(`${JSON.stringify(n, null, 1)}\n`).toMatchFileSnapshot('../../results/demo_list.json');
  // The README calls it almost a third.
  const marks = Object.values(n.five_minute_marks).reduce((a, b) => a + b);
  expect(n.five_minute_marks.cannot_tell / marks).toBeGreaterThan(0.3);
  expect(n.five_minute_marks.cannot_tell / marks).toBeLessThan(1 / 3);
}, 400_000);

const recorded = (id: string) => {
  const file = readFileSync(new URL(`clips/${library.clips.find((c) => c.id === id)!.file}`, data));
  return parseFhrm(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
};
test('the slow heart was most likely not counted twice: the numbers the first page names are in the recording', () => {
  const { belt, electrode, mother } = recorded('DopMHRTrain0157'),
    values = (line: Float32Array, from: number, to: number) =>
      [...line.slice(from * 4, to * 4)].filter((v) => v > 0);
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  expect(Math.round(values(electrode, 7160, 7161)[0]!)).toBe(61);
  // The belt found the baby for a moment, at 1:58:59, between two silences. Then it came back with the mother's number.
  expect(values(belt, 7136, 7139)).toEqual([]);
  expect(values(belt, 7139, 7141)).toEqual(Array(8).fill(88));
  expect(Math.round(mean(values(electrode, 7139, 7140)))).toBe(92);
  expect(values(belt, 7143, 7144)).toEqual([]);
  expect(Math.round(values(belt, 7144, 7145)[0]!)).toBe(115);
  expect(Math.round(values(mother, 7144, 7145).at(-1)!)).toBe(113);
  // At 2:02:40 the baby climbs without a gap. Counted twice, the screen would have had to climb with it.
  const baby = values(electrode, 7360, 7381);
  expect(baby).toHaveLength(21 * 4);
  expect(Math.round(mean(baby.slice(0, 4)))).toBe(60);
  expect(Math.round(mean(baby.slice(-4)))).toBe(106);
  const second = (line: Float32Array) =>
    Array.from({ length: 21 }, (_, k) => mean(values(line, 7360 + k, 7361 + k)));
  const screen = second(belt),
    hers = second(mother);
  expect(Math.round(mean(screen))).toBe(132);
  expect(Math.round(mean(hers))).toBe(133);
  expect(Math.max(...screen) - Math.min(...screen)).toBeLessThan(20);
  expect(Math.max(...hers) - Math.min(...hers)).toBeLessThan(8);
});

test('the replay on the first page: at 2:01:17 the AI could have doubted the number, with nothing recorded later', () => {
  const clip = library.clips.find((c) => c.id === 'DopMHRTrain0157')!,
    whole = recorded(clip.id),
    read = (r: Recording) => {
      const net = new MixupNet(manifest, weights, clip.model);
      return new Session(r, manifest.delay, library.policy, checkAll(net, library.policy, r, 7200, 7300));
    };
  const s = new Session(
      whole,
      manifest.delay,
      library.policy,
      checkAll(new MixupNet(manifest, weights, clip.model), library.policy, whole),
    ),
    [from, to] = lastStretch(s)!,
    word = spoken(s, from);
  expect([from, word, to]).toEqual([7258, 7277, 7725]);
  // The headline says that the simulated alarm rang first, on and off, and that the AI then doubted the number almost all the time.
  expect(s.alarm.indexOf(1, from)).toBeLessThan(word);
  const after = count(s, word, to);
  expect(after.flagged / after.seconds).toBeGreaterThan(0.95);
  expect(count(s, from, to)).toMatchObject({ seconds: 467, alarm: 203, flagged: 448 });
  // In how many of these seconds the electrode could check the screen, and what it found.
  expect(silence(s)).toBe(7523);
  expect(count(s, from, silence(s))).toMatchObject({ read: 110, off: 59, right: 25, doubted: 21 });
  // Its row says that it marked the seconds up to its first flag looking back: all of them are black.
  expect(count(s, from, word)).toMatchObject({ seconds: 19, flagged: 19 });
  // Before this second the monitor had shown nothing for a while. The first number was already wrong.
  expect(s.numbers(from - 1).screen).toBe(0);
  const { screen, baby } = s.numbers(from);
  expect([Math.round(screen), Math.round(baby)]).toEqual([122, 99]);
  // Everything after the word is blotted out, as if it had not happened yet.
  const cut = (at: number): Recording => {
    const blank = (line: Float32Array) => line.map((v, i) => (i < at * 4 ? v : 0));
    return {
      ...whole,
      belt: blank(whole.belt),
      mother: blank(whole.mother),
      electrode: blank(whole.electrode),
      toco: blank(whole.toco),
    };
  };
  expect(read(cut(word)).at(from).verdict).toBe('not-the-baby');
  expect(read(cut(word)).readings[from].p).toBe(s.readings[from].p);
  // The wait is needed: with only this one second heard, the answer would have been another.
  expect(read(cut(from + 1)).readings[from].p).not.toBe(s.readings[from].p);
  expect(s.judged(word - 1)).toBeLessThan(from);
  expect(s.judged(word)).toBe(from);
}, 60_000);

test('the birth offered as the next one is on the site, and it is not the one the first page opens with', () => {
  expect(library.clips.map((c) => c.id)).toContain(UNSEEN.birth);
  expect(library.cases[0]!.clip).not.toBe(UNSEEN.birth);
  expect(FINISHED).not.toContain(UNSEEN.birth);
  expect(OFFERED).toBe('#review?birth=DopMHRTrain0147&at=7796');
  // Another moment of it stands further down on the first page. The one it opens with does not.
  for (const c of library.cases)
    if (c.clip === UNSEEN.birth) expect(Math.abs(c.at - UNSEEN.at)).toBeGreaterThan(600);
});

test('the birth offered as the next one is what the page and docs/JUDGING.md say about it', () => {
  const s = birth(UNSEEN.birth),
    list = s.moments().filter((m) => m.sure),
    all = (m: { from: number; to: number }) =>
      Array.from({ length: m.to - m.from }, (_, k) => s.numbers(m.from + k)),
    start = list.findIndex((m) => UNSEEN.at >= m.from && UNSEEN.at < m.to),
    rang = (m: { from: number; to: number }) => s.alarm.slice(m.from, m.to).reduce((a, b) => a + b, 0);
  // It opens with moment 10 of 22, at the second the review would show there by itself.
  expect([start + 1, list.length]).toEqual([10, 22]);
  expect(s.check(list[start]!).at).toBe(UNSEEN.at);
  // “The monitor's line runs along the mother's pulse, within 10 beats in 38 of the 39 seconds in which her sensor gave a number.”
  const first = list[start]!;
  expect(s.check(first)).toMatchObject({ met: 39, near: 38 });
  // “In 48 of the 55 seconds the number is a normal one. The electrode says: wrong in 49, right in 2, too close to call in 4. In 31 of the 49 the baby's heart was slow.”
  expect(all(first)).toHaveLength(55);
  expect(all(first).filter((v) => v.screen >= 110 && v.screen <= 160)).toHaveLength(48);
  expect(s.check(first)).toMatchObject({ read: 55, wrong: 49, right: 2, slow: 31 });
  // “The AI flagged all 55 seconds, and the simulated alarm rang in 35.”
  expect([...s.drawn().slice(first.from, first.to)].every((v) => v === 'likely')).toBe(true);
  expect(rang(first)).toBe(35);
  // “In moments 10 to 14 the electrode mostly disagrees with the screen. In moment 14 the mother's sensor gave one number, and the alarm stayed silent.”
  for (const m of list.slice(start, start + 5)) {
    expect(['wrong', 'part'], `${m.from}`).toContain(truthOf(s.check(m)));
    expect(s.about(m.at, s.check(m).at).headline, `${m.from}`).toBe('Likely not the baby');
  }
  const last = list[start + 4]!;
  expect(all(last).filter((v) => v.mother > 0)).toHaveLength(1);
  expect(rang(last)).toBe(0);
  expect(s.check(last)).toMatchObject({ read: 37, wrong: 27, right: 1 });
  // “In moments 3, 8, 9 and 16 it does not settle who was right, and moment 1 it cannot check.”
  const kinds = list.map((m) => truthOf(s.check(m)));
  expect(kinds.flatMap((k, i) => (k === 'mixed' ? [i + 1] : []))).toEqual([3, 8, 9, 16]);
  expect(kinds.flatMap((k, i) => (k === 'none' ? [i + 1] : []))).toEqual([1]);
  // Birth 8 is the other kind: a low number in most of its moments, and there the alarm rings while the AI only asks.
  const other = birth('DopMHRTrain0158'),
    low = other
      .moments()
      .filter((m) => m.sure)
      .filter((m) => isLow(other.check(m).screen));
  expect(low.length * 2).toBeGreaterThan(other.moments().filter((m) => m.sure).length);
  for (const m of low) {
    expect(other.about(m.at, other.check(m).at).headline).toBe('Low number. Whose is it?');
    expect(other.alarm.slice(m.from, m.to).includes(1)).toBe(true);
  }
});

test('the example fills every moment of its birth, and nothing someone has decided', () => {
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
  expect(all.every((m) => fits(said.get(m.from)!.decision, s.check(m)) !== 'disagrees')).toBe(true);
  // The moment of the first page stands in every record with the same second, also in the example.
  const known = all.find((m) => 7160 >= m.from && 7160 < m.to)!,
    { screen, mother, baby } = s.check(known);
  expect([screen, mother, baby]).toEqual([132, 0, 69]);
  // The record of this birth names three moments, and every slow second has its place in the sentence below.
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
  const own = new Map([[all[0]!.from, { decision: 'baby' as const }]]),
    both = filled(id, own, all);
  expect(both.get(all[0]!.from)).toEqual({ decision: 'baby' });
  expect(both.size).toBe(all.length);
  expect(own.size).toBe(1);
  expect(filled('another birth', new Map(), all).size).toBe(0);
});
