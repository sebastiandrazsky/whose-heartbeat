/** Heartbeat sounds made from the recorded numbers. They are generated, not a recording of the ultrasound. */
export class Heartbeat {
  private ctx: AudioContext | null = null;
  private timer = 0;
  private next = 0;
  muted = false;
  rate: () => number = () => 0;
  /** Lower for a slow, heavy beat; higher for a light one. */ pitch = 1;

  start(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
    this.next = this.ctx.currentTime + 0.05;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 40);
  }

  stop(): void { clearInterval(this.timer); this.timer = 0; }

  private schedule(): void {
    const c = this.ctx!;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime;
    while (this.next < c.currentTime + 0.12) {
      const bpm = this.rate();
      if (bpm > 0 && !this.muted) { this.thump(this.next, 62 * this.pitch, 0.5); this.thump(this.next + 0.32 * (60 / bpm), 78 * this.pitch, 0.28); }
      this.next += 60 / (bpm > 0 ? bpm : 60);
    }
  }

  private thump(at: number, hz: number, loudness: number): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(hz * 1.9, at); o.frequency.exponentialRampToValueAtTime(hz, at + 0.05);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(loudness, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
    o.connect(g).connect(c.destination); o.start(at); o.stop(at + 0.16);
  }
}
