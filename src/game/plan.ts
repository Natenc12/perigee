// What the help button knows: given the world as it stands, who has to go where, and where the moon must be for it. Pure: a World in, an answer out;
// no camera, no screen. tools/help.mjs plays every chapter with nothing but these answers.
//
// Two sources. For a way on foot it reckons: under which moon will the calm sea leave a dry path from her feet to that lamp, and every lit lamp above water?
// (The sea is taken where it would settle.) For what no single moon can do, such as boats, wheels, a whale, a walk in the shade, it reads the chapter's
// own solution, and keeps its finger at the place where the player is. What it is about to ask for is then rehearsed on a second sea (foresee.ts): if a lamp
// would go out for it, or somebody get wet, it looks for another way, and where there is none it says so.
import { CELLS, R, cellAt, grid } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, dot, go, norm, scale, slerp, turnToward } from '../core/math.ts';
import { check } from '../sim/bot.ts';
import { type Enter, LEVEL, findPath } from '../sim/path.ts';
import type { BotStep } from '../sim/types.ts';
import { P2 } from '../sim/water.ts';
import type { Walker, Whale, World } from '../sim/world.ts';
import { Foresight, type Loss, type Stage } from './foresee.ts';

export interface Answer {
  /** 'send' somebody somewhere · put the 'moon' somewhere · the way is open: just 'go' · nothing to do but 'watch' */ kind: 'send' | 'moon' | 'go' | 'watch';
  /** index of the walker it is about */ who: number;
  /** what she is to be sent to (send, go) */ to?: string | V3;
  /** the thing it is all about: gets the ring */ at: V3; id?: string;
  moon?: V3; near?: number; /** the place moves on ahead of her as she walks (Planner.shade) */ lead?: boolean; /** she stands on a raft and has first to get off it */ raft?: boolean; /** she is only to be got out of the way of what comes next */ back?: boolean; /** she is not to be sent yet: she has only just been got out of the way, or the sea has first to be got away from a door */ late?: boolean; /** her lantern is out, and this is where she gets a light */ fire?: boolean; /** places to pass over on the way, without stopping */ via?: V3[];
  /** it does not get her there yet, only nearer */ part?: boolean;
  /** what this will cost, and it is to be said with it: lamps that go out for it, and whoever gets wet (their ids) */ price?: string[]; /** who gets wet if the moon does not go round as she is shown */ risk?: string[];
}
interface Act { do: 'call' | 'moon' | 'near' | 'until'; to?: string | V3; who: string; /** a wheel: how its door is to stand when it has been turned */ want?: boolean; moon?: V3; near?: number; /** only passed over */ via?: boolean; /** …and how long it stays there */ stay?: number; cond?: string; /** turns true for good */ done?: () => boolean }
interface Leg { lamp: string | null; acts: Act[]; p: number; over: boolean; /** where the moon was left by what came before */ before: Act | null }

const REACH = 0.62 * 0.85, SLOPE = 1.35, DRAFT = 0.17;
/** How close to the shown place is close enough, for the ghost and for the plan. */ export const THERE = 8 * DEG;
const SPOTS: V3[] = Array.from({ length: 420 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 420, s = Math.sqrt(1 - y * y), a = i * 2.399963; return [s * Math.cos(a), y, s * Math.sin(a)]; });

/** A cell and those about it, the nearest first, `n` steps out. */
const ring = (c: number, n: number): number[] => { const nb = grid().nb8, L = [c], S = new Set(L); for (let i = 0, end = 1; n > 0; n--, end = L.length) for (; i < end; i++) for (let k = 0; k < 8; k++) { const q = nb[L[i] * 8 + k]; if (q >= 0 && !S.has(q)) { S.add(q); L.push(q); } } return L; };
const SILLS = new WeakMap<World, { key: string; sill: Float32Array<ArrayBuffer> }>();
/** The sea as it would lie, settled, under a given moon. */
export class Calm {
  /** the lowest sill between a cell and the open sea: the tide gets in only over it… */ private sill = new Float32Array(CELLS); /** …and what stays behind when it has gone, −99 where nothing does */ private trap = new Float32Array(CELLS); private D = grid().dir; /** a thirteenth of the cells, each with its direction and its height above the sea at rest: enough to weigh the ocean with */ private some = new Float32Array(Math.ceil(CELLS / 13) * 4); private L = 0; private volume = 0;
  private mark = new Int32Array(CELLS); private gen = 0; private queue = new Int32Array(CELLS); private came = new Int32Array(CELLS); private stop = 0; private deckOf = new Int16Array(CELLS); private rafts: number[] = [];
  m: V3 = [0, 1, 0]; amp = 0; level = 0; private s: V3 | null = null; private sa = 0; private ice = 0; private thaw = 0; private open = new Uint8Array(0);
  constructor(private w: World) {
    const W = w.water, A = W.bed; let n = 0, sum = 0; for (let c = 0; c < CELLS; c++) if (W.d[c] > 0.4 && W.open[c]) { sum += A[c] + W.d[c] - w.sea - W.eta[c]; n++; } this.L = n ? clamp(sum / n, -0.5, 0.5) : 0;
    this.s = w.sun?.dir ?? null; this.sa = w.sun?.amp ?? 0; for (let c = 0, k = 0; c < CELLS; c += 13, k += 4) { const D = this.D, q = this.some; q[k] = D[c * 3]; q[k + 1] = D[c * 3 + 1]; q[k + 2] = D[c * 3 + 2]; q[k + 3] = A[c] - w.sea - (this.s ? this.sa * P2(q[k] * this.s[0] + q[k + 1] * this.s[1] + q[k + 2] * this.s[2]) : 0); } this.ice = Math.cos((w.def.ice?.angle ?? 78) * DEG); this.thaw = Math.cos((w.def.ice?.thaw ?? 66) * DEG);
    this.set(w.moon.dir, w.moon.near); this.volume = this.vol()[0];
    this.deckOf.fill(-1); w.rafts.forEach((r, i) => { for (const c of r.cells) this.deckOf[c] = i; });
    // (the sills change only when a gate does: worked out once, and kept)
    const key = w.sluices.map((x) => x.k.toFixed(2)).join(), old = SILLS.get(w); if (old?.key === key) this.sill = old.sill; else { this.spill(); SILLS.set(w, { key, sill: this.sill }); } const { bed, d } = W, T = this.sill; for (let c = 0; c < CELLS; c++) this.trap[c] = d[c] > 0.03 ? Math.min(T[c], bed[c] + d[c]) : -99;
  }
  /** Water that is cut off from the ocean as it falls stays behind, up to the lowest sill round it: sills found by flooding the land from the deepest cell upward. */
  private spill() {
    const { bed } = this.w.water, nb = grid().nb, T = this.sill, order: number[][] = [], LO = -8, ST = 0.04; T.fill(99); let deep = 0; for (let c = 0; c < CELLS; c++) if (bed[c] < bed[deep]) deep = c;
    const put = (c: number, h: number) => { T[c] = h; const k = Math.max(0, Math.floor((h - LO) / ST)); (order[k] ??= []).push(c); }; put(deep, bed[deep]);
    for (let k = 0; k < order.length; k++) { const b = order[k]; if (b) for (let i = 0; i < b.length; i++) { const c = b[i], h = T[c]; if (Math.floor((h - LO) / ST) < k) continue; for (let e = 0; e < 4; e++) { const q = nb[c * 4 + e], v = Math.max(h, bed[q]); if (v < T[q] - 1e-4) put(q, v); } } }
  }
  private vol() { const q = this.some, [x, y, z] = this.m, a = 1.5 * this.amp, l = this.level - 0.5 * this.amp; let v = 0, n = 0; for (let k = 0; k < q.length; k += 4) { const d = q[k] * x + q[k + 1] * y + q[k + 2] * z, h = l + a * d * d - q[k + 3]; if (h > 0) { v += h; n++; } } return [v, Math.max(1, n)]; }
  private raw(c: number) { const D = this.D, k = c * 3, m = this.m, s = this.s; let e = this.w.sea + this.level + this.amp * P2(D[k] * m[0] + D[k + 1] * m[1] + D[k + 2] * m[2]); if (s) e += this.sa * P2(D[k] * s[0] + D[k + 1] * s[1] + D[k + 2] * s[2]); return e; }
  set(m: V3, near: number) {
    const w = this.w; this.m = m; this.amp = w.amp * (near < 0.5 ? 0.45 + 1.1 * near : 1 + 1.5 * (near - 0.5)) * (1 - w.recede * 0.72); this.level = this.L; if (this.volume) for (let i = 0; i < 2; i++) { const [v, n] = this.vol(); this.level += (this.volume - v) / n; }
    this.rafts = w.rafts.map((r) => { let s = 0, n = 0; for (const c of r.cells) { const e = this.still(c); if (e - w.water.bed[c] > 0.06) { s += e; n++; } } return n > r.cells.length * 0.3 ? clamp(s / n + 0.07, r.base, r.max) : r.base; });
    if (w.blooms.length) { if (!this.open.length) this.open = new Uint8Array(CELLS); this.open.fill(0); w.blooms.forEach((b, i) => { if (angle(m, b.mid) < (b.angle - 5) * DEG) for (const x of b.cells) this.open[x.c] = i + 1; }); }
  }
  still(c: number) { const e = this.raw(c); return e > this.sill[c] ? e : this.trap[c]; }
  /** Frozen over under this moon? */
  solid(c: number) { const w = this.w; if (!w.def.ice) return false; const D = this.D, k = c * 3, q = D[k] * this.m[0] + D[k + 1] * this.m[1] + D[k + 2] * this.m[2]; return (q < this.ice - 0.02 && this.still(c) - w.water.bed[c] > 0.03) || (w.water.open[c] === 0 && q < this.thaw - 0.02); }
  floor(c: number) { const w = this.w, b = w.water.bed[c]; let f = b; const r = this.deckOf[c]; if (r >= 0) f = Math.max(f, this.rafts[r]); if (this.open.length && this.open[c]) { const x = w.blooms[this.open[c] - 1].cells.find((x) => x.c === c); if (x) f = Math.max(f, x.h); } if (w.def.ice && this.solid(c)) f = Math.max(f, w.water.open[c] === 0 ? w.deck[c] : this.still(c)); return f; }
  wet(c: number) { return this.w.def.ice && this.solid(c) ? 0 : this.still(c) - this.floor(c); }
  /** …and how deep, did no bank hold it back: a swell comes over one that a calm sea stays behind. */
  brim(c: number) { return Math.max(this.raw(c), this.still(c)) - this.floor(c); }
  douses(l: { cell: number; ground: number; h: number }, slack = 0.05) { return this.still(l.cell) > l.ground + l.h - slack; }
  /** Dry as things are, but only because a door is shut: with it open the sea would come in on them. */
  kept(c: number, h: number) { return this.raw(c) > h && this.still(c) <= h; }
  /** …or has the lamp under its ice, where no hand can reach it? */
  buries(l: { cell: number; ground: number; h: number }) { return this.solid(l.cell) && this.floor(l.cell) > l.ground + Math.min(l.h, 0.5); }
  /** Walk outward from a cell over everything dry enough. How near does she get to the goal? 0 = there, and on a level with it, as in path.ts: in the street under the wall she is not at the wheel on top of it. (What floats lies at no level.) */
  reach(from: number, goal: V3, r: number, lim: number, ebb: number): number {
    const g = grid(), D = this.D, w = this.w, Q = this.queue, M = this.mark, gen = ++this.gen, near = 2 - 2 * Math.cos(r / R), end = cellAt(goal), level = r > 1 ? NaN : this.floor(end); let a = 0, b = 0, best = 9; if (this.wet(from) > 0.1) return 9; Q[b++] = from; M[from] = gen;
    while (a < b) {
      const c = Q[a++], k = c * 3, x = D[k] - goal[0], y = D[k + 1] - goal[1], z = D[k + 2] - goal[2], d = x * x + y * y + z * z; if (d < best) best = d; const fa = this.floor(c); if (c === end || (d <= near && !(Math.abs(fa - level) > LEVEL))) { this.stop = c; return 0; }
      for (let e = 0; e < 8; e++) { const q = g.nb8[c * 8 + e]; if (q < 0 || M[q] === gen || w.block[q]) continue; const fb = this.floor(q), rise = fb - fa; if (fb < ebb && !w.dyn[q]) { M[q] = gen; continue; } if ((rise > 0 ? rise : -rise * (w.dyn[c] | w.dyn[q] ? 0.8 : 1)) > SLOPE * g.nbDist[c * 8 + e] + 0.02) continue; if (this.wet(q) > lim) { M[q] = gen; continue; } M[q] = gen; this.came[q] = c; Q[b++] = q; }
    }
    return Math.sqrt(best);
  }
  /** The cells she would walk over (after `reach` has said 0). */
  way(from: number): number[] { const p = [this.stop]; while (p[p.length - 1] !== from && p.length < 4000) p.push(this.came[p[p.length - 1]]); return p.reverse(); }
  /** All the dry ground from which a place can be walked to, each cell marked in `on`. */
  land(goal: V3, r: number, lim: number, ebb: number, on: Uint8Array): number {
    const g = grid(), D = this.D, w = this.w, Q = this.queue, f0 = this.floor(cellAt(goal)), near = 2 - 2 * Math.cos(r / R); let a = 0, b = 0; on.fill(0); for (const c of ring(cellAt(goal), 4)) { const k = c * 3, x = D[k] - goal[0], y = D[k + 1] - goal[1], z = D[k + 2] - goal[2]; if (x * x + y * y + z * z <= near && !w.block[c] && this.wet(c) <= lim && Math.abs(this.floor(c) - f0) < 0.5) { on[c] = 1; Q[b++] = c; } }
    while (a < b) { const c = Q[a++], fa = this.floor(c); for (let e = 0; e < 8; e++) { const q = g.nb8[c * 8 + e]; if (q < 0 || on[q] || w.block[q]) continue; const fb = this.floor(q); if ((fb < ebb && !w.dyn[q]) || Math.abs(fb - fa) > SLOPE * g.nbDist[c * 8 + e] + 0.02 || this.wet(q) > lim) continue; on[q] = 1; Q[b++] = q; } } return b;
  }
  /** All the water that something of this draught can get to from here. `keep`: and nowhere else. */
  sea(from: number, draught: number, on: Uint8Array, keep: (c: number) => boolean): number {
    const nb = grid().nb, bed = this.w.water.bed, Q = this.queue; let a = 0, b = 0; on.fill(0); const ok = (c: number) => this.still(c) - bed[c] > draught && !(this.w.def.ice && this.solid(c)) && keep(c); for (const c of ring(from, 2)) if (ok(c)) { on[c] = 1; Q[b++] = c; break; }
    while (a < b) { const c = Q[a++]; for (let e = 0; e < 4; e++) { const q = nb[c * 4 + e]; if (!on[q] && ok(q)) { on[q] = 1; Q[b++] = q; } } } return b;
  }
  /** Never mind the water: do the walls themselves let anybody through from here to there? `door`: as if that one stood open. */
  walled(from: number, goal: V3, r: number, door?: { cells: number[]; openH: number }): boolean {
    const g = grid(), D = this.D, w = this.w, Q = this.queue, M = this.mark, gen = ++this.gen, near = 2 - 2 * Math.cos(r / R), F = (c: number) => (door && door.cells.includes(c) ? door.openH : Math.max(w.water.bed[c], w.deck[c])); let a = 0, b = 0; Q[b++] = from; M[from] = gen;
    while (a < b) { const c = Q[a++], k = c * 3, x = D[k] - goal[0], y = D[k + 1] - goal[1], z = D[k + 2] - goal[2]; if (x * x + y * y + z * z <= near) return false; const fa = F(c); for (let e = 0; e < 8; e++) { const q = g.nb8[c * 8 + e]; if (q < 0 || M[q] === gen || w.block[q] || Math.abs(F(q) - fa) > SLOPE * g.nbDist[c * 8 + e] + 0.02) continue; M[q] = gen; Q[b++] = q; } }
    return true;
  }
}

export class Planner {
  private legs: Leg[] = []; private cranked = new Map<string, boolean>();
  constructor(private w: World) {
    this.trial = new Foresight(w); const me = w.walkers[0].id, doors = new Map((w.def.sluices ?? []).map((x) => [x.id, !!x.open])); let acts: Act[] = []; let before: Act | null = null; const end = (lamp: string | null) => { this.legs.push({ lamp, acts, p: 0, over: false, before }); before = last(acts, (a) => a.do === 'moon') ?? before; acts = []; }, lit = (id: string) => w.lamps.some((l) => l.id === id);
    for (const s of w.def.solution as BotStep[]) {
      if ('moon' in s) acts.push({ do: 'moon', moon: s.moon, who: me, via: s.settle !== undefined && s.settle < 0.5, stay: s.settle }); else if ('near' in s && typeof s.near === 'number') acts.push({ do: 'near', near: s.near, who: me });
      else if ('call' in s) { const who = s.who ?? me, to = s.call, was = typeof to === 'string' ? doors.get(to) : undefined, want = was === undefined ? undefined : !was; if (want !== undefined) doors.set(to as string, want); acts.push({ do: 'call', to, who, want }); if (s.wait) { if (typeof to === 'string' && lit(to)) { acts.push({ do: 'until', cond: 'lit:' + to, who }); end(to); } else acts.push({ do: 'until', who, done: () => this.arrived(who, to) }); } }
      else if ('until' in s) { const u = s.until, at = /^(aboard|ashore|idle|near|flame):(\w+)/.exec(u); acts.push({ do: 'until', cond: u, who: at?.[2] ?? me }); if (u.startsWith('lit:')) end(u.slice(4)); }
    }
    if (acts.length) end(null);
  }
  private body(id: string) { return this.w.walkers.find((x) => x.id === id) ?? this.w.walkers[0]; }
  private place(to: string | V3): V3 | null { return typeof to === 'string' ? this.w.entityAt(to) : to; }
  /** The place where everybody has to be at the end: that its lamp burns is not enough. */
  private last(p: V3) { const f = this.w.def.finish; return !!f && angle(f.at, p) * R < 2.5; }
  /** She is on her way to it, or has got there. */
  private heads(who: string, to: string | V3): boolean {
    const w = this.w, b = this.body(who), g = b.goal; if (typeof to === 'string') { if (g?.target === to || g?.then?.target === to || b.vessel === to || w.lamps.some((l) => l.id === to && l.lit && !this.last(l.at))) return true; } else { const f = g?.then ?? g; if (f && !f.target && angle(f.at, to) * R < 1) return true; }
    return this.arrived(who, to);
  }
  private arrived(who: string, to: string | V3): boolean { const w = this.w, b = this.body(who), p = this.place(to); if (typeof to === 'string') { const l = w.lamps.find((x) => x.id === to); if (l && !this.last(l.at)) return l.lit; const s = w.sluices.find((x) => x.id === to); if (s) return this.cranked.has(to) && this.cranked.get(to) !== s.open; if (w.boats.some((x) => x.id === to) || w.whales.some((x) => x.id === to)) return b.vessel === to; } return !!p && !b.vessel && angle(b.pos, p) * R < 1.1; }
  private met(a: Act): boolean {
    const m = this.w.moon; switch (a.do) { case 'call': { const s = a.want === undefined ? undefined : this.w.sluices.find((x) => x.id === a.to), g = this.body(a.who).goal; return s ? s.open === a.want || g?.target === s.id || g?.then?.target === s.id /* (whoever turned it, and whenever: to turn it again would undo it) */ : this.heads(a.who, a.to!); } case 'moon': return angle(m.dir, a.moon!) < THERE * 1.1; case 'near': return Math.abs(m.nearTarget - a.near!) < 0.12; default: return a.done ? a.done() : check(this.w, a.cond!); }
  }
  /** The part of the solution that matters now: the one for the lamp somebody is waiting for, or the first that has not been played yet. */
  private leg(lamp?: string, /** who is waiting for it */ who?: string): Leg | null {
    const w = this.w, dark = (l: Leg) => (l.lamp ? w.lamps.some((x) => x.id === l.lamp && !x.lit && !w.saved(x)) : !w.complete); if (lamp) {
      const l = this.legs.find((x) => x.lamp === lamp && !x.over) ?? last(this.legs, (x) => x.lamp === lamp);
      // Something that takes two waits its turn: the other one has to be through with what comes before it, or she is sent to and fro between the two for ever.
      const two = l && new Set([...l.acts.filter((a) => a.do === 'call').map((a) => a.who), who ?? l.acts[0].who] /* (or one, and she is not the one) */).size > 1, before = two ? this.legs.slice(0, this.legs.indexOf(l)).find((x) => !x.over && !!x.lamp && dark(x)) : undefined; if (before) return before; if (l) return l;
    }
    // What the sea has put out again comes first, in its old place in the order (unless the script means to come back to it later).
    for (const l of this.legs) if (l.over && l.lamp && dark(l) && !this.legs.some((o) => o.lamp === l.lamp && !o.over)) l.over = false;
    // A lamp the script comes back to is one that a road still to be opened will drown: once there is anything else to do, it can wait.
    const twice = (l: Leg) => w.litCount > 0 && this.legs.some((o, k) => o.lamp === l.lamp && !o.over && k > this.legs.indexOf(l));
    return this.legs.find((l) => !l.over && !!l.lamp && dark(l) && !twice(l)) ?? this.legs.find((l) => !l.over && !!l.lamp && dark(l)) ?? last(this.legs, (l) => !!l.lamp && dark(l)) ?? this.legs.find((l) => !l.over && dark(l)) ?? last(this.legs, (l) => dark(l)) ?? null;
  }
  /** Sent, and has not got anywhere for a while, whatever the map says: water a finger too deep, a pontoon that never quite comes level. */
  private stalled(i: number) { const q = this.been[i]; const x = this.w.walkers[i]; return !!q && !!x.goal && this.w.t - q.t > 5 && !(x.state === 'walk' && x.t < 3 /* just setting off */); }
  /** The lamp the chapter means to have lit next, whoever is under way to what just now. */
  ahead(): string | null { return this.leg()?.lamp ?? null; }
  /** Who is waiting for the sea, or has been sent and stands still. The one the player is with comes first. */
  private waiting(): number { const W = this.w.walkers, a = this.w.active, on = (x: Walker, i: number) => !!x.goal && !this.hopeless(x) && (x.state === 'wait' || !!x.vessel || this.stalled(i)); return on(W[a], a) ? a : W.findIndex(on); }
  /** What was advised for this errand has been done, twice, and she stands there still: it cannot be the next thing to do. Until another lamp burns, the script's own order counts. */
  private vain = new Map<string, number>(); private vainAt = -1; private vainT = -9; /** for whose sake the last answer was given */ private whose = -1;
  private hopeless(b: Walker) { const g = b.goal; return !!g && (this.vain.get(b.id + str(g.then?.target ?? g.target)) ?? 0) >= 2; }
  private aim(b: Walker): string | undefined { const t = b.goal?.then?.target ?? b.goal?.target; return this.w.lamps.some((l) => l.id === t && !l.lit) ? t : undefined; }
  /** the lamps that were burning a moment ago */ private burns = new Set<string>(); /** …and those that ever have */ private once = new Set<string>();
  private now: Leg | null = null; private said: { key: string; moon: V3; near: number; t: number } | null = null; /** places that ought to have done and did not */ private duds: { key: string; moon: V3; near: number }[] = []; /** since when the moon has stood still */ private calm = 0; private rest: V3 = [0, 0, 0]; private restN = 0; /** where each of them last got to, and when */ private been: { p: V3; t: number }[] = [];

  /** Keep the finger at the right place in the script. Call it a few times a second. */
  follow() {
    { const q = last(this.memo, () => true), a = q?.a, m = this.w.moon; if (q && a && !q.done) q.done = a.kind === 'moon' ? (!a.moon || angle(m.dir, a.moon) < THERE * 1.1) && (a.near === undefined || Math.abs(m.nearTarget - a.near) < 0.12) : !!this.w.walkers[a.who].goal; }
    const w = this.w, S = this.said; if (S) { if (angle(w.moon.dir, S.moon) > THERE * 1.1 || Math.abs(w.moon.near - S.near) > 0.1) S.t = w.t; else if (w.t - S.t > 4.5) { this.duds.push(S); this.said = null; } }
    if (angle(this.rest, w.moon.dir) > 2 * DEG || Math.abs(w.moon.near - this.restN) > 0.04) { this.rest = w.moon.dir; this.restN = w.moon.near; this.calm = w.t; }
    w.walkers.forEach((x, i) => { const q = (this.been[i] ??= { p: x.pos, t: w.t }); if (!x.goal || angle(x.pos, q.p) * R > 0.8) this.been[i] = { p: x.pos, t: w.t }; });
    // Each time a lamp is lit, one piece of the script is done with: one that comes again later is still to come.
    for (const x of w.lamps) if (x.lit !== this.burns.has(x.id)) { if (!x.lit) this.burns.delete(x.id); else { this.burns.add(x.id); this.once.add(x.id); const L = this.legs.filter((l) => l.lamp === x.id && !l.over), l = L.find((l) => l === this.now) ?? L.reduce<Leg | undefined>((p, q) => (!p || q.p > p.p ? q : p), undefined); if (l) l.over = true; } }
    const i = this.waiting(), b = w.walkers[i < 0 ? w.active : i], l = this.leg(b.goal && !this.hopeless(b) ? this.aim(b) : undefined, b.id); if (l !== this.now) { this.now = l; if (l) { l.p = 0; this.arm(l); } } if (!l) return;
    for (let n = 0; n < 12 && l.p < l.acts.length; n++) {
      const a = l.acts[l.p]; if (a.do !== 'until') { // what comes before a thing that is already so need not be done, unless it sends somebody else somewhere
        const q = l.acts.findIndex((x, k) => k > l.p && x.do === 'until'); if (q > 0 && this.met(l.acts[q]) && !l.acts.slice(l.p, q).some((x) => x.do === 'call' && (x.who !== l.acts[q].who || typeof x.to !== 'string' || w.sluices.some((s) => s.id === x.to)) && !this.met(x))) { l.p = q + 1; this.arm(l); continue; }
      }
      // One moon after another, with a pause between: something afloat is being led along by them, and has to have time to follow.
      if (a.do === 'moon' && !a.via && (a.stay ?? 0) >= 0.5 && l.acts[l.p + 1]?.do === 'moon') { if (!this.met(a)) this.since = -1; else { const ride = [...w.boats, ...w.whales].find((v) => v.rider === a.who), afloat = !!ride && Math.abs(ride.v) > 0.2; if (this.since < 0) this.since = ride ? w.t : this.calm; /* (a basin has been filling for as long as she has stood over it, whoever was sent about meanwhile) */ const s = w.t - this.since; if (s < a.stay! || (afloat && s < a.stay! + 7)) break; } }
      if (!this.met(a) && !(a.via && l.acts[l.p + 1]?.do === 'moon' && this.met(l.acts[l.p + 1]))) break; l.p++; this.arm(l);
    }
  }
  private since = -1; /** how often a whale has been asked to come closer in, on this piece of the way */ private coax: { leg: Leg | null; n: number } = { leg: null, n: 0 };
  private arm(l: Leg) { this.since = -1; const a = l.acts[l.p], t = a?.do === 'call' && typeof a.to === 'string' ? a.to : ''; const s = this.w.sluices.find((x) => x.id === t); if (s) this.cranked.set(t, s.open); }

  /** Work the answer out, a few milliseconds at a time. Asked again before anything has changed, it is the same: what has been tried in vain is only counted between one answer and the next. */
  *answer(): Generator<void, Answer | null> {
    const w = this.w, S = this.given; if (S && w.t - S.t < (S.a.kind === 'watch' ? 1 : 9) && S.is === this.stand() && w.walkers.every((x, i) => x.t > w.t - S.t - 0.05 /* (and has not been anywhere in between) */ && angle(x.pos, S.at[i]) * R < 0.5) && angle(w.moon.target, S.moon) < 0.03) return S.a;
    let a = yield* this.find(); if (!a) return null; a = this.first(a) ?? a; if (a.kind === 'moon') a = yield* this.priced(a);
    // She stands there already, and has only not been long enough.
    if (a.kind === 'moon' && !a.lead && !a.via && angle(a.moon ?? w.moon.dir, w.moon.target) < 0.05 && Math.abs((a.near ?? w.moon.nearTarget) - w.moon.nearTarget) < 0.05) a = { kind: 'watch', who: a.who, at: a.at, id: a.id }; this.given = { a, t: w.t, is: this.stand(), at: w.walkers.map((x) => x.pos), moon: w.moon.target }; return a;
  }
  private given: { a: Answer; t: number; is: string; at: V3[]; moon: V3 } | null = null;
  private stand() { const w = this.w, g = (b: Walker) => b.goal?.target ?? b.goal?.at.map((x) => x.toFixed(1)); return [w.lamps.map((l) => +l.lit), w.sluices.map((s) => [+s.open, s.k.toFixed(1)]), w.walkers.map((b) => [b.vessel, +b.flame, g(b)]), w.boats.map((b) => +b.afloat), w.whales.map((h) => +h.stranded), w.moon.nearTarget.toFixed(1)].join('|'); }
  /** Nobody sets out for a thing she has not been sent to, however well the moon may stand for it: she is sent first, and then the sea is moved for her. */
  private first(a: Answer): Answer | null {
    const w = this.w, b = w.walkers[a.who]; if (a.kind !== 'moon' || a.lead || a.raft || a.late || b.vessel || !a.id || w.lamps.some((l) => l.id === a.id && (l.lit || w.saved(l)))) return null;
    const dark = (id?: string) => w.lamps.some((l) => l.id === id && !l.lit); if (b.goal && !(dark(a.id) && dark(this.aim(b)) && this.aim(b) !== a.id) /* (she is waiting for another) */) return null;
    const to = a.to ?? a.id, q = this.place(to); if (!q) return null; if (angle(q, b.pos) * R > 1.1 || b.goal) return { kind: 'send', who: a.who, to, at: a.at, id: a.id };
    // She is there, and has turned the wheel (sent there once more she would only turn it back): then it is for where she goes from here.
    const l = this.legs.filter((x) => !x.over).flatMap((x) => x.acts).filter((x) => x.do === 'call' && x.who === b.id).map((x) => w.lamps.find((y) => y.id === x.to && !y.lit)).find((x) => x); return l ? { kind: w.canWalk(b, l.at) ? 'go' : 'send', who: a.who, to: l.id, at: l.at, id: l.id } : null;
  }
  /** The sea on which every moon is tried out before it is asked for. */ private trial: Foresight;
  /** The world it was made for is gone. */
  dispose() { this.trial.dispose(); }
  /** What would go out for this, or get wet. Not even tried where the water stays well clear of everything. */
  private *cost(S: Stage[], sure = false): Generator<void, Loss[]> {
    const w = this.w, m = w.moon, C = new Calm(w), T: Stage[] = [{ moon: m.dir, near: m.near }, ...S], folk = w.walkers.filter((x) => !x.vessel).flatMap((x) => [cellAt(x.pos), ...(x.goal ? x.path.filter((_, k) => k >= x.pi && k % 3 === 0) : [])]) /* (where they stand, and where they are just now going) */, lit = w.lamps.filter((l) => l.lit); yield;
    let near = !!w.def.ice /* (it may give way under her) */; for (let i = 1; i < T.length && !near; i++) for (const k of [0.25, 0.5, 0.75, 1]) { C.set(norm(slerp(T[i - 1].moon, T[i].moon, k)), T[i].near); if (lit.some((l) => C.douses(l, 0.6)) || folk.some((c) => C.brim(c) > -0.7)) { near = true; break; } } yield; return near ? yield* this.trial.through(S, sure) : [];
  }
  /** What is asked for is tried first. If something would go out for it, or somebody get wet, then she is sent out of the way, or the moon goes round about, or to another place that does as well; and where nothing of this helps, it is said. */
  private *priced(a: Answer): Generator<void, Answer> {
    const w = this.w, m = w.moon, b = w.walkers[a.who]; if (a.lead) return a; const end: Stage = { moon: a.moon ?? m.dir, near: a.near ?? m.near }, /** (a hand has first the one and then the other) */ by = (via: V3[]) => [...via, ...(a.moon && a.near !== undefined ? [a.moon] : [])].map((moon) => ({ moon, near: m.near })).concat(end), who = (id: string) => w.walkers.findIndex((x) => x.id === id);
    const all = yield* this.cost(by(a.via ?? [])), L = all.filter((q) => !q.just); if (!L.length) return a; /** so many more are tried at the most: somebody is waiting for the answer */ let left = 5; if (a.moon && a.near !== undefined && !(yield* this.cost([{ moon: m.dir, near: end.near }, end], true)).length) return { ...a, moon: undefined, via: undefined }; const lamps = L.filter((q) => who(q.id) < 0);
    // Only in passing, and not where she comes to stand: then by another way.
    if (!a.via && a.moon && !w.def.ice && L.every((q) => q.left > 0.3)) for (const q of this.round(end.moon)) { if (left < 2) break; { const C = new Calm(w); C.set(q, m.near); yield; if (w.lamps.some((l) => l.lit && C.douses(l)) || w.walkers.some((x) => !x.vessel && C.wet(cellAt(x.pos)) > 0.1)) continue; } left--; const V = yield* this.cost(by([q]), true); if (!V.length) { const F = all.filter((x) => who(x.id) >= 0).map((x) => x.id); return { ...a, via: [q], ...(F.length ? { risk: F } : {}) }; } }
    // Another place, from which the road is as good.
    if (lamps.length && !b.vessel && a.id && !w.sun?.scorch) { const g = b.goal, at = g?.at ?? a.at, l = w.lamps.find((x) => x.id === (g?.target ?? a.id)), duds = [end]; for (; left > 0; left--) { const s = yield* this.search(b, at, l ? REACH : w.boats.some((x) => x.id === (g?.target ?? a.id)) ? 1.05 : 0.8, null, l, duds.map((d) => ({ key: '', ...d })), 9), q = s && { moon: s.moon ?? m.dir, near: s.near ?? m.near }; if (!q) break; if (!(yield* this.cost([q], true)).length) return { ...a, moon: undefined, near: undefined, via: undefined, ...s }; duds.push(q); } }
    if (!a.late) for (const q of L) { const i = who(q.id), x = w.walkers[i]; if (i < 0 || w.rafts.some((r) => r.cells.includes(cellAt(x.pos)))) continue; const C = new Calm(w); C.set(end.moon, end.near); yield; const to = this.refuge(C, x, end.near, 1.2, 0.5); if (to) { this.then = { a, t: w.t, moon: m.dir, who: i, to, n: 1 }; return { kind: 'send', who: i, to, at: to, back: true }; } }
    return { ...a, price: all.map((q) => q.id) };
  }
  /** Ways round, instead of straight there. */
  private round(to: V3): V3[] {
    const m = this.w.moon.dir; if (angle(m, to) < 0.2) return []; const mid = norm(slerp(m, to, 0.5)), side = norm([m[1] * to[2] - m[2] * to[1], m[2] * to[0] - m[0] * to[2], m[0] * to[1] - m[1] * to[0]]); return [35, -35, 60, -60, 85, -85].map((k) => turnToward(mid, k > 0 ? side : scale(side, -1), Math.abs(k) * DEG));
  }
  private *find(): Generator<void, Answer | null> {
    let a = yield* this.next(); if (!a) return null; const w = this.w, m = w.moon; a = this.lightless(a) ?? a;
    { const b = w.walkers[a.who], g = b.goal; if ((a.kind === 'go' || a.kind === 'send') && !b.flame && g?.then && a.to === g.then.target && (b.state === 'wait' || this.stalled(a.who)) && !w.canWalk(b, g.at)) { const s = yield* this.search(b, g.at, 0.8, null, undefined, [], 9); if (s) a = { kind: 'moon', who: a.who, to: g.target, at: g.at, id: g.target, ...s }; } }
    if (a.kind === 'send' && typeof a.to === 'string') { const s = w.sluices.find((x) => x.id === a!.to), b = s && this.doorway(s, a); if (b) a = b; }
    // A lamp that this moon would drown through an open door: that wants shutting first.
    if (a.kind === 'moon' && w.sluices.some((s) => s.open)) { const C = new Calm(w), at = a.moon ?? m.dir, near = a.near ?? m.near; C.set(at, near); const wet = w.lamps.filter((l) => l.lit && !this.loose.has(l.id) && C.douses(l) && w.wetAt(l.cell) < l.h); yield; if (wet.length) for (const s of w.sluices) if (s.open) { const who = [...w.walkers.keys()].find((i) => !w.walkers[i].vessel && w.canWalk(w.walkers[i], s.at)); if (who === undefined || !this.shut(s, at, near, wet)) continue; const b: Answer = { kind: 'send', who, to: s.id, at: s.at, id: s.id }; a = this.doorway(s, b) ?? b; break; } }
    // The same answers by turns, and nobody has stirred and nothing has been lit since: then none of them is the way.
    const now = [...w.walkers, ...w.whales].map((x) => ('pos' in x ? x.pos : x.at)).concat(w.boats.map((x) => x.at)), sig = w.lamps.map((l) => +l.lit).join('') + w.sluices.map((x) => +x.open).join('') + w.walkers.map((x) => x.vessel ?? '-').join(), same = (q: { at: V3[]; sig: string }) => q.sig === sig && q.at.every((p, i) => angle(p, now[i]) * R < 0.9), name = (a: Answer) => [a.kind, a.who, str(a.to) ?? (a.to ? 'spot' : ''), a.moon?.map((x) => (x * 5).toFixed(0)).join(), a.near?.toFixed(1)].join(' ');
    if (!a.lead && (a.kind !== 'watch' || w.t - this.calm > 5)) {
      this.memo = this.memo.filter((q) => q.done && same(q)); const k = name(a), n = this.memo.filter((q) => q.k === k).length, between = this.memo.length && this.memo[this.memo.length - 1].k !== k; if (n >= 2 || (n && between && this.memo.length > (w.whales.length ? 2 /* (he takes his time) */ : 1))) { const o = yield* this.other(this.memo, name); if (o) a = o; else { const L = w.lamps.find((x) => x.id === a!.id && !x.lit), f = L && a.kind === 'moon' ? yield* this.ferry(a.who, L.at, L.id, L, true) : null; if (f) a = f; else if (n > 3) { this.memo = []; return null; } } }
      this.memo.push({ k: name(a), at: now, sig, a, done: a.kind === 'watch' });
    }
    // The ground under everybody has to last: whoever stands on ice that is going to melt, or where the sea is going to come, has to be got away first.
    if (a.kind === 'moon' && a.moon && !a.lead) { const C = new Calm(w), near = a.near ?? m.near; yield; { const b = w.walkers[a.who], o = b.goal && !b.vessel && b.state === 'wait' ? yield* this.unhurried(C, b, a) : null; if (o) a = o; if (!a.moon) return a; } for (let i = 0; i < w.walkers.length; i++) { const x = w.walkers[i], c = cellAt(x.pos); if (x.vessel || w.wetAt(c) > 0.12 || w.rafts.some((r) => r.cells.includes(c))) continue; const ice = w.water.open[c] === 0 && w.deck[c] > w.water.bed[c]; let wet = 0; if (!ice) for (const k of [0.35, 0.6, 0.8]) { C.set(norm(slerp(m.dir, a.moon!, k)), near); wet = Math.max(wet, C.wet(c)); } C.set(a.moon!, near); let melts = ice ? !C.solid(c) : Math.max(wet, C.wet(c)) > 0.26; if (ice && !melts) { let over = 0; const all = angle(m.dir, a.moon); for (let t = 0; t <= 1; t += 0.05) if (angle(slerp(m.dir, a.moon, t), x.pos) < (w.def.ice?.thaw ?? 66) * DEG) over += 0.05 * all; melts = over > 1.4; } if (!melts) continue; const T = a.late ? this.then : null, n = T?.who === i ? T.n + 1 : 1; if (n > 2) continue; /* (she has been sent, and has gone as far as she can) */ const to = this.refuge(C, x, near, ice ? 0.4 : 1.2); if (to) { this.then = { a, t: w.t, moon: m.dir, who: i, to, n }; return { kind: 'send', who: i, to, at: to, back: true }; } } }
    return a;
  }
  /** Without a light in her hand no lamp is of any use to her: then that comes first. (Whoever is on foot and sent to a dark lamp goes for fire of her own accord; in a boat she cannot, and before she is sent anywhere nobody tells her.) */
  private lightless(a: Answer): Answer | null {
    const w = this.w, b = w.walkers[a.who], id = this.aim(b) ?? a.id, dark = w.lamps.some((l) => l.id === id && !l.lit); if (b.flame || !dark || a.lead || a.raft || a.back || (!b.vessel && (b.goal || a.kind !== 'moon'))) return null;
    const F: { id: string; at: V3 }[] = [...w.lamps.filter((l) => l.lit), ...(w.hearth ? [{ id: 'hearth', at: w.hearth }] : [])], f = F.find((q) => q.id === b.goal?.target) ?? F.filter((q) => b.vessel || w.canWalk(b, q.at)).sort((p, q) => (w.whales.some((h) => h.id === b.vessel) ? +(q.id === 'hearth') - +(p.id === 'hearth') : 0) || angle(p.at, b.pos) - angle(q.at, b.pos))[0]; if (!f) return null;
    if (b.goal?.target !== f.id) return { kind: 'send', who: a.who, to: f.id, at: f.at, id: f.id, fire: true };
    return b.state !== 'wait' && !this.stalled(a.who) ? { kind: 'watch', who: a.who, at: f.at, id: f.id } : angle(w.moon.dir, f.at) < THERE ? null : { kind: 'moon', who: a.who, at: f.at, id: f.id, moon: f.at };
  }
  private memo: { k: string; at: V3[]; sig: string; a: Answer; /** it was done as it was said (somebody who only asks again and again gets the same answer) */ done: boolean }[] = []; /** what was going to be said, had not somebody been standing in the way of it */ private then: { a: Answer; t: number; /** as things stood */ moon: V3; /** who was in the way, where she was sent, and how often */ who: number; to: V3; n: number } | null = null;
  /** The sea opens roads while it is still on the move, and she takes the first she sees. If the way there would let her out onto ground that the end of it puts under water, then there by another: the distance first, or the place first, or round about. */
  private *unhurried(C: Calm, b: Walker, a: Answer): Generator<void, Answer | null> {
    const w = this.w, m = w.moon, from = cellAt(b.pos), g = b.goal!, ebb = w['ebb'] as number, r = g.target ? REACH : 0.3, now: Stage = { moon: m.dir, near: m.near }, end: Stage = { moon: a.moon!, near: a.near ?? m.near }, D = grid().dir, lit = w.lamps.filter((l) => l.lit), at = (c: number): V3 => [D[c * 3], D[c * 3 + 1], D[c * 3 + 2]];
    const caught = function* (S: Stage[]): Generator<void, boolean> {
      const T: (Stage & { t: number })[] = []; let t = 0; for (let k = 0; k < S.length; k++) { const p = k ? S[k - 1] : now, q = S[k], d = angle(p.moon, q.moon), secs = Math.max(d / (0.9 * (w.def.moon.speed ?? 1.5)), Math.abs(q.near - p.near) * 2.2), n = Math.max(1, Math.min(10, Math.ceil(secs / 0.35))); for (let i = 1; i <= n; i++) T.push({ moon: d > 1e-3 ? norm(slerp(p.moon, q.moon, i / n)) : q.moon, near: p.near + (q.near - p.near) * (i / n), t: t + (secs * i) / n }); t += secs; }
      for (let i = 0; i < T.length - 1; i++) { C.set(T[i].moon, T[i].near); if (lit.some((x) => C.douses(x))) return true; const open = C.reach(from, g.at, r, 0.03, ebb) === 0; yield; if (!open) continue; const P = C.way(from); let k = 0, gone = 0; for (let j = i + 1; j < T.length; j++) { const far = b.speed * (T[j].t - T[i].t); while (k < P.length - 1 && gone < far) { gone += angle(at(P[k]), at(P[k + 1])) * R; k++; } C.set(T[j].moon, T[j].near); if (C.wet(P[k]) > 0.2 || (j === T.length - 1 && P.slice(k, k + 25).some((c) => C.wet(c) > 0.045))) return true; } return false; }
      return false;
    };
    if (!(yield* caught([end]))) return null; if (a.near !== undefined) { const N = { moon: m.dir, near: end.near }, M = { moon: end.moon, near: m.near }; if (!(yield* caught([N, end]))) return { ...a, moon: undefined }; if (!(yield* caught([M, end]))) return { ...a, near: undefined }; }
    for (const q of this.round(end.moon)) if (!(yield* caught([{ moon: q, near: end.near }, end]))) return { ...a, via: [q] };
    return null;
  }
  /** Would one of these stay dry under that moon, were this door shut? */
  private shut(s: World['sluices'][number], moon: V3, near: number, wet: { cell: number; ground: number; h: number }[]): boolean {
    const w = this.w, bed = w.water.bed, was = s.cells.map((c) => bed[c]), k = s.k; for (const c of s.cells) bed[c] = s.closed; s.k = 0; const C = new Calm(w); s.cells.forEach((c, i) => { bed[c] = was[i]; }); s.k = k; C.set(moon, near); return wet.some((l) => !C.douses(l)); // (as if, for a moment; nothing runs in between)
  }
  /** Before a door is opened the sea has to be low enough outside it, for what burns in there and whoever is standing in there; before it is shut, everybody has to be out who is wanted elsewhere. */
  private doorway(s: World['sluices'][number], a: Answer): Answer | null {
    const w = this.w, m = w.moon, C = new Calm(w), l = this.now; if (!s.open) {
      /** the sea stands against it */ const D = w.def.sluices!.find((x) => x.id === s.id)!, mid = norm(slerp(D.from, D.to, 0.5)), out = D.hold ? [-1, 1].flatMap((k) => [2.4, 4.5].map((d) => cellAt(turnToward(mid, norm(scale(cross(D.from, D.to), k)), d / R)))) : [], b = w.walkers[a.who], lit = w.lamps.filter((x) => x.lit), bad = () => out.some((c) => C.still(c) > s.openH - 0.14) || lit.some((x) => C.kept(x.cell, x.ground + x.h - 0.05)) || w.walkers.some((x) => !x.vessel && w.wetAt(cellAt(x.pos)) < 0.05 && C.kept(cellAt(x.pos), w.water.bed[cellAt(x.pos)] + 0.3)); if (D.hold?.(w) && b.goal?.target !== s.id && !b.goal?.then) return null; /* (nobody can open it now, so she can as well go up there first) */ C.set(m.dir, m.near); if (!bad()) return D.hold?.(w) && b.goal?.target === s.id && b.state === 'wait' ? { kind: 'watch', who: a.who, at: s.at, id: s.id } : null;
      for (const q of [...(l?.acts ?? []).filter((x) => x.do === 'moon').map((x) => x.moon!), ...SPOTS.map((q) => ({ q, d: angle(q, m.dir) })).sort((x, y) => x.d - y.d).map((x) => x.q)]) { C.set(q, m.near); if (!bad() && !lit.some((x) => C.douses(x)) && !w.walkers.some((x) => !x.vessel && C.wet(cellAt(x.pos)) > 0.25)) return { kind: 'moon', who: a.who, at: s.at, id: s.id, moon: q, late: true }; } return null;
    }
    const shut = { cells: s.cells, openH: s.closed }; for (let i = 0; i < w.walkers.length; i++) { const x = w.walkers[i], c = cellAt(x.pos); if (i === a.who || x.vessel) continue; const calls = this.legs.slice(0, l ? this.legs.indexOf(l) + 1 : this.legs.length).flatMap((g) => g.acts.slice(0, g === l ? g.p : undefined)).filter((q) => q.do === 'call' && q.who === x.id), was = calls.length ? this.place(calls[calls.length - 1].to!) : null; // where the script thinks she is by now
      if (!was || !C.walled(c, was, 1.2, shut) || C.walled(c, was, 1.2)) continue; const next = l?.acts.slice(l.p).find((q) => q.do === 'call' && q.who === x.id)?.to, to = next && next !== s.id ? next : was, at = this.place(to); if (at && !this.heads(x.id, to)) return { kind: 'send', who: i, to, at, id: str(to) }; }
    return null;
  }
  /** No way through to where she is going: then at least off the raft, onto whichever bank lies toward it. */
  private *ashore(b: Walker, to: V3): Generator<void, { moon?: V3; near?: number } | null> {
    const w = this.w, on = w.rafts.find((r) => r.cells.includes(cellAt(b.pos)))!, D = grid().dir, dir = (c: number): V3 => [D[c * 3], D[c * 3 + 1], D[c * 3 + 2]], banks: { p: V3; d: number }[] = []; for (let c = 0; c < CELLS; c++) { const p = dir(c); if (angle(p, b.pos) > 0.42 || on.cells.includes(c) || w.dyn[c] || w.block[c] || w.water.bed[c] < w.sea + 0.12) continue; if (on.cells.some((q) => angle(dir(q), p) * R < 0.55)) banks.push({ p, d: angle(p, to) }); }
    banks.sort((x, y) => x.d - y.d); const tried: V3[] = []; for (const q of banks) { if (tried.length > 2) break; if (tried.some((t) => angle(t, q.p) * R < 1.5)) continue; tried.push(q.p); const s = yield* this.search(b, q.p, 0.3, null, undefined, []); if (s) return s; } return null;
  }
  /** The nearest place she can walk to as things are, that stays dry ground under the moon that is coming. */
  private refuge(C: Calm, x: Walker, near: number, least: number, /** the swell comes so high there */ swell = 0.06): V3 | null {
    const w = this.w, D = grid().dir, bed = w.water.bed, L: { p: V3; d: number; low: number }[] = [], over = (c: number) => (swell > 0.1 ? -C.brim(c) : bed[c] - C.still(c)); for (let c = 0; c < CELLS; c += 3) { const p: V3 = [D[c * 3], D[c * 3 + 1], D[c * 3 + 2]], d = angle(p, x.pos); if (d < 0.8 && d * R > least /* (a step to the side is no answer: it would be taken for done as it stands, and she runs from the water by herself, who knows where to) */ && !w.block[c] && over(c) > swell && w.wetAt(c) < 0.03) L.push({ p, d, low: over(c) }); } L.sort((p, q) => p.d - q.d); const m = C.m; // (a sea in a hurry runs up higher than it will lie: a hand's breadth above it is no refuge, if there is better)
    for (const k of [0.4, 0.7]) { C.set(norm(slerp(w.moon.dir, m, k)), near); for (const q of L) q.low = Math.min(q.low, over(cellAt(q.p))); } C.set(m, near); const high = L.filter((q) => q.low > 0.35); if (high.length && high[0].d < (L[0]?.d ?? 0) + 0.35) L.splice(0, L.length, ...high);
    const tried: V3[] = []; for (const q of L) { if (tried.length > 9) break; if (tried.some((t) => angle(t, q.p) * R < 1.6)) continue; tried.push(q.p); if (w.canWalk(x, q.p)) return q.p; } return null;
  }
  /** Something else than what has been tried: a wheel within reach, a moon nobody has thought of yet, nearer or farther too, for whoever is waiting. */
  private *other(memo: { k: string; a: Answer }[], name: (a: Answer) => string): Generator<void, Answer | null> {
    const w = this.w, had = (a: Answer) => memo.some((q) => q.k === name(a)), order = w.walkers.map((_, i) => i).sort((p, q) => +!!w.walkers[q].goal - +!!w.walkers[p].goal), duds = memo.filter((q) => q.a.kind === 'moon').map((q) => ({ moon: q.a.moon ?? w.moon.dir, near: q.a.near ?? w.moon.near }));
    // Cut off among the ice, with nothing in reach: a high sea under her, and then the frost from behind the world while it is still high, make a new floor.
    if (w.def.ice) for (const i of order) { const b = w.walkers[i], out = [...(b.goal ? [b.goal.at] : []), ...w.lamps.filter((l) => !l.lit && !w.saved(l)).map((l) => l.at), ...w.sluices.map((s) => s.at)]; if (b.vessel || !out.length || out.some((p) => w.canWalk(b, p))) continue; const g = b.goal, base = { kind: 'moon' as const, who: i, at: g?.then?.at ?? g?.at ?? this.place(this.now?.lamp ?? '') ?? b.pos, id: str(g?.then?.target ?? g?.target) ?? this.now?.lamp ?? undefined }; const over = [...memo].reverse().find((q) => q.a.kind === 'moon' && q.a.moon && angle(q.a.moon, b.pos) < 0.15 /* (she shifts a step when the water comes) */); if (!over) return { ...base, moon: b.pos }; const a: Answer = { ...base, moon: scale(b.pos, -1) }; if (!had(a)) return a; }
    // Aground, high up, with the moon over the boat already: then it takes a nearer one.
    for (const i of order) { const b = w.walkers[i], B = w.boats.find((x) => x.id === b.vessel), n = w.moon.range[1]; if (!B || B.afloat || angle(w.moon.dir, B.at) > 2 * THERE || w.moon.near > n - 0.05) continue; const a: Answer = { kind: 'moon', who: i, at: B.at, id: B.id, moon: B.at, near: n }; if (!had(a)) return a; }
    // Whoever stands and waits may have been sent there too soon, while somebody else has not begun yet.
    const due = this.legs.find((g) => g.lamp && !g.over && !w.lamps.some((l) => l.id === g.lamp && l.lit)); for (const x of [...(due?.acts ?? []), ...(this.now?.acts ?? [])]) if (x.do === 'call' && !this.met(x)) { const i = w.walkers.findIndex((b) => b.id === x.who), b = w.walkers[i], at = this.place(x.to!); if (!b || b.vessel || (b.goal && b.state !== 'wait') || !at || !w.canWalk(b, at)) continue; const a: Answer = { kind: 'send', who: i, to: x.to, at, id: str(x.to) }; if (!had(a)) return a; }
    for (const s of w.sluices) if (!s.open) for (const i of order) { const a: Answer = { kind: 'send', who: i, to: s.id, at: s.at, id: s.id }; if (!w.walkers[i].vessel && !had(a) && w.canWalk(w.walkers[i], s.at) && !this.doorway(s, a)) return a; }
    for (const i of order) { const b = w.walkers[i], g = b.goal; if (b.vessel) continue; const spots = [...(g ? [{ at: g.at, id: g.target }] : []), ...w.lamps.filter((l) => !l.lit && !w.saved(l) && l.id !== g?.target).map((l) => ({ at: l.at, id: l.id as string | undefined }))]; for (const t of spots.slice(0, 3)) { const s = yield* this.search(b, t.at, w.boats.some((x) => x.id === t.id) ? 1.05 : REACH, null, w.lamps.find((l) => l.id === t.id), duds, 9), a: Answer | null = s && { kind: 'moon', who: i, at: g?.then?.at ?? g?.at ?? t.at, id: str(g ? g.then?.target ?? g.target : t.id), part: !!g && t.at !== g.at /* (she will come as near as she can, whatever it is that opens a road to: it is still about where she was sent) */, ...s }; if (a && !had(a)) return a; } }
    // In a hole with walls all round, and no way to anything: the highest sea there is lifts her out of it.
    if (!w.def.ice) for (const i of order) { const b = w.walkers[i], g = b.goal, out = [...(g ? [g.at] : []), ...w.lamps.filter((l) => !l.lit && !w.saved(l)).map((l) => l.at), ...w.sluices.map((s) => s.at), ...w.boats.map((x) => x.at)], n = w.moon.range[1]; if (b.vessel || !g || !out.length || out.some((p) => w.canWalk(b, p))) continue; const a: Answer = { kind: 'moon', who: i, at: g.then?.at ?? g.at, id: str(g.then?.target ?? g.target), moon: b.pos, ...(w.moon.near < n - 0.05 ? { near: n } : null) }; if (!had(a)) return a; }
    return null;
  }
  /** The moon stands where this wants it. */
  private so(a: Answer) { const m = this.w.moon; return a.kind === 'moon' && (!a.moon || angle(m.dir, a.moon) < THERE) && (a.near === undefined || Math.abs(a.near - m.near) < 0.12); }
  /** Somebody sits in a boat or on a whale, and what there is to say does not get her any further: only that she should wait, or a moon that stands there already. (The script knows one way to each lamp. She may have come by another, or have taken to the boat for one that it lights on foot.) */
  private *adrift(a: Answer | null): Generator<void, Answer | null> {
    const w = this.w, m = w.moon, order = w.walkers.map((_, i) => i).sort((p, q) => +(q === w.active) - +(p === w.active)); for (const i of order) {
      const b = w.walkers[i], B = w.boats.find((x) => x.id === b.vessel), h = w.whales.find((x) => x.id === b.vessel), V = B ?? h, g = b.goal?.then ?? b.goal; if (!V) continue; const mine = !a || a.who === i, vain = !a || a.kind === 'watch' || this.so(a);
      if (!g) { // with nowhere to go: first something to float in, and then it is she who has to be told
        if (mine && B && !B.afloat && angle(m.dir, B.at) > THERE) return { kind: 'moon', who: i, at: B.at, id: B.id, moon: B.at }; if (!mine || !vain) continue;
        const id = this.leg()?.lamp ?? a?.id, L = w.lamps.find((x) => x.id === id && !x.lit && !w.saved(x)) ?? w.lamps.find((x) => !x.lit && !w.saved(x)); if (L) return { kind: 'send', who: i, to: L.id, at: L.at, id: L.id }; continue; }
      if (!mine || !this.stalled(i) || Math.abs(V.v) > 0.1 || w.t - this.calm < 3) continue; if (B && !B.afloat ? angle(m.dir, B.at) > THERE : false) return { kind: 'moon', who: i, at: B!.at, id: B!.id, moon: B!.at };
      if (vain) { const q = yield* this.landing(b, V, g.at); if (q) return { kind: 'moon', who: i, at: g.at, id: str(g.target) ?? V.id, moon: q }; }
    }
    return a;
  }
  /** Afloat and bound for a place on land: under which moon does she come by a shore that she can step out on, with dry ground from there? A boat goes where she rows it. A whale makes for the deep water nearest under the moon, and she gets off him wherever that takes him past one: so it is his way that counts, and not where he ends.
   *  If none does from here, there may be one from where another moon would take him first (behind him there may be a sill, that only the highest water covers). */
  private *landing(b: Walker, V: World['boats'][number] | Whale, at: V3): Generator<void, V3 | null> {
    const w = this.w, m = w.moon, C = new Calm(w), D = grid().dir, whale = 'freed' in V, bed = w.water.bed, calm = w['calm'] as Float32Array, clear = whale ? (w['clear'] as Float32Array) : null, draught = whale ? 0.54 : DRAFT + 0.03, ebb = w['ebb'] as number, lit = w.lamps.filter((l) => l.lit), dir = (c: number): V3 => [D[c * 3], D[c * 3 + 1], D[c * 3 + 2]], keep = whale ? (c: number) => calm[c] > 0.62 : (c: number) => calm[c] > DRAFT, wet = new Uint8Array(CELLS), dry = new Uint8Array(CELLS), from = cellAt(V.at);
    const about = (p: V3, ds: number[]) => ds.flatMap((d) => (d ? Array.from({ length: 12 }, (_, k) => go(p, k * 30, d)) : [p])), duds = this.memo.filter((q) => q.a.kind === 'moon' && q.done && q.a.moon).map((q) => q.a.moon!), order = (L: V3[]) => L.filter((q) => !duds.some((d) => angle(d, q) < 5 * DEG)).map((q) => ({ q, d: angle(q, m.dir) })).sort((x, y) => x.d - y.d).map((x) => x.q);
    const room = (c: number) => 5 * (1 - clamp((clear![c] - 0.3) / 1.2, 0, 1)), swims: Enter = (_, c) => (wet[c] ? 1 + room(c) : 0), step = whale ? 0.24 : 0;
    /** where he comes to lie, in the water that is marked */ const end = (q: V3) => { const near = (c: number) => D[c * 3] * q[0] + D[c * 3 + 1] * q[1] + D[c * 3 + 2] * q[2]; let top = -2, e = -1, bd = 99; for (let c = 0; c < CELLS; c++) if (wet[c]) top = Math.max(top, near(c)); const least = Math.cos(Math.min(Math.PI, Math.acos(Math.min(1, top)) + 0.2)); for (let c = 0; c < CELLS; c++) if (wet[c] && near(c) >= least) { const d = Math.acos(Math.min(1, near(c))) * R + 0.4 * room(c); if (d < bd) { bd = d; e = c; } } return e; };
    /** can she step out from there? */ const steps = (e: number) => { if (clear && clear[e] > 1.5) return false; const lie = C.still(e) + step; return ring(e, 9).some((c) => dry[c] && angle(dir(c), dir(e)) * R < 1.45 && Math.abs(C.floor(c) - lie) < 0.5 && (!whale || ![0.2, 0.4, 0.6, 0.8].some((k) => C.floor(cellAt(slerp(dir(e), dir(c), k))) > Math.max(lie, C.floor(c)) + 0.4))); };
    /** does she come ashore on the way from there? */ const rides = (o: number, q: V3) => { if (!whale) { for (let c = 0; c < CELLS; c++) if (wet[c] && bed[c] > -1.2 && steps(c)) return true; return false; } const e = end(q); if (e < 0 || !wet[o]) return false; const p = findPath(o, e, swims).cells; for (let i = p.length - 1; i >= 0; i -= 2) if (steps(p[i])) return true; return false; };
    const mine = this.legs.flatMap((l) => l.acts).filter((x) => x.do === 'moon').map((x) => x.moon!), all = order([...mine, ...about(at, [0, 14, 28, 42, 56, 70])]), good: V3[] = []; for (const q of all) { C.set(q, m.near); if (lit.some((l) => C.douses(l)) || !C.land(at, REACH, 0.05, ebb, dry)) { yield; continue; } good.push(q); if (C.sea(from, draught, wet, keep) && rides(from, q)) return q; yield; }
    if (!whale) return angle(m.dir, V.at) > THERE ? V.at : null;
    const outs: { q: V3; e: number; d: number }[] = []; for (const q of order([...about(at, [0, 28, 56]), ...about(V.at, [0, 12, 24]), ...about(scale(V.at, -1), [0, 24])])) { C.set(q, m.near); if (!lit.some((l) => C.douses(l)) && C.sea(from, draught, wet, keep) > 3000) { const e = end(q), d = angle(dir(e), at); if (!outs.some((o) => angle(dir(o.e), dir(e)) < 0.12)) outs.push({ q, e, d }); } yield; }
    outs.sort((x, y) => x.d - y.d); outs.length = Math.min(outs.length, 9); for (const q of good) { if (!outs.length) break; C.set(q, m.near); C.land(at, REACH, 0.05, ebb, dry); C.sea(outs[0].e, draught, wet, keep); yield; for (const o of outs) { if (rides(o.e, q)) return o.q; yield; } }
    return outs.length ? outs[0].q : angle(m.dir, V.at) > THERE ? V.at : null;
  }
  private *next(): Generator<void, Answer | null> {
    { const s = this.w.sluices.find((x) => x.k > 0 && x.k < 1); if (s) return { kind: 'watch', who: this.w.active, at: s.at, id: s.id }; } // (a door on its way up or down: what is true of either is not true yet)
    const stamp = this.w.litCount * 9 + this.w.sluices.filter((s) => this.w.has('sluice:' + s.id)).length; if (this.vainAt !== stamp) { this.vain.clear(); this.vainAt = stamp; } const T = this.then; if (T) { const g = this.w.walkers[T.who].goal; if (this.w.t - T.t < 45 && angle(this.w.moon.target, T.moon) < 0.1 && (!g || angle(g.at, T.to) < 0.1)) return { ...T.a, late: true }; /* (however often it is asked: an answer nobody has heard out is not given) */ this.then = null;
      // The moon has been brought for her, and she is out of the way still: back to where she was going.
      const b = this.w.walkers[T.a.who], l = this.w.lamps.find((x) => x.id === T.a.id && !x.lit && !this.w.saved(x)); if (l && T.a.who === T.who && T.a.moon && angle(this.w.moon.target, T.a.moon) < 0.1 && !b.goal && !b.vessel && this.w.canWalk(b, l.at)) return { kind: 'go', who: T.who, to: l.id, at: l.at, id: l.id }; } { // One waits for the boat, and it lies where the other has rowed it: then the other brings it back.
      const W = this.w.walkers, i = W.findIndex((b) => !b.vessel && b.state === 'wait' && this.w.boats.some((x) => x.id === b.goal?.target && angle(x.at, b.pos) * R > 4)), B = i < 0 ? undefined : this.w.boats.find((x) => x.id === W[i].goal!.target), j = B ? W.findIndex((x, k) => k !== i && (x.vessel === B.id || (!x.vessel && this.w.canWalk(x, B.at) && !this.w.canWalk(W[i], B.at)))) : -1;
      if (B && j >= 0) { const g = W[j].goal; if (W[j].vessel === B.id && g && angle(g.at, W[i].pos) * R < 1) return { kind: 'watch', who: j, at: W[i].pos }; this.off = { who: j, boat: B.id, to: W[i].pos }; } }
    { const K = this.lock, w = this.w, W = w.walkers, hill = (x: Walker) => angle(x.pos, K!.s.at) < 1.1; if (K && !this.off && !w.complete) { const k = W.findIndex((x) => !x.vessel && !hill(x)), x = W[k], B = x && W.every((y) => y === x || (!y.vessel && hill(y))) ? w.boats.find((q) => !q.rider && angle(q.at, x.pos) * R < 6) : undefined, L = w.lamps.find((l) => l.id !== K.lamp.id && hill({ pos: l.at } as Walker) && K.region[ring(cellAt(l.at), 6).find((c) => K.region[c] >= 0) ?? 0] === K.low); if (B && L) this.off = { who: k, boat: B.id, to: L.lit ? L.at : L.id }; const V = w.boats.find((q) => q.rider && W.some((y) => !y.vessel && y.goal?.target === q.id)), r = V ? W.findIndex((y) => y.vessel === V.id && !y.goal) : -1; if (V && L && r >= 0) this.off = { who: r, boat: V.id, to: L.lit ? L.at : L.id }; } }
    if (this.off) { const o = this.launch(); if (o) return o; }
    let a = yield* this.lap(); if (a) { this.follow(); this.whose = this.waiting(); return a; } a = yield* this.adrift(yield* this.reckon()); const w = this.w, m = w.moon, i = this.whose, b = w.walkers[i], g = b?.goal;
    if (a && b && g && !a.lead && (a.kind === 'moon' || a.kind === 'watch') && w.t - this.calm > 5 && (this.stalled(i) || (b.state === 'wait' && b.t > 4)) && (!a.moon || angle(a.moon, m.dir) < THERE) && (a.near === undefined || Math.abs(a.near - m.near) < 0.12)) { const k = b.id + str(g.then?.target ?? g.target), again = w.t - this.vainT > 2 /* (to be asked twice in one breath is no second try) */, n = (this.vain.get(k) ?? 0) + +again; if (again) { this.vain.set(k, n); this.vainT = w.t; } if (n === 2 && again) { this.follow(); a = yield* this.reckon(); }
      // Twice in vain, and nothing better known. If there is a boat at her elbow, that is the way out: she has stepped off it into a place with no other.
      const boat = n >= 2 && a?.kind === 'moon' && (!a.moon || angle(a.moon, m.dir) < THERE) ? w.boats.find((x) => !x.rider && angle(x.at, b.pos) * R < 4 && w.canWalk(b, x.at)) : null; if (boat) { this.off = { who: i, boat: boat.id, to: g.then?.target ?? g.target ?? g.at }; return this.launch(); } }
    return a;
  }
  /** Off again by boat: aboard, the sea under her, and only then to where she was going. */
  private off: { who: number; boat: string; to: string | V3 } | null = null;
  private launch(): Answer | null {
    const o = this.off, w = this.w, B = o && w.boats.find((x) => x.id === o.boat), to = o && this.place(o.to); if (!o || !B || !to || (typeof o.to === 'string' && w.lamps.some((l) => l.id === o.to && l.lit))) return (this.off = null);
    if (w.walkers[o.who].vessel !== B.id) return { kind: 'send', who: o.who, to: B.id, at: B.at, id: B.id };
    if (!check(w, 'afloat:' + B.id)) return angle(w.moon.dir, B.at) < THERE && w.t - this.calm > 8 ? (this.off = null) : { kind: 'moon', who: o.who, at: B.at, id: B.id, moon: B.at };
    this.off = null; return { kind: 'send', who: o.who, to: o.to, at: to, id: str(o.to) };
  }
  /** A yard below high water with one door in its wall, a lamp in it that the sea must not reach, and rafts that nothing but a high sea lifts (High Water): the wheel is up on one shelf, the end on another, and between them there are only the rafts. Whoever has come to stand where, and however the door is, there is always the same next thing to do; no script written for one good evening can know it. Null where a chapter is not built like that. */
  private lock_: { s: World['sluices'][number]; lamp: World['lamps'][number]; region: Int16Array; yard: number; low: number; shelf: number; top: number } | null | undefined;
  private get lock() {
    if (this.lock_ !== undefined) return this.lock_; this.lock_ = null; const w = this.w, f = w.def.finish, s = w.sluices[0]; if (!f || w.sluices.length !== 1 || w.rafts.length < 2 || w.walkers.length !== 2) return null;
    const nb = grid(), on = new Set(w.rafts.flatMap((r) => r.cells)), gate = new Set(s.cells), H = (c: number) => (gate.has(c) ? s.closed : Math.max(w.water.bed[c], on.has(c) ? -99 : w.deck[c])), region = new Int16Array(CELLS).fill(-1); let n = 0; const size: number[] = [];
    for (let c0 = 0; c0 < CELLS; c0++) { if (region[c0] >= 0 || w.block[c0] || on.has(c0) || gate.has(c0)) continue; const q = [c0]; region[c0] = n; for (let i = 0; i < q.length; i++) for (let e = 0; e < 8; e++) { const c = q[i], x = nb.nb8[c * 8 + e]; if (x >= 0 && region[x] < 0 && !w.block[x] && !on.has(x) && !gate.has(x) && Math.abs(H(x) - H(c)) <= SLOPE * nb.nbDist[c * 8 + e] + 0.02) { region[x] = n; q.push(x); } } size[n++] = q.length; }
    const of = (p: V3) => { for (const c of ring(cellAt(p), 6)) if (region[c] >= 0 && size[region[c]] > 20) return region[c]; return -1; }, shelf = of(s.at), top = of(f.at), sides = [...new Set(s.cells.flatMap((c) => ring(c, 2)).map((c) => region[c]).filter((r) => r >= 0 && r !== shelf && size[r] > 20))].sort((p, q) => size[p] - size[q]), lamp = w.lamps.find((l) => of(l.at) === sides[0]);
    if (sides.length < 2 || !lamp || shelf === top) return null; return (this.lock_ = { s, lamp, region, yard: sides[0], low: sides[1], shelf, top });
  }
  /** what may be put out, because there is no other way and it can be lit again */ private loose = new Set<string>();
  /** Somebody to somewhere, by whatever it takes: on foot, on foot when the sea has gone, over the rafts. */
  private *fetch(i: number, at: V3, id: string, L?: World['lamps'][number], to: string | V3 = id): Generator<void, Answer | null> {
    const w = this.w, b = w.walkers[i], r = L ? REACH : 0.8, on = !!b.goal && (typeof to === 'string' ? (b.goal.then?.target ?? b.goal.target) === to : angle(b.goal.at, at) * R < 1); if (b.vessel) return null;
    if (w.canWalk(b, at)) return on && b.state !== 'wait' && !this.stalled(i) ? { kind: 'watch', who: i, at, id } : { kind: id === 'finish' || L ? 'go' : 'send', who: i, to, at, id }; const key = b.id + ' ' + id; if (on && w.t - this.calm > 3 && (b.state === 'wait' || this.stalled(i))) this.duds.push({ key, moon: w.moon.dir, near: w.moon.near }); /* (it ought to do as it is, by reckoning, and does not) */ const s = yield* this.search(b, at, r, null, L, this.duds.filter((d) => d.key === key), 9); if (s) return { kind: 'moon', who: i, to, at, id, ...s, raft: w.rafts.some((q) => q.cells.includes(cellAt(b.pos))) }; return yield* this.ferry(i, at, id, L);
  }
  private *lap(): Generator<void, Answer | null> {
    this.loose.clear(); const K = this.lock, w = this.w; if (!K || w.complete || w.walkers.some((x) => x.vessel)) return null; const { s, lamp } = K, f = w.def.finish!, W = w.walkers, below = w.rafts.map((r) => ({ r, at: w.entityAt(r.id)! })).sort((p, q) => p.r.base - q.r.base)[0], LOWER = -3, UPPER = -2, here = (x: Walker) => { const c = cellAt(x.pos), r = w.rafts.find((r) => r.cells.includes(c)); if (r) return r === below.r ? LOWER : UPPER; for (const q of ring(c, 4)) if (K.region[q] >= 0) return K.region[q]; return -1; }, B = W.map(here), is = (r: number) => B.indexOf(r), end = (x: Walker) => angle(x.pos, f.at) * R < (f.r ?? 0.8) - 0.05;
    /** both ends of the lower raft: there is room for two */ const berth = (i: number): V3 => { const o = W[1 - i], c = B[1 - i] === LOWER || (o.goal && below.r.cells.includes(o.goal.cell)) ? below.r.cells.map((c) => { const D = grid().dir; return [D[c * 3], D[c * 3 + 1], D[c * 3 + 2]] as V3; }).filter((p) => angle(p, below.at) * R < 0.55).sort((p, q) => angle(q, o.pos) - angle(p, o.pos))[0] : below.at; return c; };
    /** Out of the way of a high sea: onto the lower raft, which goes up with it. */ const clear = function* (this: Planner, but = -1): Generator<void, Answer | null> { for (const i of [0, 1]) if (i !== but && B[i] === K.low && angle(W[i].pos, below.at) < 1.1 /* (at the foot of this hill, and not on the far side of the world) */) { let p = berth(i); if (!W[i].goal && angle(p, W[i].pos) * R < 0.9) p = B[1 - i] === LOWER ? W[1 - i].pos : below.at; const a = yield* this.fetch(i, p, below.r.id, undefined, p); if (a) return a; } return null; }.bind(this);
    const turn = (i: number): Answer => ({ kind: W[i].goal?.target === s.id && W[i].state !== 'wait' ? 'watch' : 'send', who: i, to: s.id, at: s.at, id: s.id }), dark = w.lamps.filter((l) => l !== lamp && !l.lit && !w.saved(l)), shut = !s.open, on = is(K.shelf), inn = is(K.yard);
    // Somebody up there, for the wheel: whoever is nearest to it, and rather down from the top than both of them up. While the door stands open the lamp in the yard cannot be saved from the sea that this takes.
    const crank = function* (this: Planner): Generator<void, Answer | null> { const i = inn >= 0 ? 1 - inn : is(UPPER) >= 0 ? is(UPPER) : is(K.top) >= 0 ? is(K.top) : is(LOWER) >= 0 ? is(LOWER) : W[0].flame && !W[1].flame ? 1 : 0; if (!shut) { this.loose.add(lamp.id); if (inn >= 0) { const p = berth(inn), a = yield* this.fetch(inn, p, below.r.id, undefined, p); if (a) return a; } } const a = yield* clear(i); return a ?? (yield* this.fetch(i, s.at, s.id)); }.bind(this);
    if (inn >= 0 && shut) { if (!lamp.lit && W[inn].flame) return yield* this.fetch(inn, lamp.at, lamp.id, lamp); return on >= 0 ? turn(on) : yield* crank(); }
    if (!lamp.lit) { if (on < 0) return yield* crank(); if (shut) return turn(on); const i = on === 0 && B[1] === K.shelf ? (W[0].flame || !W[1].flame ? 0 : 1) : 1 - on; return yield* this.fetch(i, lamp.at, lamp.id, lamp); }
    if (!shut) { if (inn >= 0 && on >= 0) { const d = dark.find((l) => K.region[ring(cellAt(l.at), 6).find((c) => K.region[c] >= 0) ?? 0] === K.low); const a = d ? yield* this.fetch(inn, d.at, d.id, d) : null; if (a) return a; const p = berth(inn); return yield* this.fetch(inn, p, below.r.id, undefined, p); }
      // (whoever is out at a lamp down there with the sea still away might as well light it first)
      if (on >= 0) { for (const d of dark) { const i = W.findIndex((x) => x.goal?.target === d.id && x.state !== 'wait' && !x.vessel); if (i >= 0 && B[i] === K.low) return { kind: 'watch', who: i, at: d.at, id: d.id }; } return turn(on); } return yield* crank(); }
    for (const d of dark) { const i = W.findIndex((x) => x.goal?.target === d.id && x.state !== 'wait' && !!x.path.length); if (i >= 0 && !this.stalled(i)) return { kind: 'watch', who: i, at: d.at, id: d.id }; }
    for (const d of dark) { const down = K.region[ring(cellAt(d.at), 6).find((c) => K.region[c] >= 0) ?? 0] === K.low; if (!down) { const a = yield* clear(); if (a) return a; } const a = yield* this.back(d); if (a) return a; } if (dark.length) return null;
    const a = yield* clear(); if (a) return a; const t = this.trip?.end === 'finish' && !end(W[this.trip.who]) ? this.trip.who : -1; for (const i of t >= 0 ? [t, 1 - t] : [0, 1]) if (!end(W[i])) { const a = yield* this.fetch(i, f.at, 'finish'); if (a) return a; } return null;
  }
  private *reckon(): Generator<void, Answer | null> {
    const w = this.w; this.now = this.now ?? null; this.follow();
    // Twice in vain, and there is a door that nobody has opened yet: then it is that one. (The script did not send her for it a second time: the lamp beyond it was lit by somebody who came another way.)
    const W = w.walkers, shut = !this.lock && W.some((x) => x.state === 'wait' && !x.vessel && this.hopeless(x)) && !W.some((x) => w.sluices.some((s) => s.id === x.goal?.target)) ? w.sluices.find((x) => !x.open && !w.has('sluice:' + x.id)) : undefined;
    if (shut) { const by = w.def.solution.find((q) => 'call' in q && q.call === shut.id), turner = by && 'call' in by ? by.who : undefined, near = W.findIndex((x) => !x.vessel && w.canWalk(x, shut.at)), k = near >= 0 ? near : W.findIndex((x) => x.id === (turner ?? W[0].id)); if (k >= 0 && !W[k].vessel) return { kind: 'send', who: k, to: shut.id, at: shut.at, id: shut.id }; }
    const i = (this.whose = this.waiting()); let who = i < 0 ? w.active : i; const l = this.now; let b = w.walkers[who], lamp = this.aim(b), other: World['lamps'][number] | null = null;
    if (this.trip && this.trip.end !== 'finish') { const T = this.trip, e = w.lamps.find((x) => x.id === T.end), g = w.walkers[T.who].goal, t = g && (g.then?.target ?? g.target); if (!e || e.lit || (t && t !== T.end && !T.stops.some((q) => q.id === t))) this.trip = null; else { const a = yield* this.ferry(T.who, e.at, e.id, e); if (a) { this.whose = T.who; return a; } this.trip = null; } }
    if (i < 0) { const id = l?.lamp, order = l && last(l.acts, (a) => a.do === 'call'); if (order && w.walkers.length > 1) { who = Math.max(0, w.walkers.findIndex((x) => x.id === order.who)); b = w.walkers[who]; } lamp = id ?? undefined; const lone = w.lamps.find((x) => !x.lit && !w.saved(x) && (!id || this.once.has(x.id)) && !this.legs.some((o) => o.lamp === x.id) && !l?.acts.some((a, k) => k >= l.p && a.to === x.id)); if (lone && id) { const a = yield* this.back(lone); if (a) return a; } else if (lone) { lamp = lone.id; other = w.walkers.length > 1 ? lone : null; } }
    if (other) { const a = yield* this.back(other); if (a) return a; }
    // Every lamp is lit, and they have still to come together: then it is about whoever is not there yet, whatever the script has left to say.
    const f = i < 0 && !w.complete && w.lamps.every((x) => x.lit) ? w.def.finish : undefined, away = f ? w.walkers.filter((x) => (!f.who || x.id === f.who) && angle(x.pos, f.at) * R >= (f.r ?? 0.8) - 0.05) : []; if (f && away.length) { b = away.find((x) => !x.goal) ?? away[0]; who = w.walkers.indexOf(b); lamp = undefined; if (this.trip && !w.canWalk(b, f.at)) { const a = yield* this.ferry(who, f.at, 'finish'); if (a) return a; } }
    const L = lamp ? w.lamps.find((x) => x.id === lamp) : undefined, g = i >= 0 ? b.goal : null, at: V3 | null = g ? g.at : L ? L.at : away.length ? f!.at : null, to = g ? g.target ?? g.at : lamp ?? (away.length ? 'finish' : undefined);
    // Shut in: no moon opens a door. If there is a wheel somebody can get to, that comes before anything else.
    if (at && !b.vessel && w.sluices.some((x) => !x.open)) { const C = new Calm(w), c = cellAt(b.pos); yield; if (C.walled(c, at, 1)) for (const x of w.sluices) if (!x.open && x.id !== g?.target && !w.walkers.some((q) => q.goal?.target === x.id) && !C.walled(c, at, 1, x)) { for (const k of [who, ...w.walkers.keys()]) if (!w.walkers[k].vessel && w.canWalk(w.walkers[k], x.at)) return { kind: 'send', who: k, to: x.id, at: x.at, id: x.id }; if (i >= 0 && w.walkers.length > 1 && !this.hopeless(b)) { this.vain.set(b.id + str(g?.then?.target ?? g?.target), 2); return yield* this.reckon(); } } } // (nobody is near the wheel yet: then that comes first, in the order of the script)
    // On a raft it is the raft that has to come up, or down, to where she can step off: that is a matter of reckoning, whatever the script has in mind.
    if (g && at && !b.vessel && b.state === 'wait' && b.t > 1.5 && w.rafts.some((r) => r.cells.includes(cellAt(b.pos)))) { const s = (yield* this.search(b, at, REACH, l, L, [])) ?? (yield* this.ashore(b, at)); if (s && !(s.moon && angle(s.moon, w.moon.dir) < THERE / 2 && s.near === undefined)) return { kind: 'moon', who, at: g.then?.at ?? at, id: str(g.then?.target ?? to), raft: true, ...s }; }
    if (at && to && !b.vessel && !w.sun?.scorch) {
      const boat = typeof to === 'string' && (w.boats.some((x) => x.id === to) || w.whales.some((x) => x.id === to)); if (!boat || i >= 0) {
        const key = b.id + ' ' + (str(to) ?? 'spot'), stuck = this.stalled(who) || (b.state === 'wait' && b.t > 1.5), under = !!L && (w.floorAt(L.cell) > L.ground + Math.min(L.h, 0.5) || w.wetAt(L.cell) > L.h), way = !under && w.canWalk(b, at);
        if (way && !stuck) { this.said = null; return i >= 0 ? { kind: 'watch', who, at, id: str(to) } : { kind: 'go', who, to, at, id: str(to) }; } if (way && stuck && this.w.t - this.calm > 5) this.duds.push({ key, moon: w.moon.dir, near: w.moon.near });
        // Stone basins, ice and flowers remember what was done before, so there the author's own way comes first and the reckoning second.
        const wild = !!(w.def.sluices || w.def.ice || w.def.blooms); let r: Answer | null = null; if (wild) r = this.read(l, who);
        // She has been sent sooner than the script would have it: the moons that come before that in it are for the other one, who has to be sent first.
        const own = l && i >= 0 ? l.acts.findIndex((a) => a.do === 'call' && a.who === b.id && a.to === to) : -1, prior = r?.kind === 'moon' && own > l!.p ? l!.acts.slice(l!.p, own).find((a) => a.do === 'call' && a.who !== b.id && !this.heads(a.who, a.to!)) : undefined; if (prior) { const p = this.place(prior.to!), k = w.walkers.findIndex((x) => x.id === prior.who); if (p && k >= 0) r = { kind: 'send', who: k, to: prior.to, at: p, id: str(prior.to) }; }
        if (r && r.kind !== 'watch' && !(i >= 0 && r.who !== who && r.kind === 'send' && r.id !== to /* (they are both wanted there) */ && !w.sluices.some((x) => x.id === r!.id)) /* (what the other one might do meanwhile is no help to her who waits, if there is a sea that is) */ && !(r.kind === 'moon' && stuck && this.w.t - this.calm > 5 && (!r.moon || angle(r.moon, w.moon.dir) < THERE) && (r.near === undefined || Math.abs(r.near - w.moon.near) < 0.12))) return r;
        const s = boat && w.whales.some((x) => x.id === to) ? null : yield* this.search(b, at, boat ? 1.05 : REACH, l, L, this.duds.filter((d) => d.key === key)); if (s) this.said = { key, moon: s.moon ?? w.moon.dir, near: s.near ?? w.moon.near, t: w.t }; if (s) return { kind: 'moon', who, at: g?.then?.at ?? at, id: str(g?.then?.target ?? to), ...s };
        // Nothing brings her there now, and by the script other lamps come before this one: then those first.
        if (i >= 0 && (stuck || b.state === 'wait') && l?.lamp && (r ? r.kind === 'watch' && w.sluices.length : !w.boats.length && !w.whales.length) && !this.hopeless(b) && this.legs.slice(0, this.legs.indexOf(l)).some((x) => !x.over && w.lamps.some((q) => q.id === x.lamp && !q.lit))) { this.vain.set(b.id + str(g?.then?.target ?? g?.target), 2); return yield* this.reckon(); } if (r) return r;
      }
    }
    if (w.sun?.scorch && b.goal && i >= 0 && !(!b.goal.target && b.state === 'wait' && b.t > 12)) { const s = this.shade(b); if (s) return { kind: 'moon', who, at: b.goal.at, id: str(to), moon: s, lead: true }; }
    return this.read(l, who);
  }
  /** Two waters are needed, or three: up to a raft on one, off it again on another. Which rafts, in which order, is worked out once; then it is one step at a time. */
  private trip: { who: number; end: string; stops: { at: V3; to: string | V3; id?: string }[] } | null = null;
  private *ferry(who: number, at: V3, to: string, L?: World['lamps'][number], /** by way of other lamps too */ stones = false): Generator<void, Answer | null> {
    const w = this.w, b = w.walkers[who]; if ((!w.rafts.length && !stones && !this.trip) || b.vessel) return null;
    const N = [...w.rafts.map((r) => ({ at: w.entityAt(r.id)!, to: w.entityAt(r.id)! as string | V3, id: r.id })), ...(stones || this.trip ? w.lamps.filter((l) => l.id !== to).map((l) => ({ at: l.at, to: l.id as string | V3, id: l.id })) : [])], n = N.length, on = N.findIndex((q) => w.rafts.find((r) => r.id === q.id)?.cells.includes(cellAt(b.pos)) || (typeof q.to === 'string' && angle(q.at, b.pos) * R < REACH + 0.1));
    if (this.trip?.who !== who || this.trip.end !== to) {
      this.trip = null; const from = new Map<number, number>([[-1, -9]]), Q = [-1]; if (on >= 0) from.set(on, -1); while (Q.length && !from.has(n)) { // (on foot from each to the next, whatever water that takes)
        const k = Q.shift()!, x = k < 0 ? b : { ...b, pos: N[k].at }; for (const q of [n, ...N.keys()]) { if (from.has(q)) continue; const p = q === n ? at : N[q].at; if (k < 0 && q === n) continue; if ((k < 0 && w.canWalk(b, p)) || (yield* this.search(x, p, q === n ? REACH : 0.8, null, q === n ? L : undefined, [], 2, true))) { from.set(q, k); Q.push(q); if (q === n) break; } }
      }
      if (!from.has(n)) return null; const stops: { at: V3; to: string | V3; id?: string }[] = [{ at, to, id: to }]; for (let k = from.get(n)!; k >= 0; k = from.get(k)!) stops.unshift(N[k]); this.trip = { who, end: to, stops };
    }
    const S = this.trip.stops, here = on < 0 ? -1 : S.findIndex((s) => s.id === N[on].id), bound = str(b.goal?.then?.target ?? b.goal?.target), off = bound ? S.findIndex((s) => s.id === bound && b.state !== 'wait' && w.canWalk(b, s.at)) : -1 /* on her way to one of them already */, next = S[Math.max(here + 1, off)]; if (w.canWalk(b, next.at)) return off > here ? { kind: 'watch', who, at: next.at, id: next.id } : { kind: next === S[S.length - 1] ? 'go' : 'send', who, to: next.to, at: next.at, id: next.id };
    const s = yield* this.search(b, next.at, next === S[S.length - 1] ? REACH : 0.8, null, next === S[S.length - 1] ? L : undefined, []); if (!s) { this.trip = null; return null; } const there = (!s.moon || angle(s.moon, w.moon.dir) < THERE) && (s.near === undefined || Math.abs(s.near - w.moon.near) < 0.12); if (there && w.t - this.calm > 12) this.trip = null; return there ? { kind: b.goal && (bound === next.id || angle(b.goal.at, next.at) * R < 1) ? 'watch' : 'send' /* (then she is there when it comes) */, who, to: next.to, at: next.at, id: next.id } : { kind: 'moon', who, to: next.to, at: next.at, id: next.id, raft: on >= 0 && on < w.rafts.length, ...s };
  }
  /** One that burned before has gone out, and the script has no more to say about it: whoever can get there. First who could walk over now, then for whose sake the moon could be moved. */
  private *back(o: World['lamps'][number]): Generator<void, Answer | null> {
    const w = this.w, on = w.walkers.map((_, k) => k).filter((k) => !w.walkers[k].vessel), dry = w.floorAt(o.cell) <= o.ground + Math.min(o.h, 0.5) && w.wetAt(o.cell) <= o.h, fire = (k: number) => { const x = w.walkers[k]; return x.flame || [...w.lamps.filter((l) => l.lit), ...w.walkers.filter((y) => y.flame).map((y) => ({ at: y.pos })), ...(w.hearth ? [{ at: w.hearth }] : [])].some((p) => w.canWalk(x, p.at)); }, go = dry ? on.find((k) => w.canWalk(w.walkers[k], o.at) && fire(k)) : undefined; if (go !== undefined) return { kind: 'go', who: go, to: o.id, at: o.at, id: o.id };
    for (const k of on) { const s = yield* this.search(w.walkers[k], o.at, REACH, null, o, []); if (s) return { kind: 'moon', who: k, at: o.at, id: o.id, ...s }; }
    for (const k of on.sort((p, q) => +w.walkers[q].flame - +w.walkers[p].flame)) { const a = yield* this.ferry(k, o.at, o.id, o); if (a) return a; } return null;
  }
  /** What the script says next. */
  private read(l: Leg | null, who: number): Answer | null {
    const w = this.w; if (!l) return null; const idx = (id: string) => Math.max(0, w.walkers.findIndex((x) => x.id === id));
    // Out of fire, on a whale's back: he has to be brought to where there is some.
    { const b = w.walkers[who], h = w.whales.find((x) => x.id === b.vessel); if (h && b.goal?.then) { const near = angle(h.at, b.goal.at) < 34 * DEG && !h.stranded, q = near ? norm(slerp(b.goal.at, h.at, (48 * DEG) / Math.max(0.1, angle(b.goal.at, h.at)))) : this.lure(b, h, b.goal.at); /* (and close by, the sea has to go down a little for her to step off) */ if (q) return { kind: 'moon', who, at: b.goal.at, id: str(b.goal.target), moon: q }; } }
    // Got out of the boat again, with no way on from here: back to where she got in.
    const back = lastAt(l.acts, (a, k) => k < l.p && a.do === 'until' && !!a.cond?.startsWith('aboard') && !this.met(a) && !w.walkers.some((x) => x.id === a.who && x.goal && x.state !== 'wait')); if (back >= 0) { let k = back; while (k > 0 && !(l.acts[k].do === 'call' && l.acts[k].who === l.acts[back].who)) k--; l.p = k; }
    let from = lastAt(l.acts, (a, k) => k < l.p && a.do === 'until') + 1; const lost = l.acts.findIndex((a, k) => k >= from && k < l.p && a.do === 'call' && !this.met(a)); if (lost >= 0) l.p = lost;
    const goal = l.lamp ? w.lamps.find((x) => x.id === l.lamp) : undefined, a = l.acts[l.p]; if (!a) return goal ? { kind: 'send', who, to: goal.id, at: goal.at, id: goal.id } : null;
    if (a.do === 'call') { const p = this.place(a.to!); return p && { kind: 'send', who: idx(a.who), to: a.to, at: p, id: str(a.to) }; }
    // A moon, and the distance that goes with it; or, when only the waiting is left, the last of them once more.
    from = lastAt(l.acts, (x, k) => k < l.p && x.do === 'until') + 1; const u = l.acts.findIndex((x, k) => k >= l.p && x.do === 'until'), end = u < 0 ? l.acts.length : u; let m = a.do === 'moon' ? a : null, n = a.do === 'near' ? a : null;
    if (a.do === 'moon' && l.acts[l.p + 1]?.do === 'near') n = l.acts[l.p + 1]; else if (a.do === 'near' && l.acts[l.p + 1]?.do === 'moon') m = l.acts[l.p + 1]; else if (a.do === 'until') { m = last(l.acts, (x, k) => k < end && k >= from && x.do === 'moon') ?? null; n = last(l.acts, (x, k) => k < end && k >= from && x.do === 'near') ?? null; }
    // Both at once is quicker said than done: if she would put something out on her way there, being so near already, then one after the other.
    if (m?.moon && n && a.do === 'moon' && n.near! > w.moon.near + 0.1 && !this.met(m)) { const C = new Calm(w), lit = w.lamps.filter((x) => x.lit); if ([0, 0.2, 0.4, 0.6, 0.8, 0.95].some((k) => { C.set(slerp(w.moon.dir, m!.moon!, k), n!.near!); return lit.some((x) => C.douses(x)); })) n = null; }
    const next = l.acts[end], about = next?.cond && /^(afloat|free|open|dry|whale):(\S+)/.exec(next.cond), spot = next?.cond && /^near:(\w+) (\S+)/.exec(next.cond), call = last(l.acts, (x, k) => k < l.p && k >= from && x.do === 'call') ?? last(l.acts, (x, k) => k < end && x.do === 'call'), c0 = call ? idx(call.who) : who, target = spot?.[2] ?? (about ? about[2] : str(w.walkers[c0].goal?.target) ?? str(call?.to) ?? l.lamp ?? undefined), owner = spot ? spot[1] : last(l.acts, (x) => x.do === 'call' && x.to === target)?.who /* whoever has the order for the thing with the ring round it */, i = owner ? idx(owner) : c0, b = w.walkers[i], at = (target && w.entityAt(target)) || b.goal?.at || goal?.at || b.pos;
    // Before the sea is let go from under a whale with somebody on his back he has to be close in, or he backs off into the deep with her. He lies a little to this side of the moon or the other, as it happens.
    { const h = w.whales.find((x) => x.id === b.vessel), g = b.goal; if (h && g && a.do === 'moon' && l.acts[l.p + 1]?.do === 'until' && l.acts[l.p - 1]?.do === 'moon' && !this.met(a) && !h.stranded && angle(h.at, g.at) > 16.5 * DEG && angle(h.at, g.at) < 40 * DEG && this.coax.n < 2 + (this.coax.leg === l ? 0 : 9)) { this.coax = { leg: l, n: this.coax.leg === l ? this.coax.n + 1 : 1 }; const C = new Calm(w), q = turnToward(g.at, h.at, 9 * DEG); C.set(q, w.moon.near); if (!w.lamps.some((x) => x.lit && C.douses(x))) return { kind: 'moon', who: i, at, id: target, moon: q }; } }
    // A whale she waits for comes to the moon, wherever the author thought it would still be standing.
    const pod = w.whales.find((h) => h.id === str(b.goal?.target)); const astray = !!pod && !b.vessel && !!m?.moon && angle(m.moon, b.pos) > 40 * DEG; if (astray && (b.state !== 'wait' || b.t <= 1.2 || (Math.abs(pod!.v) > 0.3 && angle(w.moon.dir, b.pos) < angle(pod!.at, b.pos)))) return { kind: 'watch', who: i, at, id: target }; if (((!m && !n) || astray) && pod && !b.vessel && b.state === 'wait' && b.t > 1.2) { const q = b.t > 25 && !pod.stranded && pod.v < 0.15 && angle(pod.at, b.pos) * R < 3 ? turnToward(pod.at, scale(pod.at, -1).map((x, i) => x + [0.3, 0.1, -0.2][i]) as V3, 100 * DEG) : this.lure(b, pod); if (q && angle(q, w.moon.dir) > THERE * 0.7) return { kind: 'moon', who: i, at, id: target, moon: q }; }
    // She stands there, and the script has no moon left to give: then the last one it gave is the one that counts (perhaps it was not put quite where it belongs).
    if (!m && !n && !(pod && !b.vessel) /* (that moon would only take him away again) */ && b.state === 'wait' && b.t > 1.2) { const q = last(l.acts, (x, k) => k < end && x.do === 'moon') ?? l.before, off = q ? angle(w.moon.dir, q.moon!) : 0; if (q && (off > THERE || (off > 2.5 * DEG && b.t > 4))) m = q; }
    if (!m && !n) return { kind: 'watch', who: i, at, id: target };
    // Done as written, and it has not helped: the water was let run too soon, or too late. Once more from the top.
    if (a.do === 'until' && this.w.t - this.calm > 7 && this.met(m ?? n!) && b.goal && (b.state === 'wait' || this.stalled(i))) { const k = l.acts.findIndex((x, k) => k >= from && x.do === 'moon'); if (k >= 0 && l.acts[k] !== m) { l.p = k; m = l.acts[k]; n = null; } }
    const via: V3[] = []; for (let k = l.acts.indexOf(m!); m?.via && l.acts[k + 1]?.do === 'moon'; k++) { via.push(m.moon!); m = l.acts[k + 1]; } return { kind: 'moon', who: i, at, id: target, moon: m?.moon, near: n?.near, via: via.length ? via : undefined };
  }
  /** Where the moon has to stand for a whale to come in to her: over the water at her feet. If he is aground, or a shoal keeps him from coming, first over himself, and then a step at a time. Nothing that is lit may drown for it. */
  private lure(b: Walker, h: Whale, to = b.pos): V3 | null {
    const w = this.w, m = w.moon.dir, C = new Calm(w), lit = w.lamps.filter((x) => x.lit), near = w.moon.near, far = angle(h.at, to) / DEG, idle = h.stranded || (h.v < 0.15 && w.t - this.calm > 3), at = (d: number) => turnToward(h.at, to, Math.min(d, far) * DEG);
    const step = angle(m, h.at) / DEG, L = h.stranded ? [0, 6, 12] : far > 24 && idle && angle(m, to) < 30 * DEG ? [12, 20] : far > 24 && step < 60 && angle(m, h.at) < angle(m, to) ? [Math.min(far - 8, idle && step < 24 ? step + 14 : 30), 40, 20] : [far - 8, far, far - 16, far - 24];
    for (const d of L) { const q = at(Math.max(0, d)); C.set(q, near); if (!lit.some((x) => C.douses(x)) && (b.vessel || C.wet(cellAt(b.pos)) < 0.05)) return q; } if (h.stranded && !b.vessel) { C.set(h.at, near); if (!lit.some((x) => C.douses(x))) return h.at; } return null;
  }
  /** In the shade of the moon at noon: where she must stand for her shadow to fall a little ahead of somebody on their way. */
  shade(b: Walker): V3 | null {
    const w = this.w, s = w.sun!, g = b.goal; if (!g) return null; const p = findPath(cellAt(b.pos), g.cell, w['enter'](b, false), 24000, g.target ? REACH : 0).cells, D = grid().dir, dir = (c: number): V3 => [D[c * 3], D[c * 3 + 1], D[c * 3 + 2]]; let k = 0; const bare = (q: V3) => dot(q, s.dir) > 0.04 && !s.shade.some((h) => angle(q, h.at) < h.r * DEG); let far = 0; for (let n = 1; n < p.length && far < 1.7; n++) { far = angle(b.pos, dir(p[n])) * R; k = n; } if (!p.length) return null;
    const q = dir(p[k]); if (!bare(q) && !p.slice(0, k).some((c) => bare(dir(c)))) return null; const o = scale(q, R), bq = dot(o, s.dir), M = w.moonR, t = -bq + Math.sqrt(bq * bq - R * R + M * M); return norm(add(o, scale(s.dir, t)));
  }

  private *search(b: Walker, at: V3, r: number, l: Leg | null, L: { cell: number; ground: number; h: number } | undefined, duds: { moon: V3; near: number }[], most = 2, /** any that will do, and quickly */ quick = false): Generator<void, { moon?: V3; near?: number } | null> {
    if (duds.length > most) return null; const w = this.w, m = w.moon, C = new Calm(w), from = cellAt(b.pos); if (!w.def.ice && !w.blooms.length && !w.rafts.length && C.walled(from, at, r)) return null; // (no sea there is lets anybody through a wall)
    const ebb = w['ebb'] as number, lit = w.lamps.filter((x) => x.lit && !this.loose.has(x.id)), own = (l ? l.acts : quick ? this.legs.flatMap((g) => g.acts) : []).filter((a) => a.do === 'moon').map((a) => a.moon!), slide = m.range[1] - m.range[0] > 0.01, cur = m.nearTarget; yield;
    const nears = slide ? [cur, ...[m.range[0], 0.5, m.range[1]].filter((n) => Math.abs(n - cur) > 0.15 && n >= m.range[0] && n <= m.range[1])] : [cur], ok = (q: V3, n: number, lim: number) => { if (duds.some((d) => Math.abs(d.near - n) < 0.1 && angle(d.moon, q) < 13 * DEG)) return false; C.set(q, n); return !lit.some((x) => C.douses(x)) && !w.walkers.some((x) => !x.vessel && (x === b || x.id !== b.id /* (she will have gone from there) */) && C.wet(cellAt(x.pos)) > 0.25) && !(L && (C.douses(L, 0.02) || C.buries(L))) && C.reach(from, at, r, lim, ebb) === 0; };
    // On her way there she passes over other places, and may put out what is lit.
    const passing = (q: V3, n: number) => angle(q, m.dir) > 0.3 && [0.3, 0.55, 0.8].some((k) => { C.set(norm(slerp(m.dir, q, k)), n); return lit.some((x) => C.douses(x, -0.05)); });
    let best: { moon: V3; near: number; cost: number } | null = null;
    for (const n of nears) { const extra = Math.abs(n - cur) > 0.01 ? 35 * DEG : 0; if (best && best.cost < extra) break;
      const list = [...own.map((q) => ({ q, d: angle(q, m.dir) - 25 * DEG })), { q: m.dir, d: 0 }, ...(quick ? SPOTS.filter((_, i) => i % 3 === 0) : SPOTS).map((q) => ({ q, d: angle(q, m.dir) }))].sort((x, y) => x.d - y.d), good: { q: V3; d: number }[] = []; let first = 9, i = 0;
      for (const x of list) { if (x.d > first + 45 * DEG) break; if (ok(x.q, n, 0.03)) { if (quick) return { moon: x.q, near: n }; good.push(x); first = Math.min(first, x.d); } if (++i % 2 === 0) yield; }
      // Not the nearest by a hair but one with room to be a little wrong: its neighbours do as well.
      for (const x of good) { const friends = good.filter((y) => angle(x.q, y.q) < 14 * DEG).length, cost = x.d + extra + Math.max(0, 6 - friends) * 7 * DEG + (passing(x.q, n) ? 25 * DEG : 0) + (angle(x.q, at) > 112 * DEG ? 45 * DEG : 0) /* (so far round that no picture holds both: the tide is the same on the other side) */; if (!best || cost < best.cost) best = { moon: x.q, near: n, cost }; }
    }
    if (!best) return null; return Math.abs(best.near - cur) < 0.01 ? { moon: best.moon } : angle(best.moon, m.dir) < 5 * DEG ? { near: best.near } : { moon: best.moon, near: best.near };
  }
}
/** The last one that fits, and where (older browsers have no findLast). */
const lastAt = <T>(a: T[], f: (x: T, k: number) => unknown) => { for (let k = a.length - 1; k >= 0; k--) if (f(a[k], k)) return k; return -1; }, last = <T>(a: T[], f: (x: T, k: number) => unknown): T | undefined => a[lastAt(a, f)];
const str = (x: string | V3 | undefined) => (typeof x === 'string' ? x : undefined);
