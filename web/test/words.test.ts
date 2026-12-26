import { expect, test } from 'vitest';
import { check, slowHeart, type Check, type Decision } from '../src/core/moments';
import { HZ, type Recording } from '../src/core/recording';
import { Session } from '../src/core/session';
import { count } from '../src/ui/tail';
import {
  agreed,
  answered,
  beyond,
  boxes,
  hers,
  hid,
  moments,
  ONLY_ASKS,
  onlyUnsure,
  opens,
  reply,
  seenBefore,
  slowInAll,
  slowParts,
  slowThen,
  spelled,
  stale,
  stayed,
  without,
} from '../src/ui/words';

/** The sentences keep a number and its unit on one line. Here the spaces do not matter. */
const plain = (t: string) => t.replaceAll('\u00a0', ' ');

test('below "possibly not the baby" stands that my AI was unsure, not that it flagged nothing', () => {
  expect(onlyUnsure({ seconds: 17, unsure: 17, alarm: 0 })).toBe(
    'My AI was unsure in all 17 seconds. In the births used for design, such marks were right one time in three. The simulated alarm did not ring.',
  );
  expect(onlyUnsure({ seconds: 20, unsure: 18, alarm: 2 })).toContain(
    'unsure in 18 of these 20 seconds. In the births used for design, such marks were right one time in three. The simulated alarm rang in 2.',
  );
});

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
    'In one moment a normal number hid a slow heart: 27 seconds at 1:59:01 into the recording.',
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
    'In 3 moments a normal number hid a slow heart: 1 min 16 s together, the longest 27 seconds at 1:59:01 into the recording.',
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
    'In 2 moments a normal number hid a slow heart: 1 min 40 s together, the longest 1 min 40 s at 15:00 into the recording.',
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
    'Outside the listed moments the AI flagged 36 seconds and was unsure for 7 minutes.',
  );
  expect(plain(beyond(0, 61, true))).toBe('Outside the listed moments the AI was unsure for 1 min 1 s.');
  expect(plain(beyond(0, 0, false))).toBe('The AI flagged nothing.');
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

/** Moment 8 of Birth 7: 117 seconds long, 57 of them checked. */
const half: Check = {
  ...{ read: 57, wrong: 31, right: 11, met: 96, near: 94, at: 0, screen: 125, mother: 134, baby: 77 },
  ...{ times: 1, slow: 26, slowAt: 77, slowMost: false, slowLow: 60, slowHigh: 100 },
};
test('a slow heart is said of all the wrong seconds only if it holds for all of them', () => {
  expect(plain(slowThen(half))).toBe(
    'In 26 of the 31 wrong seconds the baby’s heart was slow: between 60 and 100.',
  );
  expect(plain(slowThen({ ...half, slow: 31 }))).toBe(
    'Where the number was wrong, the baby’s heart was slow: between 60 and 100.',
  );
  // One or two seconds that differ are left out where the others are close together, and only there.
  expect(plain(slowThen({ ...half, slow: 28, slowMost: true }))).toBe(
    'Where the number was wrong, the baby’s heart was slow: mostly around 77, lowest 60.',
  );
  expect(plain(slowThen({ ...half, slow: 30 }))).toMatch(/^In 30 of the 31 wrong seconds/);
  expect(plain(slowThen({ ...half, slow: 27, slowMost: true }))).toMatch(/^In 27 of the 31 wrong seconds/);
});

test('the electrode speaks for a moment only if it checked half of it, and calls most of it wrong only if it showed that', () => {
  const said = (d: Decision, c: Partial<Check> = {}, length = 117) =>
    plain(reply(d, { ...half, ...c }, length));
  expect(said('mother')).toBe('The electrode agrees where it could check: not the baby in 31 of 57 seconds.');
  expect(said('baby')).toBe(
    'The electrode disagrees where it could check: not the baby in 31 of 57 seconds.',
  );
  expect(said('unclear')).toBe('Where the electrode could check, it says: not the baby in 31 of 57 seconds.');
  expect(said('changed')).toBe('The electrode agrees where it could check: partly the baby, partly not.');
  expect(said('mother', { wrong: 20 })).toBe(
    'Where the electrode could check, it says: partly the baby, partly not.',
  );
  const right = { wrong: 2, right: 50 };
  expect(said('baby', right)).toBe(
    'The electrode agrees where it could check: the baby in 50 of 57 seconds. There the monitor was right.',
  );
  expect(said('mother', right)).toMatch(
    /^The electrode disagrees where it could check: the baby in 50 of 57/,
  );
  // Half of the moment is enough to speak of the moment. “Most of this was not the baby” also needs half of it shown wrong.
  expect(said('mother', {}, 62)).toBe('The electrode agrees that most of this was not the baby.');
  expect(said('baby', {}, 62)).toBe('The electrode disagrees: most of this was not the baby.');
  expect(said('mother', { read: 59, wrong: 33 }, 111)).toBe(
    'The electrode agrees where it could check: not the baby in 33 of 59 seconds.',
  );
  expect(said('neither', { wrong: 50 }, 60)).toBe('The electrode agrees that this was not the baby.');
  expect(said('unclear', { wrong: 50 }, 60)).toBe('The electrode says: not the baby.');
  expect(said('changed', {}, 60)).toBe('The electrode agrees: partly the baby, partly not.');
  expect(said('mother', right, 60)).toBe(
    'The electrode disagrees: this was the baby. The monitor was right.',
  );
  // Too little to say anything stays what it was.
  expect(said('mother', { read: 3 })).toBe(
    'The electrode gave a number in only 3 seconds, too little to check it.',
  );
  expect(said('mother', { read: 0 })).toBe('The electrode gave no number here, so nothing can confirm it.');
  expect(said('mother', { wrong: 5 })).toBe('The electrode does not settle it.');
});

test('where a review opens, it says which answers were seen before and which moments are new, for any list', () => {
  expect([[4], [4, 5], [4, 5, 6], [1, 2, 3, 6], [2, 5, 6, 8, 9, 10]].map(moments)).toEqual([
    'moment 4',
    'moments 4 and 5',
    'moments 4 to 6',
    'moments 1 to 3 and 6',
    'moments 2, 5, 6 and 8 to 10',
  ]);
  const list = (length: number, known: number[], can: number[]) =>
      Array.from({ length }, (_, k) => ({
        n: k + 1,
        known: known.includes(k + 1),
        can: can.includes(k + 1),
      })),
    /** Opens with moment `n`. With `mine` it was answered on the first page, so it is not open any more. */
    said = (all: ReturnType<typeof list>, n: number, mine = false) =>
      opens(
        all[n - 1],
        mine,
        all.filter((m) => !mine || m.n !== n),
      );
  // Birth 7 after the replay, with an answer from the first page and without one.
  const seven = list(11, [7, 8, 9, 10, 11], [7, 8, 9]);
  expect(stale(seven)).toBe(true);
  expect(said(seven, 7, true)).toBe(
    'You have seen the answers to moments 8 to 11. Moments 1 to 6 are new, but no electrode can check them.',
  );
  expect(said(seven, 7)).toBe(
    'You have seen the answers to moments 7 to 11. Moments 1 to 6 are new, but no electrode can check them.',
  );
  // Only the minute of the first page was seen.
  expect(said(list(11, [7], [7, 8, 9]), 8)).toBe(
    'You have seen the answer to moment 7, so we start with moment 8. Moments 1 to 6 come at the end.',
  );
  expect(said(list(11, [7], [7, 8, 9]), 7, true)).toBe(
    'Moments 1 to 6 come at the end, because no electrode can check them.',
  );
  // Another birth, in which something new can still be checked.
  const five = list(
    22,
    [19],
    [...Array(21)].map((_, k) => k + 2),
  );
  expect(stale(five)).toBe(false);
  expect(said(five, 2)).toBe(
    'You have seen the answer to moment 19, so we start with moment 2. Moment 1 comes at the end.',
  );
  // After the finished record nothing is new. In an own file nothing was seen, with an electrode or without one.
  expect(said(list(3, [1, 2, 3], [2]), 2)).toBe('You have seen the answers to moments 1 to 3.');
  expect(said(list(4, [3, 4], [3]), 3)).toBe(
    'You have seen the answers to moments 3 and 4. Moments 1 and 2 are new, but no electrode can check them.',
  );
  expect(said(list(3, [], [2, 3]), 2)).toBe(
    'We start with moment 2, because the electrode can check it. Moment 1 comes at the end.',
  );
  expect(said(list(3, [], [1, 3]), 1)).toBe('');
  expect(said(list(3, [], []), 1)).toBe('');
  // A moment to which the page itself leads was picked, and says so. What stands before it comes at the end, although it can be checked.
  const nine = list(9, [], [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const picked = 'This moment was picked by hand.';
  expect(opens(nine[6]!, false, nine, true)).toBe(`${picked} Moments 1 to 6 come at the end.`);
  expect(opens(nine[0]!, false, nine, true)).toBe(picked);
  // The record names how many moments the list has. “4 of these moments” after “your 3 answers” read like 4 of 3.
  expect([
    seenBefore(0, 3, 0),
    seenBefore(1, 1, 0),
    seenBefore(1, 1, 1),
    seenBefore(1, 11, 1),
    seenBefore(4, 11, 2),
    seenBefore(2, 2, 2),
    seenBefore(3, 3, 0),
  ]).toEqual([
    '',
    'You had seen the answer before you decided.',
    'You had seen the answer before you decided, so it is not compared with the electrode.',
    'You had seen the answer to one of the 11 moments before you decided, so one answer is not compared with the electrode.',
    'You had seen the answers to 4 of the 11 moments before you decided, so 2 answers are not compared with the electrode.',
    'You had seen the answers to both moments before you decided, so 2 answers are not compared with the electrode.',
    'You had seen the answers to all 3 moments before you decided.',
  ]);
});

test('beside the question about a low number stands why the AI only asks', () => {
  expect(ONLY_ASKS).toBe(
    'Under 110 the AI asks instead of deciding, because a low number can also be a baby in trouble.',
  );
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

test('the headline answers the question of the page, for whoever was right and for whoever was not', () => {
  const said = (wrong: boolean, hers: boolean) =>
    (['baby', 'mother', 'neither', null] as const).map((guess) => answered(guess, 137, wrong, hers));
  expect(said(true, true)).toEqual([
    'You took 137 for the baby’s heart. It was most likely the mother’s.',
    'You were right. 137 was most likely the mother’s heart.',
    '137 was not the baby’s heart. It was most likely the mother’s.',
    'The monitor took 137 for the baby’s heart. It was most likely the mother’s.',
  ]);
  // The electrode shows that the number was wrong. Where her pulse was not close to it, it stays open whose it was.
  expect(said(true, false)).toEqual([
    'You took 137 for the baby’s heart. The belt had lost the baby.',
    '137 was not the baby’s heart, but not clearly the mother’s either.',
    'You were right. 137 was not the baby’s heart, and not clearly the mother’s.',
    'The monitor took 137 for the baby’s heart. The belt had lost the baby.',
  ]);
  for (const hers of [true, false])
    expect(said(false, hers)).toEqual([
      'You were right. 137 was the baby’s heart.',
      'You took 137 for the mother’s heart. It was the baby’s.',
      'This time the monitor was right. 137 was the baby’s heart.',
      'This time the monitor was right. 137 was the baby’s heart.',
    ]);
});

test('below the headline: what the AI did without the electrode, in one form whether it caught much or little', () => {
  const n = {
    ...{ seconds: 40, met: 0, near: 0, read: 0, off: 0, right: 0, doubted: 0 },
    ...{ alarm: 0, falsely: 0, flagged: 20, unsure: 15 },
  };
  expect(without(true, { ...n, alarm: 5 })).toBe(
    'My AI caught 20 of these 40 seconds. A simulated monitor alarm caught 5.',
  );
  expect(without(true, n)).toBe(
    'My AI caught 20 of these 40 seconds. A simulated monitor alarm caught none.',
  );
  expect(without(true, { ...n, flagged: 3, alarm: 3 })).toBe(
    'My AI caught 3 of these 40 seconds. A simulated monitor alarm caught 3.',
  );
  expect(without(true, { ...n, flagged: 0, alarm: 30, falsely: 2 })).toBe(
    'My AI caught none of these 40 seconds. A simulated monitor alarm caught 30.',
  );
  // The monitor was right. Then every doubt speaks against the AI, and an alarm was a mistake if the electrode agreed in all its seconds.
  expect(without(false, { ...n, flagged: 1, alarm: 3, falsely: 3 })).toBe(
    'My AI doubted the number in 16 of the last 40 seconds. A simulated alarm rang in 3, by mistake.',
  );
  expect(without(false, { ...n, flagged: 0, unsure: 0, alarm: 3, falsely: 2 })).toBe(
    'My AI found no mix-up in the last 40 seconds. A simulated alarm rang in 3.',
  );
  // After the replay no flag is counted here: only a part of the seconds could be checked, and that is said.
  const c = { ...n, read: 10, off: 4, right: 3, doubted: 2 };
  expect(stayed(12, c, 40)).toEqual([
    'It happened again. My AI kept doubting the number.',
    'The simulated alarm rang first. In this replay my AI took 12 seconds, then doubted nearly every one.',
    'The electrode could check 10 of the 40 shaded seconds.',
  ]);
});

test('the whole birth: the headline says what a black box means, and names only the boxes that are there', () => {
  const next = 'Go through them moment by moment: you decide first, then my AI answers.';
  expect(boxes({ look: 7, open: 1, clear: 18 }, 'That was one minute of 129.')).toEqual([
    'In the 7 black boxes my AI doubts whose heart was on the screen.',
    'That was one minute of 129. Every box is five minutes. White: no mix-up found. Striped: my AI can’t tell.',
    next,
  ]);
  expect(boxes({ look: 1, open: 0, clear: 2 }, 'One.').slice(0, 2)).toEqual([
    'In the one black box my AI doubts whose heart was on the screen.',
    'One. Every box is five minutes. White: no mix-up found.',
  ]);
  // It never says that a birth without a black box was fine, and it names nothing to go through.
  expect(boxes({ look: 0, open: 3, clear: 0 }, 'One.')).toEqual([
    'My AI marks no part of this birth to look at again.',
    'One. Every box is five minutes. Striped: my AI can’t tell.',
  ]);
  expect([1, 9, 10, 11].map(spelled)).toEqual(['one', 'nine', 'ten', '11']);
});

test('the seconds in the headline: flags and doubts are counted apart, and so are the alarms in which the electrode agreed', () => {
  const line = (f: (s: number) => number) => Float32Array.from({ length: 40 * HZ }, (_, i) => f(i / HZ)),
    s = new Session(
      {
        seconds: 40,
        toco: line(() => 0),
        belt: line(() => 130),
        // Her pulse is close from second 10 to 20. The electrode agrees up to second 14.
        mother: line((t) => (t >= 10 && t < 20 ? 128 : 90)),
        electrode: line((t) => (t < 14 ? 131 : 70)),
      },
      8,
      { flag: 0.5, doubt: 0.1, motherSilent: 60 },
      Array.from({ length: 40 }, (_, t) => ({
        p: 0,
        verdict: t < 20 ? ('no-mixup-found' as const) : t < 33 ? 'not-the-baby' : 'cannot-tell',
        // Without a number from her sensor for over a minute, a flag is drawn as a doubt.
        motherAge: t < 30 ? 0 : 61,
      })),
    );
  expect(count(s, 5, 40)).toMatchObject({ seconds: 35, alarm: 10, falsely: 4, flagged: 10, unsure: 10 });
});
