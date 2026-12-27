import type { Instant, Session } from '../core/session';
import { isLow } from '../core/verdict';
import { h } from './dom';
import { clock, linePath, stack, stretches, timeMarks, x, y, type Frame } from './plot';

const NS = 'http://www.w3.org/2000/svg';
type Attr = Record<string, string | number>;
const put = (e: Element, a: Attr) => {
  for (const k in a) e.setAttribute(k, String(a[k]));
};
const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  a: Attr = {},
  parent?: Element,
): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag);
  put(e, a);
  parent?.append(e);
  return e;
};
const text = (e: Element, t: string) => {
  if (e.textContent !== t) e.textContent = t;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const move = (e: HTMLElement, left: number, top: number) => {
  e.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
};

/** The stretch around a second. Every chart shows the same 150 seconds, or half of that on a phone, so shapes can be compared. */
const BEFORE = 60,
  AFTER = 90,
  PHONE = 760;
/** Seconds on both sides of a stretch that has to be seen as a whole. */
const EDGE = 8;
/** Where the letters of Besley stand in a line as high as the type size, and how high its figures are. */
const FOOT = 0.9125,
  FIGURE = 0.76;
export const RIGHT = 10; // beats: closer than this, the screen and the electrode tell the same story

export interface View {
  from: number;
  /** The second all numbers and words refer to. */ at: number;
  /** The lines are drawn up to here. */ pen: number;
  /** Show the alarm, the AI and the mother's pulse. */ truth: boolean;
  /** Show the baby's electrode with them. */ electrode: boolean;
  /** `sentence`: the words stand beside the cursor. `column`: they stand at the right edge while time moves. */ words:
    'sentence' | 'column';
  /** While time runs, the AI is shown as far as it could have answered by now. */ live: boolean;
  /** Progress of the electrode's line and of the falling words during the reveal, 0 to 1. */ line: number;
  fall: number;
  /** While someone searches with the sensor: the line it draws in place of the recorded one, the number that line has reached (0 for none), the height at which the words stand, and whether the line is complete. */ heard?: {
    line: Float32Array;
    number: number;
    level: number;
    full: boolean;
  } | null;
  /** The AI has answered and the electrode has not: the two rows are drawn before the blue line. */ early?: boolean;
  /** Draw the contractions at the foot of the plot. */ toco?: boolean;
  /** The stretch a decision is about, and whether that decision is still open. Until it is made, the AI keeps its answer to itself. */ moment?:
    [number, number] | null;
  asking?: boolean;
  /** Stretches someone still has to decide on. The electrode and the AI stay hidden there. */ covered?: [
    number,
    number,
  ][];
}

/** The number on the screen is drawn hollow when the electrode shows that it is not the baby's. Before the electrode is shown, every number is solid. */
const disproved = (i: Instant) => i.screen > 0 && i.baby > 0 && Math.abs(i.screen - i.baby) > RIGHT;
/** The mother's sensor gave no number just now. For a minute the AI still counts on the last one, so its age is shown. */
const silent = (ago: number | null): string =>
  ago === null ? 'no number from the mother' : `mother’s last number: ${ago} s ago`;
/** What the AI says about a second, as a sentence. */
export function said(i: Instant): string {
  return i.headline === 'Reading' ? 'still reading' : i.headline[0].toLowerCase() + i.headline.slice(1);
}

/** The same where every grey mark has one name: unsure. */
export function hedged(i: Instant): string {
  if (i.headline.startsWith('Low number. Whose')) return 'low number, unsure whose';
  return i.headline.startsWith('Possibly')
    ? `unsure, ${said(i)}`
    : i.verdict === 'cannot-tell'
      ? 'unsure'
      : said(i);
}

/** What the row of the AI says while a moment of its list is still to be decided, the longest form first. */
const LISTED = ['listed this, details after you decide', 'listed it, details later'];

/** The name of a curve and where it stands. */
export interface Label {
  who: 'screen' | 'baby' | 'mother';
  name: string;
  at: number;
  rate: number;
}
/**
 * One plot for the whole app. The screen is a thin black line, the baby's electrode a wide blue one behind it, the mother's pulse a dotted one.
 * Together the first two read as one line. When the monitor follows the wrong heart, they come apart.
 */
export class Instrument {
  readonly root: HTMLElement;
  readonly slider: HTMLInputElement;
  /** Calls every grey mark unsure. */ hedges = false;
  /** What the shaded stretch is called on the chart. */ named = '';
  view: View = {
    from: 0,
    at: 0,
    pen: 0,
    truth: false,
    electrode: true,
    words: 'column',
    live: false,
    line: 1,
    fall: 1,
  };
  private frame!: Frame;
  private box = { left: 0, top: 0, rows: 0, axis: 0, width: 0, height: 0, narrow: false, column: 0, plot: 0 };
  private readonly art = svg('svg', { class: 'art', 'aria-hidden': 'true' });
  private readonly back = svg('g', {}, this.art);
  private readonly tracks = svg('g', { class: 'rows' }, this.art);
  private readonly tocoArea = svg('path', { class: 'toco' }, this.art);
  private readonly tocoEdge = svg('path', { class: 'edge' }, this.art);
  private readonly hers = svg('path', { class: 'hers' }, this.art);
  private readonly babyLine = svg('path', { class: 'baby' }, this.art);
  private readonly motherLine = svg('path', { class: 'mother' }, this.art);
  private readonly screenLine = svg('path', { class: 'screen' }, this.art);
  private readonly front = svg('g', {}, this.art);
  private readonly cursor = svg('line', { class: 'cursor' }, this.front);
  private readonly gapBar = svg('line', { class: 'gap' }, this.front);
  private readonly wait = svg('path', { class: 'wait' }, this.front);
  private readonly leads = {
    screen: svg('path', { class: 'lead' }, this.front),
    mother: svg('path', { class: 'lead' }, this.front),
    baby: svg('path', { class: 'lead' }, this.front),
  };
  private readonly dots = {
    mother: svg('circle', { class: 'dot mother' }, this.front),
    baby: svg('circle', { class: 'dot baby' }, this.front),
    screen: svg('circle', { class: 'dot screen' }, this.front),
  };
  private readonly knob = svg('circle', { class: 'knob', r: 7 }, this.front);
  private readonly time = h('p', { class: 'now' });
  private readonly band = h('p', { class: 'usual' });
  private readonly marks = h('div', { class: 'marks' });
  // the sentence
  private readonly s = {
    n: h('b', { class: 'n' }),
    claim: h('span', { class: 'phrase' }, 'is the baby’s heart'),
    comma: h('span', { class: 'phrase' }, ','),
    says: h('span', { class: 'phrase' }, 'says the monitor.'),
    b: h('b', { class: 'n blue' }),
    mother: h('span', { class: 'aside' }, h('i', { class: 'dots' }), h('span')),
    gap: h('span', { class: 'aside' }),
  };
  // the column
  private readonly c = {
    screen: h('p', { class: 'reading' }, h('b'), h('span', {}, 'says the monitor')),
    mother: h('p', { class: 'reading small' }, h('b'), h('span', {}, 'the mother’s pulse')),
    baby: h('p', { class: 'reading blue' }, h('b'), h('span', {}, 'the electrode')),
  };
  private readonly rows = {
    alarm: h('p', { class: 'track' }, h('strong', {}, 'Simulated alarm:'), ' ', h('span'), h('em')),
    ai: h('p', { class: 'track' }, h('strong', {}, 'AI:'), ' ', h('span'), h('em')),
  };
  private bandTop = 0;
  private usual = '';
  private crossed = false;
  private readonly live = h('p', { class: 'unseen', role: 'status' });
  private speak = 0;
  private drawnFor = '';
  private readonly sentence = h(
    'div',
    { class: 'sentence', 'aria-hidden': 'true' },
    ...Object.values(this.s),
  );
  private readonly column = h('div', { class: 'column', 'aria-hidden': 'true' }, ...Object.values(this.c));
  private readonly watch: ResizeObserver;

  constructor(
    readonly session: Session,
    seek: (second: number) => void,
    signal: AbortSignal,
  ) {
    this.slider = h('input', {
      type: 'range',
      class: 'time',
      step: 1,
      'aria-label': 'Time in the recording',
    });
    this.root = h(
      'div',
      { class: 'instrument' },
      this.art,
      this.marks,
      this.band,
      this.sentence,
      this.column,
      this.rows.alarm,
      this.rows.ai,
      this.time,
      this.slider,
      this.live,
    );
    this.slider.addEventListener('input', () => seek(Number(this.slider.value)));
    let held = -1;
    const at = (e: PointerEvent) =>
      seek(
        clamp(
          Math.floor(
            this.view.from +
              ((e.clientX - this.art.getBoundingClientRect().left - this.box.left) / this.box.plot) *
                this.span,
          ),
          this.view.from,
          this.end - 1,
        ),
      );
    this.art.addEventListener('pointerdown', (e) => {
      if (held >= 0 || e.button || !this.view.truth) return;
      const px = e.offsetX - this.box.left;
      if (px < -10 || px > this.box.plot + 10) return;
      held = e.pointerId;
      this.art.setPointerCapture(held);
      at(e);
    });
    this.art.addEventListener('pointermove', (e) => {
      if (e.pointerId === held) at(e);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      this.art.addEventListener(n, (e) => {
        if (e.pointerId === held) held = -1;
      });
    let narrow = this.narrow;
    this.watch = new ResizeObserver(() => {
      if (narrow !== this.narrow) {
        narrow = this.narrow;
        this.view.from = this.around(this.view.at);
        this.view.pen = this.view.words === 'sentence' ? this.view.at + 1 : this.end;
      }
      this.redraw();
    });
    this.watch.observe(this.root);
    signal.addEventListener('abort', () => this.watch.disconnect());
  }

  /** The names of the curves, once all three are drawn beside a sentence. */
  labels: Label[] = [];
  /** Called after every change of size, with the place beside the cursor where a question can stand. */
  onlayout: ((left: number, top: number) => void) | null = null;
  private get narrow(): boolean {
    return (this.root.clientWidth || innerWidth) < PHONE;
  }
  /** Four shows ten minutes instead of two and a half: a trace is read over a longer time than one moment. */
  zoom = 1;
  /** The stretch someone has to judge. A phone draws time closer together for a longer one, because nobody should decide on something they can't see. Only what would take more than four times the usual seconds stays cut. */
  whole: () => [number, number] | null = () => null;
  private get needs(): number {
    const [a, z] = (this.narrow && this.whole()) || [0, 0],
      long = z - a + 2 * EDGE;
    return long > 2 * (BEFORE + AFTER) ? 0 : long;
  }
  /** Seconds in view. */
  get span(): number {
    return Math.max(((BEFORE + AFTER) / (this.narrow ? 2 : 1)) * this.zoom, this.needs);
  }
  get end(): number {
    return Math.min(this.session.recording.seconds, this.view.from + this.span);
  }
  /** Where a stretch around this second starts. */
  around(second: number): number {
    const first = this.span === this.needs ? this.whole()![0] - EDGE : null;
    return Math.max(0, first ?? second - (BEFORE / (this.narrow ? 2 : 1)) * this.zoom);
  }
  set(v: Partial<View>): void {
    Object.assign(this.view, v);
    this.draw();
  }
  redraw(): void {
    this.drawnFor = '';
    this.draw();
  }

  /** The second under the cursor. During a search the screen shows what the sensor hears. */
  private now(): Instant {
    const i = this.session.at(this.view.at);
    return this.view.heard ? { ...i, screen: this.view.heard.level } : i;
  }
  private hides = (s: number): boolean => !!this.view.covered?.some(([a, z]) => s >= a && s < z);
  /** Whether the electrode may be seen here. Before that, not even the scale may hint at it. */
  private known = (i: number): boolean => this.view.truth && this.view.electrode && !this.hides(i >> 2);
  /** The electrode's line up to a second, without the stretches that are still to be decided. */
  private electrodePath(to: number): string {
    let d = '',
      at = this.view.from;
    for (const [a, z] of [...(this.view.covered ?? [])]
      .filter(([, z]) => z > this.view.from)
      .sort((p, q) => p[0] - q[0])) {
      if (a >= to) break;
      if (a > at) d += linePath(this.session.recording.electrode, this.frame, at, a);
      at = Math.max(at, z);
    }
    return at < to ? d + linePath(this.session.recording.electrode, this.frame, at, to) : d;
  }

  private layout(): void {
    const width = this.root.clientWidth,
      height = this.root.clientHeight,
      narrow = this.narrow,
      edge = narrow ? 16 : clamp(width * 0.033, 28, 48);
    const left = narrow ? 44 : Math.max(edge + 40, 88),
      column = narrow ? 92 : clamp(width * 0.23, 236, 330),
      plot = width - left - column - edge,
      top = narrow ? 24 : 26,
      foot = narrow ? 26 : 28,
      gap = narrow ? 48 : 30;
    const rows = height - foot - 2 * gap - (narrow ? 6 : 8),
      asks = (narrow || !!this.view.heard) && this.view.words === 'sentence' && !this.view.truth,
      axis = asks ? rows + 6 : height - foot; // on a phone the question stands where the two rows will be, and a search keeps their place empty
    const r = this.session.recording;
    let high = this.view.toco && this.view.words !== 'sentence' ? 200 : 172; // in the review most moments share one scale
    for (const line of [r.belt, r.electrode])
      for (let i = this.view.from * 4; i < Math.min(line.length, this.end * 4); i++)
        if (line === r.belt || this.known(i)) high = Math.max(high, Math.min(240, line[i] + 10));
    this.box = { left, top, rows, axis, width, height, narrow, column, plot };
    this.frame = {
      from: this.view.from,
      to: this.view.from + this.span,
      low: 36,
      high,
      width: plot,
      height: rows - top - (narrow ? 8 : 14),
    };
    put(this.art, { viewBox: `0 0 ${width} ${height}` });
    this.root.classList.toggle('narrow', narrow);
    this.root.classList.toggle('low', !narrow && rows - top < 250);
  }
  /** What the picture of the whole birth needs to begin exactly here. */
  start(): { left: number; perSecond: number; y160: number; y110: number; foot: number } {
    return {
      left: this.box.left,
      perSecond: this.box.plot / this.span,
      y160: this.Y(160),
      y110: this.Y(110),
      foot: this.rowY(1) - 4,
    };
  }
  private X = (s: number) => this.box.left + x(this.frame, s);
  private Y = (rate: number) => this.box.top + y(this.frame, rate);
  /** Middle of a track. */
  private rowY = (n: 0 | 1) => this.box.rows + (this.box.narrow ? 38 : 16) + n * (this.box.narrow ? 48 : 30);

  /** The label of the band where there is little room. The scale has its two numbers. */
  private brief = (): string => (this.box.narrow ? 'Usual range' : 'Usual for a baby');

  /** The parts that change only with the window: scale, usual range, time marks. Beside a sentence, the rules end where the words begin. */
  private ground(): void {
    const { left, plot, axis, narrow, width } = this.box,
      y160 = this.Y(160),
      y110 = this.Y(110),
      y60 = this.Y(60),
      words = this.view.words === 'sentence',
      stop = words ? this.X(this.view.at + 0.75) : left + plot;
    this.back.replaceChildren();
    this.marks.replaceChildren();
    svg('rect', { class: 'band', x: left, y: y160, width: width - left, height: y110 - y160 }, this.back);
    svg('line', { class: 'rule', x1: left, x2: stop, y1: y60, y2: y60 }, this.back);
    for (const v of [160, 110, 60]) {
      const e = h('span', { class: 'rate' }, String(v));
      e.style.left = `${left - 10}px`;
      e.style.top = `${this.Y(v)}px`;
      this.marks.append(e);
    }
    this.usual = narrow
      ? `Usual${width < 350 ? '' : ' for a baby'}: 110 to 160${words ? ' a minute' : ''}`
      : 'Usual for a baby: 110 to 160 beats a minute';
    // The label stands directly on the band. Where a line crosses its place, it gets shorter, or stands right under the band.
    // If no place is free, it gets the colour of the page behind it. In a review it would then cover the line to be judged,
    // so there it goes. The scale has its two numbers.
    const r = this.session.recording,
      last = words ? this.view.at + 1 : this.end,
      a = Math.floor(this.frame.from) * 4,
      over = Math.max(0, y160 - (narrow ? 21 : 23)),
      beats = (y: number) => 160 - ((y - y160) * 50) / (y110 - y160),
      crosses = (label: string, top: number) => {
        text(this.band, label);
        const z = Math.ceil(Math.min(last, this.frame.from + (this.band.offsetWidth * this.span) / plot)) * 4,
          [low, high] =
            top === over ? [162, 999] : [beats(top + 22), Math.min(beats(top), top > y110 ? 109 : 999)];
        // The first page looks at the electrode too, before it is shown: the label must not move with the answer.
        return [r.belt, r.electrode, r.mother].some((l) =>
          l
            .subarray(a, z)
            .some((v, k) => v > low && v < high && (words || l !== r.electrode || this.known(a + k))),
        );
      },
      places: [string, number][] = [
        [this.usual, over],
        [this.brief(), over],
      ];
    if (!narrow) places.push([this.usual, y110 + 2]);
    if (narrow || !words) places.push([this.brief(), y110 + 2]);
    // Beside a sentence it may also stand inside the band, at its foot or at its head.
    if (words) places.push([this.brief(), y110 - 23], [this.brief(), y160 + 1]);
    const free = places.find(([label, top]) => !crosses(label, top));
    this.crossed = !free;
    this.band.style.visibility = !free && !words ? 'hidden' : '';
    [this.usual, this.bandTop] = free ?? places[0];
    text(this.band, this.usual);
    move(this.band, left, this.bandTop);
    for (const t of timeMarks(this.frame, narrow ? 84 : 110)) {
      if (this.X(t) > stop + 1) continue;
      const e = h('span', { class: 'mark', 'data-at': t }, clock(t));
      e.style.left = `${this.X(t)}px`;
      e.style.top = `${axis + 6}px`;
      this.marks.append(e);
    }
    this.slider.style.left = `${left - 12}px`;
    this.slider.style.width = `${plot * ((this.end - this.view.from) / this.span) + 24}px`;
    this.slider.style.top = `${axis - 15}px`;
    this.slider.min = String(this.view.from);
    this.slider.max = String(this.end - 1);
    const tall = Math.min(46, this.frame.height - y(this.frame, 58)),
      floor = this.box.top + this.frame.height;
    let d = '';
    if (this.view.toco)
      for (let i = this.view.from * 4; i < (words ? this.view.at + 1 : this.end) * 4; i += 2)
        d += `${d ? 'L' : 'M'}${this.X(i / 4).toFixed(1)} ${(floor - Math.min(1, r.toco[i] / 128) * tall).toFixed(1)}`;
    put(this.tocoArea, { d: d && `${d}V${floor}H${left}Z` });
    put(this.tocoEdge, { d }); // inside a shaded moment the area alone can hardly be seen
    if (d) {
      const e = h('span', { class: 'rate low' }, width < 380 ? 'Contract.' : 'Contractions');
      e.style.left = `${left}px`;
      e.style.top = `${floor + 2}px`;
      this.marks.append(e);
    }
  }

  draw(): void {
    if (this.root.clientWidth < 240) return;
    const v = this.view,
      key = `${v.from} ${v.words === 'sentence' ? v.at : ''} ${v.truth && v.electrode} ${v.covered ?? ''} ${this.root.clientWidth} ${this.root.clientHeight}`;
    if (key !== this.drawnFor) {
      this.drawnFor = key;
      this.layout();
      this.ground();
    }
    const { left, plot, axis, top, narrow } = this.box,
      r = this.session.recording,
      f = this.frame,
      i = this.now(),
      cx = this.X(v.at + 0.75),
      pen = Math.min(v.pen, this.end),
      judged = v.live ? this.session.judged(v.at) : v.pen;
    const lineEnd = v.truth ? v.from + (pen - v.from) * v.line : v.from;
    put(this.screenLine, { d: linePath(v.heard?.line ?? r.belt, f, v.from, pen) });
    put(this.babyLine, { d: v.truth && v.electrode ? this.electrodePath(lineEnd) : '' });
    // Beside a question that shows the contractions, her pulse helps to answer it.
    const pulse =
      (v.truth && v.fall >= 1) || (v.toco && v.words === 'sentence')
        ? linePath(r.mother, f, v.from, pen)
        : '';
    put(this.motherLine, { d: pulse });
    // In a review her line has the red of the replay behind it: whether the monitor followed it is what has to be judged.
    put(this.hers, { d: v.toco ? pulse : '' });
    for (const g of [this.screenLine, this.babyLine, this.motherLine, this.hers])
      g.setAttribute('transform', `translate(${left} ${top})`);

    // cursor, dots and the distance between the two hearts
    const settled = v.truth && v.fall >= 1,
      marked = settled || !!v.early,
      checked = settled && v.electrode && v.line >= 1 && !this.hides(v.at),
      apart = checked && i.screen > 0 && i.baby > 0 ? Math.abs(Math.round(i.screen) - Math.round(i.baby)) : 0;
    put(this.cursor, {
      x1: cx,
      x2: cx,
      y1: v.words === 'sentence' ? Math.min(this.Y(160), this.Y(i.screen || 100) - 40) : top,
      y2: axis,
    });
    // Neither the line of the second nor the dashed edge of a stretch still to be decided runs through the label.
    const later = (v.asking ? [] : (v.covered ?? []))
        .map(([a, z]) => [Math.max(v.from, a), Math.min(this.end, z)])
        .filter(([p, q]) => q > p),
      end = left + this.band.offsetWidth;
    this.band.classList.toggle(
      'crossed',
      this.crossed ||
        (cx > left - 4 && cx < end) ||
        later.flat().some((t) => this.X(t) > left + 2 && this.X(t) < end),
    );
    put(this.knob, { cx, cy: axis, visibility: v.truth ? 'visible' : 'hidden' });
    put(this.gapBar, {
      x1: cx,
      x2: cx,
      y1: this.Y(i.screen || 100),
      y2: this.Y(i.baby || 100),
      visibility: apart > RIGHT ? 'visible' : 'hidden',
    });
    for (const [k, on] of [
      ['screen', !v.heard || v.heard.full],
      ['mother', settled],
      ['baby', checked],
    ] as const)
      put(this.dots[k], {
        cx,
        cy: this.Y(i[k] || 100),
        r: k === 'baby' ? (narrow ? 7 : 9) : k === 'screen' ? (narrow ? 4.5 : 6) : narrow ? 5 : 6,
        visibility: on && i[k] > 0 ? 'visible' : 'hidden',
      });

    // the alarm and the AI, each on the second it is about
    this.tracks.replaceChildren();
    this.root.classList.toggle('settled', marked);
    if (marked) {
      const drawn = this.session.drawn(),
        y0 = this.rowY(0),
        y1 = this.rowY(1);
      const stop = v.words === 'sentence' ? cx : left + plot;
      for (const yy of [y0, y1])
        svg('line', { class: 'rule', x1: left, x2: stop, y1: yy + 7, y2: yy + 7 }, this.tracks);
      const block = (a: number, z: number, yy: number, tall: number, cls: string) =>
        svg(
          'rect',
          {
            class: cls,
            x: this.X(a),
            y: yy + 7 - tall,
            width: Math.max(1.5, this.X(z) - this.X(a)),
            height: tall,
          },
          this.tracks,
        );
      if (v.moment) {
        // Beside a sentence the chart ends at the cursor, and so does the shade.
        const told = v.words === 'sentence',
          a = Math.max(v.from, v.moment[0]),
          z = Math.min(told ? pen : this.end, v.moment[1]);
        if (z > a)
          svg(
            'rect',
            {
              class: 'moment',
              x: this.X(a),
              y: top - 6,
              width: this.X(z) - this.X(a),
              height: axis - top + 6,
            },
            this.tracks,
          );
        // On a phone the upper edge belongs to the label of the band, so the name stands at the foot. There it also stands beside a sentence, right above the marks it explains.
        const wide = this.X(z) - this.X(a);
        if (this.named && (told ? z > a : wide > (narrow ? 60 : 76))) {
          const e = svg(
            'text',
            told
              ? { class: 'later', x: cx - 7, y: y0 - (narrow ? 44 : 20), 'text-anchor': 'end' }
              : narrow
                ? { class: 'later mid', x: this.X(a) + wide / 2, y: y0 - 44 }
                : { class: 'later', x: this.X(a) + 6, y: top + 10 },
            this.tracks,
          );
          // Where only a part of the stretch is on view, the label says how many of its seconds. The longest form that fits is taken.
          const room = told ? cx - 7 - (narrow ? 14 : left) : narrow ? wide : wide - 12;
          for (const t of this.part(a, z, v.moment)) {
            e.textContent = t;
            if (e.getComputedTextLength() <= room) break;
          }
        }
      }
      if (settled && v.words === 'sentence')
        for (const l of this.labels)
          if (l.at >= v.from && (!narrow || l.who !== 'mother')) {
            const e = svg(
              'text',
              narrow
                ? { class: `curve ${l.who}`, x: cx - 7, y: this.Y(l.rate), 'text-anchor': 'end' }
                : { class: `curve ${l.who}`, x: this.X(l.at), y: this.Y(l.rate) },
              this.tracks,
            );
            e.textContent = l.name;
            if (!narrow && l.who !== 'screen') this.unveil(e, l, y0 - 33);
          }
      for (const [p, q] of later) {
        const w = this.X(q) - this.X(p);
        svg(
          'rect',
          { class: 'later', x: this.X(p), y: top - 6, width: w, height: axis - top + 6 },
          this.tracks,
        );
        // In a low chart the label of the usual range takes that place. Then the words stand above the marks.
        const low = !narrow && this.bandTop < top + 16 && this.X(p) < end;
        if (w > 78)
          svg(
            'text',
            { class: 'later', x: this.X(p) + 8, y: low ? y0 - 12 : top + 12 },
            this.tracks,
          ).textContent = w > 104 ? 'Still to decide' : 'To decide';
      }
      for (const [a, z] of v.asking
        ? []
        : stretches(v.from, pen, (s) => this.session.alarm[s] === 1 && !this.hides(s)))
        block(a, z, y0, 14, 'full');
      const until = v.asking ? 0 : Math.min(this.end, Math.floor(judged) + (v.live ? 1 : 0), drawn.length);
      for (const [a, z] of stretches(v.from, until, (s) => drawn[s] === 'unclear' && !this.hides(s)))
        block(a, z, y1, 5, 'half');
      for (const [a, z] of stretches(v.from, until, (s) => drawn[s] === 'likely' && !this.hides(s)))
        block(a, z, y1, 14, 'full');
      const late = v.at + this.session.late + 1,
        to = Math.min(left + plot, this.X(v.live ? judged + 1 : late));
      put(this.wait, {
        d: v.asking
          ? ''
          : v.live
            ? judged > v.from
              ? `M${to} ${y1 - 13}V${y1 + 11}M${to} ${y1 + 11}H${cx}`
              : ''
            : v.words === 'sentence'
              ? ''
              : `M${cx} ${y1 + 11}H${to}${to < left + plot ? 'v-7' : ''}`,
      });
    } else put(this.wait, { d: '' });

    // The question stands under the usual range, or under a number that is itself lower than that.
    this.stamp(cx);
    this.sentence.hidden = v.words !== 'sentence';
    this.column.hidden = v.words !== 'column';
    if (v.words === 'sentence') {
      const foot = this.place(i, cx);
      if (narrow && settled && this.s.mother.style.opacity === '0') this.nameHers(cx);
      if (!v.truth) this.onlayout?.(cx, Math.max(this.Y(104), foot + 30));
      for (const l of Object.values(this.leads)) put(l, { d: '' });
    } else this.stand(i, cx, settled, checked);
    if (marked) this.trackWords(i, cx, judged);
    this.slider.value = String(v.at);
    this.slider.disabled = !v.truth;
    if (!v.live) this.say();
  }
  /** The label of a shaded stretch, the longest form first. */
  private part(a: number, z: number, [from, to]: [number, number]): string[] {
    if (a <= from && z >= to) return [this.named];
    const n = `${Math.round(z - a)} of ${to - from}`;
    return a > from
      ? [`${n} seconds`, `${n} s`]
      : [`the first ${n} seconds`, `first ${n} seconds`, `first ${n} s`, `${n} s`];
  }
  /** In a low window a name would lie on its own curve. Then it moves down until it is clear of it, and where the marks begin before that, it stands above the curve. */
  private unveil(e: SVGTextElement, l: Label, floor: number): void {
    const baby = l.who === 'baby',
      line = this.session.recording[baby ? 'electrode' : 'mother'],
      half = baby ? 4 : 1.5,
      size = parseFloat(getComputedStyle(e).fontSize),
      start = this.X(l.at) - half,
      end = start + e.getComputedTextLength() + 2 * half,
      first = this.view.from * 4,
      own = [...line.subarray(first, (this.view.at + 1) * 4)].flatMap((v, k) => {
        const x = this.X((first + k) / 4);
        return v > 0 && x > start && x < end ? [this.Y(v)] : [];
      }),
      foot = Math.max(this.Y(l.rate), Math.max(...own) + half + size * 0.74 + 1.5);
    if (own.length) put(e, { y: foot > floor ? Math.min(...own) - half - 3 : foot });
  }
  /** On a small phone the line with the mother's numbers finds no place beside the chart. Then her curve carries its name itself, at the first place below it where nothing else is drawn: under its end, or further left. */
  private nameHers(cx: number): void {
    const { left } = this.box,
      { mother, belt, electrode } = this.session.recording,
      first = this.view.from * 4,
      /** Each number as a box as thick as its line. */
      drawn = (line: Float32Array, half: number) =>
        [...line.subarray(first, (this.view.at + 1) * 4)].flatMap((v, k) =>
          v > 0 ? [{ x: this.X((first + k) / 4), y: this.Y(v), half }] : [],
        ),
      hers = drawn(mother, 1.5),
      taken = [...hers, ...drawn(belt, 1.5), ...drawn(electrode, 4)],
      e = svg('text', { class: 'curve mother', 'text-anchor': 'end' }, this.tracks);
    e.textContent = 'Mother';
    for (let end = cx - 7; hers.length && end > left + 40; end -= 4) {
      // The type that gets closest to her line wins, or the name would seem to belong to the baby's line below it.
      let best = { size: 0, foot: this.Y(60) };
      for (const size of [14.5, 13.5, 12.5]) {
        e.style.fontSize = `${size}px`;
        const start = end - e.getComputedTextLength(),
          near = taken.filter((t) => t.x + t.half > start && t.x - t.half < end);
        for (let foot = this.Y(110) + size; start >= left && foot < best.foot - 2; foot += 0.5)
          if (!near.some((t) => t.y + t.half > foot - size * 0.72 - 1 && t.y - t.half < foot + 1.5))
            best = { size, foot };
      }
      if (!best.size) continue;
      e.style.fontSize = `${best.size}px`;
      return put(e, { x: end, y: best.foot });
    }
    e.remove();
  }
  /** Puts the second under the cursor into words, once it stays. */
  say(): void {
    const now = this.spoken();
    this.slider.setAttribute('aria-valuetext', now);
    clearTimeout(this.speak);
    if (this.view.truth && this.view.fall >= 1)
      this.speak = window.setTimeout(() => text(this.live, now), 700);
  }

  /** The time under the cursor. Marks it would cover step aside. */
  private stamp(cx: number): void {
    text(this.time, clock(this.view.at));
    const half = this.box.narrow ? 26 : 32,
      px = clamp(cx, half, this.box.width - half);
    move(this.time, px, this.box.axis + 6);
    for (const m of this.marks.querySelectorAll<HTMLElement>('.mark'))
      m.classList.toggle('aside', Math.abs(this.X(Number(m.dataset.at)) - px) < (this.box.narrow ? 70 : 84));
  }

  /** "137 is the baby's heart, says the monitor." The electrode takes the middle of the sentence down to its own number. Gives the foot of the first number. */
  private place(i: Instant, cx: number): number {
    const { width, narrow } = this.box,
      s = this.s,
      v = this.view,
      agree = Math.abs(i.screen - i.baby) <= RIGHT,
      room = width - cx - (narrow ? 26 : 60);
    text(s.claim, `is the baby’s heart${v.fall >= 1 && !agree ? '.' : ''}`);
    text(s.n, String(Math.round(v.heard?.number || i.screen)));
    text(s.b, v.truth ? String(Math.round(i.baby)) : ''); // before the answer it is nowhere on the page
    const fall = Math.abs(this.Y(i.baby) - this.Y(i.screen)),
      most = agree ? 176 : (fall - 20) / FIGURE,
      size = narrow
        ? Math.min(clamp(this.box.height * 0.17, 52, 74), Math.max(44, most))
        : Math.min(this.frame.height * 0.44, 176, room / 5.45, most),
      phrase = narrow ? Math.min(23, room / 9.6) : size * 0.39;
    this.sentence.style.setProperty('--n', `${size}px`);
    this.sentence.style.setProperty('--p', `${phrase}px`);
    // The figure has a little air on its left. The small lines start where its stroke starts.
    const px = cx + (narrow ? 20 : 24),
      nx = px - size * 0.045,
      nw = s.n.offsetWidth,
      tall = size * FIGURE,
      // On a low phone the belly lies on the foot of the chart while the question is open, so a low number stands a little higher and its words stay readable.
      lift = narrow && v.heard && !v.truth && innerHeight <= 700 ? 34 : 0,
      own = (lift ? Math.min(this.Y(i.screen), this.Y(60) - lift) : this.Y(i.screen)) + tall / 2,
      line = phrase * 1.12,
      bx = nx + s.b.offsetWidth;
    // On a phone two close numbers move apart until their words fit, and stay above the rows.
    const p = agree ? 0 : v.fall,
      ease = p * p * (3 - 2 * p),
      pair = tall + line * 1.6 + 4,
      low1 = narrow
        ? Math.min(Math.max(this.Y(i.baby) + tall / 2, own + pair), this.rowY(0) - 36 - line * 1.6)
        : this.Y(i.baby) + tall / 2,
      base = narrow && !agree ? own + ease * Math.min(0, low1 - pair - own) : own,
      y1 = agree ? base + line * 1.6 : low1;
    const sit = (e: HTMLElement, x0: number, baseline: number, em: number) =>
      move(e, x0, baseline - em * FOOT);
    // Without a number, the words stand in the middle of the usual range.
    if (!i.screen && v.heard) {
      const mid = this.Y(135) + phrase * 0.27;
      text(s.claim, 'No signal');
      text(s.n, '');
      for (const e of [s.b, s.mother, s.gap]) e.style.opacity = '0';
      sit(s.claim, px, mid - line / 2, phrase);
      sit(s.comma, px + s.claim.offsetWidth, mid - line / 2, phrase);
      sit(s.says, px, mid + line / 2, phrase);
      return mid + line;
    }
    sit(s.n, nx, base, size);
    sit(s.b, nx, base + ease * (y1 - base), size);
    // Where a tall number stands beside the label of the band, the label gets shorter and stays at the band.
    const above = base - tall - 24,
      hits = () =>
        this.bandTop < this.Y(160) && above < this.bandTop && this.box.left + this.band.offsetWidth - 5 > nx;
    text(this.band, this.usual);
    if (hits()) text(this.band, this.brief());
    if (this.crossed) {
      // No place beside the lines is free. Then it stands at the right end of the band, where no line is drawn.
      text(this.band, this.brief());
      const at = this.root.clientWidth - 8 - this.band.offsetWidth;
      move(this.band, at, nx + nw + 6 > at ? Math.max(0, Math.min(this.bandTop, above)) : this.bandTop);
    } else move(this.band, this.box.left, hits() ? Math.max(0, above) : this.bandTop);
    if (narrow) {
      const first = base + line * 1.3;
      sit(s.claim, px, first + ease * (y1 - base), phrase);
      sit(s.comma, px + s.claim.offsetWidth, first, phrase);
      sit(s.says, px, first + line * (1 - (agree ? 0 : ease)), phrase);
    } else {
      const x0 = nx + nw + size * 0.14,
        x1 = bx + size * 0.14;
      sit(s.claim, x0 + ease * (x1 - x0), base - line + ease * (y1 - base + line), phrase);
      sit(s.comma, x0 + s.claim.offsetWidth, base - line, phrase);
      sit(s.says, x0, base, phrase);
    }
    // The baby's number falls together with its words, and shows as soon as it is clear of the first number.
    const clearOf = agree ? 0 : clamp((ease * (y1 - base) - tall * 0.6) / (tall * 0.4), 0, 1);
    s.claim.classList.toggle('blue', clearOf > 0);
    s.claim.style.opacity = !agree && p > 0 && clearOf === 0 ? '0' : '1';
    s.comma.style.opacity = p > 0 ? '0' : '1';
    s.b.style.opacity = String(clearOf);
    s.n.classList.toggle('hollow', v.truth && v.fall >= 1 && disproved(i));
    s.mother.style.opacity = s.gap.style.opacity = v.truth && v.fall >= 1 ? '1' : '0';
    s.gap.classList.toggle('blue', agree);
    const off = Math.round(i.screen) - Math.round(i.baby);
    text(
      s.gap,
      !v.truth
        ? ''
        : agree
          ? `${narrow ? 'Electrode:' : 'The electrode agrees:'} ${Math.round(i.baby)}.`
          : `${narrow ? '' : 'That is '}${Math.abs(off)}${narrow ? '' : ' beats'} ${off > 0 ? 'below' : 'above'} the monitor.`,
    );
    const fresh = this.session.fresh(i.second),
      next =
        v.truth && !fresh && i.mother > 0
          ? this.session.recording.mother.slice((i.second + 1) * 4, (i.second + 11) * 4).find((x) => x > 0)
          : 0;
    text(
      s.mother.lastElementChild!,
      !v.truth
        ? ''
        : next
          ? narrow
            ? innerWidth < 360
              ? `Mother: ${Math.round(i.mother)}, ${Math.round(next)}.`
              : `Mother: ${Math.round(i.mother)}, then ${Math.round(next)}.`
            : `The mother’s pulse was ${Math.round(i.mother)} just before and ${Math.round(next)} just after.`
          : i.mother > 0
            ? narrow
              ? `Mother’s ${fresh ? 'pulse' : 'last'}: ${Math.round(i.mother)}.`
              : `${Math.round(i.mother)} ${fresh ? 'is the mother’s pulse' : 'was the mother’s last number'}.`
            : narrow
              ? 'Mother: no number.'
              : 'The mother’s sensor gives no number.',
    );
    (s.mother.firstElementChild as HTMLElement).hidden = !(i.mother > 0);
    // The mother's pulse stands under the first number and the difference under the second, never on an edge of the band or in the rows below.
    const small = narrow ? 15 : Math.min(22, Math.max(17, size * 0.16)),
      step = small * 1.42,
      edges = [this.Y(160), this.Y(110)];
    this.sentence.style.setProperty('--s', `${small}px`);
    const clear = (yy: number, up = false) => {
      for (const e of edges)
        if (yy > e - 7 && yy - small * 0.78 < e + 5) return up ? e - 8 : e + small * 0.78 + 6;
      return yy;
    };
    if (narrow) {
      this.fit(
        [s.gap, s.mother],
        px,
        small,
        clear,
        [
          [base - tall, base + line * (agree ? 2.6 : 1.6)],
          ...(agree ? [] : [[y1 - tall, y1 + line * 1.6] as [number, number]]),
        ],
        this.rowY(0) - 46,
        agree,
      );
      return base;
    }
    const under = clear(base + step * 1.2),
      low = agree ? clear(under + step) : y1 + step * 1.15,
      last = this.rowY(0) - 20;
    if (agree) {
      sit(s.gap, px, under, small);
      sit(s.mother, px, low, small);
      return base;
    }
    // The line about her sensor comes first. The distance is left out where there is no room for it: the two numbers say it already.
    const upper = under < y1 - tall - 8,
      beside = px + s.gap.offsetWidth + small * 1.6;
    let gap = low <= last + 2;
    if (upper) sit(s.mother, px, under, small);
    else if (low + step <= last) sit(s.mother, px, low + step, small);
    else if (gap && beside + s.mother.offsetWidth < this.root.clientWidth - 8)
      sit(s.mother, beside, low, small);
    else {
      // In a low window nothing may be free under the baby's number.
      const foot = Math.min(low, last);
      gap = false;
      // Without room below, her pulse stands beside the monitor's number, which it explains.
      const right = nx + nw + size * 0.14 + s.says.offsetWidth + small * 1.6;
      if (foot - small * 0.8 >= y1 + phrase * 0.26) sit(s.mother, px, foot, small);
      else if (right + s.mother.offsetWidth < this.root.clientWidth - 8)
        sit(s.mother, right, clear(base, true), small);
      else s.mother.style.opacity = '0';
    }
    if (gap) sit(s.gap, px, low, small);
    else s.gap.style.opacity = '0';
    return base;
  }

  /** On a phone each small line takes the first free place of its own. Without one it is left out: the text below the chart says the same. */
  private fit(
    [gap, mother]: HTMLElement[],
    px: number,
    small: number,
    clear: (y: number, up?: boolean) => number,
    taken: [number, number][],
    last: number,
    agree: boolean,
  ): void {
    const below = ([, b]: [number, number]) => clear(b + small * 0.78 + 3),
      above = ([a]: [number, number]) => clear(a - small * 0.5, true);
    const free = (yy: number) =>
      yy <= last && yy > small && !taken.some(([a, b]) => yy + small * 0.25 > a && yy - small * 0.78 < b);
    const put = (e: HTMLElement, spots: number[]) => {
      const yy = spots.find(free);
      if (yy === undefined) {
        e.style.opacity = '0';
        return;
      }
      taken.push([yy - small * 0.78, yy + small * 0.3]);
      move(e, px, yy - small * FOOT);
    };
    put(gap, agree ? [below(taken[0]), above(taken[0])] : [below(taken[1])]);
    put(mother, [...taken.map(below), ...(agree ? taken.map(above) : [])]);
  }

  /** Numbers at the right edge, each at the height of its line. */
  private stand(i: Instant, cx: number, settled: boolean, checked: boolean): void {
    const { left, plot, top, narrow, rows } = this.box,
      x0 = left + plot + (narrow ? 10 : 22),
      keys = (['screen', 'mother', 'baby'] as const).filter(
        (k) => k === 'screen' || (k === 'mother' ? settled : checked),
      ),
      low = this.root.classList.contains('low'),
      big = narrow || low ? 30 : 46,
      half = { screen: big, mother: narrow ? 20 : low ? 14 : 18, baby: big };
    this.c.mother.hidden = !settled;
    this.c.baby.hidden = !checked;
    const want = keys.map((k) =>
      this.Y(
        clamp(i[k] || (k === 'baby' ? 80 : k === 'mother' ? 105 : 135), this.frame.low, this.frame.high),
      ),
    );
    const order = keys.map((k, n) => ({ k, n })).sort((a, b) => want[a.n] - want[b.n] || a.n - b.n),
      y0: number[] = [],
      placed = stack(
        order.map((o) => want[o.n]),
        order.map((o) => half[o.k]),
        top - 10,
        rows - 2,
      );
    order.forEach((o, n) => {
      y0[o.n] = placed[n];
    });
    keys.forEach((k, n) => {
      const e = this.c[k],
        value = i[k],
        [number, words] = [e.firstElementChild!, e.lastElementChild!];
      text(number, value > 0 ? String(Math.round(value)) : '');
      text(
        words,
        value > 0
          ? {
              screen: narrow ? 'monitor' : 'says the monitor',
              mother: narrow
                ? 'mother'
                : this.view.live || this.session.fresh(i.second)
                  ? 'the mother’s pulse'
                  : 'her last number',
              baby: narrow ? 'electrode' : 'the electrode',
            }[k]
          : {
              screen: narrow ? 'monitor: none' : 'no number on the monitor',
              mother: narrow ? 'mother: none' : silent(this.session.since(i.second)),
              baby: narrow ? 'electrode: none' : 'no number from the electrode',
            }[k],
      );
      e.classList.toggle('none', !(value > 0));
      if (k === 'screen') number.classList.toggle('hollow', checked && disproved(i));
      move(e, x0, y0[n] - half[k]);
      put(this.leads[k], {
        d:
          value > 0
            ? `M${cx} ${this.Y(value)}H${left + plot}L${x0 - 4} ${y0[n] - (k === 'mother' ? 0 : narrow ? 8 : 12)}`
            : '',
      });
    });
    for (const k of ['screen', 'mother', 'baby'] as const)
      if (!keys.includes(k)) put(this.leads[k], { d: '' });
  }

  private says = (i: Instant): string => (this.hedges ? hedged(i) : said(i));

  /** What the alarm and the AI say. On a phone the words stand above their rows, else beside them. */
  private trackWords(i: Instant, cx: number, judged: number): void {
    const { left, plot, narrow } = this.box,
      v = this.view,
      beside = v.words === 'sentence' && !narrow,
      about = v.live ? this.session.live(v.at) : i;
    const [answer, note] = this.rows.ai.querySelectorAll<HTMLElement>('span,em');
    const [ring, before] = this.rows.alarm.querySelectorAll<HTMLElement>('span,em'),
      told = v.words === 'sentence',
      // Beside the chart of a small laptop the longer words would run over the edge.
      wait = !this.box.narrow && this.box.column < 306 ? 'hidden' : 'hidden until you decide',
      // In a moment that is still to be decided the alarm keeps its answer back, like the AI.
      mute = v.asking || this.hides(v.at);
    text(ring, mute ? wait : i.alarm ? 'ringing' : told ? this.rang(v.from, v.at, v.moment) : 'not ringing');
    text(before, !mute && !told && !i.alarm && this.box.column >= 280 ? ` at ${clock(v.at)}` : '');
    const quiet = v.asking || this.hides(about.second);
    const x0 = beside ? cx + 24 : narrow ? 16 : left + plot + 22;
    if (quiet) {
      text(note, '');
      // Only a moment of the AI's list is ever asked about, and the strip above already marks its box. So that much is said, in the longest form that fits.
      for (const t of v.asking ? [...LISTED, wait] : [wait]) {
        text(answer, t);
        if (x0 + this.rows.ai.offsetWidth <= this.box.width - 8) break;
      }
    } else {
      text(answer, v.live && judged <= v.from ? 'listening' : this.says(about));
      text(
        note,
        v.live && judged > v.from
          ? about.second < v.at
            ? ` at ${clock(about.second)}`
            : '' // the question speaks of the number on the screen
          : told
            ? ''
            : this.box.column >= 280
              ? ` at ${clock(v.at)}`
              : '',
      );
    }
    this.root.classList.toggle('told', told);
    this.rows.alarm.classList.toggle('on', i.alarm && !mute);
    this.rows.ai.classList.toggle('on', !quiet && about.headline.includes('not the baby'));
    move(this.rows.alarm, x0, this.rowY(0) - (narrow ? 34 : 10));
    move(this.rows.ai, x0, this.rowY(1) - (narrow ? 34 : 10));
    // A long answer keeps its words and gives up the second it belongs to. Only “no mix-up found” may not: without its second it would speak of the low number on the screen, which has no answer yet.
    if (note.textContent && x0 + this.rows.ai.offsetWidth > this.box.width - 8) {
      text(note, '');
      if (v.live && isLow(i.screen) && about.verdict === 'no-mixup-found')
        text(answer, this.says(this.session.unanswered(v.at)));
    }
  }

  /** The alarm over the marks beside the sentence. An alarm that is not ringing beside black marks looks like a contradiction, and the headline counts the mix-up alone, so the words say how many of the marks belong to it. */
  private rang(from: number, to: number, mixup: View['moment']): string {
    const { narrow, width } = this.box,
      tight = width < (narrow ? 370 : 900),
      seconds = (a: number) => this.session.alarm.subarray(a, to).filter((on) => on === 1).length,
      all = seconds(from),
      inside = mixup ? seconds(Math.max(from, mixup[0])) : 0,
      share = !mixup
        ? ''
        : inside === all
          ? `${narrow && tight ? '' : ', all'} in the mix-up`
          : `, ${inside || 'none'} in the mix-up${tight ? '' : ' so far'}`;
    if (narrow)
      return !all
        ? `quiet in these ${to - from} s`
        : `rang ${all} ${share ? '' : `of these ${to - from} `}s${share}`;
    return !all
      ? 'quiet in this minute'
      : `rang for ${all} ${tight ? 's' : all === 1 ? 'second' : 'seconds'} in this minute${share}`;
  }

  /** The same second in words, for a screen reader. */
  spoken(i = this.now()): string {
    const n = (v: number, none: string) => (v > 0 ? String(Math.round(v)) : none);
    return `${clock(i.second)}. Monitor ${n(i.screen, 'blank')}.${this.view.truth ? `${this.view.electrode && !this.hides(i.second) ? ` Electrode ${n(i.baby, 'no reading')}.` : ''} Mother’s pulse ${n(i.mother, 'no number')}. Simulated alarm ${this.view.asking || this.hides(i.second) ? 'hidden until you decide' : i.alarm ? 'ringing' : 'not ringing'}. AI: ${this.view.asking ? LISTED[0] : this.hides(i.second) ? 'hidden until you decide' : `${this.says(i)}, answered ${this.session.late} seconds later`}.` : ''}`;
  }
}
