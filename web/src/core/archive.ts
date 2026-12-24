import type { ModelManifest } from './net';
import type { Recording } from './recording';
import type { Reading } from './run';
import type { Policy, Verdict } from './verdict';

export interface Setup {
  manifest: ModelManifest;
  weights: ArrayBuffer;
  policy: Policy;
}
export interface Order {
  recording: Recording;
  model: number;
}

/** Answers as plain number columns, which travel between threads much faster than objects. */
export interface Packed {
  p: Float64Array;
  verdict: Uint8Array;
  motherAge: Float64Array;
}
const VERDICTS: Verdict[] = ['no-signal', 'not-the-baby', 'cannot-tell', 'no-mixup-found'];
export const pack = (all: Reading[]): Packed => ({
  p: Float64Array.from(all, (r) => r.p),
  verdict: Uint8Array.from(all, (r) => VERDICTS.indexOf(r.verdict)),
  motherAge: Float64Array.from(all, (r) => r.motherAge),
});
export const unpack = (x: Packed): Reading[] =>
  Array.from(x.verdict, (v, i) => ({ p: x.p[i], verdict: VERDICTS[v], motherAge: x.motherAge[i] }));

/** Reads whole recordings away from the page, several at once, so that the page stays quick. */
export class Archive {
  private readonly free: Worker[] = [];
  private readonly dead = new WeakSet<Worker>();
  private readonly waiting: {
    order: () => Promise<Order>;
    done: (r: Reading[]) => void;
    fail: (e: Error) => void;
    begins: () => void;
  }[] = [];
  private made = 0;
  private readonly most = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  private readonly ready = new WeakSet<Worker>();
  /** `setup` brings the network. It may still be on its way when the first recording is shown. */
  constructor(private readonly setup: () => Promise<Setup>) {}

  /** `first` puts a recording someone is waiting for ahead of the others. `begins` is called when the recording and the network have arrived and the reading starts. */
  read(order: () => Promise<Order>, first = false, begins = () => {}): Promise<Reading[]> {
    return new Promise((done, fail) => {
      this.waiting[first ? 'unshift' : 'push']({ order, done, fail, begins });
      this.next();
    });
  }

  /** A worker that breaks, or whose script never arrived because the connection was gone, never answers again. The next recording gets a new one. */
  private make(): Worker {
    const w = new Worker(new URL('./archive.worker.ts', import.meta.url), { type: 'module' });
    this.made++;
    w.addEventListener('error', () => {
      if (this.dead.has(w)) return;
      this.dead.add(w);
      w.terminate();
      this.made--;
      const i = this.free.indexOf(w);
      if (i >= 0) this.free.splice(i, 1);
    });
    return w;
  }

  private next(): void {
    if (!this.waiting.length) return;
    let worker = this.free.pop();
    if (!worker) {
      if (this.made >= this.most) return;
      worker = this.make();
    }
    const job = this.waiting.shift()!,
      mine = worker,
      end = () => {
        mine.onmessage = null;
        mine.onerror = null;
        if (!this.dead.has(mine)) this.free.push(mine);
        this.next();
      };
    mine.onmessage = (e: MessageEvent<{ packed?: Packed; error?: string }>) => {
      if (e.data.packed) job.done(unpack(e.data.packed));
      else job.fail(new Error(e.data.error));
      end();
    };
    mine.onerror = (e) => {
      job.fail(
        new Error(
          e.message
            ? 'This recording could not be read.'
            : 'Could not load the recording. Check your connection and try again.',
        ),
      );
      end();
    };
    Promise.all([this.setup(), job.order()]).then(
      ([s, o]) => {
        if (!this.ready.has(mine)) {
          this.ready.add(mine);
          mine.postMessage(s);
        }
        job.begins();
        mine.postMessage(o);
      },
      (e: Error) => {
        job.fail(e);
        end();
      },
    );
  }
}
