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

  constructor(private readonly net: MixupNet, private readonly policy: Policy) { net.reset(); }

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
    this.ages.push(this.features.motherAge);
    const t = s - this.delay;
    if (t < 0 || t >= r.seconds) return null;
    let present = false;
    for (let i = 0; i < HZ; i++) present ||= r.belt[t * HZ + i] > 0;
    // The mother's number is allowed the same few seconds to arrive as in the network's input.
    const motherAge = Math.max(0, Math.min(this.ages[t], this.ages[s]));
    return { p: present ? p : NaN, verdict: decide(p, present, motherAge, this.policy), motherAge };
  }
}

export function checkAll(net: MixupNet, policy: Policy, r: Recording): Reading[] {
  const live = new LiveCheck(net, policy), out: Reading[] = [];
  for (let s = 0; s < r.seconds + live.delay; s++) { const v = live.push(r, s); if (v) out.push(v); }
  return out;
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
