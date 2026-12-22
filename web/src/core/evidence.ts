import { MOTHER_LAGS } from './alarm';
import { HZ, type Recording } from './recording';

/**
 * One checkable fact from the recorded numbers that fits a mix-up. It is worked out separately from the network,
 * so it says what can be seen in the numbers, not what the network "thought". Null when nothing simple stands out.
 */
export function evidence(r: Recording, t: number): string | null {
  const mean = (a: Float32Array, from: number, to: number) => {
    let s = 0, n = 0;
    for (let i = Math.max(0, from * HZ); i < Math.min(a.length, to * HZ); i++) if (a[i] > 0) { s += a[i]; n++; }
    return n >= HZ ? s / n : 0;
  };
  const screen = mean(r.belt, t - 4, t + 1);
  if (!screen) return null;
  let best = { off: Infinity, hers: 0 };
  for (const lag of MOTHER_LAGS) {
    const hers = mean(r.mother, t - 4 + lag, t + 1 + lag);
    if (!hers) continue;
    for (const ratio of [1, 2]) if (Math.abs(screen - ratio * hers) < Math.abs(best.off)) best = { off: screen - ratio * hers, hers: Math.round(hers) * (ratio === 2 ? -1 : 1) };
  }
  if (Math.abs(best.off) <= 6) return best.hers > 0 ? `The mother’s pulse was ${best.hers}, almost the same.` : `The mother’s pulse was ${-best.hers}. The screen showed about double.`;
  const usual = mean(r.belt, t - 304, t - 4);
  // The clearest jump of the last minute. Averages that straddle a jump are blurred, so the largest step is the true one.
  let jump = { size: 0, before: 0, after: 0 };
  for (let back = 3; back <= 60 && t - back > 6; back++) {
    const before = mean(r.belt, t - back - 5, t - back), after = mean(r.belt, t - back, t - back + 3), size = Math.abs(after - before);
    if (after && before && size > jump.size && Math.abs(after - screen) < 20) jump = { size, before, after };
  }
  if (jump.size >= 25) return `The number jumped from ${Math.round(jump.before)} to ${Math.round(jump.after)} within seconds.`;
  if (usual && Math.abs(screen - usual) >= 25) return `It was about ${Math.round(usual)} in the minutes before.`;
  return null;
}
