import type { Block } from '../core/record';
import { fits, LEAST, truthOf, type Check, type Decision, type Fit, type SlowHeart } from '../core/moments';
import { SLOW } from '../core/verdict';
import { clock } from './plot';
import type { Count } from './tail';

type BlockState = Block['state'];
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
  `${n} ${one}${n === 1 ? '' : /(s|x|ch)$/.test(one) ? 'es' : 's'}`;
export const listed = (all: string[]) =>
  all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
const upper = (t: string) => t[0].toUpperCase() + t.slice(1);
/** Moments by their numbers: "moments 1 to 3 and 6". */
export function moments(numbers: number[]): string {
  const runs: [number, number][] = [];
  for (const n of numbers) {
    const last = runs.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  // Two in a row are no stretch: "8 and 9".
  return `moment${numbers.length === 1 ? '' : 's'} ${listed(runs.flatMap(([a, z]) => (z > a + 1 ? [`${a} to ${z}`] : a === z ? [`${a}`] : [`${a}`, `${z}`])))}`;
}
/** A number and its unit stay on one line. */
const whole = (t: string) =>
  t.replace(/(\d) (min|s\b|second|beats)/g, '$1\u00a0$2').replace(/min (?=\d)/g, 'min\u00a0');

/** A few moments in one breath: "76 seconds together, the longest 27 seconds at 1:59:01 into the recording". */
const together = (all: { from: number; long: number }[], sum = all.reduce((n, m) => n + m.long, 0)) => {
  const most = all.reduce((a, b) => (b.long > a.long ? b : a));
  return `${all.length > 1 ? `${long(sum)} together, the longest ` : ''}${long(most.long)} at ${clock(most.from)} into the recording`;
};
/** What matters most: a slow heart behind a number of 110 or more. How slow it was stands in the table. Two moments can share seconds, so the seconds of all of them come counted once. */
export function hid(some: { from: number; long: number }[], seconds?: number): string {
  return some.length
    ? whole(
        `In ${some.length === 1 ? 'one moment' : many(some.length, 'moment')} the screen hid a slow heart: ${together(some, seconds)}.`,
      )
    : '';
}
/** The same for one moment, after the decision. Someone who has just read another number for one second learns that this one stands for many. */
export function slowThen(c: Check): string {
  if (c.slow < LEAST) return '';
  const rate = c.slowMost
    ? `mostly around ${c.slowAt}${c.slowLow && c.slowLow <= c.slowAt - 5 ? `, lowest ${c.slowLow}` : ''}`
    : c.slowLow
      ? `between ${c.slowLow} and ${c.slowHigh}`
      : `around ${c.slowAt}`;
  // Only what holds for all the wrong seconds is said of them all. A few that differ may be left out where the others are close together.
  const all = c.slow === c.wrong || (c.slowMost && c.slow >= c.wrong * 0.9);
  return whole(
    `${!all ? `In ${c.slow} of the ${c.wrong} wrong seconds the baby’s heart was slow` : c.wrong < c.read * 0.8 ? 'Where the number was wrong, the baby’s heart was slow' : 'The baby’s heart was slow in these seconds'}: ${rate}.`,
  );
}
/** Beside the question the AI asks about a low number. Without it, the AI would seem to know less than an alarm that rings. */
export const ONLY_ASKS = `Under ${SLOW} the AI asks instead of deciding, because a low number can also be a baby in trouble.`;
/** Below "possibly not the baby": the marks are drawn grey there, and "flagged none" would contradict the answer above it. */
export const onlyUnsure = (n: { seconds: number; unsure: number; alarm: number }): string =>
  `My AI was unsure in ${n.unsure === n.seconds ? `all ${n.seconds}` : `${n.unsure} of these ${n.seconds}`} seconds. In the births used for design, such marks were right one time in three. The simulated alarm ${n.alarm ? `rang in ${n.alarm}` : 'did not ring'}.`;
/** What the electrode says to a decision, in plain words. It can show that the number was wrong, not whose it was. If it gave a number in less than half of the moment's `length` seconds, or showed fewer than half of them wrong, it speaks only of the seconds it had. */
export function reply(d: Decision, c: Check, length: number): string {
  const says = truthOf(c);
  if (says === 'none')
    return c.read
      ? `The electrode gave a number in only ${long(c.read)}, too little to check it.`
      : 'The electrode gave no number here, so nothing can confirm it.';
  if (says === 'mixed') return 'The electrode does not settle it.';
  const fit = fits(d, c),
    partly = (d === 'changed' && fit === 'agrees') || (says === 'part' && c.wrong * 2 < c.read);
  if (c.read * 2 < length || (says === 'part' && !partly && c.wrong * 2 < length)) {
    const share = (n: number) => `in\u00a0${n}\u00a0of\u00a0${c.read}\u00a0seconds`,
      it =
        fit === 'open'
          ? 'Where the electrode could check, it says'
          : `The electrode ${fit} where it could check`;
    if (partly) return `${it}: partly the baby, partly not.`;
    return says === 'right'
      ? `${it}: the baby ${share(c.right)}. There the monitor was right.`
      : `${it}: not the baby ${share(c.wrong)}.`;
  }
  const it = `The electrode ${fit === 'open' ? 'says' : fit}`,
    much = says === 'wrong' ? 'this' : 'most of this';
  if (says === 'right') return `${it}: this was the baby. The monitor was right.`;
  if (partly) return `${it}: partly the baby, partly not.`;
  return fit === 'agrees'
    ? `${it} that ${much} was not the baby.`
    : fit === 'disagrees'
      ? `${it}: ${much} was not the baby.`
      : `${it}: ${says === 'wrong' ? '' : 'mostly '}not the baby.`;
}
/** How long the heart was slow in all, and how much of it the screen hid. */
export function slowInAll(s: SlowHeart): string {
  const loose = s.brief + s.near,
    behind = s.hidden + loose,
    where = [s.brief && 'in short pieces', s.near && 'within 20 beats of the baby’s number']
      .filter(Boolean)
      .join(' or ');
  if (!s.slow) return '';
  // The moments are named in the sentence above this one. The two times have to add up for the reader.
  const parts = !loose
    ? ', as named above'
    : s.hidden
      ? `: the ${brief(s.hidden)} above, and ${brief(loose)} ${where}`
      : `, ${where}`;
  return whole(
    `In all, the electrode measured a slow heart for ${long(s.slow)}. ${
      behind
        ? `The monitor showed ${SLOW} or more ${behind === s.slow ? 'all that time' : `for ${brief(behind)} of it`}${parts}.`
        : `The monitor never showed ${SLOW} or more then.`
    }`,
  );
}
/** What the monitor showed in all that time, for the note under the table. The parts add up to the whole, and parts without a second are left out. */
export function slowParts(s: SlowHeart): string {
  if (!s.slow) return '';
  const behind = s.hidden + s.brief + s.near,
    parts = [
      behind && `${SLOW} or more for ${long(behind)}`,
      s.low && `a slow number too for ${long(s.low)}`,
      s.none && `no number for ${long(s.none)}`,
    ].filter(Boolean) as string[];
  return whole(
    `The electrode gave a number for ${long(s.read)}. In the ${long(s.slow)} in which it was under 110, the monitor showed ${listed(parts)}.`,
  );
}
/** An open moment by its number on the list: whether its answers have been on the screen before, and whether the electrode can check it. */
export interface Open {
  n: number;
  known: boolean;
  can: boolean;
}
/** Beside the question where the mother's sensor gave no number. Someone who has just learned to compare the two numbers would look for the second one. */
export const ONLY_BELIEF =
  'The mother’s sensor gives no number here, so you can’t know this from the numbers alone. Say what you would believe. ';
/** Nothing is left that the visitor could decide without knowing it and that the electrode could check. */
export const stale = (open: Open[]): boolean =>
  open.some((m) => m.known) && !open.some((m) => !m.known && m.can);
/** Said once, where a review opens: what the visitor has seen already, what is new, and why it does not begin with moment 1. `mine`: it opens with their answer from the first page, so that one is not in `open`. `picked`: the address led to this moment, chosen by hand. */
export function opens(now: Open, mine: boolean, open: Open[], picked = false): string {
  const known = open.filter((m) => m.known),
    fresh = open.filter((m) => !m.known),
    names = (some: Open[]) => moments(some.map((m) => m.n)),
    them = (some: Open[]) => (some.length === 1 ? 'it' : 'them'),
    seen = known.length > 0 && `You have seen the answer${known.length === 1 ? '' : 's'} to ${names(known)}`;
  if (seen && stale(open))
    return `${seen}.${fresh.length ? ` ${upper(names(fresh))} ${fresh.length === 1 ? 'is' : 'are'} new, but no electrode can check ${them(fresh)}.` : ''}`;
  const first = picked ? now.n : Math.min(...[now, ...open].filter((m) => m.can).map((m) => m.n)),
    early = now.can ? open.filter((m) => m.n < first) : [],
    end = early.length > 0 && `${upper(names(early))} ${early.length === 1 ? 'comes' : 'come'} at the end`;
  if (mine)
    return [seen && `${seen}.`, end && `${end}, because no electrode can check ${them(early)}.`]
      .filter(Boolean)
      .join(' ');
  if (picked) return `This moment was picked by hand.${end ? ` ${end}.` : ''}`;
  if (seen) return `${seen}${end ? `, so we start with moment ${now.n}. ${end}` : ''}.`;
  return end ? `We start with moment ${now.n}, because the electrode can check it. ${end}.` : '';
}
/** How many of the `of` listed moments someone had seen the answers to when they decided. Their answers are no independent ones: `left` of them would have been compared with the electrode, and the record says that they are not. */
export const seenBefore = (n: number, of: number, left: number): string =>
  !n
    ? ''
    : `You had seen the ${of === 1 ? 'answer' : `answer${n === 1 ? '' : 's'} to ${n < of ? `${n === 1 ? 'one' : n} of the ${of}` : of === 2 ? 'both' : `all ${of}`} moments`} before you decided${!left ? '' : `, so ${of === 1 ? 'it is' : left === 1 ? 'one answer is' : `${left} answers are`} not compared with the electrode`}.`;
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
/** What the list leaves out: seconds the AI flagged or was unsure about, outside every listed moment. */
export function beyond(flagged: number, unsure: number, any: boolean): string {
  const about = (s: number) => (s < 120 ? long(s) : many(Math.round(s / 60), 'minute')),
    did = [flagged && `flagged ${long(flagged)}`, unsure && `was unsure for ${about(unsure)}`].filter(
      Boolean,
    );
  return whole(
    `${any ? 'Outside the listed moments the' : 'The'} AI ${did.length ? did.join(' and ') : 'flagged nothing'}.`,
  );
}
/** What the AI did with a moment on its own, and the simulated alarm beside it. Counted over the mix-up, or over the last minute where the monitor was right. */
export function without(wrong: boolean, n: Count): string {
  if (wrong)
    return `The mix-up lasted ${n.seconds} ${n.seconds === 1 ? 'second' : 'seconds'}. My AI caught ${n.flagged}, a simulated monitor alarm ${n.alarm}.`;
  const rang = n.alarm ? `rang in ${n.alarm}${n.falsely === n.alarm ? ', by mistake' : ''}` : 'stayed quiet',
    doubts = n.flagged + n.unsure;
  return `${
    doubts
      ? `My AI doubted the number in ${doubts} of the last ${n.seconds} seconds.`
      : `My AI found no mix-up in the last ${n.seconds} seconds.`
  } A simulated alarm ${rang}.`;
}
export type Guess = 'baby' | 'mother' | 'neither' | null;
/** The headline after the answer: it answers the question the page asked, for whoever was right and for whoever was not. `hers`: her pulse was close to the number on the screen. Otherwise it stays open whose heart that was. */
export function answered(guess: Guess, screen: number, wrong: boolean, hers: boolean): string {
  if (!wrong)
    return guess === 'baby'
      ? `You were right. ${screen} was the baby’s heart.`
      : guess === 'mother'
        ? `You took ${screen} for the mother’s heart. It was the baby’s.`
        : `This time the monitor was right. ${screen} was the baby’s heart.`;
  if (guess === 'baby' || !guess)
    return `${guess ? 'You' : 'The monitor'} took ${screen} for the baby’s heart. ${hers ? 'It was most likely the mother’s.' : 'The belt had lost the baby.'}`;
  if (guess === 'mother')
    return hers
      ? `You were right. ${screen} was most likely the mother’s heart.`
      : `${screen} was not the baby’s heart, but not clearly the mother’s either.`;
  return hers
    ? `${screen} was not the baby’s heart. It was most likely the mother’s.`
    : `You were right. ${screen} was not the baby’s heart, and not clearly the mother’s.`;
}
/** A small number as a word. */
export const spelled = (n: number): string =>
  ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);
/**
 * The end of the replay: what happened and who noticed first, and below it who kept doubting. Without motion nothing else of the replay is read, so it stands alone. `took` is how long the AI needed for its first flag.
 * It names no flags. The electrode could check only a part of these seconds, and beside a claim they would read as so many confirmed hits. They stand at their rows in the chart.
 */
export const stayed = (took: number, c: Count, seconds: number): [string, string, string] => [
  'It happened again. My AI kept doubting the number.',
  `The simulated alarm rang first. In this replay my AI took ${took} seconds, then doubted nearly every one.`,
  `The electrode could check ${c.read} of the ${seconds} shaded seconds.`,
];
/** The whole birth: what the black boxes mean, and below it how to read the others and what comes next. `seen` says how much of it had been on the screen before. */
export function boxes(n: Record<BlockState, number>, seen: string): string[] {
  return [
    n.look
      ? `In the ${n.look === 1 ? 'one black box' : `${n.look} black boxes`} my AI doubts whose heart was on the screen.`
      : 'My AI marks no part of this birth to look at again.',
    `${seen} Every box is five minutes.${n.clear ? ' White: no mix-up found.' : ''}${n.open ? ' Striped: my AI can’t tell.' : ''}`,
    ...(n.look ? ['Go through them moment by moment: you decide first, then my AI answers.'] : []),
  ];
}
