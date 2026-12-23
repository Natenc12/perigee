// The player's hands inside the world: dragging the moon, picking what lies under a finger, naming it, and walking through targets by key.
import { R } from '../core/grid.ts';
import { V3, angle, clamp, dot, norm, project, rotate, scale } from '../core/math.ts';
import type { HudState } from './api.ts';
import type { Game } from './game.ts';

const NAMES: Record<string, string> = { ebba: 'Ebba', flora: 'Flora' };

export class Hands {
  dragging = false; /** seconds since the moon was last steered by hand */ idle = 0;
  private sign = 1; private hoverAt: { x: number; y: number } | null = null; private cycleId: string | null = null; private cycleT = 0;
  constructor(private g: Game) {}
  private get vh() { return this.g.canvas.clientHeight || innerHeight; }
  private get vw() { return this.g.canvas.clientWidth || innerWidth; }
  reset() { this.dragging = false; this.cycleId = null; }
  get moving() { return this.dragging || this.idle < 0.35; }
  /** Being steered this instant, by finger, key or stick. */
  get steering() { return this.dragging || Math.hypot(this.g.input.moon.x, this.g.input.moon.y) > 0.1; }

  // ------------------------------------------------------------ the moon
  private side() { this.sign = dot(this.g.world.moon.dir, this.g.cam.dir) >= -0.1 ? 1 : -1; }
  dragStart() { this.dragging = true; this.side(); }
  drag(dx: number, dy: number) { this.steer(dx * this.radPerPx(), -dy * this.radPerPx()); }
  dragEnd() { this.dragging = false; }
  /** Radians the moon turns per pixel, so that she keeps up with the finger when she is on the near side. */
  private radPerPx() { const c = this.g.cam, f = 1 / c.proj[5], depth = Math.max(12, c.dist - this.g.world.moonR * 0.35); return clamp((2 * f * depth) / this.vh / this.g.world.moonR, 0.0016, 0.012) * 1.15; }
  steer(right: number, up: number) {
    if (this.g.finale?.locked) return;
    const w = this.g.world, c = this.g.cam, s = this.sign; let d = w.moon.target; if (right) d = rotate(d, c.top, right * s); if (up) d = rotate(d, c.right, -up * s); w.steer(d); this.idle = 0;
  }
  /** Keys and sticks, held. */
  hold(dt: number) {
    const g = this.g, i = g.input, m = Math.hypot(i.moon.x, i.moon.y); this.idle += dt;
    if (g.inPlay && m > 0.02) { if (this.idle > 0.3) this.side(); this.steer(i.moon.x * 1.15 * dt, i.moon.y * 1.15 * dt); }
    if (i.cam.x || i.cam.y) g.dir.orbit(i.cam.x * 1.5 * dt, -i.cam.y * 0.9 * dt); if (i.zoomAxis) this.zoom(Math.exp(i.zoomAxis * dt * 1.6)); if (i.near) g.near(g.world.moon.nearTarget + i.near * dt * 0.6); this.cycleT -= dt;
  }
  orbit(dx: number, dy: number) { this.g.dir.orbit(-dx * 0.006, dy * 0.004); }
  zoom(f: number) { this.g.dir.zoomBy(f); this.g.finale?.zoomed(f); }

  // ------------------------------------------------------------ pointing
  private ndc(x: number, y: number): [number, number] { const b = this.g.canvas.getBoundingClientRect(); return [((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2]; }
  /** What lies under a screen point: prefers things (projected distance) over ground. */
  under(x: number, y: number): { id?: string; at: V3 | null } {
    const w = this.g.world, cam = this.g.cam, [nx, ny] = this.ndc(x, y), px = this.vw / 2, py = this.vh / 2, touch = this.g.input.last === 'touch'; let best: { id: string; at: V3 } | null = null, bd = touch ? 40 : 26;
    const t = (id: string, at: V3, h: number, k = 1) => { const c = scale(at, R + w.terrain.height(at) + h), p = project(cam.vp, c); if (p[2] <= 0) return; const v = norm([cam.eye[0] - c[0], cam.eye[1] - c[1], cam.eye[2] - c[2]]); if (dot(at, v) < -0.12) return; const d = Math.hypot((p[0] - nx) * px, (p[1] - ny) * py) / k; if (d < bd) { bd = d; best = { id, at }; } };
    for (const l of w.lamps) t(l.id, l.at, 0.35, l.kind === 'light' ? 1.8 : 1.15); for (const b of w.boats) if (!b.rider) t(b.id, b.at, 0.15, 1.2); for (const h of w.whales) if (!h.rider) t(h.id, h.at, 0.4, 1.9); for (const s of w.sluices) t(s.id, s.at, 0.3); if (w.hearth) t('hearth', w.hearth, 0.25, 0.8); if (w.def.finish) t('finish', w.def.finish.at, 0.2, 0.7);
    if (w.walkers.length > 1) for (const e of w.walkers) if (e !== w.walkers[w.active]) t('@' + e.id, e.pos, 0.3, 0.9);
    if (best) return best; return { at: this.surface(nx, ny) };
  }
  /** March the view ray against land and sea so a tap lands where it looks like it lands. */
  private surface(nx: number, ny: number): V3 | null {
    const cam = this.g.cam, d = cam.ray(nx, ny), e = cam.eye, b = dot(e, d), hi = R + 2.6, c = dot(e, e) - hi * hi, q = b * b - c; if (q < 0) return null; let s = -b - Math.sqrt(q); const w = this.g.world;
    for (let i = 0; i < 90; i++) { const p: V3 = [e[0] + d[0] * s, e[1] + d[1] * s, e[2] + d[2] * s], r = Math.hypot(...p), n: V3 = [p[0] / r, p[1] / r, p[2] / r], g = Math.max(w.terrain.height(n), w.water.surfaceAt(n)) + R, gap = r - g; if (gap < 0.02) return n; if (dot(p, d) > 0 && r > hi) return null; s += Math.max(0.03, gap * 0.45); }
    return null;
  }
  hover(x: number, y: number) { this.hoverAt = { x, y }; }
  tap(x: number, y: number) {
    const g = this.g; if (g.finale?.running) return;
    const u = this.under(x, y); if (!u.at) return; if (u.id?.startsWith('@')) { g.selectWalker(u.id.slice(1)); g.audio.ui('tick'); return; }
    g.world.call(u.id ?? u.at); this.cycleId = null;
  }

  // ------------------------------------------------------------ targets by key
  private targets(): { id: string; at: V3 }[] { const w = this.g.world, e = w.walkers[w.active]; const T = [...w.lamps.filter((l) => !l.lit || !e.flame), ...w.boats.filter((b) => !b.rider), ...w.whales.filter((b) => !b.rider), ...w.sluices, ...(w.hearth && !e.flame ? [{ id: 'hearth', at: w.hearth }] : []), ...(w.def.finish ? [{ id: 'finish', at: w.def.finish.at }] : [])]; return T.sort((a, b) => angle(a.at, e.pos) - angle(b.at, e.pos)); }
  cycle(d: number) { const g = this.g, T = this.targets(); if (!T.length) return; const i = T.findIndex((t) => t.id === this.cycleId); this.cycleId = T[(i < 0 ? (d > 0 ? 0 : T.length - 1) : i + d + T.length) % T.length].id; this.cycleT = 6; const at = g.world.entityAt(this.cycleId)!; g.dir.lookAt(at, Math.min(g.dir.zoom, 0.4), 1.6); g.audio.ui('move'); }
  callCycled() { if (this.g.finale?.running) return; if (!this.cycleId || !this.targets().some((t) => t.id === this.cycleId)) this.cycleId = this.targets()[0]?.id ?? null; if (this.cycleId) { this.g.world.call(this.cycleId); this.cycleT = 3; } }
  walker(i: number) { const w = this.g.world.walkers; if (w.length > 1) this.g.selectWalker(w[i < 0 ? (this.g.world.active + 1) % w.length : Math.min(i, w.length - 1)].id); }
  private label(id: string) { const w = this.g.world, l = w.lamps.find((x) => x.id === id); if (l) return l.kind === 'light' ? 'The lighthouse' : l.lit ? 'Lit' : 'Lamp'; if (id === 'hearth') return 'Home fire'; if (id === 'finish') return 'Here'; if (id.startsWith('@')) return NAMES[id.slice(1)] ?? ''; if (w.boats.some((b) => b.id === id)) return 'Boat'; if (w.whales.some((b) => b.id === id)) return 'Whale'; if (w.sluices.some((b) => b.id === id)) return 'Wheel'; return ''; }

  // ------------------------------------------------------------ what the interface needs to know about all this
  away(): HudState['moonAway'] {
    const g = this.g, w = g.world, c = g.cam, mp = scale(w.moon.dir, w.moonR), p = project(c.vp, mp), out = Math.max(Math.abs(p[0]), Math.abs(p[1])); if (g.finale?.locked || !(p[2] <= 0 || out > 1.02)) return null;
    const x = dot(mp, c.right), y = dot(mp, c.top), l = Math.hypot(x, y) || 1; return { x: x / l, y: -y / l, hidden: false };
  }
  hoverLabel(): HudState['hover'] {
    const g = this.g, w = g.world, cyc = this.cycleT > 0 && this.cycleId ? w.entityAt(this.cycleId) : null; let hover: HudState['hover'] = null;
    if (cyc && this.cycleId) { const q = project(g.cam.vp, scale(cyc, R + w.terrain.height(cyc) + 0.9)); hover = { x: ((q[0] + 1) / 2) * this.vw, y: ((1 - q[1]) / 2) * this.vh, text: this.label(this.cycleId) }; }
    else if (this.hoverAt && g.input.last === 'mouse' && !this.dragging && !g.paused) { const u = this.under(this.hoverAt.x, this.hoverAt.y); if (u.id) hover = { x: this.hoverAt.x, y: this.hoverAt.y, text: this.label(u.id) }; g.canvas.style.cursor = u.id ? 'pointer' : 'grab'; }
    if (this.dragging) g.canvas.style.cursor = 'grabbing'; return hover;
  }
  walkers(): HudState['walkers'] { const w = this.g.world; return this.g.finale?.running ? [] : w.walkers.map((x, i) => ({ id: x.id, name: NAMES[x.id] ?? x.id, flame: x.flame, active: i === w.active })); }
}
