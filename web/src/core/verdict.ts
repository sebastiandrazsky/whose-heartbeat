/**
 * What the screen may say. There is deliberately no state that says the baby is fine:
 * the strongest reassurance is that no mix-up was found, which says nothing about the baby's health.
 */
export type Verdict = 'no-signal' | 'not-the-baby' | 'cannot-tell' | 'no-mixup-found';

/** Under this rate a reading may be a baby in trouble, so it is never dismissed. */
export const SLOW = 110;

export interface Policy {
  /** Probability above which the reading is flagged as not the baby. */ flag: number;
  /** Probability above which the reading is no longer trusted. */ doubt: number;
  /** Seconds without a reading from the mother's sensor after which nothing is confirmed. */ motherSilent: number;
}

export function decide(p: number, beltPresent: boolean, motherAge: number, policy: Policy): Verdict {
  if (!beltPresent || Number.isNaN(p)) return 'no-signal';
  if (p > policy.flag) return 'not-the-baby';
  if (p > policy.doubt || motherAge > policy.motherSilent) return 'cannot-tell';
  return 'no-mixup-found';
}

export interface Message { title: string; detail: string }

/** What to do follows NICE NG229, 1.4.6 to 1.4.8: find out whose heart it is, and call for help if doubt remains. */
export function message(v: Verdict, screenRate: number, motherAge: number, policy: Policy): Message {
  const slow = screenRate > 0 && screenRate < SLOW;
  switch (v) {
    case 'not-the-baby':
      return slow
        ? { title: 'Slow rate. Baby or mother?', detail: 'This may be the mother, or a baby in trouble. Get help and check now.' }
        : { title: 'Likely not the baby', detail: 'The baby’s heart rate is unknown. Check now.' };
    case 'cannot-tell':
      return motherAge > policy.motherSilent
        ? { title: 'Can’t tell', detail: 'No pulse from the mother. Put her finger clip on.' }
        : { title: 'Can’t tell', detail: 'The reading does not fit. Check the mother’s pulse.' };
    case 'no-mixup-found':
      return { title: 'No mix-up found', detail: 'This does not say the baby is well.' };
    case 'no-signal':
      return { title: 'No reading', detail: 'The belt sensor shows no heart rate.' };
  }
}
