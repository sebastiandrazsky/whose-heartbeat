import { beltSeconds, parseFhrm, type Recording } from '../core/recording';
import type { Store } from '../core/store';
import { parseTable, toTable } from '../core/table';
import { h } from './dom';
import { replay } from './replay';

export function fileView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const box = h('div', { class: 'ward' }), note = h('p', { role: 'status' });
  const input = h('input', { type: 'file', id: 'file', accept: '.fhrm,.csv,.txt' }), births = store.library.births;
  let inner = new AbortController(); signal.addEventListener('abort', () => inner.abort());
  /** Reads what `get` returns and shows it. A newer choice stops an older one. */
  async function open(name: string, get: () => Promise<Recording>): Promise<void> {
    inner.abort(); inner = new AbortController(); const mine = inner.signal;
    box.replaceChildren(); note.className = ''; note.textContent = 'Reading the file';
    try {
      const r = await get(), seen = beltSeconds(r);
      if (mine.aborted) return;
      const about = `${name}: ${Math.round(r.seconds / 60)} minutes, ${Math.round(seen / 60)} with a number from the belt.`; note.textContent = about;
      replay(box, r, store.net(store.models - 1), store.library.policy, mine, {
        name: name.replace(/\.\w+$/, ''), hasElectrode: r.electrode.some((v) => v > 0),
        onread: (all) => { const share = (v: string) => Math.round(all.filter((x) => x.verdict === v).length / 60); note.textContent = `${about} Likely not the baby for about ${share('not-the-baby')}, can’t tell for about ${share('cannot-tell')}.`; },
      });
    } catch (e) { if (mine.aborted) return; note.className = 'warn'; note.textContent = e instanceof Error ? e.message : 'This file could not be read.'; }
  }
  input.addEventListener('change', () => {
    const f = input.files?.[0]; if (!f) return;
    void open(f.name, async () => {
      if (f.size > 12_000_000) throw new Error('This file is larger than 12 MB. A birth recording is usually under 1 MB, or 4 MB as a table.');
      return /\.(csv|txt)$/i.test(f.name) ? parseTable(await f.text()) : parseFhrm(await f.arrayBuffer());
    });
  });
  const example = store.library.sample, sample = () => store.recording(example);
  const save = h('button', { type: 'button', class: 'quiet', onclick: async () => {
    try {
      const url = URL.createObjectURL(new Blob([toTable(await sample())], { type: 'text/csv' }));
      h('a', { href: url, download: 'example-recording.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { note.className = 'warn'; note.textContent = e instanceof Error ? e.message : 'The example could not be loaded.'; }
  } }, 'Save an example table');
  root.replaceChildren(h('section', { class: 'ward' }, h('h1', {}, 'Check a recording of your own'),
    h('p', {}, 'For looking back at a birth, not during one. The recording stays on this device: nothing is uploaded.'),
    h('p', { class: 'caution' }, `The copy of the model on this page learned from all ${births} public births, so it has no test of its own. On those recordings it looks better than it would on a new birth.`),
    h('div', { class: 'row' }, h('label', { for: 'file' }, 'Recording'), input),
    h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { input.value = ''; void open('Sample recording', sample); } }, 'Try a sample recording'), save),
    h('details', {}, h('summary', {}, 'Which files work'),
      h('ul', {}, h('li', {}, 'A .fhrm file, the format of the public recordings from Lille.'),
        h('li', {}, 'A .csv table with four rows for every second. It needs the columns belt and mother, in beats a minute. The columns contractions and electrode are optional. Leave a cell empty when the monitor showed nothing.'))),
    note), box);
}
