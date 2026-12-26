// Chapter thirteen's last act. Ebba speaks; the player lets go; the sea goes down and everything it covered comes back up, lit; and somebody comes home by the
// low road. Told in seconds of play, so that it can be paused anywhere.
import { CELLS, R, cellAt, cellDir } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, damp, dot, lerp, ll, norm, rotate, sat, scale, slerp, smooth, tangent } from '../core/math.ts';
import { findPath } from '../sim/path.ts';
import type { Walker, World } from '../sim/world.ts';
import { moonAt } from './director.ts';
import type { Game } from './game.ts';
class Left extends Error {}
/** The moon's screen place, −1..1, while the camera is close to them; and beside the whole planet. She keeps to the left of the picture and they to the right of it, by the light, from
 *  the first word to the last credit: so there is always clear sky between them, and somewhere for the words. */
const SKY = { close: [-0.34, 0.54], tall: [-0.34, 0.66], wide: [-0.68, 0.56], wideTall: [-0.42, 0.74] } as const;
/** How much water there is with the sea up and down: counted, and as the lie of the land would have it. */
const SEAS = new WeakMap<World, [number, number, number, number]>();
const COMES = 42; // s after she has gone: the camera comes down to the low road
/** Where on it Flora is when she is named; and the lamps of that night, without the one that would stand before her face just then. */
const SEEN = ll(28.6, 20.5), lampsOf = (w: World): V3[] => (w.def.lamps2 ?? []).filter((p) => angle(p, SEEN) > 0.09);

export class Finale {
  /** 0 before the last act, → 1 as the moon recedes. The score listens to this. */ progress = 0;
  running = false; lockHud = true; /** the player may not steer or call just now */ locked = false; phase: 'wait' | 'speech' | 'letgo' | 'gone' = 'wait';
  private t = 0; private quiet = 0; private lit = 0; private lamps: V3[] = []; private sleepers: { t: number; f: () => void }[] = []; private home: V3 = [0, 1, 0]; private spoke = false; private asked = false; private flora: Walker | null = null; private near = 1; private far = 0; private farTo = 0; private size: number; private calm = 0; /** for the last words the picture draws back, until the sea is in it: 0..1 */ private back = 0; private afar = false; private last: Promise<void> | null = null; private speaking = false;
  constructor(private g: Game) { this.size = g.r.moonSize; }
  private sleep(secs: number) { return new Promise<void>((f) => this.sleepers.push({ t: secs, f })); }
  /** Say something, then make sure we are still the finale anybody is watching. */
  private async say(lines: string[], o: { speaker?: 'moon' | 'ebba' } = {}) { this.here(); await this.g.say(lines, { slow: true, ...o }); this.here(); }
  private here() { if (this.g.finale !== this) throw new Left(); }
  private run(p: Promise<void>) { p.catch((e) => { if (!(e instanceof Left)) throw e; }); }
  start() { if (this.running) return; this.running = true; this.g.dir.yaw = 0; /* (from the south, whichever way play has left the world turned: from there the low road lies in plain view, and nobody comes home behind the tower) */ this.run(this.speak()); }

  private async speak() {
    const g = this.g, w = g.world, e = w.walkers[0]; g.input.release(); this.phase = 'speech'; this.t = 0; this.locked = true; this.home = e.pos; w.steer(w.moon.dir); g.audio.scene('ending', w.def); this.closeUp(e.pos, 2.3, 0.8); await this.sleep(5.5);
    await this.say(['She looked straight up and said something.', 'I can’t hear. But I’ve had seventy years to learn the shape of her mouth.']); await this.sleep(1);
    await this.say(['I know it was you.', 'I’ve known since I was seventeen.', 'You’ve been very kind. You’ve been much too close.', 'Go on, now. Go on, go on.'], { speaker: 'ebba' }); await this.sleep(1.6);
    // Hand over the one thing the whole game kept from the player: distance without end.
    this.phase = 'letgo'; this.t = 0; this.quiet = 0; this.asked = false; this.locked = false; this.lockHud = false; w.moon.range = [0, 1];
    this.lamps = lampsOf(w).sort((a, b) => angle(a, e.pos) - angle(b, e.pos));
  }
  /** Zooming out counts as letting go, too. */
  zoomed(f: number) { if (this.phase === 'letgo' && f < 1) this.g.near(this.g.world.moon.nearTarget + Math.log(f) * 0.7); }
  /** The credits count how far she has got (0..1): she gets there. */
  distance(u: number) { this.farTo = Math.max(this.farTo, sat(u)); }

  update(dt: number) {
    const g = this.g, w = g.world, tall = g.cam.aspect < 1.05; for (const s of this.sleepers.slice()) if ((s.t -= dt) <= 0) { this.sleepers.splice(this.sleepers.indexOf(s), 1); s.f(); }
    if (this.phase === 'speech') { this.t += dt; if (!this.round(tall)) this.drift(dt, tall ? SKY.tall : SKY.close, 3); }
    if (this.phase === 'letgo') this.letting(dt);
    else if (this.phase === 'gone') {
      this.t += dt; this.far = damp(this.far, this.farTo, 1.2, dt); w.recede = smooth(0, 44, this.t) + 0.16 * this.far; this.progress = 0.5 + 0.5 * smooth(0, 38, this.t); w.lower(lerp(0.45, 1, smooth(0, 24, this.t)), dt); g.r.moonSize = this.size * lerp(1, 0.52, smooth(0, 44, this.t)) * lerp(1, 0.5, this.far);
      this.shot(dt, tall); const near = smooth(COMES - 1, COMES + 5, this.t), a = tall ? SKY.wideTall : SKY.wide, b = tall ? SKY.tall : SKY.close; this.drift(dt, [lerp(a[0], b[0], near), lerp(a[1], b[1], near)], 4, -2);
    }
    if (this.phase === 'letgo' || this.phase === 'gone') { const n = Math.floor(this.lamps.length * smooth(0.1, 0.86, this.progress)); while (this.lit < n) w.kindle(this.lamps[this.lit++]); }
    if (this.running) this.gaze(dt);
  }
  /** Nobody looks about her tonight: whoever stands still has her face to the moon, where the picture has it (up there, and beyond), and keeps it there. Flora has a look at Ebba first. */
  private gaze(dt: number) {
    const g = this.g, w = g.world, c = g.cam, M = c.see(scale(w.moon.dir, w.moonR)); for (const x of w.walkers) {
      if (x.goal || x.state === 'hop' || (x.id === 'flora' && x.t < 3.5)) continue; const h = scale(x.pos, R + x.alt + 0.5), H = c.see(h), X = (M[0] - H[0]) * c.aspect, Y = M[1] - H[1], l = Math.hypot(X, Y) || 1, d = norm(add(scale(c.dir, this.phase === 'speech' ? 0.25 /* (while she speaks we see her face, lifted to the moon) */ : -1), add(scale(c.right, (0.8 * X) / l), scale(c.top, (0.8 * Y) / l)))), at = add(h, scale(d, 4));
      g.r.actors.gaze(x.id, at);
      const to = tangent(d, x.pos), k = angle(x.dir, to); if (k > 1e-3) x.dir = tangent(rotate(x.dir, x.pos, Math.sign(dot(cross(x.dir, to), x.pos)) * Math.min(k, 2.2 * dt * Math.min(1, k * 2 + 0.1))), x.pos);
    }
  }
  /** The words say to let go, and most people take hold of her to do it: carried off the world by the hand, whichever way, or flung, she goes. The scale goes with her, and shows where to. */
  taken = 0; private owed = 0; private fling = 0; private had = false;
  private carried(dt: number) {
    const g = this.g, w = g.world, H = g.hands, room = 0.28 * Math.min(g.canvas.clientWidth, g.canvas.clientHeight), [px, strain, flew] = H.parted(), near = w.moon.nearTarget; this.taken = Math.max(0, this.taken - dt);
    if (H.steering) { const on = this.had ? 1 : 0; /* (what the hand did before now, in a whole game, does not count) */ if (!on) this.owed = 0; this.had = true; this.taken = 4; this.fling = damp(this.fling, (on * flew) / room / Math.max(dt, 1e-3), 12, dt); this.owed += (on * px) / room + 0.4 * strain * dt; }
    else if (this.had) { this.had = false; if (this.fling > 1.5 || near - this.owed < 0.6) this.owed = 1; this.fling = 0; } // (flung, or carried a good part of the way, which on a narrow window is as far as a hand gets sideways: the rest of it she goes by herself)
    this.owed = clamp(this.owed, near - 1, near); const a = clamp(this.owed, -dt, 0.6 * dt); if (Math.abs(a) > 1e-5) { this.owed -= a; g.near(near - a); }
  }
  /** The player has the scale: she can go, and nothing else happens until she does. */
  private letting(dt: number) {
    this.carried(dt); const g = this.g, w = g.world, near = w.moon.near, idle = Math.abs(w.moon.nearTarget - this.near) < 0.004; this.near = w.moon.nearTarget; this.t += dt; this.quiet = idle && !this.speaking ? this.quiet + dt : 0; const tall = g.cam.aspect < 1.05;
    this.progress = Math.max(this.progress, sat((1 - near) * 0.5)); w.lower(this.progress * 0.9, dt);
    g.dir.override = { focus: this.home, half: Math.max(7.5, 7.5 / g.cam.aspect), tilt: 44 * DEG, rate: 0.6, seat: [tall ? 0.1 : 0.2, -0.16], rise: w.walkers[0].alt + 0.3, things: [{ p: scale(this.home, R + w.walkers[0].alt + 0.4), r: 0.9 }, moonAt(w)] }; if (g.hands.steering) this.free = 0; else this.drift(dt, tall ? SKY.tall : [-0.42, 0.5], this.owed > 0 ? 4 : 0.35, this.owed > 0 ? -5 : 0);
    // The whole sentence at once, with the picture of the scale beside it: the two words alone were taken for a button. (The interface takes a prompt down after a while: say it again.)
    if (!this.asked || (w.moon.nearTarget > 0.04 /* (not when she is on her way already) */ && !this.speaking && this.quiet > 8)) { this.asked = true; this.quiet = 0; g.ui.hint('Let go. Send the moon as far away as it will go.'); }
    if (near < 0.8 && !this.spoke) { this.spoke = true; this.speaking = true; g.ui.hint(null); void g.say(['I can go further. I’ve known how for just as long.'], { slow: true }).then(() => { this.speaking = false; this.quiet = 5; }); }
    if (near < 0.05 && w.moon.nearTarget < 0.04) { this.phase = 'gone'; this.t = 0; this.locked = true; this.lockHud = true; g.input.release(); g.ui.hint(null); this.run(this.leave()); }
  }
  /** Low, from behind her, with the sky she is looking at. */
  private closeUp(at: V3, half: number, rate: number, x = 0.22) { const g = this.g, w = g.world; g.dir.override = { focus: at, half: g.cam.aspect < 1.05 ? half * 1.7 : half, tilt: 72 * DEG, rate, seat: g.cam.aspect < 1.05 ? [0.16, -0.1] : [x, -0.4], rise: w.walkers[0].alt + 0.3 }; }
  /** One slow turn of the whole world, home again at the end; then down to the low road, along with whoever is on it, and up the hill; and a little way off again, to see the sea get up. */
  private shot(dt: number, tall: boolean) {
    const g = this.g, w = g.world, f = this.flora, e = w.walkers[0], T = this.t; if (T < COMES || !f) { const turn = smooth(0, COMES + 1, T) * Math.PI * 2; g.dir.override = { focus: rotate(this.home, norm([0.16, 1, 0.1]), turn), half: g.cam.field(0) * 1.04, tilt: 32 * DEG, rate: 0.75, seat: [tall ? 0 : 0.16, (R * Math.sin(32 * DEG)) / (g.cam.field(0) * 1.04)], rise: 0 }; return; }
    const d = angle(f.pos, e.pos) * R, k = smooth(3.4, 0.7, d); this.calm = damp(this.calm, k, 1.6, dt); this.back = damp(this.back, this.afar && g.mode !== 'ending' ? 1 : 0, 0.9, dt); const both = norm(add(f.pos, e.pos)), at = norm(slerp(f.pos, both, this.calm)), ending = g.mode === 'ending', half = lerp(lerp(3.7, 2.2, this.calm), 5, this.back);
    this.closeUp(at, half, T < COMES + 6 ? 1.05 : 0.9); const O = g.dir.override!; O.tilt = lerp(lerp(56, 72, this.calm), 60, this.back) * DEG; O.rise = lerp(f.alt, e.alt, this.calm) + 0.3; O.things = [{ p: scale(f.pos, R + f.alt + 0.35), r: 0.5 }, ...(this.calm > 0.3 ? [{ p: scale(e.pos, R + e.alt + 0.35), r: 0.5 }] : [])];
    if (!tall) O.seat = [ending ? 0.5 : lerp(0.12, 0.24, this.calm), lerp(lerp(-0.12, -0.4, this.calm), 0.12, this.back)]; else if (ending) O.seat = [0.12, 0.16];
  }
  /** Wherever the last chapter left her, she comes into the first picture of the end from the left, over our shoulder: never through behind the lighthouse. */
  private came = false;
  private round(tall: boolean) {
    if (this.came) return false; const g = this.g, w = g.world, c = g.cam, m = c.see(scale(w.moon.dir, w.moonR)), x = tall ? SKY.tall[0] : SKY.close[0], side = norm(add(norm(c.eye), add(scale(c.right, -1.3), scale(c.top, 0.5)))), a = angle(w.moon.dir, side);
    if (a < 0.3 || this.t > 6 || (m[2] > 0 && m[0] < x + 0.1 && Math.abs(m[1]) < 1.4)) return !(this.came = true); w.steer(a > 2.9 ? norm(add(side, scale(c.top, 0.3))) : side); return true;
  }
  /** Ease the moon round to where she would stand at a given spot of the frame, beyond the planet. Once she has been let go of she goes there straight across the picture: the further off, the higher she stands in it, and by the
   *  shortest way over her sky a low window would have her out at the top for three seconds, just when all eyes are on her. */
  private drift(dt: number, [x, y]: readonly [number, number] | readonly number[], speed: number, /** s: on her way already */ since = 0) {
    const g = this.g, w = g.world, c = g.cam; if (this.phase !== 'speech') { if (this.phase === 'letgo' || this.t < 8) this.whole(dt); const m = c.see(scale(w.moon.dir, w.moonR)), k = 0.35 / Math.hypot((x - m[0]) * c.aspect, y - m[1]); if (m[2] > 0 && k < 1) { x = clamp(m[0] + (x - m[0]) * k, -0.85, 0.85); y = clamp(m[1] + (y - m[1]) * k, -0.8, 0.8); } }
    const to = this.sky(x, y, true), a = angle(w.moon.dir, to); if (a > 1e-3) w.steer(slerp(w.moon.dir, to, Math.min(1, (speed * dt * smooth(since, since + 5, this.t)) / a)));
  }
  /** Where she would stand to be drawn there, on the far half of her way or on the near one. (Near as she is, she may not reach so high: as high as she can, then.) */
  private sky(x: number, y: number, far: boolean): V3 { const c = this.g.cam, d = c.ray(x, y), e = c.eye, r = this.g.world.moonR, b = dot(e, d), q = Math.sqrt(Math.max(0, b * b - dot(e, e) + r * r)); return norm(add(e, scale(d, far ? q - b : -b - q))); }
  /** A hand may have let go of her at the very edge of the window, and the picture sets out too, faster than she can: she is kept in it, and within a second and a half all of her is (sooner, and she would be seen to turn back). It is her that everybody is looking at. */
  private free = 0;
  private whole(dt: number) {
    this.free += dt; const g = this.g, w = g.world, c = g.cam, p = scale(w.moon.dir, w.moonR), m = c.see(p), r = 1.04 * smooth(0, 1.6, this.free) * g.r.disc(w, c).r, X = clamp(m[0], r / c.aspect - 1, 1 - r / c.aspect), Y = clamp(m[1], r - 1, 1 - r), k = 1 - Math.exp(-12 * dt); if (m[2] < 1 || Math.max(Math.abs(m[0]), Math.abs(m[1])) > 2 || (X === m[0] && Y === m[1])) return;
    const d = c.ray(m[0], m[1]); g.hands.put(this.sky(m[0] + (X - m[0]) * k, m[1] + (Y - m[1]) * k, dot(add(p, scale(c.eye, -1)), d) > -dot(c.eye, d)));
  }
  private async leave() {
    const g = this.g, w = g.world, e = w.walkers[0], till = async (t: number) => { while (this.t < t) await this.sleep(0.25); };
    await this.sleep(4); await this.say(['Three point eight centimetres a year. It’s about as fast as fingernails grow.']);
    await this.sleep(5); await this.say(['There were roads under there. All that time.']);
    await this.sleep(6); await this.say(['There are more lamps than I can count now.', 'None of them are for me. It’s lovely.']);
    await till(COMES - 3); if (w.def.flora) {
      // She set out long ago; we find her on the last stretch of the road, a good half minute from the top at her pace, less the time the camera takes to get to her.
      const to = beside(w, e), way = findPath(cellAt(w.def.flora.from), cellAt(to), w['enter'](e, false)).cells; let k = way.length - 1, far = 0; while (k > 0 && far < 6.6) { far += angle(cellDir(way[k]), cellDir(way[k - 1])) * R; k--; }
      w.join({ id: 'flora', at: k > 0 ? cellDir(way[k]) : w.def.flora.from, age: 'woman', speed: 0.62, flame: true }); this.flora = w.walkers.find((x) => x.id === 'flora') ?? null; await till(COMES + 0.5); w.call(to, 'flora'); g.r.fx.beckon = 'flora'; await this.sleep(2.6); await this.say(['That’s Flora, coming by the low road.']);
      for (let i = 0; i < 80 && this.flora?.goal; i++) await this.sleep(0.25);
    } else await till(COMES + 8);
    await this.sleep(3); this.afar = true; await this.say(['I’m a long way off now.']); await this.sleep(1.2); await this.say(['Twice a day, the sea still gets up to look.']); await this.sleep(4.5); this.here(); await g.ended();
  }
  /** Wandering about afterwards somebody may call her back, by the scale. She comes, all the way, and the sea with her: over the low road again, as high as it ever was; and it goes when she is sent off once more.
   *  The water is counted, for what has run dry takes some from the rest when it fills. */
  static again(w: World, dt: number) {
    const k = smooth(0, 0.92, w.moon.near), W = w.water, bed = W.bed, d = W.d, S = SEAS.get(w) ?? [0, 0, 1, 1], was = w['lowered'], low = was + clamp(1 - k - was, -0.22 * dt, 0.22 * dt); w.recede = 0.55 * low; /* (one place on the scale is one distance, however often she comes and goes) */ if (low === was) return; w['lowered'] = low;
    let v = 0, e = 0, n = 0; for (let c = 0; c < CELLS; c++) { v += d[c]; e += Math.max(0, w.sea - low - bed[c]); if (d[c] > 0.004) n++; }
    const to = lerp(S[1], S[0], (e - S[3]) / (S[2] - S[3])), a = clamp((to - v) / Math.max(1, n), -0.3 * dt, 0.3 * dt); for (let c = 0; c < CELLS; c++) if (d[c] > 0.004) d[c] = Math.max(0, d[c] + a);
  }
  private static line: { eye: V3; ray: V3; set: V3 } | null = null; private static r = 0; private static of: World | null = null;
  /** On her way out or in by the scale she stays where she stands in the picture. Over the same spot of the ground she would come down behind the hill as she came near, and somebody who has called her closer wants to see her closer. */
  static hold(g: Game) {
    const w = g.world, m = w.moon, r = w.moonR, was = Finale.r, eye = g.cam.eye, L = Finale.line; Finale.r = r; if (Finale.of !== w || g.hands.steering || (L && angle(L.set, m.target) > 1e-3) || angle(m.dir, m.target) > 0.02) { Finale.of = w; Finale.line = null; return; } if (r === was) return;
    if (!L || Math.hypot(L.eye[0] - eye[0], L.eye[1] - eye[1], L.eye[2] - eye[2]) > 1e-3) { const to = add(scale(m.dir, was), scale(eye, -1)), ray = norm(to); Finale.line = null; if (dot(to, ray) < -dot(eye, ray) - 1) return; /* (she hangs on this side of the world, before the land: she goes and comes over the same ground, and is not lost by it) */ Finale.line = { eye: [...eye], ray, set: m.target }; }
    const l = Finale.line!, b = dot(eye, l.ray), q = Math.sqrt(Math.max(0, b * b - dot(eye, eye) + r * r)), d = norm(add(eye, scale(l.ray, q - b))); g.hands.put(d); m.target = l.set = d;
  }
  /** The world as the finale leaves it, for the title screen and for wandering about in afterwards. */
  static after(w: World) {
    w.moon.range = [0, 1]; w.moon.near = w.moon.nearTarget = 0; w.recede = 0.55; w.beats.length = 0; const full = (l: number) => [w.water.d, w.water.bed].map((q, i) => { let v = 0; for (let c = 0; c < CELLS; c++) v += i ? Math.max(0, w.sea - l - q[c]) : q[c]; return v; }), [v0, e0] = full(0); w.lower(1, 1e9); { const [v1, e1] = full(1); SEAS.set(w, [v0, v1, e0, e1]); } for (const l of w.lamps) l.lit = true; for (const p of lampsOf(w)) w.kindle(p);
    const e = w.walkers[0]; if (w.def.flora) e.pos = norm(slerp(w.def.flora.to, w.lamps[w.def.lamps.length - 1].at, 0.5)); for (let i = 0; i < 60; i++) w.step(); if (w.def.flora) w.join({ id: 'flora', at: beside(w, e), age: 'woman', flame: true }); for (let i = 0; i < 30; i++) w.step(); for (const x of w.walkers) x.dir = tangent(w.moon.dir, x.pos); w.events.length = 0; w['told'] = false; // (from here on it is a world to be wandered in, and no last picture)
  }
}
/** A place at somebody's elbow, on the left as the last picture sees her (from the south; the light stands to the right): level with her, dry, and with nothing standing on it. */
function beside(w: World, e: Walker): V3 {
  const left = tangent(cross(e.pos, tangent([0, 1, 0], e.pos)), e.pos), c0 = cellAt(e.pos), f0 = w.footing(e.pos); let best = e.pos, low = 1e9;
  for (let i = 0; i < 24; i++) for (const r of [0.4, 0.48, 0.56, 0.66]) { const a = (i * Math.PI) / 12, p = norm(add(e.pos, scale(rotate(left, e.pos, a), r / R))), c = cellAt(p); if (w.block[c] || w.wetAt(c) > 0.02 || w.lamps.some((l) => angle(l.at, p) * R < 0.5)) continue; const s = Math.abs(w.footing(p) - f0) * 6 + (1 - Math.cos(a)) * 1.3 + Math.abs(r - 0.5) + (findPath(c0, c, w['enter'](e, false), 600).reached ? 0 : 3); if (s < low) { low = s; best = p; } }
  return best;
}
