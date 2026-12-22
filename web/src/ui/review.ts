import { toCsv, type Decision, type Judged, type Suspect } from '../core/moments';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { opened } from './archive';
import { h, run } from './dom';
import { Instrument, RIGHT } from './instrument';
import { Player } from './player';
import { clock } from './plot';
import { tally, Whole } from './record';

/** Decisions stay in this tab until it is closed. */
const kept = new Map<string, Map<number, Decision>>();
const WORDS: Record<Decision, string> = { mother: 'the mother’s', baby: 'the baby’s', unclear: 'unclear' };
const long = (s: number) => (s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim());

/** One whole birth: the record in blocks of five minutes, and every doubtful stretch to decide on. The electrode answers after the decision. */
export async function reviewView(root: HTMLElement, store: Store, signal: AbortSignal, asked: URLSearchParams): Promise<void> {
  const id = asked.get('birth')!, own = opened.find((o) => o.id === id), n = store.library.clips.findIndex((c) => c.id === id);
  if (!own && n < 0) { location.replace('#review'); return; }
  const name = own?.name ?? `Birth ${n + 1}`;
  root.replaceChildren(h('div', { class: 'review' }, h('header', { class: 'part head' }, h('h1', {}, name), h('p', { class: 'state', role: 'status' }, 'Reading the whole birth.'))));
  let session: Session;
  if (own) session = own.session ??= new Session(own.recording, store.delay, store.library.policy, await store.read(own.recording));
  else { const [recording, readings] = await Promise.all([store.recording(id), store.readings(id, true)]); session = new Session(recording, store.delay, store.library.policy, readings); }
  if (signal.aborted) return;

  const blocks = session.record(), all = session.moments(), decided = kept.get(id) ?? new Map<number, Decision>(); kept.set(id, decided);
  let list = all.filter((m) => m.sure), now: Suspect | null = null, job = 0;
  const unsure = all.length - list.length, minutes = Math.round(session.recording.seconds / 60);

  const plot = new Instrument(session, (s) => player.seek(s), signal);
  plot.view = { from: 0, at: 0, pen: 0, truth: true, electrode: false, words: 'column', live: false, line: 1, fall: 1 };
  const player = new Player(plot, { change: () => refresh(), end: () => false }, signal);
  const whole = new Whole(session, blocks, (b) => { const m = list.find((x) => x.at >= b.from && x.at < b.to); if (m) go(m); else look(Math.floor((b.from + b.to) / 2)); }, (s) => look(s), signal);

  /** Shows a second that belongs to no moment, or keeps the moment it belongs to. */
  function look(second: number): void { player.pause(); job++; const m = list.find((x) => second >= x.from && second < x.to); if (m) return go(m, second); now = null; show(second, true); }
  function show(second: number, electrode: boolean): void { plot.set({ from: Math.max(0, Math.min(session.recording.seconds - 150, Instrument.around(second))), at: second, electrode, words: 'column', live: false, line: 1, fall: 1 }); plot.set({ pen: plot.end }); plot.redraw(); refresh(); }
  function go(m: Suspect, at = m.at): void { player.pause(); job++; now = m; show(at, decided.has(m.from)); if (plot.view.from > m.from) { plot.set({ from: Math.max(0, m.from - 15) }); plot.set({ pen: plot.end }); plot.redraw(); } }
  const step = (d: number) => { const t = now ? now.from : plot.view.at, next = d > 0 ? list.find((m) => m.from > t) : list.filter((m) => m.from < t).at(-1); if (next) go(next); };

  async function decide(d: Decision): Promise<void> {
    if (!now) return; const m = now, first = !decided.has(m.from), mine = ++job; decided.set(m.from, d);
    if (!first) { sheet(); refresh(); return; }
    player.pause(); plot.set({ at: m.at, electrode: true, line: 0 }); refresh(); sheet();
    await run(900, (p) => { if (mine === job) plot.set({ line: 1 - (1 - p) ** 2 }); }, signal); if (mine === job && !signal.aborted) { plot.set({ line: 1 }); refresh(); }
  }

  const where = h('p', { class: 'where' }), what = h('p', { class: 'what', role: 'status' }), acts = h('div', { class: 'acts' }), play = h('button', { type: 'button', class: 'outlined', onclick: () => player.toggle() }, 'Play');
  const button = (label: string, cls: string, does: () => void, key?: string) => h('button', { type: 'button', class: cls, onclick: does, 'aria-keyshortcuts': key }, label, key ? h('kbd', { 'aria-hidden': 'true' }, key) : null);
  const back = button('Previous', 'plain', () => step(-1), 'P'), on = button('Next', 'plain', () => step(1), 'N');
  const choose = { mother: button('The mother’s', 'solid', () => { void decide('mother'); }, 'M'), baby: button('The baby’s', 'solid', () => { void decide('baby'); }, 'B'), unclear: button('I can’t tell', 'outlined', () => { void decide('unclear'); }, 'U') };
  function refresh(): void {
    const v = plot.view, k = now ? list.indexOf(now) : -1, d = now ? decided.get(now.from) : undefined, i = session.at(now?.at ?? v.at); play.textContent = player.playing ? 'Pause' : 'Play';
    whole.show(v.from, plot.end, v.at, [...decided.keys()].length === list.length && list.length > 0);
    back.disabled = !list.some((m) => m.from < (now?.from ?? v.at)); on.disabled = !list.some((m) => m.from > (now?.from ?? v.at));
    if (!now) { where.textContent = list.length ? 'Between two moments' : 'No moment to look at again'; what.textContent = list.length ? `${list.length} moments in this birth need a decision.` : 'In this birth the software found no stretch of 15 seconds that was likely not the baby.'; acts.replaceChildren(...(list.length ? [button('Go to the first moment', 'solid', () => go(list[0]))] : [])); return; }
    where.textContent = `Moment ${k + 1} of ${list.length}`;
    if (!d) { what.textContent = `The software doubts ${long(now.flagged)} from ${clock(now.from)}. Whose heartbeat was on the screen?`; swap([choose.mother, choose.baby, choose.unclear]); return; }
    const truth = !i.baby ? 'The electrode was not recording at this second, so your decision stands alone.' : Math.abs(i.screen - i.baby) > RIGHT ? `The electrode says ${Math.round(i.baby)}, the screen said ${Math.round(i.screen)}. The screen was not showing the baby.` : `The electrode says ${Math.round(i.baby)}. The screen was right, and this was a false flag.`;
    what.textContent = `You decided: ${WORDS[d]}. ${truth}`; const left = list.filter((m) => !decided.has(m.from));
    swap(left.length ? [button(`Next, ${left.length} left`, 'solid', () => go(left.find((m) => m.from > now!.from) ?? left[0]), 'Enter')] : [h('a', { class: 'solid', href: '#sheet', onclick: (e: Event) => { e.preventDefault(); record.scrollIntoView({ behavior: 'smooth' }); } }, 'See the finished record')]);
  }
  /** Changes the buttons only when they are different ones, and keeps the keyboard where it was. */
  function swap(next: HTMLElement[]): void { if (next.length === acts.childElementCount && next.every((e, k) => e.textContent === acts.children[k].textContent)) return; const had = acts.contains(document.activeElement); acts.replaceChildren(...next); if (had) next[0].focus({ preventScroll: true }); }

  const rows = h('tbody'), record = h('section', { class: 'part sheet', id: 'sheet' });
  const judged = (): Judged[] => list.map((m) => { const i = session.at(m.at); return { moment: m, decision: decided.get(m.from), electrode: decided.has(m.from) ? Math.round(i.baby) : 0, mother: Math.round(i.mother) }; });
  function sheet(): void {
    rows.replaceChildren(...judged().map((j) => { const m = j.moment, d = j.decision, cell = (t: string, name: string, cls = 'number') => h('td', { class: cls, 'data-name': name }, t); return h('tr', {},
      h('th', { scope: 'row' }, h('button', { type: 'button', class: 'plain', onclick: () => { go(m); plot.root.scrollIntoView({ block: 'center' }); } }, clock(m.from))), cell(long(m.to - m.from), 'Length'), cell(String(m.screen || '–'), 'Screen'), cell(j.mother ? String(j.mother) : 'silent', 'Mother'), cell(d ? (j.electrode ? String(j.electrode) : 'no reading') : 'after you decide', 'Baby', `number ${d && j.electrode ? 'blue' : 'quiet'}`), cell(d ? WORDS[d] : '', 'You decided', '')); }));
  }
  const save = () => { const url = URL.createObjectURL(new Blob([toCsv(name, judged())], { type: 'text/csv' })); h('a', { href: url, download: `${name.replace(/\W+/g, '-').toLowerCase()}-review.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); };
  record.append(h('h2', {}, 'The record of this birth'), h('p', {}, 'Every row is one moment. The numbers belong to the second in its middle.'),
    h('table', {}, h('caption', { class: 'unseen' }, 'Moments and decisions'), h('thead', {}, h('tr', {}, ...['From', 'Length', 'Screen', 'Mother', 'Baby', 'You decided'].map((t, k) => h('th', { scope: 'col', class: k && k < 5 ? 'number' : null }, t)))), rows),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'outlined', onclick: save }, 'Save as a table'), h('button', { type: 'button', class: 'outlined', onclick: () => print() }, 'Print')));

  const more = unsure ? h('label', { class: 'check' }, h('input', { type: 'checkbox' }), `Also list ${unsure} ${unsure === 1 ? 'moment' : 'moments'} without the mother’s pulse. Such flags are right less often.`) : null;
  more?.querySelector('input')!.addEventListener('change', (e) => { list = (e.target as HTMLInputElement).checked ? all : all.filter((m) => m.sure); if (now && !list.includes(now)) now = null; sheet(); refresh(); });
  const other = h('select', { 'aria-label': 'Recording' }, ...(own ? opened.map((o) => h('option', { value: o.id, selected: o.id === id }, o.name)) : store.library.clips.map((c, k) => h('option', { value: c.id, selected: c.id === id }, `Birth ${k + 1}`)))); other.addEventListener('change', () => { location.hash = `#review?birth=${other.value}`; });

  root.replaceChildren(h('div', { class: 'review' },
    h('header', { class: 'part head' }, h('h1', {}, h('label', {}, h('span', { class: 'unseen' }, name), other)), h('p', { class: 'length' }, `${minutes} min in blocks of five`), tally(blocks), session.recording.electrode.some((v) => v > 0) ? h('p', { class: 'electrode' }, h('i'), 'electrode on') : null, h('a', { href: '#review', class: 'plain' }, own ? 'All your recordings' : 'All births')),
    h('div', { class: 'strip' }, whole.root), plot.root,
    h('div', { class: 'dock' }, h('div', { class: 'talk' }, where, what), acts, h('div', { class: 'walk' }, back, on, play)), more ? h('div', { class: 'part slim' }, more) : null, list.length ? record : null));
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).matches('select,textarea,input:not([type=range])')) return;
    const does = { m: () => { void decide('mother'); }, b: () => { void decide('baby'); }, u: () => { void decide('unclear'); }, n: () => step(1), p: () => step(-1) }[e.key.toLowerCase()];
    if (does) { e.preventDefault(); does(); } else if (e.key === 'Enter' && !(e.target as HTMLElement).matches('button,a,summary')) (acts.firstElementChild as HTMLElement | null)?.click();
  }, { signal });
  sheet(); const at = Number(asked.get('at')); if (at > 0) look(at); else if (list[0]) go(list[0]); else show(75, true);
}
