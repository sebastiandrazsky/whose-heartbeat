import type { Block, State } from '../core/record';
import { HZ } from '../core/recording';
import type { Session } from '../core/session';
import { h } from './dom';
import { clock, overviewPath, pieces, type Frame } from './plot';

export const STATES: Record<State, string> = { look: 'look again', apart: 'told apart', open: 'not told apart' };
const count = (blocks: Block[], s: State) => blocks.filter((b) => b.state === s).length;

/** The record of a birth in one row: a box for every five minutes. */
export function boxes(blocks: Block[], seconds: number, go?: (b: Block) => void): HTMLElement {
  const row = h(go ? 'ol' : 'span', { class: 'boxes', ...(go ? { 'aria-label': 'The birth in blocks of five minutes' } : { 'aria-hidden': 'true' }) });
  for (const b of blocks) {
    const size = `flex-grow:${(b.to - b.from) / seconds}`;
    if (go) row.append(h('li', { style: size }, h('button', { type: 'button', class: `box ${b.state}`, 'data-from': b.from, 'aria-label': `${clock(b.from)} to ${clock(b.to)}: ${STATES[b.state]}`, onclick: () => go(b) })));
    else row.append(h('i', { style: size, class: `box ${b.state}` }));
  }
  return row;
}

/** The three kinds of box with their counts. It explains the boxes and sums them up. */
export function tally(blocks: Block[]): HTMLElement {
  return h('ul', { class: 'tally' }, ...(['look', 'open', 'apart'] as const).map((s) => h('li', {}, h('i', { class: `box ${s}`, 'aria-hidden': 'true' }), h('b', {}, String(count(blocks, s))), ` ${STATES[s]}`)));
}

/** The whole birth above its boxes. The bracket shows which stretch the plot below is showing. */
export class Whole {
  readonly root: HTMLElement; private readonly here = h('i', { class: 'here', 'aria-hidden': 'true' }); private readonly art = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); private readonly row: HTMLElement; private wide = 0; private showBaby = false;
  constructor(private readonly session: Session, readonly blocks: Block[], go: (b: Block) => void, seek: (second: number) => void, signal: AbortSignal) {
    this.row = boxes(blocks, session.recording.seconds, go); this.art.setAttribute('class', 'over'); this.art.setAttribute('aria-hidden', 'true');
    const sky = h('div', { class: 'sky' }), n = session.recording.seconds; sky.append(this.art, this.here);
    // Where the electrode was recording, so that everyone sees which decisions can be checked. Its numbers stay hidden.
    const on = h('div', { class: 'checked', 'aria-hidden': 'true' }); for (const [a, z] of pieces(session.recording.electrode, 0, n, 60)) { const e = h('i'); e.style.left = `${(a / HZ / n) * 100}%`; e.style.width = `${((z - a) / HZ / n) * 100}%`; on.append(e); } this.root = h('div', { class: 'whole' }, sky, on, this.row, h('div', { class: 'hours', 'aria-hidden': 'true' }));
    this.art.addEventListener('click', (e) => seek(Math.floor((e.offsetX / this.art.clientWidth) * session.recording.seconds)));
    const watch = new ResizeObserver(() => this.draw()); watch.observe(this.root); signal.addEventListener('abort', () => watch.disconnect());
  }
  private draw(force = false): void {
    const w = this.art.clientWidth, hgt = this.art.clientHeight, s = this.session.recording; if (!w || (w === this.wide && !force)) return; this.wide = w;
    const f: Frame = { from: 0, to: s.seconds, low: 40, high: 230, width: w, height: hgt }, path = (d: string, c: string) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); p.setAttribute('class', c); return p; };
    this.art.setAttribute('viewBox', `0 0 ${w} ${hgt}`); this.art.replaceChildren(...(this.showBaby ? [path(overviewPath(s.electrode, f), 'baby')] : []), path(overviewPath(s.belt, f), 'screen'));
    const step = s.seconds / 3600 > 2.5 && w < 700 ? 3600 : 1800, hours = this.root.querySelector('.hours')!; hours.replaceChildren();
    for (let t = 0; t < s.seconds - step * 0.2; t += step) { const e = h('span', {}, t ? `${Math.floor(t / 3600) ? `${Math.floor(t / 3600)} h` : ''}${t % 3600 ? ` ${(t % 3600) / 60} min` : ''}`.trim() : '0'); e.style.left = `${(t / s.seconds) * 100}%`; hours.append(e); }
  }
  /** Marks the stretch in view and the box it belongs to. */
  show(from: number, to: number, at: number, baby: boolean): void {
    const n = this.session.recording.seconds; this.here.style.left = `${(from / n) * 100}%`; this.here.style.width = `${((to - from) / n) * 100}%`;
    this.row.querySelectorAll<HTMLButtonElement>('.box').forEach((b, i) => { if (at >= this.blocks[i].from && at < this.blocks[i].to) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    if (baby !== this.showBaby) { this.showBaby = baby; this.draw(true); }
  }
}
