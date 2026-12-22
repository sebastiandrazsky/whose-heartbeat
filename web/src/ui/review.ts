import { joined, toCsv, truthOf, type Check, type Decision, type Judged, type Suspect } from '../core/moments';
import { why } from '../core/record';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { opened } from './archive';
import { h, run } from './dom';
import { Instrument, said } from './instrument';
import { Player } from './player';
import { clock } from './plot';
import { meanings, STATES, tally, Whole } from './record';

interface Kept { decision: Decision; changed: boolean }
/** Decisions stay in this tab until it is closed. */
const kept = new Map<string, Map<number, Kept>>();
const WORDS: Record<Decision, string> = { mother: 'the mother’s', baby: 'the baby’s', neither: 'neither', unclear: 'can’t tell' };
const long = (s: number) => (s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim());
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What the electrode says about a whole moment, after the decision. */
function verdict(c: Check): string {
  const of = (n: number) => `In ${n === c.read ? `all ${n}` : `${n} of ${c.read}`} seconds with a number from the electrode,`;
  switch (truthOf(c)) {
    case 'wrong': return `${of(c.wrong)} the screen was more than 20 beats away from it. ${c.wrong * 2 >= c.read ? 'It was not showing the baby.' : 'For that time it was not showing the baby.'}`;
    case 'right': return `${of(c.right)} the screen agreed with it. This was a false flag.`;
    case 'mixed': return `${of(c.right)} the screen agreed with it, in ${c.wrong} it was more than 20 beats away. That does not settle it.`;
    default: return `The electrode gave no number here.${c.met ? ` The screen was within 10 beats of the mother’s pulse in ${c.near} of ${many(c.met, 'second')}.` : ''}`;
  }
}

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

  const blocks = session.record(), all = session.moments(), checks = new Map(all.map((m) => [m, session.check(m)])), decided = kept.get(id) ?? new Map<number, Kept>(); kept.set(id, decided);
  let list = all.filter((m) => m.sure), now: Suspect | null = null, job = 0, again = false;
  const unsure = all.length - list.length, minutes = Math.round(session.recording.seconds / 60), electrode = session.recording.electrode.some((v) => v > 0), left = () => list.filter((m) => !decided.has(m.from));

  const plot = new Instrument(session, (s) => player.seek(s), signal);
  plot.view = { from: 0, at: 0, pen: 0, truth: true, electrode: false, words: 'column', live: false, line: 1, fall: 1, toco: true };
  const player = new Player(plot, () => refresh(), signal);
  const whole = new Whole(session, blocks, (b) => { const m = list.find((x) => x.at >= b.from && x.at < b.to) ?? list.find((x) => x.from < b.to && x.to > b.from); if (m) go(m, Math.max(b.from, Math.min(b.to - 1, m.at))); else look(Math.floor((b.from + b.to) / 2)); }, (s) => look(s), signal);

  /** Shows a second that belongs to no moment, or keeps the moment it belongs to. */
  function look(second: number): void { player.pause(); job++; const m = list.find((x) => second >= x.from && second < x.to); if (m) return go(m, second); now = null; show(second, true); }
  function show(second: number, electrode: boolean, from = plot.around(second)): void { plot.set({ from: Math.max(0, Math.min(session.recording.seconds - plot.span, from)), at: second, electrode, words: 'column', live: false, line: 1, fall: 1 }); plot.set({ pen: plot.end }); plot.redraw(); refresh(); }
  function go(m: Suspect, at = decided.has(m.from) ? checks.get(m)!.at : m.at): void { player.pause(); job++; now = m; again = false; show(at, decided.has(m.from), Math.min(plot.around(at), Math.max(m.from - 15, at - plot.span * 0.8))); }
  const step = (d: number) => { const t = now ? now.from : plot.view.at, next = d > 0 ? list.find((m) => m.from > t) : list.filter((m) => m.from < t).at(-1); if (next) go(next); };

  async function decide(d: Decision): Promise<void> {
    if (!now) return; const m = now, before = decided.get(m.from), mine = ++job; decided.set(m.from, { decision: d, changed: !!before && (before.changed || before.decision !== d) && checks.get(m)!.read > 0 }); again = false;
    if (before) { sheet(); refresh(); return; }
    player.pause(); show(checks.get(m)!.at, true, plot.view.from); plot.set({ line: 0 }); sheet();
    await run(900, (p) => { if (mine === job) plot.set({ line: 1 - (1 - p) ** 2 }); }, signal); if (mine === job && !signal.aborted) { plot.set({ line: 1 }); refresh(); }
  }

  const where = h('p', { class: 'where' }), what = h('p', { class: 'what', role: 'status' }), because = h('p', { class: 'where' }), acts = h('div', { class: 'acts' }), play = h('button', { type: 'button', class: 'outlined', onclick: () => player.toggle() }, 'Play');
  const button = (label: string, cls: string, does: () => void, key?: string) => h('button', { type: 'button', class: cls, onclick: does, 'aria-keyshortcuts': key }, label, key ? h('kbd', { 'aria-hidden': 'true' }, key) : null);
  const back = button('Previous', 'plain', () => step(-1), 'P'), on = button('Skip', 'plain', () => step(1), 'N');
  const choose = [button('The mother’s', 'solid', () => { void decide('mother'); }, 'M'), button('The baby’s', 'solid', () => { void decide('baby'); }, 'B'), button('Neither', 'outlined', () => { void decide('neither'); }, 'X'), button('I can’t tell', 'outlined', () => { void decide('unclear'); }, 'U')];
  function refresh(): void {
    const v = plot.view, k = now ? list.indexOf(now) : -1, d = now ? decided.get(now.from) : undefined, open = left(); on.hidden = !!d && !again && open.length > 0; on.firstChild!.textContent = d ? 'Next' : 'Skip'; play.textContent = player.playing ? 'Pause' : 'Play';
    whole.show(v.from, plot.end, v.at, open.length === 0 && list.length > 0);
    back.disabled = !list.some((m) => m.from < (now?.from ?? v.at)); on.disabled = !list.some((m) => m.from > (now?.from ?? v.at));
    because.textContent = '';
    if (!now) {
      const b = blocks.find((x) => v.at >= x.from && v.at < x.to) ?? blocks.at(-1)!;
      where.textContent = `${clock(b.from)} to ${clock(b.to)}: ${STATES[b.state]}`; what.textContent = `${why(b)}${list.length ? '' : ' In this birth there is no moment to look at again.'}`;
      swap(open.length ? [button(`Go on, ${open.length} left`, 'solid', () => go(open.find((m) => m.from > v.at) ?? open[0]))] : []); return;
    }
    where.textContent = `Moment ${k + 1} of ${list.length}, ${long(now.to - now.from)} from ${clock(now.from)}`;
    if (!d || again) { const reason = session.reason(now.at); what.textContent = 'Whose heartbeat was on the screen?'; because.textContent = `Software: ${said(session.at(now.at)).replace(/[^?]$/, '$&.')}${reason ? ` ${reason}` : ''}`; swap(choose); return; }
    what.textContent = `You decided: ${WORDS[d.decision]}. ${verdict(checks.get(now)!)}`;
    swap([open.length ? button(`Next, ${open.length} left`, 'solid', () => go(open.find((m) => m.from > now!.from) ?? open[0]), 'Enter') : h('a', { class: 'solid', href: '#sheet', onclick: (e: Event) => { e.preventDefault(); record.scrollIntoView({ behavior: 'smooth' }); } }, 'See the finished record'), button('Change', 'plain', () => { again = true; refresh(); })]);
  }
  /** Changes the buttons only when they are different ones, and keeps the keyboard where it was. */
  function swap(next: HTMLElement[]): void { if (next.length === acts.childElementCount && next.every((e, k) => e.textContent === acts.children[k].textContent)) return; const had = acts.contains(document.activeElement); acts.replaceChildren(...next); if (had) next[0]?.focus({ preventScroll: true }); }

  const rows = h('tbody'), record = h('section', { class: 'part sheet', id: 'sheet' }), sum = h('p'), unlisted = h('div');
  const judged = (): Judged[] => joined(list.map((m) => { const d = decided.get(m.from); return { moment: m, decision: d?.decision, changed: d?.changed, check: d ? checks.get(m)! : null }; }), session.numbers);
  function sheet(): void {
    const cell = (t: string, name: string, cls = 'number') => h('td', { class: cls, 'data-name': name }, t), jump = (s: number, does: () => void) => h('button', { type: 'button', class: 'plain', onclick: () => { does(); plot.root.scrollIntoView({ block: 'center' }); } }, clock(s));
    rows.replaceChildren(...judged().map(({ moment: m, decision, changed, check: c }) => { const quick = c ?? checks.get(list.find((x) => x.from === m.from)!)!; return h('tr', {},
      h('th', { scope: 'row' }, jump(m.from, () => go(list.find((x) => x.from === m.from)!))), cell(long(m.to - m.from), 'Length'), cell(String(quick.screen || '–'), 'Screen'), cell(quick.mother ? String(quick.mother) : 'silent', 'Mother'),
      cell(!quick.read ? 'no electrode' : c ? String(c.baby) : 'after you decide', 'Baby', `number ${c?.read ? 'blue' : 'quiet'}`), cell(c?.read ? `${c.wrong} of ${c.read} s` : '', 'Screen wrong'), cell(decision ? `${WORDS[decision]}${changed ? ', changed' : ''}` : '', 'You decided', '')); }));
    const done = list.filter((m) => decided.has(m.from)), seen = done.map((m) => truthOf(checks.get(m)!)), off = seen.filter((t) => t === 'wrong').length, can = seen.filter((t) => t !== 'none').length;
    sum.textContent = done.length ? `You decided ${done.length} of ${many(list.length, 'moment')}. The electrode could check ${can} of them. In ${off} the screen was not showing the baby.` : 'Each row is one moment. The numbers are its middle values.';
    // Only after the last decision: what the electrode shows and the list did not. A finished record must not look more complete than it is.
    const more = electrode && done.length === list.length ? session.missed(list) : null; unlisted.replaceChildren();
    if (more) unlisted.append(h('h3', {}, more.length ? 'Wrong for 15 seconds or more, and not on the list' : 'Nothing is missing from the list'), h('p', {}, more.length ? 'The electrode shows the screen on another heart here too. The software did not list these.' : 'Wherever the electrode gave a number, it shows no other mix-up of 15 seconds or more.'), h('ul', { class: 'jumps' }, ...more.map((g) => h('li', {}, jump(g.from, () => look(Math.floor((g.from + g.to) / 2))), ` ${long(g.to - g.from)}`))));
  }
  const save = () => { const url = URL.createObjectURL(new Blob([toCsv(name, judged())], { type: 'text/csv' })); h('a', { href: url, download: `${name.replace(/\W+/g, '-').toLowerCase()}-review.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); };
  record.append(h('h2', {}, 'The record of this birth'), sum,
    h('table', {}, h('caption', { class: 'unseen' }, 'Moments and decisions'), h('thead', {}, h('tr', {}, ...['From', 'Length', 'Screen', 'Mother', 'Baby', 'Screen wrong', 'You decided'].map((t, k) => h('th', { scope: 'col', class: k && k < 6 ? 'number' : null }, t)))), rows), unlisted,
    h('label', { class: 'remark' }, 'Remarks for the printed record', h('textarea', { rows: 2 })),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'outlined', onclick: () => print() }, 'Print'), h('button', { type: 'button', class: 'outlined', onclick: save }, 'Save as a table')));

  const more = unsure ? h('label', { class: 'check' }, h('input', { type: 'checkbox' }), `Also list ${many(unsure, 'moment')} without the mother’s pulse. Such flags are right one time in three, the others two times in three.`) : null;
  more?.querySelector('input')!.addEventListener('change', (e) => { list = (e.target as HTMLInputElement).checked ? all : all.filter((m) => m.sure); if (now && !list.includes(now)) now = null; sheet(); refresh(); });
  const other = h('select', { 'aria-label': 'Recording' }, ...(own ? opened.map((o) => h('option', { value: o.id, selected: o.id === id }, o.name)) : store.library.clips.map((c, k) => h('option', { value: c.id, selected: c.id === id }, `Birth ${k + 1}`)))); other.addEventListener('change', () => { location.hash = `#review?birth=${other.value}`; });

  root.replaceChildren(h('div', { class: 'review' },
    h('header', { class: 'part head' }, h('h1', {}, h('label', {}, h('span', { class: 'unseen' }, name), other)), h('p', { class: 'length' }, `${minutes} min in blocks of five`), tally(blocks), electrode ? h('p', { class: 'electrode' }, h('i'), 'electrode on') : null, h('a', { href: '#review', class: 'plain' }, own ? 'All your recordings' : 'All births')),
    h('div', { class: 'strip' }, whole.root), plot.root,
    h('div', { class: 'dock' }, h('div', { class: 'talk' }, where, what, because), acts, h('div', { class: 'walk' }, back, on, play)), more ? h('div', { class: 'part slim' }, more) : null, list.length ? record : null,
    h('section', { class: 'part' }, h('h2', {}, 'What the marks mean'), meanings(blocks), h('p', { class: 'quiet' }, 'In the row of the software, a tall black mark means likely not the baby, a low grey one that it can’t tell. The bracket is the time it waits before it answers.'), h('p', { class: 'paper' }, 'Written with Whose Heartbeat?, a research demo on recorded births. Not for patient care.'))));
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).matches('select,textarea,input:not([type=range])')) return;
    const does = { m: () => { void decide('mother'); }, b: () => { void decide('baby'); }, x: () => { void decide('neither'); }, u: () => { void decide('unclear'); }, n: () => step(1), p: () => step(-1) }[e.key.toLowerCase()];
    if (does) { e.preventDefault(); does(); } else if (e.key === 'Enter' && !(e.target as HTMLElement).matches('button,a,summary')) (acts.firstElementChild as HTMLElement | null)?.click();
  }, { signal });
  // Start where the electrode can answer, so that the first decision gets a reply.
  sheet(); const at = Number(asked.get('at')), first = list.find((m) => !decided.has(m.from) && checks.get(m)!.read >= 5) ?? list[0]; if (at > 0) look(at); else if (first) go(first); else show(75, true);
}
