import { expect, test } from 'vitest';
import { check, slowHeart } from '../src/core/moments';
import { HZ, type Recording } from '../src/core/recording';
import { Session } from '../src/core/session';
import { agreed, beyond, hers, hid, slowInAll, slowParts, slowThen } from '../src/ui/words';

/** The sentences keep a number and its unit on one line. Here the spaces do not matter. */
const plain = (t: string) => t.replaceAll('\u00a0', ' ');

test('a slow heart is counted over the whole recording, and every second has one place', () => {
  const line = (f: (s: number) => number) => Float32Array.from({ length: 200 * HZ }, (_, i) => f(i / HZ));
  const made: Recording = {
    seconds: 200,
    mother: line(() => 0),
    toco: line(() => 0),
    // 140, then slow for 140 seconds, then no electrode.
    electrode: line((s) => (s < 40 ? 140 : s < 116 ? 80 : s < 180 ? 100 : 0)),
    // Right, a normal number for 30 seconds, a slow one for 20, none for 20, a normal one for 6, and one 15 beats away.
    belt: line((s) => (s < 40 ? 140 : s < 70 ? 135 : s < 90 ? 85 : s < 110 ? 0 : s < 116 ? 130 : 115)),
  };
  const s = new Session(made, 8, { flag: 0.5, doubt: 0.1, motherSilent: 60 }),
    n = s.slow([{ from: 35, to: 75 }]);
  // The monitor and the electrode hold their last number for two more seconds.
  expect(n).toEqual({
    read: 182,
    slow: 142,
    low: 22,
    none: 18,
    hidden: 30,
    brief: 6,
    near: 66,
    stretches: 1,
  });
  expect(n.low + n.none + n.hidden + n.brief + n.near).toBe(n.slow);
  expect(plain(slowInAll(n))).toBe(
    'In all, the electrode measured a slow heart for 2 min 22 s. The monitor showed a normal number for 1 min 42 s of it: the 30 s above, and 1 min 12 s in short pieces or within 20 beats of the baby’s number.',
  );
  expect(plain(slowParts(n))).toBe(
    'The electrode gave a number for 3 min 2 s. In the 2 min 22 s in which it was under 110, the monitor showed a normal number for 1 min 42 s, a slow number too for 22 seconds and no number for 18 seconds.',
  );
});

test('a slow heart: parts without a second are left out, and what is left still adds up', () => {
  const none = { read: 600, slow: 0, low: 0, none: 0, hidden: 0, brief: 0, near: 0, stretches: 0 };
  expect(slowInAll(none) + slowParts(none)).toBe('');
  // The monitor showed all of it. Nothing was hidden.
  expect(plain(slowInAll({ ...none, slow: 90, low: 90 }))).toBe(
    'In all, the electrode measured a slow heart for 1 min 30 s. The monitor never showed a normal number then.',
  );
  expect(plain(slowParts({ ...none, slow: 45, none: 40, near: 5 }))).toBe(
    'The electrode gave a number for 10 min. In the 45 seconds in which it was under 110, the monitor showed a normal number for 5 seconds and no number for 40 seconds.',
  );
  // The stretches the record names are all there is.
  expect(plain(slowInAll({ ...none, slow: 50, hidden: 50, stretches: 2 }))).toBe(
    'In all, the electrode measured a slow heart for 50 seconds. The monitor showed a normal number all that time, as named above.',
  );
  expect(plain(slowInAll({ ...none, slow: 60, low: 10, hidden: 50, stretches: 2 }))).toBe(
    'In all, the electrode measured a slow heart for 1 min. The monitor showed a normal number for 50 s of it, as named above.',
  );
  expect(plain(slowInAll({ ...none, slow: 45, none: 40, near: 5 }))).toBe(
    'In all, the electrode measured a slow heart for 45 seconds. The monitor showed a normal number for 5 s of it, within 20 beats of the baby’s number.',
  );
  expect(slowHeart(0, [], () => ({ screen: 0, mother: 0, baby: 0 }))).toEqual({ ...none, read: 0 });
});

test('the bold sentence: with an electrode what it shows, without one what the visitor decided', () => {
  expect(hid([])).toBe('');
  expect(plain(hid([{ from: 7141, long: 27 }]))).toBe(
    'In one stretch a normal number hid a slow heart: 27 seconds at 1:59:01 into the recording.',
  );
  expect(
    plain(
      hid([
        { from: 7258, long: 26 },
        { from: 7141, long: 27 },
        { from: 7375, long: 23 },
      ]),
    ),
  ).toBe(
    'In 3 stretches a normal number hid a slow heart: 1 min 16 s together, the longest 27 seconds at 1:59:01 into the recording.',
  );
  // Two rows can share seconds: a stretch the AI left out, and an unsure moment inside it that was listed later. Each second counts once.
  const slow = new Session(
      {
        seconds: 1200,
        mother: new Float32Array(1200 * HZ),
        toco: new Float32Array(1200 * HZ),
        electrode: Float32Array.from({ length: 1200 * HZ }, (_, i) =>
          i >= 900 * HZ && i < 1000 * HZ ? 70 : 140,
        ),
        belt: new Float32Array(1200 * HZ).fill(140),
      },
      8,
      { flag: 0.5, doubt: 0.1, motherSilent: 60 },
    ),
    rows = [
      { from: 900, to: 1000, at: 950 },
      { from: 908, to: 1000, at: 950 },
    ],
    all = slow.slow(rows);
  expect(
    plain(
      hid(
        rows.map((m) => ({ from: m.from, long: slow.check(m).slow })),
        all.hidden,
      ),
    ),
  ).toBe(
    'In 2 stretches a normal number hid a slow heart: 1 min 40 s together, the longest 1 min 40 s at 15:00 into the recording.',
  );
  expect(plain(slowInAll(all))).toBe(
    'In all, the electrode measured a slow heart for 1 min 40 s. The monitor showed a normal number all that time, as named above.',
  );
  expect(hers([])).toBe('');
  expect(plain(hers([{ from: 753, to: 800 }]))).toBe(
    'In one moment you decided that the number was the mother’s: 47 seconds at 12:33 into the recording.',
  );
  expect(
    plain(
      hers([
        { from: 100, to: 160 },
        { from: 753, to: 870 },
      ]),
    ),
  ).toBe(
    'In 2 moments you decided that the number was the mother’s: 2 min 57 s together, the longest 1 min 57 s at 12:33 into the recording.',
  );
});

test('what the list leaves out is always said', () => {
  expect(plain(beyond(36, 418, true))).toBe(
    'Outside the listed moments the AI flagged 36 seconds and was unsure for 7 minutes. A mix-up can hide there too.',
  );
  expect(plain(beyond(0, 61, true))).toBe(
    'Outside the listed moments the AI was unsure for 1 min 1 s. A mix-up can hide there too.',
  );
  expect(plain(beyond(0, 0, false))).toBe('The AI flagged nothing. A mix-up can hide there too.');
});

test('how slow the heart was: a value for many seconds, and a lowest one only if it can be trusted', () => {
  const said = (baby: number[], heard?: (s: number) => boolean) =>
    plain(
      slowThen(
        check(
          { from: 0, to: baby.length, at: 0 },
          (s) => ({ screen: 135, mother: 0, baby: baby[s] ?? 135 }),
          undefined,
          heard,
        ),
      ),
    );
  const near = [72, 70, 69, 69, 62, 61, 60, 61, 69, 70, 71, 74];
  expect(said(near)).toBe('The baby’s heart was slow in these seconds: mostly around 69, lowest 61.');
  // One stray reading is no lowest rate, and neither is a number the monitor only held.
  expect(said([72, 70, 69, 69, 44, 69, 70, 71])).toBe(
    'The baby’s heart was slow in these seconds: mostly around 70.',
  );
  expect(said([72, 70, 69, 69, 71, 55, 55, 55], (s) => s < 6)).toBe(
    'The baby’s heart was slow in these seconds: mostly around 69.',
  );
  // Half the rate looks like every second beat was missed.
  expect(said([82, 84, 85, 84, 41, 42, 41, 83, 84, 86])).toBe(
    'The baby’s heart was slow in these seconds: mostly around 84.',
  );
  // A heart that climbs has no value it mostly had.
  expect(said([60, 60, 61, 65, 70, 74, 80, 88, 95, 99, 101, 103])).toBe(
    'The baby’s heart was slow in these seconds: between 60 and 103.',
  );
  // The rest of the stretch was fast and shown right: the sentence speaks only of the wrong seconds.
  expect(said([...Array(10).fill(135), 70, 70, 70, 71, 70, 69])).toBe(
    'Where the number was wrong, the baby’s heart was slow: mostly around 70.',
  );
  expect(said([70, 70, 70, 70])).toBe('');
});

test('how the answers fit the electrode: whoever is always wrong reads it, and what stays open is not counted as wrong', () => {
  const said = (
    agrees: number,
    disagrees: number,
    open: number,
    whose: 'yours' | 'example' | 'both' = 'yours',
  ) => agreed({ agrees, disagrees, open }, whose);
  expect(said(0, 0, 0)).toBe('');
  expect(said(2, 1, 0)).toBe('It agrees with 2 of your 3 answers.');
  expect(said(0, 3, 0)).toBe('It agrees with none of your 3 answers.');
  expect(said(3, 0, 0)).toBe('It agrees with all 3 of your answers.');
  expect(said(2, 0, 0)).toBe('It agrees with both of your answers.');
  expect(said(1, 1, 1)).toBe('It agrees with 1 of your 3 answers, disagrees with 1, and 1 stays open.');
  expect(said(0, 1, 2)).toBe('It disagrees with 1 of your 3 answers, and 2 stay open.');
  expect(said(0, 0, 2)).toBe('Both of your answers stay open.');
  expect([said(1, 0, 0), said(0, 1, 0), said(0, 0, 1)]).toEqual([
    'It agrees with your answer.',
    'It disagrees with your answer.',
    'Your answer stays open.',
  ]);
  expect(said(3, 0, 0, 'example')).toBe('It agrees with all 3 of the example answers.');
  expect(said(2, 1, 0, 'example')).toBe('It agrees with 2 of the 3 example answers.');
  expect(said(2, 1, 0, 'both')).toBe('It agrees with 2 of these 3 answers.');
  expect(agreed({ agrees: 0, disagrees: 2, open: 1 }, 'yours', true)).toBe(
    'It disagrees with 2 of your 3 answers, and 1 stays open. Where you changed an answer after that, the first one counts.',
  );
});
