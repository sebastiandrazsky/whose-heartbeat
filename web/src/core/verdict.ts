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

/**
 * What to do follows NICE NG229, 1.4.6 to 1.4.8: find out whose heart it is, and call for help if doubt remains.
 * Under 110 every message warns, whatever the network thinks. A wrong "it is only the mother" would cost the most there.
 * How long "stays slow" is, a clinician has to decide. This program does not set a time.
 */
export function message(v: Verdict, screenRate: number, motherAge: number, policy: Policy): Message {
  const noClip = motherAge > policy.motherSilent;
  if (v === 'no-signal') return { title: 'No reading', detail: 'The belt shows no heart rate. Move it, or find the baby’s heart another way.' };
  if (screenRate > 0 && screenRate < SLOW) {
    return v === 'no-mixup-found'
      ? { title: 'Slow rate. No mix-up found.', detail: 'Treat it as the baby’s heart. If it stays slow, get help.' }
      : { title: 'Slow rate. Baby or mother?', detail: `This may be the mother, or a baby in trouble. ${noClip ? 'Put the mother’s finger clip on' : 'Check her pulse'} now. If it stays slow, get help.` };
  }
  if (v === 'not-the-baby') return { title: 'Likely not the baby', detail: `The baby’s heart rate is unknown. Check now.${noClip ? ' Put the mother’s finger clip on.' : ''}` };
  if (v === 'no-mixup-found') return { title: 'No mix-up found', detail: 'This does not say the baby is well.' };
  return { title: 'Can’t tell', detail: noClip ? 'No pulse from the mother. Check her sensor or put a finger clip on.' : 'The reading does not fit. Check the mother’s pulse.' };
}

/** What an answer commits to. A question such as "baby or mother?" commits to nothing. */
export function claim(v: Verdict, screenRate: number): 'baby' | 'other' | 'unsure' {
  if (v === 'no-mixup-found') return 'baby';
  return v === 'not-the-baby' && screenRate >= SLOW ? 'other' : 'unsure';
}

/** A slow number that the network has not answered yet, for example right after the belt found a heart again. It must not wait. */
export const SLOW_AND_UNANSWERED: Message = { title: 'Slow rate. Baby or mother?', detail: 'The model has no answer yet. Check the mother’s pulse now. If it stays slow, get help.' };

/** How a second is marked on the strip. Under 110 it is never marked as "likely not the baby". */
export type Mark = 'not-the-baby' | 'cannot-tell' | 'slow';
export function mark(v: Verdict, screenRate: number): Mark | null {
  if (v === 'no-signal') return null;
  if (screenRate > 0 && screenRate < SLOW) return 'slow';
  return v === 'no-mixup-found' ? null : v;
}
