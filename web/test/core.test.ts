import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { coincidence } from '../src/core/alarm';
import { evidence } from '../src/core/evidence';
import { check, fits, outside, suspects, toCsv, truthOf, type Decision } from '../src/core/moments';
import { beltSeconds, dropHolds, HZ, parseFhrm, type Recording } from '../src/core/recording';
import { MixupNet } from '../src/core/net';
import { checkAll } from '../src/core/run';
import { Session } from '../src/core/session';
import { agree, record, why } from '../src/core/record';
import { decide, headline, mark, type Policy, type Verdict } from '../src/core/verdict';
import { parseTable, toTable } from '../src/core/table';

const policy: Policy = { flag: 0.5, doubt: 0.1, motherSilent: 60 };

function made(belt: (s: number) => number, mother: (s: number) => number, seconds = 400): Recording {
  const fill = (f: (s: number) => number) =>
    Float32Array.from({ length: seconds * HZ }, (_, i) => {
      const v = f(i / HZ);
      return v > 0 ? v + (i % 3) * 0.25 : 0;
    });
  return {
    belt: fill(belt),
    mother: fill(mother),
    electrode: new Float32Array(seconds * HZ),
    toco: new Float32Array(seconds * HZ),
    seconds,
  };
}
function file(samples: [number, number, number, number][]): ArrayBuffer {
  const b = new ArrayBuffer(4 + samples.length * 8),
    v = new DataView(b);
  samples.forEach(([f, e, m, t], i) => {
    v.setUint16(4 + i * 8, f * 4, true);
    v.setUint16(6 + i * 8, e * 4, true);
    v.setUint16(8 + i * 8, m * 4, true);
    v.setUint8(10 + i * 8, t * 2);
  });
  return b;
}

describe('reading files', () => {
  test('reads every channel', () => {
    const r = parseFhrm(
      file(
        Array.from({ length: 8 }, (_, i) => [140 + i, 70 + i, 90, 20] as [number, number, number, number]),
      ),
    );
    expect(r.seconds).toBe(2);
    expect(r.belt[3]).toBe(143);
    expect(r.electrode[7]).toBe(77);
    expect(r.mother[0]).toBe(90);
    expect(r.toco[0]).toBe(20);
  });
  test('refuses what is not a recording', () => {
    expect(() => parseFhrm(new ArrayBuffer(10))).toThrow('too short');
    expect(() => parseFhrm(new ArrayBuffer(4 + 8 * 8 + 3))).toThrow('layout');
    const noise = new Uint8Array(4 + 80 * 8).fill(255);
    expect(() => parseFhrm(noise.buffer)).toThrow('not a readable');
  });
  test('frozen belt values count as no signal, the mother’s steady value does not', () => {
    const r = parseFhrm(
      file(
        Array.from(
          { length: 40 },
          (_, i) => [i < 5 ? 140 + i : 145, 0, 88, 0] as [number, number, number, number],
        ),
      ),
    );
    expect(r.belt[4]).toBe(144);
    expect(r.belt[20]).toBe(0);
    expect(r.mother[20]).toBe(88);
    expect(Array.from(dropHolds(Float32Array.from([1, 1, 1, 2])))).toEqual([1, 1, 1, 2]);
  });
  test('refuses files in which there is nothing to check', () => {
    expect(() =>
      beltSeconds(
        made(
          () => 0,
          () => 90,
        ),
      ),
    ).toThrow('no belt signal');
    expect(() =>
      beltSeconds(
        made(
          (s) => (s % 22) + 1,
          () => 90,
        ),
      ),
    ).toThrow('not heart rates');
    expect(
      beltSeconds(
        made(
          (s) => (s < 100 ? 0 : 140),
          () => 90,
        ),
      ),
    ).toBe(300);
  });
});

describe('recordings as a table', () => {
  const rows = (head: string, line: (i: number) => string, n = 60 * HZ) =>
    [head, ...Array.from({ length: n }, (_, i) => line(i))].join('\n');
  test('a recording written as a table and read again is the same', () => {
    const r = made(
        (s) => (s > 100 && s < 110 ? 0 : 140),
        () => 90,
      ),
      back = parseTable(toTable(r));
    expect(back.seconds).toBe(r.seconds);
    expect(Array.from(back.belt)).toEqual(Array.from(r.belt));
    expect(Array.from(back.mother)).toEqual(Array.from(r.mother));
  });
  test('reads semicolons, decimal commas, empty cells and any order of columns', () => {
    const r = parseTable(
      rows('Mother;Seconds;Belt', (i) => `;${String(i / 4).replace('.', ',')};${140 + (i % 3)},5`),
    );
    expect(r.belt[1]).toBe(141.5);
    expect(r.mother[1]).toBe(0);
    expect(r.electrode.some((v) => v > 0)).toBe(false);
  });
  test('takes a unit in brackets after every name', () => {
    const r = parseTable(rows('Seconds (s),Belt (bpm),Mother [bpm]', (i) => `${i / 4},${140 + (i % 3)},80`));
    expect([r.belt[1], r.mother[1], r.doubt]).toEqual([141, 80, undefined]);
  });
  test('silent seconds in a table with tabs keep their time', () => {
    const r = parseTable(
      rows('belt\tmother', (i) => (i >= 400 && i < 480 ? '\t' : `${140 + (i % 3)}\t80`), 600),
    );
    expect(r.seconds).toBe(
      parseTable(rows('belt,mother', (i) => (i >= 400 && i < 480 ? ',' : `${140 + (i % 3)},80`), 600))
        .seconds,
    );
    expect(r.belt[440]).toBe(0);
    expect(r.belt[480]).toBe(140 + (480 % 3));
  });
  test('says what is wrong with a table', () => {
    expect(() => parseTable(rows('time,rate', () => '1,2'))).toThrow('belt and mother');
    expect(() => parseTable(rows('belt,mother', () => '140,x'))).toThrow('Line 2');
    expect(() => parseTable(rows('belt,mother', () => '140,80', 40))).toThrow('too short');
    expect(() => parseTable(rows('seconds,belt,mother', (i) => `${i},140,80`))).toThrow(
      '1.0 rows for every second',
    );
    expect(() => parseTable(rows('belt,mother', () => '1400,80'))).toThrow('above 300');
  });
  test('a decimal comma between commas is refused, not read as the mother’s pulse', () => {
    const refused = (head: string, line: (i: number) => string, at: number) =>
      expect(() => parseTable(rows(head, line))).toThrow(
        `Line ${at} of this table has more cells than the first line. Write decimals with a point, or put a semicolon between the cells.`,
      );
    refused('"belt","mother"', () => '"142,75","95,25"', 2);
    refused('belt,mother', () => '142,75,95,25', 2);
    refused('belt,mother', (i) => (i < 8 ? '142,95' : '142,"95,25"'), 10);
    // Without a pulse the decimals of the belt would become one.
    refused('"belt","mother"', () => '"142,75",""', 2);
    refused('belt,mother', () => '142,75,', 2);
    // Left-out cells at the end of a row can hide the extra one. The cut quotes still show it.
    expect(() => parseTable(rows('belt,mother,contractions', () => '"142,75",95'))).toThrow('Line 2');
    const r = parseTable(rows('"belt","mother",', (i) => `"${140 + (i % 3)}.75","95.25",`));
    expect([r.belt[0], r.mother[0]]).toEqual([140.75, 95.25]);
  });
  const timed = (head: string, time: (i: number) => number | string, n = 300 * HZ) =>
    parseTable(rows(`${head};belt;mother`, (i) => `${time(i)};${140 + (i % 3)};80`, n));
  /** Ten to midnight and on, with or without the decimals. */
  const day = (s: number, digits = 0) => {
    const t = (86_390 + s) % 86_400,
      two = (v: number) => String(Math.floor(v)).padStart(2, '0');
    return `${two(t / 3600)}:${two((t / 60) % 60)}:${(t % 60).toFixed(digits).padStart(digits ? 3 + digits : 2, '0')}`;
  };
  test('one row a second is refused, whatever the column with the time is called', () => {
    for (const head of [
      'time',
      'Time',
      't',
      'TIMESTAMP',
      'sec',
      'Seconds',
      'time (s)',
      'T [sec]',
      '"Time(s)"',
    ])
      expect(() => timed(head, (i) => i), head).toThrow(
        'This table has 1.0 rows for every second. It needs four, as the monitor sends them.',
      );
    for (const [head, time] of [
      ['time', (i: number) => day(i)],
      ['timestamp', (i: number) => `2026-01-0${i < 10 ? 1 : 2}T${day(i)}Z`],
      ['timestamp', (i: number) => 1_760_000_000 + i],
      ['time (ms)', (i: number) => i * 1000],
    ] as const)
      expect(() => timed(head, time), `${head} ${time(0)}`).toThrow('This table has 1.0 rows');
    expect(() => timed('time', (i) => (i < 600 ? i / HZ : i / HZ + 5))).toThrow('the time jumps');
    expect(() => timed('time', (i) => (i === 9 ? 'noon' : i / HZ))).toThrow(
      'Line 11 of this table has “noon” where a time in seconds should be.',
    );
  });
  test('four rows a second are read, however the time is written', () => {
    for (const [head, time] of [
      ['time', (i: number) => i / HZ],
      ['Time (s)', (i: number) => String(i / HZ).replace('.', ',')],
      ['t', (i: number) => i * 250],
      ['time [ms]', (i: number) => i * 250],
      ['timestamp', (i: number) => 1_760_000_000_000 + i * 250],
      ['timestamp', (i: number) => 1_760_000_000 + i / HZ],
      ['time', (i: number) => day(Math.floor(i / HZ))],
      ['time', (i: number) => day(i / HZ, 2)],
      ['time', (i: number) => (i % HZ ? '' : i / HZ)],
      ['time', () => ''],
    ] as const) {
      const r = timed(head, time);
      expect([r.seconds, r.doubt], `${head} ${time(1)}`).toEqual([300, undefined]);
    }
  });
  test('another column that rises evenly makes the page ask for the length', () => {
    expect(timed('Nr', (i) => i + 1).doubt).toBe(
      'Check that this recording is 5 minutes long, because the column “nr” rises by 1 in every row, and four rows were read as one second.',
    );
    expect(timed('', (i) => i).doubt).toContain('because a column without a name rises by 1 in every row');
    expect(timed('clock', (i) => day(i)).doubt).toContain('“clock” rises by 1 in every row');
    // Also when ten minutes are missing in between.
    expect(timed('clock', (i) => (i < 600 ? i : i + 600)).doubt).toContain('rises by 1 in every row');
    // A time under another name that fits raises no question.
    for (const other of [(i: number) => i / HZ, (i: number) => i * 250, (i: number) => Math.floor(i / HZ)])
      expect(timed('other', other).doubt, String(other)).toBeUndefined();
    // Without any time nobody can see whether the table has four rows for every second. Then the person is asked.
    for (const other of [() => 97, (i: number) => 97 + (i % 2), () => 'ok'])
      expect(timed('other', other).doubt, String(other)).toBe(
        'Check that this recording is 5 minutes long. The table has no times, so four rows were read as one second.',
      );
    // With a time that fits, a counter beside it raises no question.
    expect(timed('nr;time', (i) => `${i};${i / HZ}`).doubt).toBeUndefined();
  });
  test('a table whose time jumps is refused: a silent sensor would look like a short pause', () => {
    const table = (time: (i: number) => number | string, n = 7200 * HZ) =>
      parseTable(rows('seconds,belt,mother', (i) => `${time(i)},${140 + (i % 3)},80`, n));
    // Two minutes of rows are missing in two hours: 1.7%, too little for the check of the whole table.
    expect(() => table((i) => i / HZ + (i < 3000 * HZ ? 0 : 120), 7080 * HZ)).toThrow(
      `Near line ${3000 * HZ + 2} of this table the time jumps. It needs four rows for every second, also while the monitor showed nothing. Leave the cells of those rows empty.`,
    );
    // The same with one row a second in those two minutes, and with a minute that comes twice.
    expect(() =>
      table((i) => (i < 12_000 ? i / HZ : i < 12_120 ? i - 9000 : i / HZ + 90), 7110 * HZ),
    ).toThrow('the time jumps');
    expect(() => table((i) => i / HZ - (i < 3000 * HZ ? 0 : 60))).toThrow('the time jumps');
    // Whole seconds, a clock that runs 2% fast, and rows without a time are fine.
    for (const time of [
      (i: number) => Math.floor(i / HZ),
      (i: number) => Math.floor((i / HZ) * 1.019),
      (i: number) => (i > 400 && i < 4000 ? '' : i / HZ),
    ])
      expect(table(time).seconds).toBe(7200);
  });
});

describe('today’s alarm', () => {
  test('rings when both numbers coincide after the sensor delay, and only then', () => {
    const rings = coincidence(
      made(
        (s) => (s > 100 && s < 200 ? 90 : 140),
        () => 90,
      ),
    );
    expect(rings[150]).toBe(1);
    expect(rings[50]).toBe(0);
  });
  test('cannot ring without the mother’s sensor', () => {
    expect(
      coincidence(
        made(
          () => 90,
          () => 0,
        ),
      ).some((v) => v === 1),
    ).toBe(false);
  });
});

describe('what the screen may say', () => {
  const all: Verdict[] = ['no-signal', 'not-the-baby', 'cannot-tell', 'no-mixup-found'];
  test('no answer ever says the baby is fine, and under 110 none says “not the baby”', () => {
    for (const v of all)
      for (const rate of [0, 40, 70, 109, 110, 150, 190]) {
        const words = headline(v, rate);
        expect(words).not.toMatch(/fine|ok|good|normal|healthy|is the baby/i);
        if (rate > 0 && rate < 110 && v !== 'no-signal') {
          expect(words).toMatch(/^Low number\./);
          expect(words).not.toContain('not the baby');
        }
      }
    expect(headline('not-the-baby', 110)).toBe('Likely not the baby');
    expect(headline('not-the-baby', 110, false)).toBe('Possibly not the baby');
  });
  test('every answer has its own words, and a doubt about a number under 110 asks whose it is', () => {
    const words = (rate: number, sure = true) => all.map((v) => headline(v, rate, sure));
    for (const rate of [110, 140])
      expect(words(rate)).toEqual(['No reading', 'Likely not the baby', 'Can’t tell', 'No mix-up found']);
    expect(words(140, false)[1]).toBe('Possibly not the baby');
    for (const rate of [40, 85, 109])
      for (const sure of [true, false])
        expect(words(rate, sure)).toEqual([
          'No reading',
          'Low number. Whose is it?',
          'Low number. Whose is it?',
          'Low number. No mix-up found',
        ]);
  });
  test('a slow second is never marked as “likely not the baby” on the strip', () => {
    for (const v of all) for (const rate of [40, 80, 109]) expect(mark(v, rate)).not.toBe('likely');
    expect(mark('not-the-baby', 110)).toBe('likely');
    expect(mark('not-the-baby', 110, false)).toBe('unclear');
    expect(mark('cannot-tell', 140)).toBe('unclear');
    expect(mark('no-mixup-found', 90)).toBeNull();
  });
  test('nothing is confirmed when her sensor has been silent for a minute', () => {
    expect(decide(0.01, true, 61, policy)).toBe('cannot-tell');
    expect(decide(0.01, true, 60, policy)).toBe('no-mixup-found');
    expect(decide(0.9, true, Infinity, policy)).toBe('not-the-baby');
    expect(decide(0.2, true, 0, policy)).toBe('cannot-tell');
    expect(decide(NaN, true, 0, policy)).toBe('no-signal');
    expect(decide(0.9, false, 0, policy)).toBe('no-signal');
  });
});

describe('an answer beside the number of another second', () => {
  /** Every second gets the same answer, so only the number on the screen decides the words. */
  const read = (belt: (s: number) => number, verdict: Verdict, seconds = 400) =>
    new Session(
      made(belt, () => 90, seconds),
      15,
      policy,
      Array.from({ length: seconds }, () => ({ p: 0.5, verdict, motherAge: 0 })),
    );
  test('the words about a moment never say “not the baby” beside a number under 110', () => {
    // From second 100 on the belt follows a pulse that swings between 92 and 118.
    const s = read((t) => (t < 100 ? 140 : 105 + 13 * Math.sin(t / 8)), 'not-the-baby'),
      at = [...Array(100).keys()].map((k) => 150 + k).find((t) => s.screenAt(t) > 112)!,
      seen = new Set<string>();
    expect(s.at(at).headline).toBe('Likely not the baby');
    for (let t = 100; t < 250; t++) {
      const { headline } = s.about(at, t);
      expect(headline, `${s.screenAt(t)} on the screen`).toBe(
        s.screenAt(t) < 110 ? 'Low number. Whose is it?' : 'Likely not the baby',
      );
      seen.add(headline);
    }
    expect(seen.size).toBe(2);
    // “No mix-up found” about a normal second is no answer about a low one, unless the AI said it about a low one.
    const calm = read((t) => (t < 100 ? 140 : 90), 'no-mixup-found');
    expect(calm.about(50, 60).headline).toBe('No mix-up found');
    expect(calm.about(50, 150).headline).toBe('Low number. Whose is it?');
    expect(calm.about(150, 160).headline).toBe('Low number. No mix-up found');
    // Without a number beside it, the answer keeps the words of its own second.
    const gone = read((t) => (t < 100 ? 140 : 0), 'not-the-baby');
    expect(gone.about(50, 200).headline).toBe('Likely not the baby');
  });
  test('while time runs, a low number nobody has answered yet gets the question and no earlier answer', () => {
    const drop = (t: number) => (t < 200 ? 140 : 90);
    for (const verdict of ['not-the-baby', 'cannot-tell', 'no-mixup-found'] as const) {
      const s = read(drop, verdict),
        [normal, low] = [s.at(150).headline, s.at(250).headline];
      expect(s.live(199)).toMatchObject({ second: 180, headline: normal });
      // The number falls at 200. The answer about it comes 19 seconds later.
      for (const now of [200, 209, 218])
        expect(s.live(now)).toMatchObject({ second: now, headline: 'Low number. Whose is it?' });
      expect(s.live(219)).toMatchObject({ second: 200, headline: low });
      expect(low).not.toBe(normal);
    }
    // A belt that finds a heart again starts with a number nobody has judged.
    const back = read((t) => (t < 200 ? 0 : 90), 'no-mixup-found');
    expect(back.live(205).headline).toBe('Low number. Whose is it?');
    // When the belt loses the heart, or the number rises, the answer about the seconds before stays.
    expect(read((t) => (t < 200 ? 140 : 0), 'not-the-baby').live(210)).toMatchObject({
      second: 191,
      headline: 'Likely not the baby',
    });
    expect(read((t) => (t < 200 ? 90 : 140), 'not-the-baby').live(210).headline).toBe(
      'Low number. Whose is it?',
    );
  });
});

describe('moments to look at again', () => {
  const reading = (verdict: Verdict, motherAge = 0) => ({ p: 0.5, verdict, motherAge });
  test('joins short gaps, drops short stretches, and says when her sensor was silent', () => {
    const list = Array.from({ length: 300 }, (_, s) =>
      reading(
        (s >= 50 && s < 60) || (s >= 65 && s < 75) || (s >= 120 && s < 130) || (s >= 200 && s < 220)
          ? 'not-the-baby'
          : 'no-mixup-found',
        s < 150 ? 0 : 90,
      ),
    );
    const found = suspects(list, policy, (s) => (s < 150 ? 140 : 85));
    expect(found).toEqual([
      { from: 50, to: 75, at: 59, screen: 140, sure: true },
      { from: 200, to: 220, at: 209, screen: 85, sure: false },
    ]);
    // The belt drops out from second 80 on. The answer about second 61 arrives at 79, the last one that still meets a number.
    expect(suspects(list.slice(0, 100), policy, (s) => (s < 80 ? 140 : 0), 18)[0].at).toBe(59);
    const numbers = (s: number) => ({ screen: 140, mother: s < 60 ? 132 : 0, baby: s < 70 ? 61 : 140 }),
      c = check(found[0], numbers);
    expect(c).toEqual({
      read: 25,
      wrong: 20,
      right: 5,
      met: 10,
      near: 10,
      at: 59,
      screen: 140,
      mother: 132,
      baby: 61,
      times: 1,
      slow: 20,
      slowAt: 61,
      slowMost: true,
      slowLow: 61,
      slowHigh: 61,
    });
    expect(truthOf(c)).toBe('wrong');
    // One of the flagged seconds is shown if there is one that also shows the verdict.
    expect(check(found[0], numbers, (s) => s === 52).at).toBe(52);
    expect(check(found[0], numbers, (s) => s === 72).at).toBe(59);
    const paper = {
      recording: '=evil,name',
      caseNumber: 'A-17',
      reviewer: 'K. M.',
      remarks: 'two\nlines',
      clock: (s: number) => `14:00:${s}`,
    };
    const table = toCsv(paper, [
      {
        from: 50,
        to: 75,
        ai: 'likely not the baby',
        decision: 'mother',
        first: 'baby',
        open: false,
        check: c,
      },
      { from: 75, to: 95, ai: 'unsure', decision: 'baby', seen: true, open: false, check: c },
      { from: 200, to: 220, ai: 'low number. Whose is it?', open: true, check: c },
    ]);
    expect(table).toContain(
      '"\'=evil,name",A-17,K. M.,50,75,14:00:50,59,140,132,61,10,10,25,20,not the baby,20,61,likely not the baby,mother,baby,,"two\nlines","research demo, not for patient care"',
    );
    // An answer that had been on the screen before says so in a column of its own.
    expect(table.split('\n')[0]).toContain(',decision,first_decision,answer_seen_before,remarks,');
    expect(table).toContain(',unsure,baby,,yes,"two\nlines",');
    expect(table).toContain('200,220,14:00:200,59,140,132,,10,10,,,,,,,,,'); // an open decision gives neither the electrode nor the AI away
    expect(
      suspects(
        Array.from({ length: 400 }, () => reading('not-the-baby')),
        policy,
        () => 140,
      ).map((m) => [m.from, m.to]),
    ).toEqual([
      [0, 100],
      [100, 200],
      [200, 300],
      [300, 400],
    ]);
  });
  test('the electrode judges the whole stretch: wrong, right, mixed, or silent', () => {
    const over = (baby: (s: number) => number) =>
      truthOf(check({ from: 0, to: 100, at: 50 }, (s) => ({ screen: 130, mother: 0, baby: baby(s) })));
    expect(over((s) => (s === 50 ? 128 : 60))).toBe('wrong');
    expect(over((s) => (s < 20 ? 60 : 130))).toBe('part');
    expect(over(() => 128)).toBe('right');
    expect(over((s) => (s < 10 ? 60 : 130))).toBe('mixed');
    expect(over(() => 118)).toBe('mixed');
    expect(over((s) => (s < 4 ? 130 : 0))).toBe('none');
    // The cursor goes to a second that shows the verdict, even if the middle one does not.
    expect(
      check({ from: 0, to: 100, at: 50 }, (s) => ({
        screen: 130,
        mother: 0,
        baby: s > 45 && s < 58 ? 128 : 60,
      })).at,
    ).toBe(45);
    // A slow heart counts as hidden only behind a normal number.
    const slow = (screen: number, baby: number) =>
        check({ from: 0, to: 100, at: 50 }, () => ({ screen, mother: 0, baby })),
      c = slow(130, 64);
    expect([c.slow, c.slowAt]).toEqual([100, 64]);
    expect(slow(130, 128).slow).toBe(0);
    expect(slow(85, 60).slow).toBe(0);
    expect(slow(170, 140).slow).toBe(0);
    // One heart counted twice, or every second beat missed.
    const times = (screen: number, baby: number, mother = 0) =>
      check({ from: 0, to: 100, at: 50 }, () => ({ screen, mother, baby })).times;
    expect(times(146, 75)).toBe(2);
    expect(times(70, 141)).toBe(0.5);
    expect(times(137, 61)).toBe(1);
    expect(times(130, 64, 127)).toBe(1);
    expect(times(130, 128)).toBe(1);
  });
  test('wrong stretches on no list are named', () => {
    const numbers = (s: number) => ({
        screen: 130,
        mother: 0,
        baby: (s >= 100 && s < 130) || (s >= 300 && s < 320) || (s >= 500 && s < 510) ? 60 : 130,
      }),
      part = (from: number, to: number) => ({ from, to, at: from, screen: 130, sure: true });
    // A listed moment covers only its own seconds. The rest of the stretch stays on the list of what was missed.
    expect(outside(600, [part(120, 140)], numbers)).toEqual({
      seconds: 50,
      stretches: [
        { from: 100, to: 120 },
        { from: 300, to: 320 },
      ],
    });
    expect(outside(600, [part(110, 140)], numbers)).toEqual({
      seconds: 40,
      stretches: [{ from: 300, to: 320 }],
    });
  });
  test('the five-minute record: look again, can’t tell and why, or no mix-up found', () => {
    const list = Array.from({ length: 1230 }, (_, s) =>
      s < 300
        ? reading(s < 15 ? 'not-the-baby' : 'no-mixup-found')
        : s < 600
          ? reading(s < 370 ? 'no-mixup-found' : 'cannot-tell')
          : s < 900
            ? reading(s < 650 ? 'not-the-baby' : 'cannot-tell', 61)
            : reading('no-signal'),
    );
    const blocks = record(list, policy);
    expect(blocks.map((b) => b.state)).toEqual(['look', 'clear', 'open', 'open']);
    expect(blocks.at(-1)!.to).toBe(1230);
    expect(why(blocks[0])).toContain('15 seconds');
    expect(why(blocks[2])).toContain('mother’s sensor gave no number');
    expect(why(blocks[3])).toContain('no number');
  });
  test('the last seconds of a recording count in the block they join', () => {
    // 45 flagged seconds at the very end: 50 seconds after a full block they join it, 60 make a block of their own.
    const end = (seconds: number) => {
      const list = Array.from({ length: seconds }, (_, s) =>
          reading(s >= seconds - 45 ? 'not-the-baby' : 'no-mixup-found'),
        ),
        blocks = record(list, policy);
      expect(suspects(list, policy, () => 140).map((m) => [m.from, m.to, m.sure])).toEqual([
        [seconds - 45, seconds, true],
      ]);
      return blocks.map((b) => [b.from, b.to, b.state, b.likely, b.clear, b.shown, b.hers]);
    };
    expect(end(650)).toEqual([
      [0, 300, 'clear', 0, 300, 300, 300],
      [300, 650, 'look', 45, 305, 350, 350],
    ]);
    expect(end(660)).toEqual([
      [0, 300, 'clear', 0, 300, 300, 300],
      [300, 600, 'clear', 0, 300, 300, 300],
      [600, 660, 'look', 45, 15, 60, 60],
    ]);
    // Shorter than one block, it is still one block.
    expect(end(100)).toEqual([[0, 100, 'look', 45, 55, 100, 100]]);
  });
  test('no block says “no mix-up found” where a moment on the list reaches into it', () => {
    // 28 flagged seconds across the border of two blocks, then 100 while her sensor was silent. Counted alone every block is clear, and both stretches are moments.
    const list = Array.from({ length: 900 }, (_, s) =>
        s >= 286 && s < 314
          ? reading('not-the-baby')
          : s >= 750 && s < 850
            ? reading('not-the-baby', 61)
            : reading('no-mixup-found'),
      ),
      counted = record(list, policy),
      listed = suspects(list, policy, () => 140, 0, counted);
    expect(counted.map((b) => [b.state, b.likely])).toEqual([
      ['clear', 14],
      ['clear', 14],
      ['clear', 0],
    ]);
    expect(why(counted[0])).toBe(
      'The AI flagged fewer than 15 seconds here while the mother’s sensor was working.',
    );
    expect(listed.map((m) => [m.from, m.to, m.sure])).toEqual([
      [286, 314, true],
      [750, 850, false],
    ]);
    expect(agree(counted, listed).map((b) => [b.state, why(b)])).toEqual([
      ['look', 'A moment on the list reaches into these minutes.'],
      ['look', 'A moment on the list reaches into these minutes.'],
      ['open', 'A possible moment reaches into these minutes. The mother’s sensor gave no number then.'],
    ]);
    // The page takes its marks from the session. They have to be the ones that agree with its list.
    const session = new Session(
      made(
        () => 140,
        () => 90,
        900,
      ),
      15,
      policy,
      list,
    );
    expect(session.record().map((b) => b.state)).toEqual(['look', 'look', 'open']);
    expect(session.moments().map((m) => [m.from, m.to])).toEqual([
      [286, 314],
      [750, 850],
    ]);
  });
  test('a block never says “not the baby” about a number under 110', () => {
    const list = Array.from({ length: 300 }, (_, s) => reading(s < 60 ? 'not-the-baby' : 'no-mixup-found')),
      words = (screen: (s: number) => number) => {
        const b = record(list, policy, 300, screen)[0];
        expect(b.state).toBe('look');
        return why(b);
      };
    expect(words(() => 97)).not.toContain('not showing the baby');
    expect(words(() => 97)).toContain('60 seconds');
    expect(words(() => 140)).toBe('For 60 seconds the screen was likely not showing the baby.');
    expect(words((s) => (s < 20 ? 140 : 90))).toMatch(
      /^For 20 seconds the screen was likely not showing the baby\. For 40 more it showed a low number/,
    );
  });
  test('a block marked “look again” always holds a moment', () => {
    const list = Array.from({ length: 300 }, (_, s) =>
        reading(s % 60 >= 20 && s % 60 < 24 ? 'not-the-baby' : 'no-mixup-found'),
      ),
      blocks = record(list, policy);
    expect(blocks[0].state).toBe('look');
    expect(suspects(list, policy, () => 140)).toEqual([]);
    expect(suspects(list, policy, () => 140, 0, blocks).map((m) => [m.from, m.to])).toEqual([[20, 24]]);
  });
  test('no second is asked about twice, so one answer never decides two moments', () => {
    type Span = [from: number, to: number];
    const inside = (all: Span[], s: number) => all.some(([a, z]) => s >= a && s < z);
    /** The AI flags the seconds `hits`, and her sensor gives a number in the seconds `heard`. After that its last one counts for a minute. */
    const ask = (hits: Span[], ...heard: Span[]) => {
      let last = -Infinity;
      const list = Array.from({ length: 900 }, (_, s) => {
        if (inside(heard, s)) last = s;
        return reading(inside(hits, s) ? 'not-the-baby' : 'no-mixup-found', s - last);
      });
      return suspects(list, policy, () => 140, 0, record(list, policy)).map((m) => [m.from, m.to, m.sure]);
    };
    // Her last number comes at 600. The flags run from 640 to 740, and the first 21 seconds of them still count as sure.
    expect(ask([[640, 741]], [0, 601])).toEqual([
      [640, 661, true],
      [661, 741, false],
    ]);
    // One number of hers in the middle of a long stretch: the sure part takes its seconds from both halves.
    expect(ask([[620, 761]], [0, 500], [660, 661])).toEqual([
      [620, 660, false],
      [660, 721, true],
      [721, 761, false],
    ]);
    // Ten flagged seconds are left over. That is too few for a moment.
    expect(
      ask(
        [
          [610, 618],
          [642, 661],
        ],
        [0, 591],
      ),
    ).toEqual([[642, 651, true]]);
  });
});

describe('evidence line', () => {
  test('names the mother’s pulse, its double, or a jump', () => {
    expect(
      evidence(
        made(
          () => 91,
          () => 90,
        ),
        200,
      ),
    ).toMatch(/almost the same number as the mother’s pulse/);
    expect(
      evidence(
        made(
          () => 150,
          () => 75,
        ),
        200,
      ),
    ).toMatch(/about double the mother’s pulse/);
    expect(
      evidence(
        made(
          (s) => (s < 180 ? 145 : 95),
          () => 0,
        ),
        200,
      ),
    ).toMatch(/jumped from 145 to 9/);
  });
  test('stays silent when nothing stands out', () => {
    expect(
      evidence(
        made(
          () => 140,
          () => 85,
        ),
        200,
      ),
    ).toBeNull();
  });
});

describe('one second at a time', () => {
  const file = readFileSync(new URL('./fixtures/design-birth.fhrm', import.meta.url)),
    D = '../public/data/';
  const json = (f: string) => JSON.parse(readFileSync(new URL(D + f, import.meta.url), 'utf8')),
    w = readFileSync(new URL(`${D}model.bin`, import.meta.url));
  const recording = parseFhrm(
      file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer,
    ),
    policy = json('library.json').policy as Policy,
    net = new MixupNet(
      json('model.json'),
      w.buffer.slice(w.byteOffset, w.byteOffset + w.length) as ArrayBuffer,
      0,
    );
  test('number, answer and alarm belong to the same second, and the answer says when it was known', () => {
    const s = new Session(recording, net.manifest.delay, policy);
    expect(s.at(700).headline).toBe('Reading');
    s.learn(checkAll(net, policy, recording));
    const flagged = s.readings.findIndex((r) => r.verdict === 'not-the-baby'),
      i = s.at(flagged);
    expect(i.second).toBe(flagged);
    expect(i.knownAt).toBe(flagged + 19);
    expect(s.judged(i.knownAt)).toBe(flagged);
    expect(s.judged(i.knownAt - 0.5)).toBe(flagged - 1);
    expect(i.screen).toBe(
      Array.from(recording.belt.slice(flagged * HZ, flagged * HZ + HZ))
        .filter((v) => v > 0)
        .at(-1)!,
    );
  });
});

test('a decision fits the electrode, contradicts it, or stays open', () => {
  const all: Decision[] = ['baby', 'mother', 'neither', 'changed', 'unclear'],
    /** Seconds in which the electrode is 60 beats away, on the same number, and silent. */
    stretch = (wrong: number, right: number, silent = 0) =>
      check({ from: 0, to: wrong + right + silent, at: 0 }, (s) => ({
        screen: 140,
        mother: 138,
        baby: s < wrong ? 80 : s < wrong + right ? 140 : 0,
      })),
    row = (wrong: number, right: number, silent?: number) =>
      all.map((d) => fits(d, stretch(wrong, right, silent)));
  // The electrode shows that it was not the baby, but not whose number it was. So "neither" fits as well.
  expect(row(30, 0)).toEqual(['disagrees', 'agrees', 'agrees', 'open', 'open']);
  expect(row(0, 30)).toEqual(['agrees', 'disagrees', 'disagrees', 'open', 'open']);
  // Most of it was not the baby, and part of it was: "it changed" fits too.
  expect(row(20, 12)).toEqual(['disagrees', 'agrees', 'agrees', 'agrees', 'open']);
  // Less than half was not the baby. Every plain answer is partly right.
  expect(row(16, 30)).toEqual(['open', 'open', 'open', 'agrees', 'open']);
  // Too short, or nothing to compare.
  expect(row(8, 30)).toEqual(['open', 'open', 'open', 'open', 'open']);
  expect(row(3, 0, 40)).toEqual(['open', 'open', 'open', 'open', 'open']);
});
