// The word stands in the sea at its own baseline. The dot of the i is the Moon; the water follows it about, by the same rule as the rest of the game:
// high underneath, lower toward the edges of its sky. It can be picked up and moved. Let go and it comes back to the i.
import { rng } from './glyphs.ts';
import { WORD } from './word.ts';
import type { Clock } from './core.ts';

const LETTERS = new Path2D(WORD.map((g) => g.d).join('')), X0 = WORD[0].x0, X1 = WORD[WORD.length - 1].x1, WIDE = X1 - X0;
const REST = { x: 1602, y: -648 }, R_MOON = 82, UP = 700, DOWN = 470;
export interface MarkStyle { paper: string; water: string; moon: string; mare: string; rim?: string }
const NIGHT: MarkStyle = { paper: '#f3ecd9', water: '#8fb9c9', moon: '#fbf5e4', mare: '#ddd3ba' };
/** The same mark in indigo on a pale morning. */
export const MORNING: MarkStyle = { paper: '#1d2450', water: '#5d86a6', moon: '#fffcf2', mare: '#eadfc8', rim: '#1d2450' };

export class Wordmark {
  el: HTMLElement; private cv: HTMLCanvasElement; private g: CanvasRenderingContext2D; private disc: HTMLElement;
  private s = 0.2; private left = 80; private w = 0; private hh = 0; private dpr = 1; private time = 0; private off: (() => void) | null = null; private skip = 0;
  private m = { x: REST.x, y: REST.y, vx: 0, vy: 0 }; private water = { x: REST.x, v: 0, a: 0, va: 0 }; private held = false; private grab = [0, 0];
  private flight: { t: number; secs: number; from: number[]; to: number[]; out: boolean; up: number } | null = null; private lines: number[][] = []; private slivers: number[][] = [];
  /** how far off the Moon keeps itself, in units above its ordinary place */ aloof = 0;
  private style: MarkStyle;
  constructor(private clock: Clock, private calm: () => boolean, opt: { touchable?: boolean; style?: MarkStyle } = {}) {
    const st = (this.style = opt.style ?? NIGHT);
    this.el = document.createElement('span'); this.el.className = 'word'; this.el.setAttribute('aria-hidden', 'true');
    this.cv = document.createElement('canvas'); this.g = this.cv.getContext('2d')!; this.disc = document.createElement('span'); this.disc.className = 'word-moon' + (opt.touchable ? ' word-touch' : '');
    this.disc.innerHTML = `<svg viewBox="-50 -50 100 100"><path fill="${st.moon}"${st.rim ? ` stroke="${st.rim}" stroke-width="3.4"` : ''} d="M1-49.4C29-49 49.6-28 49.4 1 49 29 28 49.6-1 49.3-29 49-49.4 28-49.3-1-49-29-28-49.4 1-49.4Z"/><path fill="${st.mare}" d="M-22-30C-10-37 3-31 1-20-1-12-10-13-13-5-16 4-29 5-35-4-39-13-33-24-22-30ZM10-14C18-19 30-16 32-7 33 1 25 4 18 3 9 2 4-9 10-14ZM-18 16C-9 11 2 15 3 23 4 31-6 34-14 32-23 30-27 21-18 16ZM22 18C27 16 33 19 32 24 31 29 24 30 21 27 18 24 18 20 22 18Z"/></svg>`;
    this.el.append(this.cv, this.disc); const R = rng(9);
    for (let i = 0; i < 34; i++) this.lines.push([X0 - 700 + R() * (WIDE + 1400), 44 + R() * R() * 330, 90 + R() * 330, R(), 0.6 + R() * 0.8]);
    for (let i = 0; i < 15; i++) this.slivers.push([(R() - 0.5) * 2, i / 15, R(), 0.6 + R() * 0.7]);
    if (opt.touchable) {
      this.disc.addEventListener('pointerdown', (e) => { if (this.flight && this.flight.t < this.flight.secs * 0.7) return; this.flight = null; this.held = true; this.disc.setPointerCapture(e.pointerId); const p = this.unit(e); this.grab = [this.m.x - p[0], this.m.y - p[1]]; e.preventDefault(); e.stopPropagation(); });
      this.disc.addEventListener('pointermove', (e) => { if (!this.held) return; const p = this.unit(e); this.m.x = p[0] + this.grab[0]; this.m.y = Math.min(-300, p[1] + this.grab[1]); this.m.vx = this.m.vy = 0; });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.disc.addEventListener(t, () => (this.held = false));
    }
  }
  /** From the top of its box down to the highest thing in it: the Moon in her place over the i, px. */
  get head() { return (UP + REST.y - this.aloof - R_MOON - 25) * this.s; }
  private unit(e: PointerEvent) { const r = this.el.getBoundingClientRect(); return [(e.clientX - r.left) / this.s + X0, (e.clientY - r.top) / this.s - UP]; }
  /** Set the word `px` wide; `left`/`right` are how far the sea may run past it on either side. */
  layout(px: number, left: number, right: number) {
    this.s = px / WIDE; this.left = left; this.w = px + left + right; this.hh = (UP + DOWN) * this.s; this.dpr = Math.min(2.5, devicePixelRatio || 1);
    this.el.style.width = px + 'px'; this.el.style.height = (UP + 250) * this.s + 'px';
    this.cv.width = Math.ceil(this.w * this.dpr); this.cv.height = Math.ceil(this.hh * this.dpr); this.cv.style.cssText = `left:${-left}px;top:0;width:${this.w}px;height:${this.hh}px`; this.disc.style.width = this.disc.style.height = 2 * R_MOON * this.s + 'px'; this.draw();
  }
  /** The Moon arrives. `from` is a client-space disc it should grow out of (the loading moon). */
  arrive(from?: { x: number; y: number; r: number } | null) {
    if (!(this.s > 0)) from = null; // (the page has no size yet)
    this.aloof = Math.max(0, this.aloof); if (this.calm()) { this.flight = null; this.m = { x: REST.x, y: REST.y - this.aloof, vx: 0, vy: 0 }; this.water = { x: REST.x, v: 0, a: 1, va: 0 }; this.run(); return; }
    const r = this.el.getBoundingClientRect(), a = from ? [(from.x - r.left) / this.s + X0, (from.y - r.top) / this.s - UP, from.r / this.s / R_MOON] : [REST.x + 900, REST.y - 2100, 0.45];
    this.flight = { t: 0, secs: from ? 2.6 : 3.4, from: a, to: [REST.x, REST.y - this.aloof, 1], out: false, up: from ? 760 : 0 }; this.m.x = a[0]; this.m.y = a[1]; this.water = { x: REST.x, v: 0, a: 0, va: 0 }; this.run();
  }
  /** Already there, as the dot of the i. */
  perch() { this.flight = null; this.scale = 1; this.m = { x: REST.x, y: REST.y, vx: 0, vy: 0 }; this.water = { x: REST.x, v: 0, a: 1, va: 0 }; this.run(); }
  /** The Moon goes, slowly at first. */
  depart(secs = 14) { this.flight = { t: 0, secs, from: [this.m.x, this.m.y, 1], to: [REST.x + 1500, REST.y - 5200, 0.4], out: true, up: 0 }; this.run(); }
  run() { this.off ??= this.clock.add((dt) => this.step(dt)); }
  stop() { this.off?.(); this.off = null; }
  private scale = 1;
  private step(dt: number) {
    this.time += dt; const m = this.m, q = this.water;
    if (this.flight) { const f = this.flight; f.t += dt; const u = Math.min(1, f.t / f.secs), e = f.out ? u * u * (0.35 + 0.65 * u) : 1 - Math.pow(1 - u, 3.2), arc = Math.sin(e * Math.PI); m.x = f.from[0] + (f.to[0] - f.from[0]) * e + (f.out ? 120 * arc : 0); m.y = f.from[1] + (f.to[1] - f.from[1]) * e - (f.out ? 0 : f.up * arc); this.scale = f.from[2] + (f.to[2] - f.from[2]) * e; if (u >= 1 && !f.out) { this.flight = null; m.vx = m.vy = 0; } }
    else if (!this.held) { const bob = this.calm() ? 0 : Math.sin(this.time * 0.5) * 9, sway = this.calm() ? 0 : Math.sin(this.time * 0.31) * 16; for (let i = 0; i < 2; i++) { m.vx += (-(m.x - REST.x - sway) * 5 - m.vx * 3.4) * dt * 0.5; m.vy += (-(m.y - REST.y + this.aloof - bob) * 5 - m.vy * 3.4) * dt * 0.5; m.x += m.vx * dt * 0.5; m.y += m.vy * dt * 0.5; } }
    const want = Math.min(1.45, Math.pow(560 / Math.max(300, -m.y - 60), 1.5)); // nearer Moon, more water
    for (let i = 0; i < 3; i++) { const d = dt / 3; q.v += (-(q.x - m.x) * 16 - q.v * 2.6) * d; q.x += q.v * d; q.va += (-(q.a - want) * 14 - q.va * 2.4) * d; q.a += q.va * d; }
    if ((this.skip = (this.skip + 1) % 2) === 0 || this.held) this.draw();
  }
  private level(x: number, deep = 1) { const th = Math.min(Math.PI, (Math.abs(x - this.water.x) / 1650) * 1.38), c = Math.cos(th); return -8 - this.water.a * 128 * (1.5 * c * c - 0.5) * deep + (this.calm() ? 0 : 5 * Math.sin(x * 0.0061 + this.time * 1.1) + 3 * Math.sin(x * 0.0137 - this.time * 1.7)); }
  private draw() {
    const { g, s, dpr, left } = this, a = X0 - left / s, b = a + this.w / s, st = this.style, t = this.calm() ? 0 : this.time; if (!this.w) return;
    this.disc.style.transform = `translate(${((this.m.x - R_MOON - X0) * s).toFixed(2)}px,${((this.m.y - R_MOON + UP) * s).toFixed(2)}px) scale(${this.scale.toFixed(3)})`;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height); g.setTransform(dpr * s, 0, 0, dpr * s, (left / s - X0) * s * dpr, UP * s * dpr);
    const N = 90, xs: number[] = [], ys: number[] = []; for (let i = 0; i <= N; i++) { const x = a + ((b - a) * i) / N; xs.push(x); ys.push(this.level(x)); }
    const edge = (d: number, k = 1) => { for (let i = 0; i <= N; i++) g.lineTo(xs[i], ys[i] * k + d); }, back = (d: number, k = 1) => { for (let i = N; i >= 0; i--) g.lineTo(xs[i], ys[i] * k + d); };
    g.save(); g.beginPath(); g.moveTo(a, -UP); g.lineTo(b, -UP); back(0); g.closePath(); g.clip(); g.fillStyle = st.paper; g.fill(LETTERS); g.restore();
    let d = 13; const bands = [34, 40, 50, 62, 74, 96]; // under water: the same block, cut into slices and nudged
    bands.forEach((n, i) => { g.save(); g.beginPath(); edge(d, 1 - i * 0.13); back(d + n, 1 - (i + 1) * 0.13); g.closePath(); g.clip(); g.globalAlpha = 0.72 - i * 0.075; g.fillStyle = st.water; g.translate((i % 2 ? 1 : -1) * (5 + i * 2.6) + Math.sin(t * 0.9 + i * 1.7) * (3 + i * 2.2), 0); g.fill(LETTERS); g.restore(); d += n + 5 + i * 1.6; });
    const fade = (x: number) => Math.max(0, Math.min(1, (x - a) / 420, (b - x) / 700)), thick = (x: number) => (5.4 + 3 * Math.sin(x * 0.0093 + 1) + 1.6 * Math.sin(x * 0.031)) * Math.min(1, 0.12 + fade(x)); // the waterline, cut thick and thin
    g.fillStyle = st.paper; g.globalAlpha = 0.95; g.beginPath(); for (let i = 0; i <= N; i++) g.lineTo(xs[i], ys[i] - thick(xs[i]) * 0.5); for (let i = N; i >= 0; i--) g.lineTo(xs[i], ys[i] + thick(xs[i]) * 0.5); g.closePath(); g.fill();
    g.fillStyle = st.water; // short carved strokes below it
    for (const [x, dep, len, r, w] of this.lines) { const f = fade(x) * fade(x + len) * (1 - dep / 430); if (f <= 0.02) continue; const x0 = x + Math.sin(t * 0.35 + r * 6) * 26, k = Math.exp(-dep / 210), y = (u: number) => this.level(u) * k + dep; g.globalAlpha = 0.62 * f; g.beginPath(); const n = 6; for (let i = 0; i <= n; i++) g.lineTo(x0 + (len * i) / n, y(x0 + (len * i) / n) - Math.sin((i / n) * Math.PI) * 3.4 * w); for (let i = n; i >= 0; i--) g.lineTo(x0 + (len * i) / n, y(x0 + (len * i) / n) + Math.sin((i / n) * Math.PI) * 3.4 * w); g.fill(); }
    g.fillStyle = st.paper; const near = Math.min(1, this.water.a); // the Moon's own glitter, directly beneath
    for (const [ox, v, r, w] of this.slivers) { const spread = 60 + v * 120, x = this.water.x + ox * spread + Math.sin(t * 0.8 + r * 9) * 9, len = (150 - v * 80) * w * (0.75 + 0.25 * Math.sin(t * 1.3 + r * 20)), y = this.level(x) * Math.exp(-v * 1.2) + 22 + v * 330; g.globalAlpha = near * (0.95 - v * 0.65); g.beginPath(); g.moveTo(x - len, y); g.quadraticCurveTo(x, y - 9 * w, x + len, y + 1); g.quadraticCurveTo(x, y + 8 * w, x - len, y); g.fill(); }
    g.globalAlpha = 1;
  }
}
