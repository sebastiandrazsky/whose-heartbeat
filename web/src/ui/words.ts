import { LEAST, type Check, type Fit, type SlowHeart } from '../core/moments';
import { clock } from './plot';

export const long = (s: number) =>
  s < 60
    ? `${s} ${s === 1 ? 'second' : 'seconds'}`
    : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim();
/** The same for a narrow column. */
export const brief = (s: number) =>
  long(s)
    .replace(/ seconds?$/, '\u00a0s')
    .replace(/(\d) (?=min|s\b)/g, '$1\u00a0');
export const many = (n: number, one: string) =>
  `${n} ${one}${n === 1 ? '' : /(s|ch)$/.test(one) ? 'es' : 's'}`;
export const listed = (all: string[]) =>
  all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
/** A number and its unit stay on one line. */
const whole = (t: string) =>
  t.replace(/(\d) (min|s\b|second|beats)/g, '$1\u00a0$2').replace(/min (?=\d)/g, 'min\u00a0');

/** A few stretches in one breath: "76 seconds together, the longest 27 seconds at 1:59:01 into the recording". */
const together = (all: { from: number; long: number }[]) => {
  const most = all.reduce((a, b) => (b.long > a.long ? b : a));
  return `${all.length > 1 ? `${long(all.reduce((n, m) => n + m.long, 0))} together, the longest ` : ''}${long(most.long)} at ${clock(most.from)} into the recording`;
};
/** What matters most: a slow heart behind a normal number. How slow it was stands in the table. */
export function hid(stretches: { from: number; long: number }[]): string {
  return stretches.length
    ? whole(
        `In ${stretches.length === 1 ? 'one stretch' : many(stretches.length, 'stretch')} a normal number hid a slow heart: ${together(stretches)}.`,
      )
    : '';
}
/** The same for one stretch, after the decision. Someone who has just read another number for one second learns that this one stands for many. */
export function slowThen(c: Check): string {
  if (c.slow < LEAST) return '';
  const rate = c.slowMost
    ? `mostly around ${c.slowAt}${c.slowLow && c.slowLow <= c.slowAt - 5 ? `, lowest ${c.slowLow}` : ''}`
    : c.slowLow
      ? `between ${c.slowLow} and ${c.slowHigh}`
      : `around ${c.slowAt}`;
  return whole(
    `${c.slow >= c.wrong * 0.8 ? 'The baby’s heart was slow in these seconds' : `In ${long(c.slow)} the baby’s heart was slow`}: ${rate}.`,
  );
}
/** How long the heart was slow in all, and how much of it a normal number hid. */
export function slowInAll(s: SlowHeart): string {
  const behind = s.hidden + s.brief + s.near;
  return s.slow
    ? whole(
        `In all, the electrode measured a slow heart for ${long(s.slow)}. ${behind === s.slow ? 'All that time the monitor showed a normal number.' : behind ? `For ${long(behind)} of that time the monitor showed a normal number.` : 'The monitor never showed a normal number then.'}`,
      )
    : '';
}
/** The rest of that count, for the note under the table. The parts add up to the whole, and parts without a second are left out. */
export function slowParts(s: SlowHeart): string {
  if (!s.slow) return '';
  const loose = s.brief + s.near,
    why = [s.brief && 'in short pieces', s.near && 'within 20 beats of the baby’s number']
      .filter(Boolean)
      .join(' or '),
    hidden = [
      s.hidden && `${long(s.hidden)} in the ${s.stretches === 1 ? 'stretch' : 'stretches'} named at the top`,
      loose && `${long(loose)} ${why}`,
    ].filter(Boolean),
    parts = [
      hidden.length && `a normal number for ${long(s.hidden + loose)} (${hidden.join(', ')})`,
      s.low && `a slow number too for ${long(s.low)}`,
      s.none && `no number for ${long(s.none)}`,
    ].filter(Boolean) as string[];
  return whole(
    `The electrode gave a number for ${long(s.read)}. In the ${long(s.slow)} in which it was under 110, the monitor showed ${listed(parts)}.`,
  );
}
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);
/** How the answers fit the electrode, so that nobody has to work it out from the table. An answer the electrode leaves open is not counted as wrong. */
export function agreed(
  { agrees, disagrees, open }: Record<Fit, number>,
  whose: 'yours' | 'example' | 'both',
  changed = false,
): string {
  const n = agrees + disagrees + open;
  if (!n) return '';
  const { one, some, every } = {
      yours: { one: 'your answer', some: `your ${n} answers`, every: 'your answers' },
      example: { one: 'the example answer', some: `the ${n} example answers`, every: 'the example answers' },
      both: { one: 'the answer', some: `these ${n} answers`, every: 'these answers' },
    }[whose],
    all = n === 1 ? one : `${n === 2 ? 'both' : `all ${n}`} of ${every}`;
  let said: string;
  if (agrees === n) said = `agrees with ${all}`;
  else if (open === n) return n === 1 ? `${upper(one)} stays open.` : `${upper(all)} stay open.`;
  else if (disagrees === n) said = n === 1 ? `disagrees with ${one}` : `agrees with none of ${some}`;
  else if (!open) said = `agrees with ${agrees} of ${some}`;
  else {
    const sides = [agrees && `agrees with ${agrees}`, disagrees && `disagrees with ${disagrees}`].filter(
      Boolean,
    );
    sides[0] += ` of ${some}`;
    said = `${sides.join(', ')}, and ${open} ${open === 1 ? 'stays' : 'stay'} open`;
  }
  return `It ${said}.${changed ? ' Where you changed an answer after that, the first one counts.' : ''}`;
}
/** Without an electrode the result is what the visitor decided. */
export function hers(moments: { from: number; to: number }[]): string {
  return moments.length
    ? whole(
        `In ${moments.length === 1 ? 'one moment' : many(moments.length, 'moment')} you decided that the number was the mother’s: ${together(moments.map((m) => ({ from: m.from, long: m.to - m.from })))}.`,
      )
    : '';
}
/** What the list leaves out: seconds the software flagged or was unsure about, outside every listed moment. */
export function beyond(flagged: number, unsure: number, any: boolean): string {
  const about = (s: number) => (s < 120 ? long(s) : many(Math.round(s / 60), 'minute')),
    did = [flagged && `flagged ${long(flagged)}`, unsure && `was unsure for ${about(unsure)}`].filter(
      Boolean,
    );
  return whole(
    `${any ? 'Outside the listed moments the' : 'The'} software ${did.length ? did.join(' and ') : 'flagged nothing'}. A mix-up can hide there too.`,
  );
}
