// The sea, the wind and whatever lives there. The sea is made of waves, one at a time — each climbs, brightens, breaks into foam and
// drags itself back — over a slow deep swell. Nothing here is a loop you could learn.
import { angle, clamp, dot, lerp, sat, smooth, type V3 } from '../core/math.ts';
import type { AudioFrame } from '../game/api.ts';
import type { PaletteId } from '../sim/types.ts';
import type { Bank } from './bank.ts';
import type { Desk } from './desk.ts';

interface Air { wind: number; f: number; whistle: number; crickets?: number; gulls?: number; buoy?: number; ice?: number; creak?: number; whale?: number; birds?: number; cicadas?: number; rain?: number }
const AIR: Record<PaletteId, Air> = {
  prussian: { wind: 0.15, f: 380, whistle: 0, crickets: 0.5, gulls: 0.35 }, farside: { wind: 0.22, f: 420, whistle: 0.015, buoy: 1 }, kelp: { wind: 0.12, f: 300, whistle: 0, buoy: 0.5, crickets: 0.25 },
  dusk: { wind: 0.2, f: 420, whistle: 0, gulls: 1 }, locks: { wind: 0.12, f: 360, whistle: 0, crickets: 0.35 }, wreck: { wind: 0.4, f: 320, whistle: 0.05, creak: 1 }, whale: { wind: 0.14, f: 260, whistle: 0.01, whale: 1 },
  garden: { wind: 0.1, f: 460, whistle: 0, crickets: 1 }, ice: { wind: 0.32, f: 600, whistle: 0.12, ice: 1 }, noon: { wind: 0.08, f: 340, whistle: 0, cicadas: 1, gulls: 0.25 }, maple: { wind: 0.3, f: 560, whistle: 0.01, crickets: 0.3, buoy: 0.3 },
  storm: { wind: 0.95, f: 300, whistle: 0.11, rain: 1 }, dawn: { wind: 0.14, f: 420, whistle: 0, gulls: 0.6, birds: 1 },
};

export class Sea {
  private far: BiquadFilterNode; private out: GainNode; private wet: GainNode; private deep: GainNode | null = null; private lap!: GainNode; private rush!: GainNode; private rushF!: BiquadFilterNode;
  private wind!: GainNode; private windF!: BiquadFilterNode; private whis!: GainNode; private whisF!: BiquadFilterNode; private loops = new Map<string, { s: AudioBufferSourceNode; g: GainNode }>();
  private air: Air = AIR.prussian; private nextWave = 0; private nextGust = 0; private due: Record<string, number> = {}; private surf = 0.4; private tide = 0; private zoom = 0; private near = 0.5; private seed = 71; private key = 0; private ending = 0; private level = 1; waves = 0;
  constructor(private desk: Desk, private bank: Bank) {
    const c = desk.ctx; this.far = c.createBiquadFilter(); this.far.type = 'lowpass'; this.far.frequency.value = 900; this.far.Q.value = 0.2; this.out = c.createGain(); this.out.gain.value = 0; this.wet = c.createGain(); this.wet.gain.value = 0.22; this.far.connect(this.out); this.out.connect(desk.sfxDry); this.out.connect(this.wet); this.wet.connect(desk.sfxWet);
  }
  private r() { this.seed = (this.seed * 48271 + 7) % 2147483647; return this.seed / 2147483647; }
  private g(v: number, to: AudioNode) { const n = this.desk.ctx.createGain(); n.gain.value = v; n.connect(to); return n; }
  private bq(type: BiquadFilterType, f: number, q: number, to: AudioNode) { const n = this.desk.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }
  private src(name: string, rate: number, to: AudioNode, t: number, off?: number) { const b = this.bank.sound(name); if (!b) return null; const s = this.desk.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(t, off ?? this.r() * b.duration); return s; }
  scene(p: PaletteId, key: number, level = 1) { this.air = AIR[p]; this.key = key; this.level = level; this.ending = 0; this.nextGust = 0; const t = this.desk.ctx.currentTime; this.due = { crickets: t + 2, gulls: t + 9 + 14 * this.r(), buoy: t + 14 + 10 * this.r(), ice: t + 8 + 8 * this.r(), creak: t + 7 + 6 * this.r(), whale: t + 16 + 10 * this.r(), birds: t + 5, thunder: t + 6 + 8 * this.r() }; this.want(); }
  /** What this place needs from the bench. */
  private want() { const a = this.air, n = ['pink', 'foam', 'gurgle']; if (a.crickets) n.push('cricket0', 'cricket1'); if (a.gulls) n.push('gull0', 'gull1', 'gull2'); if (a.ice) n.push('ice0', 'ice1', 'ice2'); if (a.creak) n.push('creak0', 'creak1', 'creak2'); if (a.whale) n.push('whale0', 'whale1', 'whale2'); if (a.birds) n.push('bird0', 'bird1', 'bird2'); if (a.cicadas) n.push('cicadas'); if (a.rain) n.push('rain', 'thunder0', 'thunder1'); this.bank.sounds(n, 2); if (a.buoy) this.bank.instruments(['bell'], 4); }
  private begin(t: number) {
    const d = this.g(0, this.far), lo = this.bq('lowpass', 190, 0.4, this.bq('highpass', 48, 0.5, d)); if (!this.src('pink', 0.4, lo, t)) { d.disconnect(); return false; } this.deep = d; // one slow swell under everything
    this.lap = this.g(0, this.far); this.rush = this.g(0, this.far); this.rushF = this.bq('bandpass', 700, 0.45, this.rush); this.src('pink', 0.8, this.rushF, t);
    this.wind = this.g(0, this.out); this.windF = this.bq('bandpass', 400, 0.8, this.wind); this.src('pink', 0.62, this.windF, t); this.whis = this.g(0, this.out); this.whisF = this.bq('bandpass', 900, 11, this.whis); this.src('pink', 1, this.whisF, t); return true;
  }
  /** Optional loops that only some places have. */
  private bed(name: string, want: number, t: number, to: AudioNode = this.out) { let l = this.loops.get(name); if (!l) { if (want <= 0.001) return; const g = this.g(0, to), s = this.src(name, 1, g, t); if (!s) { g.disconnect(); return; } this.loops.set(name, (l = { s, g })); } l.g.gain.setTargetAtTime(want, t, 0.6); if (want <= 0.001) { l.s.stop(t + 4); const g = l.g; l.s.onended = () => g.disconnect(); this.loops.delete(name); } }
  private wave(t: number) {
    const pk = this.bank.sound('pink'); if (!pk) return; const c = this.desk.ctx, s = this.surf, hi = 0.5 + 0.5 * this.r(), rise = (2 + 1.5 * this.r()) / (1 + 0.22 * s), fall = (3.4 + 2.4 * this.r()) / (1 + 0.1 * s), low = sat(-this.tide * 2), a = hi * (0.2 + 0.19 * Math.pow(s, 0.8)) * (1 - 0.4 * low), top = t + rise, end = top + fall * 1.9, p0 = this.r() * 1.1 - 0.55;
    const pan = c.createStereoPanner(), g = c.createGain(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), b = c.createBufferSource(); pan.pan.setValueAtTime(p0, t); pan.pan.linearRampToValueAtTime(p0 * 0.2 - 0.2 * p0, end); pan.connect(this.far);
    b.buffer = pk; b.loop = true; b.playbackRate.value = 0.8 + 0.3 * this.r(); lp.type = 'lowpass'; lp.Q.value = 0.3; hp.type = 'highpass'; hp.frequency.value = 130 + 120 * low; b.connect(hp); hp.connect(lp); lp.connect(g); g.connect(pan);
    // the climb is slow and dark, the crest opens, the draw-back closes again
    lp.frequency.setValueAtTime(210, t); lp.frequency.exponentialRampToValueAtTime(480 + 160 * s, t + rise * 0.7); lp.frequency.exponentialRampToValueAtTime((1100 + 1000 * hi + 420 * s) * (1 - 0.2 * this.tide), top + 0.12); lp.frequency.exponentialRampToValueAtTime(340, top + fall);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a * 0.3, t + rise * 0.55); g.gain.exponentialRampToValueAtTime(a, top + 0.1); g.gain.setTargetAtTime(a * 0.3, top + 0.25, fall * 0.16); g.gain.setTargetAtTime(0, top + fall * 0.5, fall * 0.3); b.start(t, this.r() * 8); b.stop(end); b.onended = () => pan.disconnect();
    const fm = this.bank.sound('foam'); if (fm) { const f = c.createBufferSource(), k = c.createGain(), q = c.createBiquadFilter(); f.buffer = fm; f.loop = true; f.playbackRate.value = 0.7 + 0.35 * this.r(); q.type = 'lowpass'; q.Q.value = 0.2; q.frequency.setValueAtTime(4600, top); q.frequency.exponentialRampToValueAtTime(1500, top + fall); f.connect(q); q.connect(k); k.connect(pan); const z = a * (0.5 + 0.2 * hi) * lerp(0.35, 1, this.zoom); k.gain.setValueAtTime(0, top - 0.35); k.gain.linearRampToValueAtTime(z, top + 0.22); k.gain.setTargetAtTime(z * 0.42, top + 0.3, 0.35); k.gain.setTargetAtTime(0, top + fall * 0.3, fall * 0.34); f.start(top - 0.35, this.r() * 5); f.stop(end); }
    this.waves++;
  }
  /** One-shot from the bank with a place in the air. */
  shot(name: string, t: number, v: number, o: { rate?: number; pan?: number; wet?: number; lp?: number; dry?: number } = {}) {
    const b = this.bank.sound(name); if (!b) return; const c = this.desk.ctx, s = c.createBufferSource(), p = c.createStereoPanner(), g = c.createGain(), f = c.createBiquadFilter(), d = c.createGain(), w = c.createGain(); s.buffer = b; s.playbackRate.value = o.rate ?? 1; f.type = 'lowpass'; f.frequency.value = o.lp ?? 6000; f.Q.value = 0.2; g.gain.value = v; p.pan.value = clamp(o.pan ?? 0, -0.85, 0.85); d.gain.value = o.dry ?? 1; w.gain.value = o.wet ?? 0.3; s.connect(f); f.connect(g); g.connect(p); p.connect(d); p.connect(w); d.connect(this.desk.sfxDry); w.connect(this.desk.sfxWet); s.start(t); s.onended = () => { d.disconnect(); w.disconnect(); };
  }
  set(f: AudioFrame, dt: number) { const k = 1 - Math.exp(-dt * 1.6); this.surf += (clamp(f.surf, 0, 4.5) - this.surf) * k; this.tide += (clamp(f.tide, -1, 1) - this.tide) * k; this.zoom += (f.zoom - this.zoom) * (1 - Math.exp(-dt * 4)); this.near += ((f.world?.moon.near ?? 0.5) - this.near) * k; this.ending = f.ending;
    const h = f.world?.hearth; this.hearth = h ? { a: angle(h, f.focus), h } : null; }
  private hearth: { a: number; h: V3 } | null = null;
  tick(to: number) {
    const c = this.desk.ctx, now = c.currentTime; if (!this.deep && !this.begin(now)) return; const A = this.air, z = smooth(0, 1, this.zoom), s = this.surf, k = 0.35, st = (p: AudioParam, v: number, tau = k) => p.setTargetAtTime(v, now, tau), calm = 1 - 0.55 * smooth(0.2, 1, this.ending) * (this.ending < 1 ? 1 : 0.6);
    st(this.out.gain, this.level * lerp(0.62, 1, z)); st(this.far.frequency, 850 * Math.pow(9, z));
    st(this.deep!.gain, (0.5 + 0.35 * sat(this.tide) + 0.16 * s) * (0.75 + 0.5 * this.near) * (0.8 + 0.2 * Math.sin(now * 0.62)) * calm * 0.5, 0.8); st(this.rush.gain, 0.055 * Math.pow(Math.max(0, s - 0.5), 1.15) * calm); st(this.rushF.frequency, 520 + 190 * s);
    st(this.lap.gain, 1); this.bed('gurgle', 0.075 * z * (1 + 0.8 * sat(-this.tide * 2)) / (1 + s * 0.6), now, this.lap); this.bed('cicadas', A.cicadas ? 0.05 * lerp(0.6, 1, z) * this.cic : 0, now); this.bed('rain', A.rain ? 0.17 * lerp(0.6, 1, z) : 0, now);
    this.bed('fire', this.hearth && z > 0.25 ? 0.13 * z / (1 + Math.pow(this.hearth.a * 10 / 2.4, 2)) : 0, now);
    if (this.nextWave < now - 1) this.nextWave = now + 0.1; while (this.nextWave < to) { this.wave(Math.max(now, this.nextWave)); this.nextWave += (3.6 + 3.8 * this.r()) / (1 + 0.28 * s); }
    if (now > this.nextGust) { const q = this.r(), gust = 0.45 + 0.9 * q * q, L = 2 + 3.5 * this.r(); this.nextGust = now + L; st(this.wind.gain, A.wind * gust * 0.55, L * 0.35); st(this.windF.frequency, A.f * (0.75 + 0.6 * q), L * 0.35); st(this.whis.gain, A.whistle * gust * 1.1, L * 0.3); st(this.whisF.frequency, A.f * (1.7 + 0.9 * q), L * 0.4); }
    this.life(now, z);
  }
  cic = 1; // cicadas hush under the moon's shadow
  private life(now: number, z: number) {
    const A = this.air, D = this.due, go = (n: string, on: number | undefined, f: () => number) => { if (on && now >= (D[n] ?? 0)) D[n] = now + f(); }, R = () => this.r(), pan = () => R() * 1.4 - 0.7;
    go('crickets', A.crickets, () => { const k = R() < 0.5 ? 0 : 1, p = pan(), n = 5 + Math.floor(R() * 14), iv = 0.52 + 0.24 * R(), v = 0.012 * A.crickets! * (0.6 + 0.6 * R()) * lerp(0.5, 1, z); for (let i = 0; i < n; i++) if (R() > 0.08) this.shot('cricket' + k, now + 0.1 + i * iv, v, { pan: p, wet: 0.35, lp: 4800, rate: 0.97 + 0.02 * R() }); return n * iv * (0.5 + 0.9 * R()) + 1.5; });
    go('gulls', A.gulls, () => { this.shot('gull' + Math.floor(R() * 3), now + 0.1, 0.05 + 0.04 * R(), { pan: pan(), wet: 0.9, dry: 0.35, lp: 2600, rate: 0.9 + 0.2 * R() }); return (16 + 34 * R()) / A.gulls!; });
    go('ice', A.ice, () => { this.shot('ice' + Math.floor(R() * 3), now + 0.1, 0.06 + 0.07 * R(), { pan: pan(), wet: 1.1, dry: 0.3, lp: 2200, rate: 0.6 + 0.35 * R() }); return 9 + 20 * R(); });
    go('creak', A.creak, () => { this.shot('creak' + Math.floor(R() * 3), now + 0.1, 0.06, { pan: pan(), wet: 0.8, dry: 0.5, lp: 1300, rate: 0.6 + 0.25 * R() }); return 9 + 17 * R(); });
    go('whale', A.whale, () => { this.shot('whale' + Math.floor(R() * 3), now + 0.1, 0.1, { pan: pan() * 0.6, wet: 1.6, dry: 0.25, lp: 700, rate: Math.pow(2, (this.key + 0) / 12) }); return 34 + 30 * R(); });
    go('birds', A.birds, () => { const e = this.ending; this.shot('bird' + Math.floor(R() * 3), now + 0.1, 0.022 + 0.02 * e, { pan: pan(), wet: 0.9, dry: 0.4, lp: 4600, rate: 0.85 + 0.25 * R() }); return (5 + 13 * R()) / (0.6 + 1.6 * e); });
    go('thunder', A.rain, () => { this.shot('thunder' + Math.floor(R() * 2), now + 0.1, 0.26 + 0.2 * R(), { pan: pan(), wet: 0.6, lp: 500, rate: 0.8 + 0.35 * R() }); return 17 + 28 * R(); });
  }
  /** Bell-buoys ring in the chapter's own key; the caller owns the instruments. */
  buoy(now: number): { t: number; m: number; v: number; pan: number }[] { if (!this.air.buoy || now < (this.due.buoy ?? 0)) return []; const n = 1 + Math.floor(this.r() * 3), p = this.r() * 1.2 - 0.6, o: { t: number; m: number; v: number; pan: number }[] = []; let t = now + 0.1; for (let i = 0; i < n; i++) { o.push({ t, m: 74 + this.key, v: (0.5 - i * 0.12) * (0.7 + 0.3 * this.r()), pan: p }); t += 0.9 + 1.3 * this.r(); } this.due.buoy = now + (22 + 30 * this.r()) / this.air.buoy; return o; }
}
export const panOf = (at: V3, right: V3 | null, focus: V3) => (right ? clamp(dot(at, right) * 1.7, -0.85, 0.85) : 0) * sat(dot(at, focus) + 1.1);
