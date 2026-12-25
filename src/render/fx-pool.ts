// Particles on a round world: down is always toward the planet's centre and wind always follows the ground.
// One flat array, no objects, no allocation after construction.
import { N, R, grid } from '../core/grid.ts';
import type { World } from '../sim/world.ts';
import { H, Press } from './fx-print.ts';

// ---- a small private random stream, so a frame can be reproduced
const RS = new Int32Array([0x1e3779b9]);
export const reseed = (n: number) => { RS[0] = n | 0 || 1; };
export const rnd = () => { let s = RS[0]; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; RS[0] = s; return (s >>> 0) / 4294967296; };
export const rr = (a: number, b: number) => a + (b - a) * rnd();

// ---- grid lookups without tuples
const L = new Float64Array(3); // face, s, t: numbers kept in typed arrays are not boxed
const Q = Math.PI / 4, K = N * N, M = N + 2;
function locate(x: number, y: number, z: number) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); let u: number, v: number, m: number;
  if (ax >= ay && ax >= az) { m = 1 / ax; L[0] = x > 0 ? 0 : 1; u = x > 0 ? -z : z; v = y; } else if (ay >= az) { m = 1 / ay; L[0] = y > 0 ? 2 : 3; u = x; v = y > 0 ? -z : z; } else { m = 1 / az; L[0] = z > 0 ? 4 : 5; u = z > 0 ? x : -x; v = y; }
  L[1] = (Math.atan(u * m) / Q + 1) * 0.5 * N; L[2] = (Math.atan(v * m) / Q + 1) * 0.5 * N;
}
export function cellOf(x: number, y: number, z: number) { locate(x, y, z); return L[0] * K + Math.min(N - 1, Math.max(0, L[2] | 0)) * N + Math.min(N - 1, Math.max(0, L[1] | 0)); }
export function smoothAt(f: Float32Array, x: number, y: number, z: number) {
  locate(x, y, z); const X = L[1] + 0.5, Y = L[2] + 0.5, i = Math.min(N, X | 0), j = Math.min(N, Y | 0), a = X - i, b = Y - j, o = L[0] * M * M + j * M + i, q = grid().border;
  return (f[q[o]] * (1 - a) + f[q[o + 1]] * a) * (1 - b) + (f[q[o + M]] * (1 - a) + f[q[o + M + 1]] * a) * b;
}
/** Height of whatever a falling thing would land on: sea, ice, deck or ground. */
export function topAt(w: World, x: number, y: number, z: number) { const c = cellOf(x, y, z), W = w.water, g = smoothAt(w.ground, x, y, z), b = W.d[c] > 0.03 ? W.surf[c] : -9, d = w.deck[c]; return Math.max(g, b, d); }
export const isSea = (w: World, x: number, y: number, z: number) => { const c = cellOf(x, y, z); return w.water.d[c] > 0.05 && w.water.open[c] > 0 && w.deck[c] < -9; };

/** Which standing population a particle belongs to (0 = passing effect). */
export const G = { NONE: 0, FLY: 1, LEAF: 2, SNOW: 3, RAIN: 4, MOTE: 5, PETAL: 6, HEAT: 7, SCUD: 8, DART: 9, FOOT: 10, GLINT: 11, COUNT: 12 } as const;
/** What happens at the floor. */
export const F = { NONE: 0, DIE: 1, REST: 2, DRIP: 3, SETTLE: 4, /** a ring on the sea: where it runs out over a beach it is not printed */ WET: 5 } as const;
/** How a particle moves beyond simple ballistics. */
export const MV = { FREE: 0, FIREFLY: 1, TUMBLE: 2, DART: 3, STILL: 4 } as const;

const P = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, age: 6, life: 7, s0: 8, s1: 9, r: 10, g: 11, b: 12, a: 13, code: 14, asp: 15, k: 16, roll: 17, spin: 18, grav: 19, drag: 20, wind: 21, wander: 22, floor: 23, fmode: 24, ax: 25, ay: 26, az: 27, seed: 28, group: 29, fi: 30, fo: 31, move: 32, param: 33, vel: 34, own: 35 } as const;
export const STRIDE = 36;

/** The wind: a slow turning of the whole air about an axis, with gusts. */
export class Wind {
  ax = 0; ay = 1; az = 0; speed = 0.2; gust = 0.4; x = 0; y = 0; z = 0; k = 1;
  set(ax: number, ay: number, az: number, speed: number, gust: number) { const l = Math.hypot(ax, ay, az) || 1; this.ax = ax / l; this.ay = ay / l; this.az = az / l; this.speed = speed; this.gust = gust; }
  tick(t: number) { this.k = this.speed * (1 + this.gust * (0.6 * Math.sin(t * 0.43) + 0.4 * Math.sin(t * 1.13 + 1.7))); }
  /** Velocity at a unit direction, left in x,y,z. */
  at(ux: number, uy: number, uz: number) { const k = this.k; this.x = (this.ay * uz - this.az * uy) * k; this.y = (this.az * ux - this.ax * uz) * k; this.z = (this.ax * uy - this.ay * ux) * k; }
}

/** Sixteen bits, one for each sixteenth of a wide ring of radius r: is it dry there? From the right of its heading round toward the heading itself. */
function ashore(w: World, x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number) {
  const l = 1 / Math.hypot(x, y, z), ux = x * l, uy = y * l, uz = z * l, rx = hy * uz - hz * uy, ry = hz * ux - hx * uz, rz = hx * uy - hy * ux; let m = 0; for (let i = 0; i < 16; i++) { const g = i * 0.392699, a = Math.cos(g) * r, b = Math.sin(g) * r; if (!isSea(w, x + rx * a + hx * b, y + ry * a + hy * b, z + rz * a + hz * b)) m |= 1 << i; } return m;
}

export class Pool {
  readonly d: Float32Array; n = 0; readonly count = new Int32Array(G.COUNT); private o = 0; private D: Float32Array;
  /** 0..1: how far the dragonflies have fallen still (an eclipse) */ hush = 0;
  /** Called when a DRIP particle meets the floor. */
  onLand: ((x: number, y: number, z: number, group: number, size: number) => void) | null = null;
  constructor(readonly cap: number) { this.D = this.d = new Float32Array((cap + 1) * STRIDE); }
  clear() { this.n = this.hush = 0; this.count.fill(0); }
  /** Begin a particle at a world position; every setter returns the pool so recipes read as one line. When full, the setters write to a spare slot. */
  add(code: number, x: number, y: number, z: number, group = 0) {
    const d = this.D, full = this.n >= this.cap, o = (this.o = (full ? this.cap : this.n++) * STRIDE); if (!full) this.count[group]++;
    d.fill(0, o, o + STRIDE); d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + P.life] = 1; d[o + P.s0] = d[o + P.s1] = 0.05; d[o + P.r] = d[o + P.g] = d[o + P.b] = d[o + P.a] = 1; d[o + P.code] = code; d[o + P.asp] = 1; d[o + P.seed] = rnd(); d[o + P.group] = group; d[o + P.fi] = 0.08; d[o + P.fo] = 0.3; d[o + P.param] = -1; return this;
  }
  vel(x: number, y: number, z: number) { const d = this.D, o = this.o; d[o + 3] = x; d[o + 4] = y; d[o + 5] = z; return this; }
  life(secs: number, fadeIn = 0.08, fadeOut = 0.3) { const d = this.D, o = this.o; d[o + P.life] = secs; d[o + P.fi] = fadeIn; d[o + P.fo] = fadeOut; return this; }
  size(a: number, b = a, aspect = 1) { const d = this.D, o = this.o; d[o + P.s0] = a; d[o + P.s1] = b; d[o + P.asp] = aspect; return this; }
  /** Linear colour, opacity, and k: 0 lit by the scene, 1 its own colour, 2 added light. */
  ink(c: ArrayLike<number>, a = 1, k = 0, m = 1) { const d = this.D, o = this.o; d[o + P.r] = c[0] * m; d[o + P.g] = c[1] * m; d[o + P.b] = c[2] * m; d[o + P.a] = a; d[o + P.k] = k; return this; }
  phys(grav: number, drag: number, wind = 0, wander = 0) { const d = this.D, o = this.o; d[o + P.grav] = grav; d[o + P.drag] = drag; d[o + P.wind] = wind; d[o + P.wander] = wander; return this; }
  floor(radius: number, mode: number) { const d = this.D, o = this.o; d[o + P.floor] = radius; d[o + P.fmode] = mode; return this; }
  turn(roll: number, spin = 0) { const d = this.D, o = this.o; d[o + P.roll] = roll; d[o + P.spin] = spin; return this; }
  axis(x: number, y: number, z: number) { const d = this.D, o = this.o; d[o + P.ax] = x; d[o + P.ay] = y; d[o + P.az] = z; return this; }
  /** AXIS shapes: point along the velocity instead of a fixed axis. */
  along() { this.D[this.o + P.vel] = 1; return this; }
  move(m: number) { this.D[this.o + P.move] = m; return this; }
  /** Hold the shape parameter still (otherwise it runs 0..1 with age). */
  param(v: number) { this.D[this.o + P.param] = v; return this; }
  /** Quaternion for FREE decals, kept in ax..az + own. */
  quat(x: number, y: number, z: number, w: number) { const d = this.D, o = this.o; d[o + P.ax] = x; d[o + P.ay] = y; d[o + P.az] = z; d[o + P.own] = w; return this; }

  /** Advance everything and print it. `cull` is the view-projection matrix; out-of-frame standing weather retires early. */
  step(dt: number, t: number, w: World, wind: Wind, press: Press, cull: Float32Array, tick: number, scale: number) {
    const d = this.D, W = w.water;
    for (let i = 0; i < this.n; i++) {
      const o = i * STRIDE; const age = (d[o + P.age] += dt), life = d[o + P.life], grp = d[o + P.group];
      let q = age / life, dead = q >= 1;
      let x = d[o], y = d[o + 1], z = d[o + 2]; const rad = Math.sqrt(x * x + y * y + z * z), ir = 1 / rad, ux = x * ir, uy = y * ir, uz = z * ir, mv = d[o + P.move], sd = d[o + P.seed];
      if (!dead && grp > 0 && grp < G.FOOT && ((i + tick) & 15) === 0) { // standing weather that has left the frame makes room for weather that is in it
        const cw = cull[3] * x + cull[7] * y + cull[11] * z + cull[15], cx = cull[0] * x + cull[4] * y + cull[8] * z + cull[12], cy = cull[1] * x + cull[5] * y + cull[9] * z + cull[13], m = cw * 1.25;
        if (cx > m || cx < -m || cy > m || cy < -m) dead = true;
      }
      if (dead) { this.count[grp]--; const l = --this.n * STRIDE; if (l !== o) d.copyWithin(o, l, l + STRIDE); i--; continue; }
      let vx = d[o + 3], vy = d[o + 4], vz = d[o + 5];
      if (mv !== MV.STILL) {
        const g = d[o + P.grav], wk = d[o + P.wind], wa = d[o + P.wander], ph = sd * 40;
        if (g !== 0) { vx -= ux * g * dt; vy -= uy * g * dt; vz -= uz * g * dt; }
        if (wk > 0) { wind.at(ux, uy, uz); const k = Math.min(1, wk * dt); vx += (wind.x - vx) * k; vy += (wind.y - vy) * k; vz += (wind.z - vz) * k; } // the wind has no vertical part, so grav / wind is a terminal velocity
        if (wa > 0) { const k = wa * dt; vx += Math.sin(t * 1.3 + ph + y * 1.1) * k; vy += Math.sin(t * 1.1 + ph * 1.7 + z * 1.3) * k; vz += Math.sin(t * 1.5 + ph * 2.3 + x * 1.2) * k; }
        const dr = d[o + P.drag]; if (dr > 0) { const k = 1 / (1 + dr * dt); vx *= k; vy *= k; vz *= k; }
        if (mv === MV.FIREFLY || mv === MV.DART) { // hover near a remembered height, turning idly
          const a = Math.sin(t * 0.9 + ph) + 0.6 * Math.sin(t * 2.3 + ph * 3), k = a * dt * (mv === MV.DART ? 7 : 2.2), cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx; vx += cx * k; vy += cy * k; vz += cz * k;
          const hush = mv === MV.DART ? this.hush : 0, want = d[o + P.floor] - 0.2 * hush + (mv === MV.DART ? 0.12 : 0.16) * (1 - hush) * Math.sin(t * 0.7 + ph * 2), h = (want - rad) * 2.5 * dt - (vx * ux + vy * uy + vz * uz) * Math.min(1, 2.5 * dt); vx += ux * h; vy += uy * h; vz += uz * h;
          const sp = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1, ws = mv === MV.DART ? (Math.sin(t * 1.9 + ph) > 0.55 + hush ? 2.2 : 0.10 * (1 - hush)) : 0.20 + 0.16 * Math.sin(t * 0.6 + ph), f = 1 + (ws / sp - 1) * Math.min(1, dt * (mv === MV.DART ? 9 : 1.5)); vx *= f; vy *= f; vz *= f;
        } else if (mv === MV.TUMBLE) { // a leaf slides sideways as it falls, first one way, then the other
          const a = Math.sin(age * 2.6 + ph), b = Math.cos(age * 2.1 + ph * 1.3), ax = d[o + P.ax], ay = d[o + P.ay], az = d[o + P.az], k = 1.5 * dt; vx += (uy * az - uz * ay) * a * k + ux * Math.abs(a) * k * 0.55; vy += (uz * ax - ux * az) * a * k + uy * Math.abs(a) * k * 0.55; vz += (ux * ay - uy * ax) * a * k + uz * Math.abs(a) * k * 0.55; vx += ax * b * k * 0.4; vy += ay * b * k * 0.4; vz += az * b * k * 0.4;
        }
        x += vx * dt; y += vy * dt; z += vz * dt;
        const fm = d[o + P.fmode];
        if (fm !== F.NONE) {
          if (fm >= F.REST && fm !== F.DRIP && ((i + tick) & 15) === 0) d[o + P.floor] = R + 0.015 + topAt(w, x * ir, y * ir, z * ir);
          const fl = d[o + P.floor], r2 = x * x + y * y + z * z;
          if (r2 < fl * fl) {
            if (fm === F.DIE || fm === F.DRIP) { if (fm === F.DRIP && this.onLand) this.onLand(x, y, z, grp, d[o + P.s0]); this.count[grp]--; const l = --this.n * STRIDE; if (l !== o) d.copyWithin(o, l, l + STRIDE); i--; continue; }
            const f = fl / Math.sqrt(r2); x *= f; y *= f; z *= f; vx = vy = vz = 0;
            if (fm === F.SETTLE) { d[o + P.fmode] = F.REST; d[o + P.life] = age + (life - age) * 0.25 + 0.6; d[o + P.fo] = Math.min(0.9, 0.6 / d[o + P.life]); d[o + P.move] = MV.STILL; }
            else { // come to rest: a leaf lies there a while, or goes where the water goes
              if (this.onLand && d[o + P.move] === MV.TUMBLE) this.onLand(x, y, z, grp, d[o + P.s0]); d[o + P.move] = MV.STILL; d[o + P.spin] = 0; d[o + P.fmode] = F.REST; d[o + P.life] = age + 5 + sd * 5; d[o + P.fo] = 0.12;
            }
            q = age / d[o + P.life];
          }
        }
        d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o] = x; d[o + 1] = y; d[o + 2] = z;
      } else if (d[o + P.fmode] === F.REST && (grp === G.LEAF || grp === G.PETAL)) {
        const c = cellOf(x, y, z), h = W.d[c]; if (h > 0.04) { const s = W.surf[c] + R + 0.012, k = 0.55 * dt; x += W.vel[c * 3] * k; y += W.vel[c * 3 + 1] * k; z += W.vel[c * 3 + 2] * k; const f = s / Math.sqrt(x * x + y * y + z * z), e = Math.min(1, dt * 6); x *= 1 + (f - 1) * e; y *= 1 + (f - 1) * e; z *= 1 + (f - 1) * e; d[o] = x; d[o + 1] = y; d[o + 2] = z; }
      } else if (grp === G.FOOT && ((i + tick) & 31) === 0 && q < 0.8) { if (W.d[cellOf(x, y, z)] > 0.012) { d[o + P.age] = life * 0.82; q = 0.82; } } // the tide takes footprints
      const roll = (d[o + P.roll] += d[o + P.spin] * dt), fi = d[o + P.fi], fo = d[o + P.fo]; let a = d[o + P.a]; if (q < fi) a *= q / fi; if (q > 1 - fo) a *= Math.max(0, (1 - q) / fo);
      if (mv === MV.FIREFLY) { const s = 0.5 + 0.5 * Math.sin(t * (1.1 + sd * 1.4) + sd * 40); a *= s * s * (3 - 2 * s) * 0.94 + 0.06; }
      if (a <= 0.003 || scale === 0 /* time passes, but nobody is looking */) continue;
      const code = d[o + P.code], hold = code & 96, e = 1 - (1 - q) * (1 - q), sz = (d[o + P.s0] + (d[o + P.s1] - d[o + P.s0]) * e) * scale, pr = d[o + P.param], par = pr < 0 ? q : pr;
      let ax = d[o + P.ax], ay = d[o + P.ay], az = d[o + P.az], aw = sd;
      if (hold === H.BILL) ax = roll;
      else if (hold === H.AXIS) { if (d[o + P.vel] > 0) { const l = 1 / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1); ax = vx * l; ay = vy * l; az = vz * l; } else if (ax === 0 && ay === 0 && az === 0) { ax = ux; ay = uy; az = uz; } }
      else if (hold === H.FREE) { if (d[o + P.move] === MV.STILL && d[o + P.own] !== 0) aw = d[o + P.own]; else { const h = roll * 0.5, s = Math.sin(h); ax *= s; ay *= s; az *= s; aw = Math.cos(h); if (d[o + P.fmode] === F.REST && d[o + P.move] === MV.STILL) { lay(ux, uy, uz, roll); ax = O[0]; ay = O[1]; az = O[2]; aw = O[3]; } } }
      press.quad(d[o + P.fmode] === F.WET && sz > 0.4 ? code + (ashore(w, x, y, z, ax, ay, az, sz * 0.91) << 7) : code, x, y, z, sz, d[o + P.asp], ax, ay, az, aw, d[o + P.r], d[o + P.g], d[o + P.b], a, par, d[o + P.k]);
    }
  }
}

// ---- orientation: results are left here
export const O = new Float64Array([0, 0, 0, 1]);
/** Quaternion of the right-handed frame with columns X, Y and Z = X×Y. */
export function basis(xx: number, xy: number, xz: number, yx: number, yy: number, yz: number) {
  const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx, t = xx + yy + zz; let s: number;
  if (t > 0) { s = 0.5 / Math.sqrt(t + 1); O[3] = 0.25 / s; O[0] = (yz - zy) * s; O[1] = (zx - xz) * s; O[2] = (xy - yx) * s; }
  else if (xx > yy && xx > zz) { s = 2 * Math.sqrt(1 + xx - yy - zz); O[3] = (yz - zy) / s; O[0] = 0.25 * s; O[1] = (yx + xy) / s; O[2] = (zx + xz) / s; }
  else if (yy > zz) { s = 2 * Math.sqrt(1 + yy - xx - zz); O[3] = (zx - xz) / s; O[0] = (yx + xy) / s; O[1] = 0.25 * s; O[2] = (zy + yz) / s; }
  else { s = 2 * Math.sqrt(1 + zz - xx - yy); O[3] = (xy - yx) / s; O[0] = (zx + xz) / s; O[1] = (zy + yz) / s; O[2] = 0.25 * s; }
}
/** Flat on the ground at up=(ux,uy,uz), turned by `a`. */
export function lay(ux: number, uy: number, uz: number, a: number) {
  let tx: number, ty: number, tz: number; if (Math.abs(uy) < 0.9) { tx = uz; ty = 0; tz = -ux; } else { tx = 0; ty = -uz; tz = uy; } const l = 1 / Math.hypot(tx, ty, tz); tx *= l; ty *= l; tz *= l;
  const bx = uy * tz - uz * ty, by = uz * tx - ux * tz, bz = ux * ty - uy * tx, c = Math.cos(a), s = Math.sin(a), xx = tx * c + bx * s, xy = ty * c + by * s, xz = tz * c + bz * s;
  basis(xx, xy, xz, uy * xz - uz * xy, uz * xx - ux * xz, ux * xy - uy * xx);
}
