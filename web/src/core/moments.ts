import type { Block } from './record';
import type { Reading } from './run';
import { isSure, SLOW, type Policy } from './verdict';

/** A stretch someone should look at again after the birth. Seconds count from the start of the recording. */
export interface Suspect {
  from: number;
  to: number;
  /** A flagged second near its middle, if possible one whose answer arrives while the belt gives a number. */ at: number;
  /** The number on the screen at that second. */ screen: number;
  /** False when most of it was judged without a recent number from the mother's sensor. */ sure: boolean;
}

/** A longer stretch is listed in parts, so that each part fits into one view and nobody signs off ten minutes at a glance. */
const SHORTEST = 15,
  GAP = 10,
  LONGEST = 120;

/** Sorted seconds in groups. A pause of up to GAP seconds does not end a group. */
function groups(seconds: number[]): number[][] {
  const out: number[][] = [];
  for (const s of seconds) {
    const last = out.at(-1);
    if (last && s - last.at(-1)! <= GAP) last.push(s);
    else out.push([s]);
  }
  return out;
}

/** Joins flagged seconds that are at most GAP apart and keeps stretches with at least SHORTEST flagged seconds. A block marked "look again" always gets at least one. No two moments share a second. */
export function suspects(
  readings: Reading[],
  policy: Policy,
  screenAt: (second: number) => number,
  delay = 0,
  blocks: Block[] = [],
): Suspect[] {
  const out: Suspect[] = [],
    flagged = readings.flatMap((r, s) => (r.verdict === 'not-the-baby' ? [s] : [])),
    known = (s: number) => isSure(readings[s].motherAge, policy);
  const add = (list: number[]) => {
    const sure = list.filter(known),
      middle = (list[0] + list.at(-1)!) / 2;
    const near = (some: number[]) =>
        some
          .filter((s) => screenAt(s) > 0 && screenAt(s + delay) > 0)
          .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0],
      at = near(sure) ?? near(list) ?? list[list.length >> 1];
    out.push({
      from: list[0],
      to: list.at(-1)! + 1,
      at,
      screen: Math.round(screenAt(at)),
      sure: sure.length * 2 >= list.length,
    });
  };
  for (const hits of groups(flagged)) {
    if (hits.length < SHORTEST) continue;
    const start = hits[0],
      end = hits.at(-1)! + 1,
      parts = Math.ceil((end - start) / LONGEST),
      size = (end - start) / parts;
    for (let k = 0; k < parts; k++) {
      const part = hits.filter((s) => Math.min(parts - 1, Math.floor((s - start) / size)) === k);
      if (part.length >= SHORTEST || parts === 1) add(part);
    }
  }
  for (const b of blocks) {
    if (b.state !== 'look' || out.some((m) => m.sure && m.from < b.to && m.to > b.from)) continue;
    const sure = groups(flagged.filter((s) => s >= b.from && s < b.to && known(s))).sort(
        (p, q) => q.length - p.length,
      )[0],
      [first, last] = [sure[0], sure.at(-1)!];
    // Its seconds leave the unsure stretches they came from. Else they would be asked about twice, and one answer could fill two rows.
    for (const m of out.filter((x) => x.from <= last && x.to > first)) {
      out.splice(out.indexOf(m), 1);
      const hits = flagged.filter((s) => s >= m.from && s < m.to);
      for (const rest of [hits.filter((s) => s < first), hits.filter((s) => s > last)])
        if (rest.length >= SHORTEST) add(rest);
    }
    add(sure);
  }
  return out.sort((a, b) => a.from - b.from);
}

/** What the electrode and the mother's sensor say about a whole stretch, in seconds. */
export interface Check {
  /** Screen and electrode both gave a number. */ read: number;
  /** More than 20 beats apart. */ wrong: number;
  /** Less than 8 beats apart. */ right: number;
  /** Screen and mother's sensor both gave a number, and how often they were within 10 beats. */ met: number;
  near: number;
  /** A second that shows what the stretch as a whole shows. */ at: number;
  /** The three numbers of that second. The review opens the moment with it, and the record keeps these numbers wherever the cursor stood. */ screen: number;
  mother: number;
  baby: number;
  /** 2 when the screen showed about twice the baby's number for most of the time it was wrong, 0.5 for half of it, else 1. A belt can count one heart twice. */ times: number;
  /** Seconds in which the baby's heart was under 110 behind a wrong number of 110 or more, and its middle value there. */ slow: number;
  slowAt: number;
  /** How far that value speaks for the others: at least half of them are within 10 beats of it. */ slowMost: boolean;
  /** The lowest of these values that lasted, and the highest. 0 where no low one can be trusted. */ slowLow: number;
  slowHigh: number;
}
/** Seconds the electrode needs to judge a stretch. */
export const LEAST = 5;
/** The same in words. */
export const SAYS: Record<Truth, string> = {
  wrong: 'not the baby',
  part: 'partly not the baby',
  right: 'the baby',
  mixed: 'not settled',
  none: '',
};
/** The electrode's word on a stretch: was the screen wrong for a while, right almost all the time, something in between, or can it not say? */
export type Truth = 'wrong' | 'part' | 'right' | 'mixed' | 'none';
export const truthOf = (c: Check): Truth =>
  c.read < LEAST
    ? 'none'
    : c.wrong >= c.read * 0.8
      ? 'wrong'
      : c.wrong >= SHORTEST || c.wrong * 2 >= c.read
        ? 'part'
        : c.right >= c.read * 0.8 && c.wrong < 5
          ? 'right'
          : 'mixed';

/** Whether the electrode agrees with a decision. It can show that the number was wrong, not whose it was, so "neither" fits as well as "the mother's". "Can't tell" is no mistake, and "it changed" fits a stretch that was partly the baby. Whatever the electrode does not settle stays open. */
export type Fit = 'agrees' | 'disagrees' | 'open';
export function fits(d: Decision, c: Check): Fit {
  const says = truthOf(c);
  if (d === 'unclear' || says === 'none' || says === 'mixed') return 'open';
  if (d === 'changed') return says === 'part' && c.right >= LEAST ? 'agrees' : 'open';
  if (says === 'right') return d === 'baby' ? 'agrees' : 'disagrees';
  if (c.wrong * 2 < c.read) return 'open';
  return d === 'baby' ? 'disagrees' : 'agrees';
}

type Numbers = (second: number) => { screen: number; mother: number; baby: number };
const WRONG = 20,
  SAME = 8;

/** The lowest rate that lasted: the middle one of three seconds in a row, so that a single stray reading does not count. An electrode that misses every second beat shows half the rate. What looks like that is no lowest rate. */
function lasting(slow: { s: number; baby: number }[], middle: number): number {
  let low = Infinity;
  for (let k = 2; k < slow.length; k++)
    if (slow[k].s - slow[k - 2].s === 2)
      low = Math.min(
        low,
        slow
          .slice(k - 2, k + 1)
          .map((x) => x.baby)
          .sort((a, b) => a - b)[1],
      );
  return low < Infinity && low >= middle * 0.6 ? low : 0;
}

/** `flagged` says which seconds the AI flagged. One of those is shown if it can be, so that the second and the whole stretch tell the same story. */
export function check(
  m: { from: number; to: number; at: number },
  numbers: Numbers,
  flagged: (second: number) => boolean = () => false,
  /** Whether the electrode sent a new number within this second. */ heard: (
    second: number,
  ) => boolean = () => true,
): Check {
  const all = Array.from({ length: m.to - m.from }, (_, k) => ({
    s: m.from + k,
    ...numbers(m.from + k),
  })).filter((x) => x.screen > 0);
  const read = all.filter((x) => x.baby > 0),
    off = read.filter((x) => Math.abs(x.screen - x.baby) > WRONG),
    on = read.filter((x) => Math.abs(x.screen - x.baby) < SAME),
    met = all.filter((x) => x.mother > 0);
  const c: Check = {
    read: read.length,
    wrong: off.length,
    right: on.length,
    met: met.length,
    near: met.filter((x) => Math.abs(x.screen - x.mother) <= 10).length,
    at: m.at,
    screen: 0,
    mother: 0,
    baby: 0,
    times: 1,
    slow: 0,
    slowAt: 0,
    slowMost: false,
    slowLow: 0,
    slowHigh: 0,
  };
  const hidden = off.filter((x) => x.screen >= SLOW && x.baby < SLOW),
    rates = hidden.map((x) => x.baby).sort((a, b) => a - b);
  c.slow = hidden.length;
  const middle = rates[rates.length >> 1] ?? 0;
  c.slowAt = Math.round(middle);
  c.slowMost = rates.filter((v) => Math.abs(v - middle) <= 10).length * 2 >= rates.length;
  c.slowHigh = Math.round(rates.at(-1) ?? 0);
  c.slowLow = Math.round(
    lasting(
      hidden.filter((x) => heard(x.s)),
      middle,
    ),
  );
  const kind = truthOf(c),
    shows =
      kind === 'wrong' || kind === 'part'
        ? hidden.length >= 5
          ? hidden
          : off
        : kind === 'right'
          ? on
          : read;
  // Behind a normal number, the second shown is one in which the heart was about as slow as the sentence says.
  const far = (s: number) => (shows === hidden ? Math.abs(numbers(s).baby - c.slowAt) : 0);
  if (kind !== 'none')
    c.at =
      shows
        .map((x) => x.s)
        .sort(
          (a, b) =>
            Number(flagged(b)) - Number(flagged(a)) ||
            far(a) - far(b) ||
            Math.abs(a - m.at) - Math.abs(b - m.at),
        )[0] ?? m.at;
  const n = numbers(c.at);
  c.screen = Math.round(n.screen);
  c.mother = Math.round(n.mother);
  c.baby = Math.round(n.baby);
  // Only where the mother's pulse does not explain the number better: twice a slow heart is often close to hers.
  const hers = off.filter((x) => x.mother > 0),
    explained =
      hers.length >= 5 && hers.filter((x) => Math.abs(x.screen - x.mother) <= 10).length * 2 >= hers.length;
  if (!explained)
    for (const f of [2, 0.5])
      if (
        off.filter((x) => Math.abs(x.screen / x.baby / f - 1) < 0.08).length >= off.length * 0.6 &&
        off.length
      )
        c.times = f;
  return c;
}

/** Where the electrode shows a wrong number outside every listed moment: all such seconds, and the stretches with SHORTEST or more of them. */
export interface Outside {
  seconds: number;
  stretches: { from: number; to: number }[];
}
export function outside(seconds: number, listed: { from: number; to: number }[], numbers: Numbers): Outside {
  const off: number[] = [];
  for (let s = 0; s < seconds; s++) {
    const n = numbers(s);
    if (
      n.screen > 0 &&
      n.baby > 0 &&
      Math.abs(n.screen - n.baby) > WRONG &&
      !listed.some((m) => s >= m.from && s < m.to)
    )
      off.push(s);
  }
  return {
    seconds: off.length,
    stretches: groups(off)
      .filter((g) => g.length >= SHORTEST)
      .map((g) => ({ from: g[0], to: g.at(-1)! + 1 })),
  };
}

/** How long the baby's heart was slow in the whole recording, and what the monitor showed in those seconds. */
export interface SlowHeart {
  /** Seconds in which the electrode gave a number, and those of them under 110. */ read: number;
  slow: number;
  /** The monitor showed a number under 110 as well. */ low: number;
  /** It showed none. */ none: number;
  /** It showed 110 or more, more than 20 beats away: in the given stretches, and elsewhere. */ hidden: number;
  brief: number;
  /** It showed 110 or more, but not more than 20 beats away. */ near: number;
  stretches: number;
}
/** The four parts and `near` together are `slow`. `stretches` are the ones the record names. */
export function slowHeart(
  seconds: number,
  stretches: { from: number; to: number }[],
  numbers: Numbers,
): SlowHeart {
  const n = { read: 0, slow: 0, low: 0, none: 0, hidden: 0, brief: 0, near: 0, stretches: stretches.length };
  for (let s = 0; s < seconds; s++) {
    const { screen, baby } = numbers(s);
    if (!(baby > 0)) continue;
    n.read++;
    if (baby >= SLOW) continue;
    n.slow++;
    if (!(screen > 0)) n.none++;
    else if (screen < SLOW) n.low++;
    else if (screen - baby <= WRONG) n.near++;
    else if (stretches.some((m) => s >= m.from && s < m.to)) n.hidden++;
    else n.brief++;
  }
  return n;
}

/** Whose heartbeat the reviewer saw on the screen. */
export type Decision = 'mother' | 'baby' | 'neither' | 'changed' | 'unclear';
export interface Judged {
  from: number;
  to: number;
  /** What the AI said about it, or that it did not list it. */ ai: string;
  decision?: Decision;
  /** The answer before the AI, the alarm and perhaps the electrode were seen, if it was changed later. */ first?: Decision;
  /** Filled in to show a finished record, not decided by anyone. */ example?: boolean;
  /** The answers had been on the screen before the decision, so it is no independent one. */ seen?: boolean;
  check: Check;
  /** Nobody has decided yet, so the electrode's numbers stay out. */ open: boolean;
}
export interface Paper {
  recording: string;
  caseNumber: string;
  reviewer: string;
  remarks: string;
  /** Clock time of a second, if the start of the recording is known. */ clock: (second: number) => string;
}

/** The review as a table. Every row carries the case and says where it comes from. */
export function toCsv(p: Paper, list: Judged[]): string {
  // A leading apostrophe keeps spreadsheets from running a file name as a formula.
  const cell = (v: string | number) => {
    const t = String(v).replace(/^(?=[=+\-@])/, "'");
    return /[",\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const words: Partial<Record<Decision, string>> = { changed: 'it changed', unclear: "can't tell" },
    word = (d?: Decision) => (d ? (words[d] ?? d) : '');
  const head =
    'recording,case_number,reviewed_by,from_second,to_second,from_clock_time,shown_second,screen_bpm,mother_bpm,electrode_bpm,seconds_with_mother,seconds_within_10_of_mother,seconds_with_electrode,seconds_over_20_from_electrode,electrode_says,seconds_slow_behind_normal_number,electrode_bpm_then,ai,decision,first_decision,answer_seen_before,remarks,source';
  return (
    [
      head,
      ...list.map(({ from, to, ai, decision, first, example, seen, check: c, open }) =>
        [
          p.recording,
          p.caseNumber,
          p.reviewer,
          from,
          to,
          p.clock(from),
          c.at,
          c.screen || '',
          c.mother || '',
          open ? '' : c.baby || '',
          c.met,
          c.near,
          open ? '' : c.read,
          open ? '' : c.wrong,
          open ? '' : SAYS[truthOf(c)],
          open ? '' : c.slow,
          open ? '' : c.slowAt || '',
          open ? '' : ai,
          word(decision),
          word(first),
          decision && seen ? 'yes' : '',
          p.remarks,
          `${example ? 'example decision, ' : ''}research demo, not for patient care`,
        ]
          .map(cell)
          .join(','),
      ),
    ].join('\n') + '\n'
  );
}
