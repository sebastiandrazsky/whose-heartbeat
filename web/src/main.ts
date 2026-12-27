import './style.css';
import { Store } from './core/store';
import { archiveView } from './ui/archive';
import { h } from './ui/dom';
import { matchView } from './ui/match';
import { momentView } from './ui/moment';
import { openPart, resultsView } from './ui/results';
import { reviewView } from './ui/review';
import { spotView } from './ui/spot';

type View = (
  root: HTMLElement,
  store: Store,
  signal: AbortSignal,
  asked: URLSearchParams,
) => void | Promise<void>;
const view = document.querySelector<HTMLElement>('#view')!;
const pages: Record<string, { title: string; show: View }> = {
  moment: { title: 'Whose Heartbeat? When a birth monitor shows the wrong heart', show: momentView },
  spot: { title: 'Spot it yourself', show: spotView },
  review: {
    title: 'Review a birth',
    show: (root, data, signal, asked) =>
      (asked.has('birth') ? reviewView : archiveView)(root, data, signal, asked),
  },
  match: { title: 'Two files, one birth', show: matchView },
  evidence: { title: 'Evidence', show: resultsView },
};
let leave = new AbortController(),
  store = Store.open();

async function show(): Promise<void> {
  const [name, query = ''] = location.hash.slice(1).split('?'),
    page = pages[name] ? name : 'moment';
  leave.abort();
  leave = new AbortController();
  const signal = leave.signal;
  document.title = page === 'moment' ? pages.moment.title : `${pages[page].title} – Whose Heartbeat?`;
  view.dataset.page = page;
  document.querySelectorAll<HTMLAnchorElement>('.top nav a').forEach((a) => {
    if (a.hash === `#${page}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  // A page that is still loading when the visitor moves on must not appear over the new one.
  try {
    const data = await store;
    if (!signal.aborted) await pages[page].show(view, data, signal, new URLSearchParams(query));
  } catch (e) {
    if (signal.aborted) return;
    view.replaceChildren(
      h(
        'section',
        { class: 'part failed' },
        h('h1', {}, 'This page did not load.'),
        h('p', { role: 'alert' }, e instanceof Error ? e.message : 'Something went wrong.'),
        h(
          'p',
          {},
          h(
            'button',
            {
              type: 'button',
              class: 'solid',
              onclick: () => {
                store = Store.open();
                void show();
              },
            },
            'Try again',
          ),
        ),
      ),
    );
  }
}
document.querySelector('.skip')!.addEventListener('click', (e) => {
  e.preventDefault();
  view.focus();
});
addEventListener('hashchange', () => {
  // From one place on the evidence page to another, and back: the page stays as the visitor left it.
  const [name, query = ''] = location.hash.slice(1).split('?');
  if (name === 'evidence' && view.dataset.page === name && view.querySelector('.evidence'))
    return openPart(view, new URLSearchParams(query).get('part'));
  scrollTo(0, 0);
  view.focus({ preventScroll: true });
  void show();
});
// The name and the menu lead to a fresh page, also from that page itself.
document.querySelector('.top')!.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a');
  if (a && (a.hash === location.hash || location.hash.startsWith(`${a.hash}?part=`))) {
    e.preventDefault();
    if (a.hash !== location.hash) history.pushState(null, '', a.hash);
    scrollTo(0, 0);
    void show();
  }
});
// A double click on a button often ends on the text that took its place. It must not mark that text.
let pressed = false;
addEventListener(
  'mousedown',
  (e) => {
    if (e.detail > 1 && pressed) e.preventDefault();
    else pressed = !!(e.target as Element).closest('button, a, label');
  },
  true,
);
void show();
