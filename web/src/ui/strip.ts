import { HZ, type Recording } from '../core/recording';
import type { Verdict } from '../core/verdict';

/** Draws the paper strip a birth monitor prints: heart rates above, contractions below. */
export const INK = { screen: '#10212b', baby: '#1746d1', mother: '#c81e5b', grid: '#f6d3d8', gridStrong: '#eba9b3', paper: '#ffffff', toco: '#7b8a92', flag: '#b36b00', doubt: '#6f838b' };
const LOW = 50, HIGH = 200, TOCO_SHARE = 0.17;

export interface StripView {
  recording: Recording;
  /** Seconds shown, left to right. */ from: number; to: number;
  /** Nothing after this second is drawn. */ now: number;
  showBaby?: boolean;
  /** 0 to 1: how much of the electrode line has been printed. */ babyProgress?: number;
  showMother?: boolean;
  verdicts?: (Verdict | null)[];
  /** The second the current answer is about. */ judged?: number;
  labels?: boolean;
}

interface Box { x: number; y: number; w: number; h: number }

export class Strip {
  private readonly ctx: CanvasRenderingContext2D;
  private last: StripView | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot draw the strip.');
    this.ctx = ctx;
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
    const axis = w < 600 ? 34 : 46, tip = v.labels ? (w < 600 ? 92 : 170) : 14, toco = h * TOCO_SHARE;
    const heart: Box = { x: axis, y: 12, w: w - axis - tip, h: h - toco - 34 };
    const press: Box = { x: axis, y: h - toco - 10, w: heart.w, h: toco };
    this.grid(v, heart, press);
    if (v.verdicts) this.verdicts(v, heart);
    this.contractions(v, press);
    if (v.showMother) this.trace(v, heart, v.recording.mother, INK.mother, 2, v.now);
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
    ctx.font = `500 ${small ? 12 : 15}px "Atkinson Hyperlegible Next Variable", sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let b = LOW; b <= HIGH; b += 10) {
      const y = Math.round(this.y(heart, b)) + 0.5;
      ctx.strokeStyle = b % 50 === 0 ? INK.gridStrong : INK.grid;
      ctx.beginPath(); ctx.moveTo(heart.x, y); ctx.lineTo(heart.x + heart.w, y); ctx.stroke();
      if (b % 50 === 0) { ctx.fillStyle = '#5a6b73'; ctx.fillText(String(b), heart.x - 7, y); }
    }
    ctx.strokeStyle = INK.gridStrong; ctx.strokeRect(press.x + 0.5, press.y + 0.5, press.w, press.h);
  }

  /** Amber behind stretches flagged as not the baby, grey behind stretches the model will not vouch for. */
  private verdicts(v: StripView, b: Box): void {
    const { ctx } = this, list = v.verdicts!, w = b.w / (v.to - v.from);
    for (let s = Math.max(0, Math.floor(v.from)); s < Math.min(list.length, v.now); s++) {
      const state = list[s];
      if (state !== 'not-the-baby' && state !== 'cannot-tell') continue;
      ctx.fillStyle = state === 'not-the-baby' ? 'rgba(255,176,0,.5)' : 'rgba(150,168,174,.3)';
      const x = this.x(v, b, s); ctx.fillRect(x, b.y, w + 0.6, b.h);
      ctx.fillStyle = state === 'not-the-baby' ? INK.flag : INK.doubt; ctx.fillRect(x, b.y - 8, w + 0.6, 7);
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
  }

  private labels(v: StripView, b: Box, babyUntil: number): void {
    const { ctx } = this, small = b.w < 500, size = small ? 14 : 20;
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
    ctx.font = `750 ${size}px "Atkinson Hyperlegible Next Variable", sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const it of items) { ctx.fillStyle = it.color; ctx.fillText(it.text, Math.min(it.x + 9, b.x + b.w + 9), it.y); }
  }
}
