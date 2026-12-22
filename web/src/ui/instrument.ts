import type { Instant, Session } from '../core/session';
import { h } from './dom';
import { clock, linePath, pieces, stack, stretches, timeMarks, x, y, type Frame } from './plot';

const NS = 'http://www.w3.org/2000/svg';
type Attr = Record<string, string | number>;
const put = (e: Element, a: Attr) => { for (const k in a) e.setAttribute(k, String(a[k])); };
const svg = <K extends keyof SVGElementTagNameMap>(tag: K, a: Attr = {}, parent?: Element): SVGElementTagNameMap[K] => { const e = document.createElementNS(NS, tag); put(e, a); parent?.append(e); return e; };
const text = (e: Element, t: string) => { if (e.textContent !== t) e.textContent = t; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const move = (e: HTMLElement, left: number, top: number) => { e.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`; };

/** The stretch around a second. Every chart in the app shows the same 150 seconds, so shapes can be compared. */
export const BEFORE = 60, AFTER = 90;
export const RIGHT = 10; // beats: closer than this, the screen and the electrode tell the same story

export interface View {
  from: number; /** The second all numbers and words refer to. */ at: number; /** The lines are drawn up to here. */ pen: number;
  /** Show the alarm, the software and the mother's pulse. */ truth: boolean; /** Show the baby's electrode with them. */ electrode: boolean;
  /** `sentence`: the words stand beside the cursor. `column`: they stand at the right edge while time moves. */ words: 'sentence' | 'column';
  /** While time runs, the software is shown as far as it could have answered by now. */ live: boolean;
  /** Progress of the electrode's line and of the falling words during the reveal, 0 to 1. */ line: number; fall: number;
}

/** The number on the screen is drawn hollow while the software does not believe it. */
const doubts = (i: Instant) => i.headline.includes('not the baby');
/** What the software says about a second, as a sentence. */
export function said(i: Instant): string { return i.headline === 'Reading' ? 'still reading' : i.headline[0].toLowerCase() + i.headline.slice(1); }

/**
 * One plot for the whole app. The screen is a thin black line, the baby's electrode a wide blue one behind it, the mother's pulse a dotted one.
 * Together the first two read as one line. When the monitor follows the wrong heart, they come apart.
 */
export class Instrument {
  readonly root: HTMLElement; readonly slider: HTMLInputElement;
  view: View = { from: 0, at: 0, pen: 0, truth: false, electrode: true, words: 'column', live: false, line: 1, fall: 1 };
  private frame!: Frame; private box = { left: 0, top: 0, rows: 0, axis: 0, width: 0, height: 0, narrow: false, column: 0, plot: 0 };
  private readonly art = svg('svg', { class: 'art', 'aria-hidden': 'true' });
  private readonly back = svg('g', {}, this.art); private readonly tracks = svg('g', {}, this.art);
  private readonly babyLine = svg('path', { class: 'baby' }, this.art); private readonly motherLine = svg('path', { class: 'mother' }, this.art); private readonly screenLine = svg('path', { class: 'screen' }, this.art);
  private readonly front = svg('g', {}, this.art);
  private readonly cursor = svg('line', { class: 'cursor' }, this.front); private readonly gapBar = svg('line', { class: 'gap' }, this.front); private readonly wait = svg('path', { class: 'wait' }, this.front);
  private readonly leads = { screen: svg('path', { class: 'lead' }, this.front), mother: svg('path', { class: 'lead' }, this.front), baby: svg('path', { class: 'lead' }, this.front) };
  private readonly dots = { mother: svg('circle', { class: 'dot mother' }, this.front), baby: svg('circle', { class: 'dot baby' }, this.front), screen: svg('circle', { class: 'dot screen' }, this.front) };
  private readonly time = h('p', { class: 'now' }); private readonly band = h('p', { class: 'usual' });
  private readonly marks = h('div', { class: 'marks' });
  // the sentence
  private readonly s = { n: h('b', { class: 'n' }), claim: h('span', { class: 'phrase' }, 'is the baby’s heart'), comma: h('span', { class: 'phrase' }, ','), says: h('span', { class: 'phrase' }, 'says the monitor.'), b: h('b', { class: 'n blue' }), mother: h('span', { class: 'aside' }), gap: h('span', { class: 'aside' }) };
  // the column
  private readonly c = { screen: h('p', { class: 'reading' }, h('b'), h('span', {}, 'says the monitor')), mother: h('p', { class: 'reading small' }, h('b'), h('span', {}, 'the mother’s pulse')), baby: h('p', { class: 'reading blue' }, h('b'), h('span', {}, 'the baby’s heart')) };
  private readonly rows = { alarm: h('p', { class: 'track' }, h('strong', {}, 'Simulated alarm'), ' ', h('span')), software: h('p', { class: 'track' }, h('strong', {}, 'Software'), ' ', h('span'), h('em')) };
  /** The end of the baby's line, hidden under the screen's. Pull it out, or press it. */
  readonly grip = h('button', { type: 'button', class: 'grip', 'aria-label': 'Pull out the baby’s line' }, h('span', {}, 'Pull')); onpull: ((progress: number, done: boolean) => void) | null = null;
  private readonly live = h('p', { class: 'unseen', role: 'status' }); private speak = 0; private worded = 0; private drawnFor = '';
  private readonly sentence = h('div', { class: 'sentence', 'aria-hidden': 'true' }, ...Object.values(this.s)); private readonly column = h('div', { class: 'column', 'aria-hidden': 'true' }, ...Object.values(this.c));
  private readonly watch: ResizeObserver;

  constructor(readonly session: Session, seek: (second: number) => void, signal: AbortSignal) {
    this.slider = h('input', { type: 'range', class: 'time', step: 1, 'aria-label': 'Time in the recording' });
    this.root = h('div', { class: 'instrument' }, this.art, this.marks, this.band, this.sentence, this.column, this.rows.alarm, this.rows.software, this.time, this.slider, this.grip, this.live);
    this.slider.addEventListener('input', () => seek(Number(this.slider.value)));
    let held = -1;
    const at = (e: PointerEvent) => seek(clamp(Math.floor(this.view.from + ((e.clientX - this.art.getBoundingClientRect().left - this.box.left) / this.box.plot) * (BEFORE + AFTER)), this.view.from, this.end - 1));
    this.art.addEventListener('pointerdown', (e) => { if (held >= 0 || e.button || !this.view.truth) return; const px = e.offsetX - this.box.left; if (px < -10 || px > this.box.plot + 10) return; held = e.pointerId; this.art.setPointerCapture(held); at(e); });
    this.art.addEventListener('pointermove', (e) => { if (e.pointerId === held) at(e); });
    for (const n of ['pointerup', 'pointercancel'] as const) this.art.addEventListener(n, (e) => { if (e.pointerId === held) held = -1; });
    let from = 0, way = 1, pulling = -1, p = 0;
    this.grip.addEventListener('pointerdown', (e) => { if (e.button) return; const i = this.session.at(this.view.at), d = this.Y(i.baby) - this.Y(i.screen); pulling = e.pointerId; from = e.clientY; way = Math.abs(d) > 60 ? d : 140; p = 0; this.grip.setPointerCapture(pulling); });
    this.grip.addEventListener('pointermove', (e) => { if (e.pointerId !== pulling) return; p = clamp((e.clientY - from) / way, 0, 1); if (p > 0.02) this.onpull?.(p, false); });
    for (const n of ['pointerup', 'pointercancel'] as const) this.grip.addEventListener(n, (e) => { if (e.pointerId !== pulling) return; pulling = -1; if (p > 0.02) this.onpull?.(p, true); });
    this.watch = new ResizeObserver(() => { this.drawnFor = ''; this.draw(); }); this.watch.observe(this.root); signal.addEventListener('abort', () => this.watch.disconnect());
  }

  /** Called after every change of size, with the place beside the cursor where a question can stand. */
  onlayout: ((left: number, top: number) => void) | null = null;
  get end(): number { return Math.min(this.session.recording.seconds, this.view.from + BEFORE + AFTER); }
  /** Centres the stretch on a second, or as near as the recording allows. */
  static around(second: number): number { return Math.max(0, second - BEFORE); }
  set(v: Partial<View>): void { Object.assign(this.view, v); this.draw(); }
  redraw(): void { this.drawnFor = ''; this.draw(); }

  private layout(): void {
    const width = this.root.clientWidth, height = this.root.clientHeight, narrow = width < 760, edge = narrow ? 16 : clamp(width * 0.033, 28, 48);
    const left = narrow ? 44 : Math.max(edge + 40, 88), column = narrow ? 92 : clamp(width * 0.23, 210, 330), plot = width - left - column - edge, top = narrow ? 24 : 26, foot = narrow ? 26 : 28, gap = narrow ? 58 : 30;
    const axis = height - foot, rows = axis - 2 * gap - (narrow ? 0 : 8), r = this.session.recording; let high = 172;
    for (const line of [r.belt, r.electrode]) for (let i = this.view.from * 4; i < Math.min(line.length, this.end * 4); i++) if (line[i] > high - 4) high = 240;
    this.box = { left, top, rows, axis, width, height, narrow, column, plot };
    this.frame = { from: this.view.from, to: this.view.from + BEFORE + AFTER, low: 36, high, width: plot, height: rows - top - (narrow ? 8 : 14) };
    put(this.art, { viewBox: `0 0 ${width} ${height}` }); this.root.classList.toggle('narrow', narrow);
  }
  private X = (s: number) => this.box.left + x(this.frame, s);
  private Y = (rate: number) => this.box.top + y(this.frame, rate);
  /** Middle of a track. */
  private rowY = (n: 0 | 1) => this.box.rows + (this.box.narrow ? 12 : 16) + n * (this.box.narrow ? 58 : 30);

  /** The parts that change only with the window: scale, usual range, time marks. */
  private ground(): void {
    const { left, plot, axis } = this.box, y160 = this.Y(160), y110 = this.Y(110), y60 = this.Y(60);
    this.back.replaceChildren(); this.marks.replaceChildren();
    svg('rect', { class: 'band', x: left, y: y160, width: this.box.width - left, height: y110 - y160 }, this.back); svg('line', { class: 'rule', x1: left, x2: left + plot, y1: y60, y2: y60 }, this.back);
    for (const v of this.frame.high > 200 ? [210, 160, 110, 60] : [160, 110, 60]) { const e = h('span', { class: 'rate' }, String(v)); e.style.left = `${left - 10}px`; e.style.top = `${this.Y(v)}px`; this.marks.append(e); }
    text(this.band, `Usual for a baby${this.box.narrow ? '' : ', 110 to 160'}`);
    // The label stands left, or right where a line would run through it.
    const wide = this.band.offsetWidth, r = this.session.recording, per = plot / (BEFORE + AFTER), crossed = (px: number) => { const a = Math.floor(this.frame.from + px / per) * 4, z = Math.ceil(this.frame.from + (px + wide) / per) * 4; return [r.belt, r.electrode, r.mother].some((l) => l.subarray(a, z).some((v) => v > 157 && v < 178)); };
    this.band.style.left = `${left + (crossed(0) && !crossed(plot - wide) ? plot - wide : 0)}px`; this.band.style.top = `${y160 - (this.box.narrow ? 21 : 23)}px`;
    for (const t of timeMarks(this.frame, this.box.narrow ? 84 : 110)) { const e = h('span', { class: 'mark', 'data-at': t }, clock(t)); e.style.left = `${this.X(t)}px`; e.style.top = `${axis + 6}px`; this.marks.append(e); svg('line', { class: 'rule', x1: this.X(t), x2: this.X(t), y1: axis, y2: axis + 5 }, this.back); }
    this.slider.style.left = `${left - 12}px`; this.slider.style.width = `${plot * ((this.end - this.view.from) / (BEFORE + AFTER)) + 24}px`; this.slider.style.top = `${axis - 15}px`;
    this.slider.min = String(this.view.from); this.slider.max = String(this.end - 1);
  }

  draw(): void {
    if (!this.root.clientWidth) return;
    const v = this.view, key = `${v.from} ${this.root.clientWidth} ${this.root.clientHeight}`;
    if (key !== this.drawnFor) { this.drawnFor = key; this.layout(); this.ground(); this.onlayout?.(this.X(v.at + 0.75), this.Y(104)); }
    const { left, plot, axis, top, narrow } = this.box, r = this.session.recording, f = this.frame, i = this.session.at(v.at), cx = this.X(v.at + 0.75), pen = Math.min(v.pen, this.end), judged = v.live ? this.session.judged(v.at) : v.pen;
    const lineEnd = v.truth ? v.from + (pen - v.from) * v.line : v.from;
    put(this.screenLine, { d: linePath(r.belt, f, v.from, pen) }); put(this.babyLine, { d: v.truth && v.electrode ? linePath(r.electrode, f, v.from, lineEnd) : '' }); put(this.motherLine, { d: v.truth && v.fall >= 1 ? linePath(r.mother, f, v.from, pen) : '' });
    for (const g of [this.screenLine, this.babyLine, this.motherLine]) g.setAttribute('transform', `translate(${left} ${top})`);

    // cursor, dots and the distance between the two hearts
    const settled = v.truth && v.fall >= 1, checked = settled && v.electrode && v.line >= 1, apart = checked && i.screen > 0 && i.baby > 0 ? Math.abs(Math.round(i.screen) - Math.round(i.baby)) : 0;
    put(this.cursor, { x1: cx, x2: cx, y1: top, y2: axis }); put(this.gapBar, { x1: cx, x2: cx, y1: this.Y(i.screen || 100), y2: this.Y(i.baby || 100), visibility: apart > RIGHT ? 'visible' : 'hidden' });
    for (const [k, on] of [['screen', true], ['mother', settled], ['baby', checked]] as const) put(this.dots[k], { cx, cy: this.Y(i[k] || 100), r: k === 'baby' ? (narrow ? 7 : 9) : k === 'screen' ? (narrow ? 4.5 : 6) : 4.5, visibility: on && i[k] > 0 ? 'visible' : 'hidden' });

    const loose = v.words === 'sentence' && !settled && this.onpull, down = Math.abs(i.screen - i.baby) > RIGHT ? v.fall : Math.min(v.fall, 0.12); this.grip.hidden = !loose; if (loose) { const yy = this.Y(i.screen) + down * (this.Y(i.baby) - this.Y(i.screen) || 1); move(this.grip, cx, yy); this.grip.classList.toggle('moved', v.fall > 0); if (v.fall > 0) put(this.gapBar, { y1: this.Y(i.screen), y2: yy, visibility: 'visible' }); }

    // the alarm and the software, each on the second it is about
    this.tracks.replaceChildren(); this.root.classList.toggle('settled', settled);
    if (settled) {
      const drawn = this.session.drawn(), y0 = this.rowY(0), y1 = this.rowY(1);
      for (const yy of [y0, y1]) svg('line', { class: 'rule', x1: left, x2: left + plot, y1: yy + 7, y2: yy + 7 }, this.tracks);
      const block = (a: number, z: number, yy: number, tall: number, cls: string) => svg('rect', { class: cls, x: this.X(a), y: yy + 7 - tall, width: Math.max(1.5, this.X(z) - this.X(a)), height: tall }, this.tracks);
      for (const [a, z] of stretches(v.from, pen, (s) => this.session.alarm[s] === 1)) block(a, z, y0, 14, 'full');
      const until = Math.min(this.end, Math.floor(judged) + (v.live ? 1 : 0), drawn.length);
      for (const [a, z] of stretches(v.from, until, (s) => drawn[s] === 'unclear')) block(a, z, y1, 5, 'half');
      for (const [a, z] of stretches(v.from, until, (s) => drawn[s] === 'likely')) block(a, z, y1, 14, 'full');
      const late = v.at + this.session.late + 1, to = Math.min(left + plot, this.X(v.live ? judged + 1 : late));
      put(this.wait, { d: v.live ? (judged > v.from ? `M${to} ${y1 - 13}V${y1 + 11}M${to} ${y1 + 11}H${cx}` : '') : `M${cx} ${y1 + 11}H${to}${to < left + plot ? 'v-7' : ''}` });
    } else put(this.wait, { d: '' });

    this.stamp(cx); this.sentence.hidden = v.words !== 'sentence'; this.column.hidden = v.words !== 'column';
    if (v.words === 'sentence') { this.place(i, cx); for (const l of Object.values(this.leads)) put(l, { d: '' }); } else this.stand(i, cx, settled, checked);
    if (settled) this.trackWords(i, cx, judged);
    this.slider.value = String(v.at); this.slider.disabled = !v.truth;
    if (!v.live) { this.slider.setAttribute('aria-valuetext', this.spoken(i)); clearTimeout(this.speak); if (settled) this.speak = window.setTimeout(() => text(this.live, this.spoken(i)), 700); }
  }

  /** The time under the cursor. Marks it would cover step aside. */
  private stamp(cx: number): void {
    text(this.time, clock(this.view.at)); const half = this.box.narrow ? 26 : 32, px = clamp(cx, half, this.box.width - half); move(this.time, px, this.box.axis + 6);
    for (const m of this.marks.querySelectorAll<HTMLElement>('.mark')) m.classList.toggle('aside', Math.abs(this.X(Number(m.dataset.at)) - px) < (this.box.narrow ? 70 : 84));
  }

  /** "136 is the baby's heart, says the monitor." The electrode takes the middle of the sentence down to its own number. */
  private place(i: Instant, cx: number): void {
    const { width, narrow } = this.box, s = this.s, v = this.view, agree = Math.abs(i.screen - i.baby) <= RIGHT, room = width - cx - (narrow ? 26 : 60);
    text(s.claim, `is the baby’s heart${v.fall >= 1 && !agree ? '.' : ''}`); text(s.n, String(Math.round(i.screen))); text(s.b, String(Math.round(i.baby)));
    const fall = Math.abs(this.Y(i.baby) - this.Y(i.screen)), most = agree ? 176 : (fall - 12) / 0.7, size = narrow ? Math.min(clamp(this.box.height * 0.17, 52, 74), Math.max(44, most)) : Math.min(this.frame.height * 0.36, 176, room / 5.45, most), phrase = narrow ? Math.min(23, room / 9.6) : size * 0.39;
    this.sentence.style.setProperty('--n', `${size}px`); this.sentence.style.setProperty('--p', `${phrase}px`);
    const px = cx + (narrow ? 20 : 24), nw = s.n.offsetWidth, tall = size * 0.7, y0 = this.Y(i.screen), base = y0 + tall / 2, line = phrase * 1.12, bx = px + s.b.offsetWidth;
    const p = agree ? 0 : v.fall, y1 = agree ? base + line * 1.6 : this.Y(i.baby) + tall / 2, ease = p * p * (3 - 2 * p);
    // Text sits on its baseline: a line-height of 1 puts it about 0.8 em below the top of its box.
    const sit = (e: HTMLElement, x0: number, baseline: number, em: number) => move(e, x0, baseline - em * 0.83);
    sit(s.n, px, base, size); sit(s.b, px, y1, size);
    if (narrow) { sit(s.claim, px, base + line * 1.05 + ease * (y1 - base), phrase); sit(s.comma, px + s.claim.offsetWidth, base + line * 1.05, phrase); sit(s.says, px, base + line * (2.05 - (agree ? 0 : ease)), phrase); }
    else { const x0 = px + nw + size * 0.14, x1 = bx + size * 0.14; sit(s.claim, x0 + ease * (x1 - x0), base - line + ease * (y1 - base + line), phrase); sit(s.comma, x0 + s.claim.offsetWidth, base - line, phrase); sit(s.says, x0, base, phrase); }
    s.claim.classList.toggle('blue', !agree && v.fall > 0.15); s.comma.style.opacity = String(1 - Math.min(1, p * 6)); s.b.style.opacity = agree || v.fall < 1 ? '0' : '1';
    s.n.classList.toggle('hollow', v.truth && v.fall >= 1 && doubts(i));
    const done = v.truth && v.fall >= 1, small = narrow ? 16 : 22, under = base + (narrow ? line * (agree ? 2.05 : 1.05) : 0) + small * (narrow ? 1.45 : 2.25), mid = (under + y1 - tall) / 2 + small * (narrow ? 0.45 : 0.75);
    s.mother.style.opacity = s.gap.style.opacity = done ? '1' : '0';
    text(s.gap, agree ? `The electrode agrees: ${Math.round(i.baby)}.` : `${Math.abs(Math.round(i.screen) - Math.round(i.baby))} beats apart`); s.gap.classList.toggle('blue', agree); text(s.mother, i.mother > 0 ? `${Math.round(i.mother)} is the mother’s${narrow ? '' : ' pulse'}.` : narrow ? 'Mother: no pulse.' : 'The mother’s sensor is silent.');
    // Between the two numbers if there is room, else under the second one.
    const fits = y1 - tall - under > small * 1.9, low = y1 + (narrow ? line * 1.05 : 0) + small * 1.75;
    sit(s.mother, px, agree ? under + small * 1.3 : fits ? under : low + small * 1.35, small); sit(s.gap, px, agree ? under : fits ? Math.max(mid, under + small * 1.3) : low, small);
  }

  /** Numbers at the right edge, each at the height of its line. */
  private stand(i: Instant, cx: number, settled: boolean, checked: boolean): void {
    const { left, plot, top, narrow, rows } = this.box, v = this.view, now = performance.now(), calmly = v.live && now - this.worded < 250; if (!calmly) this.worded = now;
    const x0 = left + plot + (narrow ? 10 : 22), keys = (['screen', 'mother', 'baby'] as const).filter((k) => k === 'screen' || (k === 'mother' ? settled : checked)), half = { screen: narrow ? 30 : 46, mother: narrow ? 20 : 18, baby: narrow ? 30 : 46 };
    this.c.mother.hidden = !settled; this.c.baby.hidden = !checked;
    const want = keys.map((k) => this.Y(clamp(i[k] || (k === 'baby' ? 80 : k === 'mother' ? 105 : 135), this.frame.low, this.frame.high)));
    const order = keys.map((k, n) => ({ k, n })).sort((a, b) => want[a.n] - want[b.n] || a.n - b.n), y0: number[] = [], placed = stack(order.map((o) => want[o.n]), order.map((o) => half[o.k]), top - 10, rows - 2);
    order.forEach((o, n) => { y0[o.n] = placed[n]; });
    keys.forEach((k, n) => {
      const e = this.c[k], value = i[k]; if (!calmly) { text(e.firstElementChild!, value > 0 ? String(Math.round(value)) : k === 'screen' ? '–' : ''); text(e.lastElementChild!, value > 0 ? { screen: narrow ? 'monitor' : 'says the monitor', mother: narrow ? 'mother' : 'the mother’s pulse', baby: narrow ? 'the baby' : 'the baby’s heart' }[k] : { screen: narrow ? 'monitor' : 'the monitor is blank', mother: narrow ? 'mother: silent' : 'mother’s sensor silent', baby: narrow ? 'baby: none' : 'the electrode gives no reading' }[k]); e.classList.toggle('none', !(value > 0)); if (k === 'screen') e.firstElementChild!.classList.toggle('hollow', settled && doubts(v.live ? this.session.at(Math.max(0, this.session.judged(v.at))) : i)); }
      move(e, x0, y0[n] - half[k]); put(this.leads[k], { d: value > 0 ? `M${cx} ${this.Y(value)}H${left + plot}L${x0 - 4} ${y0[n] - (k === 'mother' ? 0 : narrow ? 8 : 12)}` : '' });
    });
    for (const k of ['screen', 'mother', 'baby'] as const) if (!keys.includes(k)) put(this.leads[k], { d: '' });
  }

  private trackWords(i: Instant, cx: number, judged: number): void {
    const { left, plot, narrow } = this.box, v = this.view, beside = v.words === 'sentence' && !narrow; if (v.live && performance.now() - this.worded > 0 && performance.now() - this.worded < 250 && this.rows.software.children[1].textContent) return;
    const about = v.live ? this.session.at(Math.max(0, judged)) : i;
    const [answer, note] = this.rows.software.querySelectorAll<HTMLElement>('span,em'); text(this.rows.alarm.lastElementChild!, i.alarm ? 'ringing' : 'silent');
    text(answer, v.live ? (judged > v.from ? said(about) : 'listening') : said(i)); text(note, beside ? `, ${this.session.late} seconds later and without the electrode` : v.live ? ` about ${clock(Math.max(v.from, judged))}` : '');
    this.rows.alarm.classList.toggle('on', i.alarm); this.rows.software.classList.toggle('on', doubts(about));
    const x0 = beside ? cx + 24 : narrow ? 16 : left + plot + 22, x1 = beside ? Math.min(this.X(v.at + this.session.late + 1) + 12, left + plot) : x0;
    move(this.rows.alarm, x0, this.rowY(0) - (narrow ? -12 : 10)); move(this.rows.software, x1, this.rowY(1) - (narrow ? -12 : 10));
  }

  /** The same second in words, for a screen reader. */
  spoken(i = this.session.at(this.view.at)): string {
    const n = (v: number, none: string) => (v > 0 ? String(Math.round(v)) : none);
    return `${clock(i.second)}. Monitor ${n(i.screen, 'blank')}.${this.view.truth ? `${this.view.electrode ? ` Baby’s electrode ${n(i.baby, 'no reading')}.` : ''} Mother’s pulse ${n(i.mother, 'silent')}. Simulated alarm ${i.alarm ? 'ringing' : 'silent'}. Software: ${said(i)}, answered ${this.session.late} seconds later.` : ''}`;
  }
  /** True when the electrode gave numbers somewhere in this stretch. */
  get checked(): boolean { return pieces(this.session.recording.electrode, this.view.from, this.end).length > 0; }
}
