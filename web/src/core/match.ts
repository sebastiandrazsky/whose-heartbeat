import { HZ } from './recording';

/** The short file at one place in the long one. */
export interface Fit {
  /** The position in the long file, in samples. */ at: number;
  /** The share of the contraction values that are exactly the same there. */ same: number;
}

/**
 * How well the short curve fits at every position at which it lies completely inside the long one: the share of values that are exactly the same.
 * Works in short turns, so that the page stays quick. `spent` counts only the time in which it worked.
 */
export async function everyPosition(
  long: Float32Array,
  short: Float32Array,
  signal?: AbortSignal,
): Promise<{ fits: Float32Array; spent: number }> {
  const a = Uint8Array.from(long, (v) => v * 2),
    b = Uint8Array.from(short, (v) => v * 2),
    fits = new Float32Array(Math.max(0, a.length - b.length + 1));
  let spent = 0;
  for (let p = 0; p < fits.length;) {
    const from = performance.now();
    do {
      let same = 0;
      for (let i = 0; i < b.length; i++) if (a[p + i] === b[i]) same++;
      fits[p] = same / b.length;
      p++;
    } while (p < fits.length && (p % 64 || performance.now() - from < 10));
    spent += performance.now() - from;
    if (p < fits.length) await new Promise((done) => setTimeout(done));
    if (signal?.aborted) break;
  }
  return { fits, spent: spent / 1000 };
}

/** The best position. */
export function best(fits: Float32Array): Fit {
  let at = 0;
  for (let i = 1; i < fits.length; i++) if (fits[i] > fits[at]) at = i;
  return { at, same: fits[at] ?? 0 };
}

/** The best position that is at least `apart` seconds away from this one. Right beside the right place a slow curve still looks a little like itself. */
export function second(fits: Float32Array, from: number, apart = 10): Fit {
  let at = -1;
  for (let i = 0; i < fits.length; i++)
    if (Math.abs(i - from) >= apart * HZ && (at < 0 || fits[i] > fits[at])) at = i;
  return { at, same: at < 0 ? 0 : fits[at] };
}
