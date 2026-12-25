// Ebba at eight ages, and Flora at five: proportions, colours, and every rigid part they are put together from. A life has to be seen at forty pixels, so it is told by the outline before anything else:
// how many heads tall she is (not three as a child, five as a woman), how much of her is leg, how broad she is and how far she bends; then by the colour round her head; the coat stays red.
// Heads are modelled about the top of the neck, bodices and skirts about the waist, limbs along +Y from joint to joint.
import { DEG, TAU, V3, clamp, lerp, sat, smooth } from '../../core/math.ts';
import { Mesh, drawnAt } from '../kit.ts';
import { Paint, RGB, flat, hx, mixc, ring, rope, shade, sheet, turned } from './cast-kit.ts';

/** How somebody moves: her ways change less often than her looks. */
export type Who = 'child' | 'youth' | 'woman' | 'elder' | 'old' | 'flora';
/** Whose parts she is put together from. */
export type Cut = 'child' | 'youth' | 'woman' | 'forty' | 'fifty' | 'elder' | 'seventy' | 'old' | 'small' | 'girl' | 'flora' | 'flora40' | 'flora51';
export interface Build {
  /** waist height, waist→neck, neck, head radius */ hip: number; T: number; neck: number; r: number;
  /** half shoulder width & its height within the bodice */ sho: number; shoY: number; aU: number; aF: number; hand: number;
  /** half distance between the feet */ foot: number; thigh: number; shin: number; ankle: number;
  /** skirt: length, waist radii, hem radii */ len: number; w0: [number, number]; w1: [number, number];
  /** standing curve of the back, and the head's answer to it */ lean: number; nod: number;
  /** rhythm */ mult: number; duty: number; bob: number; pole: number; hair: string; seatDrop: number;
}
const B = (hip: number, T: number, r: number, o: Partial<Build>): Build => { const a = o.ankle ?? 0.036, L = hip - 0.012 - a; return { hip, T, neck: 0.012, r, sho: 0.062, shoY: 0.86, aU: 0.088, aF: 0.092, hand: 0.0185, foot: 0.036, ankle: a, thigh: L * 0.5, shin: L * 0.52, len: 0.18, w0: [0.062, 0.052], w1: [0.12, 0.115], lean: 0.02, nod: 0, mult: 1, duty: 0.29, bob: 0.014, pole: 0.3, hair: '#262033', seatDrop: 0, ...o }; };
export const BUILD: Record<Cut, Build> = {
  child: B(0.148, 0.12, 0.08, { sho: 0.056, aU: 0.066, aF: 0.092, foot: 0.032, ankle: 0.03, len: 0.135, w0: [0.074, 0.068], w1: [0.132, 0.13], duty: 0.2, bob: 0.02, pole: 0.27, hand: 0.015 }),
  youth: B(0.296, 0.146, 0.064, { sho: 0.053, aU: 0.093, aF: 0.097, len: 0.068, w0: [0.052, 0.044], w1: [0.08, 0.07], bob: 0.02, foot: 0.032, neck: 0.017 }),
  woman: B(0.322, 0.18, 0.06, { sho: 0.065, aU: 0.1, aF: 0.1, len: 0.226, w0: [0.055, 0.047], w1: [0.122, 0.118], neck: 0.018, pole: 0.32 }),
  forty: B(0.318, 0.182, 0.061, { sho: 0.069, aU: 0.1, aF: 0.1, len: 0.25, w0: [0.066, 0.058], w1: [0.138, 0.132], neck: 0.016, pole: 0.32 }),
  fifty: B(0.302, 0.182, 0.063, { sho: 0.075, aU: 0.097, aF: 0.098, len: 0.214, w0: [0.085, 0.076], w1: [0.146, 0.136], lean: -0.015, foot: 0.044, neck: 0.013, bob: 0.012, pole: 0.31 }),
  elder: B(0.284, 0.176, 0.062, { sho: 0.069, shoY: 0.78, aU: 0.095, aF: 0.096, len: 0.206, w0: [0.08, 0.072], w1: [0.138, 0.13], lean: 0.15, nod: -0.1, hair: '#8f8c97', bob: 0.011 }),
  seventy: B(0.25, 0.164, 0.062, { sho: 0.061, shoY: 0.75, aU: 0.09, aF: 0.092, len: 0.19, w0: [0.074, 0.068], w1: [0.126, 0.122], lean: 0.34, nod: -0.24, hair: '#e2dfde', duty: 0.36, bob: 0.009, pole: 0.27 }),
  old: B(0.216, 0.15, 0.062, { sho: 0.053, shoY: 0.75, aU: 0.084, aF: 0.086, len: 0.172, w0: [0.064, 0.06], w1: [0.112, 0.112], lean: 0.52, nod: -0.34, hair: '#efebe3', mult: 2, duty: 0.52, bob: 0.006, pole: 0.25, foot: 0.032 }),
  small: B(0.118, 0.104, 0.075, { sho: 0.05, aU: 0.056, aF: 0.08, foot: 0.028, ankle: 0.028, len: 0.105, w0: [0.068, 0.062], w1: [0.118, 0.116], duty: 0.2, bob: 0.022, pole: 0.24, hand: 0.015 }),
  girl: B(0.218, 0.132, 0.07, { sho: 0.052, aU: 0.076, aF: 0.092, len: 0.128, w0: [0.06, 0.054], w1: [0.116, 0.112], duty: 0.24, bob: 0.02, pole: 0.28, hand: 0.015, foot: 0.032 }),
  flora: B(0.334, 0.176, 0.059, { sho: 0.062, aU: 0.1, aF: 0.1, len: 0.12, w0: [0.056, 0.049], w1: [0.11, 0.102], neck: 0.018, hair: '#5b3128', bob: 0.017, pole: 0.32 }),
  flora40: B(0.324, 0.182, 0.06, { sho: 0.071, aU: 0.1, aF: 0.1, len: 0.236, w0: [0.07, 0.062], w1: [0.132, 0.122], neck: 0.016, hair: '#5b3128', pole: 0.32 }),
  flora51: B(0.306, 0.182, 0.062, { sho: 0.073, aU: 0.097, aF: 0.098, len: 0.2, w0: [0.08, 0.072], w1: [0.136, 0.126], neck: 0.014, hair: '#7d5d55', bob: 0.013, pole: 0.31 }),
};
/** …and how she moves. */
export const WAYS: Record<Cut, Who> = { child: 'child', youth: 'youth', woman: 'woman', forty: 'woman', fifty: 'elder', elder: 'elder', seventy: 'old', old: 'old', small: 'child', girl: 'child', flora: 'flora', flora40: 'flora', flora51: 'flora' };
const FLORA = (w: Cut) => WAYS[w] === 'flora' || w === 'small' || w === 'girl';
export const INK = {
  coat: hx('#dc4129'), coatHi: hx('#ea5c38'), coatLo: hx('#a52c26'), lining: hx('#571c2c'), cream: hx('#f4e6ca'), creamLo: hx('#cfb48c'), skin: hx('#f5d6b6'), blush: hx('#e8896c'), indigo: hx('#34477c'), indigoHi: hx('#5570ab'), boot: hx('#43303a'), sole: hx('#231a24'),
  shawl: hx('#5878bd'), shawlLo: hx('#3a5190'), shawlOld: hx('#a6b8dc'), rope: hx('#d9b87e'), mustard: hx('#e8a92a'), mustardHi: hx('#f3c04a'), mustardLo: hx('#b4761f'), umber: hx('#5a3a32'), teal: hx('#2c5160'), tealHi: hx('#41707c'),
};
const I = INK, wrapA = (p: V3) => Math.atan2(p[0], p[2]);

// ---------------------------------------------------------------- heads
/** The face as a surface: y −1 (chin) … 1 (crown), a = 0 at the nose. */
export const facePt = (r: number, y: number, a: number, k = 1): V3 => {
  const f = Math.cos(a), low = y < 0 ? 1 - 0.13 * y * y : 1, q = Math.pow(Math.max(0, 1 - y * y), 0.47) * low * (1 + (f > 0 ? 0.045 * Math.exp(-(((y + 0.36) / 0.3) ** 2)) * f : 0));
  return [Math.sin(a) * q * r * k, (y * 1.03 * (k > 1 ? 1 + (k - 1) * 0.6 : 1) + 0.9) * r, f * q * r * 0.95 * k + 0.05 * r];
};
function head(b: Build, skin: RGB, brow: RGB) {
  const m = new Mesh(), r = b.r, J = 15, n = 28;
  turned(m, [[0, -r * 0.37], [r * 0.24, -r * 0.29], [r * 0.36, -r * 0.13], [r * 0.38, 0.0], [r * 0.42, r * 0.3]], 12, flat(shade(skin, 0.86)), { hi: null }); // (round below: it turns in the neck, which is the body's, and does not come out of her collar when she throws it back)
  sheet(m, Array.from({ length: J }, (_, j) => { const y = -Math.cos((j / (J - 1)) * Math.PI); return Array.from({ length: n }, (_, i) => facePt(r, y, (i / n) * TAU)); }), (_u, _v, p) => {
    const a = Math.abs(wrapA([p[0], 0, p[2] - 0.05 * r])), y = p[1] / r - 0.9, c = 1 - smooth(0.14, 0.4, Math.hypot((a - 0.74) * 0.9, (y + 0.36) * 1.05)); return mixc(skin, I.blush, c * 0.8);
  }, { crisp: false });
  m.ball([r * 0.11, r * 0.1, r * 0.12], { at: [facePt(r, -0.24, 0)[0], facePt(r, -0.24, 0)[1], facePt(r, -0.24, 0)[2]], color: mixc(skin, I.blush, 0.34), smooth: true, seg: 7 });
  for (const s of [-1, 1]) { m.ball([r * 0.1, r * 0.17, r * 0.13], { at: [s * r * 0.98, r * 0.72, 0], color: mixc(skin, I.blush, 0.3), smooth: true, seg: 7 }); const P = [0.2, 0.36, 0.52].map((a, i) => facePt(r, 0.22 + [0.02, 0.07, 0.02][i], s * a, 1.012)); rope(m, P, (t) => r * (0.022 + 0.018 * Math.sin(t * Math.PI)), 5, flat(brow)); }
  return m;
}
/** Hair or cloth over the skull. Rows [y, radius, opening°, z-shift] in head radii, from the bottom up; the opening frames the face. */
function shell(m: Mesh, r: number, rows: [number, number, number, number?][], paint: Paint, n = 34, tuck = 0.84, f?: (a: number, y: number) => number) {
  return sheet(m, rows.map(([y, k, open, dz = 0]) => { const a0 = open * DEG, pt = (a: number, q: number): V3 => { const w = f ? f(a, y) : 1; return [Math.sin(a) * k * q * w * r, (y + 0.9) * r, (Math.cos(a) * k * q * w * 0.97 + 0.03 + dz) * r]; }; const row: V3[] = [pt(a0 + (open ? 0.03 : 0), open ? tuck : 1)]; for (let i = 0; i <= n; i++) row.push(pt(a0 + (TAU - 2 * a0) * (i / n), 1)); row.push(pt(TAU - a0 - (open ? 0.03 : 0), open ? tuck : 1)); return row; }), paint, { closed: false });
}
/** Block-printed hair: a dark mass, a toothed band of moonlight across it, a few cut strands. Needs rows at y0−.06, y0, y1, y1+.06. */
const strands = (c: RGB, hi: RGB, r: number, n: number, y0 = 0.42, y1 = 0.62, every = 7, dark = 0.7): Paint => (u, _v, p) => { const a = wrapA(p), y = p[1] / r - 0.9, i = Math.floor(u * (n + 2)), lit = Math.cos(a - 0.6) > -0.5; return lit && y > y0 && y < y1 ? hi : lit && y > y0 - 0.06 && y < y1 + 0.06 && i % 3 !== 0 ? hi : i % every === 3 ? shade(c, dark) : c; };
/** Rows for a shell, with extra ones where the band of light needs its edges. */
type Row = [number, number, number, number?];
const banded = (rows: Row[], y0: number, y1: number): Row[] => { const out = rows.slice(); for (const y of [y0 - 0.06, y0, y1, y1 + 0.06]) { const j = out.findIndex((q) => q[0] > y); if (j <= 0 || Math.abs(out[j - 1][0] - y) < 0.004) continue; const a = out[j - 1], b = out[j], t = (y - a[0]) / (b[0] - a[0]); out.splice(j, 0, [y, lerp(a[1], b[1], t) + 0.012 * Math.sin(t * Math.PI), lerp(a[2], b[2], t), lerp(a[3] ?? 0, b[3] ?? 0, t)]); } return out; };
/** Hair that has seen some years, parted in the middle and put up: under a bun, on whichever part of the head she wears it. */
const greying = (r: number, c: RGB, h: RGB, dark: number, bun: { at: V3; k: number }, thin = 1) => { const m = new Mesh();
  shell(m, r, banded([[-0.46, 0.96 * thin, 84, -0.06], [-0.24, 1.06 * thin, 75], [0, 1.1 * thin, 64], [0.25, 1.1 * thin, 50], [0.42, 1.06, 36], [0.55, 1.0, 20], [0.64, 0.95, 0], [0.8, 0.78, 0], [0.95, 0.54, 0], [1.04, 0.27, 0], [1.07, 0, 0]], 0.68, 0.82), strands(c, h, r, 60, 0.68, 0.82, 6, dark), 60);
  turned(m, [[0.0001, -0.36], [0.3, -0.2], [0.38, 0.02], [0.3, 0.24], [0.0001, 0.36]].map(([q, y]) => [q * r * bun.k, y * r * bun.k] as [number, number]), 12, (_u, v) => (v > 0.4 && v < 0.62 ? h : c), { at: [bun.at[0] * r, bun.at[1] * r, bun.at[2] * r] }); return m; };
const HAT: [number, number, number][] = [[0.44, 1.02, 0.1], [0.36, 1.62, 0.5], [0.24, 2.08, 1], [0.28, 2.12, 1], [0.46, 1.62, 0.5], [0.6, 1.2, 0.1], [0.62, 1.14, 0], [0.84, 1.09, 0], [0.86, 1.09, 0], [1.12, 1.0, 0], [1.3, 0.72, 0.1], [1.36, 0.36, 0.1], [1.3, 0, 0]];
/** Flora's broad hat, which has been sat on. */
const brimmed = (m: Mesh, r: number) => { const br = (a: number, k: number) => 1 + k * (0.045 * Math.cos(a * 2 + 0.6) + 0.02 * Math.sin(a * 3)); return sheet(m, HAT.map(([y, k, w]) => ring((y + 0.9) * r, k * r, k * r, 36, 0, 0, (a) => br(a, w)).map((p) => [p[0], p[1] + w * r * 0.1 * Math.cos(wrapA(p) * 2), p[2]] as V3)), (_u, v) => { const j = Math.floor(v * (HAT.length - 1)); return j < 2 ? shade(I.teal, 0.6) : j === 2 ? I.tealHi : j === 6 ? I.cream : j > 9 ? I.tealHi : I.teal; }); };
const underHat = (r: number, c: RGB, h: RGB) => shell(new Mesh(), r, [[-0.6, 0.98, 74, -0.08], [-0.35, 1.08, 66], [0, 1.12, 57], [0.25, 1.12, 48], [0.45, 1.06, 34], [0.6, 0.98, 0], [0.75, 0.8, 0]], strands(c, h, r, 48, 2, 3), 48);
/** A knitted cap with its edge turned up. */
const cap = (m: Mesh, r: number, c: RGB, edge: RGB) => shell(m, r, [[0.3, 1.1, 0], [0.32, 1.23, 0], [0.42, 1.27, 0], [0.54, 1.22, 0], [0.56, 1.13, 0], [0.76, 1.02, 0], [0.96, 0.76, 0], [1.1, 0.4, 0], [1.14, 0, 0]], (u, v) => (v < 0.45 ? (Math.floor(u * 40) % 2 ? edge : shade(edge, 0.9)) : Math.floor(u * 40) % 5 === 2 ? shade(c, 0.8) : c), 40);
const FB = hx('#5b3128'), FL = hx('#8b513b');
/** Two plaits, tied in red. */
const plaits = (m: Mesh, r: number, k: number, pt: (t: number, s: number) => V3) => { for (const s of [-1, 1]) rope(m, Array.from({ length: 13 }, (_, i) => pt(i / 12, s)), (t) => r * k * (t < 0.7 ? 0.17 + 0.05 * Math.sin(t * 4.5) : t < 0.79 ? 0.12 : 0.2 * Math.sin((1.02 - t) * 6)), 7, (u, v) => (v > 0.66 && v < 0.8 ? I.coat : Math.sin(u * TAU * 2 + v * 26) > 0.35 ? FL : FB)); return m; };
const HAIR: Record<Cut, (r: number) => Mesh> = {
  child: (r) => { const m = new Mesh(), c = hx('#282136'), h = hx('#4d4a72');
    shell(m, r, banded([[-0.92, 1.1, 60], [-0.8, 1.25, 58], [-0.55, 1.24, 55], [-0.2, 1.2, 52], [0.1, 1.17, 50], [0.33, 1.125, 45], [0.35, 1.115, 0] /* (no lower: she is looked at from above, and has to have eyes) */, [0.47, 1.07, 0], [0.62, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.56, 0], [1.05, 0.28, 0], [1.08, 0, 0]], 0.52, 0.66), strands(c, h, r, 64, 0.52, 0.66), 64, 0.84, (a, y) => 1 + 0.025 * Math.sin(a * 7) * sat(0.4 - y));
    for (const [x, z, s] of [[0.1, -0.2, 1], [-0.12, -0.28, 0.7]]) rope(m, [[x * r, 1.9 * r, z * r], [x * r * 1.6, 2.12 * r, (z - 0.05) * r], [x * r * 3, 2.22 * r, (z - 0.24 * s) * r]], (t) => r * 0.07 * (1 - t * 0.85), 5, flat(c)); return m; },
  youth: (r) => { const m = new Mesh(), c = hx('#282136'), h = hx('#4d4a72');
    shell(m, r, banded([[-0.62, 0.98, 74, -0.08], [-0.35, 1.08, 68], [0, 1.12, 58], [0.25, 1.12, 47], [0.42, 1.08, 34], [0.55, 1.02, 17], [0.62, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.56, 0], [1.05, 0.28, 0], [1.08, 0, 0]], 0.66, 0.8), strands(c, h, r, 60, 0.66, 0.8), 60);
    for (const s of [-1, 1]) rope(m, [[s * 0.78 * r, 1.42 * r, 0.76 * r], [s * 1.02 * r, 0.95 * r, 0.52 * r], [s * 0.98 * r, 0.4 * r, 0.42 * r]], (t) => r * 0.11 * (1 - t * 0.7), 5, flat(c));
    turned(m, [[0.0001, 1.22 * r], [r * 0.2, 1.25 * r], [r * 0.2, 1.42 * r], [0.0001, 1.45 * r]], 8, flat(I.cream), { at: [0, 0, -1.08 * r] }); return m; },
  woman: (r) => { const m = new Mesh(), c = hx('#282136'), cl = hx('#3c5796'), clHi = hx('#5d7cbb');
    shell(m, r, [[-0.3, 1.03, 62], [0, 1.07, 56], [0.25, 1.07, 46], [0.42, 1.03, 30], [0.52, 0.99, 10], [0.6, 0.93, 0], [0.8, 0.7, 0]], flat(c), 24, 0.9);
    // kerchief, knotted at the nape: indigo with white spots
    const K: Row[] = [[-0.86, 0.72, 118, -0.3], [-0.62, 1.0, 100, -0.14], [-0.3, 1.13, 80, -0.03], [0, 1.18, 67], [0.12, 1.19, 63], [0.24, 1.18, 58], [0.36, 1.155, 52], [0.48, 1.11, 43], [0.6, 1.05, 30], [0.68, 1.0, 14], [0.72, 0.97, 0], [0.86, 0.78, 0], [0.97, 0.55, 0], [1.05, 0.28, 0], [1.08, 0, 0]];
    shell(m, r, K, (u, _v, p) => ((u < 0.05 || u > 0.95) && p[1] / r < 1.6 ? I.cream : p[1] / r > 1.62 && p[0] > -0.4 * r ? clHi : cl), 46, 0.88);
    const kr = (y: number): [number, number, number] => { let j = 0; while (j < K.length - 2 && K[j + 1][0] < y) j++; const t = (y - K[j][0]) / (K[j + 1][0] - K[j][0]); return [lerp(K[j][1], K[j + 1][1], t), lerp(K[j][3] ?? 0, K[j + 1][3] ?? 0, t), lerp(K[j][2], K[j + 1][2], t)]; };
    for (const [y, nn, o] of [[-0.42, 5, 0], [-0.12, 7, 0.5], [0.2, 8, 0], [0.5, 8, 0.5], [0.8, 6, 0], [0.99, 3, 0.5]]) for (let i = 0; i < nn; i++) { const [k, dz, op] = kr(y), a = ((i + o) / nn) * TAU; if (Math.abs(((a + Math.PI) % TAU) - Math.PI) / DEG < op + 13) continue; m.ball([r * 0.078, r * 0.078, r * 0.012], { at: [Math.sin(a) * k * r * 0.995, (y + 0.9) * r, (Math.cos(a) * k * 0.97 + 0.03 + dz) * r * 0.995], rot: [0, a, 0], color: '#e9eefa', smooth: true, seg: 7 }); }
    m.ball([r * 0.2, r * 0.17, r * 0.16], { at: [0, 0.22 * r, -1.08 * r], color: clHi, smooth: true }); return m; },
  forty: (r) => { const m = new Mesh(), c = hx('#2c2638'), h = hx('#9a98a6'); // (the first grey, over one temple)
    shell(m, r, [[-0.5, 0.98, 74, -0.07], [-0.25, 1.06, 66], [0, 1.08, 58], [0.25, 1.08, 48], [0.42, 1.04, 32], [0.55, 0.98, 0], [0.75, 0.8, 0]], (u, _v, p) => (u > 0.86 && u < 0.93 && p[1] / r > 0.7 ? h : Math.floor(u * 44) % 6 === 3 ? shade(c, 0.7) : c), 44); return cap(m, r, hx('#3c5796'), hx('#5d7cbb')); },
  fifty: (r) => { const m = greying(r, hx('#565061'), hx('#a3a0ab'), 0.72, { at: [0.05, 2.08, -0.42], k: 1.12 }); for (const s of [-1, 1]) rope(m, [[s * 0.8 * r, 1.3 * r, 0.62 * r], [s * 1.04 * r, 0.95 * r, 0.5 * r], [s * 0.98 * r, 0.6 * r, 0.56 * r]], (t) => r * 0.07 * (1 - t * 0.7), 5, flat(hx('#565061'))); return m; },
  elder: (r) => greying(r, hx('#8f8c97'), hx('#c4c2c8'), 0.78, { at: [0, 0.98, -1.2], k: 1 }),
  seventy: (r) => { const c = hx('#d6d3d8'), m = greying(r, c, hx('#f3f0ee'), 0.86, { at: [0, 1.3, -1.12], k: 0.95 }); // (the wind has been at it)
    for (const [s, y, z] of [[1, 1.5, 0.3], [-1, 1.62, 0.1], [-1, 1.2, -0.3]]) rope(m, [[s * 0.92 * r, y * r, z * r], [s * 1.2 * r, (y + 0.05) * r, (z - 0.2) * r], [s * 1.42 * r, (y - 0.12) * r, (z - 0.5) * r]], (t) => r * 0.06 * (1 - t * 0.8), 5, flat(c)); return m; },
  old: (r) => { const m = new Mesh(), c = hx('#efeae0'), h = hx('#ffffff');
    shell(m, r, [[-0.42, 0.98, 84, -0.05], [-0.2, 1.08, 74], [0.05, 1.13, 62], [0.25, 1.12, 50], [0.42, 1.08, 38], [0.54, 1.03, 22], [0.63, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.55, 0], [1.04, 0.27, 0], [1.07, 0, 0]], (u, _v, p) => (Math.floor(u * 62) % 6 === 3 ? hx('#d3cfd2') : p[1] / r > 1.5 ? h : c), 60);
    turned(m, [[0.0001, -0.32 * r], [r * 0.27, -0.18 * r], [r * 0.33, 0.02 * r], [r * 0.25, 0.22 * r], [0.0001, 0.32 * r]], 12, (_u, v) => (v > 0.45 ? h : c), { at: [0, 1.62 * r, -0.86 * r] });
    rope(m, [[-0.36 * r, 1.78 * r, -1.0 * r], [0.36 * r, 1.5 * r, -0.96 * r]], r * 0.035, 5, flat(I.coat)); return m; },
  small: (r) => { const m = new Mesh(); shell(m, r, banded([[-0.5, 1.0, 74, -0.08], [-0.25, 1.1, 64], [0.05, 1.14, 55], [0.25, 1.14, 47], [0.27, 1.14, 0], [0.45, 1.09, 0], [0.62, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.56, 0], [1.05, 0.28, 0], [1.08, 0, 0]], 0.52, 0.66), strands(FB, FL, r, 64, 0.52, 0.66), 64);
    return plaits(m, r, 1, (t, s) => [s * (0.98 + 0.76 * Math.sin(t * 1.45)) * r, (0.8 - 0.92 * Math.pow(t, 1.4)) * r, (-0.3 - 0.07 * Math.sin(t * Math.PI)) * r]); }, // (they stand out, because nobody has told them not to)
  girl: (r) => plaits(cap(underHat(r, FB, FL), r, I.teal, I.tealHi), r, 0.95, (t, s) => [s * (0.86 + 0.2 * Math.sin(t * 2.2)) * r, (0.62 - 2.05 * t) * r, (-0.52 + 0.9 * t * t) * r]),
  flora: (r) => brimmed(underHat(r, FB, FL), r),
  // a sou'wester, for the storm: hardly a brim before, and one down to the collar behind
  flora40: (r) => { const m = underHat(r, FB, FL), S: [number, number, number][] = [[0.5, 1.04, 0], [0.42, 1.3, 1], [0.44, 1.36, 1], [0.62, 1.16, 0.25], [0.86, 1.06, 0], [1.08, 0.78, 0], [1.2, 0.4, 0], [1.22, 0, 0]], bk = (a: number) => Math.pow(sat(0.5 - 0.5 * Math.cos(a)), 1.6);
    return sheet(m, S.map(([y, k, w]) => ring((y + 0.9) * r, k * r, k * r, 36, 0, 0, (a) => 1 + w * 0.42 * bk(a)).map((p) => [p[0], p[1] - w * r * 0.62 * bk(wrapA(p)), p[2]] as V3)), (_u, v) => { const j = Math.floor(v * (S.length - 1)); return j < 1 ? shade(I.teal, 0.6) : j === 1 ? I.tealHi : j > 4 ? I.tealHi : I.teal; }); },
  flora51: (r) => brimmed(underHat(r, hx('#6d4a42'), hx('#a88d86')), r),
};

// ---------------------------------------------------------------- clothes
interface Cloth { c: RGB; hi: RGB; lo: RGB; band: RGB | null; line: RGB; /** where on the skirt the pale hem begins */ hem?: number }
const COAT: Cloth = { c: I.coat, hi: I.coatHi, lo: I.coatLo, band: I.cream, line: I.lining }, FCOAT: Cloth = { c: I.mustard, hi: I.mustardHi, lo: I.mustardLo, band: null, line: hx('#6b3f22') }, FLEECE: Cloth = { ...COAT, hem: 0.8 }, LINED: Cloth = { ...FCOAT, band: I.cream };
/** Bodice from waist to neck. prof rows: [y/T, rx, rz, cz]. */
function bodice(b: Build, cl: Cloth, prof: [number, number, number, number?][], o: { belt?: RGB; beltH?: number; collar?: number; collarH?: number; buttons?: number; rope?: boolean } = {}) {
  const m = new Mesh(), n = 36, T = b.T;
  const rows = prof.map(([y, rx, rz, cz = 0]) => ring(y * T, rx, rz, n, cz, 0, undefined, 0.15 * sat(y)));
  sheet(m, rows, (_u, v, p) => { const a = wrapA(p); return Math.abs(a) < 0.1 && p[2] > 0 ? cl.lo : v > 0.62 && Math.abs(Math.cos(a)) < 0.6 ? cl.hi : cl.c; }, { lo: [...cl.line], hi: [...cl.line] });
  // seam: the coat crosses over
  const at = (y: number, a: number, k = 1.02): V3 => { let j = 0; while (j < prof.length - 2 && prof[j + 1][0] < y) j++; const t = sat((y - prof[j][0]) / (prof[j + 1][0] - prof[j][0])); return [Math.sin(a) * lerp(prof[j][1], prof[j + 1][1], t) * k, y * T, Math.cos(a) * lerp(prof[j][2], prof[j + 1][2], t) * k + lerp(prof[j][3] ?? 0, prof[j + 1][3] ?? 0, t)]; };
  for (let i = 0; i < (o.buttons ?? 0); i++) m.ball([0.0075, 0.0075, 0.004], { at: at(0.2 + i * 0.27, 0.3, 1.04), color: I.cream, seg: 7, smooth: true });
  const cr = o.collar ?? 0.045, ch = o.collarH ?? 0.03, y0 = T * 0.9; // open collar, turned out, pale inside
  const C: [number, number, number][] = [[0, cr * 0.72, 0.6], [ch * 0.5, cr * 0.86, 0.45], [ch, cr * 1.02, 0.36], [ch * 1.02, cr * 1.1, 0.34], [ch * 0.42, cr * 1.16, 0.4], [-ch * 0.35, cr * 1.24, 0.34]];
  const cc = C.map(([y, k, a0]) => Array.from({ length: 27 }, (_, i) => { const a = a0 + (TAU - 2 * a0) * (i / 26); return [Math.sin(a) * k, y0 + y - 0.014 * Math.max(0, Math.cos(a)), Math.cos(a) * k * 0.92 + 0.004] as V3; }));
  sheet(m, cc.reverse(), (_u, v) => (v > 0.62 ? (cl.band ?? cl.hi) : v < 0.2 ? (cl.band ?? cl.lo) : cl.hi), { closed: false });
  if (o.belt) { const h = o.beltH ?? 0.014, [rx, rz] = b.w0, k = 1.1; sheet(m, [[-h * 0.7, 0.97], [-h * 0.45, 1.02], [h * 0.45, 1.02], [h * 0.7, 0.97]].map(([y, q]) => ring(y, rx * k * q, rz * k * q, 30)), flat(o.belt)); m.ball([0.013, h * 0.72, 0.008], { at: [0.016, 0, rz * k * 1.0], color: shade(o.belt, 1.45), seg: 7, smooth: true }); }
  if (o.rope) { const [rx, rz] = b.w0; rope(m, Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * TAU; return [Math.sin(a) * rx * 1.06, 0.003 * Math.sin(a * 2), Math.cos(a) * rz * 1.06] as V3; }), 0.0068, 6, (u, v) => (Math.sin(v * 170 + u * TAU) > 0.2 ? I.rope : I.creamLo)); for (const s of [-1, 1]) rope(m, [[0.004, 0, rz * 1.08], [0.01 + s * 0.012, -0.02, rz * 1.16], [0.012 + s * 0.018, -0.052, rz * 1.24]], (t) => 0.0058 + 0.002 * t, 6, flat(I.rope)); }
  return m;
}
/** One hinged panel of a skirt, a0..a1 degrees round from the front, double sided, with a hem band. */
function panel(b: Build, cl: Cloth, a0: number, a1: number, o: { fold?: number; k?: number; grow?: number; droop?: number; trim?: boolean; /** what is tied on over it, this many degrees to either side of the front */ apron?: number } = {}) {
  const m = new Mesh(), n = Math.max(8, Math.round((a1 - a0) / 6)), T = [0, 0.16, 0.32, 0.5, 0.68, 0.84, 0.94, 1], g = o.grow ?? 0, fold = o.fold ?? 0.06, k = o.k ?? 5;
  const pt = (t: number, i: number, q: number): V3 => { const a = (a0 + ((a1 - a0) * i) / n) * DEG, e = Math.pow(t, 0.82), f = 1 + fold * t * Math.cos(a * k + 0.7), back = Math.max(0, -Math.cos(a)), open = o.trim ? (a0 > -30 ? i / n : 1 - i / n) : 1, cut = 0.16 * Math.pow(sat(1 - open / 0.3), 2.2) * t * t * t; return [Math.sin(a) * (lerp(b.w0[0], b.w1[0], e) + g) * f * q, -t * (1 - cut) * (b.len + (o.droop ?? 0) * back), Math.cos(a) * (lerp(b.w0[1], b.w1[1], e) + g) * f * q]; };
  const rows = [...T.map((t) => Array.from({ length: n + 1 }, (_, i) => pt(t, i, 0.95))), ...[...T].reverse().map((t) => Array.from({ length: n + 1 }, (_, i) => pt(t, i, 1)))], K = T.length;
  return sheet(m, rows, (u, v, p) => { const j = Math.floor(v * (rows.length - 1)); if (j < K - 1) return cl.line; const t = T[Math.max(0, 2 * K - 2 - j)]; if (o.apron && t < 0.83 && Math.abs(wrapA(p)) < o.apron * DEG) return Math.abs(wrapA(p)) > (o.apron - 5) * DEG || Math.cos(wrapA(p) * k * 2 + 0.7) < -0.8 ? I.creamLo : I.cream; /* (and it ends above her hem, or it is half a skirt) */ if (cl.band && t > (cl.hem ?? 0.9) && t < 0.99) return cl.band; if (o.trim && (a0 > -30 ? u < 0.1 : u > 0.9)) return cl.lo; const f = Math.cos(wrapA(p) * k + 0.7); return f < -lerp(1.02, 0.55, t) ? cl.lo : f > lerp(1.02, 0.68, t) ? cl.hi : cl.c; }, { closed: false });
}
function sleeveU(L: number, r0: number, r1: number, cl: Cloth) { return turned(new Mesh(), [[0.0001, -r0 * 0.85], [r0 * 0.62, -r0 * 0.6], [r0 * 0.95, -0.002], [r0, L * 0.3], [r1, L * 0.98], [r1 * 0.6, L + r1 * 0.5], [0.0001, L + r1 * 0.62]], 14, (u, v) => (v < 0.34 ? cl.hi : Math.abs(u - 0.5) < 0.12 ? cl.lo : cl.c)); }
/** Forearm; `past` lets the cuff run beyond the hand. */
function sleeveF(L: number, r0: number, r1: number, cl: Cloth, past = 0) { const E = L + past, line = mixc(cl.line, cl.lo, 0.65) /* (red in the shade, not dark: straight on, a wide sleeve with a dark hole and a hand in it is a wheel) */; return turned(new Mesh(), [[0.0001, -r0 * 0.6], [r0 * 0.75, -r0 * 0.4], [r0, 0.004], [lerp(r0, r1, 0.6), E * 0.55], [r1 * 0.97, E * 0.8], [r1, E * 0.83], [r1 * 1.05, E * 0.985], [r1 * 0.9, E], [r1 * 0.72, E - 0.012], [0.0001, E - 0.014]], 16, (u, v) => { const j = Math.floor(v * 9); return j >= 7 ? line : j >= 5 ? (cl.band ?? cl.hi) : Math.abs(u - 0.5) < 0.1 ? cl.lo : cl.c; }); }
/** …and one that is rolled up over the elbow: a bare forearm. */
function bareF(L: number, r0: number, skin: RGB, cl: Cloth) { return turned(new Mesh(), [[0.0001, -r0 * 1.2], [r0 * 1.36, -r0 * 0.7], [r0 * 1.44, r0 * 0.5], [r0 * 1.3, r0 * 0.9], [r0 * 0.98, r0 * 0.95], [r0, L * 0.35], [r0 * 0.7, L], [0.0001, L + 0.006]], 14, (_u, v) => (v < 0.3 ? cl.band ?? cl.hi : v < 0.45 ? cl.line : skin)); }
/** Shawl over shoulders and upper arms, pointed at the back, crossed in front. */
function shawl(b: Build, c: RGB, lo: RGB, wide: number, back: number, side: number) {
  const m = new Mesh(), n = 40, S = [1, 0.93, 0.86, 0.74, 0.56, 0.38, 0.2, 0.06, 0], edge = (a: number) => { const q = Math.cos(a); return side + (q < 0 ? (back - side) * Math.pow(-q, 2.2) : 0.035 * Math.pow(q, 3)); };
  const P = (s: number, a: number): V3 => { const e = edge(a), k = Math.sin(Math.min(1, s * 1.9) * Math.PI * 0.5), rx = lerp(0.03, wide, k) + s * 0.012, rz = lerp(0.03, wide * 0.8, k) + s * 0.014, f = 1 + 0.035 * s * Math.sin(a * 9); return [Math.sin(a) * rx * f, b.T * 1.03 + 0.008 - Math.pow(s, 1.7) * e - 0.012 * (1 - k), Math.cos(a) * rz * f - 0.004]; };
  sheet(m, S.map((s) => Array.from({ length: n }, (_, i) => P(s, (i / n) * TAU))), (u, v, p) => { const j = Math.floor(v * (S.length - 1)), a = wrapA(p); if (j === 0) return I.cream; if (j === 2) return lo; return p[2] > 0 && Math.abs(a - 0.35 + (p[1] - b.T * 0.7) * 5) < 0.1 ? lo : c; });
  for (let i = 0; i < 26; i++) { const a = ((i + 0.5) / 26) * TAU, p = P(1, a); rope(m, [p, [p[0] * 1.03, p[1] - 0.016, p[2] * 1.03]], (t) => 0.0042 * (1 - t * 0.6), 4, flat(I.cream)); }
  return m;
}
// ---------------------------------------------------------------- legs
const leg = (L: number, r0: number, r1: number, c: RGB, cuff?: { at: number; c: RGB; skin: RGB; r: number }) => turned(new Mesh(), cuff ? [[r0 * 0.6, -0.012], [r0, 0.004], [lerp(r0, r1, cuff.at) * 1.02, L * (cuff.at - 0.14)], [r1 * 1.32, L * (cuff.at - 0.13)], [r1 * 1.32, L * cuff.at], [cuff.r, L * (cuff.at + 0.01)], [cuff.r * 0.86, L]] : [[r0 * 0.6, -0.012], [r0, 0.004], [r1, L]], 12, (_u, v) => (cuff ? (v < 0.34 ? c : v < 0.67 ? cuff.c : cuff.skin) : c));
/** Boot: sole at y 0 under the ankle, toe toward +Z, shaft up to h. */
function boot(l: number, w: number, h: number, c: RGB, top: RGB) {
  const m = new Mesh(), S: [number, number, number, number][] = [[0, 1.02, 1, 0.3], [0.009, 1.05, 1.02, 0.3], [0.0095, 0.97, 0.96, 0.3], [0.022, 0.95, 0.93, 0.28], [0.034, 0.8, 0.72, 0.12], [0.044, 0.68, 0.5, -0.02], [h - 0.008, 0.72, 0.5, -0.04], [h - 0.0075, 0.82, 0.57, -0.04], [h, 0.8, 0.56, -0.04]];
  return sheet(m, S.map(([y, kx, kz, cz]) => ring(y, w * kx, l * 0.5 * kz, 16, cz * l * 0.5)), (_u, v) => { const j = Math.floor(v * (S.length - 1)); return j < 2 ? I.sole : j > 6 ? top : c; }, { lo: [...I.sole], hi: [...shade(c, 0.6)] });
}

// ---------------------------------------------------------------- assembly
type Lib = Record<string, () => Mesh>;
const F: Lib = {};
const PROF = (sx: number, sz: number, chest: number): [number, number, number, number?][] => [[-0.06, sx * 0.98, sz * 0.98], [0.02, sx, sz], [0.3, sx * 1.03, sz * 1.05, 0.002], [0.55, chest, sz * 1.13, 0.003], [0.76, chest * 1.0, sz * 1.04, 0.001], [0.88, chest * 0.86, sz * 0.86], [0.96, chest * 0.55, sz * 0.62], [1.03, 0.031, 0.03]];
/** Everything about somebody that is no proportion: her cloth and skin, brows, sleeves (radii: shoulder, elbow, forearm, cuff; `past`: how far they hang over the hand), legs and boots (length, width, height), and what she wears above the waist. */
interface Garb { cl: Cloth; brow: string; skin?: RGB; arm: [number, number, number, number]; past?: number; bare?: boolean; apron?: number; droop?: number; leg: [number, number, RGB]; boot: [number, number, number, RGB, RGB]; top: (b: Build) => Mesh }
const TAN = hx('#e2b48c'), FLEG = hx('#4a5a55'), FBOOT = hx('#6b4332'), TOP = hx('#6a4a48');
const wrapped = (b: Build, prof: [number, number, number], c: RGB, lo: RGB, wide: number, back: number, side: number) => bodice(b, COAT, PROF(...prof), { collar: 0.039, collarH: 0.021, belt: hx('#3a3657'), beltH: 0.022 }).merge(shawl(b, c, lo, wide, back, side));
/** Flora's: the strap over her shoulder and the bag on it. */
const strapped = (m: Mesh, k: number) => { const q = (p: number[]): V3 => [p[0] * k, p[1], p[2] * k]; for (const P of [[[-0.056, 0.16, 0.012], [-0.04, 0.133, 0.052], [0.01, 0.077, 0.064], [0.05, 0.02, 0.044], [0.074, -0.02, 0.01]], [[-0.056, 0.16, 0.012], [-0.045, 0.132, -0.043], [0.01, 0.07, -0.06], [0.053, 0.01, -0.043], [0.074, -0.02, -0.01]]]) rope(m, P.map(q), 0.0056, 5, flat(I.umber));
  return m.box(0.026, 0.055, 0.075, { at: [0.09 * k, -0.078, 0.0], rot: [0, 0, 0.12], color: hx('#7a4c36'), top: hx('#8d5b41') }).box(0.03, 0.028, 0.08, { at: [0.0915 * k, -0.048, 0.0], rot: [0, 0, 0.12], color: I.umber }); };
const GARB: Record<Cut, Garb> = {
  child: { cl: COAT, brow: '#33293c', arm: [0.036, 0.036, 0.036, 0.05], past: 0.03, droop: 0.012, leg: [0.026, 0.024, hx('#3b3a5c')], boot: [0.098, 0.031, 0.062, hx('#4b3a3c'), hx('#7a5a4a')], top: (b) => bodice(b, COAT, PROF(0.074, 0.068, 0.082), { collar: 0.066, collarH: 0.05, rope: true, buttons: 1 }) },
  youth: { cl: COAT, brow: '#33293c', arm: [0.026, 0.024, 0.023, 0.029], leg: [0.026, 0.0215, I.indigo], boot: [0.09, 0.025, 0.05, hx('#51393a'), I.cream], top: (b) => bodice(b, COAT, PROF(0.05, 0.043, 0.056), { collar: 0.041, collarH: 0.024, buttons: 3 }) },
  woman: { cl: COAT, brow: '#33293c', arm: [0.028, 0.026, 0.025, 0.031], leg: [0.024, 0.021, hx('#3a3a62')], boot: [0.088, 0.0245, 0.092, I.boot, TOP], top: (b) => bodice(b, COAT, PROF(0.053, 0.045, 0.067), { collar: 0.041, collarH: 0.03, belt: hx('#33304f'), beltH: 0.02, buttons: 3 }) },
  // the winter one: longer, thicker, fleece at the neck and along the hem
  forty: { cl: FLEECE, brow: '#33293c', arm: [0.034, 0.033, 0.032, 0.037], leg: [0.025, 0.022, hx('#3a3a62')], boot: [0.092, 0.028, 0.1, I.boot, I.cream], top: (b) => bodice(b, COAT, PROF(0.064, 0.056, 0.074), { collar: 0.056, collarH: 0.044, belt: hx('#33304f'), beltH: 0.022, buttons: 2 }) },
  // the summer one: her sleeves are up, and she has not taken her apron off
  fifty: { cl: COAT, brow: '#4b4656', arm: [0.036, 0.035, 0.022, 0.03], bare: true, apron: 39, leg: [0.028, 0.025, hx('#41405c')], boot: [0.092, 0.03, 0.06, I.boot, TOP], top: (b) => bodice(b, COAT, PROF(0.082, 0.073, 0.082), { collar: 0.04, collarH: 0.02, belt: I.cream, beltH: 0.017, buttons: 2 }) },
  elder: { cl: COAT, brow: '#77737f', arm: [0.031, 0.031, 0.031, 0.035], leg: [0.026, 0.024, hx('#41405c')], boot: [0.09, 0.029, 0.07, I.boot, TOP], top: (b) => wrapped(b, [0.077, 0.07, 0.077], I.shawl, I.shawlLo, 0.108, 0.18, 0.116) },
  seventy: { cl: COAT, brow: '#c4bfc2', skin: hx('#f1d0b2'), arm: [0.029, 0.029, 0.029, 0.033], leg: [0.025, 0.023, hx('#45435a')], boot: [0.086, 0.028, 0.062, I.boot, TOP], top: (b) => wrapped(b, [0.071, 0.066, 0.071], hx('#46629f'), hx('#2f4378'), 0.103, 0.185, 0.13) },
  old: { cl: COAT, brow: '#d9d4cc', skin: hx('#efcdb0'), arm: [0.026, 0.026, 0.026, 0.031], leg: [0.024, 0.022, hx('#45435a')], boot: [0.08, 0.026, 0.055, I.boot, hx('#8a6a5a')], top: (b) => wrapped(b, [0.062, 0.059, 0.062], I.shawlOld, hx('#6f86b8'), 0.094, 0.172, 0.114) },
  small: { cl: FCOAT, brow: '#4a2a24', arm: [0.033, 0.033, 0.033, 0.045], past: 0.028, droop: 0.01, leg: [0.025, 0.023, FLEG], boot: [0.088, 0.029, 0.055, FBOOT, I.cream], top: (b) => bodice(b, FCOAT, PROF(0.068, 0.062, 0.075), { collar: 0.061, collarH: 0.046, belt: I.umber, beltH: 0.012, buttons: 2 }) },
  girl: { cl: LINED, brow: '#4a2a24', arm: [0.031, 0.031, 0.031, 0.043], past: 0.024, leg: [0.026, 0.023, FLEG], boot: [0.09, 0.027, 0.075, FBOOT, I.cream], top: (b) => bodice(b, LINED, PROF(0.061, 0.055, 0.067), { collar: 0.052, collarH: 0.038, belt: I.umber, beltH: 0.013, buttons: 2 }) },
  flora: { cl: FCOAT, brow: '#4a2a24', arm: [0.028, 0.026, 0.026, 0.034], droop: 0.02, leg: [0.026, 0.023, FLEG], boot: [0.09, 0.025, 0.118, FBOOT, I.cream], top: (b) => strapped(bodice(b, FCOAT, PROF(0.054, 0.047, 0.064), { collar: 0.042, collarH: 0.028, belt: I.umber, beltH: 0.013, buttons: 3 }), 0.96) },
  flora40: { cl: FCOAT, brow: '#4a2a24', arm: [0.034, 0.033, 0.031, 0.04], leg: [0.026, 0.024, FLEG], boot: [0.094, 0.028, 0.12, FBOOT, I.umber], top: (b) => bodice(b, FCOAT, PROF(0.068, 0.06, 0.076), { collar: 0.05, collarH: 0.042, belt: I.umber, beltH: 0.018, buttons: 3 }) },
  flora51: { cl: FCOAT, brow: '#6d4a42', arm: [0.034, 0.033, 0.031, 0.04], leg: [0.027, 0.024, FLEG], boot: [0.092, 0.028, 0.095, FBOOT, I.cream], top: (b) => strapped(bodice(b, FCOAT, PROF(0.077, 0.069, 0.079), { collar: 0.042, collarH: 0.026, belt: I.umber, beltH: 0.014, buttons: 3 }), 1.16) },
};
for (const w of Object.keys(BUILD) as Cut[]) {
  const b = BUILD[w], g = GARB[w], cl = g.cl, skin = g.skin ?? (FLORA(w) ? TAN : I.skin), young = b.r > 0.066, seams = { fold: young ? 0.075 : 0.055, k: w === 'youth' ? 4 : 5, apron: g.apron };
  F[`${w}_head`] = () => head(b, skin, hx(g.brow)); F[`${w}_hair`] = () => HAIR[w](b.r); F[`${w}_torso`] = () => turned(g.top(b), [[b.r * 0.43, b.T - 0.022], [b.r * 0.385, b.T], [b.r * 0.375, b.T + b.neck]], 12, flat(shade(skin, 0.86)), { lo: null });
  F[`${w}_skB`] = () => panel(b, cl, 78, 282, { ...seams, droop: g.droop }); F[`${w}_skL`] = () => panel(b, cl, -10, 100, { ...seams, trim: true, grow: -0.0015 }); F[`${w}_skR`] = () => panel(b, cl, -100, 10, { ...seams, trim: true, grow: 0.0015 });
  F[`${w}_armU`] = () => sleeveU(b.aU, g.arm[0], g.arm[1], cl); F[`${w}_armF`] = () => (g.bare ? bareF(b.aF, g.arm[2], skin, cl) : sleeveF(b.aF, g.arm[2], g.arm[3], cl, g.past ?? -0.006));
  F[`${w}_thigh`] = () => leg(b.thigh, g.leg[0], (g.leg[0] + g.leg[1]) / 2, g.leg[2]); F[`${w}_shin`] = () => leg(b.shin, (g.leg[0] + g.leg[1]) / 2, w === 'youth' ? g.leg[1] : 0.02, g.leg[2], w === 'youth' ? { at: 0.55, c: I.indigoHi, skin: I.skin, r: 0.0145 } : undefined);
  F[`${w}_boot`] = () => boot(...g.boot);
}

// ---------------------------------------------------------------- small shared parts
F.c_eye = drawnAt(0.009, () => new Mesh().ball([1, 1, 0.45], { color: hx('#1d1626'), smooth: true, seg: 10 }));
F.c_lash = drawnAt(0.009, () => rope(new Mesh(), [[-1.25, 0.1, 0.1], [-0.6, -0.35, 0.32], [0, -0.48, 0.38], [0.6, -0.35, 0.32], [1.25, 0.1, 0.1]], (t) => 0.3 * (0.55 + 0.45 * Math.sin(t * Math.PI)), 5, flat(hx('#2a1f2e'))));
// an open, laughing mouth: from corner to corner it is a smile; teeth above, tongue below
F.c_laugh = drawnAt(0.017, () => { const U = Array.from({ length: 11 }, (_, i) => Math.sin(((i / 10) * 2 - 1) * Math.PI * 0.5)); return sheet(new Mesh(), [0, 0.3, 0.55, 0.8, 1].map((v) => U.map((u) => { const q = Math.sqrt(Math.max(0, 1 - u * u)), y0 = 0.2 * u * u; return [u, lerp(0.2 - 1.15 * q, y0, v), 0.2 - 0.16 * u * u + 0.05 * q * Math.sin(v * Math.PI)] as V3; })), (u, v) => (v > 0.8 && Math.abs(u - 0.5) < 0.4 ? I.cream : v < 0.3 && Math.abs(u - 0.5) < 0.32 ? hx('#c25a58') : hx('#4d1826')), { closed: false }); });
F.c_mouth = drawnAt(0.007, () => new Mesh().ball([1, 1, 0.5], { color: hx('#7c2a34'), smooth: true, seg: 9 }));
for (const [k, c] of [['c_hand', I.skin], ['c_handF', hx('#e2b48c')]] as [string, RGB][]) F[k] = () => new Mesh().ball([0.0165, 0.021, 0.0175], { at: [0, 0.007, 0], color: c, smooth: true, seg: 9 }).ball([0.0065, 0.011, 0.0065], { at: [0.0, 0.002, 0.017], rot: [0.5, 0, 0], color: shade(c, 0.95), smooth: true, seg: 6 });
/** chain links, modelled 0..1 along Y, drawn stretched between chain points */
const link = (w0: number, w1: number, th: number, paint: Paint) => { const m = new Mesh(), Y = [0, 0.25, 0.5, 0.75, 1.06]; return sheet(m, Y.map((y) => { const w = lerp(w0, w1, y) / 2; return [[-w, y, th], [0, y, th * 1.5], [w, y, th], [w, y, -th], [0, y, -th * 1.5], [-w, y, -th]].map((p) => p as V3).reverse(); }), paint, { lo: paint(0, 0, [0, 0, 0]), hi: paint(0, 1, [0, 0, 0]) }); };
F.scarf_a = () => link(0.034, 0.04, 0.0035, (_u, v) => (v > 0.3 && v < 0.6 ? I.indigoHi : I.cream)); F.scarf_b = () => link(0.04, 0.046, 0.0035, (_u, v) => (v > 0.45 ? I.indigoHi : I.cream));
F.scarf_c = () => { const m = link(0.046, 0.05, 0.0035, (_u, v) => (v > 0.4 && v < 0.7 ? I.indigoHi : I.cream)); for (let i = 0; i < 6; i++) rope(m, [[-0.021 + i * 0.0084, 1.02, 0], [-0.022 + i * 0.0088, 1.5, 0]], 0.0028, 4, flat(I.cream)); return m; };
F.scarf_loop = () => { const m = new Mesh(); for (const [y, r, q] of [[0, 0.05, 0.0165], [0.017, 0.046, 0.014]]) rope(m, Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * TAU; return [Math.sin(a) * r, y + 0.006 * Math.cos(a), Math.cos(a) * r * 0.95] as V3; }), q, 8, (_u, v) => (Math.floor(v * 20) % 7 === 3 ? I.indigoHi : I.cream)); return m; };
F.tail_a = () => link(0.028, 0.034, 0.004, flat(hx('#3c5796'))); F.tail_b = () => link(0.034, 0.012, 0.004, (_u, v) => (v > 0.6 ? I.cream : hx('#3c5796')));
F.pony_a = () => turned(new Mesh(), [[0.014, -0.05], [0.021, 0.3], [0.024, 0.75], [0.021, 1.08]], 9, flat(hx('#282136'))); F.pony_b = () => turned(new Mesh(), [[0.021, -0.05], [0.02, 0.4], [0.012, 0.9], [0.0001, 1.35]], 9, (_u, v) => (v < 0.35 ? hx('#4d4a72') : hx('#282136')));
F.braid_a = () => turned(new Mesh(), [[0.009, -0.08], [0.018, 0.3], [0.0175, 0.62], [0.009, 1.06]], 9, (u, v) => (Math.sin(u * TAU * 2 + v * 5) > 0.35 ? hx('#8b513b') : hx('#5b3128')));
F.braid_b = () => turned(new Mesh(), [[0.0085, -0.06], [0.0105, 0.02], [0.0105, 0.2], [0.0085, 0.24], [0.014, 0.5], [0.0001, 1.25]], 9, (_u, v) => (v < 0.6 ? I.coat : hx('#5b3128')));
/** the pole, along +Y with the hand at 0 and a hooked tip at 1 (drawn stretched) */
F.c_pole = () => { const m = new Mesh(); rope(m, [[0, 0, 0], [0.0015, 0.5, 0], [0, 1, 0]], (t) => 0.0066 - 0.0016 * t, 7, (_u, v) => (v < 0.25 ? hx('#7d5a3e') : hx('#94714c'))); return m; };
F.c_stick = () => { const m = new Mesh(); rope(m, [[0, 0, 0], [0.002, 0.4, 0.001], [-0.0015, 0.8, 0], [0, 1.0, 0]], (t) => 0.0052 + 0.0022 * t, 7, (_u, v) => (v < 0.1 ? I.sole : hx('#8b6a4c'))); m.ball([0.012, 0.03, 0.012], { at: [0, 1, 0], color: hx('#6d4d38'), smooth: true, seg: 8 }); return m; };
F.c_cord = () => rope(new Mesh(), [[0, 0, 0], [0, 1, 0]], 0.0024, 5, flat(hx('#2a2430')));
/** hand lantern: hangs from its ring at the origin, body below */
F.c_lantern = () => { const m = new Mesh(), k = hx('#3a3442'), g = hx('#575064');
  rope(m, Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return [Math.cos(a) * 0.02, -0.022 + Math.sin(a) * 0.022, 0] as V3; }), 0.0022, 5, flat(k));
  turned(m, [[0.036, -0.036], [0.037, -0.034], [0.014, -0.021], [0.0001, -0.017]], 6, (_u, v) => (v < 0.4 ? g : k), { crisp: true }); turned(m, [[0.022, -0.108], [0.031, -0.106], [0.031, -0.096], [0.026, -0.094]], 6, flat(k));
  for (let i = 0; i < 6; i++) { const a = ((i + 0) / 6) * TAU; rope(m, [[Math.sin(a) * 0.029, -0.097, Math.cos(a) * 0.029], [Math.sin(a) * 0.0315, -0.035, Math.cos(a) * 0.0315]], 0.0021, 4, flat(k)); } return m; };
F.c_lglass = () => turned(new Mesh(), [[0.0265, -0.096], [0.0285, -0.036]], 6, flat(hx('#ffdf9e'), 1), { crisp: true });
export const FIGURES: Lib = F;
void clamp;
