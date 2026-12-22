import { HOLD_SECONDS, lastNumber } from '../core/recording';
import { Session, type Instant } from '../core/session';
import type { Case, Store } from '../core/store';
import { calm, h, run } from './dom';
import { Instrument, RIGHT } from './instrument';
import { Player } from './player';
import { linePath, stretches, type Frame } from './plot';
import { boxes, meanings } from './record';

type Guess = 'baby' | 'mother' | null;
const long = (s: number) => { const m = Math.floor(s / 60); return m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} ${m < 120 ? 'hour' : 'hours'} ${m % 60} minutes`; };

/** The minute before a case as the monitor drew it, with the number it ended on. */
function sketch(belt: Float32Array, at: number): SVGSVGElement {
  const f: Frame = { from: at - 60, to: at + 1, low: 50, high: 200, width: 120, height: 72 }, art = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  art.setAttribute('viewBox', '-2 0 124 72'); art.setAttribute('aria-hidden', 'true'); line.setAttribute('d', linePath(belt, f)); art.append(line); return art;
}

/** Who noticed: the alarm and the software on one second, in words that hold for every case. */
function noticed(s: Session, i: Instant): [string, string, string] {
  const wrong = Math.abs(i.screen - i.baby) > RIGHT, flagged = i.headline.includes('not the baby'), bursts = stretches(i.second - 60, i.second, (t) => s.alarm[t] === 1, 1), rang = bursts.reduce((n, [a, z]) => n + z - a, 0), apart = Math.abs(i.screen - i.mother);
  const software = i.verdict === 'no-mixup-found' ? (wrong ? 'The software missed it.' : 'The software found no mix-up.') : flagged ? (wrong ? 'The software noticed.' : 'The software raised a false flag.') : i.headline.startsWith('Slow') ? 'The software asked for a second look.' : 'The software could not tell.';
  const reason = i.alarm ? '' : i.mother ? ` At this second they were ${apart} apart, so it stayed silent.` : ' At this second her sensor gave no number, so it could not warn.';
  return [`The alarm ${i.alarm ? 'rang' : 'stayed silent'}. ${software}`,
    `Monitors can warn when their number and the mother’s pulse coincide. Our simulated alarm rings when the two are within 5 beats of each other.${reason}${!i.alarm && rang ? ` In the minute before, it had rung for ${rang} ${rang === 1 ? 'second' : 'seconds'} in all.` : ''}`,
    `The software is a small neural network that runs in your browser. It gets the belt, the mother’s pulse and the contractions, never the electrode. ${s.late} seconds after this moment it answered: ${i.headline[0].toLowerCase()}${i.headline.slice(1)}.`];
}

/** One recorded moment: a number, a question, and the baby's own electrode as the answer. */
export async function momentView(root: HTMLElement, store: Store, signal: AbortSignal, asked: URLSearchParams): Promise<void> {
  const { cases } = store.library, index = Math.max(0, Math.min(cases.length - 1, Number(asked.get('case') ?? 1) - 1 || 0)), c = cases[index], clip = store.clip(c.clip);
  const recording = await store.recording(c.clip); if (signal.aborted) return;
  const session = new Session(recording, store.delay, store.library.policy);
  store.readings(c.clip, true).then((r) => { if (!signal.aborted) { session.learn(r); plot.redraw(); after(); } }).catch((e: Error) => { trouble.textContent = e.message; });

  const caption = h('p', { class: 'caption', role: 'status' }, index ? `${c.name.replace(/^./, (x) => x.toUpperCase())}. A real birth, ${long(c.at)} in.` : `A real birth, ${long(c.at)} in. A belt on the mother’s skin listens for the baby’s heart.`), trouble = h('p', { class: 'problems', role: 'alert' });
  const plot = new Instrument(session, (s) => player.seek(s), signal), from = plot.around(c.at);
  plot.view = { from, at: c.at, pen: c.at + 1, truth: false, electrode: true, words: 'sentence', live: false, line: 0, fall: 0 };
  const player = new Player(plot, () => bar(), signal);

  // The question stands where the answer will land.
  const answer = (label: string, guess: Guess, cls = 'solid') => h('button', { type: 'button', class: cls, onclick: () => { void reveal(guess); } }, label);
  const ask = h('div', { class: 'ask' }, h('h1', {}, 'Whose heartbeat is on that screen?'), h('div', { class: 'acts' }, answer('The baby’s', 'baby'), answer('The mother’s', 'mother'), answer('Just show me', null, 'plain')));
  const title = h('h1', { class: 'unseen', hidden: true }, 'The electrode answers'), stage = h('div', { class: 'stage' }, title, plot.root, ask), controls = h('div', { class: 'bar' }), rest = h('div', { class: 'rest', hidden: true });
  plot.onlayout = (left, top) => { stage.style.setProperty('--ask-x', `${left + 24}px`); stage.style.setProperty('--ask-y', `${top}px`); };

  let shown = 0;
  async function reveal(guess: Guess): Promise<void> {
    player.pause(); ask.hidden = true; title.hidden = false; const i = session.at(c.at), agree = Math.abs(i.screen - i.baby) <= RIGHT, job = ++shown, hers = i.mother > 0 && Math.abs(i.screen - i.mother) <= 15;
    const reply = guess === null ? '' : agree === (guess === 'baby') ? 'You were right. ' : agree ? 'This time the screen was right. ' : 'You said the baby’s. So did the monitor. ';
    caption.textContent = reply + (agree ? 'Black is the monitor. Blue is the baby, from an electrode on its head.' : `The belt had ${hers ? 'most likely picked up the mother' : 'lost the baby'}. Blue is the baby, from an electrode on its head.`);
    plot.set({ from: plot.around(c.at), at: c.at, pen: c.at + 1, truth: true, words: 'sentence', live: false, line: 0, fall: 0 }); controls.replaceChildren();
    // The electrode's line runs along the screen's line first. The words let go when the lines have come apart.
    await run(1500, (p) => { if (job === shown) plot.set({ line: 1 - (1 - p) ** 1.8 }); }, signal);
    if (!agree) await run(620, (p) => { if (job === shown) plot.set({ fall: p * 0.999 }); }, signal);
    if (signal.aborted || job !== shown) return;
    plot.set({ line: 1, fall: 1 }); rest.hidden = false; bar(); after(); (controls.querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  const speed = h('select', { 'aria-label': 'Speed' }, ...[1, 4, 10].map((n) => h('option', { value: n, selected: n === 4 }, n === 1 ? 'real time' : `${n} times faster`))); speed.addEventListener('change', () => { player.speed = Number(speed.value); });
  const small = (label: string, does: () => void) => h('button', { type: 'button', class: 'plain', onclick: does }, label);
  const play = h('button', { type: 'button', class: 'solid', onclick: () => player.toggle() });
  const moving = [play, small('Back 1 s', () => player.seek(plot.view.at - 1)), small('On 1 s', () => player.seek(plot.view.at + 1)), h('label', { class: 'speed' }, speed), small('See the reveal again', () => { void reveal(null); })];
  function bar(): void {
    const v = plot.view; if (!v.truth) return;
    if (v.words === 'sentence') { play.textContent = 'Play what happened next'; controls.replaceChildren(play, h('a', { class: 'outlined', href: `#review?birth=${c.clip}&at=${c.at}` }, 'Review the whole birth')); return; }
    play.textContent = player.playing ? 'Pause' : 'Play'; if (!moving[1].isConnected) { const had = controls.contains(document.activeElement); controls.replaceChildren(...moving); if (had) play.focus({ preventScroll: true }); }
    caption.textContent = player.playing ? 'Black is the monitor, blue the baby, dotted the mother’s pulse.' : tell(session.at(v.at));
  }
  /** One line about the second under the cursor. */
  function tell(i: Instant): string {
    if (!i.screen) return 'The monitor shows no number here.'; if (!i.baby) return 'The electrode gives no number here.';
    if (Math.abs(i.screen - i.baby) > RIGHT) return `Here the screen is ${Math.abs(i.screen - i.baby)} beats away from the baby.`;
    return i.mother > 0 && Math.abs(i.screen - i.mother) <= RIGHT ? 'All three are close here. The screen could be showing either heart.' : 'Here the screen and the baby agree.';
  }

  // What comes after the moment: who noticed, why it matters, the whole birth, the other moments, the count.
  const part = (title: string, ...body: Node[]) => h('section', { class: 'part split' }, h('h2', {}, title), h('div', {}, ...body)), p = (...t: (Node | string)[]) => h('p', {}, ...t);
  const others = h('ul', { class: 'cases' }, ...cases.map((o: Case, n) => { if (n === index) return null; const number = h('b', { class: 'n' }, '–'), line = h('span', { class: 'sketch' }, number); void store.recording(o.clip).then((r) => { number.textContent = String(Math.round(lastNumber(r.belt, o.at + 1, HOLD_SECONDS))); line.prepend(sketch(r.belt, o.at)); }, () => {}); return h('li', {}, h('a', { href: `#moment?case=${n + 1}` }, line, h('span', { class: 'name-of' }, o.name))); }));
  const who = h('div'), birth = h('div');
  function after(): void {
    if (rest.hidden || !session.readings.length || who.childElementCount) return;
    const [title, alarm, software] = noticed(session, session.at(c.at)), blocks = session.record();
    who.append(part(title, p(alarm), p(software)));
    birth.append(part('While the mother is pushing, the two hearts should be told apart every five minutes.', p(`British guidance asks for that. The software reads the whole recording and checks every five minutes of it. This birth has ${blocks.length} such blocks.`), boxes(blocks, clip.seconds), meanings(blocks), p(h('a', { class: 'outlined', href: `#review?birth=${c.clip}` }, 'Go through this birth'))));
  }
  rest.append(who,
    part('A normal number can hide a baby in trouble.', p('Doctors in Canada went back through 34 closed legal cases of babies harmed at birth. In 13 of them the mother’s pulse on the monitor had delayed the birth, by 44 minutes on average. ', h('a', { href: 'https://doi.org/10.1016/j.jogc.2025.103128', rel: 'noreferrer' }, 'Read the study'), '.')),
    birth,
    part('Four more moments, the same question.', others),
    part('In 50 births it had never met, the software noticed 58% of the time in which the screen was wrong. The alarm noticed 31%.', p('Both raised a false flag in 3.3% of the time in which the screen was right. The baby’s electrode decided what was wrong and what was right.'), p(h('a', { class: 'outlined', href: '#evidence' }, 'See how it was tested'))));

  root.replaceChildren(h('div', { class: 'moment' }, caption, stage, controls, trouble, rest)); plot.redraw();
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey && plot.view.truth && !(e.target as HTMLElement).matches('input:not([type=range]),select')) void reveal(null); }, { signal });
  if (asked.has('shown')) { void reveal(null); if (calm()) return; }
}
