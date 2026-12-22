import type { Reading } from './run';
import { isSure, type Policy } from './verdict';

/**
 * The record of a birth: every five minutes, were the two hearts told apart?
 * British guidance (NICE NG229, 1.4.35) asks staff to do this at least every five minutes in the pushing stage.
 */
export const BLOCK = 300;
/** Seconds that count as a mix-up, and clear seconds needed to call the hearts told apart. */
const LONG = 15, ENOUGH = 60;

/** `look`: look again, `apart`: told apart, `open`: not told apart. A slow heart that may be the baby's also asks for a second look. */
export type State = 'look' | 'apart' | 'open';
export interface Block { from: number; to: number; state: State; /** Seconds likely not the baby, without a mix-up, with a number on the screen, and with a recent number from her sensor. */ likely: number; clear: number; shown: number; hers: number }

export function record(readings: Reading[], policy: Policy, seconds = readings.length): Block[] {
  const out: Block[] = [];
  for (let from = 0; from < seconds; from += BLOCK) {
    const to = Math.min(seconds, from + BLOCK); let likely = 0, clear = 0, shown = 0, hers = 0;
    // The last piece of a birth is often short. It joins the block before it unless it holds a minute.
    if (to - from < ENOUGH && out.length) { out.at(-1)!.to = to; break; }
    for (let s = from; s < to; s++) {
      const r = readings[s]; if (!r) continue;
      const sure = isSure(r.motherAge, policy); if (sure) hers++;
      if (r.verdict === 'no-signal') continue;
      shown++; if (r.verdict === 'not-the-baby' && sure) likely++; else if (r.verdict === 'no-mixup-found') clear++;
    }
    out.push({ from, to, likely, clear, shown, hers, state: likely >= LONG ? 'look' : clear >= ENOUGH ? 'apart' : 'open' });
  }
  return out;
}

/** Why a block stays open, in the order in which someone could fix it. */
export function whyOpen(b: Block): string {
  const n = b.to - b.from;
  if (b.shown < n / 2) return 'The monitor showed no number for most of it';
  if (b.hers < n / 2) return 'The mother’s sensor was silent for most of it';
  return 'The numbers fit neither answer';
}
