// The lamps that wake by themselves when the moon has let go: a hundred of them, some all in one breath. One chime each would be a machine-gun. So they are heard as a
// field: a chord of glass that grows upward by a tone for every handful of them, and over it single drops, never two alike in a row, each from the side of
// its lamp. When many wake at once, one drop speaks for several.
import type { V3 } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import { dB, type Desk } from './desk.ts';
import type { Hands } from './player.ts';
import type { Fx } from './sfx.ts';
import { Pad, type Kit } from './voices.ts';

const SIDES = [-0.75, -0.35, 0, 0.35, 0.75];
export class Field {
  private q: number[] = []; private woken = 0; private told = 0; private total = 1; private next = 0; private rose = 0; private last = 0; private bed: Pad | null = null; private held = ''; private chordAt = 0; private swell: GainNode; private sides: StereoPannerNode[]; private hush: GainNode; private seed = 11; private was = [0, 0];
  constructor(private desk: Desk, private kit: Kit, private hands: Hands, private fx: Fx) {
    const c = desk.ctx; this.hush = c.createGain(); this.hush.gain.value = dB(-4); this.hush.connect(desk.sfxDry); const w = c.createGain(); w.gain.value = 1.5; this.hush.connect(w); w.connect(desk.sfxWet);
    this.sides = SIDES.map((x) => { const p = c.createStereoPanner(); p.pan.value = x; p.connect(this.hush); return p; }); this.swell = c.createGain(); this.swell.gain.value = 0; this.swell.connect(this.hush);
  }
  private r() { this.seed = (this.seed * 48271 + 7) % 2147483647; return this.seed / 2147483647; }
  reset() { this.q = []; this.woken = this.told = 0; this.bed?.end(this.desk.ctx.currentTime); this.bed = null; this.held = ''; }
  /** One more. */
  wake(at: V3, w: World) { const t = this.desk.ctx.currentTime; if (t - this.last > 60) this.reset(); this.total = Math.max(1, w.def.lamps2?.length ?? 1); this.woken++; this.last = t; this.q.push(this.fx.side(at)); if (this.next < t) this.next = t + 0.04; }
  /** Drops up to `to`; the bed follows the harmony. */
  tick(to: number) {
    const t = this.desk.ctx.currentTime; if (!this.woken) return;
    while (this.q.length && this.next < to) {
      const k = Math.min(this.q.length, 1 + Math.floor(this.q.length / 6)), pan = this.q[Math.floor(this.r() * k)]; this.q.splice(0, k); this.told += k; const at = Math.max(t, this.next), up = Math.min(1, this.told / this.total), lo = 64 + 15 * up, T = this.fx.tones(at, lo, lo + 13).filter((m) => !this.was.includes(m));
      const m = T[Math.floor(this.r() * T.length)]; if (m) { this.was = [this.was[1], m]; const s = this.sides[Math.max(0, Math.min(4, Math.round((pan / 0.75) * 2 + 2 + (this.r() - 0.5) * 1.6)))], v = (0.3 + 0.12 * up + 0.05 * Math.min(4, k - 1)) * (0.75 + 0.4 * this.r()), bell = this.r() < 0.38; this.hands.play(bell ? 'celesta' : 'glass', at, m, 1.4, bell ? v * 0.85 : v, s, 1.5); }
      this.next = at + (this.q.length > 3 ? 0.13 : 0.2) * (0.6 + 1.1 * this.r()); // no beat to it
    }
    // the bed: from three tones in the middle to seven, a register higher
    if (t < this.chordAt) return; this.chordAt = t + 0.3; const up = Math.min(1, this.woken / this.total), idle = t - this.last; this.rose += (up - this.rose) * 0.12; const g = (0.35 + 0.65 * Math.sqrt(this.rose)) * (idle > 7 ? Math.exp(-(idle - 7) / 7) : 1) * (up > 0.02 ? 1 : 0); this.swell.gain.setTargetAtTime(g, t, 0.9);
    if (idle > 34) { this.bed?.end(t); this.bed = null; this.woken = this.told = 0; this.held = ''; return; }
    const T = this.fx.tones(t + 0.3, 62, 70 + 18 * this.rose), n = 2 + Math.round(4 * this.rose), ms = T.filter((_, i) => i >= T.length - n * 2 && (T.length - 1 - i) % 2 === 0).slice(-n), key = ms.join(); if (!ms.length || key === this.held) return; this.held = key;
    this.bed ??= new Pad(this.desk.ctx, this.kit, 'halo', this.swell, t, 5); this.bed.hold(ms, t, 0.45);
  }
}
