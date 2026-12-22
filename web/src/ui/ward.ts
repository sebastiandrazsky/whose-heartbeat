import type { Store } from '../core/store';
import { h } from './dom';
import { replay } from './replay';

export async function wardView(root: HTMLElement, store: Store, signal: AbortSignal): Promise<void> {
  const list = store.library.ward, box = h('div', { class: 'ward' });
  const pick = h('select', { id: 'birth', onchange: () => void open(pick.value) },
    ...list.map((id, i) => h('option', { value: id }, `Birth ${i + 1}, ${Math.round(store.clip(id).seconds / 60)} minutes`)));
  root.replaceChildren(h('section', { class: 'ward' }, h('h1', {}, 'Watch a real birth recording with the model reading along'),
    h('p', {}, 'The model sees only the belt, the mother’s sensor and the contractions. Its answer comes 18 seconds late.'),
    h('div', { class: 'row' }, h('label', { for: 'birth' }, 'Recording'), pick)), box);
  let inner = new AbortController(); signal.addEventListener('abort', () => inner.abort());
  async function open(id: string): Promise<void> {
    inner.abort(); inner = new AbortController(); const mine = inner.signal;
    const clip = store.clip(id), recording = await store.recording(id);
    if (!mine.aborted) replay(box, recording, store.net(clip.model), store.library.policy, mine, { hasElectrode: true });
  }
  await open(list[0]);
}
