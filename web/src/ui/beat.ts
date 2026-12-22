/** A heart someone can hear: two short low sounds a beat, made from a heart rate. Nothing here is recorded sound. */
export class Beat {
  /** Off until someone asks for it. */ on = false;
  private rate = 0;
  private last = 0;
  private timer = 0;
  private until = 0;
  private sound: AudioContext | null = null;
  constructor(
    private readonly each: () => void,
    signal: AbortSignal,
  ) {
    signal.addEventListener('abort', () => {
      clearTimeout(this.timer);
      this.rate = 0;
      void this.sound?.close();
    });
  }

  /** Browsers allow sound only after a click, so this has to be called from one. */
  toggle(): void {
    this.on = !this.on;
    if (this.on) {
      this.sound ??= new AudioContext();
      void this.sound.resume();
      this.hold(2000);
    }
  }
  /** Sounds while a finger or a mouse button is down, and for a moment after a key. */
  hold(ms = Infinity): void {
    this.until = performance.now() + ms;
  }
  release(): void {
    this.until = 0;
  }
  /** Beats a minute, or 0 for none. */
  follow(rate: number): void {
    this.rate = rate;
    if (rate && !this.timer) this.tick();
  }

  private tick = (): void => {
    this.timer = 0;
    if (!this.rate) return;
    const now = performance.now(),
      gap = 60000 / this.rate;
    if (now - this.last >= gap - 4) {
      this.last = now - this.last > 1.5 * gap ? now : this.last + gap;
      this.each();
      if (this.on && now < this.until) this.thump();
    }
    this.timer = window.setTimeout(this.tick, Math.max(4, this.last + gap - now));
  };
  private thump(): void {
    const c = this.sound;
    if (c?.state !== 'running') return;
    for (const [wait, pitch, level] of [
      [0, 110, 0.5],
      [Math.min(0.17, 20 / this.rate), 145, 0.28],
    ]) {
      const o = c.createOscillator(),
        g = c.createGain(),
        t = c.currentTime + wait;
      o.type = 'triangle';
      o.frequency.setValueAtTime(pitch * 1.8, t);
      o.frequency.exponentialRampToValueAtTime(pitch, t + 0.05);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.18);
    }
  }
}
