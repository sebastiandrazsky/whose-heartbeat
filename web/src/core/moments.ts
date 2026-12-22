import type { Reading } from './run';
import { SLOW, type Verdict } from './verdict';

/** A stretch someone should look at again after the birth. Seconds count from the start of the recording. */
export interface Suspect { from: number; to: number; /** A flagged second in the middle of it. */ at: number; /** Median number on the screen. */ screen: number; note: string }

const SHORTEST = 15, GAP = 10;

/** Joins flagged seconds that are at most GAP apart and keeps stretches with at least SHORTEST flagged seconds. */
export function suspects(readings: Reading[], screenAt: (second: number) => number): Suspect[] {
  const out: Suspect[] = [];
  let from = -1, last = -1, hits: number[] = [];
  const close = () => {
    if (from >= 0 && hits.length >= SHORTEST) {
      const values = hits.map(screenAt).filter((v) => v > 0).sort((a, b) => a - b), screen = Math.round(values[values.length >> 1] ?? 0);
      out.push({ from, to: last + 1, at: hits[hits.length >> 1], screen, note: screen < SLOW ? 'Slow rate. Baby or mother?' : 'Likely not the baby' });
    }
    from = -1; hits = [];
  };
  readings.forEach((r, s) => {
    if (r.verdict !== ('not-the-baby' satisfies Verdict)) return;
    if (from >= 0 && s - last > GAP) close();
    if (from < 0) from = s;
    last = s; hits.push(s);
  });
  close();
  return out;
}

export function toCsv(name: string, list: Suspect[]): string {
  // A leading apostrophe keeps spreadsheets from running a file name as a formula.
  const cell = (v: string | number) => { const t = String(v).replace(/^(?=[=+\-@])/, "'"); return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  return ['recording,from_second,to_second,screen_bpm,note', ...list.map((m) => [name, m.from, m.to, m.screen, m.note].map(cell).join(','))].join('\n') + '\n';
}
