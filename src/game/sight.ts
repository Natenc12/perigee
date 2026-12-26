// What stands between the eye and a thing: the land, and everything solid on it, by the very shapes that are drawn. So the camera knows a fence from a house,
// a birch it can look past from a willow it cannot, and the bushes that nobody placed.
import { R, cellAt, cellDir } from '../core/grid.ts';
import { V3, angle, cross, dot, mad, norm, scale, slerp, sub, tangent } from '../core/math.ts';
import { FLOATS, cut } from '../render/kit.ts';
import { MODELS } from '../render/models/index.ts';
import type { World } from '../sim/world.ts';

declare module '../sim/types.ts' {
  interface Closing { /** what the words over this picture speak of, besides the people: it is in it, whole, and they are not spoken before it is. `h`: its middle over the ground, `r`: half its size */ with?: { at: V3; h?: number; r?: number }[]; /** still water in which the moon is to be seen, small and round, when the last lamp burns: here (it lies in the picture's `with` as well) */ mirror?: V3 }
  interface Beat { /** at the end of a chapter: these words wait, nine seconds at the most, till this is so, and all that comes after them waits too */ till?: (w: World) => boolean }
}
/** The triangles of a kind, cut coarsely, and how far they reach from its foot. Worked out once for the whole game. */
interface Form { p: Float32Array; r: number }
const FORMS = new Map<string, Form>();
const formOf = (kind: string): Form => { let f = FORMS.get(kind); if (!f) { const was = cut.eps; cut.eps = 0.03 / ((MODELS[kind] as { unit?: number }).unit ?? 1); const p = new Float32Array(MODELS[kind]().p); cut.eps = was; let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i], p[i + 1], p[i + 2])); FORMS.set(kind, (f = { p, r })); } return f; };
/** Too low, or too thin, to hide anybody. */
const SLIGHT = /^(grass|flowers|pebbles|shell|starfish|wrack|leaf_litter|heather|mushroom|fern|kelp|coral|moonflower|lantern_string|crab|gull|cat|smoke|glow|bead|table)/;
/** The lamps that are more than a post. They are not among the things placed once for all. */
const STOUT: Record<string, [h: number, r: number]> = { shrine: [0.72, 0.26], stone: [0.5, 0.2], light: [2.5, 0.42] };
const CROWN = R + 2.7; // nothing in the land is higher

export class Sight {
  private at = new Float32Array(0); private kind: Form[] = []; private m: number[][] = []; private lamps: { at: V3; h: number; r: number }[] = [];
  constructor(private w: World, /** everything the picture has standing in it: kind → instances (Batches.fixed) */ fixed: Map<string, number[]> | null) {
    const at: number[] = []; for (const [name, a] of fixed ?? []) if (MODELS[name] && !SLIGHT.test(name)) for (let o = 0; o < a.length; o += FLOATS) { const f = formOf(name), s = Math.hypot(a[o], a[o + 4], a[o + 8]); if (f.r * s < 0.12) continue; at.push(a[o + 3], a[o + 7], a[o + 11], f.r * s); this.kind.push(f); this.m.push([a[o], a[o + 4], a[o + 8], a[o + 1], a[o + 5], a[o + 9], a[o + 2], a[o + 6], a[o + 10]].map((x) => x / (s * s))); }
    this.at = new Float32Array(at); this.lamps = w.lamps.filter((l) => STOUT[l.kind]).map((l) => ({ at: l.at, h: l.ground + STOUT[l.kind][0], r: STOUT[l.kind][1] }));
  }
  /** Can this point be seen by an eye a long way off in direction `dir`? */
  clear(p: V3, dir: V3): boolean {
    const bed = this.w.water.bed, b = dot(p, dir), pp = dot(p, p), out = Math.sqrt(Math.max(0, b * b - pp + CROWN * CROWN)), own = norm(p); if (b < 0 && pp - b * b < (R - 0.8) ** 2) return false; // (the world itself)
    for (let s = Math.max(0.14, -b - out), end = -b + out; s < end; s += s < 1.2 ? 0.1 : 0.2) { const x = p[0] + dir[0] * s, y = p[1] + dir[1] * s, z = p[2] + dir[2] * s, r = Math.hypot(x, y, z), n: V3 = [x / r, y / r, z / r]; if (r < CROWN && bed[cellAt(n)] + R > r + 0.02) return false; for (const l of this.lamps) if (r < R + l.h && angle(n, l.at) * R < l.r && angle(own, l.at) * R > l.r * 0.9) return false; }
    const A = this.at; for (let i = 0, k = 0; k < A.length; i++, k += 4) { const x = A[k] - p[0], y = A[k + 1] - p[1], z = A[k + 2] - p[2], t = x * dir[0] + y * dir[1] + z * dir[2], r = A[k + 3]; if (t < -r || x * x + y * y + z * z - t * t > r * r) continue; if (this.strikes(i, -x, -y, -z, dir)) return false; }
    return true;
  }
  /** How much of a row of points can be seen, 0..1. */
  share(ps: V3[], dir: V3) { let n = 0; for (const p of ps) if (this.clear(p, dir)) n++; return n / Math.max(1, ps.length); }
  /** The ray from (x, y, z), seen from the foot of this thing, against its triangles. */
  private strikes(i: number, x: number, y: number, z: number, d: V3): boolean {
    const M = this.m[i], P = this.kind[i].p, ox = M[0] * x + M[1] * y + M[2] * z, oy = M[3] * x + M[4] * y + M[5] * z, oz = M[6] * x + M[7] * y + M[8] * z, dx = M[0] * d[0] + M[1] * d[1] + M[2] * d[2], dy = M[3] * d[0] + M[4] * d[1] + M[5] * d[2], dz = M[6] * d[0] + M[7] * d[1] + M[8] * d[2];
    for (let k = 0; k < P.length; k += 9) {
      const ax = P[k], ay = P[k + 1], az = P[k + 2], e1x = P[k + 3] - ax, e1y = P[k + 4] - ay, e1z = P[k + 5] - az, e2x = P[k + 6] - ax, e2y = P[k + 7] - ay, e2z = P[k + 8] - az, hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (det > -1e-9 && det < 1e-9) continue;
      const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue; if (f * (e2x * qx + e2y * qy + e2z * qz) > 0.02) return true;
    }
    return false;
  }
}
/** Points up and down somebody standing (or sitting) at p, and to either side of the chest and of the feet as the eye has it (sitting on the ground she is wider than high). */
export const figure = (p: V3, foot: number, tall: number, right: V3): V3[] => { const at = (u: number, x = 0): V3 => { const r = R + foot + tall * u; return [p[0] * r + right[0] * x, p[1] * r + right[1] * x, p[2] * r + right[2] * x]; }; return [at(0.18), at(0.5), at(0.92), at(0.66, 0.11), at(0.66, -0.11), at(0.2, 0.13), at(0.2, -0.13)]; };
export const above = (p: V3, h: number): V3 => scale(p, R + h);
/** Where somebody on her way will be, so many world units further along it, and which way she will be going there; and with her whoever goes along with her (`by`), as they go now: beside her or behind. */
export const onward = (a: World['walkers'][number], far: number, by = a): { at: V3; dir: V3 } => {
  let at = a.pos, dir = a.dir, left = far / R; for (let i = a.pi; i < a.path.length && left > 0; i++) { const q = cellDir(a.path[i]), e = angle(at, q); if (e > 1e-4) dir = tangent(q, at); const next = e >= left ? slerp(at, q, left / e) : q; left -= e; at = next; } dir = tangent(dir, at);
  const o = sub(by.pos, a.pos), near = Math.hypot(...o) * R < 1.2, side = near ? dot(o, cross(a.pos, a.dir)) : 0.3 / R; return { at: by === a ? at : norm(mad(mad(at, dir, near ? dot(o, a.dir) : 0), cross(at, dir), side)), dir };
};
