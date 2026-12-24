// Joinery shared by every prop: the hamlet's roofs, walls and windows; chiselled stone; foliage; clinker hulls.
// Colours are chosen a step lighter and warmer than the finished print: moonlight takes both away.
import { TAU, V3, cross, fbm, lerp, norm, rng, sub } from '../../core/math.ts';
import { Col, Mesh, Opt, cut } from '../kit.ts';

export type RGB = [number, number, number];
export const rgb8 = (c: Col): RGB => { if (typeof c !== 'string') return c; const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mixc = (a: Col, b: Col, t: number): RGB => { const A = rgb8(a), B = rgb8(b); return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]; };
export const tone = (c: Col, k: number): RGB => rgb8(c).map((x) => Math.max(0, Math.min(255, x * k))) as RGB;

/** The hamlet's paint shelf. */
export const C = {
  lime: '#e3d8c2', limeTop: '#f1e8d4', limeLow: '#c3b8a6', limeLine: '#cabda7',
  tar: '#514b58', tarTop: '#6c6470', tarLine: '#3a3643',
  roof: '#434b69', roofTop: '#6a7391', roofLow: '#353c58', barge: '#7d7280', bargeDark: '#3c394a',
  wood: '#94867c', woodTop: '#b0a294', woodDark: '#645a62', woodDeep: '#3f3a46', bleach: '#c9bfae', bleachTop: '#e2d9c6',
  stone: '#8c8d99', stoneTop: '#b7b5b6', stoneDark: '#6c6e7e', stoneLine: '#595c6e',
  iron: '#434655', ironTop: '#666a7a', bronze: '#8f7a52', bronzeTop: '#c4aa72', rope: '#c4ab80', cloth: '#e7dfce',
  lit: '#a4622b', litTop: '#cf9a52', ink: '#2b2a38',
  oxide: '#8c4a40', teal: '#4c7379', ochre: '#c2954f', turf: '#5f7d52', turfTop: '#8ba566',
  leaf: '#4f7358', leafTop: '#86a874', moss: '#7c8f63',
} as const;

// ------------------------------------------------------------------ mesh after-work
/** Move every vertex from index `from` on. */
export function warp(m: Mesh, f: (x: number, y: number, z: number) => V3, from = 0) { for (let i = from; i < m.count; i++) { const q = f(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]); m.p[i * 3] = q[0]; m.p[i * 3 + 1] = q[1]; m.p[i * 3 + 2] = q[2]; } return m; }
/** Blend normals toward a field, so many small pieces take the light as one printed mass. `turn` (single-sided leaves and ribbons only) also winds each triangle to agree with the field. */
export function relight(m: Mesh, from: number, f: (p: V3) => V3, k: number, turn = false) {
  const { p, n, c } = m, at = (i: number): V3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], swap = (a: number[], w: number, i: number, j: number) => { for (let q = 0; q < w; q++) { const t = a[i * w + q]; a[i * w + q] = a[j * w + q]; a[j * w + q] = t; } };
  for (let t = from; t < m.count; t += 3) {
    const g = cross(sub(at(t + 1), at(t)), sub(at(t + 2), at(t))); let d = 0;
    for (let i = t; i < t + 3; i++) { const e = norm(f(at(i))), v = norm([lerp(n[i * 4] / 127, e[0], k), lerp(n[i * 4 + 1] / 127, e[1], k), lerp(n[i * 4 + 2] / 127, e[2], k)]); d += g[0] * e[0] + g[1] * e[1] + g[2] * e[2]; n[i * 4] = v[0] * 127; n[i * 4 + 1] = v[1] * 127; n[i * 4 + 2] = v[2] * 127; }
    if (turn && d < 0) { swap(p, 3, t + 1, t + 2); swap(n, 4, t + 1, t + 2); swap(c, 4, t + 1, t + 2); }
  }
  return m;
}
export const roundFrom = (c: V3) => (p: V3): V3 => { const d = sub(p, c); return Math.hypot(...d) < 1e-4 ? [0, 1, 0] : d; };
export const UPN = (): V3 => [0, 1, 0];
/** Wind weight that grows with height between a and b. */
export const swayUp = (a: number, b: number, k = 1) => (y: number) => Math.max(0, Math.min(1, (y - a) / (b - a))) * k;

// ------------------------------------------------------------------ flat work: everything a carver would cut into a wall
export interface Face { at: V3; ry?: number }
/** Rectangle on a wall face: x across, y up, `off` proud of the wall. */
export const rect = (m: Mesh, f: Face, x: number, y: number, w: number, h: number, off: number, color: Col, o: Opt = {}) =>
  m.poly([[x - w / 2, y, off], [x + w / 2, y, off], [x + w / 2, y + h, off], [x - w / 2, y + h, off]], [[0, 1, 2, 3]], { ...o, color, at: f.at, rot: [0, f.ry ?? 0, 0] });
export const flat = (m: Mesh, f: Face, pts: [number, number][], off: number, color: Col, o: Opt = {}) =>
  m.poly(pts.map(([x, y]) => [x, y, off] as V3), [pts.map((_, i) => i)], { ...o, color, at: f.at, rot: [0, f.ry ?? 0, 0] });
/** Five-sided box (no bottom), for the hundred little posts and boards. */
export const post = (m: Mesh, w: number, h: number, d: number, o: Opt & { taper?: number } = {}) => {
  const t = o.taper ?? 1, a = w / 2, b = d / 2;
  return m.poly([[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a * t, h, -b * t], [a * t, h, -b * t], [a * t, h, b * t], [-a * t, h, b * t]], [[7, 6, 5, 4], [3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4]], o);
};
/** Square beam between two points (4 sides, open ends unless capped by others). */
export const beam = (m: Mesh, a: V3, b: V3, w: number, o: Opt = {}, seg = 4) => m.tube([a, b], w * (seg === 4 ? 0.707 : 0.55), seg, o);

/** Small many-paned window. (x,y) = bottom centre on the face. */
export function pane(m: Mesh, f: Face, x: number, y: number, w: number, h: number, o: { cols?: number; rows?: number; frame?: Col; bar?: Col; lit?: number; arch?: boolean; sill?: Col | null; shut?: Col; low?: Col; top?: Col } = {}) {
  const { cols = 2, rows = 2, frame = C.woodDark, lit = 0.95, bar = tone(frame, 0.8), low = C.lit, top = C.litTop } = o, b = Math.min(0.022, w * 0.16);
  if (o.arch) { const n = 5, A = (r: number, y1: number): [number, number][] => [[x - r, y], [x + r, y], ...Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [x + Math.cos(a) * r, y1 + Math.sin(a) * r] as [number, number]; })]; flat(m, f, A(w / 2 + b, y + h - w / 2), 0.005, frame); flat(m, f, A(w / 2, y + h - w / 2), 0.011, low, { top, emit: lit }); }
  else { rect(m, f, x, y - b, w + b * 2, h + b * 2, 0.005, frame); rect(m, f, x, y, w, h, 0.011, low, { top, emit: lit }); }
  for (let i = 1; i < cols; i++) rect(m, f, x - w / 2 + (w * i) / cols, y, 0.012, h, 0.017, bar);
  for (let i = 1; i < rows; i++) rect(m, f, x, y + (h * i) / rows - 0.005, w, 0.011, 0.0175, bar);
  if (o.sill !== null) { const s = new Mesh(); post(s, w + b * 4, 0.022, 0.05, { color: o.sill ?? tone(frame, 1.12) }); m.merge(s, { at: at2(f, x, y - b - 0.012, 0.012), rot: [0, f.ry ?? 0, 0] }); }
  if (o.shut) for (const s of [-1, 1]) { rect(m, f, x + s * (w * 0.78 + b), y - b, w * 0.44, h + b * 2, 0.014, o.shut, { top: tone(o.shut, 1.2) }); rect(m, f, x + s * (w * 0.78 + b), y + h * 0.5, w * 0.44, 0.014, 0.019, tone(o.shut, 0.7)); }
}
/** Point on a face in mesh space. */
export const at2 = (f: Face, x: number, y: number, z: number): V3 => { const c = Math.cos(f.ry ?? 0), s = Math.sin(f.ry ?? 0); return [f.at[0] + x * c + z * s, f.at[1] + y, f.at[2] - x * s + z * c]; };
export function door(m: Mesh, f: Face, x: number, y: number, w: number, h: number, o: { color?: Col; frame?: Col; step?: boolean; light?: boolean } = {}) {
  const { color = C.teal, frame = C.woodDark } = o;
  rect(m, f, x, y, w + 0.05, h + 0.03, 0.006, frame); rect(m, f, x, y, w, h, 0.012, tone(color, 0.86), { top: tone(color, 1.14) });
  for (const k of [-0.18, 0.17]) rect(m, f, x + w * k, y + 0.005, 0.007, h - 0.01, 0.017, tone(color, 0.62)); for (const k of [0.2, 0.76]) rect(m, f, x, y + h * k, w, 0.016, 0.0175, tone(color, 0.66));
  rect(m, f, x + w * 0.34, y + h * 0.46, 0.018, 0.03, 0.022, C.bronzeTop); if (o.light) rect(m, f, x, y + h * 0.62, w * 0.42, h * 0.2, 0.02, C.lit, { top: C.litTop, emit: 0.95 });
  if (o.step !== false) { const s = new Mesh(); post(s, w * 1.5, 0.2, 0.13, { color: C.stone, top: C.stoneTop, taper: 0.94 }); m.merge(s, { at: at2(f, x + 0.005, y - 0.195, 0.05), rot: [0, (f.ry ?? 0) + 0.04, 0] }); }
}
/** Plank joints: thin cut lines, never quite evenly spaced. */
export function planks(m: Mesh, f: Face, w: number, y: number, h: number, n: number, color: Col, seed = 1, off = 0.003) { const r = rng(seed); for (let i = 1; i < n; i++) { const a = r() * 0.3, b = r() * 0.25; if (r() < 0.12) continue; rect(m, f, -w / 2 + (w * (i + (r() - 0.5) * 0.3)) / n, y + h * a * 0.4, 0.007, h * (1 - a * 0.4 - b * 0.3), off, color); } }
/** Weatherboards: long lines across. */
export function boards(m: Mesh, f: Face, w: number, y: number, h: number, n: number, color: Col, seed = 1, off = 0.003) { const r = rng(seed); for (let i = 1; i < n; i++) { const a = r() * 0.3 * w, l = w - a * (0.6 + r()); rect(m, f, (r() < 0.5 ? -1 : 1) * (w - l) * 0.5, y + (h * i) / n, l, 0.007, off, color); } }

// ------------------------------------------------------------------ roofs
export interface RoofO { w: number; d: number; h: number; y: number; courses?: number; seg?: number; flare?: number; sag?: number; horn?: number; thick?: number; color?: Col; top?: Col; barge?: Col; ridge?: Col; seed?: number; ragged?: number; lap?: number }
/** Height above the eave line at t (0 ridge … 1 eave): steep at the top, easing out at the eaves. */
export const roofY = (t: number, h: number, flare: number) => h * ((1 - t) * (1 - flare) + flare * (1 - t) ** 2);
/** Shingled roof, ridge along X, eave line at `y`. Courses lap like the real thing, so the light finds their edges. */
export function roof(m: Mesh, o: RoofO) {
  const { w, d, h, y, courses = 6, seg = 4, flare = 0.45, sag = 0.02, horn = 0.03, thick = 0.035, color = C.roof, top = C.roofTop, barge = C.barge, seed = 1, ragged = 0.28, lap = 0.014 } = o, r = rng(seed * 77 + 5);
  const X = Array.from({ length: seg + 1 }, (_, j) => -w / 2 + (w * j) / seg);
  const far = cut.eps > 0.008; // from there a course's shaded edge is thinner than the grain: the shingles carry its tone instead
  const P = (x: number, t: number, s: number, up = 0): V3 => { const q = (2 * x) / w; return [x * (1 + (1 - t) * -0.012), y + roofY(t, h, flare) - sag * (1 - q * q) + horn * q * q * (0.35 + t * 0.65) + up, (s * t * d) / 2]; };
  for (const s of [1, -1]) {
    // battens and dark: laps are only laid on one another, and daylight must not find its way between them
    { const n = far ? 2 : 4, X3 = [X[0], 0, X[seg]]; m.poly(Array.from({ length: n + 1 }, (_, i) => i / n).flatMap((t) => X3.map((x) => P(x * 0.995, t * 0.99, s, -0.012))), Array.from({ length: n * 2 }, (_, i) => { const a = (i >> 1) * 3 + (i & 1); return s > 0 ? [a + 3, a + 4, a + 1, a] : [a, a + 1, a + 4, a + 3]; }), { color: tone(color, 0.5) }); }
    for (let i = 0; i < courses; i++) {
      const t0 = i / courses, t1 = (i + 1) / courses, off = (i & 1) * 0.5;
      const xs = i & 1 ? [X[0], ...X.slice(0, -1).map((x) => x + (w / seg) * off), X[seg]] : X;
      for (let j = 0; j < xs.length - 1; j++) {
        const a = xs[j], b = xs[j + 1], e = t1 + (i === courses - 1 ? 0.012 : (r() * ragged) / courses), c = mixc(color, top, Math.max(0, (1 - t0) * 0.55 - 0.08 + (r() - 0.5) * 0.5));
        const q = [P(a, t0, s, 0.001), P(b, t0, s, 0.001), P(b, e, s, lap), P(a, e, s, lap)], u = [P(a, e, s, lap), P(b, e, s, lap), P(b, e, s, -0.004), P(a, e, s, -0.004)];
        m.poly(q, [s > 0 ? [3, 2, 1, 0] : [0, 1, 2, 3]], { color: far ? tone(c, 0.94) : c }); if (!far) m.poly(u, [s > 0 ? [3, 2, 1, 0] : [0, 1, 2, 3]], { color: tone(c, 0.55) });
      }
    }
    // soffit and fascia
    const dark = tone(color, 0.62), T3 = [0, 0.36, 0.7, 1], XS = seg > 4 ? X.filter((_, j) => !(j & 1) || j === seg) : [X[0], 0, X[seg]];
    m.poly(T3.flatMap((t) => XS.map((x) => P(x, t, s, -thick))), T3.slice(1).flatMap((_, i) => XS.slice(1).map((_, j) => { const a = i * XS.length + j, b = a + XS.length; return s > 0 ? [a, a + 1, b + 1, b] : [a + 1, a, b, b + 1]; })), { color: dark });
    m.poly([P(-w / 2, 1, s, -thick), P(w / 2, 1, s, -thick), P(w / 2, 1, s, 0.004), P(-w / 2, 1, s, 0.004)], [s > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]], { color: tone(color, 0.8) });
    // bargeboards
    for (const e of [-1, 1]) { const T = [0, 0.34, 0.68, 1.03], A = T.map((t) => { const q = P((e * w) / 2, t, s, 0.018); q[0] += e * 0.008; return q; }), B = T.map((t) => { const q = P((e * w) / 2, t, s, -thick - 0.022); q[0] += e * 0.008; return q; }); m.poly([...A, ...B], T.slice(1).map((_, i) => (e * s > 0 ? [i, i + 1, i + 5, i + 4] : [i + 4, i + 5, i + 1, i])), { color: barge }); }
  }
  const rc = o.ridge ?? mixc(color, top, 0.75); for (let j = 0; j < seg; j++) { const a = X[j] - (j ? 0 : 0.02), b = X[j + 1] + (j === seg - 1 ? 0.02 : 0), g = 0.03, l = (x: number, z: number, u: number): V3 => { const p = P(x, 0, 1, u); return [p[0], p[1], z]; }; m.poly([l(a, g, -0.022), l(b, g, -0.022), l(b, 0, 0.026), l(a, 0, 0.026), l(b, -g, -0.022), l(a, -g, -0.022)], [[0, 1, 2, 3], [3, 2, 4, 5]], { color: rc }); }
  return m;
}
export interface ShellO extends Partial<Omit<RoofO, 'w' | 'd' | 'h'>> { w: number; d: number; wall: number; rise: number; over?: number; gab?: number; wallCol?: Col; wallTop?: Col; line?: Col; n?: number; corner?: Col | null; plinth?: Col | null; across?: boolean; foot?: number }
/** Four walls, gables that follow the roof, a stone foot that reaches into the slope, and the roof itself. Ridge along X. Returns the ridge height. */
export function shell(m: Mesh, o: ShellO) {
  const { w, d, wall, rise, over = 0.15, gab = 0.09, wallCol = C.lime, wallTop = C.limeTop, line = C.limeLine, n = 9, corner = C.woodDark, plinth = C.stone, flare = 0.45, thick = 0.035, seed = 1, foot = 0.07 } = o;
  const D = d + over * 2, tw = d / D, y = wall - roofY(tw, rise, flare) + thick * 0.6, gy = (z: number) => y + roofY(Math.abs(z) / (D / 2), rise, flare) - thick * 0.7;
  const b0 = -0.24, [lr, lg, lb] = rgb8(wallCol), paper = lr + lg + lb > 480 ? 0.07 : 0.025, G: [number, number][] = [[0, b0], [d / 2, b0], [d / 2, gy(d / 2)], [d / 4, gy(d / 4)], [0, gy(0)], [-d / 4, gy(d / 4)], [-d / 2, gy(d / 2)], [-d / 2, b0]], wt = gy(d / 2);
  for (const s of [1, -1]) { rect(m, { at: [0, 0, 0], ry: s > 0 ? 0 : Math.PI }, 0, b0, w, wt - b0, d / 2, wallCol, { top: wallTop, emit: paper }); flat(m, { at: [0, 0, 0], ry: (s * Math.PI) / 2 }, G, w / 2, wallCol, { top: wallTop, emit: paper }); }
  const F = faces(w, d); (o.across ? boards : planks)(m, F.front, w, foot, wt - foot, o.across ? 6 : n, line, seed); (o.across ? boards : planks)(m, F.back, w, foot, wt - foot, o.across ? 6 : n, line, seed + 1);
  (o.across ? boards : planks)(m, F.right, d, foot, wt - foot, o.across ? 6 : Math.round((n * d) / w), line, seed + 2); (o.across ? boards : planks)(m, F.left, d, foot, wt - foot, o.across ? 6 : Math.round((n * d) / w), line, seed + 3);
  if (corner) { for (const x of [-1, 1]) for (const z of [-1, 1]) post(m, 0.03, wt + 0.2, 0.03, { at: [(x * w) / 2, -0.2, (z * d) / 2], color: corner, top: tone(corner, 1.25) }); for (const f of [F.right, F.left]) rect(m, f, 0, wt - 0.012, d, 0.024, 0.006, corner); }
  if (plinth) { const r = rng(seed + 9); post(m, w + 0.05, foot + 0.24, d + 0.05, { at: [0, -0.24, 0], color: tone(plinth, 0.8), top: plinth, taper: 0.985 }); for (const f of [F.front, F.right, F.left, F.back]) { const L = f === F.front || f === F.back ? w : d; for (let i = 0; i < 3; i++) rect(m, { at: at2(f, 0, 0, 0.022), ry: f.ry }, (r() - 0.5) * L * 0.8, 0.012 + r() * 0.01, 0.07 + r() * 0.06, foot * 0.55, 0.005, mixc(C.stoneTop, C.stoneDark, r() * 0.8)); } }
  roof(m, { ...o, w: w + gab * 2, d: D, h: rise, y, flare, thick, seed }); return y + rise;
}
/** The four wall faces of a box standing on the origin. */
export const faces = (w: number, d: number) => ({ front: { at: [0, 0, d / 2] as V3, ry: 0 }, back: { at: [0, 0, -d / 2] as V3, ry: Math.PI }, right: { at: [w / 2, 0, 0] as V3, ry: Math.PI / 2 }, left: { at: [-w / 2, 0, 0] as V3, ry: -Math.PI / 2 } });
export function chimney(m: Mesh, at: V3, w: number, h: number, seed = 1) {
  const r = rng(seed + 31), c = tone(C.stone, 0.95); post(m, w, h, w * 0.86, { at, color: tone(c, 0.82), top: C.stoneTop, taper: 0.88 }); post(m, w * 1.14, 0.035, w * 1.02, { at: [at[0], at[1] + h - 0.03, at[2]], color: C.stoneDark, top: C.stone });
  m.cyl(w * 0.26, w * 0.2, 0.07, 5, { at: [at[0], at[1] + h, at[2]], color: C.oxide, top: '#b06a55' });
  for (let i = 0; i < 5; i++) { const s = i % 2 ? Math.PI / 2 : 0, f: Face = { at: [at[0] + (s ? w * 0.47 : 0), at[1], at[2] + (s ? 0 : w * 0.41)], ry: s }; rect(m, f, (r() - 0.5) * w * 0.45, h * (0.3 + 0.13 * i), w * 0.34, w * 0.17, 0.004, mixc(C.stoneTop, C.stoneDark, r())); }
}
/** Split logs under the eave, ends out. */
export function woodpile(m: Mesh, f: Face, x: number, y: number, w: number, h: number, seed = 3) {
  const r = rng(seed), s = new Mesh(), rad = 0.032, rows = Math.round(h / (rad * 1.75)); post(s, w, h * 0.93, 0.13, { at: [0, 0, 0.055], color: C.woodDeep, top: C.woodDark });
  for (let j = 0; j < rows; j++) { const n = Math.floor(w / (rad * 2.05)) - (j & 1); for (let i = 0; i < n; i++) { const cx = (i - (n - 1) / 2) * rad * 2.05, cy = rad * 0.9 + j * rad * 1.75, q = rad * (0.82 + r() * 0.2), a0 = r(); s.poly(Array.from({ length: 5 }, (_, k) => [cx + Math.cos(a0 + (k / 5) * TAU) * q, cy + Math.sin(a0 + (k / 5) * TAU) * q, 0.125 + r() * 0.012] as V3), [[0, 1, 2, 3, 4]], { color: mixc('#d8bb90', '#a98a6b', r()) }); } }
  m.merge(s, { at: at2(f, x, y, 0), rot: [0, f.ry ?? 0, 0] });
}

/** Open drum: a lathe without its lids, for things stacked on things. */
export function drum(m: Mesh, profile: [number, number][], seg: number, o: Opt & { turn?: number } = {}) {
  const P: V3[] = [], F: number[][] = [], t0 = o.turn ?? 0; for (const [r, y] of profile) for (let i = 0; i < seg; i++) { const a = t0 + (i / seg) * TAU; P.push([Math.sin(a) * r, y, Math.cos(a) * r]); }
  for (let j = 0; j < profile.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg); if (profile[j + 1][0] < 1e-6) F.push([a, b, b + seg]); else F.push([a, b, b + seg, a + seg]); } return m.poly(P, F, o);
}

// ------------------------------------------------------------------ stone
/** Chiselled boulder: a lump with planes struck off it. Rests on y≈0, sunk a little. */
export function boulder(m: Mesh, r: V3 | number, o: Opt & { seed?: number; seg?: number; cuts?: number; sink?: number; rough?: number } = {}) {
  const R = typeof r === 'number' ? [r, r, r] : r, q = rng((o.seed ?? 1) * 131 + 7), S = o.seg ?? 7, H = 4, V: V3[] = [], F: number[][] = [], sd = (o.seed ?? 1) * 3.7;
  const add = (x: number, y: number, z: number) => { const k = 1 + (o.rough ?? 0.34) * fbm(x * 1.5 + sd, y * 1.5, z * 1.5, 2); V.push([x * k, y * k, z * k]); };
  add(0, -1, 0); for (let j = 1; j < H; j++) for (let i = 0; i < S; i++) { const t = (j / H) * Math.PI, a = (i / S) * TAU + (j & 1) * 0.45; add(Math.sin(t) * Math.sin(a), -Math.cos(t), Math.sin(t) * Math.cos(a)); } add(0, 1, 0);
  for (let c = 0; c < (o.cuts ?? 6); c++) { const a = q() * TAU, e = q() * 1.3 - 0.15, n: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], off = 0.66 + q() * 0.2; for (const v of V) { const d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - off; if (d > 0) { v[0] -= n[0] * d; v[1] -= n[1] * d; v[2] -= n[2] * d; } } }
  const id = (j: number, i: number) => 1 + (j - 1) * S + (i % S); for (let i = 0; i < S; i++) { F.push([V.length - 1, id(H - 1, i), id(H - 1, i + 1)]); for (let j = 1; j < H - 1; j++) F.push([id(j, i), id(j, i + 1), id(j + 1, i + 1)], [id(j, i), id(j + 1, i + 1), id(j + 1, i)]); }
  const y = 0.7 - (o.sink ?? 0.18); return m.poly(V.map((v) => [v[0] * R[0], (v[1] + y) * R[1], v[2] * R[2]]), F, { color: C.stoneDark, top: C.stoneTop, ...o });
}
/** Cobble: eight faces, enough for a wall. */
export function cobble(m: Mesh, r: V3, o: Opt & { seed?: number } = {}) {
  const q = rng((o.seed ?? 1) * 97 + 3), j = () => 0.78 + q() * 0.34, V: V3[] = []; for (const y of [-0.8, 0.8]) for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.785; V.push([Math.cos(a) * 1.25 * j() * r[0], y * j() * r[1], Math.sin(a) * 1.25 * j() * r[2]]); }
  return m.poly(V, [[4, 7, 6], [4, 6, 5], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]].map((f) => f.slice().reverse()), { color: C.stone, ...o });
}
/** Stacked rings with a colour per band: strata, columns, towers. */
export function strata(m: Mesh, ring: (k: number, a: number) => V3, n: number, seg: number, col: (k: number, i: number) => Col, cap: Col | null = C.stoneTop, o: Opt = {}) {
  for (let k = 0; k < n; k++) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU; m.poly([ring(k, a), ring(k, b % TAU), ring(k + 1, b % TAU), ring(k + 1, a)], [[0, 1, 2], [0, 2, 3]], { ...o, color: col(k, i) }); }
  if (cap) m.poly(Array.from({ length: seg }, (_, i) => ring(n, (i / seg) * TAU)), [Array.from({ length: seg }, (_, i) => i)], { ...o, color: cap }); return m;
}

// ------------------------------------------------------------------ growing things
/** Flat pad of pine needles, ragged at the rim, the way the old prints cut them. */
export function pad(m: Mesh, at: V3, r: number, h: number, o: Opt & { seed?: number; n?: number; tilt?: V3; squash?: number; wind?: V3 } = {}) {
  const q = rng((o.seed ?? 1) * 59 + 11), n = o.n ?? 9, a0 = q() * 9, V: V3[] = [[0, h * 0.12, 0]], F: number[][] = [], sq = o.squash ?? 1, w = o.wind ?? [0, 0, 0];
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, k = r * (i & 1 ? 0.8 : 1) * (0.86 + q() * 0.28); V.push([Math.sin(a) * k + w[0] * k, -h * 0.1 * q() + w[1] * k, Math.cos(a) * k * sq + w[2] * k]); }
  for (let i = 0; i < n; i++) { const a = a0 + ((i + 0.5) / n) * TAU, k = r * 0.6 * (0.85 + q() * 0.25); V.push([Math.sin(a) * k, h * (0.62 + q() * 0.16), Math.cos(a) * k * sq]); } V.push([0, h, 0]);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([0, 1 + j, 1 + i], [1 + i, 1 + j, 1 + n + i], [1 + j, 1 + n + j, 1 + n + i], [2 * n + 1, 1 + n + i, 1 + n + j]); }
  return m.poly(V, F, { color: C.leaf, top: C.leafTop, ...o, at, rot: o.tilt });
}
/** Leaf mass: a smooth dome over a torn lower edge, as if cut with one pass of the knife. r = [x radius, height, z radius]; `at` is the middle of its skirt. */
export function puff(m: Mesh, at: V3, r: V3, o: Opt & { seed?: number; n?: number; jag?: number; round?: number; low?: number; /** rooted in the ground: nobody will ever see under it */ open?: boolean } = {}) {
  const q = rng((o.seed ?? 1) * 83 + 5), n = (o.n ?? 7) * 2, jag = o.jag ?? 0.22, a0 = q() * 9, V: V3[] = [[0, r[1] * 0.02, 0]], F: number[][] = [], s0 = m.count, lob = Array.from({ length: n }, (_, i) => 0.9 + 0.12 * Math.sin((i / n) * TAU * 3 + a0) + (q() - 0.5) * 0.1);
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, k = (i & 1 ? 1 - jag : 1.04) * lob[i]; V.push([Math.sin(a) * k * r[0], r[1] * (i & 1 ? 0.12 : -0.1 - q() * 0.16) - r[1] * (o.low ?? 0), Math.cos(a) * k * r[2]]); }
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU, k = 0.8 * (0.5 + lob[i] * 0.5); V.push([Math.sin(a) * k * r[0], r[1] * (0.56 + (q() - 0.5) * 0.08), Math.cos(a) * k * r[2]]); }
  const h = n / 2; for (let i = 0; i < h; i++) { const a = a0 + ((i * 2) / n) * TAU; V.push([Math.sin(a) * 0.4 * r[0], r[1] * (0.92 + (q() - 0.5) * 0.08), Math.cos(a) * 0.4 * r[2]]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (!o.open) F.push([0, 1 + j, 1 + i]); F.push([1 + i, 1 + j, 1 + n + j, 1 + n + i]); } for (let i = 0; i < h; i++) { const a = 1 + n + i * 2, b = a + 1, c = 1 + n + ((i * 2 + 2) % n), t = 1 + 2 * n + i, u = 1 + 2 * n + ((i + 1) % h); F.push([a, b, t], [b, c, u], [b, u, t]); } F.push(Array.from({ length: h }, (_, i) => 1 + 2 * n + i));
  m.poly(V, F, { color: C.leaf, top: C.leafTop, ...o, at }); return relight(m, s0, (v) => { const d: V3 = [(v[0] - at[0]) / r[0], ((v[1] - at[1]) / r[1]) * 0.9 + 0.12, (v[2] - at[2]) / r[2]]; return d; }, o.round ?? 0.86);
}
/** Leaf cloud: a soft lobed mass with a cut edge. */
export function cloud(m: Mesh, at: V3, r: V3 | number, o: Opt & { seed?: number; seg?: number; noise?: number; freq?: number } = {}) { return m.ball(r, { color: C.leaf, top: C.leafTop, seg: 7, noise: 0.42, freq: 1.9, ...o, at }); }
/** Three-sided blade: always shows a lit face, costs three triangles (six with a bend). */
export function blade(m: Mesh, at: V3, dir: V3, len: number, w: number, o: Opt & { bend?: number } = {}) {
  const d = norm(dir), x = norm(Math.abs(d[1]) > 0.98 ? [1, 0, 0] : cross([0, 1, 0], d)), y = cross(d, x), ring = (k: number, r: number, c: V3): V3[] => [0, 1, 2].map((i) => { const a = (i / 3) * TAU + k, u = Math.cos(a) * r, v = Math.sin(a) * r * 0.5; return [c[0] + x[0] * u + y[0] * v, c[1] + x[1] * u + y[1] * v, c[2] + x[2] * u + y[2] * v] as V3; });
  if (!o.bend) return m.poly([...ring(0, w, at), [at[0] + d[0] * len, at[1] + d[1] * len, at[2] + d[2] * len]], [[0, 1, 3], [1, 2, 3], [2, 0, 3]], o);
  const mid: V3 = [at[0] + d[0] * len * 0.55, at[1] + d[1] * len * 0.55, at[2] + d[2] * len * 0.55], e = norm([d[0], d[1] - o.bend, d[2]]);
  return m.poly([...ring(0, w, at), ...ring(0, w * 0.72, mid), [mid[0] + e[0] * len * 0.5, mid[1] + e[1] * len * 0.5, mid[2] + e[2] * len * 0.5]], [[0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5], [3, 4, 6], [4, 5, 6], [5, 3, 6]], o);
}
/** Flat ribbon through points, width tapering: strands, kelp, fern. */
export function ribbon(m: Mesh, pts: V3[], w: (t: number) => number, side: V3, o: Opt = {}) {
  const n = pts.length, V: V3[] = [], F: number[][] = []; pts.forEach((p, i) => { const k = w(i / (n - 1)); V.push([p[0] - side[0] * k, p[1] - side[1] * k, p[2] - side[2] * k], [p[0] + side[0] * k, p[1] + side[1] * k, p[2] + side[2] * k]); }); for (let i = 0; i < n - 1; i++) F.push([i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]); return m.poly(V, F, o);
}
/** Open blossom: petals as a shallow star with a coloured heart, facing `up`. */
export function blossom(m: Mesh, at: V3, r: number, n: number, o: Opt & { heart?: Col; cup?: number; dir?: V3; tight?: number } = {}) {
  const d = norm(o.dir ?? [0, 1, 0]), x = norm(cross(Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], d)), y = cross(d, x), cup = o.cup ?? 0.35, P = (a: number, k: number, u: number): V3 => [at[0] + (x[0] * Math.cos(a) + y[0] * Math.sin(a)) * k + d[0] * u, at[1] + (x[1] * Math.cos(a) + y[1] * Math.sin(a)) * k + d[1] * u, at[2] + (x[2] * Math.cos(a) + y[2] * Math.sin(a)) * k + d[2] * u];
  const V: V3[] = [P(0, 0, 0)], F: number[][] = []; for (let i = 0; i < n * 2; i++) V.push(P((i / (n * 2)) * TAU, i & 1 ? r * (o.tight ?? 0.5) : r, i & 1 ? r * cup * 0.6 : r * cup)); for (let i = 0; i < n * 2; i++) F.push([0, 1 + i, 1 + ((i + 1) % (n * 2))]); m.poly(V, F, o);
  if (o.heart) m.poly([P(0, r * 0.26, r * 0.16), P(TAU / 4, r * 0.26, r * 0.16), P(TAU / 2, r * 0.26, r * 0.16), P((TAU * 3) / 4, r * 0.26, r * 0.16)], [[0, 1, 2, 3]], { ...o, color: o.heart, top: undefined, emit: 0 }); return m;
}

// ------------------------------------------------------------------ boats
export interface HullO { L: number; B: number; D: number; strakes?: number; st?: number; rise?: number; color?: Col; top?: Col; inside?: Col; skip?: (u: number, k: number, side: number) => boolean; band?: Col; ribs?: number; ribCol?: Col; ribR?: number; paper?: number; ribTop?: (u: number, side: number) => number; thwarts?: number[]; stem?: number; seed?: number }
/** Clinker boat along Z (bow at +Z), keel on y=0. */
export function hull(m: Mesh, o: HullO) {
  const { L, B, D, strakes = 4, st = 8, rise = 0.11, color = C.wood, top = C.woodTop, seed = 1 } = o, r = rng(seed * 19 + 1);
  const wide = (u: number) => (B / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.3)), 0.72), P = (u: number, v: number, s: number, out = 0): V3 => { const bw = wide(u), x = bw * Math.pow(Math.sin(Math.min(1, v) * 1.5708), 0.75), y = lerp(0.02 + 0.09 * u ** 4, D + rise * u * u, Math.pow(v, 1.35)); return [s * (x + out * (bw > 0.01 ? 1 : 0)), y, u * (L / 2) * (1 + 0.04 * v * (u > 0 ? 1 : 0.6))]; };
  const lap = cut.eps > 0.004 ? 0 : 0.012; for (const s of [-1, 1]) for (let k = 0; k < strakes; k++) for (let i = 0; i < st; i++) { const u0 = -1 + (2 * i) / st, u1 = -1 + (2 * (i + 1)) / st; if (o.skip?.((u0 + u1) / 2, k, s)) continue; const v0 = k / strakes, v1 = (k + 1) / strakes, c = o.band && k === strakes - 1 ? rgb8(o.band) : mixc(color, top, (k / strakes) * 0.7 + r() * 0.22); m.poly([P(u0, v0, s, lap), P(u1, v0, s, lap), P(u1, v1, s), P(u0, v1, s)], [s > 0 ? [1, 0, 3, 2] : [0, 1, 2, 3]], { color: c, emit: o.paper ?? 0.03 });
    // the land where one plank lies on the next: turned over, this is all that keeps the ground from showing through her
    if (lap && k < strakes - 1 && !o.skip?.((u0 + u1) / 2, k + 1, s)) m.poly([P(u0, v1, s), P(u1, v1, s), P(u1, v1, s, lap), P(u0, v1, s, lap)], [s > 0 ? [1, 0, 3, 2] : [0, 1, 2, 3]], { color: tone(c, 0.62) }); }
  // keel, stems
  const kc = tone(color, 0.72), stemUp = o.stem ?? 0.1; m.tube([[0, D + rise + stemUp, (-L / 2) * 1.05], [0, D * 0.55, (-L / 2) * 1.03], [0, 0.05, (-L / 2) * 0.86], [0, 0, (-L / 2) * 0.4], [0, 0, (L / 2) * 0.4], [0, 0.05, (L / 2) * 0.88], [0, D * 0.55, (L / 2) * 1.05], [0, D + rise + stemUp * 1.3, (L / 2) * 1.09]], 0.022, 4, { color: kc, top: tone(color, 1.1) });
  if (o.ribs) for (let i = 0; i < o.ribs; i++) { const u = -0.72 + (1.44 * i) / (o.ribs - 1); for (const s of [-1, 1]) { const vt = o.ribTop?.(u, s) ?? 0.95; if (vt <= 0.1) continue; m.tube([0.02, vt * 0.35, vt * 0.7, vt].map((v) => { const p = P(u, Math.min(1, v), s, -0.012); if (v > 1) p[1] += (v - 1) * D * 1.6; return p; }), o.ribR ?? 0.014, 4, { color: o.ribCol ?? C.woodDark, top: C.bleach }); } }
  for (const u of o.thwarts ?? []) { const p = P(u, 0.72, 1); m.box(p[0] * 2, 0.018, 0.07, { at: [0, p[1], p[2]], color: C.woodTop }); }
  return P;
}
