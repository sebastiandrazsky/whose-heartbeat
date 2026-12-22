import { FeatureStream } from './features';
import { MixupNet } from './net';
import { HZ, type Recording } from './recording';
import { decide, type Policy, type Verdict } from './verdict';

export interface Reading {
  /** Probability that the screen is not showing the baby; NaN without a belt reading. */ p: number;
  verdict: Verdict;
  motherAge: number;
}

/** Feeds a recording to the network second by second, the way a monitor would, and yields the answer for `delay` seconds ago. */
export class LiveCheck {
  private readonly features = new FeatureStream();
  private readonly buffer = new Float32Array(37);
  private readonly ages: number[] = [];
  private fed = 0;

  /** With `r` and `start` it begins in the middle of a recording, as if it had been listening from the beginning. */
  constructor(
    private readonly net: MixupNet,
    private readonly policy: Policy,
    r?: Recording,
    start = 0,
  ) {
    net.reset();
    if (!r || start <= 0) return;
    this.fed = start;
    for (let t = start - 1; t >= 0; t--) {
      let sum = 0,
        n = 0;
      for (let i = t * HZ; i < t * HZ + HZ; i++)
        if (r.mother[i] > 0) {
          sum += r.mother[i];
          n++;
        }
      if (n) {
        this.features.resume(start, t, sum / n);
        return;
      }
    }
    this.features.resume(start, -1, 0);
  }

  get delay(): number {
    return this.net.manifest.delay;
  }

  /** Feeds second `s` of the recording (must be called in order). Returns the reading for second `s - delay`, or null during start-up. */
  push(r: Recording, s: number): Reading | null {
    if (s !== this.fed) throw new Error('Seconds must be fed in order.');
    this.fed++;
    const inside = s < r.seconds,
      at = s * HZ,
      silent = [0, 0, 0, 0];
    const belt = inside ? r.belt.subarray(at, at + HZ) : silent,
      mother = inside ? r.mother.subarray(at, at + HZ) : silent;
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

/** Readings for the seconds `from` to `until`. Starts just early enough for the answers to be the same as from the beginning. */
export function checkAll(
  net: MixupNet,
  policy: Policy,
  r: Recording,
  from = 0,
  until = r.seconds,
): Reading[] {
  const start = Math.max(0, from - net.memory - FeatureStream.MEMORY - net.manifest.delay),
    live = new LiveCheck(net, policy, r, start),
    out: Reading[] = [];
  for (let s = start; s < until + live.delay; s++) {
    const v = live.push(r, s),
      t = s - live.delay;
    if (v && t >= from) out[t] = v;
  }
  return out;
}
