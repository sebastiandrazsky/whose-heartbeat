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
}
/** A recorded moment worth seeing, chosen by hand after the test. */
export interface Case {
  clip: string;
  name: string;
  /** The second the case is about. */ at: number;
  /** What the electrode says about it. */ wrong: boolean;
}
export interface Library {
  clips: Clip[];
  cases: Case[];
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

export class Store {
  private readonly recordings = new Map<string, Promise<Recording>>();
  private readonly answers = new Map<string, Promise<Reading[]>>();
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
  /** All answers for a recording of the archive, worked out here and only once. */
  readings(id: string, first = false): Promise<Reading[]> {
    let a = this.answers.get(id);
    if (!a) {
      const model = this.clip(id).model;
      a = this.archive.read(async () => ({ recording: await this.recording(id), model }), first);
      this.answers.set(id, a);
      a.catch(() => this.answers.delete(id));
    }
    return a;
  }
  /** The same for an opened file, by the network that learned from all public births. */
  read(recording: Recording): Promise<Reading[]> {
    return this.archive.read(async () => ({ recording, model: this.models - 1 }), true);
  }
  json<T>(
    name:
      'test' | 'opponents' | 'experiments' | 'published_network' | 'counts' | 'ordinary' | 'dev_short_memory',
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
