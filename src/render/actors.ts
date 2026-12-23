// Turns world state into instances, lights and glows. (First pass: enough to see the game.)
import { R } from '../core/grid.ts';
import { V3, frame, rotate, scale, tangent } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import type { Prog } from './gl.ts';
import type { FrameOpts, Renderer } from './renderer.ts';
export class Actors {
  constructor(private r: Renderer) {}
  programs(): Prog[] { return []; }
  load(w: World) {
    for (const p of w.def.props ?? []) { const h = w.terrain.height(p.at) + (p.up ?? 0), n = tangent([0, 1, 0], p.at), f = Array.isArray(p.rot) ? tangent([p.rot[0] - p.at[0], p.rot[1] - p.at[1], p.rot[2] - p.at[2]], p.at) : rotate(n, p.at, (-(p.rot ?? 0) * Math.PI) / 180); this.r.batches.addStatic(p.kind, frame(scale(p.at, R + h - 0.02), p.at, f, p.s ?? 1)); }
  }
  private glows: { at: V3; r: number; a: number }[] = [];
  collect(w: World, _cam: Camera, o: FrameOpts) {
    const { batches: b, lights } = this.r; this.glows.length = 0;
    const fl = (s: number) => 1 + 0.08 * Math.sin(o.time * 11 + s) + 0.05 * Math.sin(o.time * 23 + s * 2);
    w.lamps.forEach((l, i) => { b.push('lamp', frame(scale(l.at, R + l.ground), l.at, [0, 1, 0]), undefined, l.glow * 1.4); if (l.glow > 0.02) { const p = scale(l.at, R + l.ground + 0.63); lights.push({ p, r: 3.1, c: [1, 1, 1], k: 1.5 * l.glow * fl(i) }); this.glows.push({ at: p, r: 1.0, a: 0.5 * l.glow * fl(i) }); } });
    for (const e of w.walkers) { b.push('body', frame(scale(e.pos, R + e.alt + 0.02 * Math.abs(Math.sin(e.steps * Math.PI + (e.stride / 0.42) * Math.PI))), e.pos, e.dir, 1.2)); if (e.flame) { const p = scale(e.pos, R + e.alt + 0.42); lights.push({ p, r: 2.3, c: [1, 1, 1], k: 1.15 * fl(3) }); this.glows.push({ at: p, r: 0.6, a: 0.42 * fl(3) }); } }
    if (w.hearth) { const p = scale(w.hearth, R + w.terrain.height(w.hearth) + 0.25); lights.push({ p, r: 2.2, c: [1, 0.9, 0.8], k: 0.9 * fl(9) }); }
  }
  drawOpaque(_w: World, _c: Camera, _o: FrameOpts) {}
  drawBlend(_w: World, c: Camera, _o: FrameOpts) { const gl = this.r.gl; gl.blendFunc(gl.ONE, gl.ONE); for (const g of this.glows) this.r.sky.glow(g.at, g.r, this.r.col.lamp, g.a, c.right, c.top); }
}
