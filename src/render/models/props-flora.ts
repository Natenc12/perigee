// Growing things. Crowns are few big shapes lit as one mass; the wind has been at all of them.
import { TAU, V3, lerp, norm, rng } from '../../core/math.ts';
import { Col, Mesh, cut } from '../kit.ts';
import { C, UPN, blade, blossom, boulder, cloud, cobble, mixc, pad, post, puff, relight, ribbon, roundFrom, swayUp, tone, warp } from './props-kit.ts';

type Pt = [x: number, y: number, z: number, r: number];
const BARK = '#8b7066', BARKTOP = '#b59a8b';
/** Trunk through points with a radius each. */
const trunk = (m: Mesh, P: Pt[], color: Col = BARK, top: Col = BARKTOP, seg = 6) => m.tube(P.map((p) => [p[0], p[1], p[2]] as V3), P.map((p) => p[3]), seg, { color, top });
const limb = (m: Mesh, a: V3, b: V3, r: number, color: Col = BARK, top: Col = BARKTOP) => m.tube([a, [lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.42), lerp(a[2], b[2], 0.5)], b], [r, r * 0.75, r * 0.4], 4, { color, top });
const PINE = '#42685c', PINETOP = '#86a682';

/** Shore pine: crooked stem, foliage in flat shelves. */
function pine() {
  const m = new Mesh(); trunk(m, [[0.02, -0.15, 0, 0.075], [0, 0.05, 0, 0.055], [-0.035, 0.34, 0.01, 0.043], [0.02, 0.66, -0.01, 0.034], [-0.01, 0.98, 0.01, 0.022], [0.03, 1.2, 0, 0.012]]);
  const S: [V3, number, number, number][] = [[[0.17, 0.47, 0.05], 0.27, 0.12, 0], [[-0.17, 0.6, -0.04], 0.28, 0.13, 1], [[0.12, 0.78, -0.03], 0.25, 0.12, 2], [[-0.07, 0.94, 0.05], 0.23, 0.12, 3], [[0.05, 1.12, 0], 0.17, 0.15, 4]];
  limb(m, [-0.03, 0.32, 0], [0.15, 0.49, 0.05], 0.022); limb(m, [-0.01, 0.46, 0], [-0.16, 0.62, -0.04], 0.022); for (const [at, r, h, s] of S) pad(m, at, r, h, { seed: s + 3, n: 10, tilt: [0, 0, at[0] * -0.5], color: PINE, top: PINETOP, sway: swayUp(0.35, 1.3, 0.35) }); return m;
}
/** Second pine: slimmer, two tops, one bare snag. */
function pineB() {
  const m = new Mesh(); trunk(m, [[0, -0.15, 0, 0.07], [0.02, 0.1, 0, 0.05], [0.05, 0.42, 0.02, 0.038], [0.0, 0.76, 0, 0.028], [0.04, 1.14, 0.02, 0.012]]); limb(m, [0.04, 0.4, 0.02], [-0.16, 0.86, 0.06], 0.026); limb(m, [0.03, 0.3, 0.02], [0.24, 0.4, -0.08], 0.018);
  const S: [V3, number, number, number][] = [[[0.14, 0.62, -0.04], 0.22, 0.11, 0], [[-0.14, 0.74, 0.07], 0.2, 0.1, 1], [[-0.18, 0.9, 0.06], 0.15, 0.12, 2], [[0.07, 0.86, 0.02], 0.22, 0.11, 3], [[0.02, 1.02, 0.01], 0.18, 0.1, 5], [[0.05, 1.16, 0.02], 0.12, 0.13, 6]];
  for (const [at, r, h, s] of S) pad(m, at, r, h, { seed: s + 23, n: 9, tilt: [0, 0, at[0] * -0.4], color: PINE, top: PINETOP, sway: swayUp(0.35, 1.3, 0.35) }); return m;
}
/** Skirts of a spruce; `snow` lays a white coat over each. */
function spruce(snow: boolean, h = 1.3, r0 = 0.36, seed = 1) {
  const m = new Mesh(), q = rng(seed), n = 5; trunk(m, [[0, -0.15, 0, 0.06], [0, 0.3, 0, 0.04], [0.01, h * 0.95, 0, 0.01]], BARK, BARKTOP, 5);
  for (let i = 0; i < n; i++) { const t = i / n, y = 0.2 + (h - 0.36) * t, r = r0 * (1 - t * 0.82) * (0.94 + q() * 0.12), H = (h / n) * 1.32, a0 = q() * 9, N = 9, V: V3[] = [], F: number[][] = [], W: V3[] = [], ox = (q() - 0.5) * 0.04, oz = (q() - 0.5) * 0.04; for (let k = 0; k < N * 2; k++) { const a = a0 + (k / (N * 2)) * TAU, out = k & 1 ? 0.74 : 1, d = k & 1 ? 0.045 : -0.02 - q() * 0.03; V.push([ox + Math.sin(a) * r * out, y + d, oz + Math.cos(a) * r * out]); const wk = (k & 1 ? 0.72 : 0.95) + q() * 0.06; W.push([ox + Math.sin(a) * r * wk, y + H * (1 - wk) + (k & 1 ? 0.05 : 0.02), oz + Math.cos(a) * r * wk]); } V.push([ox, y + H, oz], [ox, y + 0.05, oz]); for (let k = 0; k < N * 2; k++) F.push([k, (k + 1) % (N * 2), N * 2], ...(k & 1 ? [] : [[N * 2 + 1, (k + 1) % (N * 2), k]])); m.poly(V, F, { color: snow ? '#3d5c62' : '#3e6258', top: snow ? '#6f8d8e' : '#7d9f80', sway: swayUp(0.3, 1.3, 0.25) }); if (snow) { const s0 = m.count; W.push([ox, y + H + 0.02, oz]); m.poly(W, Array.from({ length: N * 2 }, (_, k) => [k, (k + 1) % (N * 2), N * 2]), { color: '#dfe6ec', top: '#fdfcf8', sway: swayUp(0.3, 1.3, 0.25) }); relight(m, s0, UPN, 0.5); } }
  return m;
}
/** Leans the way the wind has always blown: toward +Z. */
function pineBent() {
  const m = new Mesh(); trunk(m, [[0, -0.18, -0.06, 0.095], [0.0, 0.04, -0.02, 0.066], [0.03, 0.26, 0.05, 0.052], [0.0, 0.46, 0.2, 0.042], [-0.03, 0.6, 0.42, 0.031], [0.0, 0.72, 0.68, 0.018]]);
  for (const [x, z] of [[0.17, -0.07], [-0.16, -0.05], [0.05, -0.22]]) m.tube([[x * 0.2, 0.09, -0.02], [x * 0.7, 0.05, z * 0.7], [x, -0.06, z]], [0.034, 0.026, 0.014], 4, { color: BARK, top: BARKTOP });
  limb(m, [0.03, 0.3, 0.07], [0.2, 0.52, 0.2], 0.022); limb(m, [0, 0.44, 0.18], [-0.2, 0.58, 0.36], 0.022); limb(m, [0.02, 0.2, 0.02], [0.03, 0.34, -0.2], 0.014);
  const S: [V3, number, number, number, V3][] = [[[0.2, 0.52, 0.27], 0.21, 0.1, 1, [0, 0, 0.5]], [[-0.19, 0.58, 0.44], 0.23, 0.1, 2, [0, 0, 0.55]], [[0.03, 0.66, 0.52], 0.27, 0.12, 3, [0, 0, 0.6]], [[0.0, 0.76, 0.78], 0.22, 0.11, 4, [0, -0.1, 0.7]], [[-0.02, 0.8, 0.52], 0.16, 0.1, 5, [0, 0, 0.5]]];
  for (const [at, r, h, s, w] of S) pad(m, at, r, h, { seed: s + 40, n: 10, squash: 1.15, wind: w, tilt: [0.14, 0, 0], color: PINE, top: PINETOP, sway: swayUp(0.3, 0.9, 0.55) }); return m;
}
/** Weeping willow: a dome that comes down to the ground in strands. */
function willow(v = 0) {
  const m = new Mesh(), r = rng(7 + v * 5), col = '#66875a', top = '#b1c283'; trunk(m, [[0.03, -0.18, 0, 0.12], [0.0, 0.03, 0, 0.088], [-0.04, 0.26, 0.02, 0.074], [0.01, 0.5, 0.0, 0.06], [0.05, 0.7, 0, 0.035]]); limb(m, [-0.03, 0.36, 0.01], [-0.24, 0.74, 0.06], 0.036); limb(m, [0, 0.46, 0], [0.25, 0.78, -0.06], 0.032);
  for (const [at, q, k] of [[[0.02, 0.88, 0], [0.4, 0.3, 0.36], 4], [[-0.24, 0.8, 0.07], [0.27, 0.23, 0.26], 6], [[0.25, 0.8, -0.07], [0.27, 0.23, 0.27], 9]] as [V3, V3, number][]) puff(m, at, q, { seed: k + v, n: 6, color: '#7d9b68', top: '#bccb8c', sway: 0.2, jag: 0.3, low: 0.15 });
  const s0 = m.count, n = 44, B = 18; for (let i = 0; i < B; i++) { const a = (i / B) * TAU, X = Math.sin(a), Z = Math.cos(a), end = 0.26 + 0.13 * ((i * 7) % 5) / 4; ribbon(m, [[X * 0.3, 0.8, Z * 0.26], [X * 0.41, 0.6, Z * 0.36], [X * 0.4, end, Z * 0.35]], (t) => 0.098 * (1 - Math.max(0, t - 0.62) * 1.9), [Z, 0, -X], { color: '#587a53', top: '#93ad72', sway: (y) => Math.max(0.15, Math.min(1, (0.95 - y) * 1.15)) }); } // a curtain behind the strands: with sky between every two of them they were a comb
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU * 2.0 + r() * 0.1, inner = i >= n / 2, k = (inner ? 0.84 : 1) * (0.94 + r() * 0.14), X = Math.sin(a), Z = Math.cos(a), rx = 0.46 * k, rz = 0.4 * k, y0 = 0.82 + r() * 0.07, end = 0.07 + r() * 0.26 + (i % 5 === 0 ? 0.2 : 0), P = (t: number): V3 => { const g = 0.7 + 0.42 * Math.sin(Math.min(1, t * 1.7) * 1.5708); return [X * rx * g, y0 - (y0 - end) * t ** 1.3, Z * rz * g]; }; ribbon(m, [P(0), P(0.5), P(1)], (t) => 0.056 * (1 - t * 0.72) + 0.004, [Z, 0, -X], { color: mixc(col, '#54734f', r() * 0.8), top: mixc(top, '#8fae72', r()), sway: (y) => Math.max(0.15, Math.min(1, (0.95 - y) * 1.15)) }); }
  relight(m, s0, roundFrom([0, -0.25, 0]), 0.9, true); return m;
}
/** Maple crown in shelves of red. Three tempers: red, amber, and one that has dropped half. */
function maple(v = 0) {
  const m = new Mesh(), r = rng(3 + v * 11), [lo, hi]: [Col, Col] = v === 0 ? ['#9c3b30', '#dd7a48'] : v === 1 ? ['#b86a2c', '#f0b455'] : ['#7d2f38', '#bb5146']; trunk(m, [[0, -0.16, 0, 0.085], [0.01, 0.04, 0, 0.058], [-0.03, 0.3, 0.01, 0.05], [0.0, 0.5, 0, 0.038], [0.03, 0.72, 0, 0.022]], '#6b5a5c', '#97837f');
  limb(m, [-0.03, 0.3, 0.01], [-0.28, 0.62, 0.08], 0.03, '#6b5a5c', '#97837f'); limb(m, [-0.01, 0.38, 0], [0.27, 0.66, -0.07], 0.028, '#6b5a5c', '#97837f'); limb(m, [-0.01, 0.42, 0], [0.04, 0.7, 0.24], 0.02, '#6b5a5c', '#97837f');
  const B: [V3, V3][] = v === 2 ? [[[-0.27, 0.62, 0.08], [0.24, 0.15, 0.22]], [[0.02, 0.78, 0], [0.27, 0.2, 0.24]], [[0.25, 0.65, -0.05], [0.19, 0.12, 0.18]]] : [[[-0.3, 0.57, 0.08], [0.29, 0.17, 0.26]], [[0.3, 0.62, -0.07], [0.29, 0.17, 0.27]], [[0.04, 0.6, 0.22], [0.27, 0.15, 0.22]], [[-0.06, 0.74, -0.05], [0.36, 0.2, 0.32]], [[0.09, 0.88, 0.0], [0.25, 0.18, 0.23]]];
  B.forEach(([at, q], i) => puff(m, at, q, { seed: 11 + i + v * 7, n: i === 3 ? 7 : 6, jag: 0.3, color: mixc(lo, hi, i * 0.06), top: mixc(hi, '#ffd08a', i * 0.05), sway: swayUp(0.4, 1.1, 0.4) }));
  const lf = (p: V3, s: number, c: Col, w: number) => { const a = r() * TAU, d: V3 = [Math.sin(a) * s, (r() - 0.5) * s, Math.cos(a) * s], e: V3 = [d[2] * 0.7, s * 0.4, -d[0] * 0.7]; m.poly([[p[0] - d[0], p[1] - d[1], p[2] - d[2]], [p[0] + e[0], p[1] + e[1], p[2] + e[2]], [p[0] + d[0], p[1] + d[1], p[2] + d[2]], [p[0] - e[0], p[1] - e[1], p[2] - e[2]]], [[0, 1, 2, 3]], { color: c, sway: w }); };
  for (let i = 0; i < 12; i++) { const a = r() * TAU, q = 0.96 + r() * 0.24; lf([Math.sin(a) * 0.42 * q, 0.5 + r() * 0.3, Math.cos(a) * 0.34 * q], 0.03, mixc(hi, '#ffcf7e', r() * 0.6), 0.6); } for (let i = 0; i < 5; i++) { const a = r() * TAU, q = 0.12 + r() * 0.4; m.poly([[-0.03, 0.036, 0], [0, 0.036, 0.022], [0.032, 0.038, 0], [0, 0.034, -0.02]].map(([x, y, z]) => [Math.sin(a) * q + x * Math.cos(a) - z * Math.sin(a), y, Math.cos(a) * q + x * Math.sin(a) + z * Math.cos(a)] as V3), [[0, 1, 2, 3]], { color: mixc(lo, hi, r()) }); }
  return m;
}
/** Three pale stems, ticked with black, small loose heads. */
function birch(v = 0) {
  const m = new Mesh(), r = rng(19 + v), st: [number, number, number, number, number][] = v ? [[0, 0, 0.1, 0.03, 1.22], [0.09, 0.07, 0.24, 0.1, 0.92]] : [[0, 0, -0.06, 0.02, 1.25], [0.08, 0.05, 0.22, 0.12, 1.02], [-0.07, 0.04, -0.27, 0.05, 0.9]];
  for (const [x, z, X, Z, h] of st) { m.tube([[x, -0.12, z], [x + (X - x) * 0.25, h * 0.35, z + (Z - z) * 0.3], [X, h, Z]], [0.036, 0.028, 0.01], 5, { color: '#c9c2b6', top: '#f3eee2', emit: 0.1 }); for (let i = 0; i < 6; i++) { const t = 0.08 + i * 0.09 + r() * 0.04, k = t / 0.35, px = t < 0.35 ? lerp(x, x + (X - x) * 0.25, k) : lerp(x + (X - x) * 0.25, X, (t - 0.35) / 0.65), pz = t < 0.35 ? lerp(z, z + (Z - z) * 0.3, k) : lerp(z + (Z - z) * 0.3, Z, (t - 0.35) / 0.65), a = r() * TAU, R = 0.033 - t * 0.014, w = 0.5; m.poly([[px + Math.sin(a - w) * R, h * t, pz + Math.cos(a - w) * R], [px + Math.sin(a + w) * R, h * t + 0.004, pz + Math.cos(a + w) * R], [px + Math.sin(a) * R * 1.12, h * t + 0.02, pz + Math.cos(a) * R * 1.12]], [[0, 1, 2]], { color: '#4a4650' }); } }
  for (const [X, Z, h] of st.map((s) => [s[2], s[3], s[4]])) { const n = h > 1.1 ? 3 : 2; for (let i = 0; i < n; i++) puff(m, [X * (0.9 + i * 0.05) + (r() - 0.5) * 0.13, h - 0.1 - i * 0.18, Z + (r() - 0.5) * 0.13], [0.115 + i * 0.04, 0.19, 0.115 + i * 0.035], { seed: i + h * 10, n: 4, jag: 0.34, low: 0.15, color: '#83985a', top: '#d3cc7c', sway: swayUp(0.4, 1.2, 0.6) }); }
  return m;
}
/** A shrub: a few dark domes grown into one another, and all over them leaves in two greens laid like shingles, each lit as the dome under it is. The variant flowers. */
function bush(v = 0) {
  const m = new Mesh(), r = rng(31 + v * 9), n = v ? 3 : 4, rad = v ? 0.1 : 0.125, a0 = r() * TAU, B: [V3, V3][] = [[[0, 0, 0], v ? [0.155, 0.22, 0.145] : [0.175, 0.265, 0.165]]], far = cut.eps > 0.008, mid = cut.eps > 0.003;
  for (let i = 0; i < n; i++) { const a = a0 + ((i + (r() - 0.5) * 0.4) / n) * TAU, k = 0.86 + r() * 0.34; B.push([[Math.sin(a) * rad, 0, Math.cos(a) * rad], [0.115 * k, 0.16 * k + (i & 1 ? 0.035 : 0), 0.11 * k]]); }
  B.forEach(([at, q], i) => puff(m, at, q, { seed: 31 + i + v * 9, n: (i ? 4 : 5) - +far, jag: 0.1, low: 0.34, round: 0.8, open: true, color: '#42674d', top: i & 1 ? '#76a064' : '#6c945f', sway: swayUp(0, 0.4, 0.2) }));
  /** the outermost skin of all the domes, seen from the root this way */ const skin = (d: V3) => B.reduce((t, [c, q]) => { const u = [0, 1, 2].map((k) => d[k] / q[k]), w = [0, 1, 2].map((k) => -c[k] / q[k]), A = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], H = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], D = H * H - A * (w[0] * w[0] + w[1] * w[1] + w[2] * w[2] - 1); return D > 0 ? Math.max(t, (Math.sqrt(D) - H) / A) : t; }, 0);
  const N = far ? 18 : mid ? 44 : 72, big = (72 / N) ** 0.4, every = far ? 3 : mid ? 5 : 7;
  for (let i = 0; i < N; i++) {
    const h = 0.97 - 1.12 * ((i + 0.5) / N), a = a0 + i * 2.39996 + (r() - 0.5) * 0.3, c = Math.sqrt(1 - h * h), d: V3 = [Math.sin(a) * c, h, Math.cos(a) * c], t = skin(d) * 0.985, P: V3 = [d[0] * t, d[1] * t, d[2] * t];
    if (v && i % every === 1) { blossom(m, [P[0] * 1.06, P[1] * 1.04, P[2] * 1.06], far ? 0.036 : 0.03, 4, { dir: [d[0], d[1] + 0.35, d[2]], color: '#f0ddd2', cup: 0.2, leaf: true, sway: 0.1, heart: far ? undefined : '#d9a25c' }); continue; }
    const o = lerp(0.42, 0.5, h), q = 0.9 - 0.62 * h, g = norm([d[0] * (o - h * q + 0.5 * h) + (r() - 0.5) * 0.75, d[1] * o + c * q, d[2] * (o - h * q + 0.5 * h) + (r() - 0.5) * 0.75]), x = norm([g[2] * d[1] - g[1] * d[2], g[0] * d[2] - g[2] * d[0], g[1] * d[0] - g[0] * d[1]]), L = (0.084 + r() * 0.026) * big, W = 0.031 * big, s0 = m.count, Q = (l: number, w: number): V3 => [P[0] + g[0] * l + x[0] * w, P[1] + g[1] * l + x[1] * w, P[2] + g[2] * l + x[2] * w];
    m.poly([Q(-0.016, 0), Q(L * 0.42, W), Q(L, 0), Q(L * 0.42, -W)], [[0, 1, 2, 3]], { color: i % 3 ? '#5b8656' : '#719b60', top: i % 3 ? '#8bb06b' : '#a9c582', leaf: true, sway: 0.12 }); relight(m, s0, () => [d[0], d[1] + 0.12, d[2]], 0.8);
  } return m;
}
function reeds() {
  const m = new Mesh(), r = rng(13); for (let i = 0; i < 7; i++) { const a = r() * TAU, k = r() * 0.1; blade(m, [Math.sin(a) * k, -0.05, Math.cos(a) * k], [Math.sin(a) * 0.22, 1, Math.cos(a) * 0.22], 0.34 + r() * 0.2, 0.028, { color: '#6f8355', top: '#c0be7c', sway: swayUp(0, 0.5, 0.6), bend: i === 3 ? 0.6 : 0 }); }
  for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.06, z = (r() - 0.5) * 0.08, h = 0.46 + r() * 0.12, l = (i - 1) * 0.04; blade(m, [x, -0.05, z], [l, 0.5, 0], h, 0.012, { color: '#7f8558', top: '#b3a870', sway: swayUp(0, 0.5, 0.5) }); m.tube([[x + (l / 0.5) * (h - 0.12), h - 0.15, z], [x + (l / 0.5) * (h - 0.03), h - 0.05, z]], 0.024, 4, { color: '#6d4a3a', top: '#93684c', sway: swayUp(0, 0.5, 0.5) }); } return relight(m, 0, UPN, 0.6);
}
/** Tuft: a few broad strokes of the brush. Thin blades would print as nothing but ink. */
function tuft(n: number, h: number, w: number, lo: Col, hi: Col, spread: number, seed: number, bend = 0) { const m = new Mesh(), r = rng(seed); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r() * 0.6, mid = i === 0, k = mid ? 0 : w * 0.9; blade(m, [Math.sin(a) * k, -0.03, Math.cos(a) * k], [mid ? 0.08 : Math.sin(a) * spread * (0.7 + r() * 0.6), 1, mid ? 0 : Math.cos(a) * spread * (0.7 + r() * 0.6)], (mid ? 1.12 : 0.72 + r() * 0.3) * h, w, { color: mixc(lo, hi, r() * 0.25), top: hi, sway: swayUp(0, h, 0.35), bend: bend && i & 1 ? bend : 0 }); } return relight(m, 0, UPN, 0.62); }
/** Flowers grow out of a low cushion of leaves, so a clump reads as one shape with bright dots. */
function flowers(v = 0) {
  const m = new Mesh(), r = rng(29 + v * 3), cushion = (x: number, z: number, k: number, lo: Col, hi: Col) => puff(m, [x, -0.01, z], [0.115 * k, 0.1 * k, 0.105 * k], { seed: 3 + v + x * 9, n: 3, jag: 0.3, color: lo, top: hi, sway: 0.05 });
  if (v === 0) { cushion(0, 0, 1, '#557a59', '#86a86c'); for (let i = 0; i < 5; i++) { const a = (i / 4) * TAU + r() * 0.5, k = i === 4 ? 0.01 : 0.075 + r() * 0.045, h = i === 4 ? 0.15 : 0.085 + r() * 0.045, x = Math.sin(a) * k, z = Math.cos(a) * k; blossom(m, [x, h, z], 0.044 + r() * 0.012, 4, { dir: [x * 5, 1, z * 5 + 0.2], color: '#f4ebda', cup: 0.22, heart: '#d9a24a', sway: 0.2, tight: 0.58 }); } }
  else if (v === 1) { cushion(0, 0, 1, '#557a5c', '#84a470'); for (let i = 0; i < 5; i++) { const a = (i / 4) * TAU + r(), k = i ? 0.045 + r() * 0.035 : 0, h = (i ? 0.17 : 0.27) + r() * 0.05, x = Math.sin(a) * k, z = Math.cos(a) * k; m.lathe([[0, 0.03], [0.036, h * 0.5], [0, h]], 4, { at: [x, 0, z], rot: [z * 2, 0, -x * 2], color: '#7f79b8', top: '#cdbfe6', sway: swayUp(0, 0.3, 0.3) }); } relight(m, 0, UPN, 0.5); }
  else { cushion(0, 0, 0.8, '#6f7f5c', '#a5ab7c'); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + r(), k = 0.03 + r() * 0.07, h = 0.13 + r() * 0.08, x = Math.sin(a) * k, z = Math.cos(a) * k; blade(m, [x * 0.7, 0.03, z * 0.7], [x * 0.5, h, z * 0.5], h - 0.03, 0.008, { color: '#8d976c', top: '#b9ba8c', sway: swayUp(0, 0.25, 0.4) }); m.lathe([[0, -0.028], [0.034, 0.004], [0, 0.038]], 4, { at: [x * 1.1, h, z * 1.1], rot: [z * 4, 0, -x * 4], smooth: true, color: '#ded8ca', top: '#fbf8ef', sway: 0.35, emit: 0.08 }); } }
  return m;
}
/** Night flower. Petals are dusk-coloured paper until the instance glows; then they are the brightest thing on the terrace. */
const PETAL = '#8d86a8', PETALTOP = '#b9aebc';
function moonLeaves(m: Mesh, seed: number) { const r = rng(seed); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r() * 0.4, k = 0.15 + r() * 0.06, X = Math.sin(a), Z = Math.cos(a); m.poly([[X * 0.02, 0.01, Z * 0.02], [X * k * 0.55 - Z * 0.05, 0.075, Z * k * 0.55 + X * 0.05], [X * k * 1.1, 0.03, Z * k * 1.1], [X * k * 0.55 + Z * 0.05, 0.075, Z * k * 0.55 - X * 0.05]], [[0, 1, 2], [0, 2, 3]], { color: '#3f6156', top: '#7fa088', sway: 0.05 }); } }
/** petals: n long petals opened by `open` (0 furled … 1 flat). */
function moonPetals(m: Mesh, at: V3, s: number, open: number, n: number, e: number, turn = 0) { for (let i = 0; i < n; i++) { const a = turn + (i / n) * TAU, X = Math.sin(a), Z = Math.cos(a), el = lerp(1.35, 0.22, open), c = Math.cos(el), sn = Math.sin(el), w = lerp(0.36, 0.3, open), P = (l: number, x: number, u = 0): V3 => [at[0] + s * (X * (l * c + u * sn) - Z * x), at[1] + s * (l * sn - u * c), at[2] + s * (Z * (l * c + u * sn) + X * x)]; m.poly([P(0.04, 0), P(0.5, -w, 0.03), P(1, 0, open ? 0.12 : -0.14), P(0.5, w, 0.03), P(0.55, 0, 0.1)], [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], { color: PETAL, top: PETALTOP, emit: e, sway: 0.25 }); } }
function moonflower() {
  const m = new Mesh(); moonLeaves(m, 3); const heads: [V3, number, number, number][] = [[[0.015, 0.25, 0.03], 0.115, 0.45, 6], [[-0.085, 0.165, -0.035], 0.075, 0.2, 5], [[0.09, 0.14, -0.05], 0.06, 0.1, 5]];
  for (const [p, s, o, n] of heads) { m.tube([[p[0] * 0.2, 0, p[2] * 0.2], [p[0] * 0.75, p[1] * 0.6, p[2] * 0.7], p], [0.012, 0.009, 0.011], 3, { color: '#4a6b58', top: '#86a287', sway: swayUp(0, 0.25, 0.25) }); m.lathe([[0.004, -0.02], [s * 0.3, 0.014]], 4, { at: p, color: '#4a6b58', top: '#7f9f80', sway: 0.25 }); moonPetals(m, p, s, o, n, 1, p[0] * 9); }
  m.ball(0.022, { at: [0.015, 0.285, 0.03], seg: 4, color: '#c2a56a', top: '#e8d49a', emit: 1, sway: 0.25 }); return m;
}
/** The opened corolla alone, origin at the flower's throat: dress.ts swells it from nothing as the moon climbs. */
function moonflowerOpen() { const m = new Mesh(); moonPetals(m, [0, 0, 0], 0.17, 0.95, 7, 1); moonPetals(m, [0, 0.012, 0], 0.115, 0.62, 5, 1, 0.4); m.ball(0.024, { at: [0, 0.03, 0], seg: 5, color: '#c2a56a', top: '#e8d49a', emit: 1, sway: 0.25 }); return m; }
function kelp(v = 0) {
  const m = new Mesh(), r = rng(41 + v); const n = v ? 3 : 4; for (let i = 0; i < n; i++) { const a = r() * TAU, k = 0.03 + r() * 0.09, h = (v ? 0.34 : 0.5) + r() * 0.16, X = Math.sin(a), Z = Math.cos(a), lx = (r() - 0.5) * 0.22, P = (t: number): V3 => [X * k * (1 + t) + Math.sin(t * 5 + i) * 0.035 + lx * t * t, -0.04 + h * (t - t * t * 0.18), Z * k * (1 + t) + Math.cos(t * 4 + i) * 0.035 + 0.12 * t * t]; ribbon(m, [0, 0.25, 0.5, 0.78, 1].map(P), (t) => 0.026 * Math.sin(0.35 + t * 2.7) + 0.004, [Z, 0, -X], { color: '#54613c', top: '#a59a55', sway: swayUp(0, 0.5, 1) }); for (let j = 0; j < 3; j++) { const p = P(0.3 + j * 0.22), s = j & 1 ? 1 : -1, l = 0.075; m.poly([p, [p[0] + Z * s * l, p[1] + 0.045, p[2] - X * s * l], [p[0] + Z * s * l * 0.4, p[1] + 0.035, p[2] - X * s * l * 0.4]], [[0, 1, 2]], { color: '#6c7343', top: '#aba35d', sway: 0.6 }); } } relight(m, 0, UPN, 0.5, true); return m;
}
function coral() {
  const m = new Mesh(), r = rng(55), c: Col = '#b07a70', t: Col = '#e3b49b'; const grow = (p: V3, d: V3, l: number, w: number, k: number) => { const q: V3 = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]; m.tube([p, q], [w, w * 0.72], 4, { color: mixc(c, t, (2 - k) * 0.3), top: mixc(c, t, (3 - k) * 0.33) }); if (k > 0) for (const s of k === 2 ? [-1, 0.15, 1] : [-1, 1]) grow(q, norm([d[0] + s * 0.62 + (r() - 0.5) * 0.3, d[1] + 0.25, d[2] + (r() - 0.5) * 0.7]), l * 0.72, w * 0.7, k - 1); }; grow([0, -0.03, 0], [0.05, 1, 0], 0.1, 0.03, 2);
  cloud(m, [0.15, 0.03, 0.08], [0.075, 0.055, 0.075], { seed: 3, seg: 6, noise: 0.3, color: '#8f6f8c', top: '#cdb0be' }); return m;
}
function gardenBed() {
  const m = new Mesh(), r = rng(61); for (const s of [-1, 1]) { m.box(0.86, 0.16, 0.035, { at: [0, -0.08, s * 0.25], rot: [0, s * 0.015, 0], color: C.woodDark, top: C.woodTop }); m.box(0.035, 0.155, 0.5, { at: [s * 0.42, -0.08, 0], color: C.woodDark, top: C.woodTop }); }
  for (const z of [-0.15, 0, 0.15]) m.poly([[-0.4, 0.03, z - 0.075], [0.4, 0.03, z - 0.075], [0.4, 0.075, z], [-0.4, 0.075, z], [-0.4, 0.03, z + 0.075], [0.4, 0.03, z + 0.075]], [[1, 0, 3, 2], [3, 4, 5, 2]], { color: '#5b463f', top: '#7d6153' });
  const bd = m.count; for (let i = 0; i < 4; i++) { const p: V3 = [-0.3 + i * 0.2, 0.08, 0.15]; blossom(m, p, 0.075, 5, { cup: 0.5, tight: 0.75, color: '#6a9070', top: '#b4cf9e' }); m.ball([0.036, 0.034, 0.036], { at: [p[0], 0.11, p[2]], seg: 5, color: '#9cbb86', top: '#d1deaf' }); }
  for (let i = 0; i < 8; i++) blade(m, [-0.34 + i * 0.097, 0.06, 0.0], [(r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7], 0.15 + r() * 0.05, 0.013, { color: '#5f8258', top: '#a5c083', sway: 0.2 });
  for (const x of [-0.27, 0.0, 0.27]) { for (const [dx, dz] of [[-0.06, -0.05], [0.06, -0.05], [0, 0.06]]) blade(m, [x + dx, 0.03, -0.15 + dz], [-dx, 0.42, -dz], 0.44, 0.008, { color: C.wood, top: C.bleach }); for (let k = 0; k < 4; k++) { const y = 0.1 + k * 0.075, a = k * 2.2; m.poly([[x + Math.sin(a) * 0.02, y, -0.15 + Math.cos(a) * 0.02], [x + Math.sin(a + 0.6) * 0.07, y + 0.03, -0.15 + Math.cos(a + 0.6) * 0.07], [x + Math.sin(a) * 0.09, y - 0.02, -0.15 + Math.cos(a) * 0.09]], [[0, 1, 2]], { color: k === 2 ? '#c4694f' : '#73955f', sway: 0.15 }); } } return relight(m, bd, UPN, 0.5);
}
/** Silver crown, twisted double trunk. */
function olive() {
  const m = new Mesh(), b: Col = '#7e6d64', t: Col = '#b3a192'; trunk(m, [[0.03, -0.16, 0, 0.12], [0.0, 0.03, 0.01, 0.085], [-0.07, 0.2, 0.03, 0.062], [-0.03, 0.36, -0.01, 0.05], [-0.14, 0.54, 0.02, 0.03]], b, t); trunk(m, [[0.03, -0.05, -0.02, 0.07], [0.09, 0.18, -0.04, 0.05], [0.07, 0.34, 0.03, 0.04], [0.2, 0.54, -0.02, 0.022]], b, t, 5);
  ([[[-0.21, 0.5, 0.05], [0.26, 0.21, 0.24]], [[0.23, 0.52, -0.03], [0.26, 0.21, 0.24]], [[0.03, 0.48, 0.17], [0.21, 0.17, 0.18]], [[0.02, 0.64, 0], [0.28, 0.22, 0.26]]] as [V3, V3][]).forEach(([at, q], i) => puff(m, at, q, { seed: 71 + i, n: 6, jag: 0.18, color: '#6f8068', top: '#bcc4a0', sway: swayUp(0.4, 0.9, 0.3) })); return m;
}
function sunflower() {
  const m = new Mesh(); for (const [x, z, h, s, l] of [[0, 0, 0.56, 0.115, 0.06], [0.11, -0.05, 0.4, 0.085, 0.1]] as [number, number, number, number, number][]) { m.tube([[x, -0.05, z], [x + l, h, z + 0.04]], [0.015, 0.01], 3, { color: '#5f7d4c', top: '#8ea361', sway: swayUp(0, 0.5, 0.4) }); blossom(m, [x + l, h, z + 0.055], s, 8, { dir: [0.2, 0.75, 1], cup: 0.12, tight: 0.66, color: '#d69a35', top: '#f0c257', sway: 0.4 }); const d = norm([0.2, 0.75, 1]); m.lathe([[s * 0.5, 0], [0, 0.034]], 6, { at: [x + l + d[0] * 0.004, h + d[1] * 0.004, z + 0.055 + d[2] * 0.004], rot: [0.94, 0, -0.17], color: '#5d4034', top: '#85603f', sway: 0.4 }); for (const s2 of [-1, 1]) { const y = h * (0.42 + s2 * 0.1); m.poly([[x + l * 0.3, y, z], [x + s2 * 0.075, y + 0.03, z + 0.03], [x + s2 * 0.14, y - 0.03, z + 0.05], [x + s2 * 0.08, y - 0.02, z - 0.03]], [[0, 1, 2], [0, 2, 3]], { color: '#55784d', top: '#93ab68', sway: 0.2 }); } } return relight(m, 0, () => [0.1, 0.9, 0.35], 0.6);
}
function iceSpike() {
  const m = new Mesh(), r = rng(83); ([[0, 0, 0.62, 0.095, 0.02, 0.05], [0.13, 0.05, 0.4, 0.07, 0.3, 0.1], [-0.12, 0.05, 0.34, 0.065, -0.34, 0.12], [0.03, -0.12, 0.3, 0.06, 0.05, -0.35], [0.06, 0.15, 0.2, 0.05, 0.12, 0.4]] as number[][]).forEach(([x, z, h, w, lx, lz], i) => { const S = 5, a0 = r() * 3, V: V3[] = [], F: number[][] = []; for (const [y, k] of [[-0.08, 0.9], [h * 0.72, 1]]) for (let j = 0; j < S; j++) { const a = a0 + (j / S) * TAU; V.push([x + lx * Math.max(0, y) + Math.sin(a) * w * k, y, z + lz * Math.max(0, y) + Math.cos(a) * w * k * 0.85]); } V.push([x + lx * h + w * 0.3, h, z + lz * h]); for (let j = 0; j < S; j++) { const k = (j + 1) % S; F.push([j, k, S + k, S + j], [S + j, S + k, 2 * S]); } m.poly(V, F, { color: i ? '#8fb4cc' : '#82aac8', top: '#eef6f7' }); });
  m.ball([0.24, 0.06, 0.22], { seg: 7, noise: 0.3, seed: 4, color: '#c5d5e0', top: '#f7f9f8' }); return m;
}
/** A crown of arching fronds, feathered with the knife and folded along the rib: one side of every fold prints lighter than the other. */
function fern() {
  const m = new Mesh(), r = rng(91), n = 9, K = cut.eps > 0.008 ? 3 : cut.eps > 0.003 ? 6 : 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (r() - 0.5) * 0.4, young = i % 3 === 2, l = (young ? 0.12 : 0.2) + r() * 0.045, h = (young ? 0.19 : 0.125) + r() * 0.03, curl = (r() - 0.5) * 0.9, at = (t: number) => a + curl * t * t, P = (t: number): V3 => [Math.sin(at(t)) * l * t, -0.01 + h * Math.sin(t * 2.45), Math.cos(at(t)) * l * t], w = (t: number) => (young ? 0.042 : 0.056) * Math.sin(0.55 + t * 2.35);
    for (const s of [1, -1]) { const V: V3[] = Array.from({ length: K + 1 }, (_, j) => P(0.1 + (0.9 * j) / K)), F: number[][] = [], s0 = m.count; for (let j = 0; j < K; j++) { const t = 0.1 + (0.9 * (j + 1.15)) / K, q = P(Math.min(1.04, t)), b = at(t), k = w(0.1 + (0.9 * j) / K); V.push([q[0] + Math.cos(b) * s * k, q[1] - 0.012, q[2] - Math.sin(b) * s * k]); F.push([j, j + 1, K + 1 + j]); }
      m.poly(V, F, { color: s > 0 ? '#5d8759' : '#3f6549', top: s > 0 ? '#a0bf7b' : '#6d9361', sway: 0.15, leaf: true }); relight(m, s0, () => [Math.cos(a) * s * 0.45, 1, -Math.sin(a) * s * 0.45], 0.85); }
  } return m;
}
/** Heather: a low green cushion under many short upright strokes of purple. From further off the strokes are fewer and broader. */
function heather() {
  const m = new Mesh(), r = rng(95), n = cut.eps > 0.008 ? 11 : cut.eps > 0.003 ? 22 : 38, W = 0.0155 * (38 / n) ** 0.45, hi = (k: number) => 0.056 * (1 - 0.8 * k * k);
  puff(m, [0, 0, 0], [0.168, 0.056, 0.144], { seed: 6, n: 7, jag: 0.16, low: 0.5, open: true, color: '#46614a', top: '#7a8463' });
  for (let i = 0; i < n; i++) { const k = Math.sqrt((i + 0.5) / n), a = i * 2.39996 + r() * 0.5, X = Math.sin(a) * k, Z = Math.cos(a) * k, L = (0.074 + r() * 0.042) * (1 - 0.3 * k), y = hi(k) - 0.014, d = norm([X * 0.7 + (r() - 0.5) * 0.3, 1, Z * 0.7 + (r() - 0.5) * 0.3]), x = norm([d[1], -d[0], 0]), z: V3 = [x[1] * d[2] - x[2] * d[1], x[2] * d[0] - x[0] * d[2], x[0] * d[1] - x[1] * d[0]], P = (t: number, q: number, b: number): V3 => [X * 0.15 + d[0] * L * t + (x[0] * Math.cos(b) + z[0] * Math.sin(b)) * q, y + d[1] * L * t + (x[1] * Math.cos(b) + z[1] * Math.sin(b)) * q, Z * 0.128 + d[2] * L * t + (x[2] * Math.cos(b) + z[2] * Math.sin(b)) * q], b0 = r() * 2;
    const lo: Col = i % 3 ? '#8a5f9b' : '#765a8f', top: Col = i % 4 ? '#c79ac8' : '#e0b6cf'; m.poly([P(0, 0, 0), P(0.42, W, b0), P(0.42, W, b0 + 2.094), P(0.42, W, b0 + 4.189), P(1, 0, 0)], [[2, 1, 4], [3, 2, 4], [1, 3, 4], ...(n > 30 ? [[0, 1, 2], [0, 2, 3], [0, 3, 1]] : [])], { color: lo, top, sway: 0.2 }); }
  return relight(m, 0, UPN, 0.45);
}
function leafLitter() { const m = new Mesh(), r = rng(97); for (let i = 0; i < 14; i++) { const a = r() * TAU, k = 0.02 + r() * 0.24, s = 0.022 + r() * 0.016, b = r() * TAU, y = 0.03 + r() * 0.012, c: V3 = [Math.sin(a) * k, y, Math.cos(a) * k]; m.poly([0, 1, 2, 3].map((j) => [c[0] + Math.sin(b + j * 1.571) * s * (j & 1 ? 0.6 : 1.2), y + (j & 1 ? 0.012 : 0), c[2] + Math.cos(b + j * 1.571) * s * (j & 1 ? 0.6 : 1.2)] as V3), [[0, 1, 2, 3]], { color: mixc('#a4432f', '#e6a04c', r()) }); } return relight(m, 0, UPN, 0.7, true); }
function wrack() { const m = new Mesh(), r = rng(99); for (let i = 0; i < 5; i++) { const a = r() * TAU, l = 0.14 + r() * 0.12, x = (r() - 0.5) * 0.2, z = (r() - 0.5) * 0.12, P = (t: number): V3 => [x + Math.sin(a + t * 1.6) * l * t, 0.03 + 0.012 * Math.sin(t * 9), z + Math.cos(a + t * 1.6) * l * t]; ribbon(m, [P(0), P(0.35), P(0.7), P(1)], (t) => 0.02 * Math.sin(0.5 + t * 2.4), [Math.cos(a + 1), 0, -Math.sin(a + 1)], { color: mixc('#5c5c3c', '#8a7a4a', r()) }); } return relight(m, 0, UPN, 0.7, true); }
void boulder; void post; void tone; void warp;
export const FLORA: Record<string, () => Mesh> = {
  pine, pine_1: pineB, pine_2: () => spruce(false, 1.32, 0.35, 4), pine_bent: pineBent, willow: () => willow(0), willow_1: () => willow(1), maple: () => maple(0), maple_1: () => maple(1), maple_2: () => maple(2), birch: () => birch(0), birch_1: () => birch(1), bush: () => bush(0), bush_1: () => bush(1), reeds,
  grass_tuft: () => tuft(6, 0.115, 0.036, '#6c8f69', '#b3c98f', 0.85, 5), grass_tuft_1: () => tuft(5, 0.085, 0.034, '#6c8f69', '#b3c98f', 1.1, 8), grass_dry: () => tuft(7, 0.15, 0.03, '#a48a52', '#e6cd8c', 0.55, 11, 0.5),
  flowers: () => flowers(0), flowers_1: () => flowers(1), flowers_2: () => flowers(2), moonflower, moonflower_open: moonflowerOpen, kelp: () => kelp(0), kelp_1: () => kelp(1), coral, garden_bed: gardenBed, olive, sunflower, snow_pine: () => spruce(true, 1.25, 0.37, 1), snow_pine_1: () => spruce(true, 0.86, 0.3, 9), ice_spike: iceSpike, fern, heather, leaf_litter: leafLitter, wrack,
};
