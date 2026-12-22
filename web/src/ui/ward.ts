import type { Store } from '../core/store';
import { h } from './dom';
import { replay } from './replay';

export async function wardView(root: HTMLElement, store: Store, signal: AbortSignal): Promise<void> {
  // A link such as #ward?birth=DopMHRTrain0147&at=8600 opens a birth at that second.
  const asked = new URLSearchParams(location.hash.split('?')[1] ?? ''), wanted = asked.get('birth'), at = Number(asked.get('at'));
  const list = store.library.ward, box = h('div', { class: 'ward' });
  const pick = h('select', { id: 'birth', onchange: () => { void open(pick.value).catch(explain); } },
    ...list.map(({ clip }, i) => h('option', { value: clip }, `Birth ${i + 1}, ${Math.round(store.clip(clip).seconds / 60)} minutes`)));
  root.replaceChildren(h('section', { class: 'ward top' }, h('div', {}, h('h1', {}, 'A real birth, with the model reading along'),
    h('p', {}, 'The model never sees the electrode on the baby. Its answer comes 18 seconds late. We picked the starting points so that there is something to see.')),
    h('div', { class: 'row' }, h('label', { for: 'birth' }, 'Recording'), pick)), box);
  const explain = (e: unknown) => { if (!signal.aborted) box.replaceChildren(h('p', { class: 'warn', role: 'alert' }, e instanceof Error ? e.message : 'This recording could not be loaded.')); };
  let inner = new AbortController(); signal.addEventListener('abort', () => inner.abort());
  async function open(id: string, start?: number): Promise<void> {
    inner.abort(); inner = new AbortController(); const mine = inner.signal;
    box.replaceChildren(h('p', { role: 'status' }, 'Loading the recording'));
    const clip = store.clip(id), recording = await store.recording(id);
    if (!mine.aborted) replay(box, recording, store.net(clip.model), store.library.policy, mine, { name: id, hasElectrode: true, start: start ?? list.find((w) => w.clip === id)?.at });
  }
  const first = wanted && list.some((w) => w.clip === wanted) ? wanted : list[0].clip; pick.value = first;
  await open(first, wanted === first && at > 0 ? at : undefined).catch(explain);
}
