// Small, allocation-conscious vector / matrix / noise toolkit. No dependencies.
export type V3 = [number, number, number];
export type Quat = [number, number, number, number];
export type M4 = Float32Array;

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);

export const v3 = (x = 0, y = 0, z = 0): V3 => [x, y, z];
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const add = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: ArrayLike<number>, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a: ArrayLike<number>, b: ArrayLike<number>, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const len = (a: ArrayLike<number>) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: ArrayLike<number>): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a: ArrayLike<number>, b: ArrayLike<number>, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Angle between unit vectors, radians (accurate at small angles). */
export const angle = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  const d = dot(a, b);
  if (d > 0.999) return 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));
  return Math.acos(clamp(d, -1, 1));
};
export const slerp = (a: V3, b: V3, t: number): V3 => {
  const w = angle(a, b);
  if (w < 1e-5) return norm(mix3(a, b, t));
  if (Math.PI - w < 1e-4) return rotate(a, anyPerp(a), w * t);
  const s = Math.sin(w), k0 = Math.sin((1 - t) * w) / s, k1 = Math.sin(t * w) / s;
  return [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1];
};
/** Move unit vector a toward b by at most `max` radians. */
export const turnToward = (a: V3, b: V3, max: number): V3 => {
  const w = angle(a, b);
  return w <= max ? [b[0], b[1], b[2]] : norm(slerp(a, b, max / w));
};
export const anyPerp = (a: ArrayLike<number>): V3 => norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
/** Component of v tangent to the sphere at unit n, normalised. */
export const tangent = (v: ArrayLike<number>, n: ArrayLike<number>): V3 => {
  const d = dot(v, n);
  const t: V3 = [v[0] - n[0] * d, v[1] - n[1] * d, v[2] - n[2] * d];
  return Math.hypot(t[0], t[1], t[2]) < 1e-7 ? anyPerp(n) : norm(t);
};
/** Rotate v about unit axis by angle. */
export const rotate = (v: ArrayLike<number>, axis: ArrayLike<number>, a: number): V3 => {
  const c = Math.cos(a), s = Math.sin(a), d = dot(v, axis) * (1 - c), x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * d, v[1] * c + x[1] * s + axis[1] * d, v[2] * c + x[2] * s + axis[2] * d];
};

// ---- geography. +Y is north; lat/lon in degrees.
export const ll = (lat: number, lon: number): V3 => {
  const a = lat * DEG, o = lon * DEG, c = Math.cos(a);
  return [c * Math.sin(o), Math.sin(a), c * Math.cos(o)];
};
export const toLL = (d: ArrayLike<number>): [number, number] => [Math.asin(clamp(d[1], -1, 1)) / DEG, Math.atan2(d[0], d[2]) / DEG];
/** Walk `dist` degrees from p along compass `bearing` (0 = north, 90 = east). */
export const go = (p: V3, bearing: number, dist: number): V3 => {
  const n = tangent([0, 1, 0], p), e = cross(n, p), b = bearing * DEG;
  const dir = norm([n[0] * Math.cos(b) + e[0] * Math.sin(b), n[1] * Math.cos(b) + e[1] * Math.sin(b), n[2] * Math.cos(b) + e[2] * Math.sin(b)]);
  const a = dist * DEG;
  return norm([p[0] * Math.cos(a) + dir[0] * Math.sin(a), p[1] * Math.cos(a) + dir[1] * Math.sin(a), p[2] * Math.cos(a) + dir[2] * Math.sin(a)]);
};

// ---- matrices, column-major
export const m4 = (): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const mul4 = (a: M4, b: M4, o: M4 = new Float32Array(16)): M4 => {
  const r = o === a || o === b ? new Float32Array(16) : o;
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++)
      r[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3];
  if (r !== o) o.set(r);
  return o;
};
export const perspective = (fovy: number, aspect: number, n: number, f: number): M4 => {
  const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = t / aspect; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f);
  return m;
};
export const ortho = (l: number, r: number, b: number, t: number, n: number, f: number): M4 => {
  const m = m4();
  m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
  return m;
};
export const lookAt = (eye: V3, at: V3, up: V3): M4 => {
  const z = norm(sub(eye, at));
  let x = cross(up, z);
  if (len(x) < 1e-5) x = anyPerp(z);
  x = norm(x);
  const y = cross(z, x), m = new Float32Array(16);
  m[0] = x[0]; m[4] = x[1]; m[8] = x[2]; m[1] = y[0]; m[5] = y[1]; m[9] = y[2]; m[2] = z[0]; m[6] = z[1]; m[10] = z[2];
  m[12] = -dot(x, eye); m[13] = -dot(y, eye); m[14] = -dot(z, eye); m[15] = 1;
  return m;
};
export const invert4 = (a: M4): M4 => {
  const o = new Float32Array(16);
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return o;
};
/** Rigid frame placing local +Y along `up` and local +Z along `fwd` (made tangent), translated to `pos`, uniform scale s. */
export const frame = (pos: ArrayLike<number>, up: ArrayLike<number>, fwd: ArrayLike<number>, s = 1, o: M4 = new Float32Array(16)): M4 => {
  const z = tangent(fwd, up), x = cross(up, z);
  o[0] = x[0] * s; o[1] = x[1] * s; o[2] = x[2] * s; o[3] = 0;
  o[4] = up[0] * s; o[5] = up[1] * s; o[6] = up[2] * s; o[7] = 0;
  o[8] = z[0] * s; o[9] = z[1] * s; o[10] = z[2] * s; o[11] = 0;
  o[12] = pos[0]; o[13] = pos[1]; o[14] = pos[2]; o[15] = 1;
  return o;
};
/** TRS from euler XYZ (radians), for building model hierarchies. */
export const trs = (t: V3, r: V3 = [0, 0, 0], s: V3 | number = 1): M4 => {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(r[0]), Math.sin(r[0]), Math.cos(r[1]), Math.sin(r[1]), Math.cos(r[2]), Math.sin(r[2])];
  const S = typeof s === 'number' ? [s, s, s] : s, m = new Float32Array(16);
  m[0] = cy * cz * S[0]; m[1] = (cx * sz + sx * sy * cz) * S[0]; m[2] = (sx * sz - cx * sy * cz) * S[0];
  m[4] = -cy * sz * S[1]; m[5] = (cx * cz - sx * sy * sz) * S[1]; m[6] = (sx * cz + cx * sy * sz) * S[1];
  m[8] = sy * S[2]; m[9] = -sx * cy * S[2]; m[10] = cx * cy * S[2];
  m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
  return m;
};
export const xform = (m: M4, p: ArrayLike<number>, w = 1): V3 => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w,
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w,
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w,
];
/** Project a world point: returns [ndcX, ndcY, w]. w<=0 means behind camera. */
export const project = (vp: M4, p: ArrayLike<number>): V3 => {
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15], q = xform(vp, p);
  return [q[0] / w, q[1] / w, w];
};

// ---- randomness & noise (deterministic everywhere)
export type Rng = () => number;
export const rng = (seed: number): Rng => {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const h3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Value noise in [-1,1], C1 continuous. */
export const noise3 = (x: number, y: number, z: number) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let fx = x - X, fy = y - Y, fz = z - Z;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10); fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h3(X, Y, Z), h3(X + 1, Y, Z), fx), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), fx), fy),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), fx), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), fx), fy), fz) * 2 - 1;
};
export const fbm = (x: number, y: number, z: number, oct = 4, gain = 0.5, lac = 2.03) => {
  let a = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); n += a; a *= gain; x = x * lac + 17.3; y = y * lac + 5.1; z = z * lac + 9.7; }
  return s / n;
};
export const ridged = (x: number, y: number, z: number, oct = 4) => {
  let a = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(noise3(x, y, z))); n += a; a *= 0.5; x = x * 2.03 + 11.1; y = y * 2.03 + 3.7; z = z * 2.03 + 7.9; }
  return s / n;
};
/** Polynomial smooth min/max with blend radius k. */
export const smin = (a: number, b: number, k: number) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
