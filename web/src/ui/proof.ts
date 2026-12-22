import type { Store } from '../core/store';
import { h } from './dom';

interface Rates { caught: number; cannot_tell: number; false_reassurance: number; danger_missed: number; false_flag: number; right_doubted: number; slow_baby_flagged: number; minutes: { wrong: number; danger: number; right: number; slow_baby: number } }
type Interval = Record<string, [number, number]>;
interface Block { rates: Record<string, Rates>; interval_95: Record<string, Interval> }
interface Same { false_flag: number; alarm_caught: number; alarm_tolerance: number; model_caught: number; slow_baby_flagged: number | null; wrong_minutes: number }
interface Group { births: number; wrong_minutes: number; model_caught: number | null; alarm_caught: number | null; model_false: number | null; alarm_false: number | null }
interface Results {
  births: number; births_with_a_mixup: number; scored_at: string; revision: string;
  same_false_flags: Same[]; same_false_flags_while_her_sensor_gives_a_number: Same[];
  same_false_flags_interval_95: { alarm_caught: [number, number]; model_caught: [number, number]; difference: [number, number]; births_where_more_was_caught_by: { model: number; alarm: number; equal: number } };
  by_birth: { median_birth: { births: number; model_caught: number; alarm_caught: number }; mostly_right_births: Group; mostly_wrong_births: Group; without_largest: Group; her_sensor_gave_no_number: number };
  events: Record<string, { events: number; caught: number; fresh: number; fresh_caught: number; median_delay_s: number | null }>;
  all: Block; 'sensor on': Block; 'sensor off': Block;
}
const ALARM = 'Simulated monitor alarm', MODEL = 'This model';

const pct = (v: number | null | undefined) => (v === null || v === undefined ? 'none' : `${Math.round(v * 100)}%`);
const range = (r?: [number, number] | [null, null]) => (r && r[0] !== null && r[1] !== null ? ` (${Math.round(r[0] * 100)} to ${Math.round(r[1] * 100)})` : '');
const between = (r: [number, number]) => `${Math.round(r[0] * 100)} to ${Math.round(r[1] * 100)}%`;

function table(block: Block): HTMLElement {
  const cols: [keyof Rates, string][] = [
    ['false_reassurance', 'Wrong seconds this method let pass'], ['danger_missed', 'Same, while the screen showed 110 or more and the baby was under 100'],
    ['false_flag', 'Right seconds called wrong'], ['right_doubted', 'Right seconds it could not vouch for'],
  ];
  return h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Results table' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Method'), ...cols.map(([, t]) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, ...Object.entries(block.rates).map(([name, r]) => h('tr', {}, h('th', { scope: 'row' }, name),
      ...cols.map(([k]) => h('td', {}, h('strong', {}, pct(r[k] as number)), range(block.interval_95[name]?.[k]))))))));
}

/** One hundred marks, one per hundredth of the wrong readings. Caught ones are filled. */
function marks(name: string, share: number, kind: string): HTMLElement {
  const caught = Math.round(share * 100);
  return h('div', { class: 'marks' }, h('p', {}, h('strong', {}, `${caught} of 100`), ` ${name}`),
    h('div', { class: `grid ${kind}`, role: 'img', 'aria-label': `${name}: ${caught} of every 100 wrong readings caught` }, ...Array.from({ length: 100 }, (_, i) => h('i', { class: i < caught ? 'hit' : '' }))));
}

const link = (href: string, text: string) => h('a', { href, rel: 'noreferrer' }, text);

export async function proofView(root: HTMLElement, _store: Store, signal: AbortSignal): Promise<void> {
  const answer = await fetch('data/results.json');
  if (!answer.ok) throw new Error('The results file is missing. Run the evaluation, then rebuild the page.');
  const r = (await answer.json()) as Results;
  if (signal.aborted) return;
  const same = r.same_false_flags[0], sure = r.same_false_flags_interval_95, by = sure.births_where_more_was_caught_by, her = r.same_false_flags_while_her_sensor_gives_a_number[0];
  const each = r.by_birth, model = r.events[MODEL], alarm = r.events[ALARM], share = (x: Group) => `${pct(x.model_caught)} against ${pct(x.alarm_caught)}`;
  root.replaceChildren(h('div', { class: 'read' },
    h('section', {}, h('h1', {}, `It noticed ${pct(same.model_caught)} of the wrong seconds. A simulated monitor alarm noticed ${pct(same.alarm_caught)}.`),
      h('p', {}, `The test covers ${r.births} births the model had never seen. In ${r.births_with_a_mixup} of them the screen was wrong at some point, ${Math.round(same.wrong_minutes)} minutes in total. The electrode on the baby’s head decided who was right. Both methods were set to flag the same share of correct seconds, ${(same.false_flag * 100).toFixed(1)}%.`),
      h('div', { class: 'pair' }, marks('noticed by the simulated alarm', same.alarm_caught, 'alarm'), marks('noticed by this model', same.model_caught, 'model')),
      h('p', {}, `The alarm compares the baby’s number with the mother’s, so it needs her sensor. In ${pct(each.her_sensor_gave_no_number)} of the wrong seconds her sensor gave no number. Where it did, the alarm noticed ${pct(her.alarm_caught)} and the model ${pct(her.model_caught)}. Makers do not publish their exact alarm rules, so this alarm is an approximation: both numbers within 5 beats.`)),
    h('section', {}, h('h2', {}, 'How much depends on a few births'),
      h('p', {}, `Fifty births are few, and long mix-ups weigh more. Drawing the births again at random 1,000 times gives ${between(sure.model_caught)} for the model and ${between(sure.alarm_caught)} for the alarm in 95 of 100 draws. The model noticed more in ${by.model} births, the alarm in ${by.alarm}, and they were equal in ${by.equal}.`),
      h('ul', {},
        h('li', {}, `Without the birth that has the longest mix-ups: ${share(each.without_largest)}.`),
        h('li', {}, `In the ${each.mostly_right_births.births} births where the screen was mostly right: ${share(each.mostly_right_births)}.`),
        each.mostly_wrong_births.births > 0 && h('li', {}, `In the ${each.mostly_wrong_births.births} births where it was mostly wrong: ${share(each.mostly_wrong_births)}. There the model also flagged ${pct(each.mostly_wrong_births.model_false)} of the few correct seconds. It notices that something is wrong with the whole recording, and cannot pick out single moments.`),
        h('li', {}, `In the middle birth of the ${each.median_birth.births} with at least 30 wrong seconds: ${pct(each.median_birth.model_caught)} against ${pct(each.median_birth.alarm_caught)}.`))),
    h('section', {}, h('h2', {}, 'As the demo uses it'),
      h('p', {}, 'Above, the threshold was set so that both methods flag equally often. The demo uses fixed thresholds from 25 other births, and the model may also answer “can’t tell”. Brackets show the range for 95% of resampled groups of births.'), table(r.all)),
    h('section', {}, h('h2', {}, 'With the mother’s sensor on'), table(r['sensor on'])),
    h('section', {}, h('h2', {}, 'With her sensor off or silent for a minute'), table(r['sensor off'])),
    h('section', {}, h('h2', {}, 'Mix-ups that lasted 15 seconds or more'),
      h('p', {}, `The model flagged ${model.caught} of ${model.events}, the simulated alarm ${alarm.caught}. ${model.fresh} of them began after a clean stretch. The model noticed ${model.fresh_caught} of those${model.median_delay_s === null ? '' : `, half of them within ${Math.round(model.median_delay_s)} seconds of the start`}. The alarm noticed ${alarm.fresh_caught}.`)),
    h('section', {}, h('h2', {}, 'What this does not show'),
      h('ul', {},
        h('li', {}, 'All recordings come from one hospital and one monitor brand. Another hospital may differ.'),
        h('li', {}, 'Only births where staff also attached the electrode could be checked. Staff do that when something already looks difficult, so mix-ups are more common here than in most births.'),
        h('li', {}, `When the baby’s heart really was slow, the model wrongly took it for the mother in ${pct(r.all.rates[MODEL].slow_baby_flagged)} of those seconds. That is why every number under 110 asks for help, whatever the model thinks.`),
        h('li', {}, 'The electrode is a very good judge, not a perfect one. Pieces shorter than five seconds are left out. In the design births, experts still disagreed with it in about one of ten wrong seconds.'),
        h('li', {}, 'It was tested on recordings, not beside a bed. No clinician has reviewed it.'))),
    h('section', {}, h('h2', {}, 'Where the data and the idea come from'),
      h('p', {}, 'The recordings were published by the team of Samuel Boudet at Lille Catholic Hospitals. In 2022 they built a deep learning method for this problem. It notices more on these recordings, but it was trained on them and needs the finished recording. ', link('https://doi.org/10.3390/bios12090691', 'Read their paper'), ' or ', link('https://github.com/utsb-fmm/FHRMA', 'open their data'), '.'),
      h('p', {}, 'In the public files the belt and the electrode of the same birth are separate and not linked. This project matched them by their identical contraction curves, then used the electrode to check a model that runs second by second.'),
      h('p', {}, 'What staff should do when the reading is in doubt follows ', link('https://www.nice.org.uk/guidance/ng229', 'NICE guideline NG229'), '.'))));
}
