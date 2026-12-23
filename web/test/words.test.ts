import { expect, test } from 'vitest';
import { check, slowHeart } from '../src/core/moments';
import { HZ, type Recording } from '../src/core/recording';
import { Session } from '../src/core/session';
import { beyond, hers, hid, slowInAll, slowThen } from '../src/ui/words';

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
    'The heart was slow for longer than that. In all, the electrode measured under 110 for 2 min 22 s of the 3 min 2 s in which it gave a number. For 22 seconds of that time the monitor showed a slow number too, and for 18 seconds it showed none. For the other 1 min 42 s it showed 110 or more: 30 seconds in the stretch above, and 1 min 12 s in short pieces or within 20 beats of the baby’s number.',
  );
});

test('a slow heart: parts without a second are left out, and what is left still adds up', () => {
  const none = { read: 600, slow: 0, low: 0, none: 0, hidden: 0, brief: 0, near: 0, stretches: 0 };
  expect(slowInAll(none)).toBe('');
  // The monitor showed all of it. Nothing was hidden, so nothing stands above.
  expect(plain(slowInAll({ ...none, slow: 90, low: 90 }))).toBe(
    'In all, the electrode measured under 110 for 1 min 30 s of the 10 min in which it gave a number. For 1 min 30 s of that time the monitor showed a slow number too.',
  );
  expect(plain(slowInAll({ ...none, slow: 45, none: 40, near: 5 }))).toBe(
    'In all, the electrode measured under 110 for 45 seconds of the 10 min in which it gave a number. For 40 seconds of that time the monitor showed none. For the other 5 seconds it showed 110 or more, within 20 beats of the baby’s number.',
  );
  // The stretches above are all there is.
  expect(plain(slowInAll({ ...none, slow: 50, hidden: 50, stretches: 2 }))).toBe(
    'In all, the electrode measured under 110 for 50 seconds of the 10 min in which it gave a number. For 50 seconds it showed 110 or more, in the stretches above.',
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
    'Outside the listed moments the software flagged 36 seconds and was unsure for 7 minutes. A mix-up can hide there too.',
  );
  expect(plain(beyond(0, 61, true))).toBe(
    'Outside the listed moments the software was unsure for 1 min 1 s. A mix-up can hide there too.',
  );
  expect(plain(beyond(0, 0, false))).toBe('The software flagged nothing. A mix-up can hide there too.');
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
  expect(said([70, 70, 70, 70])).toBe('');
});
