import { parseFhrm } from '../core/recording';
import { checkAll } from '../core/run';
import type { Store } from '../core/store';
import { h } from './dom';
import { replay } from './replay';

export function fileView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const box = h('div', { class: 'ward' }), note = h('p', { role: 'status' });
  const input = h('input', { type: 'file', id: 'file', accept: '.fhrm' });
  let inner = new AbortController(); signal.addEventListener('abort', () => inner.abort());
  input.addEventListener('change', async () => {
    const f = input.files?.[0]; if (!f) return;
    inner.abort(); inner = new AbortController(); box.replaceChildren(); note.className = '';
    try {
      if (f.size > 4_000_000) throw new Error('This file is larger than 4 MB. A birth recording is usually under 1 MB.');
      const r = parseFhrm(await f.arrayBuffer()), net = store.net(store.models - 1), seen = checkAll(net, store.library.policy, r);
      const share = (v: string) => Math.round(seen.filter((x) => x.verdict === v).length / 60);
      note.textContent = `${f.name}: ${Math.round(r.seconds / 60)} minutes. Likely not the baby for about ${share('not-the-baby')} minutes, can’t tell for about ${share('cannot-tell')}.`;
      replay(box, r, net, store.library.policy, inner.signal, { name: f.name.replace(/\.fhrm$/i, ''), hasElectrode: r.electrode.some((v) => v > 0) });
    } catch (e) { note.className = 'warn'; note.textContent = e instanceof Error ? e.message : 'This file could not be read.'; }
  });
  root.replaceChildren(h('section', { class: 'ward' }, h('h1', {}, 'Check a recording of your own'),
    h('p', {}, 'Open a .fhrm file, the format of the public Lille recordings. It stays on this computer: nothing is uploaded.'),
    h('div', { class: 'row' }, h('label', { for: 'file' }, 'Recording'), input), note), box);
}
