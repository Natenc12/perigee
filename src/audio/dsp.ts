// Instruments and noises, struck, plucked and scraped in plain arithmetic. Every renderer is a generator so the bench can be
// left at any moment: one partial, one string, one bubble at a time.
import { rng, type Rng } from '../core/math.ts';
export interface Clip { sr: number; ch: Float32Array[] }
export type Job = Generator<void, Clip, void>;
const TAU = Math.PI * 2;
export const clip = (sr: number, secs: number, ch = 2): Clip => ({ sr, ch: Array.from({ length: ch }, () => new Float32Array(Math.ceil(sr * secs))) });

/** One damped sinusoid added to a buffer: a mode of something that was struck. Two multiplies a sample. */
export function mode(b: Float32Array, sr: number, f: number, a: number, t60: number, at = 0, phase = 0) {
  if (f >= sr * 0.47 || a === 0) return;
  const w = (TAU * f) / sr, r = Math.pow(0.001, 1 / (t60 * sr)), c1 = 2 * r * Math.cos(w), c2 = -r * r, i0 = Math.floor(at * sr), n = Math.min(b.length, i0 + Math.ceil(t60 * 1.35 * sr));
  let y1 = a * Math.sin(phase - w) / r, y2 = a * Math.sin(phase - 2 * w) / (r * r);
  for (let i = i0; i < n; i++) { const y = c1 * y1 + c2 * y2; y2 = y1; y1 = y; b[i] += y; }
}
/** Same, with a frequency that bends from f0 to f1 (bubbles, ice, drums). */
export function chirp(b: Float32Array, sr: number, f0: number, f1: number, bend: number, a: number, t60: number, at = 0, attack = 0.001) {
  const i0 = Math.floor(at * sr), n = Math.min(b.length, i0 + Math.ceil(t60 * 1.2 * sr)), k = Math.exp(-1 / (bend * sr)), r = Math.pow(0.001, 1 / (t60 * sr)); let ph = 0, d = f0 - f1, e = a;
  for (let i = Math.max(0, i0); i < n; i++) { ph += (TAU * (f1 + d)) / sr; d *= k; e *= r; const g = (i - i0) / (attack * sr); b[i] += Math.sin(ph) * e * (g < 1 ? g : 1); }
}
/** Filtered noise with an attack–decay shape. */
export function puff(b: Float32Array, sr: number, R: Rng, o: { at?: number; a: number; lo: number; hi: number; rise?: number; t60: number; curve?: number }) {
  const i0 = Math.floor((o.at ?? 0) * sr), rise = o.rise ?? 0.002, n = Math.min(b.length, i0 + Math.ceil((rise + o.t60 * 1.2) * sr)), kl = 1 - Math.exp((-TAU * o.hi) / sr), kh = 1 - Math.exp((-TAU * o.lo) / sr); let l = 0, l2 = 0, h = 0, e = 1; const up = i0 + rise * sr, cv = o.curve ?? 1, dn = Math.pow(0.001, 1 / (o.t60 * sr));
  for (let i = Math.max(0, i0); i < n; i++) { if (i < up) { const x = (i - i0) / (rise * sr); e = cv === 1 ? x : Math.pow(x, cv); } else e = i - up < 1 ? 1 : e * dn; l += (R() * 2 - 1 - l) * kl; l2 += (l - l2) * kl; h += (l2 - h) * kh; b[i] += (l2 - h) * e * o.a * 2.2; }
}
export const peakOf = (c: Clip) => { let p = 0; for (const b of c.ch) for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > p) p = a; } return p; };
export function finish(c: Clip, peak: number, fade = 0.02): Clip { const p = peakOf(c) || 1, k = peak / p; for (const b of c.ch) { const n = b.length, f = Math.floor(fade * c.sr); for (let i = 0; i < n; i++) b[i] *= k * (i > n - f ? (n - i) / f : 1); } return c; }
/** Seamless loop: the tail is crossfaded (equal power) into the head and cut off. */
export function loop(c: Clip, secs: number): Clip { const f = Math.floor(secs * c.sr); return { sr: c.sr, ch: c.ch.map((b) => { const n = b.length - f, o = b.slice(0, n); for (let i = 0; i < f; i++) { const x = i / f; o[i] = b[i] * Math.sin(x * Math.PI / 2) + b[n + i] * Math.cos(x * Math.PI / 2); } return o; }) }; }
/** Most notes have nothing in them above a few kilohertz and need not be kept at a rate that could hold a cymbal. Halve the rate for as long as the note, read back the way the
 *  sound card will read it (straight lines between the samples), stays the same: what differs is 42 dB under the ringing of it, and 36 under the whole with the blow of the hammer. */
export function* thin(c: Clip, ring = -42, blow = -36): Job {
  const T = 15, h = new Float32Array(T + 1); { let s = 0; for (let k = 0; k <= T; k++) { h[k] = k === 0 ? 0.5 : k & 1 ? Math.sin((Math.PI * k) / 2) / (Math.PI * k) * (0.5 + 0.5 * Math.cos((Math.PI * k) / (T + 1))) : 0; s += k ? 2 * h[k] : h[k]; } for (let k = 0; k <= T; k++) h[k] /= s; }
  while (c.sr >= 16000) {
    let E = 0, X = 0, e = 0, x2 = 0; const n = c.ch[0].length, m = (n + 1) >> 1, ch: Float32Array[] = [], after = c.sr * 0.015;
    for (const x of c.ch) {
      const y = new Float32Array(m); for (let i = 0; i < m; i++) { const j = i * 2; let s = h[0] * x[j]; for (let k = 1; k <= T; k += 2) s += h[k] * ((j >= k ? x[j - k] : 0) + (j + k < n ? x[j + k] : 0)); y[i] = s; if ((i & 16383) === 16383) yield; }
      for (let i = 0; i + 1 < m; i++) { const p = x[i * 2], q = x[i * 2 + 1], a = p - y[i], b = q - (y[i] + y[i + 1]) / 2, d = a * a + b * b, g = p * p + q * q; E += d; X += g; if (i > after) { e += d; x2 += g; } } ch.push(y); yield;
    }
    if (E > X * Math.pow(10, blow / 10) || e > x2 * Math.pow(10, ring / 10)) break; c = { sr: c.sr / 2, ch };
  }
  return c;
}
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ================================================================= instruments
/** Felt piano. Two strings a note, each slightly out with the other, so it blooms and then hangs; a soft hammer; the wood behind it. `hard` 0..1 */
export function* piano(m: number, hard: number, R = rng(m * 7 + 3)): Job {
  const sr = 24000, f0 = hz(m), dur = Math.max(1.5, Math.min(6, 6.4 * Math.pow(2, -(m - 36) / 26))) * (hard ? 1 : 0.86), c = clip(sr, dur), [L, Rr] = c.ch;
  const B = 0.00012 * Math.pow(2, (m - 48) / 14), fh = (hard ? 1150 : 620) + f0 * (hard ? 1.15 : 0.75), beta = 0.128, N = Math.min(26, Math.floor(9500 / f0)), side = Math.max(-1, Math.min(1, (m - 60) / 30));
  for (let n = 1; n <= N; n++) {
    const f = f0 * n * Math.sqrt(1 + B * n * n), a = (Math.abs(Math.sin(n * Math.PI * beta)) + 0.05) / Math.pow(n, 0.55) * Math.exp(-Math.pow(f / fh, 1.15)) * (0.85 + 0.3 * R()); if (a < 2e-5) break;
    const T = dur * 1.02 * Math.pow(n, -0.42) / (1 + f / 5200), det = 0.16 + 0.12 * R(), pan = side * 0.18 + (R() - 0.5) * 0.3;
    mode(L, sr, f - det * 0.5, a * 0.62 * (1 - pan), T * 0.42); mode(Rr, sr, f - det * 0.5, a * 0.62 * (1 + pan), T * 0.42); yield;
    mode(L, sr, f + det * 0.5, a * 0.36 * (1 + pan), T); mode(Rr, sr, f + det * 0.5, a * 0.36 * (1 - pan), T); yield;
  }
  // felt rounds the first few milliseconds off
  const at = Math.floor((hard ? 0.0035 : 0.008) * sr); for (const b of c.ch) for (let i = 0; i < at; i++) b[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / at);
  const p = peakOf(c), th = hard ? 0.10 : 0.13;
  for (const [i, b] of c.ch.entries()) { puff(b, sr, R, { a: p * th * 0.9, lo: 90, hi: 420 + (hard ? 420 : 120), rise: 0.004, t60: 0.09 }); mode(b, sr, 92 + i * 3, p * th * 0.5, 0.22); mode(b, sr, 171 + i * 4, p * th * 0.35, 0.14); mode(b, sr, 263, p * th * 0.2, 0.1); }
  return finish(c, 0.5, 0.12);
}
/** Plucked string (Karplus–Strong), two courses. The loop filter sets how the brightness dies; an all-pass keeps it in tune. */
export function* pluck(m: number, kind: 'harp' | 'kantele', R = rng(m * 13 + 5)): Job {
  const wire = kind === 'kantele', sr = 32000, f0 = hz(m), dur = wire ? Math.min(4.2, 5 * Math.pow(2, -(m - 48) / 30)) : Math.min(3.6, 4 * Math.pow(2, -(m - 45) / 24)), c = clip(sr, dur), T = dur * (wire ? 1.05 : 0.92);
  for (let s = 0; s < 2; s++) {
    const f = f0 * Math.pow(2, ((s ? 1 : -1) * (wire ? 1.3 : 0.5)) / 1200), damp = (wire ? 0.13 : 0.3) * Math.min(1, 0.45 + f0 / 900), period = sr / f, w = TAU * f / sr;
    // the loop filter y = (1-d)x + d·x' delays by about d samples and loses a little; both are allowed for, and an all-pass supplies the last fraction of a sample
    const pd = Math.atan2(damp * Math.sin(w), 1 - damp + damp * Math.cos(w)) / w, D = period - pd, N = Math.floor(D - 0.3), fr = D - N, ap = (1 - fr) / (1 + fr), hf = Math.hypot(1 - damp + damp * Math.cos(w), damp * Math.sin(w)), g = Math.pow(0.001, period / (T * sr)) / hf;
    const d = new Float32Array(N), pos = wire ? 0.11 : 0.24; let prev = 0; const soft = wire ? 0.62 : 0.3;
    for (let i = 0; i < N; i++) { const x = i / N, tri = x < pos ? x / pos : (1 - x) / (1 - pos), nz = R() * 2 - 1; prev += (nz - prev) * soft; d[i] = (tri - 0.5) * 0.9 + prev * (wire ? 0.34 : 0.16); }
    let mean = 0; for (let i = 0; i < N; i++) mean += d[i] / N; for (let i = 0; i < N; i++) d[i] -= mean;
    const b = c.ch[s], o = c.ch[1 - s], n = b.length; let j = 0, x1 = 0, a1 = 0, y1 = 0, dc = 0, lp = 0; const kd = 1 - Math.exp(-TAU * 45 / sr), kl = wire ? 0.75 : 0.5, gg = Math.min(0.99999, g);
    for (let i = 0; i < n; i++) { const x = d[j], q = gg * ((1 - damp) * x + damp * x1); x1 = x; const y = ap * q + a1 - ap * y1; a1 = q; y1 = y; d[j] = y; if (++j >= N) j = 0; dc += (x - dc) * kd; lp += (x - dc - lp) * kl; b[i] += lp * 0.66; o[i] += lp * 0.34; if ((i & 16383) === 16383) yield; }
  }
  const at = Math.floor((wire ? 0.0012 : 0.003) * sr); for (const b of c.ch) for (let i = 0; i < at; i++) b[i] *= i / at;
  const p = peakOf(c); for (const b of c.ch) { mode(b, sr, wire ? 210 : 118, p * 0.14, 0.12); mode(b, sr, wire ? 415 : 236, p * 0.1, 0.08); puff(b, sr, R, { a: p * (wire ? 0.05 : 0.07), lo: 300, hi: wire ? 2600 : 1300, t60: 0.02 }); }
  return finish(c, 0.5, 0.1);
}
const BAR: Record<string, { sr: number; p: [number, number, number][]; at: number; dur: number; tap: number; split: number }> = {
  //            ratio, level, t60                                                     steel comb in a wooden box
  box: { sr: 32000, p: [[1, 1, 1.9], [2.004, 0.13, 1.1], [3.01, 0.045, 0.7], [6.27, 0.07, 0.16], [9.1, 0.02, 0.08]], at: 0.0012, dur: 2, tap: 0.09, split: 0.0004 },
  //            felt on steel bars over resonators
  celesta: { sr: 32000, p: [[1, 1, 2.3], [2.0, 0.05, 1.2], [2.76, 0.07, 0.6], [4.0, 0.075, 0.55], [5.4, 0.022, 0.2]], at: 0.003, dur: 2.5, tap: 0.05, split: 0.0007 },
  //            a rim of glass, struck with a soft beater; two modes a hair apart, so it breathes
  glass: { sr: 32000, p: [[1, 1, 5.2], [2.32, 0.1, 1.9], [4.25, 0.028, 0.7], [6.63, 0.007, 0.3]], at: 0.014, dur: 5, tap: 0.012, split: 0.0021 },
  //            bronze, far off
  bell: { sr: 32000, p: [[0.5, 0.32, 5], [1, 0.8, 4], [1.19, 0.36, 3], [1.5, 0.2, 2.2], [2, 0.42, 2.6], [2.52, 0.12, 1.4], [3.01, 0.1, 1.1], [4.1, 0.05, 0.6]], at: 0.004, dur: 4.6, tap: 0.03, split: 0.0012 },
};
export function* bar(m: number, kind: 'box' | 'celesta' | 'glass' | 'bell', R = rng(m * 17 + 11)): Job {
  const o = BAR[kind], f0 = hz(m), k = Math.pow(2, -(m - 76) / 34), c = clip(o.sr, o.dur * Math.min(1.15, k) + 0.1);
  for (const [r, a, t] of o.p) { const f = f0 * r, T = t * k, tilt = 1 / (1 + Math.pow(f / 5200, 2)); for (let s = 0; s < 2; s++) { mode(c.ch[s], o.sr, f * (1 - o.split * 0.5), a * (s ? 0.62 : 0.8) * tilt, T); mode(c.ch[s], o.sr, f * (1 + o.split * 0.5), a * (s ? 0.34 : 0.2) * tilt, T); } yield; }
  const at = Math.floor(o.at * o.sr); for (const b of c.ch) { for (let i = 0; i < at; i++) b[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / at); puff(b, o.sr, R, { a: o.tap, lo: 250, hi: kind === 'box' ? 3200 : 1500, t60: 0.018 }); if (kind === 'box') { mode(b, o.sr, 340, 0.03, 0.09); mode(b, o.sr, 610, 0.02, 0.07); } }
  return finish(c, 0.5, 0.15);
}
/** Frame drum: 36 the flat of the hand in the middle, 38 fingers near the rim, 40 a brush of the skin. */
export function* skin(m: number, v = 0): Job {
  const R = rng(m * 31 + v), sr = 32000, c = clip(sr, m === 36 ? 0.9 : m === 38 ? 0.4 : 0.25), J = 1 + (R() - 0.5) * 0.03;
  for (const b of c.ch) {
    if (m === 36) { chirp(b, sr, 104 * J, 76 * J, 0.03, 1, 0.62, 0, 0.003); mode(b, sr, 121 * J, 0.34, 0.34); mode(b, sr, 163 * J, 0.2, 0.22); mode(b, sr, 201 * J, 0.1, 0.16); puff(b, sr, R, { a: 0.5, lo: 120, hi: 700, rise: 0.003, t60: 0.05 }); }
    else if (m === 38) { chirp(b, sr, 205 * J, 184 * J, 0.02, 0.42, 0.2, 0, 0.002); mode(b, sr, 292 * J, 0.3, 0.15); mode(b, sr, 417 * J, 0.2, 0.1); mode(b, sr, 566 * J, 0.1, 0.07); puff(b, sr, R, { a: 0.55, lo: 500, hi: 2300, rise: 0.0015, t60: 0.035 }); }
    else puff(b, sr, R, { a: 1, lo: 700, hi: 2600, rise: 0.03, t60: 0.09 });
  }
  yield; return finish(c, m === 36 ? 0.6 : 0.4, 0.05);
}
/** Short bow near the frog: a scrape, then the string, then the hand stopping it. */
export function* spicc(m: number, R = rng(m * 5 + 1)): Job {
  const sr = 32000, f0 = hz(m), c = clip(sr, 0.5), N = Math.min(34, Math.floor(5200 / f0));
  for (let n = 1; n <= N; n++) { const a = Math.abs(Math.sin(n * Math.PI * 0.11)) / n * (1 / (1 + Math.pow(n * f0 / 1900, 2))) * (0.6 + 0.8 * R()); for (const b of c.ch) mode(b, sr, f0 * n * (1 + (R() - 0.5) * 0.0012), a * (0.8 + 0.4 * R()), 0.62 / (1 + n * 0.06), 0, R() * 0.6); if (n % 4 === 0) yield; }
  const at = Math.floor(0.012 * sr); for (const b of c.ch) { for (let i = 0; i < at; i++) b[i] *= i / at; const p = 0.6; puff(b, sr, R, { a: p * 0.16, lo: 300, hi: 2000, rise: 0.008, t60: 0.06 }); }
  return finish(c, 0.5, 0.12);
}
/** A horn on a headland, a long way off: air first, then the note, then the grunt as the pressure drops. */
export function* foghorn(m: number): Job {
  const sr = 16000, R = rng(77), f0 = hz(m), D = 5, c = clip(sr, D + 0.6, 1), b = c.ch[0]; let nz = 0;
  for (let n = 1; n <= 14; n++) {
    let ph = R() * 6; const am = 1 / Math.pow(n, 0.9) * Math.exp(-Math.pow(n * f0 / 620, 2)), pk = 1 + 1.4 * Math.exp(-Math.pow((n * f0 - 310) / 120, 2));
    for (let i = 0; i < b.length; i++) { const t = i / sr, on = Math.min(1, Math.max(0, t - 0.12) / 0.5), off = t > D - 0.55 ? Math.max(0, (D - t) / 0.55) : 1, fall = t > D - 0.5 ? 1 - 0.22 * Math.min(1, (t - D + 0.5) / 0.35) : 1 - 0.03 * Math.exp(-t * 5); ph += TAU * f0 * n * fall / sr; b[i] += Math.sin(ph) * am * pk * Math.pow(on, 1 + n * 0.12) * (t > D ? 0 : Math.pow(off, 0.6)); if ((i & 16383) === 16383) yield; }
    yield;
  }
  const p = peakOf(c); for (let i = 0; i < b.length; i++) { const t = i / sr; nz += (R() * 2 - 1 - nz) * 0.18; b[i] += nz * p * 0.16 * Math.min(1, t / 0.1) * Math.exp(-Math.max(0, t - 0.2) * 0.7) * Math.max(0, Math.min(1, (D + 0.3 - t) / 0.5)); }
  return finish(c, 0.5, 0.1);
}

// ================================================================= rooms and bodies
/** The reverb: a long dark bay. Highs go first, the low middle hangs over the water; a slow onset so it stays behind the notes. It is let go at `secs`, some 45 dB down and under the sea:
 *  every second of it costs as much as ten players. */
export function* bay(sr: number, secs = 3): Job {
  const c = clip(sr, secs), n = c.ch[0].length;
  for (let k = 0; k < 2; k++) {
    const b = c.ch[k], R = rng(991 + k * 57), a1 = 1 - Math.exp(-TAU * 260 / sr), a2 = 1 - Math.exp(-TAU * 1900 / sr), a3 = 1 - Math.exp(-TAU * 6500 / sr), hp = 1 - Math.exp(-TAU * 95 / sr), pre = Math.floor((0.014 + k * 0.003) * sr);
    const r1 = Math.pow(0.001, 1 / (3.0 * sr)), r2 = Math.pow(0.001, 1 / (3.9 * sr)), r3 = Math.pow(0.001, 1 / (1.6 * sr)), on = Math.exp(-1 / (0.045 * sr)); let l1 = 0, l2 = 0, l3 = 0, h = 0, e1 = 1, e2 = 1, e3 = 1, o = 1;
    for (let i = pre; i < n; i++) { const w = R() * 2 - 1; l1 += (w - l1) * a1; l2 += (w - l2) * a2; l3 += (w - l3) * a3; e1 *= r1; e2 *= r2; e3 *= r3; o *= on; const x = (l1 * 0.9 * e1 + (l2 - l1) * e2 + (l3 - l2) * 0.42 * e3) * (1 - 0.86 * o); h += (x - h) * hp; b[i] = x - h; if ((i & 8191) === 8191) yield; }
    // a few cliffs
    for (let q = 0; q < 11; q++) { const at = Math.floor((0.017 + q * 0.0105 + R() * 0.009) * sr), g = (R() < 0.5 ? -1 : 1) * 0.32 * Math.exp(-q * 0.2); const w = sr / 48000; for (let j = 0; j < 40 * w && at + j < n; j++) b[at + j] += g * Math.exp(-j / 9 / w) * 0.22 / Math.sqrt(w); }
  }
  yield; let e = 0; for (const b of c.ch) for (let i = 0; i < n; i++) e += b[i] * b[i]; yield; const k = Math.sqrt(48000 / sr) / Math.sqrt(e / 2); const f = Math.floor(0.4 * sr); // (fewer samples a second add up to less: the room must be as loud at any rate)
  for (const b of c.ch) for (let i = 0; i < n; i++) b[i] *= k * (i > n - f ? (n - i) / f : 1);
  return c;
}
/** A fiddle's body: a forest of narrow resonances. Vibrato pushed through these shimmers the way wood does. `big` 1 = violin, 2 = cello. Unit energy. */
export function* body(sr: number, big: number, seed: number, ring = 0): Job {
  const R = rng(seed), c = clip(sr, ring ? 1.1 : 0.09, 1), b = c.ch[0], q = 1 / big, up = 48000 / sr; b[0] = 0.35; // (`up`: the wood answers as loud beside the string at any rate)
  const M: [number, number, number][] = [[278, 1, 0.05], [452, 0.95, 0.045], [548, 0.8, 0.04]]; for (let i = 0; i < 34; i++) { const f = 640 * Math.pow(6.6, i / 33) * (0.96 + 0.08 * R()), hill = Math.exp(-Math.pow(Math.log(f / 2300) / 0.42, 2)); M.push([f, (0.3 + 0.5 * R()) * (0.35 + 0.65 * hill) * (f > 3600 ? 0.4 : 1), 0.028 * Math.pow(640 / f, 0.35)]); }
  for (const [f, a, t] of M) mode(b, sr, f * q, a * 0.07 * up * (R() < 0.5 ? -1 : 1), t * 1.6 * Math.sqrt(big), 0.0002 * R()); yield;
  // nyckelharpa: the strings nobody bows, answering
  if (ring) for (const m of [50, 57, 62, 64, 66, 69, 71, 72, 74, 76, 78, 81]) for (let h = 1; h <= 3; h++) { mode(b, sr, hz(m) * h * Math.pow(2, (R() - 0.5) / 300) * Math.pow(2, ring / 12), 0.0045 * up / h, 1.5 / Math.sqrt(h), 0.004 + 0.01 * R(), R() * 6); if (h === 3) yield; }
  let e = b[0] * b[0]; for (let i = 1; i < b.length; i++) e += b[i] * b[i] / up; const k = 1 / Math.sqrt(e), f = Math.floor(b.length * 0.2); for (let i = 0; i < b.length; i++) b[i] *= k * (i > b.length - f ? (b.length - i) / f : 1);
  return c;
}

// ================================================================= water, air, wood
/** Pink-ish noise, looped. */
export function* pink(secs = 9, seed = 5): Job {
  const sr = 32000, c = clip(sr, secs + 1); for (const [k, b] of c.ch.entries()) { const R = rng(seed + k * 101); let a = 0, d = 0, e = 0, g = 0; for (let i = 0; i < b.length; i++) { const w = R() * 2 - 1; a = 0.99765 * a + w * 0.099046; d = 0.963 * d + w * 0.2965164; e = 0.57 * e + w * 1.0526913; const x = a + d + e + w * 0.1848; g += (x - g) * 0.0025; b[i] = (x - g) * 0.12; if ((i & 16383) === 16383) yield; } } return finish(loop(c, 1), 0.6, 0);
}
/** Foam: thousands of small bubbles giving up. This, not hiss, is what a wave sounds like when it lets go of the sand. */
export function* foam(secs = 6): Job {
  const sr = 24000, c = clip(sr, secs + 0.8), R = rng(4242), n = secs * 1500;
  for (let i = 0; i < n; i++) { const r = R(), f = 900 * Math.pow(7.2, Math.pow(r, 0.8)), a = (0.2 + Math.pow(R(), 5)) * Math.pow(1600 / f, 0.5), p = R(), t = 0.004 + 9 / f; const at = R() * (secs + 0.76); chirp(c.ch[0], sr, f, f * (1.02 + 0.2 * R()), t, a * Math.cos(p * 1.57), t * 2.4, at, 0.0004); chirp(c.ch[1], sr, f, f * 1.1, t, a * Math.sin(p * 1.57), t * 2.4, at + 0.0002, 0.0004); if ((i & 31) === 31) yield; }
  return finish(loop(c, 0.8), 0.6, 0);
}
/** Lapping: bigger bubbles in ones and threes, pitch rising as they come up. */
export function* gurgle(secs = 9): Job {
  const sr = 24000, c = clip(sr, secs + 0.8), R = rng(88); let t = 0.05;
  while (t < secs + 0.6) { const k = 1 + Math.floor(R() * R() * 6), p = R(); let u = t, f = 240 * Math.pow(3.6, R()); for (let i = 0; i < k; i++) { const a = 0.25 + 0.75 * R() * R(), d = 0.03 + 16 / f; chirp(c.ch[0], sr, f, f * (1.25 + 0.5 * R()), d * 0.8, a * Math.cos(p * 1.57), d, u, 0.002); chirp(c.ch[1], sr, f, f * 1.4, d * 0.8, a * Math.sin(p * 1.57), d, u + 0.0003, 0.002); u += 0.03 + 0.11 * R(); f *= 0.8 + 0.55 * R(); } t += 0.06 + 0.5 * R() * R(); yield; }
  return finish(loop(c, 0.8), 0.6, 0);
}
export function* rain(secs = 5): Job {
  const sr = 24000, c = clip(sr, secs + 0.6), R = rng(314), n = secs * 900; for (const b of c.ch) { puff(b, sr, R, { a: 0.045, lo: 700, hi: 5200, rise: 0.01, t60: 900 }); yield; }
  for (let i = 0; i < n; i++) { const at = R() * (secs + 0.58), p = R(), f = 700 * Math.pow(5, R()), a = 0.1 + 0.9 * Math.pow(R(), 6); const b = c.ch[p < 0.5 ? 0 : 1]; if (R() < 0.35) chirp(b, sr, f, f * 1.3, 0.006, a * 0.7, 0.014, at, 0.0005); else puff(b, sr, R, { at, a: a * 0.8, lo: f * 0.5, hi: f * 1.6, rise: 0.0004, t60: 0.008 }); if ((i & 127) === 127) yield; }
  return finish(loop(c, 0.6), 0.6, 0);
}
export function* thunder(seed: number): Job {
  const sr = 12000, R = rng(seed), D = 7.5, c = clip(sr, D); const hits = Array.from({ length: 9 }, (_, i) => ({ t: 0.15 + i * 0.42 * (0.5 + R()), a: Math.pow(0.78, i) * (0.5 + 0.6 * R()), d: 0.5 + R() * 0.9 }));
  for (const [k, b] of c.ch.entries()) { let l = 0, l2 = 0, h = 0; let ee = 0, e = 0, kk = 0; for (let i = 0; i < b.length; i++) { if ((i & 15) === 0) { const t = i / sr; ee = 0; for (const q of hits) { const u = t - q.t - k * 0.013; if (u > 0) ee += q.a * Math.min(1, u / 0.05) * Math.exp(-u / q.d); } kk = 1 - Math.exp(-TAU * (60 + 150 * Math.exp(-t * 0.7) * (0.4 + ee)) / sr); } e += (ee - e) * 0.08; l += (R() * 2 - 1 - l) * kk; l2 += (l - l2) * kk; h += (l2 - h) * 0.012; b[i] = (l2 - h) * e; if ((i & 8191) === 8191) yield; } }
  return finish(c, 0.7, 1.2);
}
/** Steps. Three of each so nobody marches. */
export function* step(ground: string, v: number): Job {
  const sr = 24000, R = rng(v * 97 + ground.length * 1009 + ground.charCodeAt(0)), c = clip(sr, ground === 'wet' ? 0.42 : 0.28), J = 0.9 + 0.2 * R(), ch = c.ch;
  const p = (o: Parameters<typeof puff>[3]) => { for (const b of ch) puff(b, sr, R, o); }, md = (f: number, a: number, t: number, at = 0) => { for (const [i, b] of ch.entries()) mode(b, sr, f * J * (1 + i * 0.004), a, t, at); };
  const grit = (n: number, lo: number, hi: number, a: number, len: number, at = 0.01) => { for (let i = 0; i < n; i++) { const t = at + len * R(); puff(ch[R() < 0.5 ? 0 : 1], sr, R, { at: t, a: a * R(), lo, hi: hi * (0.7 + 0.6 * R()), rise: 0.0006, t60: 0.009 }); } };
  if (ground === 'sand') { p({ a: 0.6, lo: 150, hi: 900 * J, rise: 0.018, t60: 0.1 }); grit(26, 700, 2600, 0.5, 0.11); }
  else if (ground === 'grass') { p({ a: 0.5, lo: 300, hi: 1500 * J, rise: 0.025, t60: 0.09 }); p({ at: 0.05, a: 0.28, lo: 900, hi: 2800, rise: 0.03, t60: 0.07 }); md(84, 0.25, 0.08); }
  else if (ground === 'stone') { p({ a: 0.5, lo: 400, hi: 2400 * J, rise: 0.001, t60: 0.022 }); md(172, 0.4, 0.06); md(905, 0.16, 0.035); md(1430, 0.08, 0.025); p({ at: 0.075, a: 0.22, lo: 500, hi: 2000, rise: 0.004, t60: 0.03 }); }
  else if (ground === 'wet') { p({ a: 0.6, lo: 250, hi: 1700 * J, rise: 0.012, t60: 0.12 }); for (let i = 0; i < 9; i++) { const f = 420 * Math.pow(4.5, R()); chirp(ch[i & 1], sr, f, f * 1.5, 0.03, 0.4 * R(), 0.05, 0.03 + 0.2 * R(), 0.002); } }
  else if (ground === 'wood') { md(138, 0.7, 0.13); md(261, 0.45, 0.1); md(437, 0.22, 0.07); md(812, 0.09, 0.04); p({ a: 0.3, lo: 200, hi: 1500, rise: 0.001, t60: 0.02 }); }
  else if (ground === 'snow') { p({ a: 0.35, lo: 200, hi: 1100, rise: 0.03, t60: 0.1 }); grit(48, 500, 1900, 0.8, 0.13); }
  else { md(1240, 0.22, 0.09); md(2050, 0.12, 0.06); md(205, 0.4, 0.06); p({ a: 0.4, lo: 500, hi: 2600, rise: 0.0008, t60: 0.02 }); for (let i = 0; i < 5; i++) mode(ch[i & 1], sr, 1500 + 1700 * R(), 0.1 * R(), 0.03, 0.04 + 0.12 * R()); }
  yield; return finish(c, 0.5, 0.05);
}
export function* splash(size: number, seed: number): Job {
  const sr = 24000, R = rng(seed), D = 0.7 + size * 0.9, c = clip(sr, D); for (const b of c.ch) { puff(b, sr, R, { a: 0.55, lo: 160, hi: 1500 + 900 * size, rise: 0.012 + 0.03 * size, t60: 0.16 + 0.35 * size }); puff(b, sr, R, { at: 0.05, a: 0.22, lo: 900, hi: 4200, rise: 0.03, t60: 0.3 + 0.5 * size }); chirp(b, sr, 190 - 60 * size, 90, 0.05, 0.5 * size, 0.2, 0, 0.004); } yield;
  const n = Math.floor(22 + 60 * size); for (let i = 0; i < n; i++) { const f = 320 * Math.pow(5, R()), t = 0.04 + Math.pow(R(), 1.6) * (D - 0.2); chirp(c.ch[i & 1], sr, f, f * (1.2 + 0.5 * R()), 0.03, 0.34 * R() * (1 - t / D), 0.05 + 8 / f, t, 0.002); }
  return finish(c, 0.55, 0.12);
}
/** Wood under load: stick and slip through the plank's own notes. */
export function* creak(seed: number): Job {
  const sr = 24000, R = rng(seed), D = 0.55 + 0.5 * R(), c = clip(sr, D + 0.3), up = R() < 0.5, f0 = 26 + 20 * R(), body = [310, 520, 870, 1320, 1980].map((f) => f * (0.85 + 0.3 * R())); let t = 0.02;
  while (t < D) { const x = t / D, a = Math.sin(Math.PI * x) * (0.5 + 0.5 * R()); for (const [i, f] of body.entries()) for (const b of c.ch) mode(b, sr, f * (1 + (up ? 0.1 : -0.1) * x), a / (1 + i * 0.9), 0.05, t); t += 1 / (f0 * (1 + (up ? 1.4 : 0.9) * (up ? x : 1 - x)) * (0.86 + 0.28 * R())); yield; }
  return finish(c, 0.4, 0.05);
}
export function* thunk(seed: number): Job {
  const sr = 24000, R = rng(seed), c = clip(sr, 0.9); for (const [i, b] of c.ch.entries()) { chirp(b, sr, 118, 82, 0.03, 0.9, 0.24, 0, 0.003); mode(b, sr, 187 + i, 0.42, 0.2); mode(b, sr, 316, 0.26, 0.14); mode(b, sr, 498, 0.12, 0.09); puff(b, sr, R, { a: 0.4, lo: 150, hi: 1000, rise: 0.002, t60: 0.05 }); puff(b, sr, R, { at: 0.05, a: 0.2, lo: 300, hi: 1700, rise: 0.12, t60: 0.35 }); } yield; return finish(c, 0.55, 0.1);
}
export function* ratchet(): Job {
  const sr = 24000, R = rng(63), c = clip(sr, 1.9); let t = 0.02; for (let i = 0; i < 11; i++) { const a = 0.6 + 0.4 * R(); for (const [k, b] of c.ch.entries()) { mode(b, sr, 640 + 40 * R(), a * 0.4, 0.05, t); mode(b, sr, 1190 + k * 6, a * 0.26, 0.04, t); mode(b, sr, 2240, a * 0.1, 0.03, t); mode(b, sr, 176, a * 0.5, 0.09, t); puff(b, sr, R, { at: t, a: a * 0.3, lo: 500, hi: 2500, t60: 0.014 }); } if (i % 3 === 2) yield; t += 0.13 + 0.02 * R() + i * 0.002; }
  for (const b of c.ch) puff(b, sr, R, { a: 0.16, lo: 70, hi: 330, rise: 0.5, t60: 1.4 }); yield; return finish(c, 0.45, 0.2);
}
/** Ice taking weight: the high part of the crack outruns the low part, so it arrives as a falling chirp. */
export function* ice(seed: number): Job {
  const sr = 32000, R = rng(seed), c = clip(sr, 1.7), n = 3 + Math.floor(R() * 4); let t = 0.01;
  for (let i = 0; i < n; i++) { const a = i ? 0.25 + 0.5 * R() : 1, hi = 1700 + 1500 * R(), lo = 240 + 330 * R(), p = R(); chirp(c.ch[0], sr, hi, lo, 0.018 + 0.03 * R(), a * (1 - p * 0.6), 0.32 + 0.4 * R(), t, 0.0007); chirp(c.ch[1], sr, hi * 0.985, lo * 1.004, 0.02 + 0.03 * R(), a * (0.4 + p * 0.6), 0.32 + 0.4 * R(), t + 0.0006, 0.0007); puff(c.ch[i & 1], sr, R, { at: t, a: a * 0.3, lo: 900, hi: 4200, rise: 0.0004, t60: 0.012 }); for (let k = 0; k < 7; k++) puff(c.ch[k & 1], sr, R, { at: t + 0.01 + 0.13 * R(), a: a * 0.2 * R(), lo: 1200, hi: 4500, rise: 0.0004, t60: 0.006 }); t += 0.05 + 0.26 * R(); yield; }
  return finish(c, 0.45, 0.2);
}
/** Water on a flame. */
export function* hiss(): Job {
  const sr = 24000, R = rng(1701), c = clip(sr, 1.9); for (const b of c.ch) { let l = 0, l2 = 0, h = 0, g = 1; for (let i = 0; i < b.length; i++) { const t = i / sr, fc = 5200 * Math.exp(-t * 1.5) + 900, k = 1 - Math.exp(-TAU * fc / sr); if ((i & 255) === 0) g = 0.55 + 0.45 * R(); const w = R() * 2 - 1; l += (w - l) * k; l2 += (l - l2) * k; h += (l2 - h) * 0.16; b[i] = (l2 - h) * g * Math.min(1, t / 0.008) * (Math.exp(-t * 2.7) + 0.5 * Math.exp(-t * 14)); if ((i & 8191) === 8191) yield; } yield; }
  for (let i = 0; i < 16; i++) { const f = 260 + 700 * R(); chirp(c.ch[i & 1], sr, f, f * 1.6, 0.03, 0.18 * R(), 0.08, 0.03 + 0.5 * R(), 0.002); } return finish(c, 0.45, 0.2);
}
/** The sea closing over a lamp: a gulp, a short hiss that goes dark under it, and what air there was coming up. */
export function* quench(): Job {
  const sr = 24000, R = rng(613), c = clip(sr, 1.7); for (const b of c.ch) { chirp(b, sr, 330, 88, 0.05, 0.85, 0.34, 0.012, 0.006); puff(b, sr, R, { a: 0.5, lo: 120, hi: 900, rise: 0.02, t60: 0.22 }); let l = 0, l2 = 0, h = 0; for (let i = 0; i < b.length; i++) { const t = i / sr, k = 1 - Math.exp(-TAU * (4600 * Math.exp(-t * 6) + 380) / sr); l += (R() * 2 - 1 - l) * k; l2 += (l - l2) * k; h += (l2 - h) * 0.1; b[i] += (l2 - h) * 1.5 * Math.min(1, t / 0.01) * Math.exp(-t * 6.5); } yield; }
  for (let i = 0; i < 15; i++) { const f = 210 + 420 * R(), t = 0.16 + 1.1 * Math.pow(R(), 1.3); chirp(c.ch[i & 1], sr, f, f * 1.7, 0.04, 0.34 * (1 - t / 1.5), 0.1, t, 0.003); chirp(c.ch[1 - (i & 1)], sr, f, f * 1.68, 0.04, 0.16 * (1 - t / 1.5), 0.1, t + 0.0006, 0.003); } yield; return finish(c, 0.5, 0.2);
}
/** One drop into a lot of water: there was nothing there. */
export function* drop(): Job { const sr = 24000, R = rng(17), c = clip(sr, 0.22); for (const b of c.ch) { chirp(b, sr, 610, 395, 0.018, 1, 0.1, 0, 0.003); chirp(b, sr, 470, 700, 0.02, 0.22, 0.05, 0.055, 0.002); puff(b, sr, R, { a: 0.12, lo: 200, hi: 1100, t60: 0.02 }); } yield; return finish(c, 0.4, 0.05); }
/** Knuckles on an empty boat that is standing on sand. */
export function* hull(): Job { const sr = 24000, R = rng(211), c = clip(sr, 0.7); for (const [i, b] of c.ch.entries()) { for (const [f, a, t] of [[148, 0.8, 0.34], [233, 0.7, 0.26], [371, 0.4, 0.16], [588, 0.2, 0.09], [902, 0.08, 0.05]]) mode(b, sr, f * (1 + i * 0.006), a, t); puff(b, sr, R, { a: 0.35, lo: 250, hi: 1500, rise: 0.001, t60: 0.022 }); puff(b, sr, R, { at: 0.09, a: 0.05, lo: 700, hi: 2600, rise: 0.08, t60: 0.2 }); } yield; return finish(c, 0.5, 0.08); }
/** Somebody sitting down: skirts, then weight, then the last of the breath. */
export function* settle(): Job { const sr = 24000, R = rng(809), c = clip(sr, 1.3); for (const [i, b] of c.ch.entries()) { puff(b, sr, R, { a: 0.42, lo: 500, hi: 2300, rise: 0.13, t60: 0.16, curve: 1.6 }); puff(b, sr, R, { at: 0.17, a: 0.28, lo: 260, hi: 1100, rise: 0.05, t60: 0.12 }); chirp(b, sr, 112, 78, 0.03, 0.55, 0.15, 0.27, 0.006); puff(b, sr, R, { at: 0.27, a: 0.34, lo: 90, hi: 520, rise: 0.008, t60: 0.1 }); puff(b, sr, R, { at: 0.55 + i * 0.004, a: 0.1, lo: 420, hi: 1500, rise: 0.16, t60: 0.38, curve: 1.4 }); yield; } return finish(c, 0.45, 0.1); }
/** Taking light: a soft push of air. */
export function* flare(): Job { const sr = 24000, R = rng(909), c = clip(sr, 1); for (const b of c.ch) { puff(b, sr, R, { a: 0.8, lo: 70, hi: 520, rise: 0.09, t60: 0.42, curve: 2 }); puff(b, sr, R, { at: 0.02, a: 0.16, lo: 900, hi: 2800, rise: 0.05, t60: 0.2 }); yield; for (let i = 0; i < 7; i++) puff(b, sr, R, { at: 0.12 + 0.6 * R(), a: 0.3 * R(), lo: 700, hi: 2600, rise: 0.0005, t60: 0.008 }); } yield; return finish(c, 0.5, 0.2); }
export function* fire(secs = 6): Job {
  const sr = 24000, R = rng(555), c = clip(sr, secs + 0.5); for (const b of c.ch) { puff(b, sr, R, { a: 0.09, lo: 60, hi: 380, rise: 0.01, t60: 900 }); yield; } let t = 0, q = 0;
  while (t < secs + 0.4) { const k = R() < 0.14 ? 5 : 1; for (let i = 0; i < k; i++) { const a = 0.12 + 0.9 * Math.pow(R(), 4), f = 600 * Math.pow(4, R()), at = t + i * 0.018 * R(); puff(c.ch[R() < 0.5 ? 0 : 1], sr, R, { at, a, lo: f * 0.4, hi: f * 1.5, rise: 0.0004, t60: 0.006 + 0.016 * R() }); } t += 0.02 + 0.24 * R() * R(); if ((++q & 15) === 0) yield; } return finish(loop(c, 0.5), 0.5, 0);
}
/** Paper: `kind` 0 a corner lifted, 1 a page turned, 2 a sheet unfolded. Also what a flower does when it opens, slowly. */
export function* paper(kind: number): Job {
  const sr = 24000, R = rng(kind * 71 + 9), D = [0.12, 0.5, 0.75, 1.6][kind], c = clip(sr, D + 0.15), n = [14, 90, 150, 210][kind];
  for (const b of c.ch) puff(b, sr, R, { a: [0.2, 0.34, 0.26, 0.1][kind], lo: 600, hi: 2600, rise: D * 0.45, t60: D * 0.6, curve: 1.5 });
  for (let i = 0; i < n; i++) { const x = R(), env = Math.sin(Math.PI * Math.pow(x, 0.8)); puff(c.ch[R() < 0.5 ? 0 : 1], sr, R, { at: x * D, a: 0.6 * env * R() * R(), lo: 700, hi: 1500 + 2600 * R(), rise: 0.0008, t60: 0.007 }); } yield; return finish(c, 0.4, 0.05);
}
export function* knock(f: number, wood = 1): Job { const sr = 24000, R = rng(Math.floor(f)), c = clip(sr, 0.25); for (const b of c.ch) { mode(b, sr, f, 1, 0.07 * wood); mode(b, sr, f * 2.41, 0.34, 0.035 * wood); mode(b, sr, f * 4.1, 0.1, 0.02); puff(b, sr, R, { a: 0.2, lo: 300, hi: 1900, t60: 0.008 }); } yield; return finish(c, 0.45, 0.03); }

// ================================================================= creatures
/** The whale. A voice with a very large room for a throat: slow glides, a formant that opens and closes, breath left in it. `path` = [seconds, semitones from the key's low D]… */
export function* whaleSong(path: [number, number][], seed: number): Job {
  const sr = 16000, R = rng(seed), D = path[path.length - 1][0], c = clip(sr, D + 0.3), f0 = hz(50), H = 11, n = Math.floor(D * sr), pitch = new Float32Array(Math.ceil(n / 64) + 2), env = new Float32Array(pitch.length), op = new Float32Array(pitch.length); let j1 = 0;
  for (let i = 0; i < pitch.length; i++) {
    const t = i * 64 / sr; let k = 0; while (k < path.length - 2 && t > path[k + 1][0]) k++; const [ta, pa] = path[k], [tb, pb] = path[k + 1], x = Math.min(1, Math.max(0, (t - ta) / (tb - ta))), s = x * x * x * (x * (x * 6 - 15) + 10); j1 += (R() - 0.5 - j1 * 0.4) * 0.12;
    pitch[i] = f0 * Math.pow(2, (pa + (pb - pa) * s + j1 * 0.35 + 0.16 * Math.sin(t * 27) * Math.min(1, t)) / 12); const u = t / D; env[i] = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.7) * (0.82 + 0.18 * Math.sin(t * 2.1 + seed)); op[i] = 330 + 520 * (0.5 - 0.5 * Math.cos(t * 1.35 + seed)) * Math.sin(Math.PI * u);
  }
  for (let h = 1; h <= H; h++) { let pl = R() * 6, pr = pl + 0.4; const b0 = c.ch[0], b1 = c.ch[1]; for (let i = 0; i < n; i++) { const q = i / 64, k = q | 0, x = q - k, f = (pitch[k] + (pitch[k + 1] - pitch[k]) * x) * h, F = op[k] + (op[k + 1] - op[k]) * x, d = (f - F) / (F * 0.42), a = (env[k] + (env[k + 1] - env[k]) * x) * (h === 1 ? 0.75 : 0) + env[k] * Math.exp(-d * d) * 0.6 / Math.sqrt(h); pl += TAU * f / sr; pr += TAU * f * 1.0011 / sr; b0[i] += Math.sin(pl) * a; b1[i] += Math.sin(pr) * a; if ((i & 16383) === 16383) yield; } yield; }
  return finish(c, 0.55, 0.3);
}
export function* blow(): Job { const sr = 24000, R = rng(2020), c = clip(sr, 3); for (const b of c.ch) { puff(b, sr, R, { a: 0.8, lo: 220, hi: 1500, rise: 0.06, t60: 0.95 }); puff(b, sr, R, { a: 0.3, lo: 1400, hi: 4200, rise: 0.05, t60: 0.7 }); yield; mode(b, sr, 148, 0.16, 0.5); puff(b, sr, R, { at: 1.35, a: 0.24, lo: 300, hi: 1100, rise: 0.45, t60: 0.35, curve: 1.5 }); } yield; for (let i = 0; i < 40; i++) { const f = 700 + 2200 * R(); chirp(c.ch[i & 1], sr, f, f * 1.2, 0.02, 0.06 * R(), 0.03, 0.7 + 1.6 * R(), 0.001); } return finish(c, 0.5, 0.3); }
export function* gull(seed: number): Job {
  const sr = 24000, R = rng(seed), n = 2 + Math.floor(R() * 3), c = clip(sr, 0.35 + n * 0.42); let t0 = 0.02; const base = 860 + 160 * R();
  for (let k = 0; k < n; k++) { const L = (k ? 0.26 : 0.42) * (0.9 + 0.2 * R()), a = Math.pow(0.8, k), N = Math.floor(L * sr), i0 = Math.floor(t0 * sr); for (let h = 1; h <= 4; h++) { let ph = 0; for (let i = 0; i < N && i0 + i < c.ch[0].length; i++) { const x = i / N, f = base * (0.8 + 0.62 * Math.sin(Math.PI * Math.pow(x, 0.6)) - 0.2 * x) * h; ph += TAU * f / sr; const e = Math.sin(Math.PI * Math.pow(x, 0.7)) * a * [0.9, 0.5, 0.2, 0.07][h - 1] * (1 + 0.25 * Math.sin(i * 0.02)); const y = Math.sin(ph) * e; c.ch[0][i0 + i] += y; c.ch[1][i0 + i] += y; } yield; } t0 += L + 0.09 + 0.05 * R(); yield; }
  return finish(c, 0.4, 0.05);
}
export function* cricket(f: number): Job { const sr = 24000, c = clip(sr, 0.22); for (let k = 0; k < 3; k++) { const i0 = Math.floor((0.005 + k * 0.048) * sr), n = Math.floor(0.03 * sr); let p = 0; for (let i = 0; i < n; i++) { const x = i / n; p += TAU * f * (1 - 0.03 * x) / sr; const y = Math.sin(p) * Math.sin(Math.PI * x) * (0.6 + 0.2 * k); c.ch[0][i0 + i] += y; c.ch[1][i0 + i] += y; } } yield; return finish(c, 0.35, 0.02); }
/** A whole hillside of cicadas: rattles at slightly different speeds, rising and giving up. */
export function* cicadas(secs = 10): Job {
  const sr = 24000, R = rng(1212), c = clip(sr, secs + 1); for (let k = 0; k < 7; k++) { const f = 2900 + 1100 * R(), rate = 88 + 60 * R(), ph = R() * 6, sw = TAU * (1 + Math.floor(R() * 3)) / secs, p = R(), a = 0.4 + 0.6 * R(); let y1 = 0, y2 = 0, q = 0; const w = TAU * f / sr, r = 0.972, c1 = 2 * r * Math.cos(w), c2 = -r * r; const gl = Math.cos(p * 1.57), gr = Math.sin(p * 1.57), [b0, b1] = c.ch; let e = 0; for (let i = 0; i < b0.length; i++) { if ((i & 127) === 0) { e = a * Math.pow(0.5 + 0.5 * Math.sin((i / sr) * sw + ph), 1.6); if ((i & 16383) === 0) yield; } q += rate / sr; if (q >= 1) q -= 1; const pulse = q < 0.45 ? 1 : 0.06, x = (R() * 2 - 1) * pulse, y = x + c1 * y1 + c2 * y2; y2 = y1; y1 = y; b0[i] += y * e * gl; b1[i] += y * e * gr; } }
  return finish(loop(c, 1), 0.4, 0);
}
/** Somebody small in a hedge at five in the morning. Four tunes. */
export function* songbird(seed: number): Job {
  const sr = 24000, R = rng(seed), c = clip(sr, 1.9); let t = 0.02; const n = 4 + Math.floor(R() * 5), b = 1900 + 500 * R(); for (let k = 0; k < n && t < 1.6; k++) { const L = 0.07 + 0.16 * R(), f0 = b * Math.pow(2, Math.floor(R() * 6) * 2 / 12), f1 = f0 * (0.84 + 0.36 * R()), tr = R() < 0.3 ? 28 : 0, N = Math.floor(L * sr), i0 = Math.floor(t * sr); let p = 0; for (let i = 0; i < N; i++) { const x = i / N; p += TAU * (f0 + (f1 - f0) * x * x) * (1 + (tr ? 0.05 * Math.sin(TAU * tr * i / sr) : 0)) / sr; const y = (Math.sin(p) + 0.12 * Math.sin(2 * p)) * Math.pow(Math.sin(Math.PI * x), 0.8) * (0.5 + 0.5 * R() * 0.2 + 0.3); c.ch[0][i0 + i] += y; c.ch[1][i0 + i] += y; } t += L + 0.03 + 0.12 * R(); yield; } return finish(c, 0.35, 0.05);
}
