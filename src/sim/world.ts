// The whole game, minus eyes and ears. Deterministic at a fixed 1/60 s step; no DOM, no clocks, no Math.random.
import { CELLS, R, cellAt, cellDir, cellsWithin, grid, sample } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, damp, dot, go, lerp, ll, mad, norm, rng, sat, scale, slerp, smooth, sub, tangent, turnToward } from '../core/math.ts';
import { Enter, LEVEL, Land, Way, findPath, flood, footstep } from './path.ts';
import { Paint, Terrain, polyline } from './terrain.ts';
import type { Age, Beat, GameEvent, LevelDef, WalkerDef } from './types.ts';
import { DRY, P2, Water } from './water.ts';

export const STEP = 1 / 60;
export const WADE = 0.11;      // she will walk through this much water
export const FORD = WADE * 0.9;       // the deepest step she still takes: up to here it is wet sand, beyond it is water, and so it is drawn
export const PLAN = WADE * 0.8;       // …but she sets out only through this much: whoever plans must be stricter than whoever steps, or she stands for ever before a puddle
const SWIM = 0.34;             // deeper than this and it takes her
const SLOPE = 1.35;            // steepest climb, rise over run (a toy planet has toy hills)
const REACH = 0.62;            // arm's length, world units
const DRAFT = 0.17;            // water a boat needs
const ROW = 1.35;              // her pace at the oars
const WHALE_DRAFT = 0.5, FETCH = WHALE_DRAFT + 0.12; // …and he; and how deep a calm high tide has to be to fetch him back
const HULL = 0.75, BACK = 1.1; // how far below her feet what carries her may lie when she gets on: a boat, or he (she gets off him onto what is so much higher, and has to be able to come back)
const NODECK = -99;
const HEAD = 1.24; // from the middle of him to the hand of whoever scratches his nose
const BODY = [-1.25, -0.85, -0.45, 0, 0.45, 0.85, 1.25]; // along the whale, tail to nose
const GASP = 1.6;              // a flame lives this long under a passing wave…
const FRESH = 3.2;             // …and a new one at least this long: whoever has opened the way to it is to see it burn before the sea has it back
const CLEAR = 0.8;             // the wick has to have been out of the water this long before she holds a light to it
const LOOK = 4000;             // cells one walker may look at in a step while she thinks about her way

/** Where she is going. `then`: what she was really sent for, while she turns aside: for fire, to a wheel, or to what will carry her there. */
export interface Errand { at: V3; cell: number; target?: string; then?: Errand; /** how the wheel is meant to stand when she has been there: two who are sent to the same one do not undo each other's work */ turn?: boolean; /** to the wheel at the other end of a court, with nobody there to open her door (World.beyond): she goes round */ round?: boolean }
export interface Walker {
  id: string; age: Age; pos: V3; dir: V3 /* heading, tangent */; alt: number; speed: number; v: number;
  state: 'idle' | 'walk' | 'wait' | 'flee' | 'swim' | 'light' | 'aboard' | 'crank' | 'hop' | 'sit';
  flame: boolean; t: number /* time in state */; stride: number; wet: number; sun: number;
  goal: null | Errand;
  /** what the gesture under her hands is for, wherever she is sent meanwhile */ doing: string | null;
  /** s the water has stood deeper than she can stand in */ under?: number;
  /** the sea has put her light out, and nobody has sent her anywhere since */ out?: boolean;
  path: number[]; pi: number; repath: number; vessel: string | null; hopFrom?: V3; hopTo?: V3; hopT?: number; steps: number; reach: boolean; startled: number; waited: number;
  /** the way she is on was dry from end to end, when last seen */ sure: number; /** her last good look round, for a way and for a fire */ looked: number; fire: number; /** the cell that carries her */ on: number; /** when she last came out of the water */ dried: number; /** when she last looked about for a boat or for him */ hailed: number; /** steps she has been rubbing against a wall while running from the water */ rub: number; /** sent somewhere, and has not yet been told that it cannot be done */ asked: boolean; /** what she got out of short of where she was going, how high it lay, and where that was: it would only set her down in the same place again, as long as the sea stands as it does */ off: { id: string; alt: number; cell: number } | null;
}
export interface Lamp { id: string; at: V3; cell: number; ground: number; h: number; lit: boolean; glow: number; kind: string; t: number; /** s the sea has stood over the wick while it burned */ gasp: number; /** when the wick was last under water */ under: number; /** the open sea comes to it */ low?: boolean }
export interface Boat { id: string; at: V3; dir: V3; alt: number; afloat: boolean; roll: number; pitch: number; v: number; rider: string | null; path: number[]; pi: number; repath: number; /** when it last floated or grounded */ since: number; /** began above the tide, in water of its own */ tarn?: boolean; /** seconds at the oars since she last lay still */ trip: number; /** when it was last said that she lies dry */ told: number; /** s she has had somebody in her who wants to get on, and has got no further than `mark` */ rest: number; mark: V3 }
export interface Raft { id: string; at: V3; cells: number[]; alt: number; base: number; max: number; r: number; dir: V3; long: number }
export interface Bloom { id: string; pts: V3[]; hs: number[]; cells: { c: number; h: number }[]; open: number; angle: number; mid: V3; w: number; solid: boolean }
export interface Sluice { id: string; at: V3; cell: number; cells: number[]; open: boolean; k: number; closed: number; openH: number; from: V3; to: V3 }
/** How her walk is going: `best` the shortest way left so far and `t` when that was, `turns` how often she has turned to a longer one, `care` until when she goes cell by cell, `halt` until when she has given it up, `book` the cell that she leaves by the middle; `swell` how far the sea beside it still swings about the height where it will come to rest. */
interface Toil { asked: number; stay: boolean; swell: number; t: number; best: number; turns: number; turned: number; mark: number; bogs: number; fresh: boolean; care: number; halt: number; book: number }
export interface Whale { /** where he comes to lie when all is done */ berth?: number; id: string; at: V3; dir: V3; alt: number; v: number; stranded: boolean; freed: boolean; rider: string | null; /** there is dry ground before him from which she could go on, and he makes for it */ shore?: boolean; path: number[]; pi: number; repath: number; breath: number; t: number; /** began above the tide, in water of its own */ tarn?: boolean; /** until when he counts as having rock at his cheeks */ tight: number; /** cut off by low water: which way there is most of it */ lay?: V3; /** he goes backwards, if his way lies behind him */ back: boolean; /** and is doing so */ aft?: boolean; /** s he has had somewhere to go and got no further than `mark` */ held: number; mark: V3; /** let past what has held him, until when */ slip?: number; /** as in Boat */ rest: number }

/** The last ground that was worked out. It never changes, and a chapter begun from the title or begun again stands on the same. */
let last: { def: LevelDef; t: Terrain; g: Float32Array } | null = null;
export class World {
  readonly def: LevelDef; readonly terrain: Terrain; readonly water: Water;
  readonly ground: Float32Array;       // untouched terrain height per cell
  readonly deck = new Float32Array(CELLS).fill(NODECK);  // dynamic walkable surfaces: rafts, blossoms, ice
  readonly dyn = new Uint8Array(CELLS); // cells that sometimes carry a deck
  readonly block = new Uint8Array(CELLS);
  readonly cold = new Float32Array(CELLS); private born = new Float32Array(CELLS).fill(-99) /* when it froze, or let go again */;
  t = 0; steps = 0; sea: number; amp: number;
  /** `held`: she is in somebody's hand, who says so every frame. She closes the last bit of the way about twice as briskly then; nothing else changes. */
  moon: { dir: V3; target: V3; near: number; nearTarget: number; av: number; vel: V3; range: [number, number]; held: boolean; /** (the hand's) where she is drawn, while the sea is still coming after her: `dir` is the one the sea feels, but a shadow that is seen is a shadow */ seen?: V3 | null };
  sun: { dir: V3; amp: number; scorch: boolean; drift: number; shade: { at: V3; r: number }[] } | null;
  walkers: Walker[]; lamps: Lamp[]; boats: Boat[]; rafts: Raft[]; blooms: Bloom[]; sluices: Sluice[]; whales: Whale[];
  hearth: V3 | null; complete = false; completeT = 0; idle = 0; active = 0;
  events: GameEvent[] = [];
  /** Story beats still waiting. */
  beats: Beat[]; private queued: { t: number; b: Beat; /** when its moment came */ t0: number }[] = [];
  /** A line is on its way but has not been spoken yet. */
  get pending() { return this.queued.some((q) => !!q.b.say); }
  private happened = new Set<string>();
  /** Until then (in `t`) the story is speaking of the dashed ring of low water, and the picture is to show it: see `Beat.ring`. */
  ring = -9;
  frozenCount = 0;

  constructor(def: LevelDef) {
    this.def = def;
    if (last?.def !== def) { const t = new Terrain(def.seed, def.floor?.h, def.floor?.amp, def.floor?.freq); def.terrain(t); last = { def, t, g: t.cells() }; } this.terrain = last.t; this.ground = last.g;
    this.water = new Water(this.ground);
    this.sea = def.sea ?? 0; this.amp = def.tide ?? 0.75;
    const near = def.moon.near ?? 0.5;
    this.moon = { dir: [...def.moon.at] as V3, target: [...def.moon.at] as V3, near, nearTarget: near, av: 0, vel: [0, 0, 0], range: def.moon.range ?? [0.5, 0.5], held: false };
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
    this.lamps = def.lamps.map((l) => ({ id: l.id, at: l.at, cell: cellAt(l.at), ground: this.terrain.height(l.at), h: l.h ?? 0.42, lit: !!l.lit, glow: l.lit ? 1 : 0, kind: l.kind ?? 'post', t: 0, gasp: 0, under: -99, low: l.low }));
    this.boats = (def.boats ?? []).map((b) => ({ id: b.id, at: [...b.at] as V3, dir: b.heading ? tangent(sub(b.heading, b.at), b.at) : tangent([0.3, 1, 0.2], b.at), alt: this.surfaceOr(b.at), afloat: false, roll: 0.2, pitch: 0, v: 0, rider: null, path: [], pi: 0, repath: 0, since: -9, trip: 0, told: -99, rest: 0, mark: b.at as V3 }));
    this.whales = (def.whales ?? []).map((w) => ({ id: w.id, at: [...w.at] as V3, dir: w.heading ? tangent(sub(w.heading, w.at), w.at) : tangent([0, 1, 0.1], w.at), alt: this.surfaceOr(w.at), v: 0, stranded: true, freed: false, rider: null, path: [], pi: 0, repath: 0, breath: 3, t: 0, tight: -9, back: false, held: 0, mark: w.at, rest: 0 }));
    this.walkers = def.walkers.map((w) => this.person(w));
    this.land = { bed: this.water.bed, d: this.water.d, open: this.water.open, deck: this.deck, block: this.block, dyn: this.dyn, slope: SLOPE, wade: PLAN, ebb: this.ebb, ice: !!def.ice, top: this.sea + this.most + 0.12, sunlit: this.sun?.scorch ? (c) => this.baked(c) : null };
    if (this.boats.length || this.whales.length) void this.calm; if (this.whales.length) void this.clear; // (worked out here, not in the middle of somebody's first stroke)
    this.beats = def.beats.slice();
    this.fire('start');
  }
  private person(w: WalkerDef): Walker {
    const SPD: Record<Age, number> = { child: 1.75, youth: 2.05, woman: 1.95, elder: 1.6, old: 1.05 };
    return { id: w.id, age: w.age, pos: [...w.at] as V3, dir: tangent(this.def.moon.at, w.at), alt: this.terrain.height(w.at), speed: w.speed ?? SPD[w.age], v: 0, state: 'idle', flame: w.flame ?? w.id === 'ebba',
      t: 0, stride: 0, wet: 0, sun: 0, goal: null, path: [], pi: 0, repath: 0, vessel: null, steps: 0, reach: true, startled: -9, waited: -9, doing: null, sure: -9, looked: -9, fire: 0, on: -1, dried: -99, hailed: -99, rub: 0, asked: false, off: null };
  }
  /** Somebody arrives: Flora in the finale, or whoever `after` brings in when a chapter is over. */
  join(w: WalkerDef) { if (!this.walkers.some((x) => x.id === w.id)) this.walkers.push(this.person(w)); }
  dispose() { this.water.dispose(); }

  // ---------------------------------------------------------------- queries
  /** Tidal amplitude at the moon's present distance. near 0 → ×0.45, 0.5 → ×1, 1 → ×1.75 */
  get pull() { const n = this.moon.near; return this.amp * (n < 0.5 ? lerp(0.45, 1, n * 2) : lerp(1, 1.75, n * 2 - 1)) * (1 - this.recede * 0.72); }
  /** The most that moon and sun together can lift it in this chapter. */
  private get most() { const n = this.moon.range[1]; return this.amp * (n < 0.5 ? lerp(0.45, 1, n * 2) : lerp(1, 1.75, n * 2 - 1)) + (this.sun?.amp ?? 0); }
  /** Finale only: 0..1, the moon leaving for good. */
  recede = 0; private lowered = 0;
  /** Finale only: let mean sea level fall to `to` (world units below the start), gently. */
  lower(to: number, dt: number) { const v = Math.min(Math.max(0, to - this.lowered), dt * 0.06); if (v <= 0) return; this.lowered += v; const d = this.water.d; for (let c = 0; c < CELLS; c++) if (d[c] > 0) d[c] = Math.max(0, d[c] - v); }
  /** Finale only: a lamp nobody in the story lit. */
  kindle(at: V3) { const id = 'f' + this.lamps.length; this.lamps.push({ id, at, cell: cellAt(at), ground: this.terrain.height(at), h: 9, lit: true, glow: 0, kind: 'post', t: this.t, gasp: 0, under: -99 }); this.events.push({ type: 'light', id, at }); }
  /** Depth of a calm high tide at every cell: a boat is never carried where that could not fetch it back (waves run much further up a beach). */
  private get calm() { if (this.calm_) return this.calm_; const h = this.sea + this.most - 0.02; this.crest = h; const d = (this.calm_ = this.ground.map((g) => Math.max(0, h - g))), nb = grid().nb8;
    this.bank = d.map((_, c) => { for (let k = 0; k < 8; k++) if (nb[c * 8 + k] >= 0 && d[nb[c * 8 + k]] <= DRAFT) return 1.5; return 0; }); return d; }
  private calm_: Float32Array | null = null; private crest = 0 /* how high that is */; private bank = new Float32Array(0) /* boats keep an oar's length off the land when they can */;
  /** Distance of the moon from the planet's centre in world units (drawn scale). */
  get moonR() { return (1 + this.recede * 3.8) * (this.moon.near < 0.5 ? lerp(R * 2.15, R * 1.75, this.moon.near * 2) : lerp(R * 1.75, R * 1.46, this.moon.near * 2 - 1)); }
  /** Walkable height of a cell right now. */
  floorAt(c: number) { const d = this.deck[c], b = this.water.bed[c]; return d > b ? d : b; }
  /** Depth of water over the walkable surface. */
  wetAt(c: number) { const f = this.floorAt(c), w = this.water; if (w.open[c] === 0) return 0; const s = w.bed[c] + w.d[c]; return s > f ? s - f : 0; }
  private surfaceOr(p: V3) { const c = cellAt(p); return Math.max(this.terrain.height(p), this.water.d[c] > DRY ? this.water.surf[c] : -99); }
  /** Smooth ground height for feet: fine terrain, or the deck she is standing on. */
  footing(p: V3) { const c = cellAt(p), d = this.deck[c], b = this.water.bed[c], h = b !== this.ground[c] ? b : clamp(this.terrain.height(p), b - 0.18, b + 0.18) /* a cliff through the cell is not under her feet */; return d > h - 0.05 && d > NODECK ? d : h; }
  /** The moon's shadow on the ground when it stands before the sun, or null when all of it misses the planet. `at`: the middle of it, in planet radii: a point on the ground, or, when only its edge still touches the world, one beside it. */
  eclipse(): { at: V3; r: number } | null {
    if (!this.sun) return null;
    const m = scale(this.moon.seen ?? this.moon.dir, this.moonR), s = this.sun.dir, b = dot(m, s); if (b <= 0) return null;
    const r = 2.5, p2 = dot(m, m) - b * b; if (p2 > (R + r) ** 2) return null;
    return { at: scale(mad(m, s, Math.sqrt(Math.max(0, R * R - p2)) - b), 1 / R), r };
  }
  sunlit(p: ArrayLike<number>): boolean {
    const s = this.sun; if (!s || !s.scorch) return false;
    if (dot(p, s.dir) < 0.04) return false;
    const e = this.ecl; if (e) { const x = p[0] - e.at[0], y = p[1] - e.at[1], z = p[2] - e.at[2]; const q = x * x + y * y + z * z, a = dot([x, y, z], s.dir); if ((q - a * a) * R * R < e.r * e.r) return false; }
    for (const h of s.shade) if (angle(p, h.at) < h.r * DEG) return false;
    return true;
  }
  private ecl: { at: V3; r: number } | null = null;
  /** …for a whole cell, worked out once a step however many ask. */
  private baked(c: number) { const k = this.steps * 2 + 2; if (this.bake[c] >> 1 !== k >> 1) { const D = grid().dir; this.bake[c] = k + (this.sunlit([D[c * 3], D[c * 3 + 1], D[c * 3 + 2]]) ? 1 : 0); } return (this.bake[c] & 1) === 1; }
  private bake = new Int32Array(CELLS);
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
  call(to: V3 | string, who?: string): void {
    const target = typeof to === 'string' ? to : undefined, w = who ? this.walkers.find((x) => x.id === who) : this.walkers[this.active]; if (!w || (target && w.vessel === target)) return; // (what carries her already is no errand, or she would never step off it)
    let at = typeof to === 'string' ? this.entityAt(to) : norm(to); if (!at) return; this.idle = 0;
    // An unlit lamp: kept for the end, she will not even set out; and it needs fire, so if she has none she goes to fetch it first.
    const lamp = target !== undefined ? this.lamps.find((l) => l.id === target) : undefined; if (lamp && !lamp.lit && this.saved(lamp)) return void this.refuse(lamp.id, w.id);
    if (!target && !w.vessel) { const v = this.meant(at); if (v) return this.call(v, w.id); at = this.stand(at); }
    // Sent to a wheel on the way to a dark lamp, she turns the one and goes on to the other: that is what the wheel is for.
    let was = w.goal; while (was?.then) was = was.then; const then = was && this.sluices.some((s) => s.id === target) && !this.def.sluices!.find((s) => s.id === target)!.stay && this.lamps.some((l) => l.id === was!.target && !l.lit) ? was : undefined;
    this.ends.delete(w); this.aim(w, { at: [...at] as V3, cell: cellAt(at), target, then, turn: this.sluices.some((s) => s.id === target) ? !this.sluices.find((s) => s.id === target)!.open : undefined, round: this.beyond(target) || (!!target && w.goal?.target === target && w.goal.round) /* (told once more: she goes on) */ || undefined }); w.asked = true; w.out = false; w.waited = -9;
    if (lamp && !lamp.lit && !w.flame) this.fetch(w);
    for (const v of [...this.boats, ...this.whales]) if (v.id === w.vessel) v.repath = 0;
    this.events.push({ type: 'call', who: w.id, at: w.goal!.at, target, ok: true }); this.fire('called'); if (target) this.fire('call:' + target);
    const b = this.boats.find((x) => x.id === target); if (b && !b.afloat && w.vessel !== b.id) this.aground(b, w);
  }
  /** Where the sea never leaves nobody can stand; and whoever points there right beside a boat, or him, means that. */
  private meant(p: V3): string | undefined {
    const c = cellAt(p); if (this.dyn[c] || this.floorAt(c) > Math.max(this.ebb, this.sea - 0.9)) return; let id: string | undefined, bd = 1;
    for (const v of [...this.boats, ...this.whales]) { const d = (angle(p, v.at) * R) / ('afloat' in v ? 1.3 : 2.4); if (!v.rider && d < bd) { bd = d; id = v.id; } } return id;
  }
  /** A new place to go; whatever her hands are doing they finish first. */
  private aim(w: Walker, g: Walker['goal']) { w.goal = g; w.repath = 0; w.path = []; w.pi = 0; w.sure = -9; w.looked = w.vessel ? 0 : -9; const y = this.ways.get(w); if (y) y.busy = false; this.toils.delete(w); }
  /** She turns aside to a wheel, or to what will carry her: not for fire. */
  private aside(g: Errand) { const t = g.target; return !!g.then && (!t /* (only a way round to it) */ || this.sluices.some((s) => s.id === t) || this.boats.some((b) => b.id === t) || this.whales.some((h) => h.id === t)); }
  /** Turn aside for fire, if there is any. */
  private fetch(w: Walker) { const g = w.goal!, f = this.nearestFire(w); w.fire = 1.2; if (!f) return; this.aim(w, { at: f.at, cell: cellAt(f.at), target: f.id, then: g }); this.fire('event:fetch'); }
  /** That one is for the end. She stays where she is and says so. False, and nothing happens, when it is not a lamp that is being kept. (`call` asks here by itself.) */
  refuse(id: string, who?: string): boolean {
    const l = this.lamps.find((x) => x.id === id), w = who ? this.walkers.find((x) => x.id === who) : this.walkers[this.active]; if (!l || !w || l.lit || !this.saved(l)) return false; this.idle = 0;
    if (!w.vessel && !w.goal && w.state === 'idle') w.dir = tangent(sub(l.at, w.pos), w.pos); this.events.push({ type: 'refuse', who: w.id, at: l.at, target: l.id }); this.fire('event:saving'); this.fire('event:refuse'); return true;
  }
  /** She has been told to go by sea, and there lies the boat. */
  private aground(b: Boat, w: Walker) { if (this.t - b.told < 12) return; b.told = this.t; this.events.push({ type: 'aground', who: w.id, id: b.id, at: b.at }); this.fire('event:aground'); }
  /** Where a tap on the ground sends her: beside a boulder, not into it, and a step back from the edge of a cliff. */
  private stand(p: V3): V3 {
    const c0 = cellAt(p), nb = grid().nb8, f0 = this.floorAt(c0), edge = (c: number) => { for (let k = 0; k < 8; k++) if (nb[c * 8 + k] >= 0 && this.floorAt(nb[c * 8 + k]) < this.floorAt(c) - 0.45) return true; return false; };
    if (!this.block[c0] && !edge(c0)) return p; let best = -1, bs = 9; for (const c of cellsNear(p, 1.3)) if (!this.block[c]) { const v = angle(cellDir(c), p) * R + Math.abs(this.floorAt(c) - f0) + (edge(c) ? 0.4 : 0); if (v < bs) { bs = v; best = c; } }
    return best < 0 ? p : cellDir(best);
  }
  /** Could she walk to p right now without waiting for anything? */
  canWalk(w: Walker, p: V3) { return this.walk(cellAt(w.pos), cellAt(p), REACH * 0.85).reached; }
  private walk(from: number, to: number, r: number) { this.probe.begin(from, to, r, 'open', CELLS).run(); return this.probe.route; }
  private land: Land; private probe_?: Way; private get probe() { return (this.probe_ ??= new Way(this.land)); } private ways = new Map<Walker, Way>();
  /** A dark lamp no further off than `far`, that she has fire for and dry ground to it; `fresh`: only one that has never burned. (Not one that takes two of them.) */
  private byhand(w: Walker, far: number, fresh = false): Lamp | undefined {
    return w.flame ? this.lamps.find((l) => !l.lit && angle(w.pos, l.at) * R < far && !(fresh && this.has(`lamp:${l.id}|douse:${l.id}`)) && Math.abs(this.floorAt(l.cell) - w.alt) < 0.5 && !this.saved(l) && !this.def.lamps.find((x) => x.id === l.id)?.both
      && !this.drowned(l) && this.t - l.under >= CLEAR && !(this.water.open[l.cell] === 0 && this.deck[l.cell] > l.ground + Math.min(l.h, 0.5)) && this.probe.begin(cellAt(w.pos), l.cell, REACH * 0.85, 'open', 400).run() && this.probe.route.reached && this.probe.route.cells.length < 9) : undefined;
  }
  /** Kept for the end, and it is not the end yet. */
  saved(l: Lamp) { return !!this.def.lamps.find((x) => x.id === l.id)?.last && this.lamps.some((o) => o !== l && !o.lit); }
  private fires(w: Walker) { const f: { id: string; at: V3 }[] = []; for (const l of this.lamps) if (l.lit) f.push(l); if (this.hearth) f.push({ id: 'hearth', at: this.hearth }); for (const o of this.walkers) if (o !== w && o.flame && !o.vessel) f.push({ id: o.id, at: o.pos }); return f; }
  /** The first fire she would come to on foot, as the sea lies now; when there is no way to any, the one that looks nearest. */
  private nearestFire(w: Walker): { id: string; at: V3; open: boolean; d: number } | null {
    const F = this.fires(w); if (!F.length) return null; const at = new Map<number, number>(), g = grid(); F.forEach((f, i) => { for (const c of cellsWithin(f.at, (REACH * 0.8 / R) / DEG)) if (!at.has(c)) at.set(c, i); });
    const step = (a: number, b: number) => { for (let k = 0; k < 8; k++) if (g.nb8[a * 8 + k] === b) return footstep(this.land, a, b, g.nbDist[a * 8 + k], true) > 0; return false; };
    const p = flood(cellAt(w.pos), step, (c) => at.has(c), 24000); if (p) { const f = F[at.get(p[p.length - 1])!]; return { id: f.id, at: f.at, open: true, d: p.length * 0.2 }; }
    let best = F[0]; for (const f of F) if (angle(f.at, w.pos) < angle(best.at, w.pos)) best = f; return { id: best.id, at: best.at, open: false, d: angle(best.at, w.pos) * R };
  }

  // ---------------------------------------------------------------- step
  step() {
    this.t += STEP; this.steps++; this.idle += STEP;
    this.moveMoon(); this.setTide(); this.stepSluices(); this.water.step(this.def.ice ? 0 /* the frost has the last word there: it keeps the swell as it stands */ : this.still); this.stepIce(); this.stepDecks();
    this.ecl = this.eclipse();
    for (const b of this.boats) this.stepBoat(b);
    for (const w of this.whales) this.stepWhale(w);
    for (const w of this.walkers) this.stepWalker(w);
    this.stepLamps(); this.stepBeats();
  }
  private moveMoon() {
    const m = this.moon, max = (this.def.moon.speed ?? 1.5), a = angle(m.dir, m.target);
    // Critically damped chase with a speed limit, so the sea always has a chance to follow.
    m.av = damp(m.av, Math.min(max, a * 7), 9, STEP); if (m.held) m.av = Math.max(m.av, Math.min(max, a * 13));
    // Let go of all but before the sun, while somebody stands at the flower that opens there, she slides the last bit of the way by herself.
    if (this.sun?.scorch && !m.held && this.still > 0.3) { const f = this.blooms.find((b) => !b.solid && angle(b.mid, this.sun!.dir) < 1 * DEG), q = angle(m.target, this.sun.dir), full = f ? f.angle * DEG : 0; if (f && q > 0.9 * full && q < 1.35 * full && this.walkers.some((w) => w.state === 'wait' && angle(w.pos, f.mid) < 12 * DEG)) m.target = slerp(this.sun.dir, m.target, (0.8 * full) / q); }
    const prev = m.dir; m.dir = turnToward(m.dir, m.target, Math.min(a, m.av * STEP)); m.vel = scale(sub(m.dir, prev), 1 / STEP);
    m.near = damp(m.near, m.nearTarget, 2.2, STEP);
    if (this.sun?.drift) this.sun.dir = norm(rotY(this.sun.dir, this.sun.drift * DEG * STEP));
    if (a > 0.02 || (!this.happened.has('moved') && angle(m.dir, this.def.moon.at) > 0.03) /* (led slowly by a hand she never falls behind) */) this.fire('moved'); this.still = a > 0.01 || Math.abs(m.near - m.nearTarget) > 0.02 ? 0 : this.still + STEP;
  }
  /** Seconds since the moon came to rest. */
  still = 0;
  private last = [9, 9, 9, 9, 9];
  /** From the last lamp on ice and sea stay as they are, wherever the moon was on her way to or is taken now: they bear them home. (Not for whoever wanders there afterwards.) */
  private get hushed() { return !!this.def.ice && (this.complete ? this.told || this.completeT < 0.5 : this.way > 0); }
  /** s the last lamp has burned while the way home was not yet frozen */ private way = 0;
  /** Where they go home over the ice the end waits for it, fourteen seconds at the most. The moon may stand where it can never close: then she gets out of their way by herself, no further than she has to, unless a hand has hold of her. */
  private paved() {
    const go = this.def.ice && this.def.after?.[0], w = this.walkers[0], m = this.moon; if (!go || (this.way && (this.steps & 15))) return !go; if ((this.way += this.way ? 16 * STEP : STEP) > 14 || this.canWalk(w, go.to)) return true;
    const far = (((this.def.ice!.angle ?? 78) + 6) * DEG), road = Array.from({ length: 9 }, (_, k) => slerp(w.pos, go.to, k / 8)), clear = (q: V3) => road.every((p) => angle(p, q) > far); if (m.held) return false; if (clear(m.target)) return this.still > (this.def.ice!.time ?? 2.5) + 1.5; /* (all that can freeze has: then it is the height of it that keeps them there) */
    let best = 9, to: V3 | null = null; for (let k = 0; k < 400; k++) { const y = 1 - (2 * k + 1) / 400, s = Math.sqrt(1 - y * y), q: V3 = [s * Math.cos(k * 2.39996), y, s * Math.sin(k * 2.39996)], d = angle(q, m.target); if (d < best && clear(q)) { best = d; to = q; } } if (to) m.target = to; return false;
  }
  private setTide() {
    if (this.hushed) return;
    const m = this.moon.dir, p = this.pull, s = this.sun, k = [m[0], m[1], m[2], p, s ? s.dir[0] : 0], l = this.last;
    if (Math.abs(k[0] - l[0]) + Math.abs(k[1] - l[1]) + Math.abs(k[2] - l[2]) + Math.abs(k[3] - l[3]) + Math.abs(k[4] - l[4]) < 1e-7) return;
    this.last = k; this.water.setPotential(s ? [{ dir: m, amp: p }, { dir: s.dir, amp: s.amp }] : [{ dir: m, amp: p }]);
  }
  private stepSluices() {
    for (const s of this.sluices) {
      const t = s.open ? 1 : 0; if (s.k === t) continue; if (!t && s.k === 1 && s.closed > s.openH + 0.3 && this.walkers.some((w) => !w.vessel && s.cells.includes(cellAt(w.pos)))) continue; /* (whoever stands in the doorway is not lifted onto the wall by the door: it falls shut behind her) */
      s.k = Math.abs(t - s.k) < 0.006 ? t : s.k + Math.sign(t - s.k) * STEP * 0.7;
      const h = lerp(s.closed, s.openH, s.k); for (const c of s.cells) { const b = this.water.bed[c]; this.water.bed[c] = h; if (h > b) this.water.d[c] = Math.max(0, this.water.d[c] - (h - b)); }
    }
  }
  private stepIce() {
    const I = this.def.ice; if (!I) return;
    const w = this.water, { dir: D, nb } = grid(), cf = Math.cos((I.angle ?? 78) * DEG), ct = Math.cos((I.thaw ?? 66) * DEG), rate = (STEP * 8) / (I.time ?? 2.5), m = this.moon.dir;
    let fz = 0, th = 0, at = -1;
    for (let c = this.steps & 7; c < CELLS; c += 8) {
      const k = D[c * 3] * m[0] + D[c * 3 + 1] * m[1] + D[c * 3 + 2] * m[2];
      if (k < cf && w.d[c] > 0.015) this.cold[c] = Math.min(1, this.cold[c] + rate); else if (k > ct && !this.hushed) this.cold[c] = Math.max(0, this.cold[c] - rate * 2.2);
      const was = w.open[c] === 0;
      if (!was && this.cold[c] >= 1 && w.d[c] > 0.015) { w.open[c] = 0; this.deck[c] = w.bed[c] + w.d[c]; this.dyn[c] |= 2; fz++; this.frozenCount++; at = c; this.born[c] = this.t; }
      else if (was && this.cold[c] < 0.35) { w.open[c] = 1; this.deck[c] = NODECK; this.dyn[c] &= ~2; th++; this.frozenCount--; at = c; this.born[c] = this.t; }
      // Young ice still gives, for one second. It took in its neighbours one by one while a swell went by, and now they level out among themselves; what has been hard for longer stays as it is, and so does any real ledge. (Not longer: this spreads, and in five seconds it wears down the high ice about a rock, which is somebody's way up.)
      if (w.open[c] === 0 && this.t - this.born[c] < 1) for (let k = c * 4, e = k + 4; k < e; k++) { const q = nb[k]; if (w.open[q] !== 0) continue; const soft = this.t - this.born[q] < 1, z = w.bed[q] + w.d[q] - w.bed[c] - w.d[c], a = z < 0 ? -z : z; if (a > (soft ? 0.3 : 0.12)) continue; const f = Math.max(z * 0.12, 0.02 - w.d[c]); if (soft) { if (w.d[q] - f < 0.02) continue; w.d[q] -= f; this.deck[q] = w.bed[q] + w.d[q]; } w.d[c] += f; this.deck[c] = w.bed[c] + w.d[c]; }
    }
    if (fz > 25) this.events.push({ type: 'freeze', at: cellDir(at), n: fz }); if (th > 25) this.events.push({ type: 'thaw', at: cellDir(at), n: th });
  }
  /** How many seconds ago the ice went that lay here. */
  thawed(c: number) { return this.water.open[c] === 0 ? Infinity : this.t - this.born[c]; }
  private stepDecks() {
    const w = this.water;
    for (const r of this.rafts) {
      let s = 0, n = 0, hi = -9; for (const c of r.cells) if (w.d[c] > 0.06) { const q = w.bed[c] + w.d[c]; s += q; n++; if (q > hi) hi = q; }
      const up = n > r.cells.length * 0.3, t = up ? clamp(s / n + 0.07, r.base, r.max) : r.base;
      r.alt = Math.max(damp(r.alt, t, 8, STEP), up ? Math.min(hi - 0.08, r.max) : -9); // eased, but it floats: no wave goes over it, however fast the flood
      for (const c of r.cells) this.deck[c] = r.alt;
    }
    for (const b of this.blooms) {
      const a = angle(this.moon.seen ?? this.moon.dir, b.mid) / DEG /* (where she is seen, as with the shadow) */, on = this.walkers.some((q) => !q.vessel && b.solid && b.cells.some((x) => x.c === cellAt(q.pos)));
      const want = a < b.angle || on ? 1 : 0; b.open = clamp(b.open + Math.sign(want - b.open) * STEP / 1.3, 0, 1);
      const solid = b.open > 0.75; if (solid !== b.solid) { b.solid = solid; for (const x of b.cells) this.deck[x.c] = solid ? x.h : NODECK; this.events.push({ type: solid ? 'bloom' : 'wilt', id: b.id, at: b.mid }); this.fire('event:' + (solid ? 'bloom' : 'wilt')); }
    }
  }
  private stepBoat(b: Boat) {
    const c = cellAt(b.at), w = this.water, dep = Math.max(w.d[c], sample(w.d, b.at)), was = b.afloat; b.afloat = dep > (was ? DRAFT * 0.8 : DRAFT) && w.open[c] > 0;
    if (was !== b.afloat) { if (this.t > 1 && this.t - b.since > 0.8) { this.events.push({ type: b.afloat ? 'float' : 'ground', id: b.id, at: b.at }); this.fire('event:' + (b.afloat ? 'float' : 'ground')); } b.since = this.t; }
    const calm = this.calm, high = (b.tarn ??= sample(calm, b.at) <= DRAFT), can = (q: number) => w.d[q] > DRAFT && w.open[q] > 0 && (high || calm[q] > DRAFT);
    const g = this.terrain.spot(b.at), t = b.afloat ? w.surfaceAt(b.at) - 0.02 : Math.max(g, w.open[c] === 0 ? this.deck[c] : -99) + 0.02;
    b.alt = damp(b.alt, t, 7, STEP);
    b.roll = damp(b.roll, b.afloat ? Math.sin(this.t * 1.7 + b.at[0] * 9) * 0.05 : 0.22, 4, STEP); b.pitch = damp(b.pitch, b.afloat ? Math.sin(this.t * 1.3) * 0.04 - b.v * 0.03 : 0, 4, STEP);
    const r = b.rider && this.walkers.find((x) => x.id === b.rider), steady = Math.abs(t - b.alt) < 0.05; let push = 0; // nobody steps out of a boat on a rising wave
    if (r && r.goal && b.afloat) {
      if ((b.repath -= STEP) <= 0) {
        b.repath = b.v > 0.4 ? 0.6 : 0.9; const nb = grid().nb8, e: Enter = (f, q) => {
          const d = w.d[q], o = f * 8, k = nb[o + 4] === q ? 0 : nb[o + 5] === q ? 1 : nb[o + 6] === q ? 2 : nb[o + 7] === q ? 3 : -1;
          if (k >= 0 && !(can(nb[o + (k === 0 || k === 3 ? 0 : 1)]) && can(nb[o + (k < 2 ? 2 : 3)])) && can(q)) return 9; // no squeezing past corners
          return can(q) ? (d < DRAFT * 1.8 ? 1.7 : 1) + this.bank[q] : calm[q] > DRAFT ? 9 : 30; }; // she waits where the tide will open a way, not at the nearest cliff
        // Looked for from the far end: it is the shore that is hard to get through, and from there only one island has to be searched for the way to the water, not every sea.
        const p = findPath(r.goal.cell, c, (x, y, d) => e(y, x, d), 16000); b.path = p.reached ? p.cells.reverse() : findPath(c, r.goal.cell, e, 16000).cells; b.pi = 0;
      }
      push = this.sail(b, 2.7, can);
      if ((push < 0.05 || b.v < 0.6) && steady) this.tryAlight(b, r); // stopped, or nosing along a bank
    } else if (r && r.goal && steady) { this.tryAlight(b, r); if (r.asked && b.rider && !b.afloat && (r.looked += STEP) > 0.7) { r.asked = false; this.aground(b, r); } } // (the first seven tenths of a second are for getting out, if that will do)
    // The first strokes are long and slow: the trip is what she came for. On a wide sea she finds her swing.
    b.trip = push > 0.3 ? b.trip + STEP : b.v < 0.2 ? 0 : b.trip; b.v = damp(b.v, push * lerp(ROW, ROW * 1.5, smooth(5, 11, b.trip)), 2.6, STEP);
    const at0 = b.at, ok = (p: V3) => { const q = cellAt(p); return can(q) || (sample(w.d, p) > DRAFT * 0.85 && w.open[q] > 0 && (high || calm[q] > DRAFT)); };
    this.glide(b, STEP, ok);
    // Hung on a steep bank or a rock by the tide, she slides off it; nosed into one, she eases back to clear water.
    let to = -1; if (!b.afloat || (!high && calm[c] <= DRAFT)) { let lo = w.bed[c] - (high || calm[c] > DRAFT ? 0.16 : 0); for (let k = 0; k < 8; k++) { const q = grid().nb8[c * 8 + k]; if (q >= 0 && w.bed[q] < lo) { lo = w.bed[q]; to = q; } } }
    else if (push < 0.05 ? g > w.surfaceAt(b.at) - 0.1 : b.v > 0.05 && b.at === at0) to = c;
    if (to >= 0) b.at = turnToward(b.at, cellDir(to), (0.8 * STEP) / R);
    if (r && b.afloat) { const v = cellAt(b.at) * 3, cur: V3 = [w.vel[v], w.vel[v + 1], w.vel[v + 2]], q = norm(mad(b.at, cur, (0.22 * STEP) / R)); if (ok(q)) b.at = q; }
    if (r) { r.pos = b.at; r.alt = b.alt; r.dir = b.dir; } if (!r || !r.goal || angle(b.at, b.mark) * R > 0.35) { b.mark = b.at; b.rest = 0; } else b.rest += STEP; // (told by the way she makes, and not by her speed: the swell lifts a boat that is held and sets her down again twice in a second)
  }
  /** What somebody needs who is to go by sea and cannot, whether she stands on the shore or sits there already: the sea has to `lift` what carries her (off the ground, or up to where she stands), to `fall` (so that she can step out), or to bring him `near`; and so has it to fall for whoever needs a wheel turned first that it stands against. Null when nothing is wanting, or not that. */
  lacks(w: Walker): 'lift' | 'fall' | 'near' | null {
    if (this.wheel(w)?.hold?.(this)) return 'fall';
    const g = w.goal, id = w.vessel ?? g?.target, h = this.whales.find((x) => x.id === id), b = this.boats.find((x) => x.id === id), v = h ?? b; if (!g || !v) return null;
    if (!w.vessel) {
      if (w.state !== 'wait') return null; const low = w.alt - v.alt >= (b ? HULL : BACK); if (b) return low && angle(b.at, w.pos) * R < 1.8 ? 'lift' : null; // (else it is the way to the boat that is wanting)
      return h!.stranded || (low && angle(v.at, w.pos) * R < 1.75 && w.alt - this.crest < 0.45) ? 'lift' : 'near';
    }
    if (v.rest < 1.6) return null; if (h ? h.stranded : !b!.afloat || this.t - b!.since < 1) return 'lift'; const d = angle(v.at, g.at) * R; if (h) { // (close by the place itself, over a beach that will be dry when the sea falls, he is near enough)
      let beach = false; if (d < 2.8 && !h.shore) for (const c of cellsNear(h.at, 1.55)) if (!this.block[c] && this.wetAt(c) > WADE * 0.6 && this.floorAt(c) > Math.max(this.ebb, this.sea - 0.1)) { beach = true; break; } return beach ? 'fall' : 'near'; }
    if (d > 2.6) return 'lift'; let L = this.ashore_; if (!L || L.g !== g || this.t - L.t > 0.4) L = this.ashore_ = { g, t: this.t, v: this.shoal(w, v.at) }; return L.v; // (it is asked every frame)
  }
  private ashore_: { g: Errand; t: number; v: 'lift' | 'fall' | null } | null = null;
  /** The boat has come as near as it can. Dry ground beside it is of no use to her unless it leads to where she is going: from the gate of a pasture she may see nothing but grass, and the lamp is over the water. Where the place itself lies dry it is the boat that has to come over something yet; where it is awash there is nowhere to land. */
  private shoal(w: Walker, at: V3): 'lift' | 'fall' | null {
    const goal = w.goal!.cell, p = flood(goal, this.homeward(goal, true), (c) => !this.block[c] && angle(cellDir(c), at) * R < 1.55 && this.wetAt(c) <= WADE * 0.6 && !this.trough(c), 12000); if (p) { const z = this.floorAt(p[p.length - 1]) - w.alt; return z > 0.55 ? 'lift' : null; }
    return cellsNear(w.goal!.at, 0.8).some((c) => !this.block[c] && this.wetAt(c) <= WADE * 0.6) ? 'lift' : 'fall';
  }
  /** The wheel that has to be turned before anything else is of use to whoever waits here, if there is one: the sign over her shows it, and the wheel itself shines. */
  first(w: Walker): string | null { const s = this.wheel(w); return s && (s.id !== w.goal!.target || (!!s.court && !w.goal!.round)) && !s.hold?.(this) ? s.id : null; }
  private wheel(w: Walker) { return w.state === 'wait' && w.goal ? this.def.sluices?.find((s) => s.first?.(this, w)) : undefined; }
  /** The doors that lead to where she is going (SluiceDef.court). Not the one she is on her way round to open. */
  private doors(g: Errand): Set<number> | null { let D: Set<number> | null = null; this.def.sluices?.forEach((s, i) => { if (s.court && angle(g.at, s.court.at) < s.court.r * DEG && !(g.round && s.id === g.target)) for (const c of this.sluices[i].cells) (D ??= new Set()).add(c); }); return D; }
  /** Both of them stand at the end from which this wheel is out of reach: then one has indeed to go round to it. (Asked when she is sent and never again: on the way it would be so and not so by turns, and she would run to and fro.) */
  private beyond(id?: string) { const s = this.def.sluices?.find((s) => s.id === id); return !!s?.court && !this.sluices.find((x) => x.id === id)!.open && this.walkers.every((x) => angle(x.pos, s.court!.at) < 50 * DEG && angle(x.pos, s.at) > angle(x.pos, s.from) + 6 * DEG); }
  /** Where she would step off his back: the dry ground nearest on foot to the place she wants to go to, within `far` of him. */
  private landing(h: Whale, w: Walker, far: number): V3 | null { const p = flood(w.goal!.cell, this.homeward(w.goal!.cell, true), (c) => angle(cellDir(c), h.at) * R < far && this.wetAt(c) < WADE * 0.6 && Math.abs(this.floorAt(c) - w.alt) < 0.55 && !this.stuck(c), 12000); return p && cellDir(p[p.length - 1]); }
  /** For a search that starts at the place itself and looks for where one could come from: every step the other way round. What stands under a lamp is in the way: from beside it. `now`: only what is open this very moment. */
  private homeward(goal: number, now: boolean) { const g = grid(), at = cellDir(goal); return (a: number, b: number) => { if (this.block[a]) return angle(cellDir(b), at) * R < REACH && Math.abs(this.floorAt(b) - this.floorAt(goal)) < LEVEL; for (let k = 0; k < 8; k++) if (g.nb8[a * 8 + k] === b) return footstep(this.land, b, a, g.nbDist[a * 8 + k], now) > 0; return false; }; }
  /** Could she walk to where she gets on it, as it lies now? `far`: 1.7, as far as she can step out of a boat; from 3.3 he comes in to her, if the moon has brought him there. */
  nears(w: Walker, v: Boat | Whale, far = 'freed' in v && this.brought(v) ? 3.3 : 1.7, c = cellAt(w.pos)): boolean {
    const p = this.probe; p.begin(c, cellAt(v.at), 0.4, 'open', 24000, far, 'freed' in v ? v.alt + BACK - 0.06 : 99).run(); const f = this.floorAt(p.route.cells[p.route.cells.length - 1]);
    return p.route.reached && ('freed' in v ? Math.abs(f - v.alt) < BACK : Math.abs(f - Math.max(v.alt, this.water.surfaceAt(v.at))) <= 0.85);
  }
  /** The moon has brought him where he is, and rests there. */
  private brought(h: Whale) { return this.still > 0.5 && angle(this.moon.dir, h.at) * R < 3.6; }
  /** There is no way on foot to what she was sent to, whatever the tide does. If there is one by sea, and what could carry her lies within reach (a boat she can walk to now; or he, close in and afloat), then that comes first, and the rest of the errand after it. */
  private embark(w: Walker, c: number): boolean {
    const g = w.goal; if (!g?.target || this.aside(g) || (!w.asked && this.t - w.hailed < 1.5)) return false; w.hailed = this.t;
    const V = [...this.boats, ...this.whales].filter((v) => !v.rider && ('afloat' in v || (v.freed && !v.stranded))).sort((p, q) => angle(p.at, w.pos) - angle(q.at, w.pos));
    for (const v of V) {
      const o = w.off; if (o && o.id === v.id && o.cell === g.cell && Math.abs(v.alt + ('freed' in v ? 0.42 : 0) - o.alt) < 0.3) continue;
      if (!this.bySea(g.cell, v) || !this.nears(w, v, 'afloat' in v ? 1.7 : 3.3, c)) continue; this.aim(w, { at: [...v.at] as V3, cell: cellAt(v.at), target: v.id, then: g }); w.asked = false; return true;
    }
    return false;
  }
  /** Can a place be reached from the water that this vessel lies in, some tide or other? Looked for from the place: down to a shore that the highest calm tide brings the vessel to. */
  private bySea(goal: number, v: Boat | Whale): boolean {
    const g = grid(), boat = 'afloat' in v, bed = this.water.bed, key = v.id + this.sluices.map((s) => +s.open).join(''), at = cellsNear(v.at, 1); void this.calm; let S = this.shores.get(key);
    if (!S || !at.some((c) => S!.near[c] === 1)) {
      // the water it can get about in, and as far round that as anybody can step
      const sails = (c: number) => this.crest - bed[c] > (boat ? DRAFT : FETCH), near = new Uint8Array(CELLS), c0 = at.find(sails); let q = c0 === undefined ? [] : [c0]; for (const c of q) near[c] = 1;
      for (let i = 0; i < q.length; i++) for (let k = 0; k < 4; k++) { const n = g.nb[q[i] * 4 + k]; if (!near[n] && sails(n)) { near[n] = 1; q.push(n); } }
      for (let r = 0; r < 6; r++) { const e: number[] = []; for (const c of q) for (let k = 0; k < 4; k++) { const n = g.nb[c * 4 + k]; if (!near[n]) { near[n] = 2; e.push(n); } } q = e; } this.shores.set(key, (S = { near, to: new Map() }));
    }
    let yes = S.to.get(goal); if (yes === undefined) {
      const top = this.crest + (boat ? 0.5 : 0.75);
      yes = !!flood(goal, this.homeward(goal, false), (c) => S!.near[c] > 0 && !this.block[c] && this.floorAt(c) < top, 12000); S.to.set(goal, yes);
    } return yes;
  }
  private shores = new Map<string, { near: Uint8Array; to: Map<number, boolean> }>();
  /** Steer a vessel along its path; returns throttle 0..1. `tight`: there is no turning round here, and what lies behind is made for tail first (throttle below 0). */
  private sail(b: { at: V3; dir: V3; v: number; path: number[]; pi: number; aft?: boolean }, turn: number, ok: (c: number) => boolean, tight = false) {
    const p = b.path; while (b.pi < p.length - 1 && angle(b.at, cellDir(p[b.pi])) * R < 0.45) b.pi++;
    if (!p.length || !ok(p[b.pi])) return 0;
    // Aim at the farthest nearby path cell in clear water, or she pins herself against the first headland.
    let k = -1; for (let j = Math.min(p.length - 1, b.pi + 7); j >= 0 && k < 0; j--) { const to = cellDir(p[j]), n = Math.ceil((angle(b.at, to) * R) / 0.1), x = scale(tangent(cross(b.at, to), b.at), 0.012); let i = 1; for (; i <= n; i++) { const m = slerp(b.at, to, i / n); if (!ok(cellAt(add(m, x))) || !ok(cellAt(sub(m, x)))) break; } if (i > n) k = j; } if (k < 0) k = b.pi; while (k < b.pi && angle(b.at, cellDir(p[k])) * R < 0.25) k++; // (not at where he is already, with a corner before the next step: there he would stay)
    const to = cellDir(p[k]), d = angle(b.at, to) * R; if (d < 0.35 && k >= b.pi) return 0;
    let want = tangent(sub(to, b.at), b.at); const back = (b.aft = tight && dot(b.dir, want) < (b.aft ? 0.3 : -0.2)) ? -1 : 1; /* (once he has made up his mind which end goes first he keeps to it: with his way at right angles to him he would else turn neither) */ if (back < 0) want = scale(want, -1); const dd = clamp(dot(b.dir, want), -1, 1), ang = Math.acos(dd), s = dot(cross(b.dir, want), b.at) >= 0 ? 1 : -1;
    b.dir = tangent(rot(b.dir, b.at, s * Math.min(ang, turn * STEP)), b.at);
    return (back < 0 ? -0.5 : 1) * sat(0.25 + dd) * sat(Math.max(d, k < b.pi ? (tight ? 0.9 : 0.3) : 0) / 0.9); // round a corner, by the way the path goes; and with all his strength, if his nose is at the rock there: that yields to him only so far as he swims
  }
  private glide(b: { at: V3; dir: V3; v: number }, dt: number, ok: (p: V3) => boolean) {
    if (Math.abs(b.v) < 1e-3) return; for (const a of [0, 0.7, -0.7, 1.3, -1.3]) { const q = norm(mad(b.at, a ? rot(b.dir, b.at, a) : b.dir, (b.v * dt * Math.cos(a)) / R)); if (ok(q)) { b.at = q; if (a) b.v *= 0.97; b.dir = tangent(b.dir, b.at); return; } } // slide along a bank
    b.v *= 0.8; b.dir = tangent(b.dir, b.at);
  }
  /** So high that a wave might let her off there, and no calm tide would ever bring him up to her again. */
  private stuck(c: number) { return this.floorAt(c) > this.crest - 0.3 + BACK - 0.08; }
  /** Bare for a moment between two waves: that is not dry land. */
  private trough(c: number) { return !!this.water.open[c] && this.floorAt(c) < this.sea + this.water.eta[c] - 0.03; }
  /** Step ashore if there is dry ground in reach from which the goal can actually be walked to (or that is the goal). */
  private tryAlight(v: { id: string; at: V3; v: number; rider: string | null }, w: Walker) {
    if (!w.goal || this.steps % 10) return;
    const c0 = cellAt(v.at); let best = -1, bs = 1e9;
    for (const c of cellsNear(v.at, 1.55)) {
      if (this.block[c] || this.wetAt(c) > WADE * 0.6 || (this.land.sunlit?.(c) ?? false)) continue; if ('afloat' in v && this.trough(c)) continue;
      if (Math.abs(this.floorAt(c) - w.alt) > 0.55) continue;
      if ('freed' in v && this.stuck(c)) continue; { let wall = false; for (let i = 1; i < 10 && !wall; i++) wall = this.floorAt(cellAt(slerp(v.at, cellDir(c), i / 10))) > Math.max(w.alt, this.floorAt(c)) + 0.45; if (wall) continue; } // nor does anyone jump a cliff to get to the far side of it (nor out of her boat over a shut gate, into a yard she cannot leave again)
      const d = angle(cellDir(c), w.goal.at) * R; if (d < bs) { bs = d; best = c; }
    }
    if (best < 0) return;
    const p = this.walk(best, w.goal.cell, w.goal.target ? REACH * 0.85 : 0);
    const end = p.cells[p.cells.length - 1];
    // Short of the goal, she only steps out if that brings her nearer to it than the boat has.
    const left = angle(cellDir(end), w.goal.at) * R; if (!p.reached && (left > 1.2 || left > angle(cellDir(c0), w.goal.at) * R)) return; w.off = p.reached ? null : { id: v.id, alt: w.alt, cell: w.goal.cell };
    v.rider = null; if ('afloat' in v) v.v = 0; w.vessel = null; w.state = 'hop'; w.t = 0; w.hopFrom = w.pos; w.hopTo = cellDir(best); w.hopT = 0; w.path = []; w.repath = 0; w.looked = w.sure = -9;
    this.events.push({ type: 'alight', who: w.id, id: v.id, at: w.pos }); this.fire('event:alight');
  }
  /** At the end his head comes to lie by her, and all the rest of him in deep water: a berth that far off as he is long in front, wherever there is most room behind it. */
  private lieBy(h: Whale, friend: V3, can: (q: number) => boolean) {
    const cost = (q: number) => { const x = cellDir(q), out = tangent(sub(x, friend), x); let k = 2 * Math.abs(angle(x, friend) * R - HEAD); for (const z of BODY) if (z < 0.6) k += 1.5 * Math.max(0, 0.6 - sample(this.water.d, norm(mad(x, out, -z / R)))); return k; };
    let b = 1e9, to = -1; for (const q of cellsNear(friend, 2.4)) if (can(q)) { const k = cost(q) - (q === h.berth ? 0.25 : 0); if (k < b) { b = k; to = q; } } if (to >= 0) h.berth = to; return to >= 0 ? to : null;
  }
  private stepWhale(h: Whale) {
    const w = this.water, c = cellAt(h.at); let dep = Math.max(sample(w.d, h.at), w.d[c]); h.t += STEP;
    if (w.d[c] < 0.05) for (let k = 0; k < 8; k++) { const q = grid().nb8[c * 8 + k]; if (q >= 0) dep = Math.max(dep, w.d[q]); } // a nose against a cliff is not a stranding
    const was = h.stranded; h.stranded = dep < (was ? WHALE_DRAFT : WHALE_DRAFT * 0.72);
    if (was && !h.stranded) { this.events.push({ type: h.freed ? 'float' : 'freed', id: h.id, at: h.at }); this.fire('event:' + (h.freed ? 'float' : 'freed')); h.freed = true; }
    if (!was && h.stranded) { this.events.push({ type: 'strand', id: h.id, at: h.at }); this.fire('event:strand'); }
    // He never follows a wave up to where a calm high tide could not fetch him back (unless he began there); and should he be in such a place all the same, every way out of it is open to him.
    // One rule for what he makes for and for what he drifts into: where the two differed, in the gaps of a dyke, he lay for good.
    const calm = this.calm; h.tarn = h.tarn !== false && calm[c] <= FETCH; const safe = (q: number) => h.tarn || calm[q] > FETCH, thin = !safe(c), ok = (q: number) => safe(q) || thin, deep = w.d[c] > WHALE_DRAFT ? WHALE_DRAFT : WHALE_DRAFT * 0.8 /* as long as he is afloat he can get off a shoal */; let push = 0;
    if (!h.stranded) {
      if ((h.repath -= STEP) <= 0) {
        // He makes for the deep water nearest under the moon, down the middle of the channel: there is a good deal of him.
        const clear = this.clear, room = (q: number) => 5 * (1 - smooth(0.3, 1.5, clear[q])), can = (q: number) => w.d[q] > WHALE_DRAFT && w.open[q] > 0 && safe(q), e: Enter = (f, q) => (w.d[q] > deep && w.open[q] > 0 && (safe(q) || !safe(f)) ? (w.d[q] < 0.7 ? 1.6 : 1) + room(q) : 0); let bd = 99;
        // Once the moon has brought him close and stands there (while she is led on he follows, whoever else is waiting), he comes in to whoever stands on the shore and waits for him, and to the shore for whoever is on his back and wants to get off.
        const close = this.brought(h), friend = (close || this.told /* (when all is done he comes in to her by himself) */) && this.walkers.find((x) => !x.vessel && (this.told || (x.goal?.target === h.id && x.alt - h.alt < BACK)) && angle(x.pos, h.at) * R < (this.told ? 5 : 3.6))?.pos, r = close && h.rider ? this.walkers.find((x) => x.id === h.rider) : undefined, off = r?.goal && this.landing(h, r, 3.6); h.shore = !!off; const shore = friend || off, aim = shore || this.moon.dir; let to = cellAt(aim);
        if (!can(to) || room(to) > 0.5) for (const q of cellsNear(aim, can(to) ? 2 : 5)) if (can(q)) { const d = angle(cellDir(q), aim) * R + room(q) * (shore ? 0.12 : 0.4); if (d < bd) { bd = d; to = q; } } // …with room to lie there
        if (this.told && friend) to = this.lieBy(h, friend, can) ?? to;
        let p = findPath(c, to, e); const cut = !p.reached; h.lay = undefined;
        // Cut off, he does not lie with his nose against what has fallen dry, or across it, but as near to it as there is water for all of him, and along that.
        if (cut && !shore) {
          const end = cellDir(p.cells[p.cells.length - 1]), near: number[] = [], dry = (x: V3, a: number, n: number) => { let v = 0; for (let z = 1; z <= n; z++) v = v > 0.12 ? v + 0.25 : v + 0.5 * Math.max(0, WHALE_DRAFT - sample(w.d, go(x, a, (0.21 * z) / R / DEG))); return v; }; let k = 1e9;
          flood(c, (_f, q) => can(q), (q) => { if (angle(cellDir(q), end) * R < 1.5) near.push(q); return false; }, 6000);
          for (const q of near) { const x = cellDir(q); let v = 9, b = 0; for (let a = 0; a < 180; a += 22.5) { const u = dry(x, a, 6) + dry(x, a + 180, 6); if (u < v) { v = u; b = a; } } for (let a = 0; a < 360; a += 45) v += dry(x, a, 2); v += 0.2 * angle(x, end) * R; if (v < k) { k = v; to = q; h.lay = go(x, b, 90); } }
          p = findPath(c, to, e);
        }
        h.path = p.cells; h.pi = 0; h.repath = cut ? 1.4 : 0.6;
      }
      h.back = this.t < h.tight && (h.back || h.held > 1.1) && this.astern(h); // (he turns where he can; but there is a good deal of him, and in a gap no wider than he is long he cannot: he comes out of it as he went in, backwards, though not into a rock)
      // Close to the rock he turns only as far as brings neither nose nor tail further into it.
      const was = h.dir, tips = (d: V3) => Math.min(...[BODY[0], BODY[1], BODY[BODY.length - 2], BODY[BODY.length - 1]].map((z) => sample(this.clear, norm(mad(h.at, d, z / R)))));
      push = this.sail(h, 1.7, (q) => w.d[q] > deep * 0.95 && ok(q), h.back); if (this.t < h.tight) { const now = tips(h.dir); if (now < 0 && now < tips(was)) h.dir = was; }
      // What holds him for a second gives way: he must get on. Only all but there, and still pressed against something, will do.
      const end = h.path[h.path.length - 1], left = angle(h.at, cellDir(end)) * R; if (this.clear[end] < 1.5 && left < h.v / 1.1) push = 0; /* (in a gate he cannot turn round: he drifts to a stop there, or he would swim in and out of it for ever) */ if (angle(h.at, h.mark) * R > 0.4 || this.t > h.tight + 2 || left < 0.35 /* (to lie where he is wanted is not to be held) */) { h.mark = h.at; h.held = 0; } else h.held += STEP; if (left < 1.6 && this.t < h.tight && h.held > 3 && !h.back) push = 0; /* (not while he is on his way out backwards: that is slow, and he would lie down half way with his nose still in the gap) */
    }
    // Left dry on her beach as the last lamp was lit, he would lie there across her for good: he slides back in.
    if (this.told && h.stranded && !h.rider && h.berth === undefined) { const x = this.walkers.find((x) => !x.vessel && angle(x.pos, h.at) * R < 2); if (x) this.lieBy(h, x.pos, (q) => w.d[q] > WHALE_DRAFT * 1.2 && w.open[q] > 0 && safe(q)); }
    { const x = this.told && h.berth !== undefined && !h.rider && angle(h.at, cellDir(h.berth)) * R < (h.stranded ? 2.4 : 1.1) ? this.walkers.find((x) => !x.vessel && angle(x.pos, h.at) * R < 3) : undefined; if (x) { push = 0; h.dir = turnTan(h.dir, tangent(sub(x.pos, h.at), h.at), h.at, 0.7 * STEP); h.at = turnToward(h.at, cellDir(h.berth!), (0.45 * STEP) / R); } }
    h.v = damp(h.v, push * 2.9, 1.1, STEP); const from = h.at; this.glide(h, STEP, (p) => { const q = cellAt(p); return (w.d[q] > WHALE_DRAFT * 0.8 || (!h.stranded && w.d[q] >= w.d[c] - 0.004)) /* (afloat on a shoal, he may go wherever it is no shallower than where he is) */ && ok(q); });
    // And if for all that he is held somewhere for seconds, with his way still before him, he is let past: along the middle of it, whatever his flanks may brush against. Nobody is to be kept waiting by a rock.
    if (!h.stranded && h.held > 3.5 && Math.abs(push) > 0.05 && angle(h.at, cellDir(h.path[h.path.length - 1])) * R > 1.6) h.slip = this.t + 1.8;
    const by = this.t < (h.slip ?? -9) && !h.stranded ? h.path.indexOf(cellAt(h.at)) : -1, on = by < 0 ? null : cellDir(h.path[Math.min(by + 3, h.path.length - 1)]); if (on && ok(cellAt(on))) { h.at = turnToward(h.at, on, (0.9 * STEP) / R); const d = tangent(sub(on, h.at), h.at); h.dir = tangent(add(h.dir, scale(d, 2.4 * STEP)), h.at); } else this.shoulder(h, dep, ok);
    // Pressed to the corner of a cliff, he noses round it; nosed up against a bank while the water drains, he backs off it.
    if (h.at === from && Math.abs(push) > 0.05) { const i = h.path.indexOf(c); if (i < 0) h.repath = 0; else h.at = turnToward(h.at, cellDir(h.path[Math.min(i + 1, h.path.length - 1)]), (1.2 * STEP) / R); }
    else if (!h.stranded && Math.abs(push) < 0.05 && dep < WHALE_DRAFT * 1.2) { let to = c; for (let k = 0; k < 8; k++) { const q = grid().nb8[c * 8 + k]; if (q >= 0 && w.open[q] && ok(q) && w.d[q] > w.d[to] + 0.02) to = q; } h.at = turnToward(h.at, cellDir(to), (0.9 * STEP) / R); }
    if (h.lay && !h.stranded && Math.abs(push) < 0.05 && h.path.length) { const to = cellDir(h.path[h.path.length - 1]), way = dot(h.dir, h.lay) < 0 ? scale(h.lay, -1) : h.lay; if (angle(h.at, to) * R < 0.6) { h.at = turnToward(h.at, to, (0.3 * STEP) / R); h.dir = turnTan(tangent(h.dir, h.at), tangent(way, h.at), h.at, 0.6 * STEP); } }
    const g = this.terrain.spot(h.at), r = h.rider && this.walkers.find((x) => x.id === h.rider), s = w.surfaceAt(h.at);
    h.alt = damp(h.alt, h.stranded ? Math.max(g, s - 0.35) : Math.max(Math.min(g, s - 0.3), s - (r ? 0.18 : 0.3) + Math.sin(h.t * 0.9) * 0.04), 3, STEP);
    if ((h.breath -= STEP) <= 0) { h.breath = 6 + 5 * hash(this.steps); this.events.push({ type: 'breach', id: h.id, at: h.at }); }
    if (r) { r.pos = h.at; r.alt = h.alt + 0.42; r.dir = h.dir; if (r.goal) this.tryAlight(h, r); } h.rest = r && r.goal && Math.abs(h.v) < 0.25 ? h.rest + STEP : 0;
  }

  /** How far it is from every cell to the nearest rock that always stands out of the sea, world units; negative inside it. */
  private get clear() {
    if (this.clear_) return this.clear_; const { nb8, nbDist } = grid(), G = this.ground, F = new Float32Array(CELLS);
    for (const side of [1, -1]) { const D = new Float32Array(CELLS).fill(2), q: number[] = []; for (let c = 0; c < CELLS; c++) if ((G[c] > this.sea + 0.5) === (side > 0)) { D[c] = 0; q.push(c); } for (let i = 0; i < q.length; i++) { const c = q[i]; for (let k = 0; k < 8; k++) { const n = nb8[c * 8 + k], d = D[c] + nbDist[c * 8 + k]; if (n >= 0 && d < D[n] - 1e-4 && d < 2) { D[n] = d; q.push(n); } } } for (let c = 0; c < CELLS; c++) if (D[c] > 0) F[c] = side * D[c]; }
    return (this.clear_ = F);
  }
  private clear_?: Float32Array;
  /** Is there room behind him, or at least no less than before him? */
  private astern(h: Whale) { const at = (z: number) => sample(this.clear, norm(mad(h.at, h.dir, z / R))), tail = at(BODY[0]), nose = at(BODY[BODY.length - 1]); return tail > 0.3 || tail >= nose; }
  /** There is a good deal of him, and none of it goes through rock: wherever nose, tail or flank come too near he is moved off and round. As the water leaves him he settles along the basin and not across it. */
  private shoulder(h: Whale, dep: number, ok: (c: number) => boolean) {
    const F = this.clear, side = cross(h.at, h.dir), bed = this.water.bed; let along = 0, across = 0, turn = 0; const at = (z: number, x = 0) => norm(mad(mad(h.at, h.dir, z / R), side, x / R));
    for (const z of BODY) { const p = at(z), near = 0.3 - sample(F, p); if (near <= 0) continue; const gz = (sample(F, at(z + 0.12)) - sample(F, at(z - 0.12))) / 0.24, gx = (sample(F, at(z, 0.12)) - sample(F, at(z, -0.12))) / 0.24, g = Math.hypot(gz, gx) || 1; if (!(h.back && z > 0 && gz > 0) /* (what his front half lies across he leaves the way he came: put off it forwards while he swims backwards, he would stay there) */) along += (gz / g) * near; across += (gx / g) * near; turn += ((gx / g) * near * z) / 1.4; }
    if (along || across || turn) {
      h.tight = this.t + 0.7; const give = 1 - 0.85 * smooth(0.5, 1.4, h.held), k = Math.min(1, (3 * STEP) / (Math.hypot(along, across) + 1e-6)) * 0.6 * give, q = norm(mad(mad(h.at, h.dir, (along * k) / R), side, (across * k) / R)); if (this.water.d[cellAt(q)] > Math.min(dep, WHALE_DRAFT) * 0.8 && ok(cellAt(q))) h.at = q; h.v *= 1 - Math.min(0.1, Math.hypot(along, across) * 0.1);
      h.dir = tangent(rot(h.dir, h.at, clamp(turn * 0.6, -2.6 * STEP, 2.6 * STEP) * give), h.at);
    }
    if (dep < WHALE_DRAFT * 1.5) { const lie = (dir: V3) => { let e = 0; for (const z of BODY) e += Math.max(0, sample(bed, norm(mad(h.at, dir, z / R))) - h.alt + 0.1); return e; }; const e0 = lie(h.dir) - 0.003; for (const a of [0.3 * STEP, -0.3 * STEP]) { const q = tangent(rot(h.dir, h.at, a), h.at); if (lie(q) < e0 && lie(tangent(rot(h.dir, h.at, a * 24), h.at)) < e0 - 0.01) { h.dir = q; break; } } }
  }

  /** The lowest the sea can lie anywhere under this chapter's moon, less a slosh and a wade: ground deeper than this is never dry, and nobody plans to walk it. */
  private get ebb() { if (this.ebb_ !== undefined) return this.ebb_; const d = this.def; return (this.ebb_ = d.ice || d.flora ? -99 : this.sea - 0.5 * this.most - WADE - 0.12); }
  private ebb_?: number;
  private enter(_w: Walker, strict: boolean): Enter { return (a, b, dist) => footstep(this.land, a, b, dist, strict); }
  /** Can she take this step this instant? */
  private free(w: Walker, a: number, b: number) {
    return !this.block[b] && this.wetAt(b) <= FORD && this.climb(a, b) && !(this.land.sunlit?.(b) ?? false);
  }
  /** A ledge no bigger than a doormat, with no step on or off it. The sea can lift her onto one; no road leads down again. (Not a deck: that will come level.) */
  private perch(c: number): number[] | null {
    if (this.dyn[c]) return null; const nb = grid().nb8, P = [c]; for (let i = 0; i < P.length; i++) for (let k = 0; k < 8; k++) { const q = nb[P[i] * 8 + k]; if (q < 0 || this.block[q] || P.includes(q) || !this.climb(P[i], q) || !this.climb(q, P[i])) continue; if (P.push(q) > 3) return null; } return P;
  }
  /** From there she jumps, to the nearest ground below that is dry. */
  private getDown(w: Walker, c: number) {
    const P = this.perch(c), nb = grid().nb8; if (!P) return false; let best = -1, low = 1.3; for (const p of P) for (let k = 0; k < 8; k++) { const q = nb[p * 8 + k], drop = q < 0 ? 0 : this.floorAt(c) - this.floorAt(q); if (drop > 0.1 && drop < low && !this.block[q] && this.wetAt(q) <= WADE * 0.5 && !this.perch(q)) { low = drop; best = q; } }
    if (best < 0) return false; w.state = 'hop'; w.t = 0; w.hopFrom = w.pos; w.hopTo = cellDir(best); w.hopT = 0; w.path = []; w.repath = 0; w.looked = w.sure = -9; return true;
  }
  /** …as far as its height goes: never stricter than the planner, whose diagonal steps are longer. */
  private climb(a: number, b: number) { const rise = this.floorAt(b) - this.floorAt(a), r = Math.max(0.2, angle(cellDir(a), cellDir(b)) * R); return rise <= SLOPE * r + 0.05 && -rise <= SLOPE * r * (this.dyn[a] | this.dyn[b] ? 1.25 : 1) + 0.05; }

  /** The nearer end of the slanting step of her way that she is on just now, if she is on one: that carries her, and never the cell to either side, whatever it is. */
  private astride(w: Walker): number | undefined {
    if (w.state !== 'walk' && w.state !== 'flee' && w.state !== 'wait') return; const P = w.path, nb = grid().nb8; for (let k = Math.min(w.pi, P.length - 1); k >= w.pi - 1 && k > 0; k--) {
      const a = P[k - 1], b = P[k]; if (nb[a * 8 + 4] === b || nb[a * 8 + 5] === b || nb[a * 8 + 6] === b || nb[a * 8 + 7] === b) { const s = between(w.pos, a, b, 0.07); if (s >= 0) return s < 0.5 && w.on !== b ? a : b; }
    }
  }
  private stepWalker(w: Walker) {
    w.t += STEP; if (w.vessel) { w.state = 'aboard'; w.v = 0; w.wet = 0; return; }
    const step = this.astride(w); let c = step ?? cellAt(w.pos), wet = this.wetAt(c), rub = false;
    // Brushing past a wall is not standing on top of it: she stays with the ground beside it.
    if (step === undefined && w.state !== 'swim' && w.state !== 'hop' && (this.block[c] || this.floorAt(c) - w.alt > 0.45 /* rock, ice, or a deck above her */)) { const nb = grid().nb8, c0 = c; let bd = 99; for (let k = 0; k < 8; k++) { const q = nb[c0 * 8 + k]; if (q < 0 || this.block[q] || Math.abs(this.floorAt(q) - w.alt) > 0.35) continue; const d = angle(w.pos, cellDir(q)); if (d < bd) { bd = d; c = q; } } if (c !== c0) { rub = true; wet = this.wetAt(c); if (w.state === 'walk' || w.state === 'flee') w.pos = norm(slerp(w.pos, cellDir(c), 0.06)); /* (standing, `rest` sees to it) */ } }
    // Cutting the corner of a deep cell between two shallow ones is not falling in: count the path cell under her other foot.
    const ledge = (q: number) => step === undefined && wet <= WADE && w.state !== 'aboard' && w.state !== 'hop' && this.floorAt(q) < w.alt - 0.3 && q !== w.on && !(w.on >= 0 && angle(cellDir(w.on), cellDir(q)) * R < 0.35 && this.climb(w.on, q)); // (a dry shelf far below her feet counts as deep: from there she could never climb back)
    if ((wet > WADE || ledge(c)) && w.state !== 'swim') for (let k = Math.max(0, w.pi - 1); k <= w.pi + 6 && k < w.path.length; k++) { const q = w.path[k], d = this.wetAt(q); if (d <= WADE && Math.abs(this.floorAt(q) - w.alt) < 0.3 && angle(w.pos, cellDir(q)) * R < (wet > WADE ? 0.17 : 0.14)) { c = q; wet = d; break; } }
    // Nor is putting a foot over the lip of a cliff, while there is still cliff under the other one.
    if ((wet > WADE && w.state !== 'swim' && w.state !== 'hop' && w.alt > this.water.surf[c] + 0.3) || ledge(c)) { const nb = grid().nb8, c0 = c; let bd = wet > WADE ? 0.24 : 0.14; for (let k = 0; k < 8; k++) { const q = nb[c0 * 8 + k]; if (q < 0 || this.wetAt(q) > WADE || Math.abs(this.floorAt(q) - w.alt) > 0.4) continue; const d = angle(w.pos, cellDir(q)) * R; if (d < bd) { bd = d; c = q; wet = this.wetAt(q); } } }
    w.wet = wet; w.on = c;
    if (w.state === 'hop') {
      w.hopT = Math.min(1, w.hopT! + STEP / 0.55); w.pos = norm(slerp(w.hopFrom!, w.hopTo!, w.hopT)); w.dir = tangent(sub(w.hopTo!, w.hopFrom!), w.pos);
      w.alt = lerp(w.alt, Math.max(this.footing(w.pos), this.floorAt(cellAt(w.hopTo!))) /* over what she lands on, not down into the deep she jumps across */, 0.14) + Math.sin(w.hopT * Math.PI) * 0.03; if (w.hopT >= 1) this.set(w, 'idle'); return;
    }
    const foot = c === cellAt(w.pos) ? this.footing(w.pos) : this.floorAt(c); // (the other foot carries her)
    // (The front of a wave stands as high as her chest for a moment, and is past: so soon the sea does not take her.)
    w.under = wet > SWIM ? (w.under ?? 0) + STEP : 0;
    if (w.state !== 'swim' && wet > SWIM && (w.under > 0.25 || wet > 0.8)) {
      this.set(w, 'swim'); w.path = []; w.repath = 0; if (this.t - w.dried > 6) this.events.push({ type: 'swim', who: w.id, at: w.pos }); this.fire('event:swim'); // (bobbing up and down in one swell is one ducking)
      if (w.flame) { w.flame = false; w.out = true; this.events.push({ type: 'lantern-out', who: w.id, at: w.pos }); this.fire('event:lantern-out'); }
    }
    if (w.state === 'swim') return this.swim(w, c, wet);
    w.alt = damp(w.alt, foot, 16, STEP);
    if (w.state === 'light' || w.state === 'crank') { w.v = 0; if (w.t > (w.state === 'light' ? 0.9 : 1.1)) this.act(w); return; }

    // The sea (or the noon sun) comes for her: step back to safe ground.
    const run = (a: number, b: number) => !this.block[b] && Math.abs(this.floorAt(b) - this.floorAt(a)) < 0.3 && this.wetAt(b) < SWIM * 1.2;
    const burn = !this.told && this.sunlit(w.pos) /* (when all is done she stays with what is being said of her, wherever the shadow goes) */; w.sun = burn ? w.sun + STEP : Math.max(0, w.sun - STEP * 2);
    if ((wet > WADE || (burn && w.sun > 0.35)) && w.state !== 'flee') {
      const p = flood(c, run, (q) => q !== c && !this.sunlit(cellDir(q)) && this.wetAt(q) < (burn ? 1e-6 : 0.04) /* (what is still running off is dry enough, or she would go all the way home before a swell) */ && this.floorAt(q) > foot + (burn ? -9 : wet + 0.07))
        ?? flood(c, run, (q) => q !== c && this.wetAt(q) < 0.02 && !this.sunlit(cellDir(q)));
      if (p) { w.path = p; w.pi = 0; this.set(w, 'flee'); if (this.t - w.startled > 4) { this.events.push({ type: burn ? 'scorch' : 'flee', who: w.id, at: w.pos }); this.fire(burn ? 'event:scorch' : 'event:flee'); } w.startled = this.t; }
    }
    if (w.state === 'flee') {
      if (c === w.path[w.path.length - 1] || w.t > 6 || (rub ? ++w.rub : (w.rub = 0)) > 24 /* against a wall, getting nowhere */) { this.set(w, w.goal ? 'wait' : 'idle'); w.repath = 0.35; w.path = []; w.reach = false; }
      else { this.follow(w, w.speed * 1.05, run, 2, c); return; }
    }
    // The sea has put her light out: whatever she was at, she goes for fire by herself, and from there on to where she had been sent. (Sent anywhere since, she does as she is told.)
    if (w.out && !w.flame && !w.goal?.target && !w.goal?.then && this.lamps.some((l) => !l.lit)) { w.out = false; const f = this.nearestFire(w); if (f) { this.aim(w, { at: f.at, cell: cellAt(f.at), target: f.id, then: w.goal ?? undefined }); this.fire('event:fetch'); } }
    let g = w.goal; if (!g) {
      w.v = 0; if (w.state === 'sit') return; if (w.state !== 'idle') this.set(w, 'idle'); const l = w.t > 1 && w.steps && this.steps % 15 === 0 ? this.byhand(w, 0.9) : undefined; /* (what stands beside her door is not hers to begin with: that takes somebody to send her) */ if (l) this.aim(w, { at: l.at, cell: l.cell, target: l.id }); else this.rest(w, c); return;
    }

    // Moving targets: vessels drift.
    if (g.target) { const e = this.entityAt(g.target); if (e && angle(e, g.at) * R > 0.15) { g.at = [...e] as V3; g.cell = cellAt(e); } }
    const lampOf = (id?: string) => (id === undefined ? undefined : this.lamps.find((x) => x.id === id));
    // Sent to a dark lamp without fire: the first flame in reach will do, whichever it is, and she keeps an eye open for a nearer one. With fire in hand again, on with the errand.
    const aside = this.aside(g); if (g.then && (g.target ? w.flame && !aside : angle(w.pos, g.at) * R < 0.5)) { this.aim(w, g.then); g = w.goal!; }
    const dark = !w.flame && !aside && lampOf(g.then?.target ?? g.target); if (dark && !dark.lit) {
      const f = this.fires(w).find((q) => angle(w.pos, q.at) * R < REACH && Math.abs(this.floorAt(cellAt(q.at)) - w.alt) < 0.5); if (f) { w.dir = tangent(sub(f.at, w.pos), w.pos); w.v = 0; w.doing = f.id; this.set(w, 'light'); return; }
      if ((w.fire -= STEP) <= 0) { w.fire = 1.2; if (!g.then) { this.fetch(w); g = w.goal!; } else { const n = this.nearestFire(w), d = angle(w.pos, g.at) * R; if (n && n.id !== g.target && (n.open ? !w.reach || n.d < d * 0.7 : w.state === 'wait' && n.d < d * 0.6)) { this.aim(w, { at: n.at, cell: cellAt(n.at), target: n.id, then: g.then }); g = w.goal!; } } }
    }
    const near = angle(w.pos, g.at) * R, vessel = g.target && (this.boats.find((b) => b.id === g.target) ?? this.whales.find((b) => b.id === g.target)), l = lampOf(g.target);
    if (vessel && near < (('freed' in vessel) ? 1.75 : w.state === 'wait' ? 1.8 : 1.15) /* she can always get back in from as far as she can step out */ && !vessel.rider && Math.abs(vessel.alt - w.alt) < ('freed' in vessel ? BACK : HULL) && !('freed' in vessel && vessel.stranded)) {
      vessel.rider = w.id; w.vessel = vessel.id; w.goal = null; this.set(w, 'aboard'); vessel.path = []; vessel.repath = 0; if (g.then) { this.aim(w, g.then); w.asked = true; } this.events.push({ type: 'board', who: w.id, id: vessel.id, at: w.pos }); this.fire('event:board'); this.fire('boarded'); return;
    }
    // Its flame is under the ice, or under water: she stands over it and waits.
    const iced = !!l && !l.lit && this.water.open[l.cell] === 0 && this.deck[l.cell] > l.ground + Math.min(l.h, 0.5), under = iced || (!!l && !l.lit && (this.drowned(l) || this.t - l.under < CLEAR /* (between two waves is no time to light a lamp) */));
    if (iced && near < REACH) this.fire('event:iced');
    if (g.target && !vessel && !under && near < REACH && Math.abs(this.floorAt(g.cell) - w.alt) < 0.5) {
      const s = this.sluices.find((x) => x.id === g.target), o = this.walkers.find((x) => x.id === g.target); w.dir = tangent(sub(g.at, w.pos), w.pos); w.v = 0;
      if (l && this.refuse(l.id, w.id)) return this.done(w); // (another went out while she was on her way)
      if (l && !l.lit && w.flame && this.def.lamps.find((x) => x.id === l.id)?.both && this.walkers.some((x) => x !== w && angle(x.pos, l.at) * R > REACH + 0.25)) { if (w.state !== 'wait') { this.set(w, 'wait'); this.fire('event:company'); } return this.rest(w, c); }
      { const D = l && !l.lit && w.flame && this.def.lamps.find((x) => x.id === l.id); if (D && D.argue) { if (this.argued < 0) { this.argued = this.t; this.fire('event:both'); } if (this.t - this.argued < D.argue) { if (w.state !== 'wait') this.set(w, 'wait'); return this.rest(w, c); } } } // (it stays dark for as long as they are said to argue)
      if ((l && ((!l.lit && w.flame) || (l.lit && !w.flame))) || (g.target === 'hearth' && !w.flame) || (o && !w.flame && o.flame)) { w.doing = g.target; return this.set(w, 'light'); }
      if (s && !s.open && this.def.sluices!.find((x) => x.id === s.id)!.hold?.(this)) { if (w.state !== 'wait') { this.set(w, 'wait'); this.fire('event:held'); } return this.rest(w, c); }
      if (s && s.open === g.turn) return this.done(w); if (s) { w.doing = s.id; return this.set(w, 'crank'); }
      if (!l || l.lit) return this.done(w); // (at a dark lamp with no fire in the world she stays, in case there is one again)
    }
    if (!g.target && near < 0.16) return this.done(w);
    // On her way past a lamp that has never burned she stops and lights it, and goes on.
    if (this.steps % 6 === 0 && (w.state === 'walk' || w.state === 'wait')) { const l = this.byhand(w, REACH, true); if (l && l !== lampOf(g.target)) { w.dir = tangent(sub(l.at, w.pos), w.pos); w.v = 0; w.doing = l.id; return this.set(w, 'light'); } }

    if (w.state === 'wait' && w.t > 0.6 && w.path.length <= 1 && this.getDown(w, c)) return;

    // The way. As long as the one she is on is dry to its end there is nothing to think about; otherwise she looks again, a few thousand cells a step.
    let y = this.ways.get(w); if (!y) this.ways.set(w, (y = new Way(this.land))); const T = this.toil(w);
    if (!y.busy && (w.repath -= STEP) <= 0 && !(this.t < T.care && w.pi < w.path.length - 1)) {
      const far = g.target ? REACH * 0.7 : 0, end = w.path[w.path.length - 1];
      w.repath = 0.34; if (!(w.pi < w.path.length - 1 && w.reach && this.t - w.looked < 2 && angle(cellDir(end), g.at) * R <= (vessel ? 1 : far + 0.1) && this.dry(w))) { y.doors = this.doors(g); y.begin(c, g.cell, far, 'both', 24000, vessel ? ('freed' in vessel ? 1.65 : 1.05) : 0, vessel && 'freed' in vessel ? vessel.alt + BACK - 0.06 : 99); } else w.sure = this.t;
    }
    if (y.busy && y.run(LOOK)) {
      // A wave over the road is no reason to turn round and take another: she goes on to the edge of it, and only then thinks again.
      if (!(!y.open && this.t - w.sure < 1.6 && w.path.length > 1)) { w.path = y.route.cells; w.pi = 0; for (let k = Math.min(6, w.path.length - 2); k >= 0; k--) if (w.path[k] === c) { w.pi = k + 1; break; } w.reach = y.route.reached; if (y.open) w.sure = this.t; w.looked = this.t; if (T.fresh) { T.fresh = false; T.care = this.t + 5; } }
      if (!y.route.reached && !vessel) { if (this.embark(w, c)) return; if (w.asked) { const b = this.boats.filter((x) => !x.rider).sort((p, q) => angle(p.at, w.pos) - angle(q.at, w.pos))[0]; if (b && !b.afloat) this.aground(b, w); } } w.asked = false; // where only the boat goes
    }
    if (y.busy && w.path.length <= 1 && w.state !== 'wait') { w.v = damp(w.v, 0, 14, STEP); return; } // still thinking
    // Look a couple of cells ahead; stop dry-shod at the edge.
    const P = w.path, need = w.state === 'wait' ? (w.t < 0.5 ? 99 : 5) : 2; let ahead = need < 99 && !this.bogged(w, T) && !(w.state === 'wait' && !w.reach && P.length < 5) /* as near as she can get, or a step back from it: near enough */, prev = w.pi > 0 ? P[w.pi - 1] : c;
    for (let k = w.pi, m = 0; ahead && k < P.length && m < need; k++) { if (P[k] === c) { prev = c; continue; } if (!this.free(w, prev, P[k])) { ahead = false; break; } prev = P[k]; m++;
      if (this.dyn[P[k]] & 1 && this.rafts.some((r) => r.cells.includes(P[k]) && !r.cells.includes(c))) break; } // a raft she can step onto is far enough: past it there is only water, and she would wait at its edge for ever
    if (w.age === 'old' ? !this.steady(w, T, c) : this.def.patient ? this.wary(w, c) : this.sun?.scorch ? this.still < 5 && this.ebbing(w, c) : ahead && this.still < 2.5 && this.turning(w, T, c)) ahead = false;
    if (P.length <= 1 || !ahead) {
      w.v = damp(w.v, 0, 14, STEP); T.care = 0; if (w.state === 'wait' && w.t > 1) T.t = -1;
      if (P.length > 1) w.dir = turnTan(w.dir, tangent(sub(cellDir(P[Math.min(P.length - 1, w.pi + 2)]), w.pos), w.pos), w.pos, 5 * STEP);
      if (P.length === 1 && w.reach && !g.target && near < 0.5) return this.done(w);
      if (w.state !== 'wait') { this.set(w, 'wait'); if (this.t - w.startled > 3 && this.t - w.waited > 4) { w.waited = this.t; this.events.push({ type: 'wait', who: w.id, at: w.pos }); } this.fire('event:wait'); }
      if (this.ends.has(w) && w.t > 2.5) { w.goal = null; this.settle(w); return; } // no dry way to the bench after all
      this.rest(w, c); return;
    }
    if (w.state !== 'walk') this.set(w, 'walk');
    if (!this.abreast(w, c)) this.follow(w, w.speed * (wet > 0.03 ? 0.72 : 1), (a, b) => this.free(w, a, b), this.t < T.care ? 0 : 6, c);
    if (w.pi >= P.length - 1 && !g.target && angle(w.pos, cellDir(P[P.length - 1])) * R < 0.12) this.done(w);
  }
  /** Open sea well out, one cell in nine: from the swell there one can tell how much is still to come. */
  private get offing() { return (this.offing_ ??= Array.from({ length: Math.ceil(CELLS / 9) }, (_, i) => i * 9).filter((c) => this.ground[c] < this.sea - 0.7)); }
  private offing_?: number[]; /** when the two of them came together at the lamp they argue about */ private argued = -1;
  /** At eighty-one she does not race the sea. (It swings for some seconds after the moon has come to rest, and what falls dry in the trough is soon under water again.) Before low ground she stands until all of it, as far as the next that is high, lies dry and will stay so where the moon is going, the moon has come to rest, and what is left of the swell will not reach it. */
  private steady(w: Walker, T: Toil, c: number) {
    if (this.steps % 6 === 0) { const p = w.path[Math.min(w.path.length - 1, w.pi + 14)] ?? c, D = grid().dir, x = D[p * 3], y = D[p * 3 + 1], z = D[p * 3 + 2]; T.swell *= 0.93; for (const q of this.offing) { const a = D[q * 3], b = D[q * 3 + 1], e = D[q * 3 + 2]; if (a * x + b * y + e * z > 0.92) T.swell = Math.max(T.swell, Math.abs(this.water.bed[q] + this.water.d[q] - this.tideAt([a, b, e]))); } }
    const P = w.path, D = grid().dir, high = (q: number) => this.floorAt(q) > this.sea + 0.35; if (w.state !== 'wait' && !(high(c) && P.slice(w.pi, w.pi + 4).some((q) => !high(q)))) return true;
    let low = false; for (let k = Math.max(1, w.pi); k < P.length; k++) {
      const q = P[k], f = this.floorAt(q); if (high(q)) { if (low) break; continue; } low = true;
      if (!this.free(w, P[k - 1], q) || this.wetAt(q) > PLAN || this.tideAt([D[q * 3], D[q * 3 + 1], D[q * 3 + 2]]) + 0.8 * T.swell - f > PLAN) return false;
    }
    return !low || this.still > 0.8;
  }
  /** While the moon is being taken about, what falls dry in a swell may be on its way under water again. She does not go down onto it, to be chased home a moment later, but waits at the last place that will stay dry. (Once she is on such ground there is nothing for it but to go on.) */
  private turning(w: Walker, T: Toil, c: number) {
    if (this.sun || this.def.ice) return false; if (this.steps % 12 && this.t - T.asked < 0.2) return T.stay; T.asked = this.t; return (T.stay = !this.coming(c) && w.path.slice(w.pi, w.pi + 5).some((q) => this.coming(q)));
  }
  /** Will the open sea stand over it, or as good as, when it has come to rest where the moon is being taken? (What lies behind a wall or a shut gate it does not get to.) */
  private coming(c: number) {
    const D = grid().dir, bed = this.water.bed, rest = (q: number) => this.tideAt([D[q * 3], D[q * 3 + 1], D[q * 3 + 2]]); if (this.dyn[c] || rest(c) - bed[c] < -0.06) return false;
    return !!flood(c, (_a, q) => bed[q] < rest(q) + 0.1, (q) => bed[q] < this.sea - 0.9, 2500);
  }
  /** At noon two pull at the sea, and when one of them moves it runs off the low road for a moment and comes back. She lets it: is this the edge of such a road? */
  private ebbing(w: Walker, c: number) { const low = (q: number) => this.floorAt(q) < this.sea - 0.05 && !this.dyn[q]; return (w.state === 'wait' || !low(c)) && w.path.slice(w.pi, w.pi + 5).some(low); }
  /** (LevelDef.patient) Where the moon is for ever being taken from one to the other, a road is bare for a moment as she passes, and the sea comes back behind her. So she waits up on the high ground and not down at the edge, and goes when it is dry as far as the next, and the moon at rest. */
  private wary(w: Walker, c: number): boolean {
    const high = (q: number) => this.floorAt(q) > this.sea + 0.45 || !!this.dyn[q], P = w.path; if ((w.state !== 'wait' && !high(c)) || !P.slice(w.pi, w.pi + 4).some((q) => !high(q))) return false; if (this.still < this.def.patient!) return true;
    for (let k = w.pi, low = false; k < P.length; k++) { if (high(P[k])) { if (low) return false; continue; } low = true; if (this.wetAt(P[k]) > PLAN) return true; } return false;
  }
  /** Is she getting anywhere? Whatever keeps her on the spot (two ways that each look shorter from the other's first step, a corner she cannot quite get round), she notices after three seconds, or when she has turned back four times:
   *  then she takes the way she has cell by cell, without another thought; and when twice that has not helped she gives it up for a while and stands. */
  private bogged(w: Walker, T: Toil) {
    if (this.t < T.halt && !(this.still === 0 && this.t > T.halt - 6)) return true; if (w.state !== 'walk' || this.steps % 6 || !w.path.length) return false;
    let left = angle(w.pos, cellDir(w.path[Math.min(w.pi, w.path.length - 1)])) * R; for (let k = w.pi + 1; k < w.path.length; k++) left += angle(cellDir(w.path[k - 1]), cellDir(w.path[k])) * R;
    if (T.t < 0) { T.t = this.t; T.best = left; T.turns = 0; } else if (left < T.best - 0.1) { T.best = left; T.t = this.t; if (left < T.mark - 2) T.bogs = 0; } else if (left > T.best + 0.4) { T.best = left; T.t = this.t; T.turns = Math.max(0, T.turns - (this.t - T.turned) / 3) + 1; T.turned = this.t; }
    if (this.t - T.t < 3 && T.turns <= 3) return false; T.t = -1; T.mark = left; T.care = 0; if (++T.bogs > 2) { T.bogs = 0; T.halt = this.t + 9; return true; } T.fresh = true; w.looked = -9; w.repath = 0; return false;
  }
  private toil(w: Walker) { let T = this.toils.get(w); if (!T) this.toils.set(w, (T = { t: -1, best: 0, turns: 0, turned: 0, mark: 0, bogs: 0, fresh: false, care: 0, halt: 0, book: -1, swell: 0, asked: -9, stay: false })); return T; }
  private toils = new Map<Walker, Toil>();
  /** Is the rest of her path still dry, step for step? */
  private dry(w: Walker) { const P = w.path; for (let k = Math.max(1, w.pi); k < P.length; k++) if (!this.free(w, P[k - 1], P[k]) || this.wetAt(P[k]) > PLAN) return false; return true; }
  /** How far the sea stands over the wick; below 0, how far it still has to climb. */
  private over(l: Lamp) { return this.water.open[l.cell] > 0 ? this.water.bed[l.cell] + this.water.d[l.cell] - l.ground - l.h : -9; }
  private drowned(l: Lamp) { return this.over(l) > 0; }
  /** Where the open sea comes to rest over a place when the moon is where she has been told to go. */
  private tideAt(d: V3) { return this.sea - this.lowered + this.pull * P2(dot(d, this.moon.target)); }
  /** On the way home a child goes beside whoever has come for her, not behind: at arm's length, on whichever side there is room for her, as long as they have the same way. */
  private abreast(w: Walker, c: number): boolean {
    if (!this.told || w.age !== 'child' || !this.ends.has(w)) return false; const o = this.walkers.find((x) => x !== w && x.age !== 'child' && x.state === 'walk' && this.ends.has(x) && !!x.goal && angle(x.pos, w.pos) * R < 1.1 && angle(x.goal.at, w.goal!.at) * R < 1); if (!o) return false;
    const side = cross(o.pos, o.dir), now = dot(sub(w.pos, o.pos), side) < 0 ? -1 : 1, room = (p: V3) => { const n = Math.ceil((angle(w.pos, p) * R) / 0.05); let prev = c; for (let i = 1; i <= n; i++) { const q = cellAt(norm(mad(w.pos, sub(p, w.pos), i / n))); if (q !== prev && (this.block[q] || Math.abs(this.floorAt(q) - this.floorAt(prev)) > 0.2 || this.wetAt(q) > 0.05)) return false; prev = q; } return Math.abs(this.floorAt(prev) - o.alt) < 0.3; };
    const p = [now, -now].map((s) => norm(mad(o.pos, side, (s * 0.3) / R))).find(room); if (!p) return false; const d = angle(w.pos, p) * R, was = w.pos; w.pos = turnToward(w.pos, p, Math.min(d, w.speed * (1 + Math.min(0.8, 4 * d)) * STEP) / R); w.v = damp(w.v, (angle(was, w.pos) * R) / STEP, 8, STEP);
    w.dir = turnTan(w.dir, d > 0.15 ? tangent(sub(p, was), w.pos) : tangent(o.dir, w.pos), w.pos, 5 * STEP); return true;
  }
  /** `c`: the cell that carries her. `look`: how many cells ahead she cuts across; 0: from the middle of one to the middle of the next, no short cuts. */
  private follow(w: Walker, speed: number, ok: (a: number, b: number) => boolean, look: number, c: number) {
    const P = w.path, last = P.length - 1; if (look || angle(w.pos, cellDir(c)) * R < 0.05) for (let j = Math.min(last - 1, w.pi + look); j >= w.pi; j--) if (P[j] === c) { w.pi = j + 1; break; } // (`pi`: the next one after the cell that carries her)
    // String-pull: aim at the farthest nearby path cell in clear line of sight. (From the cell that carries her, which is not always the one she is over; and with a hand's breadth to spare on either side, for a corner that the eye just misses, the foot just catches.)
    const line = (to: V3) => {
      const n = Math.ceil((angle(w.pos, to) * R) / 0.03), s = cross(w.pos, sub(to, w.pos)), m = 0.025 / R / (Math.hypot(s[0], s[1], s[2]) || 1);
      for (let o = -1; o < 2; o++) { let prev = c; for (let i = 0; i <= n; i++) { const f = i / n || 0, q = cellAt([0, 1, 2].map((k) => w.pos[k] + (to[k] - w.pos[k]) * f + s[k] * m * o)); if (q !== prev) { if (!ok(prev, q)) return false; prev = q; } } } return true;
    };
    const T = this.toil(w); let k = look && T.book !== c ? Math.min(last, w.pi + look) : -1, to = cellDir(P[Math.max(k, w.pi)]); while (k >= w.pi && !line(to) && --k >= w.pi) to = cellDir(P[k]);
    // Nothing in sight: a corner. Then by the book, for that is how the way was looked at: from the middle of the cell that carries her straight to the middle of the next, and no short cuts till she is there.
    if (k < w.pi) { T.book = c; to = cellDir(P[w.pi]); if (P[w.pi] !== c && !(P[w.pi - 1] === c && between(w.pos, c, P[w.pi], 0.035) >= 0)) { const m = cellDir(c); if (angle(w.pos, m) * R > 0.03) to = m; else if (P[w.pi - 1] !== c) { if (T.care > this.t) { T.care = 0; T.fresh = true; } /* (she has come off it: another, from here) */ w.looked = -9; w.repath = 0; w.v = damp(w.v, 0, 14, STEP); return; } } }
    const d = angle(w.pos, to) * R; if (d < 1e-3) { w.pi = Math.min(P.length - 1, w.pi + 1); return; }
    const want = tangent(sub(to, w.pos), w.pos); w.dir = turnTan(w.dir, want, w.pos, 9 * STEP);
    const align = sat(dot(w.dir, want) * 1.4 - 0.2); w.v = damp(w.v, speed * (0.25 + 0.75 * align), 8, STEP);
    const mv = Math.min(d, w.v * STEP); w.pos = norm(mad(w.pos, want, mv / R)); w.dir = tangent(w.dir, w.pos);
    w.stride += mv; if (w.stride > 0.42) { w.stride = 0; w.steps++; const c = cellAt(w.pos); this.events.push({ type: 'step', who: w.id, at: w.pos, ground: this.groundKind(w, c) }); }
  }
  /** Standing still: on the ground and not beside it, a little back from any edge, and not inside one another. `c`: the cell that carries her. */
  private rest(w: Walker, c: number) {
    const nb = grid().nb8, p = w.pos, G: [V3, number, number][] = []; for (let k = 0; k < 8; k++) { const q = nb[c * 8 + k]; if (q >= 0 && (this.block[q] || Math.abs(w.alt - this.floorAt(q)) > 0.45)) G.push([cellDir(q), this.block[q] || this.floorAt(q) > w.alt ? 0.29 : 0.4, 0]); }
    this.walkers.forEach((o, i) => { if (o !== w && !o.vessel) G.push([o.pos, 0.42, this.walkers.indexOf(w) < i ? 1 : -1]); }); const m = cellDir(c);
    // Everything leans on her a little; and she moves only as long as that really eases it, or between two walls she would tremble for ever.
    const press = (x: V3, v?: V3[]) => { let e = 0; const out = cellAt(x) !== c; if (out) { const d = angle(x, m) * R; e += 0.05 + d * d; v?.push(scale(tangent(sub(m, x), x), 0.2)); } for (const [q, want, side] of G) { const d = angle(x, q) * R; if (d < want) { e += (want - d) ** 2; v?.push(scale(d > 0.01 ? tangent(sub(x, q), x) : tangent(cross(x, [side, 1, 0.3]), x), want - d)); } } return e; };
    const V: V3[] = [], e0 = press(p, V); if (!V.length) return; const v = V.reduce(add), n = Math.hypot(v[0], v[1], v[2]); if (n < 0.03) return; const q = norm(mad(p, v, (Math.min(n * 3, 0.5) * STEP) / n / R)), e = cellAt(q); if (press(q) > e0 - 1e-5) return;
    if (e !== c && e !== cellAt(p) && (this.block[e] || Math.abs(this.floorAt(e) - w.alt) > 0.3 || this.wetAt(e) > Math.min(w.wet, PLAN) + 0.02 || (this.land.sunlit?.(e) ?? false))) return; w.pos = q; w.dir = tangent(w.dir, q);
  }
  /** Finished for tonight: where each goes when the last lamp burns, if there is a dry way to it. */
  private ends = new Map<Walker, { sit?: boolean; face?: V3 }>(); /** the last lamp was lit just now, before our eyes: this is the end of the chapter, and not a world that is wandered in afterwards */ private told = false;
  private stroll() {
    this.told = true;
    for (const a of this.def.after ?? []) if (a.join) this.join({ flame: false, ...a.join });
    const all = this.def.after ?? [], of = (a: (typeof all)[number]) => a.join?.id ?? a.who ?? this.walkers[0].id;
    for (const a of all) {
      const w = this.walkers.find((x) => x.id === of(a)); if (!w || w.vessel || w.state === 'swim' || this.ends.has(w) || angle(w.pos, a.to) > (a.within ?? 180) * DEG) continue; const from = cellAt(w.pos), b = a.sit ? this.bench(a.to, 1.6) : undefined;
      // (One look whether the bench can be got to at all, before trying the places at it one by one: a search that fails goes through everything she can reach.)
      const ok = (p: V3) => this.walk(from, cellAt(p), 0).reached, near = b && this.walk(from, cellAt(b.at), 0.8), at = (near && near.reached ? this.before(b, w).slice(0, 4).find(ok) ?? cellDir(near.cells[near.cells.length - 1]) : undefined) ?? [this.stand(a.to)].find(ok); if (!at && all.slice(all.indexOf(a) + 1).some((b) => of(b) === w.id)) continue; /* (there is a second place, for when there is no dry way to the first) */ this.ends.set(w, a); if (a.pace) w.speed = a.pace; const to = at && { at, cell: cellAt(at) }; if (to) this.aim(w, a.via && ok(a.via) ? { at: a.via, cell: cellAt(a.via), then: to } : to); else this.settle(w);
    }
  }
  /** The bench that is meant, if one stands within `far` of p, and the way it looks. */
  private bench(p: V3, far: number) { let o: { at: V3; front: V3 } | undefined; for (const q of this.def.props ?? []) if (q.kind === 'bench') { const d = angle(q.at, p) * R; if (d < far) { far = d; o = { at: q.at, front: Array.isArray(q.rot) ? tangent(sub(q.rot, q.at), q.at) : rot(tangent([0, 1, 0], q.at), q.at, -(q.rot ?? 0) * DEG) }; } } return o; }
  /** Places from which one sits down on it, best first: in front, near enough for the figure to take it (which it does within 0.95), and each to her own end if there are two. */
  private before(b: { at: V3; front: V3 }, w: Walker): V3[] {
    const h = this.floorAt(cellAt(b.at)), side = this.walkers.length > 1 ? (this.walkers.indexOf(w) ? 0.2 : -0.2) : 0, p = norm(mad(mad(b.at, b.front, 0.3 / R), cross(b.at, b.front), side / R));
    return cellsNear(b.at, 0.8).filter((c) => !this.block[c] && Math.abs(this.floorAt(c) - h) < 0.3 && this.wetAt(c) < 0.02).map(cellDir).sort((x, y) => dot(y, p) - dot(x, p)).slice(0, 12);
  }
  /** Down she sits, and looks at the water. */
  private settle(w: Walker) {
    const a = this.ends.get(w), b = a?.sit ? this.bench(w.pos, 0.9) : undefined; this.ends.delete(w); if (!a || w.wet > 0.02) return; if (b) w.dir = tangent(b.front, w.pos); else if (a.face) w.dir = tangent(sub(a.face, w.pos), w.pos); w.goal = null; w.v = 0;
    if (a.sit) { this.set(w, 'sit'); this.events.push({ type: 'sit', who: w.id, at: w.pos }); this.fire('event:sit'); }
  }
  private groundKind(w: Walker, c: number) {
    if (this.water.open[c] === 0) return 'ice' as const; if (w.wet > 0.02) return 'wet' as const; if (this.deck[c] > this.water.bed[c]) return 'wood' as const;
    const p: Paint = [0, 0, 0, 0], h = this.terrain.height(w.pos, p); return p[3] > 0.5 ? 'snow' as const : p[0] > 0.4 || p[1] > 0.4 ? 'stone' as const : h < 0.22 ? 'sand' as const : 'grass' as const;
  }
  private swim(w: Walker, c: number, wet: number) {
    const s = this.water.surfaceAt(w.pos); w.alt = damp(w.alt, s - 0.2, 6, STEP); w.v = 0.8;
    const B = this.boats.find((b) => !b.rider && b.afloat && angle(b.at, w.pos) * R < 4);
    if (B && angle(B.at, w.pos) * R < 0.7) { B.rider = w.id; w.vessel = B.id; B.path = []; B.repath = 0; w.path = []; w.repath = 0; w.dried = this.t; this.set(w, 'aboard'); this.events.push({ type: 'board', who: w.id, id: B.id, at: w.pos }); this.fire('event:board'); this.fire('boarded'); return; }
    if ((w.repath -= STEP) <= 0 || !w.path.length) { w.repath = 0.6; const by = (_a: number, b: number) => !this.block[b] && this.floorAt(b) - s < 0.4 /* not through a wall */, dry = (q: number) => this.wetAt(q) < 0.05 && this.floorAt(q) - s < 0.35; w.path = (B ? flood(c, by, (q) => angle(cellDir(q), B.at) * R < 0.5, 4000) : null) ?? flood(c, by, (q) => dry(q) && !this.perch(q), 12000) ?? flood(c, by, dry, 12000) ?? []; w.pi = 0; }
    const v = c * 3, cur: V3 = [this.water.vel[v], this.water.vel[v + 1], this.water.vel[v + 2]]; let d: V3 = scale(cur, 0.4);
    const P = w.path; while (w.pi < P.length - 1 && angle(w.pos, cellDir(P[w.pi])) * R < 0.2) w.pi++;
    if (P.length) { const to = tangent(sub(cellDir(P[Math.min(P.length - 1, w.pi + 1)]), w.pos), w.pos); d = add(d, scale(to, 1.25)); w.dir = turnTan(w.dir, to, w.pos, 3 * STEP); }
    const open = (x: V3) => !this.block[cellAt(x)] && this.floorAt(cellAt(x)) < s + 0.4, q = norm(mad(w.pos, d, STEP / R)); if (open(q)) w.pos = q;
    // Round the corner of a wall by the middle of the channel; one stroke may carry her past the very point where two corners meet.
    else snag: for (const e of [P[w.pi], P[w.pi - 1], c]) if (e !== undefined && angle(w.pos, cellDir(e)) * R > 0.02) { const z = tangent(sub(cellDir(e), w.pos), w.pos); for (let k = 1; k < 7; k++) { const x = norm(mad(w.pos, z, k * STEP / R)); if (open(x)) { w.pos = x; break snag; } } }
    if (wet < SWIM * 0.6) { this.set(w, 'idle'); w.dried = this.t; w.path = []; w.repath = 0; this.events.push({ type: 'ashore', who: w.id, at: w.pos }); this.fire('event:ashore'); if (w.goal?.target && this.lamps.some((l) => l.id === w.goal!.target && !l.lit) && !w.flame) this.call(w.goal.target, w.id); }
  }
  private set(w: Walker, s: Walker['state']) { w.state = s; w.t = 0; }
  private done(w: Walker) {
    const g = w.goal; this.events.push({ type: 'arrive', who: w.id, at: w.pos }); if (g?.target) { this.fire('near:' + g.target); this.fire('near'); }
    w.goal = g?.then && !(w.flame && this.lamps.some((l) => l.id === g.then!.target && l.lit)) /* (lit in the meantime) */ ? g.then : null; w.path = []; w.repath = 0; w.v = 0; this.set(w, 'idle'); if (!w.goal && this.ends.has(w)) this.settle(w);
  }
  /** Finish a lighting / cranking gesture. It is for what she bent down to, even if she has been sent elsewhere since. */
  private act(w: Walker) {
    const id = w.doing, l = this.lamps.find((x) => x.id === id), s = this.sluices.find((x) => x.id === id), was = w.flame, up = l && !l.lit && was ? this.def.lamps.find((x) => x.id === id)?.rest : undefined; w.doing = null;
    if (w.state === 'crank' && s && !(w.goal?.target === s.id && s.open === w.goal.turn)) { s.open = !s.open; this.events.push({ type: 'sluice', id: s.id, at: s.at, open: s.open }); this.fire('event:sluice'); this.fire('sluice:' + s.id); }
    else if (l && !l.lit && w.flame) { if (this.drowned(l) || this.saved(l)) return this.set(w, 'idle'); l.lit = true; l.t = this.t; this.events.push({ type: 'light', id: l.id, at: l.at }); this.fire('lamp:' + l.id); this.fire('lamps:' + this.litCount); this.fire('lamp'); if (this.has('douse:' + l.id)) this.fire('event:relit'); }
    else if (!w.flame && (!l || l.lit)) { w.flame = true; this.events.push({ type: 'lantern-lit', who: w.id, at: w.pos }); this.fire('event:lantern-lit'); }
    if (w.goal?.target === id) { this.done(w); if (up && !w.goal) this.aim(w, { at: up, cell: cellAt(up) }); } else { if (!was && w.goal?.then && !this.aside(w.goal)) this.aim(w, w.goal.then); this.set(w, 'idle'); }
  }
  private stepLamps() {
    let all = this.lamps.length > 0;
    for (const l of this.lamps) {
      // When the sea is a hand's breadth below the wick the flame begins to gutter, and at a low lamp already when the moon is taken where the sea will drown it: whoever has her in hand sees it in time to turn back. A wave that only goes by does not put it out.
      const o = this.over(l), low = !l.lit ? 0 : Math.max(smooth(-0.1, 0.02, o), l.low && this.t - l.t > 1 ? 0.8 * smooth(-0.02, 0.06, this.tideAt(l.at) - l.ground - l.h) : 0); if (o > 0) l.under = this.t; l.gasp = l.lit && o > 0 ? l.gasp + STEP : Math.max(0, l.gasp - 2 * STEP);
      l.glow = damp(l.glow, l.lit ? 1 - low * (0.42 + 0.36 * Math.sin(this.t * 23 + l.cell) * Math.sin(this.t * 9.1)) : 0, l.lit ? 3 + 13 * low : 7, STEP);
      if (l.lit && l.gasp > (o > 0.3 ? 1.2 : GASP) && this.t - l.t > FRESH) { l.lit = false; this.events.push({ type: 'douse', id: l.id, at: l.at }); this.fire('event:douse'); this.fire('douse:' + l.id); }
      all &&= l.lit;
    }
    if (this.complete) { const t = this.completeT; this.completeT += STEP; if (t < 0.5 && this.completeT >= 0.5) this.stroll(); if (this.told && this.def.closing?.moon) this.rise(t); return; }
    const f = this.def.finish;
    if (all) this.fire('all-lit');
    if (!all) this.way = 0; if (all && this.paved() && (!f || this.walkers.filter((w) => !f.who || w.id === f.who).every((w) => angle(w.pos, f.at) * R < (f.r ?? 0.8)))) {
      this.complete = true; if (this.sun?.scorch && angle(this.moon.dir, this.sun.dir) < 7 * DEG) this.moon.target = [...this.sun.dir] as V3; // near enough to put it out is near enough to stand exactly before it, for the last picture
      this.events.push({ type: 'complete' }); this.fire('complete');
    }
  }

  /** The closing picture as it should be now. `turned` is called when it has become another one: what was worked out for the last does not hold for it. */
  closing(turned?: () => void): LevelDef['closing'] {
    const c = this.def.closing, d = c?.first && this.completeT < c.first.secs ? c.first : c, m = this.moon.dir, a = this.walkers[this.active].pos, e = norm(cross([0, 1, 0], a)), from = Math.atan2(dot(m, e), dot(m, cross(a, e))) / DEG, aside = !!d?.moon && Math.abs(((from - this.from + 540) % 360) - 180) > 15 && angle(m, this.moon.target) < 1 * DEG; if (d === this.asked && !aside) return this.scene; if (this.asked) turned?.(); this.asked = d;
    if (d?.moon) { const up = Math.abs(d.yaw ?? 0) < 90 && d.tilt !== undefined ? 90 - angle(a, m) / DEG : 0; /* (the higher she stands, the lower down the eye that has them both) */ this.from = from; this.scene = { ...d, moon: Math.abs(d.yaw ?? 0) < 90 /* (seen from where she is, she is not to be looked for in it) */, yaw: (d.yaw ?? 0) - from, tilt: up ? clamp(d.tilt! + up, 24, 66) : d.tilt }; } else this.scene = d; return this.scene;
  }
  /** Where the lines are about somebody looking up at the moon (`Closing.moon`), she has to be up there. The low road lies a quarter of the world away from her: there she stands under the edge of it, and no picture holds them both.
   *  So while it is a face that is seen, she comes up over the edge, and no further than she might have stood anyway; and she is there when the picture turns to her, not before (or it would be looked for anew, with her in it). */
  private rise(t: number) { const a = this.walkers[this.active].pos, m = this.moon, g = angle(a, m.target) / DEG, late = (this.def.closing!.first?.secs ?? 3) - 0.2 - (g - 74) / 8; if (g > 74 && t > late && !m.held) m.target = slerp(a, m.target, Math.max(74, g - 8 * STEP) / g); }
  private scene: LevelDef['closing']; private asked: LevelDef['closing']; /** (the bearing of the moon from her when that picture was made) */ private from = 0;

  // ---------------------------------------------------------------- story
  private fire(k: string) {
    if (k === 'idle') return; this.happened.add(k); this.when.set(k, this.t); const B = this.beats;
    for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.on === k || (b.on.includes('|') && b.on.split('|').includes(k))) i -= this.cue(i); }
  }
  /** Its moment has come. A beat is spoken once, unless it may come round again; returns 1 when it is gone from the list. */
  private cue(i: number) {
    const b = this.beats[i]; if (b.every) { if ((this.again.get(b) ?? 0) > this.t) return 0; this.again.set(b, this.t + b.every); } else this.beats.splice(i, 1);
    this.queued.push({ t: this.t + (b.after ?? 0), b, t0: this.t }); return b.every ? 0 : 1;
  }
  private again = new Map<Beat, number>(); /** when each trigger last fired */ private when = new Map<string, number>();
  /** Is there anything left to prompt? Not when it has been done between the moment and the words. ('near' is two things, and 'moved' may have been the wrong way: those the shell judges.) */
  private obeyed(b: Beat, t0: number) { return !!b.until?.split('|').some((u) => /^(called|boarded|lamp)$/.test(u) && (this.when.get(u) ?? -1) > t0); }
  /** True once any trigger of this name has fired; of several joined with |, any one of them (used by hints and bots). */
  has(k: string) { return this.happened.has(k) || (k.includes('|') && k.split('|').some((x) => this.happened.has(x))); }
  private stepBeats() {
    if (this.steps % 6) return;
    for (let i = 0; i < this.beats.length; i++) {
      const b = this.beats[i]; let hit = false; for (const on of b.on.includes('|') ? b.on.split('|') : [b.on]) {
        const j = on.indexOf(':'), k = on.slice(0, j), v = on.slice(j + 1); if (k === 'time') hit ||= this.t >= +v; else if (k === 'idle') hit ||= this.idle >= +v && !this.complete;
        else if (k === 'at') { const [la, lo, r] = v.split(',').map(Number), p = ll(la, lo); hit ||= this.walkers.some((w) => angle(w.pos, p) < r * DEG); }
      }
      if (hit && (!b.when || b.when(this))) i -= this.cue(i);
    }
    for (let i = 0; i < this.queued.length; i++) if (this.queued[i].t <= this.t) {
      const { b, t0 } = this.queued.splice(i--, 1)[0]; if ((b.unless && this.has(b.unless)) || (b.when && !b.when(this))) continue; // too late to be news
      if (b.hint && (b.after ?? 0) > 2) { if (/\bevent:wait\b/.test(b.on) && !this.walkers.some((w) => w.state === 'wait')) { if (!b.every) this.beats.push(b); continue; } /* (she has long gone on; it will do for the next time somebody stands there) */ if (this.obeyed(b, t0)) continue; }
      if (b.once) { if (this.has('said:' + b.once)) continue; this.fire('said:' + b.once); }
      if (b.say) this.events.push({ type: 'say', lines: typeof b.say === 'string' ? [b.say] : b.say });
      if (b.ring) this.ring = this.t + b.ring;
      if (b.go) { const w = this.walkers[this.active]; if (w.state === 'idle' && !w.goal) this.call(b.go, w.id); }
      if (b.hint) this.events.push({ type: 'hint', text: b.hint, until: b.until, mark: b.mark });
      if (b.look) { const at = typeof b.look.at === 'string' ? this.entityAt(b.look.at) : b.look.at; if (at) this.events.push({ type: 'look', at, zoom: b.look.zoom, secs: b.look.secs, tilt: b.look.tilt, id: typeof b.look.at === 'string' ? b.look.at : undefined }); }
    }
  }
}

const rot = (v: V3, axis: V3, a: number): V3 => { const c = Math.cos(a), s = Math.sin(a), d = dot(v, axis) * (1 - c), x = cross(axis, v); return [v[0] * c + x[0] * s + axis[0] * d, v[1] * c + x[1] * s + axis[1] * d, v[2] * c + x[2] * s + axis[2] * d]; };
const rotY = (v: V3, a: number): V3 => rot(v, [0, 1, 0], a);
const turnTan = (d: V3, want: V3, n: V3, max: number): V3 => { const a = Math.acos(clamp(dot(d, want), -1, 1)); if (a <= max) return want; return tangent(rot(d, n, (dot(cross(d, want), n) >= 0 ? 1 : -1) * max), n); };
const hash = (n: number) => rng(n)();
/** How far along the straight step from the middle of cell a to the middle of cell b she is, 0..1; −1 when she is more than `off` beside it. */
const between = (p: V3, a: number, b: number, off: number) => { const A = cellDir(a), u = sub(cellDir(b), A), x = sub(p, A), s = clamp(dot(x, u) / dot(u, u), 0, 1); return Math.hypot(...sub(x, scale(u, s))) * R < off ? s : -1; };
function cellsNear(p: V3, dist: number): number[] {
  const g = grid(), out: number[] = [], seen = new Set<number>(), q = [cellAt(p)]; seen.add(q[0]);
  while (q.length) { const c = q.shift()!; if (angle(cellDir(c), p) * R > dist) continue; out.push(c); for (let k = 0; k < 8; k++) { const n = g.nb8[c * 8 + k]; if (n >= 0 && !seen.has(n)) { seen.add(n); q.push(n); } } }
  return out;
}
export { P2 };
