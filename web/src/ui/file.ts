import { beltSeconds, parseFhrm } from '../core/recording';
import type { Store } from '../core/store';
import { h } from './dom';
import { replay } from './replay';

export function fileView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const box = h('div', { class: 'ward' }), note = h('p', { role: 'status' });
  const input = h('input', { type: 'file', id: 'file', accept: '.fhrm' });
  let inner = new AbortController(); signal.addEventListener('abort', () => inner.abort());
  input.addEventListener('change', async () => {
    const f = input.files?.[0]; if (!f) return;
    inner.abort(); inner = new AbortController(); const mine = inner.signal;
    box.replaceChildren(); note.className = ''; note.textContent = 'Reading the file';
    try {
      if (f.size > 4_000_000) throw new Error('This file is larger than 4 MB. A birth recording is usually under 1 MB.');
      const r = parseFhrm(await f.arrayBuffer()), seen = beltSeconds(r);
      if (mine.aborted) return;
      const about = `${f.name}: ${Math.round(r.seconds / 60)} minutes, ${Math.round(seen / 60)} with a number from the belt.`; note.textContent = about;
      replay(box, r, store.net(store.models - 1), store.library.policy, mine, {
        name: f.name.replace(/\.fhrm$/i, ''), hasElectrode: r.electrode.some((v) => v > 0),
        onread: (all) => { const share = (v: string) => Math.round(all.filter((x) => x.verdict === v).length / 60); note.textContent = `${about} Likely not the baby for about ${share('not-the-baby')}, can’t tell for about ${share('cannot-tell')}.`; },
      });
    } catch (e) { if (mine.aborted) return; note.className = 'warn'; note.textContent = e instanceof Error ? e.message : 'This file could not be read.'; }
  });
  root.replaceChildren(h('section', { class: 'ward' }, h('h1', {}, 'Check a recording of your own'),
    h('p', {}, 'Open a .fhrm file, the format of the public Lille recordings. It stays on this computer: nothing is uploaded.'),
    h('p', {}, 'The model on this page learned from all of those public recordings, so it will look better on them than on a new birth.'),
    h('div', { class: 'row' }, h('label', { for: 'file' }, 'Recording'), input), note), box);
}
