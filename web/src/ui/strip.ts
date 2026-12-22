import { HZ, type Recording } from '../core/recording';
import type { Mark } from '../core/verdict';

/** Draws the paper strip a birth monitor prints: heart rates above, contractions below. */
export const INK = { screen: '#10212b', baby: '#1746d1', mother: '#c81e5b', grid: '#f6d3d8', gridStrong: '#eba9b3', paper: '#ffffff', toco: '#7b8a92', flag: '#b36b00', doubt: '#6f838b', soft: '#5a6b73' };
const LOW = 50, HIGH = 200, TOCO_SHARE = 0.17, FONT = '"Atkinson Hyperlegible Next Variable", sans-serif';

export interface StripView {
  recording: Recording;
  /** Seconds shown, left to right. */ from: number; to: number;
  /** Nothing after this second is drawn. */ now: number;
  showBaby?: boolean;
  /** 0 to 1: how much of the electrode line has been printed. */ babyProgress?: number;
  showMother?: boolean;
  marks?: (Mark | null)[];
  /** Seconds in which the simulated alarm rings. Drawn as a second row under the model's. */ alarm?: Uint8Array;
  /** The second the current answer is about. */ judged?: number;
  labels?: boolean;
}

interface Box { x: number; y: number; w: number; h: number }

/** Diagonal stripes, for slow seconds that may be the mother or a baby in trouble. */
function hatch(ctx: CanvasRenderingContext2D, line: string, ground: string): CanvasPattern {
  const tile = document.createElement('canvas'), t = tile.getContext('2d')!; tile.width = tile.height = 10;
  t.fillStyle = ground; t.fillRect(0, 0, 10, 10); t.strokeStyle = line; t.lineWidth = 3.4;
  for (const x of [-10, 0, 10]) { t.beginPath(); t.moveTo(x, 10); t.lineTo(x + 10, 0); t.stroke(); }
  return ctx.createPattern(tile, 'repeat')!;
}

export class Strip {
  private readonly ctx: CanvasRenderingContext2D;
  private last: StripView | null = null;
  private readonly stripes: Record<'pale' | 'strong', CanvasPattern>;
  private zoom = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot draw the strip.');
    this.ctx = ctx; this.stripes = { pale: hatch(ctx, 'rgba(255,176,0,.45)', 'rgba(255,255,255,0)'), strong: hatch(ctx, INK.flag, '#ffe3a3') };
    new ResizeObserver(() => this.last && this.draw(this.last)).observe(canvas);
  }

  draw(v: StripView): void {
    this.last = v;
    const { canvas, ctx } = this, ratio = Math.min(3, devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = INK.paper; ctx.fillRect(0, 0, w, h);
    // Text on the strip grows with the reader's own text size.
    this.zoom = Math.min(1.5, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);
    const axis = (w < 600 ? 30 : 46) * this.zoom, tip = v.labels ? (w < 600 ? 88 : 170) * this.zoom : 14, toco = h * TOCO_SHARE, rows = v.alarm ? 38 : 0;
    const heart: Box = { x: axis, y: 12, w: w - axis - tip, h: h - toco - 34 - rows };
    const press: Box = { x: axis, y: h - toco - 10, w: heart.w, h: toco };
    this.grid(v, heart, press);
    if (v.marks) this.verdicts(v, heart);
    this.contractions(v, press);
    if (v.showMother) {
      // A broad pale band under the screen's line, so that one can see the screen following her.
      this.trace(v, heart, v.recording.mother, 'rgba(200,30,91,.24)', w < 600 ? 9 : 14, v.now);
      this.trace(v, heart, v.recording.mother, INK.mother, 1.6, v.now);
    }
    this.trace(v, heart, v.recording.belt, INK.screen, w < 600 ? 2.4 : 3.2, v.now);
    const babyUntil = v.from + (v.now - v.from) * (v.babyProgress ?? 1);
    if (v.showBaby) this.trace(v, heart, v.recording.electrode, INK.baby, w < 600 ? 3 : 4.2, babyUntil);
    if (v.labels) this.labels(v, heart, babyUntil);
  }

  private x(v: StripView, b: Box, second: number): number { return b.x + ((second - v.from) / (v.to - v.from)) * b.w; }
  private y(b: Box, bpm: number): number { return b.y + (1 - (Math.min(HIGH, Math.max(LOW, bpm)) - LOW) / (HIGH - LOW)) * b.h; }

  private grid(v: StripView, heart: Box, press: Box): void {
    const { ctx } = this, small = heart.w < 500;
    const span = v.to - v.from, minor = span <= 150 ? 10 : span <= 400 ? 30 : 60, major = span <= 400 ? 60 : 300;
    ctx.lineWidth = 1;
    for (let s = Math.ceil(v.from / minor) * minor; s <= v.to; s += minor) {
      const x = Math.round(this.x(v, heart, s)) + 0.5;
      ctx.strokeStyle = s % major === 0 ? INK.gridStrong : INK.grid;
      ctx.beginPath(); ctx.moveTo(x, heart.y); ctx.lineTo(x, heart.y + heart.h); ctx.moveTo(x, press.y); ctx.lineTo(x, press.y + press.h); ctx.stroke();
    }
    ctx.font = `500 ${(small ? 12 : 15) * this.zoom}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let b = LOW; b <= HIGH; b += 10) {
      const y = Math.round(this.y(heart, b)) + 0.5;
      ctx.strokeStyle = b % 50 === 0 ? INK.gridStrong : INK.grid;
      ctx.beginPath(); ctx.moveTo(heart.x, y); ctx.lineTo(heart.x + heart.w, y); ctx.stroke();
      if (b % 50 === 0) { ctx.fillStyle = INK.soft; ctx.fillText(String(b), heart.x - 7, y); }
    }
    ctx.strokeStyle = INK.gridStrong; ctx.strokeRect(press.x + 0.5, press.y + 0.5, press.w, press.h);
  }

  /** Amber behind stretches flagged as not the baby, stripes where the rate is slow, grey where the model will not vouch. */
  private verdicts(v: StripView, b: Box): void {
    const { ctx } = this, list = v.marks!, w = b.w / (v.to - v.from), row = b.y + b.h + 7;
    const until = Math.min(list.length, v.now), start = Math.max(0, Math.floor(v.from));
    for (let s = start; s < until; s++) {
      const mark = list[s]; if (!mark) continue;
      const x = this.x(v, b, s);
      ctx.fillStyle = mark === 'slow' ? this.stripes.pale : mark === 'not-the-baby' ? 'rgba(255,176,0,.5)' : 'rgba(150,168,174,.3)'; ctx.fillRect(x, b.y, w + 0.6, b.h);
      ctx.fillStyle = mark === 'slow' ? this.stripes.strong : mark === 'not-the-baby' ? INK.flag : INK.doubt; ctx.fillRect(x, v.alarm ? row : b.y - 8, w + 0.6, v.alarm ? 11 : 7);
    }
    if (v.alarm) {
      ctx.fillStyle = INK.screen;
      for (let s = start; s < Math.min(v.alarm.length, v.now); s++) if (v.alarm[s]) ctx.fillRect(this.x(v, b, s), row + 17, w + 0.6, 11);
      ctx.strokeStyle = INK.gridStrong; ctx.lineWidth = 1;
      for (const y of [row, row + 17]) ctx.strokeRect(b.x + 0.5, y + 0.5, b.w, 11);
      if (v.labels) {
        const small = b.w < 500; ctx.font = `600 ${(small ? 12 : 15) * this.zoom}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = INK.soft;
        ctx.fillText(small ? 'Model' : 'This model', b.x + b.w + 9, row + 6); ctx.fillText(small ? 'Alarm' : 'Simulated alarm', b.x + b.w + 9, row + 23);
      }
    }
    if (v.judged !== undefined && v.judged >= v.from) {
      const x = Math.round(this.x(v, b, v.judged + 0.5)) + 0.5;
      ctx.strokeStyle = INK.doubt; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(x, b.y); ctx.lineTo(x, b.y + b.h); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  private trace(v: StripView, b: Box, series: Float32Array, color: string, width: number, until: number): void {
    const { ctx } = this;
    ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y - 4, b.w, b.h + 8); ctx.clip();
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    let previous = 0;
    const end = Math.min(series.length, Math.floor(until * HZ));
    for (let i = Math.max(0, Math.floor(v.from * HZ)); i < end; i++) {
      const bpm = series[i];
      if (bpm > 0) {
        const x = this.x(v, b, i / HZ), y = this.y(b, bpm);
        // A monitor lifts its pen on a jump, so the line must not suggest values in between.
        if (previous > 0 && Math.abs(bpm - previous) < 18) ctx.lineTo(x, y); else { ctx.moveTo(x, y); ctx.lineTo(x + 0.1, y); }
      }
      previous = bpm;
    }
    ctx.stroke(); ctx.restore();
  }

  private contractions(v: StripView, b: Box): void {
    const { ctx } = this, end = Math.min(v.recording.toco.length, Math.floor(v.now * HZ));
    ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip(); ctx.strokeStyle = INK.toco; ctx.lineWidth = 1.8; ctx.beginPath();
    for (let i = Math.max(0, Math.floor(v.from * HZ)), first = true; i < end; i += 2, first = false) {
      const x = this.x(v, b, i / HZ), y = b.y + b.h * (1 - Math.min(100, v.recording.toco[i]) / 100);
      if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();
    const span = v.to - v.from, length = span < 120 ? `${Math.round(span)} seconds` : `${Math.round(span / 60)} minutes`;
    ctx.font = `500 ${(b.w < 500 ? 11.5 : 14) * this.zoom}px ${FONT}`; ctx.fillStyle = INK.soft; ctx.textBaseline = 'top';
    ctx.textAlign = 'left'; ctx.fillText('Contractions', b.x + 6, b.y + 4); ctx.textAlign = 'right'; ctx.fillText(length, b.x + b.w - 6, b.y + 4);
  }

  private labels(v: StripView, b: Box, babyUntil: number): void {
    const { ctx } = this, small = b.w < 500, size = (small ? 14 : 20) * this.zoom;
    const items: { y: number; text: string; color: string; x: number }[] = [];
    const add = (series: Float32Array, until: number, text: string, color: string, patience: number) => {
      const end = Math.min(series.length, Math.floor(until * HZ)) - 1;
      for (let i = end; i > Math.max(0, end - patience * HZ); i--) if (series[i] > 0) { items.push({ y: this.y(b, series[i]), x: this.x(v, b, until), text: `${text} ${Math.round(series[i])}`, color }); return; }
    };
    add(v.recording.belt, v.now, 'Screen', INK.screen, 4);
    if (v.showBaby) add(v.recording.electrode, babyUntil, 'Baby', INK.baby, 6);
    if (v.showMother) add(v.recording.mother, v.now, 'Mother', INK.mother, 20);
    items.sort((p, q) => p.y - q.y);
    for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + size + 6);
    ctx.font = `750 ${size}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const it of items) { ctx.fillStyle = it.color; ctx.fillText(it.text, Math.min(it.x + 9, b.x + b.w + 9), it.y); }
  }
}
