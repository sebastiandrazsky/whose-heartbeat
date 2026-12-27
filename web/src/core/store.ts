import { Archive } from './archive';
import type { ModelManifest } from './net';
import { parseFhrm, type Recording } from './recording';
import type { Reading } from './run';
import type { Policy } from './verdict';

export interface Clip {
  id: string;
  file: string;
  /** The model that never saw this birth. */ model: number;
  birth: string;
  source: { belt: string; electrode: string };
  seconds: number;
  /** The second in which the second stage of labour begins, as the dataset notes it. Null where it says nothing. */ secondStage?:
    number | null;
}
/** A recorded moment worth seeing, chosen by hand after the test. */
export interface Case {
  clip: string;
  name: string;
  /** The second the case is about. */ at: number;
  /** What the electrode says about it. */ wrong: boolean;
}
/** The electrode file of the first birth as it was published, on its own, and where it belongs. */
export interface Lost {
  clip: string;
  file: string;
  /** Its place in the belt file, in samples. The page finds it again and does not read it from here. */ position: number;
  /** How many files of each kind there were to compare. */ belts: number;
  electrodes: number;
  /** How many births have both sensors since then. */ births: number;
}
export interface Library {
  clips: Clip[];
  cases: Case[];
  match: Lost;
  /** How many births the network for own files learned from. */ births: number;
  policy: Policy;
}

/** A connection that breaks is tried once more before anyone hears about it. */
async function get(path: string, how: RequestInit = {}): Promise<Response> {
  const r = await fetch(path, how)
    .catch(
      () =>
        new Promise<Response>((done, fail) => {
          setTimeout(() => fetch(path, how).then(done, fail), 400);
        }),
    )
    .catch(() => {
      throw new Error('Could not load the recording. Check your connection and try again.');
    });
  if (!r.ok) throw new Error(`Could not load ${path} (${r.status}). Try again or reload the page.`);
  return r;
}

/** When a reading was asked for and when it was there, in milliseconds. */
type Span = readonly [from: number, to: number];
/** The time in which at least one of these readings was going on. Several run at once, and that time counts once. */
export function together(spans: Span[]): number {
  let sum = 0,
    end = -Infinity;
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    sum += Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
  }
  return sum;
}

export class Store {
  private readonly recordings = new Map<string, Promise<Recording>>();
  private readonly answers = new Map<string, Promise<Reading[]>>();
  /** How long each recording took. A list that is shown again names the same time, and not the wait for answers that are already there. */
  private readonly spans = new Map<string | Recording, Span>();
  private readonly archive: Archive;
  private weights?: Promise<ArrayBuffer>;
  private constructor(
    readonly library: Library,
    private readonly manifest: ModelManifest,
  ) {
    this.archive = new Archive(async () => ({
      manifest,
      weights: await this.network(),
      policy: library.policy,
    }));
    this.network().catch(() => {});
  }
  /** The network is 1.6 MB and nobody waits for it: the first recording can be seen before it has arrived. */
  private network(): Promise<ArrayBuffer> {
    return (this.weights ??= get('data/model.bin', { priority: 'low' })
      .then((r) => r.arrayBuffer())
      .catch((e: Error) => {
        this.weights = undefined;
        throw e;
      }));
  }

  static async open(): Promise<Store> {
    const [library, manifest] = await Promise.all([
      get('data/library.json').then((r) => r.json() as Promise<Library>),
      get('data/model.json').then((r) => r.json() as Promise<ModelManifest>),
    ]);
    return new Store(library, manifest);
  }

  clip(id: string): Clip {
    const c = this.library.clips.find((x) => x.id === id);
    if (!c) throw new Error(`There is no recording ${id}.`);
    return c;
  }
  recording(id: string): Promise<Recording> {
    let r = this.recordings.get(id);
    if (!r) {
      r = get(`data/clips/${this.clip(id).file}`)
        .then((x) => x.arrayBuffer())
        .then(parseFhrm);
      this.recordings.set(id, r);
      r.catch(() => this.recordings.delete(id));
    }
    return r;
  }
  /** The electrode file that is not joined with anything yet. */
  lost(): Promise<Recording> {
    return get(`data/match/${this.library.match.file}`)
      .then((x) => x.arrayBuffer())
      .then(parseFhrm);
  }
  /** All answers for a recording of the archive, worked out here and only once. */
  readings(id: string, first = false): Promise<Reading[]> {
    let a = this.answers.get(id);
    if (!a) {
      const model = this.clip(id).model;
      a = this.timed(id, async () => ({ recording: await this.recording(id), model }), first);
      this.answers.set(id, a);
      a.catch(() => this.answers.delete(id));
    }
    return a;
  }
  private readonly copies = new Map<string, Promise<{ recording: Recording; readings: Reading[] }>>();
  /** What the AI answers when sensors are taken away: the network that never saw this birth reads a copy in which they say nothing. */
  without(
    id: string,
    gone: ('mother' | 'toco' | 'electrode')[],
  ): Promise<{ recording: Recording; readings: Reading[] }> {
    const key = [id, ...[...gone].sort()].join(' ');
    let c = this.copies.get(key);
    if (!c) {
      c = this.recording(id).then(async (whole) => {
        const recording = { ...whole };
        for (const g of gone) recording[g] = new Float32Array(whole[g].length);
        return {
          recording,
          readings: await this.timed(
            recording,
            async () => ({ recording, model: this.clip(id).model }),
            true,
          ),
        };
      });
      this.copies.set(key, c);
      c.catch(() => this.copies.delete(key));
    }
    return c;
  }
  /** The same for an opened file, by the network that learned from all public births. */
  read(recording: Recording): Promise<Reading[]> {
    return this.timed(recording, async () => ({ recording, model: this.models - 1 }), true);
  }
  /** The clock runs while the network reads. How long the recording took to arrive says nothing about it. */
  private timed(
    what: string | Recording,
    order: Parameters<Archive['read']>[0],
    first: boolean,
  ): Promise<Reading[]> {
    let from = performance.now();
    const answer = this.archive.read(order, first, () => {
      from = performance.now();
    });
    answer.then(
      () => {
        if (!this.spans.has(what)) this.spans.set(what, [from, performance.now()]);
      },
      () => {},
    );
    return answer;
  }
  /** The seconds it took to read these recordings, each by its id or, if it is an opened file, by itself. */
  spent(what: (string | Recording)[]): number {
    return together(what.flatMap((w) => (this.spans.has(w) ? [this.spans.get(w)!] : []))) / 1000;
  }
  json<T>(
    name:
      | 'test'
      | 'opponents'
      | 'experiments'
      | 'published_network'
      | 'counts'
      | 'ordinary'
      | 'dev_short_memory'
      | 'ordinary_test'
      | 'opponents_test'
      | 'sensors'
      | 'slow_hearts',
  ): Promise<T> {
    return get(`data/${name}.json`).then((r) => r.json() as Promise<T>);
  }
  /** Seconds the network listens on before it answers. */
  get delay(): number {
    return this.manifest.delay;
  }
  get models(): number {
    return this.manifest.count;
  }
  /** How many parameters one network has. */
  get parameters(): number {
    return this.manifest.stride;
  }
}
