import type { Decision } from '../core/moments';
import type { Kept } from './kept';

/** Example decisions for the birth of the first page: whose heart it was, with a second inside each stretch. They show a finished record to someone who has not decided anything yet. The third number is the marked second where it is not the usual one: at 1:59:20 the first page asks its question. */
const BIRTH = 'DopMHRTrain0157',
  DECISIONS: [number, Decision, number?][] = [
    [1820, 'mother'],
    [1980, 'mother'],
    [2075, 'unclear'],
    [2150, 'mother'],
    [4365, 'neither'],
    [4765, 'neither'],
    [6665, 'changed'],
    [7160, 'mother', 7160],
    [7300, 'mother'],
    [7430, 'mother'],
    [7550, 'mother'],
    [7660, 'mother'],
  ];
/** The address of the finished record. */
export const FINISHED = `#review?birth=${BIRTH}&example=1`;
/** The birth the page offers to start with, and to whoever has seen the answers of the first one: the first page shows nothing of it. Both the birth and the moment it opens with were picked by hand from the lists of the eleven. The mother's sensor gives no number there, so the simulated alarm has nothing to compare and stays silent. The electrode can check it. */
export const UNSEEN = { birth: 'DopMHRTrain0198', at: 1064 };
/** The address of that moment. */
export const OFFERED = `#review?birth=${UNSEEN.birth}&at=${UNSEEN.at}`;

/** The visitor's decisions, and an example for each stretch they have not decided. What they decided stays as it is. */
export function filled(
  birth: string,
  decided: Map<number, Kept>,
  stretches: { from: number; to: number; at: number }[],
): Map<number, Kept> {
  const all = new Map(decided);
  if (birth === BIRTH)
    for (const m of stretches) {
      const said = DECISIONS.find(([s]) => s >= m.from && s < m.to);
      if (said && !all.has(m.from))
        all.set(m.from, { at: said[2] ?? m.at, decision: said[1], example: true });
    }
  return all;
}
