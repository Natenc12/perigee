// Shallow-water ocean on the sphere, driven by the tidal potential of the moon (and, later, the sun).
// Local-inertial scheme (after Bates, Horritt & Fewtrell 2010): flux lives on cell edges, depth in cells.
// Volume is conserved up to float error. Basins trap water because nothing tells them not to.
// The hot path runs in WebAssembly SIMD (native/ocean.c); `Fallback` below is the same maths, step for step, in plain TypeScript.
import { CELLS, N, FACES, cellAt, faceDir, grid, sample } from '../core/grid.ts';
import { V3, clamp, dot, smooth, tangent } from '../core/math.ts';
import { OCEAN_WASM } from './ocean.wasm.ts';

const G = 52;             // stylised gravity: the sea should chase the moon in a second or two
const SUB = 2, DT = 1 / 120;
const DRAG = 0.8;         // linear, 1/s — lets it slosh, then settle
const REST = 1.2;         // and this much more, coming on over two seconds, once the moon stands still: the first swell and its backwash are hers, the fifth is only waiting
const FRICTION = 0.0011;
// Against a sea that tears itself into spikes (a wave may not cross more than a cell in a step, or it feeds on itself). The same two numbers stand in native/ocean.c.
const DEEP = 2.4;         // no wave runs faster than it would in this much water, however high the sea has been heaped up
const AHEAD = 0.18;       // each cell is judged a little by where its surface is going: stills chop a cell or two wide at once, leaves long waves alone
export const DRY = 0.012; // depth below which a cell counts as dry

/** Second Legendre polynomial: +1 beneath the body and at its antipode, −½ on the ring between. */
export const P2 = (c: number) => 1.5 * c * c - 0.5;

type Exports = { memory: WebAssembly.Memory; ptr(i: number): number; reset(): void; tide(x: number, y: number, z: number, a: number, clear: number): void; step(dt: number, sub: number, g: number, drag: number, rest: number, fric: number): void; finish(dt: number, ks: number, kf: number, dry: number): void; pack(dry: number, ice: number): void; packed(i: number): number };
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
  /** 1 = flows, 0 = frozen solid; between the two, ice that is just letting go. */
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

  /** Advance 1/60 s. `still`: how long the moon has stood where it is. */
  step(still = 0) {
    const drag = Math.exp(-DRAG * DT), rest = (drag - Math.exp(-(DRAG + REST * smooth(0.8, 2.8, still)) * DT)) / DEEP; // the deep comes to rest first: what still runs in over a sill must not be held up
    if (this.x) this.x.step(DT, SUB, G, drag, rest, FRICTION); else this.js!.step(drag, rest);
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

/** Everything the solver must know about a face of the cube; all six are alike. Widths of cell edges, one over the distance across them, areas. */
function metrics() {
  const g = grid(), wx = new Float32Array(N * (N + 1)), ix = new Float32Array(N * (N + 1)), wy = new Float32Array(N * (N + 1)), iy = new Float32Array(N * (N + 1)), ia = new Float32Array(N * N), ar = new Float32Array(N * N);
  const D = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 10;
  for (let j = 0; j < N; j++) for (let i = 0; i <= N; i++) {
    const L = D(faceDir(4, i / N, j / N), faceDir(4, i / N, (j + 1) / N));
    // Across a cube edge the neighbour is this cell's mirror image, so the distance is twice cell-centre→edge.
    const inner = i > 0 && i < N, a = faceDir(4, (i - 0.5) / N, (j + 0.5) / N), b = faceDir(4, (i + 0.5) / N, (j + 0.5) / N), m = faceDir(4, i / N, (j + 0.5) / N);
    const W = inner ? D(a, b) : 2 * D(i === 0 ? b : a, m);
    wx[j * (N + 1) + i] = L; ix[j * (N + 1) + i] = 1 / W; wy[i * N + j] = L; iy[i * N + j] = 1 / W;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = 4 * N * N + j * N + i; ar[j * N + i] = g.area[c]; ia[j * N + i] = 1 / g.area[c]; }
  return { wx, ix, wy, iy, ia, ar };
}
/** Unit tangents along +u and +v at every cell: all x, then all y, then all z. */
function tangents() {
  const g = grid(), eu = new Float32Array(CELLS * 3), ev = new Float32Array(CELLS * 3);
  for (let c = 0; c < CELLS; c++) { const n = [g.dir[c * 3], g.dir[c * 3 + 1], g.dir[c * 3 + 2]], F = FACES[(c / (N * N)) | 0], u = tangent(F[1], n), v = tangent(F[2], n); for (let k = 0; k < 3; k++) { eu[c + k * CELLS] = u[k]; ev[c + k * CELLS] = v[k]; } }
  return { eu, ev };
}
function setupGeometry(f: (i: number, n: number) => Float32Array, I: (i: number, n: number) => Int32Array) {
  const g = grid(), T = tangents(), m = metrics(), dir = f(8, CELLS * 3); for (let c = 0; c < CELLS * 3; c++) dir[((c / 3) | 0) + (c % 3) * CELLS] = g.dir[c];
  f(9, CELLS * 3).set(T.eu); f(10, CELLS * 3).set(T.ev); I(11, CELLS * 4).set(g.nb);
  f(12, N * (N + 1)).set(m.wx); f(13, N * (N + 1)).set(m.ix); f(14, N * (N + 1)).set(m.wy); f(15, N * (N + 1)).set(m.iy); f(16, N * N).set(m.ia); f(17, N * N).set(m.ar);
  const gh = I(18, 6 * 4 * N);
  for (let q = 0; q < 6; q++) for (let k = 0; k < N; k++) {
    const at = (i: number, j: number) => q * N * N + j * N + i, o = q * 4 * N;
    gh[o + k] = g.nb[at(0, k) * 4 + 1]; gh[o + N + k] = g.nb[at(N - 1, k) * 4];
    gh[o + 2 * N + k] = g.nb[at(k, 0) * 4 + 3]; gh[o + 3 * N + k] = g.nb[at(k, N - 1) * 4 + 2];
  }
}
void cellAt;

/** New fluxes along one direction on every face: from c to c + n, for the first `I` cells of `J` rows. No branch in it that a processor could not foresee: a sea at rest is all signs. */
function flow(q: Float32Array, inv: Float32Array, n: number, I: number, J: number, bed: Float32Array, sf: Float32Array, hd: Float32Array, drag: number, rest: number): number {
  const dtg = DT * G, dtf = DT * G * FRICTION; let most = 0;
  for (let f = 0; f < 6; f++) for (let j = 0; j < J; j++) for (let i = 0, o = j * N, c = f * N * N + o; i < I; i++, o++, c++) {
    const e = c + n, s0 = sf[c], s1 = sf[e], b0 = bed[c], b1 = bed[e], h = (s0 + s1 + Math.abs(s0 - s1) - b0 - b1 - Math.abs(b0 - b1)) * 0.5; if (h <= 1e-4) { q[c] = 0; continue; } // the higher surface over the higher floor
    const q0 = q[c], hh = h * h, l = h * 7, k = h < DEEP ? h : DEEP, x = ((q0 + dtg * k * (hd[c] - hd[e]) * inv[o]) * (drag - rest * k) * hh) / (hh + dtf * Math.abs(q0)), a = Math.abs(x);
    q[c] = a > l ? (x > 0 ? l : -l) : a < 1e-7 ? 0 : x; if (a > most) most = a;
  }
  return most;
}
/** The solver used when WebAssembly is unavailable. Fluxes live on the +u and +v side of each cell; the seams between faces have a short list of their own. */
class Fallback {
  qx = new Float32Array(CELLS); qy = new Float32Array(CELLS); private q: Float32Array;
  private hd = new Float32Array(CELLS); private sf = new Float32Array(CELLS); private del = new Float32Array(CELLS); private out = new Float32Array(CELLS); private U = new Float32Array(CELLS); private V = new Float32Array(CELLS);
  private di = new Int32Array(CELLS + 1); private dj = new Int32Array(CELLS);
  // per cell of a face: metric of its +u and +v side; 0 where the face ends
  private wx = new Float32Array(N * N); private ix = new Float32Array(N * N); private wy = new Float32Array(N * N); private iy = new Float32Array(N * N); private ia: Float32Array; private ar: Float32Array; private T = tangents();
  private sa: Int32Array; private sb: Int32Array; private ka: Float32Array; private kb: Float32Array /* which way the seam faces, seen from either cell: ±1 along u, ±2 along v */; private sw: Float32Array; private si: Float32Array;
  constructor(private w: Water) {
    const m = metrics(), g = grid(), L: number[][] = []; this.ia = m.ia; this.ar = m.ar;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i; if (i < N - 1) { this.wx[o] = m.wx[j * (N + 1) + i + 1]; this.ix[o] = m.ix[j * (N + 1) + i + 1]; } if (j < N - 1) { this.wy[o] = m.wy[(j + 1) * N + i]; this.iy[o] = m.iy[(j + 1) * N + i]; } }
    const side = [1, -1, 2, -2], face = (c: number) => (c / (N * N)) | 0;
    for (let c = 0; c < CELLS; c++) for (let k = 0; k < 4; k++) { const n = g.nb[c * 4 + k]; if (n < c || face(n) === face(c)) continue; let r = 0; while (g.nb[n * 4 + r] !== c) r++; const i = c % N, j = ((c / N) | 0) % N, t = k < 2 ? j * (N + 1) : i; L.push([c, n, side[k], side[r], m.wx[k < 2 ? t : t * (N + 1)], m.ix[k < 2 ? t : t * (N + 1)]]); }
    this.sa = Int32Array.from(L, (x) => x[0]); this.sb = Int32Array.from(L, (x) => x[1]); this.ka = Float32Array.from(L, (x) => x[2]); this.kb = Float32Array.from(L, (x) => x[3]); this.sw = Float32Array.from(L, (x) => x[4]); this.si = Float32Array.from(L, (x) => x[5]); this.q = new Float32Array(L.length);
  }
  reset() { this.qx.fill(0); this.qy.fill(0); this.q.fill(0); this.del.fill(0); this.w.foam.fill(0); this.w.speed.fill(0); this.w.vel.fill(0); this.w.open.fill(1); }
  /** In passes, each its own small function: a browser compiles those far better than one long one. */
  step(drag: number, rest: number) {
    const { bed, open } = this.w; let icy = false; for (let c = 0; c < CELLS && !icy; c++) icy = open[c] !== 1;
    for (let s = 0; s < SUB; s++) { this.levels(); const mx = flow(this.qx, this.ix, 1, N - 1, N, bed, this.sf, this.hd, drag, rest), my = flow(this.qy, this.iy, N, N, N - 1, bed, this.sf, this.hd, drag, rest); this.seams(drag, rest); if (icy) this.ice(); this.limit(mx + my < 4); this.move(); }
  }
  private levels() { const { bed, d, eta } = this.w, { sf, hd, del } = this; for (let c = 0; c < CELLS; c++) { let t = d[c]; if (t < 0) d[c] = t = 0; t += bed[c]; sf[c] = t; hd[c] = t + AHEAD * del[c] - eta[c]; } }
  private seams(drag: number, rest: number) {
    const { bed, open } = this.w, { q, hd, sf, sa, sb, si } = this, dtg = DT * G, dtf = DT * G * FRICTION;
    for (let e = 0; e < q.length; e++) {
      const a = sa[e], b = sb[e], h = Math.max(sf[a], sf[b]) - Math.max(bed[a], bed[b]); if (h <= 1e-4) { q[e] = 0; continue; }
      const q0 = q[e], hh = h * h, l = h * 7, k = h < DEEP ? h : DEEP, x = ((q0 + dtg * k * (hd[a] - hd[b]) * si[e]) * (drag - rest * k) * hh) / (hh + dtf * Math.abs(q0)); q[e] = Math.abs(x) < 1e-7 ? 0 : clamp(x, -l, l) * open[a] * open[b];
    }
  }
  private ice() { const { open } = this.w, { qx, qy } = this; for (let c = 0, f = 0; f < 6; f++) for (let o = 0; o < N * N; o++, c++) { const k = open[c]; if (k === 1) continue; if (o % N < N - 1) qx[c] *= k; if (o % N) qx[c - 1] *= k; if (o < N * N - N) qy[c] *= k; if (o >= N) qy[c - N] *= k; } }
  /** No cell gives more than it has. `calm`: four sides together carry less than 8, which empties nothing deeper than half a unit (no side is longer than 7.14 × the area behind it). */
  private limit(calm: boolean) {
    const { d } = this.w, { qx, qy, q, out, wx, wy, ar, sa, sb, sw } = this; out.fill(0);
    for (let e = 0; e < q.length; e++) { const x = q[e]; if (x > 0) out[sa[e]] += x * sw[e]; else out[sb[e]] -= x * sw[e]; }
    for (let f = 0, c = 0; f < 6; f++) for (let o = 0; o < N * N; o++, c++) {
      if (calm && d[c] > 0.5 && out[c] === 0) { out[c] = 1; continue; }
      const i = o % N, l = i ? qx[c - 1] : 0, b = o >= N ? qy[c - N] : 0, r = i < N - 1 ? qx[c] : 0, t = o < N * N - N ? qy[c] : 0;
      const x = (out[c] + (r > 0 ? r * wx[o] : 0) + (t > 0 ? t * wy[o] : 0) - (l < 0 ? l * wx[o - 1] : 0) - (b < 0 ? b * wy[o - N] : 0)) * DT, v = d[c] * ar[o];
      if (x <= v) { out[c] = 1; continue; } const k = v / x; out[c] = k; if (r > 0) qx[c] = r * k; if (t > 0) qy[c] = t * k; if (l < 0) qx[c - 1] = l * k; if (b < 0) qy[c - N] = b * k;
    }
    for (let e = 0; e < q.length; e++) { const x = q[e]; if (x !== 0) q[e] = x * (x > 0 ? out[sa[e]] : out[sb[e]]); }
  }
  private move() {
    const { d } = this.w, { qx, qy, q, del, wx, wy, ia, sa, sb, sw } = this;
    for (let f = 0, c = 0; f < 6; f++) for (let j = 0, o = 0; j < N; j++) { let l = 0; for (let i = 0; i < N; i++, o++, c++) { const r = qx[c] * wx[o]; let g = l - r - qy[c] * wy[o]; l = r; if (j > 0) g += qy[c - N] * wy[o - N]; del[c] = g *= DT * ia[o]; d[c] += g; } }
    for (let e = 0; e < q.length; e++) { const x = q[e]; if (x === 0) continue; const a = sa[e], b = sb[e], f = x * sw[e] * DT, u = f * ia[a % (N * N)], v = f * ia[b % (N * N)]; del[a] -= u; d[a] -= u; del[b] += v; d[b] += v; }
  }
  private turn = 0;
  /** Speed, foam and current are worked out for half the globe at a time: nobody can see a thirtieth of a second in them. The surface itself is always fresh. */
  finish(dt: number, ks: number, kf: number) {
    const { d, surf, bed } = this.w, di = this.di; let n = 0;
    for (let c = 0; c < CELLS; c++) { const h = d[c]; if (h > DRY) surf[c] = bed[c] + h; else { if (h < 0) d[c] = 0; surf[c] = 1e9; di[n++] = c; } }
    this.edges(n); const whole = dt > 0.5; if (whole || this.turn === 0) this.derive(0, whole ? 6 : 3, dt * 2, whole ? ks : ks * (2 - ks), whole ? kf : kf * kf); if (!whole && this.turn === 1) this.derive(3, 6, dt * 2, ks * (2 - ks), kf * kf); this.turn ^= 1;
  }
  private derive(from: number, to: number, dt: number, ks: number, kf: number) {
    const { d, vel, speed, foam } = this.w, { qx, qy, q, U, V, sa, sb, ka, kb } = this, { eu, ev } = this.T, Y = CELLS, Z = 2 * CELLS, F = N * N, kq = 1 - ks;
    for (let f = from; f < to; f++) for (let j = 0, c = f * F; j < N; j++) for (let i = 0, l = 0; i < N; i++, c++) { const r = i < N - 1 ? qx[c] : 0; U[c] = l + r; l = r; V[c] = (j < N - 1 ? qy[c] : 0) + (j > 0 ? qy[c - N] : 0); }
    for (let e = 0; e < q.length; e++) { const x = q[e]; if (x === 0) continue; const a = ka[e], b = kb[e]; if (a === 1 || a === -1) U[sa[e]] += a * x; else V[sa[e]] += a * 0.5 * x; if (b === 1 || b === -1) U[sb[e]] -= b * x; else V[sb[e]] -= b * 0.5 * x; }
    for (let c = from * F, i = c * 3; c < to * F; c++, i += 3) {
      const h = d[c], u0 = U[c], v0 = V[c]; let m = 0;
      if (h > DRY && (u0 !== 0 || v0 !== 0)) {
        const r = 0.5 / (h + 0.02), u = u0 * r, v = v0 * r, x = eu[c] * u + ev[c] * v, y = eu[c + Y] * u + ev[c + Y] * v, z = eu[c + Z] * u + ev[c + Z] * v; vel[i] = x; vel[i + 1] = y; vel[i + 2] = z; m = Math.sqrt(x * x + y * y + z * z);
      } else vel[i] = vel[i + 1] = vel[i + 2] = 0;
      const s = speed[c] * kq + m * ks, w = foam[c] * kf + (m > 0.9 ? (m - 0.9) * (h < 0.35 ? 1.3 : 0.35) * dt : 0); speed[c] = s < 1e-6 ? 0 : s; foam[c] = w < 1e-6 ? 0 : w > 1 ? 1 : w;
    }
  }
  /** `n` dry cells wait in `di`: give the sheet something to do there. */
  private edges(n: number) {
    const { nb } = grid(), { surf, bed } = this.w, { out, di, dj } = this;
    // Carry the water's level two cells in under dry land, so the waterline is cut by the ground and not by the grid.
    for (let p = 0; p < 2; p++) {
      let left = 0, got = 0;
      for (let i = 0; i < n; i++) { const c = di[i]; let s = 0, k = 0; for (let m = c * 4, e = m + 4; m < e; m++) { const v = surf[nb[m]]; if (v < 1e8) { s += v; k++; } } if (k) { dj[got] = c; out[got++] = Math.min(s / k, bed[c] + DRY); } else di[left++] = c; }
      for (let i = 0; i < got; i++) surf[dj[i]] = out[i]; n = left;
    }
    // Inland, bury the sheet under the lowest neighbour, and deeper where the ground is broken: what a cell knows of a crag is not all there is to it.
    for (let i = 0; i < n; i++) { const c = di[i]; let lo = bed[c], hi = lo; for (let m = 0; m < 4; m++) { const b = bed[nb[c * 4 + m]]; if (b < lo) lo = b; if (b > hi) hi = b; } surf[c] = lo - 0.15 - 0.6 * (hi - lo); }
  }
}
