// Conducts a frame: shadow → planet → props → sea → moon & glows → print.
import { R } from '../core/grid.ts';
import { M4, V3, angle, cross, dot, len, lerp, lookAt, mad, mul4, norm, ortho, sat, scale, sub, anyPerp, clamp, damp, smooth } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { GL, bindTex, buildingPrograms, checkPrograms, noiseTexture, texture } from './gl.ts';
import { Batches } from './kit.ts';
import { MODELS } from './models/index.ts';
import { Actors } from './actors.ts';
import { FLAME_Y } from './models/cast-things.ts';
import { dress } from './dress.ts';
import { Fx } from './fx.ts';
import type { GameEvent } from '../sim/types.ts';
import { PALETTES, Palette, rgb } from './palette.ts';
import { Planet } from './planet.ts';
import { Post } from './post.ts';
import { Disc, Sky } from './sky.ts';

export type Quality = 0 | 1 | 2;
export interface FrameOpts { dt: number; fade?: number; fadeCol?: string; inkK?: number; pulse?: number; time: number; hideMoon?: boolean }
const SH = 2048;
/** The hint: a moon that is not there. It stands at `dir`, as large as the real one would be at `near` (left out: at the real one's distance), with a dotted way leading to it from `from` (left out: from the real moon; null: none). `a` 0..1. */
export interface GhostMoon { dir: V3; a: number; from?: V3 | null; near?: number }
/** Where the moon is in the picture. x, y, z, w: as `Disc`; r: radius as a fraction of half the picture's height; front: nearer than the planet's edge; over: how much of her lies inside the planet's outline, 0..1. She is hidden when `!front && over >= 1`. */
export interface MoonDisc extends Disc { front: boolean; over: number }
/** Drawn size far out, at the ordinary distance, and at perigee. Perspective alone would do the opposite in front of the world. */
const GROW: [number, number, number] = [0.76, 1, 1.34];

export class Renderer {
  readonly gl: GL; readonly planet: Planet; readonly batches: Batches; readonly post: Post; readonly sky: Sky; readonly actors: Actors; readonly fx: Fx;
  pal!: Palette; col: Record<string, number[]> = {}; quality: Quality = 2; scale = 1; /** internal pixels per screen pixel before auto-scaling: ordinary monitors get a finer plate than they can show */ plate = 1;
  private ubo: WebGLBuffer; private ub = new Float32Array(16 + 16 + 4 * 12 + 16 * 8 + 4); private shTex: WebGLTexture; private shFb: WebGLFramebuffer; private shRes = SH; private shM: M4 = new Float32Array(16);
  /** CSS pixels to plate pixels: marks that must keep their size on the screen are measured with it. */ px = 1; private glass = -1; private lastT = -9;
  /** Lights gathered for this frame: position, radius, tint, intensity. Actors/props may push before draw. */
  lights: { p: V3; r: number; c: number[]; k: number }[] = [];
  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) throw new Error('webgl2');
    this.gl = gl; this.planet = new Planet(gl); this.batches = new Batches(gl, MODELS); this.post = new Post(gl); this.sky = new Sky(gl); this.actors = new Actors(this); this.fx = new Fx(this);
    this.ubo = gl.createBuffer()!; gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferData(gl.UNIFORM_BUFFER, this.ub.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    noiseTexture(gl);
    this.shTex = texture(gl, { w: SH, h: SH, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, compare: true }); this.shFb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); this.setPalette('prussian');
  }
  /** The graphics context has gone; nothing will be drawn until the page is loaded again. */
  get lost() { return this.gl.isContextLost(); }
  /** Make the driver finish every program now. Null when all is well, otherwise what it complained about. Call once at the end of loading, before the first frame. */
  check(): string | null { return checkPrograms(this.gl); }
  /** Programs still being built in the background, so the loading bar can keep moving while `check` would have to wait. */
  get building() { return buildingPrograms(this.gl); }
  setPalette(id: keyof typeof PALETTES) { this.pal = PALETTES[id]; for (const [k, v] of Object.entries(this.pal)) if (typeof v === 'string') this.col[k] = rgb(v); }
  /** Prepare GPU state for a world: mesh, static props. Generator yields progress 0..1. */
  *load(w: World) {
    this.setPalette(w.def.palette); this.batches.clear(); const g = this.planet.build(w, this.quality); for (let s = g.next(); !s.done; s = g.next()) yield s.value * 0.95;
    dress(w, this.batches); this.actors.load(w); this.fx.load(w); for (const k of this.batches.cutAhead()) yield 0.95 + 0.05 * k; this.glass = -1; this.wiped.clear(); yield 1;
  }
  /** World events, forwarded by the shell each step. */
  event(e: GameEvent, w: World) { this.actors.event(e, w); this.fx.event(e, w); }
  resize(cssW: number, cssH: number, dpr: number) {
    const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr)), k = this.scale * this.plate, W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    // Four samples a pixel cost the most memory of anything here. A plate already finer than the screen needs only two: 1.45² × 2 is more than 4.
    this.post.resize(W, H, this.quality > 1 ? (k > 1.2 || W * H > 5e6 ? 2 : 4) : this.quality ? 2 : 0); this.px = H / Math.max(1, cssH);
  }

  render(w: World, cam: Camera, o: FrameOpts) {
    const gl = this.gl; if (gl.isContextLost()) return; const P = this.pal, C = this.col, { batches } = this;
    this.lights.length = 0; batches.begin(); this.actors.collect(w, cam, o); this.fx.collect(w, cam, o); batches.upload(); this.planet.upload(w, o.dt);
    const shine = this.shine(w, cam), key = w.sun?.scorch ? w.sun.dir : shine;
    // shadow camera: parallel rays over the whole globe
    const eye = scale(key, 30), up = Math.abs(key[1]) > 0.95 ? anyPerp(key) : ([0, 1, 0] as V3), S = R + 1.9; mul4(ortho(-S, S, -S, S, 16, 33), lookAt(eye, [0, 0, 0], up), this.shM);
    const u = this.ub; u.set(cam.vp, 0); u.set(this.shM, 16); let k = 32; const v4 = (a: ArrayLike<number>, b: number) => { u[k++] = a[0]; u[k++] = a[1]; u[k++] = a[2]; u[k++] = b; };
    v4(cam.eye, 0); v4(shine, w.moonR); v4(w.sun?.dir ?? [0, 1, 0], w.sun?.scorch ? 1 : 0); v4([o.time, o.dt, w.moon.near], 1); const ec = w.sun?.scorch ? w.eclipse() : null; v4(ec?.at ?? [0, 1, 0], ec ? ec.r : 0); v4([this.post.w, this.post.h, 1 / this.post.w], 1 / this.post.h);
    v4(C.light, P.key); v4(C.fill, P.amb); v4(C.shade, P.top); v4(C.ink, 0); v4(C.lamp, P.lampK); v4(C.halo, P.bloom);
    const L = this.lights.map((l) => ({ l, s: l.k * l.r - Math.max(0, len(sub(l.p, cam.eye)) - cam.dist + R * 0.3) * 0.12 })).sort((a, b) => b.s - a.s).slice(0, 16).map((x) => x.l);
    for (let i = 0; i < 16; i++) L[i] ? v4(L[i].p, L[i].r) : v4([0, 0, 0], 0); for (let i = 0; i < 16; i++) L[i] ? v4(L[i].c, L[i].k) : v4([0, 0, 0], 0); new Int32Array(u.buffer, k * 4, 1)[0] = L.length;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, u); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    bindTex(gl, 0, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.viewport(0, 0, this.shRes, this.shRes); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.planet.drawShadow(key); batches.draw(true); gl.disable(gl.POLYGON_OFFSET_FILL);
    this.post.begin(); bindTex(gl, 0, this.shTex);
    this.planet.lamps(w, L, cam.eye); bindTex(gl, 0, this.shTex); this.planet.drawWater(C, cam.eye, cam.vp, this.actors.hulls); this.planet.drawTerrain(C, P === PALETTES.ice ? 1 : 0, cam.eye, cam.vp); batches.draw(); this.actors.drawOpaque(w, cam, o); gl.depthFunc(gl.LEQUAL); this.sky.draw(cam.inv, C, P.stars); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bindTex(gl, 0, this.shTex); this.planet.drawWater(C, cam.eye, cam.vp);
    gl.depthMask(false); this.actors.drawBlend(w, cam, o); this.fx.drawBlend(w, cam, o);
    this.heavens(w, cam, o);
    gl.depthMask(true); gl.disable(gl.BLEND); this.post.resolve();
    this.post.finish(this.canvas.width, this.canvas.height, { ink: C.ink, inkK: o.inkK ?? 1, bloom: P.bloom, time: o.time, near: cam.near, far: cam.far, fade: o.fade ?? 0, fadeCol: o.fadeCol ? rgb(o.fadeCol) : C.skyTop, vig: 0.5, sat: 1.06, scale: Math.max(1, this.post.h / 900), css: this.canvas.height / Math.max(1, this.post.h / this.px), taps: [2, 2, 4][this.quality], key: C.foam, who: this.people(w, cam) });
  }
  /** The moon's natural radius in world units, before `disc` has had its say. */ moonSize = 1.9;
  /** The help on stage: a moon where she should stand, and the thing it is about (ringed). */ ghost: GhostMoon | null = null; ghostTarget: V3 | null = null;

  // ---------------------------------------------------------------- what hangs over the world
  private shell(w: World, near: number) { return near === w.moon.near ? w.moonR : (1 + w.recede * 3.8) * (near < 0.5 ? lerp(R * 2.15, R * 1.75, near * 2) : lerp(R * 1.75, R * 1.46, near * 2 - 1)); }
  /** Where the moon (or one standing at `dir`, `near`) is in the picture, and how large. Good for any camera, drawn or not. */
  disc(w: World, cam: Camera, dir: ArrayLike<number> = w.moon.dir, near = w.moon.near): MoonDisc {
    const m = cam.vp, at = (r: number) => { const x = dir[0] * r, y = dir[1] * r, z = dir[2] * r; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; };
    const sr = this.shell(w, near), c = at(sr), W = c[3], one = (1 + w.recede * 3.8) * R * 1.75, g = near < 0.5 ? lerp(GROW[0], GROW[1], near * 2) : lerp(GROW[1], GROW[2], near * 2 - 1);
    // Perspective is taken at her ordinary distance, so that coming closer always makes her larger; and it is held in check, or she would fill the picture when the eye is near her.
    const asp = cam.proj[5] / cam.proj[0], s0 = (this.moonSize * cam.proj[5]) / Math.max(0.05, at(one)[3]), cap = 0.33 * Math.min(1, asp), r = (s0 / Math.pow(1 + (s0 / cap) ** 4, 0.25)) * g;
    const e: V3 = [dir[0] * sr - cam.eye[0], dir[1] * sr - cam.eye[1], dir[2] * sr - cam.eye[2]], d = len(e), D = len(cam.eye), al = angle(scale(e, 1 / d), scale(cam.eye, -1 / D)), be = Math.asin(Math.min(1, R / D)), ga = Math.atan(r / cam.proj[5]);
    return { x: c[0] / W, y: c[1] / W, z: c[2] / W, w: W, r, front: d * d < D * D - R * R, over: sat((be + ga - al) / (2 * ga)) };
  }
  private project(cam: Camera, p: V3) { const q = cam.vp, [x, y, z] = p, k = q[3] * x + q[7] * y + q[11] * z + q[15]; return { x: (q[0] * x + q[4] * y + q[8] * z + q[12]) / k, y: (q[1] * x + q[5] * y + q[9] * z + q[13]) / k, z: (q[2] * x + q[6] * y + q[10] * z + q[14]) / k, w: k }; }
  /** The direction in which she stands beside the planet as seen from here: `az` radians round it (0 right, π/2 above), `k` planet radii from its middle. Clear sky begins at about k = 1.4. */
  beside(w: World, cam: Camera, az: number, k: number, near = w.moon.near): V3 {
    const S = this.shell(w, near), D = len(cam.eye), q = (k * R) / Math.sqrt(D * D - R * R), t = Math.asin(Math.min(1, (q * D) / (S * Math.hypot(1, q)))) - Math.atan(q), e = scale(cam.eye, 1 / D), x = norm(mad(cam.right, e, -dot(cam.right, e))), y = cross(e, x);
    return norm(mad(mad(scale(e, Math.cos(t)), x, Math.cos(az) * Math.sin(t)), y, Math.sin(az) * Math.sin(t)));
  }
  /** Where her light comes from. When she has gone far out and is seen beside the world from further off still (the title, once all is done), she really stands almost behind the eye, and would
   *  light it as flat as a map: then it falls as if she hung at the same place in the picture but just outside the planet. */
  private shine(w: World, cam: Camera): V3 {
    const S = w.moonR, D = len(cam.eye), k = smooth(0, 0.3, w.recede) * smooth(1.05, 1.25, D / S); if (k <= 0) return w.moon.dir;
    const e = scale(cam.eye, 1 / D), p = sub(scale(w.moon.dir, S), cam.eye), l = len(p), f = Math.acos(clamp(-dot(p, e) / l, -1, 1)), a = Math.asin(Math.min(1, (D * Math.sin(f)) / (R * 1.55))), t = (l < D * Math.cos(f) ? a : Math.PI - a) - f, x = mad(w.moon.dir, e, -dot(w.moon.dir, e)), q = len(x), was = Math.atan2(q, dot(w.moon.dir, e)), n = lerp(was, t, k);
    return q < 1e-4 ? w.moon.dir : norm(mad(scale(e, Math.cos(n)), x, Math.sin(n) / q));
  }
  /** How far from the middle of the planet a thing at `at` really stands: a vessel on its water, everything else on whatever is underfoot there, be it ground, a deck or ice. */
  private stand(w: World, at: V3) { for (const v of w.boats) if (dot(v.at, at) > 0.99999) return R + v.alt; for (const v of w.whales) if (dot(v.at, at) > 0.99999) return R + v.alt; return R + w.footing(at); }
  /** Where her paper is wiped thin so that what lies behind it can be seen: somebody, their boat, a lamp still to be lit. Only there; the rest of her stays whole. Four numbers each: x, y from her middle and reach, in plate pixels, and how clear. */
  private wipe(w: World, cam: Camera, m: MoonDisc, dt: number) {
    const H = this.holes, M = this.badges, half = this.post.h * 0.5, asp = cam.proj[5] / cam.proj[0]; let n = 0; this.marks = 0; if (!m.front || m.w <= 0) return 0;
    const at = (key: object, d: V3, r: number, on: boolean, size: number, room: number, mark = false) => {
      const k0 = this.wiped.get(key) ?? 0, k = damp(k0, on ? 1 : 0, 6, dt); this.wiped.set(key, k); const s = k * smooth(R * 0.88, R * 0.99, dot(d, cam.eye)); if (s < 0.01 || n === 8) return;
      const p = this.project(cam, scale(d, r)), x = (p.x - m.x) * asp * half, y = (p.y - m.y) * half, reach = ((size * cam.proj[5]) / p.w) * half + room * this.px; if (p.w <= 0 || Math.hypot(x, y) > m.r * half + reach) return; H.set([x, y, reach, s], n++ * 4); if (mark && this.marks < 4) M.set([x, y, -19 * this.px, s], this.marks++ * 4);
    };
    for (const e of w.walkers) at(e, e.pos, R + e.alt + 0.3, true, 0.62, 30); for (const b of w.boats) at(b, b.at, R + b.alt + 0.1, true, 0.7, 24); for (const b of w.whales) at(b, b.at, R + b.alt + 0.1, true, 1.3, 20);
    for (const l of w.lamps) at(l, l.at, R + l.ground + (FLAME_Y[l.kind] ?? FLAME_Y.post), !l.lit, 0.3, 32, true); return n;
  }
  /** …and round the mark an unlit lamp wears, a clean hole of its own size in the paper over the sky. */ private badges = new Float32Array(32); private marks = 0; private holes = new Float32Array(32); private wiped = new Map<object, number>();
  /** Which way her face is turned: a little toward the world, whatever side of it she is on, and rolled as if she went round it on a track. */
  private face(cam: Camera, m: Disc) {
    const q = cam.vp, k = q[15] || 1, asp = cam.proj[5] / cam.proj[0]; let x = (q[12] / k - m.x) * asp, y = q[13] / k - m.y; const l = Math.hypot(x, y), t = 0.36 * smooth(0, 1.1, l); if (l > 1e-5) { x /= l; y /= l; }
    const roll = clamp(-m.x * asp, -1.6, 1.6) * 0.32, cr = Math.cos(roll), sr = Math.sin(roll), ct = Math.cos(t), st = Math.sin(t);
    // rows of the turn that carries the middle of her face to (x, y)·sin t
    const X = [1 - x * x * (1 - ct), -x * y * (1 - ct), -x * st], Y = [-x * y * (1 - ct), 1 - y * y * (1 - ct), -y * st], Z = [x * st, y * st, ct], F = this.faceM;
    for (let i = 0; i < 3; i++) { F[i * 3] = cr * X[i] + sr * Y[i]; F[i * 3 + 1] = -sr * X[i] + cr * Y[i]; F[i * 3 + 2] = Z[i]; } return F;
  }
  private faceM = new Float32Array(9);
  /** She wanes as she comes in over the edge of the world: from the inside out, a crescent at last, then a ring. The planet in her own measure (radii from her middle): x, y, radius; and how deep inside its edge she is still paper. */
  private wane(cam: Camera, m: MoonDisc, g: number): number[] {
    if (g <= 0.001) return [0, 0, 0, 0]; const q = cam.vp, k = q[15] || 1, asp = cam.proj[5] / cam.proj[0], x = (q[12] / k - m.x) * asp, y = q[13] / k - m.y, l = Math.hypot(x, y) || 1, D = len(cam.eye), be = Math.tan(Math.asin(Math.min(1, R / D))) * cam.proj[5] / m.r, al = be + 1 - 2 * m.over;
    return m.over >= 1 ? [0, 0, 9, -9] : [(x / l) * al, (y / l) * al, be, lerp(1.1, -0.6, g)];
  }
  private heavens(w: World, cam: Camera, o: FrameOpts) {
    const gl = this.gl, S = this.sky, C = this.col, P = this.pal, line = 1.25 * this.px, half = this.post.h * 0.5, m = this.disc(w, cam), day = 1 - sat(P.stars * 2.5), over = () => gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA), add = () => gl.blendFunc(gl.ONE, gl.ONE);
    const close = smooth(0.4, 3, m.w), want = m.front ? smooth(0.62, 1, m.over) : 0 /* over the world she is glass */, jump = this.glass < 0 || Math.abs(o.time - this.lastT) > 0.3; this.glass = jump ? want : damp(this.glass, want, 9, o.time - this.lastT); this.lastT = o.time;
    const holes = this.wipe(w, cam, m, jump ? 9 : o.dt); let dark = 0;
    if (w.sun?.scorch) { // The sun hangs in the same sky as she does, so to stand before it is to cover it.
      const s = this.disc(w, cam, w.sun.dir), asp = cam.proj[5] / cam.proj[0], g = this.sunGlass = damp(this.sunGlass, s.front ? smooth(0.1, 0.5, s.over) : 0, jump ? 1e9 : 9, Math.max(1e-3, o.dt)); s.r *= 0.4;
      if (s.w > 0) { add(); S.halo(s, 5, C.light, 0.42 * (1 - g), 0.1, 0); over(); S.sun(s, s.r * half, g, C.sun, C.moon, line); }
      // Covered, it puts out its paper-white crown from behind her, and her near side goes dark.
      dark = s.w > 0 && m.w > 0 && !o.hideMoon ? (1 - smooth(m.r - s.r * 1.05, m.r - s.r * 0.35, Math.hypot((s.x - m.x) * asp, s.y - m.y))) * (1 - g) * (1 - this.glass) : 0;
      if (dark > 0) { const c = { ...m, r: m.r * lerp(0.48, 0.77, dark) }; add(); S.halo(m, 2.8, C.light, 1.5 * dark, 0.3, 0); over(); S.sun(c, c.r * half, 0, C.foam, C.foam, line); }
    }
    if (!o.hideMoon && m.w > 0) {
      const px = m.r * half, face = this.face(cam, m), g = this.glass;
      if (!m.front && m.over > 0 && !w.complete) { over(); gl.depthFunc(gl.GREATER); S.moon(m, px, { glass: 1, col: C.moon, sea: C.mare, rim: C.moon, face, line, dash: 26, a: lerp(0.48, 0.72, day) * smooth(0, 0.25, m.over) }); gl.depthFunc(gl.LESS); } // behind the world: the place where she is, in a broken line
      add(); S.halo(m, 3.4, C.moon, lerp(0.34, 0.13, day) * (1 - g * 0.75) * (1 + (o.pulse ?? 0) * 0.5) * close, 0.2, 0.05 * (1 - day)); over();
      const own = { pulse: o.pulse ?? 0, col: dark ? C.moon.map((c, i) => lerp(c, C.shade[i] * 1.6, 0.72 * dark)) : C.moon, sea: dark ? C.mare.map((c, i) => lerp(c, C.shade[i], 0.8 * dark)) : C.mare, rim: C.moon, face, line, a: close };
      // Paper wherever only the sky is behind her. Where the world is, she may be glass, or wiped thin round somebody: that part first, then the rest over it (at a depth only the sky lies beyond).
      if (holes || g > 0.001) S.moon(m, px, { ...own, glass: g, tint: lerp(0.07, 0.12, day), holes, hole: this.holes, wane: this.wane(cam, m, g) }); if (m.over < 1 || !m.front) S.moon(holes || g > 0.001 ? { ...m, z: 0.99999 } : m, px, { ...own, glass: 0, holes: this.marks, hole: this.badges, tint: 0 });
    }
    const G = this.ghost; if (G && G.a > 0.004) {
      const near = clamp(G.near ?? w.moon.near, 0, 1), d = this.disc(w, cam, G.dir, near), a = G.a * (0.86 + 0.14 * Math.sin(o.time * 2.6)), from = G.from === undefined ? w.moon.dir : G.from, big = { glass: 1, col: C.hint, sea: C.hint, rim: C.hint, face: this.face(cam, d), line: line * 1.5, tint: 0.24, twin: 1 }; over();
      if (from) { const t = angle(from, G.dir), n = clamp(Math.round(t / 0.062), 0, 56), f = this.disc(w, cam, from); if (n > 1) for (const back of [true, false]) { gl.depthFunc(back ? gl.GREATER : gl.LEQUAL); S.beads(from, w.moonR, f, G.dir, this.shell(w, near), d, n, (o.time * 0.45) % 1, 2.5 * this.px, C.hint, G.a * (back ? 0.38 : 1)); } }
      if (d.w > 0) { gl.depthFunc(gl.GREATER); S.moon(d, d.r * half, { ...big, dash: 20, a: a * 0.55 }); gl.depthFunc(gl.LEQUAL); add(); S.halo(d, 1.7, C.lamp, 0.34 * a * (1 - day * 0.6), 0.55, 0); over(); S.moon(d, d.r * half, { ...big, a }); }
      gl.depthFunc(gl.LESS);
    }
    if (this.ghostTarget) { // a ring round the thing the help is about, seen even through a hill; broken when it is on the far side
      const t = this.ghostTarget, c = this.project(cam, scale(t, Math.max(this.stand(w, t) + 0.3, R + w.water.surfaceAt(t))));
      if (c.w > 0) { const r = Math.max((21 * this.px) / half, (0.72 * cam.proj[5]) / c.w) * (1 + 0.07 * Math.sin(o.time * 4)), d = { ...c, r }, ring = { glass: 1, col: C.hint, sea: C.hint, rim: C.hint, face: this.faceM, line: line * 1.35, tint: 0.1, twin: 1 }; over(); gl.depthFunc(gl.ALWAYS); S.moon(d, r * half, dot(t, cam.eye) > R * 0.96 ? ring : { ...ring, dash: 12, a: 0.6 }); gl.depthFunc(gl.LESS); }
    }
  }
  private sunGlass = 0;
  /** Where to look for people when the keyline is cut: canvas pixels. Strongest from far off, when they are a few specks of colour; close to, their own ink will do. */
  private people(w: World, cam: Camera) {
    const W = this.canvas.width, H = this.canvas.height, out: number[][] = []; for (const e of w.walkers) { const c = this.project(cam, scale(e.pos, R + e.alt + 0.35)); if (c.w <= 0) continue;
      const unit = (cam.proj[5] / c.w) * H * 0.5, tall = (0.62 * unit * (this.post.h / this.px)) / H; out.push([(c.x * 0.5 + 0.5) * W, (c.y * 0.5 + 0.5) * H, unit * 1.3 + 12, lerp(0.84, 0.36, smooth(34, 130, tall))]); } return out;
  }
}
