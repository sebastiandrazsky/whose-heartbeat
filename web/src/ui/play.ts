import { coincidence } from '../core/alarm';
import { evidence } from '../core/evidence';
import { HZ } from '../core/recording';
import { checkAll, summarise } from '../core/run';
import type { Moment, Store } from '../core/store';
import { message } from '../core/verdict';
import { h, run } from './dom';
import { Heartbeat } from './sound';
import { Strip } from './strip';

type Answer = 'baby' | 'other' | 'unsure';
const SPAN = 100;

function median(series: Float32Array, from: number, to: number): number {
  const v = Array.from(series.subarray(Math.floor(from * HZ), Math.floor(to * HZ))).filter((x) => x > 0).sort((a, b) => a - b);
  return v.length ? Math.round(v[v.length >> 1]) : 0;
}

export function playView(root: HTMLElement, store: Store, signal: AbortSignal): void {
  const sound = new Heartbeat(); signal.addEventListener('abort', () => sound.stop());
  const tour = store.library.tour, score = { you: 0, alarm: 0, model: 0, n: 0 };
  let index = 0, random = false;

  const next = (): Moment => random ? store.library.pool[Math.floor(Math.random() * store.library.pool.length)] : tour[index];
  void round(next());

  async function round(m: Moment): Promise<void> {
    const recording = await store.recording(m.clip);
    if (signal.aborted) return;
    const net = store.net(store.clip(m.clip).model), readings = checkAll(net, store.library.policy, recording);
    const alarm = coincidence(recording), now = Math.min(recording.seconds, m.to + 15), from = Math.max(0, now - SPAN);
    const shown = median(recording.belt, m.from, m.to);
    const rate = h('span', { class: 'rate' }, String(shown));
    const canvas = h('canvas', { role: 'img', 'aria-label': `Paper strip from a birth monitor. The screen shows about ${shown} beats a minute.` });
    const answers = h('div', { class: 'row', role: 'group', 'aria-label': 'Your answer' });
    const after = h('div', { 'aria-live': 'polite' });
    const first = !random && index === 0;
    root.replaceChildren(
      h('section', { class: 'ask' },
        h('div', { class: 'words' },
          h('h1', {}, first ? `This birth monitor says the baby’s heart beats ${shown} times a minute. Is it really the baby?` : 'Is the screen showing the baby’s heart?'),
          first && h('p', {}, 'A normal baby is between 110 and 160. This is a real hospital recording.'),
          answers),
        h('p', { class: 'monitor' }, rate, h('span', { class: 'unit' }, 'beats a minute on the screen'))),
      h('section', { class: 'sheet', 'aria-label': 'Paper strip' }, canvas, after));
    const strip = new Strip(canvas), view = { recording, from, to: now, now, labels: true };
    sound.pitch = 1.25; sound.rate = () => shown;
    let answered = false;
    for (const [value, text] of [['baby', 'Yes, the baby'], ['other', 'No, not the baby'], ['unsure', 'Can’t tell']] as const) {
      answers.append(h('button', { type: 'button', onclick: () => { if (!answered) { answered = true; void reveal(value); } } }, text));
    }
    await run(1600, (p) => strip.draw({ ...view, now: from + (now - from) * p }), signal);

    async function reveal(answer: Answer): Promise<void> {
      answers.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const truth = median(recording.electrode, m.from, m.to);
      sound.rate = () => truth; sound.pitch = 1; sound.start();
      await run(1500, (p) => strip.draw({ ...view, showBaby: true, babyProgress: p }), signal);
      if (signal.aborted) return;
      const hers = median(recording.mother, m.from, m.to + 12);
      strip.draw({ ...view, showBaby: true, showMother: true });
      const model = summarise(readings, m.from, m.to);
      let hits = 0; for (let s = m.from; s < m.to; s++) hits += alarm[s];
      const rang = hits * 2 >= m.to - m.from;
      const why = model === 'no-mixup-found' ? null : evidence(recording, m.to - 1);
      score.n++;
      if ((answer === 'other') === m.wrong && answer !== 'unsure') score.you++;
      if (rang === m.wrong) score.alarm++;
      if ((model === 'not-the-baby') === m.wrong && model !== 'cannot-tell') score.model++;
      const mark = (ok: boolean, unsure = false) => (unsure ? 'Did not commit.' : ok ? 'Right.' : 'Wrong.');
      after.replaceChildren(
        h('div', { class: 'after' },
          h('div', {}, h('p', { class: 'who' }, 'The electrode on the baby’s head'),
            h('strong', {}, m.wrong ? `Not the baby. The baby’s heart was at ${truth}.` : `It was the baby, at ${truth}.`),
            h('p', {}, `You: ${mark((answer === 'other') === m.wrong, answer === 'unsure')}`), h('p', {}, hers ? `The mother’s pulse was ${hers}.` : 'The mother’s sensor gave no number.')),
          h('div', {}, h('p', { class: 'who' }, 'The alarm in today’s monitors'),
            h('strong', {}, rang ? 'Rang' : 'Stayed silent'), h('p', {}, mark(rang === m.wrong))),
          h('div', {}, h('p', { class: 'who' }, 'This model'),
            h('strong', {}, h('span', { class: `state ${model}` }, message(model, shown, 0, store.library.policy).title)),
            h('p', {}, mark((model === 'not-the-baby') === m.wrong, model === 'cannot-tell'), why && ` ${why}`))));
      const end = !random && index === tour.length - 1;
      const bar = h('div', { class: 'next' });
      if (end || random) bar.append(h('p', {}, `After ${score.n}: you ${score.you} right, today’s alarm ${score.alarm}, this model ${score.model}.`));
      const go = h('button', { type: 'button', onclick: () => { if (end) random = true; else index++; void round(next()); } }, end ? 'Keep playing with random moments' : random ? 'Another random moment' : 'Next recording');
      bar.append(go, h('button', { type: 'button', class: 'quiet', 'aria-pressed': String(sound.muted), onclick: (e: Event) => { sound.muted = !sound.muted; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(sound.muted)); } }, 'Mute heartbeat'));
      if (!random && !end) bar.append(h('p', {}, `${index + 1} of ${tour.length}`));
      after.append(bar);
      go.focus({ preventScroll: true });
    }
  }
}
