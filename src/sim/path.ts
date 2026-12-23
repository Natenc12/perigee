// A* over the cell grid, "optimistic": cells that are only temporarily impassable (under water, a lowered raft)
// cost more but are allowed, so walkers head for the crossing the player is about to open and wait at its edge.
import { CELLS, R, grid } from '../core/grid.ts';

const cost = new Float32Array(CELLS), from = new Int32Array(CELLS), stamp = new Int32Array(CELLS), closed = new Int32Array(CELLS);
let gen = 0;
// Binary heap
const hk = new Float32Array(CELLS * 8), hv = new Int32Array(CELLS * 8); let hn = 0;
function push(k: number, v: number) { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; }
function pop(): number {
  const top = hv[0], k = hk[--hn], v = hv[hn]; let i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
  hk[i] = k; hv[i] = v; return top;
}

/** Cost multiplier for entering `to` from `fr`: ≥1 passable, 0 = never passable. Return >1 for undesirable/blocked-for-now. */
export type Enter = (fr: number, to: number, dist: number) => number;

/** Returns cells from start to goal inclusive; if the goal is unreachable, a path to the reachable cell nearest it. `reached` says which. */
export function findPath(start: number, goal: number, enter: Enter, maxExpand = 24000, goalRadius = 0): { cells: number[]; reached: boolean; cost: number } {
  const g = grid(), D = g.dir, gx = D[goal * 3], gy = D[goal * 3 + 1], gz = D[goal * 3 + 2];
  const h = (c: number) => { const x = D[c * 3] - gx, y = D[c * 3 + 1] - gy, z = D[c * 3 + 2] - gz; return Math.sqrt(x * x + y * y + z * z) * R; };
  gen++; hn = 0; cost[start] = 0; from[start] = -1; stamp[start] = gen; push(h(start), start);
  let best = start, bh = h(start), n = 0, hit = -1;
  while (hn > 0 && n < maxExpand) {
    const c = pop(); if (closed[c] === gen) continue; closed[c] = gen; n++;
    const hc = h(c);
    if (hc < bh) { bh = hc; best = c; }
    if (c === goal || hc <= goalRadius) { hit = c; break; }
    for (let k = 0; k < 8; k++) {
      const q = g.nb8[c * 8 + k]; if (q < 0 || closed[q] === gen) continue;
      const d = g.nbDist[c * 8 + k], m = enter(c, q, d); if (m <= 0) continue;
      const nc = cost[c] + d * m;
      if (stamp[q] !== gen || nc < cost[q]) { stamp[q] = gen; cost[q] = nc; from[q] = c; push(nc + h(q), q); }
    }
  }
  const end = hit >= 0 ? hit : best, cells: number[] = [];
  for (let c = end; c !== -1; c = from[c]) cells.push(c);
  return { cells: cells.reverse(), reached: hit >= 0, cost: cost[end] };
}

/** Breadth-first search outward from `start` through cells allowed by `pass`; returns path to the first cell satisfying `ok`, or null. */
export function flood(start: number, pass: (fr: number, to: number) => boolean, ok: (c: number) => boolean, max = 4000): number[] | null {
  const g = grid(); gen++; const q = hv; let a = 0, b = 0; q[b++] = start; stamp[start] = gen; from[start] = -1;
  while (a < b && a < max) {
    const c = q[a++];
    if (ok(c)) { const out: number[] = []; for (let x = c; x !== -1; x = from[x]) out.push(x); return out.reverse(); }
    for (let k = 0; k < 8; k++) { const n = g.nb8[c * 8 + k]; if (n >= 0 && stamp[n] !== gen && pass(c, n)) { stamp[n] = gen; from[n] = c; q[b++] = n; } }
  }
  return null;
}
