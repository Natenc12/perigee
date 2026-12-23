// The whale: 2.8 long, modelled whole and then sawn into slices that ride a bending spine.
// Snout toward +Z, belly resting on y = 0.
import { DEG, TAU, V3, fbm, lerp, norm, mad, rng, sat, smooth } from '../../core/math.ts';
import { Mesh } from '../kit.ts';
import { flat, hx, mixc, rope, shade, sheet, turned } from './cast-kit.ts';
type Lib = Record<string, () => Mesh>;
const F: Lib = {};
const back = hx('#2b3669'), backHi = hx('#4a5e98'), belly = hx('#e4e6e2'), groove = hx('#93a0bd'), dark = hx('#1b2348');
/** z, half-width, height above axis, depth below, axis height */
const P: number[][] = [[-1.06, 0.034, 0.062, 0.058, 0.29], [-0.92, 0.052, 0.088, 0.08, 0.288], [-0.7, 0.104, 0.126, 0.118, 0.284], [-0.45, 0.176, 0.166, 0.168, 0.278], [-0.2, 0.244, 0.2, 0.216, 0.272], [0.05, 0.294, 0.226, 0.25, 0.27], [0.3, 0.326, 0.24, 0.27, 0.272], [0.55, 0.334, 0.236, 0.272, 0.274], [0.78, 0.31, 0.21, 0.262, 0.276], [0.98, 0.262, 0.166, 0.238, 0.278], [1.14, 0.204, 0.118, 0.2, 0.28], [1.27, 0.136, 0.074, 0.148, 0.284], [1.36, 0.072, 0.042, 0.088, 0.288], [1.4, 0.003, 0.003, 0.006, 0.286]];
const at = (z: number, k: number) => { let j = 0; while (j < P.length - 2 && P[j + 1][0] < z) j++; const p = P[Math.max(0, j - 1)][k], a = P[j][k], b = P[j + 1][k], c = P[Math.min(P.length - 1, j + 2)][k], t = sat((z - P[j][0]) / (P[j + 1][0] - P[j][0])); return j > P.length - 4 ? lerp(a, b, Math.sqrt(1 - (1 - t) ** 2) * 0.5 + t * 0.5) : a + 0.5 * t * (b - p + t * (2 * p - 5 * a + 4 * b - c + t * (3 * (a - b) + c - p))); };
export const axisY = (z: number) => at(z, 4);
/** height of the back above the belly at z */
export const backY = (z: number) => at(z, 4) + at(z, 2);
const NA = 72;
/** surface point; a = 0 straight down, positive toward +X */
const skin = (z: number, a: number, k = 1): V3 => { const c = Math.cos(a), s = Math.sin(a), ry = c < 0 ? at(z, 2) : at(z, 3), rx = at(z, 1) * (1 - 0.06 * Math.max(0, -c) ** 2); const pl = Math.abs(a) < 70 * DEG && z > -0.12 ? 1 : 0; return [s * rx * k, at(z, 4) - c * ry * k * (1 - 0.02 * pl), z]; };
const SL = 14, ROWS = SL * 2 + 1, Z0 = -1.06, Z1 = 0.62, HR = 15;
const zs = [...Array.from({ length: ROWS }, (_, j) => lerp(Z0, Z1, j / (ROWS - 1))), ...Array.from({ length: HR }, (_, j) => lerp(Z1, 1.4, Math.pow((j + 1) / HR, 0.86)))];
/** slice centres along the spine; the head is one piece about its joint */
export const SPINE = Array.from({ length: SL }, (_, i) => zs[i * 2 + 1]); export const HEAD_Z = Z1; export const SLICES = SL;
// Columns run so that outward faces come out right with rows going toward the snout.
const body = () => zs.map((z) => Array.from({ length: NA }, (_, i) => { const a = ((i / NA) * TAU + Math.PI) % TAU - Math.PI, g = Math.abs(a) < 80 * DEG && z > -0.1 && z < 1.3 && i & 1 ? 0.972 : 1; return skin(z, a, g); }));
const paint = (u: number, _v: number, p: V3) => {
  let a = u * TAU; if (a > Math.PI) a -= TAU; const z = p[2], e = Math.abs(a) / DEG, w = fbm(p[0] * 5 + 9, p[1] * 5, z * 4, 2), lim = lerp(40, 92, smooth(-0.9, 0.35, z)) + (z > 0.7 ? 0 : w * 14) - 13 * smooth(0.98, 0.84, z) * smooth(0.6, 0.72, z) + 10 * smooth(1.1, 1.35, z), i = Math.round(u * NA);
  const under = mixc(mixc(belly, groove, 0.12), groove, i & 1 && z > -0.14 + w * 0.2 && z < 1.32 ? 0.85 : 0), m = fbm(p[0] * 6 + 3, p[1] * 6, z * 3.4, 2), over = mixc(shade(back, 1 + 0.16 * smooth(120, 170, e)), backHi, 0.85 * smooth(0.2, 0.3, m) * smooth(lim, lim + 20, e));
  return e < lim ? under : e < lim + 5 ? groove : over;
};
let cache: V3[][] | null = null; const grid = () => (cache ??= body());
for (let i = 0; i < SL; i++) F['wh_' + i] = () => { const m = new Mesh(), j0 = Math.max(0, i * 2 - 1), j1 = Math.min(ROWS + 1, i * 2 + 3); sheet(m, grid(), paint, { crisp: false, j0, j1, org: [0, axisY(SPINE[i]), SPINE[i]], lo: null, hi: null });
  // knuckles down the tail stock, and the small hooked fin that gives him his hump
  if (SPINE[i] < -0.45) { const z = SPINE[i]; m.ball([0.016, 0.018, 0.05], { at: [0, at(z, 2) * 0.97, 0], color: back, smooth: true, seg: 8 }); }
  return m; };
/** Dorsal hump; origin on the back. */
F.wh_hump = () => { const m = new Mesh(), S: [number, number, number, number][] = [[-0.05, 0.1, 0.26, 0.03], [0.0, 0.082, 0.21, 0.02], [0.028, 0.056, 0.155, 0.0], [0.05, 0.036, 0.1, -0.03], [0.07, 0.02, 0.055, -0.066], [0.084, 0.008, 0.024, -0.094], [0.087, 0.0002, 0.0004, -0.104]]; return sheet(m, S.map(([y, rx, rz, cz]) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * TAU; return [Math.sin(a) * rx, y, cz + Math.cos(a) * rz] as V3; })), (u, v) => (v > 0.55 && Math.abs(u - 0.5) > 0.3 ? backHi : back)); };
const barnacle = (m: Mesh, p: V3, n: V3, s: number) => { rope(m, [mad(p, n, -0.004), mad(p, n, 0.013 * s)], (t) => 0.0125 * s * (1 - 0.42 * t), 7, flat(hx('#e9e1cf'))); rope(m, [mad(p, n, 0.0125 * s), mad(p, n, 0.0142 * s)], 0.0044 * s, 5, flat(hx('#4b4a5c'))); };
const out = (z: number, a: number): V3 => norm([Math.sin(a) / Math.max(0.05, at(z, 1)), -Math.cos(a) / Math.max(0.05, Math.cos(a) < 0 ? at(z, 2) : at(z, 3)), 0.6 * smooth(0.8, 1.4, z)]);
export const EYE: { z: number; a: number } = { z: 0.86, a: 103 * DEG };
export const eyeAt = (side: number): V3 => { const p = skin(EYE.z, EYE.a * side, 1.0); return [p[0], p[1] - axisY(HEAD_Z), p[2] - HEAD_Z]; };
F.wh_head = () => { const m = new Mesh(), o: V3 = [0, axisY(HEAD_Z), HEAD_Z], rel = (p: V3): V3 => [p[0], p[1] - o[1], p[2] - o[2]], r = rng(5);
  sheet(m, grid(), paint, { crisp: false, j0: ROWS - 2, j1: ROWS + HR - 1, org: o, lo: null, hi: null });
  for (const s of [-1, 1]) {
    // the long mouth, turned down and then up at the corner, below the eye
    const M: [number, number][] = [[1.395, 104], [1.34, 103], [1.24, 101], [1.12, 96], [1.0, 88], [0.9, 79], [0.82, 75], [0.75, 77], [0.7, 85]]; const cr = (k: number, t: number) => { const j = Math.min(M.length - 2, Math.floor(t)), f = t - j, g = (i: number) => M[Math.max(0, Math.min(M.length - 1, i))][k]; return g(j) + 0.5 * f * (g(j + 1) - g(j - 1) + f * (2 * g(j - 1) - 5 * g(j) + 4 * g(j + 1) - g(j + 2) + f * (3 * (g(j) - g(j + 1)) + g(j + 2) - g(j - 1)))); };
    rope(m, Array.from({ length: 33 }, (_, i) => { const t = (i / 32) * (M.length - 1); return rel(skin(cr(0, t), s * cr(1, t) * DEG, 1.004)); }), (t) => 0.0085 * (1 - 0.4 * t), 5, flat(dark));
    // brow and pouch round the eye
    const arc = (r0: number, h: number, a0: number, a1: number, th: number, c: number[]) => rope(m, Array.from({ length: 11 }, (_, i) => { const t = lerp(a0, a1, i / 10) * DEG; return rel(skin(EYE.z + Math.cos(t) * r0, s * (EYE.a + Math.sin(t) * h * DEG), 1.0)); }), (t) => th * (0.35 + 0.65 * Math.sin(t * Math.PI)), 6, flat(c as [number, number, number]));
    arc(0.052, 13.5, 8, 172, 0.0105, shade(back, 1.25)); arc(0.044, 10, 200, 340, 0.006, groove); arc(0.07, 19, 215, 325, 0.0045, shade(back, 0.75));
    for (const [z, a] of [[1.3, 126], [1.2, 122], [1.09, 121], [0.98, 124], [1.25, 146], [1.12, 143], [0.99, 146]]) m.ball([0.0135, 0.011, 0.0135], { at: rel(skin(z, s * a * DEG, 1.0)), color: backHi, smooth: true, seg: 7 });
    for (let i = 0; i < 9; i++) { const z = 1.2 + r() * 0.15, a = s * (30 + r() * 52) * DEG; barnacle(m, rel(skin(z, a)), out(z, a), 0.7 + r() * 0.7); }
    for (let i = 0; i < 4; i++) { const z = 0.93 + r() * 0.13, a = s * (124 + r() * 16) * DEG; barnacle(m, rel(skin(z, a)), out(z, a), 0.6 + r() * 0.5); }
  }
  // blowhole
  for (const s of [-1, 1]) rope(m, [[0.012 * s, at(0.86, 2) + axisY(0.86) - o[1] + 0.002, 0.8 - o[2]], [0.02 * s, at(0.82, 2) + axisY(0.82) - o[1] + 0.001, 0.72 - o[2]]], 0.0065, 5, flat(dark)); return m; };
F.wh_eye = () => { const m = new Mesh(); m.ball([0.0215, 0.0205, 0.0215], { color: '#14122a', smooth: true, seg: 12 }); m.ball(0.0062, { at: [0.0, 0.0085, 0.0165], color: '#ffffff', emit: 0.6, smooth: true, seg: 6 }); return m; };
/** Lid: closes down over the eye as it is turned about X. Eye faces +Z here. */
F.wh_lid = () => { const m = new Mesh(), n = 12; return sheet(m, [0, 0.33, 0.66, 1].map((t) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(-95, 95, i / n) * DEG, b = lerp(8, 84, t) * DEG; return [Math.sin(a) * Math.cos(b) * 0.0262, Math.sin(b) * 0.0262, Math.cos(a) * Math.cos(b) * 0.0262] as V3; })), flat(shade(back, 1.1)), { closed: false }); };
/** Fins lie along +X (port) or −X; root at the origin, leading edge toward +Z. */
const fin = (side: number, L: number, chord: number, sweep: number, tipUp: number, warts: boolean, under: number[]) => { const m = new Mesh(), n = 12, r = rng(side > 0 ? 11 : 12), rows: V3[][] = [];
  for (let j = 0; j <= n; j++) { const t = j / n, c = chord * (t < 0.12 ? lerp(0.72, 0.95, t / 0.12) : 0.95 * Math.pow(1 - Math.pow((t - 0.12) / 0.88, 2.2), 0.55)) + 0.002, x = side * t * L, z = -sweep * t * t, y = tipUp * t * t; const th = c * 0.12 + 0.004; const lead = warts ? 0.011 * Math.sin(t * 34) * (t > 0.1 ? 1 : 0) : 0; const pts: V3[] = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * TAU, q = Math.cos(a), f = Math.sin(a); return [x, y + f * th * (q > 0 ? 1 : 0.55 + 0.45 * Math.sqrt(1 - q * q)), z + q * c * 0.5 + (q > 0.7 ? lead : 0)] as V3; }); rows.push(side > 0 ? pts.reverse() : pts); }
  sheet(m, rows, (u, v) => { const f = side > 0 ? 1 - u : u; const top = f < 0.5; return top ? (v > 0.9 ? groove : (f < 0.1) ? backHi : back) : v > 0.86 ? shade(back, 1.1) : under; });
  if (warts) for (let i = 0; i < 6; i++) { const t = 0.3 + r() * 0.6, c = chord * 0.95 * Math.pow(1 - Math.pow((t - 0.12) / 0.88, 2.2), 0.55); barnacle(m, [side * t * L, tipUp * t * t, -sweep * t * t + c * 0.48], norm([0, 0.25, 1]), 0.6 + r() * 0.5); }
  return m; };
F.wh_finL = () => fin(1, 0.74, 0.2, 0.3, -0.05, true, belly); F.wh_finR = () => fin(-1, 0.74, 0.2, 0.3, -0.05, true, belly);
/** Flukes hinge at the end of the stock and trail toward −Z; modelled with root chord running fore and aft. */
const fluke = (s: number) => { const m = new Mesh(), n = 12, rows: V3[][] = []; for (let j = 0; j <= n; j++) { const t = j / n, lead = lerp(0.1, -0.25, Math.pow(t, 1.25)) - 0.03 * t, trail = -0.13 - 0.1 * Math.sin(t * Math.PI * 0.8) + 0.05 * Math.exp(-t * 14) - 0.03 * Math.sin(t * 40) * 0.2 - (t > 0.6 ? 0.1 * (t - 0.6) : 0), th = 0.019 * (1 - t * 0.8), x = s * t * 0.43; const c = Math.max(0.003, (lead - Math.min(lead - 0.004, trail)) / 2), mid = lead - c; const pts = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU; return [x, Math.sin(a) * th + 0.03 * t * t, mid + Math.cos(a) * c] as V3; }); rows.push(s > 0 ? pts.reverse() : pts); }
  return sheet(m, rows, (u, v, p) => { const f = s > 0 ? 1 - u : u; if (f < 0.5) return f > 0.42 || v > 0.92 ? groove : f < 0.1 ? backHi : back; const w = fbm(p[0] * 16 + 4, p[2] * 16, 2, 2); return v > 0.88 || f > 0.92 ? shade(back, 1.05) : w > 0.18 ? groove : belly; }); };
F.wh_flukeL = () => fluke(1); F.wh_flukeR = () => fluke(-1);
export const WHALE_PARTS: Lib = F; void turned;
