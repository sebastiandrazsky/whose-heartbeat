import '../evidence.css';
import { HOLD_SECONDS } from '../core/recording';
import type { Store } from '../core/store';
import { h } from './dom';
import { allWrong, fates, howMuch, pct, type Group, type Pair, type Rates, type Results } from './sum';

interface Late {
  late_by_s: number;
  false_flag: number;
  alarm_caught: number;
  model_caught: number;
}
interface Cell {
  blocks: number;
  with_a_mixup: number;
}
type Boxes = Record<'look again' | 'told apart' | 'not told apart', Cell>;
interface Experiments {
  births: number;
  late_finger_clip: Late[];
  five_minute_record: { model: Boxes; alarm: Boxes };
  a_flag_is_right: Record<string, { share_right: number }>;
  where_the_gain_is: {
    false_flag: number;
    at_one_percent_false_flags: number;
    wrong_seconds: Record<string, { share_of_wrong: number; alarm_caught: number; model_caught: number }>;
    manual_rule: { caught: number };
  };
}
interface Opponents {
  births: number;
  rules_tried: unknown[];
  same_false_flags: {
    false_flag: number;
    caught: { 'Patient rule': number; 'Decision trees': number; 'This model': number };
  }[];
  looking_both_ways: {
    settings: { half_window: number };
    tried: unknown[];
    same_false_flags: { caught: { 'Rule that looks both ways': number } }[];
  };
}

const ALARM = 'Simulated monitor alarm',
  MODEL = 'This model' as const,
  REMINDER = "Simulated alarm plus 'her sensor is off' reminder";
const SMALL = ['none', 'one', 'two', 'three', 'four', 'five'];
/** The nearest simple fraction in words: 117 of 170 is two in three. */
function roughly({ real, checked }: { real: number; checked: number }): string {
  let best = [0, 1];
  for (let of = 2; of < SMALL.length; of++)
    for (let n = 1; n < of; n++)
      if (Math.abs(n / of - real / checked) < Math.abs(best[0] / best[1] - real / checked)) best = [n, of];
  return `about ${SMALL[best[0]]} in ${SMALL[best[1]]}`;
}
const one = (v: number) => `${(v * 100).toFixed(1)}%`;
const link = (href: string, text: string) =>
  h('a', { href, ...(href.startsWith('#') ? {} : { rel: 'noreferrer' }) }, text);

interface Row {
  name: string;
  note?: string;
  alarm: number;
  model: number;
  alarmRange?: Pair;
  modelRange?: Pair;
  cost: string;
}

/** One row for each comparison, all on the same axis from 0 to 100%. The numbers stand in the row, so nothing has to be read off the drawing. */
function comparison(
  caption: string,
  rows: Row[],
  against = 'Alarm',
  cost = 'Correct seconds flagged by mistake',
): HTMLElement {
  const place = (v: number) => `left:${(v * 100).toFixed(2)}%`,
    span = (r?: Pair) => r && `left:${(r[0] * 100).toFixed(2)}%;width:${((r[1] - r[0]) * 100).toFixed(2)}%`;
  const line = (r: Row) =>
    h(
      'div',
      { class: 'scale', 'aria-hidden': 'true' },
      r.alarmRange && h('i', { class: 'range alarm', style: span(r.alarmRange) }),
      r.modelRange && h('i', { class: 'range model', style: span(r.modelRange) }),
      h('i', {
        class: 'lead',
        style: `left:${(Math.min(r.alarm, r.model) * 100).toFixed(2)}%;width:${(Math.abs(r.model - r.alarm) * 100).toFixed(2)}%`,
      }),
      h('i', { class: 'point alarm', style: place(r.alarm) }),
      h('i', { class: 'point model', style: place(r.model) }),
    );
  /** The dot of the line, so that nobody has to guess which one is the AI. */
  const dot = (who: 'alarm' | 'model') => h('i', { class: `dot ${who}`, 'aria-hidden': 'true' }),
    /** On a phone the head of the table is gone, and every number carries its name. */
    named = (who: 'alarm' | 'model', name: string) => h('span', { class: 'named' }, dot(who), name);
  const said = (v: number, r?: Pair) => [
    h('strong', {}, pct(v)),
    r && h('span', { class: 'between' }, ` ${Math.round(r[0] * 100)} to ${Math.round(r[1] * 100)}`),
  ];
  return h(
    'table',
    { class: 'compare' },
    h('caption', {}, caption),
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { scope: 'col' }, 'Measured on'),
        h('th', { scope: 'col', class: 'number' }, dot('alarm'), against),
        h('th', { scope: 'col', class: 'number' }, dot('model'), 'AI'),
        h(
          'th',
          { scope: 'col', class: 'axis' },
          h('span', { 'aria-hidden': 'true' }, '0%'),
          h('span', { 'aria-hidden': 'true' }, '50%'),
          h('span', { 'aria-hidden': 'true' }, '100%'),
          h('span', { class: 'unseen' }, 'The same shares as a line'),
        ),
        h('th', { scope: 'col', class: 'cost' }, cost),
      ),
    ),
    h(
      'tbody',
      {},
      ...rows.map((r) =>
        h(
          'tr',
          {},
          h('th', { scope: 'row' }, r.name, r.note && h('span', { class: 'note' }, r.note)),
          h('td', { class: 'number' }, named('alarm', against), ...said(r.alarm, r.alarmRange)),
          h('td', { class: 'number model' }, named('model', 'AI'), ...said(r.model, r.modelRange)),
          h('td', { class: 'axis' }, line(r)),
          h('td', { class: 'cost', 'data-name': cost }, r.cost),
        ),
      ),
    ),
  );
}

/** Counted from the recorded numbers after the test. No network was run for it. */
interface Counts {
  'locked births': { wrong_seconds_near_the_mother: number; false_alarms_with_both_hearts_alike: number };
  'design births, blocks the alarm clears': Record<
    'until her sensor was silent for a minute',
    { blocks: number; with_a_mixup: number }
  >;
}

interface Listed {
  births: number;
  hours: number;
  moments: number;
  checked: number;
  real: number;
  never_wrong: number;
  /** Without the moments found while the mother's sensor was silent. The review adds those only when somebody asks. */
  with_her_sensor: { checked: number; real: number };
}
interface Fate {
  flagged: number;
  cannot_tell: number;
  passed: number;
}
type ByNumber = Record<
  'under 110' | '110 or more',
  {
    share_of_wrong: number;
    alarm_caught: number;
    model_caught: number;
    share_of_all_the_model_caught: number;
  }
>;
/** What the one result on the test births consists of. Counted after the test from the same networks with the same settings. */
interface OnTest {
  'locked births, moments on the list': Record<string, Listed>;
  'locked births, without seconds with both hearts alike': {
    right_seconds: number;
    alarm_false_seconds: number;
    alarm_caught: number;
    model_caught_at_the_alarms_share: number;
    model_false_seconds_for_as_much: number;
    model_caught_at_one_percent: number;
  };
  'locked births, wrong seconds by the number on the screen': ByNumber;
  'locked births, a normal number over a slow heart': Record<string, Fate>;
  'locked births, when the answer to a caught stretch came': {
    shortest_delay_s: number;
    'after 30 seconds without a wrong number': { caught: number; answered_after_the_end: number };
  };
  'locked births, at 1% false flags': { model_caught: number };
}
/** The other methods on the test births, run later and outside the plan with the settings from the design births. */
interface OpponentsOnTest {
  same_false_flags: { caught: { 'Patient rule': number; 'Decision trees': number; 'This model': number } }[];
  model_minus: { 'Patient rule': Pair; 'Decision trees': Pair };
}

/** Counted after the test as well: births with few wrong numbers, the moments on the list, and what is left without the seconds nobody can judge. The first group has the fewest wrong numbers, and its name says how few. */
interface Ordinary {
  'locked births': Record<string, Group & { share_of_all_the_model_caught: number }>;
  'design births, moments on the list': Record<string, Listed>;
  'design births, close to a line across a gap in her pulse': {
    share_of_wrong: number;
    model_caught: number;
    model_false: number;
  };
  'design births, wrong seconds by the number on the screen': ByNumber;
  'design births, a normal number over a slow heart': Record<string, Fate>;
}

export async function resultsView(
  root: HTMLElement,
  store: Store,
  signal: AbortSignal,
  asked: URLSearchParams,
): Promise<void> {
  const [r, tried, extra, lille, recorded, ordinary, short, onTest, others, slow] = await Promise.all([
    store.json<Results>('test'),
    store.json<Opponents>('opponents'),
    store.json<Experiments>('experiments'),
    store.json<{ published_caught: number }>('published_network'),
    store.json<Counts>('counts'),
    store.json<Ordinary>('ordinary'),
    store.json<Pick<Results, 'same_false_flags'>>('dev_short_memory'),
    store.json<OnTest>('ordinary_test'),
    store.json<OpponentsOnTest>('opponents_test'),
    store.json<{ 'locked births': { 'This model': { cannot_tell: number; passed: number } } }>('slow_hearts'),
  ]);
  if (signal.aborted) return;
  const [same, five] = r.same_false_flags,
    sure = r.same_false_flags_interval_95,
    by = sure.births_where_more_was_caught_by,
    her = r.same_false_flags_while_her_sensor_gives_a_number[0],
    each = r.by_birth;
  const on = r['sensor on'],
    silent = r['sensor off'],
    m = r.all.rates[MODEL],
    a = r.all.rates[ALARM],
    reminder = r.all.rates[REMINDER],
    events = [r.events[ALARM], r.events[MODEL]],
    ahead = tried.looking_both_ways,
    dev = tried.same_false_flags[0],
    there = others.same_false_flags[0].caught;
  // How often a quiet answer is wrong: wrong seconds let through, as a share of all seconds let through.
  const quiet = (x: Rates) =>
    (x.false_reassurance * x.minutes.wrong) /
    (x.false_reassurance * x.minutes.wrong + (1 - x.false_flag - x.right_doubted) * x.minutes.right);
  const right = (x: Rates) =>
    (x.caught * x.minutes.wrong) / (x.caught * x.minutes.wrong + x.false_flag * x.minutes.right);
  const both = (x: number, y: number) => `Alarm ${one(x)}, AI ${one(y)}`,
    [now, late] = [extra.late_finger_clip[0], extra.late_finger_clip.at(-1)!];
  // The birth in the demo in which the AI missed the largest share of a long mix-up.
  const mute = r.by_birth.births.find((b) => b.birth === 'b128')!;
  const lists = ordinary['design births, moments on the list'],
    [least] = Object.keys(lists),
    [few, every] = [lists[least], lists.all],
    listed = onTest['locked births, moments on the list'],
    calm = listed[least],
    /** The births that are not among those with few wrong numbers. */
    rest = {
      births: listed.all.births - calm.births,
      checked: listed.all.checked - calm.checked,
      real: listed.all.real - calm.real,
    },
    rare = ordinary['locked births'][least],
    clear = onTest['locked births, without seconds with both hearts alike'],
    gap = ordinary['design births, close to a line across a gap in her pulse'],
    shown = onTest['locked births, wrong seconds by the number on the screen'],
    shownThere = ordinary['design births, wrong seconds by the number on the screen'],
    came = onTest['locked births, when the answer to a caught stretch came'],
    hidden = onTest['locked births, a normal number over a slow heart'],
    hiddenThere = ordinary['design births, a normal number over a slow heart'][MODEL],
    than = others.model_minus,
    points = ([low, high]: Pair) => `between ${Math.round(low * 100)} and ${Math.round(high * 100)} points`,
    fresh = came['after 30 seconds without a wrong number'],
    /** From a second to the end of the wait for its answer, as in the replay on the first page. */
    first = store.delay + HOLD_SECONDS + 1;
  const gain = extra.where_the_gain_is,
    day = new Date(r.scored_at).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    p = (...t: (Node | string)[]) => h('p', {}, ...t);

  const marks = (who: 'model' | 'alarm') => {
      const x = extra.five_minute_record[who];
      return { look: x['look again'], clear: x['told apart'], open: x['not told apart'] };
    },
    ours = marks('model'),
    theirs = marks('alarm'),
    of = (c: Cell) => `${c.with_a_mixup} of ${c.blocks}`;
  /** One line of the list below: closed, its title says the result. An address with `?part=` opens it. */
  const fold = (part: string, title: string, ...body: Node[]) =>
      h('details', { class: 'fold', id: `part-${part}` }, h('summary', {}, h('h3', {}, title)), ...body),
    /** A link to one of these lines. The address changes, and `openPart` does the rest. If it is there already, nothing changes, so the click has to do it. */
    toPart = (part: string, text: string) =>
      h(
        'a',
        {
          href: `#evidence?part=${part}`,
          onclick: () => {
            if (location.hash === `#evidence?part=${part}`) openPart(root, part);
          },
        },
        text,
      ),
    fault = (what: string, ...more: (Node | string)[]) =>
      h('div', {}, h('dt', {}, what), h('dd', {}, ...more)),
    wrongest = each.mostly_wrong_births,
    groups = ordinary['locked births'],
    [, middle, most] = Object.keys(groups);

  root.replaceChildren(
    h(
      'article',
      { class: 'evidence part' },
      h(
        'header',
        {},
        h('h1', {}, 'My AI found almost twice as many of the monitor’s wrong minutes as a simulated alarm.'),
        h(
          'p',
          { class: 'lede' },
          `Tested once, on ${r.births} birth recordings it had never seen. A sensor on the baby’s head (electrode) showed what was true. For ${Math.round(same.wrong_minutes)} minutes the monitor was wrong.`,
        ),
      ),
      allWrong(r),
      h(
        'div',
        { class: 'claims' },
        h(
          'section',
          {},
          h(
            'h2',
            {},
            `By mistake it flags about ${Math.round(same.false_flag * 60)} seconds in every minute the monitor was right.`,
          ),
          p(
            `That is ${one(same.false_flag)}, as many as the simulated alarm. On this site my AI is set to ask more often: it finds ${pct(m.caught)}, flags ${one(m.false_flag)} by mistake and says “can’t tell” in ${pct(m.right_doubted)}. The electrode could check ${listed.all.checked} moments of its list: ${listed.all.real} were real, ${roughly(listed.all)}.`,
          ),
        ),
        h(
          'section',
          {},
          h(
            'h2',
            {},
            `Where the monitor was almost always right, most of my AI’s hints were false: ${calm.checked - calm.real} of ${calm.checked}.`,
          ),
          p(
            `These are the ${calm.births} births with ${least} of the checked time wrong. In the others ${rest.real} of ${rest.checked} were real. So it looks back, where a person has time to check each hint, and is not yet a live alarm.`,
          ),
        ),
        h(
          'section',
          {},
          h(
            'h2',
            {},
            'The alarm misses more, but where the two hearts differ, it hardly ever rings by mistake.',
          ),
          p(
            `${pct(recorded['locked births'].false_alarms_with_both_hearts_alike)} of its false flags are seconds when both hearts beat almost equally fast. Leave those out, and it finds its ${pct(clear.alarm_caught)} with ${clear.alarm_false_seconds} false seconds. My AI needs ${clear.model_false_seconds_for_as_much} to find as much.`,
          ),
        ),
      ),
      h(
        'p',
        { class: 'under' },
        `Wrong means more than 20 beats a minute away from the electrode. The simulated alarm does what such monitors can do: it rings when the mother’s and the baby’s number are almost the same. My AI is my own small neural network, trained from scratch on about 700 recordings. It runs in this browser and is no language model. `,
        toPart('few', 'How the result differs from birth to birth'),
        '.',
      ),

      h(
        'section',
        { class: 'faults' },
        h('h2', {}, 'What is missing, and what comes next'),
        h(
          'dl',
          { class: 'facts' },
          fault(
            'One hospital, one make of monitor.',
            'Every birth of the test had an electrode, because only then can anyone check. A second hospital comes next.',
          ),
          fault(
            'No midwife or obstetrician has tested it yet.',
            'A medical doctor from another field wrote down what this site was missing, and ',
            link(
              'https://github.com/sebastiandrazsky/whose-heartbeat/blob/main/docs/FEEDBACK.md',
              'I changed each point',
            ),
            '. That was feedback, not a test. Next comes a case review with midwives and doctors: ten recordings, half with the list, half without.',
          ),
          fault(
            'No fair race with the network from Lille yet.',
            'A team there published it in 2022. It learned from recordings I test on, so it must be trained again without them. ',
            toPart('lille', 'Its figures and mine'),
            '.',
          ),
        ),
      ),

      h(
        'section',
        {},
        h('h2', {}, 'All results, one per line'),
        h(
          'div',
          { class: 'folds' },
          fold(
            'test',
            'How it was tested: the electrode was the judge, and my AI read every birth without it',
            h(
              'dl',
              { class: 'facts' },
              ...(
                [
                  [
                    'What my AI is',
                    `A small neural network with ${store.parameters.toLocaleString('en-GB')} parameters, trained from scratch for this one question. It runs in your browser, and no recording leaves the computer.`,
                  ],
                  [
                    'What counts as wrong',
                    `Screen and electrode more than 20 beats a minute apart, whatever the cause. Less than 8 apart counts as right. Seconds in between are not scored. Right means that the number was right. When both hearts beat almost equally fast, nobody can say whose it was. Nearly all false flags of the alarm (${pct(recorded['locked births'].false_alarms_with_both_hearts_alike)} on the ${r.births} test births) are such seconds: the mother’s pulse was within 8 beats of the electrode too. Without such seconds the alarm is wrong in ${clear.alarm_false_seconds} of ${clear.right_seconds.toLocaleString('en-GB')} correct seconds and finds ${pct(clear.alarm_caught)} of the wrong ones. With as few false flags my AI finds ${pct(clear.model_caught_at_the_alarms_share)}, with ${clear.model_false_seconds_for_as_much} as many as the alarm, and at 1% false flags ${pct(clear.model_caught_at_one_percent)}.`,
                  ],
                  [
                    'What the picture holds',
                    `${howMuch(r)} What the one result consists of was counted after the test, with the same networks and settings.`,
                  ],
                  [
                    'What counts as found',
                    'Every wrong second that was flagged, also one with a number under 110. There the site never says “not the baby”, it asks whose number it is.',
                  ],
                  [
                    'What counts as caught',
                    `Five flagged seconds in a row, in the finished recording. If the wrong stretch is shorter than ${came.shortest_delay_s} seconds, my AI’s answer comes after its end.`,
                  ],
                  [
                    'How much could be checked',
                    `In ${Math.round(m.minutes.wrong + m.minutes.right)} minutes of the ${r.births} births, belt and electrode both gave a number and these were clearly close or clearly apart. Only those minutes are scored.`,
                  ],
                  [
                    'What kind of error',
                    `The electrode shows that the number is wrong, not why. The belt can follow the mother, count a slow heart twice, or pick up noise. Where the mother’s sensor gave a number, the screen was within 5 beats of it in ${pct(her.alarm_caught)} of the wrong seconds.`,
                  ],
                  [
                    'When the electrode errs',
                    'In the test, pieces of its signal shorter than 5 seconds do not count, because they are often its own fault. On the first page and in the record of a birth they do. Its curve is laid over the belt’s by the contractions, to a quarter of a second. An electrode can in rare cases pick up the mother too. The Lille team looked at its recordings and found no example.',
                  ],
                  [
                    'When the electrode falls silent',
                    'In the test, a second without a number from the electrode does not count. On the first page and in the record of a birth, its last number counts for up to three more seconds.',
                  ],
                  [
                    'What the alarm does',
                    [
                      'Makers use different rules. The births were recorded on Philips Avalon monitors. Philips describes such a check for them: it warns when the two numbers are the same or very similar, in ',
                      link(
                        'https://www.documents.philips.com/assets/Instruction%20for%20Use/20210520/99031acfd3674b57a9fcad2e00764463.pdf',
                        'newer versions',
                      ),
                      ' at once unless a delay of 30 or 60 seconds is set, in ',
                      link(
                        'http://www.frankshospitalworkshop.com/equipment/documents/ecg/user_manuals/Philips%20Avalon%20FM20,30,40,40,50%20Fetal%20Monitor%20-%20User%20manual%20(2011).pdf',
                        'an older one',
                      ),
                      ' after about a minute. The manual does not say how close they must be, and the files do not say if it rang. Of the other makers, ',
                      link(
                        'http://www.frankshospitalworkshop.com/equipment/documents/ultrasonographs/user_manuals/Huntleigh%20Sonicaid%20FM-800%20Fetal%20Monitor%20-%20User%20manual.pdf',
                        'one',
                      ),
                      ' warns when two rates stay within 3 beats for more than three minutes, and ',
                      link(
                        'http://www.frankshospitalworkshop.com/equipment/documents/ecg/user_manuals/GE%20Corometrix%20250cx%20Monitor%20-%20User%20manual.pdf',
                        'another',
                      ),
                      ` compares the timing of the beats for about a minute. The alarm here is simulated and never waits: it rings at once when both sensors give new numbers within ${same.alarm_tolerance} beats of each other. On the ${extra.births} design births the three-minute rule rang in ${pct(gain.manual_rule.caught)} of the wrong seconds, the alarm used here in ${pct(now.alarm_caught)}.`,
                    ],
                  ],
                  [
                    'What my AI gets',
                    'The belt, the mother’s pulse and the contractions. A test replaces the electrode with nonsense and reads the birth again: every answer stays the same.',
                  ],
                  [
                    'How far it looks ahead',
                    '18 seconds. A second test overwrites everything recorded after that: every answer stays the same. So the same network could one day run beside a monitor.',
                  ],
                  [
                    'What it learned from',
                    `The electrode where a birth has one, the labels of the hospital’s experts elsewhere, in about 700 recordings. Some of these come from pregnancy. Five networks share the ${r.births} test births, and each recording is read by the one that had not learned from it. The files have no patient numbers, so another hour of a test birth may be among the recordings it learned from.`,
                  ],
                  [
                    'What is new here',
                    [
                      `The public link between the belt files and the electrode files. It gives ${extra.births + r.births} births in which the baby’s own sensor answers second by second, so anyone can train and test with them. `,
                      link('#match', 'How I matched the files'),
                      '.',
                    ],
                  ],
                  [
                    'What professionals call it',
                    'The mix-up is a maternal heart rate artefact, or signal ambiguity, on the cardiotocograph (CTG). The belt is the external ultrasound transducer, the electrode the fetal scalp electrode.',
                  ],
                  [
                    'When the rules were fixed',
                    `Births, method and thresholds in revision 0936074. Then the networks were trained, and revision ad4d516 was scored once, on ${day}.`,
                  ],
                ] as const
              ).map(([t, d]) =>
                h('div', {}, h('dt', {}, t), h('dd', {}, ...(typeof d === 'string' ? [d] : d))),
              ),
            ),
            p(
              link(
                'https://github.com/sebastiandrazsky/whose-heartbeat/blob/main/docs/PROTOCOL.md',
                'Read the full method',
              ),
              '. The numbers behind this page are in the results folder of the same place, and its first page has the three commands that repeat the test.',
            ),
          ),

          fold(
            'live',
            `As set on this site, my AI caught ${events[1].caught} of ${events[1].events} wrong stretches of 15 seconds or more, the simulated alarm ${events[0].caught}`,
            p(
              `This setting flags ${one(m.false_flag)} of the correct seconds by mistake, the alarm ${one(a.false_flag)}. A stretch counts as caught with ${came.shortest_delay_s - first} flagged seconds in a row. The list of the review is stricter: as a rule it needs 15. So some stretches that count here are not on it.`,
            ),
            p(
              `My AI answers 18 seconds after each moment, and the test counted how that works out. ${events[0].fresh} of these stretches began after 30 seconds without a wrong number, at least 5 of them shown to be right. My AI caught ${events[1].fresh_caught} of them, half of those ${events[1].fresh_caught} after ${Math.round(events[1].median_delay_s)} seconds. That is the shortest delay possible here: a first flag takes ${first} seconds, and a catch needs ${came.shortest_delay_s - first} flagged seconds in a row. When a mix-up is over sooner, the answer comes after its end. This was so in ${fresh.answered_after_the_end} of the ${fresh.caught} it caught. The simulated alarm caught ${events[0].fresh_caught}, half of them within ${Math.round(events[0].median_delay_s)} seconds.`,
            ),
            p(
              'All of it was read from recordings, never beside a running monitor. ',
              link('#moment', 'The first page'),
              ' replays one birth as if my AI had been listening.',
            ),
          ),

          fold(
            'passed',
            `The most dangerous seconds, when the screen hid a slow heart: as set on this site, my AI flagged ${pct(hidden[MODEL].flagged)}, the simulated alarm ${pct(hidden[ALARM].flagged)}`,
            p(
              `The screen said 110 or more, and the baby was under 100. There were ${Math.round(m.minutes.danger)} minutes of this. My AI let ${pct(hidden[MODEL].passed)} pass without a question, the alarm ${pct(hidden[ALARM].passed)}, or ${pct(hidden[REMINDER].passed)} if it also reports a silent sensor. In the other ${pct(hidden[MODEL].cannot_tell)} my AI said “can’t tell”. The settings of this site were fixed beforehand on the design births. On those, my AI flagged ${pct(hiddenThere.flagged)} of such seconds, said “can’t tell” in ${pct(hiddenThere.cannot_tell)} and let ${pct(hiddenThere.passed)} pass.`,
            ),
            p(
              `Of all wrong seconds my AI let ${pct(m.false_reassurance)} pass as the baby’s, the alarm ${pct(a.false_reassurance)}. The price is a “can’t tell” in ${pct(m.right_doubted)} of the correct seconds.`,
            ),
            fates([
              ['Simulated alarm', a],
              ['Simulated alarm that also reports a silent sensor', reminder],
              ['AI, as set on this site', m],
            ]),
          ),

          fold(
            'low',
            `Wrong numbers that don’t look slow, 110 or more: my AI found ${pct(shown['110 or more'].model_caught)}, the simulated alarm ${pct(shown['110 or more'].alarm_caught)}`,
            p(
              `Both raised equally many false flags. These numbers are the hardest to see, and they make up ${pct(shown['110 or more'].share_of_all_the_model_caught)} of everything my AI found. ${pct(shown['under 110'].share_of_wrong)} of the wrong seconds showed a low number instead, under 110. Of those my AI found ${pct(shown['under 110'].model_caught)}, the alarm ${pct(shown['under 110'].alarm_caught)}. On the design births ${pct(shownThere['under 110'].share_of_wrong)} showed a low number, and of the others my AI found ${pct(shownThere['110 or more'].model_caught)}, the alarm ${pct(shownThere['110 or more'].alarm_caught)}.`,
            ),
            p(
              `A low number can be a baby in trouble. So under 110 my AI never says “not the baby”, it asks whose number it is. For ${Math.round(m.minutes.slow_baby)} minutes the baby’s heart really was under 110 and the screen said so. With the settings of this site my AI suspected the mother in ${pct(m.slow_baby_flagged)} of those seconds, the alarm in ${pct(a.slow_baby_flagged)}. In another ${pct(slow['locked births']['This model'].cannot_tell)} it said “can’t tell”, and ${pct(slow['locked births']['This model'].passed)} passed without a question.`,
            ),
          ),

          fold(
            'births',
            `My AI found more in ${by.model} births, the alarm in ${by.alarm}, and in ${by.equal} they were equal`,
            p(
              `If the births are drawn again at random, my AI’s lead is ${Math.round(sure.difference[0] * 100)} to ${Math.round(sure.difference[1] * 100)} points in 95 of 100 draws.`,
            ),
            comparison('When both raise the same share of false flags', [
              {
                name: `All ${r.births} births`,
                alarm: same.alarm_caught,
                model: same.model_caught,
                alarmRange: sure.alarm_caught,
                modelRange: sure.model_caught,
                cost: `${one(same.false_flag)} for both`,
              },
              {
                name: 'With more false flags allowed',
                note: `the simulated alarm with the limit that suits it best, ${five.alarm_tolerance} beats`,
                alarm: five.alarm_caught,
                model: five.model_caught,
                cost: `up to ${one(five.false_flag)} for both`,
              },
              {
                name: 'Seconds with a number from the mother’s sensor',
                note: `false flags matched again for these seconds. In the other ${pct(each.her_sensor_gave_no_number)} of the wrong seconds the alarm has nothing to compare`,
                alarm: her.alarm_caught,
                model: her.model_caught,
                cost: `${one(her.false_flag)} for both`,
              },
              {
                name: 'The middle birth',
                note: `of ${each.median_birth.births} with half a minute or more of wrong numbers`,
                alarm: each.median_birth.alarm_caught,
                model: each.median_birth.model_caught,
                cost: `${one(same.false_flag)} for both`,
              },
              {
                name: 'Without the birth that was wrong the longest',
                alarm: each.without_largest.alarm_caught,
                model: each.without_largest.model_caught,
                cost: both(each.without_largest.alarm_false, each.without_largest.model_false),
              },
              {
                name: `The ${wrongest.births} births in which the screen was mostly wrong`,
                note: 'few correct seconds, so many of them are flagged',
                alarm: wrongest.alarm_caught,
                model: wrongest.model_caught,
                cost: both(wrongest.alarm_false, wrongest.model_false),
              },
            ]),
            h(
              'p',
              { class: 'under' },
              `Light bars and small numbers show where 95 of 100 results land when the ${r.births} births are drawn again at random. For this table my AI’s threshold was set so that its false flags match the alarm’s on the same births.`,
            ),
          ),

          fold(
            'few',
            `The result differs from birth to birth: my AI found ${pct(groups[most].model_caught)} where the monitor was wrong most often, ${pct(rare.model_caught)} where it hardly ever was`,
            p(
              `Here too both raise equally many false flags over all ${r.births} births, as in the picture at the top. In the ${groups[most].births} births in which ${most} of the checked seconds were wrong, my AI found ${pct(groups[most].model_caught)} and the simulated alarm ${pct(groups[most].alarm_caught)}, and they flagged ${one(groups[most].model_false)} and ${one(groups[most].alarm_false)} of the correct ones by mistake. These births hold ${pct(groups[most].share_of_all_the_model_caught)} of all the seconds my AI found. In the ${groups[middle].births} births with ${middle} it was ${pct(groups[middle].model_caught)} against ${pct(groups[middle].alarm_caught)}. In the ${rare.births} births with ${least} it was ${pct(rare.model_caught)} against ${pct(rare.alarm_caught)}, with ${one(rare.model_false)} and ${one(rare.alarm_false)} of the correct ones flagged.`,
            ),
            p(
              `The list uses the settings of this site. A listed moment counts as real if the screen was wrong for at least half of the checked time. In the ${calm.births} births with ${least} the list held ${calm.moments} moments in ${Math.round(calm.hours)} hours. The electrode could check ${calm.checked}, ${calm.real} were real, and in ${calm.never_wrong} the screen was not wrong for a single second. The review first leaves out what was found while the mother’s sensor was silent. Without those moments it was ${listed.all.with_her_sensor.real} of ${listed.all.with_her_sensor.checked} in all births, and ${calm.with_her_sensor.real} of ${calm.with_her_sensor.checked} in these. On the ${every.births} design births it was ${every.real} of ${every.checked}, and ${few.real} of ${few.checked} where so few numbers were wrong.`,
            ),
          ),

          fold(
            'marks',
            `On the ${extra.births} births I built it with, ${of(ours.look)} boxes my AI marked “look again” held 15 or more wrong seconds. For the alarm it was ${of(theirs.look)}`,
            p(
              `On the ${extra.births} design births the electrode could check ${ours.look.blocks + ours.open.blocks + ours.clear.blocks} boxes of five minutes. This many of them held 15 or more wrong seconds in total:`,
            ),
            h(
              'table',
              { class: 'kept' },
              h(
                'thead',
                {},
                h(
                  'tr',
                  {},
                  ...['Mark', 'AI', 'Simulated alarm that also reports a silent sensor'].map((t, k) =>
                    h('th', { scope: 'col', class: k ? 'number' : null }, t),
                  ),
                ),
              ),
              h(
                'tbody',
                {},
                ...(
                  [
                    ['look', 'look again'],
                    ['open', 'can’t tell'],
                    ['clear', 'no mix-up found'],
                  ] as const
                ).map(([k, t]) =>
                  h(
                    'tr',
                    {},
                    h('th', { scope: 'row' }, h('i', { class: `box ${k}`, 'aria-hidden': 'true' }), t),
                    h('td', { class: 'number' }, of(ours[k])),
                    h('td', { class: 'number' }, of(theirs[k])),
                  ),
                ),
              ),
            ),
            h(
              'p',
              { class: 'under' },
              `My AI’s black boxes are right more often, and more of the boxes with 15 or more wrong seconds are among them. For the alarm, a second is clear only if both sensors gave a number in it. If it counted until the mother’s sensor had been silent for a minute, the alarm’s ${of(theirs.clear)} would be ${of(recorded['design births, blocks the alarm clears']['until her sensor was silent for a minute'])}.`,
            ),
          ),

          fold(
            'silent',
            `While the mother’s sensor is silent the alarm finds ${pct(silent.rates[ALARM].caught)}, my AI ${pct(silent.rates[MODEL].caught)}, with ${pct(silent.rates[MODEL].false_flag)} false flags`,
            comparison('With the settings of this site, fixed beforehand on the design births', [
              {
                name: `All ${r.births} births`,
                alarm: a.caught,
                model: m.caught,
                alarmRange: r.all.interval_95[ALARM].caught,
                modelRange: r.all.interval_95[MODEL].caught,
                cost: both(a.false_flag, m.false_flag),
              },
              {
                name: 'Mother’s sensor working',
                note: 'a number from it within the last minute',
                alarm: on.rates[ALARM].caught,
                model: on.rates[MODEL].caught,
                alarmRange: on.interval_95[ALARM].caught,
                modelRange: on.interval_95[MODEL].caught,
                cost: both(on.rates[ALARM].false_flag, on.rates[MODEL].false_flag),
              },
              {
                name: 'Mother’s sensor silent',
                note: 'for more than a minute',
                alarm: silent.rates[ALARM].caught,
                model: silent.rates[MODEL].caught,
                modelRange: silent.interval_95[MODEL].caught,
                cost: both(silent.rates[ALARM].false_flag, silent.rates[MODEL].false_flag),
              },
              {
                name: 'Wrong stretches of 15 seconds or more',
                note: `caught means flagged for five seconds in a row: ${events[0].caught} and ${events[1].caught} of ${events[0].events}`,
                alarm: events[0].caught / events[0].events,
                model: events[1].caught / events[1].events,
                cost: both(a.false_flag, m.false_flag),
              },
            ]),
            p(
              `Where my AI found no mix-up, the number was wrong in ${one(quiet(m))} of the seconds. Where the alarm did not ring, in ${one(quiet(a))}. If it also reports a silent sensor, in ${one(quiet(reminder))}.`,
            ),
            p(
              `Of all flagged seconds, ${pct(right(on.rates[MODEL]))} were truly wrong while the mother’s sensor worked and ${pct(right(silent.rates[MODEL]))} while it was silent. So the review lists the first kind, and a tick adds the second. It is already set where the mother’s sensor was silent for most of the recording.`,
            ),
            p(
              link('#review?birth=DopMHRTrain0129', 'In one birth'),
              ` the mother’s sensor fell silent more than an hour before the first wrong second and never came back. With equally many false flags my AI found ${mute.model_caught_s} of its ${mute.wrong_s} wrong seconds. With the settings of this site it flags such a second or says “can’t tell”, never “no mix-up found”.`,
            ),
          ),

          fold(
            'gain',
            `Where the lead comes from: in ${pct(each.her_sensor_gave_no_number)} of the wrong seconds the mother’s sensor gave no number`,
            p(
              `The alarm compares two numbers. On the ${extra.births} design births, while the screen was within 10 beats of the mother’s pulse, the alarm found ${pct(gain.wrong_seconds['the screen is within 10 beats of her'].alarm_caught)} and my AI ${pct(gain.wrong_seconds['the screen is within 10 beats of her'].model_caught)}. This was so in ${pct(gain.wrong_seconds['the screen is within 10 beats of her'].share_of_wrong)} of the wrong seconds there, and in ${pct(recorded['locked births'].wrong_seconds_near_the_mother)} on the ${r.births} test births. In the others the alarm found nothing on the design births.`,
            ),
            comparison(
              `Share of the wrong seconds found on ${extra.births} design births`,
              (
                [
                  [
                    'the screen is within 10 beats of her',
                    'The screen is within 10 beats of the mother’s pulse',
                  ],
                  [
                    'she has a number, the screen is further away',
                    'Her sensor gives a number, but the screen is further away',
                  ],
                  ['no number from her', 'Her sensor gives no number'],
                ] as const
              ).map(([k, name]) => {
                const x = gain.wrong_seconds[k];
                return {
                  name,
                  note: `${pct(x.share_of_wrong)} of the wrong seconds`,
                  alarm: x.alarm_caught,
                  model: x.model_caught,
                  cost: `${one(gain.false_flag)} for both`,
                };
              }),
            ),
            h(
              'p',
              { class: 'under' },
              `That is why comparing the two numbers is not enough. My AI also learned how a number moves and what came minutes before. The same network, with layers that look back only 22 seconds, found ${pct(short.same_false_flags[0].model_caught)} on the design births, with eleven minutes ${pct(extra.late_finger_clip[0].model_caught)}.`,
            ),
            h(
              'p',
              { class: 'under' },
              `Part of the last row: in ${pct(gap.share_of_wrong)} of the wrong seconds of these ${extra.births} births her sensor had dropped out for up to five minutes, and the screen stayed within 10 beats of a straight line across that gap in her pulse. The line is only an estimate, but there the simulated alarm can’t ring and my AI found ${pct(gap.model_caught)}. My AI also flagged ${pct(gap.model_false)} of the correct seconds that lay as close to the line, against ${one(gain.false_flag)} of all.`,
            ),
          ),

          fold(
            'opponents',
            `Of the methods I built, my AI found the most on the test births: ${pct(there[MODEL])}, boosted trees ${pct(there['Decision trees'])}, the best alarm rule ${pct(there['Patient rule'])}`,
            p(
              `Boosted trees learned from the same inputs. The alarm also got my AI’s waiting time and the best of ${tried.rules_tried.length} settings. Both ran on the ${r.births} test births after my AI had been scored, outside the plan, with settings picked on the design births. If the births are drawn again at random, my AI’s lead over the trees lies ${points(than['Decision trees'])}, over that alarm ${points(than['Patient rule'])}. The table shows the ${extra.births} design births, the ones used to choose my AI and its settings.`,
            ),
            comparison(
              `Share of the wrong seconds found on ${extra.births} design births, at the alarm’s ${one(dev.false_flag)} false flags`,
              [
                {
                  name: 'The alarm as simulated',
                  alarm: now.alarm_caught,
                  model: dev.caught[MODEL],
                  cost: `${one(dev.false_flag)} for both`,
                },
                {
                  name: `The best of ${tried.rules_tried.length} alarm settings`,
                  alarm: dev.caught['Patient rule'],
                  model: dev.caught[MODEL],
                  cost: `${one(dev.false_flag)} for both`,
                },
                {
                  name: `A rule that looks ${ahead.settings.half_window / 60} minutes ahead and back`,
                  note: `best of ${ahead.tried.length} settings. My AI looks only 18 seconds ahead`,
                  alarm: ahead.same_false_flags[0].caught['Rule that looks both ways'],
                  model: dev.caught[MODEL],
                  cost: `${one(dev.false_flag)} for both`,
                },
                {
                  name: 'Boosted trees',
                  note: 'a simpler AI with the same inputs',
                  alarm: dev.caught['Decision trees'],
                  model: dev.caught[MODEL],
                  cost: `${one(dev.false_flag)} for both`,
                },
                {
                  name: `The mother’s pulse arrives ${late.late_by_s} seconds late`,
                  note: 'a delay that UK investigators warned about in 2025',
                  alarm: late.alarm_caught,
                  model: late.model_caught,
                  cost: `${one(late.false_flag)} for both`,
                },
              ],
              'Opponent',
            ),
            h(
              'p',
              { class: 'under' },
              `A finger clip that reports late makes one heart look like two. The alarm then falls from ${pct(now.alarm_caught)} to ${pct(late.alarm_caught)}, my AI from ${pct(now.model_caught)} to ${pct(late.model_caught)}. `,
              link(
                'https://www.mnsi.org.uk/publications/safety-spotlight-investigations-into-equipment-and-technology-used-for-continuous-fetal-heart-rate-monitoring/',
                'Read the investigators’ notice',
              ),
              '.',
            ),
          ),

          fold(
            'lille',
            'Prior work: the network from Lille, 2022, its figures and mine',
            p(
              `The Lille team published a network for this problem in 2022. On births it had not seen, where experts could look at the electrode, its authors measured 53% of the false signals found, at about 1% false flags. At 1%, my AI finds ${pct(onTest['locked births, at 1% false flags'].model_caught)} on its test births. The births and the rules differ, so these figures don’t rank the two. It reads a finished recording from both ends, and the answers of its test are not public: the team offers to score what others send in.`,
            ),
            p(
              `My AI needs 18 seconds instead of the end of the recording, runs in the browser, and every answer of its test is open, second by second. On the ${extra.births} design births the Lille network found ${pct(lille.published_caught)}, but it had learned from them. A fair race needs it trained again without my test births. Two experts who could not see the electrode found 16% and 61% in the Lille test. On 30 routine recordings, judged by experts without an electrode, the Lille network found 93%. `,
              link('https://doi.org/10.3390/bios12090691', 'Read the paper'),
              '.',
            ),
          ),

          fold(
            'harm',
            'The mix-up is common: one hospital found it at least once in 55% of 1,313 recordings',
            p(
              link('https://doi.org/10.1016/S1701-2163(15)30408-4', 'Paquette and colleagues, 2014'),
              ', looked at one hospital in Ottawa. The mother’s pulse was shown as the baby’s at least once in 721 of 1,313 recordings (55%). In 35 (2.7%) it might have led to harm, and in 33 of those it hid an abnormal curve. They looked for the mother’s line on the baby’s trace. Here an electrode is the judge, so the two counts can’t be compared.',
            ),
            p(
              link('https://doi.org/10.1016/j.jogc.2025.103128', 'Oppenheimer and colleagues, 2025'),
              ', looked at closed Canadian legal cases of babies who were harmed or died. In 13 of 34 cases, experts judged that the mother’s pulse on the monitor had delayed the birth, by about 44 minutes on average. The authors conclude that such harm may be preventable, by teaching staff about the mix-up and by routinely using technology that detects it. This tool is made for the teaching: it goes through the recording afterwards.',
            ),
            p(
              'British staff are asked to tell the two hearts apart at least every five minutes in the second stage of labour (',
              link('https://www.nice.org.uk/guidance/ng229/chapter/Recommendations', 'NICE NG229'),
              ', 1.4.35), and every hour before that (1.4.5).',
            ),
          ),

          fold(
            'sources',
            'Sources: the recordings, the papers and the guidelines',
            h(
              'ul',
              {},
              h(
                'li',
                {},
                'Recordings, expert labels and the earlier network: Samuel Boudet and colleagues, Lille Catholic Hospitals. ',
                link('https://doi.org/10.3390/bios12090691', 'Paper, 2022'),
                ', ',
                link('https://github.com/utsb-fmm/FHRMA', 'data'),
                '.',
              ),
              h(
                'li',
                {},
                'Harm from mix-ups: ',
                link('https://doi.org/10.1016/j.jogc.2025.103128', 'Oppenheimer and colleagues, 2025'),
                '.',
              ),
              h(
                'li',
                {},
                'How often they happen: ',
                link('https://doi.org/10.1016/S1701-2163(15)30408-4', 'Paquette and colleagues, 2014'),
                '.',
              ),
              h(
                'li',
                {},
                'Why the belt comes first: ',
                link('https://doi.org/10.1016/j.ijgo.2015.06.020', 'FIGO consensus guideline, 2015'),
                ', section 3.3.',
              ),
              h(
                'li',
                {},
                'How often staff should tell the two hearts apart: ',
                link(
                  'https://www.nice.org.uk/guidance/ng229/chapter/Recommendations',
                  'NICE guideline NG229',
                ),
                '.',
              ),
            ),
          ),
        ),
      ),

      h(
        'p',
        { class: 'onward' },
        h('a', { class: 'outlined', href: '#review' }, 'Go through a birth yourself'),
        link('#moment?case=2', 'Judge four more moments yourself'),
      ),
    ),
  );
  openPart(root, asked.get('part'));
}

/** Opens one line of the list and goes there: a link or an address must never lead to something that stays closed. The focus goes along, so that the keyboard and a screen reader go on from there. */
export function openPart(root: HTMLElement, part: string | null): void {
  const line = part && root.querySelector<HTMLDetailsElement>(`#part-${CSS.escape(part)}`);
  if (!line) return;
  line.open = true;
  line.scrollIntoView();
  line.querySelector('summary')!.focus({ preventScroll: true });
}
