// What stays on screen while playing: lamps, two marks, sometimes a scale, sometimes two names. It keeps out of the way until something changes.
import type { HudState } from '../game/api.ts';
import { ASK, LAMP, LANTERN, PAUSE, litPath } from './glyphs.ts';
import { esc, h, words, type Ctx } from './core.ts';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export class Hud {
  el = h('div', 'hud', '', { role: 'group', 'aria-label': 'In play' });
  private lamps = h('ul', 'grp lamps', '', { role: 'img' }); private tools = h('div', 'grp tools'); private ask = h('button', 'ask off', ASK, { 'aria-label': 'Show me where to stand', title: '' }); private stop = h('button', 'stop', PAUSE, { 'aria-label': 'Pause' });
  private who = h('div', 'grp who', '', { role: 'radiogroup', 'aria-label': 'Who to call' }); private near = h('div', 'grp near', '', { role: 'slider', tabindex: '0', 'aria-label': 'Distance of the Moon', 'aria-orientation': 'vertical', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  private away = h('div', 'away', `<svg viewBox="-20 -20 40 40"><circle class="halo" r="10.8"/><circle r="7.6"/><path class="pt" d="M13.6-5.9C15.4-3.6 16-1.4 15.9 .3 15.8 2.2 15 4.2 13.4 6.1L21.6 .2Z"/></svg>`, { 'aria-hidden': 'true' }); private hover = h('div', 'hover', '', { 'aria-hidden': 'true' });
  private hd!: HTMLElement; private hdLit!: SVGPathElement; private ghost!: SVGElement; private sea!: SVGPathElement;
  private sig = ''; private nearSig = ''; private last: HudState | null = null; private idle = 0; private off: (() => void) | null = null;
  private mine: number | null = null; private drag = false; private seen = 0; private still = 0; private lim: [number, number] = [0, 1]; private shown = -1; private ticked = 0;
  constructor(private c: Ctx) {
    this.tools.append(this.ask, this.stop); this.el.append(this.lamps, this.tools, this.near, this.who, this.away, this.hover); this.near.hidden = this.who.hidden = true; c.root.append(this.el);
    this.near.innerHTML = `<div class="rail"><svg aria-hidden="true"><path class="ru"/><path class="rd"/><path class="rl"/><path class="gh rl"/><path class="sea rl"/></svg><span class="lb f">far</span><span class="lb n">near</span><span class="hd"><svg viewBox="-26 -26 52 52"><path class="m-lit" d="${litPath(23, Math.PI)}"/></svg></span></div>`;
    this.hd = this.near.querySelector('.hd')!; this.hdLit = this.near.querySelector('.hd path')!; this.ghost = this.near.querySelector('.gh')!; this.sea = this.near.querySelector('.sea')!;
    this.stop.onclick = () => { this.c.host.sound('open'); this.c.host.pause(); }; this.ask.onclick = () => { this.c.host.sound('press'); this.c.host.hint(); this.wake(); };
    const at = (e: PointerEvent) => { const r = this.near.getBoundingClientRect(); this.set((e.clientY - r.top) / r.height); };
    this.near.addEventListener('pointerdown', (e) => { if (e.button) return; this.drag = true; this.near.setPointerCapture(e.pointerId); at(e); e.preventDefault(); this.wake(); });
    this.near.addEventListener('pointermove', (e) => { if (this.drag) at(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.near.addEventListener(t, () => { this.drag = false; this.still = 0; });
    addEventListener('pointermove', (e) => { if (!this.el.classList.contains('on') || e.pointerType !== 'mouse') return; if (e.clientY < innerHeight * 0.16 && (e.clientX < innerWidth * 0.34 || e.clientX > innerWidth * 0.78)) this.wake(); else if (!this.near.hidden && e.clientX > innerWidth - 120) this.wake(); }, { passive: true });
    addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && (e.clientY < innerHeight * 0.2 || e.clientX > innerWidth * 0.8)) this.wake(); }, { passive: true, capture: true });
    addEventListener('resize', () => (this.box = null)); new ResizeObserver(() => { this.shown = -1; this.nearSig = ''; if (this.last?.near) this.scale(this.last.near); }).observe(this.near); this.el.addEventListener('focusin', () => this.wake());
  }
  wake() { this.idle = 0; this.el.classList.remove('rest'); }
  show(on: boolean) { this.el.classList.toggle('on', on); this.el.inert = !on; if (on) { this.wake(); this.off ??= this.c.clock.add((dt) => { if (!this.c.clock.held && !this.drag && (this.idle += dt) > 7) this.el.classList.add('rest'); }); } else { this.off?.(); this.off = null; this.mine = null; this.drag = false; } }

  /** 0 = top of the rail (far), 1 = bottom (near), from anywhere: finger, keys. */
  private set(k: number) { k = clamp(k, this.lim[0], this.lim[1]); this.mine = k; this.still = 0; this.c.host.near(k); this.place(k); const n = Math.round(k * 20); if (n !== this.ticked) { this.ticked = n; this.c.host.sound('tick'); } this.wake(); }
  key(k: string): boolean {
    const at = document.activeElement as HTMLElement | null; if (!at || !this.el.contains(at)) return false;
    if (at === this.near) { const v = this.mine ?? this.last?.near?.value ?? 0.5, d = k === 'ArrowDown' || k === 'ArrowRight' ? 0.05 : k === 'ArrowUp' || k === 'ArrowLeft' ? -0.05 : k === 'PageDown' ? 0.2 : k === 'PageUp' ? -0.2 : 0; if (d) { this.set(v + d); return true; } if (k === 'Home') { this.set(0); return true; } if (k === 'End') { this.set(1); return true; } }
    if (k === 'Enter' && at.matches('button')) { at.click(); return true; }
    if (k === 'Escape') { at.blur(); return true; }
    if (this.who.contains(at) && (k === 'ArrowDown' || k === 'ArrowUp')) { const o = [...this.who.querySelectorAll('button')].find((b) => b !== at); o?.focus(); o?.click(); return true; }
    return false;
  }
  update(s: HudState) {
    const was = this.last; this.last = s;
    const sig = s.lamps.map((l) => l.id + +l.lit).join() + '|' + s.walkers.map((w) => w.name + +w.flame + +w.active).join() + '|' + +s.canHint + +s.free;
    if (sig !== this.sig) { this.sig = sig; this.marks(s); if (was) this.wake(); }
    if (!!s.near === this.near.hidden) { this.near.hidden = !s.near; this.mine = null; this.wake(); } if (s.near) this.scale(s.near);
    const a = s.moonAway; this.away.classList.toggle('on', !!a);
    if (a) { const l = Math.hypot(a.x, a.y) || 1, low = this.corner(), x = a.x / l, y = a.y / l, w = innerWidth / 2 - 34, hh = innerHeight / 2 - 34, t = Math.min(w / Math.max(1e-4, Math.abs(x)), hh / Math.max(1e-4, Math.abs(y))), px = innerWidth / 2 + x * t; let py = innerHeight / 2 + y * t; if (py < low[0] && px < low[1]) py = low[0]; else if (py < low[2] && px > low[3]) py = low[2]; this.away.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`; (this.away.querySelector('.pt') as SVGElement).setAttribute('transform', `rotate(${((Math.atan2(y, x) * 180) / Math.PI).toFixed(1)})`); }
    const v = s.hover; this.hover.classList.toggle('on', !!v);
    if (v) { if (this.hover.textContent !== v.text) { this.hover.textContent = v.text; this.hoverW = this.hover.offsetWidth; } const w = this.hoverW, x = clamp(v.x + 16, 8, innerWidth - w - 10), y = clamp(v.y - 30, 8, innerHeight - 30); this.hover.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`; }
  }
  private box: number[] | null = null; private hoverW = 0;
  /** How far down the marks in the two top corners reach, so the arrow to the Moon never lands on them. */
  private corner() { if (this.box) return this.box; const a = this.lamps.getBoundingClientRect(), w = this.who.hidden ? null : this.who.getBoundingClientRect(), t = this.tools.getBoundingClientRect(), top = w && w.top < innerHeight / 2 ? w : null; return (this.box = [Math.max(a.bottom, top?.bottom ?? 0) + 26, Math.max(a.right, top?.right ?? 0) + 24, t.bottom + 22, t.left - 20]); }
  private marks(s: HudState) { this.box = null;
    const kids = this.lamps.children; while (kids.length > s.lamps.length) kids[kids.length - 1].remove(); while (kids.length < s.lamps.length) this.lamps.append(h('li', '', LAMP, { 'aria-hidden': 'true' })); s.lamps.forEach((l, i) => kids[i].classList.toggle('lit', l.lit));
    const n = s.lamps.filter((l) => l.lit).length; this.lamps.setAttribute('aria-label', s.lamps.length ? `${words(n)} of ${words(s.lamps.length)} lamps lit` : ''); this.lamps.hidden = !s.lamps.length;
    this.ask.classList.toggle('off', !s.canHint); this.who.hidden = s.walkers.length < 2;
    if (s.walkers.length > 1) {
      const have = [...this.who.querySelectorAll('button')], key = s.walkers.map((w) => w.id).join(); if (this.who.dataset.k !== key) { this.who.dataset.k = key; this.who.replaceChildren(...s.walkers.map((w) => { const b = h('button', '', `<span>${esc(w.name)}</span>${LANTERN}`, { role: 'radio' }); b.onclick = () => { this.c.host.sound('press'); this.c.host.selectWalker(w.id); }; return b; })); }
      const bs = have.length === s.walkers.length && this.who.contains(have[0]) ? have : [...this.who.querySelectorAll('button')];
      s.walkers.forEach((w, i) => { const b = bs[i]; b.classList.toggle('lit', w.flame); b.setAttribute('aria-checked', String(w.active)); b.tabIndex = w.active ? 0 : -1; b.setAttribute('aria-label', `${w.name}, lantern ${w.flame ? 'lit' : 'out'}`); });
    }
  }
  private scale(n: { value: number; min: number; max: number }) {
    const H = this.near.offsetHeight, W = this.near.offsetWidth, sig = `${n.min},${n.max},${H},${W}`; if (!H) return;
    if (sig !== this.nearSig) { // the printed part: a gauge staff between the limits, dots where she cannot go
      this.nearSig = sig; this.lim = [n.min, n.max]; const em = parseFloat(getComputedStyle(this.near).fontSize), x = 3.1 * em, y0 = n.min * H, y1 = n.max * H; let d = `M${x} ${y0}V${y1}`; for (let i = 0; i <= 20; i++) { const k = i / 20; if (k < n.min - 1e-3 || k > n.max + 1e-3) continue; const l = i % 10 === 0 ? 0.8 : i % 5 === 0 ? 0.62 : 0.34; d += `M${x} ${k * H}h${-l * em}`; }
      if (n.min > 0.01) d += `M${x - 0.6 * em} ${y0}h${1.2 * em}`; if (n.max < 0.99) d += `M${x - 0.6 * em} ${y1}h${1.2 * em}`; for (const q of ['.ru', '.rl']) this.near.querySelector(q)!.setAttribute('d', d); this.near.querySelector('.rd')!.setAttribute('d', (n.min > 0.01 ? `M${x} 2V${y0 - 6}` : '') + (n.max < 0.99 ? `M${x} ${y1 + 8}V${H}` : '')); this.near.dataset.x = String(x); this.near.dataset.em = String(em);
      this.near.setAttribute('aria-valuemin', String(Math.round(n.min * 100))); this.near.setAttribute('aria-valuemax', String(Math.round(n.max * 100))); this.shown = -1;
    }
    // Follow the shell unless a hand is on it. The handle is where she has been asked to go; the short stroke is where she is.
    if (Math.abs(n.value - this.seen) > 0.0015) this.still = 0; else this.still++; this.seen = n.value;
    if (this.mine !== null && !this.drag && (Math.abs(n.value - this.mine) < 0.012 || this.still > 12)) this.mine = null;
    this.ghost.setAttribute('transform', `translate(0 ${(n.value * H).toFixed(1)})`); this.place(this.mine ?? n.value);
  }
  private place(k: number) {
    if (Math.abs(k - this.shown) < 0.0008) return; this.shown = k; const H = this.near.offsetHeight, x = +(this.near.dataset.x ?? 0), em = +(this.near.dataset.em ?? 16); this.near.style.setProperty('--y', k * 100 + '%');
    this.hd.style.transform = `translateY(${(k * H).toFixed(1)}px) scale(${(0.62 + 0.58 * k).toFixed(3)})`; this.ghost.setAttribute('d', `M${x + 0.2 * em} 0h${0.62 * em}`);
    const w = 1.5 * em, up = (0.12 + 0.62 * k * k) * em, y = H + 1.15 * em; this.sea.setAttribute('d', `M${x - w} ${y}C${x - w * 0.5} ${y} ${x - w * 0.42} ${y - up} ${x} ${y - up}S${x + w * 0.5} ${y} ${x + w} ${y}`); // the sea at the foot of the scale rises as she nears
    this.near.setAttribute('aria-valuenow', String(Math.round(k * 100))); this.near.setAttribute('aria-valuetext', k < 0.2 ? 'far' : k < 0.42 ? 'rather far' : k < 0.58 ? 'ordinary' : k < 0.82 ? 'rather near' : 'as near as she comes');
  }
  reset() { this.sig = ''; this.last = null; this.mine = null; }
}
