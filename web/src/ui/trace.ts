import type { Session } from '../core/session';
import { clock, linePath, stack, stretches, timeMarks, x, y, type Frame } from './plot';
import { h, run } from './dom';

const NS = 'http://www.w3.org/2000/svg';
type Attr = Record<string, string | number>;
const put = (e: Element, a: Attr) => {
  for (const k in a) e.setAttribute(k, String(a[k]));
};

export type Sensor = 'mother' | 'toco' | 'electrode';
/** A place on the chart that a numbered sentence beside it talks about. */
export interface Pin {
  n: number;
  at: number;
  /** Its height among the heart rates. Null: on the contractions. */ rate: number | null;
}
export interface Stretch {
  /** What is drawn. */ from: number;
  to: number;
  /** What someone has to judge. */ judge: [number, number];
  /** The second in which the second stage of labour begins, as the dataset notes it. Null where it says nothing. */ secondStage:
    number | null;
}

/** What the dataset says about the stage of labour, in one line above the chart. */
export function stageOf(s: Stretch): string {
  if (s.secondStage === null) return 'Stage of labour: not noted for this birth';
  const min = Math.round(Math.abs(s.judge[0] - s.secondStage) / 60),
    long = min < 1 ? 'less than a minute' : `${min} ${min === 1 ? 'minute' : 'minutes'}`;
  return s.judge[0] < s.secondStage
    ? `First stage of labour. The second (cervix fully open, until the birth) began ${long} later.`
    : `Second stage of labour (cervix fully open, until the birth). It began ${long} earlier.`;
}

/**
 * A few minutes of a birth with every line named where it ends: the monitor, the mother's pulse and the contractions.
 * The electrode, the AI and the alarm come only after a decision.
 */
export class Trace {
  readonly root: HTMLElement;
  private readonly art = document.createElementNS(NS, 'svg');
  private readonly watch: ResizeObserver;
  /** How far the electrode's line is drawn, from 0 to 1. */ private shown = 0;
  private answered = false;
  private pins: Pin[] = [];
  /** Sensors someone has taken away. */ gone = new Set<Sensor>();

  constructor(
    public session: Session,
    readonly stretch: Stretch,
    signal: AbortSignal,
    label: string,
  ) {
    this.art.setAttribute('role', 'img');
    this.art.setAttribute('aria-label', label);
    this.root = h('div', { class: 'curves' }, this.art);
    this.watch = new ResizeObserver(() => this.draw());
    this.watch.observe(this.root);
    signal.addEventListener('abort', () => this.watch.disconnect());
  }

  mark(pins: Pin[]): void {
    this.pins = pins;
    this.draw();
  }

  /** The electrode's line runs in from the left, and below it stands who noticed what. */
  async reveal(signal: AbortSignal, ms = 1100): Promise<void> {
    this.answered = true;
    await run(
      ms,
      (p) => {
        this.shown = 1 - (1 - p) ** 2;
        this.draw();
      },
      signal,
    );
  }

  stage(): string {
    return stageOf(this.stretch);
  }
  redraw(): void {
    this.draw();
  }

  private draw(): void {
    const width = this.root.clientWidth,
      height = this.root.clientHeight;
    if (!width || !height) return;
    const { from, to, judge } = this.stretch,
      r = this.session.recording,
      narrow = width < 700,
      left = narrow ? 34 : 44,
      right = narrow ? 74 : 168,
      top = 26,
      rows = this.answered ? (narrow ? 50 : 56) : 0,
      foot = 26,
      hills = narrow ? 46 : 58,
      floor = height - foot - rows,
      f: Frame = {
        from,
        to,
        low: 45,
        high: 190,
        width: width - left - right,
        height: floor - hills - top - 12,
      },
      X = (s: number) => left + x(f, s),
      Y = (v: number) => top + y(f, Math.max(f.low, Math.min(f.high, v)));
    const e = (tag: string, a: Attr, parent: Element = this.art, text = '') => {
      const n = document.createElementNS(NS, tag);
      put(n, a);
      if (text) n.textContent = text;
      parent.append(n);
      return n;
    };
    this.art.replaceChildren();
    put(this.art, { viewBox: `0 0 ${width} ${height}` });
    this.root.classList.toggle('narrow', narrow);
    const end = left + f.width;
    e('rect', { class: 'band', x: left, y: Y(160), width: f.width, height: Y(110) - Y(160) });
    e('rect', {
      class: 'judged',
      x: X(judge[0]),
      y: top - 4,
      width: X(judge[1]) - X(judge[0]),
      height: floor - top + 4,
    });
    for (const v of [160, 110, 60]) {
      if (v === 60) e('line', { class: 'rule', x1: left, x2: end, y1: Y(v), y2: Y(v) });
      e('text', { class: 'tick', x: left - 8, y: Y(v) + 4, 'text-anchor': 'end' }, this.art, String(v));
    }
    // The name of the band stands where no line runs: over or under it, at its left or its right end.
    const tight = f.width < 230,
      room = ((tight ? 86 : narrow ? 118 : 296) / f.width) * (to - from),
      busy = (a: number, low: number, high: number) =>
        [r.belt, r.mother, ...(this.answered ? [r.electrode] : [])].some((c) =>
          c.subarray(Math.floor(a) * 4, Math.ceil(a + room) * 4).some((v) => v > low && v < high),
        ),
      spot =
        (
          [
            [from, 160, 186],
            [from, 84, 110],
            [to - room, 160, 186],
            [to - room, 84, 110],
          ] as const
        ).find(([a, low, high]) => !busy(a, low, high)) ?? ([from, 160, 186] as const);
    e(
      'text',
      {
        class: 'tick',
        x: spot[0] === from ? left : end,
        y: spot[1] === 160 ? Y(160) - 7 : Y(110) + 18,
        'text-anchor': spot[0] === from ? 'start' : 'end',
      },
      this.art,
      tight ? 'Usual range' : narrow ? 'Usual for a baby' : 'Usual for a baby: 110 to 160 beats a minute',
    );
    for (const t of timeMarks(f, narrow ? 84 : 110))
      if (X(t) < end - 10)
        e('text', { class: 'tick', x: X(t), y: height - 6, 'text-anchor': 'middle' }, this.art, clock(t));
    // The contractions have no unit in the files, so they get no scale.
    let d = '';
    for (let i = from * 4; i < Math.min(r.toco.length, to * 4); i += 2)
      d += `${d ? 'L' : 'M'}${X(i / 4).toFixed(1)} ${(floor - Math.min(1, r.toco[i] / 100) * hills).toFixed(1)}`;
    if (d) {
      e('path', { class: 'hills', d: `${d}V${floor}H${left}Z` });
      e('path', { class: 'hills-edge', d });
    }
    const moved = { ...f },
      lines = e('g', { transform: `translate(${left},${top})` }),
      line = (cls: string, series: Float32Array, until = to) =>
        e('path', { class: cls, d: linePath(series, moved, from, until) }, lines);
    // A pulse of 240 is a sensor that has slipped. It would stand far above the chart.
    const mother = r.mother.map((v) => (v > f.high ? 0 : v));
    line('hers', mother);
    if (this.answered) line('baby', r.electrode, from + this.shown * (to - from));
    line('mother', mother);
    line('screen', r.belt);
    // Every line carries its name where it ends.
    const last = (series: Float32Array) => {
      for (let i = Math.min(series.length, to * 4) - 1; i >= from * 4; i--)
        if (series[i] > 0) return series[i];
      return 0;
    };
    const names = [
      { cls: 'screen', name: 'Monitor', long: 'Monitor (belt)', v: last(r.belt) },
      { cls: 'mother', name: 'Mother', long: 'Mother’s pulse', v: last(mother) },
      ...(this.answered && this.shown > 0.98
        ? [{ cls: 'baby', name: 'Baby', long: 'Baby (electrode)', v: last(r.electrode) }]
        : []),
    ]
      .filter((n) => n.v > 0)
      .sort((a, b) => b.v - a.v);
    const at = stack(
      names.map((n) => Y(n.v)),
      names.map(() => 11),
      top,
      floor - hills,
    );
    names.forEach((n, k) => {
      e('path', { class: 'lead', d: `M${end + 2} ${Y(n.v)}L${end + 10} ${at[k]}` });
      e('text', { class: `name ${n.cls}`, x: end + 14, y: at[k] + 5 }, this.art, narrow ? n.name : n.long);
    });
    if (this.gone.has('electrode') && this.answered)
      e(
        'text',
        { class: 'name none', x: end + 14, y: Y(60) + 5 },
        this.art,
        narrow ? 'No electrode' : 'Baby: no electrode',
      );
    if (!names.some((n) => n.cls === 'mother'))
      e(
        'text',
        { class: 'name mother none', x: end + 14, y: floor - hills - 6 },
        this.art,
        narrow ? 'No pulse' : 'Mother: no number',
      );
    e(
      'text',
      { class: 'name soft', x: end + 14, y: floor - 6 },
      this.art,
      narrow
        ? this.gone.has('toco')
          ? 'No contr.'
          : 'Contract.'
        : this.gone.has('toco')
          ? 'No contractions'
          : 'Contractions',
    );
    if (this.answered) {
      const drawn = this.session.drawn(),
        row = (n: number, name: string, is: (s: number) => string) => {
          const ry = floor + (narrow ? 15 : 17) + n * (narrow ? 20 : 22);
          e('line', { class: 'rule', x1: left, x2: end, y1: ry, y2: ry });
          for (const kind of ['likely', 'unclear'])
            for (const [a, z] of stretches(from, to, (s) => is(s) === kind))
              e('rect', {
                class: `mark-${kind}`,
                x: X(a),
                y: ry - (kind === 'likely' ? 6 : 2.5),
                width: Math.max(1.5, X(z) - X(a)),
                height: kind === 'likely' ? 12 : 5,
              });
          e('text', { class: 'name', x: end + 14, y: ry + 5 }, this.art, name);
        };
      row(0, narrow ? 'My AI' : 'My AI doubts it', (s) => drawn[s] ?? '');
      row(1, narrow ? 'Alarm' : 'Simulated alarm', (s) => (this.session.alarm[s] ? 'likely' : ''));
    }
    for (const p of this.pins) {
      const g = e('g', { class: 'pin' });
      const py = p.rate === null ? floor - hills * 0.5 : Y(p.rate);
      e('circle', { cx: X(p.at), cy: py, r: 12 }, g);
      e('text', { x: X(p.at), y: py + 5, 'text-anchor': 'middle' }, g, String(p.n));
    }
  }
}
