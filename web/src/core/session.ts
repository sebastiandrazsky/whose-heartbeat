import { coincidence } from './alarm';
import { evidence } from './evidence';
import { suspects, type Suspect } from './moments';
import { HOLD_SECONDS, lastNumber, type Recording } from './recording';
import type { Reading } from './run';
import { record, type Block } from './record';
import { headline, isSure, mark, type Mark, type Policy, type Verdict } from './verdict';

/** Everything known about one recorded second. The numbers, the answer and the alarm always describe this same second. */
export interface Instant {
  second: number;
  screen: number; mother: number; baby: number;
  /** Null while the model has not read this far. */ verdict: Verdict | null;
  headline: string; /** Her sensor gave a number within the last minute. */ sure: boolean; reason: string | null; alarm: boolean;
  /** The moment in the recording from which the answer could be shown. */ knownAt: number;
}

/** One recording with its answers. */
export class Session {
  readonly alarm: Uint8Array;
  /** Seconds from the end of a second until its answer can be shown. */ readonly late: number;
  readings: Reading[];
  private marks: (Mark | null)[] = [];

  /** `delay` is how many seconds the network listens on before it answers. */
  constructor(readonly recording: Recording, delay: number, readonly policy: Policy, readings: Reading[] = []) { this.alarm = coincidence(recording); this.late = delay + HOLD_SECONDS; this.readings = readings; }

  /** Takes the answers when they arrive. They are worked out in the background. */
  learn(readings: Reading[]): void { this.readings = readings; this.marks = []; }

  /** The number the monitor showed in second `s`. It stays until a frozen value can be told from a real one, so nothing later is needed. */
  screenAt(s: number): number { return lastNumber(this.recording.belt, s + 1, HOLD_SECONDS); }

  /** The latest second about which the model could already have answered at time `now`. */
  judged(now: number): number { return Math.floor(now) - this.late - 1; }

  at(second: number): Instant {
    const s = Math.max(0, Math.min(this.recording.seconds - 1, Math.floor(second))), r = this.readings[s], screen = this.screenAt(s);
    const sure = !!r && isSure(r.motherAge, this.policy), silent = 'The mother’s sensor had been silent for over a minute';
    const reason = !r || r.verdict === 'no-signal' || r.verdict === 'no-mixup-found' ? null
      : !sure ? `${silent}${r.verdict === 'not-the-baby' ? ', so this is only a suspicion.' : '.'}` : evidence(this.recording, s);
    return {
      second: s, screen, mother: lastNumber(this.recording.mother, s + 1, 6), baby: lastNumber(this.recording.electrode, s + 1, 3),
      verdict: r?.verdict ?? null, headline: r ? headline(r.verdict, screen, sure) : 'Reading', sure, reason, alarm: this.alarm[s] === 1, knownAt: s + this.late + 1,
    };
  }

  /** How each second is drawn, for the seconds read so far. */
  drawn(): (Mark | null)[] {
    for (let s = this.marks.length; s < this.readings.length; s++) this.marks[s] = mark(this.readings[s].verdict, this.screenAt(s), isSure(this.readings[s].motherAge, this.policy));
    return this.marks;
  }

  moments(): Suspect[] { return suspects(this.readings, this.policy, (s) => this.screenAt(s), this.late); }

  /** The birth in blocks of five minutes. */
  record(): Block[] { return record(this.readings, this.policy, this.recording.seconds); }

  /** Seconds with a number on the screen, and how many of them were likely not the baby. */
  summary(): { shown: number; likely: number } {
    let shown = 0, likely = 0;
    for (const r of this.readings) if (r.verdict !== 'no-signal') { shown++; if (r.verdict === 'not-the-baby' && isSure(r.motherAge, this.policy)) likely++; }
    return { shown, likely };
  }
}
