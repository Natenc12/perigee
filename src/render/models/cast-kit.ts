// Finer chisels for the living things: smooth lofted surfaces with printed (hard-edged) colour, springs, two-bone limbs.
import { M4, TAU, V3, clamp, cross, dot, len, mad, norm, scale, sub } from '../../core/math.ts';
import { Mesh } from '../kit.ts';

export type RGB = [number, number, number];
export const hx = (s: string): RGB => { const n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (a: RGB, k: number): RGB => [Math.min(255, a[0] * k), Math.min(255, a[1] * k), Math.min(255, a[2] * k)];
/** colour of a surface patch at u (around 0..1), v (along 0..1); fourth number = emission 0..1 */
export type Paint = (u: number, v: number, p: V3) => number[];
export interface SheetOpt {
  /** wrap the columns round (default true) */ closed?: boolean;
  /** reverse the outside */ flip?: boolean;
  /** colour per patch instead of per vertex: carved, not airbrushed (default true) */ crisp?: boolean;
  /** only emit rows j0..j1 (normals still come from the whole surface) */ j0?: number; j1?: number;
  sway?: (p: V3) => number; lo?: number[] | null; hi?: number[] | null; /** subtract from every vertex */ org?: V3;
}
/** A smooth surface through rows of points. Rows run bottom→top and columns anticlockwise seen from above (x = sin a, z = cos a) for outward faces. */
export function sheet(m: Mesh, rows: V3[][], paint: Paint, o: SheetOpt = {}) {
  const J = rows.length, I = rows[0].length, closed = o.closed ?? true, crisp = o.crisp ?? true, cols = closed ? I : I - 1, s = o.flip ? -1 : 1;
  const N: V3[][] = rows.map((r) => r.map(() => [0, 0, 0] as V3));
  for (let j = 0; j < J - 1; j++) for (let i = 0; i < cols; i++) {
    const k = (i + 1) % I, a = rows[j][i], b = rows[j][k], c = rows[j + 1][k], d = rows[j + 1][i], n = cross(sub(c, a), sub(d, b));
    for (const q of [N[j][i], N[j][k], N[j + 1][k], N[j + 1][i]]) { q[0] += n[0] * s; q[1] += n[1] * s; q[2] += n[2] * s; }
  }
  const org = o.org ?? [0, 0, 0], put = (p: V3, n: V3, c: number[]) => { m.p.push(p[0] - org[0], p[1] - org[1], p[2] - org[2]); m.n.push(n[0] * 127, n[1] * 127, n[2] * 127, clamp(o.sway ? o.sway(p) : 0, 0, 1) * 127); m.c.push(clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), (c[3] ?? 0) * 255); };
  for (const r of N) for (let i = 0; i < I; i++) r[i] = norm(r[i]);
  // a collapsed row (a pole) shares one normal
  for (const j of [0, J - 1]) if (len(sub(rows[j][0], rows[j][Math.floor(I / 2)])) < 1e-6) { let n: V3 = [0, 0, 0]; for (const q of N[j]) n = [n[0] + q[0], n[1] + q[1], n[2] + q[2]]; n = norm(n); N[j] = N[j].map(() => n); }
  const mid = (a: V3, b: V3, c: V3, d: V3): V3 => [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
  for (let j = Math.max(0, o.j0 ?? 0); j < Math.min(J - 1, o.j1 ?? J - 1); j++) for (let i = 0; i < cols; i++) {
    const k = (i + 1) % I, P = [rows[j][i], rows[j][k], rows[j + 1][k], rows[j + 1][i]], Q = [N[j][i], N[j][k], N[j + 1][k], N[j + 1][i]], U = cols;
    const C = crisp ? (() => { const c = paint((i + 0.5) / U, (j + 0.5) / (J - 1), mid(P[0], P[1], P[2], P[3])); return [c, c, c, c]; })() : [paint(i / U, j / (J - 1), P[0]), paint((i + 1) / U, j / (J - 1), P[1]), paint((i + 1) / U, (j + 1) / (J - 1), P[2]), paint(i / U, (j + 1) / (J - 1), P[3])];
    for (const t of o.flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) put(P[t], Q[t], C[t]);
  }
  const cap = (row: V3[], c: number[], up: number) => { const g = row.reduce((a, b) => [a[0] + b[0] / I, a[1] + b[1] / I, a[2] + b[2] / I] as V3, [0, 0, 0] as V3); const n = scale(norm(cross(sub(row[0], g), sub(row[Math.floor(I / 4)], g))), up * s); for (let i = 0; i < I; i++) { const a = row[i], b = row[(i + 1) % I]; for (const p of (up > 0) !== !!o.flip ? [g, a, b] : [g, b, a]) put(p, n, c); } };
  if (o.lo) cap(rows[0], o.lo, -1); if (o.hi) cap(rows[J - 1], o.hi, 1);
  return m;
}
/** Closed ring of n points: x = cx + sin·rx, z = cz + cos·rz. `f(angle)` scales the radius. sq > 0 squares it off. */
export const ring = (y: number, rx: number, rz: number, n: number, cz = 0, cx = 0, f?: (a: number) => number, sq = 0): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, k = (f ? f(a) : 1) * (sq ? 1 / Math.pow(Math.pow(Math.abs(Math.sin(a)), 2 + sq * 4) + Math.pow(Math.abs(Math.cos(a)), 2 + sq * 4), 1 / (2 + sq * 4)) : 1); return [cx + Math.sin(a) * rx * k, y, cz + Math.cos(a) * rz * k]; });
/** Rounded solid from [radius, y] pairs with smooth normals. */
export const turned = (m: Mesh, prof: [number, number][], n: number, paint: Paint, o: SheetOpt & { rz?: number; cz?: number; at?: V3 } = {}) => { const [ax, ay, az] = o.at ?? [0, 0, 0]; return sheet(m, prof.map(([r, y]) => ring(y + ay, r, r * (o.rz ?? 1), n, (o.cz ?? 0) + az, ax)), paint, { lo: prof[0][0] > 1e-5 ? paint(0, 0, [0, 0, 0]) : null, hi: prof[prof.length - 1][0] > 1e-5 ? paint(0, 1, [0, 0, 0]) : null, ...o }); };
/** Tube with smooth normals along points; radius and colour may vary. */
export function rope(m: Mesh, pts: V3[], r: number | ((t: number) => number), n: number, paint: Paint, o: SheetOpt & { flat?: number } = {}) {
  let u: V3 = [0.123, 0.4, 1]; const rows: V3[][] = pts.map((p, k) => { const t = norm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])); let x = cross(u, t); if (len(x) < 1e-3) x = cross([1, 0.1, 0], t); x = norm(x); const y = cross(t, x); u = y; const q = typeof r === 'number' ? r : r(k / (pts.length - 1)); return Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, c = Math.cos(a) * q, s = Math.sin(a) * q * (o.flat ?? 1); return [p[0] + x[0] * c + y[0] * s, p[1] + x[1] * c + y[1] * s, p[2] + x[2] * c + y[2] * s] as V3; }); });
  return sheet(m, rows, paint, { lo: paint(0, 0, pts[0]), hi: paint(0, 1, pts[pts.length - 1]), ...o });
}
export const flat = (c: string | RGB, e = 0): Paint => { const q = typeof c === 'string' ? hx(c) : c, r = [q[0], q[1], q[2], e]; return () => r; };

// ---------------------------------------------------------------- motion
/** A value on a spring. z = damping ratio (1 = arrives without overshoot). Implicit, so it never explodes. */
export class Spring {
  v = 0; constructor(public x = 0) {}
  to(target: number, w: number, dt: number, z = 1) { const f = 1 + 2 * dt * z * w, h = dt * w * w, x0 = this.x; const inv = 1 / (f + dt * h); this.x = (f * x0 + dt * this.v + dt * h * target) * inv; this.v = (this.v + h * (target - x0)) * inv; return this.x; }
  set(x: number) { this.x = x; this.v = 0; }
}
export class Spring3 {
  a = [new Spring(), new Spring(), new Spring()]; constructor(p: V3 = [0, 0, 0]) { this.set(p); }
  to(t: ArrayLike<number>, w: number, dt: number, z = 1): V3 { return [this.a[0].to(t[0], w, dt, z), this.a[1].to(t[1], w, dt, z), this.a[2].to(t[2], w, dt, z)]; }
  get x(): V3 { return [this.a[0].x, this.a[1].x, this.a[2].x]; } get v(): V3 { return [this.a[0].v, this.a[1].v, this.a[2].v]; }
  set(p: ArrayLike<number>) { for (let i = 0; i < 3; i++) this.a[i].set(p[i]); }
}
/** Matrix from three axis vectors and an origin. */
export const basis = (x: V3, y: V3, z: V3, p: V3): M4 => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]);
/** Places a limb modelled along +Y (0..L) so it runs from a to b; `front` says which way its +Z faces. Stretches to fit. */
export function bone(a: V3, b: V3, L: number, front: V3, wide = 1): M4 { const d = sub(b, a), l = len(d) || 1e-5, y = scale(d, 1 / l); let x = cross(y, front); if (len(x) < 1e-4) x = cross(y, [0.31, 0.2, 0.93]); x = norm(x); const z = cross(x, y); return basis(scale(x, wide), scale(y, l / L), scale(z, wide), a); }
/** Middle joint of a two-bone limb from a to c; `give` lets the bones stretch a little rather than lift the foot. Returns the joint and the (possibly shortened) end. */
export function joint(a: V3, c: V3, l0: number, l1: number, hint: V3, give = 1): [V3, V3] {
  let d = sub(c, a), l = len(d); if (give > 1) { const g = clamp((l * 1.004) / (l0 + l1), 1, give); l0 *= g; l1 *= g; } const max = (l0 + l1) * 0.999; if (l < 1e-5) { d = [0, -1, 0]; l = 1e-5; } const u = scale(d, 1 / l); if (l > max) { c = mad(a, u, max); l = max; } const min = Math.abs(l0 - l1) + 0.004; if (l < min) { c = mad(a, u, min); l = min; }
  const x = (l0 * l0 - l1 * l1 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l0 * l0 - x * x)), p = mad(hint, u, -dot(hint, u)); const n = len(p) < 1e-4 ? norm(cross(u, [1, 0.1, 0])) : norm(p);
  return [mad(mad(a, u, x), n, h), c];
}
/** Rigid inverse applied to a point / vector (matrix columns may carry uniform scale 1 only). */
export const into = (m: M4, p: ArrayLike<number>): V3 => { const q: V3 = [p[0] - m[12], p[1] - m[13], p[2] - m[14]]; return dirInto(m, q); };
export const dirInto = (m: M4, q: ArrayLike<number>): V3 => [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[4] * q[0] + m[5] * q[1] + m[6] * q[2], m[8] * q[0] + m[9] * q[1] + m[10] * q[2]];
export const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeOut = (t: number) => { t = 1 - clamp(t, 0, 1); return 1 - t * t * t; };
/** Settles at 1 after one soft overshoot. */
export const pop = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2));
