// What the air of each chapter is made of: petals, snow, rain, mist, birds. Populations are kept steady on screen, whatever the zoom.
import { CELLS, R, grid } from '../core/grid.ts';
import { smooth } from '../core/math.ts';
import type { Paint } from '../sim/terrain.ts';
import type { PaletteId } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { F, G, MV, O, Pool, Wind, basis, cellOf, rnd, rr, topAt } from './fx-pool.ts';
import { B, H, Press, S } from './fx-print.ts';
import { PALETTES, rgb } from './palette.ts';
import type { Renderer } from './renderer.ts';

interface Weather {
  fly?: number; leaf?: number; petal?: number; snow?: number; rain?: number; mote?: number; heat?: number; dart?: number; scud?: number;
  /** flocks */ birds?: number; dark?: boolean; /** how many to have in the picture at a time, whatever its shape */ clouds?: number; haze?: number; aurora?: number; cloud?: string; cloudA?: number; storm?: boolean; plankton?: boolean;
  /** axis the air turns about, speed (world units/s), gustiness */ wind: [number, number, number, number, number];
}
const WEATHER: Record<PaletteId, Weather> = {
  prussian: { birds: 2, clouds: 3.2, wind: [0.1, 1, 0.15, 0.22, 0.4] },
  farside: { birds: 2, clouds: 2.8, haze: 0.8, wind: [-0.2, 1, 0.1, 0.2, 0.4] },
  kelp: { birds: 3, clouds: 2.6, haze: 1, wind: [0.2, 1, -0.2, 0.25, 0.4] },
  dusk: { birds: 3, clouds: 3.8, cloud: '#ffd2bd', cloudA: 0.6, wind: [0.1, 1, 0.1, 0.24, 0.4] },
  locks: { birds: 2, clouds: 3.2, wind: [0, 1, 0.2, 0.22, 0.4] },
  wreck: { haze: 3.6, clouds: 1.4, cloud: '#c9d3c8', wind: [0.1, 1, 0, 0.13, 0.3] },
  whale: { aurora: 3, clouds: 1.8, cloudA: 0.35, plankton: true, wind: [0.1, 1, 0.1, 0.2, 0.4] },
  garden: { fly: 40, petal: 26, clouds: 2, haze: 1, cloud: '#e9d6cf', wind: [0.2, 1, 0.1, 0.24, 0.6] },
  ice: { snow: 400, clouds: 2.2, cloud: '#ffffff', cloudA: 0.45, wind: [0.3, 1, -0.1, 0.32, 0.6] },
  noon: { mote: 24, heat: 9, dart: 14, clouds: 1.7, cloud: '#fff3da', cloudA: 0.5, wind: [0, 1, 0.2, 0.10, 0.5] },
  maple: { leaf: 74, birds: 1, dark: true, clouds: 2.8, cloud: '#f2cdb4', wind: [0.15, 1, 0.2, 0.42, 0.7] },
  storm: { rain: 340, scud: 44, clouds: 4.6, cloud: '#5a676c', cloudA: 0.8, storm: true, wind: [0.35, 1, 0.2, 2.6, 0.35] },
  dawn: { petal: 16, birds: 4, clouds: 3.4, cloud: '#fff1e4', cloudA: 0.6, wind: [0, 1, 0.15, 0.16, 0.4] },
};
const FIREFLY = [1.55, 1.12, 0.36], PETAL = rgb('#ffe3e2'), BLOWN = rgb('#ffd9cf'), POLLEN = rgb('#fffae6'), GOLD = rgb('#ffdc8c'), AUR = [0.10, 0.62, 0.48], FLASH = [0.62, 0.74, 0.80];
const LEAVES = ['#c4472b', '#de8a33', '#dcb04c', '#95312c', '#cf6a30'].map(rgb);
const FL = 12, BD = 18;

export class Air {
  /** Unit direction of the eye, its distance, and the cosine of the visible horizon. */
  ex = 0; ey = 0; ez = 1; E = 46; horizon = 0.2; plankton = false;
  private sky: Weather = WEATHER.prussian; id: PaletteId = 'prussian';
  private cam!: Camera; private acc = new Float32Array(G.COUNT); private bands = new Float32Array(320 * BD); private nBands = 0; private flock = new Float32Array(24 * FL); private nBirds = 0;
  private land = new Int32Array(256); private nLand = 0; private paved = new Uint8Array(CELLS); private hx = 0; private hy = 0; private hz = 0;
  private flashT = 99; private flashNext = 9; private fd = new Float32Array(6); private flashSeed = 0; private starT = 99; private starNext = 20; private sp = new Float32Array(6);
  constructor(private r: Renderer, private pool: Pool, private wind: Wind) {}

  load(w: World) {
    this.id = 'prussian'; for (const k in PALETTES) if (PALETTES[k as PaletteId] === this.r.pal) this.id = k as PaletteId;
    const s = (this.sky = WEATHER[this.id]), D = grid().dir; this.wind.set(...s.wind); this.plankton = !!s.plankton; this.acc.fill(0);
    this.flashT = this.starT = 99; this.flashNext = rr(5, 11); this.starNext = rr(16, 40);
    // Dry ground high enough to be an island at any tide: leaves, heat and birds gather there.
    this.nLand = 0; for (let k = 0; k < 6000 && this.nLand < 256; k++) { const c = (rnd() * CELLS) | 0; if (w.ground[c] > 0.45) this.land[this.nLand++] = c; }
    if (s.heat) { const pt: Paint = [0, 0, 0, 0]; for (let c = 0; c < CELLS; c++) { this.paved[c] = 0; if (w.ground[c] > 0.05) { w.terrain.height([D[c * 3], D[c * 3 + 1], D[c * 3 + 2]], pt); if (pt[1] > 0.45) this.paved[c] = 1; } } }
    this.nBands = 0; const col = rgb(s.cloud ?? '#cfe0ea');
    const band = (kind: number, lat: number, lon: number, rad: number, hl: number, hw: number, speed: number, c: number[], a: number, tilt = 0) => {
      const o = this.nBands++ * BD, b = this.bands, cl = Math.cos(lat), x = cl * Math.sin(lon), y = Math.sin(lat), z = cl * Math.cos(lon); let ex = z, ez = -x; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l; const nx = y * ez, ny = z * ex - x * ez, nz = -y * ex, ct = Math.cos(tilt), st = Math.sin(tilt);
      b.set([x, y, z, ex * ct + nx * st, ny * st, ez * ct + nz * st, rad, hl, hw, rnd(), speed, a, kind, c[0], c[1], c[2], tilt, 0], o);
    };
    // Clouds are strokes across the sky, a long way behind the planet: they keep their places among the stars, evenly strewn, and never cross the ground she has to read. Lengths are tangents of an angle.
    const strew = (kind: number, n: number, l0: number, l1: number, thin: number, a: number) => { for (let i = 0; i < n; i++) { const hl = rr(l0, l1); band(kind, Math.asin(1 - (2 * (i + rr(0.2, 0.8))) / n), i * 2.39996 + rr(-0.3, 0.3), 0, hl, hl / rr(thin, thin * 1.5), rr(0.6, 1.3), col, a * rr(0.7, 1.1), rr(-0.035, 0.035)); this.bands[(this.nBands - 1) * BD + 17] = (i * 0.38197 + 0.1) % 1; } };
    if (s.haze) strew(B.HAZE, 90, 0.34, 0.6, 9, 0.5); if (s.clouds) strew(B.CLOUD, 210, s.storm ? 0.16 : 0.09, s.storm ? 0.36 : 0.25, 11, s.cloudA ?? 0.5);
    const near = w.walkers[0]?.pos ?? [0, 0, 1], lo = Math.atan2(near[0], near[2]);
    for (let i = 0; i < (s.aurora ?? 0); i++) band(B.AURORA, 1.05 + i * 0.12, lo + rr(-0.7, 0.7) + i * 0.5, R + 0.9 + i * 0.25, 1.0 - i * 0.18, 3.0 - i * 0.5, 0.25, AUR, 0.34 - i * 0.07);
    // Birds keep to a few islands, not the one she is standing on if there is a choice.
    this.nBirds = 0; for (let k = 0; k < (s.birds ?? 0) && this.nLand; k++) {
      let c = -1; for (let t = 0; t < 80 && c < 0; t++) { const q = this.land[(rnd() * this.nLand) | 0], d = D[q * 3] * near[0] + D[q * 3 + 1] * near[1] + D[q * 3 + 2] * near[2]; if (d < 0.88 && d > (k || t > 40 ? -1 : 0.3)) c = q; } if (c < 0) break; // a neighbour if there is one, else anywhere but here
      const n = 2 + ((rnd() * 3) | 0), rad = rr(0.07, 0.15), al = rr(1.5, 2.3), ph = rr(0, 6.28); for (let i = 0; i < n && this.nBirds < 24; i++) this.flock.set([D[c * 3], D[c * 3 + 1], D[c * 3 + 2], rad * rr(0.8, 1.25), al + rr(-0.25, 0.35), ph + i * rr(0.35, 0.6), rnd() < 0.5 && i > 1 ? -1 : 1, rnd(), rr(0.85, 1.1), rr(0.9, 1.15), 0, 0], this.nBirds++ * FL);
    }
  }

  // ---------------------------------------------------------------- the frame
  view(cam: Camera, _w: World) { this.cam = cam; const e = cam.eye, l = (this.E = Math.hypot(e[0], e[1], e[2])); this.ex = e[0] / l; this.ey = e[1] / l; this.ez = e[2] / l; this.horizon = R / l; }
  /** Is a point `alt` above this direction in front of the horizon and inside the frame? */
  shown(x: number, y: number, z: number, alt: number) {
    if (x * this.ex + y * this.ey + z * this.ez < this.horizon - 0.02) return false; const m = this.cam.vp, k = R + alt; x *= k; y *= k; z *= k; const q = (m[3] * x + m[7] * y + m[11] * z + m[15]) * 1.06, a = m[0] * x + m[4] * y + m[8] * z + m[12], b = m[1] * x + m[5] * y + m[9] * z + m[13]; return a < q && a > -q && b < q && b > -q;
  }
  /** A random point of the globe as seen: even over the picture, not over the ground. Leaves a unit direction in hx,hy,hz. */
  private glimpse(alt: number) {
    const m = this.cam.inv, e = this.cam.eye, u = rr(-1.05, 1.05), v = rr(-1.05, 1.05), q = 1 / (m[3] * u + m[7] * v + m[11] + m[15]); let x = (m[0] * u + m[4] * v + m[8] + m[12]) * q - e[0], y = (m[1] * u + m[5] * v + m[9] + m[13]) * q - e[1], z = (m[2] * u + m[6] * v + m[10] + m[14]) * q - e[2]; const l = 1 / Math.sqrt(x * x + y * y + z * z); x *= l; y *= l; z *= l;
    const r = R + alt, b = e[0] * x + e[1] * y + e[2] * z, d = b * b - (this.E * this.E - r * r); if (d < 0) return false; const t = -b - Math.sqrt(d); this.hx = (e[0] + x * t) / r; this.hy = (e[1] + y * t) / r; this.hz = (e[2] + z * t) / r; return true;
  }
  /** Spawn budget for a population that should number `n`, each living about `life` seconds. */
  private due(g: number, n: number, life: number, dt: number) { if (this.pool.count[g] >= n) { this.acc[g] = 0; return 0; } this.acc[g] += (n * dt * 2.2) / life; const k = this.acc[g] | 0; this.acc[g] -= k; return Math.min(k, n - this.pool.count[g]); }

  private t3: [number, number, number] = [0, 0, 0]; private at3(x: number, y: number, z: number) { const q = this.t3; q[0] = x; q[1] = y; q[2] = z; return q; }
  populate(dt: number, calm: boolean, w: World) {
    const s = this.sky, p = this.pool, C = this.r.col, q = (calm ? 0.45 : 1) * (this.r.quality === 0 ? 0.5 : this.r.quality === 1 ? 0.8 : 1), D = grid().dir;
    let n: number;
    if (s.fly) for (n = this.due(G.FLY, s.fly * q, 4, dt); n > 0; n--) {
      if (!this.glimpse(0.3)) continue; const x = this.hx, y = this.hy, z = this.hz, c = cellOf(x, y, z), sea = w.water.d[c] > 0.05; if (sea && rnd() > 0.16) continue; const h = R + topAt(w, x, y, z) + rr(0.10, sea ? 0.3 : 0.62);
      p.add(S.GLOW, x * h, y * h, z * h, G.FLY).vel(rr(-0.2, 0.2), rr(-0.2, 0.2), rr(-0.2, 0.2)).move(MV.FIREFLY).floor(h, F.NONE).size(rr(0.055, 0.085)).ink(FIREFLY, 1, 1.75).life(rr(7, 13), 0.12, 0.15);
    }
    if (s.petal) for (n = this.due(G.PETAL, s.petal * q, 5, dt); n > 0; n--) {
      if (!this.glimpse(1)) continue; const x = this.hx, y = this.hy, z = this.hz, h = R + topAt(w, x, y, z), k = h + rr(0.6, 1.9); if (w.ground[cellOf(x, y, z)] < 0 && rnd() < 0.6) continue;
      p.add(S.PETAL | H.FREE, x * k, y * k, z * k, G.PETAL).axis(rr(-1, 1), rr(-1, 1), rr(-1, 1)).turn(rr(0, 6), rr(1.6, 3.6)).phys(0.42, 0.04, 1.4).size(rr(0.030, 0.046), 0.034, 0.72).ink(this.id === 'dawn' ? BLOWN : PETAL, 0.95, 0.15, 1.1).floor(h + 0.015, F.REST).move(MV.TUMBLE).life(16, 0.05, 0.1);
    }
    if (s.leaf) for (n = this.due(G.LEAF, s.leaf * q, 5, dt); n > 0; n--) {
      let x: number, y: number, z: number; if (this.nLand && rnd() < 0.55) { const c = this.land[(rnd() * this.nLand) | 0] * 3; x = D[c]; y = D[c + 1]; z = D[c + 2]; if (!this.shown(x, y, z, 1)) continue; } else { if (!this.glimpse(1)) continue; x = this.hx; y = this.hy; z = this.hz; } const h = R + topAt(w, x, y, z), k = h + rr(0.6, 2.2);
      p.add(S.LEAF | H.FREE, x * k, y * k, z * k, G.LEAF).axis(rr(-1, 1), rr(-1, 1), rr(-1, 1)).turn(rr(0, 6), rr(1.8, 4.2) * (rnd() < 0.5 ? -1 : 1)).phys(0.55, 0.04, 1.3).size(rr(0.045, 0.075), 0.055).ink(LEAVES[(rnd() * LEAVES.length) | 0], 1, 0.12, 1.15).floor(h + 0.018, F.REST).move(MV.TUMBLE).life(16, 0.04, 0.08);
    }
    if (s.snow) for (n = this.due(G.SNOW, s.snow * q, 6, dt); n > 0; n--) {
      if (!this.glimpse(rnd() < 0.3 ? 2.2 : 0.6)) continue; const x = this.hx, y = this.hy, z = this.hz, h = R + topAt(w, x, y, z), k = h + rr(0.2, 3), big = rnd() < 0.12;
      p.add(S.FLAKE, x * k, y * k, z * k, G.SNOW).phys(0.40, 0, 1.1, 0.28).size(big ? rr(0.030, 0.042) : rr(0.012, 0.024)).ink(C.snow, big ? 0.95 : 0.9, 0.25, 1.15).floor(h + 0.015, F.SETTLE).life(14, 0.06, 0.1);
    }
    if (s.rain) {
      // Two sets of parallel lines at slightly different slants, as Hiroshige's block-cutter did it.
      const f = this.wind; for (n = this.due(G.RAIN, s.rain * q, 0.36, dt); n > 0; n--) {
        if (!this.glimpse(rnd() < 0.25 ? 1.6 : 0.1)) continue; const x = this.hx, y = this.hy, z = this.hz, h = R + topAt(w, x, y, z), set = rnd() < 0.62 ? 1 : 0.62, fall = 8.5, T = rr(0.22, 0.36); f.at(x, y, z); const vx = f.x * 1.25 * set - x * fall, vy = f.y * 1.25 * set - y * fall, vz = f.z * 1.25 * set - z * fall;
        p.add(S.STREAK | H.AXIS, x * h - vx * T, y * h - vy * T, z * h - vz * T, G.RAIN).vel(vx, vy, vz).along().size(rr(0.26, 0.46) * (set === 1 ? 1 : 0.8), 0.32, 0.016).ink(C.foam, set === 1 ? 0.42 : 0.26, 0.15).floor(h + 0.02, F.DRIP).life(T + 0.1, 0.15, 0.01);
      }
      for (n = this.due(G.SCUD, (s.scud ?? 0) * q, 0.9, dt); n > 0; n--) {
        if (!this.glimpse(0)) continue; const x = this.hx, y = this.hy, z = this.hz, c = cellOf(x, y, z); if (w.water.d[c] < 0.2) continue; f.at(x, y, z); const l = 1 / (Math.hypot(f.x, f.y, f.z) || 1), sx = y * f.z * l - z * f.y * l, sy = z * f.x * l - x * f.z * l, sz = x * f.y * l - y * f.x * l, h = R + w.water.surf[c] + 0.05;
        p.add(S.GLINT | H.FLAT, x * h, y * h, z * h, G.SCUD).vel(f.x * 0.8, f.y * 0.8, f.z * 0.8).axis(sx, sy, sz).size(rr(0.012, 0.022), 0.010, rr(12, 22)).ink(C.foam, 0.42, 0.05).life(rr(0.6, 1.2), 0.3, 0.5);
      }
    }
    if (s.mote) for (n = this.due(G.MOTE, s.mote * q, 5, dt); n > 0; n--) {
      if (!this.glimpse(0.5)) continue; const x = this.hx, y = this.hy, z = this.hz, k = R + topAt(w, x, y, z) + rr(0.1, 1.6); if (w.ground[cellOf(x, y, z)] < 0.1) continue; // chaff off the dry fields, not stars over the sea
      p.add(S.FLAKE, x * k, y * k, z * k, G.MOTE).phys(-0.03, 0.5, 0.6, 0.35).size(rr(0.008, 0.015)).ink(GOLD, rr(0.25, 0.42), 0.9).life(rr(5, 9), 0.25, 0.35);
    }
    // Air shakes over the paving, which burns; not over the grass by her door, which does not.
    if (s.heat && !calm) for (n = this.due(G.HEAT, s.heat * q, 3.5, dt); n > 0; n--) {
      if (!this.glimpse(0)) continue; const x = this.hx, y = this.hy, z = this.hz; if (!this.paved[cellOf(x, y, z)] || !w.sunlit(this.at3(x, y, z))) continue; const sz = rr(0.18, 0.34), h = R + topAt(w, x, y, z) + sz * 0.9;
      p.add(S.HEAT | H.AXIS, x * h, y * h, z * h, G.HEAT).vel(x * 0.05, y * 0.05, z * 0.05).axis(x, y, z).size(sz, sz * 1.15, 0.62).ink(POLLEN, 0.42, 1, 1.15).life(rr(3, 5), 0.3, 0.4);
    }
    // All the birds stopped at once: when the moon has the sun covered nothing new flies up, and what was flying hangs where it was and sinks.
    const sun = w.sun, dim = sun?.scorch ? smooth(0.9945, 0.9975, w.moon.dir[0] * sun.dir[0] + w.moon.dir[1] * sun.dir[1] + w.moon.dir[2] * sun.dir[2]) : 0; p.hush += (dim - p.hush) * Math.min(1, dt * 2.5);
    if (s.dart && dim < 0.5) for (n = this.due(G.DART, s.dart * q, 5, dt); n > 0; n--) {
      if (!this.glimpse(0.4)) continue; const x = this.hx, y = this.hy, z = this.hz; if (w.ground[cellOf(x, y, z)] < 0.2) continue; const h = R + topAt(w, x, y, z) + rr(0.25, 0.8);
      p.add(S.DRAGON | H.AXIS, x * h, y * h, z * h, G.DART).vel(rr(-1, 1), rr(-1, 1), rr(-1, 1)).along().move(MV.DART).floor(h, F.NONE).size(0.066, 0.066, 1).ink(C.ink, 0.95, 0.1, 1).life(rr(6, 11), 0.08, 0.1);
    }
  }

  private beat = 0;
  step(dt: number, _t: number, calm: boolean, press: Press, w: World) {
    this.populate(dt, calm, w); this.beat++;
    const b = this.bands, sp = 0.30 * (this.sky.storm ? 0.9 : 0.12), P = this.cam.proj, tx = 1 / P[0], part = (tx / P[5]) / Math.PI, wide = Math.max(0.5, Math.min(1, tx / 0.32)); // the share of the heavens inside the frame
    const few = [(this.sky.haze ?? 0) / (90 * part * wide), (this.sky.clouds ?? 0) / (210 * part)];
    for (let i = 0; i < this.nBands; i++) {
      const o = i * BD, a = (b[o + 10] * sp * dt) / R, c = Math.cos(a), s = Math.sin(a), x = b[o], y = b[o + 1], z = b[o + 2], hx = b[o + 3], hy = b[o + 4], hz = b[o + 5]; b[o] = x * c + hx * s; b[o + 1] = y * c + hy * s; b[o + 2] = z * c + hz * s; b[o + 3] = hx * c - x * s; b[o + 4] = hy * c - y * s; b[o + 5] = hz * c - z * s;
      const kind = b[o + 12]; if (kind === B.CLOUD || kind === B.HAZE) { const d = this.cam.dir, on = Math.min(1, (few[kind] - b[o + 17]) * 12), q = -(x * d[0] + y * d[1] + z * d[2]); if (on <= 0 || q < 0.3) continue;
        const X = this.cam.right, Y = this.cam.top, L = b[o + 7] * wide; if (Math.abs((P[0] * (x * X[0] + y * X[1] + z * X[2])) / q - P[8]) > 1.05 + P[0] * L * 1.1 || Math.abs((P[5] * (x * Y[0] + y * Y[1] + z * Y[2])) / q - P[9]) > 1.05 + P[5] * L * 0.3) continue; // out of the picture
        press.band(kind, x, y, z, 50, 0, 0, 0, b[o + 13], b[o + 14], b[o + 15], b[o + 11] * on, b[o + 7] * wide, b[o + 8] * wide, b[o + 9], b[o + 16]); continue; }
      if (x * this.ex + y * this.ey + z * this.ez < -0.55) continue; press.band(kind, b[o], b[o + 1], b[o + 2], b[o + 6], b[o + 3], b[o + 4], b[o + 5], b[o + 13], b[o + 14], b[o + 15], b[o + 11], b[o + 7], b[o + 8], b[o + 9]);
    }
    if (this.sky.storm && !calm) this.lightning(dt, press); if (this.r.pal.stars > 0.3) this.falling(dt, press);
  }

  /** Far sheet lightning: one slow breath behind the limb, never a flicker. */
  flash() {
    const c = this.cam, a = rr(-1.0, 1.0), sx = c.right[0] * Math.sin(a) + c.top[0] * Math.cos(a), sy = c.right[1] * Math.sin(a) + c.top[1] * Math.cos(a), sz = c.right[2] * Math.sin(a) + c.top[2] * Math.cos(a), k = Math.acos(Math.min(1, this.horizon)) + 0.16; let x = this.ex * Math.cos(k), y = this.ey * Math.cos(k), z = this.ez * Math.cos(k); const d = sx * this.ex + sy * this.ey + sz * this.ez, tx = sx - this.ex * d, ty = sy - this.ey * d, tz = sz - this.ez * d, l = Math.sin(k) / (Math.hypot(tx, ty, tz) || 1); x += tx * l; y += ty * l; z += tz * l;
    let hx = y * this.ez - z * this.ey, hy = z * this.ex - x * this.ez, hz = x * this.ey - y * this.ex; const n = 1 / (Math.hypot(hx, hy, hz) || 1); hx *= n; hy *= n; hz *= n; const f = this.fd; f[0] = x; f[1] = y; f[2] = z; f[3] = hx; f[4] = hy; f[5] = hz; this.flashT = 0; this.flashSeed = rnd();
  }
  private lightning(dt: number, press: Press) {
    if ((this.flashNext -= dt) <= 0) { this.flashNext = rr(12, 27); this.flash(); } if (this.flashT > 2.4) return; this.flashT += dt; const t = this.flashT, up = Math.min(1, t / 0.28), k = up * up * (3 - 2 * up) * Math.exp(-Math.max(0, t - 0.28) * 2.1), f = this.fd; press.band(B.SHEET, f[0], f[1], f[2], R - 0.4, f[3], f[4], f[5], FLASH[0], FLASH[1], FLASH[2], 0.62, 0.85, 4.6, this.flashSeed, k);
  }
  /** One falling star, a long way behind the planet. */
  star() {
    const c = this.cam, m = c.inv, e = c.eye, r = c.right, h = c.top, s = this.sp, D = c.far * 0.72, V = D * 0.52, clear = (x: number, y: number, z: number) => { const l = 1 / Math.hypot(x, y, z), b = -(e[0] * x + e[1] * y + e[2] * z) * l; return b < 0 || this.E * this.E - b * b > (R + 1.6) ** 2; };
    for (let i = 0; i < 60; i++) { // a stretch of open sky long enough to cross
      const u = rr(-0.92, 0.92), v = rr(-0.1, 0.92), q = 1 / (m[3] * u + m[7] * v + m[11] + m[15]), x = (m[0] * u + m[4] * v + m[8] + m[12]) * q - e[0], y = (m[1] * u + m[5] * v + m[9] + m[13]) * q - e[1], z = (m[2] * u + m[6] * v + m[10] + m[14]) * q - e[2], l = D / Math.hypot(x, y, z); if (!clear(x, y, z)) continue;
      const a = (rnd() < 0.5 ? -1 : 1) * rr(0.45, 1.35), vx = (r[0] * Math.sin(a) - h[0] * Math.cos(a)) * V, vy = (r[1] * Math.sin(a) - h[1] * Math.cos(a)) * V, vz = (r[2] * Math.sin(a) - h[2] * Math.cos(a)) * V, k = 0.6; if (!clear(x * l + vx * k, y * l + vy * k, z * l + vz * k) || !clear(x * l + vx * 0.3, y * l + vy * 0.3, z * l + vz * 0.3)) continue;
      { const g = c.vp, X = e[0] + x * l + vx * 0.5, Y = e[1] + y * l + vy * 0.5, Z = e[2] + z * l + vz * 0.5, W = (g[3] * X + g[7] * Y + g[11] * Z + g[15]) * 0.95; if (Math.abs(g[0] * X + g[4] * Y + g[8] * Z + g[12]) > W || Math.abs(g[1] * X + g[5] * Y + g[9] * Z + g[13]) > W) continue; }
      s[0] = e[0] + x * l; s[1] = e[1] + y * l; s[2] = e[2] + z * l; s[3] = vx; s[4] = vy; s[5] = vz; this.starT = 0; return true;
    } return false;
  }
  private falling(dt: number, press: Press) {
    if ((this.starNext -= dt) <= 0) this.starNext = this.star() ? rr(38, 95) : 3; const T = 0.85; if (this.starT > T) return; this.starT += dt; const t = this.starT, q = t / T, s = this.sp, l = 1 / Math.hypot(s[3], s[4], s[5]), k = Math.sin(Math.PI * Math.min(1, q * 1.02)), F = this.cam.far * 0.72 / 88, L = (1.2 + 5.5 * k) * F;
    press.quad(S.TRAIL | H.AXIS, s[0] + s[3] * t, s[1] + s[4] * t, s[2] + s[5] * t, L, 0.10 * F / L, s[3] * l, s[4] * l, s[5] * l, 0, 1, 0.97, 0.88, k * 0.95, 0, 1.8);
  }

  /** Gulls: a body and four panels of wing, circling an island and minding their own business. */
  birds(t: number, w: World, press: Press, scale: number) {
    const f = this.flock, C = this.r.col, dark = !!this.sky.dark, cr = dark ? C.ink[0] * 1.6 : C.foam[0], cg = dark ? C.ink[1] * 1.6 : C.foam[1], cb = dark ? C.ink[2] * 1.6 : C.foam[2]; void w;
    for (let i = 0; i < this.nBirds; i++) {
      const o = i * FL, cx = f[o], cy = f[o + 1], cz = f[o + 2]; if (cx * this.ex + cy * this.ey + cz * this.ez < this.horizon - 0.35) continue; const rad = f[o + 3], ph = f[o + 5], sg = f[o + 6], sd = f[o + 7], sz = f[o + 9] * scale * 0.95, om = (sg * 0.115 * f[o + 8]) / rad, a = ph * 2 + t * om + 0.35 * Math.sin(t * 0.23 + sd * 6), rr2 = rad * (1 + 0.22 * Math.sin(t * 0.31 + sd * 9)), ca = Math.cos(a), sa = Math.sin(a);
      let ax: number, ay: number, az: number; if (Math.abs(cy) < 0.95) { ax = cz; ay = 0; az = -cx; } else { ax = 1; ay = 0; az = 0; const d = cx; ax -= cx * d; ay -= cy * d; az -= cz * d; } let l = 1 / Math.hypot(ax, ay, az); ax *= l; ay *= l; az *= l; const bx = cy * az - cz * ay, by = cz * ax - cx * az, bz = cx * ay - cy * ax, cr2 = Math.cos(rr2), sr = Math.sin(rr2);
      const ox = ax * ca + bx * sa, oy = ay * ca + by * sa, oz = az * ca + bz * sa, ux = cx * cr2 + ox * sr, uy = cy * cr2 + oy * sr, uz = cz * cr2 + oz * sr; let hx = (-ax * sa + bx * ca) * sg, hy = (-ay * sa + by * ca) * sg, hz = (-az * sa + bz * ca) * sg; const d = hx * ux + hy * uy + hz * uz; hx -= ux * d; hy -= uy * d; hz -= uz * d; l = 1 / Math.hypot(hx, hy, hz); hx *= l; hy *= l; hz *= l;
      let sx = hy * uz - hz * uy, sy = hz * ux - hx * uz, sz2 = hx * uy - hy * ux; const bank = sx * ox + sy * oy + sz2 * oz > 0 ? -0.34 : 0.34, cb2 = Math.cos(bank), sb = Math.sin(bank); const nx = ux * cb2 + sx * sb, ny = uy * cb2 + sy * sb, nz = uz * cb2 + sz2 * sb; sx = sx * cb2 - ux * sb; sy = sy * cb2 - uy * sb; sz2 = sz2 * cb2 - uz * sb;
      const beat = Math.max(0, Math.min(1, (Math.sin(t * 0.55 + sd * 20) + 0.25) * 2)), wt = t * (8.5 + sd * 1.5) + sd * 30, f1 = 0.20 + beat * 0.55 * Math.sin(wt), f2 = f1 - 0.42 + beat * 0.55 * Math.sin(wt - 1.1), h = R + f[o + 4] + 0.12 * Math.sin(t * 0.41 + sd * 12) + 0.018 * beat * Math.sin(wt + 2.6), px = ux * h, py = uy * h, pz = uz * h, L1 = 0.078 * sz, L2 = 0.105 * sz;
      basis(sx, sy, sz2, hx, hy, hz); press.quad(S.BODY | H.FREE, px, py, pz, 0.082 * sz, 0.26, O[0], O[1], O[2], O[3], cr, cg, cb, 1, 0, 0.12);
      for (let q = -1; q <= 1; q += 2) {
        const c1 = Math.cos(f1), s1 = Math.sin(f1), c2 = Math.cos(f2), s2 = Math.sin(f2), dx = sx * q * c1 + nx * s1, dy = sy * q * c1 + ny * s1, dz = sz2 * q * c1 + nz * s1, gx = sx * q * c2 + nx * s2, gy = sy * q * c2 + ny * s2, gz = sz2 * q * c2 + nz * s2, F0 = 0.012 * sz;
        basis(hx, hy, hz, dx, dy, dz); press.quad(S.WING | H.FREE, px + dx * L1 * 0.5 + hx * F0, py + dy * L1 * 0.5 + hy * F0, pz + dz * L1 * 0.5 + hz * F0, L1 * 0.54, 0.80, O[0], O[1], O[2], O[3], cr, cg, cb, 1, 0, 0.12);
        basis(hx, hy, hz, gx, gy, gz); press.quad(S.WING | H.FREE, px + dx * L1 + gx * L2 * 0.5 + hx * F0, py + dy * L1 + gy * L2 * 0.5 + hy * F0, pz + dz * L1 + gz * L2 * 0.5 + hz * F0, L2 * 0.5, 0.66, O[0], O[1], O[2], O[3], cr, cg, cb, 1, 1, 0.12);
      }
    }
  }
}
