import { HZ, type Recording } from './recording';

/**
 * A stand-in for the check in today's monitors: warn when the baby's number and the mother's number coincide.
 * Makers use different rules, and many of them wait for up to three minutes. This one reacts at once and needs the mother's sensor.
 */
export const COINCIDENCE_BPM = 5;

export function coincidence(r: Recording, tolerance = COINCIDENCE_BPM): Uint8Array {
  const out = new Uint8Array(r.seconds);
  for (let s = 0; s < r.seconds; s++) {
    let hits = 0;
    for (let i = s * HZ; i < s * HZ + HZ; i++)
      if (r.belt[i] > 0 && r.mother[i] > 0 && Math.abs(r.belt[i] - r.mother[i]) <= tolerance) hits++;
    if (hits >= 3) out[s] = 1;
  }
  return out;
}
