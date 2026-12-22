import type { ModelManifest } from './net';
import type { Recording } from './recording';
import type { Reading } from './run';
import type { Policy, Verdict } from './verdict';

export interface Setup { manifest: ModelManifest; weights: ArrayBuffer; policy: Policy }
export interface Order { recording: Recording; model: number }

/** Answers as plain number columns, which travel between threads much faster than objects. */
export interface Packed { p: Float64Array; verdict: Uint8Array; motherAge: Float64Array }
const VERDICTS: Verdict[] = ['no-signal', 'not-the-baby', 'cannot-tell', 'no-mixup-found'];
export const pack = (all: Reading[]): Packed => ({ p: Float64Array.from(all, (r) => r.p), verdict: Uint8Array.from(all, (r) => VERDICTS.indexOf(r.verdict)), motherAge: Float64Array.from(all, (r) => r.motherAge) });
export const unpack = (x: Packed): Reading[] => Array.from(x.verdict, (v, i) => ({ p: x.p[i], verdict: VERDICTS[v], motherAge: x.motherAge[i] }));

/** Reads whole recordings away from the page, several at once, so that the page stays quick. */
export class Archive {
  private readonly free: Worker[] = [];
  private readonly waiting: { order: () => Promise<Order>; done: (r: Reading[]) => void; fail: (e: Error) => void }[] = [];
  private made = 0;
  private readonly most = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  constructor(private readonly setup: Setup) {}

  /** `first` puts a recording someone is waiting for ahead of the others. */
  read(order: () => Promise<Order>, first = false): Promise<Reading[]> {
    return new Promise((done, fail) => { this.waiting[first ? 'unshift' : 'push']({ order, done, fail }); this.next(); });
  }

  private next(): void {
    if (!this.waiting.length) return;
    let worker = this.free.pop();
    if (!worker) {
      if (this.made >= this.most) return;
      this.made++; worker = new Worker(new URL('./archive.worker.ts', import.meta.url), { type: 'module' }); worker.postMessage(this.setup);
    }
    const job = this.waiting.shift()!, mine = worker, end = () => { mine.onmessage = null; mine.onerror = null; this.free.push(mine); this.next(); };
    mine.onmessage = (e: MessageEvent<{ packed?: Packed; error?: string }>) => { if (e.data.packed) job.done(unpack(e.data.packed)); else job.fail(new Error(e.data.error)); end(); };
    mine.onerror = () => { job.fail(new Error('This recording could not be read.')); end(); };
    job.order().then((o) => mine.postMessage(o), (e: Error) => { job.fail(e); end(); });
  }
}
