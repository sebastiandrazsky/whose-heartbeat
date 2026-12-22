import type { Reading } from './run';
import { isSure, type Policy } from './verdict';

/**
 * The record of a birth: every five minutes, were the two hearts told apart?
 * British guidance (NICE NG229, 1.4.35) asks staff to do this at least every five minutes in the pushing stage.
 */
export const BLOCK = 300;
/** Seconds that count as a mix-up, and clear seconds needed to say that no mix-up was found. */
const LONG = 15, ENOUGH = 60;

/** `look`: look again, `open`: can't tell, `clear`: no mix-up found. A slow heart that may be the baby's also asks for a second look. */
export type State = 'look' | 'open' | 'clear';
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
    out.push({ from, to, likely, clear, shown, hers, state: likely >= LONG ? 'look' : clear >= ENOUGH ? 'clear' : 'open' });
  }
  return out;
}

/** Why a block got its mark, in one sentence. */
export function why(b: Block): string {
  const n = b.to - b.from;
  if (b.state === 'look') return `For ${b.likely} seconds the screen was likely not showing the baby.`;
  if (b.state === 'clear') return 'The software found no mix-up of 15 seconds or more.';
  return b.shown < n / 2 ? 'The monitor showed no number for most of it.' : b.hers < n / 2 ? 'The mother’s sensor gave no number for most of it.' : 'The numbers fit neither answer.';
}
