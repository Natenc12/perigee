// Turns world state into the moving cast: people, lamps, boats, pontoons, moon-blossom, gates and the whale.
import { R, cellAt } from '../core/grid.ts';
import { DEG, M4, TAU, V3, add, angle, clamp, cross, damp, dot, frame, len, lerp, mad, mix3, mul4, noise3, norm, rotate, sat, scale, slerp, smooth, sub, tangent, trs, xform } from '../core/math.ts';
import type { GameEvent } from '../sim/types.ts';
import type { Bloom, Boat, Lamp, Raft, Sluice, Walker, Whale, World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { cotOf } from './dress.ts';
import { GL, Prog, buffer, program } from './gl.ts';
import { FRAME, NOISE } from './glsl.ts';
import { Spring, basis, bone, ease, into, pop } from './models/cast-kit.ts';
import { Figure, Seat, Stage, cutOf, scoop } from './models/cast-rig.ts';
import { FLAME_Y, HEARTH_Y, SLATS, WHEEL, boatLid } from './models/cast-things.ts';
import { EYE, HEAD_Z, SLICES, SPINE, axisY, backY, eyeAt, hideAt } from './models/cast-whale.ts';
import type { FrameOpts, Renderer } from './renderer.ts';

// A flame: a wet brush-stroke of light standing on its wick, always facing the eye.
const FLAME_VS = `${FRAME} uniform vec4 uAt; uniform vec3 uUp; out vec2 q; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; q=p; vec3 V=normalize(uEye.xyz-uAt.xyz), x=normalize(cross(uUp,V)); vec3 y=normalize(mix(cross(V,x),uUp,.6)); vec3 w=uAt.xyz+V*min(uAt.w*2.6,.10)+(x*p.x*.62+y*(p.y*1.25+.2))*uAt.w; gl_Position=uVP*vec4(w,1.); }`;
const FLAME_FS = `${FRAME}${NOISE} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uCol; uniform float uSeed; void main(){ float y=q.y*.5+.5; float sway=(vn2(vec2(T*2.7+uSeed*7.,y*1.4-T*1.9))-.5)*.75*y; float w=.62*sqrt(max(0.,y*1.05))*pow(max(0.,1.-y),.62)*1.45; float d=abs(q.x-sway)/max(w,.001); float a=smoothstep(1.,.55,d)*step(0.,y); float core=smoothstep(.75,.1,d)*smoothstep(.95,.25,y); o=vec4((uCol.rgb*1.5*a+vec3(1.,.93,.74)*core*1.1)*uCol.a,0.); }`;
// The mark left where you tapped: one moonlit ring, pulled in like a drawstring.
const RING_VS = `${FRAME} layout(location=0) in vec3 aPos; layout(location=1) in vec2 aQ; out vec2 q; out vec3 vP; void main(){ q=aQ; vP=aPos; gl_Position=uVP*vec4(aPos,1.); gl_Position.z-=.0006*gl_Position.w; }`;
const RING_FS = `${FRAME}${NOISE} in vec2 q; in vec3 vP; layout(location=0) out vec4 o; uniform vec4 uCol; void main(){ float e=smoothstep(1.,.45,abs(q.x)); float dry=smoothstep(.18,.5,vn(vP*13.)+.18*(1.-abs(q.x))); o=vec4(uCol.rgb,uCol.a*e*mix(.35,1.,dry)); }`;
// Lighthouse beam: a long soft fan, brighter when it swings toward the eye.
const BEAM_VS = `${FRAME} uniform vec4 uAt; uniform vec4 uDir; out vec3 q; out vec3 vP; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1); float W=mix(.10,uAt.w,p.y); q=vec3((p.x*2.-1.)*W,p.y,W); /* (the width travels with it: two triangles do not interpolate a fan) */ vec3 c=uAt.xyz+uDir.xyz*uDir.w*p.y; vec3 s=normalize(cross(uDir.xyz,uEye.xyz-c)); vec3 w=c+s*q.x; vP=w; gl_Position=uVP*vec4(w,1.); }`;
const BEAM_FS = `${FRAME}${NOISE} in vec3 q; in vec3 vP; layout(location=0) out vec4 o; uniform vec4 uCol; uniform float uFace; void main(){ float a=pow(max(0.,1.-abs(q.x)/q.z),1.6)*pow(1.-q.y,1.5)*smoothstep(0.,.03,q.y); a*=.86+.28*(vn(vP*1.6+vec3(0.,T*.15,0.))-.5); o=vec4(uCol.rgb*a*uCol.a*(1.+uFace*2.2),0.); }`;

// By daylight light cannot be added to the paper, so it is printed on it: a bokashi disc of lamp colour, darker than the sky.
const AURA_VS = `${FRAME} uniform vec4 uAt; uniform vec3 uX,uY; out vec2 q; void main(){ q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec3 V=normalize(uEye.xyz-uAt.xyz); gl_Position=uVP*vec4(uAt.xyz+V*.1+(uX*q.x+uY*q.y)*uAt.w,1.); }`;
const AURA_FS = `${FRAME}${NOISE} in vec2 q; layout(location=0) out vec4 o; uniform vec4 uCol; void main(){ float d=length(q)*(1.+.12*(vn2(q*2.6+T*.25)-.5)); float a=smoothstep(1.,.1,d); a=mix(a,floor(a*4.+.5)/4.,.45)*uCol.a; if(a<.004) discard; o=vec4(uCol.rgb*a,a); }`;
// Writes depth only, over the mouth of a boat, so the sea is not drawn inside it.
const LID_VS = `${FRAME} layout(location=0) in vec3 aPos; uniform mat4 uM; void main(){ gl_Position=uVP*(uM*vec4(aPos,1.)); }`;
const LID_FS = `layout(location=0) out vec4 o; void main(){ o=vec4(0.); }`;

interface Mark { at: V3; t: number; target?: string; who: string; h: number[] }
/** An unlit pane is paper by moonlight. */
const COLD = [0.56, 0.72, 1.75], ONE = [1, 1, 1], PINK = [1.08, 0.5, 0.72], PAPERLIT = [1, 0.84, 0.72];

/** How tall she is, hat and all; how many px of the screen she should have; and the most that is added for it. */
const STATURE = 0.62, LOOM = 32, LARGEST = 1.7;
export class Actors {
  private figs = new WeakMap<Walker, Figure>(); private boats = new WeakMap<Boat, { ph: number; row: Spring; ship: Spring; aflo: Spring; alt: Spring; sl: [Spring, Spring] }>(); private whales = new WeakMap<Whale, { ph: number; bend: Spring; eff: Spring; lie: Spring; dir: V3; sup: Spring[]; blink: number; lid: Spring; alt: Spring; flop: number; puff: number; /** he has put his head up to somebody on the shore, and how far round to her */ up: Spring; to: Spring; near: Spring; /** how much further off his nose is than it should be */ gap: number; /** which way his tail lies while he rests: where there is water */ curl: Spring; tail: number; look: number }>();
  private wheels = new WeakMap<Sluice, { a: number; v: Spring; k: number }>(); private pres = new WeakMap<Lamp, { prev: number }>(); private seats = new Map<string, Seat>(); private knobs = new Map<string, V3>(); private fires = new Map<string, V3>(); /** the place on his hide nearest to somebody's hand, and his eye */ private hide = new Map<string, { at: V3; eye: V3 }>();
  private glows: { at: V3; r: number; a: number; c: number[] }[] = []; private flames: { p: V3; up: V3; s: number; k: number; seed: number }[] = []; private beams: { p: V3; d: V3; k: number }[] = []; private marks: Mark[] = []; private rafts = new WeakMap<Raft, Spring>(); private decks: { x: Raft; ax: V3; L: number; W: number; lap(a: number): number }[] = []; private qVao: WebGLVertexArrayObject; private quads: M4[] = [];
  private fp: Prog; private rp: Prog; private bp: Prog; private lp: Prog; private lVao: WebGLVertexArrayObject; private lN: number; private lids: M4[] = []; /** Round each hull that keeps the sea out: its direction, and the cosine of how far off the water behind its rim can be. */ readonly hulls: number[] = []; private ap: Prog; private auras: { p: V3; r: number; k: number; back: number }[] = []; private empty: WebGLVertexArrayObject; private rVao: WebGLVertexArrayObject; private rBuf: WebGLBuffer; private rData = new Float32Array(66 * 2 * 5); private gl: GL; private now = 0; /** 0 deep night … 1 bright sky */ private day = 0; private bodies = new Set<string>();
  constructor(private r: Renderer) {
    const gl = (this.gl = r.gl); this.fp = program(gl, FLAME_VS, FLAME_FS, 'flame'); this.rp = program(gl, RING_VS, RING_FS, 'mark'); this.bp = program(gl, BEAM_VS, BEAM_FS, 'beam'); this.lp = program(gl, LID_VS, LID_FS, 'lid'); this.ap = program(gl, AURA_VS, AURA_FS, 'aura'); this.empty = gl.createVertexArray()!;
    { const L = boatLid(), v: number[] = [], n = L.length; for (let i = 0; i < n / 2 - 1; i++) for (const j of [i, i + 1, n - 2 - i, i, n - 2 - i, n - 1 - i]) v.push(...L[j]); this.lVao = gl.createVertexArray()!; gl.bindVertexArray(this.lVao); buffer(gl, new Float32Array(v)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); this.lN = v.length / 3; }
    this.qVao = gl.createVertexArray()!; gl.bindVertexArray(this.qVao); buffer(gl, new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.rVao = gl.createVertexArray()!; gl.bindVertexArray(this.rVao); this.rBuf = buffer(gl, this.rData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindVertexArray(null);
  }
  programs(): Prog[] { return [this.fp, this.rp, this.bp, this.lp, this.ap]; }
  /** Where a child lies asleep who is not yet one of the walkers (see dress.ts). */
  cot: V3 | null = null;
  load(w: World) { this.n = w.def.n; this.cot = cotOf(w); this.r.batches.winter = w.def.palette === 'ice'; this.core = R + w.ground.reduce((a, b) => Math.min(a, b), 0) - 0.05; this.kept = new WeakMap(); this.marks.length = 0; this.held.clear(); this.strings = (w.def.props ?? []).filter((q) => q.kind === 'lantern_string').map((q) => ({ p: scale(q.at, R + w.terrain.spot(q.at) + (q.up ?? 0) + 0.4 * (q.s ?? 1)), r: 1 + 0.7 * (q.s ?? 1) })); this.figs = new WeakMap(); this.boats = new WeakMap(); this.whales = new WeakMap(); this.wheels = new WeakMap(); void this.pres; void this.bodies;
    const D = w.def, own: Record<string, string[]> = { youth: ['scarf', 'pony'], woman: ['tail'], forty: ['pony'], seventy: ['c_stick'], old: ['c_stick'], flora: ['braid', 'c_handF'], flora40: ['braid', 'c_handF'], flora51: ['braid', 'c_handF'] }; this.r.batches.expect(['c_eye', 'c_lash', 'c_mouth', 'c_laugh', 'c_hand', 'c_pole', 'c_lantern', 'c_lglass', 'hearth', ...(this.cot ? ['sleeper'] : []), ...w.lamps.map((l) => (l.kind === 'light' ? 'lp_great' : 'lp_' + l.kind)), ...[...w.walkers, ...(D.after ?? []).flatMap((a) => a.join ?? [])].flatMap((e) => { const n = this.cut(e); return [n + '_', ...(own[n] ?? [])]; }), ...(D.boats?.length ? ['boat', 'oar'] : []), ...(D.rafts?.length ? ['rf_'] : []), ...(D.blooms?.length ? ['bl_'] : []), ...(D.sluices?.length ? ['sl_', 'c_rope'] : []), ...(D.whales?.length ? ['wh_'] : []), ...(D.closing?.mirror ? ['mm_'] : [])]);
  }
  private n = 1; private cut(e: { id: string; age: Walker['age'] }) { return cutOf(e, this.n); }
  private core = R - 2; // no ground lies deeper than this, so nothing is seen through it
  private held = new Map<string, V3>(); /** fires burning this frame, hers left out */ private pools: { p: V3; k: number }[] = [];
  /** Hold somebody's eyes on a point of the world until told otherwise: whenever she has nothing to do she looks there, and nowhere else. null: she may look about her again. */
  gaze(id: string, at: V3 | null) { if (at) this.held.set(id, [...at] as V3); else this.held.delete(id); }
  event(e: GameEvent, w: World) {
    if (e.type === 'call') { if (w.complete && e.who === this.r.fx.beckon) return; /* the ending shows us somebody setting out: nobody tapped */ const at = e.target ? w.entityAt(e.target) ?? e.at : e.at; this.marks = this.marks.filter((m) => m.who !== e.who).slice(-3); this.marks.push({ at: [...at] as V3, t: this.now, target: e.target, who: e.who, h: [] }); }
    else if (e.type === 'refuse') { const x = w.walkers.find((q) => q.id === e.who), at = e.target ? this.fires.get(e.target) : null; if (x) this.figs.get(x)?.refuse(this.now, at ?? scale(e.at, R + w.terrain.spot(e.at) + 0.4)); }
    else if (e.type === 'say' && w.complete) { const l = e.lines.join(' '), what = /looked at me\b/i.test(l) ? 'me' : /look\w* (at me|up)\b/i.test(l) ? 'moon' : /(look|watch)\w* (at )?the (water|sea)\b/i.test(l) ? 'sea' : null; if (what) for (const x of w.walkers) this.figs.get(x)?.regard(this.now, what); } // (they do what they are said to do, while it is being said)
    else if (e.type === 'complete') for (const x of w.walkers) this.figs.get(x)?.finish(this.now + 0.4, w.def.id === 'the-wreck', w.def.id === 'noon');
  }

  collect(w: World, cam: Camera, o: FrameOpts) {
    this.r.batches.look({ vp: cam.vp, eye: cam.eye, key: w.sun?.scorch ? w.sun.dir : w.moon.dir, core: this.core, px: (cam.proj[5] * this.r.post.h) / 2, tol: this.r.quality > 1 ? 0.45 : 0.6 });
    const { batches: b, lights, col } = this.r, dt = clamp(o.dt, 0, 0.05), was = this.now, t = (this.now = o.time); if (!o.dt) for (const x of w.walkers) this.figs.get(x)?.wait(t - was); this.glows.length = this.flames.length = this.beams.length = this.lids.length = this.hulls.length = this.quads.length = this.decks.length = this.auras.length = this.pools.length = 0; this.seats.clear(); this.knobs.clear(); this.fires.clear(); this.hide.clear();
    const unit = (cam.proj[5] * this.r.post.h) / 2 / this.r.px, Y = this.r.col.sky; this.day = sat((0.21 * Y[0] + 0.72 * Y[1] + 0.07 * Y[2]) / 0.4); const lk = lerp(1, 0.45, this.day);
    const moon = scale(w.moon.dir, w.moonR), S: Stage = {
      w, dt: o.dt, time: t, moon, eye: cam.eye, push: (k, m, tint, glow) => b.push(k, m, tint, glow), body: (k, m) => b.push(k, m, undefined, k.endsWith('_head') ? -2 : -1),
      light: (p, r, k, c = ONE) => lights.push({ p, r, c, k: k * lk }), glow: (at, r, a) => this.glows.push({ at, r, a, c: col.lamp }), flame: (p, up, s, k, seed) => this.flames.push({ p, up, s, k, seed }), wash: (p, r, k, back = 0.6 * w.walkers.reduce((m, e) => Math.max(m, 1 - smooth(r + 0.3, r + 1, len(sub(p, scale(e.pos, R + e.alt + 0.4))))), 0)) => { if (this.day > 0.08) this.auras.push({ p, r, k: sat(k) * this.day, back }); },
      px: (p) => Math.hypot(p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]) / unit, near: (p) => this.pools.reduce((m, q) => Math.max(m, q.k * (1 - smooth(0.45, 1.6, len(sub(p, q.p))))), 0),
      seat: (id) => this.seats.get(id) ?? null, knob: (id) => this.knobs.get(id) ?? null, pat: (id) => this.hide.get(id) ?? null, dip: (id) => { const e = w.walkers.find((x) => x.id === id); return this.puddle && e?.age === 'child' && len(sub(this.puddle, scale(e.pos, R + e.alt))) < 0.5 ? this.puddle : null; }, clasp: (id) => { const e = w.walkers.find((x) => x.id === id); return e ? this.clasp(w, e) : null; }, fire: (id) => this.fires.get(id) ?? this.figs.get(w.walkers.find((x) => x.id === id)!)?.lantern ?? null,
      deck: (d) => { for (const q of this.decks) { const a = Math.asin(clamp(dot(cross(q.x.at, q.x.dir), q.ax) * dot(d, q.x.dir), -1, 1)) * R, s = Math.asin(clamp(dot(d, q.ax), -1, 1)) * R; if (Math.abs(a) < q.L + 0.02 && Math.abs(s) < q.W + 0.02 && dot(d, q.x.at) > 0) return q.lap(a); } return 0; },
    };
    w.lamps.forEach((l, i) => this.lamp(S, l, i)); if (w.hearth) this.hearth(S, w.hearth); if (this.cot && w.walkers.some((e) => e.id === 'flora')) this.cot = null;
    for (const x of w.boats) this.boat(S, x); for (const x of w.whales) this.whale(S, x); for (const x of w.rafts) this.raft(S, x); for (const x of w.blooms) this.bloom(S, x); for (const x of w.sluices) this.sluice(S, x, dt);
    this.mirror(S, cam);
    for (const e of w.walkers) { const cut = this.cut(e); let f = this.figs.get(e); if (!f || f.cut !== cut) this.figs.set(e, (f = new Figure(e, cut))); const at = this.abreast(w, e, o.dt); f.update(this.loom(S, f, at, dt), at, this.held.get(e.id) ?? null); }
    // Paper lanterns on a string throw a little of their own light on the ground below. (After the people, so that nobody's lantern is looked for among them.)
    for (const q of this.strings) S.light(q.p, q.r, 0.72 * (1 - this.day) * (1 + 0.05 * Math.sin(t * 1.7 + q.p[0] * 5)), PAPERLIT);
  }
  /** the moon in the water at somebody's feet, once the last lamp burns (see `Closing.mirror`) */ private puddle: V3 | null = null; private lies = new Spring();
  /** So still that she lies in it whole; until two small hands come. She looks round from wherever one stands, as anything does that is mirrored. */
  private mirror(S: Stage, cam: Camera) {
    const { w, time: t } = S, c = w.def.closing?.mirror; this.puddle = null; if (!c || !w.complete) { this.lies.set(0); return; } const dep = w.water.depthAt(c), k = this.lies.to(dep > 0.03 ? 1 : 0, 1.6, clamp(S.dt, 1e-4, 0.05)); if (k < 0.02) return;
    const p = scale(c, R + w.water.surfaceAt(c) + 0.014), v = sub(cam.eye, p), up = dot(v, c) / len(v), f = tangent(v, c); if (up < 0.1) return; this.puddle = p; let stir = 0; for (const e of w.walkers) { const F = this.figs.get(e); if (F && F.dipT >= 0) stir = Math.max(stir, scoop(t - F.dipT).stir); }
    const m = frame(p, c, f), r = 0.105 * k; for (let j = 0; j < SLATS; j++) { const a = 0.02 + 0.03 * sat((j - 2) / 4) + 0.55 * stir, x = a * Math.sin(t * (1.3 + 2.6 * stir) + j * (1.1 + 1.3 * stir)); S.push('mm_' + j, mul4(m, trs([x * r, 0.0006 * j, 0], [0, 0, 0], [r * (1 - 0.35 * stir * (0.5 + 0.5 * Math.sin(t * 5 + j * 2.1))), 1, (r / Math.max(0.42, up)) * 1])), ONE, k); }
    S.light(mad(p, c, 0.12), 0.75, 0.5 * k, this.r.col.light as unknown as number[]);
  }
  /** A child and somebody who is not one, side by side: they go hand in hand. Worked out once for the two of them, from where they stood a frame ago, so that both find the same place: on the line between their shoulders, and as far below it as their arms hang. */
  private clasp(w: World, e: Walker): { at: V3; s: number } | null {
    for (const o of w.walkers) { if (o === e || (o.age === 'child') === (e.age === 'child') || ![o, e].every((x) => !x.vessel && (x.state === 'walk' || x.state === 'idle'))) continue; const [a, b] = e.age === 'child' ? [e, o] : [o, e], A = this.figs.get(a), B = this.figs.get(b); if (!A || !B) continue;
      const pa = A.ground, pb = B.ground, la = cross(norm(pa), A.heading), lb = cross(norm(pb), B.heading), v = sub(pb, pa), d = len(v), sa = dot(v, la), sb = -dot(v, lb); if (d > 0.56 || d < 0.1 || dot(A.heading, B.heading) < 0.4 || Math.abs(sa) < 0.6 * d || Math.abs(sb) < 0.6 * d || sa * sb > 0) continue;
      const sh = (F: Figure, g: V3, l: V3, s: number) => mad(mad(g, norm(g), F.b.hip + F.b.shoY * F.b.T), l, Math.sign(s) * F.b.sho), p = sh(A, pa, la, sa), q = sh(B, pb, lb, sb), ra = A.b.aU + A.b.aF, rb = B.b.aU + B.b.aF, L = len(sub(q, p)); if (L > (ra + rb) * 1.04) continue; const sag = 0.5 * Math.sqrt(Math.max(0, ((ra + rb) * 0.95) ** 2 - L * L));
      return { at: mad(mad(p, sub(q, p), ra / (ra + rb)), norm(pa), -sag), s: Math.sign(e === a ? sa : sb) }; } return null;
  }
  private aside = new WeakMap<Walker, { k: Spring; s: number; alt: number }>();
  /** The world sends people along a path one behind the other. But a child who is fetched home walks beside whoever has come for her, wherever there is ground for two: so she is drawn there. */
  private abreast(w: World, e: Walker, dt: number): Walker {
    if (e.age !== 'child') return e; const o = w.walkers.find((x) => x.age !== 'child'); if (!o) return e; let B = this.aside.get(e); if (!B) this.aside.set(e, (B = { k: new Spring(), s: 1, alt: e.alt }));
    const l = cross(o.pos, o.dir), v = scale(sub(e.pos, o.pos), R), spot = (s: number, z: number) => norm(mad(mad(o.pos, l, (s * 0.255) / R), o.dir, z / R)), free = (s: number) => [-0.12, 0.05, 0.24].every((z) => { const p = spot(s, z), c = cellAt(p); return !w.block[c] && w.wetAt(c) < 0.04 && Math.abs(w.footing(p) - w.footing(norm(mad(o.pos, o.dir, z / R)))) < 0.1; });
    const two = e.state === 'walk' && o.state === 'walk' && !o.vessel && len(v) < 0.62 && dot(e.dir, o.dir) > 0.7; let ok = two && free(B.s); if (two && !ok && free(-B.s)) { if (B.k.x < 0.08) B.s = -B.s; ok = B.k.x < 0.08; } const k = B.k.to(ok ? 1 : 0, 2.4, clamp(dt, 1e-4, 0.05)); if (k < 0.004) { B.alt = e.alt; return e; }
    const pos = norm(mix3(e.pos, spot(B.s, -0.015), k)); B.alt = damp(B.alt, lerp(e.alt, w.footing(pos), sat(k * 3)), 16, dt); return Object.assign(Object.create(Object.getPrototypeOf(e)), e, { pos, alt: B.alt, dir: tangent(mix3(e.dir, o.dir, k), pos) });
  }
  private strings: { p: V3; r: number }[] = [];
  private big = new WeakMap<Figure, number>();
  /** How much larger than life somebody is drawn just now. */ grown(e: Walker) { const f = this.figs.get(e); return (f && this.big.get(f)) ?? 1; }
  /** Seen from far off people are drawn larger than they are, as they are on a map: whoever has all of a world to look at must still be able to find her. Close by she has her own size again; and in a boat, or on a whale, never more than will sit in it. */
  private loom(S: Stage, f: Figure, e: Walker, dt: number): Stage {
    const px = STATURE / S.px(scale(e.pos, R + e.alt + 0.3)), want = clamp(LOOM / Math.max(1, px), 1, e.vessel || e.state === 'crank' ? 1.25 : LARGEST), was = this.big.get(f), k = was === undefined ? want : damp(was, want, 5, dt); this.big.set(f, k); if (k < 1.004) return S;
    const at = (p: V3): V3 => { const o = f.ground; return [o[0] + (p[0] - o[0]) * k, o[1] + (p[1] - o[1]) * k, o[2] + (p[2] - o[2]) * k]; }, G = (m: M4): M4 => { const q = new Float32Array(m), o = f.ground; for (let i = 0; i < 12; i++) if (i % 4 < 3) q[i] *= k; for (let i = 0; i < 3; i++) q[12 + i] = o[i] + (m[12 + i] - o[i]) * k; return q; };
    return { ...S, push: (n, m, tint, glow) => S.push(n, G(m), tint, glow), body: (n, m) => S.body(n, G(m)), light: (p, r, a, c) => S.light(at(p), r, a, c), glow: (p, r, a) => S.glow(at(p), r, a), flame: (p, up, s, a, seed) => S.flame(at(p), up, s, a, seed), wash: (p, r, a, back) => S.wash(at(p), r, a, back) };
  }

  // ---------------------------------------------------------------- lamps
  private lamp(S: Stage, l: Lamp, i: number) {
    const { w, time: t } = S, b = this.r.batches, tower = l.kind === 'light', m = frame(scale(l.at, R + l.ground - 0.01), l.at, [0, -1, 0]), y = FLAME_Y[l.kind] ?? FLAME_Y.post, p = xform(m, [0, y, 0]), g = l.glow, age = l.lit && l.t > 0 ? w.t - l.t : 99;
    const jump = age < 1.1 ? Math.sin(Math.min(1, age / 1.1) * Math.PI) * Math.exp(-age * 2.2) * 1.9 : 0, fl = 1 + 0.06 * Math.sin(t * 10.3 + i * 2.1) + 0.045 * Math.sin(t * 22.7 + i * 5) + 0.05 * noise3(t * 5, i * 3.1, 1); this.fires.set(l.id, tower ? xform(m, [0, 0.62, 0.2]) : p);
    const tint = mix3(COLD, ONE, sat(g * 1.4)), swell = trs([0, y, 0], [0, 0, 0], 1 + 0.07 * jump), about = (q: M4) => mul4(mul4(m, q), trs([0, -y, 0]));
    if (tower) { b.push('lighthouse', m, undefined, g * fl); S.push('lp_great', mul4(m, trs([0, y, 0], [0, t * 0.42, 0])), tint, g * 1.1 * fl); }
    else { S.push('lp_' + l.kind, m); S.push(`lp_${l.kind}_g`, about(swell), tint, Math.max(0.26, g * (0.98 + 0.5 * jump + 0.5 * this.day) * fl)); }
    if (g > 0.02) {
      const k = g * fl * (1 + 0.8 * jump) * (1 + 0.9 * this.day); S.light(p, tower ? 5.2 : 3.1, (tower ? 1.8 : 1.5) * k); S.glow(p, (tower ? 2.3 : 1.0) + 0.9 * jump, 0.5 * k); S.flame(p, l.at, tower ? 0.09 : l.kind === 'stone' ? 0.045 : 0.058, k, i + 11); S.wash(p, tower ? 1 : 0.46, k, tower ? 0.6 : undefined); this.pools.push({ p, k: sat(g) });
      if (age < 1.6 && age > 0) this.glows.push({ at: p, r: 0.4 + 2.6 * ease(age / 1.4), a: 0.24 * (1 - sat(age / 1.5)), c: this.r.col.lamp });
      if (tower) { const a = t * 0.42, z = tangent([0, 1, 0], l.at), x = cross(l.at, z); for (const s of [1, -1]) { const d = norm(add(add(scale(z, Math.cos(a) * s), scale(x, Math.sin(a) * s)), scale(l.at, -0.1))); this.beams.push({ p, d, k: g }); if (s > 0) S.light(mad(mad(p, d, 3.4), l.at, -1.0), 3.2, 0.5 * g); } }
    } // (the small cold mark an unlit lamp wears is the air's: see fx.ts)
  }
  /** The fire at home, where a dark lantern can always be lit again. */
  private hearth(S: Stage, at: V3) {
    const t = S.time, m = frame(scale(at, R + S.w.terrain.spot(at)), at, [0.35, -1, 0.1]), p = xform(m, [0, HEARTH_Y, 0]), fl = 1 + 0.10 * Math.sin(t * 9.1) + 0.07 * Math.sin(t * 20.3 + 2) + 0.12 * noise3(t * 3.1, 4, 4);
    S.push('hearth', m); S.push('hearth_coals', m, ONE, 0.8 + 0.2 * fl); this.fires.set('hearth', p); this.pools.push({ p, k: 1 }); S.light(p, 2.3, 0.95 * fl, [1, 0.84, 0.72]); S.glow(p, 0.55, 0.26 * fl);
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4, q = 0.75 + 0.35 * noise3(t * 2.3, i * 5, 1); S.flame(xform(m, [Math.sin(a) * 0.045 * (i ? 1 : 0.2), HEARTH_Y - 0.03 * i * 0.6, Math.cos(a) * 0.04 * (i ? 1 : 0.2)]), at, (i ? 0.058 : 0.088) * q, 0.9, 31 + i * 3); }
    if (this.cot) { const q = 1 + 0.03 * Math.sin(t * 1.5); S.push('sleeper', mul4(frame(scale(this.cot, R + S.w.terrain.spot(this.cot)), this.cot, sub(at, this.cot)), trs([0, 0, 0], [0, 0, 0], [1, q, 1])), ONE, 1); } // (her face to the fire, and breathing)
  }

  // ---------------------------------------------------------------- boat
  private boat(S: Stage, x: Boat) {
    const { w, time: t } = S, dt = clamp(S.dt, 1e-4, 0.05); let s = this.boats.get(x); const fresh = !s; if (!s) this.boats.set(x, (s = { ph: 0, row: new Spring(), ship: new Spring(1), aflo: new Spring(x.afloat ? 1 : 0), alt: new Spring(x.alt), sl: [new Spring(), new Spring()] }));
    const af = s.aflo.to(x.afloat ? 1 : 0, 6, dt), g = (f: number, l: number) => w.terrain.spot(norm(mad(mad(x.at, x.dir, f / R), cross(x.at, x.dir), l / R))), wv = (f: number, l: number) => { const d = norm(mad(mad(x.at, x.dir, f / R), cross(x.at, x.dir), l / R)); return w.water.depthAt(d) > 0.03 ? w.water.surfaceAt(d) : w.water.surfaceAt(x.at); }, hull = x.afloat ? [clamp(Math.atan((wv(0.45, 0) - wv(-0.45, 0)) / 0.9), -0.26, 0.26), clamp(Math.atan((wv(0, 0.3) - wv(0, -0.3)) / 0.6), -0.16, 0.16)] : [Math.atan((g(0.36, 0) - g(-0.36, 0)) / 0.72), Math.atan((g(0, 0.14) - g(0, -0.14)) / 0.28)]; const sl = s.sl.map((q, i) => (fresh ? (q.set(hull[i]), hull[i]) : q.to(clamp(hull[i], -0.5, 0.5), 7, dt)));
    // aground she lies over on her bilge, oars and all; afloat she is never still. The difference has to be seen from the moon.
    const ph0 = x.at[0] * 9, sea = x.rider ? 0.35 : 1;
    // a surge can outrun the simulation's own smoothing: never let the sea close over the gunwale
    const top = x.afloat ? Math.max(w.water.surfaceAt(x.at), (wv(0.4, 0) + wv(-0.4, 0)) / 2) : -9; let alt = s.alt.to(Math.max(x.alt, top - 0.035), 24, dt); if (alt < top - 0.06) alt = s.alt.x = top - 0.06;
    const m = mul4(frame(scale(x.at, R + alt - 0.05 * af - 0.012 * (1 - af)), x.at, x.dir), trs([0, 0, 0], [x.pitch - sl[0] + af * sea * 0.045 * Math.sin(t * 1.31 + ph0), 0, -(0.055 + x.roll) + sl[1] - 0.2 * (1 - af) + af * sea * 0.075 * Math.sin(t * 1.9 + ph0 * 2)])); S.push('boat', m); if (x.afloat) { this.lids.push(m); this.hulls.push(x.at[0], x.at[1], x.at[2], Math.cos(1.5 / R)); }
    const effort = s.row.to(x.rider && x.afloat ? sat(Math.abs(x.v) / 0.9) : 0, 5, dt), ship = s.ship.to(x.rider ? 0 : 1, 6, dt), go = sat(Math.abs(x.v) / 2.6); s.ph = (s.ph + dt * TAU * (0.34 + 0.44 * go) * (effort > 0.03 ? 1 : 0)) % TAU;
    const ph = s.ph, th = lerp(0.06, 0.1 + 0.5 * Math.cos(ph), effort), wet = smooth(-0.25, 0.35, Math.sin(ph)), dip = lerp(0.2, lerp(0.1, 0.375, wet), effort), hands: V3[] = [];
    for (const side of [1, -1]) {
      const piv: V3 = [side * 0.204, 0.212, -0.05], d: V3 = [side * Math.cos(th) * Math.cos(dip), -Math.sin(dip), Math.sin(th) * Math.cos(dip)], h0 = mad(piv, d, -0.168), t0 = mad(piv, d, 0.452), h1: V3 = [side * 0.075, 0.166, -0.34], t1: V3 = [side * 0.05, 0.178, 0.28], h = mix3(h0, h1, ease(ship)), tp = mix3(t0, t1, ease(ship));
      S.push('oar', bone(xform(m, h), xform(m, tp), 0.62, norm(sub(xform(m, [0, 1, 0.25 * (1 - 2 * wet) * effort]), xform(m, [0, 0, 0]))))); hands.push(xform(m, mad(h, norm(sub(tp, h)), 0.018)));
    }
    // she sits facing astern, so her left hand has the oar on the boat's right
    const sm = mul4(m, trs([0, 0.09, 0.092], [0, Math.PI, 0])), pf = xform(m, [0, 0.16, 0.41]); this.seats.set(x.id, { m: sm, kind: 'boat', hip: 0.062, feet: [[0.044, 0.004, 0.172], [-0.044, 0.004, 0.172]], go, oars: { l: hands[1], r: hands[0], k: effort, reach: Math.cos(ph) }, step: { p: pf, d: norm(sub(xform(m, [0, 0.16 + 0.9, 0.41 + 0.36]), pf)) } }); void t;
  }

  // ---------------------------------------------------------------- pontoon
  private raft(S: Stage, x: Raft) {
    const { w } = S, L = (x.long + x.r) * DEG * R, W = x.r * DEG * R, ax = norm(cross(x.at, x.dir)), n = Math.max(3, Math.round((2 * L) / 0.104)), dir = (a: number) => rotate(x.at, ax, a / R), t = S.time, half = (a: number) => { const e = Math.max(0, Math.abs(a) - x.long * DEG * R); return Math.max(W * 0.62, Math.sqrt(Math.max(0, W * W - e * e))) * 0.98; };
    // it tips with the slope of the sea it floats on
    let tip = this.rafts.get(x); const fresh = !tip; if (!tip) this.rafts.set(x, (tip = new Spring())); { const f = sat((x.alt - x.base) / 0.06), h = (e: number) => { const d = dir(e * L * 0.85); return w.water.depthAt(d) > 0.03 ? w.water.surfaceAt(d) : w.water.surfaceAt(x.at); }, v = f * clamp((h(1) - h(-1)) / (1.7 * L), -0.13 / L, 0.13 / L); if (fresh) tip.set(v); else tip.to(v, 5, clamp(S.dt, 1e-4, 0.05)); }
    const tp = tip.x, lap = (a: number) => 0.006 * Math.sin(t * 1.3 + a * 2.1) + tp * a, at = (a: number, y: number) => scale(dir(a), R + x.alt + y + lap(a)), fwd = (a: number): V3 => tangent(x.dir, dir(a)), side = (a: number): V3 => cross(dir(a), fwd(a)); this.decks.push({ x, ax, L, W, lap });
    if (w.water.surfaceAt(x.at) > x.alt - 0.3) this.hulls.push(x.at[0], x.at[1], x.at[2], Math.cos((L * 1.3 + 1.8) / R));
    if (w.water.surfaceAt(x.at) > x.alt - 0.3) for (let i = 0; i < 6; i++) { const a = -L + ((i + 0.5) / 6) * 2 * L; this.quads.push(mul4(frame(at(a, 0.035), dir(a), fwd(a)), trs([0, 0, 0], [0, 0, 0], [1.94 * half(a), 1, L / 3]))); }
    for (let i = 0; i < n; i++) { const a = -L + ((i + 0.5) / n) * 2 * L, h = half(a) * (1 + 0.035 * noise3(i * 3.7, 1, 2)), u = dir(a), m = frame(at(a, 0.004 * noise3(i * 1.7, 5, 5)), u, rotate(fwd(a), u, 0.018 * noise3(i * 2.3, 0, 9))), sh = 0.9 + 0.2 * noise3(i * 5.1, 4, 1); S.push('rf_plank', mul4(m, trs([0, 0, 0], [0, 0, 0], [2 * h, 1, ((2 * L) / n / 0.104) * 1.0])), [sh, sh * 0.99, sh * 0.97]); }
    const m2 = Math.max(2, Math.round((2 * L) / 0.3)); for (const s of [-1, 1]) for (let i = 0; i < m2; i++) { const a0 = -L * 0.97 + (i / m2) * 1.94 * L, a1 = -L * 0.97 + ((i + 1) / m2) * 1.94 * L, w0 = half(a0) * 0.95, w1 = half(a1) * 0.95, p0 = mad(at(a0, 0.012), side(a0), s * w0), p1 = mad(at(a1, 0.012), side(a1), s * w1), am = (a0 + a1) / 2, d = sub(p1, p0), mm = mul4(frame(mix3(p0, p1, 0.5), dir(am), d), trs([0, 0, 0], [0, 0, 0], [1, 1, len(d) * 1.03])); S.push('rf_edge', mm); S.push('rf_beam', mul4(mm, trs([-s * 0.05, -0.012, 0]))); }
    const bn = Math.max(2, Math.round((2 * L) / 0.44)); for (let i = 0; i < bn; i++) { const a = -L * 0.82 + (i / (bn - 1)) * 1.64 * L; for (const s of [-1, 1]) S.push('rf_barrel', frame(mad(at(a, -0.12), side(a), s * Math.max(0.1, half(a) - 0.12)), dir(a), fwd(a))); }
    // it rides on two marked piles, so its height can be read; ropes at the ends go slack as it rises
    for (const s of [-1, 1]) { const a = 0, p = norm(mad(dir(a), side(a), (s * (W + 0.055)) / R)), g = w.terrain.spot(p) - 0.1, top = Math.min(x.max < 5 ? x.max : 9, x.base + 1.0) + 0.24, k = Math.max(1, Math.ceil((top - g) / 0.2)), y0 = top - k * 0.2; for (let i = 0; i < k; i++) S.push('rf_pile', frame(scale(p, R + y0 + i * 0.2), p, x.dir)); S.push('rf_cap', frame(scale(p, R + top), p, x.dir)); S.push('rf_ring', frame(scale(p, R + x.alt - 0.012 + lap(a)), p, x.dir)); }
    for (const e of [-1, 1]) { const a = e * L * 0.86, h = half(a) * 0.6, bp = mad(at(a, 0), side(a), e * h); S.push('rf_bollard', frame(bp, dir(a), fwd(a))); const q = norm(mad(dir(e * (L + 0.24)), side(a), (e * h) / R)), gp = scale(q, R + w.terrain.spot(q) + 0.02), from = mad(bp, dir(a), 0.045), edge = mad(mad(at(e * L * 1.01, 0.015), side(a), e * h), dir(a), 0.0); S.push('c_rope', bone(from, edge, 1, x.dir)); const D = len(sub(gp, edge)), slack = 0.09 * sat(1 - D / 1.4); let last = edge; for (let i = 1; i <= 5; i++) { const u = i / 5, q2 = mad(mix3(edge, gp, u), fwd(a), e * Math.sin(u * Math.PI) * slack); S.push('c_rope', bone(last, q2, 1, x.dir)); last = q2; } }
  }

  // ---------------------------------------------------------------- moon-blossom
  private ways = new WeakMap<Bloom, Map<number, [V3, number]>>();
  private bloom(S: Stage, x: Bloom) {
    const t = S.time, P = x.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + angle(P[i - 1], P[i]) * R); const total = cum[cum.length - 1], hw = (x.w * DEG * R) / 2;
    let way = this.ways.get(x); if (!way) this.ways.set(x, (way = new Map())); // (it asks for the same few places along itself every frame)
    const at = (s: number): [V3, number] => { let q = way.get(s); if (q) return q; let j = 0; while (j < P.length - 2 && cum[j + 1] < s) j++; const k = sat((s - cum[j]) / (cum[j + 1] - cum[j] || 1)); q = [slerp(P[j], P[j + 1], k), lerp(x.hs[j], x.hs[j + 1], k)]; way.set(s, q); return q; };
    const over = x.open, near = (s: number) => Math.min(s, total - s) / (total / 2), openAt = (q: number) => smooth(q * 0.46, q * 0.46 + 0.32, over), sag = (s: number) => { const q = s / total, o = openAt(near(s)); return -(1 - ease(over * 1.15)) * Math.min(0.62, total * 0.3) * Math.sin(q * Math.PI) * (0.75 + 0.25 * (1 - o)) + 0.012 * Math.sin(t * 0.9 + s * 2.4) * Math.sin(q * Math.PI) * (1.6 - over); };
    const pos = (s: number, y = 0): V3 => { const [d, h] = at(s); return scale(d, R + h + 0.012 + sag(s) + y); }, n = Math.max(6, Math.ceil(total / 0.13));
    // what grows there makes room for whoever stands on it, and does not come up through her skirt
    const feet = S.w.walkers.filter((e) => !e.vessel).map((e) => scale(e.pos, R + e.alt)), room = (p: V3) => feet.reduce((m, q) => Math.min(m, smooth(0.13, 0.31, len(sub(p, q)))), 1);
    // vine: one thick braid, two thin rails that spread as it opens
    let prev = pos(0); for (let i = 1; i <= n; i++) { const p = pos((i / n) * total); S.push('bl_vine', bone(prev, p, 1, P[0], 1.15)); prev = p; }
    const k = Math.max(4, Math.round(total / 0.17)), W = Math.max(0.3, total / k) * 1.55, up0 = this.r.col.light, lum = sat(over * 1.6 - 0.5);
    for (let i = 0; i < k; i++) {
      const s = ((i + 0.5) / k) * total, o0 = openAt(near(s)), o = pop(o0), [d] = at(s), a = at(Math.max(0, s - 0.05))[0], c = at(Math.min(total, s + 0.05))[0], f = tangent(sub(c, a), d), p = pos(s), m = frame(p, d, f), wob = 0.05 * noise3(i * 4.1, 2, 7), breathe = 0.02 * Math.sin(t * 1.1 + i * 0.9) * o;
      for (const sd of [1, -1]) {
        const j = i * 2 + (sd > 0 ? 0 : 1), fold = lerp(-1.42 + 0.06 * Math.sin(t * 0.8 + j), 0.02 + breathe, clamp(o, 0, 1.08)), ln = hw * lerp(0.62, 1.1 + wob, o), wd = lerp(0.26, 1, o), yaw = (sd > 0 ? 0 : Math.PI) + wob * 2 + (i & 1 ? 0.12 : -0.08) * o, tint = mix3([0.86, 0.7, 0.84], ONE, sat(o0 * 1.25)), q = mul4(m, trs([0, 0, 0], [0, yaw, 0])), lf = mul4(q, trs([0, -0.012 + 0.006 * (i & 1), (sd * W) * 0.24 * o], [0, sd * 0.2 * o, fold - 0.05], [ln * 1.04, lerp(0.5, 0.75, o), W * lerp(0.14, 0.94, o)]));
        S.push('bl_leaf', lf); S.push('bl_petal', mul4(q, trs([0, 0.004 + 0.005 * (i & 1), 0], [0, 0, fold], [ln, lerp(0.6, 0.85, o), W * wd])), tint, 0.3 + 0.7 * lum);
        if (i % 2 === (sd > 0 ? 0 : 1)) { const e = xform(m, [sd * lerp(0.02, hw * 1.05, o), lerp(-0.01, 0.0, o), 0.02 * sd]), fm = frame(e, d, f), z = pop(sat(o0 * 1.6 - 0.6)) * (o0 > 0.4 ? room(e) : 1); if (z > 0.02) S.push('bl_star', mul4(fm, trs([0, 0.012, 0], [-0.2 * sd * 0, i * 1.3, -sd * 0.42], 0.62 * z)), ONE, 0.4 + 0.9 * lum); if (z < 0.98 && o0 < 1) S.push('bl_bud', mul4(fm, trs([0, 0.01, 0], [Math.PI + 0.12 * Math.sin(t * 0.9 + i), i, sd * 0.35 + 0.12 * Math.sin(t * 0.7 + i * 2)], (1.7 + 0.35 * noise3(i * 3.3, 6, 6)) * (1 - z))), ONE, 0.5); /* shut, they stand up out of the vine, pale and pointed: that is how a closed bridge is known for a flower */ }
      }
      if (lum > 0.03 && i % 2 === 0) this.glows.push({ at: mad(p, d, 0.06), r: 0.46, a: 0.05 * lum * (1 + 0.2 * Math.sin(t * 1.3 + i)), c: up0 });
    }
    // (from as far off as one looks for it the small buds are beads on a chain: two of them have swollen, and are pink, and nothing else out there is)
    for (const [q, z, a] of [[0.34, 4.5, 0.4], [0.69, 3.8, -0.55]]) { const s = q * total, o0 = openAt(near(s)); if (o0 < 1) { const [d] = at(s), c = at(Math.min(total, s + 0.05))[0]; S.push('bl_bud', mul4(frame(pos(s), d, tangent(sub(c, d), d)), trs([0, -0.05 * z, 0], [Math.PI + 0.1 * Math.sin(t * 0.8 + q * 9), q * 5, a + 0.08 * Math.sin(t * 0.6 + q * 7)], z * (1 - pop(sat(o0 * 1.6 - 0.2))))), PINK, 0.9); } }
    if (lum > 0.05) S.light(pos(total / 2, 0.35), 2.0, 0.34 * lum, [0.55, 0.85, 2.1]);
    for (const e of [0, 1]) { const s = e ? total : 0, [d, h] = at(s), q = at(e ? total - 0.1 : 0.1)[0]; const rm = frame(scale(d, R + h - 0.005), d, sub(q, d)), r1 = room(scale(d, R + h)), z0 = pop(smooth(0.02, 0.3, over)) * r1; S.push('bl_root', mul4(rm, trs([0, 0, 0], [0, 0, 0], [1, lerp(0.16, 1, r1), 1]))); for (const [sx, sy, sz, k2] of [[0.085 + 0.02, 0.15, 0.03, 0.8], [-0.115, 0.125, 0, 0.7]]) if (z0 > 0.02) S.push('bl_star', mul4(rm, trs([sx, sy * r1, sz], [0.5, 0, sx > 0 ? -0.5 : 0.5], k2 * z0)), ONE, 0.3 + 0.7 * lum); }
  }

  // ---------------------------------------------------------------- sluice
  /** Things that stand as they stood: put together once, and again only when `key` changes. */
  private again(S: Stage, of: object, key: number, make: (push: Stage['push']) => void) { let q = this.kept.get(of); if (q?.key !== key) { const all: Parameters<Stage['push']>[] = []; make((...a) => { all.push(a); }); this.kept.set(of, (q = { key, all })); } for (const [k, m, t, g] of q.all) S.push(k, m, t, g); }
  private kept = new WeakMap<object, { key: number; all: Parameters<Stage['push']>[] }>();
  private sluice(S: Stage, x: Sluice, dt: number) {
    const { w } = S, def = w.def.sluices?.find((q) => q.id === x.id), th = (def?.w ?? 2.4) * DEG * R * 0.92, top = lerp(x.closed, x.openH, x.k), Lw = angle(x.from, x.to) * R, mid = norm(add(x.from, x.to)), al = tangent(sub(x.to, x.from), mid), n = Math.max(3, Math.round(Lw / 0.1)); let st = this.wheels.get(x); if (!st) this.wheels.set(x, (st = { a: x.k * 5, v: new Spring(), k: x.k }));
    const floor = Math.min(x.openH, x.closed) - 0.25, h = Math.max(0.05, top - floor);
    this.again(S, x, x.k, (push) => {
    for (let i = 0; i < n; i++) { const d = slerp(x.from, x.to, (i + 0.5) / n), f = cross(tangent(al, d), d), m = frame(scale(d, R + top), d, f), sh = 0.9 + 0.16 * noise3(i * 4.7, 3, 3), wd = Lw / n / 0.1; push('sl_board', mul4(m, trs([0, -0.012, 0], [0, 0, 0], [wd, h, th])), [sh, sh, sh]); push('sl_tread', mul4(m, trs([0, 0, 0], [0, 0, 0], [wd, 1, th])), [sh * 1.04, sh, sh]); }
    for (const y of [-0.09, -0.34]) if (h > -y + 0.06) push('sl_strap', mul4(frame(scale(mid, R + top + y), mid, cross(al, mid)), trs([0, 0, 0], [0, 0, 0], [Lw, 1, th])));
    });
    const ends = [x.from, x.to].map((p, i) => norm(mad(p, al, ((i ? 1 : -1) * 0.055) / R))), pier: V3[] = []; for (const p of ends) { const y = Math.max(w.terrain.spot(p), x.closed - 0.12); S.push('sl_pier', frame(scale(p, R + y), p, cross(al, p))); pier.push(scale(p, R + y + 0.4)); }
    // wheel and the rope that runs from it to the nearer pier
    const who = w.walkers.some((e) => e.state === 'crank' && (e.doing ?? e.goal?.target) === x.id && e.t > 0.3), dk = (x.k - st.k) / Math.max(dt, 1e-4); st.k = x.k; st.a += st.v.to(who ? 4.4 : dk * 5.2, who ? 12 : 9, Math.max(dt, 1e-4)) * dt;
    const g = w.terrain.spot(x.at), near = angle(x.at, ends[0]) < angle(x.at, ends[1]) ? 0 : 1, m = frame(scale(x.at, R + g), x.at, sub(ends[near], x.at)), wm = mul4(m, trs([0, WHEEL.y, 0], [0, st.a, 0])); S.push('sl_post', m); S.push('sl_wheel', wm); this.knobs.set(x.id, xform(wm, [0, 0.036, WHEEL.r])); this.fires.set(x.id, xform(wm, [0, 0, 0]));
    this.again(S, st, 0, (push) => { const a = xform(m, [0.04, 0.15, 0]), b = pier[near], D = len(sub(b, a)), seg = clamp(Math.round(D / 0.22), 2, 14); let last = a; for (let i = 1; i <= seg; i++) { const u = i / seg, d = norm(mix3(a, b, u)), y = lerp(len(a), len(b), u) - Math.sin(u * Math.PI) * Math.min(0.12, D * 0.09); const p = scale(d, Math.max(y, R + w.terrain.spot(d) + 0.02)); push('c_rope', bone(last, p, 1, x.at, 0.8)); last = p; } });
  }

  // ---------------------------------------------------------------- the whale
  private whale(S: Stage, x: Whale) {
    const { w, time: t } = S, dt = clamp(S.dt, 1e-4, 0.05); let s = this.whales.get(x); const fresh = !s; if (!s) this.whales.set(x, (s = { ph: 0, bend: new Spring(), eff: new Spring(), lie: new Spring(x.stranded ? 1 : 0), dir: [...x.dir] as V3, sup: [0, 1, 2, 3].map(() => new Spring()), blink: 3, lid: new Spring(0.4), alt: new Spring(x.alt), flop: 4, puff: 9, up: new Spring(), to: new Spring(), near: new Spring(), gap: 0, curl: new Spring(), tail: 0, look: 0 }));
    const rate = Math.asin(clamp(dot(cross(s.dir, x.dir), x.at), -1, 1)) / dt; s.dir = [...x.dir] as V3; const lie = s.lie.to(x.stranded ? 1 : 0, 2.2, dt), go = s.eff.to(x.stranded ? 0 : 0.22 + 0.78 * sat(x.v / 2.4), 2.2, dt), bend = s.bend.to(clamp(rate / Math.max(0.8, x.v), -0.55, 0.55), 2.6, dt);
    s.ph = (s.ph + dt * (1.1 + 4.4 * go)) % (TAU * 50); s.flop -= dt; if (s.flop < -1.1) s.flop = 3.5 + 4 * sat(noise3(t, 1, 1) + 0.5); if ((s.blink -= dt) < -0.22) s.blink = 2.4 + 3 * sat(noise3(t * 3, 9, 1) * 0.5 + 0.5);
    const wet = x.stranded ? -9 : w.water.surfaceAt(x.at) - (x.rider ? 0.24 : 0.4); let ride = s.alt.to(Math.max(x.alt, wet), 14, dt); if (fresh) ride = s.alt.x = x.alt; else if (ride < wet) ride = s.alt.x = wet;
    // close by he is a little smaller than from far off, where he has to be found (as she is, see `loom`)
    const big = lerp(1, 0.88, smooth(26, 58, 1 / S.px(scale(x.at, R + ride)))), F0 = frame(scale(x.at, R + ride), x.at, x.dir), still = (1 - sat((Math.abs(x.v) - 0.25) / 0.6)) * (1 - lie);
    // Whoever stands on the shore before him: he puts his head up to her out of the water, and turns it a little, so that he can see her.
    let her: Walker | null = null, hl: V3 = [0, 0, 0]; if (!x.rider) for (const e of w.walkers) { if (e.vessel || e.state === 'swim' || e.state === 'hop') continue; const q = into(F0, scale(e.pos, R + e.alt)); if (q[2] > 0.35 && Math.hypot(q[0], q[2] - 1.1 * big) < 1.15 && (!her || Math.hypot(...q) < Math.hypot(...hl))) { her = e; hl = q; } }
    const up = s.up.to(her ? still : 0, 1.7, dt), to = s.to.to(her ? clamp((hl[0] / Math.max(0.5, hl[2])) * 0.9, -0.62, 0.62) : 0, 1.7, dt), near = s.near.to(her && still > 0.5 && Math.abs(hl[0]) < 0.6 ? clamp(s.near.x + s.gap, -0.24, w.complete ? 0.4 : 0.24) : 0, 1.3, dt);
    // Where the pool is too short for him he lies in it bent, with his tail round to whichever side there is water on.
    if (still < 0.5) s.tail = 0; else if ((s.look -= dt) < 0) { s.look = 0.5; const sd = cross(x.at, x.dir), sea = w.water.surfaceAt(x.at) - 0.3; let low = 1e9; for (const c of [0, 0.5, -0.5, 1, -1]) { let k = 0.05 * Math.abs(c - s.tail); for (const z of [-0.5, -0.75, -1, -1.25]) k += Math.max(0, w.terrain.spot(norm(mad(mad(x.at, x.dir, (z * big) / R), sd, (c * 0.55 * z * z * big) / R))) - sea); if (k < low - 1e-4) { low = k; s.tail = c; } } }
    const curl = s.curl.to(s.tail, 1.1, dt);
    const flop = s.flop < 0 ? Math.sin((-s.flop / 1.1) * Math.PI) * lie : 0, br = Math.sin(t * lerp(1.3, 1.15, lie)), side = cross(x.at, x.dir), m = mul4(frame(scale(x.at, R + ride + (1 - big) * 0.3 * (1 - lie) + (0.075 * sat(w.water.depthAt(x.at) / 0.25) - 0.02) * lie), x.at, x.dir), trs([0, 0, near], [0, 0, 0.11 * lie - bend * 0.35 + 0.035 * Math.sin(t * 0.7) * (1 - lie)], [big * (1 + 0.03 * lie), big * (1 - 0.035 * lie), big])); void side;
    // the ground holds up nose and tail where it is higher than his belly; and his chin, where he has laid it on her beach
    const under = (z: number, sink: number) => (w.terrain.spot(norm(mad(x.at, x.dir, (z * big + near) / R))) - ride) / big - sink - 0.36 * Math.pow((z + 0.1) / 1.5, 1.7), zs = [-1.15, -0.6, 0.6, 1.2], sup = s.sup.map((q, i) => { const d = norm(mad(x.at, x.dir, zs[i] / R)), v = lie > 0.02 ? clamp(w.terrain.spot(d) - x.alt, -0.12, 0.34) * lie : i > 1 && up > 0.02 ? clamp(i > 2 ? under(1.2, 0.1) : Math.max(under(0.6, 0.02), 2 * under(0.9, 0.04) - under(1.2, 0.1)) /* (over the edge of it, too, with his throat) */, 0, 0.5) * up : 0; return fresh ? (q.set(v), v) : q.to(v, 5, dt); });
    const lift = (z: number) => { const K = [-1.15, -0.6, 0, 0.6, 1.2], V = [sup[0], sup[1], 0, sup[2], sup[3]]; let j = 0; while (j < 3 && z > K[j + 1]) j++; const h = K[j + 1] - K[j], u = sat((z - K[j]) / h), d = (i: number) => (i < 1 || i > 3 ? 0 : (V[i + 1] - V[i - 1]) / (K[i + 1] - K[i - 1])); return lerp(V[j], V[j + 1], u * u * (3 - 2 * u)) + h * u * (1 - u) * (d(j) * (1 - u) - d(j + 1) * u); }; // (without a stop at any of them: his neck goes on into his head)
    const env = (z: number) => Math.pow(sat((0.45 - z) / 1.55), 1.7), yy = (z: number) => env(z) * (0.05 + 0.2 * go) * Math.sin(s!.ph + z * 1.9) * (1 - 0.8 * lie) + 0.02 * go * Math.sin(s!.ph + 2.4) * sat(z) - (z * z) / (2 * R) * (1 - lie) + lift(z) + env(z) * flop * 0.12 - 0.03 * lie * env(z) + still * ((0.2 + 0.035 * Math.sin(t * 0.8)) * smooth(-0.7, -1.24, z) - 0.07 * env(z)) /* (at rest the root of his tail hangs in the water, and the flukes come up out of it again) */ + 0.36 * up * Math.pow(sat((z + 0.1) / 1.5), 1.7), xx = (z: number) => bend * z * z * 0.42 + (z < 0 ? curl * z * z * 0.55 : to * up * Math.pow(z / 1.4, 1.6)) + 0.02 * Math.sin(t * 0.6 + z) * (1 - lie);
    const sec = (z: number, k = 1) => { const e = 0.04, py = Math.atan((yy(z + e) - yy(z - e)) / (2 * e)), px = Math.atan((xx(z + e) - xx(z - e)) / (2 * e)); return mul4(m, trs([xx(z), yy(z) + axisY(z), z], [-py, px, 0], [k, k, 1])); };
    const swell = (z: number) => 1 + (0.012 + 0.018 * lie) * br * Math.exp(-((z - 0.25) ** 2) * 2.2); for (let i = 0; i < SLICES; i++) S.push('wh_' + i, sec(SPINE[i], swell(SPINE[i])));
    const chin = 1.2 - HEAD_Z, head = mul4(m, trs([xx(HEAD_Z), yy(HEAD_Z) + axisY(HEAD_Z), HEAD_Z], [-Math.atan((yy(1.2) - yy(HEAD_Z)) / chin), Math.atan((xx(1.2) - xx(HEAD_Z)) / chin), 0], [swell(HEAD_Z), swell(HEAD_Z), 1])); /* (his head does not bend: it points to where his chin is to be) */ S.push('wh_head', head);
    s.gap = 0; if (her) { const v = into(frame(scale(her.pos, R + her.alt), her.pos, x.dir), xform(head, hideAt(1.38, 0))); s.gap = Math.hypot(v[0], v[2]) - (her.state === 'sit' ? 0.3 /* (before her feet, not on them) */ : 0.2); }
    { const z = -0.02, h = sec(z, swell(z)); S.push('wh_hump', mul4(h, trs([0, (backY(z) - axisY(z)) * 1 - 0.012, 0]))); }
    { const q = sec(-1.06), dy = env(-1.06) * (0.05 + 0.2 * go) * Math.cos(s.ph - 1.06 * 1.9 - 0.7) * (1 - 0.8 * lie); for (const sd of ['L', 'R']) S.push('wh_fluke' + sd, mul4(q, trs([0, 0, 0.0], [dy * 2.1 + 0.25 * flop, 0, (sd === 'L' ? -1 : 1) * (0.1 * lie + dy * 0.6)]))); }
    for (const sd of [1, -1]) { const q = sec(0.42), a = lerp(-0.42 + 0.22 * Math.sin(t * 0.9 + sd * 0.4) * (0.5 + go * 0.5) + 0.12 * sd * bend, -0.2 + 0.34 * flop * (sd > 0 ? 1 : 0.2), lie); S.push(sd > 0 ? 'wh_finL' : 'wh_finR', mul4(q, trs([sd * 0.285, -0.115, 0.0], [0.12 * Math.sin(t * 0.9 + 1) * (1 - lie), sd * lerp(0.32, 0.18, lie), sd * a]))); }
    const lid = s.lid.to(s.blink < 0 ? 1 : 0.22 + 0.34 * lie - 0.08 * go + (her && this.figs.get(her)?.pats ? 0.4 : 0) /* (it does him good) */, s.blink < 0 ? 26 : 9, dt); let eye: V3 = xform(head, [0, 0.1, 0.2]); for (const sd of [1, -1]) { const p = eyeAt(sd), e = mul4(head, trs([p[0] * 0.965, p[1], p[2]], [0, sd * 1.32, 0], 1.5)); if (her && sd * hl[0] >= 0) eye = xform(e, [0, 0, 0]); S.push('wh_eye', e); S.push('wh_lid', mul4(e, trs([0, 0, 0], [lerp(-1.05, 0.12, lid), 0, 0]))); S.push('wh_lid', mul4(e, trs([0, 0, 0], [lerp(1.0, 0.55, lid), 0, Math.PI], 0.99))); }
    if (her && up > 0.3) { const sh = scale(her.pos, R + her.alt + 0.3); let best = 9, at: V3 = sh; for (const z of [0.72, 0.84, 0.96, 1.08, 1.2, 1.32]) { for (const a of [116, 134, 152, 172, -152, -134, -116]) { if (Math.abs(z - EYE.z) < 0.09 && Math.abs(a) < 130) continue; const p = xform(head, hideAt(z, a * DEG)), d = len(sub(p, sh)) + 0.5 * Math.max(0, z - 1.06) + 0.0011 * (180 - Math.abs(a)) /* (on top of his snout, and not at the very tip of it, where he only seems to bump into her sleeve) */; if (d < best) { best = d; at = p; } } } this.hide.set(her.id, { at, eye }); }
    const z = -0.3, sm = mul4(sec(z), trs([0, backY(z) - axisY(z) - 0.012, 0])); this.seats.set(x.id, { m: basis(norm([sm[0], sm[1], sm[2]]), norm([sm[4], sm[5], sm[6]]), norm([sm[8], sm[9], sm[10]]), [sm[12], sm[13], sm[14]]), kind: 'whale', hip: 0.036, feet: [[0.152, -0.062, 0.1], [-0.152, -0.062, 0.1]], go }); void damp;
  }

  // ---------------------------------------------------------------- blended pass
  drawOpaque(_w: World, _c: Camera, _o: FrameOpts) { if (!this.lids.length && !this.quads.length) return; const gl = this.gl, p = this.lp; p.use(); gl.colorMask(false, false, false, false); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.lVao); for (const m of this.lids) { gl.uniformMatrix4fv(p.u('uM'), false, m); gl.drawArrays(gl.TRIANGLES, 0, this.lN); } gl.bindVertexArray(this.qVao); for (const m of this.quads) { gl.uniformMatrix4fv(p.u('uM'), false, m); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.enable(gl.CULL_FACE); gl.colorMask(true, true, true, true); }
  drawBlend(w: World, c: Camera, _o: FrameOpts) {
    const gl = this.gl; gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); this.drawMarks(w);
    if (this.auras.length) { const p = this.ap, k = this.r.col.lamp; p.use(); gl.bindVertexArray(this.empty); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.uniform3f(p.u('uX'), c.right[0], c.right[1], c.right[2]); gl.uniform3f(p.u('uY'), c.top[0], c.top[1], c.top[2]); for (const a of this.auras) { const q = a.back ? mad(a.p, norm(sub(a.p, c.eye)), a.back) : a.p; gl.uniform4f(p.u('uAt'), q[0], q[1], q[2], a.r); gl.uniform4f(p.u('uCol'), k[0] * 0.95, k[1] * 0.72, k[2] * 0.6, 0.72 * a.k); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    gl.blendFunc(gl.ONE, gl.ONE);
    if (this.beams.length) { const p = this.bp; p.use(); gl.bindVertexArray(this.empty); const k = this.r.col.lamp; for (const b of this.beams) { const V = norm(sub(c.eye, b.p)); gl.uniform4f(p.u('uAt'), b.p[0], b.p[1], b.p[2], 1.35); gl.uniform4f(p.u('uDir'), b.d[0], b.d[1], b.d[2], 10.5); gl.uniform4f(p.u('uCol'), k[0], k[1] * 1.15, k[2] * 1.6, 0.24 * b.k); gl.uniform1f(p.u('uFace'), Math.pow(Math.max(0, dot(b.d, V)), 6)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    // a halo belongs to the dark: under a bright sky only its heart is left
    const day = lerp(1, 0.34, this.day), bloom = (g: { at: V3; r: number; a: number; c: number[] }, k = 1) => this.r.sky.glow(g.at, g.r * lerp(0.8, 1, day), g.c, g.a * day * k, c.right, c.top); for (const g of this.glows) bloom(g);
    // Light in the air has no business on people: it turns a red coat into more fire. Theirs is the only 2 in the alpha of the plate, so the factor min(0, 1 − alpha) is −1 on them and 0 on everything else, and takes back what was just added. (Where a plate cannot hold a 2 it does nothing.)
    if (this.glows.length) { gl.blendFuncSeparate(gl.SRC_ALPHA_SATURATE, gl.ONE, gl.ZERO, gl.ONE); for (const g of this.glows) if (w.walkers.some((e) => len(sub(g.at, scale(e.pos, R + e.alt + 0.3))) < g.r + 0.5)) bloom(g, 0.85); gl.blendFunc(gl.ONE, gl.ONE); }
    // Her light shows faintly through whatever stands in front of it, so long as that is not the planet itself: only the covered part is drawn, and never smaller than can be seen. An empty lantern shows as a breath of moonlight.
    gl.depthFunc(gl.GREATER); for (const e of w.walkers) { const l = this.figs.get(e)?.lantern; if (!l || this.behind(l, c.eye)) continue; const v = sub(c.eye, l), d = len(v), u = (c.proj[5] * this.r.post.h) / 2 / d; /* (held out toward the eye, so that she herself does not count as something in front of it) */ this.r.sky.glow(mad(l, v, 0.45 / d), Math.max(0.42, (17 * this.r.px) / u), e.flame ? this.r.col.lamp : this.r.col.light, (e.flame ? 0.3 : 0.2) * lerp(1, 0.6, this.day), c.right, c.top); } gl.depthFunc(gl.LESS);
    if (this.flames.length) { const p = this.fp, k = this.r.col.lamp; p.use(); gl.bindVertexArray(this.empty); for (const f of this.flames) { gl.uniform4f(p.u('uAt'), f.p[0], f.p[1], f.p[2], f.s * (0.7 + 0.3 * sat(f.k))); gl.uniform3f(p.u('uUp'), f.up[0], f.up[1], f.up[2]); gl.uniform4f(p.u('uCol'), k[0], k[1], k[2], sat(f.k)); gl.uniform1f(p.u('uSeed'), f.seed); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    gl.enable(gl.CULL_FACE);
  }
  private behind(p: V3, eye: V3) { const d = sub(p, eye), l = Math.hypot(...d), q = scale(d, 1 / l), b = -dot(eye, q); if (b < 0 || b > l) return false; const x = mad(eye, q, b); return dot(x, x) < (R - 0.25) ** 2; }
  private drawMarks(w: World) {
    const seen = this.r.fx.marks; if (seen < 0.02) return; const gl = this.gl, t = this.now, L = this.r.col.light; this.marks = this.marks.filter((m) => { const e = w.walkers.find((x) => x.id === m.who); return t - m.t < 2.6 || (!!e?.goal && !e.vessel); }); if (!this.marks.length) return;
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); const p = this.rp; p.use(); gl.bindVertexArray(this.rVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.rBuf);
    for (const m of this.marks) {
      const age = t - m.t, e = w.walkers.find((x) => x.id === m.who); if (m.target) { const q = w.entityAt(m.target); if (q) m.at = q; } const big = m.target && w.whales.some((x) => x.id === m.target) ? 0.95 : m.target && w.boats.some((x) => x.id === m.target) ? 0.55 : m.target ? 0.26 : 0.13;
      const vs = m.target && (w.boats.find((x) => x.id === m.target) ?? w.whales.find((x) => x.id === m.target)), lv = vs ? Math.max(w.footing(m.at), w.water.surfaceAt(m.at)) : -99;
      const held = e?.goal ? 0.2 + 0.07 * Math.sin(t * 2.4) : 0; this.ring(w, m.at, big + 0.52 * Math.pow(1 - sat(age / 0.75), 2.4), 0.022 + 0.012 * (1 - sat(age / 0.75)), L, Math.max(0.85 * smooth(0, 0.09, age) * (1 - smooth(0.75, 2.1, age)), held * smooth(0.1, 0.8, age)) * seen, lv);
      if (age < 1.15 && age > 0.13) this.ring(w, m.at, big + 0.26 * Math.pow(1 - sat((age - 0.13) / 0.7), 2), 0.012, L, 0.5 * smooth(0.13, 0.25, age) * (1 - smooth(0.55, 1.15, age)) * seen, lv);
    }
  }
  private ring(w: World, at: V3, r: number, th: number, c: number[], a: number, level = -99) {
    if (a < 0.01) return; const gl = this.gl, d = this.rData, x = tangent([0, 1, 0], at), y = cross(at, x), H: number[] = []; for (let i = 0; i < 16; i++) { const q = norm(add(at, add(scale(x, (Math.cos((i / 16) * TAU) * r) / R), scale(y, (Math.sin((i / 16) * TAU) * r) / R)))); H.push(Math.max(w.footing(q), w.water.depthAt(q) > 0.02 ? w.water.surfaceAt(q) : -99)); } if (level > -9) for (let i = 0; i < 16; i++) H[i] = clamp(H[i], level - 0.14, level + 0.1);
    let o = 0; for (let i = 0; i <= 64; i++) { const an = (i / 64) * TAU, f = (i / 64) * 16, j = Math.floor(f), h = lerp(H[j % 16], H[(j + 1) % 16], f - j) + 0.028, cs = Math.cos(an), sn = Math.sin(an); for (const s of [-1, 1]) { const q = (r + s * th) / R, v = norm([at[0] + (x[0] * cs + y[0] * sn) * q, at[1] + (x[1] * cs + y[1] * sn) * q, at[2] + (x[2] * cs + y[2] * sn) * q]); d[o++] = v[0] * (R + h); d[o++] = v[1] * (R + h); d[o++] = v[2] * (R + h); d[o++] = s; d[o++] = an; } }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); gl.uniform4f(this.rp.u('uCol'), c[0], c[1], c[2], a); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 130);
  }
}
