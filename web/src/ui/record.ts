import type { Block, State } from '../core/record';
import { HZ, type Recording } from '../core/recording';
import type { Session } from '../core/session';
import { h } from './dom';
import { clock, hours, linePath, overviewPath, pieces, x, y, type Frame } from './plot';

export const STATES: Record<State, string> = {
  look: 'look again',
  open: 'can’t tell',
  clear: 'no mix-up found',
};
const count = (blocks: Block[], s: State) => blocks.filter((b) => b.state === s).length;

/** The record of a birth in one row: a box for every five minutes. `longest` puts births of different length on one scale. */
export function boxes(
  blocks: Block[],
  seconds: number,
  go?: (b: Block) => void,
  longest = seconds,
): HTMLElement {
  const row = h(go ? 'ol' : 'span', {
    class: blocks.length > 150 ? 'boxes many' : 'boxes',
    style: longest > seconds ? `width:${((seconds / longest) * 100).toFixed(2)}%` : null,
    ...(go ? { 'aria-label': 'The birth in boxes of five minutes' } : { 'aria-hidden': 'true' }),
  });
  for (const b of blocks) {
    const size = `flex-grow:${(b.to - b.from) / seconds}`;
    if (go)
      row.append(
        h(
          'li',
          { style: size },
          h('button', {
            type: 'button',
            class: `box ${b.state}`,
            'data-from': b.from,
            'aria-label': `${clock(b.from)} to ${clock(b.to)}: ${STATES[b.state]}`,
            onclick: () => go(b),
          }),
        ),
      );
    else row.append(h('i', { style: size, class: `box ${b.state}` }));
  }
  return row;
}

const NS = 'http://www.w3.org/2000/svg',
  piece = (tag: string, props: Record<string, string | number>) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v));
    return e;
  };
/** Hours under or above a picture of a whole birth: as many as fit without touching. */
export function hourMarks(row: HTMLElement, seconds: number): void {
  const w = row.clientWidth;
  row.replaceChildren();
  if (!w) return;
  const step =
    [600, 1800, 3600, 7200, 14400, 21600, 43200].find(
      (t) => (seconds / t) * 76 <= w && (t > 600 || seconds < 3600) && (t !== 1800 || seconds < 9000),
    ) ?? 86400;
  for (let t = 0; t < seconds - step * 0.2; t += step) {
    const e = h('span', {}, hours(t));
    row.append(e);
    e.style.left = `min(${((t / seconds) * 100).toFixed(3)}%, calc(100% - ${e.offsetWidth}px))`;
  } // in percent, so that they also fit on paper; the last one stays on the page
}

/** One birth on the sheet of all births: the line of the belt, black in the boxes the AI doubts. All births share one time scale. */
export class Sheet {
  readonly root = h('div', { class: 'sheet-row', 'aria-hidden': 'true' });
  private readonly pale = piece('svg', { class: 'pale' });
  private readonly dark = piece('svg', { class: 'dark' });
  private belt: Float32Array | null = null;
  private blocks: Block[] | null = null;
  private drawn = '';
  constructor(
    private readonly seconds: number,
    longest: number,
    open: (second: number) => void,
  ) {
    this.root.style.width = `${((seconds / longest) * 100).toFixed(3)}%`;
    this.root.append(this.pale, this.dark);
    this.root.addEventListener('click', (e) => {
      const r = this.root.getBoundingClientRect(),
        t = Math.max(0, Math.min(seconds - 1, Math.floor(((e.clientX - r.left) / r.width) * seconds)));
      open(t);
    });
  }
  trace(r: Recording): void {
    if (this.belt !== r.belt) {
      this.belt = r.belt;
      this.draw(true);
    }
  }
  ink(blocks: Block[]): void {
    this.blocks = blocks;
    this.draw(true);
  }
  draw(force = false): void {
    const w = Math.round(this.root.clientWidth),
      tall = this.root.clientHeight;
    if (!w || (!force && this.drawn === `${w} ${tall}`)) return;
    this.drawn = `${w} ${tall}`;
    const line = tall - 15,
      at = (s: number) => Math.round((s / this.seconds) * w),
      f: Frame = { from: 0, to: this.seconds, low: 45, high: 205, width: w, height: line },
      pale: Element[] = [
        piece('rect', { class: 'band', x: 0, y: y(f, 160), width: w, height: y(f, 110) - y(f, 160) }),
      ],
      dark: Element[] = [];
    for (const s of [this.pale, this.dark]) s.setAttribute('viewBox', `0 0 ${w} ${tall}`);
    // Blocks of one kind that follow each other share one path, so that the line has no seams.
    const runs: { from: number; to: number; look: boolean }[] = [];
    for (const b of this.blocks ?? [{ from: 0, to: this.seconds, state: 'clear' as const }]) {
      const look = b.state === 'look',
        last = runs.at(-1);
      if (last && last.look === look) last.to = b.to;
      else runs.push({ from: b.from, to: b.to, look });
    }
    if (this.belt)
      for (const r of runs) {
        const x0 = at(r.from),
          width = Math.max(1, at(r.to) - x0);
        (r.look ? dark : pale).push(
          piece('path', {
            transform: `translate(${x0})`,
            d: overviewPath(this.belt, { ...f, from: r.from, to: r.to, width }),
          }),
        );
      }
    for (const b of this.blocks ?? []) {
      const x0 = at(b.from) + 0.75,
        x1 = at(b.to) - 0.75;
      if (b.state === 'look')
        dark.push(piece('rect', { x: x0, y: tall - 8, width: Math.max(0.6, x1 - x0), height: 7 }));
      else if (b.state === 'open') {
        let d = '';
        for (let q = x0 + 1; q < x1 - 2; q += 5) d += `M${q.toFixed(1)} ${tall - 1}l4 -7`;
        pale.push(piece('path', { class: 'stripes', d: d || `M${x0} ${tall - 4}h0.8` }));
      }
    }
    this.pale.replaceChildren(...pale);
    this.dark.replaceChildren(...dark);
    if (this.blocks) this.root.classList.add('inked');
  }
}

const ALL = ['look', 'open', 'clear'] as const,
  MEANS: Record<State, string> = {
    look: 'For 15 seconds or more in total, the AI doubted the number: likely not the baby, or a low number that may be the mother’s pulse or a slow heart of the baby. Or a moment on the list, found while the mother’s sensor was working, reaches into it.',
    open: 'Too little to judge by, mostly because the mother’s sensor gave no number. A pulse taken by hand is not in the recording. A moment on the list that was found without her sensor can lie here too.',
    clear:
      'For a minute or more in total there was enough to judge by, the AI flagged fewer than 15 seconds while the mother’s sensor was working, and no moment on the list reaches into it. This is not a check of the baby’s health.',
  };
/** One stretch as a small picture, with a line at the second whose numbers stand beside it. The electrode is left out while the stretch is open. */
export function trace(r: Recording, m: { from: number; to: number }, at: number, open: boolean): SVGElement {
  const pad = Math.max(8, (44 - (m.to - m.from)) / 2),
    f: Frame = {
      from: Math.max(0, m.from - pad),
      to: Math.min(r.seconds, m.to + pad),
      low: 40,
      high: 190,
      width: 148,
      height: 46,
    },
    ns = 'http://www.w3.org/2000/svg';
  const add = (tag: string, props: Record<string, string | number>) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(props)) e.setAttribute(k, String(v));
      return e;
    },
    art = add('svg', { class: 'trace', viewBox: `0 0 ${f.width} ${f.height}`, 'aria-hidden': 'true' }),
    cx = x(f, at + 0.5);
  art.append(
    add('rect', { class: 'band', x: 0, y: y(f, 160), width: f.width, height: y(f, 110) - y(f, 160) }),
    add('rect', {
      class: 'moment',
      x: x(f, m.from),
      y: 0,
      width: x(f, m.to) - x(f, m.from),
      height: f.height,
    }),
    ...(open ? [] : [add('path', { class: 'baby', d: linePath(r.electrode, f, m.from, m.to) })]),
    add('path', { class: 'mother', d: linePath(r.mother, f) }),
    add('path', { class: 'screen', d: linePath(r.belt, f) }),
    add('line', { x1: cx, x2: cx, y1: 0, y2: f.height }),
  );
  return art;
}
/** The three kinds of box with their counts. */
export function tally(blocks: Block[]): HTMLElement {
  return h(
    'ul',
    { class: 'tally' },
    ...ALL.map((s) =>
      h(
        'li',
        {},
        h('i', { class: `box ${s}`, 'aria-hidden': 'true' }),
        h('b', {}, String(count(blocks, s))),
        ` ${STATES[s]}`,
      ),
    ),
  );
}
/** The same with what each one means, and how often it was right where an electrode could check. */
export function meanings(blocks: Block[], held?: Record<State, string>): HTMLElement {
  return h(
    'ul',
    { class: 'meanings' },
    ...ALL.map((s) =>
      h(
        'li',
        {},
        h(
          'p',
          {},
          h('i', { class: `box ${s}`, 'aria-hidden': 'true' }),
          h('b', {}, String(count(blocks, s))),
          ` ${STATES[s]}`,
        ),
        h('p', { class: 'quiet' }, MEANS[s], held && ` ${held[s]}`),
      ),
    ),
  );
}

/** The whole birth above its boxes. The bracket shows which stretch the plot below is showing. */
export class Whole {
  readonly root: HTMLElement;
  private readonly here = h('i', { class: 'here', 'aria-hidden': 'true' });
  private readonly art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly row: HTMLElement;
  private wide = 0;
  private showBaby = false;
  constructor(
    private readonly session: Session,
    readonly blocks: Block[],
    go: (b: Block) => void,
    seek: (second: number) => void,
    signal: AbortSignal,
  ) {
    this.row = boxes(blocks, session.recording.seconds, go);
    this.art.setAttribute('class', 'over');
    this.art.setAttribute('aria-hidden', 'true');
    this.art.setAttribute('preserveAspectRatio', 'none'); // on paper the row of boxes has another width
    const sky = h('div', { class: 'sky' }),
      n = session.recording.seconds;
    sky.append(this.art, this.here);
    // Where the electrode was recording, so that everyone sees which decisions can be checked. Its numbers stay hidden.
    const on = h('div', { class: 'checked', 'aria-hidden': 'true' });
    for (const [a, z] of pieces(session.recording.electrode, 0, n, 60)) {
      const e = h('i');
      e.style.left = `${(a / HZ / n) * 100}%`;
      e.style.width = `${((z - a) / HZ / n) * 100}%`;
      on.append(e);
    }
    this.root = h(
      'div',
      { class: 'whole' },
      sky,
      on,
      this.row,
      h('div', { class: 'hours', 'aria-hidden': 'true' }),
    );
    this.art.addEventListener('click', (e) =>
      seek(Math.floor((e.offsetX / this.art.clientWidth) * session.recording.seconds)),
    );
    const watch = new ResizeObserver(() => this.draw());
    watch.observe(this.root);
    signal.addEventListener('abort', () => watch.disconnect());
  }
  private draw(force = false): void {
    const w = this.art.clientWidth,
      hgt = this.art.clientHeight,
      s = this.session.recording;
    if (!w || (w === this.wide && !force)) return;
    this.wide = w;
    const f: Frame = { from: 0, to: s.seconds, low: 40, high: 230, width: w, height: hgt },
      path = (d: string, c: string) => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', d);
        p.setAttribute('class', c);
        return p;
      };
    this.art.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    const usual = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [k, v] of Object.entries({
      class: 'band',
      x: 0,
      y: y(f, 160),
      width: w,
      height: y(f, 110) - y(f, 160),
    }))
      usual.setAttribute(k, String(v));
    this.art.replaceChildren(
      usual,
      ...(this.showBaby ? [path(overviewPath(s.electrode, f), 'baby')] : []),
      path(overviewPath(s.belt, f), 'screen'),
    );
    hourMarks(this.root.querySelector('.hours')!, s.seconds);
  }
  /** Marks the stretch in view and the box it belongs to. */
  show(from: number, to: number, at: number, baby: boolean): void {
    const n = this.session.recording.seconds;
    this.here.style.left = `${(from / n) * 100}%`;
    this.here.style.width = `${((to - from) / n) * 100}%`;
    this.row.querySelectorAll<HTMLButtonElement>('.box').forEach((b, i) => {
      if (at >= this.blocks[i].from && at < this.blocks[i].to) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    if (baby !== this.showBaby) {
      this.showBaby = baby;
      this.draw(true);
    }
  }
}
