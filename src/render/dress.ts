// Places static models: the chapter's hero props, then automatic scatter that suits the ground and the palette.
import { R } from '../core/grid.ts';
import { frame, rotate, scale, tangent } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { Batches } from './kit.ts';
export function dress(w: World, b: Batches) {
  for (const p of w.def.props ?? []) {
    const h = w.terrain.height(p.at) + (p.up ?? 0), n = tangent([0, 1, 0], p.at);
    const f = Array.isArray(p.rot) ? tangent([p.rot[0] - p.at[0], p.rot[1] - p.at[1], p.rot[2] - p.at[2]], p.at) : rotate(n, p.at, (-(p.rot ?? 0) * Math.PI) / 180);
    b.addStatic(p.kind, frame(scale(p.at, R + h - 0.02), p.at, f, p.s ?? 1));
  }
}
