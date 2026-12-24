import { coincidence } from './alarm';
import { evidence } from './evidence';
import {
  check,
  outside,
  slowHeart,
  suspects,
  type Check,
  type Outside,
  type SlowHeart,
  type Suspect,
} from './moments';
import { HOLD_SECONDS, lastNumber, type Recording } from './recording';
import type { Reading } from './run';
import { agree, record, type Block } from './record';
import { headline, isLow, isSure, mark, type Mark, type Policy, type Verdict } from './verdict';

/** Everything known about one recorded second. The numbers, the answer and the alarm always describe this same second. */
export interface Instant {
  second: number;
  screen: number;
  mother: number;
  baby: number;
  /** Null while the model has not read this far. */ verdict: Verdict | null;
  headline: string;
  /** Her sensor gave a number within the last minute. */ sure: boolean;
  alarm: boolean;
  /** The moment in the recording from which the answer could be shown. */ knownAt: number;
}

/** One recording with its answers. */
export class Session {
  readonly alarm: Uint8Array;
  /** Seconds from the end of a second until its answer can be shown. */ readonly late: number;
  readings: Reading[];
  private marks: (Mark | null)[] = [];

  /** `delay` is how many seconds the network listens on before it answers. */
  constructor(
    readonly recording: Recording,
    delay: number,
    readonly policy: Policy,
    readings: Reading[] = [],
  ) {
    this.alarm = coincidence(recording);
    this.late = delay + HOLD_SECONDS;
    this.readings = readings;
  }

  /** Takes the answers when they arrive. They are worked out in the background. */
  learn(readings: Reading[]): void {
    this.readings = readings;
    this.marks = [];
  }

  /** The number the monitor showed in second `s`. It stays until a frozen value can be told from a real one, so nothing later is needed. */
  screenAt(s: number): number {
    return lastNumber(this.recording.belt, s + 1, HOLD_SECONDS);
  }

  /** The latest second about which the model could already have answered at time `now`. */
  judged(now: number): number {
    return Math.floor(now) - this.late - 1;
  }

  at(second: number): Instant {
    const s = Math.max(0, Math.min(this.recording.seconds - 1, Math.floor(second))),
      r = this.readings[s],
      screen = this.screenAt(s);
    const sure = !!r && isSure(r.motherAge, this.policy);
    return {
      second: s,
      ...this.numbers(s),
      verdict: r?.verdict ?? null,
      headline: r ? headline(r.verdict, screen, sure) : 'Reading',
      sure,
      alarm: this.alarm[s] === 1,
      knownAt: s + this.late + 1,
    };
  }

  /** The answer about one second, for a place that shows the number of second `shown` beside it. If that number is low, it decides the words: nobody should read “not the baby” next to a 98. An answer about a normal second says nothing about it either, so then only the question is left. */
  about(second: number, shown: number): Instant {
    const i = this.at(second),
      n = this.screenAt(shown);
    return i.verdict && isLow(n)
      ? { ...i, headline: headline(isLow(i.screen) ? i.verdict : 'cannot-tell', n, i.sure) }
      : i;
  }
  /** What can be said about a low number before its own answer is there: only the question whose it is. */
  unanswered(now: number): Instant {
    const i = this.at(now);
    return { ...i, verdict: 'cannot-tell', headline: headline('cannot-tell', i.screen) };
  }
  /** What the AI says while time runs. Its answer is late and speaks of an earlier second. If the number on the screen has become low since, that answer says nothing about it, neither “not the baby” nor “no mix-up found”. */
  live(now: number): Instant {
    const before = this.at(this.judged(now));
    return isLow(this.screenAt(now)) && !isLow(before.screen) ? this.unanswered(now) : before;
  }

  /** One fact in the recorded numbers that fits the doubt, or that the mother's sensor is missing. */
  reason(s: number): string | null {
    const r = this.readings[s];
    if (!r || r.verdict === 'no-signal' || r.verdict === 'no-mixup-found') return null;
    return isSure(r.motherAge, this.policy)
      ? evidence(this.recording, s)
      : 'The mother’s sensor had given no number for over a minute.';
  }

  /** How each second is drawn, for the seconds read so far. */
  drawn(): (Mark | null)[] {
    for (let s = this.marks.length; s < this.readings.length; s++)
      this.marks[s] = mark(
        this.readings[s].verdict,
        this.screenAt(s),
        isSure(this.readings[s].motherAge, this.policy),
      );
    return this.marks;
  }

  /** Her sensor was silent for most of the recording. Then the unsure moments are nearly all there is, and they are listed from the start. */
  deaf(): boolean {
    return this.readings.filter((r) => !isSure(r.motherAge, this.policy)).length * 2 > this.readings.length;
  }
  moments(): Suspect[] {
    return suspects(this.readings, this.policy, (s) => this.screenAt(s), this.late, this.counted());
  }

  /** Whether her sensor sent a new number within this second. A held one is up to six seconds old. */
  fresh(s: number): boolean {
    const m = this.recording.mother;
    return [0, 1, 2, 3].some((k) => m[s * 4 + k] > 0);
  }
  /** How many seconds ago her sensor sent its last number, as long as the AI still counts on it. Null after that. */
  since(s: number): number | null {
    for (let k = 0; k <= Math.min(s, this.policy.motherSilent); k++) if (this.fresh(s - k)) return k;
    return null;
  }
  /** The three numbers of one second. */
  readonly numbers = (s: number) => ({
    screen: this.screenAt(s),
    mother: lastNumber(this.recording.mother, s + 1, 6),
    baby: lastNumber(this.recording.electrode, s + 1, 3),
  });
  /** What the electrode says about a stretch, and where else it shows the screen to be wrong. */
  check(m: { from: number; to: number; at: number }): Check {
    const e = this.recording.electrode;
    return check(
      m,
      this.numbers,
      (s) => this.readings[s]?.verdict === 'not-the-baby',
      (s) => [0, 1, 2, 3].some((k) => e[s * 4 + k] > 0),
    );
  }
  outside(listed: Suspect[]): Outside {
    return outside(this.recording.seconds, listed, this.numbers);
  }
  /** How long the electrode measured a slow heart. `named` are the stretches in which a normal number hid it. */
  slow(named: { from: number; to: number }[]): SlowHeart {
    return slowHeart(this.recording.seconds, named, this.numbers);
  }
  /** Seconds the AI flagged, and those it was unsure about, outside the given stretches. */
  beyond(listed: { from: number; to: number }[]): [number, number] {
    const n = { likely: 0, unclear: 0 };
    this.drawn().forEach((d, s) => {
      if (d && !listed.some((m) => s >= m.from && s < m.to)) n[d]++;
    });
    return [n.likely, n.unclear];
  }

  /** The birth in blocks of five minutes. */
  record(): Block[] {
    return agree(this.counted(), this.moments());
  }
  /** The blocks by their own seconds alone. */
  private counted(): Block[] {
    return record(this.readings, this.policy, this.recording.seconds, (s) => this.screenAt(s));
  }
}
