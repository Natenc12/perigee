// Particles and weather. (Stub: owned by the effects author.)
import type { GameEvent } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import type { Prog } from './gl.ts';
import type { FrameOpts, Renderer } from './renderer.ts';
export class Fx {
  constructor(private r: Renderer) {}
  programs(): Prog[] { return []; }
  load(_w: World) {}
  event(_e: GameEvent, _w: World) {}
  /** Before drawing: simulate, push instances (r.batches.push) or lights (r.lights.push). */
  collect(_w: World, _c: Camera, _o: FrameOpts) {}
  /** Blended pass: depth test on, depth write off. Set your own blend func. */
  drawBlend(_w: World, _c: Camera, _o: FrameOpts) { void this.r; }
}
