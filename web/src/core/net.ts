import { CHANNELS } from './features';

/** Streaming twin of MixupNet in pipeline/heartbeat/model.py. Each layer keeps only the past it needs. */
export interface TensorSpec {
  name: string;
  shape: number[];
  offset: number;
}
export interface ModelManifest {
  width: number;
  groups: number;
  dilations: number[];
  delay: number;
  tensors: TensorSpec[];
  stride: number;
  count: number;
}

const silu = (x: number) => x / (1 + Math.exp(-x));

export class MixupNet {
  readonly parameters: number;
  private readonly t: Record<string, Float32Array> = {};
  private readonly history: Float32Array[];
  private readonly h: Float32Array;
  private readonly mid: Float32Array;
  private step = 0;

  /** `index` picks one of the models stored one after another in the weights file. */
  constructor(
    readonly manifest: ModelManifest,
    weights: ArrayBuffer,
    index = 0,
  ) {
    if (index < 0 || index >= manifest.count) throw new Error(`There is no model ${index}.`);
    if (weights.byteLength !== manifest.stride * manifest.count * 4)
      throw new Error('The model file is incomplete.');
    let n = 0;
    for (const s of manifest.tensors) {
      const size = s.shape.reduce((a, b) => a * b, 1);
      this.t[s.name] = new Float32Array(weights, (index * manifest.stride + s.offset) * 4, size);
      n += size;
    }
    this.parameters = n;
    this.h = new Float32Array(manifest.width);
    this.mid = new Float32Array(manifest.width);
    this.history = manifest.dilations.map((d) => new Float32Array((2 * d + 1) * manifest.width));
  }

  /** Seconds of past that can influence an answer. */
  get memory(): number {
    return this.manifest.dilations.reduce((a, d) => a + 2 * d, 0);
  }

  reset(): void {
    this.step = 0;
    for (const h of this.history) h.fill(0);
  }

  /** Takes one second of features and returns the probability that the reading `delay` seconds ago was not the baby. */
  push(x: Float32Array): number {
    const { width, groups, dilations } = this.manifest,
      per = width / groups,
      { h, mid } = this;
    const w0 = this.t['i.weight'],
      b0 = this.t['i.bias'];
    for (let j = 0; j < width; j++) {
      let s = b0[j];
      for (let k = 0; k < CHANNELS; k++) s += w0[j * CHANNELS + k] * x[k];
      h[j] = s;
    }
    for (let l = 0; l < dilations.length; l++) {
      const d = dilations[l],
        len = 2 * d + 1,
        past = this.history[l],
        now = this.step % len;
      past.set(h, now * width);
      const o0 = ((now - 2 * d + len) % len) * width,
        o1 = ((now - d + len) % len) * width,
        o2 = now * width;
      const wa = this.t[`a.${l}.weight`],
        ba = this.t[`a.${l}.bias`],
        wb = this.t[`b.${l}.weight`],
        bb = this.t[`b.${l}.bias`];
      for (let j = 0; j < width; j++) {
        const g = Math.floor(j / per) * per;
        let s = ba[j],
          q = j * per * 3;
        for (let k = 0; k < per; k++, q += 3)
          s += wa[q] * past[o0 + g + k] + wa[q + 1] * past[o1 + g + k] + wa[q + 2] * past[o2 + g + k];
        mid[j] = silu(s);
      }
      for (let j = 0; j < width; j++) {
        let s = bb[j];
        const q = j * width;
        for (let k = 0; k < width; k++) s += wb[q + k] * mid[k];
        h[j] += 0.5 * s;
      }
    }
    this.step++;
    const wo = this.t['o.weight'];
    let s = this.t['o.bias'][0];
    for (let k = 0; k < width; k++) s += wo[k] * silu(h[k]);
    return 1 / (1 + Math.exp(-s));
  }
}
