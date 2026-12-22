import type { Block } from '../core/record';
import { beltSeconds, parseFhrm, type Recording } from '../core/recording';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { parseTable, toTable } from '../core/table';
import { h } from './dom';
import { boxes, tally } from './record';

/** A recording the visitor opened. It lives only in this tab. */
export interface Opened { id: string; name: string; recording: Recording; session?: Session }
export const opened: Opened[] = [];
const LIMIT = 12_000_000;

/** Reads one chosen file. The error says what to do about it. */
async function readFile(f: File): Promise<Recording> {
  if (f.size > LIMIT) throw new Error('This file is larger than 12 MB. A birth recording is usually under 1 MB, or 4 MB as a table.');
  const r = /\.(csv|txt)$/i.test(f.name) ? parseTable(await f.text()) : parseFhrm(await f.arrayBuffer());
  beltSeconds(r); return r;
}

interface Entry { id: string; name: string; seconds: number; load: () => Promise<Session> }

export function archiveView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const { clips } = store.library, hours = Math.round(clips.reduce((n, c) => n + c.seconds, 0) / 3600);
  const body = h('tbody'), state = h('p', { class: 'state', role: 'status' }), problems = h('ul', { class: 'problems', role: 'alert' });
  let sums: Block[] = []; const key = h('div', { class: 'key' });
  const rows = new Map<string, { row: HTMLTableRowElement; look: number }>();

  /** One line of the worklist. It fills in when the recording has been read; the row keeps its height, so nothing jumps. */
  function line(e: Entry): Promise<number> {
    const cell = (cls: string, name: string, text = '') => h('td', { class: cls, 'data-name': name }, text), bar = h('td', { class: 'where' });
    const look = cell('number', 'Look again', 'Reading'), open = cell('number', 'Not told apart'), moments = cell('number', 'Moments');
    const row = h('tr', {}, h('th', { scope: 'row' }, h('a', { href: `#review?birth=${encodeURIComponent(e.id)}` }, e.name)), cell('number', 'Length', `${Math.round(e.seconds / 60)} min`), bar, look, open, moments);
    rows.set(e.id, { row, look: -1 }); body.append(row);
    return e.load().then((s) => {
      const blocks = s.record(), found = s.moments().filter((m) => m.sure).length, n = (state: string) => blocks.filter((b) => b.state === state).length;
      bar.append(boxes(blocks, e.seconds)); look.textContent = String(n('look')); open.textContent = String(n('open')); moments.textContent = String(found);
      const mine = rows.get(e.id); if (mine?.row === row) { mine.look = n('look') / blocks.length; sums.push(...blocks); } return found;
    }, (error: Error) => { look.textContent = 'Not read'; look.title = error.message; return 0; });
  }
  /** The recording with the largest share of blocks to look at again comes first. This happens once, when everything is read. */
  const rank = () => body.append(...[...rows.values()].sort((a, b) => b.look - a.look).map((r) => r.row));

  let batch = 0;
  /** A newer list replaces an older one, even while the older one is still being read. */
  async function readAll(entries: Entry[], what: string): Promise<void> {
    const mine = ++batch, over = () => signal.aborted || mine !== batch; body.replaceChildren(); rows.clear();
    const started = performance.now(); let done = 0, found = 0; sums = []; key.replaceChildren();
    state.textContent = `Reading ${what}. 0 of ${entries.length} done.`;
    await Promise.all(entries.map((e) => line(e).then((n) => { found += n; done++; if (!over()) state.textContent = `Reading ${what}. ${done} of ${entries.length} done.`; })));
    if (over()) return;
    rank(); key.replaceChildren(tally(sums)); const total = Math.round(entries.reduce((n, e) => n + e.seconds, 0) / 60), took = Math.max(1, Math.round((performance.now() - started) / 1000));
    state.textContent = `${total < 120 ? `${total} minutes` : `${Math.round(total / 60)} hours`} of recording read in ${took} ${took === 1 ? 'second' : 'seconds'}, on this computer. ${found} ${found === 1 ? 'moment needs' : 'moments need'} a second look.`;
  }

  const mine = (o: Opened): Entry => ({ id: o.id, name: o.name, seconds: o.recording.seconds, load: async () => (o.session ??= new Session(o.recording, store.delay, store.library.policy, await store.read(o.recording))) });
  const input = h('input', { type: 'file', id: 'files', class: 'unseen', accept: '.fhrm,.csv,.txt', multiple: true });
  async function take(files: File[]): Promise<void> {
    problems.replaceChildren(); const fresh: Opened[] = [];
    for (const f of files) {
      try { fresh.push({ id: `file-${opened.length + fresh.length + 1}`, name: f.name.replace(/\.\w+$/, ''), recording: await readFile(f) }); }
      catch (e) { problems.append(h('li', {}, h('strong', {}, f.name), `: ${e instanceof Error ? e.message : 'This file could not be read.'}`)); }
    }
    if (!fresh.length || signal.aborted) return;
    opened.push(...fresh); table.classList.add('own');
    await readAll(opened.map(mine), opened.length === 1 ? 'your recording' : `your ${opened.length} recordings`);
  }
  input.addEventListener('change', () => { void take([...(input.files ?? [])]); input.value = ''; });
  const sample = async () => {
    try {
      const url = URL.createObjectURL(new Blob([toTable(await store.recording(clips[0].id))], { type: 'text/csv' }));
      h('a', { href: url, download: 'example-recording.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { problems.replaceChildren(h('li', {}, e instanceof Error ? e.message : 'The example could not be loaded.')); }
  };
  const table = h('table', { class: 'births' }, h('caption', { class: 'unseen' }, 'Recordings, with the largest share of blocks to look at again first'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Recording'), h('th', { scope: 'col', class: 'number' }, 'Length'), h('th', { scope: 'col', class: 'where' }, 'Every five minutes'), h('th', { scope: 'col', class: 'number' }, 'Look again'), h('th', { scope: 'col', class: 'number' }, 'Not told apart'), h('th', { scope: 'col', class: 'number' }, 'Moments'))), body);

  root.replaceChildren(h('div', { class: 'archive part' },
    h('header', {}, h('h1', {}, 'Every five minutes of a birth: whose heart was that?'),
      h('p', { class: 'lede' }, 'After a difficult birth, midwives and doctors go back through hours of recording. The software reads it first, checks every five minutes, and lists each moment in which the monitor was likely not showing the baby.')),
    h('div', { class: 'tools' }, input, h('label', { for: 'files', class: 'outlined' }, 'Open your recordings'), h('p', {}, 'Several at once, .fhrm or .csv. They stay on this computer.')),
    problems, state, key, table,
    h('div', { class: 'notes' },
      h('p', {}, `These are ${clips.length} recordings, ${hours} hours, from the 50 births of the test: every one in which the monitor was both wrong and right for at least 20 seconds. Each is read by a model that never met that birth.`),
      h('details', {}, h('summary', {}, 'Which files work'),
        h('p', {}, 'A .fhrm file, the format of the public recordings from Lille. Or a .csv table with four rows for every second and the columns belt and mother, in beats a minute. The columns contractions and electrode are optional. Leave a cell empty when the monitor showed nothing.'),
        h('p', {}, h('button', { type: 'button', class: 'plain', onclick: () => { void sample(); } }, 'Save an example table')),
        h('p', {}, `Your files are read by a model that learned from all ${store.library.births} public births. On those same births it looks better than it would on a new one.`)))));
  const drop = (e: DragEvent) => { e.preventDefault(); if (e.type === 'drop') void take([...(e.dataTransfer?.files ?? [])]); };
  root.addEventListener('dragover', drop, { signal }); root.addEventListener('drop', drop, { signal });

  if (opened.length) { table.classList.add('own'); void readAll(opened.map(mine), 'your recordings'); }
  else void readAll(clips.map((c, i) => ({ id: c.id, name: `Birth ${i + 1}`, seconds: c.seconds, load: async () => new Session(await store.recording(c.id), store.delay, store.library.policy, await store.readings(c.id)) })), `${clips.length} births, ${hours} hours`);
}
