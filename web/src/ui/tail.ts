import type { Session } from '../core/session';
import { h } from './dom';
import { RIGHT } from './instrument';
import { clock, linePath, stretches, timeMarks, x, type Frame } from './plot';
import { mix, piece, place, type Start } from './whole';

/** What the numbers of a longer stretch say, in seconds. */
export interface Count {
  seconds: number;
  /** Monitor and mother's sensor both gave a number, and how often they were within 10 beats. */ met: number;
  near: number;
  alarm: number;
  /** Seconds in which the alarm rang although the electrode agreed with the monitor. */ falsely: number;
  /** Drawn black and drawn grey. */ flagged: number;
  unsure: number;
  /** Monitor and electrode both gave a number, how often they were more than 20 beats apart, and how often less than 8. */ read: number;
  off: number;
  right: number;
  /** Of those, the seconds the AI flagged all the same. */ doubted: number;
}
export function count(s: Session, from: number, to: number): Count {
  const c: Count = {
      seconds: to - from,
      met: 0,
      near: 0,
      alarm: 0,
      falsely: 0,
      flagged: 0,
      unsure: 0,
      read: 0,
      off: 0,
      right: 0,
      doubted: 0,
    },
    drawn = s.drawn();
  for (let t = from; t < to; t++) {
    const n = s.numbers(t);
    if (s.alarm[t] === 1) {
      c.alarm++;
      if (n.baby && Math.abs(n.screen - n.baby) <= RIGHT) c.falsely++;
    }
    if (drawn[t] === 'likely') c.flagged++;
    else if (drawn[t] === 'unclear') c.unsure++;
    if (!n.screen) continue;
    if (n.mother) {
      c.met++;
      if (Math.abs(n.screen - n.mother) <= 10) c.near++;
    }
    if (n.baby) {
      c.read++;
      const apart = Math.abs(n.screen - n.baby);
      if (apart > 20) c.off++;
      else if (apart < 8) {
        c.right++;
        if (drawn[t] === 'likely') c.doubted++;
      }
    }
  }
  return c;
}

/** The second after the electrode's last number. */
export function silence(s: Session): number {
  const e = s.recording.electrode;
  let i = e.length - 1;
  while (i > 0 && !(e[i] > 0)) i--;
  return Math.floor(i / 4) + 1;
}

/** The last stretch the AI doubts, when it runs to the end of the recording and lasts three minutes or more. */
export function lastStretch(s: Session): [number, number] | null {
  const end = s.recording.seconds;
  let from = end;
  for (const m of s
    .moments()
    .filter((m) => m.sure)
    .reverse())
    if (from - m.to <= 10) from = m.from;
    else break;
  return end - from >= 180 ? [from, end] : null;
}

/** When a listening AI could have shown its first doubt about a stretch: never before the recording had run that far. */
export const spoken = (s: Session, from: number): number => s.at(from).knownAt;

/** Breaks a text into lines of at most so many letters. */
const wrapped = (t: string, letters: number): string[] =>
  t.split(' ').reduce<string[]>((lines, word) => {
    const last = lines.at(-1);
    if (last && last.length + word.length < letters) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
    return lines;
  }, []);

/** From one minute to the end of the recording. The chart draws together, `draw(1, …)`, and then time runs on: every line is drawn up to `pen`. */
export class Tail {
  readonly root = h('div', { class: 'whole-birth tail', 'aria-hidden': 'true' });
  private readonly art = piece('svg', {});
  private p = 0;
  private pen: number;
  private readonly watch: ResizeObserver;
  private readonly silent: number;
  private readonly deepest: number;
  /** The second in which the AI's first doubt about the stretch could have been on the screen. */ readonly word: number;
  /** What the electrode could say about the stretch before it fell silent. */ readonly checked: Count;
  private at0: Start = { left: 0, perSecond: 1, y160: 0, y110: 1, foot: 0 };
  constructor(
    private readonly session: Session,
    at: number,
    private readonly from: () => number,
    private readonly stretch: [number, number],
    private readonly start: () => Start,
    signal: AbortSignal,
  ) {
    this.pen = at + 1;
    this.root.append(this.art);
    this.watch = new ResizeObserver(() => this.draw(this.p, this.pen));
    this.watch.observe(this.root);
    signal.addEventListener('abort', () => this.watch.disconnect());
    this.silent = silence(session);
    this.deepest = session.numbers(this.silent - 1).baby;
    this.word = spoken(session, stretch[0]);
    this.checked = count(session, stretch[0], this.silent);
  }
  /** Where this picture stands, for the next one that begins on it. */
  readonly stands = (): Start => this.at0;

  draw(p: number, pen: number): void {
    this.p = p;
    this.pen = pen;
    const w = this.root.clientWidth,
      tall = this.root.clientHeight;
    if (!w || !tall) return;
    const r = this.session.recording,
      from = this.from(),
      end = place(this.root),
      narrow = w < 760,
      s0 = this.start(),
      e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
    const scale = s0.perSecond * (end.width / (r.seconds - from) / s0.perSecond) ** e,
      left = mix(s0.left, end.left, e),
      bar = 14,
      step = narrow ? 58 : 60,
      foot = tall - 34 - bar - step,
      top = narrow ? 74 : 62;
    const unit1 = (foot - (narrow ? 34 : 38) - top) / (172 - 52),
      y160 = mix(s0.y160, top + 12 * unit1, e),
      y110 = mix(s0.y110, top + 62 * unit1, e),
      unit = (y110 - y160) / 50,
      plot = w - left,
      f: Frame = {
        from,
        to: from + plot / scale,
        low: 0,
        high: 160 + y160 / unit,
        width: plot,
        height: y160 + 160 * unit,
      };
    const stop = Math.min(pen, f.to),
      rows = [mix(s0.foot - (narrow ? 48 : 30), foot, e), mix(s0.foot, foot + step, e)],
      y = (v: number) => y160 + (160 - v) * unit,
      [a, z] = this.stretch,
      done = pen >= r.seconds,
      x1 = Math.min(plot, x(f, r.seconds)),
      // While time runs, the AI answers as late as it would have in the birth room. Nothing is counted before the end.
      heard = done ? stop : Math.max(from, Math.min(stop, this.session.judged(pen) + 1)),
      c = done ? count(this.session, a, z) : null,
      drawn = this.session.drawn();
    this.at0 = { left, perSecond: scale, y160, y110, foot: rows[1] };
    const words = (t: string, props: Record<string, string | number>) => piece('text', props, t),
      g: Element[] = [piece('rect', { class: 'band', x: 0, y: y160, width: x1, height: y110 - y160 })];
    if (stop > a)
      g.push(
        piece('rect', {
          class: 'moment',
          x: x(f, a),
          y: y(172),
          width: x(f, Math.min(stop, z)) - x(f, a),
          height: rows[1] + bar - y(172),
        }),
      );
    g.push(
      piece('path', {
        class: 'baby',
        d: linePath(r.electrode, f, from, stop),
        'stroke-width': mix(narrow ? 8 : 11, narrow ? 4 : 6.5, e),
      }),
      piece('path', { class: 'hers', d: linePath(r.mother, f, from, stop), opacity: e }),
      piece('path', {
        class: 'screen',
        d: linePath(r.belt, f, from, stop),
        'stroke-width': mix(narrow ? 2.2 : 3, narrow ? 1.3 : 2, e),
      }),
      piece('path', { class: 'mother', d: linePath(r.mother, f, from, stop) }),
    );
    const say = p >= 1 ? 1 : 0,
      block = (t0: number, t1: number, k: 0 | 1, high: number, cls: string) =>
        g.push(
          piece('rect', {
            class: cls,
            x: x(f, t0),
            y: rows[k] + bar - high,
            width: Math.max(1, x(f, t1) - x(f, t0)),
            height: high,
          }),
        );
    for (const yy of rows)
      g.push(piece('line', { class: 'rule', x1: 0, x2: x1, y1: yy + bar, y2: yy + bar }));
    for (const [t0, t1] of stretches(from, stop, (s) => this.session.alarm[s] === 1))
      block(t0, t1, 0, bar, 'full');
    for (const [t0, t1] of stretches(from, heard, (s) => drawn[s] === 'unclear')) block(t0, t1, 1, 5, 'half');
    for (const [t0, t1] of stretches(from, heard, (s) => drawn[s] === 'likely'))
      block(t0, t1, 1, bar, 'full');
    if (say) {
      if (stop >= this.word) this.speaks(g, f, y(172), rows[1], bar, done ? x1 : 0, narrow);
      g.push(
        // The blue line climbs into these words where the picture is narrow. So they step aside or one line up.
        words(
          'Usual for a baby: 110 to 160',
          narrow ? { x: x1, y: y(172) - 8, 'text-anchor': 'end' } : { x: 0, y: y(172) - 8 },
        ),
        words(
          narrow
            ? 'Dotted on red: the mother’s pulse'
            : 'Black: the monitor. Dotted on red: the mother’s pulse. Blue: the baby’s electrode.',
          narrow
            ? { x: 0, y: y(172) - 28 }
            : { x: x1, y: y(172) - (w < 1180 ? 28 : 8), 'text-anchor': 'end' },
        ),
      );
      // The alarm rang first, but the AI's row begins further left. So it says that it marked these seconds looking back.
      const back = this.word - a,
        lanes: [string, string, string][] = [
          ['Simulated alarm', c ? `rang in ${c.alarm}` : '', ''],
          ['AI', c ? `flagged ${c.flagged}` : '', `, ${narrow ? '' : 'the first '}${back} looking back`],
        ];
      lanes.forEach(([who, did, note], k) => {
        const t = words('', { class: 'row', x: 0, y: rows[k] - 7 }),
          b = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
        b.setAttribute('class', 'who');
        b.textContent = c ? `${who}: ` : who;
        t.append(
          b,
          c
            ? `${did} of ${narrow ? '' : 'the '}${c.seconds}${narrow ? '' : ' shaded'} ${w < 350 ? 's' : 'seconds'}${note}`
            : '',
        );
        g.push(t);
      });
      if (stop > this.silent + 25) {
        const px = x(f, this.silent),
          py = Math.min(y(Math.min(this.deepest, 70)) + 6, y110 + (rows[0] - y110) * 0.55),
          { read, off, right } = this.checked;
        if (narrow) {
          g.push(
            words('The electrode falls silent.', { class: 'blue', x: Math.min(px + 10, x1 - 168), y: py }),
          );
          // Beside the lines there is no room for its count on a phone, so it stands above them.
          if (c)
            g.push(
              words(
                w < 350
                  ? `${read} s checked: ${off} wrong, ${right} right`
                  : `Checked: ${read} s, screen wrong in ${off}, right in ${right}`,
                { class: 'blue', x: 0, y: y(172) - 48 },
              ),
            );
        } else {
          // The room for its count is kept from the start, so that nothing moves when it comes.
          const [silent, checked] = [
              ['Here the electrode falls silent.'],
              [
                `It could check ${read} of the ${z - a} shaded seconds.`,
                `The screen was wrong in ${off} and right in ${right}.`,
              ],
            ].map((all) => all.flatMap((t) => wrapped(t, (x1 - px - 10) / 8))),
            first = Math.min(py, rows[0] - 32 - 21 * (silent.length + checked.length - 1));
          [...silent, ...(c ? checked : [])].forEach((t, k) =>
            g.push(words(t, { class: 'blue', x: px + 10, y: first + 21 * k })),
          );
        }
      }
    }
    for (const t of timeMarks({ ...f, to: r.seconds, width: x(f, r.seconds) }, narrow ? 84 : 110)) {
      const px = x(f, t);
      if (px > plot - 20) break;
      g.push(
        piece(
          'text',
          { x: px, y: rows[1] + bar + 22, 'text-anchor': px < 24 ? 'start' : 'middle' },
          clock(t),
        ),
      );
    }
    g.push(
      piece('line', {
        class: 'cursor',
        x1: x(f, Math.min(stop, r.seconds)),
        x2: x(f, Math.min(stop, r.seconds)),
        y1: y(172),
        y2: rows[1] + bar,
        opacity: done ? 0 : 1,
      }),
    );
    this.art.setAttribute('viewBox', `${-left} 0 ${w} ${tall}`);
    const inner = piece('g', {});
    inner.append(...g);
    this.art.replaceChildren(inner);
    this.root.style.setProperty('--from', `${left - 6}px`);
  }

  /** The line at which the AI could have spoken. At the end an arrow says how long the recording ran on from there. */
  private speaks(
    g: Element[],
    f: Frame,
    top: number,
    row: number,
    bar: number,
    end: number,
    narrow: boolean,
  ): void {
    const at = x(f, this.word),
      left = this.session.recording.seconds - this.word,
      y = row - (narrow ? 33 : 32),
      words = `${narrow ? '' : 'After this flag the '}recording ran on ${narrow ? '' : 'for '}${Math.floor(left / 60)} min ${left % 60} s`,
      middle = (at + end) / 2,
      room = words.length * 3.6 + 8;
    g.push(
      piece('line', { class: 'word', x1: at, x2: at, y1: top, y2: row + bar }),
      piece('circle', { class: 'word', cx: at, cy: y, r: narrow ? 4.5 : 6 }),
    );
    if (end)
      g.push(
        // The arrow leaves room for its words.
        piece('path', {
          class: 'to-come',
          d: `M${at + 12} ${y}H${middle - room}M${middle + room} ${y}H${end - 1}m-8 -5l8 5l-8 5`,
        }),
        piece('text', { class: 'to-come', x: middle, y: y + 5, 'text-anchor': 'middle' }, words),
      );
  }
}
