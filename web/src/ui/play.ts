import { coincidence } from '../core/alarm';
import { evidence } from '../core/evidence';
import { HOLD_SECONDS, lastNumber } from '../core/recording';
import { readAlong, summarise, type Reading } from '../core/run';
import type { Moment, Store } from '../core/store';
import { claim, message, SLOW } from '../core/verdict';
import { calm, h, run } from './dom';
import { Heartbeat } from './sound';
import { Strip } from './strip';

type Answer = 'baby' | 'other' | 'unsure';
const SPAN = 100;
const ANSWERS = [['baby', 'Yes, the baby'], ['other', 'No, not the baby'], ['unsure', 'Can’t tell']] as const;

export async function playView(root: HTMLElement, store: Store, signal: AbortSignal): Promise<void> {
  const sound = new Heartbeat(); signal.addEventListener('abort', () => sound.stop());
  const tour = store.library.tour;
  /** How often each one doubted the number, on screens that were wrong and on screens that were right. */
  const doubted = { wrong: { n: 0, you: 0, alarm: 0, model: 0 }, right: { n: 0, you: 0, alarm: 0, model: 0 } };
  let index = 0, random = false, started = false, deck: Moment[] = [];
  const mute = h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: () => { sound.muted = !sound.muted; mute.setAttribute('aria-pressed', String(sound.muted)); } }, 'Mute heartbeat');

  const score = () => h('table', { class: 'score' }, h('caption', {}, 'Who doubted the number?'),
    h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, 'Screen was wrong'), h('th', { scope: 'col' }, 'Screen was right'))),
    h('tbody', {}, ...([['You', 'you'], ['Simulated alarm', 'alarm'], ['This model', 'model']] as const).map(([name, k]) => h('tr', {}, h('th', { scope: 'row' }, name),
      ...(['wrong', 'right'] as const).map((kind) => h('td', {}, `${doubted[kind][k]} of ${doubted[kind].n}`))))));
  /** Random moments come from a shuffled deck, without those of the tour, so that none returns before all were shown. */
  const draw = (): Moment => {
    if (!deck.length) {
      const seen = (m: Moment) => tour.some((t) => t.clip === m.clip && t.from < m.to && m.from < t.to);
      deck = store.library.pool.filter((m) => !seen(m));
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    }
    return deck.pop()!;
  };
  const next = (): Moment => random ? draw() : tour[index];
  await round(next());

  async function round(m: Moment): Promise<void> {
    const recording = await store.recording(m.clip);
    if (signal.aborted) return;
    // The strip ends where the question ends, so what you see is what is asked.
    const now = m.to, from = Math.max(0, now - SPAN), shown = lastNumber(recording.belt, now, 3);
    const canvas = h('canvas', { role: 'img', 'aria-label': `Paper strip from a birth monitor. At the end the screen shows ${shown} beats a minute.` });
    const answers = h('div', { class: 'row', role: 'group', 'aria-label': 'Your answer' });
    const after = h('div', { 'aria-live': 'polite' }), sheet = h('section', { class: 'sheet', 'aria-label': 'Paper strip' }, canvas, after);
    const first = !random && index === 0, place = random ? 'Random moment.' : `${index + 1} of ${tour.length}.`;
    const title = h('h1', { tabindex: -1 }, first ? `This birth monitor says the baby’s heart beats ${shown} times a minute. Is it really the baby?` : 'Is the screen showing the baby’s heart right now?');
    root.replaceChildren(
      h('section', { class: 'ask' },
        h('div', { class: 'words' }, title,
          h('p', {}, first ? 'This is a real hospital recording. The belt listens through the mother’s skin, and sometimes it picks up her pulse instead. A baby’s heart usually beats 110 to 160 times a minute.' : `${place} The mother’s pulse stays hidden until you answer.`),
          h('div', { class: 'row' }, answers, mute)),
        h('p', { class: 'monitor' }, h('span', { class: 'rate' }, String(shown)), h('span', { class: 'unit' }, 'beats a minute on the screen'))),
      sheet);
    if (started) { scrollTo(0, 0); title.focus({ preventScroll: true }); } started = true;
    const strip = new Strip(canvas), view = { recording, from, to: now, now, labels: true };
    sound.pitch = 1.25; sound.rate = () => shown;
    let answered = false;
    for (const [value, text] of ANSWERS) {
      const b = h('button', { type: 'button', onclick: () => { if (!answered) { answered = true; b.setAttribute('aria-pressed', 'true'); void reveal(value, text); } } }, text);
      answers.append(b);
    }
    // The model starts reading while the visitor thinks.
    const net = store.net(store.clip(m.clip).model), readings: Reading[] = [], done = readAlong(net, store.library.policy, recording, readings, signal, { from: m.from, until: m.to });
    await run(1600, (p) => strip.draw({ ...view, now: from + (now - from) * p }), signal);

    /** Brings the strip and what is written under it into view, as much of it as fits. */
    function bring(): void {
      const fits = sheet.getBoundingClientRect().height <= innerHeight;
      sheet.scrollIntoView({ block: fits ? 'nearest' : 'start', behavior: calm() ? 'auto' : 'smooth' });
    }
    async function reveal(answer: Answer, words: string): Promise<void> {
      answers.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const truth = lastNumber(recording.electrode, now, 6), hers = lastNumber(recording.mother, now, 10);
      sound.rate = () => truth; sound.pitch = 1; sound.start(); bring();
      await run(1500, (p) => strip.draw({ ...view, showBaby: true, babyProgress: p }), signal);
      if (!(await done) || signal.aborted) return;
      strip.draw({ ...view, showBaby: true, showMother: true });
      const length = m.to - m.from, alarm = coincidence(recording), model = summarise(readings, m.from, m.to), says = claim(model, shown);
      let rang = 0; for (let s = m.from; s < m.to; s++) rang += alarm[s];
      // Speaking up counts when it lasts for at least half of the seconds asked about, for the alarm and for the model.
      const loud = rang * 2 >= length, why = model === 'no-mixup-found' ? null : evidence(recording, m.to - 1), is: Answer = m.wrong ? 'other' : 'baby';
      const seen = m.wrong ? doubted.wrong : doubted.right;
      seen.n++; if (answer !== 'baby') seen.you++; if (loud) seen.alarm++; if (says !== 'baby') seen.model++;
      const mark = (a: Answer, unsure: string) => (a === 'unsure' ? unsure : a === is ? 'Right.' : 'Wrong.');
      after.replaceChildren(
        h('div', { class: 'after' },
          h('div', {}, h('p', { class: 'who' }, 'The electrode on the baby’s head'),
            h('strong', {}, m.wrong ? `Not the baby. The baby’s heart was at ${truth}.` : `It was the baby, at ${truth}.`),
            h('p', {}, `You said “${words}”. ${mark(answer, m.wrong ? 'Good to doubt it.' : 'It was right.')}`), h('p', {}, hers ? `The mother’s pulse was ${hers}.` : 'The mother’s sensor gave no number.')),
          h('div', {}, h('p', { class: 'who' }, 'Simulated monitor alarm'),
            h('strong', {}, loud ? 'Rang' : rang ? 'Mostly silent' : hers ? 'Stayed silent' : 'Could not ring'),
            h('p', {}, loud === m.wrong ? 'Right.' : 'Wrong.', rang > 0 && rang < length && ` It rang for ${rang} of ${length} seconds.`, !rang && !hers && ' It needs the mother’s sensor.')),
          h('div', {}, h('p', { class: 'who' }, `This model, ${net.manifest.delay + HOLD_SECONDS} seconds later`),
            h('strong', {}, h('span', { class: `state ${shown < SLOW ? 'slow' : model}` }, message(model, shown, 0, store.library.policy).title)),
            h('p', {}, mark(says, 'Asked for a check.'), why && ` ${why}`))));
      const end = !random && index === tour.length - 1, bar = h('div', { class: 'next' });
      if (end || random) after.append(score());
      let coming: Moment | null = null; // chosen once, so that a second try loads the same recording
      const failed = h('p', { class: 'error', role: 'alert' });
      const go = h('button', { type: 'button', onclick: () => {
        if (!coming) { if (end) random = true; else index++; coming = next(); }
        go.disabled = true; failed.remove();
        void round(coming).catch((e: unknown) => {
          if (signal.aborted) return;
          failed.textContent = e instanceof Error ? e.message : 'This recording could not be loaded.'; after.append(failed); go.disabled = false; go.focus();
        });
      } }, end ? 'Show more moments, picked at random' : random ? 'Another random moment' : 'Next recording');
      bar.append(go);
      if (end) bar.append(h('p', {}, `These ${tour.length} were picked by hand, before the alarm or the model was run on them. Later the first one was cut two seconds shorter.`));
      else if (!random) bar.append(h('p', {}, `${index + 1} of ${tour.length}`));
      after.append(bar);
      go.focus({ preventScroll: true }); bring();
    }
  }
}
