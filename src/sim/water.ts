// Shallow-water ocean on the sphere, driven by the tidal potential of the moon (and, later, the sun).
// Local-inertial scheme (after Bates, Horritt & Fewtrell 2010): flux lives on cell edges, depth in cells.
// Volume is conserved up to float error. Basins trap water because nothing tells them not to.
// The hot path runs in WebAssembly SIMD (native/ocean.c); `Fallback` below is the same maths in plain TypeScript.
import { CELLS, N, FACES, cellAt, faceDir, grid, sample } from '../core/grid.ts';
import { V3, dot, tangent } from '../core/math.ts';
import { OCEAN_WASM } from './ocean.wasm.ts';

const G = 52;             // stylised gravity: the sea should chase the moon in a second or two
const SUB = 2, DT = 1 / 120;
const DRAG = 0.8;         // linear, 1/s — lets it slosh, then settle
const FRICTION = 0.0011;
export const DRY = 0.012; // depth below which a cell counts as dry

/** Second Legendre polynomial: +1 beneath the body and at its antipode, −½ on the ring between. */
export const P2 = (c: number) => 1.5 * c * c - 0.5;

type Exports = { memory: WebAssembly.Memory; ptr(i: number): number; reset(): void; tide(x: number, y: number, z: number, a: number, clear: number): void; step(dt: number, sub: number, g: number, drag: number, fric: number): void; finish(dt: number, ks: number, kf: number, dry: number): void; pack(dry: number, ice: number): void; packed(i: number): number };
let mod: WebAssembly.Module | null = null;
const pool: Exports[] = [];
/** Compile the ocean core. Safe to skip: without it the TypeScript solver is used. */
export async function initOcean(spare = 3) {
  try {
    const bin = Uint8Array.from(atob(OCEAN_WASM), (c) => c.charCodeAt(0));
    mod = await WebAssembly.compile(bin);
    for (let i = 0; i < spare; i++) pool.push((await WebAssembly.instantiate(mod)).exports as unknown as Exports);
  } catch (e) { mod = null; console.warn('ocean: using fallback solver', e); }
}
function acquire(): Exports | null {
  const x = pool.pop(); if (x) return x;
  if (mod) try { return new WebAssembly.Instance(mod).exports as unknown as Exports; } catch { /* sync instantiate refused */ }
  return null;
}

export class Water {
  /** Effective floor (terrain + gates). Mutable: sluices raise and lower it. */
  bed: Float32Array; d: Float32Array; eta: Float32Array;
  /** Render surface: water level, extended a little way under dry land. */
  surf: Float32Array;
  /** Smoothed |velocity|; churned-up foam 0..1; tangent velocity ×3 (world units/s). */
  speed: Float32Array; foam: Float32Array; vel: Float32Array;
  /** 1 = flows, 0 = frozen solid. */
  open: Float32Array;
  volume = 0;
  private sheets: [Uint16Array, Uint16Array] | null = null; private cold: Float32Array | null = null;
  private x: Exports | null; private js: Fallback | null = null;

  constructor(terrain: Float32Array) {
    const x = (this.x = acquire());
    if (x) {
      const f = (i: number, n: number) => new Float32Array(x.memory.buffer, x.ptr(i), n), I = (i: number, n: number) => new Int32Array(x.memory.buffer, x.ptr(i), n);
      [this.bed, this.d, this.eta, this.surf, this.speed, this.foam] = [0, 1, 2, 3, 4, 5].map((i) => f(i, CELLS));
      this.vel = f(6, CELLS * 3); this.open = f(7, CELLS);
      setupGeometry(f, I); const T = grid().border, b = x.memory.buffer; new Int32Array(b, x.packed(2), T.length).set(T); x.reset(); this.sheets = [new Uint16Array(b, x.packed(0), T.length * 4), new Uint16Array(b, x.packed(1), T.length * 4)]; this.cold = new Float32Array(b, x.packed(3), CELLS);
    } else {
      const a = (n = CELLS) => new Float32Array(n);
      this.bed = a(); this.d = a(); this.eta = a(); this.surf = a(); this.speed = a(); this.foam = a(); this.vel = a(CELLS * 3); this.open = a().fill(1);
      this.js = new Fallback(this);
    }
    this.bed.set(terrain);
  }
  /** Return the wasm instance to the pool. The arrays must not be used afterwards. */
  dispose() { if (this.x) { pool.push(this.x); this.x = null; } }

  /** amp·P2 for each attracting body. */
  setPotential(bodies: { dir: ArrayLike<number>; amp: number }[]) {
    if (!bodies.length) { this.eta.fill(0); return; }
    bodies.forEach((b, i) => {
      if (this.x) return this.x.tide(b.dir[0], b.dir[1], b.dir[2], b.amp, i ? 0 : 1);
      const D = grid().dir, eta = this.eta, [x, y, z] = [b.dir[0], b.dir[1], b.dir[2]], a = b.amp;
      for (let c = 0, k = 0; c < CELLS; c++, k += 3) { const p = D[k] * x + D[k + 1] * y + D[k + 2] * z, v = a * (1.5 * p * p - 0.5); eta[c] = i ? eta[c] + v : v; }
    });
  }

  /** Fill to equilibrium: cells connected to `seed` below the tide sit at sea+eta; everything else starts dry. */
  fill(sea: number, seed: number, pools: { cells: number[]; level: number }[] = []) {
    const g = grid(), { d, bed, eta } = this;
    this.x ? this.x.reset() : this.js!.reset();
    d.fill(0);
    const seen = new Uint8Array(CELLS), st = [seed]; seen[seed] = 1;
    while (st.length) {
      const c = st.pop()!; d[c] = Math.max(0, sea + eta[c] - bed[c]);
      for (let k = 0; k < 4; k++) { const n = g.nb[c * 4 + k]; if (!seen[n] && sea + eta[n] > bed[n]) { seen[n] = 1; st.push(n); } }
    }
    for (const p of pools) for (const c of p.cells) d[c] = Math.max(d[c], p.level - bed[c]);
    this.volume = this.measure();
    this.finish(1);
  }
  measure() { const a = grid().area; let v = 0; for (let c = 0; c < CELLS; c++) v += this.d[c] * a[c]; return v; }

  /** Advance 1/60 s. */
  step() {
    const drag = Math.exp(-DRAG * DT);
    if (this.x) this.x.step(DT, SUB, G, drag, FRICTION); else this.js!.step(drag);
    this.finish(DT * SUB);
  }
  private finish(dt: number) {
    const ks = 1 - Math.exp(-6 * dt), kf = Math.exp(-0.9 * dt);
    if (this.x) this.x.finish(dt, ks, kf, DRY); else this.js!.finish(dt, ks, kf);
  }
  /** The two textures the renderer wants (surface, speed, foam, wet sand · velocity, frost), as half floats; null without WebAssembly. */
  pack(dry: number, cold: Float32Array | null) { if (!this.x) return null; if (cold) this.cold!.set(cold); this.x.pack(dry, cold ? 1 : 0); return this.sheets; }
  depthAt(p: ArrayLike<number>) { return sample(this.d, p); }
  surfaceAt(p: ArrayLike<number>) { return sample(this.surf, p); }
  /** Where the sea would settle at p given time: useful for hints and for authoring. */
  static equilibrium(sea: number, amp: number, moon: V3, p: V3) { return sea + amp * P2(dot(moon, p)); }
}

function setupGeometry(f: (i: number, n: number) => Float32Array, I: (i: number, n: number) => Int32Array) {
  const g = grid();
  f(8, CELLS * 3).set(g.dir); I(11, CELLS * 4).set(g.nb);
  const eu = f(9, CELLS * 3), ev = f(10, CELLS * 3);
  for (let c = 0; c < CELLS; c++) {
    const n = [g.dir[c * 3], g.dir[c * 3 + 1], g.dir[c * 3 + 2]], F = FACES[(c / (N * N)) | 0];
    eu.set(tangent(F[1], n), c * 3); ev.set(tangent(F[2], n), c * 3);
  }
  const wx = f(12, N * (N + 1)), ix = f(13, N * (N + 1)), wy = f(14, N * (N + 1)), iy = f(15, N * (N + 1)), ia = f(16, N * N), ar = f(17, N * N);
  const D = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 10;
  for (let j = 0; j < N; j++) for (let i = 0; i <= N; i++) {
    const L = D(faceDir(4, i / N, j / N), faceDir(4, i / N, (j + 1) / N));
    // Across a cube edge the neighbour is this cell's mirror image, so the distance is twice cell-centre→edge.
    const inner = i > 0 && i < N, a = faceDir(4, (i - 0.5) / N, (j + 0.5) / N), b = faceDir(4, (i + 0.5) / N, (j + 0.5) / N), m = faceDir(4, i / N, (j + 0.5) / N);
    const W = inner ? D(a, b) : 2 * D(i === 0 ? b : a, m);
    wx[j * (N + 1) + i] = L; ix[j * (N + 1) + i] = 1 / W; wy[i * N + j] = L; iy[i * N + j] = 1 / W;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = 4 * N * N + j * N + i; ar[j * N + i] = g.area[c]; ia[j * N + i] = 1 / g.area[c]; }
  const gh = I(18, 6 * 4 * N);
  for (let q = 0; q < 6; q++) for (let k = 0; k < N; k++) {
    const at = (i: number, j: number) => q * N * N + j * N + i, o = q * 4 * N;
    gh[o + k] = g.nb[at(0, k) * 4 + 1]; gh[o + N + k] = g.nb[at(N - 1, k) * 4];
    gh[o + 2 * N + k] = g.nb[at(k, 0) * 4 + 3]; gh[o + 3 * N + k] = g.nb[at(k, N - 1) * 4 + 2];
  }
}
void cellAt;

/** Edge-list solver used when WebAssembly is unavailable. */
class Fallback {
  q = new Float32Array(grid().ea.length); out = new Float32Array(CELLS); hd = new Float32Array(CELLS); di = new Int32Array(CELLS);
  ied = grid().ed.map((x) => 1 / x); ia = grid().area.map((x) => 1 / x);
  constructor(private w: Water) {}
  reset() { this.q.fill(0); this.w.foam.fill(0); this.w.speed.fill(0); this.w.vel.fill(0); this.w.open.fill(1); }
  step(drag: number) {
    const { ea, eb, ew, area } = grid(), E = ea.length, { bed, d, eta, open } = this.w, { q, out, hd, ied, ia } = this, dtg = DT * G, dtf = DT * G * FRICTION;
    for (let s = 0; s < SUB; s++) {
      out.fill(0);
      for (let c = 0; c < CELLS; c++) hd[c] = bed[c] + d[c];
      for (let e = 0; e < E; e++) {
        const a = ea[e], b = eb[e], sa = hd[a], sb = hd[b], ba = bed[a], bb = bed[b], hf = (sa > sb ? sa : sb) - (ba > bb ? ba : bb);
        if (hf <= 1e-4 || !(open[a] && open[b])) { q[e] = 0; continue; }
        const q0 = q[e]; let nq = ((q0 + dtg * hf * (sa - sb + eta[b] - eta[a]) * ied[e]) * drag) / (1 + (dtf * Math.abs(q0)) / (hf * hf));
        const lim = hf * 7; nq = nq > lim ? lim : nq < -lim ? -lim : nq;
        if (nq < 1e-7 && nq > -1e-7) { q[e] = 0; continue; }
        q[e] = nq; if (nq > 0) out[a] += nq * ew[e]; else out[b] -= nq * ew[e];
      }
      for (let c = 0; c < CELLS; c++) { const o = out[c] * DT, v = d[c] * area[c]; out[c] = o > v ? v / o : 1; }
      for (let e = 0; e < E; e++) {
        const q0 = q[e]; if (q0 === 0) continue;
        const a = ea[e], b = eb[e], w = q0 * (q0 > 0 ? out[a] : out[b]); q[e] = w; const f = w * ew[e] * DT; d[a] -= f * ia[a]; d[b] += f * ia[b];
      }
      for (let c = 0; c < CELLS; c++) if (d[c] < 0) d[c] = 0;
    }
  }
  finish(dt: number, ks: number, kf: number) {
    const { ea, eb, edir, nb } = grid(), { d, vel, speed, foam, surf, bed } = this.w, { q, out, di } = this, E = ea.length;
    vel.fill(0);
    for (let e = 0, i = 0; e < E; e++, i += 3) {
      const f = q[e] * 0.5; if (f === 0) continue;
      const a = ea[e] * 3, b = eb[e] * 3;
      for (let k = 0; k < 3; k++) { vel[a + k] += edir[i + k] * f; vel[b + k] += edir[i + k] * f; }
    }
    for (let c = 0, i = 0; c < CELLS; c++, i += 3) {
      const h = d[c], v = h > DRY ? Math.hypot(vel[i], vel[i + 1], vel[i + 2]) / (h + 0.02) : 0, inv = h > DRY ? 1 / (h + 0.02) : 0;
      vel[i] *= inv; vel[i + 1] *= inv; vel[i + 2] *= inv;
      speed[c] += (v - speed[c]) * ks; if (speed[c] < 1e-6) speed[c] = 0;
      foam[c] = Math.min(1, foam[c] * kf + (v > 0.9 ? (v - 0.9) * (h < 0.35 ? 1.3 : 0.35) * dt : 0)); if (foam[c] < 1e-6) foam[c] = 0;
      surf[c] = h > DRY ? bed[c] + h : 1e9;
    }
    for (let p = 0; p < 2; p++) {
      let n = 0;
      for (let c = 0; c < CELLS; c++) if (surf[c] > 1e8) { let s = 0, k = 0; for (let m = 0; m < 4; m++) { const v = surf[nb[c * 4 + m]]; if (v < 1e8) { s += v; k++; } } if (k) { di[n] = c; out[n++] = Math.min(s / k, bed[c] + DRY); } }
      for (let i = 0; i < n; i++) surf[di[i]] = out[i];
    }
    // Dry ground: hide the sheet under the lowest neighbour, or it pokes out of every sheer step.
    for (let c = 0; c < CELLS; c++) if (surf[c] > 1e8) { let b = bed[c]; for (let m = 0; m < 4; m++) { const v = bed[nb[c * 4 + m]]; if (v < b) b = v; } surf[c] = b - 0.15; }
  }
}
