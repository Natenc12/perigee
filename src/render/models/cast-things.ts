// The things she touches: lamps, the hearth, her boat, pontoons, moon-blossom, sluice gates.
import { TAU, V3, clamp, fbm, lerp, sat, smooth } from '../../core/math.ts';
import { Mesh, drawnAt } from '../kit.ts';
import { Paint, RGB, flat, hx, mixc, ring, rope, shade, sheet, turned } from './cast-kit.ts';
import { INK } from './cast-figures.ts';
type Lib = Record<string, () => Mesh>;
const F: Lib = {}, I = INK;
const iron = hx('#454a63'), ironHi = hx('#6a7190'), stone = hx('#b8b5b6'), stoneLo = hx('#8a8894'), wood = hx('#8d6a4d'), woodHi = hx('#a98360'), woodLo = hx('#5f4638'), glass = hx('#ffdf9e');
/** Four- or n-sided prism ring turned so a flat faces +Z. */
const sq = (y: number, half: number, n = 4): V3[] => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * TAU, k = half / Math.cos(Math.PI / n); return [Math.sin(a) * k, y, Math.cos(a) * k]; });
/** Faceted solid through polygon rings. */
const block = (m: Mesh, rows: V3[][], c: (j: number) => RGB, emit = 0) => { const n = rows[0].length; for (let j = 0; j < rows.length - 1; j++) { const F0: number[][] = []; for (let i = 0; i < n; i++) F0.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]); m.poly([...rows[j], ...rows[j + 1]], F0, { color: c(j), emit }); } m.poly(rows[0], [Array.from({ length: n }, (_, i) => n - 1 - i)], { color: c(0), emit }); m.poly(rows[rows.length - 1], [Array.from({ length: n }, (_, i) => i)], { color: c(rows.length - 2) }); return m; };

// ---------------------------------------------------------------- lamps. Each has a body and a separate glass so the glass can be tinted when dark.
// They are looked for from high up, so all three are built the same way: panes that widen upward and close in a pale sloping shoulder, and an iron cap too
// small to hide it. Seen from the moon each is a light ring round a dark dot; nothing else on the planets is.
export const FLAME_Y: Record<string, number> = { post: 0.615, stone: 0.32, shrine: 0.4, light: 2.1 };
/** Top of each lamp as drawn, for whoever has to hit one. */
export const LAMP_TOP: Record<string, number> = { post: 0.86, stone: 0.535, shrine: 0.64, light: 2.62 };
const iron2 = hx('#33364b'), paper = hx('#ffe2a6');
/** The shade: rings of [y, half width, half depth], n-sided, and the ribs along its corners. */
const shadeRings = (S: [number, number, number?][], n: number) => S.map(([y, x, z = x]) => sq(y, 1, n).map((p) => [p[0] * x, y, p[2] * z] as V3));
const ribs = (m: Mesh, S: [number, number, number?][], n: number, r: number, c: RGB) => { const R0 = shadeRings(S, n); for (let i = 0; i < n; i++) rope(m, R0.map((q) => [q[i][0] * 1.015, q[i][1], q[i][2] * 1.015] as V3), r, 4, flat(c)); };
const POST: [number, number][] = [[0.539, 0.054], [0.662, 0.09], [0.738, 0.05]], STONE: [number, number][] = [[0.241, 0.08], [0.347, 0.116], [0.417, 0.056]], SHRINE: [number, number, number][] = [[0.323, 0.09, 0.078], [0.432, 0.124, 0.108], [0.5, 0.07, 0.056]];
F.lp_post = () => { const m = new Mesh();
  block(m, [sq(-0.12, 0.105, 6), sq(0.035, 0.1, 6), sq(0.04, 0.078, 6), sq(0.075, 0.07, 6)], (j) => (j === 1 ? stoneLo : stone));
  turned(m, [[0.046, 0.07], [0.043, 0.095], [0.026, 0.115], [0.022, 0.16], [0.03, 0.165], [0.03, 0.178], [0.019, 0.19], [0.0165, 0.44], [0.027, 0.448], [0.027, 0.46], [0.018, 0.47], [0.018, 0.5], [0.034, 0.525], [0.056, 0.533], [0.056, 0.54]], 10, (_u, v) => (Math.floor(v * 14) % 5 === 4 ? ironHi : iron));
  rope(m, [[-0.085, 0.425, 0], [0.085, 0.425, 0]], 0.0075, 6, flat(iron)); for (const s of [-1, 1]) m.ball(0.0125, { at: [s * 0.085, 0.425, 0], color: ironHi, smooth: true, seg: 7 });
  ribs(m, POST, 4, 0.0066, iron2); block(m, [sq(0.734, 0.054), sq(0.742, 0.062), sq(0.751, 0.06), sq(0.782, 0.028), sq(0.79, 0.033), sq(0.8, 0.028), sq(0.812, 0.012)], (j) => (j === 1 || j === 4 ? ironHi : iron2)); m.ball([0.014, 0.017, 0.014], { at: [0, 0.824, 0], color: ironHi, smooth: true, seg: 8 }); m.cone(0.007, 0.03, 6, { at: [0, 0.835, 0], color: iron }); return m; };
F.lp_post_g = () => block(new Mesh(), shadeRings(POST, 4), () => paper, 1);
/** The low one, for paths and cliff tops: a paper lantern on a short stone post. The post is half as wide as what it carries and a good deal paler than sand, or from above there is only a lamp's head, lying about. */
F.lp_stone = () => { const m = new Mesh(), P = (y: number, h: number) => sq(y, h, 6), mo = hx('#7f8f78'), postHi = hx('#cfccca');
  block(m, [P(-0.12, 0.125), P(0.022, 0.12), P(0.045, 0.092)], (j) => (j ? stone : stoneLo)); block(m, [P(0.04, 0.05), P(0.11, 0.04), P(0.2, 0.042), P(0.212, 0.056)], (j) => (j ? postHi : mo)); block(m, [P(0.21, 0.07), P(0.224, 0.094), P(0.24, 0.09)], (j) => (j ? stone : stoneLo));
  for (const [a, y, r] of [[0.4, 0.05, 0.1], [2.6, 0.045, 0.104], [4.4, 0.052, 0.094]]) m.ball([0.034, 0.012, 0.024], { at: [Math.sin(a) * r, y, Math.cos(a) * r], rot: [0, a, 0], color: mo, seg: 6 });
  ribs(m, STONE, 6, 0.0062, iron2);
  block(m, [P(0.413, 0.062), P(0.422, 0.074), P(0.431, 0.071), P(0.461, 0.03), P(0.469, 0.02)], (j) => (j === 1 ? ironHi : iron2)); turned(m, [[0.013, 0.467], [0.0215, 0.482], [0.0215, 0.493], [0.013, 0.505], [0.0001, 0.533]], 8, flat(ironHi)); return m; };
F.lp_stone_g = () => block(new Mesh(), shadeRings(STONE, 6), () => paper, 1);
/** The wayside one: a paper house on four legs under a scrap of roof, with a straw rope round it. */
F.lp_shrine = () => { const m = new Mesh(), w = hx('#7a5b46'), wl = hx('#96735a'), rf = hx('#414a69'), rh = hx('#6d79a0');
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.box(0.022, 0.4, 0.022, { at: [x * 0.082, -0.1, z * 0.07], color: w, taper: 0.92 });
  m.box(0.2, 0.014, 0.018, { at: [0, 0.13, 0.07], color: wl }).box(0.2, 0.014, 0.018, { at: [0, 0.13, -0.07], color: wl }).box(0.24, 0.022, 0.21, { at: [0, 0.285, 0], color: wl }); m.box(0.215, 0.018, 0.185, { at: [0, 0.305, 0], color: w });
  ribs(m, SHRINE, 4, 0.0075, w); const R0 = shadeRings(SHRINE, 4), on = (k: number, t: number, i: number): V3 => { const a = R0[k][i], b = R0[k + 1][i]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }; // lattice: one bar down the middle of each pane, one round at half height
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, half = (p: V3, q: V3): V3 => [(p[0] + q[0]) * 0.508, (p[1] + q[1]) / 2, (p[2] + q[2]) * 0.508]; rope(m, [half(R0[0][i], R0[0][j]), half(R0[1][i], R0[1][j]), half(R0[2][i], R0[2][j])], 0.0042, 4, flat(w)); rope(m, [on(0, 0.55, i), on(0, 0.55, j)].map((p) => [p[0] * 1.012, p[1], p[2] * 1.012] as V3), 0.0042, 4, flat(w)); }
  m.box(0.15, 0.014, 0.122, { at: [0, 0.496, 0], color: wl }).gable(0.2, 0.1, 0.172, { at: [0, 0.518, 0], color: rf, flare: 0.75, thick: 0.018 }).box(0.228, 0.018, 0.026, { at: [0, 0.612, 0], color: rh }); m.box(0.13, 0.07, 0.012, { at: [0, 0.505, 0], color: w, taper: [0.2, 1] });
  for (const x of [-0.114, 0.114]) m.box(0.012, 0.028, 0.032, { at: [x, 0.608, 0], color: I.cream });
  // a straw rope and two folded papers
  rope(m, [[-0.122, 0.446, 0.106], [-0.06, 0.42, 0.119], [0, 0.412, 0.12], [0.06, 0.42, 0.119], [0.122, 0.446, 0.106]], (t) => 0.007 + 0.004 * Math.sin(t * Math.PI), 6, (u, v) => (Math.sin(v * 60 + u * TAU) > 0.2 ? I.rope : I.creamLo));
  for (const x of [-0.058, 0.058]) for (let i = 0; i < 3; i++) m.poly([[x - 0.009 + (i & 1) * 0.008, 0.412 - i * 0.02, 0.122], [x + 0.009 + (i & 1) * 0.008, 0.412 - i * 0.02, 0.122], [x + 0.009 + (i & 1) * 0.008, 0.392 - i * 0.02, 0.122 + (i & 1) * 0.004], [x - 0.009 + (i & 1) * 0.008, 0.392 - i * 0.02, 0.122 + (i & 1) * 0.004]], [[3, 2, 1, 0]], { color: '#fffdf4' });
  return m; };
F.lp_shrine_g = () => block(new Mesh(), shadeRings(SHRINE, 4), () => paper, 1);
/** Lens drum for the great lamp; sits inside the lantern room. */
F.lp_great = () => turned(new Mesh(), [[0.05, -0.1], [0.075, -0.07], [0.09, -0.03], [0.094, 0], [0.09, 0.03], [0.075, 0.07], [0.05, 0.1]], 12, flat(glass, 1), { crisp: true });
/** Home's own fire, by the door: a wide iron basket on three bowed legs, never to be mistaken for a lamp that wants lighting. Coals at y 0.2. */
F.hearth = () => { const m = new Mesh(), rust = hx('#5a4650'), log = hx('#7a5642');
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.2, r = 0.2 + 0.018 * Math.sin(i * 2.3); m.ball([0.042, 0.026, 0.036], { at: [Math.sin(a) * r, 0.006, Math.cos(a) * r], rot: [0, a, 0], color: i & 1 ? stoneLo : stone, seg: 6, noise: 0.5, seed: i }); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5, s = Math.sin(a), c = Math.cos(a); rope(m, [[s * 0.165, -0.03, c * 0.165], [s * 0.14, 0.035, c * 0.14], [s * 0.095, 0.1, c * 0.095], [s * 0.1, 0.16, c * 0.1]], 0.0095, 5, flat(iron)); }
  turned(m, [[0.03, 0.098], [0.085, 0.106], [0.122, 0.142], [0.13, 0.172], [0.12, 0.172], [0.105, 0.15], [0.0001, 0.148]], 14, (_u, v) => (v > 0.55 ? iron2 : iron));
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, s = Math.sin(a), c = Math.cos(a); rope(m, [[s * 0.127, 0.165, c * 0.127], [s * 0.147, 0.232, c * 0.147]], 0.0062, 4, flat(iron)); }
  rope(m, Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * TAU; return [Math.sin(a) * 0.147, 0.232, Math.cos(a) * 0.147] as V3; }), 0.0085, 5, flat(ironHi));
  for (const [a, t] of [[0.3, 0.05], [1.5, 0.075], [2.5, 0.06]]) { const s = Math.sin(a), c = Math.cos(a); rope(m, [[-s * 0.105, 0.17, -c * 0.105], [s * 0.1, 0.18 + t, c * 0.1]], 0.02, 6, (_u, v) => (v > 0.85 ? hx('#d9b98c') : v < 0.4 ? rust : log)); } return m; };
F.hearth_coals = () => { const m = new Mesh(); m.lathe([[0.112, 0.15], [0.08, 0.186], [0, 0.2]], 9, { color: '#ff7a34', emit: 0.95 }); for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 0.03 + 0.008 * i; m.ball([0.024, 0.018, 0.022], { at: [Math.sin(a) * r, 0.186 - r * 0.22, Math.cos(a) * r], color: i & 1 ? '#ffb45a' : '#ff8f40', emit: 1, seg: 5 }); } return m; };
/** Flora at four, asleep on a mat by the fire: her yellow coat over her, her knees drawn up, her head on her arm. Face toward +Z. Yellow enough to be found from as far off as the whole island is seen, for somebody is going to be told about her. */
F.sleeper = () => { const m = new Mesh(), y = I.mustard, hi = I.mustardHi, hair = hx('#4a2a24'), s = { smooth: true };
  m.ball([0.3, 0.016, 0.17], { at: [0.01, 0.012, 0], color: I.indigo, seg: 14, ...s }); m.ball([0.27, 0.017, 0.142], { at: [0.01, 0.015, 0], color: I.indigoHi, seg: 14, ...s }); m.ball([0.088, 0.03, 0.082], { at: [-0.18, 0.036, 0.005], color: I.cream, seg: 10, ...s });
  m.ball([0.15, 0.085, 0.1], { at: [-0.01, 0.066, -0.012], color: y, emit: 0.3, seg: 14, ...s }); m.ball([0.12, 0.078, 0.1], { at: [0.115, 0.056, 0.0], color: y, emit: 0.3, seg: 14, ...s }); m.ball([0.085, 0.056, 0.066], { at: [0.095, 0.05, 0.088], color: hi, emit: 0.3, seg: 12, ...s });
  rope(m, [[-0.12, 0.105, 0.052], [-0.03, 0.125, 0.058], [0.06, 0.112, 0.07], [0.15, 0.088, 0.066]], 0.0075, 5, flat(I.mustardLo)); rope(m, [[-0.1, 0.07, 0.07], [-0.06, 0.05, 0.12], [-0.13, 0.044, 0.13]], 0.026, 7, flat(hi)); m.ball(0.021, { at: [-0.145, 0.05, 0.13], color: I.skin, seg: 8, ...s });
  for (const [x, z] of [[0.2, 0.075], [0.225, 0.035]]) m.ball([0.032, 0.026, 0.04], { at: [x, 0.036, z], color: '#6b4332', seg: 8, ...s });
  m.ball([0.078, 0.074, 0.078], { at: [-0.185, 0.102, 0.012], color: '#e2b48c', emit: 0.12, seg: 14, ...s }); m.ball([0.087, 0.083, 0.08], { at: [-0.194, 0.11, -0.012], color: hair, seg: 14, ...s }); m.ball([0.034, 0.026, 0.034], { at: [-0.262, 0.1, -0.05], color: hair, seg: 9, ...s });
  for (const x of [-0.206, -0.16]) rope(m, [[x - 0.013, 0.098, 0.084], [x, 0.093, 0.0885], [x + 0.013, 0.098, 0.084]], 0.0042, 4, flat(hair)); return m; };
/** Where its flames stand. */
export const HEARTH_Y = 0.255;

// ---------------------------------------------------------------- the boat: two summers' work, 1.1 long, bow toward +Z
const hull = (s: number) => ({ z: lerp(-0.53, 0.55, s), hb: s < 0.42 ? lerp(0.128, 0.2, Math.sin((s / 0.42) * Math.PI * 0.5)) : 0.2 * Math.pow(Math.max(0, 1 - Math.pow((s - 0.42) / 0.58, 2.3)), 0.8), sheer: 0.17 + (s > 0.42 ? 0.085 * Math.pow((s - 0.42) / 0.58, 2) : 0.03 * Math.pow((0.42 - s) / 0.42, 2)), keel: 0.022 * Math.pow(Math.max(0, 0.42 - s) / 0.42, 2) + 0.055 * Math.pow(Math.max(0, s - 0.7) / 0.3, 2) });
/** Point on the hull: s stern→bow, q keel→gunwale. */
const hullPt = (s: number, q: number, out: number, side: number): V3 => { const h = hull(s), x = h.hb * Math.sin(Math.min(1, q * 1.06) * Math.PI * 0.5) ** 0.85, y = lerp(h.keel, h.sheer, Math.pow(q, 1.55)); return [side * Math.max(0.004, x + out * (0.3 + 0.7 * q)), y - out * (1 - q) * 0.8, h.z + (q - 1) * 0.045 * Math.pow(s, 5) * 1.4]; };
F.boat = () => { const m = new Mesh(), S = 22, K = 5, tar = hx('#3d3550'), plank = hx('#c08d58'), plankLo = hx('#a37345'), top = hx('#4c8793'), inn = hx('#cfa06c'), innLo = hx('#a87a50');
  for (const side of [1, -1]) {
    const col = (i: number) => (side > 0 ? 1 - i / S : i / S), rows: V3[][] = []; for (let k = 0; k < K; k++) { const q0 = k / K, q1 = (k + 1) / K; rows.push(Array.from({ length: S + 1 }, (_, i) => hullPt(col(i), q0, 0.0085, side)), Array.from({ length: S + 1 }, (_, i) => hullPt(col(i), q1, 0.0025, side))); }
    // carve each strake separately so the laps stay sharp
    for (let k = 0; k < K; k++) sheet(m, [rows[k * 2], rows[k * 2 + 1]], (u) => { const s = side > 0 ? 1 - u : u; if (k < 2) return shade(tar, k ? 1.12 : 1); if (k === 4) return top; if (k === 3 && side > 0 && s > 0.3 && s < 0.48) return hx('#e8cf9c'); return (Math.floor(s * 3.2 + k * 0.4) + k) & 1 ? plank : plankLo; }, { closed: false });
    for (let k = 1; k < K; k++) sheet(m, [rows[k * 2], rows[k * 2 - 1]].reverse(), flat(shade(tar, 0.7)), { closed: false });
    const inside = [0, 0.3, 0.6, 1].map((q) => Array.from({ length: S + 1 }, (_, i) => { const p = hullPt(col(i), q, -0.011, side); return p; })); sheet(m, inside, (_u, v) => (v > 0.6 ? inn : innLo), { closed: false, flip: true });
    rope(m, Array.from({ length: S + 1 }, (_, i) => { const p = hullPt(i / S, 1, -0.002, side); return [p[0], p[1] + 0.004, p[2]] as V3; }), 0.0105, 6, flat(I.cream), { flat: 0.8 });
    for (const s of [0.2, 0.36, 0.52, 0.68, 0.82]) rope(m, [0.35, 0.6, 0.85, 1].map((q) => hullPt(s, q, -0.012, side)), 0.0065, 5, flat(woodLo));
    const t = hullPt(0.445, 1, 0, side); for (const dz of [-0.014, 0.014]) m.box(0.009, 0.036, 0.009, { at: [t[0], t[1], t[2] + dz], color: woodLo });
  }
  const T0: V3[] = [], n = 7; for (let k = 0; k <= n; k++) T0.push(hullPt(0, k / n, 0.004, 1)); for (let k = n; k >= 0; k--) T0.push(hullPt(0, k / n, 0.004, -1)); m.poly(T0, [T0.map((_, i) => i).reverse()], { color: '#4c8793' }); m.poly(T0.map((p) => [p[0] * 0.96, p[1], p[2] + 0.014] as V3), [T0.map((_, i) => i)], { color: '#cfa06c' });
  rope(m, [[-0.13, 0.202, -0.527], [0, 0.206, -0.53], [0.13, 0.202, -0.527]], 0.011, 6, flat(I.cream));
  rope(m, [[0, 0.03, -0.52], [0, 0, -0.3], [0, -0.002, 0], [0, 0.012, 0.28], [0, 0.055, 0.42], [0, 0.13, 0.505], [0, 0.262, 0.556], [0, 0.285, 0.56]], (t) => 0.011 + 0.003 * t, 7, flat(woodLo));
  // floorboards above the waterline, thwarts, a coil of rope, and the step for a lantern pole in the bow
  for (let i = -2; i <= 2; i++) { const w = [0.7, 0.92, 1, 0.92, 0.7][i + 2]; m.box(0.052, 0.008, 0.78 * w, { at: [i * 0.056, 0.084, -0.06], color: (i & 1 ? plankLo : plank) as RGB }); }
  for (const [s, y] of [[0.13, 0.142], [0.575, 0.138], [0.8, 0.156]]) { const h = hull(s); m.box(h.hb * 1.88, 0.013, 0.082, { at: [0, y, h.z], color: hx('#dbb27c') }); }
  for (let r = 0; r < 3; r++) rope(m, Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TAU; return [0.075 + Math.sin(a) * (0.036 - r * 0.006), 0.096 + r * 0.011, -0.36 + Math.cos(a) * (0.036 - r * 0.006)] as V3; }), 0.0062, 5, flat(I.rope));
  m.box(0.05, 0.022, 0.05, { at: [0, 0.155, 0.41], color: woodLo }); return m; };
/** Outline of the open top, just under the gunwale: used to keep the sea out of the bilge. */
export const boatLid = (): V3[] => { const L: V3[] = [], n = 14; for (let i = 0; i <= n; i++) { const p = hullPt(0.015 + (i / n) * 0.965, 0.97, -0.012, 1); L.push([p[0], p[1] - 0.006, p[2]]); } for (let i = n; i >= 0; i--) { const p = L[i]; L.push([-p[0], p[1], p[2]]); } return L; };
/** Oar: handle end at 0, blade tip at 0.62, along +Y; blade broad in X. */
F.oar = () => { const m = new Mesh(), c = hx('#d9b88a'); rope(m, [[0, 0, 0], [0, 0.03, 0], [0, 0.18, 0], [0, 0.46, 0]], (t) => (t < 0.3 ? 0.0065 : 0.0072), 6, (_u, v) => (v < 0.3 ? woodLo : c)); return sheet(m, [[0.44, 0.007], [0.475, 0.018], [0.53, 0.027], [0.6, 0.029], [0.622, 0.024]].map(([y, w]) => ring(y, w, 0.0052, 10)), (_u, v) => (v > 0.5 ? I.coat : c), { hi: [...I.coat] }); };

// ---------------------------------------------------------------- pontoon
F.rf_plank = () => { const m = new Mesh(); return sheet(m, [[-0.034, 0.96], [-0.004, 1], [0, 0.97]].map(([y, k]) => [[0.5, 0.049], [0.5, -0.049], [-0.5, -0.049], [-0.5, 0.049]].map(([x, z]) => [x, y, z * k] as V3)), (_u, v) => (v < 0.5 ? hx('#7c5f49') : hx('#c9a477')), { lo: hx('#5f4638'), hi: hx('#c9a477') }); };
F.rf_beam = () => new Mesh().box(0.045, 0.05, 1, { at: [0, -0.084, 0], color: '#6e5240' });
F.rf_edge = () => new Mesh().box(0.03, 0.03, 1, { at: [0, -0.004, 0], color: '#a9815b' });
F.rf_barrel = () => { const m = new Mesh(), P: [number, number][] = [[0.062, -0.13], [0.074, -0.075], [0.08, 0], [0.074, 0.075], [0.062, 0.13]], rows = P.map(([r, z]) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z] as V3; })); sheet(m, rows, (u, _v) => (Math.floor(u * 12) & 1 ? hx('#9a6a48') : hx('#835740')), { lo: hx('#6b4a38'), hi: hx('#6b4a38') }); for (const z of [-0.085, 0.085]) rope(m, Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * TAU; return [Math.cos(a) * 0.0735, Math.sin(a) * 0.0735, z] as V3; }), 0.0062, 5, flat(iron)); return m; };
F.rf_bollard = () => { const m = new Mesh(); turned(m, [[0.026, -0.03], [0.024, 0.085], [0.034, 0.09], [0.034, 0.105], [0.0001, 0.112]], 9, flat(woodLo)); for (let k = 0; k < 3; k++) rope(m, Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * TAU; return [Math.sin(a) * 0.029, 0.028 + k * 0.012, Math.cos(a) * 0.029] as V3; }), 0.0066, 5, flat(k & 1 ? I.creamLo : I.rope)); return m; };
F.rf_pile = () => turned(new Mesh(), [[0.026, 0], [0.026, 0.1], [0.0265, 0.1005], [0.0265, 0.2]], 9, (_u, v) => (v < 0.4 ? hx('#5f4a42') : I.cream));
F.rf_cap = () => turned(new Mesh(), [[0.034, -0.004], [0.036, 0.014], [0.0001, 0.046]], 9, flat(I.coatLo));
F.rf_ring = () => rope(new Mesh(), Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * TAU; return [Math.sin(a) * 0.038, 0, Math.cos(a) * 0.038] as V3; }), 0.0075, 6, flat(iron));
/** Rope or chain piece along +Y 0..1. */
F.c_rope = () => rope(new Mesh(), [[0, -0.02, 0], [0, 0.5, 0], [0, 1.02, 0]], 0.0075, 6, flat(I.rope));

// ---------------------------------------------------------------- moon-blossom
/** One great petal: root at the origin, reaching 1 along +X, nearly flat so it can be walked on. */
const petal = (paint: Paint, wide: number, cup: number, tip: number) => { const nU = 12, nV = 10; return sheet(new Mesh(), Array.from({ length: nU + 1 }, (_, i) => { const u = i / nU, w = wide * Math.pow(Math.sin(Math.PI * Math.pow(lerp(0.035, 1, u), tip)), 0.75) + (u < 0.1 ? 0.05 : 0); return Array.from({ length: nV + 1 }, (_, j) => { const v = (j / nV) * 2 - 1; return [u + 0.05 * u * (1 - v * v), cup * v * v * Math.sin(Math.PI * u) + 0.05 * Math.sin(u * Math.PI) - 0.07 * u * u + 0.012 * Math.cos(v * 9) * u, -v * w] as V3; }); }), paint, { closed: false }); };
F.bl_petal = drawnAt(0.35, () => petal((u, v) => { const q = Math.abs(u * 2 - 1), e = 0.05 + 0.2 * (1 - v) ** 2; if (q > 0.8) return [...hx('#cfa5bf'), 0.04]; if (q < 0.1 && v < 0.8) return [...hx('#c9b3a8'), e]; if (Math.abs(q - 0.45) < 0.1 && v < 0.6 && v > 0.16) return [...hx('#d8cdd6'), e]; return [...mixc(hx('#d0dab8'), hx('#e6e2ea'), smooth(0.05, 0.42, v)), e]; }, 0.46, 0.07, 0.72));
F.bl_leaf = drawnAt(0.35, () => petal((u, v) => (Math.abs(u * 2 - 1) < 0.12 ? hx('#a9c79a') : Math.abs(u * 2 - 1) > 0.8 ? hx('#345e52') : v > 0.5 ? hx('#5f8f72') : hx('#4a7763')), 0.4, 0.05, 0.62));
F.bl_vine = () => { const m = new Mesh(); for (let k = 0; k < 3; k++) rope(m, Array.from({ length: 9 }, (_, i) => { const t = i / 8, a = (t + k / 3) * TAU; return [Math.sin(a) * 0.014, -0.03 + t * 1.06, Math.cos(a) * 0.014] as V3; }), 0.0125, 6, flat([hx('#64896a'), hx('#50745c'), hx('#7da07a')][k])); return m; };
F.bl_bud = () => { const m = new Mesh(); rope(m, [[0, 0, 0], [0.004, -0.05, 0.002], [0, -0.09, 0]], 0.0042, 5, flat(hx('#4b6b55'))); turned(m, [[0.0001, -0.2], [0.012, -0.178], [0.029, -0.138], [0.031, -0.108], [0.018, -0.076], [0.0001, -0.066]], 10, (u, v) => (v < 0.45 ? [...(Math.sin(u * TAU * 5 + v * 9) > 0 ? hx('#f0dfe8') : hx('#d3b4cf')), 0.5] : hx('#54785f'))); return m; };
/** The small open flowers along the edge: six petals and a lit heart. */
F.bl_star = () => { const m = new Mesh(); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU, c = Math.cos(a), s = Math.sin(a); const at = (r: number, w: number, y: number): V3 => [s * r + c * w, y, c * r - s * w]; sheet(m, [[at(0.008, 0.006, 0.004), at(0.008, 0, 0.002), at(0.008, -0.006, 0.004)], [at(0.036, 0.0165, 0.02), at(0.036, 0, 0.012), at(0.036, -0.0165, 0.02)], [at(0.062, 0.0125, 0.026), at(0.064, 0, 0.02), at(0.062, -0.0125, 0.026)], [at(0.084, 0.001, 0.018), at(0.086, 0, 0.017), at(0.084, -0.001, 0.018)]].reverse(), (_u, v) => (v > 0.66 ? [...hx('#f6e59a'), 0.7] : [...hx('#fbf4f4'), 0.35]), { closed: false }); } m.ball([0.011, 0.012, 0.011], { at: [0, 0.014, 0], color: '#ffe89a', emit: 1, smooth: true, seg: 7 }); return m; };
/** The old stock the vine grows from, one on each bank: a knotted crown in a rosette of broad leaves. Path runs toward +Z. */
F.bl_root = () => { const m = new Mesh(), g1 = hx('#4f7f66'), g2 = hx('#3a6455'), rib = hx('#a3c796');
  const blade = (a: number, L: number, W: number, up: number, tone: number) => { const c = Math.cos(a), s = Math.sin(a), rows = Array.from({ length: 9 }, (_, i) => { const t = i / 8, w = W * Math.pow(Math.sin(Math.PI * Math.pow(lerp(0.06, 1, t), 0.7)), 0.8) + 0.002, r = 0.03 + L * t * (1 - 0.12 * t), y = 0.02 + up * Math.sin(t * 2.5) - 0.07 * t * t; return Array.from({ length: 7 }, (_, j) => { const v = (j / 6) * 2 - 1, y2 = y + 0.22 * W * (v * v) * Math.sin(t * Math.PI) + 0.004 * Math.cos(v * 9) * t; return [s * r + c * w * v, y2, c * r - s * w * v] as V3; }); });
    sheet(m, rows, (u) => (Math.abs(u - 0.5) < 0.09 ? rib : Math.abs(u - 0.5) > 0.4 ? shade(g2, tone) : shade(Math.abs(u - 0.32) < 0.06 || Math.abs(u - 0.68) < 0.06 ? g2 : g1, tone)), { closed: false }); };
  for (const [a, L, W, up, k] of [[2.55, 0.2, 0.058, 0.075, 0.9], [3.6, 0.22, 0.062, 0.085, 1.0], [1.45, 0.21, 0.056, 0.07, 1.05], [4.85, 0.2, 0.058, 0.08, 0.95], [0.75, 0.15, 0.042, 0.045, 1.1], [5.55, 0.15, 0.042, 0.05, 1.12], [3.08, 0.14, 0.045, 0.13, 1.15]]) blade(a, L, W, up, k);
  turned(m, [[0.05, -0.05], [0.058, 0.0], [0.05, 0.035], [0.03, 0.055], [0.0001, 0.062]], 12, (u, v) => (Math.sin(u * TAU * 3 + v * 5) > 0.25 ? hx('#6d8a63') : hx('#4b6350')));
  for (const [x, z, s, k] of [[0.085, 0.03, 1, 1.15], [-0.09, 0.0, -1, 1.0], [0.02, -0.07, -1, 0.75]]) rope(m, Array.from({ length: 22 }, (_, i) => { const t = i / 21, a = Math.max(0, t - 0.3) / 0.7 * TAU * 1.5, q = 0.036 * k * (1 - Math.max(0, t - 0.3) * 1.15); return [x * (0.25 + 0.75 * Math.min(1, t * 3)) + s * (0.036 * k - q * Math.cos(a)), 0.02 + 0.14 * k * Math.min(1, t / 0.3) + q * Math.sin(a), z] as V3; }), (t) => 0.0078 * (1 - t * 0.55), 6, flat(hx('#7fae7c')));
  return m; };

// ---------------------------------------------------------------- sluice
/** Gate board: top edge at y 0 running down to −1, 0.1 along X, unit thick along Z. */
F.sl_board = () => { const m = new Mesh(); m.box(0.095, 1, 1, { at: [0, -1, 0], color: '#8f6c50', top: '#a07a58' }); return m; };
F.sl_tread = () => new Mesh().box(0.094, 0.02, 1.06, { at: [0, -0.014, 0], color: '#c39a6c' });
F.sl_strap = () => new Mesh().box(1, 0.034, 1.045, { at: [0, -0.034, 0], color: '#4b4f66' });
F.sl_pier = () => { const m = new Mesh(); block(m, [sq(-0.5, 0.1), sq(0.02, 0.095), sq(0.03, 0.075)], () => stone); m.box(0.1, 0.62, 0.12, { at: [0, 0, 0], color: '#6d5241', taper: 0.94 }); m.box(0.125, 0.05, 0.145, { at: [0, 0.6, 0], color: '#574034' }).box(0.09, 0.035, 0.1, { at: [0, 0.65, 0], color: hx('#a52c26'), taper: 0.5 }); for (const y of [0.18, 0.44]) m.box(0.108, 0.026, 0.128, { at: [0, y, 0], color: iron }); return m; };
/** Wheel post: a drum on a frame. The wheel lies flat so it can be turned from any side. */
F.sl_post = () => { const m = new Mesh(); block(m, [sq(-0.1, 0.1, 8), sq(0.03, 0.095, 8), sq(0.04, 0.075, 8)], () => stoneLo); turned(m, [[0.04, 0.03], [0.034, 0.08], [0.03, 0.12]], 10, flat(woodLo)); turned(m, [[0.05, 0.1], [0.054, 0.104], [0.054, 0.114], [0.036, 0.118], [0.036, 0.19], [0.054, 0.194], [0.054, 0.204], [0.05, 0.21]], 12, (_u, v) => (v > 0.35 && v < 0.65 ? I.rope : iron)); for (let k = 0; k < 4; k++) rope(m, Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * TAU; return [Math.sin(a) * 0.04, 0.128 + k * 0.016, Math.cos(a) * 0.04] as V3; }), 0.0085, 5, flat(k & 1 ? I.creamLo : I.rope)); turned(m, [[0.02, 0.2], [0.017, 0.3]], 8, flat(iron)); return m; };
export const WHEEL = { y: 0.305, r: 0.118 };
F.sl_wheel = () => { const m = new Mesh(), r = WHEEL.r; rope(m, Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * TAU; return [Math.sin(a) * r, 0, Math.cos(a) * r] as V3; }), 0.0105, 7, (_u, v) => (Math.floor(v * 24) % 4 === 0 ? I.cream : hx('#c5402e'))); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; rope(m, [[0, 0.004, 0], [Math.sin(a) * r, 0, Math.cos(a) * r]], 0.0068, 5, flat(iron)); } turned(m, [[0.022, -0.014], [0.024, 0], [0.018, 0.016], [0.0001, 0.02]], 9, flat(ironHi)); rope(m, [[0, 0, r], [0, 0.03, r], [0, 0.052, r]], (t) => 0.006 + 0.005 * t, 7, flat(woodHi)); return m; };
/** The moon as she lies in a puddle, in seven slats, so that she can be stirred: a disc of radius 1 on the ground, seen from +Z. And what falls out of somebody's hands who has tried to pick her up. */
export const SLATS = 7;
for (let j = 0; j < SLATS; j++) F['mm_' + j] = () => { const m = new Mesh(), n = 14, q = 3, X = (z: number) => Math.sqrt(Math.max(0, 1 - z * z)), Z = (i: number) => -1 + (2 * (j + i / q)) / SLATS, cell = (z0: number, z1: number, u0: number, u1: number, k: number, y: number, c: string, e: number) => m.poly([[u0 * X(z0) * k, y, z0 * k], [u0 * X(z1) * k, y, z1 * k], [u1 * X(z1) * k, y, z1 * k], [u1 * X(z0) * k, y, z0 * k]], [[0, 1, 2, 3]], { color: c, emit: e });
  for (let i = 0; i < q; i++) { const z0 = Z(i), z1 = Z(i + 1), z = (z0 + z1) / 2; cell(z0, z1, -1, 1, 1.13, -0.005, '#2f3558', 0.1); /* (a line of ink round her, as round anything: beside a lamp she would else be one more bright place in the water) */ for (let k = 0; k < n; k++) { const u0 = (k / n) * 2 - 1, u1 = ((k + 1) / n) * 2 - 1, u = ((u0 + u1) / 2) * X(z), sea = Math.hypot((u + 0.3) * 1.1, z + 0.32) < 0.36 || Math.hypot(u - 0.24, (z + 0.12) * 1.25) < 0.3 || Math.hypot((u + 0.12) * 0.8, z - 0.34) < 0.2; cell(z0, z1, u0, u1, 1, 0, sea ? '#8e94b6' : '#ece9de', 0.5); } } return m; };
F.mm_drop = () => { const m = new Mesh(); m.ball([0.007, 0.0105, 0.007], { color: '#dfe9f5', emit: 0.5, smooth: true, seg: 6 }); return m; };
export const THINGS: Lib = F;
void clamp; void sat; void woodHi; void stoneLo;
