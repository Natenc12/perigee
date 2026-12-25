// Procedural modelling kit + instanced batches. Every object in the game is built from these few chisels.
// Local space: +Y up, +Z forward, 1 unit = 1 world unit (Ebba is ~0.62 tall; a doorway ~0.5; planet radius 10).
import { M4, V3, cross, fbm, mul4, norm, smooth, sub, trs, xform, TAU } from '../core/math.ts';
import { GL, Prog, buffer, program } from './gl.ts';
import { FRAME, LIGHT, NOISE } from './glsl.ts';
import { ALPHA } from './post.ts';

export type Col = string | [number, number, number];
const hex = (c: Col): [number, number, number] => { if (typeof c !== 'string') return c; const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export interface Opt {
  at?: V3; rot?: V3; scale?: V3 | number; color?: Col;
  /** 0..1: how much this part glows when the instance's glow is 1 (windows, flames) */ emit?: number;
  /** 0..1 wind sway weight (or a function of local y) */ sway?: number | ((y: number) => number);
  /** smooth normals instead of facets */ smooth?: boolean;
  /** second colour toward the top: printed gradation */ top?: Col;
  /** a leaf: one sheet, lit the same from both sides, so that its back is never a dark hole in the plant */ leaf?: boolean;
}
/** The carver's patience. Every model is cut at several finenesses by the same builder: while one is being cut, `eps` is how far (in its own units) the
 *  surface may stray from the drawing. Nobody needs the thirty-second side of a button seen across the sea. 0 = exactly as drawn. */
export const cut = { eps: 0 };
/** Sides a round thing of radius r needs so that its flats stay within `cut.eps`: never more than drawn, never fewer than `least`. */
export const sides = (n: number, r: number, least = 4) => (cut.eps <= 0 || n <= least ? n : Math.max(least, Math.min(n, Math.ceil(Math.PI / Math.acos(1 - Math.min(0.9, cut.eps / Math.max(r, 1e-5)))))));
/** For a part modelled at another size than it is drawn: `unit` is what its own 1 usually becomes in the world, so that errors are measured where they are seen. */
export const drawnAt = (unit: number, f: () => Mesh): (() => Mesh) => Object.assign(f, { unit });
/** Triangle soup builder. All primitives append; `merge` nests. */
export class Mesh {
  p: number[] = []; /** and, fourth, the sway: below zero on a leaf */ n: number[] = []; c: number[] = [];
  get count() { return this.p.length / 3; }
  private emitTris(P: V3[], F: number[][], o: Opt, N?: V3[]) {
    const m = trs(o.at ?? [0, 0, 0], o.rot, o.scale ?? 1), col = hex(o.color ?? '#ffffff'), top = o.top ? hex(o.top) : null, e = (o.emit ?? 0) * 255;
    let y0 = 1e9, y1 = -1e9; for (const p of P) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const W = P.map((p) => xform(m, p)); let SN: V3[] | null = null;
    if (cut.eps > 0) { // splinters, and lines too thin to print
      const lo = [9, 9, 9], hi = [-9, -9, -9]; let A = 0; for (const p of W) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } const D = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); if (D < cut.eps * 1.5) return this;
      if (F.length < 7) { for (const f of F) for (let k = 1; k + 1 < f.length; k++) A += Math.hypot(...cross(sub(W[f[k]], W[f[0]]), sub(W[f[k + 1]], W[f[0]]))) / 2; if (A < D * cut.eps * 0.85) return this; }
    }
    if (o.smooth) { if (N) SN = N.map((n) => nxf(m, n)); else { SN = W.map(() => [0, 0, 0] as V3); for (const f of F) for (let k = 1; k + 1 < f.length; k++) { const x = cross(sub(W[f[k]], W[f[0]]), sub(W[f[k + 1]], W[f[0]])); for (const i of [f[0], f[k], f[k + 1]]) { SN[i][0] += x[0]; SN[i][1] += x[1]; SN[i][2] += x[2]; } } SN = SN.map(norm); } }
    for (const f of F) for (let k = 1; k + 1 < f.length; k++) {
      const t = [f[0], f[k], f[k + 1]], fn = norm(cross(sub(W[t[1]], W[t[0]]), sub(W[t[2]], W[t[0]])));
      for (const i of t) { const n = SN ? SN[i] : fn, h = y1 > y0 ? (P[i][1] - y0) / (y1 - y0) : 0, s = typeof o.sway === 'function' ? o.sway(W[i][1]) : o.sway ?? 0; this.p.push(...W[i]); this.n.push(n[0] * 127, n[1] * 127, n[2] * 127, o.leaf ? -Math.max(1, Math.min(1, s) * 127) : Math.min(1, s) * 127); const q = top ? [0, 1, 2].map((a) => col[a] + (top[a] - col[a]) * h) : col; this.c.push(q[0], q[1], q[2], e); }
    }
    return this;
  }
  /** Arbitrary polygon faces (counter-clockwise from outside). */
  poly(points: V3[], faces: number[][], o: Opt = {}) { return this.emitTris(points, faces, o); }
  /** Box standing on y=0 (pass `at` to move). taper scales the top. */
  box(w: number, h: number, d: number, o: Opt & { taper?: number | [number, number]; center?: boolean } = {}) {
    const t = o.taper ?? 1, [tx, tz] = typeof t === 'number' ? [t, t] : t, a = w / 2, b = d / 2, y = o.center ? -h / 2 : 0;
    return this.emitTris([[-a, y, -b], [a, y, -b], [a, y, b], [-a, y, b], [-a * tx, y + h, -b * tz], [a * tx, y + h, -b * tz], [a * tx, y + h, b * tz], [-a * tx, y + h, b * tz]], [[0, 1, 2, 3], [7, 6, 5, 4], [3, 2, 6, 7], [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4]], o);
  }
  /** Surface of revolution from [radius, y] pairs, bottom to top. seg = sides. arc<1 leaves it open. */
  lathe(profile: [number, number][], seg = 10, o: Opt & { wobble?: number; seed?: number } = {}) {
    const P: V3[] = [], F: number[][] = [], n = profile.length; seg = sides(seg, Math.max(...profile.map((q) => q[0])));
    for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, w = o.wobble ? 1 + o.wobble * fbm(Math.cos(a) * 1.7 + (o.seed ?? 0), profile[j][1] * 3, Math.sin(a) * 1.7, 2) : 1; P.push([Math.sin(a) * profile[j][0] * w, profile[j][1], Math.cos(a) * profile[j][0] * w]); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg); if (profile[j][0] < 1e-6) F.push([a, b + seg, a + seg]); else if (profile[j + 1][0] < 1e-6) F.push([a, b, a + seg]); else F.push([a, b, b + seg, a + seg]); }
    if (profile[0][0] > 1e-6) F.push(Array.from({ length: seg }, (_, i) => seg - 1 - i)); if (profile[n - 1][0] > 1e-6) F.push(Array.from({ length: seg }, (_, i) => (n - 1) * seg + i));
    return this.emitTris(P, F, o);
  }
  cyl(r0: number, r1: number, h: number, seg = 8, o: Opt = {}) { return this.lathe([[r0, 0], [r1, h]], seg, o); }
  cone(r: number, h: number, seg = 8, o: Opt = {}) { return this.lathe([[r, 0], [0, h]], seg, o); }
  /** Lumpy ball centred on the origin. noise 0 = sphere. */
  ball(r: number | V3, o: Opt & { seg?: number; noise?: number; seed?: number; freq?: number } = {}) {
    const R = typeof r === 'number' ? [r, r, r] : r, S = sides(o.seg ?? 8, Math.max(R[0], R[2]) * (typeof o.scale === 'number' ? o.scale : 1), 5), H = Math.max(4, Math.round(S * 0.6)), P: V3[] = [], F: number[][] = [];
    const add = (x: number, y: number, z: number) => { const k = o.noise ? 1 + o.noise * fbm(x * (o.freq ?? 1.6) + (o.seed ?? 0) * 7.3, y * (o.freq ?? 1.6), z * (o.freq ?? 1.6), 2) : 1; P.push([x * R[0] * k, y * R[1] * k, z * R[2] * k]); };
    add(0, -1, 0); for (let j = 1; j < H; j++) for (let i = 0; i < S; i++) { const t = (j / H) * Math.PI, a = (i / S) * TAU + (j & 1) * 0.3; add(Math.sin(t) * Math.sin(a), -Math.cos(t), Math.sin(t) * Math.cos(a)); } add(0, 1, 0);
    const id = (j: number, i: number) => 1 + (j - 1) * S + (i % S);
    for (let i = 0; i < S; i++) { F.push([0, id(1, i + 1), id(1, i)]); F.push([P.length - 1, id(H - 1, i), id(H - 1, i + 1)]); for (let j = 1; j < H - 1; j++) F.push([id(j, i), id(j, i + 1), id(j + 1, i + 1), id(j + 1, i)]); }
    return this.emitTris(P, F, o);
  }
  /** Tube through points with radius per point (or constant). */
  tube(pts: V3[], r: number | number[], seg = 6, o: Opt = {}) {
    const P: V3[] = [], F: number[][] = []; let u: V3 = [0, 0, 1]; seg = sides(seg, typeof r === 'number' ? r : Math.max(...r), 3);
    pts.forEach((p, k) => { const t = norm(sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)])); let x = cross(u, t); if (Math.hypot(...x) < 1e-3) x = cross([1, 0, 0], t); x = norm(x); const y = cross(t, x); u = y; const rr = typeof r === 'number' ? r : r[k]; for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, c = Math.cos(a) * rr, s = Math.sin(a) * rr; P.push([p[0] + x[0] * c + y[0] * s, p[1] + x[1] * c + y[1] * s, p[2] + x[2] * c + y[2] * s]); } });
    for (let k = 0; k < pts.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * seg + i, b = k * seg + ((i + 1) % seg); F.push([a, b, b + seg, a + seg]); }
    F.push(Array.from({ length: seg }, (_, i) => seg - 1 - i), Array.from({ length: seg }, (_, i) => (pts.length - 1) * seg + i));
    return this.emitTris(P, F, o);
  }
  /** Extrude a 2D outline (x,y; counter-clockwise) along z by depth, centred. Convex or gently concave outlines only. */
  extrude(outline: [number, number][], depth: number, o: Opt = {}) {
    const n = outline.length, P: V3[] = [...outline.map(([x, y]) => [x, y, depth / 2] as V3), ...outline.map(([x, y]) => [x, y, -depth / 2] as V3)], F: number[][] = [Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => 2 * n - 1 - i)];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([i, i + n, j + n, j]); }
    return this.emitTris(P, F, o);
  }
  /** Pitched roof with overhang, ridge along x, base at y=0, gently flared eaves when `flare` > 0. */
  gable(w: number, h: number, d: number, o: Opt & { flare?: number; thick?: number } = {}) {
    const a = w / 2, b = d / 2, f = o.flare ?? 0, t = o.thick ?? 0.03, mid = h * (0.42 - f * 0.5);
    const S: [number, number][] = [[b, -0.02], [b * 0.5, mid], [0, h], [-b * 0.5, mid], [-b, -0.02]], P: V3[] = [], F: number[][] = [];
    for (const x of [-a, a]) { for (const [z, y] of S) P.push([x, y, z]); for (const [z, y] of S) P.push([x, y - t, z]); }
    for (let i = 0; i < 4; i++) { F.push([i, i + 10, i + 11, i + 1].slice(), [i + 5, i + 6, i + 16, i + 15]); F.push([i, i + 1, i + 6, i + 5], [i + 10, i + 15, i + 16, i + 11]); }
    F.push([0, 5, 15, 10], [4, 14, 19, 9]); return this.emitTris(P, F, o);
  }
  merge(m: Mesh, at: M4 | Opt = {}) {
    const x = at instanceof Float32Array ? at : trs(at.at ?? [0, 0, 0], at.rot, at.scale ?? 1);
    for (let i = 0; i < m.count; i++) { this.p.push(...xform(x, [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]])); const n = nxf(x, [m.n[i * 4], m.n[i * 4 + 1], m.n[i * 4 + 2]]); this.n.push(n[0] * 127, n[1] * 127, n[2] * 127, m.n[i * 4 + 3]); }
    for (const c of m.c) this.c.push(c); return this;
  }
}
const nxf = (m: M4, n: V3): V3 => { const sx = m[0] ** 2 + m[1] ** 2 + m[2] ** 2, sy = m[4] ** 2 + m[5] ** 2 + m[6] ** 2, sz = m[8] ** 2 + m[9] ** 2 + m[10] ** 2; return norm(xform(m, [n[0] / sx, n[1] / sy, n[2] / sz], 0)); };

const VS = (depth: boolean) => `${FRAME}
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aNor; layout(location=2) in vec4 aCol;
layout(location=3) in vec4 m0; layout(location=4) in vec4 m1; layout(location=5) in vec4 m2; layout(location=6) in vec4 aTint;
out vec3 vP,vN; out vec4 vC; flat out vec4 vTint; flat out float vLeaf;
void main(){ vec3 p=vec3(dot(m0,vec4(aPos,1.)),dot(m1,vec4(aPos,1.)),dot(m2,vec4(aPos,1.))); vec3 n=vec3(dot(m0.xyz,aNor.xyz),dot(m1.xyz,aNor.xyz),dot(m2.xyz,aNor.xyz));
  float w=abs(aNor.w); vLeaf=aNor.w<0.?1.:0.; if(w>0.){ vec3 up=normalize(p); vec3 s=normalize(cross(up,vec3(.3,1.,.2))); float g=sin(T*1.6+dot(p,vec3(1.3,2.1,1.7)))+.5*sin(T*3.7+dot(p,vec3(3.1,.7,2.9))); p+=s*g*w*.045*uTime.w; }
  vP=p; vN=n; vC=aCol; vTint=aTint; gl_Position=${depth ? 'uShadow' : 'uVP'}*vec4(p,1.); }`;
/** People (instances pushed with a glow below zero) are lit like everything else but for two things: the night's blue may not drain their colours, and lamplight,
 *  however near, gives them brightness and only two fifths of its hue. So a red coat stays red beside a lantern, and an eye stays a dark mark in a face. */
const FS = `${FRAME}${NOISE}${LIGHT}
in vec3 vP,vN; in vec4 vC; flat in vec4 vTint; flat in float vLeaf; layout(location=0) out vec4 o;
vec3 shadeFigure(vec3 alb,vec3 p,vec3 n,float g){
  const vec3 Y=vec3(.2126,.7152,.0722); vec3 L=keyDir(), up=normalize(p); float macro=dot(up,L), sh=shadowAt(p,n)*eclipseAt(p);
  float t=tone(max(0.,(dot(n,L)+.3)/1.3)*smoothstep(-.42,.35,macro)*mix(.55,1.,sh),g)*mix(.35,1.,sh);
  vec3 fill=mix(uFill.rgb,vec3(dot(uFill.rgb,Y)*1.15),.45)*uFill.w*(.60+.45*dot(n,up))*(1.+.75*(1.-smoothstep(-.35,.45,macro)));
  vec3 lit=alb*(uLightCol.rgb*uLightCol.w*t*1.25+fill); lit=mix(lit,lit*uShade.rgb*3.2,(1.-t)*.18);
  vec3 l=lamps(p,n,.35); float k=dot(l,Y); return lit+alb*mix(vec3(k*1.15),l,.4)/(1.+.45*k);
}
void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing&&vLeaf<.5) n=-n; vec3 a=pow(vC.rgb,vec3(2.2))*vTint.rgb; float g=vn(vP*17.); bool who=vTint.a<0.;
  vec3 c=who?shadeFigure(a,vP,n,g):shadeSurface(a,vP,n,.30,g);
  if(vTint.a<-1.5) c=max(c,a*vec3(1.,.88,.80)*(.12+.30*max(0.,dot(n,normalize(uEye.xyz-vP))))); // (a face stays a face with the lamp behind it: whoever looks at her is the moon)
  float e=vC.a*abs(vTint.a); c=mix(c,a*(1.2+e*1.6),clamp(e,0.,1.)); o=vec4(c,who?float(${ALPHA.person}):float(${ALPHA.thing})); }`;

export const FLOATS = 16;
/** What the levels of detail are cut to, world units per unit scale. The last is about one texel of the shadow map, and what shadows are always cast from. */
const FINE = [0.0005, 0.0015, 0.0032, 0.0105], COARSE = FINE.length - 1;
interface Level { vao: WebGLVertexArrayObject; bufs: WebGLBuffer[]; count: number; /** first instance its attributes point at */ off: number }
interface Kind { name: string; lv: (Level | undefined)[]; inst: WebGLBuffer; cap: number; data: Float32Array; n: number; /** bounding radius */ r: number; /** see drawnAt */ unit: number; /** level wanted / drawn */ lod: number;
  /** instances in view, first of those that cast a shadow anyone can see, and how many do */ seen: number; from: number; cast: number;
  /** what never moves, worked out once; and whether nothing else was pushed this frame */ still: Still | null; only: boolean }
/** The fixed instances of a kind as they were set down. For each: size, reach, height, and cosine and sine of how far beyond the edge of the world it still shows. `at`: which run each lies in now, in the buffer that was last sent (`sent`). */
interface Still { src: number[]; n: number; r: number; core: number; d: Float32Array; a: Float32Array; at: Uint8Array; sent: boolean }
/** Where the eye is this frame, for leaving out what it cannot see and choosing how finely to draw the rest. */
export interface View { vp: M4; eye: V3; /** toward the light that casts shadows */ key: V3; /** nothing solid lies deeper than this radius */ core: number; /** pixels per unit at distance 1 */ px: number; /** allowed error, pixels */ tol: number }
/** Instanced drawing for every mesh kind. `statics` persist until clear(); dynamic pushes are reset each frame. */
export class Batches {
  private p: Prog; private dp: Prog; private kinds = new Map<string, Kind>(); private fixed = new Map<string, number[]>(); private missing = new Set<string>(); private eye: View | null = null; private tmp = new Float32Array(64 * FLOATS); private key = new Uint8Array(64);
  constructor(private gl: GL, private lib: Record<string, () => Mesh>) { this.p = program(gl, VS(false), FS, 'props'); this.dp = program(gl, VS(true), 'out vec4 o; void main(){o=vec4(1);}', 'props depth'); }
  has(kind: string) { return kind in this.lib; }
  private kind(name: string): Kind | null {
    let k = this.kinds.get(name); if (k) return k; if (!this.lib[name]) { if (!this.missing.has(name)) { this.missing.add(name); console.warn('no model:', name); } return null; }
    k = { name, lv: [], inst: buffer(this.gl, 16 * FLOATS * 4, this.gl.ARRAY_BUFFER, this.gl.DYNAMIC_DRAW), cap: 16, data: new Float32Array(16 * FLOATS), n: 0, r: 0, unit: (this.lib[name] as { unit?: number }).unit ?? 1, lod: 0, seen: 0, from: 0, cast: 0, still: null, only: false }; this.kinds.set(name, k); return k;
  }
  private white = false; /** Snow lies on whatever faces the sky, on everything an author or the planet's own dressing has put down. Say so before the first frame of a chapter. */
  set winter(on: boolean) { if (on === this.white) return; this.white = on; for (const k of this.kinds.values()) { for (const q of new Set(k.lv)) if (q) { this.gl.deleteVertexArray(q.vao); for (const b of q.bufs) this.gl.deleteBuffer(b); } k.lv = []; k.r = 0; } }
  /** Cut one level of a kind. */
  private make(k: Kind, l: number): Level {
    const gl = this.gl; cut.eps = FINE[l] / k.unit; const m = this.lib[k.name](); cut.eps = 0; if (this.white && this.fixed.has(k.name) && !WARM.test(k.name)) snowed(m); const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); if (!k.r) for (let i = 0; i < m.p.length; i += 3) k.r = Math.max(k.r, Math.hypot(m.p[i], m.p[i + 1], m.p[i + 2]));
    const bufs = [buffer(gl, new Float32Array(m.p))]; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    bufs.push(buffer(gl, new Int8Array(m.n))); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 0, 0);
    bufs.push(buffer(gl, new Uint8Array(m.c))); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribDivisor(3 + i, 1); } const q = (k.lv[l] = { vao, bufs, count: m.count, off: -1 }); this.aim(k, q, 0); gl.bindVertexArray(null); return q;
  }
  /** Point a level's instance attributes at instance `off` (WebGL has no base instance). Its vao must be bound. */
  private aim(k: Kind, q: Level, off: number) { if (q.off === off) return; q.off = off; const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, k.inst); for (let i = 0; i < 4; i++) gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS * 4, (off * FLOATS + i * 4) * 4); }
  /** The nearest level to `l` that has been cut: finer if possible. */
  private near(k: Kind, l: number): Level { for (let i = l; i >= 0; i--) if (k.lv[i]) return k.lv[i]!; for (let i = l + 1; i <= COARSE; i++) if (k.lv[i]) return k.lv[i]!; return this.make(k, l); }
  private due: string[] = [];
  /** Kinds (by the beginning of their names) that this chapter will push sooner or later, for `cutAhead`. */
  expect(starts: string[]) { this.due = Object.keys(this.lib).filter((k) => starts.some((p) => k.startsWith(p))); }
  /** Cut the usual levels of everything the chapter shows while the curtain is still down, so that no frame has to stop for it when the camera first comes close. A generator, yielding progress 0..1; a kind is cut once for the whole game. */
  *cutAhead(): Generator<number> {
    const N = [...new Set([...this.fixed.keys(), ...this.due])]; for (let i = 0; i < N.length; i++) { const k = this.kind(N[i]); if (!k) continue;
      for (const l of [1, COARSE, 2, 0]) { if (k.lv[l]) continue; if (l === 2 && k.lv[1]!.count === k.lv[COARSE]!.count) { k.lv[2] = k.lv[1]; continue; } this.make(k, l); yield (i + 1) / N.length; } } // (the finest too: the first look from close by would otherwise stop for each part of a face)
  }
  /** Say so when a kind's fixed instances are edited in place while the chapter runs: the others are looked at once and never again. */
  living(...kinds: string[]) { for (const k of kinds) this.alive.add(k); }
  private alive = new Set<string>();
  begin() {
    for (const k of this.kinds.values()) { k.n = 0; k.only = false; } for (const [name, a] of this.fixed) { const k = this.kind(name); if (!k) continue; const n = a.length / FLOATS;
      if (this.alive.has(name)) { this.reserve(k, n); k.data.set(a, 0); k.n = n; continue; }
      if (k.still?.src !== a || k.still.n !== n) k.still = { src: a, n, r: -1, core: 0, d: Float32Array.from(a), a: new Float32Array(n * 5), at: new Uint8Array(n), sent: false }; k.n = n; k.only = true; }
  }
  /** Something is added to what stands there: this kind is laid out anew every frame. */
  private mix(k: Kind) { k.only = false; k.still!.sent = false; this.reserve(k, k.n + 1); k.data.set(k.still!.d, 0); }
  private reserve(k: Kind, n: number) { if (n * FLOATS > k.data.length) { const d = new Float32Array(Math.max(n * FLOATS, k.data.length * 2)); d.set(k.data); k.data = d; } }
  /** Draw `kind` this frame. tint is linear RGB multiplier, glow scales emissive parts; below zero it also says that this is part of a person (−2: her head, see FS). */
  push(kind: string, m: M4, tint: ArrayLike<number> = WHITE, glow = 1) { const k = this.kind(kind); if (!k) return; if (k.only) this.mix(k); this.reserve(k, k.n + 1); pack(k.data, k.n++ * FLOATS, m, tint, glow); }
  addStatic(kind: string, m: M4, tint: ArrayLike<number> = WHITE, glow = 1) { let a = this.fixed.get(kind); if (!a) this.fixed.set(kind, (a = [])); const o = a.length; a.length += FLOATS; pack(a, o, m, tint, glow); }
  clear() { this.fixed.clear(); this.alive.clear(); for (const k of this.kinds.values()) k.still = null; }
  /** Tell the batches where the eye is; call between begin() and upload(). Without it everything is drawn, as finely as it was made. */
  look(v: View) { this.eye = v; }
  /** Put the instances in the order [seen only | seen and casting | casting only | neither], so that each pass draws one run of them; and choose the level. */
  private sort(k: Kind, V: View) {
    const d = k.data, n = k.n, q = V.vp, [ex, ey, ez] = V.eye, D = Math.hypot(ex, ey, ez), rim = Math.acos(Math.min(1, V.core / D)), pl = this.planes, [lx, ly, lz] = V.key; if (this.key.length < n) this.key = new Uint8Array(n * 2); const K = this.key, N = [0, 0, 0, 0]; let near = 0; void q;
    for (let i = 0, o = 0; i < n; i++, o += FLOATS) {
      const x = d[o + 3], y = d[o + 7], z = d[o + 11], s = Math.sqrt(Math.max(d[o] * d[o] + d[o + 4] * d[o + 4] + d[o + 8] * d[o + 8], d[o + 1] * d[o + 1] + d[o + 5] * d[o + 5] + d[o + 9] * d[o + 9], d[o + 2] * d[o + 2] + d[o + 6] * d[o + 6] + d[o + 10] * d[o + 10])), r = k.r * s + 0.06, h = Math.hypot(x, y, z) || 1e-6;
      let see = 1; for (let p = 0; p < 16; p += 4) if (pl[p] * x + pl[p + 1] * y + pl[p + 2] * z + pl[p + 3] < -r) { see = 0; break; }
      if (see && h > V.core && Math.acos(Math.max(-1, (x * ex + y * ey + z * ez) / (h * D))) - r / h > rim + Math.acos(V.core / (h + r))) see = 0; // over the horizon
      const lit = x * lx + y * ly + z * lz > -0.09 * h - r && r > 0.075 ? 1 : 0; // on the night side nothing asks for a shadow, and nobody misses that of an eyelash
      if (see) near = Math.max(near, s / Math.max(1, Math.hypot(x - ex, y - ey, z - ez) - r)); const c = see ? (lit ? 1 : 0) : lit ? 2 : 3; K[i] = c; N[c]++;
    }
    k.seen = N[0] + N[1]; k.from = N[0]; k.cast = N[1] + N[2];
    if (N[0] !== n && N[1] !== n && N[2] !== n && N[3] !== n) { if (this.tmp.length < n * FLOATS) this.tmp = new Float32Array(n * 2 * FLOATS); const t = this.tmp, at = [0, N[0], N[0] + N[1], N[0] + N[1] + N[2]]; for (let i = 0; i < n; i++) { const a = at[K[i]]++ * FLOATS, o = i * FLOATS; for (let j = 0; j < FLOATS; j++) t[a + j] = d[o + j]; } d.set(t.subarray(0, n * FLOATS)); }
    if (k.seen) this.fine(k, V, near);
  }
  /** The same for a kind of which nothing moves. The answer is mostly that of the frame before: then there is nothing to lay out or to send. */
  private sortStill(k: Kind, V: View) {
    const S = k.still!, n = k.n, A = S.a, [ex, ey, ez] = V.eye, D = Math.hypot(ex, ey, ez), cr = V.core / D < 1 ? V.core / D : 1, sr = Math.sqrt(1 - cr * cr), pl = this.planes, [lx, ly, lz] = V.key, d = S.d, N = this.tally; N[0] = N[1] = N[2] = N[3] = 0; let near = 0, same = S.sent;
    if (S.r !== k.r || S.core !== V.core) { S.r = k.r; S.core = V.core; for (let i = 0, o = 0, p = 0; i < n; i++, o += FLOATS, p += 5) { const s = Math.sqrt(Math.max(d[o] * d[o] + d[o + 4] * d[o + 4] + d[o + 8] * d[o + 8], d[o + 1] * d[o + 1] + d[o + 5] * d[o + 5] + d[o + 9] * d[o + 9], d[o + 2] * d[o + 2] + d[o + 6] * d[o + 6] + d[o + 10] * d[o + 10])), r = k.r * s + 0.06, h = Math.hypot(d[o + 3], d[o + 7], d[o + 11]) || 1e-6, a = h > V.core ? r / h + Math.acos(V.core / (h + r)) : 9; A[p] = s; A[p + 1] = r; A[p + 2] = h; A[p + 3] = a < 1.57 ? Math.cos(a) : -9; A[p + 4] = a < 1.57 ? Math.sin(a) : 0; } }
    for (let i = 0, o = 0, p = 0; i < n; i++, o += FLOATS, p += 5) {
      const x = d[o + 3], y = d[o + 7], z = d[o + 11], r = A[p + 1], h = A[p + 2]; let see = 1; for (let q = 0; q < 16; q += 4) if (pl[q] * x + pl[q + 1] * y + pl[q + 2] * z + pl[q + 3] < -r) { see = 0; break; }
      if (see && x * ex + y * ey + z * ez < h * D * (cr * A[p + 3] - sr * A[p + 4])) see = 0; // over the horizon
      const lit = x * lx + y * ly + z * lz > -0.09 * h - r && r > 0.075 ? 1 : 0, c = see ? lit : lit ? 2 : 3; if (see) near = Math.max(near, A[p] / Math.max(1, Math.hypot(x - ex, y - ey, z - ez) - r)); N[c]++; if (S.at[i] !== c) { S.at[i] = c; same = false; }
    }
    k.seen = N[0] + N[1]; k.from = N[0]; k.cast = N[1] + N[2]; if (k.seen) this.fine(k, V, near); if (same) return true;
    this.reserve(k, n); const t = k.data, a0 = this.first; a0[0] = 0; a0[1] = N[0]; a0[2] = a0[1] + N[1]; a0[3] = a0[2] + N[2]; for (let i = 0; i < n; i++) { const a = a0[S.at[i]]++ * FLOATS, o = i * FLOATS; for (let j = 0; j < FLOATS; j++) t[a + j] = d[o + j]; } S.sent = true; return false;
  }
  private tally = [0, 0, 0, 0]; private first = [0, 0, 0, 0];
  /** Choose the level for a kind whose nearest instance has size over distance `near`. */
  private fine(k: Kind, V: View, near: number) { const may = (V.tol * k.unit) / (V.px * near); let l = 0; while (l < COARSE && FINE[l + 1] <= may * (l + 1 > k.lod ? 0.85 : 1.1)) l++; k.lod = l; }
  private planes = new Float32Array(16);
  upload() {
    const gl = this.gl, V = this.eye; if (V) { const q = V.vp, P = this.planes; for (let i = 0; i < 4; i++) { const s = i & 1 ? -1 : 1, c = i >> 1; for (let j = 0; j < 4; j++) P[i * 4 + j] = q[j * 4 + 3] + s * q[j * 4 + c]; const l = 1 / Math.hypot(P[i * 4], P[i * 4 + 1], P[i * 4 + 2]); for (let j = 0; j < 4; j++) P[i * 4 + j] *= l; } }
    let spare = 3; // milliseconds a frame for cutting levels that are wanted but can wait
    for (const k of this.kinds.values()) {
      if (!k.n) continue; if (!k.r) this.make(k, V ? 1 : 0); if (k.only && !V) this.mix(k); if (V && k.only && this.sortStill(k, V)) { if (spare > 0 && (!k.lv[k.lod] || !k.lv[COARSE])) spare = this.cutNow(k, spare); continue; }
      if (V) { if (!k.only) this.sort(k, V); } else { k.seen = k.cast = k.n; k.from = 0; k.lod = 0; }
      gl.bindBuffer(gl.ARRAY_BUFFER, k.inst); if (k.n > k.cap) { k.cap = k.data.length / FLOATS; gl.bufferData(gl.ARRAY_BUFFER, k.data, gl.DYNAMIC_DRAW); } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, k.data, 0, k.n * FLOATS);
      if (spare > 0 && (!k.lv[k.lod] || !k.lv[COARSE])) spare = this.cutNow(k, spare);
    }
  }
  private cutNow(k: Kind, spare: number) { const t0 = performance.now(); this.make(k, k.lv[k.lod] ? COARSE : k.lod); return spare - (performance.now() - t0); }
  draw(depth = false) {
    const gl = this.gl, p = depth ? this.dp : this.p; p.use(); if (!depth) gl.uniform1i(p.u('uShadowMap'), 0); gl.disable(gl.CULL_FACE);
    for (const k of this.kinds.values()) { const n = k.n && (depth ? k.cast : k.seen); if (!n) continue; const q = this.near(k, depth ? COARSE : k.lod); if (!q.count) continue; gl.bindVertexArray(q.vao); this.aim(k, q, depth ? k.from : 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, q.count, n); }
    gl.enable(gl.CULL_FACE);
  }
  programs() { return [this.p, this.dp]; }
}
const WHITE = [1, 1, 1];
/** What snow does not settle on: people and the living, what moves in the wind, a bed somebody keeps clear, and what is made of it already. */
const WARM = /^((child|small|youth|woman|elder|old|flora|c)_|cat|sheep|seal|gull|crab|snow|ice|starfish|shell|garden_bed|pine|birch|willow|maple|olive|bush|fern|reeds|grass|flower|heather|sunflower|moonflower|kelp|laundry)/;
/** Lay snow on a finished mesh: thick where a face looks at the sky, none where it stands, a little of what is underneath left in it so that shingles stay shingles. */
function snowed(m: Mesh) { for (let i = 0; i < m.count; i++) { const k = smooth(0.20, 0.42, m.n[i * 4 + 1] / 127) * (m.c[i * 4 + 3] > 90 ? 0 : 0.86); if (k > 0) { for (let a = 0; a < 3; a++) m.c[i * 4 + a] += ([232, 240, 247][a] - m.c[i * 4 + a]) * k; m.c[i * 4 + 3] = Math.max(m.c[i * 4 + 3], 34 * k); } } }
function pack(d: Float32Array | number[], o: number, m: M4, t: ArrayLike<number>, g: number) {
  d[o] = m[0]; d[o + 1] = m[4]; d[o + 2] = m[8]; d[o + 3] = m[12]; d[o + 4] = m[1]; d[o + 5] = m[5]; d[o + 6] = m[9]; d[o + 7] = m[13]; d[o + 8] = m[2]; d[o + 9] = m[6]; d[o + 10] = m[10]; d[o + 11] = m[14]; d[o + 12] = t[0]; d[o + 13] = t[1]; d[o + 14] = t[2]; d[o + 15] = g;
}
export { mul4 };
