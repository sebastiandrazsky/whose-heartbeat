import type { Decision } from '../core/moments';
import type { Kept } from './kept';

/** Example decisions for the birth of the first page: whose heart it was, with a second inside each moment. They show a finished record to someone who has not decided anything yet. */
const BIRTH = 'DopMHRTrain0157',
  DECISIONS: [number, Decision][] = [
    [1820, 'mother'],
    [1980, 'mother'],
    [2075, 'unclear'],
    [2150, 'mother'],
    [4365, 'neither'],
    [4765, 'neither'],
    [6665, 'changed'],
    [7160, 'mother'],
    [7300, 'mother'],
    [7430, 'mother'],
    [7550, 'mother'],
    [7660, 'mother'],
  ];
/** The address of the finished record. */
export const FINISHED = `#review?birth=${BIRTH}&example=1`;
/** The birth the page offers to start with, and to whoever has seen the answers of the first one. Both the birth and the moment it opens with were picked by hand from the lists of the eleven. The monitor's line runs along the mother's pulse there, so a person can answer, and the electrode can check it. */
export const UNSEEN = { birth: 'DopMHRTrain0147', at: 7796 };
/** The recording that is offered as an example table. Twenty minutes of it show all columns filled, also the electrode's. */
export const SAMPLE = 'DopMHRTrain0198';
/** The address of that moment. */
export const OFFERED = `#review?birth=${UNSEEN.birth}&at=${UNSEEN.at}`;

/** The visitor's decisions, and an example for each moment they have not decided. What they decided stays as it is. */
export function filled(
  birth: string,
  decided: Map<number, Kept>,
  moments: { from: number; to: number }[],
): Map<number, Kept> {
  const all = new Map(decided);
  if (birth === BIRTH)
    for (const m of moments) {
      const said = DECISIONS.find(([s]) => s >= m.from && s < m.to);
      if (said && !all.has(m.from)) all.set(m.from, { decision: said[1], example: true });
    }
  return all;
}
