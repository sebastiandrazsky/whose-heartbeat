import type { Decision } from '../core/moments';

export interface Kept {
  decision: Decision;
  /** The first answer, if it was changed after the electrode was seen. */ first?: Decision;
  /** The second the reviewer was looking at. */ at: number;
  /** Not decided by the visitor, but filled in to show a finished record. */ example?: true;
}
/** What is stored for a decision. An answer the electrode had already checked stays beside the new one. Where it could check nothing, nothing was given away, and the new answer replaces the old one. */
export function answer(d: Decision, at: number, before: Kept | undefined, checked: boolean): Kept {
  const first =
    before && !before.example && checked
      ? (before.first ?? (before.decision === d ? undefined : before.decision))
      : undefined;
  return { at: before?.at ?? at, decision: d, ...(first ? { first } : {}) };
}
/** The same for the reader who is about to change an answer. */
export const whatStays = (before: Kept, checked: boolean): string =>
  before.example
    ? 'Your answer replaces the example.'
    : checked
      ? 'Your first answer stays in the record.'
      : 'Your new answer replaces the first one.';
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

/** An answer given on the first page, which the review takes over. Null when someone only had it shown. */
export const carried = new Map<string, { at: number; decision: Decision | null }>();
