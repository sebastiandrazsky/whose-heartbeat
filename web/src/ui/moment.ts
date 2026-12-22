import { Session, type Instant } from '../core/session';
import type { Case, Store } from '../core/store';
import { calm, h, run } from './dom';
import { Instrument, RIGHT } from './instrument';
import { Player } from './player';
import { clock } from './plot';
import { tally, boxes } from './record';
import { HOLD_SECONDS, lastNumber } from '../core/recording';

type Guess = 'baby' | 'other' | null;
const OPENING = 'During a birth, a belt on the mother’s skin listens for the baby’s heart.';

/** One recorded moment: a number, a question, and the baby's own electrode as the answer. */
export async function momentView(root: HTMLElement, store: Store, signal: AbortSignal, asked: URLSearchParams): Promise<void> {
  const { cases, clips } = store.library, index = Math.max(0, Math.min(cases.length - 1, Number(asked.get('case') ?? 1) - 1 || 0)), c = cases[index], clip = store.clip(c.clip);
  const recording = await store.recording(c.clip); if (signal.aborted) return;
  const session = new Session(recording, store.delay, store.library.policy);
  const answers = store.readings(c.clip, true).then((r) => { if (!signal.aborted) { session.learn(r); plot.redraw(); after(); } }); answers.catch((e: Error) => { trouble.textContent = e.message; });

  const caption = h('p', { class: 'caption', role: 'status' }, index ? `${c.name.replace(/^./, (x) => x.toUpperCase())}. Birth ${clips.indexOf(clip) + 1}, at ${clock(c.at)}.` : OPENING), trouble = h('p', { class: 'problems', role: 'alert' });
  const plot = new Instrument(session, (s) => player.seek(s), signal), v0 = Instrument.around(c.at);
  plot.view = { from: v0, at: c.at, pen: c.at + 1, truth: false, electrode: true, words: 'sentence', live: false, line: 0, fall: 0 };
  const player = new Player(plot, { change: () => bar(), end: () => false }, signal);

  // The question stands where the answer will land.
  const ask = h('div', { class: 'ask' }, h('h1', {}, 'Whose heartbeat is on that screen?'), h('div', { class: 'acts' },
    h('button', { type: 'button', class: 'solid', onclick: () => { void reveal('baby'); } }, 'The baby’s'), h('button', { type: 'button', class: 'solid', onclick: () => { void reveal('other'); } }, 'Someone else’s'), h('button', { type: 'button', class: 'plain', onclick: () => { void reveal(null); } }, 'Just show me')));
  const stage = h('div', { class: 'stage' }, plot.root, ask), controls = h('div', { class: 'bar' }), rest = h('div', { class: 'rest', hidden: true });
  plot.onlayout = (left, top) => { stage.style.setProperty('--ask-x', `${left + 24}px`); stage.style.setProperty('--ask-y', `${top}px`); };

  let shown = 0;
  plot.onpull = (p, done) => {
    if (!done) { ask.classList.add('away'); plot.set({ truth: true, line: Math.min(1, p * 1.6), fall: p * 0.999 }); }
    else if (p > 0.3) void reveal(null, p); else { ask.classList.remove('away'); plot.set({ truth: false, line: 0, fall: 0 }); }
  };
  plot.grip.addEventListener('click', (e) => { if (e.detail === 0) void reveal(null); });
  /** `from` is how far the visitor has already pulled the line out. */
  async function reveal(guess: Guess, from = 0): Promise<void> {
    player.pause(); ask.hidden = true; const i = session.at(c.at), agree = Math.abs(i.screen - i.baby) <= RIGHT, job = ++shown;
    caption.textContent = guess === null ? 'The same seconds, recorded by an electrode on the baby’s head.' : agree === (guess === 'baby') ? (agree ? 'You were right. The baby’s own electrode agrees.' : 'You were right. This is the baby’s own electrode.') : agree ? 'This time the screen was right. The baby’s own electrode agrees.' : 'You said the baby’s. So did the screen. This is the baby’s own electrode.';
    plot.set({ from: v0, at: c.at, pen: c.at + 1, truth: true, words: 'sentence', live: false, line: Math.min(1, from * 1.6), fall: agree ? 0 : from }); controls.replaceChildren(); plot.onpull = null;
    // The electrode's line runs along the screen's line first. The words let go when the lines have come apart.
    if (!from) await run(1500, (p) => { if (job === shown) plot.set({ line: 1 - (1 - p) ** 1.8 }); }, signal);
    if (!agree) await run(620 * (1 - from), (p) => { if (job === shown) plot.set({ line: Math.max(plot.view.line, p), fall: from + (1 - from) * p * 0.999 }); }, signal);
    if (signal.aborted || job !== shown) return;
    plot.set({ line: 1, fall: 1 }); rest.hidden = false; bar(); after(); (controls.querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
  }

  const speed = h('select', { 'aria-label': 'Speed' }, ...[1, 4, 10].map((n) => h('option', { value: n, selected: n === 4 }, n === 1 ? 'real time' : `${n} times faster`))); speed.addEventListener('change', () => { player.speed = Number(speed.value); });
  const small = (label: string, does: () => void) => h('button', { type: 'button', class: 'plain', onclick: does }, label);
  const play = h('button', { type: 'button', class: 'solid', onclick: () => player.toggle() });
  const moving = [play, small('Back 1 s', () => player.seek(plot.view.at - 1)), small('On 1 s', () => player.seek(plot.view.at + 1)), h('label', { class: 'speed' }, speed)];
  let told = '', since = 0;
  function bar(): void {
    const v = plot.view; if (!v.truth) return;
    if (v.words === 'sentence') { play.textContent = 'Play what happened next'; controls.replaceChildren(play, h('a', { class: 'outlined', href: `#review?birth=${c.clip}&at=${c.at}` }, 'Review the whole birth')); return; }
    play.textContent = player.playing ? 'Pause' : 'Play'; if (!moving[1].isConnected) { const had = controls.contains(document.activeElement); controls.replaceChildren(...moving, small('See the reveal again', () => { void reveal(null); })); if (had) play.focus({ preventScroll: true }); }
    describe();
  }
  /** One line about the second under the cursor. While time runs, a line stays long enough to be read. */
  function describe(): void {
    const i = session.at(plot.view.at), kind = !i.screen ? 'The monitor shows no number here.' : !i.baby ? 'The electrode gives no reading here.' : Math.abs(i.screen - i.baby) > RIGHT ? 'The lines have come apart. The screen is not showing the baby.' : 'The lines run together. The screen shows the baby.';
    if (kind === told) { since = performance.now(); return; }
    if (player.playing && performance.now() - since < 900 && told) return;
    told = kind; since = performance.now(); caption.textContent = kind;
  }
  const beat = setInterval(() => { if (player.playing) describe(); }, 250); signal.addEventListener('abort', () => clearInterval(beat));

  // What comes after the moment: the whole birth, the other moments, the count.
  const others = h('ul', { class: 'cases' }, ...cases.map((o: Case, n) => { if (n === index) return null; const number = h('b', { class: 'n' }, '–'); void store.recording(o.clip).then((r) => { number.textContent = String(Math.round(lastNumber(r.belt, o.at + 1, HOLD_SECONDS))); }, () => {}); return h('li', {}, h('a', { href: `#moment?case=${n + 1}` }, number, h('span', {}, o.name))); }));
  const birth = h('section', { class: 'part' }), words = h('div'); birth.append(words);
  function after(): void {
    if (rest.hidden || !session.readings.length || words.childElementCount) return;
    const blocks = session.record();
    words.append(h('h2', {}, 'Every five minutes, the two hearts should be told apart.'),
      h('p', {}, `British guidance asks for it while the mother is pushing. In this birth of ${Math.round(clip.seconds / 60)} minutes, the software checked every block of five.`), boxes(blocks, clip.seconds), tally(blocks), h('p', {}, h('a', { class: 'outlined', href: `#review?birth=${c.clip}` }, 'Go through this birth')));
  }
  rest.append(birth,
    h('section', { class: 'part' }, h('h2', {}, 'Four more moments. Same question.'), others),
    h('section', { class: 'part' }, h('h2', {}, 'In 50 births it had never met, the software named 58% of the wrong seconds. The alarm named 31%.'), h('p', {}, 'Both flagged the same 3.3% of the right seconds. The baby’s electrode decided what was right. The software never saw it.'), h('p', {}, h('a', { class: 'outlined', href: '#evidence' }, 'See how it was tested'))));

  root.replaceChildren(h('div', { class: 'moment' }, caption, stage, controls, trouble, rest)); plot.redraw();
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey && plot.view.truth && !(e.target as HTMLElement).matches('input:not([type=range]),select')) void reveal(null); }, { signal });
  if (asked.has('shown')) { void reveal(null); if (calm()) return; }
}
export type { Instant };
