// Runs inside the real game while it is being filmed: plays a chapter by its own solution, one frame at a time, and stands in for the director behind the camera.
import { DEG, angle, clamp, go, lerp, ll, norm, rotate, slerp, smooth, tangent, toLL, type V3 } from '../../src/core/math.ts';
import { check } from '../../src/sim/bot.ts';
import type { BotStep } from '../../src/sim/types.ts';

/** Where the camera is at a moment: what it looks after (an entity, a walker or a place), and how. */
export interface Key { t: number; on?: string | [number, number]; yaw?: number; tilt?: number; zoom?: number; seat?: [number, number]; rise?: number }
const P = () => (window as any).perigee;

/** The chapter's solution as something that can be advanced a frame at a time. */
class Script {
  i = 0; t = 0; private begun = false;
  constructor(readonly steps: BotStep[]) {}
  get done() { return this.i >= this.steps.length; }
  step(w: any, dt: number) {
    for (let g = 0; g < 4 && !this.done; g++) {
      const s = this.steps[this.i] as any; if (!this.begun) { this.begun = true; this.t = 0; if ('moon' in s) w.steer(s.moon); else if ('near' in s) w.setNear(s.near); else if ('call' in s) w.call(s.call, s.who); }
      const who = w.walkers.find((x: any) => x.id === (s.who ?? w.walkers[w.active].id)); let end = false;
      if ('moon' in s) { if (this.t < 100 && angle(w.moon.dir, s.moon) < 0.5 * DEG) this.t = 100; end = this.t >= 100 + (s.settle ?? 1.5) || (this.t > 20 && this.t < 100); }
      else if ('near' in s) end = this.t >= (s.settle ?? 2); else if ('call' in s) end = !s.wait || (this.t > 0.1 && !who.goal && who.state !== 'light') || this.t > s.wait; else if ('until' in s) end = check(w, s.until) || this.t > s.max; else end = this.t >= s.wait;
      if (!end) { this.t += dt; return; } this.i++; this.begun = false;
    }
  }
}
const F = {
  script: null as Script | null, keys: null as Key[] | null, t: 0, ll, go, toLL, DEG,
  /** Take the chapter over: from now on every step of the world also moves the solution on. */
  take() { const p = P(); p.say = async () => {}; /* (spoken lines run by the clock on the wall, and the film has its own) */ F.script = new Script(p.world.def.solution); const step = p.hands.step.bind(p.hands); p.hands.step = (w: any) => { F.script!.step(w, 1 / 60); return step(w); }; const upd = p.dir.update.bind(p.dir); p.dir.update = (w: any, dt: number, d: boolean) => { if (F.keys) F.look(dt); else upd(w, dt, d); }; },
  /** The camera: between two keys everything glides, and what is looked after may itself be moving. */
  look(dt: number) {
    const p = P(), c = p.cam, K = F.keys!; F.t += dt; let i = K.findIndex((k) => k.t > F.t); if (i < 0) i = K.length; const a = K[Math.max(0, i - 1)], b = K[Math.min(K.length - 1, i)], q = b.t > a.t ? smooth(0, 1, clamp((F.t - a.t) / (b.t - a.t), 0, 1)) : 0;
    const at = (k: Key): V3 => norm(Array.isArray(k.on) ? ll(k.on[0], k.on[1]) : (p.world.entityAt(k.on ?? 'ebba') as V3)), n = (f: (k: Key) => number) => lerp(f(a), f(b), q);
    c.focus = norm(slerp(at(a), at(b), q)); c.up = tangent(rotate(tangent([0, 1, 0], c.focus), c.focus, n((k) => k.yaw ?? 0) * DEG), c.focus); c.tilt = n((k) => k.tilt ?? 50) * DEG; c.zoom = n((k) => k.zoom ?? 0.6); c.seat = [n((k) => k.seat?.[0] ?? 0), n((k) => k.seat?.[1] ?? -0.2)]; c.rise = n((k) => k.rise ?? 0); p.dir.drop = 0;
  },
  /** Run on without drawing until the script reaches a step, and `extra` seconds more. */
  async until(stop: (s: Script, w: any) => boolean, max = 400) { const p = P(), r = p.r, d = r.render; let n = 0, over = false; r.render = (w: any, cam: any, o: any) => { r.lights.length = 0; r.batches.begin(); r.actors.collect(w, cam, o); r.fx.collect(w, cam, o); r.planet.upload(w, o.dt); }; try { while (n / 30 < max && !(over = stop(F.script!, p.world))) { p.tick(1 / 30); if (++n % 20 === 0) await new Promise((f) => setTimeout(f, 0)); } } finally { r.render = d; } return over; },
  /** One frame of film, as base64 JPEG, and where the moon stands in it. */
  shoot(dt: number, q = 0.96, speed = 1) { const p = P(), c = document.getElementById('sea') as HTMLCanvasElement, r = p.r, d = r.render; if (speed > 1) { r.render = (w: any, cam: any, o: any) => { r.lights.length = 0; r.batches.begin(); r.actors.collect(w, cam, o); r.fx.collect(w, cam, o); }; for (let i = 1; i < speed; i++) p.tick(dt); r.render = d; } p.tick(dt * Math.min(1, speed)); const s = c.toDataURL('image/jpeg', q); const v = p.r.disc(p.world, p.cam); return { s: s.slice(s.indexOf(',') + 1), moon: [v.x, v.y, v.r ?? 0], i: F.script!.i, wt: p.world.t }; },
};
(window as any).F = F;
