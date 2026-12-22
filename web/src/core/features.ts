import { HZ } from './recording';

/** Streaming twin of `features()` in pipeline/heartbeat/model.py. One call per second, past values only. */
export const CHANNELS = 37;
const LAGS = [0, 5],
  RATIOS = [1, 2, 0.5];

/** Mean of the valid values among the last `size` seconds. */
class PastMean {
  private readonly v: Float64Array;
  private readonly k: Uint8Array;
  private i = 0;
  private sum = 0;
  private n = 0;
  constructor(private readonly size: number) {
    this.v = new Float64Array(size);
    this.k = new Uint8Array(size);
  }
  get mean(): number {
    return this.sum / Math.max(1, this.n);
  }
  get any(): number {
    return this.n > 0 ? 1 : 0;
  }
  push(value: number, valid: boolean): void {
    this.sum -= this.v[this.i];
    this.n -= this.k[this.i];
    this.v[this.i] = valid ? value : 0;
    this.k[this.i] = valid ? 1 : 0;
    this.sum += this.v[this.i];
    this.n += this.k[this.i];
    if (this.n === 0) this.sum = 0;
    this.i = (this.i + 1) % this.size;
  }
}

const bell = (d: number) => Math.exp(-d * d);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class FeatureStream {
  private readonly beltHistory = new Float64Array(13);
  private readonly beltSeen = new Uint8Array(13);
  private second = 0;
  private lastMotherAt = -1;
  private lastMother = 0;
  private readonly windows = [20, 60, 300].map((w) => new PastMean(w));
  private readonly jitter = new PastMean(30);
  private readonly resting = new PastMean(180);

  /** Seconds since the mother's sensor last gave a number. */
  get motherAge(): number {
    return this.lastMotherAt < 0 ? Infinity : this.second - 1 - this.lastMotherAt;
  }

  /** Longest window above, in seconds. After that many seconds a stream started late equals one started at zero. */
  static readonly MEMORY = 300 + 13;

  /** Starts in the middle of a recording. Only the mother's last number reaches back further than MEMORY. */
  resume(second: number, lastMotherAt: number, lastMother: number): void {
    this.second = second;
    this.lastMotherAt = lastMotherAt;
    this.lastMother = lastMother;
  }

  push(
    belt: ArrayLike<number>,
    mother: ArrayLike<number>,
    toco: number,
    out = new Float32Array(CHANNELS),
  ): Float32Array {
    let fb = 0,
      fn = 0,
      mb = 0,
      mn = 0;
    for (let i = 0; i < HZ; i++) {
      const f = belt[i],
        m = mother[i];
      out[i] = f > 0 ? (f - 120) / 60 : 0;
      out[4 + i] = f > 0 ? 1 : 0;
      out[8 + i] = m > 0 ? (m - 120) / 60 : 0;
      out[12 + i] = m > 0 ? 1 : 0;
      if (f > 0) {
        fb += f;
        fn++;
      }
      if (m > 0) {
        mb += m;
        mn++;
      }
    }
    fb /= Math.max(1, fn);
    mb /= Math.max(1, mn);
    const fk = fn > 0 ? 1 : 0,
      mk = mn > 0 ? 1 : 0,
      t = this.second,
      size = this.beltHistory.length;
    out[16] = toco / 50;
    const previous = this.beltHistory[(t - 1 + size) % size],
      previousSeen = this.beltSeen[(t - 1 + size) % size];
    this.beltHistory[t % size] = fb;
    this.beltSeen[t % size] = fk;
    let c = 17;
    for (const lag of LAGS) {
      const at = (t - lag + size * 2) % size,
        inside = t >= lag,
        earlier = inside ? this.beltHistory[at] : 0,
        k = inside ? this.beltSeen[at] * mk : 0;
      for (const ratio of RATIOS) out[c++] = bell((earlier - ratio * mb) / 15) * k;
      out[c++] = clamp((earlier - mb) / 40, -2, 2) * k;
      out[c++] = k;
    }
    if (mk) {
      this.lastMotherAt = t;
      this.lastMother = mb;
    }
    const known = this.lastMotherAt >= 0 ? 1 : 0,
      age = known ? t - this.lastMotherAt : 0,
      fresh = Math.exp(-age / 120) * known;
    out[c++] = fresh;
    out[c++] = bell((fb - this.lastMother) / 15) * fk * fresh;
    out[c++] = (Math.log1p(age) / 6) * known;
    this.windows.forEach((w, i) => {
      const a = w.mean,
        k = fk * w.any;
      out[c++] = clamp(((fb - a) * k) / 30, -3, 3);
      if (i === 2) {
        out[c++] = bell((fb - 2 * a) / 20) * k;
        out[c++] = bell((fb - a / 2) / 12) * k;
      }
      w.push(fb, fk === 1);
    });
    this.jitter.push(Math.min(30, Math.abs(fb - previous)), fk === 1 && previousSeen === 1 && t > 0);
    this.resting.push(toco, true);
    out[c++] = this.jitter.mean / 10;
    out[c++] = (toco - this.resting.mean) / 30;
    this.second++;
    return out;
  }
}
