// Chapter thirteen's last act. Ebba speaks; the player lets go; the sea goes down and everything it covered comes back up, lit.
import { DEG, V3, angle, dot, lerp, norm, rotate, sat, slerp, smooth } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { Game } from './game.ts';
class Left extends Error {}
export class Finale {
  /** 0 before the last act, → 1 as the moon recedes. The score listens to this. */ progress = 0;
  running = false; lockHud = true; /** the player may not steer or call just now */ locked = false; phase: 'wait' | 'speech' | 'letgo' | 'gone' = 'wait';
  private t = 0; private nag = 0; private lit = 0; private order: number[] = []; private sleepers: { t: number; f: () => void }[] = []; private home: V3 = [0, 1, 0]; private turn = 0; private close = 0; private spoke = false;
  constructor(private g: Game) {}
  private sleep(secs: number) { return new Promise<void>((f) => this.sleepers.push({ t: secs, f })); }
  /** Say something, then make sure we are still the finale anybody is watching. */
  private async say(lines: string[], o: { speaker?: 'moon' | 'ebba' } = {}) { this.here(); await this.g.say(lines, { slow: true, ...o }); this.here(); }
  private here() { if (this.g.finale !== this) throw new Left(); }
  start() { if (this.running) return; this.running = true; this.speak().catch((e) => { if (!(e instanceof Left)) throw e; }); }
  private async speak() {
    const g = this.g, w = g.world, e = w.walkers[0]; g.input.release(); this.phase = 'speech'; this.locked = true; this.home = e.pos; w.steer(w.moon.dir); g.audio.scene('ending', w.def);
    g.dir.override = { focus: e.pos, zoom: 0.9, tilt: 73 * DEG, rate: 0.7, drop: 0.46 }; await this.sleep(5.5);
    await this.say(['She looked straight up and said something.', 'I can’t hear. But I’ve had seventy years to learn the shape of her mouth.']); await this.sleep(1);
    await this.say(['I know it was you.', 'I’ve known since I was seventeen.', 'You’ve been very kind. You’ve been much too close.', 'Go on, now. Go on, go on.'], { speaker: 'ebba' }); await this.sleep(1.6);
    // Hand over the one thing the whole game kept from the player: distance without end.
    this.phase = 'letgo'; this.locked = false; this.lockHud = false; w.moon.range = [0, 1]; g.ui.hint('Let go'); g.dir.override = { focus: this.home, zoom: 0.2, tilt: 42 * DEG, rate: 0.5 };
    this.order = (w.def.lamps2 ?? []).map((_, i) => i).sort((a, b) => angle(w.def.lamps2![a], e.pos) - angle(w.def.lamps2![b], e.pos));
  }
  /** Zooming out counts as letting go, too. */
  zoomed(f: number) { if (this.phase === 'letgo' && f < 1) this.g.near(this.g.world.moon.nearTarget + Math.log(f) * 0.7); }
  update(dt: number) {
    const g = this.g, w = g.world; for (const s of this.sleepers.slice()) if ((s.t -= dt) <= 0) { this.sleepers.splice(this.sleepers.indexOf(s), 1); s.f(); }
    if (this.phase === 'speech') { this.t += dt; this.drift(dt, 0.44, 0.46, 0.5); }
    if (this.phase === 'letgo') {
      const near = w.moon.near; this.progress = Math.max(this.progress, sat((1 - near) * 0.5)); w.lower(this.progress * 0.9, dt); if ((this.nag += dt) > 14) { this.nag = 0; g.ui.hint('Let go: send the moon as far away as she will go'); }
      if (near < 0.8 && !this.spoke) { this.spoke = true; g.ui.hint(null); void g.say(['I can go further. I’ve known how for just as long.'], { slow: true }); }
      if (near < 0.05 && w.moon.nearTarget < 0.04) { this.phase = 'gone'; this.t = 0; this.locked = true; this.lockHud = true; g.ui.hint(null); this.last().catch((e) => { if (!(e instanceof Left)) throw e; }); }
    } else if (this.phase === 'gone') {
      this.t += dt; w.recede = smooth(0, 44, this.t); this.progress = 0.5 + 0.5 * smooth(0, 38, this.t); w.lower(lerp(0.45, 1, smooth(0, 24, this.t)), dt); g.cam.far = 240;
      // One slow turn of the whole world, home again at the end; the moon keeps to the edge of the frame as she goes.
      this.turn = smooth(0, 52, this.t); const O = g.dir.override; if (O) { O.focus = rotate(this.home, norm([0.16, 1, 0.1]), this.turn * Math.PI * 2); O.zoom = lerp(0.02, 0.9, this.close); O.tilt = lerp(30, 73, this.close) * DEG; O.drop = 0.46 * this.close; }
      { const n = g.cam.aspect < 1.05; this.drift(dt, n ? 0.2 : 0.66, n ? 0.76 : 0.62, 2); }
    }
    if (this.phase === 'letgo' || this.phase === 'gone') { const n = Math.floor(this.order.length * smooth(0.1, 0.86, this.progress)); while (this.lit < n) w.kindle(w.def.lamps2![this.order[this.lit++]]); }
  }
  /** Ease the moon round to where it would stand at a given spot in the frame, beyond the planet. */
  private drift(dt: number, x: number, y: number, speed: number) {
    const g = this.g, w = g.world, c = g.cam, d = c.ray(x, y), e = c.eye, r = w.moonR, b = dot(e, d), q = b * b - dot(e, e) + r * r; if (q <= 0) return;
    const s = -b + Math.sqrt(q), to = norm([e[0] + d[0] * s, e[1] + d[1] * s, e[2] + d[2] * s]), a = angle(w.moon.dir, to); if (a > 1e-3) w.steer(slerp(w.moon.dir, to, Math.min(1, (speed * dt * smooth(0, 5, this.t)) / a)));
  }
  private async last() {
    const g = this.g, w = g.world; g.dir.override = { focus: this.home, zoom: 0.02, tilt: 30 * DEG, rate: 0.6 }; if (w.def.flora) w.join({ id: 'flora', at: w.def.flora.from, age: 'woman', speed: 0.85, flame: true });
    await this.sleep(4); await this.say(['Three point eight centimetres a year. It’s about as fast as fingernails grow.']);
    await this.sleep(6); await this.say(['There were roads under there. All that time.']);
    await this.sleep(8); await this.say(['There are more lamps than I can count now.', 'None of them are for me. It’s lovely.']);
    while (this.t < 41) await this.sleep(0.5); if (w.def.flora) w.call(w.def.flora.to, 'flora'); await this.sleep(4); await this.say(['That’s Flora, coming by the low road.']);
    while (this.t < 53) await this.sleep(0.5); for (let i = 0; i < 90; i++) { this.close = smooth(0, 90, i); await this.sleep(0.06); } this.close = 1;
    await this.sleep(1.5); await this.say(['I’m a long way off now.']); await this.sleep(1.2); await this.say(['Twice a day, the sea still gets up to look.']); await this.sleep(4); this.here(); await g.ended();
  }
  /** The world as the finale leaves it, for the title screen and for wandering about in afterwards. */
  static after(w: World) {
    w.moon.range = [0, 1]; w.moon.near = w.moon.nearTarget = 0; w.recede = 0.55; w.beats.length = 0; w.lower(1, 1e9); for (const l of w.lamps) l.lit = true; for (const p of w.def.lamps2 ?? []) w.kindle(p);
    if (w.def.flora) w.join({ id: 'flora', at: w.def.flora.to, age: 'woman', flame: true }); w.walkers[0].pos = w.def.flora ? norm(slerp(w.def.flora.to, w.lamps[w.lamps.length - 1].at, 0.5)) : w.walkers[0].pos; for (let i = 0; i < 90; i++) w.step(); w.events.length = 0;
  }
}
