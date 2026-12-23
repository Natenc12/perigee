// Equiangular cube-sphere grid. Cells tile the planet with ~equal areas; every cell has exactly four edge neighbours.
import { V3, norm, cross, dot, sub } from './math.ts';

export const R = 10;            // planet radius in world units
export const N = 80;            // cells per cube-face edge
export const CELLS = 6 * N * N; // 38 400
const Q = Math.PI / 4;

// Per face: normal, u axis, v axis (right-handed: u × v = n)
export const FACES: [V3, V3, V3][] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

/** Face + continuous coords (0..1 across the face, may exceed) → unit direction. */
export function faceDir(f: number, s: number, t: number): V3 {
  const a = Math.tan((s * 2 - 1) * Q), b = Math.tan((t * 2 - 1) * Q), F = FACES[f];
  return norm([F[0][0] + F[1][0] * a + F[2][0] * b, F[0][1] + F[1][1] * a + F[2][1] * b, F[0][2] + F[1][2] * a + F[2][2] * b]);
}
/** Unit (or any-length) direction → [face, s, t] with s,t in 0..1. */
export function dirFace(d: ArrayLike<number>): [number, number, number] {
  const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
  const f = ax >= ay && ax >= az ? (d[0] > 0 ? 0 : 1) : ay >= az ? (d[1] > 0 ? 2 : 3) : d[2] > 0 ? 4 : 5;
  const F = FACES[f], m = 1 / dot(d, F[0]);
  return [f, (Math.atan(dot(d, F[1]) * m) / Q + 1) / 2, (Math.atan(dot(d, F[2]) * m) / Q + 1) / 2];
}
export function cellAt(d: ArrayLike<number>): number {
  const [f, s, t] = dirFace(d);
  const i = Math.min(N - 1, Math.max(0, Math.floor(s * N))), j = Math.min(N - 1, Math.max(0, Math.floor(t * N)));
  return f * N * N + j * N + i;
}

export interface Grid {
  dir: Float32Array;    // CELLS*3 unit centre directions
  area: Float32Array;   // world units²
  nb: Int32Array;       // CELLS*4 edge neighbours: +u, -u, +v, -v
  nb8: Int32Array;      // CELLS*8 edge + diagonal neighbours (-1 where a cube corner has none)
  nbDist: Float32Array; // CELLS*8 centre distances
  ea: Int32Array; eb: Int32Array;  // edge endpoints
  ew: Float32Array;     // edge length (world units)
  ed: Float32Array;     // centre distance across the edge
  edir: Float32Array;   // unit tangent a→b, ×3
  border: Int32Array;   // for each face, a (N+2)² lookup into cells (texture atlas with borders)
}

let cached: Grid | null = null;
export function grid(): Grid {
  if (cached) return cached;
  const dir = new Float32Array(CELLS * 3), area = new Float32Array(CELLS);
  const nb = new Int32Array(CELLS * 4), nb8 = new Int32Array(CELLS * 8).fill(-1), nbDist = new Float32Array(CELLS * 8);
  const e = 1e-5;
  for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = f * N * N + j * N + i;
    dir.set(faceDir(f, (i + 0.5) / N, (j + 0.5) / N), c * 3);
    const p00 = faceDir(f, i / N, j / N), p10 = faceDir(f, (i + 1) / N, j / N), p01 = faceDir(f, i / N, (j + 1) / N), p11 = faceDir(f, (i + 1) / N, (j + 1) / N);
    const ar = (a: V3, b: V3, q: V3) => { const x = cross(sub(b, a), sub(q, a)); return Math.hypot(x[0], x[1], x[2]) / 2; };
    area[c] = (ar(p00, p10, p11) + ar(p00, p11, p01)) * R * R;
    nb[c * 4] = cellAt(faceDir(f, (i + 1) / N + e, (j + 0.5) / N));
    nb[c * 4 + 1] = cellAt(faceDir(f, i / N - e, (j + 0.5) / N));
    nb[c * 4 + 2] = cellAt(faceDir(f, (i + 0.5) / N, (j + 1) / N + e));
    nb[c * 4 + 3] = cellAt(faceDir(f, (i + 0.5) / N, j / N - e));
    const dg = [[1, 1], [0, 1], [0, 0], [1, 0]];
    for (let k = 0; k < 4; k++) {
      nb8[c * 8 + k] = nb[c * 4 + k];
      const [a, b] = dg[k], q = cellAt(faceDir(f, (i + a) / N + (a ? e : -e), (j + b) / N + (b ? e : -e)));
      let dup = q === c; for (let m = 0; m < 4; m++) if (nb[c * 4 + m] === q) dup = true;
      nb8[c * 8 + 4 + k] = dup ? -1 : q;
    }
  }
  const D = (a: number, b: number) => 2 * R * Math.asin(Math.hypot(dir[a * 3] - dir[b * 3], dir[a * 3 + 1] - dir[b * 3 + 1], dir[a * 3 + 2] - dir[b * 3 + 2]) / 2);
  for (let c = 0; c < CELLS; c++) for (let k = 0; k < 8; k++) { const q = nb8[c * 8 + k]; if (q >= 0) nbDist[c * 8 + k] = D(c, q); }

  const ea: number[] = [], eb: number[] = [], ew: number[] = [], ed: number[] = [], edir: number[] = [];
  for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = f * N * N + j * N + i;
    for (let k = 0; k < 4; k++) {
      const q = nb[c * 4 + k];
      if (q < c) continue;
      const c0 = k === 0 ? [i + 1, j] : k === 1 ? [i, j] : k === 2 ? [i, j + 1] : [i, j];
      const c1 = k === 0 ? [i + 1, j + 1] : k === 1 ? [i, j + 1] : k === 2 ? [i + 1, j + 1] : [i + 1, j];
      const p = faceDir(f, c0[0] / N, c0[1] / N), r = faceDir(f, c1[0] / N, c1[1] / N);
      ea.push(c); eb.push(q); ew.push(Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]) * R); ed.push(D(c, q));
      const t = norm([dir[q * 3] - dir[c * 3], dir[q * 3 + 1] - dir[c * 3 + 1], dir[q * 3 + 2] - dir[c * 3 + 2]]);
      edir.push(t[0], t[1], t[2]);
    }
  }
  const M = N + 2, border = new Int32Array(6 * M * M);
  for (let f = 0; f < 6; f++) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const inI = i > 0 && i <= N, inJ = j > 0 && j <= N;
    let c: number;
    const ci = Math.min(N, Math.max(1, i)) - 1, cj = Math.min(N, Math.max(1, j)) - 1, base = f * N * N + cj * N + ci;
    if (inI && inJ) c = base;
    else if (inJ) c = nb[base * 4 + (i === 0 ? 1 : 0)];
    else if (inI) c = nb[base * 4 + (j === 0 ? 3 : 2)];
    else c = nb[base * 4 + (i === 0 ? 1 : 0)]; // cube corner: three cells meet, any is fine
    border[f * M * M + j * M + i] = c;
  }
  cached = { dir, area, nb, nb8, nbDist, ea: Int32Array.from(ea), eb: Int32Array.from(eb), ew: Float32Array.from(ew), ed: Float32Array.from(ed), edir: Float32Array.from(edir), border };
  return cached;
}

/** Bilinear sample of a per-cell field at any direction, continuous across cube edges. */
export function sample(field: ArrayLike<number>, d: ArrayLike<number>): number {
  const g = grid(), [f, s, t] = dirFace(d), M = N + 2;
  const x = s * N + 0.5, y = t * N + 0.5, i = Math.min(N, Math.floor(x)), j = Math.min(N, Math.floor(y)), a = x - i, b = y - j;
  const o = f * M * M + j * M + i, B = g.border;
  return (field[B[o]] * (1 - a) + field[B[o + 1]] * a) * (1 - b) + (field[B[o + M]] * (1 - a) + field[B[o + M + 1]] * a) * b;
}
export const cellDir = (c: number): V3 => { const d = grid().dir; return [d[c * 3], d[c * 3 + 1], d[c * 3 + 2]]; };
/** All cells within `deg` degrees of p. */
export function cellsWithin(p: ArrayLike<number>, deg: number): number[] {
  const g = grid(), k = Math.cos((deg * Math.PI) / 180), out: number[] = [];
  for (let c = 0; c < CELLS; c++) if (g.dir[c * 3] * p[0] + g.dir[c * 3 + 1] * p[1] + g.dir[c * 3 + 2] * p[2] >= k) out.push(c);
  return out;
}
