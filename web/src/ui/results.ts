import type { Store } from '../core/store';
import { h } from './dom';

interface Rates { caught: number; cannot_tell: number; false_reassurance: number; danger_missed: number; false_flag: number; right_doubted: number; slow_baby_flagged: number; minutes: { wrong: number; danger: number; right: number; slow_baby: number } }
type Pair = [number, number];
interface Block { rates: Record<string, Rates>; interval_95: Record<string, Record<string, Pair>> }
interface Same { false_flag: number; alarm_caught: number; model_caught: number; wrong_minutes: number }
interface Group { births: number; model_caught: number; alarm_caught: number; model_false: number; alarm_false: number }
interface Results {
  scored_at: string; revision: string; births: number; births_with_a_mixup: number;
  same_false_flags: Same[]; same_false_flags_while_her_sensor_gives_a_number: Same[];
  same_false_flags_interval_95: { alarm_caught: Pair; model_caught: Pair; births_where_more_was_caught_by: { model: number; alarm: number; equal: number } };
  by_birth: { median_birth: { births: number; model_caught: number; alarm_caught: number }; without_largest: Group; her_sensor_gave_no_number: number };
  events: Record<string, { events: number; caught: number; median_delay_s: number }>;
  all: Block; 'sensor on': Block;
}
interface Late { late_by_s: number; false_flag: number; alarm_caught: number; model_caught: number }
interface Cell { blocks: number; with_a_mixup: number }
type Boxes = Record<'look again' | 'told apart' | 'not told apart', Cell>;
interface Experiments { births: number; late_finger_clip: Late[]; five_minute_record: { model: Boxes; alarm: Boxes }; a_flag_is_right: Record<string, { share_right: number }> }
interface Opponents { births: number; rules_tried: unknown[]; same_false_flags: { false_flag: number; caught: { 'Patient rule': number; 'Decision trees': number; 'This model': number } }[] }

const ALARM = 'Simulated monitor alarm', MODEL = 'This model' as const, REMINDER = "Simulated alarm plus 'her sensor is off' reminder";
const pct = (v: number) => `${Math.round(v * 100)}%`, one = (v: number) => `${(v * 100).toFixed(1)}%`;
const link = (href: string, text: string) => h('a', { href, ...(href.startsWith('#') ? {} : { rel: 'noreferrer' }) }, text);

interface Row { name: string; note?: string; alarm: number; model: number; alarmRange?: Pair; modelRange?: Pair; cost: string }

/** One row for each comparison, all on the same axis from 0 to 100%. The numbers stand in the row, so nothing has to be read off the drawing. */
function comparison(caption: string, rows: Row[], against = 'Alarm', cost = 'Right seconds flagged by mistake'): HTMLElement {
  const place = (v: number) => `left:${(v * 100).toFixed(2)}%`, span = (r?: Pair) => r && `left:${(r[0] * 100).toFixed(2)}%;width:${((r[1] - r[0]) * 100).toFixed(2)}%`;
  const line = (r: Row) => h('div', { class: 'scale', 'aria-hidden': 'true' },
    h('i', { class: 'lead', style: `left:${(Math.min(r.alarm, r.model) * 100).toFixed(2)}%;width:${(Math.abs(r.model - r.alarm) * 100).toFixed(2)}%` }),
    r.alarmRange && h('i', { class: 'range alarm', style: span(r.alarmRange) }), r.modelRange && h('i', { class: 'range model', style: span(r.modelRange) }),
    h('i', { class: 'point alarm', style: place(r.alarm) }), h('i', { class: 'point model', style: place(r.model) }));
  const said = (v: number, r?: Pair) => [h('strong', {}, pct(v)), r && h('span', { class: 'between' }, ` ${Math.round(r[0] * 100)} to ${Math.round(r[1] * 100)}`)];
  return h('table', { class: 'compare' }, h('caption', {}, caption),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Measured on'), h('th', { scope: 'col', class: 'number' }, against), h('th', { scope: 'col', class: 'number' }, 'Software'),
      h('th', { scope: 'col', class: 'axis' }, h('span', { 'aria-hidden': 'true' }, '0%'), h('span', { 'aria-hidden': 'true' }, '50%'), h('span', { 'aria-hidden': 'true' }, '100%'), h('span', { class: 'unseen' }, 'The same shares as a line')), h('th', { scope: 'col', class: 'cost' }, cost))),
    h('tbody', {}, ...rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.name, r.note && h('span', { class: 'note' }, r.note)),
      h('td', { class: 'number', 'data-name': against }, ...said(r.alarm, r.alarmRange)), h('td', { class: 'number model', 'data-name': 'Software' }, ...said(r.model, r.modelRange)),
      h('td', { class: 'axis' }, line(r)), h('td', { class: 'cost', 'data-name': cost }, r.cost)))));
}

export async function resultsView(root: HTMLElement, store: Store, signal: AbortSignal): Promise<void> {
  const [r, tried, extra] = await Promise.all([store.json<Results>('test'), store.json<Opponents>('opponents'), store.json<Experiments>('experiments')]);
  if (signal.aborted) return;
  const same = r.same_false_flags[0], sure = r.same_false_flags_interval_95, by = sure.births_where_more_was_caught_by, her = r.same_false_flags_while_her_sensor_gives_a_number[0], each = r.by_birth;
  const on = r['sensor on'], m = r.all.rates[MODEL], a = r.all.rates[ALARM], reminder = r.all.rates[REMINDER], events = [r.events[ALARM], r.events[MODEL]], dev = tried.same_false_flags[0];
  // How often a quiet answer is wrong: wrong seconds let through, as a share of all seconds let through.
  const quiet = (x: Rates) => (x.false_reassurance * x.minutes.wrong) / (x.false_reassurance * x.minutes.wrong + (1 - x.false_flag - x.right_doubted) * x.minutes.right);
  const both = (x: number, y: number) => `Alarm ${one(x)}, software ${one(y)}`, wrongMinutes = Math.round(same.wrong_minutes), [now, late] = [extra.late_finger_clip[0], extra.late_finger_clip.at(-1)!];
  const day = new Date(r.scored_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), split = (title: string, ...body: Node[]) => h('section', { class: 'split' }, h('h2', {}, title), h('div', {}, ...body)), p = (...t: (Node | string)[]) => h('p', {}, ...t);

  const record = extra.five_minute_record.model, boxes = [record['look again'], record['told apart'], record['not told apart']], flags = Object.values(extra.a_flag_is_right);

  root.replaceChildren(h('article', { class: 'evidence part' },
    h('header', {}, h('h1', {}, `The software noticed ${pct(same.model_caught)} of the time in which the screen was wrong. A simulated monitor alarm noticed ${pct(same.alarm_caught)}.`),
      h('p', { class: 'lede' }, `Tested on ${r.births} births the software had never seen, scored once, on ${day}. The electrode on the baby’s head decided: ${wrongMinutes} minutes in which the screen was wrong, spread over ${r.births_with_a_mixup} births, and ${Math.round(m.minutes.right)} minutes in which it was right.`)),
    comparison('Share of the wrong seconds noticed, when both raise the same number of false flags', [
      { name: `All ${r.births} births`, alarm: same.alarm_caught, model: same.model_caught, alarmRange: sure.alarm_caught, modelRange: sure.model_caught, cost: `${one(same.false_flag)} for both` },
      { name: 'Only while the mother’s sensor gave a number', note: `in the other ${pct(each.her_sensor_gave_no_number)} of the wrong seconds the alarm cannot ring`, alarm: her.alarm_caught, model: her.model_caught, cost: `${one(her.false_flag)} for both` },
      { name: 'The middle birth', note: `of ${each.median_birth.births} with half a minute or more of wrong numbers`, alarm: each.median_birth.alarm_caught, model: each.median_birth.model_caught, cost: `${one(same.false_flag)} for both` },
      { name: 'Without the birth that was wrong the longest', alarm: each.without_largest.alarm_caught, model: each.without_largest.model_caught, cost: both(each.without_largest.alarm_false, each.without_largest.model_false) },
    ]),
    h('p', { class: 'under' }, `Thin lines and small numbers show where 95 of 100 results land when the ${r.births} births are drawn again at random. For this table the software’s threshold was set so that its false flags match the alarm’s on the same births. The software noticed more in ${by.model} births, the alarm in ${by.alarm}, and in ${by.equal} they were equal.`),
    comparison('The same births with the settings of this site, fixed beforehand on other births', [
      { name: `All ${r.births} births`, alarm: a.caught, model: m.caught, alarmRange: r.all.interval_95[ALARM].caught, modelRange: r.all.interval_95[MODEL].caught, cost: both(a.false_flag, m.false_flag) },
      { name: 'With a number from the mother’s sensor in the last minute', alarm: on.rates[ALARM].caught, model: on.rates[MODEL].caught, alarmRange: on.interval_95[ALARM].caught, modelRange: on.interval_95[MODEL].caught, cost: both(on.rates[ALARM].false_flag, on.rates[MODEL].false_flag) },
      { name: 'Mix-ups of 15 seconds or more', note: `counts mix-ups, not seconds: ${events[0].caught} and ${events[1].caught} of ${events[0].events}`, alarm: events[0].caught / events[0].events, model: events[1].caught / events[1].events, cost: both(a.false_flag, m.false_flag) },
    ]),

    split(`The screen looked healthy, the baby was under 100: the alarm stayed silent in ${pct(a.danger_missed)} of those seconds, the software let ${pct(m.danger_missed)} pass`,
      p(`These are ${Math.round(m.minutes.danger)} minutes from the ${r.births} births, with 110 or more beats a minute on the screen. In the other ${pct(1 - m.danger_missed)} the software either flagged the number or answered “can’t tell”. An alarm that also asks staff to put the mother’s sensor back on would still let ${pct(reminder.danger_missed)} pass.`),
      p(`When the software finds no mix-up, the number was wrong in ${one(quiet(m))} of the seconds. When the alarm was silent, it was wrong in ${one(quiet(a))}.`),
      p(`The price is a second look: the software flags ${pct(m.false_flag)} of the right seconds and answers “can’t tell” in another ${pct(m.right_doubted)}, mostly while the mother’s sensor is silent. It also needs time. Half of the new mix-ups it caught were flagged within ${Math.round(events[1].median_delay_s)} seconds, counting the 18 it waits. Where the alarm rang, half came within ${Math.round(events[0].median_delay_s)} seconds.`)),

    h('section', {}, h('h2', {}, 'Stronger opponents'),
      p(`The alarm also got the software’s waiting time and the best of ${tried.rules_tried.length} settings. A second kind of AI, boosted trees, learned from the same inputs. This ran on the ${extra.births} births used for design, never on the ${r.births} locked ones.`),
      comparison(`Share of the wrong seconds noticed on ${extra.births} design births, at the alarm’s ${one(dev.false_flag)} false flags`, [
        { name: 'The alarm as simulated', alarm: now.alarm_caught, model: dev.caught[MODEL], cost: `${one(dev.false_flag)} for both` },
        { name: `The best of ${tried.rules_tried.length} alarm settings`, alarm: dev.caught['Patient rule'], model: dev.caught[MODEL], cost: `${one(dev.false_flag)} for both` },
        { name: 'Boosted trees', note: 'too close to call on so few births', alarm: dev.caught['Decision trees'], model: dev.caught[MODEL], cost: `${one(dev.false_flag)} for both` },
        { name: `The mother’s pulse arrives ${late.late_by_s} seconds late`, note: 'a fault that UK investigators warned about in 2025', alarm: late.alarm_caught, model: late.model_caught, cost: `${one(late.false_flag)} for both` },
      ], 'Opponent'),
      h('p', { class: 'under' }, `A finger clip that reports late makes one heart look like two. The alarm then loses ${pct(1 - late.alarm_caught / now.alarm_caught)} of what it noticed, the software ${pct(1 - late.model_caught / now.model_caught)}. `, link('https://www.mnsi.org.uk/publications/safety-spotlight-investigations-into-equipment-and-technology-used-for-continuous-fetal-heart-rate-monitoring/', 'Read the investigators’ notice'), '.')),

    split('How often a five-minute mark is right',
      p(`On the ${extra.births} design births the electrode could check ${boxes.reduce((n, b) => n + b.blocks, 0)} blocks. A mix-up of 15 seconds or more was in ${boxes[0].with_a_mixup} of the ${boxes[0].blocks} blocks marked “look again”, in ${boxes[2].with_a_mixup} of the ${boxes[2].blocks} marked “can’t tell”, and in ${boxes[1].with_a_mixup} of the ${boxes[1].blocks} marked “no mix-up found”.`),
      p(`The mother’s sensor makes the difference. On the same births, a flagged second was truly wrong ${pct(flags[0].share_right)} of the time with a number from it in the last minute, and ${pct(flags[1].share_right)} of the time without one. So the review says “likely” only while the sensor works.`)),

    split('How the answer is checked',
      h('dl', { class: 'facts' }, ...([
        ['What counts as wrong', 'Screen and electrode more than 20 beats a minute apart. Less than 8 apart counts as right. Seconds in between, and seconds without a number from the electrode, are not scored.'],
        ['What the software gets', 'The belt, the mother’s pulse and the contractions. A test replaces the electrode with nonsense and reads the birth again: every answer stays the same.'],
        ['How far it looks ahead', '18 seconds. A second test overwrites everything recorded after that: every answer stays the same.'],
        ['What it learned from', `The electrode where a birth has one, the labels of the hospital’s experts elsewhere, in about 700 births. Five networks share the ${r.births} test births, and each birth is read by the one that never met it.`],
        ['What it is', 'A network with 65,857 parameters that runs in this browser. No recording leaves the computer.'],
        ['When the rules were fixed', `Before the scoring, in revision ${r.revision.slice(0, 7)}: births, method and thresholds.`],
      ] as const).map(([t, d]) => h('div', {}, h('dt', {}, t), h('dd', {}, d)))),
      p(link('https://github.com/sebastiandrazsky/whose-heartbeat/blob/main/docs/PROTOCOL.md', 'The full method'), ', with every number behind this page and the command that repeats the test.')),

    split('Where it goes wrong',
      p(link('#moment?case=4', 'Here it misses a mix-up'), ': the screen climbs to 151 while the baby falls to 83. ', link('#moment?case=5', 'Here it doubts a correct number'), '.'),
      p(`When a baby’s heart really is slow, it takes the baby for the mother in ${pct(m.slow_baby_flagged)} of those seconds. The alarm does so in ${pct(a.slow_baby_flagged)}. That is why a number under 110 is never called “not the baby”. The software asks “baby or mother?” instead.`),
      p('All recordings come from one hospital and one brand of monitor, from births in which staff had attached the electrode. Next come a second hospital and a review by midwives.')),

    split('Sources',
      h('ul', {},
        h('li', {}, 'Recordings, expert labels and the first deep-learning method for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals. ', link('https://doi.org/10.3390/bios12090691', 'Paper, 2022'), ', ', link('https://github.com/utsb-fmm/FHRMA', 'data'), '. Their network reads a finished recording from both ends and learned from these same births, so a fair comparison needs new ones. On the design births it noticed 90%.'),
        h('li', {}, 'New here: belt and electrode recordings of 75 births, published apart, matched by their identical contraction curves. That turns the public recordings into a test in which the baby’s own electrode gives the answer.'),
        h('li', {}, 'Harm from mix-ups: ', link('https://doi.org/10.1016/j.jogc.2025.103128', 'Oppenheimer and colleagues, 2025'), '. In 13 of 34 closed Canadian legal cases the mother’s pulse on the monitor delayed the birth, by 44 minutes on average.'),
        h('li', {}, 'What staff should do in doubt: ', link('https://www.nice.org.uk/guidance/ng229/chapter/Recommendations', 'NICE guideline NG229'), ', recommendation 1.4.35 for the pushing stage.'),
        h('li', {}, 'The alarm is a simulation, not a copy of one product, because makers do not publish their exact rules.')))));
}
