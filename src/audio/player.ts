// Plays a song that is not finished yet. One bar is decided at a time, just before it is needed; what is in it depends on which lamps are alight.
import { SOFT, type Bank, type Kind } from './bank.ts';
import { dB, filter, osc, type Desk } from './desk.ts';
import type { Ev, Voicing } from './notation.ts';
import type { InstName, LayerDef, Section, Song } from './score.ts';
import { Bow, isBow, isPad, Pad, type Kit } from './voices.ts';

/** How loud each instrument is when nobody has touched the faders. Balanced by measurement. */
const CAL: Record<InstName, number> = { piano: 2, harp: -2.3, kantele: -2.4, box: -4, celesta: -4.6, glass: -5.3, drum: 0, spicc: 0, bell: -7, foghorn: -5, viol: 0, key: 0, bass: 0, horn: 0, reed: 0, strings: 0, halo: 0 };
const REL: Record<string, number> = { piano: 0.17, harp: 0.32, kantele: 0.24, box: 0.4, celesta: 0.45, glass: 0.8, spicc: 0.05, bell: 1, foghorn: 0.3, drum: 0.2 };
export interface NoteLog { t: number; d: number; m: number; v: number; inst: InstName; part: string; id: string }

/** Struck and plucked notes, and a cap on how many may ring at once. */
export class Hands {
  private live: { end: number; g: GainNode; s: AudioScheduledSourceNode }[] = []; log?: (n: NoteLog) => void;
  constructor(readonly desk: Desk, readonly bank: Bank, private cap = 44) {}
  get count() { const t = this.desk.ctx.currentTime; return this.live.filter((x) => x.end > t).length; }
  play(inst: InstName, t: number, m: number, d: number, v: number, out: AudioNode, ring = 0) {
    const ctx = this.desk.ctx, g = ctx.createGain(), k: Kind = inst === 'piano' && (v < SOFT || !this.bank.note('piano', m)) && this.bank.note('pianoSoft', m) ? 'pianoSoft' : (inst as Kind), n = inst === 'drum' ? null : this.bank.note(k, m), dr = inst === 'drum' ? this.bank.drum(m) : null, rel = REL[inst] ?? 0.3; let s: AudioScheduledSourceNode, len = d + ring;
    if (this.live.length > 24) this.live = this.live.filter((x) => x.end > ctx.currentTime); if (this.live.length >= this.cap) { const old = this.live.shift()!; old.g.gain.setTargetAtTime(0, Math.max(ctx.currentTime, t - 0.03), 0.02); old.s.stop(Math.max(ctx.currentTime, t) + 0.15); }
    if (n || dr) {
      const b = ctx.createBufferSource(); b.buffer = n ? n.buf : dr; b.playbackRate.value = n ? n.rate : 1 + (Math.sin(t * 977) * 0.02); len = Math.min(len, b.buffer!.duration / b.playbackRate.value);
      if (inst === 'piano' || inst === 'kantele' || inst === 'harp' || inst === 'spicc') { const f = filter(ctx, 'lowpass', Math.min(15000, 700 + 9000 * v * v + 440 * Math.pow(2, (m - 69) / 12)), 0.1); b.connect(f); f.connect(g); } else b.connect(g);
      s = b;
    } else if (inst === 'drum' || inst === 'spicc' || inst === 'foghorn') return;
    else { const o = osc(ctx, 440 * Math.pow(2, (m - 69) / 12), 'triangle'); o.connect(g); s = o; g.gain.setValueAtTime(0, t); }
    const a = dB(CAL[inst]) * Math.pow(v, 1.35), end = t + len;
    if (n || dr) g.gain.setValueAtTime(a, t); else { g.gain.linearRampToValueAtTime(a * 0.3, t + 0.012); g.gain.setTargetAtTime(0.0001, t + 0.02, 0.5); }
    g.gain.setTargetAtTime(0, end, rel); g.connect(out); s.start(t); s.stop(end + rel * 6); s.onended = () => g.disconnect(); this.live.push({ end: end + rel * 3, g, s });
  }
}

interface Strip { def: LayerDef; fader: GainNode; nodes: AudioNode[]; on: boolean; quietAt: number; bow: Bow | null; pad: Pad | null; tied: boolean }
interface Bar { t0: number; dur: number; spb: number; h: Voicing[]; sec: string; i: number }
type Q = { t: number; s: Strip; e: Ev; m: number; d: number; v: number; ring: number };

/** All the way open: as high as this device can filter. */ const open = (c: BaseAudioContext) => Math.min(16000, c.sampleRate * 0.49);
export class Player {
  readonly out: GainNode; private outWet: GainNode; private shadeLP: BiquadFilterNode[]; private strips: Strip[]; private bars: Bar[] = []; private q: Q[] = []; private next: number; private sec: string; private bi = 0; private fi = -1; private mode: 'song' | 'fin' | 'rest' = 'song'; private jump: string | null = null; private slots: boolean[]; private n: number; private seed = 1; stopped = Infinity; /** 0..1 how far the moon has let go */ let = 1; finished = false; /** when the opening fade is over */ private opened: number;
  constructor(private hands: Hands, private kit: Kit, readonly song: Song, lamps: number, start: number, fade = 0.02) {
    this.opened = start + fade + 0.01;
    const { desk } = hands, ctx = desk.ctx, g = (v: number) => { const x = ctx.createGain(); x.gain.value = v; return x; };
    this.n = Math.max(0, lamps); this.slots = Array(this.n).fill(false); this.next = start; this.sec = ''; this.out = g(0); this.outWet = g(0); this.shadeLP = ([[this.out, desk.musicDry], [this.outWet, desk.musicWet]] as const).map(([a, b]) => { const f = filter(ctx, 'lowpass', open(ctx), 0.3); a.connect(f); f.connect(b); return f; });
    for (const x of [this.out, this.outWet]) { x.gain.setValueAtTime(0, start); x.gain.linearRampToValueAtTime(this.lean(), start + fade); }
    this.strips = song.layers.map((def) => { const fader = g(0), p = ctx.createStereoPanner(), send = g(dB(def.wet ?? -9)), dry = g(dB(def.g)); p.pan.value = def.pan ?? 0; fader.connect(dry); dry.connect(p); p.connect(this.out); p.connect(send); send.connect(this.outWet); return { def, fader, nodes: [fader, dry, p, send], on: false, quietAt: 0, bow: null, pad: null, tied: false }; });
  }
  /** With few voices the desk leans in, so one harp in the dark is as present as the whole band. */
  private lean() { const k = this.n ? Math.min(1, this.slots.filter(Boolean).length / this.n) : 0.6, few = this.mode === 'fin' ? 0 : this.mode === 'rest' ? 3 : 6.5 * Math.pow(1 - k, 1.4); return dB((this.song.trim ?? 0) + (this.song.entry.length ? few : 0)); }
  private balance(t: number) { const v = this.lean(); for (const x of [this.out, this.outWet]) x.gain.setTargetAtTime(v, Math.max(t, this.opened), 1.1); }
  /** Which slots (lamps, in the order they were lit) are burning. */
  lit(slots: boolean[]) {
    const now = this.hands.desk.ctx.currentTime, was = this.slots; this.slots = slots.slice(); const gained = slots.some((x, i) => x && !was[i]);
    if (gained && this.mode === 'song' && this.song.entry.length) this.jump = 'light';
    if (slots.some((x, i) => x !== was[i])) this.balance(now + 1.6); // a lamp going out takes its voice with it at once; it does not wait for the bar line
    for (const s of this.strips) if (s.on && !this.wants(s.def)) this.drop(s, now, 0.35);
  }
  /** once round the form, everybody puts their instrument down for a few bars */ private breath = false;
  private wants(d: LayerDef): boolean {
    if (this.mode === 'rest' || this.breath) return d.v === 0; if (this.mode === 'fin') return d.until === undefined; if (d.at !== undefined && this.let < d.at) return false;
    const has = (v: number) => v === 0 || (this.n === 0 ? v <= Math.ceil(this.song.voices * 0.6) : !!this.slots[this.n < this.song.voices ? Math.ceil((v * this.n) / this.song.voices) - 1 : Math.floor(((v - 1) * this.n) / this.song.voices)]);
    return has(d.v) && (d.until === undefined || !has(d.until));
  }
  private drop(s: Strip, t: number, tau: number) { s.on = false; s.quietAt = t + tau * 6; s.fader.gain.cancelScheduledValues(t); s.fader.gain.setTargetAtTime(0, t, tau); }
  /** Everything is alight: finish the phrase properly, then keep very quiet. */
  finish() { if (this.mode === 'song') { this.mode = 'fin'; this.fi = -1; this.jump = 'fin'; } }
  get ending() { return this.mode !== 'song'; }
  shade(k: number) { const c = this.hands.desk.ctx, t = c.currentTime; for (const f of this.shadeLP) f.frequency.setTargetAtTime(open(c) * Math.pow(0.05, k), t, 0.35); }
  private advance() {
    const S = this.song, cur = S.sections[this.sec], over = !cur || this.bi >= cur.bars, rested = this.breath; if (over || this.jump) this.breath = false;
    if (this.jump === 'fin') { this.jump = null; this.sec = S.fin[(this.fi = 0)]; this.bi = 0; this.balance(this.next); return; }
    if (this.mode === 'fin') { if (over) { if (++this.fi < S.fin.length) this.sec = S.fin[this.fi]; else { this.mode = 'rest'; this.finished = true; this.sec = S.rest; this.balance(this.next); } this.bi = 0; } return; }
    if (this.mode === 'rest') { if (over) this.bi = 0; return; }
    // a new lamp: the tune begins again with one more voice in it, unless it was about to anyway
    if (this.jump === 'light') { this.jump = null; if (rested) { this.sec = S.form[(this.fi = 0)]; this.bi = 0; return; } if (!over && cur.bars - this.bi > 2 && !(S.entry.includes(this.sec) && this.bi < 1)) { for (let k = 1; k <= S.form.length; k++) { const j = (this.fi + k) % S.form.length; if (S.entry.includes(S.form[j])) { this.fi = j; this.sec = S.form[j]; this.bi = 0; return; } } } }
    if (over) { if (this.fi === S.form.length - 1 && !rested && S.form.length > 1) { this.breath = true; this.sec = S.rest; this.bi = 0; return; } this.fi = (this.fi + 1) % S.form.length; this.sec = S.form[this.fi]; this.bi = 0; }
  }
  private plan() {
    this.advance(); const S = this.song, sec = S.sections[this.sec], i = this.bi++, t0 = this.next, spb = (60 / S.bpm) * (sec.pace?.[i] ?? 1) / (S.id === 'release' ? 1 + 0.28 * Math.min(1, this.let) : 1), dur = S.beats * spb, dyn = sec.dyn?.[i] ?? 1;
    this.bars.push({ t0, dur, spb, h: sec.h[i], sec: this.sec, i }); if (this.bars.length > 6) this.bars.shift(); this.next = t0 + dur;
    for (const s of this.strips) {
      const want = this.wants(s.def), d = s.def, ctx = this.hands.desk.ctx;
      if (want && !s.on) { s.on = true; s.fader.gain.cancelScheduledValues(Math.max(ctx.currentTime, t0 - 0.05)); const full = Math.min(dur, isBow(d.inst) || isPad(d.inst) ? 1.4 : 0.5); s.fader.gain.setTargetAtTime(1, Math.max(ctx.currentTime, t0 - 0.02), this.bars.length <= 1 && this.mode === 'song' ? 0.02 : full / 3.5); }
      else if (!want && s.on) this.drop(s, t0, 0.4);
      const live = s.on || t0 < s.quietAt; if (!live) { this.hush(s, t0); continue; }
      const p = sec.parts[d.part], ev = p?.[i] ?? [], up = S.key + 12 * (d.oct ?? 0), log = this.hands.log;
      if (log) for (const e of ev) for (const m of e.m) log({ t: t0 + e.t * spb, d: e.d * spb, m: m + up, v: e.v * dyn, inst: d.inst, part: d.part, id: this.sec + i });
      if (isPad(d.inst)) { if (!p && !s.pad) continue; s.pad ??= new Pad(ctx, this.kit, d.inst, s.fader, t0, this.seed++); s.pad.bar(ev, t0, spb, up, 0.8 * (0.6 + 0.4 * dyn)); }
      else if (isBow(d.inst)) { if (!ev.length) { if (!s.tied && s.bow && !this.soon(d.part, i)) this.hush(s, t0 + 1.2); continue; } s.bow ??= new Bow(ctx, this.kit, d.inst, s.fader, Math.max(ctx.currentTime, t0 - 0.1), this.seed++); for (const e of ev) { const v = 0.74 * e.v * dyn * (0.97 + 0.06 * this.r()); s.bow.note(t0 + e.t * spb + (this.r() - 0.4) * 0.014, e.m[0] + up, e.d * spb, v, s.tied, e.slur); s.tied = e.slur; } }
      else for (const e of ev) {
        const loose = (d.hum ?? 7) / 1000, tt = t0 + e.t * spb + (this.r() - 0.35) * loose, v = 0.72 * e.v * dyn * (0.93 + 0.14 * this.r()); if (d.inst === 'drum') { this.q.push({ t: Math.max(t0, tt), s, e, m: e.m[0], d: 3, v, ring: 0 }); continue; }
        // chords roll very slightly from the bottom
        e.m.forEach((m, k) => this.q.push({ t: Math.max(ctx.currentTime, tt + k * 0.011), s, e, m: m + up, d: e.d * spb * (e.short ? 0.4 : 1), v: v * (k && e.m.length > 1 ? 0.9 : 1), ring: (d.ring ?? 0) * spb }));
      }
    }
    this.q.sort((a, b) => a.t - b.t);
  }
  private soon(part: string, i: number) { const b = this.song.sections[this.sec].parts[part]; return !!(b?.[i + 1]?.length || b?.[i + 2]?.length); }
  private hush(s: Strip, t: number) { s.bow?.end(t); s.pad?.end(t); s.bow = s.pad = null; s.tied = false; }
  private r() { this.seed = (this.seed * 16807 + 11) % 2147483647; return this.seed / 2147483647; }
  /** Schedule everything up to `to`. */
  tick(to: number) {
    const now = this.hands.desk.ctx.currentTime; if (now > this.stopped) return false; if (this.next < now - 0.3) this.next = now + 0.05; // slept through something: pick it up from here
    let guard = 0; while (this.next < Math.min(to + 0.06, this.stopped) && guard++ < 8) this.plan();
    while (this.q.length && this.q[0].t < to) { const x = this.q.shift()!; if (x.t < now - 0.08) continue; if (x.s.on || x.t < x.s.quietAt) this.hands.play(x.s.def.inst, Math.max(now, x.t), x.m, x.d, x.v, x.s.fader, x.ring); }
    return true;
  }
  stop(t: number, fade: number) { if (this.stopped < Infinity) return; this.stopped = t + fade * 1.3; for (const g of [this.out.gain, this.outWet.gain]) { const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setTargetAtTime(0, t, fade / 4); } for (const s of this.strips) this.hush(s, this.stopped); }
  dispose() { for (const s of this.strips) for (const n of s.nodes) n.disconnect(); for (const n of [this.out, this.outWet, ...this.shadeLP]) n.disconnect(); }
  /** The harmony sounding at time t, transposed. */
  chord(t: number): number[] { const b = this.at(t); if (!b) return [50, 57, 62, 66].map((m) => m + this.song.key); const x = (t - b.t0) / b.spb, v = b.h.reduce((a, c) => (c.t <= x + 0.02 ? c : a), b.h[0]); return v.m.map((m) => m + this.song.key); }
  home(): number[] { const S = this.song; return S.sections[S.form[0]].h[0][0].m.map((m) => m + S.key); }
  private at(t: number) { let r: Bar | undefined; for (const b of this.bars) if (b.t0 <= t + 0.001) r = b; return r ?? this.bars[0]; }
  /** First moment after t that lies on the grid of `step` beats. */
  onGrid(t: number, step = this.song.grid) { const b = this.at(t); if (!b || t < b.t0) return t; const k = Math.ceil((t - b.t0) / b.spb / step - 1e-6) * step; return b.t0 + k * b.spb; }
  spb(t: number) { return this.at(t)?.spb ?? 60 / this.song.bpm; }
  section(): Section | undefined { return this.song.sections[this.sec]; }
  get where() { return this.sec + ':' + this.bi; }
}
