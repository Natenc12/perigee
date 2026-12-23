// Conducts a frame: shadow → planet → props → sea → moon & glows → print.
import { R } from '../core/grid.ts';
import { M4, V3, cross, dot, frame, len, lookAt, mad, mul4, norm, ortho, scale, sub, anyPerp, clamp, go, smooth, rng } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { GL, bindTex, program, texture } from './gl.ts';
import { Batches } from './kit.ts';
import { MODELS } from './models/index.ts';
import { Actors } from './actors.ts';
import { dress } from './dress.ts';
import { Fx } from './fx.ts';
import type { GameEvent } from '../sim/types.ts';
import { PALETTES, Palette, rgb } from './palette.ts';
import { Planet } from './planet.ts';
import { Post } from './post.ts';
import { Sky } from './sky.ts';

export type Quality = 0 | 1 | 2;
export interface FrameOpts { dt: number; fade?: number; fadeCol?: string; inkK?: number; pulse?: number; time: number; /** 0..1 opacity of the moon-in-front ghosting */ ghost?: number; hideMoon?: boolean }
const SH = 2048;

export class Renderer {
  readonly gl: GL; readonly planet: Planet; readonly batches: Batches; readonly post: Post; readonly sky: Sky; readonly actors: Actors; readonly fx: Fx;
  pal!: Palette; col: Record<string, number[]> = {}; quality: Quality = 2; scale = 1; /** internal pixels per screen pixel before auto-scaling: ordinary monitors get a finer plate than they can show */ plate = 1; lost = false;
  private ubo: WebGLBuffer; private ub = new Float32Array(16 + 16 + 4 * 12 + 16 * 8 + 4); private shTex: WebGLTexture; private shFb: WebGLFramebuffer; private shRes = SH; private shM: M4 = new Float32Array(16);
  /** Lights gathered for this frame: position, radius, tint, intensity. Actors/props may push before draw. */
  lights: { p: V3; r: number; c: number[]; k: number }[] = [];
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) throw new Error('webgl2');
    this.gl = gl; this.planet = new Planet(gl); this.batches = new Batches(gl, MODELS); this.post = new Post(gl); this.sky = new Sky(gl); this.actors = new Actors(this); this.fx = new Fx(this);
    this.ubo = gl.createBuffer()!; gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferData(gl.UNIFORM_BUFFER, this.ub.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    for (const p of [...this.planet.programs(), ...this.batches.programs(), ...this.post.programs(), ...this.sky.programs(), ...this.actors.programs(), ...this.fx.programs()]) { const i = gl.getUniformBlockIndex(p.p, 'Frame'); if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(p.p, i, 0); }
    this.shTex = texture(gl, { w: SH, h: SH, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, compare: true }); this.shFb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); this.setPalette('prussian');
  }
  setPalette(id: keyof typeof PALETTES) { this.pal = PALETTES[id]; for (const [k, v] of Object.entries(this.pal)) if (typeof v === 'string') this.col[k] = rgb(v); }
  /** Prepare GPU state for a world: mesh, static props. Generator yields progress 0..1. */
  *load(w: World) {
    this.setPalette(w.def.palette); this.batches.clear(); const g = this.planet.build(w, this.quality); for (let s = g.next(); !s.done; s = g.next()) yield s.value * 0.95;
    dress(w, this.batches); this.actors.load(w); this.fx.load(w); yield 1;
  }
  /** World events, forwarded by the shell each step. */
  event(e: GameEvent, w: World) { this.actors.event(e, w); this.fx.event(e, w); }
  resize(cssW: number, cssH: number, dpr: number) { const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr)); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } this.post.resize(Math.max(2, Math.round(w * this.scale * this.plate)), Math.max(2, Math.round(h * this.scale * this.plate)), this.quality > 1 ? 4 : this.quality ? 2 : 0); }

  render(w: World, cam: Camera, o: FrameOpts) {
    const gl = this.gl; if (gl.isContextLost()) return; const P = this.pal, C = this.col, { batches } = this;
    this.lights.length = 0; batches.begin(); this.actors.collect(w, cam, o); this.fx.collect(w, cam, o); batches.upload(); this.planet.upload(w, o.dt);
    const mp = scale(w.moon.dir, w.moonR), key = w.sun?.scorch ? w.sun.dir : w.moon.dir;
    // shadow camera: parallel rays over the whole globe
    const eye = scale(key, 30), up = Math.abs(key[1]) > 0.95 ? anyPerp(key) : ([0, 1, 0] as V3), S = R + 1.9; mul4(ortho(-S, S, -S, S, 16, 33), lookAt(eye, [0, 0, 0], up), this.shM);
    const u = this.ub; u.set(cam.vp, 0); u.set(this.shM, 16); let k = 32; const v4 = (a: ArrayLike<number>, b: number) => { u[k++] = a[0]; u[k++] = a[1]; u[k++] = a[2]; u[k++] = b; };
    v4(cam.eye, 0); v4(w.moon.dir, w.moonR); v4(w.sun?.dir ?? [0, 1, 0], w.sun?.scorch ? 1 : 0); v4([o.time, o.dt, w.moon.near], 1); const ec = w.sun?.scorch ? w.eclipse() : null; v4(ec?.at ?? [0, 1, 0], ec ? ec.r : 0); v4([this.post.w, this.post.h, 1 / this.post.w], 1 / this.post.h);
    v4(C.light, P.key); v4(C.fill, P.amb); v4(C.shade, 0); v4(C.ink, 0); v4(C.lamp, P.lampK); v4(C.halo, P.bloom);
    const L = this.lights.map((l) => ({ l, s: l.k * l.r - Math.max(0, len(sub(l.p, cam.eye)) - cam.dist + R * 0.3) * 0.12 })).sort((a, b) => b.s - a.s).slice(0, 16).map((x) => x.l);
    for (let i = 0; i < 16; i++) L[i] ? v4(L[i].p, L[i].r) : v4([0, 0, 0], 0); for (let i = 0; i < 16; i++) L[i] ? v4(L[i].c, L[i].k) : v4([0, 0, 0], 0); new Int32Array(u.buffer, k * 4, 1)[0] = L.length;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, u); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    bindTex(gl, 0, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.viewport(0, 0, this.shRes, this.shRes); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.planet.drawShadow(); batches.draw(true); gl.disable(gl.POLYGON_OFFSET_FILL);
    this.post.begin(); bindTex(gl, 0, this.shTex);
    this.planet.drawTerrain(C, P === PALETTES.ice ? 1 : 0); batches.draw(); this.actors.drawOpaque(w, cam, o); gl.depthFunc(gl.LEQUAL); this.sky.draw(cam.inv, C, P.stars); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bindTex(gl, 0, this.shTex); this.planet.drawWater(C);
    gl.depthMask(false); this.actors.drawBlend(w, cam, o); this.fx.drawBlend(w, cam, o);
    if (!o.hideMoon) {
      // When she stands between the eye and the ground she thins to a ring, so she never hides what she is moving.
      const toEye = sub(cam.eye, mp), along = dot(norm(toEye), scale(norm(mp), 1)); const q = cam.vp, ww = q[3] * mp[0] + q[7] * mp[1] + q[11] * mp[2] + q[15]; void q; void along; const t = cam.dist / Math.max(1, ww), rel = sub(mad(cam.eye, sub(mp, cam.eye), t), [0, 0, 0]); const cx = Math.hypot(dot(rel, cam.right), dot(rel, cam.top)); const fade = dot(mp, cam.dir) > 0 ? 1 - smooth(R * 0.7, R * 1.0, cx) : 0;
      const mr = this.moonSize; gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.DEPTH_TEST); const warm = C.light; this.sky.glow(mp, mr * 3.4, warm, 0.34 * (1 - fade * 0.75) * (1 + (o.pulse ?? 0) * 0.5), cam.right, cam.top, 0.2);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(fade < 0.02); this.sky.moon(mp, mr, fade, o.pulse ?? 0, warm); gl.depthMask(false);
    }
    if (this.ghost) { const g = scale(this.ghost.dir, w.moonR), a = this.ghost.a; gl.blendFunc(gl.ONE, gl.ONE); this.sky.glow(g, this.moonSize * 1.5, C.lamp, 0.55 * a, cam.right, cam.top, 0.55); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); this.sky.moon(g, this.moonSize, 1, 0, C.lamp); }
    if (this.ghostTarget) { const t = this.ghostTarget, p = scale(t, R + w.terrain.height(t) + 0.5); gl.blendFunc(gl.ONE, gl.ONE); this.sky.glow(p, 1.1 + 0.25 * Math.sin(o.time * 4), C.lamp, 0.9, cam.right, cam.top, 0.5); }
    gl.depthMask(true); gl.disable(gl.BLEND); this.post.resolve();
    this.post.finish(this.canvas.width, this.canvas.height, { ink: C.ink, inkK: o.inkK ?? 1, bloom: P.bloom, time: o.time, near: cam.near, far: cam.far, fade: o.fade ?? 0, fadeCol: o.fadeCol ? rgb(o.fadeCol) : C.skyTop, vig: 0.5, sat: 1.06, scale: Math.max(1, this.post.h / 900), taps: [1, 2, 4][this.quality] });
  }
  moonSize = 1.75; /** Hint moon and the spot it is pointing at. */ ghost: { dir: V3; a: number } | null = null; ghostTarget: V3 | null = null;
}
void mad; void cross; void clamp; void go; void frame; void rng; void program;
