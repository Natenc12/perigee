// The whole game, minus eyes and ears. Deterministic at a fixed 1/60 s step; no DOM, no clocks, no Math.random.
import { CELLS, R, cellAt, cellDir, cellsWithin, grid, sample } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, damp, dot, lerp, ll, mad, norm, rng, sat, scale, slerp, sub, tangent, turnToward } from '../core/math.ts';
import { Enter, findPath, flood } from './path.ts';
import { Paint, Terrain, polyline } from './terrain.ts';
import type { Age, Beat, GameEvent, LevelDef, WalkerDef } from './types.ts';
import { DRY, P2, Water } from './water.ts';

export const STEP = 1 / 60;
export const WADE = 0.11;      // she will walk through this much water
const SWIM = 0.34;             // deeper than this and it takes her
const SLOPE = 1.35;            // steepest climb, rise over run (a toy planet has toy hills)
const REACH = 0.62;            // arm's length, world units
const DRAFT = 0.17;            // water a boat needs
const WHALE_DRAFT = 0.5;
const NODECK = -99;

export interface Walker {
  id: string; age: Age; pos: V3; dir: V3 /* heading, tangent */; alt: number; speed: number; v: number;
  state: 'idle' | 'walk' | 'wait' | 'flee' | 'swim' | 'light' | 'aboard' | 'crank' | 'hop' | 'sit';
  flame: boolean; t: number /* time in state */; stride: number; wet: number; sun: number;
  goal: null | { at: V3; cell: number; target?: string; then?: { at: V3; cell: number; target?: string } };
  path: number[]; pi: number; repath: number; vessel: string | null; hopFrom?: V3; hopTo?: V3; hopT?: number; steps: number; reach: boolean; startled: number; waited: number;
}
export interface Lamp { id: string; at: V3; cell: number; ground: number; h: number; lit: boolean; glow: number; kind: string; t: number }
export interface Boat { id: string; at: V3; dir: V3; alt: number; afloat: boolean; roll: number; pitch: number; v: number; rider: string | null; path: number[]; pi: number; repath: number; /** when it last floated or grounded */ since: number; /** began above the tide, in water of its own */ tarn?: boolean }
export interface Raft { id: string; at: V3; cells: number[]; alt: number; base: number; max: number; r: number; dir: V3; long: number }
export interface Bloom { id: string; pts: V3[]; hs: number[]; cells: { c: number; h: number }[]; open: number; angle: number; mid: V3; w: number; solid: boolean }
export interface Sluice { id: string; at: V3; cell: number; cells: number[]; open: boolean; k: number; closed: number; openH: number; from: V3; to: V3 }
export interface Whale { id: string; at: V3; dir: V3; alt: number; v: number; stranded: boolean; freed: boolean; rider: string | null; path: number[]; pi: number; repath: number; breath: number; t: number }

export class World {
  readonly def: LevelDef; readonly terrain: Terrain; readonly water: Water;
  readonly ground: Float32Array;       // untouched terrain height per cell
  readonly deck = new Float32Array(CELLS).fill(NODECK);  // dynamic walkable surfaces: rafts, blossoms, ice
  readonly dyn = new Uint8Array(CELLS); // cells that sometimes carry a deck
  readonly block = new Uint8Array(CELLS);
  readonly cold = new Float32Array(CELLS);
  t = 0; steps = 0; sea: number; amp: number;
  moon: { dir: V3; target: V3; near: number; nearTarget: number; av: number; vel: V3; range: [number, number] };
  sun: { dir: V3; amp: number; scorch: boolean; drift: number; shade: { at: V3; r: number }[] } | null;
  walkers: Walker[]; lamps: Lamp[]; boats: Boat[]; rafts: Raft[]; blooms: Bloom[]; sluices: Sluice[]; whales: Whale[];
  hearth: V3 | null; complete = false; completeT = 0; idle = 0; active = 0;
  events: GameEvent[] = [];
  /** Story beats still waiting. */
  beats: Beat[]; private queued: { t: number; b: Beat }[] = [];
  /** A line is on its way but has not been spoken yet. */
  get pending() { return this.queued.some((q) => !!q.b.say); }
  private happened = new Set<string>();
  frozenCount = 0;

  constructor(def: LevelDef) {
    this.def = def;
    this.terrain = new Terrain(def.seed, def.floor?.h, def.floor?.amp, def.floor?.freq);
    def.terrain(this.terrain);
    this.ground = this.terrain.cells();
    this.water = new Water(this.ground);
    this.sea = def.sea ?? 0; this.amp = def.tide ?? 0.75;
    const near = def.moon.near ?? 0.5;
    this.moon = { dir: [...def.moon.at] as V3, target: [...def.moon.at] as V3, near, nearTarget: near, av: 0, vel: [0, 0, 0], range: def.moon.range ?? [0.5, 0.5] };
    this.sun = def.sun ? { dir: [...def.sun.at] as V3, amp: def.sun.amp ?? 0.35, scorch: !!def.sun.scorch, drift: def.sun.drift ?? 0, shade: def.sun.shade ?? [] } : null;
    this.hearth = def.hearth ?? null;
    for (const p of def.props ?? []) if (p.solid) for (const c of cellsWithin(p.at, p.solid)) this.block[c] = 1;

    this.sluices = (def.sluices ?? []).map((s) => {
      const L = polyline([s.from, s.to], [0, 0]), w = (s.w ?? 2.4) / 2, cells: number[] = [];
      for (const c of cellsWithin(L.c, L.r + w + 1)) if (L.near(cellDir(c)).d <= w) cells.push(c);
      const o = { id: s.id, at: s.at, cell: cellAt(s.at), cells, open: !!s.open, k: s.open ? 1 : 0, closed: s.closed, openH: s.openH, from: s.from, to: s.to };
      for (const c of cells) this.water.bed[c] = lerp(s.closed, s.openH, o.k);
      return o;
    });
    this.setTide();
    // Deepest cell seeds the ocean.
    let deep = 0; for (let c = 0; c < CELLS; c++) if (this.water.bed[c] < this.water.bed[deep]) deep = c;
    this.water.fill(this.sea, deep, (def.pools ?? []).map((p) => ({ cells: cellsWithin(p.at, p.r), level: p.level })));

    this.rafts = (def.rafts ?? []).map((r) => {
      const L = r.to ? polyline([r.at, r.to], [0, 0]) : null, c0 = L ? L.c : r.at;
      const cells = cellsWithin(c0, (L ? L.r : 0) + r.r + 1).filter((c) => (L ? L.near(cellDir(c)).d : angle(cellDir(c), r.at) / DEG) <= r.r);
      let base = -99; for (const c of cells) { base = Math.max(base, this.water.bed[c]); this.dyn[c] = 1; }
      return { id: r.id, at: c0, cells, alt: base + 0.08, base: base + 0.08, max: r.max ?? 9, r: r.r, dir: r.to ? tangent(sub(r.to, r.at), c0) : tangent([0, 1, 0], c0), long: L ? L.r : 0 };
    });
    this.blooms = (def.blooms ?? []).map((b) => {
      const w = (b.w ?? 2.4) / 2, ha = b.h ?? this.terrain.height(b.from), hb = b.h ?? this.terrain.height(b.to), L = polyline([b.from, b.to], [ha, hb]), cells: { c: number; h: number }[] = [];
      for (const c of cellsWithin(L.c, L.r + w + 1)) { const q = L.near(cellDir(c)); if (q.d <= w) { cells.push({ c, h: q.h + 0.03 }); this.dyn[c] = 1; } }
      return { id: b.id, pts: L.pts, hs: L.hs, cells, open: 0, angle: b.angle ?? 50, mid: L.c, w: w * 2, solid: false };
    });
    this.lamps = def.lamps.map((l) => ({ id: l.id, at: l.at, cell: cellAt(l.at), ground: this.terrain.height(l.at), h: l.h ?? 0.42, lit: !!l.lit, glow: l.lit ? 1 : 0, kind: l.kind ?? 'post', t: 0 }));
    this.boats = (def.boats ?? []).map((b) => ({ id: b.id, at: [...b.at] as V3, dir: b.heading ? tangent(sub(b.heading, b.at), b.at) : tangent([0.3, 1, 0.2], b.at), alt: this.surfaceOr(b.at), afloat: false, roll: 0.2, pitch: 0, v: 0, rider: null, path: [], pi: 0, repath: 0, since: -9 }));
    this.whales = (def.whales ?? []).map((w) => ({ id: w.id, at: [...w.at] as V3, dir: w.heading ? tangent(sub(w.heading, w.at), w.at) : tangent([0, 1, 0.1], w.at), alt: this.surfaceOr(w.at), v: 0, stranded: true, freed: false, rider: null, path: [], pi: 0, repath: 0, breath: 3, t: 0 }));
    this.walkers = def.walkers.map((w) => this.person(w));
    this.beats = def.beats.slice();
    this.fire('start');
  }
  private person(w: WalkerDef): Walker {
    const SPD: Record<Age, number> = { child: 1.75, youth: 2.05, woman: 1.95, elder: 1.6, old: 1.05 };
    return { id: w.id, age: w.age, pos: [...w.at] as V3, dir: tangent(this.def.moon.at, w.at), alt: this.terrain.height(w.at), speed: w.speed ?? SPD[w.age], v: 0, state: 'idle', flame: w.flame ?? w.id === 'ebba',
      t: 0, stride: 0, wet: 0, sun: 0, goal: null, path: [], pi: 0, repath: 0, vessel: null, steps: 0, reach: true, startled: -9, waited: -9 };
  }
  /** Finale only: somebody arrives. */
  join(w: WalkerDef) { if (!this.walkers.some((x) => x.id === w.id)) this.walkers.push(this.person(w)); }
  dispose() { this.water.dispose(); }

  // ---------------------------------------------------------------- queries
  /** Tidal amplitude at the moon's present distance. near 0 → ×0.45, 0.5 → ×1, 1 → ×1.75 */
  get pull() { const n = this.moon.near; return this.amp * (n < 0.5 ? lerp(0.45, 1, n * 2) : lerp(1, 1.75, n * 2 - 1)) * (1 - this.recede * 0.72); }
  /** Finale only: 0..1, the moon leaving for good. */
  recede = 0; private lowered = 0;
  /** Finale only: let mean sea level fall to `to` (world units below the start), gently. */
  lower(to: number, dt: number) { const v = Math.min(Math.max(0, to - this.lowered), dt * 0.06); if (v <= 0) return; this.lowered += v; const d = this.water.d; for (let c = 0; c < CELLS; c++) if (d[c] > 0) d[c] = Math.max(0, d[c] - v); }
  /** Finale only: a lamp nobody in the story lit. */
  kindle(at: V3) { const id = 'f' + this.lamps.length; this.lamps.push({ id, at, cell: cellAt(at), ground: this.terrain.height(at), h: 9, lit: true, glow: 0, kind: 'post', t: this.t }); this.events.push({ type: 'light', id, at }); }
  /** Depth of a calm high tide at every cell: a boat is never carried where that could not fetch it back (waves run much further up a beach). */
  private get calm() { if (this.calm_) return this.calm_; const n = this.moon.range[1], h = this.sea + this.amp * (n < 0.5 ? lerp(0.45, 1, n * 2) : lerp(1, 1.75, n * 2 - 1)) + (this.sun?.amp ?? 0) - 0.02; const d = (this.calm_ = this.ground.map((g) => Math.max(0, h - g))), nb = grid().nb8;
    this.bank = d.map((_, c) => { for (let k = 0; k < 8; k++) if (nb[c * 8 + k] >= 0 && d[nb[c * 8 + k]] <= DRAFT) return 1.5; return 0; }); return d; }
  private calm_: Float32Array | null = null; private bank = new Float32Array(0) /* boats keep an oar's length off the land when they can */;
  /** Distance of the moon from the planet's centre in world units (drawn scale). */
  get moonR() { return (1 + this.recede * 3.8) * (this.moon.near < 0.5 ? lerp(R * 2.15, R * 1.75, this.moon.near * 2) : lerp(R * 1.75, R * 1.46, this.moon.near * 2 - 1)); }
  /** Walkable height of a cell right now. */
  floorAt(c: number) { const d = this.deck[c], b = this.water.bed[c]; return d > b ? d : b; }
  /** Depth of water over the walkable surface. */
  wetAt(c: number) { const f = this.floorAt(c), w = this.water; if (w.open[c] === 0) return 0; const s = w.bed[c] + w.d[c]; return s > f ? s - f : 0; }
  private surfaceOr(p: V3) { const c = cellAt(p); return Math.max(this.terrain.height(p), this.water.d[c] > DRY ? this.water.surf[c] : -99); }
  /** Smooth ground height for feet: fine terrain, or the deck she is standing on. */
  footing(p: V3) { const c = cellAt(p), d = this.deck[c], b = this.water.bed[c], h = b !== this.ground[c] ? b : clamp(this.terrain.height(p), b - 0.18, b + 0.18) /* a cliff through the cell is not under her feet */; return d > h - 0.05 && d > NODECK ? d : h; }
  /** The moon's shadow on the ground when it stands before the sun: centre direction, or null when it misses the planet. */
  eclipse(): { at: V3; r: number } | null {
    if (!this.sun) return null;
    const m = scale(this.moon.dir, this.moonR), s = this.sun.dir, b = dot(m, s); if (b <= 0) return null;
    const p2 = dot(m, m) - b * b; if (p2 > R * R) return null;
    return { at: norm(mad(m, s, Math.sqrt(R * R - p2) - b)), r: 2.5 };
  }
  sunlit(p: ArrayLike<number>): boolean {
    const s = this.sun; if (!s || !s.scorch) return false;
    if (dot(p, s.dir) < 0.04) return false;
    const e = this.ecl; if (e) { const x = p[0] - e.at[0], y = p[1] - e.at[1], z = p[2] - e.at[2]; const q = x * x + y * y + z * z, a = dot([x, y, z], s.dir); if ((q - a * a) * R * R < e.r * e.r) return false; }
    for (const h of s.shade) if (angle(p, h.at) < h.r * DEG) return false;
    return true;
  }
  private ecl: { at: V3; r: number } | null = null;
  entityAt(id: string): V3 | null {
    const f = (a: { id: string; at: V3 }[]) => a.find((x) => x.id === id)?.at;
    return f(this.lamps) ?? f(this.boats) ?? f(this.whales) ?? f(this.sluices) ?? f(this.rafts) ?? this.blooms.find((b) => b.id === id)?.mid ?? this.walkers.find((w) => w.id === id)?.pos ?? (id === 'hearth' ? this.hearth : id === 'moon' ? this.moon.dir : id === 'finish' ? this.def.finish?.at ?? null : null);
  }
  get litCount() { let n = 0; for (const l of this.lamps) if (l.lit) n++; return n; }

  // ---------------------------------------------------------------- commands
  steer(dir: V3) { this.moon.target = norm(dir); this.idle = 0; }
  setNear(k: number) { this.moon.nearTarget = clamp(k, this.moon.range[0], this.moon.range[1]); this.idle = 0; }
  /** What a tap at p means: the id of a thing close by, or undefined for bare ground. */
  pick(p: V3, r = 1.0): string | undefined {
    let best: string | undefined, bd = r / R;
    const t = (id: string, at: V3, k = 1) => { const a = angle(p, at) / k; if (a < bd) { bd = a; best = id; } };
    for (const l of this.lamps) t(l.id, l.at); for (const b of this.boats) t(b.id, b.at, 1.2); for (const w of this.whales) t(w.id, w.at, 1.9); for (const s of this.sluices) t(s.id, s.at);
    if (this.hearth) t('hearth', this.hearth); if (this.def.finish) t('finish', this.def.finish.at);
    return best;
  }
  call(to: V3 | string, who?: string) {
    let target = typeof to === 'string' ? to : undefined, at = typeof to === 'string' ? this.entityAt(to) : norm(to); if (!at) return;
    const w = who ? this.walkers.find((x) => x.id === who) : this.walkers[this.active]; if (!w) return;
    this.idle = 0; w.goal = { at: [...at] as V3, cell: cellAt(at), target }; w.repath = 0; w.path = []; w.pi = 0;
    // An unlit lamp needs fire. If she has none, she goes to fetch it first.
    const lamp = target && this.lamps.find((l) => l.id === target);
    if (lamp && !lamp.lit && !w.flame) { const f = this.nearestFire(w); if (f) w.goal = { at: f.at, cell: cellAt(f.at), target: f.id, then: w.goal }; }
    if (w.vessel) for (const v of [...this.boats, ...this.whales]) if (v.id === w.vessel) v.repath = 0;
    this.events.push({ type: 'call', who: w.id, at: w.goal.at, target, ok: true }); this.fire('called');
  }
  /** Could she walk to p right now without waiting for anything? */
  canWalk(w: Walker, p: V3) { return findPath(cellAt(w.pos), cellAt(p), this.enter(w, true), CELLS, REACH * 0.85).reached; }
  /** Kept for the end, and it is not the end yet. */
  saved(l: Lamp) { return !!this.def.lamps.find((x) => x.id === l.id)?.last && this.lamps.some((o) => o !== l && !o.lit); }
  private nearestFire(w: Walker) {
    let best: { id: string; at: V3 } | null = null, bd = 1e9;
    const c0 = cellAt(w.pos), strict = this.enter(w, true);
    const t = (id: string, at: V3) => { const p = findPath(c0, cellAt(at), strict, 24000, REACH * 0.8), d = angle(w.pos, at) * R + (p.reached ? p.cost * 0.2 : 60); if (d < bd) { bd = d; best = { id, at }; } };
    for (const l of this.lamps) if (l.lit) t(l.id, l.at); if (this.hearth) t('hearth', this.hearth);
    for (const o of this.walkers) if (o !== w && o.flame) t(o.id, o.pos);
    return best as { id: string; at: V3 } | null;
  }

  // ---------------------------------------------------------------- step
  step() {
    this.t += STEP; this.steps++; this.idle += STEP;
    this.moveMoon(); this.setTide(); this.stepSluices(); this.water.step(); this.stepIce(); this.stepDecks();
    this.ecl = this.eclipse();
    for (const b of this.boats) this.stepBoat(b);
    for (const w of this.whales) this.stepWhale(w);
    for (const w of this.walkers) this.stepWalker(w);
    this.stepLamps(); this.stepBeats();
  }
  private moveMoon() {
    const m = this.moon, max = (this.def.moon.speed ?? 1.5), a = angle(m.dir, m.target);
    // Critically damped chase with a speed limit, so the sea always has a chance to follow.
    const want = Math.min(max, a * 7); m.av = damp(m.av, want, 9, STEP);
    const prev = m.dir; m.dir = turnToward(m.dir, m.target, Math.min(a, m.av * STEP)); m.vel = scale(sub(m.dir, prev), 1 / STEP);
    m.near = damp(m.near, m.nearTarget, 2.2, STEP);
    if (this.sun?.drift) this.sun.dir = norm(rotY(this.sun.dir, this.sun.drift * DEG * STEP));
    if (a > 0.02) this.fire('moved');
  }
  private last = [9, 9, 9, 9, 9];
  private setTide() {
    const m = this.moon.dir, p = this.pull, s = this.sun, k = [m[0], m[1], m[2], p, s ? s.dir[0] : 0], l = this.last;
    if (Math.abs(k[0] - l[0]) + Math.abs(k[1] - l[1]) + Math.abs(k[2] - l[2]) + Math.abs(k[3] - l[3]) + Math.abs(k[4] - l[4]) < 1e-7) return;
    this.last = k; this.water.setPotential(s ? [{ dir: m, amp: p }, { dir: s.dir, amp: s.amp }] : [{ dir: m, amp: p }]);
  }
  private stepSluices() {
    for (const s of this.sluices) {
      const t = s.open ? 1 : 0; if (s.k === t) continue;
      s.k = Math.abs(t - s.k) < 0.006 ? t : s.k + Math.sign(t - s.k) * STEP * 0.7;
      const h = lerp(s.closed, s.openH, s.k); for (const c of s.cells) { const b = this.water.bed[c]; this.water.bed[c] = h; if (h > b) this.water.d[c] = Math.max(0, this.water.d[c] - (h - b)); }
    }
  }
  private stepIce() {
    const I = this.def.ice; if (!I) return;
    const w = this.water, D = grid().dir, cf = Math.cos((I.angle ?? 78) * DEG), ct = Math.cos((I.thaw ?? 66) * DEG), rate = (STEP * 8) / (I.time ?? 2.5), m = this.moon.dir;
    let fz = 0, th = 0, at = -1;
    for (let c = this.steps & 7; c < CELLS; c += 8) {
      const k = D[c * 3] * m[0] + D[c * 3 + 1] * m[1] + D[c * 3 + 2] * m[2];
      if (k < cf && w.d[c] > 0.015) this.cold[c] = Math.min(1, this.cold[c] + rate); else if (k > ct) this.cold[c] = Math.max(0, this.cold[c] - rate * 2.2);
      const was = w.open[c] === 0;
      if (!was && this.cold[c] >= 1 && w.d[c] > 0.015) { w.open[c] = 0; this.deck[c] = w.bed[c] + w.d[c]; this.dyn[c] |= 2; fz++; this.frozenCount++; at = c; }
      else if (was && this.cold[c] < 0.35) { w.open[c] = 1; this.deck[c] = NODECK; this.dyn[c] &= ~2; th++; this.frozenCount--; at = c; }
    }
    if (fz > 25) this.events.push({ type: 'freeze', at: cellDir(at), n: fz }); if (th > 25) this.events.push({ type: 'thaw', at: cellDir(at), n: th });
  }
  private stepDecks() {
    const w = this.water;
    for (const r of this.rafts) {
      let s = 0, n = 0, hi = -9; for (const c of r.cells) if (w.d[c] > 0.06) { const q = w.bed[c] + w.d[c]; s += q; n++; if (q > hi) hi = q; }
      const up = n > r.cells.length * 0.3, t = up ? clamp(s / n + 0.07, r.base, r.max) : r.base;
      r.alt = Math.max(damp(r.alt, t, 8, STEP), up ? Math.min(hi - 0.08, r.max) : -9); // eased, but it floats: no wave goes over it, however fast the flood
      for (const c of r.cells) this.deck[c] = r.alt;
    }
    for (const b of this.blooms) {
      const a = angle(this.moon.dir, b.mid) / DEG, on = this.walkers.some((q) => !q.vessel && b.solid && b.cells.some((x) => x.c === cellAt(q.pos)));
      const want = a < b.angle || on ? 1 : 0; b.open = clamp(b.open + Math.sign(want - b.open) * STEP / 1.3, 0, 1);
      const solid = b.open > 0.75; if (solid !== b.solid) { b.solid = solid; for (const x of b.cells) this.deck[x.c] = solid ? x.h : NODECK; this.events.push({ type: solid ? 'bloom' : 'wilt', id: b.id, at: b.mid }); this.fire('event:' + (solid ? 'bloom' : 'wilt')); }
    }
  }
  private stepBoat(b: Boat) {
    const c = cellAt(b.at), w = this.water, dep = Math.max(w.d[c], sample(w.d, b.at)), was = b.afloat; b.afloat = dep > (was ? DRAFT * 0.8 : DRAFT) && w.open[c] === 1;
    if (was !== b.afloat) { if (this.t > 1 && this.t - b.since > 0.8) { this.events.push({ type: b.afloat ? 'float' : 'ground', id: b.id, at: b.at }); this.fire('event:' + (b.afloat ? 'float' : 'ground')); } b.since = this.t; }
    const calm = this.calm, high = (b.tarn ??= sample(calm, b.at) <= DRAFT), can = (q: number) => w.d[q] > DRAFT && w.open[q] === 1 && (high || calm[q] > DRAFT);
    const g = this.terrain.height(b.at), t = b.afloat ? w.surfaceAt(b.at) - 0.02 : Math.max(g, w.open[c] === 0 ? this.deck[c] : -99) + 0.02;
    b.alt = damp(b.alt, t, 7, STEP);
    b.roll = damp(b.roll, b.afloat ? Math.sin(this.t * 1.7 + b.at[0] * 9) * 0.05 : 0.22, 4, STEP); b.pitch = damp(b.pitch, b.afloat ? Math.sin(this.t * 1.3) * 0.04 - b.v * 0.03 : 0, 4, STEP);
    const r = b.rider && this.walkers.find((x) => x.id === b.rider), steady = Math.abs(t - b.alt) < 0.05; let push = 0; // nobody steps out of a boat on a rising wave
    if (r && r.goal && b.afloat) {
      if ((b.repath -= STEP) <= 0) {
        b.repath = b.v > 0.5 ? 0.45 : 0.9; const nb = grid().nb8, e: Enter = (f, q) => {
          const d = w.d[q], o = f * 8, k = nb[o + 4] === q ? 0 : nb[o + 5] === q ? 1 : nb[o + 6] === q ? 2 : nb[o + 7] === q ? 3 : -1;
          if (k >= 0 && !(can(nb[o + (k === 0 || k === 3 ? 0 : 1)]) && can(nb[o + (k < 2 ? 2 : 3)])) && can(q)) return 9; // no squeezing past corners
          return can(q) ? (d < DRAFT * 1.8 ? 1.7 : 1) + this.bank[q] : calm[q] > DRAFT ? 9 : 30; }; // she waits where the tide will open a way, not at the nearest cliff
        b.path = findPath(c, r.goal.cell, e, 16000).cells; b.pi = 0;
      }
      push = this.sail(b, 2.7, can);
      if ((push < 0.05 || b.v < 0.6) && steady) this.tryAlight(b, r); // stopped, or nosing along a bank
    } else if (r && r.goal && steady) this.tryAlight(b, r);
    b.v = damp(b.v, push * 2.7, 2.6, STEP);
    const at0 = b.at, ok = (p: V3) => { const q = cellAt(p); return can(q) || (sample(w.d, p) > DRAFT * 0.85 && w.open[q] === 1 && (high || calm[q] > DRAFT)); };
    this.glide(b, STEP, ok);
    // Hung on a steep bank or a rock by the tide, she slides off it; nosed into one, she eases back to clear water.
    let to = -1; if (!b.afloat || (!high && calm[c] <= DRAFT)) { let lo = w.bed[c] - (high || calm[c] > DRAFT ? 0.16 : 0); for (let k = 0; k < 8; k++) { const q = grid().nb8[c * 8 + k]; if (q >= 0 && w.bed[q] < lo) { lo = w.bed[q]; to = q; } } }
    else if (push < 0.05 ? g > w.surfaceAt(b.at) - 0.1 : b.v > 0.05 && b.at === at0) to = c;
    if (to >= 0) b.at = turnToward(b.at, cellDir(to), (0.8 * STEP) / R);
    if (r && b.afloat) { const v = cellAt(b.at) * 3, cur: V3 = [w.vel[v], w.vel[v + 1], w.vel[v + 2]], q = norm(mad(b.at, cur, (0.22 * STEP) / R)); if (ok(q)) b.at = q; }
    if (r) { r.pos = b.at; r.alt = b.alt; r.dir = b.dir; }
  }
  /** Steer a vessel along its path; returns throttle 0..1. */
  private sail(b: { at: V3; dir: V3; path: number[]; pi: number }, turn: number, ok: (c: number) => boolean) {
    const p = b.path; while (b.pi < p.length - 1 && angle(b.at, cellDir(p[b.pi])) * R < 0.45) b.pi++;
    if (!p.length || !ok(p[b.pi])) return 0;
    // Aim at the farthest nearby path cell in clear water, or she pins herself against the first headland.
    let k = -1; for (let j = Math.min(p.length - 1, b.pi + 7); j >= 0 && k < 0; j--) { const to = cellDir(p[j]), n = Math.ceil((angle(b.at, to) * R) / 0.1), x = scale(tangent(cross(b.at, to), b.at), 0.012); let i = 1; for (; i <= n; i++) { const m = slerp(b.at, to, i / n); if (!ok(cellAt(add(m, x))) || !ok(cellAt(sub(m, x)))) break; } if (i > n) k = j; } if (k < 0) k = b.pi;
    const to = cellDir(p[k]), d = angle(b.at, to) * R; if (d < 0.35 && k >= b.pi) return 0;
    const want = tangent(sub(to, b.at), b.at), dd = clamp(dot(b.dir, want), -1, 1), ang = Math.acos(dd), s = dot(cross(b.dir, want), b.at) >= 0 ? 1 : -1;
    b.dir = tangent(rot(b.dir, b.at, s * Math.min(ang, turn * STEP)), b.at);
    return sat(0.25 + dd) * sat(Math.max(d, k < b.pi ? 0.3 : 0) / 0.9); // round a corner, by the way the path goes
  }
  private glide(b: { at: V3; dir: V3; v: number }, dt: number, ok: (p: V3) => boolean) {
    if (Math.abs(b.v) < 1e-3) return; for (const a of [0, 0.7, -0.7, 1.3, -1.3]) { const q = norm(mad(b.at, a ? rot(b.dir, b.at, a) : b.dir, (b.v * dt * Math.cos(a)) / R)); if (ok(q)) { b.at = q; if (a) b.v *= 0.97; b.dir = tangent(b.dir, b.at); return; } } // slide along a bank
    b.v *= 0.8; b.dir = tangent(b.dir, b.at);
  }
  /** Step ashore if there is dry ground in reach from which the goal can actually be walked to (or that is the goal). */
  private tryAlight(v: { id: string; at: V3; v: number; rider: string | null }, w: Walker) {
    if (!w.goal || this.steps % 10) return;
    const c0 = cellAt(v.at), en = this.enter(w, true); let best = -1, bs = 1e9;
    for (const c of cellsNear(v.at, 1.55)) {
      if (this.block[c] || this.wetAt(c) > WADE * 0.6 || this.sunlit(cellDir(c))) continue; if ('afloat' in v && this.water.open[c] && this.floorAt(c) < this.sea + this.water.eta[c] - 0.03) continue; // a trough between two waves is not dry land
      if (Math.abs(this.floorAt(c) - w.alt) > 0.55) continue;
      if ('freed' in v) { let wall = false; for (let i = 1; i < 10 && !wall; i++) wall = this.floorAt(cellAt(slerp(v.at, cellDir(c), i / 10))) > Math.max(w.alt, this.floorAt(c)) + 0.45; if (wall) continue; } // nor does anyone jump a cliff to get to the far side of it
      const d = angle(cellDir(c), w.goal.at) * R; if (d < bs) { bs = d; best = c; }
    }
    if (best < 0) return;
    const p = findPath(best, w.goal.cell, en, 24000, w.goal.target ? REACH * 0.85 : 0);
    const end = p.cells[p.cells.length - 1];
    // Short of the goal, she only steps out if that brings her nearer to it than the boat has.
    const left = angle(cellDir(end), w.goal.at) * R; if (!p.reached && (left > 1.2 || left > angle(cellDir(c0), w.goal.at) * R)) return;
    v.rider = null; if ('afloat' in v) v.v = 0; w.vessel = null; w.state = 'hop'; w.t = 0; w.hopFrom = w.pos; w.hopTo = cellDir(best); w.hopT = 0; w.path = []; w.repath = 0;
    this.events.push({ type: 'alight', who: w.id, id: v.id, at: w.pos }); this.fire('event:alight');
  }
  private stepWhale(h: Whale) {
    const w = this.water, c = cellAt(h.at); let dep = Math.max(sample(w.d, h.at), w.d[c]); h.t += STEP;
    if (w.d[c] < 0.05) for (let k = 0; k < 8; k++) { const q = grid().nb8[c * 8 + k]; if (q >= 0) dep = Math.max(dep, w.d[q]); } // a nose against a cliff is not a stranding
    const was = h.stranded; h.stranded = dep < (was ? WHALE_DRAFT : WHALE_DRAFT * 0.72);
    if (was && !h.stranded) { this.events.push({ type: h.freed ? 'float' : 'freed', id: h.id, at: h.at }); this.fire('event:' + (h.freed ? 'float' : 'freed')); h.freed = true; }
    if (!was && h.stranded) { this.events.push({ type: 'strand', id: h.id, at: h.at }); this.fire('event:strand'); }
    // He never follows a wave up to where a calm high tide could not fetch him back (unless he began there).
    const calm = this.calm, high = sample(calm, h.at) <= WHALE_DRAFT + 0.04, safe = (q: number) => high || calm[q] > WHALE_DRAFT + 0.12; let push = 0;
    if (!h.stranded) {
      if ((h.repath -= STEP) <= 0) { h.repath = 0.6; const e: Enter = (_f, q) => (w.d[q] > WHALE_DRAFT && w.open[q] && safe(q) ? (w.d[q] < 0.7 ? 1.6 : 1) : 0); h.path = findPath(c, cellAt(this.moon.dir), e).cells; h.pi = 0; }
      push = this.sail(h, 1.7, (q) => w.d[q] > WHALE_DRAFT * 0.95 && safe(q));
    }
    h.v = damp(h.v, push * 2.9, 1.1, STEP); const from = h.at; this.glide(h, STEP, (p) => w.d[cellAt(p)] > WHALE_DRAFT * 0.8 && (high || sample(calm, p) > WHALE_DRAFT + 0.04));
    // Pressed to the corner of a cliff, he noses round it; nosed up against a bank while the water drains, he backs off it.
    if (h.at === from && push > 0.05) { const i = h.path.indexOf(c); if (i < 0) h.repath = 0; else h.at = turnToward(h.at, cellDir(h.path[Math.min(i + 1, h.path.length - 1)]), (1.2 * STEP) / R); }
    else if (!h.stranded && push < 0.05 && dep < WHALE_DRAFT * 1.2) { let to = c; for (let k = 0; k < 8; k++) { const q = grid().nb8[c * 8 + k]; if (q >= 0 && w.open[q] && w.d[q] > w.d[to] + 0.02) to = q; } h.at = turnToward(h.at, cellDir(to), (0.9 * STEP) / R); }
    const g = this.terrain.height(h.at), r = h.rider && this.walkers.find((x) => x.id === h.rider), s = w.surfaceAt(h.at);
    h.alt = damp(h.alt, h.stranded ? Math.max(g, s - 0.35) : Math.max(Math.min(g, s - 0.3), s - (r ? 0.18 : 0.3) + Math.sin(h.t * 0.9) * 0.04), 3, STEP);
    if ((h.breath -= STEP) <= 0) { h.breath = 6 + 5 * hash(this.steps); this.events.push({ type: 'breach', id: h.id, at: h.at }); }
    if (r) { r.pos = h.at; r.alt = h.alt + 0.42; r.dir = h.dir; if (r.goal) this.tryAlight(h, r); }
  }

  /** The lowest the sea can lie anywhere under this chapter's moon, less a slosh and a wade: ground deeper than this is never dry, and nobody plans to walk it. */
  private get ebb() { if (this.ebb_ !== undefined) return this.ebb_; const d = this.def, n = this.moon.range[1]; return (this.ebb_ = d.ice || d.flora ? -99 : this.sea - 0.5 * (this.amp * (n < 0.5 ? lerp(0.45, 1, n * 2) : lerp(1, 1.75, n * 2 - 1)) + (this.sun?.amp ?? 0)) - WADE - 0.12); }
  private ebb_?: number;
  private enter(w: Walker, strict: boolean): Enter {
    const scorch = !!this.sun?.scorch, slope = SLOPE, D = grid().dir, ebb = this.ebb;
    return (a, b, dist) => {
      if (this.block[b]) return 0;
      const fa = this.floorAt(a), fb = this.floorAt(b), dyn = this.dyn[a] | this.dyn[b], rise = fb - fa;
      if (fb < ebb && !this.dyn[b]) return 0;
      if ((rise > 0 ? rise : -rise * 0.8) > slope * dist + 0.03) { if (!strict && (dyn || this.def.ice || this.wetAt(b) > WADE)) return this.def.ice ? 70 : 12; return 0; } // over ice there is usually a way round: she takes it rather than wait under a cliff
      const wet = this.wetAt(b); let k = 1 + (rise > 0 ? rise / dist : 0) * 0.8;
      if (wet > WADE) { if (strict) return 0; k += 5 + wet * 26; } else if (wet > 0.03) k += 0.6;
      if (scorch && this.sunlit([D[b * 3], D[b * 3 + 1], D[b * 3 + 2]])) { if (strict) return 0; k += 5; }
      return k;
    };
  }
  /** Can she take this step this instant? */
  private free(w: Walker, a: number, b: number) {
    if (this.block[b] || this.wetAt(b) > WADE * 0.85) return false; const rise = this.floorAt(b) - this.floorAt(a), r = Math.max(0.2, angle(cellDir(a), cellDir(b)) * R); // never stricter than the planner, whose diagonal steps are longer
    if (rise > SLOPE * r + 0.05 || -rise > SLOPE * r * 1.25 + 0.05) return false;
    return !(this.sun?.scorch && this.sunlit(cellDir(b)));
  }

  private stepWalker(w: Walker) {
    w.t += STEP; if (w.vessel) { w.state = 'aboard'; w.v = 0; w.wet = 0; return; }
    let c = cellAt(w.pos), wet = this.wetAt(c);
    // Brushing past a wall is not standing on top of it: she stays with the ground beside it.
    if (w.state !== 'swim' && w.state !== 'hop' && this.water.bed[c] - w.alt > 0.45 && this.deck[c] <= this.water.bed[c]) { const nb = grid().nb8, c0 = c; let bd = 9; for (let k = 0; k < 8; k++) { const q = nb[c0 * 8 + k]; if (q < 0 || this.block[q] || Math.abs(this.floorAt(q) - w.alt) > 0.35) continue; const d = angle(w.pos, cellDir(q)); if (d < bd) { bd = d; c = q; } } if (c !== c0) { wet = this.wetAt(c); w.pos = norm(slerp(w.pos, cellDir(c), 0.06)); } }
    // Cutting the corner of a deep cell between two shallow ones is not falling in: count the path cell under her other foot.
    const ledge = (q: number) => wet <= WADE && w.state !== 'aboard' && w.state !== 'hop' && this.floorAt(q) < w.alt - 0.3; // (a dry shelf far below her feet counts as deep: from there she could never climb back)
    if ((wet > WADE || ledge(c)) && w.state !== 'swim') for (let k = Math.max(0, w.pi - 1); k <= w.pi + 6 && k < w.path.length; k++) { const q = w.path[k], d = this.wetAt(q); if (d <= WADE && Math.abs(this.floorAt(q) - w.alt) < 0.3 && angle(w.pos, cellDir(q)) * R < (wet > WADE ? 0.17 : 0.14)) { c = q; wet = d; break; } }
    // Nor is putting a foot over the lip of a cliff, while there is still cliff under the other one.
    if ((wet > WADE && w.state !== 'swim' && w.state !== 'hop' && w.alt > this.water.surf[c] + 0.3) || ledge(c)) { const nb = grid().nb8, c0 = c; let bd = wet > WADE ? 0.24 : 0.14; for (let k = 0; k < 8; k++) { const q = nb[c0 * 8 + k]; if (q < 0 || this.wetAt(q) > WADE || Math.abs(this.floorAt(q) - w.alt) > 0.4) continue; const d = angle(w.pos, cellDir(q)) * R; if (d < bd) { bd = d; c = q; wet = this.wetAt(q); } } }
    w.wet = wet;
    if (w.state === 'hop') {
      w.hopT = Math.min(1, w.hopT! + STEP / 0.55); w.pos = norm(slerp(w.hopFrom!, w.hopTo!, w.hopT)); w.dir = tangent(sub(w.hopTo!, w.hopFrom!), w.pos);
      w.alt = lerp(w.alt, this.footing(w.pos), 0.14) + Math.sin(w.hopT * Math.PI) * 0.03; if (w.hopT >= 1) this.set(w, 'idle'); return;
    }
    const foot = c === cellAt(w.pos) ? this.footing(w.pos) : this.floorAt(c); // (the other foot carries her)
    if (w.state !== 'swim' && wet > SWIM) {
      this.set(w, 'swim'); w.path = []; w.repath = 0; this.events.push({ type: 'swim', who: w.id, at: w.pos }); this.fire('event:swim');
      if (w.flame) { w.flame = false; this.events.push({ type: 'lantern-out', who: w.id, at: w.pos }); this.fire('event:lantern-out'); }
    }
    if (w.state === 'swim') return this.swim(w, c, wet);
    w.alt = damp(w.alt, foot, 16, STEP);
    if (w.state === 'light' || w.state === 'crank') { w.v = 0; if (w.t > (w.state === 'light' ? 0.9 : 1.1)) this.act(w); return; }

    // The sea (or the noon sun) comes for her: step back to safe ground.
    const burn = this.sunlit(w.pos); w.sun = burn ? w.sun + STEP : Math.max(0, w.sun - STEP * 2);
    if ((wet > WADE || (burn && w.sun > 0.35)) && w.state !== 'flee') {
      const p = flood(c, (a, b) => !this.block[b] && Math.abs(this.floorAt(b) - this.floorAt(a)) < 0.3 && this.wetAt(b) < SWIM * 1.2, (q) => q !== c && !this.sunlit(cellDir(q)) && this.wetAt(q) === 0 && this.floorAt(q) > foot + (burn ? -9 : wet + 0.07))
        ?? flood(c, (a, b) => !this.block[b] && Math.abs(this.floorAt(b) - this.floorAt(a)) < 0.3 && this.wetAt(b) < SWIM * 1.2, (q) => q !== c && this.wetAt(q) < 0.02 && !this.sunlit(cellDir(q)));
      if (p) { w.path = p; w.pi = 0; this.set(w, 'flee'); if (this.t - w.startled > 4) { this.events.push({ type: burn ? 'scorch' : 'flee', who: w.id, at: w.pos }); this.fire(burn ? 'event:scorch' : 'event:flee'); } w.startled = this.t; }
    }
    if (w.state === 'flee') {
      if (w.pi >= w.path.length - 1 || w.t > 6) { this.set(w, w.goal ? 'wait' : 'idle'); w.repath = 0.35; w.path = []; w.reach = false; }
      else { this.follow(w, w.speed * 1.05, () => true, 2); return; }
    }
    const g = w.goal; if (!g) { w.v = 0; if (w.state !== 'idle') this.set(w, 'idle'); this.fire('idle'); return; }

    // Moving targets: vessels drift.
    if (g.target) { const e = this.entityAt(g.target); if (e && angle(e, g.at) * R > 0.15) { g.at = [...e] as V3; g.cell = cellAt(e); } }
    const near = angle(w.pos, g.at) * R, vessel = g.target && (this.boats.find((b) => b.id === g.target) ?? this.whales.find((b) => b.id === g.target));
    if (vessel && near < (('freed' in vessel) ? 1.75 : w.state === 'wait' ? 1.8 : 1.15) /* she can always get back in from as far as she can step out */ && !vessel.rider && Math.abs(vessel.alt - w.alt) < 0.75 && !('freed' in vessel && vessel.stranded)) {
      vessel.rider = w.id; w.vessel = vessel.id; w.goal = null; this.set(w, 'aboard'); vessel.path = []; this.events.push({ type: 'board', who: w.id, id: vessel.id, at: w.pos }); this.fire('event:board'); this.fire('boarded'); return;
    }
    const iced = !!g.target && this.lamps.some((l) => l.id === g.target && !l.lit && this.water.open[l.cell] === 0 && this.deck[l.cell] > l.ground + Math.min(l.h, 0.5)); // its flame is under the ice: she stands over it and waits
    if (iced && near < REACH) this.fire('event:iced');
    if (g.target && !vessel && !iced && near < REACH && Math.abs(this.floorAt(g.cell) - w.alt) < 0.5) {
      const l = this.lamps.find((x) => x.id === g.target), s = this.sluices.find((x) => x.id === g.target), o = this.walkers.find((x) => x.id === g.target);
      if (l && !l.lit && this.saved(l)) { w.dir = tangent(sub(g.at, w.pos), w.pos); this.fire('event:saving'); return this.done(w); }
      w.dir = tangent(sub(g.at, w.pos), w.pos); w.v = 0;
      if ((l && ((!l.lit && w.flame) || (l.lit && !w.flame))) || (g.target === 'hearth' && !w.flame) || (o && !w.flame && o.flame)) return this.set(w, 'light');
      if (s) return this.set(w, 'crank');
      return this.done(w);
    }
    if (!g.target && near < 0.16) return this.done(w);

    if ((w.repath -= STEP) <= 0) {
      w.repath = 0.34; const ledge = near < REACH && Math.abs(this.floorAt(g.cell) - w.alt) >= 0.5; // beside it but too far below: keep climbing
      const p = findPath(c, g.cell, this.enter(w, false), 24000, g.target && !ledge ? REACH * 0.7 : 0);
      w.path = p.cells; w.pi = 0; w.reach = p.reached;
    }
    // Look a couple of cells ahead; stop dry-shod at the edge.
    const P = w.path, need = w.state === 'wait' ? (w.t < 0.5 ? 99 : 5) : 2; let ahead = need < 99, prev = w.pi > 0 ? P[w.pi - 1] : c;
    for (let k = w.pi, m = 0; ahead && k < P.length && m < need; k++) { if (P[k] === c) continue; if (!this.free(w, prev, P[k])) { ahead = false; break; } prev = P[k]; m++;
      if (need === 5 && this.rafts.some((r) => r.cells.includes(P[k]) && !r.cells.includes(c))) break; } // a raft she can step onto is far enough: past it there is only water, and she would wait at its edge for ever
    if (P.length <= 1 || !ahead) {
      w.v = damp(w.v, 0, 14, STEP);
      if (P.length > 1) w.dir = turnTan(w.dir, tangent(sub(cellDir(P[Math.min(P.length - 1, w.pi + 2)]), w.pos), w.pos), w.pos, 5 * STEP);
      if (P.length === 1 && w.reach && !g.target && near < 0.5) return this.done(w);
      if (w.state !== 'wait') { this.set(w, 'wait'); if (this.t - w.startled > 3 && this.t - w.waited > 4) { w.waited = this.t; this.events.push({ type: 'wait', who: w.id, at: w.pos }); } this.fire('event:wait'); }
      return;
    }
    if (w.state !== 'walk') this.set(w, 'walk');
    this.follow(w, w.speed * (wet > 0.03 ? 0.72 : 1), (a, b) => this.free(w, a, b), 6);
    if (w.pi >= P.length - 1 && !g.target && angle(w.pos, cellDir(P[P.length - 1])) * R < 0.12) this.done(w);
  }
  private follow(w: Walker, speed: number, ok: (a: number, b: number) => boolean, look: number) {
    const P = w.path; while (w.pi < P.length - 1 && angle(w.pos, cellDir(P[w.pi])) * R < 0.13) w.pi++;
    let k = Math.min(w.pi, P.length - 1);
    // String-pull: aim at the farthest nearby path cell in clear line of sight.
    for (let j = Math.min(P.length - 1, w.pi + look); j > w.pi; j--) {
      const to = cellDir(P[j]), n = Math.ceil((angle(w.pos, to) * R) / 0.12); let clear = true, prev = cellAt(w.pos);
      for (let i = 1; i <= n && clear; i++) { const q = cellAt(slerp(w.pos, to, i / n)); if (q !== prev) { if (!ok(prev, q)) clear = false; prev = q; } }
      if (clear) { k = j; break; }
    }
    const to = cellDir(P[k]), d = angle(w.pos, to) * R; if (d < 1e-3) { w.pi = Math.min(P.length - 1, w.pi + 1); return; }
    const want = tangent(sub(to, w.pos), w.pos); w.dir = turnTan(w.dir, want, w.pos, 9 * STEP);
    const align = sat(dot(w.dir, want) * 1.4 - 0.2); w.v = damp(w.v, speed * (0.25 + 0.75 * align), 8, STEP);
    const mv = Math.min(d, w.v * STEP); w.pos = norm(mad(w.pos, want, mv / R)); w.dir = tangent(w.dir, w.pos);
    w.stride += mv; if (w.stride > 0.42) { w.stride = 0; w.steps++; const c = cellAt(w.pos); this.events.push({ type: 'step', who: w.id, at: w.pos, ground: this.groundKind(w, c) }); }
  }
  private groundKind(w: Walker, c: number) {
    if (this.water.open[c] === 0) return 'ice' as const; if (w.wet > 0.02) return 'wet' as const; if (this.deck[c] > this.water.bed[c]) return 'wood' as const;
    const p: Paint = [0, 0, 0, 0], h = this.terrain.height(w.pos, p); return p[3] > 0.5 ? 'snow' as const : p[0] > 0.4 || p[1] > 0.4 ? 'stone' as const : h < 0.22 ? 'sand' as const : 'grass' as const;
  }
  private swim(w: Walker, c: number, wet: number) {
    const s = this.water.surfaceAt(w.pos); w.alt = damp(w.alt, s - 0.2, 6, STEP); w.v = 0.8;
    if ((w.repath -= STEP) <= 0 || !w.path.length) { w.repath = 0.6; w.path = flood(c, (_a, b) => !this.block[b] && this.floorAt(b) - s < 0.4 /* not through a wall */, (q) => this.wetAt(q) < 0.05 && this.floorAt(q) - s < 0.35, 12000) ?? []; w.pi = 0; }
    const v = c * 3, cur: V3 = [this.water.vel[v], this.water.vel[v + 1], this.water.vel[v + 2]]; let d: V3 = scale(cur, 0.4);
    const P = w.path; while (w.pi < P.length - 1 && angle(w.pos, cellDir(P[w.pi])) * R < 0.2) w.pi++;
    if (P.length) { const to = tangent(sub(cellDir(P[Math.min(P.length - 1, w.pi + 1)]), w.pos), w.pos); d = add(d, scale(to, 1.25)); w.dir = turnTan(w.dir, to, w.pos, 3 * STEP); }
    const open = (x: V3) => !this.block[cellAt(x)] && this.floorAt(cellAt(x)) < s + 0.4, q = norm(mad(w.pos, d, STEP / R)); if (open(q)) w.pos = q;
    // Round the corner of a wall by the middle of the channel; one stroke may carry her past the very point where two corners meet.
    else snag: for (const e of [P[w.pi], P[w.pi - 1], c]) if (e !== undefined && angle(w.pos, cellDir(e)) * R > 0.02) { const z = tangent(sub(cellDir(e), w.pos), w.pos); for (let k = 1; k < 7; k++) { const x = norm(mad(w.pos, z, k * STEP / R)); if (open(x)) { w.pos = x; break snag; } } }
    if (wet < SWIM * 0.6) { this.set(w, 'idle'); w.path = []; w.repath = 0; this.events.push({ type: 'ashore', who: w.id, at: w.pos }); this.fire('event:ashore'); if (w.goal?.target && this.lamps.some((l) => l.id === w.goal!.target && !l.lit) && !w.flame) this.call(w.goal.target, w.id); }
  }
  private set(w: Walker, s: Walker['state']) { w.state = s; w.t = 0; }
  private done(w: Walker) {
    const g = w.goal; this.events.push({ type: 'arrive', who: w.id, at: w.pos }); if (g?.target) { this.fire('near:' + g.target); this.fire('near'); }
    w.goal = g?.then ?? null; w.path = []; w.repath = 0; w.v = 0; this.set(w, 'idle');
  }
  /** Finish a lighting / cranking gesture. */
  private act(w: Walker) {
    const id = w.goal?.target, l = this.lamps.find((x) => x.id === id), s = this.sluices.find((x) => x.id === id);
    if (w.state === 'crank' && s) { s.open = !s.open; this.events.push({ type: 'sluice', id: s.id, at: s.at, open: s.open }); this.fire('event:sluice'); this.fire('sluice:' + s.id); }
    else if (l && !l.lit && w.flame) { l.lit = true; l.t = this.t; this.events.push({ type: 'light', id: l.id, at: l.at }); this.fire('lamp:' + l.id); this.fire('lamps:' + this.litCount); this.fire('lamp'); }
    else if (!w.flame) { w.flame = true; this.events.push({ type: 'lantern-lit', who: w.id, at: w.pos }); this.fire('event:lantern-lit'); }
    this.done(w);
  }
  private stepLamps() {
    let all = this.lamps.length > 0;
    for (const l of this.lamps) {
      l.glow = damp(l.glow, l.lit ? 1 : 0, l.lit ? 3 : 7, STEP);
      if (l.lit && this.water.open[l.cell] && this.water.bed[l.cell] + this.water.d[l.cell] > l.ground + l.h) { l.lit = false; this.events.push({ type: 'douse', id: l.id, at: l.at }); this.fire('event:douse'); }
      all &&= l.lit;
    }
    if (this.complete) { this.completeT += STEP; return; }
    const f = this.def.finish;
    if (all) this.fire('all-lit');
    if (all && (!f || this.walkers.filter((w) => !f.who || w.id === f.who).every((w) => angle(w.pos, f.at) * R < (f.r ?? 0.8)))) { this.complete = true; this.events.push({ type: 'complete' }); this.fire('complete'); }
  }

  // ---------------------------------------------------------------- story
  private fire(k: string) {
    if (k === 'idle' || (this.happened.has(k) && !k.startsWith('event:'))) return; this.happened.add(k);
    for (let i = 0; i < this.beats.length; i++) if (this.beats[i].on === k) { const b = this.beats.splice(i--, 1)[0]; this.queued.push({ t: this.t + (b.after ?? 0), b }); }
  }
  /** True once any trigger of this name has fired (used by hints and bots). */
  has(k: string) { return this.happened.has(k); }
  private stepBeats() {
    if (this.steps % 6) return;
    for (let i = 0; i < this.beats.length; i++) {
      const b = this.beats[i], [k, v] = [b.on.slice(0, b.on.indexOf(':')), b.on.slice(b.on.indexOf(':') + 1)]; let hit = false;
      if (k === 'time') hit = this.t >= +v; else if (k === 'idle') hit = this.idle >= +v && !this.complete;
      else if (k === 'at') { const [la, lo, r] = v.split(',').map(Number), p = ll(la, lo); hit = this.walkers.some((w) => angle(w.pos, p) < r * DEG); }
      if (hit) { this.beats.splice(i--, 1); this.queued.push({ t: this.t + (b.after ?? 0), b }); }
    }
    for (let i = 0; i < this.queued.length; i++) if (this.queued[i].t <= this.t) {
      const { b } = this.queued.splice(i--, 1)[0];
      if (b.say) this.events.push({ type: 'say', lines: typeof b.say === 'string' ? [b.say] : b.say });
      if (b.hint) this.events.push({ type: 'hint', text: b.hint, until: b.until });
      if (b.look) { const at = typeof b.look.at === 'string' ? this.entityAt(b.look.at) : b.look.at; if (at) this.events.push({ type: 'look', at, zoom: b.look.zoom, secs: b.look.secs }); }
    }
  }
}

const rot = (v: V3, axis: V3, a: number): V3 => { const c = Math.cos(a), s = Math.sin(a), d = dot(v, axis) * (1 - c), x = cross(axis, v); return [v[0] * c + x[0] * s + axis[0] * d, v[1] * c + x[1] * s + axis[1] * d, v[2] * c + x[2] * s + axis[2] * d]; };
const rotY = (v: V3, a: number): V3 => rot(v, [0, 1, 0], a);
const turnTan = (d: V3, want: V3, n: V3, max: number): V3 => { const a = Math.acos(clamp(dot(d, want), -1, 1)); if (a <= max) return want; return tangent(rot(d, n, (dot(cross(d, want), n) >= 0 ? 1 : -1) * max), n); };
const hash = (n: number) => rng(n)();
function cellsNear(p: V3, dist: number): number[] {
  const g = grid(), out: number[] = [], seen = new Set<number>(), q = [cellAt(p)]; seen.add(q[0]);
  while (q.length) { const c = q.shift()!; if (angle(cellDir(c), p) * R > dist) continue; out.push(c); for (let k = 0; k < 8; k++) { const n = g.nb8[c * 8 + k]; if (n >= 0 && !seen.has(n)) { seen.add(n); q.push(n); } } }
  return out;
}
export { P2 };
