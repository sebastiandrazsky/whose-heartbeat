import type { Instrument } from './instrument';

/** Lets time run through a recording, and moves it by hand. One place, so every page answers to the same keys. */
export class Player {
  playing = false;
  speed = 4;
  private last = 0;
  private time = 0;
  private frame = 0;
  constructor(
    readonly plot: Instrument,
    private readonly change: () => void,
    signal: AbortSignal,
  ) {
    signal.addEventListener('abort', () => this.pause());
    addEventListener('keydown', (e) => this.key(e), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.pause();
      },
      { signal },
    );
  }
  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }
  play(): void {
    const v = this.plot.view;
    if (v.at >= this.plot.end - 1) {
      this.time = v.from;
    } else this.time = v.at;
    this.playing = true;
    this.last = performance.now();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
    this.plot.set({ at: Math.floor(this.time), pen: this.time + 1, live: true, words: 'column' });
    this.change();
  }
  /** Time stops where it is. What comes later stays hidden until someone goes there. */
  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.plot.say();
    this.change();
  }
  private tick = (now: number): void => {
    if (!this.playing) return;
    this.time += (Math.min(400, now - this.last) / 1000) * this.speed;
    this.last = now;
    if (this.time >= this.plot.end - 1) {
      this.time = this.plot.end - 1;
      this.seek(this.time);
      return;
    }
    this.plot.set({ at: Math.floor(this.time), pen: this.time + 1 });
    this.frame = requestAnimationFrame(this.tick);
  };
  /** Moves to a second and stops there. */
  seek(second: number): void {
    const v = this.plot.view;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.plot.set({
      at: Math.max(v.from, Math.min(this.plot.end - 1, second)),
      pen: this.plot.end,
      live: false,
      words: 'column',
      line: 1,
      fall: 1,
    });
    this.change();
  }
  private key(e: KeyboardEvent): void {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      !this.plot.view.truth ||
      !this.plot.root.isConnected ||
      this.plot.root.closest('.away')
    )
      return;
    const t = e.target as HTMLElement,
      field = t.matches('input:not([type=range]),select,textarea');
    if (e.key === ' ' && !field && !t.matches('button,a,summary')) {
      e.preventDefault();
      if (!e.repeat) this.toggle();
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !field && !t.matches('input')) {
      e.preventDefault();
      this.seek(this.plot.view.at + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1));
    }
  }
}
