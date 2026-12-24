// The mixing desk: two dry buses, two sends into one long dark room, a door that can be half closed (pause), and a gentle master.
import { bay, type Clip, type Job } from './dsp.ts';

export const dB = (x: number) => Math.pow(10, x / 20);
export const run = (j: Job): Clip => { for (;;) { const r = j.next(); if (r.done) return r.value; } };
/** Once a block (2.7 ms) is finer than an ear follows a filter or a pitch, and a quarter of the work of once a sample. Loudness stays per sample: there it would be heard. */
export const lazy = (...ps: AudioParam[]) => { for (const p of ps) try { p.automationRate = 'k-rate'; } catch { /* some browsers will not be told */ } };
export function filter(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q: number) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = Math.min(f, ctx.sampleRate * 0.49); n.Q.value = q; lazy(n.frequency, n.detune, n.Q, n.gain); return n; }
export function osc(ctx: BaseAudioContext, f: number, shape?: PeriodicWave | OscillatorType) { const n = ctx.createOscillator(); lazy(n.frequency, n.detune); n.frequency.value = f; if (typeof shape === 'string') n.type = shape as OscillatorType; else if (shape) n.setPeriodicWave(shape); return n; }
/** AudioBuffers can be made before there is a context, so the bench can start work while the game is still loading. */
export function toBuffer(c: Clip, ctx?: BaseAudioContext | null): AudioBuffer {
  const n = c.ch[0].length, b = ctx ? ctx.createBuffer(c.ch.length, n, c.sr) : new AudioBuffer({ length: n, numberOfChannels: c.ch.length, sampleRate: c.sr });
  c.ch.forEach((x, i) => b.copyToChannel(x as Float32Array<ArrayBuffer>, i)); return b;
}

export class Desk {
  readonly musicDry: GainNode; readonly musicWet: GainNode; readonly sfxDry: GainNode; readonly sfxWet: GainNode; readonly ui: GainNode;
  private room: ConvolverNode; private back: GainNode; private door: BiquadFilterNode; private hand: GainNode; private out: GainNode;
  constructor(readonly ctx: BaseAudioContext) {
    const g = (v: number, to?: AudioNode) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    // master: rumble out, a little air off the top, glue, limiter, and a soft ceiling that nothing gets past
    const ceil = ctx.createWaveShaper(), N = 4097, curve = new Float32Array(N), T = 0.62, C = 0.84; for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < T ? a : T + (C - T) * Math.tanh((a - T) / (C - T))); } ceil.curve = curve; ceil.connect(ctx.destination);
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -5; lim.knee.value = 3; lim.ratio.value = 16; lim.attack.value = 0.002; lim.release.value = 0.12; const trim2 = g(dB(-2.6), ceil); lim.connect(trim2);
    const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -22; glue.knee.value = 14; glue.ratio.value = 2; glue.attack.value = 0.025; glue.release.value = 0.32; const trim1 = g(dB(-5), lim); glue.connect(trim1);
    const air = filter(ctx, 'highshelf', 5200, 1); air.gain.value = -1; air.connect(glue);
    const sub = filter(ctx, 'highpass', 32, 0.6); sub.connect(air);
    this.out = g(1, sub); this.ui = g(0.9, this.out); this.hand = g(1, this.out);
    this.door = filter(ctx, 'lowpass', 19000, 0.4); this.door.connect(this.hand);
    this.back = g(1, this.door); this.room = ctx.createConvolver(); this.room.normalize = false; this.room.connect(this.back);
    this.musicDry = g(dB(-2.5), this.door); this.musicWet = g(dB(-2.5), this.room); this.sfxDry = g(1, this.door); this.sfxWet = g(1, this.room);
  }
  /** The room is built last; until then there is only the dry sound. */
  open(room: Clip) { this.room.buffer = toBuffer(room, this.ctx); }
  static room(sr: number, lite = false) { return bay(sr, lite ? 1.9 : 3); }
  private set(p: AudioParam, v: number, tau: number) { const t = this.ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, tau); }
  private loud = dB(-2.5); private low = 1;
  /** The band makes room for something: 1 not at all. */
  duck(k: number, tau: number) { if (Math.abs(k - this.low) < 0.005) return; this.low = k; for (const n of [this.musicDry, this.musicWet]) this.set(n.gain, this.loud * k, tau); }
  volumes(music: number, sound: number) { const m = (this.loud = Math.pow(music / 0.8, 1.7) * dB(-2.5)) * this.low, s = Math.pow(sound / 0.9, 1.7); for (const n of [this.musicDry, this.musicWet]) this.set(n.gain, m, 0.05); for (const n of [this.sfxDry, this.sfxWet, this.ui]) this.set(n.gain, n === this.ui ? s * 0.9 : s, 0.05); }
  pause(on: boolean) { this.set(this.door.frequency, on ? 520 : Math.min(19000, this.ctx.sampleRate * 0.49), on ? 0.12 : 0.3); this.set(this.hand.gain, on ? 0.34 : 1, on ? 0.15 : 0.35); }
  silence(on: boolean) { this.set(this.out.gain, on ? 0 : 1, on ? 0.06 : 0.25); }
}
