// How the people move. Nothing here is keyframed: feet are planted on the ground and pulled along by the walk the
// simulation reports, everything above them hangs on springs, and cloth and lantern are left to swing.
import { R } from '../../core/grid.ts';
import { DEG, M4, TAU, V3, add, angle, clamp, cross, damp, dot, frame, len, lerp, mad, mix3, mul4, noise3, norm, rng, rotate, sat, scale, smooth, sub, tangent, trs, xform } from '../../core/math.ts';
import type { Walker, World } from '../../sim/world.ts';
import { BUILD, Build, Cut, WAYS, Who, facePt } from './cast-figures.ts';
import { Spring, Spring3, basis, bone, dirInto, ease, into, joint } from './cast-kit.ts';

/** Where a passenger belongs. `m` is the frame she sits in: floor at y 0, facing +Z. */
export interface Seat { m: M4; kind: 'boat' | 'whale' | 'bench'; hip: number; feet: [V3, V3]; /** speed 0..1 */ go: number;
  /** world positions of the oar handles, how hard she is pulling, and reach −1 (back) … 1 (forward) */ oars?: { l: V3; r: V3; k: number; reach: number };
  /** where her pole stands while her hands are busy: foot and direction, world */ step?: { p: V3; d: V3 } }
export interface Stage {
  w: World; dt: number; time: number; /** the moon's drawn position */ moon: V3; /** where we look from */ eye: V3;
  push(kind: string, m: M4, tint?: ArrayLike<number>, glow?: number): void;
  light(p: V3, r: number, k: number, c?: number[]): void; glow(p: V3, r: number, a: number): void; flame(p: V3, up: V3, size: number, k: number, seed: number): void; /** by day: its colour printed on the paper round it, and `back` this far behind it: enough, unless told otherwise, to stay off whoever stands there */ wash(p: V3, r: number, k: number, back?: number): void; /** world size of one pixel of the screen, there */ px(p: V3): number; /** 0..1: how much of the light there comes from some other fire */ near(p: V3): number;
  /** a part of a person, not of what they carry */ body(kind: string, m: M4): void;
  seat(id: string): Seat | null; /** world position of a sluice wheel's knob */ knob(id: string): V3 | null; /** where a target's flame is */ fire(id: string): V3 | null; /** a whale has put his head up to her: the nearest of him, and his eye */ pat(id: string): { at: V3; eye: V3 } | null; /** somebody small has found the moon in a puddle at her feet */ dip(id: string): V3 | null; /** they go side by side: where their hands meet, and which of hers it is (1 the left) */ clasp(id: string): { at: V3; s: number } | null; /** how far a floating deck has tilted from its level at this point */ deck(d: V3): number;
}
const BOWED = 5.2;
/** Picking the moon up out of the water: `down` both hands in it, `up` before her face, and empty. Over and over, a little differently each time: she isn't put off. */
export const scoop = (t: number) => { const n = Math.floor(t / 7.4), c = t - n * 7.4, w = n % 3 === 1 ? 0.7 : 0; return { down: smooth(0.5, 1.3, c) * (1 - smooth(2.5 + w, 3.1 + w, c)), up: smooth(2.5 + w, 3.2 + w, c) * (1 - smooth(6.1, 7.2, c)), stir: smooth(1.1, 1.4, c) * (1 - smooth(2.9 + w, 5.4 + w, c)), out: c - 2.8 - w }; };
const UP: V3 = [0, 1, 0], DARK = [0.2, 0.24, 0.34], ONE = [1, 1, 1];
const slerpDir = (a: V3, b: V3, k: number): V3 => norm(mix3(a, b, k));

/** A few links of cloth or hair in world space. */
class Chain {
  p: V3[] = []; q: V3[] = []; constructor(readonly n: number, readonly l: number, readonly g = 4, readonly drag = 3.4) {}
  reset(a: V3, d: V3) { this.p = Array.from({ length: this.n + 1 }, (_, i) => mad(a, d, i * this.l)); this.q = this.p.map((x) => [...x] as V3); }
  step(a: V3, up: V3, wind: V3, dt: number, keep: (p: V3, i: number) => V3) {
    if (!this.p.length || len(sub(a, this.p[0])) > 0.6) this.reset(a, scale(up, -1)); const m = clamp(Math.ceil(dt * 120), 1, 8), h = dt / m, f = Math.exp(-this.drag * h), a0 = this.p[0];
    for (let s = 1; s <= m; s++) {
      for (let i = 1; i <= this.n; i++) { const p = this.p[i], q = this.q[i]; const nx: V3 = [0, 0, 0]; for (let k = 0; k < 3; k++) nx[k] = p[k] + (p[k] - q[k]) * f + (wind[k] - up[k] * this.g) * h * h; this.q[i] = p; this.p[i] = nx; }
      this.p[0] = mix3(a0, a, s / m); for (let it = 0; it < 3; it++) for (let i = 1; i <= this.n; i++) { const d = sub(this.p[i], this.p[i - 1]), l = len(d) || 1e-5, e = (l - this.l) / l; if (i === 1) this.p[i] = mad(this.p[i], d, -e); else { this.p[i] = mad(this.p[i], d, -e * 0.55); this.p[i - 1] = mad(this.p[i - 1], d, e * 0.45); } }
      for (let i = 1; i <= this.n; i++) this.p[i] = keep(this.p[i], i);
    }
  }
}
interface Foot { side: number; /** ground point, world */ p: V3; /** heading, world */ f: V3; lift: number; pitch: number; sw: boolean; from: V3; r0: V3; f0: V3; c0: number; u: number; l0: number; dur: number; /** radius of the ground under it, smoothed */ h: number }
interface Frame { p: V3; u: V3; f: V3 }

type Somebody = { id: string; age: Walker['age'] };
/** Which set of parts somebody is drawn with in chapter n. The simulation knows her by the way she walks, five ways in all; between two chapters she may have grown ten years older for all that. */
export const cutOf = (e: Somebody, n: number): Cut => (e.id === 'flora' ? (e.age === 'child' ? (n < 9 ? 'small' : 'girl') : n < 12 ? 'flora' : n < 13 ? 'flora40' : 'flora51') : e.age === 'woman' && n === 9 ? 'forty' : e.age === 'elder' && n !== 11 ? (n < 11 ? 'fifty' : 'seventy') : e.age);
export class Figure {
  readonly who: Who; readonly b: Build; private rnd = rng(7);
  private rt: Frame | null = null; private root: M4 = new Float32Array(16); private vel: V3 = [0, 0, 0]; private acc: V3 = [0, 0, 0]; private lastP: V3 | null = null;
  private vessel: string | null = null; private hop: { t: number; dur: number; from: Frame; h: number; sim: boolean; /** sitting down or getting up, not a leap */ easy: boolean } | null = null; private perch: Seat | null = null; private no = { t: -9, p: [0, 0, 1] as V3 };
  private feet: Foot[] = [-1, 1].map((s) => ({ side: -s, p: [0, 0, 0], f: [0, 0, 1], lift: 0, pitch: 0, sw: false, from: [0, 0, 0], r0: [0, 0, 0], f0: [0, 0, 1], c0: 0, u: 0, l0: 0, dur: 0.2, h: 0 })); private wasLocal = false; private stowAt: { p: V3; d: V3 } | null = null;
  private ph = 0; private phi = 0; private gait = new Spring(); private stick: Foot;
  private ch: Record<string, Spring> = {}; private hR = new Spring3(); private hL = new Spring3(); private pd = new Spring3([-0.1, 0.7, 0.6]); private hem = new Spring3();
  private bob: { d: V3; w: V3 } = { d: [0, -1, 0], w: [0, 0, 0] }; private lastTip: V3 | null = null; private tipV: V3 = [0, 0, 0];
  private chains: Chain[] = []; private att = { kind: 'ahead', until: 0, p: [0, 0, 1] as V3 }; private blink = 2; private seed: number; private lit = new Spring(); private fresh = true;
  private was = ''; private last3: V3 | null = null; private near = new Spring(); private nearD: V3 = [0, 0, 1]; private spin = new Spring(); private waveT = -9; /** when she last came out of the water */ private soak = -99; /** where she has been told to look, if she has */ private held: V3 | null = null; private stickTop: V3 = [0, 0.24, 0]; private cheer = -9; private still = 0; private wheelA = 0;
  /** what she stands on */ get ground(): V3 { return this.rt!.p; } /** and the way her body is turned */ get heading(): V3 { return this.rt!.f; }
  /** she has her hand on him */ pats = false; /** since when she has been at the puddle */ dipT = -1; private hold = 1;
  /** centre of her lantern this frame, and the top of her head */ lantern: V3 = [0, 0, 0]; crown: V3 = [0, 0, 0];
  constructor(e: Walker, readonly cut: Cut) {
    this.who = WAYS[cut]; this.b = BUILD[cut]; this.seed = e.id === 'flora' ? 40 : 3; this.rnd = rng(this.seed); this.stick = { ...this.feet[0], side: 1 };
    if (this.who === 'youth') this.chains = [new Chain(6, 0.043), new Chain(4, 0.041), new Chain(2, 0.05, 5, 4)]; else if (cut === 'forty') this.chains = [new Chain(4, 0.045, 6, 4)]; else if (cut === 'woman') this.chains = [new Chain(2, 0.036, 4, 4), new Chain(2, 0.032, 4, 4)]; else if (this.who === 'flora') this.chains = [new Chain(6, 0.036, 6, 4)];
  }
  /** The chapter is done: she looks up; the children wave. `hush`: nobody waves. She stays with what she has just lit, and then looks up, and goes on looking (see `quiet`). */
  /** It is done. `hush`: and she has no heart for it. `laugh`: some seconds later she laughs, out loud, with her head back. */ private laughT = -1;
  /** Nothing happens while the game is held: what she was going to do is put off by as much. */ wait(dt: number) { if (this.laughT > 0) this.laughT += dt; }
  finish(t: number, hush = false, laugh = false) { this.cheer = t; this.hush = hush; this.laughT = laugh ? t + 8 : -1; if (!hush && (this.who === 'child' || this.who === 'youth')) this.waveT = t + 1.4; }
  private hush = false;
  /** A line has just said what she looks at: so that is where she looks, the sea before her or the moon, until the next line or for a good while. */
  regard(t: number, what: 'sea' | 'moon' | 'me') { this.eyes = what; this.eyesT = t + (what === 'sea' ? 15 : what === 'me' ? 1e9 : 60); this.att.until = 0; } private eyes = ''; private eyesT = -1;
  /** At her mother's boat. How long since the lamp burned: below BOWED her head is down over it; then, in the time a breath takes to come back, it goes up, and stays up. −1 at any other time. */
  private quiet(t: number) { return this.hush && t > this.cheer ? t - this.cheer : -1; }
  /** Where she looks then: at the moon if it stands high enough to be looked up at. If it hangs at the edge of her sky or below it, the way it went, and up. */
  private aloft(S: Stage, e: Walker): V3 { const p = this.rt!.p, d = norm(sub(S.moon, p)), a = Math.max(Math.asin(clamp(dot(d, e.pos), -1, 1)), 34 * DEG); return mad(mad(p, tangent(d, e.pos), 9 * Math.cos(a)), e.pos, 0.5 + 9 * Math.sin(a)); }
  /** Not that lamp, not yet: she looks at it and shakes her head. */ refuse(t: number, at: V3) { this.no = { t, p: at }; this.att = { kind: 'no', until: t + 2.3, p: at }; }
  private s(k: string, to: number, w = 10, z = 1) { let q = this.ch[k]; if (!q) this.ch[k] = q = new Spring(to); return this.fresh ? (q.set(to), to) : q.to(to, w, this.dt, z); }
  private dt = 0;

  update(S: Stage, e: Walker, held: V3 | null = null) {
    if (held || this.held) { this.held = held; this.att = { kind: held ? 'held' : 'ahead', until: held ? 1e9 : 0, p: held ?? this.att.p }; }
    /** what she has bent down to */ const busy = e.doing ?? e.goal?.target;
    const { w, time } = S, b = this.b, dt = (this.dt = clamp(S.dt, 1e-4, 0.05)), st = e.state, moving = (st === 'walk' || st === 'flee') && e.v > 0.1;
    // ------------------------------------------------ where she stands
    if (st !== 'sit') this.perch = null; else if (this.was !== 'sit') this.perch = this.bench(S, e);
    const seat = e.vessel ? S.seat(e.vessel) : this.perch, on = e.vessel ?? (seat ? 'bench' : null), k01 = (x: number) => sat(x);
    if (!this.rt) { this.rt = { p: scale(e.pos, R + e.alt), u: [...e.pos] as V3, f: [...e.dir] as V3 }; }
    // to turn a wheel she steps right up to it
    { const kn = st === 'crank' && busy ? S.w.entityAt(busy) : null; if (kn) this.nearD = tangent(sub(kn, e.pos), e.pos); this.near.to(kn ? clamp(angle(kn, e.pos) * R - 0.25, 0, 0.5) : 0, kn ? 9 : 4.5, dt); }
    const nk = this.near.x > 0.004 ? this.near.x : 0, at: V3 = nk ? norm(mad(e.pos, this.nearD, nk / R)) : e.pos, tilt = e.vessel ? 0 : S.deck(at), alt = (nk ? lerp(e.alt, clamp(w.footing(at), e.alt - 0.12, e.alt + 0.12), sat(nk / 0.08)) : e.alt) + tilt;
    const rt = this.rt, away = angle(rt.u, e.pos) * R;
    if (on !== this.vessel) { const easy = on === 'bench' || this.vessel === 'bench'; this.hop = { t: 0, dur: easy ? 0.85 : 0.55, easy, from: { p: [...rt.p] as V3, u: [...rt.u] as V3, f: [...rt.f] as V3 }, h: easy ? 0.03 : on ? 0.16 : 0.18, sim: !on && st === 'hop' }; this.vessel = on; if (away > 4) { this.hop = null; this.fresh = true; } }
    else if (!on && away > 0.9 && !this.hop) { this.fresh = true; this.rt.p = scale(e.pos, R + e.alt); this.rt.f = e.dir; }
    // heading: the simulation's when she goes somewhere, her own when she only looks
    const moonDir = norm(sub(S.moon, rt.p)), moonUp = dot(moonDir, e.pos);
    let face: V3 = tangent(rt.f, e.pos), want: V3 = e.dir; const turn = 13, hush = this.quiet(time), pace = hush < 0 ? 2.6 : 0.75; const idle = (st === 'idle' || st === 'sit') && !on;
    this.still = st === 'idle' && idle && !e.goal ? this.still + dt : 0;
    if (st !== this.was) { if (this.was === 'swim') this.soak = time; if (idle && (this.was === 'light' || this.was === 'crank') && this.last3) this.att = { kind: 'done', until: time + 1.5, p: this.last3 }; else if (idle) this.att = { kind: 'ahead', until: time + 0.5 + this.rnd(), p: this.att.p }; this.was = st; }
    if (idle) { want = face; if (e.t < 0.5 || st === 'sit') want = e.dir; const tg = this.attention(S, e, moonUp); if (tg && st !== 'sit') { const h = tangent(sub(tg, rt.p), e.pos), a = Math.acos(clamp(dot(h, face), -1, 1)); if (a > (this.ch.turning?.x ? 0.35 : 0.95) * (hush >= 0 ? 0.12 : 1)) { want = h; this.s('turning', 1, 99); } else this.s('turning', 0, 99); } }
    { const a = Math.atan2(dot(cross(face, want), e.pos), dot(face, want)); if (idle && !this.fresh) face = tangent(rotate(face, e.pos, this.spin.to(clamp(a * (hush < 0 ? 3.4 : 1.6), -pace, pace), hush < 0 ? 9 : 3, dt) * dt), e.pos); else { this.spin.set(0); face = tangent(rotate(face, e.pos, this.fresh ? a : a * (1 - Math.exp(-turn * dt))), e.pos); } }
    let to: Frame = seat ? { p: [seat.m[12], seat.m[13], seat.m[14]], u: [seat.m[4], seat.m[5], seat.m[6]], f: [seat.m[8], seat.m[9], seat.m[10]] } : { p: scale(at, R + alt), u: at, f: face };
    let air = 0;
    // kept back by the sun rather than by the sea: she tries the ground with a toe, thinks better of it, and fans herself
    const hot = st === 'wait' && !on && this.kept(w, e), hc = (e.t + this.seed * 0.2) % 7.8, toe = hot ? smooth(0.45, 0.6, hc) * (1 - smooth(1.2, 1.25, hc)) : 0, leap = hot && hc > 1.25 && hc < 1.6 ? Math.sin(((hc - 1.25) / 0.35) * Math.PI) * 0.085 : 0, shy = this.s('shy', hot && hc > 1.25 && hc < 6.6 ? 0.1 : 0, hc < 2.4 ? 15 : 5);
    if (shy > 0.001 && !this.hop) to.p = mad(mad(to.p, to.f, -shy), to.u, leap);
    if (this.hop) { const H = this.hop; H.t += dt / H.dur; if (H.sim && e.hopTo && st === 'hop') { H.t = e.hopT ?? 1; to = { p: scale(e.hopTo, R + w.footing(e.hopTo)), u: e.hopTo, f: tangent(sub(e.hopTo, H.from.p.map((x) => x / R) as V3), e.hopTo) }; } if (H.t >= 1) this.hop = null; else { const k = ease(H.t), m = mix3(H.from.p, to.p, k); air = Math.sin(H.t * Math.PI); to = { p: mad(m, e.pos, air * H.h + Math.max(0, len(H.from.p) - len(to.p)) * 0.25 * air), u: slerpDir(H.from.u, to.u, k), f: slerpDir(H.from.f, to.f, seat ? ease(H.t * 1.1) : Math.min(1, H.t * 3)) }; } }
    const swim = this.s('swim', st === 'swim' ? 1 : 0, 9); if (swim > 0.001) to = { ...to, p: mad(to.p, e.pos, swim * (0.13 - b.hip + 0.012 * Math.sin(time * 3.1))) };
    this.rt = { p: to.p, u: norm(to.u), f: tangent(to.f, norm(to.u)) }; const root = frame(this.rt.p, this.rt.u, this.rt.f, 1, this.root), prev = this.lastP ?? this.rt.p;
    { const v = scale(sub(this.rt.p, prev), 1 / dt), vv = this.fresh || len(v) > 14 ? ([0, 0, 0] as V3) : v, k = 1 - Math.exp(-22 * dt), nv = mix3(this.vel, vv, k); this.acc = mix3(this.acc, scale(sub(nv, this.vel), 1 / dt), 1 - Math.exp(-14 * dt)); this.vel = nv; this.lastP = this.rt.p; }
    const lv = dirInto(root, this.vel), la = dirInto(root, this.acc);
    const sit = this.s('sit', seat ? 1 : 0, seat ? 9 : 16), low = this.rest(e) && !(e.state !== 'sit' && S.w.walkers.some((x) => x !== e && x.age === 'old' && !x.vessel && angle(x.pos, e.pos) * R < 2.5)) /* (nobody sits down on the ground beside somebody who has to stand) */, squat = this.s('squat', low ? 1 : 0, low ? 4.5 : 15), down = Math.max(sit, squat);

    // ------------------------------------------------ the walk
    const sp = e.steps + e.stride / 0.42; let dphi = sp - this.phi; if (dphi < -0.5 || dphi > 3) dphi = 0; this.phi = sp; const mult = st === 'flee' ? 2 : b.mult;
    this.ph += dphi * mult; if (mult === 1 && moving) { let er = (this.phi - this.ph) % 1; er -= Math.round(er); this.ph += er * Math.min(1, dt * 5); }
    const Lc = (0.84 / mult), D = st === 'flee' ? 0.42 : b.duty, C = this.ph / 2, gait = this.gait.to(moving ? 1 : 0, moving ? 14 : 10, dt), localFeet = !!seat || !!this.hop || swim > 0.4;
    const ground = (p: V3): V3 => { const d = norm(p), h = clamp(w.footing(d) + (tilt ? S.deck(d) : 0), alt - 0.1, alt + 0.13); return scale(d, R + h); };
    const stepFoot = (F: Foot, off: number, sx: number, rest: V3, reach: number) => {
      const c = (((C + off) % 1) + 1) % 1;
      if (this.fresh) { F.p = localFeet ? xform(root, rest) : ground(xform(root, rest)); F.f = this.rt!.f; F.sw = false; F.lift = 0; return; }
      if (localFeet) return; if (this.wasLocal) { const g = ground(F.p), y = len(F.p) - len(g); F.sw = false; F.c0 = -1; F.lift = clamp(y, 0, 0.12); F.p = g; F.h = len(g); }
      if (moving) {
        const lag = dot(sub(F.p, this.rt!.p), this.rt!.f);
        if (F.sw && F.c0 < 0) F.sw = false; if (!F.sw && c > D && c < 0.97 || !F.sw && lag < -(D * Lc * 0.5 + 0.05) && c < 0.97) { F.sw = true; F.r0 = into(root, F.p); F.f0 = F.f; F.c0 = c; F.l0 = F.lift; F.u = 0; }
        if (F.sw) { const u = c < F.c0 - 0.02 ? 1 : sat((c - F.c0) / (1 - F.c0)); if (u >= 1 || u < F.u - 0.3) { F.sw = false; F.lift = 0; F.pitch = -0.1; } else { F.u = u; const q = F.r0, k = -0.3 * (1 - F.c0) * Lc, u2 = u * u, u3 = u2 * u; F.p = ground(xform(root, [lerp(q[0], sx, ease(u)), 0, (2 * u3 - 3 * u2 + 1) * q[2] + (u3 - 2 * u2 + u) * k + (3 * u2 - 2 * u3) * (D * Lc * 0.5 + reach) + (u3 - u2) * k])); F.f = slerpDir(F.f0, this.rt!.f, u); F.lift = lerp(F.l0, 0, u) + Math.sin(Math.PI * Math.pow(u, 0.8)) * (0.028 + 0.02 * sat(e.v) + (e.wet > 0.03 ? 0.03 : 0)); F.pitch = lerp(0.75, -0.42, smooth(0.05, 0.8, u)); } }
        else { const m = sat(c / D); F.lift = 0; F.pitch = m < 0.25 ? lerp(-0.3, 0, m * 4) : smooth(0.6, 1, m) * 0.55; }
      } else {
        const T = ground(xform(root, rest)), far = len(sub(T, F.p)), tw = Math.acos(clamp(dot(F.f, tangent(this.rt!.f, norm(F.p))), -1, 1)), other = this.feet.find((x) => x !== F && x.sw);
        if (!F.sw && (F.lift > 0.004 || ((far > 0.03 || tw > 0.45) && !other))) { F.sw = true; F.from = F.p; F.f0 = F.f; F.u = 0; F.l0 = F.lift; F.c0 = -1; F.dur = 0.2 + 0.25 * sat(far - 0.1); }
        if (F.sw) { if (F.c0 >= 0) { F.from = F.p; F.f0 = F.f; F.u = 0; F.l0 = F.lift; F.c0 = -1; F.dur = 0.16; } F.u += dt / F.dur; const u = ease(F.u); F.p = ground(mix3(F.from, T, u)); F.f = slerpDir(F.f0, this.rt!.f, u); F.lift = F.l0 * (1 - u) + Math.sin(Math.PI * sat(F.u)) * 0.02; F.pitch = damp(F.pitch, 0.2 * (1 - u), 20, dt); if (F.u >= 1) { F.sw = false; F.lift = 0; } } else F.pitch = damp(F.pitch, 0, 14, dt);
      }
      const g = len(ground(F.p)); F.h = Math.abs(F.h - g) > 0.4 ? g : damp(F.h, g, 34, dt); F.p = scale(norm(F.p), F.h);
    };
    const kick = (i: number) => Math.sin(time * 9 + i * Math.PI);
    this.feet.forEach((F, i) => { const sx = F.side * b.foot, out = this.who === 'child' ? 0.004 : 0.012, rz = squat > 0.3 ? 0.135 : F.side * 0.012 + (i ? 0 : toe * 0.13); stepFoot(F, i * 0.5, sx * 0.72, [sx * (squat > 0.3 ? 0.9 : 1), 0, rz], 0); void out; if (toe > 0.3 && !i && !F.sw) F.pitch = damp(F.pitch, 0.8, 26, dt);
      if (localFeet) { const T: V3 = seat ? (seat.kind === 'bench' && seat.feet[i][1] > 0.03 ? swung(seat.feet[i], Math.sin(time * 2.5 + i * 2.6)) : seat.feet[i]) : swim > 0.4 ? [sx, 0.02 + 0.03 * kick(i), -0.12 + 0.05 * kick(i)] : [sx, 0.1 * air, (i ? 0.07 : -0.05) * air]; const q = into(root, mad(F.p, this.rt!.u, F.lift)), l: V3 = [damp(q[0], T[0], 14, dt), damp(q[1], T[1], 14, dt), damp(q[2], T[2], 14, dt)]; F.p = xform(root, l); F.lift = 0; F.sw = false; F.f = this.rt!.f; F.pitch = damp(F.pitch, seat ? (seat.kind === 'boat' ? -0.5 : seat.kind === 'whale' ? 0.5 : seat.feet[i][1] > 0.03 ? 0.25 : 0) : 0.7, 10, dt); } });

    // ------------------------------------------------ what she is doing with the rest of herself
    const breath = Math.sin(time * TAU / 3.7 + this.seed), P: { lean: number; twist: number; roll: number; tip: number; crouch: number; hx: number; hz: number; gather: number; sway: number } = { lean: b.lean, twist: 0, roll: 0, tip: 0, crouch: 0, hx: 0, hz: 0, gather: 0, sway: 1 };
    const y0 = b.hip, arm = b.aU + b.aF, shY = y0 + b.shoY * b.T, chest = (x: number, y: number, z: number): V3 => [x, shY + y * arm, z];
    // resting: pole low in her right hand, lantern out ahead; left hand easy
    let hr: V3 = chest(-(b.sho + 0.022), -0.6, 0.06), pd: V3 = [-0.16, 0.86, 0.5], hl: V3 = chest(b.sho + 0.03, -0.86, 0.022), wR = 13, wL = 13, look: V3 | null = null, lookK = 1, grip = 0, stow = 0, mouth = 0, gape = 0, smile = 0, /** how quickly her head follows her eyes */ slow = 7.5; const stepP = this.ph - Math.floor(this.ph), S1 = Math.sin(C * TAU), C1 = Math.cos(C * TAU);
    if (this.who === 'child') { hr = chest(-(b.sho + 0.03), -0.42, 0.06); hl = chest(b.sho + 0.045, -0.84, 0.02); }
    if (this.who === 'old') { pd = [-0.2, 0.9, 0.4]; hr = chest(-(b.sho + 0.03), -0.5, 0.115); }
    const ahead = (d: number, h: number): V3 => mad(mad(rt.p, face, d), e.pos, h);
    if (idle) {
      look = this.att.kind === 'ahead' ? null : this.att.p; const ws = Math.sin(time * 0.62 + this.seed) + 0.4 * Math.sin(time * 0.27 + 1); P.hx = 0.011 * clamp(ws * 1.4, -1, 1); P.roll = -0.035 * clamp(ws * 1.4, -1, 1);
      if (this.held) P.lean = b.lean * 0.6 - 0.1 * sat(dot(norm(sub(this.held, rt.p)), e.pos)); if (this.att.kind === 'moon') { P.lean = b.lean * 0.55 - 0.09 * sat(moonUp); P.hz = 0.01; }
      if (this.who === 'child') { P.tip = this.att.kind === 'moon' ? 0.5 + 0.5 * Math.sin(time * 2.2) : 0; hl = chest(b.sho + 0.05, -0.8, 0.03 + 0.03 * Math.sin(time * 1.9)); }
      if (this.who === 'flora' && this.att.kind !== 'moon') hl = [b.sho + 0.045, y0 - 0.005, 0.02];
      if (hush >= 0) { // the light she brought sinks to her side, and her hands hang: nothing about her does anything but look
        const up = smooth(BOWED, BOWED + 3.4, hush), low = smooth(0.3, 2.2, hush); P.lean = lerp(b.lean + 0.13, b.lean - 0.11, up); P.hx *= 0.4; P.roll *= 0.4; P.hz = 0.008 * up; look = up > 0 ? mix3(this.last3 ?? this.att.p, this.aloft(S, e), up) : this.last3 ?? this.att.p;
        hr = mix3(hr, chest(-(b.sho + 0.026), -0.9, 0.03), low); pd = norm(mix3(pd, [-0.2, 0.16, 0.95], low)); hl = chest(b.sho + 0.02, -0.93, 0.012); wL = 4; wR = 4; slow = 2.6; }
      if (squat > 0.02) { hl = st === 'sit' ? [0.052, 0.098, 0.115] /* on her knee */ : [0.035, 0.16 + b.r * 0.4, 0.13]; hr = [-(b.sho + 0.05), 0.13, 0.08]; pd = [-0.12, 1, 0.12];
        if (w.complete && !S.pat(e.id)) { const q = into(root, S.eye), d = Math.hypot(q[0], q[2]) || 1, x = q[2] / d, z = -q[0] / d, off = hr[0] * x + hr[2] * z, k = (off < 0 ? -1 : 1) * smooth(0.13, 0.07, Math.abs(off)); hr = [hr[0] + 0.05 * k * x, hr[1], hr[2] + 0.05 * k * z]; pd = [pd[0] + 0.95 * k * x, pd[1], pd[2] + 0.95 * k * z]; } } // (in the last picture her light leans out of the way of her face)
    }
    if (st === 'walk' || st === 'flee') {
      const v = sat(e.v / 1.6), fl = st === 'flee'; P.lean = b.lean + (fl ? 0.3 : 0.13) * v; P.twist = (fl ? 0.1 : 0.2) * C1 * v * (b.mult > 1 ? 0.6 : 1); P.roll = 0.035 * S1 * v; P.gather = fl ? 1 : e.wet > 0.03 ? 0.6 : 0; const sw = (this.who === 'youth' ? 0.105 : this.who === 'child' ? 0.075 : 0.085) * v;
      hl = chest(b.sho + 0.026, -0.78, 0.02 - C1 * sw); if (this.who === 'child') hl = [b.sho + 0.06, shY - 0.045 + 0.012 * S1, -0.012 - C1 * 0.05]; if (P.gather > 0.4) hl = [0.05, y0 - 0.012, b.w0[1] + 0.05];
      hr = add(hr, [0, 0.012 + (fl ? 0.03 : 0), 0.024 + 0.018 * C1 * v]); pd = this.who === 'old' ? [-0.2, 0.84, 0.5] : [-0.14, 0.74, 0.66]; if (this.who === 'flora' && !fl) { hr = chest(-(b.sho + 0.05), -0.2 + 0.03 * S1, 0.07 + 0.012 * C1); pd = [-0.36, 0.92, 0.2]; } /* held up and out to the side: the brim of that hat would hide it from the moon */ look = fl ? null : ahead(1.6, b.hip); lookK = 0.5; wR = 18; wL = 22;
    }
    if (st === 'wait') {
      const g = e.goal ? scale(e.goal.at, R + e.alt + 0.4) : ahead(3, 0.3);
      if (hot) {
        const fan = smooth(1.9, 2.5, hc) * (1 - smooth(5.6, 6.2, hc)), sun = smooth(3.4, 3.7, hc) * (1 - smooth(4.9, 5.2, hc)); look = hc < 1.9 ? ahead(0.3, -0.05) : sun > 0.5 ? mad(rt.p, w.sun!.dir, 9) : g; P.lean = b.lean + (hc < 1.25 ? 0.12 : 0) - 0.1 * fan - 0.05 * sun; P.hz = -0.026 * toe; P.crouch = 0.012 * toe;
        if (toe > 0.3 || leap) hl = chest(b.sho + 0.1, -0.3 + leap * 6, -0.03); else if (fan > 0.1) { hl = mix3(hl, [0.055 + 0.034 * Math.sin(time * 15), shY + b.r * 0.55 + 0.008 * Math.cos(time * 15), b.r + 0.052], fan); wL = 30; }
        if (leap) { hr = chest(-(b.sho + 0.07), -0.2, 0.05); pd = [-0.3, 0.9, 0.3]; }
      } else {
        // at the edge: peers at the water, then up at the moon about it; then stretches to see over, and every other time points out where she would be
        const n = (e.t + this.seed * 0.3) / 9.2, c = (n % 1) * 9.2, edge = smooth(0.2, 0.9, c) * (1 - smooth(2.8, 3.3, c)), moon = smooth(3.1, 3.6, c) * (1 - smooth(6.2, 6.7, c)), far = smooth(6.5, 7.1, c) * (1 - smooth(8.7, 9.2, c)), point = Math.floor(n) % 2 === 0 ? far : 0;
        look = moon > 0.5 && moonUp > -0.05 ? S.moon : edge > 0.5 ? ahead(0.55, -0.12) : g; P.lean = b.lean + 0.24 * edge - 0.02 * far - 0.1 * moon * sat(moonUp + 0.2); P.hz = 0.022 * edge - 0.008 * moon; P.tip = (this.who === 'old' ? 0.2 : 1) * (far - 0.8 * point); P.crouch = 0.012 * edge;
        if (edge > 0.4) { hr = chest(-(b.sho + 0.03), -0.42, 0.1); pd = [-0.06, 0.42, 0.9]; } else if (far > 0.4) { hr = chest(-(b.sho + 0.03), -0.16, 0.09); pd = [-0.12, 0.92, 0.36]; }
        if (point > 0.3) { // at arm's length, a little above the thing itself, and she nods it home; the old one has a stick in that hand and points with her light
          const q = into(root, g), side = this.who === 'old' ? -1 : 1, sh: V3 = [side * b.sho, b.shoY * b.T + y0, 0.02], d = norm(sub([q[0], Math.max(q[1], sh[1]) + 0.12, Math.max(q[2], 0.4 * Math.abs(q[0]))], sh)), at = mad(sh, d, arm * (0.97 + 0.02 * Math.sin(time * 5)));
          if (side > 0) { hl = mix3(hl, at, point); wL = 17; } else { hr = mix3(hr, mad(sh, d, arm * 0.8), point); pd = norm(mix3(pd, d, point)); } P.twist = -0.16 * side * point; P.lean += 0.06 * point;
        } else if (moon > 0.4) { if (this.who === 'child') { hl = chest(b.sho + 0.075, 0.12 + 0.12 * Math.sin(time * 7), 0.06); } else if (this.who === 'youth') hl = chest(b.sho + 0.09, -0.36, 0.07); else if (this.who !== 'old') hl = [b.sho + 0.052, y0 - 0.004, 0.012]; } else if (edge > 0.4 && this.who !== 'child') hl = [0.045, y0 - 0.02, 0.085];
      }
    }
    // He came to be scratched, and he is.
    { const him = !on && idle && hush < 0 && !e.goal ? S.pat(e.id) : null, l = him && into(root, him.at), sh = b.shoY * b.T + (squat > 0.3 ? 0.05 : y0), far = l ? Math.hypot(l[0] - b.sho, l[1] - sh, l[2]) : 9; this.pats = far < arm + 0.24; if (him && l) { look = him.eye; lookK = 0.9; if (this.pats) { const need = sat((far - arm * 0.9) / 0.24); P.lean = b.lean + 0.1 + 0.62 * need; P.twist = -0.3 * need; P.hz = 0.02 * need; const r = time * 5.2, on = smooth(-0.5, 0.2, Math.sin(time * 0.55)); hl = [l[0] + 0.016 * Math.sin(r * 0.5) * on, l[1] + 0.012, l[2] + 0.036 * Math.cos(r) * on]; wL = 11; } } }
    // The moon is in the puddle, small and quite near: down go both her hands for it, and come up with some water in them.
    let cupped = 0; const moonlet = !on && st === 'idle' && !e.goal && !this.hop ? S.dip(e.id) : null; if (!moonlet) this.dipT = -1; else { if (this.dipT < 0) this.dipT = time; const q = scoop(time - this.dipT), l = into(root, moonlet), z = Math.min(l[2], 0.21); cupped = Math.max(0.6 * q.down, q.up); stow = 1; { const a = xform(root, [-(b.sho + 0.12), 0, 0.02]); this.stowAt = { p: scale(norm(a), R + w.footing(norm(a)) - 0.03), d: norm(mad(this.rt.u, dirOut(root, [-0.3, 0, -1]), 0.12)) }; }
      const bow = 0.35 + 0.65 * q.down - 0.25 * q.up; P.crouch = b.hip * 0.42 * bow; P.lean = b.lean + 0.95 * bow; P.hz = -0.045 * bow; P.sway = 0; look = q.up > 0.5 ? null : moonlet; lookK = 1; const cup = (s: number): V3 => mix3(mix3([s * 0.05, y0 * 0.75, 0.13], [l[0] + s * 0.034, l[1] + 0.012, z], q.down), [s * 0.045, shY - 0.05 - P.crouch, 0.09], q.up); hl = cup(1); hr = cup(-1); wL = wR = 9; if (q.up > 0.5) look = xform(root, [0, shY - 0.07 - P.crouch, 0.15]); }
    const shake = time - this.no.t; if (shake < 2.3 && idle) { look = this.no.p; lookK = 0.9; P.lean = b.lean * 0.7 - 0.05; P.hz = -0.012; if (this.who !== 'old') hl = chest(0.03, -0.42, 0.1); }
    // Out of the sea: she shakes herself like a dog, and only then holds her lantern up and looks into it. It is out.
    const wet = time - this.soak, shiver = seat || this.hop || st === 'swim' ? 0 : smooth(0.15, 0.4, wet) * (1 - smooth(0.95, 1.45, wet)), peer = !e.flame && (idle || st === 'wait') && squat < 0.3 && !seat && !this.hop ? smooth(1.5, 1.9, wet) * (1 - smooth(3.9, 4.4, wet)) : 0;
    if (shiver > 0.01) { P.crouch = Math.max(P.crouch, 0.022 * shiver); P.lean += 0.12 * shiver; hl = mix3(hl, chest(b.sho + 0.075, -0.5, 0.02), shiver); hr = mix3(hr, chest(-(b.sho + 0.075), -0.45, 0.03), shiver); }
    // an empty lantern is carried low, and out of the way
    if (!e.flame && !seat && !this.hop && (idle || st === 'walk' || st === 'flee' || st === 'wait') && squat < 0.5) { pd = [-0.24, this.who === 'child' ? 0.24 : 0.1, 0.94]; hr = add(hr, [-0.01, -0.012, 0.01]); }
    if (peer > 0.01) { hr = mix3(hr, chest(-(b.sho + 0.035), -0.2, 0.05), peer); pd = norm(mix3(pd, [0.1, 0.62, 0.78], peer)); if (peer > 0.4) { look = this.lantern; lookK = 1; } if (this.who !== 'old') hl = mix3(hl, chest(b.sho * 0.4, -0.35, 0.15), peer); }
    let aim: V3 | null = null, aimKnob: V3 | null = null;
    // hand in hand: whichever hand is on that side; if it is the one with her light, that goes over into the other
    const cl = !on && !this.hop && (st === 'walk' || st === 'idle') && squat < 0.2 ? S.clasp(e.id) : null, held2 = this.s('clasp', cl ? 1 : 0, 5); if (cl) this.hold = cl.s; const swap = this.s('swap', cl && cl.s < 0 ? 1 : 0, 6), over = swap > 0.5; if (over) { const q = hr; hr = [-hl[0], hl[1], hl[2]]; hl = [-q[0], q[1], q[2]]; pd = [-pd[0], pd[1], pd[2]]; } if (cl) { const l = into(root, cl.at), q: V3 = [l[0], l[1], l[2] + 0.012 * Math.sin(time * 2.3)]; if (this.hold > 0) hl = mix3(hl, q, held2); else hr = mix3(hr, q, held2); if (this.hold > 0) wL = 30; else wR = 30; if (st === 'walk') { P.twist *= 0.5; P.roll -= 0.03 * cl.s; } }
    if (st === 'light') { const f = busy ? S.fire(busy) : null; if (f) { aim = f; look = f; this.last3 = f; const up = ease(e.t / 0.36), l = into(root, f), low = smooth(0.42, 0.18, l[1]); P.lean = b.lean + 0.1 + 0.42 * low + 0.05 * up; P.tip = smooth(0.62, 0.95, l[1]) * 0.8; P.crouch = 0.05 * low; const tgt: V3 = [l[0], l[1] + 0.085, l[2]], sh: V3 = [-b.sho, shY - 0.03 * low, 0.05]; const d = norm(sub(tgt, sh)); hr = mix3(hr, mad(sh, d, arm * 0.9 - 0.012 * Math.sin(e.t * 9)), up); pd = norm(mix3(pd, d, up)); wR = 20; hl = chest(b.sho + 0.03, -0.7, 0.05); } }
    if (st === 'crank') { const kn = busy ? S.knob(busy) : null; if (kn) { const l = into(root, kn); look = kn; this.last3 = kn; const g = ease((e.t - 0.12) / 0.22); grip = g > 0.9 ? 1 : 0; hl = mix3(hl, l, g); aimKnob = hl; wL = 24; P.lean = b.lean * 0.6 + 0.2 + 0.9 * (l[2] - 0.25); P.twist = -l[0] * 1.3; P.hx = l[0] * 0.12; P.crouch = 0.022; hr = chest(-(b.sho + 0.04), -0.3, 0.02); pd = [-0.24, 0.96, -0.08]; } }
    if (st === 'swim') { P.lean = -0.1; P.sway = 0; const a = time * 4.2; hr = [-(b.sho + 0.05), shY + 0.035, 0.12]; pd = [-0.34, 0.86, 0.3]; hl = [b.sho + 0.04 + 0.07 * sat(Math.sin(a)), y0 + 0.085 + 0.035 * Math.cos(a), 0.15 + 0.08 * Math.cos(a + 0.6)]; look = ahead(2, 0.5); wL = 26; }
    if (seat?.kind === 'bench') { // hands in her lap, her light standing at the bench's end; the child holds on to the plank, and her feet do not reach
      P.sway = 0; stow = 1; P.lean = this.who === 'old' ? 0.26 : 0.05; if (this.att.until < time) this.attention(S, e, moonUp); look = this.att.kind === 'ahead' ? null : this.att.p; const y = seat.hip;
      if (this.who === 'child') { hl = [b.sho + 0.052, y - 0.014, 0.05]; hr = [-(b.sho + 0.052), y - 0.014, 0.05]; } else { hl = [-0.008, y + 0.022, 0.085]; hr = [0.012, y + 0.03, 0.094]; /* one laid over the other: side by side the two pale cuffs made a second face */ }
    } else if (seat) {
      P.sway = 0; const calm = seat.go < 0.12; if (this.att.until < time) this.attention(S, e, moonUp); look = calm || seat.kind === 'whale' ? (this.att.kind === 'moon' || calm && moonUp > 0.1 ? S.moon : mad(xform(root, [0.2, 0.25, 3]), UP, 0)) : null;
      if (seat.oars) { const o = seat.oars; grip = 1; stow = 1; hl = into(root, o.l); hr = into(root, o.r); P.lean = 0.1 + 0.26 * o.reach * o.k + 0.04; const bow = xform(root, [0.35, 0.3, -2.5]); if (o.k > 0.4) { const q = (time * 0.13) % 1; look = q > 0.72 && q < 0.86 ? bow : null; mouth = sat(o.k * 1.4 - 0.4); } }
      else { hl = [0.115, 0.0 + 0.004 * breath, 0.055]; hr = [-(b.sho + 0.045), y0 * 0 + seat.hip + b.T * 0.55, 0.1]; pd = [-0.14, 0.86, 0.42]; P.lean = 0.12 + 0.14 * seat.go; smile = 1; }
    }
    if (this.hop && !this.hop.easy) { hl = chest(b.sho + 0.12, -0.05 + 0.3 * air, 0.02); hr = chest(-(b.sho + 0.07), -0.2 + 0.22 * air, 0.06); pd = [-0.3, 0.9, 0.3]; P.lean = b.lean + 0.16; P.crouch = 0.03 * (1 - air); look = null; grip = 0; }
    if (this.laughT > 0 && idle) { const q = time - this.laughT, k = smooth(0, 0.6, q) * (1 - smooth(5.4, 6.6, q)); if (k > 0) { const ha = k * Math.pow(0.5 + 0.5 * Math.cos(q * 1.9), 0.6), jig = Math.sin(q * 15); smile = 1; gape = k * (0.35 + 0.65 * ha); P.lean = b.lean - 0.17 * k; P.hz = -0.014 * k; P.roll += 0.022 * ha * jig; P.crouch += 0.011 * ha * (1 + jig); hl = mix3(hl, chest(0.035, -0.4, 0.105), k); } } // in peals: her shoulders go, and she has to hold her side
    if (time - this.waveT < 3.4 && time > this.waveT && idle) { const q = Math.min(1, (time - this.waveT) * 3, (this.waveT + 3.4 - time) * 3); hl = mix3(hl, chest(b.sho + (this.who === 'child' ? 0.118 : 0.095) + 0.03 * Math.sin(time * 9), this.who === 'child' ? 0.34 : 0.62, -0.012), ease(q)); wL = 24; if (this.who === 'child') { hr = mix3(hr, chest(-(b.sho + 0.06), 0.3, 0.02), ease(q)); pd = norm(mix3(pd, [-0.5 + 0.28 * Math.sin(time * 9), 1, 0.05], ease(q))); wR = 20; } /* (and with her lantern: from behind, her own head hides the one hand) */ if (q > 0.3) { look = S.moon; P.tip = Math.max(P.tip, 0.8 * q); } }
    if (this.who === 'old' && !seat && !this.hop && st !== 'swim') {
      // a stick is a third foot: it goes down with the right one
      stepFoot(this.stick, 0.5, b.sho + 0.075, [b.sho + 0.07, 0, 0.085], 0.05); this.stick.pitch = 0; const tp = into(root, mad(this.stick.p, this.rt.u, this.stick.lift)); hl = [clamp(tp[0] * 0.94, 0.05, 0.16), b.hip + 0.02 + 0.3 * this.stick.lift + (st === 'wait' ? 0.004 : 0), clamp(tp[2] * 0.5 + 0.055, -0.03, 0.15)]; this.stickTop = hl; if (st === 'crank' && aimKnob) hl = aimKnob; grip = 1;
    } else this.stick.p = xform(root, [b.sho + 0.07, 0, 0.085]);

    // ------------------------------------------------ settle
    const jolt = shiver * Math.sin(wet * 36), lean = this.s('lean', P.lean, 9), twist = this.s('twist', P.twist, st === 'walk' ? 26 : 9) + 0.24 * jolt, roll = this.s('roll', P.roll, 9), tip = this.s('tip', P.tip, 9), crouch = this.s('crouch', P.crouch, 11), hipX = this.s('hx', P.hx * (1 - down), 5), hipZ = this.s('hz', P.hz, 6), gather = this.s('gather', P.gather, 9), stowK = this.s('stow', stow, stow ? 6 : 8), gripK = this.s('grip', grip, 11);
    const hrS = this.fresh ? (this.hR.set(hr), hr) : this.hR.to(hr, wR, dt, 0.9), hlS = this.fresh ? (this.hL.set(hl), hl) : this.hL.to(hl, wL, dt, 0.85), pdS = norm(this.fresh ? (this.pd.set(pd), pd) : this.pd.to(pd, st === 'light' ? 13 : 9, dt, 0.85));
    // a held thing is held: the hand goes exactly where it goes, and its spring takes over from there when she lets go
    let hrF = seat?.oars && grip ? mix3(hrS, hr, gripK) : hrS, hlF = grip ? mix3(hlS, hl, gripK) : hlS; if (grip && gripK > 0.6) { this.hL.set(hlF); if (seat?.oars) this.hR.set(hrF); } if (!grip) this.ch.grip.set(0);

    // ------------------------------------------------ pelvis: as high as the planted legs allow
    const seatHip = seat ? seat.hip : 0.05, lap = seat?.kind === 'bench' ? 0.035 : seatHip, bounce = -b.bob * Math.cos(TAU * (stepP - D)) * gait * (st === 'flee' ? 0.5 : 1), legL = b.thigh + b.shin, lf = this.feet.map((F) => into(root, mad(F.p, this.rt!.u, F.lift + leap)));
    const top0 = b.hip - crouch + tip * 0.026; let room = top0; if (!localFeet && down < 0.5) lf.forEach((q, i) => { const dx = q[0] - hipX, dz = q[2] - hipZ, l2 = legL * legL * 1.1; room = Math.min(room, q[1] + b.ankle + 0.014 + Math.sqrt(Math.max(0.3 * l2, l2 - dx * dx * 0.3 - dz * dz)) + tip * 0.026 + (this.feet[i].sw ? 0.06 : 0.01)); });
    const hy = lerp(top0 - this.s('room', top0 - room, 11) + bounce + 0.0015 * breath, seatHip + 0.004 * breath, down);
    const pel = mul4(root, trs([hipX, hy, hipZ - 0.02 * swim], [lean * 0.35 * (1 - sit) + 0.45 * swim, -twist * 0.5, roll + 0.05 * swim * Math.sin(time * 4.2)])), tor = mul4(pel, trs([0, 0, 0], [lean * (0.65 + 0.35 * sit) - 0.02 * breath * 0.3, twist * 1.5, -roll * 0.6])), W = b.w1;

    // ------------------------------------------------ head: turns to what she attends to, within a neck's reason
    const neckP = xform(tor, [0, b.T + b.neck, 0]); let yaw = 0, pit = b.nod * 0 - (lean + (st === 'swim' ? 0.45 : 0)) * 0.8; if (look) { const d = dirInto(tor, norm(sub(look, neckP))); const y = Math.atan2(d[0], d[2]), q = -Math.atan2(d[1], Math.hypot(d[0], d[2])); yaw = clamp(y, -1.15, 1.15) * lookK; pit = lerp(pit, clamp(q, -0.95, 0.62), lookK); if (Math.abs(y) > 2.3) { yaw *= 0.45; pit *= 0.5; } }
    const hyaw = this.s('hyaw', yaw + (st === 'walk' ? -twist * 0.8 : 0), st === 'walk' ? 12 : slow), hpit = this.s('hpit', pit, slow), hrol = this.s('hrol', clamp(-yaw * 0.12, -0.12, 0.12) + (squat > 0.5 ? 0.06 : 0), 6);
    const hd = mul4(mul4(tor, trs([0, b.T + b.neck, 0], [0, hyaw - 0.5 * shiver * Math.sin(wet * 36 - 1.1) + (shake < 2.3 ? 0.36 * Math.sin((shake - 0.35) * 9.4) * smooth(0.35, 0.6, shake) * (1 - smooth(1.5, 2.1, shake)) : 0), 0])), trs([0, 0, 0], [hpit, 0, hrol])); this.crown = xform(hd, [0, b.r * 2, 0]);

    // ------------------------------------------------ draw: body
    const n = this.cut, br = 1 + 0.011 * breath; S.body(`${n}_torso`, mul4(tor, trs([0, 0, 0], [0, 0, 0], [br, 1, 1 + 0.018 * breath]))); S.body(`${n}_head`, hd); S.body(`${n}_hair`, hd); if (n === 'youth') S.body('scarf_loop', mul4(tor, trs([0, b.T * 0.93, 0.002], [0.1, 0, 0])));
    if ((this.blink -= dt) < -0.13) this.blink = 1.6 + this.rnd() * 3.8; const lid = this.blink < 0 ? 0.2 : 1, happy = this.s('happy', smile, 5) > 0.5;
    for (const s of [-1, 1]) { const p = facePt(b.r, -0.07, s * 0.4, 1.0); S.body(happy ? 'c_lash' : 'c_eye', mul4(hd, trs(p, [happy ? 0 : 0.06, s * 0.4, 0], happy ? b.r * 0.115 : [b.r * 0.104, b.r * 0.162 * lid, b.r * 0.1]))); }
    const ga = this.s('gape', gape, 9), mo = this.s('mouth', mouth, 5); if (ga > 0.06) S.body('c_laugh', mul4(hd, trs(facePt(b.r, -0.45, 0, 1.0), [0.6, 0, 0], [b.r * (0.14 + 0.15 * Math.sqrt(ga)), b.r * (0.05 + 0.22 * ga), b.r * 0.25])));
    else if (mo > 0.05) { const o = sat(0.5 + 0.5 * Math.sin(time * 5.1) + 0.35 * Math.sin(time * 8.3)) * mo, p = facePt(b.r, -0.52, 0, 1.0); S.body('c_mouth', mul4(hd, trs(p, [0.25, 0, 0], [b.r * (0.075 + 0.03 * o), b.r * (0.03 + 0.1 * o), b.r * 0.07]))); }
    // legs
    const knees: V3[] = [], ankles: V3[] = [], thighs: V3[] = [];
    this.feet.forEach((F, i) => {
      const q = lf[i], fw = dirInto(root, F.f), yw = Math.atan2(fw[0], fw[2]) + (localFeet ? 0 : F.side * 0.16 * (1 - gait)), pt = F.pitch + tip * 0.62, toe = Math.max(0, Math.sin(pt)) * 0.035 + Math.max(0, -Math.sin(pt)) * 0.02; const sole: V3 = [q[0], q[1] + toe, q[2]], fm = mul4(root, trs(sole, [0, yw, 0])), bm = mul4(fm, trs([0, 0, 0], [pt, 0, 0]));
      const hip = xform(pel, [F.side * b.foot * 0.85, -0.012, 0]), ank = xform(bm, [0, b.ankle, -0.004]), fwd: V3 = add(scale(this.rt!.f, 1), scale(cross(this.rt!.u, this.rt!.f), F.side * (seat?.kind === 'whale' ? 1.1 : 0.12))), [kn, an] = joint(hip, ank, b.thigh, b.shin, seat ? mad(fwd, this.rt!.u, 0.9) : squat > 0.1 ? mad(fwd, this.rt!.u, squat) : fwd, 1.2);
      knees.push(kn); ankles.push(an); thighs.push(mix3(hip, kn, 0.6)); S.body(`${n}_thigh`, bone(hip, kn, b.thigh, this.rt!.f)); S.body(`${n}_shin`, bone(kn, an, b.shin, this.rt!.f)); S.body(`${n}_boot`, mul4(basis([1, 0, 0], [0, 1, 0], [0, 0, 1], sub(an, ank)), bm));
    });
    // skirt: hem lags behind the waist, and each front panel is pushed by its own knee
    const hm = this.fresh ? (this.hem.set([0, 0, 0]), [0, 0, 0] as V3) : this.hem.to([clamp(-lv[0] * 0.012 - la[0] * 0.0016, -0.05, 0.05) + 0.004 * Math.sin(time * 1.3 + this.seed), clamp(-lv[1] * 0.05, -0.25, 0.4), clamp(-lv[2] * 0.016 - la[2] * 0.0016 - 0.05 * swim, -0.1, 0.06) + 0.004 * Math.sin(time * 1.7)], 12, dt, 0.42);
    const flare = 1 + clamp(hm[1], -0.1, 0.35) + 0.16 * swim, wm = mul4(pel, trs([0, 0, 0], [lean * 0.15 * (1 - down), twist * 0.4, 0])), sy = (1 - 0.2 * gather) * (1 - 0.05 * tip);
    // how far each hem must be pushed to clear the leg inside it
    const push = (i: number, s: number) => { let o = 0; for (const [q, m] of [[thighs[i], 0.03], [knees[i], 0.03], [mix3(knees[i], ankles[i], 0.5), 0.028], [ankles[i], s > 0 ? 0.03 : 0.045]] as [V3, number][]) { const l = into(wm, q), t = -l[1] / (b.len * sy); if (t < 0.12 || t > 1.12) continue; const e2 = Math.pow(Math.min(1, t), 0.82), kf = (s > 0 ? 0.93 : 0.96) * flare * (1 - 0.24 * gather), r = lerp(b.w0[1], W[1], e2) * kf * Math.sqrt(Math.max(0.3, 1 - ((Math.abs(l[0]) + (s > 0 ? 0.013 : 0)) / (lerp(b.w0[0], W[0], e2) * kf)) ** 2)); o = Math.max(o, (s * l[2] + m - r) / t); } return Math.min(o, 0.13); };
    const pan = (k: string, ox: number, oz: number, rx: number, sx: number, sz: number, y1: number) => { const yy = y1 / Math.sqrt(1 + (oz / b.len) ** 2 * 0.9); S.body(`${n}_${k}`, mul4(mul4(wm, trs([0, 0, 0], [rx, 0, 0])), basis([sx, 0, 0], [-ox / b.len, yy, -oz / b.len], [0, 0, sz], [0, 0, 0]))); };
    const g2 = 1 - 0.24 * gather, side = down * (seat?.kind === 'whale' ? 0.07 : 0.0), rX = -down * (seat?.kind === 'whale' ? 0.95 : seat || this.who === 'child' ? 1.22 : 1.48); /* (on the ground her knees are higher than her lap; a child's legs are too short for that) */
    pan('skB', hm[0], -Math.max(push(0, -1), push(1, -1)) * (1 - down) + hm[2], 0.12 * down, flare * g2 * (1 + 0.15 * down), flare * g2 * (1 + 0.1 * down), sy * lerp(1, clamp(lap / b.len + 0.12, 0.3, 1), down));
    const pL = push(0, 1) * (1 - down), pR = push(1, 1) * (1 - down);
    pan('skL', hm[0] + side + pL * 0.3, pL + hm[2] * 0.7, rX, flare * g2, flare * g2 * lerp(1, 0.8, down), sy * lerp(1, 0.95, down)); pan('skR', hm[0] - side - pR * 0.3, pR + hm[2] * 0.7, rX, flare * g2, flare * g2 * lerp(1, 0.8, down), sy * lerp(1, 0.95, down));
    // arms
    const onStick = this.who === 'old' && seat?.kind === 'bench' && !this.hop, wide = onStick ? 1 : cupped, limb = (s: number, H: V3) => { const sh = xform(tor, [s * b.sho, b.shoY * b.T, 0]), h = xform(root, H), dl = norm(dirInto(root, sub(h, sh))), hint = dirOut(root, mix3([s * 0.55, -dl[2] - 0.3, dl[1] - 0.25], [s * 1.2, -0.45, -0.1], wide)) /* (both hands before her: elbows out, or one looks down two wide sleeves and sees a wheel) */, [el, hd2] = joint(sh, h, b.aU, b.aF, hint); S.body(`${n}_armU`, bone(sh, el, b.aU, this.rt!.f)); const fm = bone(el, hd2, b.aF, this.rt!.f); S.body(`${n}_armF`, fm); const y: V3 = norm([fm[4], fm[5], fm[6]]), child = this.who === 'child', hd = child || onStick ? mad(hd2, y, 0.012 + 0.04 * cupped) : hd2, k = child ? 1.5 : 1 /* (it fills the wide sleeve: small in the middle of it, it was the hub of a wheel) */; /* (of a child's no more than the fingers show) */ S.body(e.id === 'flora' ? 'c_handF' : 'c_hand', basis([fm[0] * k, fm[1] * k, fm[2] * k], scale(y, k), [fm[8] * k, fm[9] * k, fm[10] * k], hd)); return hd; };
    const knob: V3 = [0.008, (seat?.hip ?? 0) + 0.088, 0.128]; if (onStick) { this.stick.p = xform(root, [0.01, 0.02, 0.2]); hlF = [knob[0] + 0.038, knob[1] + 0.004, knob[2] - 0.002]; hrF = [knob[0] - 0.03, knob[1] + 0.018, knob[2] + 0.006]; }
    const handL = limb(1, hlF), handR = limb(-1, hrF), hand = swap < 0.004 ? handR : mix3(handR, handL, ease(swap));
    if (this.who === 'old' && (!seat || seat.kind === 'bench') && !this.hop && swim < 0.3) { const top = xform(root, st === 'crank' ? this.stickTop : onStick ? knob : hlF); S.push('c_stick', bone(mad(this.stick.p, this.rt.u, this.stick.lift), mad(top, this.rt.u, 0.012), 1, this.rt.f)); }

    // ------------------------------------------------ pole and lantern
    let foot = mad(hand, dirOut(root, pdS), -0.085), dir = dirOut(root, pdS); if (seat?.step) this.stowAt = seat.step; if (stowK > 0.001 && this.stowAt) { foot = mix3(foot, this.stowAt.p, ease(stowK)); dir = slerpDir(dir, this.stowAt.d, ease(stowK)); }
    const PL = b.pole + 0.085, top = mad(foot, dir, PL); S.push('c_pole', bone(foot, top, 1, this.rt.f)); this.swing(top, dt, aim && st === 'light' && e.t > 0.3 ? 9 : 2.2); const L = this.bob.d, side3 = norm(cross(L, mad(this.rt.f, dir, 0.4))), lm = basis(side3, scale(L, -1), cross(side3, scale(L, -1)), mad(top, L, 0.004));
    S.push('c_lantern', lm); const f = this.fresh ? (this.lit.set(e.flame ? 1 : 0), this.lit.x) : this.lit.to(e.flame ? 1 : 0, e.flame ? 9 : 13, dt, 0.6), lum = sat(f), fl = 1 + 0.07 * Math.sin(time * 11 + this.seed) + 0.05 * Math.sin(time * 23.7 + this.seed * 2) + 0.05 * noise3(time * 6, this.seed, 0); S.push('c_lglass', lm, mix3(DARK, ONE, lum), lum * 0.92 * fl);
    const c = (this.lantern = mad(top, L, 0.07)); if (lum > 0.02) {
      // beside another fire hers pales, as any candle does: two pools of light on one spot drown whoever stands in them. And from far off it never shrinks to less than a spark: hers is the light that moves.
      const k = f * fl * (1 - 0.6 * S.near(c)), u = S.px(c), r = Math.max(0.52, 19 * u), w1 = Math.max(0.16, 15 * u); S.light(c, 2.3, 1.15 * k); S.glow(c, r, (0.4 + 0.3 * smooth(0.52, 1.2, r)) * k); S.flame(c, scale(L, -1), Math.max(0.032, 3 * u), f * fl, this.seed); S.wash(c, w1, (0.4 + 0.6 * smooth(0.16, 0.4, w1)) * f * fl, 0.6 * smooth(0.16, 0.3, w1)); }

    if (this.dipT >= 0) { const o = scoop(time - this.dipT).out; for (let i = 0; i < 7; i++) { const q = o - 0.12 - i * 0.23 - 0.06 * Math.sin(i * 5); if (q > 0 && q < 0.4) { const p = xform(root, [0.02 * Math.sin(i * 2.4), 0, 0]), m = mix3(handL, handR, 0.5 + 0.4 * Math.sin(i * 1.7)); S.push('mm_drop', frame(mad(mad(m, this.rt.u, -0.012 - 2.6 * q * q), sub(p, this.rt.p), 1), this.rt.u, this.rt.f)); } } }
    // ------------------------------------------------ cloth ends
    const windA = scale(cross(this.rt.u, [0.3, 1, 0.2]), 1.1 + 0.9 * noise3(time * 0.7, 3, this.seed)), wind = mad(windA, this.rt.f, 0.7 * noise3(time * 1.3, 9, this.seed)); const tw = this.rt, keep = (lo: number) => (p: V3) => { const q = into(tor, p), y = q[1], rr = y > -0.02 ? (y > b.T ? b.r * 0.98 : b.w0[1] + 0.022) : lerp(b.w0[1] + 0.016, W[1] + 0.012, sat(-y / b.len)) * (y < -b.len ? 0 : 1), d = Math.hypot(q[0], q[2]); let o = p; if (d < rr) { const k = rr / (d || 1); o = xform(tor, d < 1e-4 ? [0, y, -rr] : [q[0] * k, y, q[2] * k]); } const h = dot(sub(o, tw.p), tw.u); return !localFeet && h < lo ? mad(o, tw.u, lo - h) : o; };
    const draw = (c2: Chain, kinds: string[], nrm: V3) => { for (let i = 0; i < c2.n; i++) S.body(kinds[Math.min(i, kinds.length - 1)] ?? '', bone(c2.p[i], c2.p[i + 1], 1, nrm)); }, bk = scale(this.rt.f, -1);
    if (n === 'youth') { this.chains[0].step(xform(tor, [0.032, b.T * 0.97, -0.05]), tw.u, wind, dt, keep(0.012)); this.chains[1].step(xform(tor, [-0.018, b.T * 0.95, -0.054]), tw.u, wind, dt, keep(0.012)); this.chains[2].step(xform(hd, [0, 1.24 * b.r, -1.12 * b.r]), tw.u, wind, dt, keep(0.012)); draw(this.chains[0], ['scarf_a', 'scarf_b', 'scarf_b', 'scarf_b', 'scarf_b', 'scarf_c'], bk); draw(this.chains[1], ['scarf_a', 'scarf_b', 'scarf_b', 'scarf_c'], bk); draw(this.chains[2], ['pony_a', 'pony_b'], bk); }
    else if (n === 'woman') { this.chains[0].step(xform(hd, [0.02, 0.26 * b.r, -1.16 * b.r]), tw.u, add(wind, scale(cross(tw.u, tw.f), 1)), dt, keep(0.012)); this.chains[1].step(xform(hd, [-0.014, 0.2 * b.r, -1.14 * b.r]), tw.u, add(wind, scale(cross(tw.u, tw.f), -1)), dt, keep(0.012)); draw(this.chains[0], ['tail_a', 'tail_b'], bk); draw(this.chains[1], ['tail_a', 'tail_b'], bk); }
    else if (n === 'forty') { this.chains[0].step(xform(hd, [0.01, 0.5 * b.r, -1.08 * b.r]), tw.u, scale(wind, 0.6), dt, keep(0.012)); draw(this.chains[0], ['pony_a', 'pony_a', 'pony_a', 'pony_b'], bk); }
    else if (this.who === 'flora') { this.chains[0].step(xform(hd, [0.012, 0.42 * b.r, -1.04 * b.r]), tw.u, scale(wind, 0.4), dt, keep(0.012)); draw(this.chains[0], ['braid_a', 'braid_a', 'braid_a', 'braid_a', 'braid_a', 'braid_b'], bk); }
    this.fresh = false; this.wasLocal = localFeet; void k01; void DEG; void UP;
  }
  /** Long enough alone, with nothing asked of her, she sits down and watches the sea. Not at eighty-one: that is too far to get up from. */
  private rest(e: Walker) { return (this.still > 16 || (e.state === 'sit' && !this.perch)) && this.who !== 'old' && (this.cheer < 0 || e.state === 'sit') && !e.vessel; }
  /** Is it the light on the ground in front of her that keeps her? */
  private kept(w: World, e: Walker) { if (!w.sun?.scorch) return false; for (const d of [0.15, 0.3, 0.5, 0.75]) { const p = norm(mad(e.pos, e.dir, d / R)); if (w.water.depthAt(p) > 0.06) return false; if (w.sunlit(p)) return true; } return false; }
  /** The bench she has come to, if there is one: her end of it, and room at the end for her light. */
  private bench(S: Stage, e: Walker): Seat | null {
    let q: { at: V3; rot?: number | V3; s?: number; up?: number } | null = null, near = 0.95; for (const p of S.w.def.props ?? []) if (p.kind === 'bench') { const d = angle(p.at, e.pos) * R; if (d < near) { near = d; q = p; } } if (!q) return null;
    const at = q.at, k = q.s ?? 1, f = Array.isArray(q.rot) ? tangent(sub(q.rot, at), at) : rotate(tangent([0, 1, 0], at), at, -(q.rot ?? 0) * DEG), b = this.b, B = frame(scale(at, R + S.w.terrain.height(at) + (q.up ?? 0) - 0.02), at, f, 1);
    const two = S.w.walkers.length > 1, side = two && S.w.walkers.indexOf(e) ? 1 : -1, x = side * (two ? 0.12 : 0.07) * k /* (hers whoever comes first: the end the world has sent her to) */, hip = 0.182 * k + 0.028, legL = (b.thigh + b.shin) * 0.97, drop = hip - b.ankle - 0.02, reach = legL * legL - drop * drop;
    const foot: V3 = reach > 0.003 ? [0, 0.02, Math.min(0.02 + Math.sqrt(reach), 0.19)] : [0, hip - b.ankle - legL * 0.72, 0.02 + legL * 0.68], p = xform(B, [side * 0.335 * k, 0.0, 0.03]);
    return { m: mul4(B, trs([x, 0, 0.012], [0, 0, 0])), kind: 'bench', hip, feet: [[b.foot, foot[1], foot[2]], [-b.foot, foot[1], foot[2] - 0.012]], go: 0, step: { p, d: norm(sub(xform(B, [side * 0.52 * k, 1, 0.2]), xform(B, [side * 0.335 * k, 0, 0.03]))) } };
  }
  /** What she is looking at while nothing is asked of her: mostly the moon. */
  private attention(S: Stage, e: Walker, moonUp: number): V3 | null {
    const t = S.time, A = this.att; if (this.held) return this.held; if (this.hush && t > this.cheer) { A.kind = 'done'; A.until = t + 1; return (A.p = this.quiet(t) < BOWED ? this.last3 ?? A.p : this.aloft(S, e)); } if (t < this.eyesT) { const q = this.rt!; A.kind = 'done'; A.until = t; return (A.p = this.eyes === 'me' ? S.eye /* (whoever plays is the moon, wherever the moon hangs) */ : this.eyes === 'moon' ? this.aloft(S, e) : mad(mad(q.p, q.f, 4), q.u, 0.22)) /* (out over it: with her eyes on the water itself her face was gone) */; } if (t > this.cheer && (this.laughT > 0 /* (she has laughed at the moon: she stays with her, however long the page lies there) */ || t - this.cheer < 9) && moonUp > -0.1) { A.kind = 'moon'; A.until = t + 1; }
    { const m = S.dip(e.id), him = S.pat(e.id); if (m) { A.kind = 'done'; A.until = t + 0.4; return (A.p = m); } if (him) { A.kind = 'done'; A.until = t + 0.4; return (A.p = him.eye); } }
    if (S.w.walkers.some((x) => x.id !== e.id && x.state === 'light' && (x.doing ?? x.goal?.target) === e.id)) { A.kind = 'friend'; A.until = t + 2.5; } // someone is giving her a light
    if (A.until < t || (A.kind === 'moon' && moonUp < -0.12)) {
      const o = S.w.walkers.find((x) => x.id !== e.id && angle(x.pos, e.pos) * R < 3.2), r = this.rnd() * (o ? 11 : 9); const at = this.rt!.p;
      if (r < 5.2 && moonUp > 0.02) { A.kind = 'moon'; A.until = t + 3.5 + this.rnd() * 5; } else if (r < 6.6) { A.kind = 'ahead'; A.until = t + 1.5 + this.rnd() * 2.5; }
      else if (r < 9 || !o) { const d = rotate(this.rt!.f, e.pos, (this.rnd() - 0.5) * 2.4); A.kind = 'far'; A.p = mad(mad(at, d, 4), e.pos, 0.15 + this.rnd() * 0.5); A.until = t + 1.4 + this.rnd() * 2.6; } else { A.kind = 'friend'; A.until = t + 2 + this.rnd() * 3; }
    }
    if (A.kind === 'friend') { const o = S.w.walkers.find((x) => x.id !== e.id); if (o) A.p = scale(o.pos, R + o.alt + 0.5); } if (A.kind === 'moon') A.p = S.moon;
    return A.kind === 'ahead' ? null : A.p;
  }
  /** Lantern as a damped pendulum on the pole's tip, driven by whatever the tip does. */
  private swing(tip: V3, dt: number, drag: number) {
    const last = this.lastTip; this.lastTip = tip; if (!last || this.fresh || len(sub(tip, last)) > 0.7) { this.bob = { d: scale(norm(tip), -1), w: [0, 0, 0] }; this.tipV = [0, 0, 0]; return; }
    const v = scale(sub(tip, last), 1 / dt), nv = mix3(this.tipV, v, 1 - Math.exp(-40 * dt)), a = scale(sub(nv, this.tipV), 1 / dt); this.tipV = nv; const g = 5.4, l = 0.075, up = norm(tip), n = clamp(Math.ceil(dt * 240), 1, 12), h = dt / n; let { d, w } = this.bob;
    for (let i = 0; i < n; i++) { const f: V3 = [-up[0] * g - clamp(a[0], -26, 26), -up[1] * g - clamp(a[1], -26, 26), -up[2] * g - clamp(a[2], -26, 26)], t = mad(f, d, -dot(f, d)); w = scale(mad(w, t, h / l), Math.exp(-drag * h)); w = mad(w, d, -dot(w, d)); const sp = len(w); if (sp > 14) w = scale(w, 14 / sp); d = norm(mad(d, w, h)); }
    const c = -dot(d, up); if (c < 0.2) { d = norm(mad(d, up, -(0.2 - c))); w = scale(w, 0.7); } this.bob = { d, w };
  }
}
const dirOut = (m: M4, d: V3): V3 => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
/** A foot that does not reach the ground, swinging. */
const swung = (p: V3, k: number): V3 => [p[0], p[1] + 0.016 * k * k + 0.012 * k, p[2] + 0.032 * k];
