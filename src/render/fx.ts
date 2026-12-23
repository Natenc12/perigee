// Weather and small events: sparks, smoke, spray, petals, birds. All of it cut from flat shapes, all of it falling toward the planet's centre.
//   fx-print.ts  the shapes and the two draw calls     fx-pool.ts  particle motion     fx-air.ts  what each chapter's sky is made of
import { CELLS, R, grid } from '../core/grid.ts';
import { V3, rotate, tangent } from '../core/math.ts';
import type { GameEvent } from '../sim/types.ts';
import type { Lamp, World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { Air } from './fx-air.ts';
import { F, G, MV, O, Pool, Wind, basis, isSea, lay, reseed, rnd, rr, smoothAt, topAt } from './fx-pool.ts';
import { H, Press, S } from './fx-print.ts';
import { FLAME_Y } from './models/cast-things.ts';
import type { Prog } from './gl.ts';
import type { FrameOpts, Renderer } from './renderer.ts';
import { rgb } from './palette.ts';

const EMBER = rgb('#ffb45c'), SPARK = [2.6, 1.25, 0.42], SMOKE = rgb('#a9b8cc'), STEAM = rgb('#dfe8ee'), PETAL = rgb('#ffe3e2'), RIME = rgb('#f2fbff'), GLOWSEA = [0.35, 1.5, 1.35];

/** Chimney mouths, in each building's own space. */
const POTS: Record<string, V3> = { house: [0.25, 1.16, -0.05], house_1: [-0.2, 1.12, 0.02], house_2: [-0.03, 1.32, -0.2], longhouse: [-0.42, 1.26, 0] };
/** Things that go on for a moment after the event that caused them. */
const enum E { SPARKS, STEAM, SPOUT, DRIP, GATE, HULL }
interface Emit { on: boolean; kind: E; t: number; dur: number; acc: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; ref: number; wait: number; seed: number }

export class Fx {
  /** Reduced motion: no lightning, thinner weather. */
  calm = false;
  readonly press: Press; readonly air: Air; readonly wind = new Wind();
  /** decals lie under everything else; motes fly over it */
  readonly flat = new Pool(420); readonly pool = new Pool(1080);
  private em: Emit[] = Array.from({ length: 28 }, () => ({ on: false, kind: E.SPARKS, t: 0, dur: 0, acc: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, ref: 0, wait: 0, seed: 0 }));
  private w: World | null = null; private tick = 0; private fresh = true; private foot = 1; private sweep = 0;
  private hull = new Float32Array(16 * 4);           // per boat / whale: distance since last wake mark, oar clock, side, ring clock
  private swimT = new Float32Array(4); private frozen = new Uint8Array(CELLS);
  private shore = new Int32Array(128); private shoreN = 0; private crest = new Int32Array(128); private crestN = 0; private ck = new Float64Array(3); // clocks: spray, glints, embers
  constructor(private r: Renderer) {
    this.press = new Press(r.gl, 1700, 48); this.air = new Air(r, this.pool, this.wind);
    this.pool.onLand = (x, y, z, g, s) => this.land(x, y, z, g, s);
  }
  programs(): Prog[] { return this.press.programs(); }
  load(w: World) {
    this.w = w; this.fresh = true; reseed(w.def.seed * 7919 + 13); this.flat.clear(); this.pool.clear(); this.press.clear(); for (const e of this.em) e.on = false; this.hull.fill(0); this.swimT.fill(0); this.shoreN = this.crestN = 0; this.shore.fill(-1); this.crest.fill(-1); this.frozen.fill(0);
    for (let c = 0; c < CELLS; c++) if (w.water.open[c] === 0) this.frozen[c] = 1; this.air.load(w); this.nPots = 0;
    for (const q of w.def.props ?? []) { const c = POTS[q.kind]; if (!c || this.nPots >= 8 || w.def.palette === 'noon') continue; const s = q.s ?? 1, n = tangent([0, 1, 0], q.at), f = Array.isArray(q.rot) ? tangent([q.rot[0] - q.at[0], q.rot[1] - q.at[1], q.rot[2] - q.at[2]], q.at) : rotate(n, q.at, (-(q.rot ?? 0) * Math.PI) / 180), u = q.at, h = R + w.terrain.height(u) + (q.up ?? 0) - 0.02 + c[1] * s, x = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]], P = [0, 1, 2].map((i) => u[i] * h + x[i] * c[0] * s + f[i] * c[2] * s); this.pots.set([P[0], P[1], P[2], s, rnd(), rnd() * 60, 1 / Math.hypot(P[0], P[1], P[2]), 0], this.nPots++ * 8); }
  }

  // ---------------------------------------------------------------- events
  event(e: GameEvent, w: World) {
    const { pool: p, flat: f, r } = this, C = r.col;
    switch (e.type) {
      case 'light': { const l = w.lamps.find((x) => x.id === e.id); if (l) this.kindle(l, w); break; }
      case 'douse': { const l = w.lamps.find((x) => x.id === e.id); if (l) this.quench(l, w); break; }
      case 'lantern-lit': { const b = this.hand(e.at, w); for (let i = 0; i < 6; i++) this.spark(b[0], b[1], b[2], 0.6); break; }
      case 'lantern-out': {
        const b = this.hand(e.at, w), u = e.at; p.add(S.WISP | H.AXIS, b[0] + u[0] * 0.3, b[1] + u[1] * 0.3, b[2] + u[2] * 0.3).size(0.3, 0.42, 0.42).ink(SMOKE, 0.72, 0.3).life(2.4, 0.05, 0.25).move(MV.STILL);
        for (let i = 0; i < 4; i++) p.add(S.PUFF, b[0], b[1], b[2]).vel(...this.up(u, rr(0.15, 0.4), 0.22)).phys(-0.12, 1.4, 0.4).size(0.03, rr(0.10, 0.16)).ink(SMOKE, 0.55, 0.25).turn(rr(-3, 3), rr(-0.6, 0.6)).life(rr(0.9, 1.5), 0.05, 0.3); for (let i = 0; i < 3; i++) this.spark(b[0], b[1], b[2], 0.4); break;
      }
      case 'step': this.step(e.at, e.ground, w, e.who); break;
      case 'swim': this.splash(e.at, w, 1.1, 12); break;
      case 'ashore': this.start(E.DRIP, e.at, w, 1.8, w.walkers.findIndex((x) => x.id === e.who)); break;
      case 'flee': if (isSea(w, e.at[0], e.at[1], e.at[2])) this.splash(e.at, w, 0.45, 5); break;
      case 'scorch': this.dust(e.at, w, C.sand, 4, 0.8); break;
      case 'call': this.beckon(e.at, w, e.ok); break;
      case 'board': case 'alight': if (w.whales.some((x) => x.id === e.id)) this.splash(e.at, w, 0.7, 7); else { this.ring(e.at, w, 0.1, 0.8, 1.6, 0.8); this.ring(e.at, w, 0.05, 0.5, 1.2, 0.6); } break;
      case 'float': this.start(E.HULL, e.at, w, 1.4, 0); break;
      case 'ground': this.dust(e.at, w, C.wet, 5, 1); break;
      case 'strand': this.splash(e.at, w, 1, 8); this.dust(e.at, w, C.wet, 6, 1.5); break;
      case 'freed': this.splash(e.at, w, 1.9, 22); this.start(E.HULL, e.at, w, 2.2, 1); break;
      case 'breach': { const h = w.whales.find((x) => x.id === e.id); if (h) this.start(E.SPOUT, e.at, w, 2.05, w.whales.indexOf(h)); break; }
      case 'sluice': { const i = w.sluices.findIndex((x) => x.id === e.id); if (i >= 0) this.start(E.GATE, e.at, w, e.open ? 3.2 : 1.2, i); break; }
      case 'bloom': case 'wilt': { const b = w.blooms.find((x) => x.id === e.id); if (b) this.petals(b.pts, b.hs, b.w, e.type === 'bloom' ? 46 : 18, e.type === 'bloom'); break; }
      case 'freeze': case 'thaw': { const q = topAt(w, e.at[0], e.at[1], e.at[2]) + R + 0.02; if (e.type === 'freeze') f.add(S.STAR | H.FLAT, e.at[0] * q, e.at[1] * q, e.at[2] * q).axis(...this.heading(e.at)).size(0.05, 0.42).ink(RIME, 0.5, 0.5).life(1.8, 0.1, 0.6).move(MV.STILL); break; }
      case 'complete': for (let i = 0; i < w.lamps.length; i++) { const l = w.lamps[i]; if (l.lit) this.start(E.SPARKS, l.at, w, 1.6, i, 0.25 + i * 0.35); } break;
    }
  }

  // ---------------------------------------------------------------- each frame
  /** Before drawing: simulate and write instances. */
  collect(w: World, cam: Camera, o: FrameOpts) {
    if (w !== this.w) { this.w = w; for (const e of this.em) e.on = false; }
    const dt = Math.min(0.1, Math.max(0, o.dt)), t = o.time; this.tick++; this.press.clear(); this.wind.tick(t);
    this.air.view(cam, w); const zoom = cam.zoom, scale = 1 + 0.75 * (1 - zoom);
    if (this.fresh) { this.fresh = false; for (let i = 70; i > 0; i--) { this.air.populate(0.1, this.calm, w); this.pool.step(0.1, t - i * 0.1, w, this.wind, this.press, cam.vp, i, scale); this.press.clear(); } } // the weather was here before you were
    this.air.step(dt, t, this.calm, this.press, w);
    this.emitters(dt, w); this.embers(dt, t, w); this.vessels(dt, w); this.swimmers(dt, w); this.waters(dt, w); this.glints(t, w);
    this.flat.step(dt, t, w, this.wind, this.press, cam.vp, this.tick, 1); this.air.birds(t, w, this.press, scale); this.pool.step(dt, t, w, this.wind, this.press, cam.vp, this.tick, scale);
  }
  /** Blended pass: depth test on, depth write off. */
  drawBlend(_w: World, cam: Camera, _o: FrameOpts) { this.press.draw(cam.right, cam.top, 2 / (cam.proj[5] * this.r.post.h)); }

  // ---------------------------------------------------------------- recipes
  private tmp: V3 = [0, 0, 0]; private t3: V3 = [0, 0, 0];
  private at3(x: number, y: number, z: number): V3 { const q = this.t3; q[0] = x; q[1] = y; q[2] = z; return q; }
  /** A velocity: `v` along the zenith with `side` of scatter. Shared result, use at once. */
  private up(u: ArrayLike<number>, v: number, side: number): V3 { const a = rr(-1, 1) * side, b = rr(-1, 1) * side, c = rr(-1, 1) * side, k = v - (a * u[0] + b * u[1] + c * u[2]), q = this.tmp; q[0] = u[0] * k + a; q[1] = u[1] * k + b; q[2] = u[2] * k + c; return q; }
  private heading(u: V3): V3 { return rotate(tangent([0.2, 1, 0.1], u), u, rr(0, 6.28)); }
  /** The lantern in her hand, if the actors have told us where it hangs. */
  private hand(at: V3, w: World): V3 {
    const L = this.r.lights; for (let i = 0; i < L.length; i++) { const p = L[i].p, d = p[0] * at[0] + p[1] * at[1] + p[2] * at[2], q = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - d * d; if (q < 0.16 && L[i].r < 2.8) return [p[0], p[1], p[2]]; }
    const h = R + topAt(w, at[0], at[1], at[2]) + 0.4; return [at[0] * h, at[1] * h, at[2] * h]; }
  /** Where a lamp's flame really burns: the light the actors gave it, or a good guess. */
  private flame(l: { at: V3; ground: number; kind: string }): V3 {
    let h = R + l.ground + (l.kind === 'stone' ? 0.235 : l.kind === 'shrine' ? 0.4 : l.kind === 'light' ? 2.1 : 0.615); const L = this.r.lights;
    for (let i = 0; i < L.length; i++) { const p = L[i].p, d = p[0] * l.at[0] + p[1] * l.at[1] + p[2] * l.at[2], q = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - d * d; if (q < 0.09 && d > R + l.ground + 0.15 && d < R + l.ground + 3) { h = d; break; } }
    return [l.at[0] * h, l.at[1] * h, l.at[2] * h];
  }
  private start(kind: E, at: ArrayLike<number>, w: World, dur: number, ref: number, wait = 0) {
    for (const e of this.em) if (!e.on) { const h = R + topAt(w, at[0], at[1], at[2]); e.on = true; e.kind = kind; e.t = 0; e.acc = 0; e.dur = dur; e.ref = ref; e.wait = wait; e.seed = rnd(); e.x = at[0] * h; e.y = at[1] * h; e.z = at[2] * h; return e; } return null;
  }
  private spark(x: number, y: number, z: number, k: number) {
    const q = 1 / Math.hypot(x, y, z); this.up(this.at3(x * q, y * q, z * q), rr(0.25, 0.75) * k, 0.3 * k); const v = this.tmp;
    this.pool.add(S.DOT, x, y, z).vel(v[0], v[1], v[2]).phys(-0.22, 0.9, 0.35, 1.3).size(rr(0.011, 0.019), 0.005).ink(SPARK, 1, 1.35, rr(0.7, 1.2)).life(rr(0.9, 2.2), 0.02, 0.35);
  }
  private kindle(l: Lamp, w: World) {
    const p = this.flame(l), u = l.at, h = R + l.ground + 0.03, C = this.r.col;
    const e = this.start(E.SPARKS, u, w, 1.1, 0); if (e) { e.x = p[0]; e.y = p[1]; e.z = p[2]; e.ref = -1; }
    this.flat.add(S.RING | H.FLAT, u[0] * h, u[1] * h, u[2] * h).axis(...this.heading(u)).size(0.18, 1.15).ink(C.lamp, 0.62, 1.6, 1.1).life(1.5, 0.05, 0.5).move(MV.STILL);
  }
  private quench(l: Lamp, w: World) {
    const p = this.flame(l), u = l.at, q = this.pool;
    for (let i = 0; i < 2; i++) { const k = 0.42 + i * 0.12, a = (i ? 0.07 : -0.03); q.add(S.WISP | H.AXIS, p[0] + u[0] * k + a, p[1] + u[1] * k, p[2] + u[2] * k - a).size(0.42, 0.66 + i * 0.16, 0.44).ink(SMOKE, 0.74 - i * 0.26, 0.25).life(2.8 + i * 0.7, 0.04, 0.4).move(MV.STILL); }
    const e = this.start(E.STEAM, u, w, 0.7, 0); if (e) { e.x = p[0]; e.y = p[1]; e.z = p[2]; } this.splash(u, w, 0.5, 5);
  }
  private ring(at: ArrayLike<number>, w: World, r0: number, r1: number, secs: number, a: number) {
    const h = R + topAt(w, at[0], at[1], at[2]) + 0.03; let hx = at[1], hy = -at[0], hz = 0; const l = Math.hypot(hx, hy); if (l < 0.05) { hx = 1; hy = 0; hz = 0; } else { hx /= l; hy /= l; }
    this.flat.add(S.RING | H.FLAT, at[0] * h, at[1] * h, at[2] * h).axis(hx, hy, hz).size(r0, r1).ink(this.r.col.foam, a, 0.1).life(secs, 0.04, 0.35).move(MV.STILL);
  }
  /** One flung drop of water with somewhere to land. */
  private drop(x: number, y: number, z: number, u: ArrayLike<number>, v: number, side: number, s: number, floor: number) {
    this.up(u, v, side); const q = this.tmp; this.pool.add(rnd() < 0.55 ? S.DROP | H.AXIS : S.DOT, x, y, z).vel(q[0], q[1], q[2]).phys(3.6, 0.25).along().size(s, s * 0.7, rnd() < 0.5 ? 0.55 : 0.8).ink(this.r.col.foam, 0.95, 0.12).floor(floor, rnd() < 0.35 ? F.DRIP : F.DIE).life(1.6, 0.02, 0.15);
  }
  private splash(at: ArrayLike<number>, w: World, s: number, n: number) {
    const h = R + topAt(w, at[0], at[1], at[2]), x = at[0] * h, y = at[1] * h, z = at[2] * h, m = s > 0.6 ? 3 : s > 0.3 ? 2 : 1, a0 = rr(0, 6.28); lay(at[0], at[1], at[2], a0); const ax = 1 - 2 * (O[1] * O[1] + O[2] * O[2]), ay = 2 * (O[0] * O[1] + O[2] * O[3]), az = 2 * (O[0] * O[2] - O[1] * O[3]), bx = 2 * (O[0] * O[1] - O[2] * O[3]), by = 1 - 2 * (O[0] * O[0] + O[2] * O[2]), bz = 2 * (O[1] * O[2] + O[0] * O[3]);
    for (let i = 0; i < m; i++) { // a ring of small jets rather than one symmetrical crown
      const k = (i / m) * 6.283 + rr(-0.4, 0.4), o = m > 1 ? s * rr(0.05, 0.12) : 0, c = s * rr(0.22, 0.36), px = x + (ax * Math.cos(k) + bx * Math.sin(k)) * o + at[0] * c * 0.95, py = y + (ay * Math.cos(k) + by * Math.sin(k)) * o + at[1] * c * 0.95, pz = z + (az * Math.cos(k) + bz * Math.sin(k)) * o + at[2] * c * 0.95; this.pool.add(S.CROWN | H.AXIS, px, py, pz).size(c * 0.85, c, 0.95).ink(this.r.col.foam, 0.95, 0.12).life(0.5 + s * 0.16 + rr(0, 0.12), 0.02, 0.15).move(MV.STILL);
    }
    for (let i = 0; i < n; i++) this.drop(x, y, z, at, rr(0.7, 1.5) * (0.55 + s * 0.5), 0.55 * (0.5 + s * 0.5), rr(0.014, 0.030) * (0.7 + 0.3 * s), h);
    this.ring(at, w, 0.08 * s, 0.75 * s, 1.5, 0.75); if (s > 0.6) this.ring(at, w, 0.03 * s, 0.42 * s, 1.7, 0.6);
  }
  private dust(at: ArrayLike<number>, w: World, col: number[], n: number, s: number) {
    const h = R + topAt(w, at[0], at[1], at[2]) + 0.03; for (let i = 0; i < n; i++) { this.up(at, rr(0.08, 0.2), 0.32 * s); const v = this.tmp; this.pool.add(S.PUFF, at[0] * h + v[0] * 0.12, at[1] * h + v[1] * 0.12, at[2] * h + v[2] * 0.12).vel(v[0], v[1], v[2]).phys(0.05, 2.2, 0.2).size(0.025 * s, rr(0.06, 0.10) * s).ink(col, 0.62, 0, 1.1).turn(rr(-3, 3), rr(-0.8, 0.8)).life(rr(0.5, 0.95), 0.05, 0.25); }
  }
  private step(at: V3, ground: string, w: World, who: string) {
    if (this.air.id === 'ice' && (ground === 'grass' || (ground === 'sand' && w.terrain.height(at) > 0.17))) ground = 'snow';
    const C = this.r.col, W = w.walkers.find((x) => x.id === who), h = R + topAt(w, at[0], at[1], at[2]); this.foot = -this.foot;
    if (ground === 'wet') { for (let i = 0; i < 4; i++) this.drop(at[0] * h, at[1] * h, at[2] * h, at, rr(0.5, 0.95), 0.4, rr(0.010, 0.018), h); this.ring(at, w, 0.04, 0.34, 1.0, 0.75); return; }
    if (ground === 'sand') this.dust(at, w, C.sand, 2, 0.75);
    else if (ground === 'snow') { this.dust(at, w, C.snow, 2, 0.75); for (let i = 0; i < 3; i++) { this.up(at, rr(0.3, 0.6), 0.25); const v = this.tmp; this.pool.add(S.FLAKE, at[0] * h, at[1] * h, at[2] * h).vel(v[0], v[1], v[2]).phys(1.8, 0.8).size(0.010).ink(C.snow, 0.9, 0.1, 1.2).floor(h, F.DIE).life(0.9, 0.02, 0.2); } }
    else if (ground === 'stone') this.dust(at, w, C.path, 1, 0.5);
    else if (ground === 'ice') { this.up(at, 0.15, 0.2); const v = this.tmp; this.pool.add(S.STAR, at[0] * h + v[0] * 0.3, at[1] * h + v[1] * 0.3, at[2] * h + v[2] * 0.3).size(0.02, 0.055).ink(RIME, 0.7, 1).life(0.5, 0.2, 0.6).move(MV.STILL); }
    else if (ground === 'grass' && rnd() < 0.3) { this.up(at, rr(0.3, 0.5), 0.2); const v = this.tmp; this.pool.add(S.PETAL | H.FREE, at[0] * h, at[1] * h, at[2] * h).vel(v[0], v[1], v[2]).axis(rnd(), rnd(), rnd()).turn(rr(0, 6), 5).phys(0.8, 1.5, 0.5).size(0.014, 0.014, 0.5).ink(C.meadow, 0.9, 0, 1.2).floor(h, F.DIE).life(1.1, 0.02, 0.3); }
    if ((ground === 'sand' || ground === 'snow') && W) {
      // A print pressed into the slope of the ground, left then right.
      const d = W.dir, sx = d[1] * at[2] - d[2] * at[1], sy = d[2] * at[0] - d[0] * at[2], sz = d[0] * at[1] - d[1] * at[0], k = (this.foot * 0.042) / R, e = 0.09 / R; const px = at[0] + sx * k, py = at[1] + sy * k, pz = at[2] + sz * k;
      const T = w.terrain, h0 = T.height([px, py, pz]), hf = T.height([px + d[0] * e, py + d[1] * e, pz + d[2] * e]) - h0, hs = T.height([px + sx * e, py + sy * e, pz + sz * e]) - h0, a = hf / 0.09, b = hs / 0.09;
      let Yx = d[0] + at[0] * a, Yy = d[1] + at[1] * a, Yz = d[2] + at[2] * a, Xx = sx + at[0] * b, Xy = sy + at[1] * b, Xz = sz + at[2] * b; let l = 1 / Math.hypot(Yx, Yy, Yz); Yx *= l; Yy *= l; Yz *= l; const m = Xx * Yx + Xy * Yy + Xz * Yz; Xx -= Yx * m; Xy -= Yy * m; Xz -= Yz * m; l = 1 / Math.hypot(Xx, Xy, Xz); basis(Xx * l, Xy * l, Xz * l, Yx, Yy, Yz);
      const kid = W.age === 'child' ? 0.80 : 1, snow = ground === 'snow'; for (let i = 0; i < 2; i++) { // this foot, and the other half a stride behind
        const b = (i * -0.21) / R, s2 = i ? -2 * k : 0, fx = px + d[0] * b + sx * s2, fy = py + d[1] * b + sy * s2, fz = pz + d[2] * b + sz * s2, n = 1 / Math.hypot(fx, fy, fz), q = (R + (i ? T.height([fx * n, fy * n, fz * n]) : h0) + 0.012) * n; if (i && W.v < 0.5) break;
        this.flat.add(S.FOOT | H.FREE, fx * q, fy * q, fz * q, G.FOOT).quat(O[0], O[1], O[2], O[3]).size(0.056 * kid, 0.056 * kid, 0.54).ink(snow ? C.shade : C.wet, snow ? 0.46 : 0.72, 0, snow ? 1.6 : 0.58).life(snow ? 45 : 28, 0.005, 0.35).move(MV.STILL);
      }
    }
  }
  /** The moon points: a thin beam comes down on the called place, leaning a little her way. */
  private beckon(at: V3, w: World, ok: boolean) {
    const m = w.moon.dir, h = R + topAt(w, at[0], at[1], at[2]) + 0.02, c = this.r.col.light, d = m[0] * at[0] + m[1] * at[1] + m[2] * at[2], k = 0.24 * Math.max(0, Math.min(1, d + 0.5)); let ax = at[0] + (m[0] - at[0] * d) * k, ay = at[1] + (m[1] - at[1] * d) * k, az = at[2] + (m[2] - at[2] * d) * k; const l = 1 / Math.hypot(ax, ay, az), L = 1.25; ax *= l; ay *= l; az *= l;
    if (ok) this.pool.add(S.SHAFT | H.AXIS, at[0] * h + ax * L * 0.95, at[1] * h + ay * L * 0.95, at[2] * h + az * L * 0.95).axis(ax, ay, az).size(L, L, 0.085).ink(c, 0.62, 1.75, 1.0).life(1.5, 0.10, 0.75).param(0).move(MV.STILL);
// (the ring on the ground is drawn by the actors, who keep it there until she arrives)
    if (ok) for (let i = 0; i < 4; i++) { this.up(at, rr(0.15, 0.4), 0.16); const v = this.tmp; this.pool.add(S.DOT, at[0] * h + v[0] * 0.5, at[1] * h + v[1] * 0.5, at[2] * h + v[2] * 0.5).vel(v[0], v[1], v[2]).phys(0, 0.9, 0.2).size(0.010, 0.006).ink(c, 0.9, 1.3, 1.1).life(rr(0.7, 1.4), 0.1, 0.5); }
  }
  private petals(pts: V3[], hs: number[], wid: number, n: number, open: boolean) {
    for (let i = 0; i < n; i++) {
      const k = rnd() * (pts.length - 1), j = Math.min(pts.length - 2, k | 0), a = k - j, A = pts[j], B = pts[j + 1], h = R + hs[j] * (1 - a) + hs[j + 1] * a + 0.05, s = (wid * Math.PI) / 360, x = A[0] * (1 - a) + B[0] * a + rr(-s, s), y = A[1] * (1 - a) + B[1] * a + rr(-s, s), z = A[2] * (1 - a) + B[2] * a + rr(-s, s), l = 1 / Math.hypot(x, y, z);
      this.up(this.at3(x * l, y * l, z * l), open ? rr(0.5, 1.15) : rr(0, 0.15), open ? 0.45 : 0.15); const v = this.tmp; this.petal(x * l * h, y * l * h, z * l * h, v[0], v[1], v[2], 0);
    }
  }
  private petal(x: number, y: number, z: number, vx: number, vy: number, vz: number, g: number) {
    const q = 1 / Math.hypot(x, y, z); this.pool.add(S.PETAL | H.FREE, x, y, z, g).vel(vx, vy, vz).axis(rr(-1, 1), rr(-1, 1), rr(-1, 1)).turn(rr(0, 6), rr(2, 4.5)).phys(0.62, 0.05, 1.5).size(rr(0.032, 0.048), 0.036, 0.72).ink(PETAL, 0.96, 0.18, 1.12).floor(R + topAt(this.w!, x * q, y * q, z * q) + 0.015, F.REST).move(MV.TUMBLE).life(14, 0.02, 0.1);
  }

  // ---------------------------------------------------------------- lasting causes
  private emitters(dt: number, w: World) {
    const p = this.pool, C = this.r.col;
    for (let i = 0; i < this.em.length; i++) {
      const e = this.em[i]; if (!e.on) continue; if (e.wait > 0) { e.wait -= dt; continue; }
      if (e.kind === E.SPARKS && e.ref >= 0 && e.t === 0) { const f = this.flame(w.lamps[e.ref]); e.x = f[0]; e.y = f[1]; e.z = f[2]; }
      e.t += dt; if (e.t > e.dur) { e.on = false; continue; } const k = e.t / e.dur, l = 1 / Math.hypot(e.x, e.y, e.z), ux = e.x * l, uy = e.y * l, uz = e.z * l, u = this.ut; u[0] = ux; u[1] = uy; u[2] = uz;
      if (e.kind === E.SPARKS) { e.acc += dt * 30 * (1 - k); while (e.acc > 1) { e.acc--; this.spark(e.x + rr(-0.03, 0.03), e.y + rr(-0.03, 0.03), e.z + rr(-0.03, 0.03), 1); } }
      else if (e.kind === E.STEAM) { e.acc += dt * 11 * (1 - k * 0.6); while (e.acc > 1) { e.acc--; this.up(u, rr(0.45, 0.95), 0.34); const v = this.tmp; p.add(S.PUFF, e.x, e.y, e.z).vel(v[0], v[1], v[2]).phys(-0.1, 1.7, 0.5).size(0.045, rr(0.15, 0.27)).ink(STEAM, 0.46, 0.12, 0.92).turn(rr(-3, 3), rr(-0.7, 0.7)).life(rr(0.8, 1.5), 0.06, 0.25); } }
      else if (e.kind === E.SPOUT) this.spout(e, dt, k, u, w);
      else if (e.kind === E.DRIP) { const q = w.walkers[e.ref]; if (!q) { e.on = false; continue; } e.acc += dt * 14 * (1 - k); while (e.acc > 1) { e.acc--; const h = R + q.alt, a = q.pos, y = h + rr(0.12, 0.4), s = 0.09; p.add(S.DROP | H.AXIS, a[0] * y + rr(-s, s), a[1] * y + rr(-s, s), a[2] * y + rr(-s, s)).vel(-a[0] * 0.2, -a[1] * 0.2, -a[2] * 0.2).phys(3.6, 0.2).along().size(0.014, 0.012, 0.5).ink(C.foam, 0.9, 0.1).floor(h, F.DIE).life(0.6, 0.1, 0.1); } }
      else if (e.kind === E.HULL) { e.acc += dt * (e.ref ? 7 : 4) * (1 - k * 0.7); while (e.acc > 1) { e.acc--; const s = e.ref ? 0.075 : 0.03; let x = ux + rr(-s, s), y = uy + rr(-s, s), z = uz + rr(-s, s); const n = 1 / Math.hypot(x, y, z); u[0] = x *= n; u[1] = y *= n; u[2] = z *= n; if (!isSea(w, x, y, z)) continue; if (e.ref) this.splash(u, w, rr(0.35, 0.8), 4); else this.ring(u, w, 0.06, rr(0.4, 0.8), 1.5, 0.75); } }
      else if (e.kind === E.GATE) { const s = w.sluices[e.ref]; if (!s || !s.cells.length) { e.on = false; continue; } e.acc += dt * (s.open ? 12 : 5) * (1 - k); while (e.acc > 1) { e.acc--; const c = s.cells[(rnd() * s.cells.length) | 0] * 3, D = grid().dir; u[0] = D[c]; u[1] = D[c + 1]; u[2] = D[c + 2]; if (w.water.d[c / 3] > 0.04) this.splash(u, w, rr(0.25, 0.5), 3); else this.dust(u, w, C.stone, 2, 1); } }
    }
  }
  private ut: V3 = [0, 0, 0];
  /** Two curling jets, the way whales are always drawn, then the rain of it coming down. */
  private spout(e: Emit, dt: number, k: number, u: V3, w: World) {
    const h = w.whales[e.ref]; if (!h) { e.on = false; return; } const a = h.at, d = h.dir, y = R + h.alt + 0.45, L = h.stranded ? 0.46 : 0.70, C = this.r.col, p = this.pool; let f = 0.76;
    for (; f > 0; f -= 0.19) { const x = a[0] * y + d[0] * f, q = a[1] * y + d[1] * f, z = a[2] * y + d[2] * f, l = 1 / Math.hypot(x, q, z); if (smoothAt(w.ground, x * l, q * l, z * l) < h.alt + 0.45) break; } // not from inside a rock he has nosed into
    if (e.t < 0.6) { e.x = a[0] * y + d[0] * f; e.y = a[1] * y + d[1] * f; e.z = a[2] * y + d[2] * f; e.dx = d[1] * a[2] - d[2] * a[1]; e.dy = d[2] * a[0] - d[0] * a[2]; e.dz = d[0] * a[1] - d[1] * a[0]; } // it leaves with him, then is left behind
    const x0 = e.x, y0 = e.y, z0 = e.z, l = 1 / Math.hypot(x0, y0, z0), sx = e.dx, sy = e.dy, sz = e.dz; u[0] = x0 * l; u[1] = y0 * l; u[2] = z0 * l; const floor = R + topAt(w, u[0], u[1], u[2]), pw = k < 0.6 ? Math.sin(Math.PI * Math.min(1, 0.15 + k * 1.5)) * L * 1.5 : 0;
    this.press.quad(S.SPOUT | H.AXIS, x0 + u[0] * L * 0.98, y0 + u[1] * L * 0.98, z0 + u[2] * L * 0.98, L, 0.92, u[0], u[1], u[2], e.seed, C.foam[0], C.foam[1], C.foam[2], 0.96, k, 0.12);
    e.acc += dt * 30 * pw; while (e.acc > 1) { // loose drops between the arches
      e.acc--; const s = rnd() < 0.5 ? 1 : -1, v = rr(1.5, 2.4) * (0.55 + 0.45 * pw), sd = s * rr(0.10, 0.5), j = 0.14, r = rnd();
      p.add(r < 0.5 ? S.DROP | H.AXIS : S.DOT, x0, y0, z0).vel(u[0] * v + sx * sd + rr(-j, j), u[1] * v + sy * sd + rr(-j, j), u[2] * v + sz * sd + rr(-j, j)).along().phys(3.1, 0.3).size(rr(0.012, 0.024), 0.014, r < 0.5 ? 0.55 : 1).ink(C.foam, 0.95, 0.12).floor(floor, rnd() < 0.4 ? F.DRIP : F.DIE).life(rr(1.5, 2.1), 0.02, 0.15);
    }
    if (rnd() < dt * 5 * pw) { this.up(u, rr(1.1, 1.7), 0.3); const v = this.tmp; p.add(S.PUFF, x0 + u[0] * 0.5, y0 + u[1] * 0.5, z0 + u[2] * 0.5).vel(v[0], v[1], v[2]).phys(0.5, 1.2, 0.6).size(0.12, rr(0.34, 0.50)).ink(STEAM, 0.22, 0.1).turn(rr(-3, 3), rr(-0.4, 0.4)).life(rr(1.5, 2.4), 0.2, 0.4); }
  }
  private pots = new Float32Array(8 * 8); private nPots = 0;
  /** Embers now and then from every flame; smoke from every chimney. */
  private embers(dt: number, t: number, w: World) {
    if ((this.ck[2] -= dt) <= 0) {
      this.ck[2] = rr(0.25, 0.7); let n = 0; for (let i = 0; i < w.lamps.length; i++) if (w.lamps[i].lit) n++; const pick = (rnd() * (n + (w.hearth ? 0.9 : 0))) | 0; let j = 0, done = false;
      for (let i = 0; i < w.lamps.length && !done; i++) if (w.lamps[i].lit && j++ === pick) { const f = this.flame(w.lamps[i]); this.ember(f[0], f[1], f[2]); done = true; }
      if (!done && w.hearth) { const f = this.flame({ at: w.hearth, ground: w.terrain.height(w.hearth), kind: 'post' }); this.ember(f[0], f[1], f[2]); }
    }
    for (let i = 0; i < this.nPots; i++) { // chimneys
      const o = i * 8, q = this.pots, x = q[o], y = q[o + 1], z = q[o + 2], l = q[o + 6]; this.wind.at(x * l, y * l, z * l); const b = this.wind, k = Math.min(0.6, 1.2 * b.k) / (b.k || 1); let ax = x * l + b.x * k, ay = y * l + b.y * k, az = z * l + b.z * k; const n = 1 / Math.hypot(ax, ay, az), L = 0.72 * q[o + 3]; ax *= n; ay *= n; az *= n;
      this.press.quad(S.SMOKE | H.AXIS, x + ax * L, y + ay * L, z + az * L, L, 0.46, ax, ay, az, q[o + 4], SMOKE[0], SMOKE[1], SMOKE[2], 0.58, t + q[o + 5], 0.12);
    }
  }
  private ember(x: number, y: number, z: number) { const n = 1 / Math.hypot(x, y, z), u = this.ut; u[0] = x * n; u[1] = y * n; u[2] = z * n; this.up(u, rr(0.18, 0.4), 0.1); const v = this.tmp; this.pool.add(S.DOT, x + v[0] * 0.2, y + v[1] * 0.2, z + v[2] * 0.2).vel(v[0], v[1], v[2]).phys(-0.10, 0.5, 0.35, 0.9).size(rr(0.008, 0.013), 0.004).ink(EMBER, 0.95, 1.35, rr(1.3, 2.2)).life(rr(1.4, 2.8), 0.05, 0.45); }

  private vessels(dt: number, w: World) {
    const H4 = this.hull; let i = 0;
    for (let j = 0; j < w.boats.length && i < 8; j++, i++) { const b = w.boats[j]; if (b.afloat) this.wake(dt, w, i, b.at, b.dir, b.alt, b.v, 0.13, 0.40, 1); if (b.afloat && b.rider && b.v > 0.03) this.oars(dt, w, i, b.at, b.dir, b.v); }
    for (let j = 0; j < w.whales.length && i < 16; j++, i++) { const h = w.whales[j]; if (!h.stranded) { this.wake(dt, w, i, h.at, h.dir, h.alt, h.v, 0.34, 0.85, 1.9); H4[i * 4 + 3] -= dt; if (H4[i * 4 + 3] < 0) { H4[i * 4 + 3] = rr(1.4, 2.6); this.ring(h.at, w, 0.5, rr(1.1, 1.5), 2.2, 0.55); } } }
  }
  /** Two lines of torn foam opening behind a hull. */
  private wake(dt: number, w: World, i: number, at: V3, d: V3, _alt: number, v: number, half: number, back: number, s: number) {
    const H4 = this.hull, o = i * 4; if (v < 0.22) return; H4[o] += v * dt; const gap = 0.15 * s; if (H4[o] < gap) return; H4[o] = 0;
    const sx = d[1] * at[2] - d[2] * at[1], sy = d[2] * at[0] - d[0] * at[2], sz = d[0] * at[1] - d[1] * at[0], C = this.r.col, k = back / R, u = this.ut, glow = this.air.plankton;
    for (let q = -1; q <= 1; q += 2) {
      let x = at[0] - d[0] * k + (sx * q * half) / R, y = at[1] - d[1] * k + (sy * q * half) / R, z = at[2] - d[2] * k + (sz * q * half) / R; const l = 1 / Math.hypot(x, y, z); u[0] = x *= l; u[1] = y *= l; u[2] = z *= l; if (!isSea(w, x, y, z)) continue; const h = R + topAt(w, x, y, z) + 0.03, a = 0.34 * q; const hx = d[0] - sx * a, hy = d[1] - sy * a, hz = d[2] - sz * a, n = 1 / Math.hypot(hx, hy, hz), sp = q * (0.18 + 0.10 * v) * (0.7 + 0.3 * s);
      this.flat.add(S.FOAM | H.FLAT, x * h, y * h, z * h).vel(sx * sp, sy * sp, sz * sp).axis(hx * n, hy * n, hz * n).phys(0, 0.35).size(0.11 * s, 0.20 * s, 0.34).ink(C.foam, Math.min(0.92, 0.40 + v * 0.3), 0.1).life(1.5 + 0.5 * s, 0.05, 0.6);
      if (glow) for (let m = 0; m < 4; m++) { const j = 0.26; this.flat.add(S.GLOW | H.FLAT, x * h + rr(-j, j), y * h + rr(-j, j), z * h + rr(-j, j)).vel(sx * sp * 0.6, sy * sp * 0.6, sz * sp * 0.6).axis(hx * n, hy * n, hz * n).phys(0, 0.4, 0, 0.12).size(rr(0.04, 0.10), 0.06).ink(GLOWSEA, rr(0.35, 0.8), 1.85).life(rr(2.2, 4.2), 0.12, 0.7); }
      if (rnd() < 0.3 * v) this.drop(x * h, y * h, z * h, u, rr(0.4, 0.8), 0.3, 0.014 * s, h);
    }
  }
  /** Blades go in at the top of the stroke and come out dripping; the clock is the one the actors row by. */
  private oars(dt: number, w: World, i: number, at: V3, d: V3, v: number) {
    const H4 = this.hull, o = i * 4, p0 = H4[o + 1], p1 = (H4[o + 1] = p0 + Math.min(dt, 0.05) * (0.34 + 0.44 * Math.min(1, v / 2.6))), out = Math.floor(p1 - 0.5) > Math.floor(p0 - 0.5); if (!out && Math.floor(p1 - 0.03) === Math.floor(p0 - 0.03)) return;
    const sx = d[1] * at[2] - d[2] * at[1], sy = d[2] * at[0] - d[0] * at[2], sz = d[0] * at[1] - d[1] * at[0], u = this.ut, f = (out ? -0.21 : 0.19) / R;
    for (let q = -1; q <= 1; q += 2) { const k = (q * 0.56) / R, x = at[0] + sx * k + d[0] * f, y = at[1] + sy * k + d[1] * f, z = at[2] + sz * k + d[2] * f, l = 1 / Math.hypot(x, y, z); u[0] = x * l; u[1] = y * l; u[2] = z * l; if (!isSea(w, u[0], u[1], u[2])) continue; const h = R + topAt(w, u[0], u[1], u[2]); this.ring(u, w, 0.03, out ? 0.30 : 0.20, out ? 1.5 : 0.9, 0.8); for (let m = 0; m < (out ? 4 : 2); m++) this.drop(u[0] * h, u[1] * h, u[2] * h, u, rr(0.35, 0.8), 0.25, rr(0.010, 0.016), h); }
  }
  /** Unlit lamp glass catches the moon every few seconds: enough to find them by. */
  private glints(t: number, w: World) {
    const n = w.lamps.length, beat = Math.floor(t / (this.pointing ? 0.55 : 1.3)); if (beat === this.beat || w.complete || !n) return; this.beat = beat; const l = w.lamps[beat % n]; if (l.lit || (w.water.open[l.cell] === 0 && w.def.ice)) return;
    const h = R + l.ground + (FLAME_Y[l.kind] ?? FLAME_Y.post) + 0.06, s = l.kind === 'light' ? 2.2 : this.pointing ? 2.5 : 1.5; if (w.water.bed[l.cell] + w.water.d[l.cell] + R > h) return;
    this.pool.add(S.STAR, l.at[0] * h, l.at[1] * h, l.at[2] * h).size(0.05 * s, 0.17 * s).ink(this.r.col.foam, 1, 1, 1.3).turn(rr(0, 0.6)).life(0.85, 0.3, 0.6).move(MV.STILL);
  }
  private beat = -1; /** the player has just been told about lamps: glint harder */ pointing = false;
  private swimmers(dt: number, w: World) {
    for (let i = 0; i < w.walkers.length && i < 4; i++) { const q = w.walkers[i]; if (q.state !== 'swim') continue; if ((this.swimT[i] -= dt) > 0) continue; this.swimT[i] = rr(0.42, 0.6); const h = R + topAt(w, q.pos[0], q.pos[1], q.pos[2]); this.ring(q.pos, w, 0.10, rr(0.5, 0.75), 1.4, 0.85); for (let m = 0; m < 3; m++) this.drop(q.pos[0] * h, q.pos[1] * h, q.pos[2] * h, q.pos, rr(0.5, 1), 0.45, rr(0.012, 0.02), h); }
  }

  /** Something met the floor. */
  private land(x: number, y: number, z: number, g: number, s: number) {
    const w = this.w!, l = 1 / Math.sqrt(x * x + y * y + z * z), u = this.ld; u[0] = x * l; u[1] = y * l; u[2] = z * l; const sea = isSea(w, u[0], u[1], u[2]);
    if (g === G.LEAF || g === G.PETAL) { if (sea) this.ring(u, w, 0.03, s * 4, 1.4, 0.5); return; }
    if (g === G.RAIN) { if (sea) { if (rnd() < 0.4) this.ring(u, w, 0.02, rr(0.10, 0.17), 0.55, 0.55); } else if (rnd() < 0.5) this.pool.add(S.CROWN | H.AXIS, x + u[0] * 0.03, y + u[1] * 0.03, z + u[2] * 0.03).size(0.035, 0.05, 1.0).ink(this.r.col.foam, 0.6, 0.05).life(0.22, 0.02, 0.3).move(MV.STILL); return; }
    if (sea) this.ring(u, w, 0.02, 0.05 + s * 5, 0.7, 0.6);
  }
  private ld: V3 = [0, 0, 0];

  // ---------------------------------------------------------------- the sea itself
  /** Walk the whole grid every half second, remembering where water runs fast at a shore, where crests run fast offshore, and what has just frozen. */
  private waters(dt: number, w: World) {
    const W = w.water, D = grid().dir, nb = grid().nb, ice = !!w.def.ice, A = this.air, P = this.pool, C = this.r.col, SK = 32; const s0 = (this.sweep = (this.sweep + 1) % SK), off = Math.imul(s0, 13) & (SK - 1);
    for (let c = off; c < CELLS; c += SK) {
      if (D[c * 3] * A.ex + D[c * 3 + 1] * A.ey + D[c * 3 + 2] * A.ez < A.horizon) { if (ice) this.frozen[c] = W.open[c] === 0 ? 1 : 0; continue; } const d = W.d[c], v = W.speed[c];
      if (ice) { const z = W.open[c] === 0 ? 1 : 0; if (z !== this.frozen[c]) { this.frozen[c] = z; if (A.shown(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], 0.1)) this.frost(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], z === 1, w); } }
      if (d < 0.015 || v < 0.55) continue;
      if (d < 0.32) { if (W.d[nb[c * 4]] < 0.012 || W.d[nb[c * 4 + 1]] < 0.012 || W.d[nb[c * 4 + 2]] < 0.012 || W.d[nb[c * 4 + 3]] < 0.012) { if (this.shoreN < 128) this.shore[this.shoreN++] = c; else this.shore[(rnd() * 128) | 0] = c; } } else if (d > 0.4 && v > 1.8 && (c & 7) === (s0 & 7)) { if (this.crestN < 128) this.crest[this.crestN++] = c; else this.crest[(rnd() * 128) | 0] = c; }
    }
    const thin = this.calm ? 0.5 : 1, u = this.ut;
    this.ck[0] += dt * Math.min(70, this.shoreN * 1.6) * thin; while (this.ck[0] > 1) { // tufts of water thrown up where the run meets the land
      this.ck[0]--; let j = 0, c = -1; for (let q = 0; q < 6 && c < 0; q++) { j = (rnd() * this.shoreN) | 0; c = this.follow(j, w); if (c >= 0 && !A.shown(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], 0.1)) c = -1; } if (c < 0) continue;
      const v = W.speed[c], flood = this.flooding(c, w); if (!flood && (v < 1.3 || rnd() < 0.6)) continue; const k = Math.min(1, flood ? (v - 0.4) / 2.2 : (v - 1) / 3), jx = 0.007; let x = D[c * 3] + rr(-jx, jx), y = D[c * 3 + 1] + rr(-jx, jx), z = D[c * 3 + 2] + rr(-jx, jx); const l = 1 / Math.hypot(x, y, z); u[0] = x *= l; u[1] = y *= l; u[2] = z *= l;
      const h = R + W.surf[c], r = rnd(), s = 0.09 + 0.24 * k * r * r + 0.05 * k; if (flood && rnd() < 0.25 + 0.5 * k) P.add(S.CROWN | H.AXIS, x * (h + s * 0.8), y * (h + s * 0.8), z * (h + s * 0.8)).size(s * 0.75, s, rr(0.9, 1.4)).ink(C.foam, 0.95, 0.10).life(rr(0.42, 0.75), 0.03, 0.2).move(MV.STILL);
      const n = 1 + ((k * 3 + rnd()) | 0); for (let m = 0; m < n; m++) { const V = 0.10; this.up(u, rr(0.6, 1.3) * (0.6 + 0.8 * k), 0.4); const q = this.tmp; P.add(m & 1 ? S.DROP | H.AXIS : S.DOT, x * h, y * h, z * h).vel(q[0] + W.vel[c * 3] * V, q[1] + W.vel[c * 3 + 1] * V, q[2] + W.vel[c * 3 + 2] * V).along().phys(3.4, 0.3, 0.1).size(rr(0.011, 0.026), 0.009, m & 1 ? 0.55 : 1).ink(C.foam, 0.95, 0.12).floor(h - 0.01, F.DIE).life(1.1, 0.02, 0.2); }
    }
    this.ck[1] += dt * 22 * thin; while (this.ck[1] > 1) {
      this.ck[1]--; let j = 0, c = -1; for (let q = 0; q < 6 && c < 0; q++) { j = (rnd() * this.crestN) | 0; c = this.crest[j]; if (c >= 0 && !A.shown(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], 0.1)) c = -1; } if (c < 0) continue; const v = W.speed[c]; if (v < 1.5) { const l = --this.crestN; this.crest[j] = this.crest[l]; this.crest[l] = -1; continue; } const jx = 0.02; let x = D[c * 3] + rr(-jx, jx), y = D[c * 3 + 1] + rr(-jx, jx), z = D[c * 3 + 2] + rr(-jx, jx); const l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l; if (!A.shown(x, y, z, 0.1)) continue;
      const h = R + W.surf[c] + 0.03, vx = W.vel[c * 3], vy = W.vel[c * 3 + 1], vz = W.vel[c * 3 + 2], n = Math.hypot(vx, vy, vz) || 1, V = Math.min(0.35, 0.9 / n); // light torn off the crest, lying across the run of the water
      this.flat.add(S.GLINT | H.FLAT, x * h, y * h, z * h, G.GLINT).vel(vx * V, vy * V, vz * V).axis(vx / n, vy / n, vz / n).phys(0, 0.4).size(rr(0.014, 0.026), 0.008, rr(6, 11)).ink(C.light, 0.75, 0.25, 1.25).life(rr(0.5, 1.1), 0.25, 0.6);
      if (A.plankton && rnd() < 0.7) this.flat.add(S.GLOW | H.FLAT, x * h, y * h, z * h, G.GLINT).vel(vx * V * 0.6, vy * V * 0.6, vz * V * 0.6).axis(vx / n, vy / n, vz / n).phys(0, 0.4).size(rr(0.04, 0.09), 0.05).ink(GLOWSEA, rr(0.3, 0.65), 1.85).life(rr(1.4, 2.8), 0.2, 0.6);
      if (rnd() < 0.25) { this.up(this.at3(x, y, z), rr(0.5, 0.9), 0.2); const q = this.tmp; P.add(S.DOT, x * h, y * h, z * h).vel(q[0] + vx * V, q[1] + vy * V, q[2] + vz * V).phys(3, 0.3).size(0.012, 0.006).ink(C.foam, 0.9, 0.15).floor(h - 0.02, F.DIE).life(0.8, 0.05, 0.3); }
    }
  }
  /** A remembered shore cell, walked along to wherever the water's edge has got to; -1 once it is calm. */
  private follow(j: number, w: World) {
    const c = this.shore[j]; if (c < 0) return -1; const W = w.water, nb = grid().nb; let best = -1, bv = 0.5;
    for (let i = -1; i < 4; i++) { const q = i < 0 ? c : nb[c * 4 + i], v = W.speed[q]; if (W.d[q] < 0.012 || W.d[q] > 0.4 || v < bv) continue; if (W.d[nb[q * 4]] < 0.012 || W.d[nb[q * 4 + 1]] < 0.012 || W.d[nb[q * 4 + 2]] < 0.012 || W.d[nb[q * 4 + 3]] < 0.012) { best = q; bv = v; } }
    this.shore[j] = best; if (best < 0) { const l = this.shoreN - 1; this.shore[j] = this.shore[l]; this.shore[l] = -1; this.shoreN = l; } return best;
  }
  /** Is the water here running at the land rather than away from it? An ebb would leave its splashes standing on dry sand. */
  private flooding(c: number, w: World) {
    const W = w.water, { nb, dir: D } = grid(); let k = 0; for (let i = 0; i < 4; i++) { const q = nb[c * 4 + i]; if (W.d[q] < 0.012) k += (D[q * 3] - D[c * 3]) * W.vel[c * 3] + (D[q * 3 + 1] - D[c * 3 + 1]) * W.vel[c * 3 + 1] + (D[q * 3 + 2] - D[c * 3 + 2]) * W.vel[c * 3 + 2]; }
    return k > 0;
  }
  private frost(x: number, y: number, z: number, froze: boolean, w: World) {
    const h = R + topAt(w, x, y, z) + 0.02; if (froze) { if (rnd() > 0.28) return; const j = 0.08, k = h + rr(0, 0.12); this.pool.add(S.STAR, x * k + rr(-j, j), y * k + rr(-j, j), z * k + rr(-j, j)).size(0.02, rr(0.045, 0.095)).ink(RIME, 0.95, 1, 1.2).turn(rr(0, 1)).life(rr(0.5, 1.1), 0.25, 0.6).move(MV.STILL); }
    else { if (rnd() > 0.12) return; const u = this.ut; u[0] = x; u[1] = y; u[2] = z; if (rnd() < 0.5) this.ring(u, w, 0.04, rr(0.2, 0.4), 1.1, 0.6); for (let i = 0; i < 2; i++) this.drop(x * h, y * h, z * h, u, rr(0.3, 0.7), 0.2, 0.012, h); }
  }
}

