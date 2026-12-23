// The camera's manners. Keeps Ebba company, steps back when the moon is being moved, leans in for lamps, looks where the story points.
import { R } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, damp, lerp, norm, rotate, slerp, smooth, tangent } from '../core/math.ts';
import type { Camera } from '../render/camera.ts';
import type { World } from '../sim/world.ts';
export class Director {
  /** Player's preferred closeness 0..1, their turn around the focus (rad), and tilt offset. */
  zoom = 0.3; yaw = 0; tilt = 0; calm = false;
  private look: { at: V3; zoom: number; until: number; from: number } | null = null; private pushIn = 0; private away = 0; private t = 0; private held = 0; private opening = 0.12; private first: V3 = [0, 0, 1]; override: null | { focus: V3; zoom: number; tilt: number; rate?: number; /** lowers the subject in the frame, in half-heights */ drop?: number } = null; drop = 0;
  constructor(private cam: Camera) {}
  reset(w: World) { const c = w.def.camera, e = c?.at ?? w.walkers[0].pos; this.cam.focus = norm(e); this.yaw = (c?.yaw ?? 0) * DEG; this.tilt = 0; this.cam.up = this.want(this.cam.focus); this.zoom = 0.3; this.opening = clamp(c?.zoom ?? 0.12, 0, 1); this.cam.zoom = this.opening * 0.6; this.cam.tilt = this.baseTilt(0); this.first = this.cam.focus; this.look = null; this.pushIn = 0; this.away = 0; this.override = null; this.drop = 0; this.held = 4.5; }
  private want(f: V3): V3 { return tangent(rotate(tangent([0, 1, 0], f), f, this.yaw), f); }
  private baseTilt(z: number) { return lerp(36, 60, smooth(0, 1, z)) * DEG; }
  lookAt(at: V3, zoom = 0.55, secs = 3) { this.look = { at, zoom, until: this.t + secs, from: this.t }; }
  nudge(k = 0.16) { this.pushIn = k; }
  orbit(dx: number, dy: number) { this.held = 0; this.yaw += dx; this.cam.orbit(dx, 0); this.tilt = clamp(this.tilt + dy, -40 * DEG, 22 * DEG); }
  zoomBy(f: number) { this.zoom = clamp(this.zoom + Math.log(f) * 0.55, 0, 1); this.look = null; this.held = 0; }
  update(w: World, dt: number, dragging: boolean) {
    this.t += dt; const c = this.cam; this.held = Math.max(0, this.held - dt);
    let to: V3, z = this.zoom, rate = 1.7;
    const a = w.walkers[w.active], vessel = a.vessel;
    if (w.walkers.length > 1) { const b = w.walkers[1 - w.active], q = angle(a.pos, b.pos); to = q < 50 * DEG ? slerp(a.pos, b.pos, 0.3) : a.pos; } else to = a.pos;
    // Lead her a little, so there is more room ahead than behind.
    if (a.goal && a.state !== 'wait') to = norm(slerp(to, a.goal.at, clamp(0.10, 0, (9 * DEG) / Math.max(0.01, angle(to, a.goal.at)))));
    this.away = damp(this.away, dragging ? 1 : 0, dragging ? 1.5 : 0.55, dt); z = lerp(z, Math.min(z, 0.08), this.away * 0.85); if (vessel) z = Math.min(z, Math.max(0.3, z - 0.06));
    this.pushIn = damp(this.pushIn, 0, 0.45, dt); z = Math.min(1, z + this.pushIn);
    if (this.held > 0) { z = this.opening; to = norm(slerp(this.first, to, smooth(3, 0, this.held))); }
    let tl = this.baseTilt(z) + this.tilt; const L = this.look; if (L) { if (this.t > L.until) this.look = null; else { to = L.at; z = L.zoom; rate = 1.3; } }
    const O = this.override; if (O) { to = O.focus; z = O.zoom; tl = O.tilt; rate = O.rate ?? 0.8; }
    this.drop = damp(this.drop, O?.drop ?? 0, O?.rate ?? 1, dt); const g = angle(c.focus, to); c.follow(to, g * (1 - Math.exp(-rate * dt)));
    const k = clamp(1 - Math.abs(c.focus[1]) * 1.05, 0, 1) * (1 - Math.exp(-0.9 * dt)); if (k > 0) c.up = tangent(slerp(c.up, this.want(c.focus), k), c.focus);
    c.zoom = damp(c.zoom, z, O ? rate : L ? 1.2 : 1.35, dt); c.tilt = damp(c.tilt, clamp(tl, 0, 78 * DEG), 2, dt);
  }
}
void add; void R;
