// Conducts a frame: shadow → planet → props → sea → moon & glows → print.
import { R, sample } from '../core/grid.ts';
import { DEG, M4, V3, angle, cross, dot, len, lerp, lookAt, mad, mul4, norm, ortho, sat, scale, sub, anyPerp, clamp, damp, slerp, smooth } from '../core/math.ts';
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
import { ECLIPSE, PALETTES, Palette, rgb } from './palette.ts';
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
/** How far the line of her night has come over her when she stands before the world: a third of her is left. */
const NIGHT = 0.42; /** …and where she would hide what is needed. */ const SICKLE = 0.80;
/** …and how softly it is wiped there: over a third of her, like any gradation on this block. */
const WIPE = 0.36;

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
    dress(w, this.batches); this.actors.load(w); this.fx.load(w); for (const k of this.batches.cutAhead()) yield 0.95 + 0.05 * k; this.glass = -1; this.wiped.clear(); this.planet.pull = 0; /* (whoever let go of her in the last chapter is not holding her in this one) */ yield 1;
  }
  /** World events, forwarded by the shell each step. */
  event(e: GameEvent, w: World) { this.actors.event(e, w); this.fx.event(e, w); }
  resize(cssW: number, cssH: number, dpr: number) {
    const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr)), k = this.scale * this.plate, W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    // Four samples a pixel cost the most memory of anything here. A plate already finer than the screen needs only two (1.45² × 2 is more than 4), and so does one of three million pixels and more, whose steps are too small to see.
    this.post.resize(W, H, this.quality > 1 ? (k > 1.2 || W * H > 3e6 ? 2 : 4) : this.quality ? 2 : 0); this.px = H / Math.max(1, cssH);
  }

  /** 0..1: how far the day has gone out behind her (noon's palette only). It comes and goes in a second or two, as it does. */ private cover = 0;
  /** The colours of this frame: the palette's own, or on their way to an eclipse. */
  private colours(w: World, time: number) {
    const s = w.sun, to = s?.scorch ? 1 - smooth(0.94, 1, angle(w.moon.dir, s.dir) / this.full(w)) : 0, late = time - this.lastT; this.cover = !s?.scorch ? 0 : Math.abs(late) > 0.3 ? to /* nobody was looking meanwhile */ : damp(this.cover, to, 2.2, late); if (this.cover < 0.004) return this.col;
    const c = { ...this.col }, k = this.cover * ECLIPSE.all; for (const n of ['skyTop', 'sky', 'skyLow', 'light', 'fill', 'halo'] as const) { const q = rgb(ECLIPSE[n]); c[n] = this.col[n].map((x, i) => lerp(x, q[i], k)); } return c;
  }

  render(w: World, cam: Camera, o: FrameOpts) {
    const gl = this.gl; if (gl.isContextLost()) return; const P = this.pal, C = this.colours(w, o.time), { batches } = this;
    this.lights.length = 0; batches.begin(); this.actors.collect(w, cam, o); this.fx.collect(w, cam, o); batches.upload(); this.planet.calm = this.fx.calm; this.planet.upload(w, o.dt);
    const cut = this.glass < 0 || Math.abs(o.time - this.lastT) > 0.3, late = Math.max(0, o.time - this.lastT), shine = this.falls(this.shine(w, cam), late, cut), key = w.sun?.scorch ? w.sun.dir : shine;
    // shadow camera: parallel rays over the whole globe
    const eye = scale(key, 30), up = Math.abs(key[1]) > 0.95 ? anyPerp(key) : ([0, 1, 0] as V3), S = R + 1.9; mul4(ortho(-S, S, -S, S, 16, 33), lookAt(eye, [0, 0, 0], up), this.shM);
    const u = this.ub; u.set(cam.vp, 0); u.set(this.shM, 16); let k = 32; const v4 = (a: ArrayLike<number>, b: number) => { u[k++] = a[0]; u[k++] = a[1]; u[k++] = a[2]; u[k++] = b; };
    this.far = cut ? this.behind(w, cam) : damp(this.far, this.behind(w, cam), 12, late); v4(cam.eye, this.far); v4(shine, w.moonR); v4(w.sun?.dir ?? [0, 1, 0], w.sun?.scorch ? 1 : 0); v4([o.time, o.dt, w.moon.near], 1); const ec = w.sun?.scorch ? w.eclipse() : null; v4(ec?.at ?? [0, 1, 0], ec ? ec.r : 0); v4([this.post.w, this.post.h, 1 / this.post.w], 1 / this.post.h);
    v4(C.light, P.key * lerp(1, ECLIPSE.key, this.cover)); v4(C.fill, P.amb); v4(C.shade, P.top); v4(C.ink, P.night); v4(C.lamp, P.lampK); v4(C.halo, P.bloom);
    const L = this.lights.map((l) => ({ l, s: l.k * l.r - Math.max(0, len(sub(l.p, cam.eye)) - cam.dist + R * 0.3) * 0.12 })).sort((a, b) => b.s - a.s).slice(0, 16).map((x) => x.l);
    for (let i = 0; i < 16; i++) L[i] ? v4(L[i].p, L[i].r) : v4([0, 0, 0], 0); for (let i = 0; i < 16; i++) L[i] ? v4(L[i].c, L[i].k) : v4([0, 0, 0], 0); new Int32Array(u.buffer, k * 4, 1)[0] = L.length;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, u); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    bindTex(gl, 0, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.viewport(0, 0, this.shRes, this.shRes); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); this.planet.drawShadow(key); batches.draw(true); gl.disable(gl.POLYGON_OFFSET_FILL);
    this.post.begin(); bindTex(gl, 0, this.shTex);
    this.planet.lamps(w, L, cam.eye); bindTex(gl, 0, this.shTex); this.planet.drawWater(C, cam.eye, cam.vp, this.actors.hulls); this.planet.drawTerrain(C, P === PALETTES.ice ? 1 : 0, cam.eye, cam.vp); batches.draw(); this.actors.drawOpaque(w, cam, o); gl.depthFunc(gl.LEQUAL); this.sky.draw(cam.inv, C, Math.max(P.stars, ECLIPSE.stars * smooth(0.35, 1, this.cover))); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bindTex(gl, 0, this.shTex); this.planet.drawWater(C, cam.eye, cam.vp);
    gl.depthMask(false); this.actors.drawBlend(w, cam, o); this.fx.drawBlend(w, cam, o);
    this.heavens(w, cam, o); this.fx.drawSigns();
    gl.depthMask(true); gl.disable(gl.BLEND); this.post.resolve();
    this.post.finish(this.canvas.width, this.canvas.height, { ink: C.ink, inkK: o.inkK ?? 1, bloom: P.bloom, time: o.time, near: cam.near, far: cam.far, fade: o.fade ?? 0, fadeCol: o.fadeCol ? rgb(o.fadeCol) : C.skyTop, vig: 0.5, sat: 1.06, scale: Math.max(1, this.post.h / 900), css: this.canvas.height / Math.max(1, this.post.h / this.px), taps: [2, 2, 4][this.quality], key: C.foam, who: this.people(w, cam), plain: w.complete && w['told'] ? smooth(0.5, 1.8, w.completeT) : 0 });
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
  /** 0..1: how far she has gone behind the world: from where the place right under her passes out of sight, over the next fourteen degrees. (Once all is lit it has nothing more to say, and in the last pictures she may well hang low behind the world: there it is a breath of air and no more, and nothing at all when she goes for good.) */
  private behind(w: World, cam: Camera) { const D = len(cam.eye); return smooth(0, 0.24, Math.acos(clamp(dot(w.moon.dir, cam.eye) / D, -1, 1)) - Math.acos(Math.min(1, R / D))) * (1 - sat(w.recede * 4)) * (w.complete ? lerp(1, w.def.flora ? 0 : 0.12, smooth(0, 3, w.completeT)) : 1); }
  private far = 0;
  /** A hand that pulls her out of the sky onto the world has her there in one frame, a third of her way further on. Her light may not go with her like a lamp that is switched: for two tenths of a second it swings over. Any slower way of hers it follows to the dot. */
  private falls(to: V3, dt: number, cut: boolean): V3 { if (cut) this.swing = 0; else if (angle(to, this.aim) > 0.3) { this.whence = this.lit; this.swing = 1; } this.aim = to; if ((this.swing *= Math.exp(-dt * 10)) < 0.01) this.swing = 0; return (this.lit = this.swing ? slerp(to, this.whence, this.swing) : to); }
  private lit: V3 = [0, 0, 1]; private aim: V3 = [0, 0, 1]; private whence: V3 = [0, 0, 1]; private swing = 0;
  /** Where her light comes from. When she has gone far out and is seen beside the world from further off still (the title, once all is done), she really stands almost behind the eye, and would
   *  light it as flat as a map: then it falls as if she hung at the same place in the picture but just outside the planet. */
  private shine(w: World, cam: Camera): V3 {
    const S = w.moonR, D = len(cam.eye), k = smooth(0, 0.3, w.recede) * smooth(1.05, 1.25, D / S); if (k <= 0) return w.moon.dir;
    const e = scale(cam.eye, 1 / D), p = sub(scale(w.moon.dir, S), cam.eye), l = len(p), f = Math.acos(clamp(-dot(p, e) / l, -1, 1)), a = Math.asin(Math.min(1, (D * Math.sin(f)) / (R * 1.55))), t = (l < D * Math.cos(f) ? a : Math.PI - a) - f, x = mad(w.moon.dir, e, -dot(w.moon.dir, e)), q = len(x), was = Math.atan2(q, dot(w.moon.dir, e)), n = lerp(was, t, k);
    return q < 1e-4 ? w.moon.dir : norm(mad(scale(e, Math.cos(n)), x, Math.sin(n) / q));
  }
  /** How far from the middle of the planet a thing at `at` really stands: a vessel on its water, everything else on whatever is underfoot there, be it ground, a deck or ice. */
  private stand(w: World, at: V3) { for (const v of w.boats) if (dot(v.at, at) > 0.99999) return R + v.alt; for (const v of w.whales) if (dot(v.at, at) > 0.99999) return R + v.alt; return R + w.footing(at); }
  /** Where her paper is cut away so that what she would hide can be seen: somebody, their boat, the mark of a lamp still to be lit, or about to drown. Only a few pixels round each; the rest of her stays whole. Four numbers each: x, y from her middle and reach (below zero: with a clean edge), in plate pixels, and how clear.
   *  (Behind the world she has only her broken ring, and that must not run round anybody's neck.) `beset`: 0..1, how squarely she hangs before one of them. */
  private wipe(w: World, cam: Camera, m: MoonDisc, dt: number) {
    const H = this.holes, half = this.post.h * 0.5, asp = cam.proj[5] / cam.proj[0]; let n = 0; this.beset = this.met = 0; if (m.w <= 0) return 0;
    const at = (key: object, d: V3, r: number, on: boolean, size: number, room: number, clean = false) => {
      const k0 = this.wiped.get(key) ?? 0, k = damp(k0, on ? 1 : 0, 6, dt); this.wiped.set(key, k); const s = k * smooth(R * 0.88, R * 0.99, dot(d, cam.eye)); if (s < 0.01 || n === 8) return;
      const p = this.project(cam, scale(d, r)), x = (p.x - m.x) * asp * half, y = (p.y - m.y) * half, reach = ((size * cam.proj[5]) / p.w) * half + room * this.px; if (p.w <= 0 || Math.hypot(x, y) > m.r * half + reach) return; this.beset = Math.max(this.beset, s * smooth(1.05, 0.8, Math.hypot(x, y) / (m.r * half))); H.set([x, y, clean ? -reach : reach, s], n++ * 4);
    };
    for (const e of w.walkers) at(e, e.pos, R + e.alt + 0.3, true, 0.42, 5); this.met = this.beset; for (const b of w.boats) at(b, b.at, R + b.alt + 0.1, true, 0.5, 5); for (const b of w.whales) at(b, b.at, R + b.alt + 0.1, true, 1.1, 4); if (m.front) for (const b of w.rafts) at(b, b.at, R + b.alt, w.walkers.some((e) => angle(e.pos, b.at) * R < 2.2), 0.55, 4);
    if (m.front) for (const [i, l] of w.lamps.entries()) { const h = R + l.ground + (FLAME_Y[l.kind] ?? FLAME_Y.post), u = (cam.proj[5] * half) / (Math.max(0.05, this.project(cam, scale(l.at, h)).w) * this.px); at(l, l.at, h, !l.lit || this.fx.peril[i] > 0.2, 0, 12 * (this.fx['touch'] ? 1.35 : 1) * lerp(1, 0.64, smooth(48, 135, u)) /* just its mark (see Fx.signs), and nothing of the light on the ground round it */, true); } return n;
  }
  private beset = 0; /** the same for people alone */ private met = 0; /** 0..1: how far she has drawn back into the paper: when nobody has moved her for a while and there is somebody under her to be looked at */ private ease = 0;
  /** How far from the sun, seen from the middle of the world, she may stand and still put it out: as near as the flower wants her that opens by it. What is seen of an eclipse, the crown and the dark, keeps to this, or it would promise what is not so yet. */
  private full(w: World) { return (w.blooms[0]?.angle ?? 6) * DEG; }
  /** How squarely she hangs before something that has to be seen just now, 0..1: somebody, the place she has been sent to, a lamp that is still dark or about to be, the thing a hint speaks of; a pontoon; and where there is a boat or a whale, the vessel and the jetty he is to be brought to. Before these, and before land, there is no more of her than a thin sickle. */
  private needs(w: World, cam: Camera, m: MoonDisc) {
    if (!m.front || m.w <= 0) return 0; const asp = cam.proj[5] / cam.proj[0]; let k = 0;
    const at = (d: V3, h: number) => { if (dot(d, cam.eye) < R * 0.96) return; const p = this.project(cam, scale(d, h)); if (p.w > 0) k = Math.max(k, smooth(1.15, 0.9, Math.hypot((p.x - m.x) * asp, p.y - m.y) / m.r)); };
    for (const e of w.walkers) { at(e.pos, R + e.alt + 0.3); if (e.goal) at(e.goal.at, R + w.footing(e.goal.at) + 0.2); } w.lamps.forEach((l, i) => { if (!l.lit || this.fx.peril[i] > 0.2) at(l.at, R + l.ground + 0.4); }); if (this.ghostTarget) at(this.ghostTarget, this.stand(w, this.ghostTarget)); for (const r of w.rafts) at(r.at, R + r.alt);
    for (const b of [...w.boats, ...w.whales]) at(b.at, R + b.alt); if (w.boats.length || w.whales.length) for (const q of w.def.props ?? []) if (q.kind === 'jetty') at(q.at, R + 0.3); return k;
  }
  private veil = 0;
  /** What stands behind nine places of her disc, or behind eight on its rim: how much of it is land. `up`: also land that only rises over the edge of the world, a hill or a headland. */
  private land(w: World, cam: Camera, m: MoonDisc, up: boolean) {
    const q = cam.inv, e = cam.eye, asp = cam.proj[5] / cam.proj[0]; let n = 0; for (let i = up ? 0 : 1; i < 9; i++) {
      const r = i ? m.r * (up ? 0.72 : 1) : 0, x = m.x + (Math.cos(i * 0.7853982) * r) / asp, y = m.y + Math.sin(i * 0.7853982) * r, k = 1 / (q[3] * x + q[7] * y + q[11] + q[15]), d = norm([(q[0] * x + q[4] * y + q[8] + q[12]) * k - e[0], (q[1] * x + q[5] * y + q[9] + q[13]) * k - e[1], (q[2] * x + q[6] * y + q[10] + q[14]) * k - e[2]]);
      const b = -dot(e, d), h2 = dot(e, e) - b * b, on = (t: number) => { const p = mad(e, d, t), l = len(p); return l - R < Math.max(up ? 0 : -9, sample(w.ground, scale(p, 1 / l))); };
      if (up ? on(b) || on(b - 2) || on(b + 2) : h2 < R * R && sample(w.ground, norm(mad(e, d, b - Math.sqrt(R * R - h2)))) > w.sea) n++;
    } return n / (up ? 9 : 8);
  }
  private shore = 0;
  private holes = new Float32Array(32); private wiped = new Map<object, number>();
  /** Which way her face is turned: a little toward the world, whatever side of it she is on, and rolled as if she went round it on a track. */
  private face(cam: Camera, m: Disc) {
    const q = cam.vp, k = q[15] || 1, asp = cam.proj[5] / cam.proj[0]; let x = (q[12] / k - m.x) * asp, y = q[13] / k - m.y; const l = Math.hypot(x, y), t = 0.36 * smooth(0, 1.1, l); if (l > 1e-5) { x /= l; y /= l; }
    const roll = clamp(-m.x * asp, -1.6, 1.6) * 0.32, cr = Math.cos(roll), sr = Math.sin(roll), ct = Math.cos(t), st = Math.sin(t);
    // rows of the turn that carries the middle of her face to (x, y)·sin t
    const X = [1 - x * x * (1 - ct), -x * y * (1 - ct), -x * st], Y = [-x * y * (1 - ct), 1 - y * y * (1 - ct), -y * st], Z = [x * st, y * st, ct], F = this.faceM;
    for (let i = 0; i < 3; i++) { F[i * 3] = cr * X[i] + sr * Y[i]; F[i * 3 + 1] = -sr * X[i] + cr * Y[i]; F[i * 3 + 2] = Z[i]; } return F;
  }
  private faceM = new Float32Array(9);
  /** What is left of her over the world: a crescent. She wanes as she comes in over its edge, from the inside out, and shines on the side turned away from its middle, so that she is a moon in front of a world wherever she stands.
   *  Right before the middle no side is the outer one: there she keeps the one she had, and turns the slower the nearer she is to it. */
  private wane(cam: Camera, m: MoonDisc, g: number, dt: number, jump: boolean): number[] {
    const [l, to] = this.outward(cam, m);
    if (jump || g <= 0.001) this.turn = l < 0.2 ? 2.4 : to; else this.turn += Math.atan2(Math.sin(to - this.turn), Math.cos(to - this.turn)) * (1 - Math.exp(-dt * 7 * smooth(0.1, 2.2, l)));
    return [Math.cos(this.turn), Math.sin(this.turn), lerp(-1.6, lerp(NIGHT, SICKLE, this.veil), g), lerp(WIPE, 0.22, this.veil)];
  }
  private turn = 2.4;
  /** From the middle of the world to a disc: how many of its own radii, and which way. */
  private outward(cam: Camera, m: Disc) { const q = cam.vp, k = q[15] || 1, x = ((m.x - q[12] / k) * cam.proj[5]) / cam.proj[0], y = m.y - q[13] / k; return [Math.hypot(x, y) / m.r, Math.atan2(y, x)]; }
  /** The plumb line: from her disc (or the hint's) straight down to the place of the world right under her, with a drop's ripples where it comes down. Before the world it is bright; behind it, faint and in strokes. */
  private plumb(w: World, cam: Camera, dir: V3, near: number, m: MoonDisc, foot: number, col: number[], a: number, time: number) {
    const gl = this.gl, S = this.sky, half = this.post.h * 0.5, asp = cam.proj[5] / cam.proj[0], px = this.px, calm = this.fx.calm, low = scale(dir, foot), P = this.project(cam, low), M = this.shell(w, near); if (P.w < 0.5) return;
    // Its upper end is her rim, or, when she hangs beside or behind the eye, wherever the line leaves the picture.
    const t = m.w > 1 ? 1 : (P.w - 1) / Math.max(1e-3, P.w - m.w), T = m.w > 1 ? m : this.project(cam, scale(dir, lerp(foot, M, t))), dx = (P.x - T.x) * asp * half, dy = (P.y - T.y) * half, l = Math.hypot(dx, dy), r = m.w > 1 ? m.r * half + 2 * px : 0, seen = dot(dir, cam.eye) > foot, k = Math.min(1, r / Math.max(l, 1e-3)), L = l - r, day = 1 - sat(this.pal.stars * 2.5);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
    if (L > 3 * px) { const A = [lerp(T.x, P.x, k), lerp(T.y, P.y, k), lerp(T.z, P.z, k)], B = [P.x, P.y, P.z], d = [1.15 * px, 6.5 * px, calm ? 0 : (time * 0.9) % 420] as const; for (const back of [true, false]) { gl.depthFunc(back ? gl.GREATER : gl.LEQUAL); S.thread(A, B, L, d[0], d[1], d[2], back ? 7 : 0, day, col, a * (back ? 0.42 : 1)); } }
    const X = norm(mad(cam.right, dir, -dot(cam.right, dir))), Y = cross(dir, X), in1 = m.w > 0 && m.front && seen ? smooth(1.15, 0.7, Math.hypot(dx, dy) / Math.max(1e-3, m.r * half)) : 0 /* under her own disc it is a small thing: there is no line to end in it */, reach = Math.max((14 * px * P.w) / (half * cam.proj[5]), 0.2) * lerp(1, 0.62, in1), ph = calm ? 0.3 : (time * 0.36) % 420;
    for (const back of [true, false]) { gl.depthFunc(back ? gl.GREATER : gl.LEQUAL); S.ripples(low, reach, X, seen ? Y : scale(Y, -1), 0.14, ph, 0.8 * px, col, a * (back ? 0.4 : 1) * lerp(1, 0.6, in1)); } gl.depthFunc(gl.LESS);
  }
  /** How high the sea or the ground stands right under her. */
  private under(w: World, dir: V3) { return Math.max(R + w.footing(dir), R + w.water.surfaceAt(dir)) + 0.02; }
  private foot = R;
  private heavens(w: World, cam: Camera, o: FrameOpts) {
    const gl = this.gl, S = this.sky, C = this.col, P = this.pal, line = 1.25 * this.px, half = this.post.h * 0.5, m = this.disc(w, cam), day = 1 - sat(P.stars * 2.5), over = () => gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA), add = () => gl.blendFunc(gl.ONE, gl.ONE);
    const holes = this.wipe(w, cam, m, this.glass < 0 || Math.abs(o.time - this.lastT) > 0.3 ? 9 : o.dt), close = smooth(0.4, 3, m.w), land = m.front && m.w > 0 ? this.land(w, cam, m, true) : 0, want = !m.front || m.w <= 0 ? 0 : m.over >= 1 ? 1 : Math.max(m.over, this.beset, smooth(0.05, 0.6, land)) /* over the world she is a crescent; and over a hill that rises beyond its edge, and over anybody */, late = o.time - this.lastT, jump = this.glass < 0 || Math.abs(late) > 0.3; this.glass = jump ? want : damp(this.glass, want, 12, late); this.lastT = o.time; { const v = Math.max(this.needs(w, cam, m), 0.75 * smooth(0.25, 0.7, land)); this.veil = jump ? v : damp(this.veil, v, 5, late); }
    this.ease = damp(this.ease, w.still > 2.4 && !w.moon.held && m.front ? this.met : 0, jump ? 1e9 : w.still > 2.4 ? 1.8 : 9, Math.max(1e-3, late)); let dark = 0;
    if (w.sun?.scorch) { // The sun hangs in the same sky as she does, so to stand before it is to cover it.
      const s = this.disc(w, cam, w.sun.dir), asp = cam.proj[5] / cam.proj[0], g = this.sunGlass = damp(this.sunGlass, s.front ? smooth(0, 0.4, s.over) : 0, jump ? 1e9 : 9, Math.max(1e-3, o.dt)); s.r *= lerp(0.4, 0.22, g);
      // It goes in behind her limb just when it is put out below. Until then an edge of it stands out, on the side where she has yet to go; for that it is drawn a few pixels off its place, at any distance from the middle of her but the last quarter of the way as good as none.
      const a = angle(w.moon.dir, w.sun.dir) / this.full(w), c = 1 - (0.95 * s.r) / m.r, d = Math.hypot((s.x - m.x) * asp, s.y - m.y) / m.r, to = lerp(Math.min(1.4, a) * c + 0.2 * smooth(1, 1.06, a) /* (and the last of it goes in at a step: as long as it does not count yet there is a rim nobody can miss) */, d, smooth(1, 3, a)); if (m.w > 0 && s.w > 0 && a < 3 && d > 1e-3) { s.x = m.x + ((s.x - m.x) * to) / d; s.y = m.y + ((s.y - m.y) * to) / d; }
      // Before the world it is no more than a glint, and none at all where it would lie on somebody or on the mark of a lamp: what matters there is the ground, and the shade on it.
      let clear = 1; if (g > 0) { const near = (p: V3, h: number) => { const q = this.project(cam, scale(p, h)); if (q.w > 0) clear = Math.min(clear, smooth(20 * this.px, 52 * this.px, Math.hypot((q.x - s.x) * asp, q.y - s.y) * half - s.r * half)); }; for (const e of w.walkers) near(e.pos, R + e.alt + 0.4); for (const l of w.lamps) if (!l.lit) near(l.at, R + l.ground + 0.5); clear = lerp(1, clear, g); }
      // Covered, it is gone but for its paper-white crown, which stands out all round her, before the sky and before the world; and she is one dark disc in the midst of it, before the world as before the sky; and only what has to be seen behind her makes glass of her again.
      const on = s.w > 0 && m.w > 0 && !o.hideMoon ? 1 - smooth(0.94, 1, a) : 0; dark = on;
      if (s.w > 0) { add(); S.halo(s, 5, C.light, 0.42 * (1 - g) * (1 - on), 0.1, 0); over(); S.sun(s, s.r * half, 0, C.sun, C.moon, line * lerp(1, 0.8, g), (1 - on * this.glass) * lerp(1, 0.8, g) * clear); }
      if (on > 0) { const c = { ...m, r: m.r * lerp(0.48, 0.79, on) }; add(); S.halo(m, 2.8, C.light, 1.5 * on * (1 - 0.8 * this.glass), 0.3, 0); over(); S.sun(c, c.r * half, 2, C.foam, C.foam, line, 1 - 0.45 * this.veil * this.glass); }
    }
    if (!o.hideMoon && m.w > 0) {
      if (dark) for (let i = 0; i < holes; i++) this.holes[i * 4 + 3] *= 1 - dark * (1 - this.veil);
      // Once the place under her has gone round the edge of the world she is behind it, and must look it at a glance: darker, bluer and flat, with the world's own air before her, no light about her and none on the sea.
      const px = m.r * half, face = this.face(cam, m), g = this.glass * (1 - dark * (1 - this.veil)), wane = this.wane(cam, m, g, late, jump), far = this.far, there = 1 - 0.58 * this.ease * g, dim = P.dim, tone = (c: number[], k: number[]) => c.map((v, i) => v * lerp(1, k[i] * (1 - (i > 1 ? 0.55 : 0.75) * dim), far));
      if (!m.front && m.over > 0 && !w.complete) { // behind the world: the place where she is, in a broken line. Out at sea it reads as what it is; drawn round an islet, or close to, as if something there had been picked out, so there it stands back
        this.shore = damp(this.shore, Math.max(this.land(w, cam, m, false), smooth(0.5, 0.8, cam.zoom)), jump ? 1e9 : 6, Math.max(1e-3, late)); over(); gl.depthFunc(gl.GREATER); S.moon(m, px, { glass: 1, col: C.moon, sea: C.mare, rim: C.moon, face, line, dash: 26, holes, hole: this.holes, a: lerp(0.48, 0.72, day) * smooth(0, 0.25, m.over) * (1 - 0.62 * this.shore) }); gl.depthFunc(gl.LESS); }
      add(); S.halo(m, lerp(3.4, 2.3, far), C.moon, lerp(0.34, 0.13, day) * (1 - g * 0.6) * (1 - 0.92 * far) * (1 + (o.pulse ?? 0) * 0.5) * close * there * (1 - dark), -1 / lerp(3.4, 2.3, far) /* (from her limb outward: what is clear of her must be clear) */, 0.05 * (1 - day) * (1 - far)); over();
      const col = dark ? C.moon.map((c, i) => lerp(c, C.shade[i] * 0.5, 0.95 * dark)) : C.moon, sea = dark ? C.mare.map((c, i) => lerp(c, C.shade[i] * 0.3, 0.95 * dark)) : C.mare;
      S.moon(m, px, { glass: 0, pulse: o.pulse ?? 0, col: tone(col, [0.22, 0.32, 0.52]), sea: tone(sea, [0.26, 0.37, 0.56]), far, air: 1 - 0.8 * dim, inv: cam.inv, sky: C, rim: C.moon, face, line, a: close * there, tint: 0.09, holes: m.front ? holes : 0, hole: this.holes, wane: g > 0.001 ? wane : undefined, bold: Math.max(0.7 * day, 0.45 * far /* (or she would be lost in a pale sky) */, smooth(0, 0.4, g)) + day * g, etch: 0.06 });
    }
    const T = this.planet.pull * (o.hideMoon || (w.complete && w.def.id === 'perigee') ? 0 : 1); { const h = this.under(w, w.moon.dir); this.foot = jump || T < 0.01 ? h : damp(this.foot, h, 9, late); } if (T > 0.01) this.plumb(w, cam, w.moon.dir, w.moon.near, m, this.foot, C.foam, T, o.time);
    const G = this.ghost; if (G && G.a > 0.004) {
      const near = clamp(G.near ?? w.moon.near, 0, 1), d = this.disc(w, cam, G.dir, near), a = G.a * (0.86 + 0.14 * Math.sin(o.time * 2.6)), from = G.from === undefined ? w.moon.dir : G.from, [l, to] = this.outward(cam, d), g = d.front ? smooth(0, 0.7, d.over) : 0, turn = l < 0.2 ? 2.4 : to, big = { glass: 1, col: C.hint, sea: C.hint, rim: C.hint, face: this.face(cam, d), line: line * 1.5, tint: 0.24, twin: 1 }; over();
      if (from) { const t = angle(from, G.dir), n = clamp(Math.round(t / 0.085), 0, 42), f = this.disc(w, cam, from); if (n > 1) for (const back of [true, false]) { gl.depthFunc(back ? gl.GREATER : gl.LEQUAL); S.beads(from, w.moonR, f, G.dir, this.shell(w, near), d, n, this.fx.calm ? 0.5 : (o.time * 0.33) % 1, 3.3 * this.px, C.hint, G.a * (back ? 0.38 : 1)); } }
      if (d.w > 0) { gl.depthFunc(gl.GREATER); S.moon(d, d.r * half, { ...big, dash: 20, a: a * 0.55 }); gl.depthFunc(gl.LEQUAL); add(); S.halo(d, 1.7, C.lamp, 0.34 * a * (1 - day * 0.6), 0.55, 0); over(); S.moon(d, d.r * half, { ...big, a, ...(g > 0 ? { glass: lerp(1, 0.4, g), sea: C.hint.map((c) => c * lerp(1, 0.55, g)), tint: lerp(0.24, 0.1, g), etch: 0.2 * g, wane: [Math.cos(turn), Math.sin(turn), NIGHT, WIPE] } : {}) }); } // (over the world she is shown as she would be there: a crescent)
      gl.depthFunc(gl.LESS);
    }
    if (G && G.a > 0.004) { const near = clamp(G.near ?? w.moon.near, 0, 1); this.plumb(w, cam, G.dir, near, this.disc(w, cam, G.dir, near), this.under(w, G.dir), C.hint, G.a * 0.6 /* quieter than the way she is to go, which runs beside it in the same colour */, o.time); }
    if (this.ghostTarget) { // a ring round the thing the help is about, seen even through a hill; broken when it is on the far side
      const t = this.ghostTarget, lamp = w.lamps.find((l) => dot(l.at, t) > 0.99999), c = this.project(cam, scale(t, Math.max(lamp ? R + lamp.ground + Math.max(0.3, FLAME_Y[lamp.kind] ?? 0.3) : this.stand(w, t) + 0.3, R + w.water.surfaceAt(t)))); // (a lamp is ringed at its flame, where its own mark is: the lighthouse at the top)
      if (c.w > 0) { const r = Math.max((21 * this.px) / half, (0.72 * cam.proj[5]) / c.w) * (1 + 0.07 * Math.sin(o.time * 4)), d = { ...c, r }, ring = { glass: 1, col: C.hint, sea: C.hint, rim: C.hint, face: this.faceM, line: line * 1.35, tint: 0.1, twin: 1 }; over(); gl.depthFunc(gl.ALWAYS); S.moon(d, r * half, dot(t, cam.eye) > R * 0.96 ? ring : { ...ring, dash: 12, a: 0.6 }); gl.depthFunc(gl.LESS); }
    }
  }
  private sunGlass = 0;
  /** Where to look for people when the keyline is cut: canvas pixels. Strongest from far off, when they are a few specks of colour; close to, their own ink will do. */
  private people(w: World, cam: Camera) {
    const W = this.canvas.width, H = this.canvas.height, out: number[][] = []; for (const e of w.walkers) { const c = this.project(cam, scale(e.pos, R + e.alt + 0.35)); if (c.w <= 0) continue;
      const unit = (cam.proj[5] / c.w) * H * 0.5, tall = (0.62 * unit * (this.post.h / this.px)) / H; out.push([(c.x * 0.5 + 0.5) * W, (c.y * 0.5 + 0.5) * H, unit * 1.3 + 12, lerp(0.84, 0.08, smooth(34, 130, tall))]); } return out;
  }
}
