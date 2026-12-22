import { HOLD_SECONDS, HZ, lastNumber, unplugMother, type Recording } from '../core/recording';
import { evidence } from '../core/evidence';
import type { MixupNet } from '../core/net';
import { suspects, toCsv } from '../core/moments';
import { readAlong, type Reading } from '../core/run';
import { message, SLOW, type Message, type Policy } from '../core/verdict';
import { h } from './dom';
import { Heartbeat } from './sound';
import { Strip } from './strip';

const WINDOW = 300;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface ReplayOptions { name: string; start?: number; hasElectrode: boolean; /** Called once when the whole recording has been read. */ onread?: (readings: Reading[]) => void }

/** Plays a recording as the bedside monitor would show it, with the model reading along. */
export function replay(root: HTMLElement, original: Recording, net: MixupNet, policy: Policy, signal: AbortSignal, options: ReplayOptions): void {
  // The answer needs 15 s of context plus the time it takes to notice that a value is frozen, counted from the end of the second it is about.
  const delay = net.manifest.delay + HOLD_SECONDS, readings: Reading[] = [];
  /** Stretches in which the visitor took the mother's sensor off. The last one is open while it is off. */
  let off: [number, number][] = [], recording = original, complete = false, job = new AbortController();
  let now = Math.min(options.start ?? WINDOW / 2, original.seconds - 1), playing = false, speed = 10, before = 0, electrode = false;
  const sound = new Heartbeat(); sound.muted = true;
  signal.addEventListener('abort', () => { sound.stop(); job.abort(); });

  const rate = h('div', { class: 'rate' });
  const says = h('div', { class: 'says' }), aloud = h('p', { class: 'aloud', role: 'status' });
  const canvas = h('canvas', { role: 'img', 'aria-label': 'Paper strip of the last five minutes: screen heart rate, mother’s pulse and contractions.' });
  const time = h('span', { class: 'time' });
  const scrub = h('input', { type: 'range', min: 0, max: original.seconds - 1, step: 1, 'aria-label': 'Position in the recording' });
  const play = h('button', { type: 'button', onclick: () => toggle(!playing) }, 'Play');
  const plug = h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: () => {
    const open = off.at(-1), at = Math.floor(now); let from = at;
    if (open && open[1] === Infinity) { from = Math.min(at, open[0]); off = at > open[0] ? [...off.slice(0, -1), [open[0], at]] : off.slice(0, -1); }
    else off = [...off, [at, Infinity]];
    const unplugged = off.at(-1)?.[1] === Infinity;
    recording = off.reduce((r, [a, b]) => unplugMother(r, a, Math.min(b, r.seconds)), original);
    plug.setAttribute('aria-pressed', String(unplugged)); plug.textContent = unplugged ? 'Plug her sensor back in' : 'Unplug the mother’s sensor';
    // What was said up to this moment stays as it was said.
    void read(Math.max(0, from - delay - 1));
  } }, 'Unplug the mother’s sensor');
  const truth = h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: () => { electrode = !electrode; truth.setAttribute('aria-pressed', String(electrode)); paint(); } }, 'Show the electrode on the baby');
  const mute = h('button', { type: 'button', class: 'quiet', 'aria-pressed': 'false', onclick: () => { sound.muted = !sound.muted; mute.setAttribute('aria-pressed', String(!sound.muted)); if (!sound.muted && playing) sound.start(); } }, 'Heartbeat sound');
  const pace = h('select', { 'aria-label': 'Speed', onchange: (e: Event) => { speed = Number((e.target as HTMLSelectElement).value); } },
    ...[1, 5, 10, 30].map((s) => { const o = h('option', { value: s }, s === 1 ? 'Real time' : `${s} times faster`); o.selected = s === speed; return o; }));
  scrub.addEventListener('input', () => { now = Number(scrub.value); paint(); });

  const review = h('section', { class: 'review', 'aria-label': 'Moments to look at again' });
  root.replaceChildren(
    h('div', { class: 'live' }, h('div', {}, rate, h('span', { class: 'unit' }, 'on the screen')), says), aloud,
    h('div', { class: 'sheet' }, canvas),
    h('p', { class: 'legend' }, h('i', { class: 'flagged' }), 'likely not the baby', h('i', { class: 'doubted' }), 'can’t tell', h('i', { class: 'judged' }), `the second the answer is about, ${delay} seconds ago`),
    h('div', {}, scrub, h('div', { class: 'row' }, play, pace, plug, options.hasElectrode && truth, mute, time)),
    review,
    h('details', {}, h('summary', {}, 'What staff can do when in doubt'),
      h('ul', {}, ...['Clip a pulse oximeter on the mother and compare the two numbers.', 'Look at the baby’s heart with ultrasound at the bed.', 'Listen with a Pinard stethoscope while feeling the mother’s pulse.', 'Attach an electrode to the baby’s head, together with the mother’s sensor.', 'If doubt remains, call an obstetrician or senior midwife at once.'].map((t) => h('li', {}, t))),
      h('p', {}, 'From ', h('a', { href: 'https://www.nice.org.uk/guidance/ng229/chapter/Recommendations', rel: 'noreferrer' }, 'NICE guideline NG229'), ', sections 1.4.6 to 1.4.8.')));
  const strip = new Strip(canvas);
  sound.rate = () => screenRate(); sound.pitch = 1.25;

  const screenRate = (at = now): number => lastNumber(original.belt, at, 3);

  /** Reads the recording from second `from` on, in short slices. Earlier readings are kept. */
  async function read(from: number): Promise<void> {
    from = Math.min(from, readings.length); // nothing before it may be left unread
    job.abort(); job = new AbortController(); complete = false; readings.length = from; list(); paint();
    const step = () => { if (waiting) paint(); };
    if (!(await readAlong(net, policy, recording, readings, job.signal, { from, step }))) return;
    complete = true; paint(); list(); options.onread?.(readings);
  }

  /** What the box says at this moment. The answer is about `t`, not about the number on the screen now. */
  function answer(t: number, bpm: number): Message & { look: string } {
    if (t < 0) return { title: 'Listening', detail: `The first answer comes after ${delay} seconds.`, look: '' };
    const r = readings[t];
    if (!r) return { title: 'Reading', detail: 'The model is reading the recording.', look: '' };
    const then = screenRate(t + 1);
    if (!bpm) {
      // The belt is silent now, but the answer about the seconds before still counts.
      const none = message('no-signal', 0, 0, policy), before = r.verdict === 'not-the-baby' && then ? ` ${delay} seconds ago: ${message(r.verdict, then, r.motherAge, policy).title}` : '';
      return { title: none.title, detail: none.detail + (before && !/[.?]$/.test(before) ? `${before}.` : before), look: '' };
    }
    if (r.verdict === 'no-signal' || !then) return { title: 'No answer yet', detail: `${delay} seconds ago the belt gave no number.`, look: '' };
    // If the number is slow now or was slow then, the slow-rate rule applies.
    const slowest = Math.min(bpm, then), m = message(r.verdict, slowest, r.motherAge, policy);
    const moved = Math.abs(then - bpm) >= 10 ? ` ${delay} seconds ago the screen showed ${then}.` : '';
    const why = r.verdict === 'no-mixup-found' ? null : evidence(recording, t);
    return { title: m.title, detail: `${m.detail}${moved}${why ? ` ${why}` : ''}`, look: slowest < SLOW ? 'slow' : r.verdict };
  }

  let last = '', spoken = '', spokenAt = 0, waiting = false;
  function paint(): void {
    const from = Math.max(0, Math.min(now - WINDOW * 0.94, original.seconds - WINDOW)), t = Math.floor(now) - delay - 1, bpm = screenRate(), a = answer(t, bpm);
    waiting = t >= 0 && !readings[t];
    rate.textContent = bpm ? String(bpm) : '– –';
    const key = `${a.look}|${a.title}|${a.detail}`;
    if (key !== last) { last = key; says.className = `says ${a.look}`; says.replaceChildren(h('strong', {}, a.title), h('span', {}, a.detail)); }
    // Read aloud only when the headline changes, and not more often than a listener can follow.
    if (a.title !== spoken && (!playing || performance.now() - spokenAt > 5000)) { spoken = a.title; spokenAt = performance.now(); aloud.textContent = a.title; }
    scrub.value = String(Math.floor(now)); scrub.setAttribute('aria-valuetext', clock(now)); time.textContent = `${clock(now)} of ${clock(original.seconds)}`;
    strip.draw({ recording, from, to: from + WINDOW, now, showMother: true, showBaby: electrode, verdicts: readings.slice(0, Math.max(0, t + 1)).map((x) => x?.verdict ?? null), judged: t, labels: true });
  }
  /** What a review team would work through after the birth. */
  function list(): void {
    if (!complete) { review.replaceChildren(h('h2', {}, 'Reading the whole recording')); return; }
    const screenAt = (s: number) => { let sum = 0, n = 0; for (let i = s * HZ; i < s * HZ + HZ; i++) if (original.belt[i] > 0) { sum += original.belt[i]; n++; } return n ? sum / n : 0; };
    const found = suspects(readings, screenAt, delay), longest = [...found].sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 8).sort((a, b) => a.from - b.from);
    const save = h('a', { class: 'save', download: `${options.name}-moments.csv`, href: `data:text/csv;charset=utf-8,${encodeURIComponent(toCsv(options.name, found))}` }, 'Save the full list');
    review.replaceChildren(h('h2', {}, found.length ? `${found.length} ${found.length === 1 ? 'moment' : 'moments'} to look at again` : 'No moment of 15 seconds or more was flagged'),
      h('p', {}, found.length ? `For reviewing a birth afterwards. ${found.length > 8 ? 'These are the eight longest.' : ''}` : 'This does not say the baby was well.'),
      h('div', { class: 'row' }, ...longest.map((m) => h('button', { type: 'button', class: 'quiet', onclick: () => { now = Math.min(original.seconds - 1, m.at + delay + 1); paint(); canvas.scrollIntoView({ block: 'center' }); } }, `${clock(m.from)}, screen ${m.screen}`)), found.length > 0 && save));
  }
  function toggle(on: boolean): void {
    if (on && now >= original.seconds - 1) now = 0;
    playing = on; play.textContent = on ? 'Pause' : 'Play'; before = 0;
    if (on) { if (!sound.muted) sound.start(); requestAnimationFrame(tick); } else sound.stop();
  }
  function tick(t: number): void {
    if (signal.aborted || !playing) return;
    if (before) now = Math.min(original.seconds - 1, now + (Math.min(200, t - before) / 1000) * speed);
    before = t; paint();
    if (now >= original.seconds - 1) toggle(false); else requestAnimationFrame(tick);
  }
  void read(0);
}
