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

/** Joins flagged seconds that are at most GAP apart and keeps stretches with at least SHORTEST flagged seconds. */
export function suspects(readings: Reading[], policy: Policy, screenAt: (second: number) => number, delay = 0): Suspect[] {
  const out: Suspect[] = [];
  let last = -1, hits: number[] = [];
  const add = (list: number[]) => {
    const sure = list.filter((s) => isSure(readings[s].motherAge, policy)), middle = (list[0] + list.at(-1)!) / 2;
    const near = (some: number[]) => some.filter((s) => screenAt(s) > 0 && screenAt(s + delay) > 0).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0], at = near(sure) ?? near(list) ?? list[list.length >> 1];
    out.push({ from: list[0], to: list.at(-1)! + 1, at, screen: Math.round(screenAt(at)), flagged: list.length, sure: sure.length * 2 >= list.length });
  };
  const close = () => {
    if (hits.length >= SHORTEST) {
      const start = hits[0], parts = Math.ceil((last + 1 - start) / LONGEST), size = (last + 1 - start) / parts;
      for (let k = 0; k < parts; k++) { const part = hits.filter((s) => Math.min(parts - 1, Math.floor((s - start) / size)) === k); if (part.length >= SHORTEST || parts === 1) add(part); }
    }
    hits = [];
  };
  readings.forEach((r, s) => {
    if (r.verdict !== 'not-the-baby') return;
    if (hits.length && s - last > GAP) close();
    last = s; hits.push(s);
  });
  close();
  return out;
}

/** Whose heartbeat the reviewer saw on the screen. */
export type Decision = 'mother' | 'baby' | 'unclear';
export interface Judged { moment: Suspect; decision?: Decision; /** The electrode at the same second, 0 without a reading. */ electrode: number; mother: number }

/** The finished review as a table. Every row says where it comes from. */
export function toCsv(name: string, list: Judged[]): string {
  // A leading apostrophe keeps spreadsheets from running a file name as a formula.
  const cell = (v: string | number) => { const t = String(v).replace(/^(?=[=+\-@])/, "'"); return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  const head = 'recording,from_second,to_second,looked_at_second,screen_bpm,mother_bpm,electrode_bpm,software,reviewer,source';
  return [head, ...list.map(({ moment: m, decision, electrode, mother }) => [name, m.from, m.to, m.at, m.screen, mother || '', electrode || '', m.sure ? 'likely not the baby' : 'possibly not the baby', decision ?? '', 'research demo, not for patient care'].map(cell).join(','))].join('\n') + '\n';
}
