import type { Session } from './session';
import { SLOW } from './verdict';

/** What the belt did shortly before or inside a stretch: it fell silent, and came back at another number. */
export interface Break {
  at: number;
  jump: number;
  /** Seconds without a number. */ quiet: number;
}
const SILENT = 2,
  JUMP = 15,
  BEFORE = 20,
  RISE = 15,
  /** How far back a slow number still makes a rise a recovery, in seconds. */ DIP = 60;

/** The last break before a stretch, or else the first one inside it. Only the belt counts here, never the electrode or the AI. */
export function brokeOff(s: Session, from: number, to: number): Break | null {
  const { belt } = s.recording,
    first = Math.max(0, (from - BEFORE) * 4),
    found: Break[] = [];
  let last = 0,
    quiet = 0,
    since = 0,
    before = first - 1;
  // A silence may have begun long before. Then the number that counts is the last one the belt gave.
  while (before >= 0 && !(belt[before] > 0)) before--;
  if (before >= 0) {
    last = belt[before];
    quiet = first - 1 - before;
    since = before + 1;
  }
  for (let i = first; i < Math.min(belt.length, to * 4); i++) {
    const v = belt[i];
    if (!(v > 0)) {
      if (!quiet++) since = i;
      continue;
    }
    if (last && quiet >= SILENT * 4 && Math.abs(v - last) >= JUMP)
      found.push({ at: since >> 2, jump: Math.round(v) - Math.round(last), quiet: quiet >> 2 });
    last = v;
    quiet = 0;
  }
  return found.filter((b) => b.at <= from + 5).at(-1) ?? found[0] ?? null;
}

/** The belt’s number rose by 15 beats or more and stayed there for 15 seconds or more, which is how the guideline defines an acceleration. A climb back from under 110 is none: a baby’s heart that recovers from a dip rises too. */
export function spedUp(s: Session, from: number, to: number): boolean {
  const { belt } = s.recording,
    start = (from - BEFORE) * 4;
  let least = Infinity,
    high = 0;
  for (let i = Math.max(0, (from - DIP) * 4); i < Math.min(belt.length, to * 4); i++) {
    const v = belt[i];
    if (!(v > 0)) continue;
    if (v < SLOW) return false;
    if (i < start) continue;
    if (v < least) least = v;
    if (v < least + JUMP) high = 0;
    else if (++high >= RISE * 4) return true;
  }
  return false;
}

/** The stage of labour the recording notes for a second. The files of the visitor and some of the births say nothing about it. */
export const stageAt = (second: number, began: number | null | undefined): 'first' | 'second' | null =>
  began == null ? null : second < began ? 'first' : 'second';
