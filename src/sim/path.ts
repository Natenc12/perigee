// A* over the cell grid, "optimistic": cells that are only temporarily impassable (under water, a lowered raft)
// cost more but are allowed, so walkers head for the crossing the player is about to open and wait at its edge.
import { CELLS, R, grid } from '../core/grid.ts';

const cost = new Float32Array(CELLS), from = new Int32Array(CELLS), stamp = new Int32Array(CELLS), closed = new Int32Array(CELLS);
let gen = 0;
/** Binary heap of cells, nearest first. */
class Heap {
  k = new Float32Array(CELLS * 8); v = new Int32Array(CELLS * 8); n = 0;
  push(k: number, v: number) { const { k: K, v: V } = this; let i = this.n++; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop(): number {
    const { k: K, v: V } = this, top = V[0], n = --this.n, k = K[n], v = V[n]; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; }
    K[i] = k; V[i] = v; return top;
  }
}
const heap = new Heap();

/** Cost multiplier for entering `to` from `fr`: ≥1 passable, 0 = never passable. Return >1 for undesirable/blocked-for-now. */
export type Enter = (fr: number, to: number, dist: number) => number;
export interface Route { cells: number[]; reached: boolean; cost: number }

/** Returns cells from start to goal inclusive; if the goal is unreachable, a path to the reachable cell nearest it. `reached` says which. */
export function findPath(start: number, goal: number, enter: Enter, maxExpand = 24000, goalRadius = 0): Route {
  const g = grid(), D = g.dir, gx = D[goal * 3], gy = D[goal * 3 + 1], gz = D[goal * 3 + 2];
  const h = (c: number) => { const x = D[c * 3] - gx, y = D[c * 3 + 1] - gy, z = D[c * 3 + 2] - gz; return Math.sqrt(x * x + y * y + z * z) * R; };
  gen++; heap.n = 0; cost[start] = 0; from[start] = -1; stamp[start] = gen; heap.push(h(start), start);
  let best = start, bh = h(start), n = 0, hit = -1;
  while (heap.n > 0 && n < maxExpand) {
    const c = heap.pop(); if (closed[c] === gen) continue; closed[c] = gen; n++;
    const hc = h(c);
    if (hc < bh) { bh = hc; best = c; }
    if (c === goal || hc <= goalRadius) { hit = c; break; }
    for (let k = 0; k < 8; k++) {
      const q = g.nb8[c * 8 + k]; if (q < 0 || closed[q] === gen) continue;
      const d = g.nbDist[c * 8 + k], m = enter(c, q, d); if (m <= 0) continue;
      const nc = cost[c] + d * m;
      if (stamp[q] !== gen || nc < cost[q]) { stamp[q] = gen; cost[q] = nc; from[q] = c; heap.push(nc + h(q), q); }
    }
  }
  const end = hit >= 0 ? hit : best, cells: number[] = [];
  for (let c = end; c !== -1; c = from[c]) cells.push(c);
  return { cells: cells.reverse(), reached: hit >= 0, cost: cost[end] };
}

/** Breadth-first search outward from `start` through cells allowed by `pass`; returns path to the first cell satisfying `ok`, or null. */
export function flood(start: number, pass: (fr: number, to: number) => boolean, ok: (c: number) => boolean, max = 4000): number[] | null {
  const g = grid(); gen++; const q = heap.v; let a = 0, b = 0; q[b++] = start; stamp[start] = gen; from[start] = -1;
  while (a < b && a < max) {
    const c = q[a++];
    if (ok(c)) { const out: number[] = []; for (let x = c; x !== -1; x = from[x]) out.push(x); return out.reverse(); }
    for (let k = 0; k < 8; k++) { const n = g.nb8[c * 8 + k]; if (n >= 0 && stamp[n] !== gen && pass(c, n)) { stamp[n] = gen; from[n] = c; q[b++] = n; } }
  }
  return null;
}

/** All a pair of feet has to know about the ground. */
export interface Land {
  bed: Float32Array; d: Float32Array; open: Float32Array; deck: Float32Array; block: Uint8Array; /** cells that sometimes carry a deck */ dyn: Uint8Array;
  /** steepest step, rise over run */ slope: number; /** she wades this deep */ wade: number; /** ground below this is never dry */ ebb: number; ice: boolean; /** …and no ice ever lies higher than this */ top: number;
  /** the noon sun, or null */ sunlit: ((c: number) => boolean) | null;
}
/** A step too steep for her, beside a sea that freezes: that may stand at another height tomorrow, and this one is the dearer the further the sea has still to come. (There is usually a way round, and she takes it rather than wait under a wall.)
 *  But no ice ever comes level with the top of a cliff; and what she waits for may be water yet, on either side of the step. */
function chasm(L: Land, a: number, b: number, fa: number, fb: number, wet: number, moves: number, dist: number): number {
  const run = L.slope * dist, from = L.open[a] === 0 ? fa : Math.max(fa, L.bed[a] + L.d[a]); if ((!moves && wet <= L.wade && from - fa <= L.wade) || Math.max(fa, fb) > L.top + 0.25) return 0;
  return 50 + 50 * Math.max(0, Math.abs(fb + wet - from) - run);
}
/** What it costs to step from a to b, `dist` apart: ≥1, or 0 for never. `strict`: only what can be walked this very moment. */
export function footstep(L: Land, a: number, b: number, dist: number, strict: boolean, /** the cells of doors that will be opened for her */ doors: Set<number> | null = null): number {
  if (L.block[b]) return 0; const { bed, deck } = L, dyn = L.dyn[b], fa = deck[a] > bed[a] ? deck[a] : bed[a], fb = deck[b] > bed[b] ? deck[b] : bed[b], rise = fb - fa; if (fb < L.ebb && !dyn) return 0;
  // What she can come down she can climb up again, to the hair: a step that only goes one way is a trap. Not so onto ice or a pontoon: those come and go, and she may jump down a little further.
  const wet = L.open[b] === 0 ? 0 : bed[b] + L.d[b] - fb, moves = dyn || L.dyn[a];
  if ((rise > 0 ? rise : moves ? -rise * 0.8 : -rise) > L.slope * dist + 0.03) return strict ? 0 : L.ice ? chasm(L, a, b, fa, fb, wet, moves, dist) : moves || doors?.has(a) || doors?.has(b) ? 12 : 0; // (a deck may come level)
  let k = rise > 0 ? 1 + (rise / dist) * 0.8 : 1;
  if (wet > L.wade) { if (strict) return 0; k += 5 + wet * 26; } else if (wet > 0.03) k += 0.6;
  if (L.sunlit !== null && L.sunlit(b)) { if (strict) return 0; k += 5; }
  return k;
}

/** What she can reach from where she stands may be this much higher or lower. (She bends down to a thing within half a unit: whoever plans is a little stricter.) */
export const LEVEL = 0.4;

/**
 * A search on foot that can be put down and taken up again, so that a long one never costs a frame. First for a way that is open now;
 * only when there is none, for the crossing to wait at.
 */
export class Way {
  private cost = new Float32Array(CELLS); private from = new Int32Array(CELLS); private stamp = new Int32Array(CELLS); private heap = new Heap(); private gen = 0;
  private start = 0; private goal = 0; private r = 0; private left = 0; private best = 0; private bh = 0; private strict = true; private both = true;
  busy = false; route: Route = { cells: [], reached: false, cost: 0 }; /** the way found is open now */ open = false; from0 = 0; /** shut doors that are worth waiting at, this once */ doors: Set<number> | null = null;
  constructor(private L: Land) {}
  /** `mode`: 'open' only a way that is open now, 'any' the best that may come, 'both' the one and then the other. `r`: this near the goal will do, on the same level with it: at the foot of a wall she is not beside what stands on top.
   *  `near`: (for a vessel, which lies at no level) coming this close on a way that is open is better than waiting for one that leads all the way; but not to a place higher than `top`, from which she could not get on. */
  begin(start: number, goal: number, r: number, mode: 'open' | 'any' | 'both', max = 24000, near = 0, top = 99) { this.near = near; this.top = top; this.start = this.from0 = start; this.goal = goal; this.r = r; this.max = max; this.both = mode === 'both'; this.arm(mode !== 'any'); this.busy = true; return this; }
  private max = 0; private near = 0; private top = 99;
  private arm(strict: boolean) { const s = this.start; this.strict = strict; this.gen += 2; this.heap.n = 0; this.cost[s] = 0; this.from[s] = -1; this.stamp[s] = this.gen; this.best = s; this.bh = strict && this.floor(s) > this.top ? 99 : this.h(s); this.left = this.max; this.heap.push(this.bh, s); }
  private h(c: number) { const D = grid().dir, g = this.goal * 3, x = D[c * 3] - D[g], y = D[c * 3 + 1] - D[g + 1], z = D[c * 3 + 2] - D[g + 2]; return Math.sqrt(x * x + y * y + z * z) * R; }
  /** Look at up to `n` more cells. True when it is over and `route` is there. */
  run(n = 1e9): boolean {
    while (this.busy && n > 0) {
      const m = Math.min(n, this.left), hit = this.look(m); n -= m; this.left -= m; if (hit === -2 && this.left > 0) return false;
      if (hit < 0 && this.strict && this.both && this.bh > this.near) { this.arm(false); continue; }
      const end = hit >= 0 ? hit : this.best, cells: number[] = []; for (let c = end; c !== -1; c = this.from[c]) cells.push(c);
      this.route = { cells: cells.reverse(), reached: hit >= 0 || (this.strict && this.bh <= this.near), cost: this.cost[end] }; this.open = this.route.reached && this.strict; this.busy = false;
    }
    return !this.busy;
  }
  private floor(c: number) { const { bed, deck } = this.L; return deck[c] > bed[c] ? deck[c] : bed[c]; }
  /** The cell that will do, −1 when there is none, −2 when there is more to look at. */
  private look(n: number): number {
    const { cost, from, stamp, heap, gen, goal, r, L, strict } = this, { nb8, nbDist, dir: D } = grid(), gx = D[goal * 3], gy = D[goal * 3 + 1], gz = D[goal * 3 + 2], shut = gen + 1, level = this.near > 0 ? NaN : this.floor(goal);
    while (heap.n > 0) {
      if (n <= 0) return -2; const c = heap.pop(); if (stamp[c] === shut) continue; stamp[c] = shut; n--;
      const x = D[c * 3] - gx, y = D[c * 3 + 1] - gy, z = D[c * 3 + 2] - gz, hc = Math.sqrt(x * x + y * y + z * z) * R, g0 = cost[c]; if (hc < this.bh && (!strict || this.floor(c) <= this.top)) { this.bh = hc; this.best = c; } /* (no way through: as near as she can get, however far round. Charging for the detour was tried and left out: no better over forty runs of chapter 9, and in one of them it turned her back below the Rock) */ if (c === goal || (hc <= r && !(Math.abs(this.floor(c) - level) > LEVEL))) return c;
      for (let e = c * 8, end = e + 8; e < end; e++) {
        const q = nb8[e]; if (q < 0 || stamp[q] === shut) continue; const dist = nbDist[e], m = footstep(L, c, q, dist, strict, this.doors); if (m <= 0) continue;
        const nc = g0 + dist * m; if (stamp[q] === gen && nc >= cost[q]) continue;
        stamp[q] = gen; cost[q] = nc; from[q] = c; const u = D[q * 3] - gx, v = D[q * 3 + 1] - gy, w = D[q * 3 + 2] - gz; heap.push(nc + Math.sqrt(u * u + v * v + w * w) * R, q);
      }
    }
    return -1;
  }
}
