import type { Store } from '../core/store';
import { h } from './dom';

interface Rates { caught: number; false_reassurance: number; danger_missed: number; false_flag: number; right_doubted: number; slow_baby_flagged: number; minutes: { wrong: number; danger: number; right: number; slow_baby: number } }
type Pair = [number, number];
interface Block { rates: Record<string, Rates>; interval_95: Record<string, Record<string, Pair>> }
interface Same { false_flag: number; alarm_caught: number; model_caught: number; wrong_minutes: number }
interface Group { births: number; model_caught: number; alarm_caught: number; model_false: number; alarm_false: number }
interface Results {
  births: number; births_with_a_mixup: number;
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
      h('th', { scope: 'col', class: 'axis' }, h('span', { 'aria-hidden': 'true' }, '0%'), h('span', { 'aria-hidden': 'true' }, '50%'), h('span', { 'aria-hidden': 'true' }, '100%')), h('th', { scope: 'col', class: 'cost' }, cost))),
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

  const record = extra.five_minute_record.model, boxes = [record['look again'], record['told apart'], record['not told apart']], flags = Object.values(extra.a_flag_is_right);

  root.replaceChildren(h('article', { class: 'evidence part' },
    h('header', {}, h('h1', {}, `The software noticed ${pct(same.model_caught)} of the wrong seconds. A monitor alarm noticed ${pct(same.alarm_caught)}.`),
      h('p', { class: 'lede' }, `The test: ${r.births} births the software had never seen, scored once. An electrode on the baby’s head decided every second. In ${r.births_with_a_mixup} births the screen was wrong at some point, ${wrongMinutes} minutes in total. Alarm and software were set to raise the same number of false flags.`)),
    comparison('Share of the wrong seconds that each one noticed', [
      { name: `All ${r.births} births`, alarm: same.alarm_caught, model: same.model_caught, alarmRange: sure.alarm_caught, modelRange: sure.model_caught, cost: `${one(same.false_flag)} for both` },
      { name: 'While the mother’s sensor gave a number', alarm: her.alarm_caught, model: her.model_caught, cost: `${one(her.false_flag)} for both` },
      { name: 'With the fixed settings of this site, sensor working', alarm: on.rates[ALARM].caught, model: on.rates[MODEL].caught, alarmRange: on.interval_95[ALARM].caught, modelRange: on.interval_95[MODEL].caught, cost: both(on.rates[ALARM].false_flag, on.rates[MODEL].false_flag) },
      { name: 'The middle birth', note: `of ${each.median_birth.births} with half a minute or more of wrong numbers`, alarm: each.median_birth.alarm_caught, model: each.median_birth.model_caught, cost: `${one(same.false_flag)} for both` },
      { name: 'Without the birth that has the longest mix-ups', alarm: each.without_largest.alarm_caught, model: each.without_largest.model_caught, cost: both(each.without_largest.alarm_false, each.without_largest.model_false) },
      { name: `Mix-ups of 15 seconds or more`, note: `${events[0].caught} and ${events[1].caught} of ${events[0].events}, with the fixed settings`, alarm: events[0].caught / events[0].events, model: events[1].caught / events[1].events, cost: both(a.false_flag, m.false_flag) },
    ]),
    h('p', { class: 'under' }, `Small numbers and thin lines show where 95 of 100 results land when the ${r.births} births are drawn again at random. The software noticed more in ${by.model} births, the alarm in ${by.alarm}. In ${by.equal} they were equal.`),

    h('section', {}, h('h2', {}, `When the screen looked healthy and the baby was under 100, the software let ${pct(m.danger_missed)} pass`),
      h('p', {}, `The alarm stayed silent in ${pct(a.danger_missed)} of those seconds. Add a reminder to put the mother’s sensor back on, and ${pct(reminder.danger_missed)} still pass. These are ${Math.round(m.minutes.danger)} minutes from the ${r.births} births.`),
      h('p', {}, `A quiet answer also means more. When the alarm was silent, the number was wrong in ${one(quiet(a))} of the seconds. When the software found no mix-up, it was wrong in ${one(quiet(m))}.`),
      h('p', {}, `The price is a second look. The software flags ${pct(m.false_flag)} of the right seconds and answers “can’t tell” in another ${pct(m.right_doubted)}, mostly while the mother’s sensor is silent. It waits 18 seconds before it answers, and it flagged half of the new mix-ups it caught within ${Math.round(events[1].median_delay_s)} seconds. The alarm, where it rang, needed ${Math.round(events[0].median_delay_s)}.`)),

    h('section', {}, h('h2', {}, 'Stronger opponents'),
      h('p', {}, `A fair test needs a good opponent. So the alarm also got the software’s waiting time and the best of ${tried.rules_tried.length} settings, and a second kind of AI, boosted trees, learned from the same inputs. This ran on the ${extra.births} births used for design, never on the ${r.births} locked ones.`),
      comparison(`Share of wrong seconds noticed on ${extra.births} design births, at the alarm’s ${one(dev.false_flag)} false flags`, [
        { name: 'The alarm as simulated', alarm: now.alarm_caught, model: dev.caught[MODEL], cost: `${one(dev.false_flag)} for both` },
        { name: `The best of ${tried.rules_tried.length} alarm settings`, alarm: dev.caught['Patient rule'], model: dev.caught[MODEL], cost: `${one(dev.false_flag)} for both` },
        { name: 'Boosted trees', note: 'too close to call on so few births', alarm: dev.caught['Decision trees'], model: dev.caught[MODEL], cost: `${one(dev.false_flag)} for both` },
        { name: `The mother’s pulse arrives ${late.late_by_s} seconds late`, note: 'a fault that UK investigators warned about in 2025', alarm: late.alarm_caught, model: late.model_caught, cost: `${one(late.false_flag)} for both` },
      ], 'Opponent'),
      h('p', { class: 'under' }, `A finger clip that reports late makes one heart look like two. The alarm then loses ${pct(1 - late.alarm_caught / now.alarm_caught)} of what it noticed, the software ${pct(1 - late.model_caught / now.model_caught)}. `, link('https://www.mnsi.org.uk/publications/safety-spotlight-investigations-into-equipment-and-technology-used-for-continuous-fetal-heart-rate-monitoring/', 'Read the investigators’ notice'), '.')),

    h('section', {}, h('h2', {}, 'Can you trust a five-minute box?'),
      h('p', {}, `On the ${extra.births} design births the electrode could check ${boxes.reduce((n, b) => n + b.blocks, 0)} blocks of five minutes. Of ${boxes[0].blocks} marked “look again”, ${boxes[0].with_a_mixup} held a mix-up of at least 15 seconds. Of ${boxes[1].blocks} marked “told apart”, ${boxes[1].with_a_mixup} did. Of ${boxes[2].blocks} marked “not told apart”, ${boxes[2].with_a_mixup} did.`),
      h('p', {}, `The mother’s sensor makes the difference. With a number from it in the last minute, a flagged second was wrong in ${pct(flags[0].share_right)} of cases, without one in ${pct(flags[1].share_right)}. That is why the review only says “likely” while the sensor works.`)),

    h('section', {}, h('h2', {}, 'How the answer is checked'),
      h('dl', { class: 'facts' },
        h('div', {}, h('dt', {}, 'The electrode decides'), h('dd', {}, 'It sits on the baby’s head and measures the baby directly. A second counts as wrong when screen and electrode are more than 20 beats apart, and as right when they are less than 8 apart.')),
        h('div', {}, h('dt', {}, 'The software never sees it'), h('dd', {}, 'A test replaces the electrode with nonsense and reads the birth again. Not one answer moves.')),
        h('div', {}, h('dt', {}, 'No look into the future'), h('dd', {}, 'An answer uses nothing recorded more than 18 seconds later. A second test overwrites everything after that. The answer stays the same.')),
        h('div', {}, h('dt', {}, 'Every birth is new to its network'), h('dd', {}, 'Five networks each learned from the other births. In the cases and in the archive, every birth is read by the one that never met it.')),
        h('div', {}, h('dt', {}, 'It runs here'), h('dd', {}, 'The network has 65,857 parameters and works in this browser. Recordings are not sent anywhere.'))),
      h('p', {}, link('https://github.com/sebastiandrazsky/whose-heartbeat/blob/main/docs/PROTOCOL.md', 'The full method'), ' was written down before the locked births were scored.')),

    h('section', {}, h('h2', {}, 'Where it goes wrong'),
      h('p', {}, link('#moment?case=4', 'Here it misses a mix-up'), ': the screen climbs to 150 while the baby falls to 83. ', link('#moment?case=5', 'Here it flags a correct number'), `. When a baby’s heart really is slow, it takes the baby for the mother in ${pct(m.slow_baby_flagged)} of the seconds, about as often as the alarm. So under 110 it never says “not the baby”. It asks.`),
      h('p', {}, 'All recordings come from one hospital and one brand of monitor, from births in which staff had attached the electrode. The alarm is a simulation, not a copy of one product: it rings when both numbers are within 5 beats. Next come a second hospital and a review by midwives.')),

    h('section', {}, h('h2', {}, 'Sources'),
      h('ul', {},
        h('li', {}, 'Recordings, expert labels and the first deep-learning method for this problem: Samuel Boudet and colleagues, Lille Catholic Hospitals. ', link('https://doi.org/10.3390/bios12090691', 'Paper, 2022'), ', ', link('https://github.com/utsb-fmm/FHRMA', 'data'), '. Their network reads the finished recording in both directions. This one reads forward.'),
        h('li', {}, 'New here: belt and electrode recordings of 75 births, published apart, were matched by their identical contraction curves. That gives a measured answer for every second.'),
        h('li', {}, 'Harm from mix-ups: ', link('https://doi.org/10.1016/j.jogc.2025.103128', 'Oppenheimer and colleagues, 2025'), '. In 13 of 34 closed Canadian legal cases the mother’s pulse on the monitor delayed the birth, by 44 minutes on average.'),
        h('li', {}, 'What staff should do in doubt: ', link('https://www.nice.org.uk/guidance/ng229/chapter/Recommendations', 'NICE guideline NG229'), '.')))));
}
