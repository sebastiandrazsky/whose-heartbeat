import { HZ, type Recording } from './recording';

/**
 * The check used in monitors today: warn when the baby's number and the mother's number coincide.
 * It needs the mother's sensor. Her value reaches the screen 5 s (belt) or 12 s (finger clip) after the baby's,
 * so both delays are tried, which favours this baseline.
 */
export const COINCIDENCE_BPM = 5;
export const MOTHER_LAGS = [5, 12] as const;

export function coincidence(r: Recording, tolerance = COINCIDENCE_BPM): Uint8Array {
  const out = new Uint8Array(r.seconds);
  for (let s = 0; s < r.seconds; s++) {
    for (const lag of MOTHER_LAGS) {
      if (s + lag >= r.seconds) continue;
      let hits = 0;
      for (let k = 0; k < HZ; k++) {
        const baby = r.belt[s * HZ + k], mother = r.mother[(s + lag) * HZ + k];
        if (baby > 0 && mother > 0 && Math.abs(baby - mother) <= tolerance) hits++;
      }
      if (hits >= 3) { out[s] = 1; break; }
    }
  }
  return out;
}
