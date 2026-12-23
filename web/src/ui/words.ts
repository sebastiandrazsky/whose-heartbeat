import { LEAST, type Check, type SlowHeart } from '../core/moments';
import { clock } from './plot';

export const long = (s: number) =>
  s < 60
    ? `${s} ${s === 1 ? 'second' : 'seconds'}`
    : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim();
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
/** How long the heart was slow in all. The parts add up to the whole, and parts without a second are left out. */
export function slowInAll(s: SlowHeart): string {
  if (!s.slow) return '';
  const same = [
    s.low && `for ${long(s.low)} of that time the monitor showed a slow number too`,
    s.none && `for ${long(s.none)}${s.low ? ' it' : ' of that time the monitor'} showed none`,
  ].filter(Boolean) as string[];
  const rest = s.hidden + s.brief + s.near,
    loose = s.brief + s.near,
    why = [s.brief && 'in short pieces', s.near && 'within 20 beats of the baby’s number']
      .filter(Boolean)
      .join(' or ');
  const other = !rest
    ? ''
    : ` ${same.length ? 'For the other' : 'For'} ${long(rest)} it showed 110 or more${!s.hidden ? `, ${why}` : loose ? `: ${long(s.hidden)} in the ${s.stretches === 1 ? 'stretch' : 'stretches'} above, and ${long(loose)} ${why}` : `, in the ${s.stretches === 1 ? 'stretch' : 'stretches'} above`}.`;
  return whole(
    `${s.hidden && s.slow > s.hidden ? 'The heart was slow for longer than that. ' : ''}In all, the electrode measured under 110 for ${long(s.slow)} of the ${long(s.read)} in which it gave a number.${same.length ? ` ${same.join(', and ').replace(/^f/, 'F')}.` : ''}${other}`,
  );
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
