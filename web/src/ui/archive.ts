import type { Block } from '../core/record';
import { beltSeconds, fingerprint, parseFhrm, type Recording } from '../core/recording';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { parseTable, toTable } from '../core/table';
import { h } from './dom';
import { boxes, meanings } from './record';

/** A recording the visitor opened. It lives only in this tab. `key` names its review: the file, its length and its content. */
export interface Opened { id: string; name: string; file: string; key: string; recording: Recording; session?: Session }
export const opened: Opened[] = []; let numbered = 0;
/** Which list the page shows, and the file whose review waits after a reload. */
export const list = { own: false, waiting: '' };
const LIMIT = 12_000_000;

/** Reads one chosen file. The error says what to do about it. */
async function readFile(f: File): Promise<Recording> {
  if (f.size > LIMIT) throw new Error('This file is larger than 12 MB. A birth recording is usually under 1 MB, or 4 MB as a table.');
  const r = /\.(csv|txt)$/i.test(f.name) ? parseTable(await f.text()) : parseFhrm(await f.arrayBuffer());
  if (r.seconds < 60) throw new Error('This recording is too short. It needs at least a minute.');
  beltSeconds(r); return r;
}

interface Entry { id: string; name: string; seconds: number; load: () => Promise<Session>; /** Takes an own recording off the list. */ drop?: () => void }

export function archiveView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const { clips } = store.library, hours = Math.round(clips.reduce((n, c) => n + c.seconds, 0) / 3600);
  const body = h('tbody'), state = h('p', { class: 'state', role: 'status' }), problems = h('ul', { class: 'problems' });
  let sums: Block[] = [], total = 0, busy = false; const key = h('div', { class: 'key' });
  /** What has been read so far, in words and as the sum of all blocks. A recording that needed a second try counts as soon as it is there. */
  function tell(spent = 0): void {
    const length = Math.round(total / 60), much = length < 120 ? `${length} ${length === 1 ? 'minute' : 'minutes'}` : `${Math.round(length / 60)} hours`;
    key.replaceChildren(...(sums.length ? [meanings(sums)] : [])); state.textContent = total ? `${much} of recording read${spent ? ` in ${spent} ${spent === 1 ? 'second' : 'seconds'}` : ''}, on this computer.` : 'No recording has been read yet.';
  }
  let rows: { row: HTMLTableRowElement; look: number }[] = [], longest = 1;

  /** One line of the worklist. It fills in when the recording has been read; the row keeps its height, so nothing jumps. A recording that did not load can be tried again. Gives the seconds read. */
  function line(e: Entry): Promise<number> {
    const cell = (cls: string, name: string, text = '') => h('td', { class: cls, 'data-name': name }, text), bar = h('td', { class: 'where' });
    const look = cell('number', 'Look again', 'Reading'), open = cell('number', 'Can’t tell'), moments = cell('number', 'Moments');
    const row = h('tr', {}, h('th', { scope: 'row' }, h('a', { href: `#review?birth=${encodeURIComponent(e.id)}` }, e.name), e.drop && h('button', { type: 'button', class: 'plain drop', 'aria-label': `Remove ${e.name} from the list`, onclick: e.drop }, 'Remove')), cell('number', 'Length', `${Math.round(e.seconds / 60)} min`), bar, look, open, moments);
    const mine = { row, look: -1 }, read = (): Promise<number> => { look.textContent = 'Reading'; return e.load().then((s) => {
      const blocks = s.record(), found = s.moments().filter((m) => m.sure).length, n = (state: string) => blocks.filter((b) => b.state === state).length;
      bar.append(boxes(blocks, e.seconds, undefined, longest)); look.textContent = String(n('look')); open.textContent = String(n('open')); moments.textContent = String(found);
      mine.look = n('look') / blocks.length; if (rows.includes(mine)) sums.push(...blocks); return e.seconds;
    }, (error: Error) => { look.textContent = 'Not read'; bar.replaceChildren(h('span', { class: 'quiet' }, `${error.message} `), h('button', { type: 'button', class: 'plain', onclick: () => { bar.replaceChildren(); void read().then((n) => { if (n && rows.includes(mine)) { total += n; if (!busy) tell(); } }); } }, 'Try again')); return 0; }); };
    rows.push(mine); body.append(row); return read();
  }
  /** Puts the recordings with the largest share of blocks to look at again first. Only on request, so that no row moves while someone aims at it. */
  const order = h('select', { 'aria-label': 'Order' }, h('option', { value: 'as' }, 'in their own order'), h('option', { value: 'most' }, 'most to look at first'));
  const rank = () => body.append(...(order.value === 'most' ? [...rows].sort((a, b) => b.look - a.look) : rows).map((r) => r.row)); order.addEventListener('change', rank);

  let batch = 0;
  /** A newer list replaces an older one, even while the older one is still being read. */
  async function readAll(entries: Entry[], what: string): Promise<void> {
    const mine = ++batch, over = () => signal.aborted || mine !== batch; body.replaceChildren(); rows = []; longest = Math.max(...entries.map((e) => e.seconds)); order.value = 'as';
    const started = performance.now(); let done = 0; total = 0; busy = true; sums = []; key.replaceChildren();
    state.textContent = `Reading ${what}. 0 of ${entries.length} done.`;
    await Promise.all(entries.map((e) => line(e).then((n) => { if (!over()) total += n; done++; if (!over()) state.textContent = `Reading ${what}. ${done} of ${entries.length} done.`; })));
    if (over()) return;
    busy = false; tell(Math.max(1, Math.round((performance.now() - started) / 1000)));
  }

  const mine = (o: Opened): Entry => ({ drop: () => { opened.splice(opened.indexOf(o), 1); void show(true); }, id: o.id, name: o.name, seconds: o.recording.seconds, load: async () => (o.session ??= new Session(o.recording, store.delay, store.library.policy, await store.read(o.recording))) });
  const input = h('input', { type: 'file', id: 'files', class: 'unseen', accept: '.fhrm,.csv,.txt', multiple: true });
  /** Every file gets a number of its own before it is read, so two quick drops can never share one. */
  async function take(files: File[]): Promise<void> {
    problems.replaceChildren(); let good = 0;
    for (const f of files) {
      try {
        const id = `file-${++numbered}`, recording = await readFile(f), file = f.name.replace(/\.\w+$/, ''), key = `${file} ${recording.seconds} ${fingerprint(recording)}`; good++; if (opened.some((o) => o.key === key)) continue;
        const same = opened.filter((o) => o.file === file).length; opened.push({ id, file, key, recording, name: same ? `${file} (${same + 1})` : file }); try { sessionStorage.setItem(`name ${id}`, file); } catch { /* only the hint after a reload is lost */ }
      }
      catch (e) { problems.append(h('li', {}, h('strong', {}, f.name), `: ${e instanceof Error ? e.message : 'This file could not be read.'}`)); }
    }
    if (!good || signal.aborted) return;
    waiting.hidden = true; await show(true);
  }
  /** The recordings of the visitor, or the public births. Both stay one click away from each other. */
  async function show(own: boolean): Promise<void> {
    list.own = own && opened.length > 0; table.classList.toggle('own', list.own);
    about.textContent = list.own ? `These are your recordings. They are read by a sixth network, which learned from all ${store.library.births} public recordings.` : `These are ${clips.length} recordings from the 50 births of the test: every one in which the electrode shows the monitor wrong for 20 seconds in a row, and right for 20 seconds in a row. Each is read by a network that never met that birth.`;
    other.hidden = !opened.length; other.textContent = list.own ? `Show the ${clips.length} public births` : opened.length === 1 ? 'Show your recording' : `Show your ${opened.length} recordings`;
    if (list.own) await readAll(opened.map(mine), opened.length === 1 ? 'your recording' : `your ${opened.length} recordings`);
    else await readAll(clips.map((c, i) => ({ id: c.id, name: `Birth ${i + 1}`, seconds: c.seconds, load: async () => new Session(await store.recording(c.id), store.delay, store.library.policy, await store.readings(c.id)) })), `${clips.length} births, ${hours} hours`);
  }
  const about = h('p'), other = h('button', { type: 'button', class: 'plain', onclick: () => { void show(!list.own); } }), waiting = h('p', { class: 'waiting', hidden: !list.waiting }, `To go on with the review of “${list.waiting}”, open the file again. Your decisions are kept in this tab.`); list.waiting = '';
  input.addEventListener('change', () => { void take([...(input.files ?? [])]); input.value = ''; });
  const sample = async () => {
    try {
      const url = URL.createObjectURL(new Blob([toTable(await store.recording(clips[0].id))], { type: 'text/csv' }));
      h('a', { href: url, download: 'example-recording.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { problems.replaceChildren(h('li', {}, e instanceof Error ? e.message : 'The example could not be loaded.')); }
  };
  const table = h('table', { class: 'births' }, h('caption', { class: 'unseen' }, 'Recordings, and what the software found in each'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Recording'), h('th', { scope: 'col', class: 'number' }, 'Length'), h('th', { scope: 'col', class: 'where' }, 'Every five minutes'), h('th', { scope: 'col', class: 'number' }, 'Look again'), h('th', { scope: 'col', class: 'number' }, 'Can’t tell'), h('th', { scope: 'col', class: 'number' }, 'Moments'))), body);

  root.replaceChildren(h('div', { class: 'archive part' },
    h('header', {}, h('h1', {}, 'Every five minutes of a birth: ', h('br'), 'whose heart was that?'),
      h('p', { class: 'lede' }, 'After a difficult birth, midwives and doctors go back through hours of recording. The software reads it first, marks every five minutes, and lists the moments in which it doubts the number on the monitor. You decide each one.')),
    h('div', { class: 'tools' }, input, h('label', { for: 'files', class: 'outlined' }, 'Open your recordings'), h('p', {}, 'Several at once, .fhrm or .csv. They stay on this computer.')),
    waiting, h('div', { role: 'alert' }, problems), state, key, h('div', { class: 'lists' }, h('label', { class: 'order' }, 'Recordings ', order), other), table,
    h('div', { class: 'notes' },
      about,
      h('details', {}, h('summary', {}, 'Which files work'),
        h('p', {}, 'A .fhrm file, the format of the public recordings from Lille. Or a .csv table with four rows for every second and the columns belt and mother, in beats a minute. The columns contractions and electrode are optional. Leave a cell empty when the monitor showed nothing. A belt number that repeats without any change for three seconds counts as held, not as new.'),
        h('p', {}, h('button', { type: 'button', class: 'plain', onclick: () => { void sample(); } }, 'Save an example table')),
        h('p', {}, `Your files are read by a sixth network, which learned from all ${store.library.births} public recordings. The test on the evidence page was done with the other five.`)))));
  const drop = (e: DragEvent) => { e.preventDefault(); if (e.type === 'drop') void take([...(e.dataTransfer?.files ?? [])]); };
  root.addEventListener('dragover', drop, { signal }); root.addEventListener('drop', drop, { signal });

  void show(list.own);
}
