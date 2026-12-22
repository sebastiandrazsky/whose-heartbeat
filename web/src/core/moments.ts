import type { Block } from './record';
import type { Reading } from './run';
import { isSure, type Policy } from './verdict';

/** A stretch someone should look at again after the birth. Seconds count from the start of the recording. */
export interface Suspect {
  from: number; to: number; /** A flagged second near its middle, if possible one whose answer arrives while the belt gives a number. */ at: number;
  /** The number on the screen at that second, and how many seconds were flagged. */ screen: number; flagged: number;
  /** False when most of it was judged without a recent number from the mother's sensor. */ sure: boolean;
}

/** A longer stretch is listed in parts, so that each part fits into one view and nobody signs off ten minutes at a glance. */
const SHORTEST = 15, GAP = 10, LONGEST = 120;

/** Sorted seconds in groups. A pause of up to GAP seconds does not end a group. */
function groups(seconds: number[]): number[][] {
  const out: number[][] = [];
  for (const s of seconds) { const last = out.at(-1); if (last && s - last.at(-1)! <= GAP) last.push(s); else out.push([s]); }
  return out;
}

/** Joins flagged seconds that are at most GAP apart and keeps stretches with at least SHORTEST flagged seconds. A block marked "look again" always gets at least one. */
export function suspects(readings: Reading[], policy: Policy, screenAt: (second: number) => number, delay = 0, blocks: Block[] = []): Suspect[] {
  const out: Suspect[] = [], flagged = readings.flatMap((r, s) => (r.verdict === 'not-the-baby' ? [s] : [])), known = (s: number) => isSure(readings[s].motherAge, policy);
  const add = (list: number[]) => {
    const sure = list.filter(known), middle = (list[0] + list.at(-1)!) / 2;
    const near = (some: number[]) => some.filter((s) => screenAt(s) > 0 && screenAt(s + delay) > 0).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0], at = near(sure) ?? near(list) ?? list[list.length >> 1];
    out.push({ from: list[0], to: list.at(-1)! + 1, at, screen: Math.round(screenAt(at)), flagged: list.length, sure: sure.length * 2 >= list.length });
  };
  for (const hits of groups(flagged)) {
    if (hits.length < SHORTEST) continue;
    const start = hits[0], end = hits.at(-1)! + 1, parts = Math.ceil((end - start) / LONGEST), size = (end - start) / parts;
    for (let k = 0; k < parts; k++) { const part = hits.filter((s) => Math.min(parts - 1, Math.floor((s - start) / size)) === k); if (part.length >= SHORTEST || parts === 1) add(part); }
  }
  for (const b of blocks) {
    if (b.state !== 'look' || out.some((m) => m.sure && m.from < b.to && m.to > b.from)) continue;
    add(groups(flagged.filter((s) => s >= b.from && s < b.to && known(s))).sort((p, q) => q.length - p.length)[0]);
  }
  return out.sort((a, b) => a.from - b.from);
}

/** What the electrode and the mother's sensor say about a whole stretch, in seconds. */
export interface Check {
  /** Screen and electrode both gave a number. */ read: number; /** More than 20 beats apart. */ wrong: number; /** Less than 8 beats apart. */ right: number;
  /** Screen and mother's sensor both gave a number, and how often they were within 10 beats. */ met: number; near: number;
  /** A second that shows what the stretch as a whole shows. */ at: number;
  /** The three numbers of that second: the ones the reviewer was shown. */ screen: number; mother: number; baby: number;
  /** 2 when the screen showed about twice the baby's number for most of the time it was wrong, 0.5 for half of it, else 1. A belt can count one heart twice. */ times: number;
}
/** The electrode's word on a stretch: was the screen wrong for a while, right almost all the time, something in between, or can it not say? */
export type Truth = 'wrong' | 'right' | 'mixed' | 'none';
export const truthOf = (c: Check): Truth => c.read < 5 ? 'none' : c.wrong >= SHORTEST || c.wrong * 2 >= c.read ? 'wrong' : c.right >= c.read * 0.8 && c.wrong < 5 ? 'right' : 'mixed';

type Numbers = (second: number) => { screen: number; mother: number; baby: number };
const WRONG = 20, SAME = 8;

export function check(m: { from: number; to: number; at: number }, numbers: Numbers): Check {
  const all = Array.from({ length: m.to - m.from }, (_, k) => ({ s: m.from + k, ...numbers(m.from + k) })).filter((x) => x.screen > 0);
  const read = all.filter((x) => x.baby > 0), off = read.filter((x) => Math.abs(x.screen - x.baby) > WRONG), on = read.filter((x) => Math.abs(x.screen - x.baby) < SAME), met = all.filter((x) => x.mother > 0);
  const c: Check = { read: read.length, wrong: off.length, right: on.length, met: met.length, near: met.filter((x) => Math.abs(x.screen - x.mother) <= 10).length, at: m.at, screen: 0, mother: 0, baby: 0, times: 1 };
  const kind = truthOf(c), shows = kind === 'wrong' ? off : kind === 'right' ? on : read;
  if (kind !== 'none') c.at = shows.map((x) => x.s).sort((a, b) => Math.abs(a - m.at) - Math.abs(b - m.at))[0] ?? m.at;
  const n = numbers(c.at); c.screen = Math.round(n.screen); c.mother = Math.round(n.mother); c.baby = Math.round(n.baby);
  // Only where the mother's pulse does not explain the number better: twice a slow heart is often close to hers.
  const hers = off.filter((x) => x.mother > 0), explained = hers.length >= 5 && hers.filter((x) => Math.abs(x.screen - x.mother) <= 10).length * 2 >= hers.length;
  if (!explained) for (const f of [2, 0.5]) if (off.filter((x) => Math.abs(x.screen / x.baby / f - 1) < 0.08).length >= off.length * 0.6 && off.length) c.times = f;
  return c;
}

/** Stretches in which the electrode shows a wrong number for SHORTEST seconds or more, and which no listed moment touches. */
export function missed(seconds: number, listed: Suspect[], numbers: Numbers): { from: number; to: number }[] {
  const off: number[] = [];
  for (let s = 0; s < seconds; s++) { const n = numbers(s); if (n.screen > 0 && n.baby > 0 && Math.abs(n.screen - n.baby) > WRONG) off.push(s); }
  return groups(off).filter((g) => g.length >= SHORTEST).map((g) => ({ from: g[0], to: g.at(-1)! + 1 })).filter((g) => !listed.some((m) => m.from < g.to && m.to > g.from));
}

/** Whose heartbeat the reviewer saw on the screen. */
export type Decision = 'mother' | 'baby' | 'neither' | 'unclear';
export interface Judged { moment: Suspect; decision?: Decision; /** Changed after the electrode was shown. */ changed?: boolean; /** Null until the decision is made. */ check: Check | null }

/** The finished review as a table. Every row says where it comes from. */
export function toCsv(name: string, list: Judged[]): string {
  // A leading apostrophe keeps spreadsheets from running a file name as a formula.
  const cell = (v: string | number) => { const t = String(v).replace(/^(?=[=+\-@])/, "'"); return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  const head = 'recording,from_second,to_second,shown_second,screen_bpm,mother_bpm,electrode_bpm,seconds_with_electrode,seconds_screen_wrong,software,reviewer,changed_after_electrode,source';
  return [head, ...list.map(({ moment: m, decision, changed, check: c }) => [name, m.from, m.to, c?.at ?? m.at, c?.screen || m.screen, c?.mother || '', c?.baby || '', c ? c.read : '', c ? c.wrong : '', m.sure ? 'likely not the baby' : 'possibly not the baby', decision ?? '', changed ? 'yes' : '', 'research demo, not for patient care'].map(cell).join(','))].join('\n') + '\n';
}
