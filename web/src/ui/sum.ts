import type { Store } from '../core/store';
import { h } from './dom';

export interface Rates {
  caught: number;
  cannot_tell: number;
  false_reassurance: number;
  danger_missed: number;
  false_flag: number;
  right_doubted: number;
  slow_baby_flagged: number;
  minutes: { wrong: number; danger: number; right: number; slow_baby: number };
}
export type Pair = [number, number];
interface Listed {
  births: number;
  checked: number;
  real: number;
}
/** How many moments on the list were real, in births an electrode could check. Everybody should know that before the first decision. The total alone would promise too much for a recording with few wrong numbers, so the group with the fewest stands beside it. */
export const howManyReal = (store: Store) =>
  store
    .json<{ 'locked births, moments on the list': Record<string, Listed> }>('ordinary_test')
    .then((t) => {
      const groups = t['locked births, moments on the list'];
      const [share, few] = Object.entries(groups)[0];
      return { every: groups.all, few, share };
    })
    .catch(() => null);
interface Block {
  rates: Record<string, Rates>;
  interval_95: Record<string, Record<string, Pair>>;
}
interface Same {
  false_flag: number;
  /** The limit of the alarm, in beats. */ alarm_tolerance: number;
  alarm_caught: number;
  model_caught: number;
  wrong_minutes: number;
}
export interface Group {
  births: number;
  model_caught: number;
  alarm_caught: number;
  model_false: number;
  alarm_false: number;
}
interface Birth {
  birth: string;
  wrong_s: number;
  model_caught_s: number;
  alarm_caught_s: number;
}
/** The saved result of the one test on the locked births, as `results/test.json` holds it. */
export interface Results {
  scored_at: string;
  revision: string;
  births: number;
  births_with_a_mixup: number;
  same_false_flags: Same[];
  same_false_flags_while_her_sensor_gives_a_number: Same[];
  same_false_flags_interval_95: {
    alarm_caught: Pair;
    model_caught: Pair;
    difference: Pair;
    births_where_more_was_caught_by: { model: number; alarm: number; equal: number };
  };
  by_birth: {
    median_birth: { births: number; model_caught: number; alarm_caught: number };
    without_largest: Group;
    mostly_wrong_births: Group;
    her_sensor_gave_no_number: number;
    births: Birth[];
  };
  events: Record<
    string,
    { events: number; caught: number; fresh: number; fresh_caught: number; median_delay_s: number }
  >;
  all: Block;
  'sensor on': Block;
  'sensor off': Block;
}
/** What became of every second in which the screen was wrong, and of every second in which it was right. The marks are those of the five-minute boxes. */
export function fates(rows: [string, Rates][]): HTMLElement {
  const bar = (what: string, flagged: number, doubted: number) => {
    const parts = [
      ['look', 'flagged', flagged],
      ['open', 'can’t tell', doubted],
      ['clear', 'passed', 1 - flagged - doubted],
    ] as const;
    return h(
      'div',
      { class: 'fate' },
      h('p', {}, what),
      h(
        'div',
        { class: 'parts', 'aria-hidden': 'true' },
        ...parts.map(([mark, , share]) =>
          share > 0 ? h('i', { class: `box ${mark}`, style: `flex-grow:${share}` }) : null,
        ),
      ),
      h(
        'p',
        { class: 'shares' },
        parts
          .filter(([, , share]) => share > 0)
          .map(([, word, share]) => `${pct(share)} ${word}`)
          .join(', '),
      ),
    );
  };
  return h(
    'figure',
    { class: 'fates' },
    ...rows.map(([name, r]) =>
      h(
        'div',
        { class: 'fate-row' },
        h('h4', {}, name),
        bar('Of the wrong seconds', r.caught, r.cannot_tell),
        bar('Of the correct seconds', r.false_flag, r.right_doubted),
      ),
    ),
  );
}
export const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The births in which the screen was wrong at all, the longest first. */
const wrongOnes = (r: Results) =>
  r.by_birth.births.filter((b) => b.wrong_s > 0).sort((a, b) => b.wrong_s - a.wrong_s);
/** How much the picture holds. */
export function howMuch(r: Results): string {
  const births = wrongOnes(r),
    none = r.births - births.length;
  return `The columns hold ${Math.round(r.same_false_flags[0].wrong_minutes)} minutes from ${births.length} births, up to ${Math.round(births[0].wrong_s / 60)} in one.${none ? ` In the other ${none} no checked second was wrong.` : ''}`;
}
/** The main result as one picture: all wrong seconds of the test laid side by side, one column for each birth, and black for what was found. */
export function allWrong(r: Results): HTMLElement {
  const births = wrongOnes(r),
    same = r.same_false_flags[0],
    minutes = (share = 1) => Math.round(same.wrong_minutes * share);
  const lane = (share: number, who: string, caught: (b: Birth) => number) =>
    h(
      'div',
      { class: 'lane' },
      h('p', {}, h('b', { class: 'n' }, pct(share)), h('span', {}, who)),
      h(
        'div',
        { class: 'columns', 'aria-hidden': 'true' },
        ...births.map((b) =>
          h(
            'i',
            { style: `flex-grow:${b.wrong_s}` },
            h('b', { style: `height:${((caught(b) / b.wrong_s) * 100).toFixed(1)}%` }),
          ),
        ),
      ),
    );
  return h(
    'figure',
    { class: 'all-wrong' },
    lane(
      same.model_caught,
      `My AI found ${minutes(same.model_caught)} of the ${minutes()} wrong minutes.`,
      (b) => b.model_caught_s,
    ),
    lane(
      same.alarm_caught,
      `A simulated monitor alarm found ${minutes(same.alarm_caught)}.`,
      (b) => b.alarm_caught_s,
    ),
    h(
      'figcaption',
      {},
      'Each column is one birth. The wider it is, the longer the monitor was wrong. Black was found, white was missed.',
    ),
  );
}
