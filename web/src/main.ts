import './style.css';
import { Store } from './core/store';
import { h } from './ui/dom';
import { fileView } from './ui/file';
import { playView } from './ui/play';
import { proofView } from './ui/proof';
import { wardView } from './ui/ward';

const view = document.querySelector<HTMLElement>('#view')!;
const pages: Record<string, (root: HTMLElement, store: Store, signal: AbortSignal) => void | Promise<void>> = { play: playView, ward: wardView, proof: proofView, file: fileView };
let leave = new AbortController();

const store = Store.open();
async function show(): Promise<void> {
  const asked = location.hash.slice(1).split('?')[0], name = asked in pages ? asked : 'play';
  leave.abort(); leave = new AbortController();
  document.querySelectorAll<HTMLAnchorElement>('.bar nav a').forEach((a) => { if (a.hash === `#${name}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  try { await pages[name](view, await store, leave.signal); }
  catch (e) { view.replaceChildren(h('section', { class: 'read' }, h('p', { class: 'error', role: 'alert' }, e instanceof Error ? e.message : 'Something went wrong. Reload the page.'))); }
}
addEventListener('hashchange', () => { view.focus({ preventScroll: true }); void show(); });
void show();
