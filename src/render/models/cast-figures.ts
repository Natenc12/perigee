// Ebba at five ages, and Flora: proportions, colours, and every rigid part they are put together from.
// Heads are modelled about the top of the neck, bodices and skirts about the waist, limbs along +Y from joint to joint.
import { DEG, TAU, V3, clamp, lerp, sat, smooth } from '../../core/math.ts';
import { Mesh, drawnAt } from '../kit.ts';
import { Paint, RGB, flat, hx, mixc, ring, rope, shade, sheet, turned } from './cast-kit.ts';

export type Who = 'child' | 'youth' | 'woman' | 'elder' | 'old' | 'flora';
export interface Build {
  /** waist height, waist→neck, neck, head radius */ hip: number; T: number; neck: number; r: number;
  /** half shoulder width & its height within the bodice */ sho: number; shoY: number; aU: number; aF: number; hand: number;
  /** half distance between the feet */ foot: number; thigh: number; shin: number; ankle: number;
  /** skirt: length, waist radii, hem radii */ len: number; w0: [number, number]; w1: [number, number];
  /** standing curve of the back, and the head's answer to it */ lean: number; nod: number;
  /** rhythm */ mult: number; duty: number; bob: number; pole: number; hair: string; seatDrop: number;
}
const B = (hip: number, T: number, r: number, o: Partial<Build>): Build => { const a = o.ankle ?? 0.036, L = hip - 0.012 - a; return { hip, T, neck: 0.012, r, sho: 0.062, shoY: 0.86, aU: 0.088, aF: 0.092, hand: 0.0185, foot: 0.036, ankle: a, thigh: L * 0.5, shin: L * 0.52, len: 0.18, w0: [0.062, 0.052], w1: [0.12, 0.115], lean: 0.02, nod: 0, mult: 1, duty: 0.29, bob: 0.014, pole: 0.3, hair: '#262033', seatDrop: 0, ...o }; };
/** Whose parts somebody is put together from: her own age's, but Flora has a set of her own, and at four or five a small one: a child's in every measure, in the yellow coat she will be known by. */
export type Cut = Who | 'small';
export const BUILD: Record<Who, Build> = {
  child: B(0.148, 0.12, 0.08, { sho: 0.056, aU: 0.066, aF: 0.092, foot: 0.032, ankle: 0.03, len: 0.135, w0: [0.074, 0.068], w1: [0.132, 0.13], duty: 0.2, bob: 0.02, pole: 0.27, hand: 0.015 }),
  youth: B(0.25, 0.15, 0.074, { sho: 0.056, aU: 0.085, aF: 0.088, len: 0.072, w0: [0.06, 0.05], w1: [0.088, 0.078], bob: 0.018, foot: 0.034 }),
  woman: B(0.266, 0.17, 0.075, { sho: 0.062, aU: 0.092, aF: 0.094, len: 0.205, w0: [0.058, 0.05], w1: [0.124, 0.122] }),
  elder: B(0.25, 0.168, 0.075, { sho: 0.062, shoY: 0.76, aU: 0.09, aF: 0.094, len: 0.182, w0: [0.074, 0.066], w1: [0.13, 0.124], lean: 0.16, nod: -0.1, hair: '#8f8c97', bob: 0.012 }),
  old: B(0.222, 0.155, 0.073, { sho: 0.055, shoY: 0.75, aU: 0.086, aF: 0.088, len: 0.176, w0: [0.068, 0.064], w1: [0.118, 0.118], lean: 0.5, nod: -0.34, hair: '#efebe3', mult: 2, duty: 0.52, bob: 0.006, pole: 0.25, foot: 0.032 }),
  flora: B(0.276, 0.172, 0.073, { sho: 0.061, aU: 0.094, aF: 0.096, len: 0.128, w0: [0.06, 0.052], w1: [0.118, 0.11], hair: '#5b3128', bob: 0.016 }),
};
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
  turned(m, [[r * 0.42, -b.neck - 0.022], [r * 0.38, 0.0], [r * 0.42, r * 0.3]], 12, flat(shade(skin, 0.86)), { hi: null });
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
const HAIR: Record<Who, (r: number) => Mesh> = {
  child: (r) => { const m = new Mesh(), c = hx('#282136'), h = hx('#4d4a72');
    shell(m, r, banded([[-0.92, 1.1, 60], [-0.8, 1.25, 58], [-0.55, 1.24, 55], [-0.2, 1.2, 52], [0.1, 1.17, 50], [0.25, 1.155, 47], [0.27, 1.15, 0], [0.45, 1.09, 0], [0.62, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.56, 0], [1.05, 0.28, 0], [1.08, 0, 0]], 0.52, 0.66), strands(c, h, r, 64, 0.52, 0.66), 64, 0.84, (a, y) => 1 + 0.025 * Math.sin(a * 7) * sat(0.4 - y));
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
  elder: (r) => { const m = new Mesh(), c = hx('#8f8c97'), h = hx('#c4c2c8');
    shell(m, r, banded([[-0.5, 0.96, 82, -0.06], [-0.25, 1.06, 74], [0, 1.1, 64], [0.25, 1.1, 50], [0.42, 1.06, 36], [0.55, 1.0, 20], [0.64, 0.95, 0], [0.8, 0.78, 0], [0.95, 0.54, 0], [1.04, 0.27, 0], [1.07, 0, 0]], 0.68, 0.82), strands(c, h, r, 60, 0.68, 0.82, 6, 0.78), 60);
    turned(m, [[0.0001, -0.36 * r], [r * 0.3, -0.2 * r], [r * 0.38, 0.02 * r], [r * 0.3, 0.24 * r], [0.0001, 0.36 * r]], 12, (_u, v) => (v > 0.4 && v < 0.62 ? h : c), { at: [0, 0.98 * r, -1.2 * r] }); return m; },
  old: (r) => { const m = new Mesh(), c = hx('#efeae0'), h = hx('#ffffff');
    shell(m, r, [[-0.42, 0.98, 84, -0.05], [-0.2, 1.08, 74], [0.05, 1.13, 62], [0.25, 1.12, 50], [0.42, 1.08, 38], [0.54, 1.03, 22], [0.63, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.55, 0], [1.04, 0.27, 0], [1.07, 0, 0]], (u, _v, p) => (Math.floor(u * 62) % 6 === 3 ? hx('#d3cfd2') : p[1] / r > 1.5 ? h : c), 60);
    turned(m, [[0.0001, -0.32 * r], [r * 0.27, -0.18 * r], [r * 0.33, 0.02 * r], [r * 0.25, 0.22 * r], [0.0001, 0.32 * r]], 12, (_u, v) => (v > 0.45 ? h : c), { at: [0, 1.62 * r, -0.86 * r] });
    rope(m, [[-0.36 * r, 1.78 * r, -1.0 * r], [0.36 * r, 1.5 * r, -0.96 * r]], r * 0.035, 5, flat(I.coat)); return m; },
  flora: (r) => { const m = new Mesh(), c = hx('#5b3128'), h = hx('#8b513b');
    shell(m, r, [[-0.6, 0.98, 74, -0.08], [-0.35, 1.08, 66], [0, 1.12, 57], [0.25, 1.12, 48], [0.45, 1.06, 34], [0.6, 0.98, 0], [0.75, 0.8, 0]], strands(c, h, r, 48, 2, 3), 48);
    // a broad hat that has been sat on
    const br = (a: number, k: number) => 1 + k * (0.045 * Math.cos(a * 2 + 0.6) + 0.02 * Math.sin(a * 3)), hat: [number, number, number][] = [[0.44, 1.02, 0.1], [0.36, 1.62, 0.5], [0.24, 2.08, 1], [0.28, 2.12, 1], [0.46, 1.62, 0.5], [0.6, 1.2, 0.1], [0.62, 1.14, 0], [0.84, 1.09, 0], [0.86, 1.09, 0], [1.12, 1.0, 0], [1.3, 0.72, 0.1], [1.36, 0.36, 0.1], [1.3, 0, 0]];
    sheet(m, hat.map(([y, k, w]) => ring((y + 0.9) * r, k * r, k * r, 36, 0, 0, (a) => br(a, w)).map((p) => [p[0], p[1] + w * r * 0.1 * Math.cos(wrapA(p) * 2), p[2]] as V3)), (_u, v) => { const j = Math.floor(v * (hat.length - 1)); return j < 2 ? shade(I.teal, 0.6) : j === 2 ? I.tealHi : j === 6 ? I.cream : j > 9 ? I.tealHi : I.teal; }); return m; },
};

// ---------------------------------------------------------------- clothes
interface Cloth { c: RGB; hi: RGB; lo: RGB; band: RGB | null; line: RGB }
const COAT: Cloth = { c: I.coat, hi: I.coatHi, lo: I.coatLo, band: I.cream, line: I.lining }, FCOAT: Cloth = { c: I.mustard, hi: I.mustardHi, lo: I.mustardLo, band: null, line: hx('#6b3f22') };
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
function panel(b: Build, cl: Cloth, a0: number, a1: number, o: { fold?: number; k?: number; grow?: number; droop?: number; trim?: boolean } = {}) {
  const m = new Mesh(), n = Math.max(8, Math.round((a1 - a0) / 6)), T = [0, 0.16, 0.32, 0.5, 0.68, 0.84, 0.94, 1], g = o.grow ?? 0, fold = o.fold ?? 0.06, k = o.k ?? 5;
  const pt = (t: number, i: number, q: number): V3 => { const a = (a0 + ((a1 - a0) * i) / n) * DEG, e = Math.pow(t, 0.82), f = 1 + fold * t * Math.cos(a * k + 0.7), back = Math.max(0, -Math.cos(a)), open = o.trim ? (a0 > -30 ? i / n : 1 - i / n) : 1, cut = 0.16 * Math.pow(sat(1 - open / 0.3), 2.2) * t * t * t; return [Math.sin(a) * (lerp(b.w0[0], b.w1[0], e) + g) * f * q, -t * (1 - cut) * (b.len + (o.droop ?? 0) * back), Math.cos(a) * (lerp(b.w0[1], b.w1[1], e) + g) * f * q]; };
  const rows = [...T.map((t) => Array.from({ length: n + 1 }, (_, i) => pt(t, i, 0.95))), ...[...T].reverse().map((t) => Array.from({ length: n + 1 }, (_, i) => pt(t, i, 1)))], K = T.length;
  return sheet(m, rows, (u, v, p) => { const j = Math.floor(v * (rows.length - 1)); if (j < K - 1) return cl.line; const t = T[Math.max(0, 2 * K - 2 - j)]; if (cl.band && t > 0.9 && t < 0.99) return cl.band; if (o.trim && (a0 > -30 ? u < 0.1 : u > 0.9)) return cl.lo; const f = Math.cos(wrapA(p) * k + 0.7); return f < -lerp(1.02, 0.55, t) ? cl.lo : f > lerp(1.02, 0.68, t) ? cl.hi : cl.c; }, { closed: false });
}
function sleeveU(L: number, r0: number, r1: number, cl: Cloth) { return turned(new Mesh(), [[0.0001, -r0 * 0.85], [r0 * 0.62, -r0 * 0.6], [r0 * 0.95, -0.002], [r0, L * 0.3], [r1, L * 0.98], [r1 * 0.6, L + r1 * 0.5], [0.0001, L + r1 * 0.62]], 14, (u, v) => (v < 0.34 ? cl.hi : Math.abs(u - 0.5) < 0.12 ? cl.lo : cl.c)); }
/** Forearm; `past` lets the cuff run beyond the hand. */
function sleeveF(L: number, r0: number, r1: number, cl: Cloth, past = 0) { const E = L + past; return turned(new Mesh(), [[0.0001, -r0 * 0.6], [r0 * 0.75, -r0 * 0.4], [r0, 0.004], [lerp(r0, r1, 0.6), E * 0.55], [r1 * 0.97, E * 0.8], [r1, E * 0.83], [r1 * 1.05, E * 0.985], [r1 * 0.9, E], [r1 * 0.72, E - 0.012], [0.0001, E - 0.014]], 16, (u, v) => { const j = Math.floor(v * 9); return j >= 7 ? cl.line : j >= 5 ? (cl.band ?? cl.hi) : Math.abs(u - 0.5) < 0.1 ? cl.lo : cl.c; }); }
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
for (const w of Object.keys(BUILD) as Who[]) {
  const b = BUILD[w], cl = w === 'flora' ? FCOAT : COAT, skin = w === 'flora' ? hx('#e2b48c') : w === 'old' ? hx('#efcdb0') : I.skin;
  F[`${w}_head`] = () => head(b, skin, w === 'elder' ? hx('#77737f') : w === 'old' ? hx('#d9d4cc') : w === 'flora' ? hx('#4a2a24') : hx('#33293c'));
  F[`${w}_hair`] = () => HAIR[w](b.r);
  const seams = { fold: w === 'child' ? 0.075 : 0.055, k: w === 'youth' ? 4 : 5 };
  F[`${w}_skB`] = () => panel(b, cl, 78, 282, { ...seams, droop: w === 'child' ? 0.012 : w === 'flora' ? 0.02 : 0 });
  F[`${w}_skL`] = () => panel(b, cl, -10, 100, { ...seams, trim: true, grow: -0.0015 });
  F[`${w}_skR`] = () => panel(b, cl, -100, 10, { ...seams, trim: true, grow: 0.0015 });
}
// Flora at four: cut on the child's pattern, coloured like herself, with two plaits that stand out because nobody has told them not to
{ const b = BUILD.child, brown = hx('#5b3128'), light = hx('#8b513b'), seams = { fold: 0.075, k: 5 };
  F.small_head = () => head(b, hx('#e2b48c'), hx('#4a2a24')); F.small_torso = () => bodice(b, FCOAT, PROF(0.074, 0.068, 0.082), { collar: 0.066, collarH: 0.05, belt: I.umber, beltH: 0.013, buttons: 2 });
  F.small_skB = () => panel(b, FCOAT, 78, 282, { ...seams, droop: 0.012 }); F.small_skL = () => panel(b, FCOAT, -10, 100, { ...seams, trim: true, grow: -0.0015 }); F.small_skR = () => panel(b, FCOAT, -100, 10, { ...seams, trim: true, grow: 0.0015 });
  F.small_hair = () => { const m = new Mesh(), r = b.r; shell(m, r, banded([[-0.5, 1.0, 74, -0.08], [-0.25, 1.1, 64], [0.05, 1.14, 55], [0.25, 1.14, 47], [0.27, 1.14, 0], [0.45, 1.09, 0], [0.62, 0.98, 0], [0.8, 0.8, 0], [0.95, 0.56, 0], [1.05, 0.28, 0], [1.08, 0, 0]], 0.52, 0.66), strands(brown, light, r, 64, 0.52, 0.66), 64);
    for (const s of [-1, 1]) rope(m, Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [s * (0.98 + 0.76 * Math.sin(t * 1.45)) * r, (0.8 - 0.92 * Math.pow(t, 1.4)) * r, (-0.3 - 0.07 * Math.sin(t * Math.PI)) * r] as V3; }), (t) => r * (t < 0.7 ? 0.17 + 0.05 * Math.sin(t * 4.5) : t < 0.79 ? 0.12 : 0.2 * Math.sin((1.02 - t) * 6)), 7, (u, v) => (v > 0.66 && v < 0.8 ? I.coat : Math.sin(u * TAU * 2 + v * 26) > 0.35 ? light : brown)); return m; }; }
F.child_torso = () => bodice(BUILD.child, COAT, PROF(0.074, 0.068, 0.082), { collar: 0.066, collarH: 0.05, rope: true, buttons: 1 });
F.youth_torso = () => bodice(BUILD.youth, COAT, PROF(0.058, 0.049, 0.062), { collar: 0.043, collarH: 0.026, buttons: 3 });
F.woman_torso = () => bodice(BUILD.woman, COAT, PROF(0.056, 0.048, 0.066), { collar: 0.045, collarH: 0.032, belt: hx('#33304f'), beltH: 0.02, buttons: 3 });
F.elder_torso = () => { const m = bodice(BUILD.elder, COAT, PROF(0.072, 0.065, 0.074), { collar: 0.04, collarH: 0.022, belt: hx('#3a3657'), beltH: 0.024 }); return m.merge(shawl(BUILD.elder, I.shawl, I.shawlLo, 0.106, 0.175, 0.112)); };
F.old_torso = () => { const m = bodice(BUILD.old, COAT, PROF(0.066, 0.063, 0.066, ), { collar: 0.038, collarH: 0.02 }); return m.merge(shawl(BUILD.old, I.shawlOld, hx('#6f86b8'), 0.099, 0.175, 0.116)); };
F.flora_torso = () => { const m = bodice(BUILD.flora, FCOAT, PROF(0.057, 0.049, 0.066), { collar: 0.046, collarH: 0.03, belt: I.umber, beltH: 0.013, buttons: 3 });
  rope(m, [[-0.058, 0.158, 0.012], [-0.04, 0.13, 0.054], [0.01, 0.075, 0.066], [0.052, 0.02, 0.045], [0.076, -0.02, 0.01]], 0.0056, 5, flat(I.umber)); rope(m, [[-0.058, 0.158, 0.012], [-0.045, 0.13, -0.044], [0.01, 0.07, -0.062], [0.055, 0.01, -0.044], [0.076, -0.02, -0.01]], 0.0056, 5, flat(I.umber));
  m.box(0.026, 0.055, 0.075, { at: [0.088, -0.078, 0.0], rot: [0, 0, 0.12], color: hx('#7a4c36'), top: hx('#8d5b41') }).box(0.03, 0.028, 0.08, { at: [0.0895, -0.048, 0.0], rot: [0, 0, 0.12], color: I.umber }); return m; };
const ARM: Record<Who, [number, number, number, number]> = { child: [0.036, 0.036, 0.036, 0.05], youth: [0.03, 0.028, 0.027, 0.034], woman: [0.031, 0.03, 0.029, 0.043], elder: [0.03, 0.03, 0.03, 0.04], old: [0.027, 0.027, 0.027, 0.038], flora: [0.031, 0.029, 0.028, 0.036] };
for (const w of Object.keys(BUILD) as Who[]) { const b = BUILD[w], cl = w === 'flora' ? FCOAT : COAT, [a, c, d, e] = ARM[w]; F[`${w}_armU`] = () => sleeveU(b.aU, a, c, cl); F[`${w}_armF`] = () => sleeveF(b.aF, d, e, cl, w === 'child' ? 0.03 : -0.006); }
{ const b = BUILD.child, [a, c, d, e] = ARM.child; F.small_armU = () => sleeveU(b.aU, a, c, FCOAT); F.small_armF = () => sleeveF(b.aF, d, e, FCOAT, 0.03); F.small_thigh = () => leg(b.thigh, 0.026, 0.024, hx('#4a5a55')); F.small_shin = () => leg(b.shin, 0.024, 0.02, hx('#4a5a55')); F.small_boot = () => boot(0.098, 0.031, 0.062, hx('#6b4332'), I.cream); }
F.youth_thigh = () => leg(BUILD.youth.thigh, 0.032, 0.029, I.indigo); F.youth_shin = () => leg(BUILD.youth.shin, 0.029, 0.026, I.indigo, { at: 0.52, c: I.indigoHi, skin: I.skin, r: 0.0165 });
for (const [w, c] of [['child', hx('#3b3a5c')], ['woman', hx('#3a3a62')], ['elder', hx('#41405c')], ['old', hx('#45435a')], ['flora', hx('#4a5a55')]] as [Who, RGB][]) { const b = BUILD[w]; F[`${w}_thigh`] = () => leg(b.thigh, w === 'flora' ? 0.029 : 0.026, w === 'flora' ? 0.027 : 0.024, c); F[`${w}_shin`] = () => leg(b.shin, w === 'flora' ? 0.027 : 0.024, 0.02, c); }
F.child_boot = () => boot(0.098, 0.031, 0.062, hx('#4b3a3c'), hx('#7a5a4a')); F.youth_boot = () => boot(0.088, 0.026, 0.052, hx('#51393a'), I.cream);
F.woman_boot = () => boot(0.09, 0.0265, 0.085, I.boot, hx('#6a4a48')); F.elder_boot = () => boot(0.09, 0.029, 0.07, I.boot, hx('#6a4a48')); F.old_boot = () => boot(0.082, 0.027, 0.055, I.boot, hx('#8a6a5a')); F.flora_boot = () => boot(0.092, 0.027, 0.112, hx('#6b4332'), I.cream);

// ---------------------------------------------------------------- small shared parts
F.c_eye = drawnAt(0.009, () => new Mesh().ball([1, 1, 0.45], { color: hx('#1d1626'), smooth: true, seg: 10 }));
F.c_lash = drawnAt(0.009, () => rope(new Mesh(), [[-1.25, 0.1, 0.1], [-0.6, -0.35, 0.32], [0, -0.48, 0.38], [0.6, -0.35, 0.32], [1.25, 0.1, 0.1]], (t) => 0.3 * (0.55 + 0.45 * Math.sin(t * Math.PI)), 5, flat(hx('#2a1f2e'))));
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
