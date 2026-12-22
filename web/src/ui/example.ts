import type { Decision } from '../core/moments';
import type { Kept } from './kept';

/** Example decisions for one birth: whose heart it was, with a second inside each stretch. They show a finished record to someone who has not decided anything yet. */
const BIRTH = 'DopMHRTrain0130',
  DECISIONS: [number, Decision][] = [
    [862, 'mother'],
    [935, 'mother'],
    [1144, 'changed'],
    [1171, 'mother'],
    [1257, 'mother'],
    [1467, 'mother'],
    [1509, 'unclear'],
    [1661, 'unclear'],
  ];
/** The address of the finished record. */
export const FINISHED = `#review?birth=${BIRTH}&example=1`;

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
      if (said && !all.has(m.from)) all.set(m.from, { at: m.at, decision: said[1], example: true });
    }
  return all;
}
