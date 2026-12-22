import { HZ } from '../core/recording';

/** Pure geometry for every chart in the app: time and heart rate in, SVG path data out. Real gaps stay gaps. */
export interface Frame {
  from: number;
  to: number;
  low: number;
  high: number;
  width: number;
  height: number;
}
export const x = (f: Frame, second: number): number => ((second - f.from) / (f.to - f.from)) * f.width;
export const y = (f: Frame, rate: number): number => ((f.high - rate) / (f.high - f.low)) * f.height;

/** Stretches without a gap, as sample indexes. A gap shorter than `bridge` seconds is a missed beat, not a silence. */
export function pieces(series: Float32Array, from: number, to: number, bridge = 1.5): [number, number][] {
  const a = Math.max(0, Math.floor(from * HZ)),
    z = Math.min(series.length, Math.ceil(to * HZ)),
    out: [number, number][] = [];
  let start = -1,
    last = -1;
  for (let i = a; i < z; i++) {
    if (!(series[i] > 0)) continue;
    if (start >= 0 && i - last > bridge * HZ) {
      out.push([start, last]);
      start = i;
    }
    if (start < 0) start = i;
    last = i;
  }
  if (start >= 0) out.push([start, last]);
  return out;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** One line in full detail. A lone sample becomes a dot, because a path of one point draws nothing. */
export function linePath(series: Float32Array, f: Frame, from = f.from, to = f.to): string {
  let d = '';
  for (const [a, z] of pieces(series, from, to)) {
    let pen = 'M';
    for (let i = a; i <= z; i++)
      if (series[i] > 0) {
        d += `${pen}${r1(x(f, i / HZ))} ${r1(y(f, series[i]))}`;
        pen = 'L';
      }
    if (a === z) d += 'h0.1';
  }
  return d;
}

/** Hours of recording in a narrow strip: every pixel column spans the lowest to the highest value in it, so no short event is lost. */
export function overviewPath(series: Float32Array, f: Frame): string {
  const columns = Math.max(1, Math.round(f.width)),
    per = ((f.to - f.from) * HZ) / columns;
  let d = '',
    open = false;
  for (let c = 0; c < columns; c++) {
    let lo = Infinity,
      hi = -Infinity;
    for (
      let i = Math.floor(f.from * HZ + c * per),
        z = Math.min(series.length, Math.max(i + 1, Math.floor(f.from * HZ + (c + 1) * per)));
      i < z;
      i++
    )
      if (series[i] > 0) {
        if (series[i] < lo) lo = series[i];
        if (series[i] > hi) hi = series[i];
      }
    if (hi < 0) {
      open = false;
      continue;
    }
    d += `${open ? 'L' : 'M'}${c} ${r1(y(f, hi))}L${c} ${r1(Math.max(y(f, lo), y(f, hi) + 0.8))}`;
    open = true;
  }
  return d;
}

/** Seconds for which `is` holds, as stretches [from, to). Stretches closer than `join` seconds become one. */
export function stretches(
  from: number,
  to: number,
  is: (second: number) => boolean,
  join = 0,
): [number, number][] {
  const out: [number, number][] = [];
  for (let s = Math.floor(from); s < to; s++) {
    if (!is(s)) continue;
    const last = out.at(-1);
    if (last && s - last[1] <= join) last[1] = s + 1;
    else out.push([s, s + 1]);
  }
  return out;
}

/** Round time marks: at least `least` pixels apart. */
export function timeMarks(f: Frame, least = 90): number[] {
  const step =
      [5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200].find(
        (s) => (s / (f.to - f.from)) * f.width >= least,
      ) ?? 14400,
    out: number[] = [];
  for (let t = Math.ceil(f.from / step) * step; t <= f.to; t += step) out.push(t);
  return out;
}

/** 1 h 30 min. For pictures of whole births. */
export const hours = (t: number): string =>
  t
    ? `${t >= 3600 ? `${Math.floor(t / 3600)} h` : ''}${t % 3600 ? ` ${Math.round((t % 3600) / 60)} min` : ''}`.trim()
    : '0';

/** 1:59:10, or 9:05 in the first hour. The whole app writes time in this one way. */
export function clock(second: number): string {
  const s = Math.max(0, Math.floor(second)),
    two = (n: number) => String(n).padStart(2, '0'),
    h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/**
 * Places labels in a fixed order, each as near to its own line as the others allow. `want` are the heights of the lines from top to bottom,
 * `half` the half heights of the labels. Labels that would overlap move together and share the shift.
 */
export function stack(want: number[], half: number[], low: number, high: number): number[] {
  const offset: number[] = [];
  want.forEach((_, i) => offset.push(i ? offset[i - 1] + half[i - 1] + half[i] : 0));
  const groups: { sum: number; n: number }[] = [];
  want.forEach((w, i) => {
    let g = { sum: w - offset[i], n: 1 };
    while (groups.length && groups.at(-1)!.sum / groups.at(-1)!.n > g.sum / g.n) {
      const p = groups.pop()!;
      g = { sum: p.sum + g.sum, n: p.n + g.n };
    }
    groups.push(g);
  });
  const top = low + half[0],
    bottom = Math.max(top, high - half.at(-1)! - offset.at(-1)!);
  return groups
    .flatMap((g) => Array<number>(g.n).fill(Math.max(top, Math.min(bottom, g.sum / g.n))))
    .map((v, i) => v + offset[i]);
}
