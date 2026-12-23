import type { Decision } from '../core/moments';

export interface Kept {
  decision: Decision;
  /** The first answer, if it was changed after the AI, the alarm and perhaps the electrode had answered. */ first?: Decision;
  /** The second the reviewer was looking at. */ at: number;
  /** Not decided by the visitor, but filled in to show a finished record. */ example?: true;
  /** The answers to this stretch had been on the screen before the decision. */ seen?: true;
}
/** What is stored for a decision. After every decision the AI answers, so whoever changes it afterwards has seen what the program thinks. The first answer stays beside the new one, also where no electrode could check it. `shown`: the answers had been on the screen before anything was decided. */
export function answer(d: Decision, at: number, before: Kept | undefined, shown = false): Kept {
  const mine = before?.example ? undefined : before,
    first = mine && (mine.first ?? (mine.decision === d ? undefined : mine.decision)),
    seen = mine ? mine.seen : shown;
  return {
    at: before?.at ?? at,
    decision: d,
    ...(first ? { first } : {}),
    ...(seen ? { seen: true } : {}),
  };
}
/** The same for the reader who is about to change an answer. */
export const whatStays = (before: Kept): string =>
  before.example ? 'Your answer replaces the example.' : 'Your first answer stays in the record.';
/** One review: decisions by the first second of their stretch, the blocks looked at, and what was written on the record. */
export interface Review {
  decided: Map<number, Kept>;
  looked: Set<number>;
  /** Also list the moments without a number from the mother's sensor. Null until someone chooses. */ more:
    boolean | null;
  caseNumber: string;
  reviewer: string;
  began: string;
  remarks: string;
}

/** Reviews live in this tab. They survive a reload and are gone when the tab is closed, because a hospital computer has many users. */
const reviews = new Map<string, Review>(),
  KEY = 'review ';
export function review(id: string): Review {
  let r = reviews.get(id);
  if (!r) {
    let old: Partial<Record<keyof Review, unknown>> = {};
    try {
      old = JSON.parse(sessionStorage.getItem(KEY + id) ?? '{}') as typeof old;
    } catch {
      /* storage may be switched off */
    }
    const words = (v: unknown) => (typeof v === 'string' ? v : '');
    r = {
      decided: new Map(Array.isArray(old.decided) ? (old.decided as [number, Kept][]) : []),
      looked: new Set(Array.isArray(old.looked) ? (old.looked as number[]) : []),
      more: typeof old.more === 'boolean' ? old.more : null,
      caseNumber: words(old.caseNumber),
      reviewer: words(old.reviewer),
      began: words(old.began),
      remarks: words(old.remarks),
    };
    reviews.set(id, r);
  }
  return r;
}
/** Stores a review as the visitor's own. */
export function keep(id: string, r: Review): void {
  reviews.set(id, r);
  try {
    sessionStorage.setItem(
      KEY + id,
      JSON.stringify({ ...r, decided: [...r.decided], looked: [...r.looked] }),
    );
  } catch {
    /* the review still works, it only does not survive a reload */
  }
}

/** The part of each birth that has been on the screen with its answers: the moment on the first page, the replay after it, or everything, in the finished record. It is one piece, because all of it lies around the same moment. */
const shown = new Map<string, [number, number]>();
function part(id: string): [number, number] {
  let p = shown.get(id);
  if (!p) {
    p = [0, 0];
    try {
      const old: unknown = JSON.parse(sessionStorage.getItem(`shown ${id}`) ?? 'null');
      if (Array.isArray(old)) p = [Number(old[0]) || 0, Number(old[1]) || 0];
    } catch {
      /* storage may be switched off */
    }
    shown.set(id, p);
  }
  return p;
}
/** Whether the visitor has seen the answers to any second of this stretch before. */
export const wasShown = (id: string, from = 0, to = Infinity): boolean =>
  from < part(id)[1] && to > part(id)[0];
/** Remembers, in this tab, that these seconds were on the screen with their answers. */
export function showed(id: string, from: number, to: number): void {
  const [a, z] = part(id),
    next: [number, number] = z ? [Math.min(a, from), Math.max(z, to)] : [from, to];
  if (next[0] === a && next[1] === z) return;
  shown.set(id, next);
  try {
    sessionStorage.setItem(`shown ${id}`, JSON.stringify(next));
  } catch {
    /* it only does not survive a reload */
  }
}

/** An answer given on the first page, which the review takes over. Null when someone only had it shown. `seen`: it came after the electrode had answered. */
export const carried = new Map<string, { at: number; decision: Decision | null; seen: boolean }>();
