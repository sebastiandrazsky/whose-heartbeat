import { MixupNet, type ModelManifest } from './net';
import { parseFhrm, type Recording } from './recording';
import type { Policy } from './verdict';

export interface Clip { id: string; file: string; /** The model that never saw this birth. */ model: number; birth: string; source: { belt: string; electrode: string }; seconds: number }
export interface Moment { clip: string; from: number; to: number; wrong: boolean }
export interface Library { clips: Clip[]; tour: Moment[]; pool: Moment[]; /** Births to watch, each with the second the replay opens at. */ ward: { clip: string; at: number }[]; /** The recording offered on the file page. */ sample: string; /** How many births the network for own files learned from. */ births: number; policy: Policy }

async function get(path: string): Promise<Response> {
  const r = await fetch(path).catch(() => { throw new Error('Could not load the recording. Check your connection and try again.'); });
  if (!r.ok) throw new Error(`Could not load ${path} (${r.status}). Try again or reload the page.`);
  return r;
}

export class Store {
  private readonly recordings = new Map<string, Promise<Recording>>();
  private constructor(readonly library: Library, private readonly manifest: ModelManifest, private readonly weights: ArrayBuffer) {}

  static async open(): Promise<Store> {
    const [library, manifest, weights] = await Promise.all([
      get('data/library.json').then((r) => r.json() as Promise<Library>),
      get('data/model.json').then((r) => r.json() as Promise<ModelManifest>),
      get('data/model.bin').then((r) => r.arrayBuffer()),
    ]);
    return new Store(library, manifest, weights);
  }

  clip(id: string): Clip {
    const c = this.library.clips.find((x) => x.id === id);
    if (!c) throw new Error(`There is no recording ${id}.`);
    return c;
  }
  recording(id: string): Promise<Recording> {
    let r = this.recordings.get(id);
    if (!r) { r = get(`data/clips/${this.clip(id).file}`).then((x) => x.arrayBuffer()).then(parseFhrm); this.recordings.set(id, r); r.catch(() => this.recordings.delete(id)); }
    return r;
  }
  net(index: number): MixupNet { return new MixupNet(this.manifest, this.weights, index); }
  get models(): number { return this.manifest.count; }
}
