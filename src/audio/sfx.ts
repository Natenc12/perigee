// Everything that happens, heard from where you are looking. Struck things borrow the chord that is sounding, so the world is never out of tune with the music.
import { angle, clamp, dot, lerp, smooth, type V3 } from '../core/math.ts';
import type { AudioFrame, UiSound } from '../game/api.ts';
import type { GameEvent } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Bank } from './bank.ts';
import { dB, filter, type Desk } from './desk.ts';
import type { Hands, Player } from './player.ts';
import type { InstName } from './score.ts';
import { panOf } from './sea.ts';

const CAP = 20;
export class Fx {
  private chimes: GainNode; private sides: StereoPannerNode[]; private soft = 1; private live: { end: number; g: GainNode }[] = []; private focus: V3 = [0, 0, 1]; private right: V3 | null = [1, 0, 0]; private zoom = 0; private last: Record<string, number> = {}; private seed = 4; private stroke: Record<string, number> = {}; private inhand = new Map<string, number>(); private song = 0;
  constructor(private desk: Desk, private bank: Bank, private hands: Hands, private music: () => Player | null) {
    const c = desk.ctx; this.chimes = c.createGain(); this.chimes.gain.value = dB(-4); this.chimes.connect(desk.sfxDry); const w = c.createGain(); w.gain.value = 0.75; this.chimes.connect(w); w.connect(desk.sfxWet); this.sides = [-0.8, -0.4, 0, 0.4, 0.8].map((x) => { const p = c.createStereoPanner(); p.pan.value = x; p.connect(this.chimes); return p; });
  }
  /** Everything a level might need, hottest first. The struck things are for chimes: lamps, calls, blossom, the menus. */
  want(w: World | null) {
    const n = ['press', 'tick', 'back', 'drop', 'paper0', 'paper1', 'paper2', 'flare', 'hiss', 'quench', 'splash-m', 'splash-s', 'settle'], G = ['sand', 'grass', 'stone', 'wet', 'wood']; if (w?.def.ice) G.push('ice', 'snow'); if (w?.def.palette === 'ice') G.push('snow'); for (const g of G) for (const k of [0, 1, 2]) n.push(`step-${g}${k}`);
    if (w?.hearth) n.push('fire'); if (w?.def.boats?.length || w?.def.rafts?.length) n.push('creak0', 'creak1', 'creak2', 'oar0', 'oar1', 'thunk0', 'thunk1', 'hull', 'splash-l'); if (w?.def.walkers.length) n.push('oar0', 'oar1'); /* swimming */ if (w?.def.sluices?.length) n.push('ratchet', 'thunk1', 'gurgle', 'foam'); if (w?.def.whales?.length) n.push('blow', 'whale0', 'whale1', 'whale2', 'splash-l', 'thunk0', 'creak1'); if (w?.def.blooms?.length) n.push('petal'); if (w?.def.ice) n.push('ice0', 'ice1', 'ice2'); this.bank.sounds(n, 3);
    const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i); this.bank.ask('celesta', span(67, 98), 1); this.bank.ask('glass', span(60, 98), 2); this.bank.ask('pianoSoft', span(48, 62), 2); if (w?.def.whales?.length || w?.def.blooms?.length) this.bank.ask('harp', span(52, 94), 3);
  }
  private r() { this.seed = (this.seed * 48271 + 7) % 2147483647; return this.seed / 2147483647; }
  private get now() { return this.desk.ctx.currentTime; }
  private often(k: string, gap: number) { const t = this.now; if (t - (this.last[k] ?? -99) < gap) return false; this.last[k] = t; return true; }
  look(f: AudioFrame, right: V3 | null) { this.focus = f.focus; this.zoom = f.zoom; this.right = right; }
  /** Chimes keep their voice down while there is something to read. */
  hush(on: boolean) { const k = on ? 0.7 : 1; if (k === this.soft) return; this.soft = k; this.chimes.gain.setTargetAtTime(dB(-4) * k, this.now, on ? 0.25 : 0.8); }
  /** Which side of us something is on, wherever on the world it is, −1..1: behind the world, the shorter way round to it. */
  side(at: V3) { if (!this.right) return 0; const t = Math.sqrt(Math.max(0, 1 - Math.pow(dot(at, this.focus), 2))); return t < 0.03 ? 0 : clamp((dot(at, this.right) / t) * smooth(0.02, 0.5, t), -1, 1); }
  private from(at: V3) { return this.sides[Math.round(this.side(at) * 2) + 2]; }
  /** Loudness and side of something at `at`. Close company hears detail; from far out only the big things carry. */
  private place(at: V3, small = false) { const d = angle(at, this.focus) * 10, z = smooth(0, 1, this.zoom), reach = lerp(9, 4.5, z), g = 1 / (1 + Math.pow(d / reach, 2)); return { g: g * (small ? smooth(0.3, 0.95, this.zoom) : lerp(0.45, 1, z)), pan: panOf(at, this.right, this.focus), lp: lerp(2600, 9000, z) * (0.35 + 0.65 * g) }; }
  private shot(name: string, v: number, o: { at?: V3; small?: boolean; /** must be noticed, in the picture or out of it */ far?: boolean; rate?: number; wet?: number; lp?: number; t?: number; ui?: boolean; len?: number; loop?: boolean; rise?: number } = {}) {
    const b = this.bank.sound(name); if (!b) return null; const p = o.at ? this.place(o.at, o.small) : { g: 1, pan: 0, lp: 9000 }; if (o.far && o.at) { p.g = Math.max(p.g, 0.6); p.lp = Math.max(p.lp, 5200); p.pan = this.side(o.at) * 0.8; } const vol = v * p.g; if (vol < 0.0025) return null;
    const c = this.desk.ctx, t = Math.max(this.now, o.t ?? this.now), s = c.createBufferSource(), f = filter(c, 'lowpass', Math.min(o.lp ?? 9000, p.lp), 0.2), g = c.createGain(), pn = c.createStereoPanner(); this.live = this.live.filter((x) => x.end > this.now); if (this.live.length >= CAP) { if (o.small) return null; this.live.shift()!.g.gain.setTargetAtTime(0, this.now, 0.03); }
    const rate = (o.rate ?? 1) * (0.97 + 0.06 * this.r()), len = o.len ?? b.duration / rate; s.buffer = b; s.loop = !!o.loop; s.playbackRate.value = rate; pn.pan.value = p.pan; if (o.rise) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + o.rise); } else g.gain.setValueAtTime(vol, t); if (o.len) g.gain.setTargetAtTime(0, t + o.len * 0.55, o.len * 0.16);
    s.connect(f); f.connect(g); g.connect(pn); if (o.ui) pn.connect(this.desk.ui); else { pn.connect(this.desk.sfxDry); const w = c.createGain(); w.gain.value = o.wet ?? 0.25; pn.connect(w); w.connect(this.desk.sfxWet); s.onended = () => { pn.disconnect(); w.disconnect(); }; }
    s.start(t, o.loop ? this.r() * b.duration : 0); if (o.len) s.stop(t + o.len); this.live.push({ end: t + len, g }); return f;
  }
  // ---------------------------------------------------------------- struck things, in key and in time
  /** Tones of the present harmony between two pitches. */
  tones(t: number, lo: number, hi: number, home = false): number[] {
    const p = this.music(), ch = p?.chord(t) ?? [50, 57, 62, 66], mod = (m: number) => ((m % 12) + 12) % 12, pc = new Set(ch.map(mod)), o: number[] = [];
    // `home`: the tune is about to begin again on its first chord, so leave out anything that would rub against that
    if (home && p) { const h = p.home().map(mod), safe = [...pc].filter((x) => h.every((y) => (x - y + 12) % 12 !== 1 && (y - x + 12) % 12 !== 1)); if (safe.length > 1) { pc.clear(); for (const x of safe) pc.add(x); } }
    for (let m = lo; m <= hi; m++) if (pc.has(m % 12)) o.push(m); return o; }
  private grid(gap: number): [number, number] { const p = this.music(), t = this.now + 0.05; if (!p) return [t, 0.2]; const spb = p.spb(t); let step = 1; while (step * spb > gap * 1.45) step /= 2; return [p.onGrid(t, step), step * spb]; }
  private run(insts: [InstName, number][], ms: number[], v: number, gap: number, swell = 0, out: AudioNode = this.chimes) { const [t0, dt] = this.grid(gap); ms.forEach((m, i) => { for (const [k, x] of insts) this.hands.play(k, t0 + i * dt + (k === 'glass' ? 0.01 : 0), m, 2.5, v * x * (1 + swell * i), out, 2); }); return t0; }
  event(e: GameEvent, w: World, focus: V3) {
    this.focus = focus; const at = 'at' in e ? e.at : focus;
    switch (e.type) {
      case 'light': {
        this.shot('flare', 0.5, { at, wet: 0.35 }); const n = w.litCount, all = this.tones(this.now + 0.3, 67, 98, true), i0 = Math.min(Math.max(0, n - 1), 4);
        const base = this.tones(this.now + 0.3, 48, 62, true)[0]; const t = this.run([['celesta', 0.62], ['glass', 0.4]], [0, 1, 2, 4].map((k) => all[Math.min(all.length - 1, i0 + k)]), 0.68, 0.2, 0.05); if (base) this.hands.play('piano', t, base, 2.4, 0.6, this.chimes, 1.5); break;
      }
      // what lighting it did, backwards and from the side it is on: heard even when nobody is looking that way
      case 'douse': { this.shot('quench', 0.8, { at, far: true, wet: 0.4 }); const a = this.tones(this.now + 0.3, 57, 79), n = a.length; this.run([['celesta', 0.62], ['glass', 0.6]], [a[n - 1], a[n - 2], a[n - 4] ?? a[0]], 0.66, 0.3, -0.1, this.from(at)); break; }
      case 'refuse': this.no(at); break;
      case 'aground': this.shot('hull', 0.42, { at, far: true, wet: 0.3 }); this.shot('hull', 0.34, { at, far: true, wet: 0.3, rate: 0.93, t: this.now + 0.21 }); this.shot('step-sand1', 0.2, { at, t: this.now + 0.5, rate: 0.6 }); break;
      case 'sit': this.shot('settle', 0.8, { at, wet: 0.15 }); break;
      case 'lantern-out': this.shot('hiss', 0.28, { at, rate: 1.2 }); break;
      case 'lantern-lit': { this.shot('flare', 0.34, { at, rate: 1.15 }); const a = this.tones(this.now + 0.2, 72, 88); this.run([['celesta', 0.6]], a.slice(0, 2), 0.55, 0.2); break; }
      case 'swim': this.shot('splash-m', 0.5, { at, wet: 0.35 }); this.stroke[e.who] = this.now + 0.7; break;
      case 'ashore': this.shot('splash-s', 0.32, { at }); this.shot('step-wet0', 0.2, { at, small: true, t: this.now + 0.18 }); break;
      case 'flee': if (this.often('flee', 2)) for (let i = 0; i < 3; i++) this.shot('step-grass' + i, 0.12, { at, t: this.now + i * 0.11, rate: 1.25 }); break;
      case 'wait': this.shot('paper1', 0.05, { at, small: true, rate: 0.7, lp: 1800 }); break;
      case 'arrive': this.shot('tick', 0.07, { at, small: true, rate: 1.5, wet: 0.4 }); break;
      case 'step': this.shot(`step-${e.ground}${Math.floor(this.r() * 3)}`, 0.19 * (e.ground === 'stone' ? 1.6 : e.ground === 'wood' || e.ground === 'ice' || e.ground === 'snow' ? 1.35 : 1) * (0.75 + 0.5 * this.r()), { at, small: true, rate: 0.9 + 0.18 * this.r(), wet: 0.12 }); break;
      case 'call': if (e.ok && this.often('call', 0.25)) { if (e.target) this.hit(); else { const a = this.tones(this.now + 0.1, 74, 86); this.hands.play('celesta', this.now + 0.01, a[Math.floor(this.r() * Math.min(3, a.length))] ?? 74, 0.5, 0.36, this.chimes, 0.8); this.shot('press', 0.06, { rate: 0.8 }); } } break;
      case 'board': this.shot('thunk0', 0.26, { at, rate: 1.25 }); this.shot('creak1', 0.12, { at, t: this.now + 0.16 }); this.shot('oar0', 0.2, { at, t: this.now + 0.3 }); break;
      case 'alight': this.shot('step-wood1', 0.26, { at }); this.shot('creak0', 0.1, { at, t: this.now + 0.1, rate: 1.1 }); this.shot('splash-s', 0.12, { at, t: this.now + 0.2 }); break;
      case 'float': this.shot('creak' + Math.floor(this.r() * 3), 0.2, { at, rate: 0.8 }); this.shot('splash-m', 0.14, { at, rate: 0.7, t: this.now + 0.2 }); break;
      case 'ground': this.shot('thunk' + Math.floor(this.r() * 2), 0.34, { at }); this.shot('creak2', 0.12, { at, rate: 0.7, t: this.now + 0.22 }); break;
      case 'strand': this.shot('thunk0', 0.42, { at, rate: 0.62, wet: 0.5 }); this.shot('blow', 0.26, { at, t: this.now + 0.7, rate: 0.85 }); break;
      case 'freed': { this.shot('splash-l', 0.5, { at, wet: 0.5 }); this.sing(at, 0, 0.19, 0.7); const a = this.tones(this.now + 0.3, 52, 84); this.run([['harp', 0.7]], a.slice(0, 9), 0.6, 0.12, 0.03); break; }
      case 'breach': this.shot('blow', 0.32, { at, rate: 0.92 + 0.12 * this.r(), wet: 0.4 }); if (this.now - this.song > 22 && this.r() < 0.6) this.sing(at, Math.floor(this.r() * 3), 0.12, 1.6); break;
      case 'bloom': { this.shot('petal', 0.3, { at, wet: 0.4 }); const a = this.tones(this.now + 0.2, 58, 94); this.run([['harp', 0.75]], a.slice(0, 7), 0.52, 0.09, 0.02); const h = a.slice(-3); this.hands.play('glass', this.now + 0.75, h[0], 2, 0.4, this.chimes, 2); break; }
      case 'wilt': { this.shot('petal', 0.18, { at, rate: 1.25 }); const a = this.tones(this.now + 0.2, 60, 82).reverse(); this.run([['harp', 0.6]], a.slice(0, 3), 0.42, 0.16, -0.12); break; }
      case 'sluice': this.shot('ratchet', 0.34, { at, wet: 0.3 }); this.shot('thunk1', 0.24, { at, t: this.now + 1.75, rate: 0.8 }); { const f = this.shot('foam', e.open ? 0.24 : 0.1, { at, t: this.now + 0.7, loop: true, len: e.open ? 6 : 2.6, rise: 0.9, rate: 0.62 }); if (f) f.frequency.setTargetAtTime(700, this.now + 2.4, 1.2); this.shot('gurgle', 0.2, { at, t: this.now + 1, loop: true, len: e.open ? 7 : 3, rise: 0.6, rate: 0.8 }); } break;
      case 'freeze': if (this.often('freeze', 0.55)) { const k = Math.min(1, e.n / 220); this.shot('ice' + Math.floor(this.r() * 3), 0.1 + 0.2 * k, { at, rate: 1.15 - 0.45 * k + 0.15 * this.r(), wet: 0.6 }); if (this.often('ping', 4)) { const a = this.tones(this.now + 0.2, 79, 96); this.run([['glass', 0.4]], [a[Math.floor(this.r() * a.length)]], 0.42, 0.2); } } break;
      case 'thaw': if (this.often('thaw', 0.8)) { this.shot('ice' + Math.floor(this.r() * 3), 0.07, { at, rate: 0.7, lp: 1500, wet: 0.5 }); this.shot('oar1', 0.16, { at, t: this.now + 0.2 }); } break;
      case 'scorch': this.shot('hiss', 0.12, { at, rate: 1.4, len: 0.8 }); break;
    }
  }
  /** A finger on a thing: two notes, the second answering. (On bare ground there is only the one.) */
  private hit() { const a = this.tones(this.now + 0.05, 74, 88), i = Math.floor(this.r() * 2); [a[i], a[i + 2] ?? a[a.length - 1]].forEach((m, k) => { if (m) this.hands.play('celesta', this.now + 0.01 + k * 0.085, m, 0.5, 0.34 + 0.08 * k, this.chimes, 0.9); }); this.shot('press', 0.07, { rate: 0.95 }); }
  /** She shakes her head: two knocks on wood, the second lower. */
  private no(at?: V3) { if (!this.often('no', 0.5)) return; const o = at ? { at, far: true } : {}; this.shot('back', 1, { ...o, rate: 0.86, lp: 3400, wet: 0.2 }); this.shot('back', 0.9, { ...o, rate: 0.7, lp: 3000, wet: 0.2, t: this.now + 0.16 }); }
  /** The whale sings in the key of the chapter. */
  sing(at: V3, k: number, v: number, after: number) { const key = this.music()?.song.key ?? 0; this.song = this.now; this.shot('whale' + k, v, { at, t: this.now + after, rate: Math.pow(2, key / 12), wet: 1.3, lp: 2200 }); }
  /** Things that go on: rowing, swimming, a hull working. */
  frame(f: AudioFrame) {
    const w = f.world; if (!w) return; const t = this.now;
    for (const k of w.walkers) if (k.state === 'swim' && t > (this.stroke[k.id] ?? 0)) { this.stroke[k.id] = t + 0.75 + 0.25 * this.r(); this.shot('oar' + (this.r() < 0.5 ? 0 : 1), 0.24, { at: k.pos, rate: 0.9 + 0.3 * this.r() }); }
    for (const b of w.boats) {
      if (b.rider && b.v > 0.15 && t > (this.stroke[b.id] ?? 0)) { const P = 1.55 + 0.15 * this.r(); this.stroke[b.id] = t + P; this.shot('creak' + Math.floor(this.r() * 3), 0.075, { at: b.at, small: true, rate: 1.2 + 0.3 * this.r() }); this.shot('oar' + Math.floor(this.r() * 2), 0.2, { at: b.at, t: t + 0.34, rate: 0.8 + 0.2 * this.r() }); this.shot('oar1', 0.07, { at: b.at, t: t + 1.02, rate: 1.5, small: true }); }
      else if (!b.rider && b.afloat && Math.abs(b.roll) > 0.05 && t > (this.stroke[b.id] ?? 0)) { this.stroke[b.id] = t + 5 + 8 * this.r(); this.shot('creak' + Math.floor(this.r() * 3), 0.06, { at: b.at, small: true, rate: 0.8 }); }
    }
  }
  ui(k: UiSound, at?: V3) {
    if (k === 'move') { if (this.often('uim', 0.05)) this.shot('paper0', 0.12, { ui: true, rate: 1.2 }); }
    else if (k === 'press') { this.shot('press', 0.2, { ui: true }); this.bell(0.3, [0, 2]); }
    else if (k === 'back') this.shot('back', 0.3, { ui: true });
    else if (k === 'open') { this.shot('paper2', 0.24, { ui: true }); }
    else if (k === 'page') { this.shot('paper1', 0.26, { ui: true }); }
    else if (k === 'miss') { if (this.often('miss', 0.12)) this.shot('drop', 0.34, { ui: true, lp: 3200 }); }
    else if (k === 'hit') { if (this.often('call', 0.25)) this.hit(); }
    else if (k === 'refuse') this.no(at);
    else this.shot('tick', 0.14, { ui: true, rate: 1.1 });
  }
  private bell(v: number, ix: number[]) { const a = this.tones(this.now, 79, 96); ix.forEach((i, k) => this.hands.play('celesta', this.now + 0.01 + k * 0.07, a[Math.min(i, a.length - 1)], 0.8, v, this.desk.ui, 1)); }
}
