import type { Store } from '../core/store';
import { h } from './dom';

interface Rates { caught: number; cannot_tell: number; false_reassurance: number; danger_missed: number; false_flag: number; right_doubted: number; slow_baby_flagged: number; minutes: { wrong: number; danger: number; right: number; slow_baby: number } }
type Interval = Record<string, [number, number]>;
interface Block { rates: Record<string, Rates>; interval_95: Record<string, Interval> }
interface Results {
  births: number; births_with_a_mixup: number; scored_at: string; revision: string;
  same_false_flags: { false_flag: number; alarm_caught: number | null; model_caught: number; slow_baby_flagged: number }[];
  same_false_flags_interval_95: { alarm_caught: [number, number]; model_caught: [number, number]; difference: [number, number]; births_where_more_was_caught_by: { model: number; alarm: number; equal: number } };
  events: Record<string, { events: number; caught: number; median_delay_s: number | null }>;
  all: Block; 'sensor on': Block; 'sensor off': Block;
}

const pct = (v: number | null | undefined) => (v === null || v === undefined ? 'none' : `${Math.round(v * 100)}%`);
const range = (r?: [number, number] | [null, null]) => (r && r[0] !== null && r[1] !== null ? ` (${Math.round(r[0] * 100)} to ${Math.round(r[1] * 100)})` : '');

function table(block: Block): HTMLElement {
  const cols: [keyof Rates, string][] = [
    ['false_reassurance', 'Wrong readings nobody questioned'], ['danger_missed', 'Same, while the baby was under 100'],
    ['false_flag', 'Right readings called wrong'], ['right_doubted', 'Right readings it could not vouch for'],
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

export async function proofView(root: HTMLElement, _store: Store): Promise<void> {
  const answer = await fetch('data/results.json');
  if (!answer.ok) throw new Error('The results file is missing. Run the evaluation, then rebuild the page.');
  const r = (await answer.json()) as Results, same = r.same_false_flags[0], sure = r.same_false_flags_interval_95, by = sure.births_where_more_was_caught_by, model = r.events['This model'], alarm = r.events["Alarm in today's monitors"];
  root.replaceChildren(h('div', { class: 'read' },
    h('section', {}, h('h1', {}, `It caught ${pct(same.model_caught)} of the wrong readings. The alarm in today’s monitors caught ${pct(same.alarm_caught)}.`),
      h('p', {}, `Both were allowed the same number of false alarms, ${(same.false_flag * 100).toFixed(1)}% of correct seconds. The test covers ${r.births} births the model had never seen. In ${r.births_with_a_mixup} of them the screen was wrong at some point. The electrode on the baby’s head decided who was right.`),
      h('div', { class: 'pair' }, marks('caught by the alarm in today’s monitors', same.alarm_caught ?? 0, 'alarm'), marks('caught by this model', same.model_caught, 'model')),
      h('p', {}, `Fifty births are few. Drawing them again at random 1,000 times gives${range(sure.model_caught).replace('(', '').replace(')', '')}% for the model and${range(sure.alarm_caught).replace('(', '').replace(')', '')}% for the alarm in 95 of 100 draws. The model caught more in ${by.model} births, the alarm in ${by.alarm}, and they were equal in ${by.equal}.`)),
    h('section', {}, h('h2', {}, 'As the demo uses it'),
      h('p', {}, 'Here the model may also answer “can’t tell”. Brackets show the range for 95% of resampled groups of births.'), table(r.all)),
    h('section', {}, h('h2', {}, 'With the mother’s sensor on'), table(r['sensor on'])),
    h('section', {}, h('h2', {}, 'With her sensor off or silent for a minute'), table(r['sensor off'])),
    h('section', {}, h('h2', {}, 'Mix-ups that lasted 15 seconds or more'),
      h('p', {}, `The model flagged ${model.caught} of ${model.events}. Today’s alarm flagged ${alarm.caught}.${model.median_delay_s === null ? '' : ` Half of the model’s catches came within ${Math.round(model.median_delay_s) + 18} seconds of the start.`}`)),
    h('section', {}, h('h2', {}, 'What this does not show'),
      h('ul', {},
        h('li', {}, 'All recordings come from one hospital and one monitor brand. Another hospital may differ.'),
        h('li', {}, 'Only births where staff also attached the electrode could be checked. Staff do that when something already looks difficult, so mix-ups are more common here than in most births.'),
        h('li', {}, `When the baby’s heart really was slow, the model wrongly doubted who it was in ${pct(r.all.rates['This model'].slow_baby_flagged)} of those seconds. That is why a slow rate always says “get help and check now”.`),
        h('li', {}, 'It was tested on recordings, not beside a bed. No clinician has reviewed it.'))),
    h('section', {}, h('h2', {}, 'Where the data and the idea come from'),
      h('p', {}, 'The recordings were published by the team of Samuel Boudet at Lille Catholic Hospitals. They also built the first deep learning method for this problem. ', link('https://doi.org/10.3390/bios12090691', 'Read their 2022 paper'), ' or ', link('https://github.com/utsb-fmm/FHRMA', 'open their data'), '.'),
      h('p', {}, 'In the public files the belt and the electrode of the same birth are separate and not linked. This project matched them by their identical contraction curves, then used the electrode to check a model that runs second by second.'),
      h('p', {}, 'What staff should do when the reading is in doubt follows ', link('https://www.nice.org.uk/guidance/ng229', 'NICE guideline NG229'), '.'))));
}
