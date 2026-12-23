// Procedural modelling kit + instanced batches. Every object in the game is built from these few chisels.
// Local space: +Y up, +Z forward, 1 unit = 1 world unit (Ebba is ~0.62 tall; a doorway ~0.5; planet radius 10).
import { M4, V3, cross, fbm, mul4, norm, sub, trs, xform, TAU } from '../core/math.ts';
import { GL, Prog, buffer, program } from './gl.ts';
import { FRAME, LIGHT, NOISE } from './glsl.ts';

export type Col = string | [number, number, number];
const hex = (c: Col): [number, number, number] => { if (typeof c !== 'string') return c; const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export interface Opt {
  at?: V3; rot?: V3; scale?: V3 | number; color?: Col;
  /** 0..1: how much this part glows when the instance's glow is 1 (windows, flames) */ emit?: number;
  /** 0..1 wind sway weight (or a function of local y) */ sway?: number | ((y: number) => number);
  /** smooth normals instead of facets */ smooth?: boolean;
  /** second colour toward the top: printed gradation */ top?: Col;
}
/** Triangle soup builder. All primitives append; `merge` nests. */
export class Mesh {
  p: number[] = []; n: number[] = []; c: number[] = [];
  get count() { return this.p.length / 3; }
  private emitTris(P: V3[], F: number[][], o: Opt, N?: V3[]) {
    const m = trs(o.at ?? [0, 0, 0], o.rot, o.scale ?? 1), col = hex(o.color ?? '#ffffff'), top = o.top ? hex(o.top) : null, e = (o.emit ?? 0) * 255;
    let y0 = 1e9, y1 = -1e9; for (const p of P) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const W = P.map((p) => xform(m, p)); let SN: V3[] | null = null;
    if (o.smooth) { if (N) SN = N.map((n) => nxf(m, n)); else { SN = W.map(() => [0, 0, 0] as V3); for (const f of F) for (let k = 1; k + 1 < f.length; k++) { const x = cross(sub(W[f[k]], W[f[0]]), sub(W[f[k + 1]], W[f[0]])); for (const i of [f[0], f[k], f[k + 1]]) { SN[i][0] += x[0]; SN[i][1] += x[1]; SN[i][2] += x[2]; } } SN = SN.map(norm); } }
    for (const f of F) for (let k = 1; k + 1 < f.length; k++) {
      const t = [f[0], f[k], f[k + 1]], fn = norm(cross(sub(W[t[1]], W[t[0]]), sub(W[t[2]], W[t[0]])));
      for (const i of t) { const n = SN ? SN[i] : fn, h = y1 > y0 ? (P[i][1] - y0) / (y1 - y0) : 0, s = typeof o.sway === 'function' ? o.sway(W[i][1]) : o.sway ?? 0; this.p.push(...W[i]); this.n.push(n[0] * 127, n[1] * 127, n[2] * 127, Math.min(1, s) * 127); const q = top ? [0, 1, 2].map((a) => col[a] + (top[a] - col[a]) * h) : col; this.c.push(q[0], q[1], q[2], e); }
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
    const P: V3[] = [], F: number[][] = [], n = profile.length;
    for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, w = o.wobble ? 1 + o.wobble * fbm(Math.cos(a) * 1.7 + (o.seed ?? 0), profile[j][1] * 3, Math.sin(a) * 1.7, 2) : 1; P.push([Math.sin(a) * profile[j][0] * w, profile[j][1], Math.cos(a) * profile[j][0] * w]); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg); if (profile[j][0] < 1e-6) F.push([a, b + seg, a + seg]); else if (profile[j + 1][0] < 1e-6) F.push([a, b, a + seg]); else F.push([a, b, b + seg, a + seg]); }
    if (profile[0][0] > 1e-6) F.push(Array.from({ length: seg }, (_, i) => seg - 1 - i)); if (profile[n - 1][0] > 1e-6) F.push(Array.from({ length: seg }, (_, i) => (n - 1) * seg + i));
    return this.emitTris(P, F, o);
  }
  cyl(r0: number, r1: number, h: number, seg = 8, o: Opt = {}) { return this.lathe([[r0, 0], [r1, h]], seg, o); }
  cone(r: number, h: number, seg = 8, o: Opt = {}) { return this.lathe([[r, 0], [0, h]], seg, o); }
  /** Lumpy ball centred on the origin. noise 0 = sphere. */
  ball(r: number | V3, o: Opt & { seg?: number; noise?: number; seed?: number; freq?: number } = {}) {
    const R = typeof r === 'number' ? [r, r, r] : r, S = o.seg ?? 8, H = Math.max(4, Math.round(S * 0.6)), P: V3[] = [], F: number[][] = [];
    const add = (x: number, y: number, z: number) => { const k = o.noise ? 1 + o.noise * fbm(x * (o.freq ?? 1.6) + (o.seed ?? 0) * 7.3, y * (o.freq ?? 1.6), z * (o.freq ?? 1.6), 2) : 1; P.push([x * R[0] * k, y * R[1] * k, z * R[2] * k]); };
    add(0, -1, 0); for (let j = 1; j < H; j++) for (let i = 0; i < S; i++) { const t = (j / H) * Math.PI, a = (i / S) * TAU + (j & 1) * 0.3; add(Math.sin(t) * Math.sin(a), -Math.cos(t), Math.sin(t) * Math.cos(a)); } add(0, 1, 0);
    const id = (j: number, i: number) => 1 + (j - 1) * S + (i % S);
    for (let i = 0; i < S; i++) { F.push([0, id(1, i + 1), id(1, i)]); F.push([P.length - 1, id(H - 1, i), id(H - 1, i + 1)]); for (let j = 1; j < H - 1; j++) F.push([id(j, i), id(j, i + 1), id(j + 1, i + 1), id(j + 1, i)]); }
    return this.emitTris(P, F, o);
  }
  /** Tube through points with radius per point (or constant). */
  tube(pts: V3[], r: number | number[], seg = 6, o: Opt = {}) {
    const P: V3[] = [], F: number[][] = []; let u: V3 = [0, 0, 1];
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
out vec3 vP,vN; out vec4 vC; flat out vec4 vTint;
void main(){ vec3 p=vec3(dot(m0,vec4(aPos,1.)),dot(m1,vec4(aPos,1.)),dot(m2,vec4(aPos,1.))); vec3 n=vec3(dot(m0.xyz,aNor.xyz),dot(m1.xyz,aNor.xyz),dot(m2.xyz,aNor.xyz));
  float w=max(0.,aNor.w); if(w>0.){ vec3 up=normalize(p); vec3 s=normalize(cross(up,vec3(.3,1.,.2))); float g=sin(T*1.6+dot(p,vec3(1.3,2.1,1.7)))+.5*sin(T*3.7+dot(p,vec3(3.1,.7,2.9))); p+=s*g*w*.045*uTime.w; }
  vP=p; vN=n; vC=aCol; vTint=aTint; gl_Position=${depth ? 'uShadow' : 'uVP'}*vec4(p,1.); }`;
const FS = `${FRAME}${NOISE}${LIGHT}
in vec3 vP,vN; in vec4 vC; flat in vec4 vTint; layout(location=0) out vec4 o;
void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 a=pow(vC.rgb,vec3(2.2))*vTint.rgb; float g=vn(vP*17.);
  vec3 c=shadeSurface(a,vP,n,.30,g); float e=vC.a*vTint.a; c=mix(c,a*(1.2+e*1.6),clamp(e,0.,1.)); o=vec4(c,1.); }`;

export const FLOATS = 16;
interface Kind { vao: WebGLVertexArrayObject; count: number; inst: WebGLBuffer; cap: number; data: Float32Array; n: number; r: number }
/** Instanced drawing for every mesh kind. `statics` persist until clear(); dynamic pushes are reset each frame. */
export class Batches {
  private p: Prog; private dp: Prog; private kinds = new Map<string, Kind>(); private fixed = new Map<string, number[]>(); private missing = new Set<string>();
  constructor(private gl: GL, private lib: Record<string, () => Mesh>) { this.p = program(gl, VS(false), FS, 'props'); this.dp = program(gl, VS(true), 'out vec4 o; void main(){o=vec4(1);}', 'props depth'); }
  has(kind: string) { return kind in this.lib; }
  private kind(name: string): Kind | null {
    let k = this.kinds.get(name); if (k) return k; const make = this.lib[name]; if (!make) { if (!this.missing.has(name)) { this.missing.add(name); console.warn('no model:', name); } return null; }
    const gl = this.gl, m = make(), vao = gl.createVertexArray()!; gl.bindVertexArray(vao); let r = 0; for (let i = 0; i < m.p.length; i += 3) r = Math.max(r, Math.hypot(m.p[i], m.p[i + 1], m.p[i + 2]));
    buffer(gl, new Float32Array(m.p)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    buffer(gl, new Int8Array(m.n)); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 0, 0);
    buffer(gl, new Uint8Array(m.c)); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    const inst = buffer(gl, 16 * FLOATS * 4, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
    gl.bindVertexArray(null); k = { vao, count: m.count, inst, cap: 16, data: new Float32Array(16 * FLOATS), n: 0, r }; this.kinds.set(name, k); return k;
  }
  begin() { for (const [name, k] of this.kinds) { k.n = 0; void name; } for (const [name, a] of this.fixed) { const k = this.kind(name); if (!k) continue; this.reserve(k, a.length / FLOATS); k.data.set(a, 0); k.n = a.length / FLOATS; } }
  private reserve(k: Kind, n: number) { if (n * FLOATS > k.data.length) { const d = new Float32Array(Math.max(n * FLOATS, k.data.length * 2)); d.set(k.data); k.data = d; } }
  /** Draw `kind` this frame. tint is linear RGB multiplier, glow scales emissive parts. */
  push(kind: string, m: M4, tint: ArrayLike<number> = WHITE, glow = 1) { const k = this.kind(kind); if (!k) return; this.reserve(k, k.n + 1); pack(k.data, k.n++ * FLOATS, m, tint, glow); }
  addStatic(kind: string, m: M4, tint: ArrayLike<number> = WHITE, glow = 1) { let a = this.fixed.get(kind); if (!a) this.fixed.set(kind, (a = [])); const o = a.length; a.length += FLOATS; pack(a, o, m, tint, glow); }
  clear() { this.fixed.clear(); }
  upload() { const gl = this.gl; for (const k of this.kinds.values()) { if (!k.n) continue; gl.bindBuffer(gl.ARRAY_BUFFER, k.inst); if (k.n > k.cap) { k.cap = k.data.length / FLOATS; gl.bufferData(gl.ARRAY_BUFFER, k.data, gl.DYNAMIC_DRAW); } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, k.data, 0, k.n * FLOATS); } }
  draw(depth = false) { const gl = this.gl, p = depth ? this.dp : this.p; p.use(); if (!depth) gl.uniform1i(p.u('uShadowMap'), 0); gl.disable(gl.CULL_FACE); for (const k of this.kinds.values()) if (k.n) { gl.bindVertexArray(k.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, k.count, k.n); } gl.enable(gl.CULL_FACE); }
  programs() { return [this.p, this.dp]; }
}
const WHITE = [1, 1, 1];
function pack(d: Float32Array | number[], o: number, m: M4, t: ArrayLike<number>, g: number) {
  d[o] = m[0]; d[o + 1] = m[4]; d[o + 2] = m[8]; d[o + 3] = m[12]; d[o + 4] = m[1]; d[o + 5] = m[5]; d[o + 6] = m[9]; d[o + 7] = m[13]; d[o + 8] = m[2]; d[o + 9] = m[6]; d[o + 10] = m[10]; d[o + 11] = m[14]; d[o + 12] = t[0]; d[o + 13] = t[1]; d[o + 14] = t[2]; d[o + 15] = g;
}
export { mul4 };
