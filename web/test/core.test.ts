import { describe, expect, test } from 'vitest';
import { coincidence } from '../src/core/alarm';
import { evidence } from '../src/core/evidence';
import { suspects, toCsv } from '../src/core/moments';
import { beltSeconds, dropHolds, HZ, parseFhrm, unplugMother, type Recording } from '../src/core/recording';
import { claim, decide, mark, message, SLOW_AND_UNANSWERED, type Policy, type Verdict } from '../src/core/verdict';
import { parseTable, toTable } from '../src/core/table';

const policy: Policy = { flag: 0.5, doubt: 0.1, motherSilent: 60 };

function made(belt: (s: number) => number, mother: (s: number) => number, seconds = 400): Recording {
  const fill = (f: (s: number) => number) => Float32Array.from({ length: seconds * HZ }, (_, i) => { const v = f(i / HZ); return v > 0 ? v + (i % 3) * 0.25 : 0; });
  return { belt: fill(belt), mother: fill(mother), electrode: new Float32Array(seconds * HZ), toco: new Float32Array(seconds * HZ), seconds };
}
function file(samples: [number, number, number, number][]): ArrayBuffer {
  const b = new ArrayBuffer(4 + samples.length * 8), v = new DataView(b);
  samples.forEach(([f, e, m, t], i) => { v.setUint16(4 + i * 8, f * 4, true); v.setUint16(6 + i * 8, e * 4, true); v.setUint16(8 + i * 8, m * 4, true); v.setUint8(10 + i * 8, t * 2); });
  return b;
}

describe('reading files', () => {
  test('reads every channel', () => {
    const r = parseFhrm(file(Array.from({ length: 8 }, (_, i) => [140 + i, 70 + i, 90, 20] as [number, number, number, number])));
    expect(r.seconds).toBe(2); expect(r.belt[3]).toBe(143); expect(r.electrode[7]).toBe(77); expect(r.mother[0]).toBe(90); expect(r.toco[0]).toBe(20);
  });
  test('refuses what is not a recording', () => {
    expect(() => parseFhrm(new ArrayBuffer(10))).toThrow('too short');
    expect(() => parseFhrm(new ArrayBuffer(4 + 8 * 8 + 3))).toThrow('layout');
    const noise = new Uint8Array(4 + 80 * 8).fill(255);
    expect(() => parseFhrm(noise.buffer)).toThrow('not a readable');
  });
  test('frozen belt values count as no signal, the mother’s steady value does not', () => {
    const r = parseFhrm(file(Array.from({ length: 40 }, (_, i) => [i < 5 ? 140 + i : 145, 0, 88, 0] as [number, number, number, number])));
    expect(r.belt[4]).toBe(144); expect(r.belt[20]).toBe(0); expect(r.mother[20]).toBe(88);
    expect(Array.from(dropHolds(Float32Array.from([1, 1, 1, 2])))).toEqual([1, 1, 1, 2]);
  });
  test('refuses files in which there is nothing to check', () => {
    expect(() => beltSeconds(made(() => 0, () => 90))).toThrow('no belt signal');
    expect(() => beltSeconds(made((s) => (s % 22) + 1, () => 90))).toThrow('not heart rates');
    expect(beltSeconds(made((s) => (s < 100 ? 0 : 140), () => 90))).toBe(300);
  });
  test('unplugging touches only her sensor and only the chosen time', () => {
    const r = made(() => 140, () => 90), u = unplugMother(r, 100, 200);
    expect(u.mother[99 * HZ]).toBeGreaterThan(0); expect(u.mother[150 * HZ]).toBe(0); expect(u.mother[201 * HZ]).toBeGreaterThan(0);
    expect(u.belt).toBe(r.belt); expect(r.mother[150 * HZ]).toBeGreaterThan(0);
  });
});

describe('recordings as a table', () => {
  const rows = (head: string, line: (i: number) => string, n = 60 * HZ) => [head, ...Array.from({ length: n }, (_, i) => line(i))].join('\n');
  test('a recording written as a table and read again is the same', () => {
    const r = made((s) => (s > 100 && s < 110 ? 0 : 140), () => 90), back = parseTable(toTable(r));
    expect(back.seconds).toBe(r.seconds); expect(Array.from(back.belt)).toEqual(Array.from(r.belt)); expect(Array.from(back.mother)).toEqual(Array.from(r.mother));
  });
  test('reads semicolons, decimal commas, empty cells and any order of columns', () => {
    const r = parseTable(rows('Mother;Seconds;Belt', (i) => `;${String(i / 4).replace('.', ',')};${140 + (i % 3)},5`));
    expect(r.belt[1]).toBe(141.5); expect(r.mother[1]).toBe(0); expect(r.electrode.some((v) => v > 0)).toBe(false);
  });
  test('says what is wrong with a table', () => {
    expect(() => parseTable(rows('time,rate', () => '1,2'))).toThrow('belt and mother');
    expect(() => parseTable(rows('belt,mother', () => '140,x'))).toThrow('Line 2');
    expect(() => parseTable(rows('belt,mother', () => '140,80', 40))).toThrow('too short');
    expect(() => parseTable(rows('seconds,belt,mother', (i) => `${i},140,80`))).toThrow('1.0 rows for every second');
    expect(() => parseTable(rows('belt,mother', () => '1400,80'))).toThrow('above 300');
  });
});

describe('today’s alarm', () => {
  test('rings when both numbers coincide after the sensor delay, and only then', () => {
    const rings = coincidence(made((s) => (s > 100 && s < 200 ? 90 : 140), () => 90));
    expect(rings[150]).toBe(1); expect(rings[50]).toBe(0);
  });
  test('cannot ring without the mother’s sensor', () => {
    expect(coincidence(made(() => 90, () => 0)).some((v) => v === 1)).toBe(false);
  });
});

describe('what the screen may say', () => {
  const all: Verdict[] = ['no-signal', 'not-the-baby', 'cannot-tell', 'no-mixup-found'];
  test('no answer ever says the baby is fine', () => {
    for (const v of all) for (const rate of [0, 70, 109, 110, 150, 190]) for (const age of [0, 61, Infinity]) {
      const m = message(v, rate, age, policy), text = `${m.title} ${m.detail}`;
      expect(text).not.toMatch(/is fine|is ok|all good|normal|healthy|is the baby\b/i);
    }
  });
  test('under 110 every answer asks for help and none says “not the baby”', () => {
    for (const v of ['not-the-baby', 'cannot-tell', 'no-mixup-found'] as const) for (const rate of [40, 80, 109]) for (const age of [0, 61, Infinity]) {
      const m = message(v, rate, age, policy);
      expect(m.title).toMatch(/^Slow rate\./); expect(m.detail).toMatch(/get help/i); expect(`${m.title} ${m.detail}`).not.toContain('not the baby');
    }
    expect(message('not-the-baby', 110, 0, policy).title).toBe('Likely not the baby');
  });
  test('a slow second is never marked as “likely not the baby” on the strip', () => {
    for (const v of all) for (const rate of [40, 80, 109]) expect(mark(v, rate)).toBe(v === 'no-signal' ? null : 'slow');
    expect(mark('not-the-baby', 110)).toBe('not-the-baby'); expect(mark('cannot-tell', 140)).toBe('cannot-tell'); expect(mark('no-mixup-found', 140)).toBeNull();
    expect(`${SLOW_AND_UNANSWERED.title} ${SLOW_AND_UNANSWERED.detail}`).toMatch(/^Slow rate\..*mother’s pulse now.*get help/);
  });
  test('a question commits to nothing', () => {
    expect(claim('not-the-baby', 90)).toBe('unsure'); expect(claim('not-the-baby', 140)).toBe('other');
    expect(claim('cannot-tell', 140)).toBe('unsure'); expect(claim('no-mixup-found', 90)).toBe('baby'); expect(claim('no-signal', 0)).toBe('unsure');
  });
  test('nothing is confirmed when her sensor has been silent for a minute', () => {
    expect(decide(0.01, true, 61, policy)).toBe('cannot-tell'); expect(decide(0.01, true, 60, policy)).toBe('no-mixup-found');
    expect(decide(0.9, true, Infinity, policy)).toBe('not-the-baby'); expect(decide(0.2, true, 0, policy)).toBe('cannot-tell');
    expect(decide(NaN, true, 0, policy)).toBe('no-signal'); expect(decide(0.9, false, 0, policy)).toBe('no-signal');
  });
});

describe('moments to look at again', () => {
  const reading = (verdict: Verdict) => ({ p: 0.5, verdict, motherAge: 0 });
  test('joins short gaps, drops short stretches, keeps the slow-rate wording', () => {
    const list = Array.from({ length: 300 }, (_, s) => reading((s >= 50 && s < 60) || (s >= 65 && s < 75) || (s >= 120 && s < 130) || (s >= 200 && s < 220) ? 'not-the-baby' : 'no-mixup-found'));
    const found = suspects(list, (s) => (s < 150 ? 140 : 85));
    expect(found).toEqual([{ from: 50, to: 75, at: 65, screen: 140, note: 'Likely not the baby' }, { from: 200, to: 220, at: 210, screen: 85, note: 'Slow rate. Baby or mother?' }]);
    // The belt drops out from second 80 on. The answer about second 61 arrives at 79, the last one that still meets a number.
    expect(suspects(list.slice(0, 100), (s) => (s < 80 ? 140 : 0), 18)[0]!.at).toBe(59);
    expect(suspects(list.slice(0, 100), (s) => (s < 60 ? 140 : 0), 18)[0]!.at).toBe(65);
    expect(toCsv('=evil,name', found).split('\n')[1]).toBe('"\'=evil,name",50,75,140,Likely not the baby,"research demo, not for patient care"');
  });
});

describe('evidence line', () => {
  test('names the mother’s pulse, its double, or a jump', () => {
    expect(evidence(made(() => 91, () => 90), 200)).toMatch(/almost the same number as the mother’s pulse/);
    expect(evidence(made(() => 150, () => 75), 200)).toMatch(/about double the mother’s pulse/);
    expect(evidence(made((s) => (s < 180 ? 145 : 95), () => 0), 200)).toMatch(/jumped from 145 to 9/);
  });
  test('stays silent when nothing stands out', () => { expect(evidence(made(() => 140, () => 85), 200)).toBeNull(); });
});
