import { LEAST, toCsv, truthOf, type Check, type Decision, type Judged, type Suspect } from '../core/moments';
import { missing, why, type State } from '../core/record';
import { Session } from '../core/session';
import type { Store } from '../core/store';
import { opened } from './archive';
import { h, run } from './dom';
import { Instrument, said } from './instrument';
import { carried, keep, review } from './kept';
import { Player } from './player';
import { clock } from './plot';
import { meanings, STATES, tally, Whole } from './record';

interface Tested { five_minute_record: { model: Record<'look again' | 'told apart' | 'not told apart', { blocks: number; with_a_mixup: number }> } }
/** A stretch of the record: one the software listed, or one the electrode shows to be wrong and the software did not list. */
interface Item extends Suspect { missed?: true }
const WORDS: Record<Decision, string> = { mother: 'the mother’s', baby: 'the baby’s', neither: 'neither', changed: 'it changed', unclear: 'can’t tell' };
const long = (s: number) => (s < 60 ? `${s} ${s === 1 ? 'second' : 'seconds'}` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim());
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : (/(s|ch)$/).test(one) ? 'es' : 's'}`;
const listed = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

/** What the electrode says about a whole stretch, after the decision. It can show that the number was wrong, not whose it was. */
function verdict(c: Check): string {
  const where = (n: number) => `${n === c.read ? `all ${n}` : `${n} of the ${c.read}`} seconds it could check`;
  const twice = c.times === 1 ? '' : c.times === 2 ? ' It was about twice the baby’s number: the belt may have counted one heart twice.' : ' It was about half the baby’s number: the belt may have missed every second beat.';
  switch (truthOf(c)) {
    case 'wrong': return `The electrode says: ${c.wrong >= c.read * 0.8 ? 'not the baby' : 'for part of the time not the baby'}, in ${where(c.wrong)}.${twice}`;
    case 'right': return `The electrode says: the baby, in ${where(c.right)}. This was a false flag.`;
    case 'mixed': return `The electrode does not settle it: of ${c.read} seconds it could check, the screen ${c.right ? `agreed in ${c.right}` : 'never agreed'} and was far off in ${c.wrong}.`;
    default: return c.read ? `The electrode gave a number in only ${long(c.read)}, too little to check it.` : 'The electrode gave no number here, so nothing can confirm it.';
  }
}
const near = (c: Check) => (c.met >= 5 ? ` The screen was within 10 beats of the mother’s pulse in ${c.near} of ${c.met} seconds.` : '');

/** One whole birth: the record in blocks of five minutes, and every doubtful stretch to decide on. The software's reasons and the electrode follow after the decision. */
export async function reviewView(root: HTMLElement, store: Store, signal: AbortSignal, asked: URLSearchParams): Promise<void> {
  const id = asked.get('birth')!, own = opened.find((o) => o.id === id), n = store.library.clips.findIndex((c) => c.id === id);
  if (!own && n < 0) { location.replace('#review'); return; }
  const name = own?.name ?? `Birth ${n + 1}`;
  root.replaceChildren(h('div', { class: 'review' }, h('header', { class: 'part head' }, h('h1', {}, name), h('p', { class: 'state', role: 'status' }, 'Reading the whole birth.'))));
  let session: Session;
  if (own) session = own.session ??= new Session(own.recording, store.delay, store.library.policy, await store.read(own.recording));
  else { const [recording, readings] = await Promise.all([store.recording(id), store.readings(id, true)]); session = new Session(recording, store.delay, store.library.policy, readings); }
  const tested = await store.json<Tested>('experiments').then((t) => t.five_minute_record.model).catch(() => null), held = tested && (Object.fromEntries((['look', 'open', 'clear'] as const).map((s) => { const c = tested[({ look: 'look again', open: 'not told apart', clear: 'told apart' } as const)[s]]; return [s, `Where an electrode could check, ${c.with_a_mixup} of ${c.blocks} such blocks held a mix-up.`]; })) as Record<State, string>);
  if (signal.aborted) return;

  const key = own ? `${own.name} ${own.recording.seconds}` : id, kept = review(key), { decided } = kept, seconds = session.recording.seconds, minutes = Math.round(seconds / 60);
  const blocks = session.record(), all: Item[] = session.moments(), checks = new Map<number, Check>(), check = (m: Item) => { let c = checks.get(m.from * 1e5 + m.to); if (!c) checks.set(m.from * 1e5 + m.to, c = session.check(m)); return c; };
  const on = session.recording.electrode.reduce((n, v) => n + (v > 0 ? 1 : 0), 0) / 4, electrode = on > 0, dark = blocks.filter((b) => b.state === 'open');
  /** The listed moments, and the wrong stretches outside them. */
  const unsure = all.filter((m) => !m.sure).length; let list: Item[] = kept.more ? all : all.filter((m) => m.sure), gaps: Item[] = [], stray = 0, now: Item | null = null, job = 0, again = false;
  function leftOut(): void {
    const o = electrode ? session.outside(list) : { seconds: 0, stretches: [] }; stray = o.seconds;
    gaps = o.stretches.map((g) => { const m: Item = { ...g, at: Math.floor((g.from + g.to) / 2), screen: 0, sure: true, missed: true }; m.at = check(m).at; return m; });
  }
  leftOut(); const left = () => list.filter((m) => !decided.has(m.from)), leftOver = () => gaps.filter((m) => !decided.has(m.from));

  // An answer from the first page counts here too, and nobody is asked the same question twice.
  const from1 = carried.get(id), seen = from1 && list.find((m) => from1.at >= m.from && from1.at < m.to); let handed = false;
  if (from1 && seen && from1.decision && !decided.has(seen.from)) { decided.set(seen.from, { at: from1.at, decision: from1.decision }); keep(key); handed = true; } carried.delete(id);
  const first = list.find((m) => m !== seen && !decided.has(m.from) && check(m).read >= LEAST) ?? list.find((m) => !decided.has(m.from)) ?? list[0];

  const plot = new Instrument(session, (s) => player.seek(s), signal);
  plot.view = { from: 0, at: 0, pen: 0, truth: true, electrode: false, words: 'column', live: false, line: 1, fall: 1, toco: true };
  const player = new Player(plot, () => refresh(), signal);
  const whole = new Whole(session, blocks, (b) => { const m = list.find((x) => x.at >= b.from && x.at < b.to) ?? list.find((x) => x.from < b.to && x.to > b.from); if (m) go(m, Math.max(b.from, Math.min(b.to - 1, m.at))); else look(Math.floor((b.from + b.to) / 2)); }, (s) => look(s), signal);

  /** Shows a second that belongs to no stretch of the record, or the stretch it belongs to. */
  function look(second: number): void { player.pause(); job++; const m = [...list, ...gaps].find((x) => second >= x.from && second < x.to); if (m) return go(m, second); now = null; show(second, true); }
  function peek(k: number): void { const b = dark[k]; now = null; player.pause(); job++; kept.looked.add(b.from); keep(key); show(Math.floor((b.from + b.to) / 2), true); sheet(); }
  function show(wanted: number, answered: boolean, from = plot.around(wanted)): void {
    const second = Math.max(0, Math.min(seconds - 1, wanted));
    plot.set({ from: Math.max(0, Math.min(seconds - plot.span, from)), at: second, electrode: answered, asking: !!now && !answered, covered: left().filter((m) => m !== now).map((m) => [m.from, m.to]), moment: now ? [now.from, now.to] : null, words: 'column', live: false, line: 1, fall: 1 }); plot.set({ pen: plot.end }); plot.redraw(); refresh();
  }
  function go(m: Item, at = decided.get(m.from)?.at ?? check(m).at): void { player.pause(); job++; now = m; again = false; show(at, !!m.missed || decided.has(m.from), Math.min(plot.around(at), Math.max(m.from - 15, at - plot.span * 0.8))); sheet(); }
  const step = (d: number) => { const walk = [...list, ...gaps], k = now ? walk.indexOf(now) : -1, next = now ? walk[k + d] : d > 0 ? list.find((m) => m.from > plot.view.at) : list.filter((m) => m.from < plot.view.at).at(-1); if (next) go(next); };

  async function decide(d: Decision): Promise<void> {
    if (!now || (decided.has(now.from) && !again)) return; const m = now, before = decided.get(m.from), mine = ++job, t = plot.view.at, n = session.numbers(t), here = t >= m.from && t < m.to && n.screen > 0 && (n.baby > 0 || check(m).read < LEAST), at = before?.at ?? (here ? t : check(m).at), first = before && check(m).read >= LEAST ? before.first ?? before.decision : undefined;
    decided.set(m.from, { at, decision: d, ...(first && first !== d ? { first } : {}) }); keep(key); again = false;
    if (before || m.missed) { sheet(); refresh(); focusOn(); return; }
    player.pause(); show(at, true, plot.view.from); plot.set({ line: 0 }); sheet(); focusOn();
    await run(900, (p) => { if (mine === job) plot.set({ line: 1 - (1 - p) ** 2 }); }, signal); if (mine === job && !signal.aborted) { plot.set({ line: 1 }); refresh(); }
  }

  const where = h('p', { class: 'where' }), what = h('p', { class: 'what', role: 'status', tabindex: -1 }), because = h('p', { class: 'where because' }), talk = h('div', { class: 'talk' }, where, what, because), acts = h('div', { class: 'acts' }), play = h('button', { type: 'button', class: 'outlined', onclick: () => player.toggle() }, 'Play');
  /** What each button does now. A button that stays on the page with the same words can still get a new task. */
  const tasks = new WeakMap<Element, () => void>();
  const button = (label: string, cls: string, does: () => void, key?: string) => { const b = h('button', { type: 'button', class: cls, onclick: () => tasks.get(b)!(), 'aria-keyshortcuts': key }, label, key ? h('kbd', { 'aria-hidden': 'true' }, key) : null); tasks.set(b, does); return b; };
  const back = button('Previous', 'plain', () => step(-1), 'P'), skip = button('Skip', 'plain', () => step(1), 'N');
  const choose = ([['baby', 'The baby’s', 'B'], ['mother', 'The mother’s', 'M'], ['neither', 'Neither', 'X'], ['changed', 'It changed', 'C'], ['unclear', 'I can’t tell', 'U']] as const).map(([d, label, key]) => button(label, 'outlined', () => { void decide(d); }, key));
  /** The one way forward: the next open moment, then what the software missed, then the record. */
  function forward(cls = 'solid'): HTMLElement {
    const open = left(), over = leftOver(), after = (some: Item[]) => some.find((m) => m.from > (now?.from ?? plot.view.at)) ?? some[0];
    if (open.length) return button(now ? `Next, ${open.length} left` : `Go on, ${open.length} left`, cls, () => go(after(open)), 'Enter');
    if (over.length) return button(now?.missed ? `Next, ${over.length} left` : `See ${many(over.length, 'stretch')} it missed`, cls, () => go(now?.missed ? after(over) : over[0]), 'Enter');
    return h('a', { class: cls, href: '#sheet', onclick: (e: Event) => { e.preventDefault(); record.scrollIntoView({ behavior: 'smooth' }); } }, 'See the record');
  }
  function refresh(): void {
    const v = plot.view, d = now ? decided.get(now.from) : undefined, open = left(), walk = [...list, ...gaps], k = now ? walk.indexOf(now) : -1; play.textContent = player.playing ? 'Pause' : 'Play';
    whole.show(v.from, plot.end, v.at, open.length === 0 && list.length > 0);
    back.hidden = !now; skip.hidden = !now || (!!d && !again); back.disabled = k <= 0; skip.disabled = k >= walk.length - 1; because.textContent = ''; because.classList.remove('usual'); talk.classList.remove('open');
    if (!now) {
      const b = blocks.find((x) => v.at >= x.from && v.at < x.to) ?? blocks.at(-1)!, k = dark.indexOf(b);
      where.textContent = `${clock(b.from)} to ${clock(b.to)}: ${STATES[b.state]}`; what.textContent = `${why(b)}${list.length ? '' : unsure ? ` Without a number from the mother’s sensor the software is unsure. It has ${many(unsure, 'possible moment')}, see the box below.` : ' In this birth there is no moment to look at again.'}`;
      if (k >= 0) because.textContent = `Block ${k + 1} of ${dark.length} that the software can’t tell.${k === dark.length - 1 && dark.length > 1 ? ' That is the last one.' : ''}`;
      swap(k >= 0 && dark.length > 1 ? [...(k < dark.length - 1 ? [button('Next block', 'solid', () => peek(k + 1), 'Enter')] : []), ...(k > 0 ? [button('Block before', 'outlined', () => peek(k - 1))] : []), forward(k < dark.length - 1 ? 'outlined' : 'solid')] : [forward()]); return;
    }
    const c = check(now), weak = now.missed && all.some((m) => !list.includes(m) && m.from < now!.to && m.to > now!.from); where.textContent = now.missed ? `${weak ? 'Not on the list' : 'Missed by the software'}: the shaded ${long(now.to - now.from)} from ${clock(now.from)}` : `Moment ${k + 1} of ${list.length}: the shaded ${long(now.to - now.from)} from ${clock(now.from)}`;
    if (!d || again) {
      talk.classList.add('open'); what.textContent = now.missed ? 'This was not the baby. Whose heartbeat was it?' : 'Whose heartbeat was on the screen?';
      because.textContent = again ? `${now.missed || c.read < LEAST ? '' : 'You have seen the electrode. '}Your first answer stays in the record.` : now.missed ? `The screen showed ${c.screen}, the electrode ${c.baby}.${near(c)}` : `${handed && now === first ? 'Your answer from the first page is in the record. ' : now === first && k > 0 && !decided.size ? 'This is the first one the electrode can check. ' : ''}Decide first. Then the software gives its reason${c.read >= LEAST ? ' and the electrode answers' : ''}.`;
      because.classList.toggle('usual', !again && !now.missed && !(handed && now === first)); swap(choose); return;
    }
    const reason = near(c) || ` ${session.reason(now.at) ?? (c.met < 5 ? 'The mother’s sensor gave almost no number here.' : 'Nothing simple in the numbers explains it.')}`;
    what.textContent = `You decided: ${WORDS[d.decision]}. ${verdict(c)}`; because.textContent = now.missed ? `${weak ? 'The software flagged part of it, but without a number from the mother’s sensor. Such moments are in the box below.' : 'The software did not list it.'}${near(c)}` : `The software, for the whole stretch: ${said(session.at(now.at)).replace(/[^?]$/, '$&.')}${reason}`;
    swap([forward(), button('Change', 'plain', () => { again = true; refresh(); })]);
  }
  /** Changes the buttons only when they are different ones, and keeps the keyboard where it was. */
  function swap(next: HTMLElement[]): void {
    if (next.length === acts.childElementCount && next.every((e, k) => e.textContent === acts.children[k].textContent && e.className === acts.children[k].className)) { next.forEach((e, k) => { const does = tasks.get(e); if (does) tasks.set(acts.children[k], does); }); return; }
    const had = acts.contains(document.activeElement); acts.replaceChildren(...next); if (had) focusOn();
  }
  /** The keyboard goes to the way forward. While a question is open it goes to the question, so that no key answers it by accident. */
  function focusOn(): void { (talk.classList.contains('open') ? what : (acts.firstElementChild as HTMLElement | null))?.focus({ preventScroll: true }); }

  const rows = h('tbody'), record = h('section', { class: 'part sheet', id: 'sheet' }), sum = h('p', { class: 'sum' }), notes = h('div', { class: 'notes' });
  const jump = (s: number, does: () => void) => h('button', { type: 'button', class: 'plain', onclick: () => { does(); plot.root.scrollIntoView({ block: 'center' }); } }, clock(s));
  /** Clock time of a second, once the reviewer has said when the recording began. */
  const time = (s: number) => { const [hh, mm, ss = 0] = kept.began.split(':').map(Number); if (!kept.began || Number.isNaN(mm)) return ''; const t = (hh * 3600 + mm * 60 + ss + s) % 86400, two = (n: number) => String(Math.floor(n)).padStart(2, '0'); return `${two(t / 3600)}:${two((t / 60) % 60)}:${two(t % 60)}`; };
  const judged = (): Judged[] => [...list, ...gaps].sort((a, b) => a.from - b.from).map((m) => { const d = decided.get(m.from), c = check(m), at = d?.at ?? (now === m && !m.missed ? plot.view.at : c.at), n = session.numbers(at); return { from: m.from, to: m.to, software: !m.missed ? said(session.at(m.at)) : all.some((x) => !list.includes(x) && x.from < m.to && x.to > m.from) ? 'unsure, not listed' : 'missed it', decision: d?.decision, first: d?.first, open: !d && !m.missed, check: { ...c, at, screen: Math.round(n.screen), mother: Math.round(n.mother), baby: Math.round(n.baby) } }; });
  function sheet(): void {
    const cell = (t: string, name: string, cls = 'number') => h('td', { class: cls, 'data-name': name }, t), share = (n: number, of: number) => (of ? `${n} of ${of} s` : 'no number');
    const items = [...list, ...gaps].sort((a, b) => a.from - b.from);
    rows.replaceChildren(...judged().map((j, k) => {
      const m = items[k], c = j.check, clockTime = time(m.from), few = c.read < LEAST && (c.read ? 'too little' : 'no number');
      return h('tr', { 'aria-current': now === m ? 'true' : null }, h('th', { scope: 'row' }, jump(m.from, () => go(m)), h('span', { class: 'quiet' }, ` ${long(m.to - m.from)}${clockTime ? `, ${clockTime}` : ''}`)),
        cell(clock(c.at), 'Second shown'), cell(String(c.screen || 'no number'), 'Screen'), cell(String(c.mother || 'no number'), 'Mother'), cell(few || (j.open ? 'after you decide' : String(c.baby || 'no number')), 'Electrode', `number ${!few && !j.open && c.baby ? 'blue' : 'quiet'}`),
        cell(share(c.near, c.met), 'Like the mother'), cell(few || j.open ? '' : share(c.wrong, c.read), 'Unlike the baby'), cell(j.open ? '' : j.software, 'Software', ''), cell(j.decision ? `${WORDS[j.decision]}${j.first ? `, at first ${WORDS[j.first]}` : ''}` : '', 'You decided', ''));
    }));
    // The whole truth first: what could not be checked is not "right", and what nobody looked at is not "fine".
    const done = list.filter((m) => decided.has(m.from)), over = gaps.filter((m) => decided.has(m.from)), found = done.map((m) => check(m)), kinds = found.map(truthOf), can = kinds.filter((t) => t !== 'none').length, count = (is: (c: Check, t: string) => boolean) => found.filter((c, k) => is(c, kinds[k])).length;
    const through = count((c, t) => t === 'wrong' && c.wrong >= c.read * 0.8), part = count((c, t) => t === 'wrong' && c.wrong < c.read * 0.8), right = count((_, t) => t === 'right'), open = count((_, t) => t === 'mixed');
    const says = listed([through && `not the baby in ${through}`, part && `not the baby for part of the time in ${part}`, right && `the baby in ${right}`, open && `not settled in ${open}`].filter(Boolean) as string[]);
    sum.textContent = `You decided ${done.length} of ${many(list.length, 'moment')} the software listed${gaps.length ? `, and ${over.length} of ${many(gaps.length, 'stretch')} it missed` : ''}.${!done.length ? '' : can ? ` The electrode could check ${can === done.length ? (can === 1 ? 'it' : can === 2 ? 'both' : `all ${can}`) : can} of the listed ones: ${says}.`.replace('could check it of the listed ones', 'could check it') : ' The electrode could check none of the listed ones.'}`;
    const short = stray - gaps.reduce((n, g) => n + check(g).wrong, 0), lacks = (['mother', 'monitor', 'numbers'] as const).map((w) => [w, dark.filter((b) => missing(b) === w).length] as const).filter(([, n]) => n);
    notes.replaceChildren(
      h('p', {}, 'The numbers belong to the second shown. “Like the mother” counts seconds within 10 beats of her pulse, “unlike the baby” seconds in which the screen was more than 20 beats away from the electrode. The electrode can slip or miscount too: where the blue line jumps, look twice.'),
      ...(electrode ? [h('p', {}, stray ? `Outside the listed moments the electrode shows the screen wrong for another ${long(stray)}.${gaps.length ? ` ${short > 0 ? `${long(stray - short)} of it stand in the table, the rest is in pieces of less than 15 seconds` : 'All of it stands in the table'}.` : ' No single stretch reaches 15 seconds.'}` : 'Outside the listed moments the electrode shows no wrong number.')] : []),
      ...(dark.length ? [h('p', {}, `${Math.round(dark.reduce((n, b) => n + b.to - b.from, 0) / 60)} of the ${minutes} minutes can’t be judged from these numbers: ${listed(lacks.map(([w, n]) => `in ${many(n, 'block')} ${{ mother: 'the mother’s sensor gave no number for most of the time', monitor: 'the monitor showed none', numbers: 'the numbers fit neither answer' }[w]}`))}. If a pulse was taken by hand, it should be in the notes of the birth. ${kept.looked.size ? `You looked at ${[...kept.looked].filter((f) => dark.some((b) => b.from === f)).length} of ${many(dark.length, 'block')}. ` : ''}`, h('button', { type: 'button', class: 'plain', onclick: () => { peek(0); plot.root.scrollIntoView({ block: 'center' }); } }, dark.length === 1 ? 'Look at the block' : `Go through the ${dark.length} blocks`))] : []));
  }

  const paper = () => ({ recording: name, caseNumber: kept.caseNumber, reviewer: kept.reviewer, remarks: kept.remarks, clock: time });
  const save = () => { const url = URL.createObjectURL(new Blob([toCsv(paper(), judged())], { type: 'text/csv' })); h('a', { href: url, download: `${name.replace(/\W+/g, '-').toLowerCase()}-review.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); };
  /** On paper the remarks stand as plain text, because a box prints only the lines in view. */
  const written = h('p', { class: 'written' }, kept.remarks);
  const field = <K extends 'input' | 'textarea'>(tag: K, label: string, which: 'caseNumber' | 'reviewer' | 'began' | 'remarks', props: Record<string, unknown>) => { const e = h(tag, { ...props, autocomplete: 'off' }) as HTMLInputElement | HTMLTextAreaElement; e.value = kept[which]; e.addEventListener('input', () => { kept[which] = e.value; keep(key); if (which === 'began') sheet(); if (which === 'remarks') written.textContent = e.value; }); return h('label', { class: tag === 'textarea' ? 'wide' : null }, label, e); };
  record.append(h('h2', {}, 'The record of this birth'), sum,
    h('table', {}, h('caption', { class: 'unseen' }, 'Stretches and decisions'), h('thead', {}, h('tr', {}, ...['Stretch', 'Second shown', 'Screen', 'Mother', 'Electrode', 'Like the mother', 'Unlike the baby', 'Software', 'You decided'].map((t, k) => h('th', { scope: 'col', class: k && k < 7 ? 'number' : null }, t)))), rows), notes,
    h('div', { class: 'remark' }, field('input', 'Case number', 'caseNumber', { type: 'text' }), field('input', 'Reviewed by', 'reviewer', { type: 'text' }), field('input', 'Recording began at', 'began', { type: 'time', step: 1 }), field('textarea', 'Remarks', 'remarks', { rows: 2 }), written),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'outlined', onclick: () => print() }, 'Print'), h('button', { type: 'button', class: 'outlined', onclick: save }, 'Save as a table')), h('p', { class: 'quiet keeps' }, 'The review stays in this tab until you close it. Print it or save the table to keep it.'));

  const more = unsure ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: kept.more }), `Also list ${many(unsure, 'moment')} where the mother’s sensor had given no number for over a minute. Such flags are right one time in three, the others seven times in ten.`) : null;
  more?.querySelector('input')!.addEventListener('change', (e) => { kept.more = (e.target as HTMLInputElement).checked; keep(key); list = kept.more ? all : all.filter((m) => m.sure); leftOut(); const t = now?.from; now = null; const same = [...list, ...gaps].find((m) => m.from === t); if (same) go(same); else look(plot.view.at); sheet(); });
  const other = h('select', { 'aria-label': 'Recording' }, ...(own ? opened.map((o) => h('option', { value: o.id, selected: o.id === id }, o.name)) : store.library.clips.map((c, k) => h('option', { value: c.id, selected: c.id === id }, `Birth ${k + 1}`)))); other.addEventListener('change', () => { location.hash = `#review?birth=${other.value}`; });

  root.replaceChildren(h('div', { class: 'review' },
    h('header', { class: 'part head' }, h('h1', {}, h('label', {}, h('span', { class: 'unseen' }, name), other)), h('p', { class: 'length' }, `${minutes} min in blocks of five`), tally(blocks), electrode ? h('p', { class: 'electrode' }, h('i'), 'electrode on') : null, h('a', { href: '#review', class: 'plain' }, own ? 'All your recordings' : 'All births')),
    h('p', { class: 'intro' }, `The software lists the moments in which it doubts the monitor. You decide whose heartbeat it was. ${electrode ? `The electrode can check ${Math.round(on / 60)} of the ${minutes} minutes.` : 'There was no electrode, so nothing can check the answers.'}`),
    h('div', { class: 'strip' }, whole.root), plot.root,
    h('div', { class: 'dock' }, talk, acts, h('div', { class: 'walk' }, back, skip, play)), more ? h('div', { class: 'part slim' }, more) : null, list.length || gaps.length || dark.length ? record : null,
    h('section', { class: 'part' }, h('h2', {}, 'What the marks mean'), meanings(blocks, held ?? undefined), h('p', { class: 'quiet' }, 'In the row of the software, a tall black mark means likely not the baby, a low grey one that it is not sure. The bracket is the time it waits before it answers. “Neither” is for noise, or for one heart counted twice.'), h('p', { class: 'paper' }, `Written with Whose Heartbeat? on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. A research demo on recorded births, not for patient care.`))));
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).matches('select,textarea,input:not([type=range])')) return;
    const does = { m: () => { void decide('mother'); }, b: () => { void decide('baby'); }, x: () => { void decide('neither'); }, c: () => { void decide('changed'); }, u: () => { void decide('unclear'); }, n: () => step(1), p: () => step(-1) }[e.key.toLowerCase()];
    if (does) { e.preventDefault(); does(); } else if (e.key === 'Enter' && !talk.classList.contains('open') && !(e.target as HTMLElement).matches('button,a,summary')) (acts.firstElementChild as HTMLElement | null)?.click();
  }, { signal });
  // Start where the electrode can answer, so that the first decision gets a reply.
  sheet(); const at = Number(asked.get('at')); if (at > 0) look(at); else if (first) go(first); else show(75, true);
}
