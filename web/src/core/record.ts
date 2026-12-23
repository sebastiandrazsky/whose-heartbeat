import type { Reading } from './run';
import { isSure, SLOW, type Policy } from './verdict';

/**
 * The record of a birth: every five minutes, were the two hearts told apart?
 * British guidance (NICE NG229, 1.4.35) asks staff to do this at least every five minutes in the second stage of labour.
 */
export const BLOCK = 300;
/** Seconds that count as a mix-up, and clear seconds needed to say that no mix-up was found. */
const LONG = 15,
  ENOUGH = 60;

/** `look`: look again, `open`: can't tell, `clear`: no mix-up found. A low number that may be the baby's own slow heart also asks for a second look. */
export type State = 'look' | 'open' | 'clear';
export interface Block {
  from: number;
  to: number;
  state: State;
  /** Seconds likely not the baby, without a mix-up, with a number on the screen, and with a recent number from her sensor. */ likely: number;
  clear: number;
  shown: number;
  hers: number;
  /** Those of the first with a number under 110 on the screen, about which nothing is claimed. */ low: number;
  /** Its mark comes from a listed moment that reaches into it, not from its own seconds. */ reached?: true;
}

export function record(
  readings: Reading[],
  policy: Policy,
  seconds = readings.length,
  screenAt: (second: number) => number = () => 0,
): Block[] {
  const out: Block[] = [];
  for (let from = 0, to = 0; from < seconds; from = to) {
    // The last piece of a birth is often short. It joins the block before it unless it holds a minute.
    to = seconds - from - BLOCK < ENOUGH ? seconds : from + BLOCK;
    let likely = 0,
      clear = 0,
      shown = 0,
      hers = 0,
      low = 0;
    for (let s = from; s < to; s++) {
      const r = readings[s];
      if (!r) continue;
      const sure = isSure(r.motherAge, policy);
      if (sure) hers++;
      if (r.verdict === 'no-signal') continue;
      shown++;
      if (r.verdict === 'not-the-baby' && sure) {
        likely++;
        const n = screenAt(s);
        if (n > 0 && n < SLOW) low++;
      } else if (r.verdict === 'no-mixup-found') clear++;
    }
    out.push({
      from,
      to,
      likely,
      clear,
      shown,
      hers,
      low,
      state: likely >= LONG ? 'look' : clear >= ENOUGH ? 'clear' : 'open',
    });
  }
  return out;
}

/**
 * The marks and the list never contradict each other. A mix-up across the border of two blocks can leave fewer than 15 seconds in each,
 * and one without her sensor counts in none. No block it reaches into may say that no mix-up was found.
 */
export const agree = (blocks: Block[], listed: { from: number; to: number; sure: boolean }[]): Block[] =>
  blocks.map((b) => {
    const here = listed.filter((m) => m.from < b.to && m.to > b.from),
      state = here.some((m) => m.sure) ? 'look' : here.length && b.state === 'clear' ? 'open' : b.state;
    return b.state === 'look' || state === b.state ? b : { ...b, state, reached: true };
  });

/** What a block that can't be judged lacks: a number on the monitor, one from the mother's sensor, or numbers that settle it. */
export const missing = (b: Block): 'monitor' | 'mother' | 'numbers' =>
  b.shown < (b.to - b.from) / 2 ? 'monitor' : b.hers < (b.to - b.from) / 2 ? 'mother' : 'numbers';

/** Why a block got its mark, in one sentence. */
export function why(b: Block): string {
  const high = b.likely - b.low,
    low = 'may be the mother’s pulse or a slow heart of the baby';
  if (b.reached)
    return b.state === 'look'
      ? 'A moment on the list reaches into these minutes.'
      : 'A possible moment reaches into these minutes. The mother’s sensor gave no number then.';
  if (b.state === 'look')
    return !b.low
      ? `For ${high} seconds the screen was likely not showing the baby.`
      : !high
        ? `For ${b.low} seconds the screen showed a low number that ${low}.`
        : `For ${high} seconds the screen was likely not showing the baby. For ${b.low} more it showed a low number that ${low}.`;
  // Not "found no mix-up": shorter ones and those the AI missed are not on the list.
  if (b.state === 'clear')
    return 'The AI flagged fewer than 15 seconds here while the mother’s sensor was working.';
  return {
    monitor: 'The monitor showed no number for most of it.',
    mother: 'The mother’s sensor gave no number for most of it.',
    numbers: 'The numbers fit neither answer.',
  }[missing(b)];
}
