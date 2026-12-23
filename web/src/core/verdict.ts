/**
 * What the screen may say. There is deliberately no state that says the baby is fine:
 * the strongest reassurance is that no mix-up was found, which says nothing about the baby's health.
 */
export type Verdict = 'no-signal' | 'not-the-baby' | 'cannot-tell' | 'no-mixup-found';

/** Under this rate a reading may be a baby in trouble, so it is never dismissed. */
export const SLOW = 110;
/** The screen shows a number, and it is a low one. */
export const isLow = (screenRate: number): boolean => screenRate > 0 && screenRate < SLOW;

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

/** A flag without a recent number from the mother's sensor is right about one time in three, with one about seven times in ten (design births). */
export const isSure = (motherAge: number, policy: Policy): boolean => motherAge <= policy.motherSilent;

/** What the model found about one second, in words. Under 110 it never says "not the baby": the low number may be the baby's own slow heart. */
export function headline(v: Verdict, screenRate: number, sure = true): string {
  if (v === 'no-signal') return 'No reading';
  const low = isLow(screenRate);
  if (v === 'no-mixup-found') return low ? 'Low number. No mix-up found' : 'No mix-up found';
  if (low) return 'Low number. Whose is it?';
  return v === 'cannot-tell' ? 'Can’t tell' : sure ? 'Likely not the baby' : 'Possibly not the baby';
}

/** How a second is drawn. The same rule as in the words: under 110 it is never drawn as "likely not the baby". */
export type Mark = 'likely' | 'unclear';
export function mark(v: Verdict, screenRate: number, sure = true): Mark | null {
  if (v === 'no-signal' || v === 'no-mixup-found') return null;
  return v === 'not-the-baby' && sure && !isLow(screenRate) ? 'likely' : 'unclear';
}
