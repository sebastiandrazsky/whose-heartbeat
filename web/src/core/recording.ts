/** One monitor recording at the monitor's own 4 samples a second. Zero means the monitor showed nothing. */
export const HZ = 4;

export interface Recording {
  /** The number shown as the baby's heart rate, from the belt sensor. */ belt: Float32Array;
  /** The electrode on the baby's head. Only used to check answers, never given to the model. */ electrode: Float32Array;
  /** The mother's own pulse, when her sensor is on. */ mother: Float32Array;
  /** Contraction pressure. */ toco: Float32Array;
  seconds: number;
  /** What the person who opened this file should check. */ doubt?: string;
}

const HEADER = 4;
const SAMPLE = 8;

/** Reads the public FHRMA `.fhrm` layout: a 4 byte header, then belt*4, electrode*4, mother*4 (uint16), toco*2 and a flag byte. */
export function parseFhrm(buffer: ArrayBuffer): Recording {
  const body = buffer.byteLength - HEADER;
  if (body < SAMPLE * HZ) throw new Error('This file is too short to be a recording.');
  if (body % SAMPLE !== 0) throw new Error('This file does not have the .fhrm layout.');
  const n = Math.floor(body / SAMPLE / HZ) * HZ;
  const view = new DataView(buffer, HEADER);
  const r: Recording = {
    belt: new Float32Array(n),
    electrode: new Float32Array(n),
    mother: new Float32Array(n),
    toco: new Float32Array(n),
    seconds: n / HZ,
  };
  for (let i = 0; i < n; i++) {
    const o = i * SAMPLE;
    r.belt[i] = view.getUint16(o, true) / 4;
    r.electrode[i] = view.getUint16(o + 2, true) / 4;
    r.mother[i] = view.getUint16(o + 4, true) / 4;
    r.toco[i] = view.getUint8(o + 6) / 2;
    if (r.belt[i] > 300 || r.electrode[i] > 300 || r.mother[i] > 300)
      throw new Error('Heart rates above 300 found. This is not a readable .fhrm file.');
  }
  r.belt = dropHolds(r.belt);
  r.electrode = dropHolds(r.electrode);
  return r;
}

/** The number a monitor would still show at second `at`: the last one it got, at most `patience` seconds old. */
export function lastNumber(series: Float32Array, at: number, patience: number): number {
  const end = Math.min(series.length, Math.floor(at * HZ)) - 1;
  for (let i = end; i > end - patience * HZ && i >= 0; i--) if (series[i] > 0) return Math.round(series[i]);
  return 0;
}

/** A short mark of the content. Two births exported under the same name never share a review. */
export function fingerprint(r: Recording): string {
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  for (const line of [r.belt, r.mother, r.electrode, r.toco])
    for (let i = 0; i < line.length; i++) {
      const v = Math.round(line[i] * 4) + 1;
      a = Math.imul(a ^ v, 0x01000193);
      b = Math.imul((b + v) ^ (b >>> 13), 0x5bd1e995);
    }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** Seconds in which the belt gave a number. Throws when there is nothing the model could check. */
export function beltSeconds(r: Recording): number {
  let seconds = 0,
    n = 0,
    odd = 0;
  for (let s = 0; s < r.seconds; s++) {
    let any = false;
    for (let i = s * HZ; i < s * HZ + HZ; i++)
      if (r.belt[i] > 0) {
        any = true;
        n++;
        if (r.belt[i] < 30 || r.belt[i] > 240) odd++;
      }
    if (any) seconds++;
  }
  if (!seconds) throw new Error('This file has no belt signal, so there is nothing to check.');
  if (odd * 2 > n)
    throw new Error('Most rates in this file are not heart rates. It may be a different kind of file.');
  return seconds;
}

/** Seconds needed to know that a value is frozen. */
export const HOLD_SECONDS = 3;

/** Monitors repeat the last value when the belt loses the signal. Three seconds of identical values count as no signal. */
export function dropHolds(rate: Float32Array): Float32Array {
  const out = rate.slice(),
    need = HOLD_SECONDS * HZ;
  for (let i = 1; i < rate.length;) {
    if (rate[i] === 0 || rate[i] !== rate[i - 1]) {
      i++;
      continue;
    }
    let j = i;
    while (j < rate.length && rate[j] === rate[j - 1]) j++;
    if (j - i >= need) out.fill(0, i, j);
    i = j;
  }
  return out;
}
