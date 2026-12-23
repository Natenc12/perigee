// Things that sustain: bows, reeds, a horn, wet glass. Live oscillators, so a slur really slides and a long note really swells.
import type { Bank } from './bank.ts';
import { dB, toBuffer } from './desk.ts';
import type { Ev } from './notation.ts';
import type { InstName } from './score.ts';

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const waves = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
function wave(ctx: BaseAudioContext, name: string): PeriodicWave {
  let m = waves.get(ctx); if (!m) waves.set(ctx, (m = new Map())); const have = m.get(name); if (have) return have;
  const N = 48, im = new Float32Array(N), re = new Float32Array(N);
  for (let n = 1; n < N; n++) im[n] = name === 'bow' ? (Math.abs(Math.sin(n * Math.PI * 0.093)) * 1.5 + 0.12) / Math.pow(n, 0.92) * (n & 1 ? 1 : -1) / (1 + Math.pow(n / 26, 4))
    : name === 'horn' ? Math.exp(-Math.pow((n - 1.6) / 3.6, 2)) * (n === 1 ? 0.75 : 1) + 0.05 / n
    : name === 'reed' ? [0, 1, 0.62, 0.5, 0.3, 0.27, 0.16, 0.15, 0.09, 0.08, 0.05, 0.045, 0.03, 0.02][n] ?? 0
    : /* rim of a glass */ [0, 1, 0.045, 0.028, 0.004][n] ?? 0;
  const w = ctx.createPeriodicWave(re, im); m.set(name, w); return w;
}
/** Buffers every live voice leans on. */
export interface Kit { bank: Bank; bodies: Map<string, AudioBuffer>; shelf: Map<string, ConvolverNode[]>; warmed: number; lite?: boolean }
// Loading a body into a convolver costs a few milliseconds of the main thread, so they are made ahead of time, one per idle moment, and handed on from player to player.
const WANT: [string, number][] = [['viola', 2], ['cello', 3], ['keyed', 2]], WAVES = ['glass', 'reed', 'bow', 'horn'];
function build(kit: Kit, ctx: BaseAudioContext, k: string) { let b = kit.bodies.get(k); if (!b) { const c = kit.bank.clip('@' + k); if (!c) return null; kit.bodies.set(k, (b = toBuffer(c, ctx))); } const v = ctx.createConvolver(); v.normalize = false; v.buffer = b; return v; }
const rent = (kit: Kit, ctx: BaseAudioContext, k: string) => kit.shelf.get(k)?.pop() ?? build(kit, ctx, k);
const giveBack = (kit: Kit, k: string, v: ConvolverNode | null) => { if (!v) return; v.disconnect(); const l = kit.shelf.get(k); if (l) l.push(v); else kit.shelf.set(k, [v]); };
/** Do one small piece of getting ready. False when there is nothing left to do. */
export function warm(kit: Kit, ctx: BaseAudioContext): boolean {
  if (kit.warmed < WAVES.length) { wave(ctx, WAVES[kit.warmed++]); return true; }
  let n = kit.warmed - WAVES.length; for (const [k, q] of WANT) { if (n < q) { const v = build(kit, ctx, k); if (!v) return true; giveBack(kit, k, v); kit.warmed++; return true; } n -= q; } return false;
}

interface Bowing { wave: string; body: string | null; second: number; attack: number; lp: [number, number]; vib: [number, number]; glide: number; noise: number; nf: number; level: number }
const BOW: Partial<Record<InstName, Bowing>> = {
  viol: { wave: 'bow', body: 'viola', second: 3, attack: 0.085, lp: [900, 2600], vib: [5.1, 13], glide: 0.022, noise: 0.05, nf: 1500, level: -13.5 },
  key: { wave: 'bow', body: 'keyed', second: 5, attack: 0.055, lp: [1300, 3000], vib: [5.6, 8], glide: 0.008, noise: 0.06, nf: 2000, level: -16 },
  bass: { wave: 'bow', body: 'cello', second: 4, attack: 0.16, lp: [420, 1100], vib: [4.3, 11], glide: 0.07, noise: 0.05, nf: 800, level: -14 },
  horn: { wave: 'horn', body: null, second: 4, attack: 0.13, lp: [420, 1300], vib: [4.6, 4], glide: 0.03, noise: 0.05, nf: 700, level: -5 },
};
export const isBow = (i: InstName) => i in BOW;

/** One player, one line. */
export class Bow {
  private osc: OscillatorNode[] = []; private src: AudioBufferSourceNode[] = []; private amp: GainNode; private lp: BiquadFilterNode; private vib: GainNode; private lfo: OscillatorNode; private b: Bowing; private ends = 0; private gone: () => void;
  constructor(private ctx: BaseAudioContext, kit: Kit, inst: InstName, out: AudioNode, t: number, seed: number) {
    const b = (this.b = BOW[inst]!), g = (v: number) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.amp = g(0); this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = b.lp[0]; this.lp.Q.value = 0.3; this.vib = g(0);
    const W = wave(ctx, b.wave), mk = (cents: number, v: number) => { const o = ctx.createOscillator(), k = g(v); o.setPeriodicWave(W); o.detune.value = cents; this.vib.connect(o.detune); o.connect(k); k.connect(this.lp); o.start(t); this.osc.push(o); };
    mk(-b.second * 0.3, 0.7); mk(b.second * 0.7, 0.3);
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = b.vib[0] * (0.96 + 0.08 * ((seed * 0.37) % 1)); this.lfo.connect(this.vib); this.lfo.start(t);
    const dr = kit.bank.sound('drift'); if (dr) { const s = ctx.createBufferSource(), k = g(3.2), a = g(0.07); s.buffer = dr; s.loop = true; s.connect(k); for (const o of this.osc) k.connect(o.detune); s.connect(a); s.start(t, (seed * 1.7) % 12); this.src.push(s); const am = g(1); a.connect(am.gain); this.lp.connect(am); am.connect(this.amp); } else this.lp.connect(this.amp);
    const nz = kit.bank.sound('pink'); if (nz) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), k = g(b.noise); s.buffer = nz; s.loop = true; f.type = 'bandpass'; f.frequency.value = b.nf; f.Q.value = 0.5; s.connect(f); f.connect(k); k.connect(this.amp); s.start(t, (seed * 2.3) % 8); this.src.push(s); }
    const lev = g(dB(b.level)), c = b.body ? rent(kit, ctx, b.body) : null; if (c) { this.amp.connect(c); c.connect(lev); } else this.amp.connect(lev); lev.connect(out); this.gone = () => { lev.disconnect(); this.amp.disconnect(); if (c) giveBack(kit, b.body!, c); };
  }
  /** d in seconds; tied: slurred out of the last note; onward: slurs into the next */
  note(t: number, m: number, d: number, v: number, tied: boolean, onward: boolean) {
    const b = this.b, f = hz(m), a = this.amp.gain, pk = Math.pow(v, 1.25) * 0.5 * Math.pow(2, (m - 62) / 33), /* the top of a string needs leaning on */ tt = Math.max(this.ctx.currentTime, t - (tied ? 0.012 : 0.03)), legato = tied && t < this.ends + 0.06;
    for (const o of this.osc) if (legato) o.frequency.setTargetAtTime(f, tt, b.glide); else o.frequency.setValueAtTime(f, Math.max(tt, t - 0.004));
    this.lp.frequency.setTargetAtTime(b.lp[0] + (b.lp[1] - b.lp[0]) * v * v + f * 0.8, tt, 0.05);
    if (legato) { a.setTargetAtTime(pk * 0.8, tt, 0.02); a.setTargetAtTime(pk, t + 0.05, b.attack * 0.9); } else { a.setTargetAtTime(pk * 0.05, tt, 0.012); a.setTargetAtTime(pk, t, Math.min(b.attack, d * 0.22)); }
    if (d > 0.8) { a.setTargetAtTime(pk * 1.14, t + 0.3, 0.45); a.setTargetAtTime(pk * (onward ? 0.92 : 0.7), t + d * 0.62, d * 0.2); }
    const dep = b.vib[1] * Math.min(1, d / 1.6); this.vib.gain.setTargetAtTime(dep * (legato ? 0.35 : 0), tt, 0.04); if (d > 0.45) this.vib.gain.setTargetAtTime(dep, t + Math.min(0.32, d * 0.3), 0.28);
    if (!onward) a.setTargetAtTime(0, Math.max(t + d * 0.7, t + d - 0.07), 0.07 + b.attack * 0.6);
    this.ends = t + d;
  }
  end(t: number) { this.amp.gain.setTargetAtTime(0, t, 0.12); for (const o of [...this.osc, this.lfo]) o.stop(t + 1); for (const s of this.src) s.stop(t + 1); this.osc[0].onended = this.gone; }
}

interface Reeding { wave: string; body: string | null; ranks: [number, number, number][]; att: number; rel: number; lp: number; level: number; trem: number }
const PAD: Partial<Record<InstName, Reeding>> = {
  //                          cents, octave, level
  reed: { wave: 'reed', body: null, ranks: [[-1.6, 0, 0.72], [3, 0, 0.28], [1, 1, 0.1]], att: 0.22, rel: 0.2, lp: 1250, level: -15, trem: 0.05 },
  strings: { wave: 'bow', body: 'cello', ranks: [[-7, 0, 0.45], [1, 0, 0.45], [8, 0, 0.42]], att: 0.5, rel: 0.42, lp: 1000, level: -21, trem: 0.03 },
  halo: { wave: 'glass', body: null, ranks: [[-2, 0, 0.76], [4, 0, 0.24]], att: 0.75, rel: 0.9, lp: 5200, level: -16, trem: 0.14 },
};
export const isPad = (i: InstName) => i in PAD;
interface Held { o: OscillatorNode[]; g: GainNode; until: number }
/** Many notes held together. A tone the next chord shares is not struck again: that is most of voice-leading. */
export class Pad {
  private on = new Map<number, Held>(); private ranks: Reeding['ranks']; private bus: BiquadFilterNode; private r: Reeding; private trem: OscillatorNode; private gone: () => void;
  constructor(private ctx: BaseAudioContext, kit: Kit, inst: InstName, out: AudioNode, t: number, seed: number) {
    const r = (this.r = PAD[inst]!); this.ranks = kit.lite ? r.ranks.slice(0, 2) : r.ranks; const lev = ctx.createGain(); lev.gain.value = dB(r.level); this.bus = ctx.createBiquadFilter(); this.bus.type = 'lowpass'; this.bus.frequency.value = r.lp; this.bus.Q.value = 0.2;
    const am = ctx.createGain(), k = ctx.createGain(); this.trem = ctx.createOscillator(); this.trem.frequency.value = inst === 'halo' ? 0.9 + (seed % 3) * 0.17 : 0.23 + (seed % 5) * 0.03; k.gain.value = r.trem; this.trem.connect(k); k.connect(am.gain); this.trem.start(t); this.bus.connect(am);
    const c = r.body ? rent(kit, ctx, r.body) : null; if (c) { am.connect(c); c.connect(lev); } else am.connect(lev); lev.connect(out); this.gone = () => { lev.disconnect(); am.disconnect(); if (c) giveBack(kit, r.body!, c); };
  }
  private release(m: number, t: number) { const h = this.on.get(m); if (!h) return; this.on.delete(m); const at = Math.max(t, this.ctx.currentTime); h.g.gain.setTargetAtTime(0, at, this.r.rel); for (const o of h.o) o.stop(at + this.r.rel * 7); const g = h.g; h.o[0].onended = () => g.disconnect(); }
  /** A bar's worth. Notes not renewed at the bar line are let go there. */
  bar(ev: Ev[], t0: number, spb: number, up: number, v: number) {
    const first = ev.length && ev[0].t < 0.01 ? ev[0].m.map((m) => m + up) : []; for (const [m, h] of [...this.on]) if (!first.includes(m) && h.until < t0 + 0.05) this.release(m, h.until);
    for (const e of ev) {
      const t = t0 + e.t * spb, until = t + e.d * spb, ms = e.m.map((m) => m + up); for (const [m, h] of [...this.on]) if (!ms.includes(m) && h.until < until - 0.02) this.release(m, Math.min(h.until, t));
      for (const m of ms) {
        const lv = Math.pow(v * e.v, 1.2) * 0.5 * (m < 50 ? 1.15 : m > 74 ? 0.72 : 1), h = this.on.get(m); if (h) { h.until = until; h.g.gain.setTargetAtTime(lv, t, 0.5); continue; }
        const g = this.ctx.createGain(); g.gain.value = 0; g.connect(this.bus); const o = this.ranks.map(([c, oc, l]) => { const x = this.ctx.createOscillator(); x.setPeriodicWave(wave(this.ctx, this.r.wave)); x.frequency.value = hz(m + 12 * oc); x.detune.value = c * (1 + 0.2 * Math.sin(m * 3.7)); if (l === this.r.ranks[0][2]) x.connect(g); else { const k = this.ctx.createGain(); k.gain.value = l / this.r.ranks[0][2]; x.connect(k); k.connect(g); } x.start(t); return x; });
        g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(lv, t, this.r.att); this.on.set(m, { o, g, until });
      }
    }
  }
  end(t: number) { for (const m of [...this.on.keys()]) this.release(m, t); this.trem.stop(t + 4); this.trem.onended = this.gone; }
  get size() { return this.on.size; }
}

/** The moon's own instrument: a wet finger on the rim of a glass. Each tone is one voice; it speaks slowly and is gone slowly. */
export class Rim {
  private g: GainNode; private o: OscillatorNode[]; private f: GainNode; private nz: AudioBufferSourceNode | null = null; until = Infinity;
  constructor(private ctx: BaseAudioContext, bank: Bank, readonly m: number, dry: AudioNode, wet: AudioNode, pan: number, t: number) {
    const f0 = hz(m), g = (this.g = ctx.createGain()), p = ctx.createStereoPanner(), W = wave(ctx, 'glass'), lf = ctx.createOscillator(), ld = ctx.createGain(), am = ctx.createGain(); g.gain.value = 0; p.pan.value = pan;
    this.o = [1, 1.0016, 2.32].map((r, i) => { const o = ctx.createOscillator(), k = ctx.createGain(); if (i < 2) o.setPeriodicWave(W); o.frequency.value = f0 * r; k.gain.value = [0.6, 0.4, 0.025][i]; o.connect(k); k.connect(am); o.start(t); return o; });
    lf.frequency.value = 4.1 + (m % 5) * 0.13; ld.gain.value = 0.12; lf.connect(ld); ld.connect(am.gain); lf.start(t); this.o.push(lf);
    this.f = ctx.createGain(); this.f.gain.value = 0; const pk = bank.sound('pink'); if (pk) { const s = (this.nz = ctx.createBufferSource()), b = ctx.createBiquadFilter(); s.buffer = pk; s.loop = true; b.type = 'bandpass'; b.frequency.value = f0 * 1.5; b.Q.value = 3; s.connect(b); b.connect(this.f); this.f.connect(g); s.start(t, (m * 0.7) % 8); }
    am.connect(g); g.connect(p); const d = ctx.createGain(), w = ctx.createGain(); d.gain.value = 0.42; w.gain.value = 0.85; p.connect(d); p.connect(w); d.connect(dry); w.connect(wet);
    this.o[0].onended = () => { d.disconnect(); w.disconnect(); };
  }
  private was = 0; private at = -1;
  level(v: number, t: number, tau: number) { if (this.at < 0) this.f.gain.setTargetAtTime(0.05, t, 0.2); if (t - this.at < 0.05 || Math.abs(v - this.was) < 0.03 * this.was) return; this.at = t; this.was = v; this.g.gain.setTargetAtTime(v, t, tau); }
  end(t: number, tau = 0.7) { if (this.until < Infinity) return; this.until = t + tau * 6; this.g.gain.setTargetAtTime(0, t, tau); for (const o of this.o) o.stop(this.until); this.nz?.stop(this.until); }
}
