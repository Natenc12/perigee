// Chapter thirteen's last act. Ebba speaks; the player lets go; the sea goes down and everything it covered comes back up, lit.
import { R } from '../core/grid.ts';
import { DEG, V3, angle, damp, sat, smooth } from '../core/math.ts';
import type { Game } from './game.ts';
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
export class Finale {
  /** 0 before the last act, → 1 as the moon recedes. The score listens to this. */ progress = 0;
  running = false; lockHud = true; private phase: 'wait' | 'speech' | 'letgo' | 'gone' = 'wait'; private t = 0; private touched = false; private lit = 0; private order: number[] = []; private started = 0;
  constructor(private g: Game) {}
  pulled() { this.touched = true; }
  async start() {
    if (this.running) return; this.running = true; const g = this.g, w = g.world, e = w.walkers[0]; g.input.release(); this.phase = 'speech';
    g.dir.override = { focus: e.pos, zoom: 0.96, tilt: 66 * DEG, rate: 0.7 }; await wait(3200);
    await g.say(['She looked up. She said:'], { slow: true }); await wait(500);
    await g.say(['I know it was you.', 'I’ve known since I was seventeen.', 'You’ve been very kind. You’ve been much too close.', 'Go on, now. Go on, go on.'], { speaker: 'ebba', slow: true }); await wait(900);
    // Hand over the one thing the whole game kept from the player: distance without end.
    this.phase = 'letgo'; this.lockHud = false; w.moon.range = [0, 1]; g.ui.hint('Let go'); g.dir.override = { focus: e.pos, zoom: 0.22, tilt: 40 * DEG, rate: 0.35 };
    this.order = (w.def.lamps2 ?? []).map((_, i) => i).sort((a, b) => angle(w.def.lamps2![a], e.pos) - angle(w.def.lamps2![b], e.pos));
  }
  update(dt: number) {
    const w = this.g.world, g = this.g; if (this.phase === 'letgo') {
      this.t += dt; const near = w.moon.near; this.progress = Math.max(this.progress, sat((1 - near) * 0.5)); w.lower(this.progress * 0.5, dt);
      if (near < 0.04 && w.moon.nearTarget < 0.04) { this.phase = 'gone'; this.t = 0; this.lockHud = true; g.ui.hint(null); void this.last(); }
    } else if (this.phase === 'gone') { this.t += dt; w.recede = smooth(0, 46, this.t); this.progress = 0.5 + 0.5 * smooth(0, 40, this.t); w.lower(0.5 + 0.5 * smooth(0, 26, this.t), dt); }
    // Lamps wake along every shore as it surfaces.
    if (this.phase === 'letgo' || this.phase === 'gone') { const n = Math.floor(this.order.length * smooth(0.12, 0.92, this.progress)); while (this.lit < n) { const at = w.def.lamps2![this.order[this.lit++]]; w.kindle(at); } }
    void damp; void R; void this.touched; void this.started;
  }
  private async last() {
    const g = this.g, w = g.world; w.call(w.def.finaleWalk ?? w.lamps[0].id, 'flora'); g.dir.override = { focus: w.walkers[0].pos, zoom: 0.06, tilt: 34 * DEG, rate: 0.16 };
    await wait(5200); await g.say(['Three point eight centimetres a year. It’s about as fast as fingernails grow.', 'It didn’t feel fast enough. Then it did.'], { slow: true });
    await wait(4200); await g.say(['There were roads under there. All those years.'], { slow: true });
    await wait(5200); await g.say(['There are more lamps than I can count now.', 'None of them are for me. It’s lovely.'], { slow: true });
    await wait(5600); await g.say(['I’m a long way off. I still look.', 'And twice a day, the sea gets up to look for me.'], { slow: true }); await wait(4200); this.running = false; await g.ended();
  }
}
export type { V3 };
