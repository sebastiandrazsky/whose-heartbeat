import { FeatureStream } from './features';
import { MixupNet } from './net';
import { HZ, type Recording } from './recording';
import { decide, type Policy, type Verdict } from './verdict';

export interface Reading { /** Probability that the screen is not showing the baby; NaN without a belt reading. */ p: number; verdict: Verdict; motherAge: number }

/** Feeds a recording to the network second by second, the way a monitor would, and yields the answer for `delay` seconds ago. */
export class LiveCheck {
  private readonly features = new FeatureStream();
  private readonly buffer = new Float32Array(37);
  private readonly ages: number[] = [];
  private fed = 0;

  /** With `r` and `start` it begins in the middle of a recording, as if it had been listening from the beginning. */
  constructor(private readonly net: MixupNet, private readonly policy: Policy, r?: Recording, start = 0) {
    net.reset();
    if (!r || start <= 0) return;
    this.fed = start;
    for (let t = start - 1; t >= 0; t--) {
      let sum = 0, n = 0;
      for (let i = t * HZ; i < t * HZ + HZ; i++) if (r.mother[i] > 0) { sum += r.mother[i]; n++; }
      if (n) { this.features.resume(start, t, sum / n); return; }
    }
    this.features.resume(start, -1, 0);
  }

  get delay(): number { return this.net.manifest.delay; }

  /** Feeds second `s` of the recording (must be called in order). Returns the reading for second `s - delay`, or null during start-up. */
  push(r: Recording, s: number): Reading | null {
    if (s !== this.fed) throw new Error('Seconds must be fed in order.');
    this.fed++;
    const inside = s < r.seconds, at = s * HZ, silent = [0, 0, 0, 0];
    const belt = inside ? r.belt.subarray(at, at + HZ) : silent, mother = inside ? r.mother.subarray(at, at + HZ) : silent;
    let toco = 0;
    if (inside) for (let i = 0; i < HZ; i++) toco += r.toco[at + i] / HZ;
    const p = this.net.push(this.features.push(belt, mother, toco, this.buffer));
    this.ages[s] = this.features.motherAge;
    const t = s - this.delay;
    if (t < 0 || t >= r.seconds) return null;
    let present = false;
    for (let i = 0; i < HZ; i++) present ||= r.belt[t * HZ + i] > 0;
    // The mother's number is allowed the same few seconds to arrive as in the network's input.
    const motherAge = Math.max(0, Math.min(this.ages[t], this.ages[s]));
    return { p: present ? p : NaN, verdict: decide(p, present, motherAge, this.policy), motherAge };
  }
}

/** Readings for the seconds `from` to `until`, in order. Starts just early enough for the answers to be the same as from the beginning. */
function* answers(net: MixupNet, policy: Policy, r: Recording, from: number, until: number): Generator<[number, Reading] | null> {
  const start = Math.max(0, from - net.memory - FeatureStream.MEMORY - net.manifest.delay), live = new LiveCheck(net, policy, r, start);
  for (let s = start; s < until + live.delay; s++) { const v = live.push(r, s), t = s - live.delay; yield v && t >= from ? [t, v] : null; }
}

export function checkAll(net: MixupNet, policy: Policy, r: Recording, from = 0, until = r.seconds): Reading[] {
  const out: Reading[] = [];
  for (const a of answers(net, policy, r, from, until)) if (a) out[a[0]] = a[1];
  return out;
}

const SLICE = 60;
const breathe = () => new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); done(); }; c.port2.postMessage(0); });

/**
 * The same in short slices, so that the page stays usable while hours of recording are read.
 * Fills `into` from second `from` on. Returns false if `signal` stopped it.
 */
export async function readAlong(net: MixupNet, policy: Policy, r: Recording, into: Reading[], signal: AbortSignal, options: { from?: number; until?: number; step?: () => void } = {}): Promise<boolean> {
  let n = 0;
  for (const a of answers(net, policy, r, options.from ?? 0, options.until ?? r.seconds)) {
    if (a) into[a[0]] = a[1];
    if (++n % SLICE === 0) { options.step?.(); await breathe(); if (signal.aborted) return false; }
  }
  return !signal.aborted;
}

/** One answer for a stretch: the state that holds for at least half of its readable seconds. */
export function summarise(readings: Reading[], from: number, to: number): Verdict {
  let flagged = 0, doubt = 0, n = 0;
  for (let s = from; s < to; s++) {
    const v = readings[s]?.verdict;
    if (!v || v === 'no-signal') continue;
    n++; if (v === 'not-the-baby') flagged++; else if (v === 'cannot-tell') doubt++;
  }
  if (!n) return 'no-signal';
  if (flagged * 2 >= n) return 'not-the-baby';
  return (flagged + doubt) * 2 >= n ? 'cannot-tell' : 'no-mixup-found';
}
