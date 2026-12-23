import type { Block } from '../core/record';
import { HZ } from '../core/recording';
import type { Session } from '../core/session';
import { h, run } from './dom';
import { clock, hours, linePath, overviewPath, x, type Frame } from './plot';

const NS = 'http://www.w3.org/2000/svg';
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const piece = (tag: string, props: Record<string, string | number>, text = '') => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v));
  if (text) e.textContent = text;
  return e;
};

/** Where a chart stands at the start of the move: the same scale, the same line, the same cursor. */
export interface Start {
  left: number;
  perSecond: number;
  y160: number;
  y110: number;
  foot: number;
}

/** Where the finished picture stands in its box: between the margins of the page. */
export const place = (root: HTMLElement): { left: number; width: number } => {
  const css = getComputedStyle(root),
    left = parseFloat(css.scrollPaddingLeft) || 0,
    edge = parseFloat(css.scrollPaddingRight) || 0;
  return { left, width: root.clientWidth - left - edge };
};

/** Milliseconds in which the finished view stands still, and in which all black marks fill after that. */
const STILL = 450,
  FILL = 600;

/**
 * A whole birth on one line, and the way there from a single minute. `draw(0)` lies exactly on the chart above it, `draw(1)` shows every minute of the recording.
 * Only the minute that has been answered shows the baby's electrode.
 *
 * `data-marks` on the root says how far the software has read, and the style sheet moves what changes. Before that the whole line is grey and the doubted marks are empty.
 * `settled`: the view stands still. `filling`: from left to right, each doubted mark turns black, and the line above it with it.
 * `filled`: done, and the baby's electrode fades in. The software never sees it, so it is not there while it reads.
 */
export class Whole {
  readonly root = h('div', { class: 'whole-birth', 'aria-hidden': 'true' });
  private readonly art = piece('svg', {});
  private p = 1;
  private readonly blocks: Block[];
  /** The belt in the blocks to look at again, and nothing elsewhere. */
  private readonly doubted: Float32Array;
  /** The same as one path, and while the marks fill in its place a path for each block. */
  private black: SVGElement | null = null;
  private parts: SVGElement[] = [];
  private readonly watch: ResizeObserver;
  constructor(
    private readonly session: Session,
    private readonly at: number,
    private readonly known: [number, number],
    private readonly start: () => Start | null,
    signal: AbortSignal,
    open?: (second: number) => void,
  ) {
    this.blocks = session.record();
    this.doubted = new Float32Array(session.recording.belt.length);
    for (const b of this.blocks)
      if (b.state === 'look')
        this.doubted.set(session.recording.belt.subarray(b.from * HZ, b.to * HZ), b.from * HZ);
    this.root.append(this.art);
    this.watch = new ResizeObserver(() => this.draw(this.p));
    this.watch.observe(this.root);
    signal.addEventListener('abort', () => this.watch.disconnect());
    if (open) {
      this.root.classList.add('opens');
      this.root.addEventListener('click', (e) => {
        const { left, width } = place(this.root),
          t =
            ((e.clientX - this.root.getBoundingClientRect().left - left) / width) * session.recording.seconds;
        if (t >= 0 && t < session.recording.seconds) open(Math.floor(t));
      });
    }
  }
  /** Once the view stands still, the marks fill. `begins` is called when the first one starts. */
  async mark(signal: AbortSignal, begins: () => void): Promise<void> {
    void this.root.offsetWidth; // the look before the change has to be known, or nothing would move
    this.root.dataset.marks = 'settled';
    await run(STILL, () => {}, signal);
    if (signal.aborted) return;
    this.root.dataset.marks = 'filling';
    begins();
    await run(FILL, () => {}, signal);
    this.root.dataset.marks = 'filled';
    // The black parts have done their turn. One path draws them without seams.
    this.parts[0]?.before(this.black!);
    for (const e of this.parts) e.remove();
    this.parts = [];
  }
  /** The finished picture, without the way there. */
  finished(): void {
    this.root.dataset.marks = 'filled';
    this.draw(1);
  }
  draw(p: number): void {
    this.p = p;
    const w = this.root.clientWidth,
      tall = this.root.clientHeight;
    if (!w || !tall) return;
    const r = this.session.recording,
      end = place(this.root),
      narrow = w < 760,
      s0 = this.start() ?? { left: end.left, perSecond: end.width / r.seconds, y160: 0, y110: 1, foot: tall };
    // Zooming feels even when every step takes the same share of what is left, so the scale moves on a logarithm.
    const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2,
      scale1 = end.width / r.seconds,
      scale = s0.perSecond * (scale1 / s0.perSecond) ** e,
      left = mix(s0.left, end.left, e),
      mark = this.at + 0.75;
    const cx = mix(s0.left + (mark - this.known[0]) * s0.perSecond, end.left + mark * scale1, e),
      from = mark - (cx - left) / scale;
    const foot1 = tall - (narrow ? 60 : 72),
      top1 = narrow ? 54 : 44,
      unit1 = (foot1 - 16 - top1) / (205 - 45),
      y160 = mix(s0.y160, top1 + 45 * unit1, e),
      y110 = mix(s0.y110, top1 + 95 * unit1, e),
      unit = (y110 - y160) / 50;
    const plot = w - left,
      f: Frame = {
        from,
        to: from + plot / scale,
        low: 0,
        high: 160 + y160 / unit,
        width: plot,
        height: y160 + 160 * unit,
      };
    // While the view opens, the line runs on to the right, where the words stood.
    const pen = p >= 0.3 ? r.seconds : Math.min(r.seconds, this.known[1] + (p / 0.3) ** 2 * (plot / scale)),
      fine = scale > 3,
      a = Math.max(0, from),
      z = Math.min(pen, f.to);
    const over = { ...f, to: Math.min(f.to, z), width: Math.max(1, (Math.min(f.to, z) - from) * scale) },
      belt = fine ? linePath(r.belt, f, a, z) : overviewPath(r.belt, over),
      thick = mix(narrow ? 2.4 : 3, narrow ? 1.1 : 1.5, e),
      line = piece('path', { class: 'screen', d: belt, 'stroke-width': thick });
    // On the way back the grey goes before the picture opens, because the chart it returns to has a black line.
    const back = p < 1 && !!this.root.dataset.marks,
      grey = Math.max(0, (p - 0.75) / 0.25);
    if (back) line.style.stroke = `color-mix(in srgb, var(--pale) ${Math.round(grey * 100)}%, var(--ink))`;
    this.black = piece('path', {
      class: 'doubted',
      d: overviewPath(this.doubted, over),
      'stroke-width': thick,
    });
    this.parts = [];
    const x0 = Math.max(0, x(f, 0)),
      x1 = p >= 1 ? x(f, r.seconds) : plot,
      g: Element[] = [
        piece('rect', { class: 'band', x: x0, y: y160, width: Math.max(0, x1 - x0), height: y110 - y160 }),
        piece('path', {
          class: 'baby',
          d: linePath(r.electrode, f, ...this.known),
          'stroke-width': mix(narrow ? 8 : 11, narrow ? 4 : 5.5, e),
        }),
        line,
        ...((p >= 1 && this.root.dataset.marks === 'filled') || (back && grey) ? [this.black] : []),
      ];
    // The boxes grow out of the software's own mark under the chart.
    const row = mix(s0.foot, foot1, e),
      height = mix(9, narrow ? 24 : 32, e),
      dim = Math.min(1, p / 0.18),
      doubts = this.blocks.filter((b) => b.state === 'look'),
      each = Math.min(180, (FILL / Math.max(1, doubts.length)) * 1.6);
    /** A mark and its part of the line turn black together, one pair after the other. */
    const turn = (e: SVGElement, b: Block) => {
      e.style.transitionDuration = `${each.toFixed()}ms`;
      e.style.transitionDelay = `${((doubts.indexOf(b) / Math.max(1, doubts.length - 1)) * (FILL - each)).toFixed()}ms`;
      return e;
    };
    if (p >= 1 && this.root.dataset.marks !== 'filled')
      for (const b of doubts) {
        // Two columns more than the block, so that the line has no gap where the next one is doubted too.
        const part = new Float32Array(this.doubted.length),
          to = Math.min(part.length, b.to * HZ + Math.ceil(2 * (HZ / scale)));
        part.set(this.doubted.subarray(b.from * HZ, to), b.from * HZ);
        this.parts.push(
          turn(piece('path', { class: 'doubted', d: overviewPath(part, over), 'stroke-width': thick }), b),
        );
      }
    g.push(...this.parts);
    for (const b of this.blocks) {
      const l = x(f, b.from) + 1.5,
        right = x(f, b.to) - 1.5;
      if (right < 0 || l > plot) continue;
      const box = (cls: string) =>
        piece('rect', {
          class: cls,
          x: Math.max(-4, l),
          y: row,
          width: Math.max(1, Math.min(plot + 4, right) - Math.max(-4, l)),
          height,
          rx: 2,
          opacity: dim,
        });
      g.push(box(`five ${b.state}`));
      if (b.state !== 'look') continue;
      g.push(turn(box('ink'), b));
    }
    const label = row + height + 22,
      step =
        [20, 60, 120, 300, 600, 1800, 3600, 7200, 14400, 28800].find(
          (t) => t * scale > (narrow ? 84 : 110),
        ) ?? 86400;
    for (let t = Math.ceil(a / step - 1e-6) * step; t < Math.min(r.seconds, f.to); t += step) {
      const px = x(f, t);
      if (px > plot - (narrow ? 30 : 44)) break;
      g.push(
        piece(
          'text',
          { x: px, y: label, 'text-anchor': px < 24 ? 'start' : 'middle' },
          step >= 600 ? hours(t) : clock(t),
        ),
      );
    }
    const stands = cx - left,
      side = stands > plot / 2;
    g.push(piece('line', { class: 'cursor', x1: stands, x2: stands, y1: mix(y160, 10, e), y2: row - 5 }));
    if (p >= 1)
      g.push(
        piece(
          'text',
          {
            class: 'words',
            x: stands + (side ? -11 : 11),
            y: narrow ? 20 : 24,
            'text-anchor': side ? 'end' : 'start',
          },
          narrow ? 'Your minute' : 'The minute you just saw',
        ),
      );
    this.art.setAttribute('viewBox', `${-left} 0 ${w} ${tall}`);
    const inner = piece('g', {});
    inner.append(...g);
    this.art.replaceChildren(HATCH(), inner);
    this.root.style.setProperty('--from', `${left - 6}px`);
    // A line that shoots up behind the words would cross them out. They get the colour of the page behind them, up to the upper edge.
    const words = inner.querySelector<SVGTextElement>('.words');
    if (words) {
      const b = words.getBBox();
      words.before(
        piece('rect', { class: 'clear', x: b.x - 6, y: 0, width: b.width + 12, height: b.y + b.height + 2 }),
      );
    }
  }
}
/** Stripes for "can't tell". */
const HATCH = () => {
  const d = piece('defs', {}),
    q = piece('pattern', {
      id: 'stripes',
      width: 6,
      height: 6,
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(-45)',
    });
  q.append(piece('path', { d: 'M0 3H6', stroke: '#5e524c', 'stroke-width': 1.6 }));
  d.append(q);
  return d;
};
