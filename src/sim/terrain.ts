// A small language for sculpting planets. Ops run in order; each sees the height so far. Heights are world units
// above mean sea level (planet radius 10). Angles/widths are in degrees of arc: 1° ≈ 0.175 units ≈ one sim cell.
import { CELLS, grid } from '../core/grid.ts';
import { V3, clamp, dot, fbm, lerp, noise3, norm, ridged, sat, slerp, smax, smin, smooth, angle, DEG } from '../core/math.ts';

/** Paint channels consumed by the renderer: trodden path, dressed stone, garden/soil, snow. All 0..1. */
export type Paint = [path: number, stone: number, garden: number, snow: number];
type Op = { c: V3; cos: number; f: (p: V3, h: number, paint: Paint) => number };

const chord = (deg: number) => 2 * Math.sin((deg * DEG) / 2);

export class Terrain {
  ops: Op[] = [];
  seed: number;
  private wob: (p: V3) => number;
  constructor(seed = 1, private floorH = -1.35, private floorAmp = 0.35, private floorFreq = 2.4) {
    this.seed = seed;
    this.wob = (p) => noise3(p[0] * 6 + this.seed, p[1] * 6, p[2] * 6 + 3) * 0.6 + noise3(p[0] * 14, p[1] * 14 + this.seed, p[2] * 14) * 0.4;
  }
  private op(c: V3, deg: number, f: Op['f']) { this.ops.push({ c, cos: deg >= 180 ? -2 : Math.cos(deg * DEG), f }); return this; }

  /** Rounded island. r = mean shoreline (height 0), h = summit height. Around r the ground is a nearly level tidal flat,
   *  so the waterline sweeps in and out with the tide; beyond it the shelf falls to `base` over `edge` degrees.
   *  `top` (0..1) = fraction of r that is summit plateau; wobble = coastline irregularity in degrees. */
  land(at: V3, r: number, h: number, o: { edge?: number; wobble?: number; base?: number; k?: number; top?: number } = {}) {
    const { edge = Math.max(5, r * 0.6), wobble = r * 0.16, base = this.floorH - 0.2, k = 0.12, top = 0.22 } = o;
    return this.op(at, r + edge + wobble + 2, (p, h0) => {
      const a = angle(p, at) / DEG + this.wob(p) * wobble;
      return smax(h0, a < r ? h * (1 - smooth(top * r, r, a)) : base * smooth(r, r + edge, a), k);
    });
  }
  /** Steep-sided plateau. Cliffs are impassable on foot (unless a road climbs them). */
  mesa(at: V3, r: number, h: number, o: { cliff?: number; wobble?: number; stone?: number } = {}) {
    const { cliff = 1.6, wobble = 0.8, stone = 0 } = o;
    return this.op(at, r + cliff + wobble + 1, (p, h0, pt) => {
      const a = angle(p, at) / DEG + this.wob(p) * wobble, m = 1 - smooth(r - cliff / 2, r + cliff / 2, a);
      if (stone) pt[1] = Math.max(pt[1], stone * (1 - smooth(r - 0.4, r + 0.4, a)));
      return m <= 0 ? h0 : Math.max(h0, lerp(Math.min(h0, h), h, m));
    });
  }
  /** Bowl: carves down to `floor`, optionally raising a rim of `rim` height around it. Water that crests the rim stays. */
  basin(at: V3, r: number, floor: number, o: { rim?: number; rimWidth?: number; edge?: number; wobble?: number } = {}) {
    const { rim, rimWidth = 3, edge = 2.5, wobble = 0.4 } = o;
    return this.op(at, r + rimWidth * 2 + edge + 2, (p, h0) => {
      const a = angle(p, at) / DEG + this.wob(p) * wobble;
      let h = h0;
      if (rim !== undefined) { const t = 1 - smooth(rimWidth * 0.35, rimWidth, Math.abs(a - (r + rimWidth * 0.5))); h = smax(h, lerp(-3, rim, t), 0.12 * t + 0.001); }
      const m = 1 - smooth(r - edge, r, a);
      return lerp(h, Math.min(h, floor), m);
    });
  }
  /** Levels the ground along a polyline. `h` may be one height or one per point (ramps/stairs). Raises AND cuts.
   *  Painted as a path by default. w = full width of the flat part, edge = shoulder width. */
  road(pts: V3[], w: number, h: number | number[], o: { edge?: number; paint?: number; stone?: number; only?: 'raise' | 'cut'; curve?: boolean } = {}) {
    const { edge = 2, paint = 0.9, stone = 0, only, curve = true } = o, L = polyline(pts, typeof h === 'number' ? pts.map(() => h) : h, curve);
    return this.op(L.c, L.r + w / 2 + edge + 1, (p, h0, pt) => {
      const q = L.near(p), a = q.d, m = 1 - smooth(w / 2, w / 2 + edge, a);
      if (m <= 0) return h0;
      const inn = 1 - smooth(w * 0.28, w * 0.5, a + this.wob(p) * 0.5);
      pt[0] = Math.max(pt[0], paint * inn); if (stone) pt[1] = Math.max(pt[1], stone * inn);
      let t = lerp(h0, q.h, m);
      if (only === 'raise') t = Math.max(t, h0); else if (only === 'cut') t = Math.min(t, h0);
      return t;
    });
  }
  /** Unpainted sandbar/ridge: only ever raises. The classic tidal crossing: h between −0.35 (needs a deep ebb) and −0.05 (nearly always dry). */
  bar(pts: V3[], w: number, h: number | number[], o: { edge?: number; curve?: boolean } = {}) { return this.road(pts, w, h, { edge: o.edge ?? 5, paint: 0, only: 'raise', curve: o.curve }); }
  /** Channel: only ever cuts. */
  trench(pts: V3[], w: number, h: number | number[], o: { edge?: number; curve?: boolean } = {}) { return this.road(pts, w, h, { edge: o.edge ?? 2, paint: 0, only: 'cut', curve: o.curve }); }
  /** Wall/ridge that stands above its surroundings, steep both sides. */
  wall(pts: V3[], w: number, h: number | number[], o: { edge?: number; stone?: number } = {}) { return this.road(pts, w, h, { edge: o.edge ?? 1.1, paint: 0, stone: o.stone ?? 0, only: 'raise' }); }
  /** Flatten a disc to an exact height: building pads, lamp plinths, landings. */
  pad(at: V3, r: number, h: number, o: { edge?: number; stone?: number; path?: number } = {}) {
    const { edge = 1.5, stone = 0, path = 0 } = o;
    return this.op(at, r + edge + 1, (p, h0, pt) => {
      const a = angle(p, at) / DEG, m = 1 - smooth(r, r + edge, a), i = 1 - smooth(r * 0.7, r, a + this.wob(p) * 0.4);
      pt[1] = Math.max(pt[1], stone * i); pt[0] = Math.max(pt[0], path * i);
      return lerp(h0, h, m);
    });
  }
  /** Extra relief inside a disc (at omitted → everywhere). kind 'ridge' gives mountainous crests. */
  rough(amp: number, freq = 5, at?: V3, r = 180, kind: 'soft' | 'ridge' = 'soft') {
    const s = this.seed * 1.7;
    return this.op(at ?? [0, 1, 0], at ? r * 1.4 : 180, (p, h) => {
      const m = at ? 1 - smooth(r * 0.6, r * 1.3, angle(p, at) / DEG) : 1; if (m <= 0) return h;
      const n = kind === 'ridge' ? ridged(p[0] * freq + s, p[1] * freq, p[2] * freq, 4) * 2 - 1 : fbm(p[0] * freq + s, p[1] * freq, p[2] * freq, 4);
      return h + amp * n * m;
    });
  }
  paint(ch: 'path' | 'stone' | 'garden' | 'snow', at: V3, r: number, v = 1, edge = 2) {
    const i = { path: 0, stone: 1, garden: 2, snow: 3 }[ch];
    return this.op(at, r + edge + 2, (p, h, pt) => { pt[i] = Math.max(pt[i], v * (1 - smooth(r - edge, r + edge, angle(p, at) / DEG + this.wob(p) * 1.2))); return h; });
  }
  /** Escape hatch for bespoke shapes. */
  custom(at: V3, r: number, f: Op['f']) { return this.op(at, r, f); }

  private pt: Paint = [0, 0, 0, 0];
  /** Height at unit direction p. If `paint` is given it receives the paint channels. */
  private memo = new Float64Array(4096).fill(NaN); private known = -1;
  /** `height` of a place that will be asked about again: every frame somebody wants to know what a post or a moored boat stands on. The same number, remembered until another place takes its seat. */
  spot(p: V3): number {
    const m = this.memo; if (this.known !== this.ops.length) { m.fill(NaN); this.known = this.ops.length; } const k = Math.imul((p[0] * 1e7) | 0, 73856093) ^ Math.imul((p[1] * 1e7) | 0, 19349663) ^ Math.imul((p[2] * 1e7) | 0, 83492791), o = ((k ^ (k >>> 11) ^ (k >>> 22)) & 1023) << 2;
    if (m[o] !== p[0] || m[o + 1] !== p[1] || m[o + 2] !== p[2]) { m[o + 3] = this.height(p); m[o] = p[0]; m[o + 1] = p[1]; m[o + 2] = p[2]; } return m[o + 3];
  }
  height(p: V3, paint?: Paint): number {
    const pt = paint ?? this.pt; pt[0] = pt[1] = pt[2] = pt[3] = 0;
    const s = this.seed, F = this.floorFreq;
    let h = this.floorH + this.floorAmp * fbm(p[0] * F + s * 3.1, p[1] * F + 7, p[2] * F - s, 4);
    for (const o of this.ops) if (dot(p, o.c) >= o.cos) h = o.f(p, h, pt);
    // Fine grain everywhere but on worked ground.
    const calm = 1 - Math.max(pt[0], pt[1]) * 0.9;
    return h + calm * 0.028 * noise3(p[0] * 26 + s, p[1] * 26, p[2] * 26);
  }
  cells(): Float32Array {
    const D = grid().dir, h = new Float32Array(CELLS);
    for (let c = 0; c < CELLS; c++) h[c] = this.height([D[c * 3], D[c * 3 + 1], D[c * 3 + 2]]);
    return h;
  }
}
export { chord };

/** Great-circle polyline (optionally smoothed) with nearest-point queries. */
export function polyline(pts: V3[], hs: number[], curve = true) {
  const P: V3[] = [], H: number[] = [];
  const at = (i: number) => pts[clamp(i, 0, pts.length - 1)], ah = (i: number) => hs[clamp(i, 0, hs.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const n = Math.max(1, Math.ceil(angle(pts[i], pts[i + 1]) / DEG / 3));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      if (curve && pts.length > 2) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t2 = t * t, t3 = t2 * t;
        P.push(norm([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)) as V3));
      } else P.push(slerp(pts[i], pts[i + 1], t));
      H.push(lerp(ah(i), ah(i + 1), t));
    }
  }
  P.push(pts[pts.length - 1]); H.push(hs[hs.length - 1]);
  let c: V3 = [0, 0, 0]; for (const p of P) c = [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
  c = Math.hypot(...c) < 1e-3 ? P[0] : norm(c);
  let r = 0; for (const p of P) r = Math.max(r, angle(c, p) / DEG);
  const S = new Float64Array((P.length - 1) * 7); for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; S.set([a[0], a[1], a[2], x, y, z, x * x + y * y + z * z || 1], i * 7); }
  return {
    pts: P, hs: H, c, r,
    near(p: V3) {
      let best = 9, most = 81.1, bh = 0, bt = 0; const px = p[0], py = p[1], pz = p[2];
      for (let i = 0, o = 0; i < P.length - 1; i++, o += 7) {
        const u = px - S[o], v = py - S[o + 1], w = pz - S[o + 2], x = S[o + 3], y = S[o + 4], z = S[o + 5];
        const t = sat((u * x + v * y + w * z) / S[o + 6]), e = u - x * t, f = v - y * t, g = w - z * t;
        if (e * e + f * f + g * g > most) continue; const q = Math.hypot(e, f, g); // (slow, and its last digit counts: only for those that may be nearer)
        if (q < best) { best = q; most = q * q * (1 + 1e-12); bh = H[i] + (H[i + 1] - H[i]) * t; bt = (i + t) / (P.length - 1); }
      }
      if (P.length === 1) { best = Math.hypot(p[0] - P[0][0], p[1] - P[0][1], p[2] - P[0][2]); bh = H[0]; }
      return { d: (2 * Math.asin(Math.min(1, best / 2))) / DEG, h: bh, t: bt };
    },
  };
}
void smin;
