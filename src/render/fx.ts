// Weather and small events: sparks, smoke, spray, petals, birds. All of it cut from flat shapes, all of it falling toward the planet's centre.
//   fx-print.ts  the shapes and the three draw calls     fx-pool.ts  particle motion     fx-air.ts  what each chapter's sky is made of
// Also the marks that help somebody find their way: the bead of cold light on a lamp nobody has lit, the answer to a tap, the word over a walker's head.
import { CELLS, R, cellAt, cellDir, grid } from '../core/grid.ts';
import { DEG, V3, angle, go, lerp, rotate, sat, smooth, tangent } from '../core/math.ts';
import type { GameEvent } from '../sim/types.ts';
import { WADE, type Lamp, type Walker, type Whale, type World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { Air } from './fx-air.ts';
import { F, G, MV, O, Pool, Wind, basis, isSea, lay, reseed, rnd, rr, smoothAt, topAt } from './fx-pool.ts';
import { H, M, Press, S } from './fx-print.ts';
import { FLAME_Y, HEARTH_Y, WHEEL } from './models/cast-things.ts';
import type { Prog } from './gl.ts';
import type { FrameOpts, Renderer } from './renderer.ts';
import { rgb } from './palette.ts';

const EMBER = rgb('#ffb45c'), SPARK = [2.6, 1.25, 0.42], SMOKE = rgb('#a9b8cc'), STEAM = rgb('#dfe8ee'), PETAL = rgb('#ffe3e2'), RIME = rgb('#f2fbff'), GLOWSEA = [0.35, 1.5, 1.35], COLD = rgb('#dcf0ff'), PAPER = rgb('#f3ecd9'), HOT = rgb('#d63a18'), LANTERN = rgb('#ffae55');
/** The child asleep by the fire is nobody in the world's books yet, and can be shown all the same. */
const COT = '@cot', STOVE = /asleep\s+by\s+the\s+stove/i;
/** What became of a tap: she was sent to a place, or to a thing; there was nothing there; it cannot be done. */
export type Tap = 'go' | 'hit' | 'miss' | 'no';

/** A sheet of water thinner than this runs down a bank or over sand without a splash. */ const THIN = 0.045;
/** Chimney mouths, in each building's own space. */
const POTS: Record<string, V3> = { house: [0.25, 1.16, -0.05], house_1: [-0.2, 1.12, 0.02], house_2: [-0.03, 1.32, -0.2], longhouse: [-0.42, 1.26, 0] };
/** Things that go on for a moment after the event that caused them. */
const enum E { SPARKS, STEAM, SPOUT, DRIP, GATE, HULL, PLUME }
interface Emit { on: boolean; kind: E; t: number; dur: number; acc: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; ref: number; wait: number; seed: number }

/** The paper token over a walker's head. t: since it was put up; out: how long yet to speak of a lantern gone out; held: how long she has been stopped; turn: the clock by which two words share one token; flip: 0 edge-on, 1 facing us; way: how long her road has been drawn; dir and arm: which way from the middle of her it stands, in radians, and how far, in CSS pixels; to, far: where that ought to be, and seek: seconds to the next look; cold: her lantern is out, and it matters; why: what keeps her, as last looked into, and look: seconds to the next look; on: the water that stops her where her road has ended already, cell by cell toward the place she was sent to; ask: seconds in which a tap may yet be answered with the sign, once more */
interface Note { kind: number; a: number; ask: number; t: number; out: number; held: number; turn: number; flip: number; way: number; dir: number; arm: number; to: number; far: number; seek: number; cold: number; why: number; next: number; look: number; on: number[] }

export class Fx {
  /** Reduced motion: no lightning, thinner weather, and the marks hold still. */
  calm = false;
  readonly press: Press; readonly air: Air; readonly wind = new Wind();
  /** decals lie under everything else; motes fly over it */
  readonly flat = new Pool(420); readonly pool = new Pool(1080);
  private em: Emit[] = Array.from({ length: 28 }, () => ({ on: false, kind: E.SPARKS, t: 0, dur: 0, acc: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, ref: 0, wait: 0, seed: 0 }));
  private w: World | null = null; private tick = 0; private fresh = true; private foot = 1; private sweep = 0;
  private hull = new Float32Array(16 * 4);           // per boat / whale: distance since last wake mark, oar clock, side, ring clock
  private swimT = new Float32Array(4); private frozen = new Uint8Array(CELLS);
  private shore = new Int32Array(128); private shoreN = 0; private crest = new Int32Array(128); private crestN = 0; private ck = new Float64Array(3); // clocks: spray, glints, embers
  private touch = false; private cssW = 1; private cssH = 1; private lit1 = new Float32Array(32); private chose = new Float32Array(32); // per lamp: how much of its mark shows, and whether it is where she is going
  constructor(private r: Renderer) {
    this.press = new Press(r.gl, 1700, 72); this.air = new Air(r, this.pool, this.wind);
    this.pool.onLand = (x, y, z, g, s) => this.land(x, y, z, g, s);
  }
  programs(): Prog[] { return this.press.programs(); }
  load(w: World) {
    this.w = w; this.fresh = true; reseed(w.def.seed * 7919 + 13); this.flat.clear(); this.pool.clear(); this.press.clear(); for (const e of this.em) e.on = false; this.hull.fill(0); this.swimT.fill(0); this.shoreN = this.crestN = 0; this.shore.fill(-1); this.crest.fill(-1); this.frozen.fill(0); this.spent.fill(0);
    this.touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; this.lit1.fill(0); this.chose.fill(0); this.taps.length = 0; this.cutUp(w); this.bk = null; this.star = -1; this.starT = 0; for (const n of this.notes) n.a = n.ask = n.kind = n.out = n.held = n.turn = n.way = n.cold = n.arm = n.seek = n.why = n.next = n.look = 0; this.lean.fill(0); this.peril.fill(0); this.doom.fill(0); this.doomT = this.kin = 0; this.plain = 0; this.asked = null;
    for (let c = 0; c < CELLS; c++) if (w.water.open[c] === 0) this.frozen[c] = 1; this.air.load(w); this.nPots = 0; this.pot0.fill(0); this.potT = 0;
    for (const q of w.def.props ?? []) { const c = POTS[q.kind]; if (!c || this.nPots >= 8 || w.def.palette === 'noon') continue; const s = q.s ?? 1, n = tangent([0, 1, 0], q.at), f = Array.isArray(q.rot) ? tangent([q.rot[0] - q.at[0], q.rot[1] - q.at[1], q.rot[2] - q.at[2]], q.at) : rotate(n, q.at, (-(q.rot ?? 0) * Math.PI) / 180), u = q.at, h = R + w.terrain.height(u) + (q.up ?? 0) - 0.02 + c[1] * s, x = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]], P = [0, 1, 2].map((i) => u[i] * h + x[i] * c[0] * s + f[i] * c[2] * s); this.pots.set([P[0], P[1], P[2], s, rnd(), rnd() * 60, 1 / Math.hypot(P[0], P[1], P[2]), 0], this.nPots++ * 8); }
  }

  // ---------------------------------------------------------------- events
  event(e: GameEvent, w: World) {
    const { pool: p, flat: f, r } = this, C = r.col;
    switch (e.type) {
      case 'light': { const l = w.lamps.find((x) => x.id === e.id); if (l) this.kindle(l, w); break; }
      case 'douse': { const l = w.lamps.find((x) => x.id === e.id); if (l) { this.quench(l, w); if (!this.bk && !w.complete) this.beckon = l.id; } break; } // (and it is shown, wherever it is: she may be lighting another just then)
      case 'lantern-lit': { const b = this.hand(e.at, w); for (let i = 0; i < 6; i++) this.spark(b[0], b[1], b[2], 0.6); break; }
      case 'lantern-out': {
        this.start(E.PLUME, e.at, w, 1.5, 0)!; const n = this.notes[w.walkers.findIndex((x) => x.id === e.who)]; if (n) { n.out = 5; n.turn = 0; }
        const b = this.hand(e.at, w), u = e.at; p.add(S.WISP | H.AXIS, b[0] + u[0] * 0.3, b[1] + u[1] * 0.3, b[2] + u[2] * 0.3).size(0.3, 0.42, 0.42).ink(SMOKE, 0.72, 0.3).life(2.4, 0.05, 0.25).move(MV.STILL);
        for (let i = 0; i < 4; i++) p.add(S.PUFF, b[0], b[1], b[2]).vel(...this.up(u, rr(0.15, 0.4), 0.22)).phys(-0.12, 1.4, 0.4).size(0.03, rr(0.10, 0.16)).ink(SMOKE, 0.55, 0.25).turn(rr(-3, 3), rr(-0.6, 0.6)).life(rr(0.9, 1.5), 0.05, 0.3); for (let i = 0; i < 3; i++) this.spark(b[0], b[1], b[2], 0.4); break;
      }
      case 'step': this.step(e.at, e.ground, w, e.who); break;
      case 'swim': this.splash(e.at, w, 1.1, 12); break;
      case 'ashore': this.start(E.DRIP, e.at, w, 1.8, w.walkers.findIndex((x) => x.id === e.who)); break;
      case 'flee': if (isSea(w, e.at[0], e.at[1], e.at[2])) this.splash(e.at, w, 0.45, 5); break;
      case 'scorch': this.dust(e.at, w, C.sand, 4, 0.8); break;
      case 'call': { if (w.complete && e.who === this.bk) break; /* the ending shows us somebody setting out: nobody tapped */ this.beam(e.at, w, e.ok); const n = this.notes[w.walkers.findIndex((x) => x.id === e.who)]; if (n) n.ask = 1; const q = e.target ? w.entityAt(e.target) : e.at; if (q) this.ripple(q, e.target ? 'hit' : 'go', e.target); this.asked = e.target && w.sluices.some((x) => x.id === e.target) ? { id: e.target, who: e.who, t: 0 } : null; break; }
      case 'board': case 'alight': if (w.whales.some((x) => x.id === e.id)) this.splash(e.at, w, 0.7, 7); else { this.ring(e.at, w, 0.1, 0.8, 1.6, 0.8); this.ring(e.at, w, 0.05, 0.5, 1.2, 0.6); } break;
      case 'float': this.start(E.HULL, e.at, w, 1.4, 0); break;
      case 'ground': this.dust(e.at, w, C.wet, 5, 1); break;
      case 'strand': this.splash(e.at, w, 1, 8); this.dust(e.at, w, C.wet, 6, 1.5); break;
      case 'freed': this.splash(e.at, w, 1.9, 22); this.start(E.HULL, e.at, w, 2.2, 1); break;
      case 'breach': { const h = w.whales.find((x) => x.id === e.id); if (h) this.start(E.SPOUT, e.at, w, 2.05, w.whales.indexOf(h)); break; }
      case 'sluice': { if (this.told?.id === e.id) this.told = null; const i = w.sluices.findIndex((x) => x.id === e.id); if (i >= 0) this.start(E.GATE, e.at, w, e.open ? 3.2 : 1.2, i); break; }
      case 'bloom': case 'wilt': { const b = w.blooms.find((x) => x.id === e.id); if (b) this.petals(b.pts, b.hs, b.w, e.type === 'bloom' ? 46 : 18, e.type === 'bloom'); break; }
      case 'freeze': case 'thaw': { const q = topAt(w, e.at[0], e.at[1], e.at[2]) + R + 0.02; if (e.type === 'freeze') f.add(S.STAR | H.FLAT, e.at[0] * q, e.at[1] * q, e.at[2] * q).axis(...this.heading(e.at)).size(0.05, 0.42).ink(RIME, 0.5, 0.5).life(1.8, 0.1, 0.6).move(MV.STILL); break; }
      case 'hint': if (/\bwheels?\b/i.test(e.text)) this.speak(w); break;
      case 'look': if (e.id && w.sluices.some((x) => x.id === e.id)) this.speak(w, e.id); break;
      case 'say': if (this.r.actors.cot && e.lines.some((x) => STOVE.test(x))) this.due = 40; break;
      case 'complete': for (let i = 0; i < w.lamps.length; i++) { const l = w.lamps[i]; if (l.lit) this.start(E.SPARKS, l.at, w, 1.6, i, 0.25 + i * 0.35); } break;
    }
  }

  // ---------------------------------------------------------------- each frame
  /** Before drawing: simulate and write instances. */
  collect(w: World, cam: Camera, o: FrameOpts) {
    if (w !== this.w) { this.w = w; for (const e of this.em) e.on = false; }
    const dt = Math.min(0.1, Math.max(0, o.dt)), t = (this.now = o.time); this.tick++; this.press.clear(); this.wind.tick(t);
    this.air.view(cam, w); const zoom = cam.zoom, scale = 1 + 0.75 * (1 - zoom);
    if (this.fresh) { this.fresh = false; for (let i = 70; i > 0; i--) { this.air.populate(0.1, this.calm, w); this.pool.step(0.1, t - i * 0.1, w, this.wind, this.press, cam.vp, i, 0); this.press.clear(); } } // the weather was here before you were
    this.air.step(dt, t, this.calm, this.press, w);
    this.emitters(dt, w); this.embers(dt, t, w, cam.eye); this.vessels(dt, w); this.swimmers(dt, w); this.waters(dt, w); this.dread(dt, w); this.signs(dt, t, w, cam);
    this.flat.step(dt, t, w, this.wind, this.press, cam.vp, this.tick, 1); this.air.birds(t, w, this.press, scale); this.pool.step(dt, t, w, this.wind, this.press, cam.vp, this.tick, scale);
  }
  /** Blended pass: depth test on, depth write off. */
  drawBlend(_w: World, cam: Camera, _o: FrameOpts) { this.press.draw(cam.right, cam.top, 2 / (cam.proj[5] * this.r.post.h), this.calm ? 0 : 1); }
  /** …and, over the moon as over the world, what is written there. */
  drawSigns() { this.press.print(this.cssW, this.cssH, this.calm ? 0 : 1); }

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
    let h = R + l.ground + (l.kind === 'hearth' ? HEARTH_Y : FLAME_Y[l.kind] ?? FLAME_Y.post); const L = this.r.lights;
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
    this.start(E.PLUME, u, w, 2.4, 1);
  }
  /** On the water, that is; a wide one stops where the beach begins. */
  private ring(at: ArrayLike<number>, w: World, r0: number, r1: number, secs: number, a: number) {
    const h = R + topAt(w, at[0], at[1], at[2]) + 0.03; let hx = at[1], hy = -at[0], hz = 0; const l = Math.hypot(hx, hy); if (l < 0.05) { hx = 1; hy = 0; hz = 0; } else { hx /= l; hy /= l; }
    this.flat.add(S.RING | H.FLAT, at[0] * h, at[1] * h, at[2] * h).axis(hx, hy, hz).size(r0, r1).ink(this.r.col.foam, a, 0.1).life(secs, 0.04, 0.35).floor(0, F.WET).move(MV.STILL);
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
  private beam(at: V3, w: World, ok: boolean) {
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
      else if (e.kind === E.PLUME) { // a fire has gone out: smoke enough to be seen from the other end of the picture, and from behind the edge of the world it climbs into sight
        const g = this.gp, up = (1 / l + (e.ref ? 0.5 : 0.35)) * l; if (this.face(u) < 0.03) this.rim(u, g, 0.08); else { g[0] = e.x * up; g[1] = e.y * up; g[2] = e.z * up; } const x = g[0], y = g[1], z = g[2], n = 1 / Math.hypot(x, y, z);
        const m = this.ppu(x, y, z), sc = 1 + 0.75 * (1 - this.zoom), big = e.ref ? 1 : 0.7, night = this.r.pal.stars > 0.2, c = night ? STEAM : C.shade, L = (Math.max(0.6, 48 / m) * big) / sc, v = Math.max(0.6, 46 / m) * big; u[0] = x * n; u[1] = y * n; u[2] = z * n;
        if (e.wait === 0) { e.wait = -1; for (let j = 0; j < 3; j++) { const d = (j - 1) * 0.16 * L, s = L * (1 - Math.abs(j - 1) * 0.3) * sc * 0.95, T = this.cam?.right ?? u; p.add((j === 1 ? S.SMOKE : S.WISP) | H.AXIS, x + u[0] * s + T[0] * d, y + u[1] * s + T[1] * d, z + u[2] * s + T[2] * d).size(L * 0.8 * (1 - Math.abs(j - 1) * 0.3), L * (1 - Math.abs(j - 1) * 0.3), 0.56).axis(u[0], u[1], u[2]).ink(c, night ? 0.9 : 0.75, 0.8, night ? 0.95 : 1).life(2.6 + j * 0.5, 0.05, 0.45).move(MV.STILL); } }
        e.acc += dt * 10 * (1 - k * 0.7); while (e.acc > 1) { e.acc--; this.up(u, rr(0.8, 1.3) * v, 0.14 * v); const q = this.tmp; p.add(S.PUFF, x, y, z).vel(q[0], q[1], q[2]).phys(-0.05, 0.55, 0.35, 0.1).size(L * 0.07, L * rr(0.2, 0.34)).ink(c, night ? 0.75 : 0.55, 0.7, night ? 0.85 : 1).turn(rr(-3, 3), rr(-0.5, 0.5)).life(rr(1.7, 2.7), 0.04, 0.5); }
      }
      else if (e.kind === E.SPOUT) this.spout(e, dt, k, u, w);
      else if (e.kind === E.DRIP) { const q = w.walkers[e.ref]; if (!q) { e.on = false; continue; } const fling = e.t > 0.2 && e.t < 1.25 /* (she shakes herself: see cast-rig.ts) */; e.acc += dt * (14 * (1 - k) + (fling ? 36 : 0)); while (e.acc > 1) { e.acc--; const h = R + q.alt, a = q.pos, y = h + rr(0.12, 0.4), s = 0.09; if (fling && rnd() < 0.75) { this.up(a, rr(0.3, 0.95), 0.75); const v = this.tmp; p.add(S.DROP | H.AXIS, a[0] * y + v[0] * 0.09, a[1] * y + v[1] * 0.09, a[2] * y + v[2] * 0.09).vel(v[0], v[1], v[2]).phys(3.6, 0.4).along().size(rr(0.014, 0.022), 0.012, 0.6).ink(C.foam, 0.95, 0.2).floor(h, F.DIE).life(0.7, 0.05, 0.15); continue; } p.add(S.DROP | H.AXIS, a[0] * y + rr(-s, s), a[1] * y + rr(-s, s), a[2] * y + rr(-s, s)).vel(-a[0] * 0.2, -a[1] * 0.2, -a[2] * 0.2).phys(3.6, 0.2).along().size(0.014, 0.012, 0.5).ink(C.foam, 0.9, 0.1).floor(h, F.DIE).life(0.6, 0.1, 0.1); } }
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
  private pots = new Float32Array(8 * 8); private nPots = 0; /** is the house itself out of sight */ private pot1 = new Uint8Array(8); private pot0 = new Float32Array(8); private potT = 0;
  /** Embers now and then from every flame; smoke from every chimney. */
  private embers(dt: number, t: number, w: World, eye: V3) {
    if ((this.ck[2] -= dt) <= 0) {
      this.ck[2] = rr(0.25, 0.7); let n = 0; for (let i = 0; i < w.lamps.length; i++) if (w.lamps[i].lit) n++; const pick = (rnd() * (n + (w.hearth ? 0.9 : 0))) | 0; let j = 0, done = false;
      for (let i = 0; i < w.lamps.length && !done; i++) if (w.lamps[i].lit && j++ === pick) { const f = this.flame(w.lamps[i]); this.ember(f[0], f[1], f[2]); done = true; }
      if (!done && w.hearth) { const f = this.flame({ at: w.hearth, ground: w.terrain.height(w.hearth), kind: 'hearth' }); this.ember(f[0], f[1], f[2]); }
    }
    const look = w.complete && (this.potT -= dt) < 0; if (look) this.potT = 0.25;
    for (let i = 0; i < this.nPots; i++) { // chimneys
      const o = i * 8, q = this.pots, x = q[o], y = q[o + 1], z = q[o + 2], l = q[o + 6];
      if (look) { let hid = 0; const e = this.ut; for (let j = 1; j < 16 && !hid; j++) { const k = j * 0.022, X = x + (eye[0] - x) * k, Y = y + (eye[1] - y) * k, Z = z + (eye[2] - z) * k, r = Math.hypot(X, Y, Z); e[0] = X / r; e[1] = Y / r; e[2] = Z / r; if (r < R + w.terrain.height(e)) hid = 1; } this.pot1[i] = hid; } if (w.complete && (this.pot0[i] += (this.pot1[i] - this.pot0[i]) * Math.min(1, dt * 3)) > 0.97) continue; // (in a last picture no smoke hangs in the sky over a house that stands behind the hill)
       this.wind.at(x * l, y * l, z * l); const b = this.wind, k = Math.min(0.6, 1.2 * b.k) / (b.k || 1); let ax = x * l + b.x * k, ay = y * l + b.y * k, az = z * l + b.z * k; const n = 1 / Math.hypot(ax, ay, az), L = 0.72 * q[o + 3]; ax *= n; ay *= n; az *= n;
      this.press.quad(S.SMOKE | H.AXIS, x + ax * L, y + ay * L, z + az * L, L, 0.46, ax, ay, az, q[o + 4], SMOKE[0], SMOKE[1], SMOKE[2], 0.58 * (w.complete ? 1 - this.pot0[i] : 1), t + q[o + 5], 0.12);
    }
  }
  private ember(x: number, y: number, z: number) { const n = 1 / Math.hypot(x, y, z), u = this.ut; u[0] = x * n; u[1] = y * n; u[2] = z * n; this.up(u, rr(0.18, 0.4), 0.1); const v = this.tmp; this.pool.add(S.DOT, x + v[0] * 0.2, y + v[1] * 0.2, z + v[2] * 0.2).vel(v[0], v[1], v[2]).phys(-0.10, 0.5, 0.35, 0.9).size(rr(0.008, 0.013), 0.004).ink(EMBER, 0.95, 1.35, rr(1.3, 2.2)).life(rr(1.4, 2.8), 0.05, 0.45); }

  private vessels(dt: number, w: World) {
    const H4 = this.hull; let i = 0;
    for (let j = 0; j < w.boats.length && i < 8; j++, i++) { const b = w.boats[j]; if (b.afloat) this.wake(dt, w, i, b.at, b.dir, b.alt, b.v, 0.13, 0.40, 1); if (b.afloat && b.rider && b.v > 0.03) this.oars(dt, w, i, b.at, b.dir, b.v); }
    for (let j = 0; j < w.whales.length && i < 16; j++, i++) { const h = w.whales[j]; if (!h.stranded) { this.wake(dt, w, i, h.at, h.dir, h.alt, h.v, 0.34, 0.85, 1.9); H4[i * 4 + 3] -= dt; if (H4[i * 4 + 3] < 0) { H4[i * 4 + 3] = rr(1.4, 2.6); if (!w.complete) /* (in the last picture he is no mark, and a ring round him was one) */ this.ring(h.at, w, 0.5, rr(1.1, 1.5), 2.2, 0.55); } } this.hem(dt, w, h, j); }
  }
  private hems = new Float32Array(8 * 3);
  /** Dark blue in dark blue, under the glitter and under the moon: so while nobody rides him the sea draws a light line round him, in broken foam. Where somebody could walk down to him and get on, the line is whole and has lamplight in it. */
  private hem(dt: number, w: World, h: Whale, j: number) {
    if (j > 7) return; const Q = this.hems, o = j * 3, on = !h.stranded && !h.rider && !w.complete ? 1 : 0, C = this.r.col, a = h.at, d = h.dir; Q[o] += (on - Q[o]) * Math.min(1, dt * 1.6); if (Q[o] < 0.02) { Q[o + 1] = 0; return; }
    if ((Q[o + 2] -= dt) < 0 || Q[o + 2] > 1) { Q[o + 2] = 0.6; this.near1[j] = on && this.nigh(w, h) ? 1 : 0; } const k = (Q[o + 1] += (this.near1[j] - Q[o + 1]) * Math.min(1, dt * 3)), y = R + topAt(w, a[0], a[1], a[2]) + 0.02;
    this.press.quad(S.HEM | H.FLAT, a[0] * y, a[1] * y, a[2] * y, 1.62, 0.42, d[0], d[1], d[2], 0.37 + j * 0.21, lerp(C.foam[0], LANTERN[0], k), lerp(C.foam[1], LANTERN[1], k), lerp(C.foam[2], LANTERN[2], k), Q[o] * lerp(0.72, 1, k), k, lerp(0.5, 1.15, k));
  }
  private near1 = new Uint8Array(8);
  /** Could anybody get on from the shore as he lies? */
  private nigh(w: World, h: Whale) {
    let land = false; for (let i = 0; i < 120 && !land; i++) { const c = cellAt(go(h.at, i * 15 + (i / 24 | 0) * 7, (0.7 + (i / 24 | 0) * 0.65) / R / DEG)); land = !w.block[c] && w.wetAt(c) <= WADE && Math.abs(w.floorAt(c) - h.alt) < 1.1; } // (out at sea there is nothing to look for a way to)
    return land && w.walkers.some((q) => !q.vessel && q.state !== 'swim' && w.nears(q, h));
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
  // ---------------------------------------------------------------- signs
  // Everything here is measured in CSS pixels, so that it reads the same on a telephone with the whole world in it as on a monitor up close.
  /** the player has just been told about lamps: glint harder */ pointing = false;
  /** How much there is to be seen of everything that is not in the world itself but written over it: nothing behind the title, and nothing for somebody who has asked for just the picture. */ marks = 1;
  private plain = 0; private page: Element | null = null; /** s left in which the line about the child by the stove may yet be spoken: other words can stand before it */ private due = 0; private zoom = 0; private star = -1; private starT = 0; private bk: string | null = null; private bkT = 0; private bkAll = 0; private away = false;
  private taps: { k: Tap; at: V3; id?: string; t: number }[] = [];
  private notes = Array.from({ length: 4 }, (): Note => ({ kind: 0, a: 0, ask: 0, t: 0, out: 0, held: 0, turn: 0, flip: 1, way: 0, dir: 0, arm: 0, to: 0, far: 0, seek: 0, cold: 0, why: 0, next: 0, look: 0, on: [] }));
  /** What the sign over somebody asks of the sea: that it rise, that it fall, that it freeze; or that the moon come nearer. */
  asks(i: number): 'up' | 'down' | 'ice' | 'near' | null { const k = this.notes[i]?.why ?? 0; return k === M.ICE ? 'ice' : k === M.NEARER ? 'near' : k & M.DOWN ? 'down' : k & M.UP || k === M.STEP ? 'up' : null; }
  /** Make one thing shine hard for about three seconds: `fx.beckon = 'b'`. A lamp, a boat, a wheel, 'hearth', a walker. Setting the same id again while it shines does nothing. */
  get beckon() { return this.bk; }
  set beckon(id: string | null) { if (id === this.bk) return; this.bk = id; this.bkT = this.bkAll = 0; }
  /** The answer to a tap. 'go' and 'hit' come by themselves with every call; the hands need only ask for 'miss' and 'no'. */
  ripple(at: V3, kind: Tap = 'miss', id?: string) {
    const w = this.w; if (!w) return; if (this.taps.some((q) => q.k === kind && q.t < 0.2 && q.at[0] * at[0] + q.at[1] * at[1] + q.at[2] * at[2] > 0.999)) return; if (this.taps.length > 5) this.taps.shift();
    this.taps.push({ k: kind, at: [at[0], at[1], at[2]], id, t: 0 });
  }
  private wheel = new Float32Array(16); /** per wheel: how much of its mark shows, and how firmly */ private sent = new Float32Array(8); /** …whether somebody is on her way there */ private shift = new Float32Array(16); /** …and how far it has stepped aside, px */ private told: { id: string; t: number } | null = null; /** the wheel somebody has just been sent to */ private asked: { id: string; who: string; t: number } | null = null; private now = 0;
  /** The chapter's own solution, cut up at its lamps: which wheels have to stand open or shut before each of them can be lit. */
  private parts: { lamp: string; turn: { id: string; open: boolean }[] }[] = [];
  private cutUp(w: World) {
    this.parts = []; this.told = null; this.due = 0; this.wheel.fill(0); this.sent.fill(0); if (!w.def.sluices?.length) return; const open = new Map(w.def.sluices.map((s) => [s.id, !!s.open])); let turn: { id: string; open: boolean }[] = [];
    for (const s of w.def.solution) if ('call' in s && typeof s.call === 'string' && open.has(s.call)) { const o = !open.get(s.call); open.set(s.call, o); turn = [...turn.filter((q) => q.id !== s.call), { id: s.call, open: o }]; } else if ('until' in s && s.until.startsWith('lit:')) { this.parts.push({ lamp: s.until.slice(4), turn }); turn = []; }
    if (turn.length) this.parts.push({ lamp: '', turn }); // (for the end itself)
  }
  /** Does this wheel stand the wrong way for a lamp whose turn it is? That is any dark one as far as the one after the last that burns, and the one somebody has been sent to. */
  private wants(w: World, s: { id: string; open: boolean }) {
    const N = this.parts, lit = (id: string) => !!w.lamps.find((l) => l.id === id)?.lit; let last = -1; for (let i = 0; i < N.length; i++) if (lit(N[i].lamp)) last = i;
    for (const mine of [true, false]) for (let i = 0; i < N.length; i++) { const { lamp, turn } = N[i]; if (lit(lamp) || (mine ? !w.walkers.some((x) => x.goal && lamp && (x.goal.then ?? x.goal).target === lamp) : i > last + 1)) continue; const q = turn.find((x) => x.id === s.id); if (q) return q.open !== s.open; }
    return false;
  }
  /** Words about a wheel: it is the one being shown, or one that is wanted, or the nearest. */
  private speak(w: World, id?: string) {
    if (!w.sluices.length) return; const a = w.walkers[w.active]?.pos ?? w.sluices[0].at, d = (s: { at: V3 }) => s.at[0] * a[0] + s.at[1] * a[1] + s.at[2] * a[2], L = [...w.sluices].sort((p, q) => d(q) - d(p));
    const s = w.sluices.find((x) => x.id === id) ?? (this.told && this.told.t > this.now ? null : L.find((x) => this.wants(w, x)) ?? L[0]); if (s) this.told = { id: s.id, t: this.now + 25 };
  }
  /** CSS pixels to one unit of the world, at a point. */
  private ppu(x: number, y: number, z: number) { const c = this.cam; if (!c) return 40; const m = c.vp; return (c.proj[5] * this.cssH * 0.5) / Math.max(0.5, m[3] * x + m[7] * y + m[11] * z + m[15]); }
  /** Above zero on the side of the world that faces us. */
  private face(u: ArrayLike<number>) { const A = this.air; return u[0] * A.ex + u[1] * A.ey + u[2] * A.ez - A.horizon; }
  private cam: Camera | null = null;
  /** 0 when the globe itself is in front of a point: a tall island shows its lamp over the edge of the world long after its shore has gone, but half a ring there would be half a riddle. */
  private above(g: V3, c: Camera) { const e = c.eye, x = g[0] - e[0], y = g[1] - e[1], z = g[2] - e[2], q = -(e[0] * x + e[1] * y + e[2] * z) / (x * x + y * y + z * z); return q >= 1 ? 1 : smooth(R - 0.22, R + 0.04, Math.hypot(e[0] + x * q, e[1] + y * q, e[2] + z * q)); }
  /** What lies outside the picture is brought to its edge. True if it was. */
  private edge(g: V3, c: Camera) {
    const m = c.vp, w = m[3] * g[0] + m[7] * g[1] + m[11] * g[2] + m[15], x = (m[0] * g[0] + m[4] * g[1] + m[8] * g[2] + m[12]) / w, y = (m[1] * g[0] + m[5] * g[1] + m[9] * g[2] + m[13]) / w, X = 1 - 52 / this.cssW, Y = 1 - 52 / this.cssH;
    const dx = Math.max(-X, Math.min(X, x)) - x, dy = Math.max(-Y, Math.min(Y, y)) - y; if (!dx && !dy) return false; const a = (dx * w) / c.proj[0], b = (dy * w) / c.proj[5], r = c.right, t = c.top; for (let i = 0; i < 3; i++) g[i] += r[i] * a + t[i] * b; return Math.abs(dx) + Math.abs(dy) > 0.02;
  }
  /** Where the cold glass of an unlit lamp is. (Not `flame`: a lantern held close by would be mistaken for it.) */
  private glass(l: Lamp, out: V3) { const h = R + l.ground + (FLAME_Y[l.kind] ?? FLAME_Y.post); out[0] = l.at[0] * h; out[1] = l.at[1] * h; out[2] = l.at[2] * h; return out; }
  private sx = 0; private sy = 0; /** Where a point stands in the picture: CSS pixels from the middle, up and to the right. Left in sx, sy. */
  private flat2(g: ArrayLike<number>, c: Camera) { const m = c.vp, w = m[3] * g[0] + m[7] * g[1] + m[11] * g[2] + m[15]; this.sx = ((m[0] * g[0] + m[4] * g[1] + m[8] * g[2] + m[12]) / w) * this.cssW * 0.5; this.sy = ((m[1] * g[0] + m[5] * g[1] + m[9] * g[2] + m[13]) / w) * this.cssH * 0.5; }
  /** per lamp: x and y of its mark in the picture, pixels to the unit there, the mark's size and strength, and how deep the glass lies */ private spot = new Float32Array(32 * 6); /** … and how far the mark has stepped aside for the others */ private lean = new Float32Array(64); /** marks somebody's own sign must not cover: x, y, half-width */ private busy: number[] = [];
  /** per lamp, 0..1: where the moon is being taken now the sea will put it out, or it is all but up to the flame already. Drawn as a ring of foam that closes on it; the shell lets its lantern tremble by it. */ readonly peril = new Float32Array(32); private doom = new Float32Array(32); private doomT = 0;
  private dread(dt: number, w: World) {
    const n = Math.min(32, w.lamps.length); if ((this.doomT -= dt) <= 0) { this.doomT = 0.1; for (let i = 0; i < n; i++) this.doom[i] = w.complete ? 0 : this.fate(w, w.lamps[i]); }
    for (let i = 0; i < n; i++) { const l = w.lamps[i], p = this.peril[i], to = l.lit ? this.doom[i] : 0; this.peril[i] = l.lit ? p + (to - p) * Math.min(1, dt * (to > p ? 7 : 4)) : 0; }
  }
  /** Will the sea put it out? The height it is making for there under the moon where the hand is taking her, and the sun; and whether it can get to it, over every sill between: what lies behind a shut gate has nothing to fear. */
  private fate(w: World, l: Lamp): number {
    const W = w.water; if (!l.lit || l.h > 5 || W.open[l.cell] === 0) return 0; const over = W.bed[l.cell] + W.d[l.cell] - l.ground - l.h, m = w.moon, f = (n: number) => (n < 0.5 ? lerp(0.45, 1, n * 2) : lerp(1, 1.75, n * 2 - 1)), A = (w.pull * f(m.nearTarget)) / f(m.near), D = grid().dir, nb = grid().nb, T = m.target, s = w.sun, S = s?.dir ?? T, sea = w.sea - w['lowered'], wick = l.ground + l.h;
    const tide = (c: number) => { const a = D[c * 3] * T[0] + D[c * 3 + 1] * T[1] + D[c * 3 + 2] * T[2], b = D[c * 3] * S[0] + D[c * 3 + 1] * S[1] + D[c * 3 + 2] * S[2]; return sea + A * (1.5 * a * a - 0.5) + (s ? s.amp * (1.5 * b * b - 0.5) : 0); }, k = Math.max(smooth(-0.01, 0.04, tide(l.cell) - wick), smooth(-0.04, 0.03, over)); if (k < 0.02 || over > -0.04) return k;
    this.seenAt.fill(0); const Q = this.flood; let n = 0; Q[n++] = l.cell; this.seenAt[l.cell] = 1; for (let i = 0; i < n; i++) { const c = Q[i]; if (W.bed[c] < sea - 1.2 || n > 1500) return k; for (let j = 0; j < 4; j++) { const q = nb[c * 4 + j]; if (!this.seenAt[q] && (W.bed[q] < tide(q) - 0.02)) { this.seenAt[q] = 1; Q[n++] = q; } } } return 0;
  }
  private fordT = 0; private seenAt = new Uint8Array(CELLS); private flood = new Int32Array(CELLS);
  /** how much the fires glimmer that somebody could light her lantern at */ private kin = 0;
  /** Lamps that stand close together on a far hill would share one blot of rings: there each mark makes a little room for the next, and for whoever stands still beside it. */
  private part(n: number, dt: number, K: number, w: World, cam: Camera) {
    const Q = this.spot, L = this.lean, T = this.want; for (let i = 0; i < n * 2; i++) T[i] = 0;
    for (let it = 0; it < 5; it++) for (let i = 0; i < n; i++) if (Q[i * 6 + 4] > 0.1) for (let j = i + 1; j < n; j++) {
      if (Q[j * 6 + 4] <= 0.1) continue; let x = Q[j * 6] + T[j * 2] - Q[i * 6] - T[i * 2], y = Q[j * 6 + 1] + T[j * 2 + 1] - Q[i * 6 + 1] - T[i * 2 + 1]; const l = Math.hypot(x, y), need = (Q[i * 6 + 3] + Q[j * 6 + 3]) * 0.86; if (l >= need) continue; if (l < 0.5) { x = 1; y = 0; } else { x /= l; y /= l; } const k = (need - l) * 0.5; T[i * 2] -= x * k; T[i * 2 + 1] -= y * k; T[j * 2] += x * k; T[j * 2 + 1] += y * k; }
    for (const q of w.walkers) if ((q.state === 'wait' || q.state === 'idle') && this.face(q.pos) > -0.05) { const h = R + q.alt + 0.28, m = this.ppu(q.pos[0] * h, q.pos[1] * h, q.pos[2] * h); this.flat2(this.at3(q.pos[0] * h, q.pos[1] * h, q.pos[2] * h), cam); const X = this.sx, Y = this.sy;
      for (let i = 0; i < n; i++) if (Q[i * 6 + 4] > 0.1) { let x = Q[i * 6] + T[i * 2] - X, y = Q[i * 6 + 1] + T[i * 2 + 1] - Y; const l = Math.hypot(x, y), k = Q[i * 6 + 3] + 0.2 * m + 2 - l; if (k <= 0) continue; if (l < 0.5) { x = 0; y = 1; } else { x /= l; y /= l; } T[i * 2] += x * k; T[i * 2 + 1] += y * k; } }
    for (let i = 0; i < n; i++) { const l = Math.hypot(T[i * 2], T[i * 2 + 1]), q = Q[i * 6 + 4] < 0.02 ? 0 : Math.min(1, (15 * K) / (l || 1)), k = Math.min(1, dt * 6); L[i * 2] += (T[i * 2] * q - L[i * 2]) * k; L[i * 2 + 1] += (T[i * 2 + 1] * q - L[i * 2 + 1]) * k; }
  }
  private want = new Float32Array(64);
  /** Move a point to where the mark of that lamp has stepped. `m`: pixels to the unit there, if that is known. */
  private beside(g: V3, i: number, m: number, c: Camera) { const x = this.lean[i * 2], y = this.lean[i * 2 + 1]; if (Math.abs(x) + Math.abs(y) > 0.1) { const k = 1 / (m || this.ppu(g[0], g[1], g[2])); for (let j = 0; j < 3; j++) g[j] += (c.right[j] * x + c.top[j] * y) * k; } return g; }
  /** CSS pixels from a lamp's mark to the nearest other. */
  private crowd(i: number, n: number) { const Q = this.spot, L = this.lean; let b = 1e9; for (let j = 0; j < n; j++) if (j !== i && Q[j * 6 + 4] > 0.1) b = Math.min(b, Math.hypot(Q[j * 6] + L[j * 2] - Q[i * 6] - L[i * 2], Q[j * 6 + 1] + L[j * 2 + 1] - Q[i * 6 + 1] - L[i * 2 + 1])); return b; }
  /** What a sign over somebody has to keep clear of: x, y and reach in the picture, and how much it matters. Everybody themselves come first, three to each, from the feet up; the signs themselves last, as they are put up, with a 4 (the shell reads them there, to keep its words off them). */ private bars: number[] = [];
  private bar(u: ArrayLike<number>, h: number, reach: number, least: number, k: number, cam: Camera) { const g = this.at3(u[0] * h, u[1] * h, u[2] * h), m = this.ppu(g[0], g[1], g[2]); this.flat2(g, cam); this.bars.push(this.sx, this.sy, Math.max(reach * m, least), k); }
  private stage(w: World, cam: Camera, K: number) {
    const B = this.bars, M = this.busy; B.length = 0;
    for (const q of w.walkers) { const G = this.r.actors.grown(q), H = (q.age === 'child' ? 0.50 : 0.62) * G; for (const j of [0.22, 0.55, 0.88]) this.bar(q.pos, R + q.alt + H * j, 0.17 * G, 4, 4, cam); }
    for (let i = 0; i < M.length; i += 3) B.push(M[i], M[i + 1], M[i + 2], 3); // the marks of lamps and wheels
    for (const q of w.walkers) if (q.goal && this.face(q.goal.at) > -0.05) this.bar(q.goal.at, R + w.footing(q.goal.at), 0.30, 11 * K, 2, cam);
    for (const x of w.rafts) if (this.face(x.at) > 0) this.bar(x.at, R + x.alt, 0.175 * (x.r + 0.4 * x.long), 6, 1.4, cam); for (const x of w.boats) if (this.face(x.at) > 0) this.bar(x.at, R + x.alt + 0.1, 0.5, 6, 1, cam);
    const m = this.r.disc(w, cam); if (m.w > 0) B.push(m.x * this.cssW * 0.5, m.y * this.cssH * 0.5, m.r * this.cssH * 0.5, 1.6);
  }
  /** Where it shall stand: near her, off her and off everything that has to be seen beside her, over her head if that will do, and rather on the side away from the moon. `o`: her first bar; s: its half-width; (zx, zy): which way is up for her in the picture. */
  private place(n: Note, o: number, s: number, gap: number, zx: number, zy: number, P: number[], pi: number, cam: Camera) {
    const B = this.bars, x = B[o + 4], y = B[o + 5], X = this.cssW / 2 - s - 6, Y = this.cssH / 2 - s, D = grid().dir, W = this.w!.water, L = B.length, moon = this.r.disc(this.w!, cam), mx = moon.x * this.cssW * 0.5 - x, my = moon.y * this.cssH * 0.5 - y, md = Math.hypot(mx, my) || 1, by = moon.w > 0 ? 0.5 * (1 - smooth(2, 7, (md - moon.r * this.cssH * 0.5) / s)) * (moon.front ? 1 : 0.5) : 0; let best = 1e9;
    for (let k = pi, i = 0; k < P.length && i < 14; k += 5, i++) { const c = P[k], h = R + Math.max(W.surf[c], W.bed[c]); this.flat2(this.at3(D[c * 3] * h, D[c * 3 + 1] * h, D[c * 3 + 2] * h), cam); B.push(this.sx, this.sy, 3, 0.3); } // (the road she would take)
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.28319, dx = Math.cos(a), dy = Math.sin(a), r0 = this.arm(o, dx, dy, s + gap), shy = 0.8 * (1 - dx * zx - dy * zy) + 0.35 * (1 - dy) + by * Math.max(0, (dx * mx + dy * my) / md) + (n.arm ? 0.3 * (1 - Math.cos(a - n.to)) : 0);
      for (let e = 0; e < 4; e++) { const r = r0 + e * 0.6 * s, px = x + dx * r, py = y + dy * r; let c = shy + e * 0.28 + 3 * (Math.max(0, Math.abs(px) - X) + Math.max(0, py - Y + 46, -py - Y + 24)) / s; if (c >= best) break;
        for (let q = 0; q < B.length && c < best; q += 4) { if (q >= o && q < o + 12) continue; const over = s + B[q + 2] + 3 - Math.hypot(px - B[q], py - B[q + 1]); if (over > 0) c += B[q + 3] * Math.min(1, over / (2 * Math.min(s, B[q + 2]))); }
        if (c < best) { best = c; n.to = a; n.far = e * 0.6 * s; } } }
    B.length = L;
  }
  /** How far from the middle of her, that way, a thing of half-width r begins to be clear of her. */
  private arm(o: number, dx: number, dy: number, r: number) { const B = this.bars; let a = 0; for (let i = o; i < o + 12; i += 4) { const x = B[i] - B[o + 4], y = B[i + 1] - B[o + 5], t = x * dx + y * dy, c = t * t - x * x - y * y + (r + B[i + 2]) ** 2; if (c > 0) a = Math.max(a, t + Math.sqrt(c)); } return a; }
  /** Every mark that is on the picture now, for the finger that comes down on it: whose it is, where it is drawn (CSS px, from the window's corner) and how large. `off`: what it stands for cannot be seen itself, and it is drawn where the world, or the window, ends. */ readonly shown: { id: string; x: number; y: number; r: number; off: boolean }[] = [];
  private show(id: string, r: number, off = false) { this.shown.push({ id, x: this.cssW / 2 + this.sx, y: this.cssH / 2 - this.sy, r, off }); }
  /** Can the glass of this lamp be seen in the picture, over the edge of the world and inside the window? */
  sees(l: Lamp, c: Camera | null = this.cam, edge = 14) { if (!c) return false; const g = this.glass(l, this.gq); if (this.above(g, c) < 0.5) return false; this.flat2(g, c); return c.see(g)[2] > 0.3 && Math.abs(this.sx) < this.cssW / 2 - edge && Math.abs(this.sy) < this.cssH / 2 - edge; }
  private gq: V3 = [0, 0, 0];
  /** About half the width of a thing that can be chosen, in the world's own measure. */
  private girth(id: string, w: World) { return w.whales.some((x) => x.id === id) ? 0.9 : w.boats.some((x) => x.id === id) ? 0.55 : 0.2; }
  private gp: V3 = [0, 0, 0];
  private signs(dt: number, t: number, w: World, cam: Camera) {
    const P = this.press, C = this.r.col, W = w.water, g = this.gp, K = this.touch ? 1.35 : 1, n = Math.min(32, w.lamps.length); this.cam = cam; this.shown.length = 0; this.zoom = cam.zoom; this.cssW = this.r.post.w / this.r.px; this.cssH = this.r.post.h / this.r.px;
    // Behind the title there is nothing to be found yet: the camera stands back from it, as it does at no other time. (Not its shift: that also carries the player's own, who zooms in on a corner of the picture and must find the marks there.)
    if (!this.page && typeof document !== 'undefined') this.page = document.querySelector('.pg'); this.plain += ((this.page?.classList.contains('bare') ? 1 : 0) - this.plain) * Math.min(1, dt * 7); this.marks = (1 - smooth(0.02, 0.08, Math.abs(cam.back - 1))) * (1 - smooth(0.02, 0.98, this.plain)); if (this.marks <= 0.01) { this.bars.length = 0; return; }
    if (this.due > 0 && Math.floor(this.due * 4) !== Math.floor((this.due -= dt) * 4) && STOVE.test(this.page?.querySelector('.voice .ln:last-child')?.textContent ?? '')) { this.due = 0; this.beckon = COT; }
    const wanted = (id: string) => w.walkers.some((x) => x.goal && (x.goal.target === id || x.goal.then?.target === id));
    const ice = this.air.id === 'ice', pale = ice || this.air.id === 'noon' || this.air.id === 'dawn', dark = (l: Lamp) => !l.lit && !w.complete && !w.saved(l);
    const life = this.pointing ? 1.5 : 1.9, rest = this.pointing ? 1.6 : 2.7, glint = () => smooth(0, 0.2, this.starT) * (1 - smooth(life * 0.62, life, this.starT));
    // An unlit lamp: a small cold flame in the glass and a ring round it, no smaller however far away. Once the lamp itself is big in the picture the ring draws in until it is inside the glass, and pales. Nothing else in the game may look like this. While its own star is out the ring stands back: rays in a ring are a wheel.
    const Q = this.spot, B = this.busy; B.length = 0;
    for (let i = 0; i < n; i++) {
      const l = w.lamps[i], o = i * 6, on = dark(l) ? 1 : 0; this.lit1[i] += (on - this.lit1[i]) * Math.min(1, dt * (on ? 2.5 : 9) + (this.lit1[i] === 0 && on && w.t < 1 ? 1 : 0)); this.chose[i] += ((wanted(l.id) ? 1 : 0) - this.chose[i]) * Math.min(1, dt * 8);
      this.glass(l, g); const a = (Q[o + 4] = this.lit1[i] * this.marks * this.above(g, cam)); if (a < 0.02) continue; const m = this.ppu(g[0], g[1], g[2]), c = l.cell, top = W.open[c] === 0 ? w.deck[c] : W.d[c] > 0.03 ? W.surf[c] : -9; Q[o + 5] = top + R - Math.hypot(g[0], g[1], g[2]);
      this.flat2(g, cam); Q[o] = this.sx; Q[o + 1] = this.sy; Q[o + 2] = m; Q[o + 3] = 13 * K * (ice ? 1.12 : 1) * (1 + 0.22 * this.chose[i]) * lerp(1, 0.64, Q[o + 5] > 0 ? 0 : smooth(48, 135, m));
    }
    this.part(n, dt, K, w, cam);
    for (let i = 0; i < n; i++) {
      const l = w.lamps[i], o = i * 6, a = Q[o + 4]; if (a < 0.02) continue; const m = Q[o + 2], z = Q[o + 3], under = Q[o + 5], f = this.face(l.at), star = this.bk === l.id && this.bkT < 3.3 ? 1 : this.star === i ? glint() : 0; this.beside(this.glass(l, g), i, m, cam); if (a > 0.3) { B.push((this.sx = Q[o] + this.lean[i * 2]), (this.sy = Q[o + 1] + this.lean[i * 2 + 1]), z); this.show(l.id, z); }
      P.sign(M.LAMP, g[0], g[1], g[2], z, COLD, a * (1 - 0.9 * star) * (under > 0 ? lerp(0.95, 0.6, sat(under / 1.4)) : lerp(1, lerp(0.55, 0.85, this.chose[i]), smooth(40, 135, m))), C.ink, (under > 0 ? 1 : 0.7) * smooth(-0.13, -0.01, f), this.chose[i] + (pale ? 2 : 0), i * 0.37 + 0.11, under > 0 && W.open[l.cell] !== 0 ? Math.min(1.5, 0.5 + under) * K : 0);
    }
    // ... and in its turn each of them catches the moon, the near side of the world first.
    this.starT += dt; if (this.starT > rest || this.star < 0) { this.starT = 0; let j = -1; for (let q = 1; q <= n && j < 0; q++) { const i = (this.star + q + n) % n, l = w.lamps[i]; if (dark(l) && this.air.shown(l.at[0], l.at[1], l.at[2], l.ground + 0.5)) j = i; } this.star = j < 0 ? -1 : j; }
    if (this.star >= 0 && this.star < n && this.starT < life && dark(w.lamps[this.star])) {
      const l = w.lamps[this.star], q = this.starT, e = glint(); this.glass(l, g); const m = this.ppu(g[0], g[1], g[2]), f = this.face(l.at), near = this.crowd(this.star, n), under = (W.d[l.cell] > 0.03 ? W.surf[l.cell] : -9) + R - Math.hypot(g[0], g[1], g[2]);
      this.beside(g, this.star, m, cam); P.sign(M.STAR, g[0], g[1], g[2], Math.max(Math.min(24 * K, Math.max(15 * K, 0.92 * near)) /* (and no wider than its neighbours leave it room for) */, 0.27 * m) * (this.pointing ? 1.45 : 1) * (this.calm ? 1 : 0.6 + 0.4 * e), C.foam, e * this.marks * (under > 0 ? 0.7 : 1), C.ink, (under > 0 ? 1 : 0.5) * smooth(-0.13, -0.01, f), pale ? 1 : 0, 0.12 + (this.calm ? 0 : 0.22 * q), under > 0 ? 1.2 * K : 0);
    }
    for (let i = 0; i < n; i++) { // a lamp the sea is on its way to: foam closes on it, and the flame ducks. Where the lamp itself is large enough to be seen, and not under yet, the flame is left to it
      const l = w.lamps[i], q = this.peril[i]; if (q < 0.03) continue; this.glass(l, g); const off = this.above(g, cam) < 0.5; if (off) this.rim(l.at, g, 0.2); const far = this.edge(g, cam) || off /* (behind the world, or out of the picture: then it is seen at the edge of that) */, a = smooth(0, 0.35, q) * this.marks, m = this.ppu(g[0], g[1], g[2]), z = far ? 19 * K : Math.max(19 * K, 0.36 * m); P.sign(M.DROWN, g[0], g[1], g[2], z, LANTERN, a, C.ink, 0.8, Math.floor(9.99 * (far || W.bed[l.cell] + W.d[l.cell] > l.ground + 0.8 * l.h ? 1 : 1 - smooth(55, 120, m))) + 0.99 * q, this.calm ? 0.45 : i * 0.29 + 0.11); this.flat2(g, cam); B.push(this.sx, this.sy, z * 0.8); if (a > 0.3) this.show(l.id, z, far);
    }
    { // Her lantern is out: every fire she could light it at glimmers; and once she is on her way to one, that one alone
      let on = 0, to = ''; for (let i = 0; i < w.walkers.length && i < 4; i++) if (this.notes[i].cold) { on = 1; to = w.walkers[i].goal?.then ? w.walkers[i].goal!.target ?? '' : ''; if (i === w.active) break; } this.kin += ((w.complete ? 0 : on) - this.kin) * Math.min(1, dt * 3);
      if (this.kin > 0.02) for (let i = -1; i < n; i++) { const l = i < 0 ? null : w.lamps[i]; if (l ? !l.lit || this.peril[i] > 0.3 : !w.hearth) continue; if (to && to !== (l ? l.id : 'hearth')) continue; const f = this.flame(l ?? { at: w.hearth!, ground: w.terrain.height(w.hearth!), kind: 'hearth' }), e = this.calm ? 0.8 : 0.5 + 0.5 * Math.sin(t * 3.4 + i * 1.9), a = this.kin * this.marks * this.above(f, cam), m = this.ppu(f[0], f[1], f[2]);
        if (a > 0.02) P.sign(M.STAR, f[0], f[1], f[2], Math.max(17 * K, 0.24 * m) * (0.7 + 0.3 * e), LANTERN, a * (0.45 + 0.55 * e), C.ink, 0.6 * smooth(-0.13, -0.01, this.face(l ? l.at : w.hearth!)), 1, 0.12 + (this.calm ? 0 : 0.10 * Math.sin(t * 1.3 + i))); }
    }
    const first = w.sluices.length ? w.walkers.map((q) => w.first(q)).find((x) => x) : null, lamps = w.sluices.length ? this.shown.filter((q) => !q.off) : []; for (let i = 0; i < w.sluices.length && i < 8; i++) { // a wheel somebody will have to turn: a small wheel of paper on it, or just over it once the thing itself can be seen. It gives a quarter turn now and then
      const s = w.sluices[i], go = w.walkers.some((x) => (x.goal && (x.goal.target ?? '') === s.id) || x.goal?.then?.target === s.id || x.doing === s.id), told = this.told?.id === s.id && t < this.told.t, on = !w.complete && (go || told || this.bk === s.id || first === s.id || this.wants(w, s)) ? 1 : 0;
      this.wheel[i * 2] += (on - this.wheel[i * 2]) * Math.min(1, dt * (on ? 3 : 6)); this.wheel[i * 2 + 1] += ((go || told || first === s.id ? 1 : 0) - this.wheel[i * 2 + 1]) * Math.min(1, dt * 8);
      const h = R + w.terrain.spot(s.at) + WHEEL.y, f = this.face(s.at); g[0] = s.at[0] * h; g[1] = s.at[1] * h; g[2] = s.at[2] * h; const a = this.wheel[i * 2] * this.marks * this.above(g, cam); if (a < 0.02) continue; const m = this.ppu(g[0], g[1], g[2]), c = this.wheel[i * 2 + 1], z = 9.5 * K * (1 + 0.2 * c), held = (this.sent[i] += ((go ? 1 : 0) - this.sent[i]) * Math.min(1, dt * 6)), up = (smooth(34, 80, m) * (z + 5 + 0.13 * m)) / m, T = cam.top, q = (t * 0.17 + i * 0.4) % 1; this.flat2(g, cam); let X = this.sx, Y = this.sy + up * m; for (const l of lamps) { const dx = X - l.x + this.cssW / 2, dy = Y - this.cssH / 2 + l.y + 3, d = Math.hypot(dx, dy) || 1, over = z * (1 + 0.55 * held) + l.r + 2 - d; if (over > 0) { X += (dx / d) * over; Y += (dy / d) * over; } } /* (beside the mark of a lamp and not upon it) */ const S = this.shift, k0 = this.wheel[i * 2] < 0.1 ? 1 : Math.min(1, dt * 9); S[i * 2] += (X - this.sx - S[i * 2]) * k0; S[i * 2 + 1] += (Y - this.sy - up * m - S[i * 2 + 1]) * k0; X = this.sx + S[i * 2]; Y = this.sy + up * m + S[i * 2 + 1]; const E = cam.right, ex = (X - this.sx) / m, ey = (Y - this.sy) / m; this.sx = X; this.sy = Y; if (a > 0.3) { B.push(X, Y, z); this.show(s.id, z); }
      P.sign(M.WHEEL, g[0] + E[0] * ex + T[0] * ey, g[1] + E[1] * ex + T[1] * ey, g[2] + E[2] * ex + T[2] * ey, z, PAPER, a * lerp(0.86, 1, c), C.ink, 0.6 * smooth(-0.13, -0.01, f), c, 0.38 + (this.calm ? 0 : 1.5708 * smooth(0.8, 1, q)));
      if (held > 0.02) P.sign(M.RING, g[0] + E[0] * ex + T[0] * ey, g[1] + E[1] * ex + T[1] * ey, g[2] + E[2] * ex + T[2] * ey, z * lerp(2.1, 1.62, held), C.foam, a * held, C.ink, 0.6 * smooth(-0.13, -0.01, f), 0.5, 0.7); /* (somebody has been sent there, and goes as soon as she can: her order stands round it, whatever keeps her) */
    }
    asked: if (this.bk) { // somebody asked: this one
      const l = w.lamps.find((x) => x.id === this.bk), at = l ? l.at : this.bk === COT ? this.r.actors.cot : w.entityAt(this.bk); this.bkT += dt; this.bkAll += dt; if (this.bkT > 2.1 && at && this.bkAll < 7 && this.away) this.bkT -= 1.05; /* the picture is still turning toward it */ const q = this.bkT; if (!at || q > 3.3) this.bk = null; else {
        if (l) this.beside(this.glass(l, g), w.lamps.indexOf(l), 0, cam); else { const h = R + Math.max(w.footing(at), topAt(w, at[0], at[1], at[2])) + (this.bk === COT ? 0.1 : 0.35); g[0] = at[0] * h; g[1] = at[1] * h; g[2] = at[2] * h; }
        this.away = l ? !this.sees(l) : this.face(at) < -0.02; if (this.away && l) { this.bkT = this.bkAll < 7 ? 0 : 9; break asked; } /* (a lamp that is out of sight has a sign of its own, with an arrow, among the marks at the edge: a star in the empty sky says nothing. It shines when it comes into the picture) */ if (this.away) this.rim(at, g); if (!l && this.edge(g, cam)) this.away = true; if (this.away && this.bk !== COT) { this.flat2(g, cam); this.show(this.bk!, 26 * K, true); } const e = smooth(0, 0.15, q) * (1 - smooth(2.7, 3.3, q)), u = this.calm ? 0.62 : (q / 1.05) % 1, m = this.ppu(g[0], g[1], g[2]), id = this.bk, who = id === COT || w.walkers.some((x) => x.id === id);
        if (who) for (let j = 0; j < 2; j++) { // somebody: nothing to be tapped and nothing to be hidden, so lamplight opens round her, wide enough to see her in
          const k = this.calm ? 1 - j : (q / 1.6 + j * 0.5) % 1, z = Math.max(27 * K, 0.62 * m); P.sign(M.HERE, g[0], g[1], g[2], z * 1.1, LANTERN, 0.95 * e * smooth(0, 0.25, k) * (1 - smooth(0.62, 1, this.calm ? 0.6 * k : k)), C.ink, 0.5, 1 - (1 - k) * (1 - k), 0.3 + j * 0.37); }
        else { // a thing: brush strokes close on it. A lamp has its star as well
          const z = l ? Math.min(Math.max(34 * K, 0.42 * m), 54 * K) : Math.min(Math.max(26 * K, this.girth(id, w) * m), 60 * K), b = this.calm ? 0.5 : 0.5 + 0.5 * Math.cos(q * 6.283 / 1.05); if (l) P.sign(M.STAR, g[0], g[1], g[2], z * (0.72 + 0.42 * b), C.foam, e, C.ink, 0.85, pale ? 1 : 0, 0.12 + (this.calm ? 0 : 0.3 * q));
          const c = l ? Math.min(z, 34 * K) : z; if (q < 3.1) P.sign(M.CLASP, g[0], g[1], g[2], c * lerp(1.3, 0.62, 1 - (1 - u) * (1 - u)), l ? COLD : C.foam, (this.calm ? e : smooth(0, 0.2, u) * (1 - smooth(0.78, 1, u))) * 0.95, C.ink, 0.85, 1, 0.3); }
      }
    }
    if (this.asked) { // Sent to a wheel, and standing still: she cannot get to it yet, or no further. The wheel says so itself, since that is where the player is looking.
      const A = this.asked, q = w.walkers.find((x) => x.id === A.who); A.t += dt; if (!q || q.goal?.target !== A.id || q.state === 'crank') this.asked = null; else if (q.state === 'wait' && q.t > 0.5 && A.t > 1) { this.asked = null; const s = w.sluices.find((x) => x.id === A.id); if (s) this.ripple(s.at, 'no', s.id); } }
    for (let i = 0; i < this.taps.length; i++) { // the ring that closes on what was chosen; the one that shakes its head
      const q = this.taps[i]; q.t += dt; if (q.t > 1.3) { this.taps.splice(i--, 1); continue; } const at = (q.id && w.entityAt(q.id)) || q.at, l = q.id ? w.lamps.find((x) => x.id === q.id) : undefined;
      if (l) this.glass(l, g); else { const h = R + Math.max(w.footing(at), topAt(w, at[0], at[1], at[2])) + (q.k === 'hit' ? 0.25 : 0.05); g[0] = at[0] * h; g[1] = at[1] * h; g[2] = at[2] * h; }
      const m = this.ppu(g[0], g[1], g[2]), wide = q.id ? this.girth(q.id, w) : 0.2;
      if (q.k === 'hit') { const e = 1 - Math.pow(1 - sat(q.t / 0.42), 3), z = Math.max(17 * K, wide * m); P.sign(M.RING, g[0], g[1], g[2], z * lerp(1.7, 1, e), l && !l.lit ? COLD : C.foam, smooth(0, 0.08, q.t) * (1 - smooth(0.75, 1.3, q.t)), C.ink, 0.6, 1, 0.7); }
      else if (q.k === 'go') for (let j = 0; j < 2; j++) { const u = sat((q.t - j * 0.16) / 0.85), e = 1 - (1 - u) * (1 - u); if (u > 0) P.sign(M.RING, g[0], g[1], g[2], lerp(5, 25 - j * 9, e) * K, C.foam, (1 - smooth(0.35, 1, u)) * 0.95, C.ink, 0.5, 1 - u, 0.2 + j * 0.4); }
      else if (q.k === 'miss') { const u = sat(q.t / 0.65), e = 1 - (1 - u) * (1 - u); P.sign(M.RING, g[0], g[1], g[2], lerp(4, 15, e) * K, C.foam, (1 - smooth(0.4, 1, u)) * 0.95, C.ink, 0.5, 0.55, 0.6); }
      else { const s = this.calm ? 0 : (Math.sin(q.t * 27) * 6 * K * Math.exp(-q.t * 4.5)) / m, c = cam.right; P.sign(M.RING, g[0] + c[0] * s, g[1] + c[1] * s, g[2] + c[2] * s, 16 * K, C.foam, 0.85 * smooth(0, 0.06, q.t) * (1 - smooth(0.45, 0.85, q.t)), C.ink, 0.6, 0, 0.4); }
    }
    { const F = this.r.planet.ford; this.fordT -= dt; F[3] += ((this.fordT > 0 ? 1 : 0) - F[3]) * Math.min(1, dt * 4); if (F[3] < 0.01) F[3] = 0; }
    if (w.walkers.length) this.stage(w, cam, K); for (let k = 0; k < w.walkers.length && k < 4; k++) { const i = (w.active + k) % w.walkers.length; if (i < 4) this.note(dt, t, w, i, this.notes[i], K, cam); } // (whoever is chosen speaks first; somebody else who would only say the same is silent)
  }
  /** What she would say if she could: no fire, no road, no shade. With no fire and no road she says first the one, then the other, and the token turns over between them. */
  private note(dt: number, t: number, w: World, me: number, n: Note, K: number, cam: Camera) {
    const q = w.walkers[me], chief = this.notes[w.active], g = q.goal, C = this.r.col, P = q.path, p = q.pos, near = (u: ArrayLike<number>) => u[0] * p[0] + u[1] * p[1] + u[2] * p[2]; n.out = Math.max(0, n.out - dt); let lack = 0, stop = 0, first = -1;
    // Her lantern matters when it has just gone out, when she has been sent to light something, and when she stands idle beside a lamp she has nothing to light with; and to somebody who is alone, as long as there is a lamp to light: she stood there wet and dark, and nobody could tell what she was waiting for.
    if (!q.flame && q.state !== 'swim' && (n.out > 0 || (w.walkers.length < 2 && w.lamps.some((l) => !l.lit)) || (g ? g.then || (g.target && w.lamps.some((l) => l.id === g.target && !l.lit)) : q.state === 'idle' && w.lamps.some((l) => !l.lit && near(l.at) > 0.994)))) lack = M.LANTERN; n.cold = lack ? 1 : 0;
    const still = q.state === 'wait' || !!w.lacks(q); // (or she sits in a boat that lies dry, or on his back too far from the shore)
    if (still) { // what is in the way, a few steps on?
      n.held += dt; const D = grid().dir; for (let k = q.pi; k < P.length && first < 0; k++) { const c = P[k]; if (w.wetAt(c) > WADE * 0.85) first = k; else if (w.sun?.scorch && w.sunlit(this.at3(D[c * 3], D[c * 3 + 1], D[c * 3 + 2]))) { first = k; } }
      if (n.held > 0.7) { if ((n.look -= dt) <= 0) { n.look = 0.4; const k = w.first(q) ? M.TURN : this.why(w, q, first); n.on.length = 0; if (k !== M.TURN) for (const c of this.wets) n.on.push(c); if (k === n.next || !n.why) n.why = k; n.next = k; /* (looked at twice: one swell is no reason to change her mind, nor a road that is just being thought over a reason to fall silent) */ } stop = n.why; }
    } else n.why = n.next = n.look = 0;
    if (!still && n.held > 0) n.held = Math.max(0, Math.min(n.held, 1.2) - dt * 2); // a moment's hesitation is not a change of mind
    if (lack && stop) { n.turn += dt; if (n.turn % 5 < 3.1) lack = 0; } else n.turn = 0; // what stops her comes first: it is there that something can be done
    let kind = lack || stop; if (!still && n.held > 0 && !kind && n.kind !== M.LANTERN) kind = n.kind;
    if (kind && kind !== n.kind) { if (!n.kind || n.a < 0.05) { n.kind = kind; n.t = n.way = 0; n.flip = 1; } else if (this.calm || (n.flip -= dt * 7) <= 0) { n.kind = kind; n.flip = Math.max(0, n.flip); } } else n.flip = Math.min(1, n.flip + dt * 7);
    const want = kind && this.marks > 0.5 && !w.complete && (me === w.active || chief.kind !== kind) ? 1 : 0; n.a += (want - n.a) * Math.min(1, dt * (want ? 12 : 9)); if (!want && n.a < 0.02) { n.a = n.kind = n.way = n.arm = 0; return; } n.t += dt;
    if (n.ask > 0) { n.ask -= dt; if ((still || lack) && kind && n.a > 0.5) { n.t = n.ask = 0; } } // asked again, she says it again
    const f = this.face(p); if (f < -0.12) { n.arm = 0; return; } const G = this.r.actors.grown(q), h = R + q.alt + (q.age === 'child' ? 0.50 : 0.62) * 0.55 * G, x = p[0] * h, y = p[1] * h, z = p[2] * h, m = this.ppu(x, y, z), T = cam.top, X = cam.right, B = this.bars, o = me * 12, big = 16 * K, gap = 7 * K, zx = p[0] * X[0] + p[1] * X[1] + p[2] * X[2], zy = p[0] * T[0] + p[1] * T[1] + p[2] * T[2];
    if ((n.seek -= dt) <= 0 || !n.arm) { n.seek = 0.2; const fresh = !n.arm; this.place(n, o, big, gap, zx, zy, first >= 0 ? P : n.on, Math.max(0, first), cam); if (fresh) { n.dir = n.to; n.arm = 1e-3; } }
    { let d = (n.to - n.dir) % 6.28319; if (d > 3.14159) d -= 6.28319; else if (d < -3.14159) d += 6.28319; const k = Math.min(1, dt * 5); n.dir += d * k; n.arm = n.arm < 0.01 ? n.far + 0.01 : n.arm + (n.far + 0.01 - n.arm) * k; } // (it goes round her, not across)
    const pop = this.calm ? 1 : 1 + 0.35 * Math.exp(-n.t * 5) * Math.cos(n.t * 14), s = big * lerp(1.18, 1, smooth(1.6, 2.6, n.t)) * pop * (0.6 + 0.4 * n.a), dx = Math.cos(n.dir), dy = Math.sin(n.dir), a = this.arm(o, dx, dy, big + gap) + n.arm + s - big + (this.calm ? 0 : 1.2 * Math.sin(t * 2.1)), i = (dx * a) / m, j = (dy * a) / m, stem = Math.max(0, Math.round(a - 0.9 * s - this.arm(o, dx, dy, 1.5)));
    this.press.sign(n.kind & 31, x + X[0] * i + T[0] * j, y + X[1] * i + T[1] * j, z + X[2] * i + T[2] * j, s, PAPER, n.a, C.ink, 0.6 * smooth(-0.12, 0, f), Math.sin(n.flip * 1.5708), 0.3 + (n.kind === M.LANTERN ? Math.round(1000 * (this.calm ? 0.55 : Math.min(0.9, 0.04 + 0.24 * n.t))) : n.kind >> 5), -(10 * stem + ((Math.atan2(-dy, -dx) + 6.28319) % 6.28319))); B.push(B[o + 4] + dx * a, B[o + 5] + dy * a, s, 4);
    if (me === w.active && stop === M.WAVES + M.DOWN && (first >= 0 || n.on.length)) { // the middle of the water on her road: that is where the low road round the world has to come to lie
      const L = first >= 0 ? P : n.on, D = grid().dir, b = Math.max(0, first); let e = b; while (e < L.length - 1 && w.wetAt(L[e + 1]) > WADE * 0.85) e++; const c = L[(b + e) >> 1] * 3, F = this.r.planet.ford; if (F[3] < 0.05) for (let i = 0; i < 3; i++) F[i] = D[c + i]; else { let l = 0; for (let i = 0; i < 3; i++) { F[i] += (D[c + i] - F[i]) * Math.min(1, dt * 5); l += F[i] * F[i]; } l = 1 / Math.sqrt(l); for (let i = 0; i < 3; i++) F[i] *= l; } this.fordT = 0.3; }
    const on = first >= 0 ? P : n.on; if (((stop & 31) === M.WAVES || stop === M.ICE || stop === M.SUN) && on.length) { n.way += dt; this.road(t, w, on, Math.max(0, first), stop, n.a * smooth(0, 0.3, n.way), this.calm ? 9 : n.way, m); } else n.way = 0;
  }
  /** the water she stands at the end of her road for, as `why` came upon it */ private wets: number[] = [];
  /** What it is that keeps her, and which way it would have to move. Her road is walked ahead of her from step to step, and on toward the place itself if the road ends short of it: the first step she cannot take has the answer. */
  private why(w: World, q: Walker, first: number): number {
    const on = this.wets; on.length = 0; const sea = w.lacks(q); if (sea) return sea === 'fall' ? M.WAVES + M.DOWN : M.BOAT + (sea === 'lift' ? M.UP : 0);
    const P = q.path, p = q.pos, D = grid().dir, W = w.water, here = cellAt(p); if (this.bud(w, p, P, first)) return M.BLOSSOM; if (first >= 0 && w.wetAt(P[first]) <= WADE * 0.85) return M.SUN;
    const raft = (c: number) => w.rafts.some((r) => r.cells.includes(c)), frost = (c: number) => W.open[c] === 0; let a = here, seen = false, stop = 0;
    /** Too high for her. Where the sea freezes it is ice that has to take her up there: while there is open water about her, it has yet to freeze; else it froze too low. */ const high = () => !w.def.ice ? M.STEP : this.thawed(w, p) ? M.ICE : M.WAVES + M.UP;
    /** 0: she can. */ const step = (b: number, beyond: boolean): number => {
      if (b === a) return 0; const c = Math.min(1, D[a * 3] * D[b * 3] + D[a * 3 + 1] * D[b * 3 + 1] + D[a * 3 + 2] * D[b * 3 + 2]), run = Math.max(0.2, Math.acos(c) * R), rise = w.floorAt(b) - w.floorAt(a), up = rise > 1.35 * run + 0.05, down = -rise > 1.35 * run * (w.dyn[a] | w.dyn[b] ? 1.25 : 1) + 0.05, on = raft(b), off = raft(a); if (w.block[b]) return beyond && up ? high() : 0; /* (a cliff; what merely stands about is no answer) */ if (on || off) seen = true;
      if ((up || down) && on !== off) { const lift = up === off; /* the pontoon would have to come up */ return !lift ? M.RAFT + M.DOWN : this.closer(w, p) ? M.NEARER : M.RAFT + M.UP; }
      if (w.wetAt(b) > WADE * 0.85) { if (w.def.ice) return M.ICE; if (!beyond) return M.WAVES + M.DOWN; const v = w.boats.filter((x) => !x.rider); return v.length ? M.BOAT + (v.some((x) => x.afloat) ? 0 : M.UP) : w.whales.length ? M.BOAT : M.WAVES + M.DOWN; }
      if (!up && !down) return 0; const A = frost(a), B = frost(b); return A !== B ? M.WAVES + (up === A ? M.UP : M.DOWN) /* ice that froze too low, or too high */ : up ? high() : w.def.ice ? M.WAVES + M.UP /* an empty dock below her: the sea has to come in there before it can freeze */ : M.STEP + M.DOWN;
    };
    for (let k = q.pi; k < P.length; k++) { const s = step(P[k], false); if (s) return s; a = P[k]; }
    if (!q.reach && q.goal) { const e = this.at3(D[a * 3], D[a * 3 + 1], D[a * 3 + 2]), x = e[0], y = e[1], z = e[2], g = q.goal.at, l = Math.hypot(g[0] - x, g[1] - y, g[2] - z), n = Math.min(24, Math.floor((l * R) / 0.09)); for (let i = 1; i <= n; i++) { const k = (i * 0.09) / (l * R), u = this.ut; u[0] = x + (g[0] - x) * k; u[1] = y + (g[1] - y) * k; u[2] = z + (g[2] - z) * k; const m = 1 / Math.hypot(u[0], u[1], u[2]); u[0] *= m; u[1] *= m; u[2] *= m; const b = cellAt(u), s = step(b, true), wet = w.wetAt(b) > WADE && !w.block[b]; if (stop && !wet) return stop; if (s && !wet) return s; if (s) { stop ||= s; if (b !== on[on.length - 1]) on.push(b); } if (!w.block[b]) a = b; } if (stop) return stop; }
    const id = q.goal?.then?.target ?? q.goal?.target, l = w.lamps.find((x) => x.id === id); if (w.def.sluices?.find((x) => x.id === q.goal?.target)?.hold?.(w)) return M.WAVES + M.DOWN; /* (the sea stands against that gate) */ if (l && !l.lit && (w.t - l.under < 2 || (frost(l.cell) && w.deck[l.cell] > l.ground + Math.min(l.h, 0.5)))) return M.WAVES + M.DOWN; // she is there: it is the flame that has the sea over it, or the ice
    if (seen) return M.RAFT + M.UP; if (w.def.ice) return q.reach ? 0 : high(); if (q.reach && q.age === 'old' && P.length - q.pi > 1) return M.WAVES + M.DOWN; /* (dry, and she lets the swell run out first) */ const d = q.goal && !q.reach ? w.floorAt(q.goal.cell) - w.floorAt(here) : 0; return d > 0.3 ? M.STEP : d < -0.3 ? M.STEP + M.DOWN : 0; // (nothing that keeps her: then she only thinks it over, and nothing is said. Three dots were: nobody could read them)
  }
  private thawed(w: World, p: V3) { for (let i = 0; i < 32; i++) { const c = cellAt(go(p, i * 22.5, i < 16 ? 7 : 14)); if (w.water.open[c] > 0.5 && w.water.d[c] > 0.1) return true; } return false; }
  /** The moon stands over her already, the sea has come to rest, and it is not enough: then she has to come nearer, where that is to be had. */
  private closer(w: World, p: V3) { const m = w.moon, d = m.dir; return m.range[1] - Math.max(m.near, m.nearTarget) > 0.08 && w.still > 1.2 && d[0] * p[0] + d[1] * p[1] + d[2] * p[2] > 0.9; }
  /** Is it a closed flower that stops her? One hangs beside her, and its other end is where her way would come out of the water, or she has no way at all. */
  private bud(w: World, p: V3, P: number[], first: number) {
    const D = grid().dir; for (const b of w.blooms) if (!b.solid) for (let i = 0; i < 2; i++) {
      const u = b.pts[i ? b.pts.length - 1 : 0], v = b.pts[i ? 0 : b.pts.length - 1]; if (u[0] * p[0] + u[1] * p[1] + u[2] * p[2] < 0.985) continue; if (first < 0) return true;
      for (let k = first; k < P.length; k += 2) { const c = P[k] * 3; if (D[c] * v[0] + D[c + 1] * v[1] + D[c + 2] * v[2] > 0.996) return true; }
    } return false;
  }
  /** The part of her road she cannot use yet: a broken line where the sea lies on it, shaking air where the sun does. It draws back as the way clears. */
  private road(t: number, w: World, P: number[], first: number, stop: number, a: number, age: number, m: number) {
    const sun = stop === M.SUN, ice = stop === M.ICE, D = grid().dir, C = this.r.col, W = w.water, step = Math.max(2, Math.ceil((sun ? 19 : 9) / (m * 0.19)) + (sun ? 1 : 0)), last = Math.min(P.length - 1, first + 110); let i = 0;
    if (ice) { // it is this water that has to freeze: the flower of it lies there already, in the middle, or in a row if it is a long way over
      let b = first, e = first; while (b <= last && w.wetAt(P[b]) <= WADE) b++; e = b; while (e < last && w.wetAt(P[e + 1]) > WADE) e++; if (b <= last) { const r = Math.max(0.25, 14 / m), n = Math.min(6, Math.max(1, Math.round(((e - b) * 0.16) / Math.max(1.7, 5 * r))));
        for (let j = 0; j < n; j++) { const c = P[this.seen(b + ((e - b) * j) / n, b + ((e - b) * (j + 1)) / n, P, r * m)], u = this.at3(D[c * 3], D[c * 3 + 1], D[c * 3 + 2]), T = tangent(this.cam!.top, u), h = R + W.surf[c] + 0.05, s = smooth(0, 0.5, age - 0.3 - j * 0.12); if (s > 0) this.press.quad(S.FROST | H.FLAT, u[0] * h, u[1] * h, u[2] * h, r * (0.6 + 0.4 * s) * (this.calm ? 1 : 1 + 0.05 * Math.sin(t * 2.1 - j)), 1, T[0], T[1], T[2], 0.3, RIME[0], RIME[1], RIME[2], a * s, 0, 1); } }
    }
    for (let k = first; k <= last; k++) {
      if (k % step) continue; const c = P[k]; i++; const show = smooth(0, 0.35, age * 1.5 - i * 0.045); if (show <= 0) break; let x = 0, y = 0, z = 0, hx = 0, hy = 0, hz = 0; for (let j = -3; j <= 3; j++) { const o = P[Math.max(0, Math.min(P.length - 1, k + j))] * 3; x += D[o]; y += D[o + 1]; z += D[o + 2]; hx += D[o] * j; hy += D[o + 1] * j; hz += D[o + 2] * j; } let l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l;
      if (sun) { if (!w.sunlit(this.at3(x, y, z))) continue; const s = Math.max(0.27, 13 / m), h = R + topAt(w, x, y, z) + s * 0.9; this.press.quad(S.HEAT | H.AXIS, x * h, y * h, z * h, s, 0.75, x, y, z, (k * 0.61803) % 1, HOT[0], HOT[1], HOT[2], 0.95 * a * show, 0, 1); continue; }
      const deep = w.wetAt(c); if (deep <= WADE * 0.85) continue; const d = hx * x + hy * y + hz * z; hx -= x * d; hy -= y * d; hz -= z * d; l = Math.hypot(hx, hy, hz); if (l < 1e-5) continue; l = 1 / l; const h = R + W.surf[c] + 0.035, s = Math.max(step * 0.056, 2.6 / m) * smooth(WADE * 0.7, WADE * 2.2, deep);
      this.press.quad(S.DASH | H.FLAT, x * h, y * h, z * h, s, 0.30, hx * l, hy * l, hz * l, (k * 0.61803) % 1, C.foam[0], C.foam[1], C.foam[2], a * show * (this.calm ? 0.88 : 0.82 + 0.12 * Math.sin(t * 2.4 - i * 0.5)), 0, 0.75);
    }
  }
  /** The cell of this stretch, the nearest to its middle, where the mark of a lamp does not hide what lies there, z px across to either side; or the one that has the most room. */
  private seen(a: number, b: number, P: number[], z: number) {
    const mid = Math.round((a + b) / 2), B = this.busy, D = grid().dir, W = this.w!.water; let best = mid, room = -1e9; for (let i = 0; i <= b - a + 1; i++) {
      const k = mid + (i & 1 ? (i + 1) >> 1 : -(i >> 1)); if (k < a || k > b) continue; const c = P[k], h = R + W.surf[c] + 0.05; this.flat2(this.at3(D[c * 3] * h, D[c * 3 + 1] * h, D[c * 3 + 2] * h), this.cam!); let free = 1e9; for (let q = 0; q < B.length; q += 3) free = Math.min(free, Math.hypot(this.sx - B[q], this.sy - B[q + 1]) - B[q + 2]);
      if (free > room) { room = free; best = k; } if (free > 0.8 * z) break; }
    return best;
  }
  /** Where something behind the world would come up over the edge of it, nearest the eye. */
  private rim(u: ArrayLike<number>, out: V3, up = 0.35) { const A = this.air, d = u[0] * A.ex + u[1] * A.ey + u[2] * A.ez, q = Math.sqrt(1 - A.horizon * A.horizon) / (Math.sqrt(1 - d * d) || 1), h = R + up; out[0] = ((u[0] - A.ex * d) * q + A.ex * A.horizon) * h; out[1] = ((u[1] - A.ey * d) * q + A.ey * A.horizon) * h; out[2] = ((u[2] - A.ez * d) * q + A.ez * A.horizon) * h; return out; }
  private swimmers(dt: number, w: World) {
    for (let i = 0; i < w.walkers.length && i < 4; i++) { const q = w.walkers[i]; if (q.state !== 'swim') continue; if ((this.swimT[i] -= dt) > 0) continue; this.swimT[i] = rr(0.42, 0.6); const h = R + topAt(w, q.pos[0], q.pos[1], q.pos[2]); this.ring(q.pos, w, 0.10, rr(0.5, 0.75), 1.4, 0.85); for (let m = 0; m < 3; m++) this.drop(q.pos[0] * h, q.pos[1] * h, q.pos[2] * h, q.pos, rr(0.5, 1), 0.45, rr(0.012, 0.02), h); }
  }

  /** Something met the floor. */
  private land(x: number, y: number, z: number, g: number, s: number) {
    const w = this.w!, l = 1 / Math.sqrt(x * x + y * y + z * z), u = this.ld; u[0] = x * l; u[1] = y * l; u[2] = z * l; const sea = isSea(w, u[0], u[1], u[2]);
    if (g === G.LEAF || g === G.PETAL) { if (sea) this.ring(u, w, 0.03, s * 4, 1.4, 0.5); return; }
    if (g === G.RAIN) { if (sea) { // it comes in flurries, in patches; and only the lower lip of each ring is worth cutting
        const v = this.now, k = Math.sin(u[0] * 9 + v * 0.7) + Math.sin(u[1] * 8 - v * 0.9 + 2) + Math.sin(u[2] * 10 + v * 0.5 + 4); if (rnd() > 0.05 + 0.24 * sat(k * 0.7)) return; const T = this.cam?.top ?? [0, 1, 0], f = T[0] * u[0] + T[1] * u[1] + T[2] * u[2], big = rnd(); let hx = u[0] * f - T[0], hy = u[1] * f - T[1], hz = u[2] * f - T[2]; const n = 1 / (Math.hypot(hx, hy, hz) || 1), h = R + topAt(w, u[0], u[1], u[2]) + 0.03; hx *= n; hy *= n; hz *= n;
        this.flat.add(S.ARC | H.FLAT, u[0] * h, u[1] * h, u[2] * h).axis(hx, hy, hz).size(0.02, 0.07 + 0.19 * big * big).ink(this.r.col.foam, 0.62, 0.1).life(0.5 + 0.5 * big, 0.04, 0.6).move(MV.STILL); } else if (rnd() < 0.5) this.pool.add(S.CROWN | H.AXIS, x + u[0] * 0.03, y + u[1] * 0.03, z + u[2] * 0.03).size(0.035, 0.05, 1.0).ink(this.r.col.foam, 0.6, 0.05).life(0.22, 0.02, 0.3).move(MV.STILL); return; }
    if (sea) this.ring(u, w, 0.02, 0.05 + s * 5, 0.7, 0.6);
  }
  private ld: V3 = [0, 0, 0];

  // ---------------------------------------------------------------- the sea itself
  /** how often water has been flung up at a cell of late: where a run beats on one place for ever it does so a few times and is still, or one splash stands there like a thing of plaster */ private spent = new Float32Array(CELLS);
  /** Walk the whole grid every half second, remembering where water runs fast at a shore, where crests run fast offshore, and what has just frozen. */
  private waters(dt: number, w: World) {
    const W = w.water, D = grid().dir, nb = grid().nb, ice = !!w.def.ice, A = this.air, P = this.pool, C = this.r.col, SK = 32; const s0 = (this.sweep = (this.sweep + 1) % SK), off = Math.imul(s0, 13) & (SK - 1);
    for (let c = off; c < CELLS; c += SK) {
      if (D[c * 3] * A.ex + D[c * 3 + 1] * A.ey + D[c * 3 + 2] * A.ez < A.horizon) { if (ice) this.frozen[c] = W.open[c] === 0 ? 1 : 0; continue; } const d = W.d[c], v = W.speed[c]; if (this.spent[c] > 0) this.spent[c] = Math.max(0, this.spent[c] - 0.03);
      if (ice) { const z = W.open[c] === 0 ? 1 : 0; if (z !== this.frozen[c]) { this.frozen[c] = z; if (A.shown(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], 0.1)) this.frost(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], z === 1, w); } }
      if (d < 0.015 || v < 0.55) continue;
      if (d < 0.32) { if (d > THIN && (W.d[nb[c * 4]] < 0.012 || W.d[nb[c * 4 + 1]] < 0.012 || W.d[nb[c * 4 + 2]] < 0.012 || W.d[nb[c * 4 + 3]] < 0.012)) { if (this.shoreN < 128) this.shore[this.shoreN++] = c; else this.shore[(rnd() * 128) | 0] = c; } } else if (d > 0.4 && v > 1.8 && (c & 7) === (s0 & 7)) { if (this.crestN < 128) this.crest[this.crestN++] = c; else this.crest[(rnd() * 128) | 0] = c; }
    }
    const thin = this.calm ? 0.5 : 1, u = this.ut;
    this.ck[0] += dt * Math.min(70, this.shoreN * 1.6) * thin; while (this.ck[0] > 1) { // tufts of water thrown up where the run meets the land
      this.ck[0]--; let j = 0, c = -1; for (let q = 0; q < 6 && c < 0; q++) { j = (rnd() * this.shoreN) | 0; c = this.follow(j, w); if (c >= 0 && !A.shown(D[c * 3], D[c * 3 + 1], D[c * 3 + 2], 0.1)) c = -1; } if (c < 0) continue;
      const v = W.speed[c], flood = this.flooding(c, w); if ((!flood && (v < 1.3 || rnd() < 0.6)) || rnd() < this.spent[c]) continue; this.spent[c] += 0.3; for (let i = 0; i < 4; i++) this.spent[nb[c * 4 + i]] += 0.15; const k = Math.min(1, flood ? (v - 0.4) / 2.2 : (v - 1) / 3), jx = 0.007; let x = D[c * 3] + rr(-jx, jx), y = D[c * 3 + 1] + rr(-jx, jx), z = D[c * 3 + 2] + rr(-jx, jx); const l = 1 / Math.hypot(x, y, z); u[0] = x *= l; u[1] = y *= l; u[2] = z *= l;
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
    for (let i = -1; i < 4; i++) { const q = i < 0 ? c : nb[c * 4 + i], v = W.speed[q]; if (W.d[q] < THIN || W.d[q] > 0.4 || v < bv) continue; if (W.d[nb[q * 4]] < 0.012 || W.d[nb[q * 4 + 1]] < 0.012 || W.d[nb[q * 4 + 2]] < 0.012 || W.d[nb[q * 4 + 3]] < 0.012) { best = q; bv = v; } }
    this.shore[j] = best; if (best < 0) { const l = this.shoreN - 1; this.shore[j] = this.shore[l]; this.shore[l] = -1; this.shoreN = l; } return best;
  }
  /** Is the water here running at the land rather than away from it? An ebb would leave its splashes standing on dry sand. */
  private flooding(c: number, w: World) {
    const W = w.water, { nb, dir: D } = grid(); let k = 0; for (let i = 0; i < 4; i++) { const q = nb[c * 4 + i]; if (W.d[q] < 0.012) k += (D[q * 3] - D[c * 3]) * W.vel[c * 3] + (D[q * 3 + 1] - D[c * 3 + 1]) * W.vel[c * 3 + 1] + (D[q * 3 + 2] - D[c * 3 + 2]) * W.vel[c * 3 + 2]; }
    return k > 0;
  }
  private frost(x: number, y: number, z: number, froze: boolean, w: World) {
    const h = R + topAt(w, x, y, z) + 0.02; if (froze) { if (rnd() > 0.28) return; const j = 0.08, k = h + rr(0, 0.12); this.pool.add(S.STAR, x * k + rr(-j, j), y * k + rr(-j, j), z * k + rr(-j, j)).size(0.02, rr(0.045, 0.095)).ink(RIME, 0.95, 1, 1.2).turn(rr(0, 1)).life(rr(0.5, 1.1), 0.25, 0.6).move(MV.STILL); }
    else { // it goes to pieces: here and there a floe, broken straight, that lies on the water a while and wears away
      if (rnd() > 0.08) return; const u = this.ut; u[0] = x; u[1] = y; u[2] = z; if (rnd() < 0.3) { const a = this.heading(u), s = rr(0.24, 0.46); this.flat.add(S.FLOE | H.FLAT, x * h, y * h, z * h).axis(a[0], a[1], a[2]).size(s, s * 0.72, rr(0.7, 1)).ink(RIME, 0.96, 0.25).life(rr(2.4, 4.2), 0.02, 0.35).move(MV.STILL); } this.drop(x * h, y * h, z * h, u, rr(0.3, 0.7), 0.2, 0.012, h); }
  }
}

