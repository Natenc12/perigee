// The camera's manners. Keeps Ebba company, leans over the water when she is waiting for it, steps back when the moon is being moved and stays where it then
// is, shows where the next lamp is, looks where the player or the story points, and comes down beside her at the end.
//
// Every frame it has one Shot (where to look, from what angle, how close, and where in the frame the subject stands) and the camera eases into it.
// `fit` is the heart of it: given things that must be in the picture, it steps back and slides the plate by as little as it can. Two searches stand on it. When something
// has happened, `choose` turns the world, tilts it and steps back until she, the lamp that is next and the moon are in one picture, at the least cost; the view it finds is
// then kept, and only follows her. `seek` looks from anywhere at all, for the pictures somebody has asked for.
import { R, cellAt } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, damp, dot, lerp, mad, norm, rotate, scale, slerp, smooth, sub, tangent } from '../core/math.ts';
import { Camera, Lay, Shot } from '../render/camera.ts';
import type { World } from '../sim/world.ts';
import { Sight, figure } from './sight.ts';

/** Something that ought to be in the picture: its middle, and how much room it wants round it, in world units. */
export interface Thing { p: V3; r: number }
/** …and what it costs to do without it. `hand`: a moon, or the place for one, where a hand has to be able to take her: on the near side, well inside the outline of her sphere. */
export interface Part extends Thing { k: number; hand?: boolean }
export type Rect = [l: number, r: number, b: number, t: number];
interface Look { focus: V3; zoom: number; until: number; tall: number; tilt?: number; shot?: Shot; /** the player asked for it: it keeps its place until they do something else */ keep?: boolean }
interface Lens { w: number; vmax: number; /** how fast the picture may slide in the window, half-heights a second */ slip?: number }
/** How the world is turned and tilted for ordinary play, and what the picture holds besides her. */
interface View { key: string; yaw: number; tilt: number; lamp: boolean; yard: boolean; moon: boolean; mate: boolean; t: number; bad: number }

const TOWER = 2.5; // the lighthouse, with a little sky over it
const KEEP = 40;   // s a view the player asked for stands when they do nothing at all
/** How tall and how wide the solid things are that she can be lost behind. */
const BULK: Record<string, [h: number, r: number]> = { house: [0.95, 0.5], hut: [0.8, 0.4], longhouse: [0.95, 0.6], boatshed: [0.95, 0.5], lighthouse: [2.4, 0.4], chapel: [1.4, 0.45], windmill: [1.7, 0.4], storehouse: [1.1, 0.45], pine: [1.3, 0.35], pine_bent: [1, 0.4], willow: [1.2, 0.5], maple: [1.3, 0.5], birch: [1.3, 0.3], olive: [0.9, 0.4], snow_pine: [1.3, 0.35], sea_stack: [1.4, 0.35], rock_tall: [1, 0.3], standing_stone: [0.8, 0.15], pavilion: [0.9, 0.5] };
/** …and the lamps that are more than a post. */ const STOUT: Record<string, [h: number, r: number]> = { shrine: [0.72, 0.26], stone: [0.5, 0.2] };
const TURNS = [0, 25, -25, 50, -50, 75, -75, 105, -105, 140, -140, 180].map((d) => d * DEG), DOWN = [0, 11, 22, 33].map((d) => d * DEG);

export class Director {
  /** Player's preferred closeness 0..1, how far the world is turned round the focus (rad), and tilt offset. */
  zoom = 0.33; yaw = 0; tilt = 0; calm = false; drop = 0; /** what the shell is doing, and whether somebody is speaking: kept up to date by the guide */ mode = 'title'; talking = false; /** s since the finger that holds the moon has moved */ still = 0;
  /** Parts of the window under paper (the end plate), 0..1 from each edge. */ cover = { left: 0, right: 0, top: 0, bottom: 0 };
  /** What is printed over the picture, in −1..1: where the scale of distances begins, and the boxes that words, names and buttons take up. The guide measures them. */ scale = 1; taken: Rect[] = []; /** …and of these, what is being said */ words: Rect[] = []; /** what stands in the way of the eye; made when the chapter closes */ sight: Sight | null = null;
  override: null | { focus: V3; zoom?: number; tilt: number; rate?: number; seat?: [number, number]; rise?: number; /** half-height of the picture, instead of `zoom` */ half?: number; up?: V3; things?: Thing[] } = null;
  /** How much the player has turned and zoomed so far (radians; log of the factor): the prompts look at it. */ turned = 0; zoomed = 0;
  /** The lamp the camera has just turned to by itself, so that it can be made to glint. */ glance: string | null = null;
  /** The lamp the chapter means to have lit next. (The nearest one may be one that the roads still to come will drown.) */ aim: string | null = null;
  /** Counts the times the player has asked to be shown something, and what it was: help that is about something else makes way. */ sought = 0; what: V3 | 'moon' | null = null;
  private t = 0; private look: Look | null = null; private later: Look | null = null; private asked: Shot | null = null; private pushIn = 0; /** s the opening picture still stands, and has stood */ private held = 0; private openT = 0; private first: V3 = [0, 0, 1]; private openZoom = 0;
  private order: object | null = null; private orders = 0; private mine = false; private tide = false; private tideT = 0; private grip: Shot | null = null; private gripT = 9; private lit = -1; private lightT = 1e9; private seen = 0; private closed: Shot | null = null; private last: { yaw: number; tilt: number; moon: boolean; at: V3; t: number; key: string } | null = null; /** how high the last words have stood */ private sill = -1; /** s the moon has been missing from the last picture though she was meant to be in it */ private lost = 0; private lostT = 0;
  private fv: V3 = [0, 0, 0]; private v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 }; private cap = 9; private capT = 0; private peekT = 0; private house: V3 | null = null; private bulk: { at: V3; h: number; r: number }[] = [];
  private view: View | null = null; /** the picture as a drag has left it, for as long as nothing else has happened */ private kept: { shot: Shot; key: string; /** the lamp was in it */ lamp: boolean } | null = null; private gripKey = ''; /** the moon was put where she is by the player: she belongs in the picture */ private hand = false; private her_: V3 = [0, 0, 1]; private done = false;
  private keepTilt = 0; private keepZoom = 0; private tilted = false; /** what the player's own picture turns on, if it is not she */ private pin: { at: V3; seat: [number, number] } | null = null; /** the distance the moon was last sent to, and s since */ private near = 0; private nearT = 99;
  constructor(private cam: Camera) {}

  reset(w: World) {
    const c = w.def.camera, C = this.cam; this.first = norm(c?.at ?? w.walkers[0].pos); this.yaw = (c?.yaw ?? 0) * DEG; this.tilt = 0; this.zoom = 0.36 + 0.06 * (1 - smooth(360, 640, C.px)); this.openZoom = authored(c?.zoom ?? 0);
    C.focus = this.first; C.up = this.want(C.focus); C.reach = w.moonR + 4.5; this.override = this.look = this.later = this.asked = this.grip = this.closed = this.order = this.glance = this.last = this.view = this.kept = this.pin = this.aim = this.what = null; this.pushIn = 0; this.drop = 0; this.held = 4.5; this.openT = 0; this.mode = 'loading'; this.mine = this.tide = this.hand = this.tilted = this.done = false; this.gripT = 9; this.lit = w.litCount; this.lightT = 1e9; this.cap = 9; this.fv = [0, 0, 0]; this.v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 };
    this.near = w.moon.nearTarget; this.nearT = 99; this.scale = w.moon.range[1] - w.moon.range[0] > 0.01 ? 0.84 : 1; this.taken = []; this.words = []; this.sight = null; this.sill = -1; this.lost = 0; this.her_ = w.walkers[w.active].pos;
    this.house = (w.def.props ?? []).find((p) => p.kind === 'lighthouse')?.at ?? null; const solid = (at: V3, [h, r]: [number, number], s = 1, up = 0) => ({ at, h: w.terrain.height(at) + h * s + up, r: r * s });
    this.bulk = [...(w.def.props ?? []).filter((p) => BULK[p.kind]).map((p) => solid(p.at, BULK[p.kind], p.s, p.up)), ...w.lamps.filter((l) => STOUT[l.kind]).map((l) => solid(l.at, STOUT[l.kind]))];
    const s = this.opening(w); C.tilt = s.tilt; C.zoom = s.zoom; C.seat = s.seat; C.rise = s.rise; C.focus = s.focus; C.up = s.up;
  }

  // ------------------------------------------------------------ what others ask of it
  /** The picture is the player's own just now: nothing else holds it. */
  get own() { return this.mine && !this.look && !this.asked && !this.closed && !this.override; }
  /** Look at something for a while. */
  lookAt(at: V3, zoom = 0.55, secs = 3) {
    if (this.asked || (this.look?.keep && !this.done)) return; /* the player has a question; the story can wait */ const L: Look = { focus: norm(at), zoom: authored(zoom), until: this.t + secs, tall: 0.6 };
    if (this.done && zoom <= 0.05) this.later = L; /* the wide world is for when everything has been said: until then we are beside her */ else this.look = L; this.held = 0;
  }
  /** Lean in for a moment. */
  nudge(k = 0.16) { if (!this.calm) this.pushIn = k; }
  /** Turn the world until this place can be seen, with her in the picture too if she is near, and stay there. */
  find(w: World, at: V3) { const near = angle(at, this.her_) < 60 * DEG; this.sought++; this.what = at; this.look = near ? { focus: at, zoom: 0, until: this.t + KEEP, tall: 1, keep: true, shot: this.seek(w, [{ ...this.tall(w, at), k: 9 }, { ...this.her(w), k: 4 }], 9.5) } : { focus: norm(at), zoom: Math.max(0.2, Math.min(this.zoom, 0.4)), until: this.t + KEEP, tall: 1, keep: true }; this.asked = null; this.held = 0; this.grip = null; }
  /** Turn the view until the moon is in it, and her too if that can be done. */
  findMoon(w: World) { this.sought++; this.what = 'moon'; this.toMoon(w); }
  private toMoon(w: World) { this.look = { focus: w.moon.dir, zoom: 0, until: this.t + KEEP, tall: 0, keep: true, shot: this.seek(w, [{ ...moonAt(w), k: 9, hand: true }, { ...this.her(w), k: 4 }], this.far(1.25)) }; this.asked = null; this.held = 0; this.grip = null; }
  /** Hold a picture with all of these in it (the help button's answer), until `present(w, null)`. `stay`: the moon has been put where she is in this very picture, so it goes on as one that a drag has left. */
  present(w: World, parts: Part[] | null, stay = false) {
    if (!parts) { const s = this.asked; this.asked = null; if (s && stay) this.take(w, s); return; }
    this.look = null; this.held = 0; this.asked = this.seek(w, parts, this.far(1.3));
  }
  /** The chapter is over: come down beside her. (It happens by itself once a chapter is complete; this is for whoever wants it sooner.) */
  close() { this.closed ??= { ...this.now() }; }
  /** The player's own turn: the land goes with the hand, both ways. */
  orbit(dx: number, dy: number) { this.claim(); this.turned += Math.hypot(dx, dy); this.yaw += dx; this.cam.orbit(dx, 0); const t = clamp(this.cam.tilt - dy, -62 * DEG, 76 * DEG); if (Math.abs(dy) > 1e-4) this.tilted = true; if (!this.pin) this.tilt += t - this.cam.tilt; this.keepTilt = this.cam.tilt = t; }
  /** …and their own closeness: 1:1 with a pinch, and the picture stays with whatever they are looking at. A wheel comes in lumps, and those are smoothed. */
  zoomBy(f: number) { const was = this.mine && !this.kept; this.claim(); this.zoomed += Math.log(f); const c = this.cam, z = clamp(c.zoomFor(c.field(was ? this.keepZoom : c.zoom) / f), -0.2, 1); this.keepZoom = z; if (!this.pin) this.zoom = z; this.v.zoom = 0; c.zoom = lerp(c.zoom, z, lerp(1, 0.35, smooth(0.06, 0.14, Math.abs(Math.log(f))))); }
  /** Something of the player's stops every move the camera was making of its own accord. */
  private touched() { this.look = this.later = null; this.held = 0; this.lightT = 1e9; this.pushIn = 0; this.glance = null; }
  /** From here the picture is the player's, until somebody is sent somewhere. It goes on from where it is: about her, or about the thing it was showing. */
  private claim() {
    const c = this.cam, L = this.look; if (!this.mine || L || this.asked) {
      const at = L?.keep ? L.focus : L || this.asked ? c.focus : null, s = at && Camera.on(c.lay(c), scale(at, R + 0.4)); this.pin = at && s ? { at, seat: [clamp(s[0], -0.6, 0.6), clamp(s[1], -0.5, 0.5)] } : null;
      this.mine = true; this.tilted = false; this.keepZoom = c.zoom; this.keepTilt = c.tilt; this.yaw = this.facing(this.pin?.at ?? this.her_);
    }
    this.touched(); this.asked = this.grip = this.kept = null; this.gripT = 9;
  }

  // ------------------------------------------------------------ composing
  private north(f: V3, yaw: number): V3 { return tangent(rotate(tangent([0, 1, 0], f), f, yaw), f); }
  private want(f: V3): V3 { return this.north(f, this.yaw); }
  /** How far the picture is turned from north just now, carried over to another place. */
  private facing(p: V3) { const c = this.cam, a = angle(c.focus, p), u = tangent(a > 1e-5 && a < 3.1 ? rotate(c.up, norm(cross(c.focus, p)), a) : c.up, p), n = tangent([0, 1, 0], p); return Math.atan2(dot(cross(n, u), p), dot(n, u)); }
  private now(): Shot { const c = this.cam; return { focus: c.focus, up: c.up, tilt: c.tilt, zoom: c.zoom, seat: [...c.seat], rise: c.rise }; }
  /** The half-height at which the whole planet just fits, times k. */
  private far(k = 1) { return this.cam.field(0) * k; }
  private get tallWindow() { return this.cam.aspect < 1.05; }
  /** Inside this, nothing is cut off or covered: not by the marks in the corners, the scale of distances, the prompt, or the end plate. */
  private get safe(): Rect {
    const c = this.cam, V = this.cover, small = 1 - smooth(360, 640, c.px), r = Math.min(this.scale - 0.02, 0.93), s: Rect = this.tallWindow ? [-0.9, Math.min(r, 0.9), -0.64, 0.84] : [-0.93, r, -0.7, 0.88 - 0.1 * small];
    return [Math.max(s[0], -0.95 + 2 * V.left), Math.min(s[1], 0.95 - 2 * V.right), Math.max(s[2], -0.95 + 2 * V.bottom), Math.min(s[3], 0.95 - 2 * V.top)];
  }
  /** Where the focus stands: 38% down when we are with somebody; the globe itself in the middle when we look at all of it. */
  private seatFor(zoom: number, tilt: number, rise = 0): [number, number] { const c = this.cam, h = c.field(zoom), g = Math.min(h, h * c.aspect), mid = ((R + rise) * Math.sin(tilt)) / h; return [0, clamp(lerp(0.24 * smooth(-0.35, 0.35, tilt) - 0.1 * smooth(0.1, -0.5, tilt), mid, smooth(6.5, 11, g)), -0.7, 0.72)]; }
  private playTilt(z: number) { return lerp(38, 62, smooth(0, 1, z)) * DEG; }
  private overTilt(z: number) { return lerp(22, 48, smooth(0.25, 1, z)) * DEG; }
  private her(w: World, i = w.active): Thing { const a = w.walkers[i]; return { p: scale(a.pos, R + a.alt + 0.45), r: 0.95 }; }
  private tall(w: World, at: V3): Thing { const l = w.lamps.some((x) => x.kind === 'light' && angle(x.at, at) < 0.03) || at === this.house, h = l ? TOWER : 0.8; return { p: scale(at, R + w.terrain.height(at) + h / 2), r: h / 2 + (l ? 0.12 : 0.35) }; }
  /** All of these whole and inside the frame? */
  private holds(l: Lay, things: Thing[], slack = 0.02): boolean { const [L, Q, B, T] = this.safe; return things.every((g) => { const p = Camera.on(l, g.p), rx = g.r / (p[2] * l.tx), ry = g.r / (p[2] * l.ty); return p[2] > 0.5 && p[0] - rx > L - slack && p[0] + rx < Q + slack && p[1] - ry > B - slack && p[1] + ry < T + slack; }); }

  /** Step back (to a half-height of at most `max`) and slide the picture, as little as will do, until all the things are inside the frame. `off`: how far up the shell has slid the whole picture. */
  private fit(s: Shot, things: Thing[], max: number, o: { still?: boolean; side?: number; /** lowest and highest place for the focus itself */ rows?: [number, number]; safe?: Rect; off?: number } = {}): { shot: Shot; ok: boolean; lay: Lay } {
    const c = this.cam, S = o.safe ?? this.safe, off = o.off ?? 0, [L, Q] = S, B = S[2] - off, T = S[3] - off, side = o.side ?? 0.62, [lo, hi] = o.rows ?? [-side - 0.2, side + 0.2], q: Shot = { ...s, seat: [...s.seat] }; let l = c.lay(q), ok = false; max = Math.max(max, l.h);
    for (let n = 0; n < 7; n++) {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const g of things) { const p = Camera.on(l, g.p); if (p[2] <= 0.5) continue; const rx = g.r / (p[2] * l.tx), ry = g.r / (p[2] * l.ty); x0 = Math.min(x0, p[0] - rx); x1 = Math.max(x1, p[0] + rx); y0 = Math.min(y0, p[1] - ry); y1 = Math.max(y1, p[1] + ry); }
      if (x0 > x1) return { shot: q, ok: true, lay: l };
      ok = x0 > L - 0.02 && x1 < Q + 0.02 && y0 > B - 0.02 && y1 < T + 0.02; if (ok) break; const [sx] = q.seat;
      const k = Math.max(o.still ? Math.max((x1 - sx) / Math.max(0.1, Q - sx), (sx - x0) / Math.max(0.1, sx - L)) : (x1 - x0) / (Q - L), (y1 - y0) / (T - B), /* no further than its rows, the focus can go */ (y1 - q.seat[1]) / Math.max(0.1, T - lo), (q.seat[1] - y0) / Math.max(0.1, hi - B)); if (k > 1.001 && l.h < max * 0.999) q.zoom = c.zoomFor(Math.min(max, l.h * Math.min(k, 1.6)));
      const slide = (a: number, b: number, lo: number, hi: number) => (b - a > hi - lo ? (lo + hi - a - b) / 2 : a < lo ? lo - a : b > hi ? hi - b : 0), kk = c.field(q.zoom) / l.h, [ux, uy] = q.seat;
      if (!o.still) q.seat[0] = clamp(ux + slide(ux + (x0 - ux) / kk, ux + (x1 - ux) / kk, L, Q), -side, side); q.seat[1] = clamp(uy + slide(uy + (y0 - uy) / kk, uy + (y1 - uy) / kk, B, T), lo, hi); l = c.lay(q);
    }
    return { shot: q, ok, lay: l };
  }
  /** How much of it lies under something printed: 0 clear, 1 its middle. */
  private covered(l: Lay, g: Thing) { const p = Camera.on(l, g.p), rx = g.r / (p[2] * l.tx), ry = g.r / (p[2] * l.ty); let most = 0; for (const [L, Q, B, T] of this.taken) { const x = Math.min(p[0] + rx - L, Q - p[0] + rx) / rx, y = Math.min(p[1] + ry - B, T - p[1] + ry) / ry; if (x > 0.15 && y > 0.15) most = Math.max(most, Math.min(1, x) * Math.min(1, y)); } return most; }
  /** How badly placed a moon is for a hand: 0 well inside the outline of her sphere as seen from this eye, 1 at the outline and beyond, where a finger's breadth is a quarter of the sky. */
  private outOfReach(p: V3, l: Lay) { const M = Math.hypot(...p), D = Math.hypot(...l.eye), rim = Math.acos(Math.min(1, M / D)), b = angle(norm(p), norm(l.eye)); return smooth(rim - 22 * DEG, rim - 9 * DEG, b); }
  /** Find the view, as near as may be to the present one, from which all the parts can be seen and none is behind the world, or do without the cheapest. The last one is what the picture stands on. For looking round corners: a thousand tries, so not every frame. */
  private seek(w: World, parts: Part[], max: number): Shot {
    const c = this.cam, n0 = c.lay(c), h0 = clamp(n0.h, c.field(0.45), c.field(0.1)), z = c.zoomFor(h0), subj = norm(parts[parts.length - 1].p); let best: Shot = this.now(), low = 1e9, from: [V3, number] = [n0.dir, 0];
    const look = (dir: V3, roll: number, first = false) => {
      let base = angle(dir, n0.dir) * 0.8; const seen: Part[] = []; for (const g of parts) { const r = Math.hypot(...g.p), k = dot(g.p, dir) / r, gone = g.hand ? smooth(0.62, 0.42, k) : r < R + 4 ? smooth(0.46, 0.32, k) : k < 0 ? smooth(R + 2, R + 0.4, r * Math.sqrt(1 - k * k)) : 0 /* (whole beside the world, better than half behind it) */; base += g.k * gone + 0.35 * (1 - k); if (gone < 1) seen.push(g); } if (base > low) return;
      const up0 = first ? n0.top : this.north(dir, roll), cost = base + (first ? 0 : 0.36 * Math.abs(roll) + 0.3 * angle(up0, tangent(n0.top, dir))); if (cost > low) return;
      // The focus must lie in the upright plane through the middle of the picture: take the foot of the last thing (her) on it.
      const right = cross(up0, dir), foot = norm(mad(subj, right, -dot(subj, right))), F = dot(foot, dir) > 0.22 ? foot : dir /* (she is round the other side: then on the middle of what is seen) */, tilt = Math.atan2(dot(F, up0), dot(F, dir)), up = norm(add(scale(up0, Math.cos(tilt)), scale(dir, -Math.sin(tilt)))), s: Shot = { focus: F, up: tangent(up, F), tilt, zoom: z, seat: this.seatFor(z, tilt), rise: 0.3 };
      let lost = 0; for (let set = seen; set.length; ) {
        const f = this.fit(s, set, max, { side: 2 }); if (f.ok) {
          let total = cost + lost + 1.3 * Math.max(0, Math.log(f.lay.h / h0)); for (const g of set) { if (g.hand) total += g.k * this.outOfReach(g.p, f.lay); total += 0.3 * g.k * this.covered(f.lay, g); }
          for (const g of set) if (total < low && Math.hypot(...g.p) < R + 4 && !this.clear(w, g.p, dir)) total += 0.3 * g.k; if (total < low) { low = total; best = f.shot; from = [dir, roll]; } break;
        }
        const out = set.reduce((a, b) => (b.k < a.k ? b : a)); lost += out.k; set = set.filter((g) => g !== out); if (cost + lost > low) break;
      }
    };
    look(n0.dir, 0, true); const rolls = [0, 30, -30, 60, -60, 90, -90, 130, -130, 180].map((x) => x * DEG); for (const q of rolls) look(n0.dir, q); for (let i = 0; i < 110; i++) { const y = 1 - (2 * (i + 0.5)) / 110, s = Math.sqrt(1 - y * y), a = i * 2.399963, dir: V3 = [s * Math.cos(a), y, s * Math.sin(a)]; for (const q of rolls) look(dir, q); }
    // Near the best of them there is a better one.
    for (const step of [9, 5]) { const [d, q] = from, x = tangent([0.3, 1, 0.2], d), y = cross(d, x); if (low < 1e9) for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, t = step * DEG, e = norm(mad(mad(d, x, Math.cos(a) * t), y, Math.sin(a) * t)); for (const r of [0, 14, -14]) look(e, q + r * DEG); } }
    return best;
  }

  /** The first picture: all that matters in it, and nothing cut off by the edge. */
  private opening(w: World): Shot {
    const c = w.def.camera, focus = this.first, tilt = c?.tilt !== undefined ? c.tilt * DEG : 36 * DEG, zoom = this.openZoom, s: Shot = { focus, up: this.want(focus), tilt, zoom, seat: this.seatFor(zoom, tilt), rise: 0.3 }, dir = this.cam.lay(s).dir, things: Thing[] = [this.her(w)], round: Rect = [-0.96, Math.min(0.96, this.scale - 0.02), -0.95, 0.92];
    if (zoom < 0.12) things.push({ p: [0, 0, 0], r: R * 1.02 }); // the whole world or a piece of it, but not all but a sliver
    for (const p of [...w.lamps.filter((l) => l.kind === 'light').map((l) => l.at), ...(w.def.props ?? []).filter((p) => p.kind === 'lighthouse').map((p) => p.at)]) if (dot(p, dir) > 0.05) things.push({ p: scale(p, R + w.terrain.height(p) + 1.5), r: 1.7 });
    if (w.walkers.length > 1 && dot(w.walkers[1 - w.active].pos, dir) > 0.1) things.push(this.her(w, 1 - w.active));
    const m = moonAt(w), sky = !behind(m.p, dir), dark = w.lamps.filter((l) => !l.lit && dot(l.at, dir) > 0.3).slice(0, 3).map((l) => this.tall(w, l.at)); // the first lamps too, where the window is narrow
    if (sky) { // (the moon before the lamps: they are pointed out later, she is who we are; and not under the names in the corner, if a little more sky will do it)
      const corner = this.taken.filter((q) => q[2] > 0.5 && q[0] < -0.7 && q[1] < 0), rects: Rect[] = [round]; if (corner.length) rects.push([Math.min(-0.2, Math.max(...corner.map((q) => q[1])) + 0.03), round[1], round[2], round[3]], [round[0], round[1], round[2], Math.max(0.5, Math.min(...corner.map((q) => q[2])) - 0.03)]);
      for (let n = dark.length; n >= 0; n--) { let best: { shot: Shot } | null = null, low = 1e9; for (const safe of rects) { const f = this.fit(s, [...things, ...dark.slice(0, n), m], this.far(1.45), { safe, side: 1.2 }), v = Math.log(f.lay.h) + 0.8 * this.covered(f.lay, m); if (f.ok && v < low - 0.02) { low = v; best = f; } } if (best) return best.shot; }
    }
    for (let n = dark.length; n >= 0; n--) { const f = this.fit(s, [...things, ...dark.slice(0, n)], this.far(1.2), { safe: round }); if (f.ok || !n) return f.shot; }
    return s;
  }

  // ------------------------------------------------------------ ordinary play
  /** Where she is bound for; if nowhere, the lamp that is next. */
  private bound(w: World): V3 | null { const g = w.walkers[w.active].goal; return (w.def.camera?.lead ?? 1) <= 0 ? null : g ? g.then?.at ?? g.at : this.next(w)?.at ?? null; }
  /** The next lamp to be lit: the one the chapter means, or the nearest whose time has come. */
  private next(w: World) { const e = w.walkers[w.active].pos, A = w.lamps.find((l) => l.id === this.aim && !l.lit && !w.saved(l)); if (A) return A; let best: World['lamps'][number] | null = null, d = 9; for (const l of w.lamps) if (!l.lit && !w.saved(l)) { const a = angle(l.at, e); if (a < d) { d = a; best = l; } } return best; }
  private riseOf(a: { alt: number }) { return clamp(a.alt, -0.5, 4) + 0.3; }

  /** The picture that a view makes with things as they are now: she keeps her place, a little above the middle, and the rest is brought in by stepping back. */
  private arrange(w: World, v: Omit<View, 'key' | 't' | 'bad'>): { shot: Shot; ok: boolean; lay: Lay; set: Thing[] } {
    const c = this.cam, a = w.walkers[w.active], over = this.tide || !!a.vessel, lead = Math.min(1, w.def.camera?.lead ?? 1), z = clamp(this.zoom + this.pushIn, -0.2, 1), h = c.field(z), next = v.lamp ? this.bound(w) : null, far = next ? angle(next, a.pos) : 0; let to = a.pos;
    if (w.walkers.length > 1) { const b = w.walkers[1 - w.active], q = angle(a.pos, b.pos); if (q < 50 * DEG) to = slerp(a.pos, b.pos, 0.25); }
    // Only as far toward the place as it takes to see it over the curve of the world.
    if (next && far > 52 * DEG) to = norm(slerp(to, next, (Math.min(far - 52 * DEG, 26 * DEG, (0.45 * h * Math.min(1, c.aspect)) / R) / far) * lead));
    const up = this.north(to, v.yaw); let tilt = v.tilt; if (next && far < 100 * DEG) for (let i = 0; i < 12 && tilt > 14 * DEG; i++) { if (Math.cos(tilt) * dot(next, to) - Math.sin(tilt) * dot(next, up) > 0.36) break; tilt -= 4 * DEG; }
    tilt = clamp(Math.min(tilt, this.cap), -60 * DEG, 76 * DEG); const rise = this.riseOf(a), base: Shot = { focus: to, up, tilt, zoom: z, seat: this.seatFor(z, tilt, rise), rise }, set: Thing[] = [this.her(w)]; if (over || v.moon) set[0].r = 1.25;
    if (next) set.push(this.tall(w, next)); if (v.mate) set.push(this.her(w, 1 - w.active)); if (v.yard) set.push(this.tall(w, this.light(w)!)); if (v.moon) set.push(moonAt(w));
    // It is she who keeps her place in the picture, however far the focus leans toward where she is going. With the moon or the lighthouse to be got in as well she may stand lower.
    const [hx, hy] = Camera.on(c.lay(base), scale(a.pos, R + rise)), lean = over ? 0 : hy - base.seat[1], reach = this.tallWindow ? 0.42 : 0.34, [lo, hi] = over || (v.moon && this.hand) ? [-0.5, 0.5] : v.moon ? [this.tallWindow ? -0.14 : 0.02, 0.5] : v.yard ? [0.04, 0.36] : [0.02, 0.33], rows: [number, number] = [lo - lean, hi - lean]; base.seat[1] = clamp(base.seat[1], Math.max(lo, 0.02) - lean, Math.min(hi, 0.33) - lean); base.seat[0] = clamp(clamp(hx, -reach, reach) - hx, -reach, reach);
    const max = v.moon ? this.far(this.tallWindow ? 1.12 : 1.22) : next ? this.far(1.02) : v.yard ? Math.min(h * 1.9, this.far(1.02)) : v.mate ? h * 2 : h * 1.1; return { ...this.fit(base, set, max, { rows, side: v.moon ? 0.9 : this.tallWindow ? 0.5 : 0.6 }), set };
  }
  /** What the picture for ordinary play depends on. While this stays the same, so does the picture. */
  private keyOf(w: World) { return [this.orders, w.litCount, this.tide, w.active, w.walkers[w.active].goal ? '' : this.next(w)?.id].join(); }
  private light(w: World) { return w.lamps.find((l) => l.kind === 'light')?.at ?? this.house; }
  /** Something has happened: how should the world be turned now? She must be seen; the place she is bound for, the moon if she was put there by hand or is being waited for, the lighthouse if it is near should be. Turning, stooping and stepping back all cost something. */
  private choose(w: World, key: string): View {
    const c = this.cam, a = w.walkers[w.active], z = clamp(this.zoom, -0.2, 1), h0 = c.field(z), over = this.tide || !!a.vessel, lead = Math.min(1, w.def.camera?.lead ?? 1), N = this.bound(w), far = N ? angle(N, a.pos) : 9, m = moonAt(w), tall = this.tallWindow, light = this.light(w), slides = w.moon.range[1] - w.moon.range[0] > 0.01, mate = w.walkers.length > 1 && angle(a.pos, w.walkers[1 - w.active].pos) < 60 * DEG;
    const cur = this.facing(a.pos), home = (w.def.camera?.yaw ?? 0) * DEG, turn = this.calm ? 2 : 1, top = over ? this.overTilt(z) + this.tilt * 0.35 : this.playTilt(z) + this.tilt, sky = !behind(m.p, c.lay(c).dir);
    const K = { lamp: N && lead > 0 && far < 128 * DEG ? 6 * lead * (far < 98 * DEG ? 1 : 0.7) : 0, yard: light && angle(light, a.pos) < 60 * DEG && light !== N ? 0.7 : 0, moon: !sky ? 0 : over || this.hand ? 8 : slides ? 3 : tall ? 1.7 : 0.9, mate: mate ? 1.4 : 0 }, H = [0.15, 0.45].map((u) => scale(a.pos, R + a.alt + u)), NH = N && scale(N, R + w.terrain.height(N) + 0.5);
    const masks = Array.from({ length: 16 }, (_, i) => ({ lamp: !!(i & 1), yard: !!(i & 2), moon: !!(i & 4), mate: !!(i & 8) })).filter((q) => (Object.keys(K) as (keyof typeof K)[]).every((k) => !q[k] || K[k] > 0)).map((q) => ({ q, lost: (Object.keys(K) as (keyof typeof K)[]).reduce((s, k) => s + (q[k] ? 0 : K[k]), 0) })).sort((p, q) => p.lost - q.lost);
    let best: View = { key, yaw: cur, tilt: top, lamp: false, yard: false, moon: false, mate: false, t: 0, bad: 0 }, low = 1e9; const cap = this.cap; this.cap = 9; const wrap = (x: number) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
    for (const d of TURNS) for (const down of DOWN) {
      const yaw = cur + d, tilt = top - down, swing = turn * 0.5 * Math.abs(d) + 0.12 * wrap(yaw - home) + (over || this.hand ? 0.9 : 2) * down; if (swing >= low || (down && tilt < 10 * DEG)) continue; let sight: number[] = [];
      for (const { q, lost } of masks) {
        if (swing + lost >= low) break; const f = this.arrange(w, { yaw, tilt, ...q }), dir = f.lay.dir; if (!f.ok && q.moon) continue; let s = swing + lost + (f.ok ? 0 : 5) + 2.3 * Math.max(0, Math.log(f.lay.h / h0)); if (s >= low) continue;
        const i = q.lamp ? 1 : 0; sight[i] ??= (this.clear(w, H[0], dir) ? 0 : 2.2) + (this.clear(w, H[1], dir) ? 0 : 2.2) + (NH && q.lamp ? (dot(N, dir) < 0.3 ? K.lamp * smooth(0.3, 0.12, dot(N, dir)) + 0.6 : this.clear(w, NH, dir) ? 0 : 1) : 0); s += sight[i]; if (s >= low) continue;
        if (sky) { const p = Camera.on(f.lay, m.p), over_ = (g: Thing, k: number) => { const e = Camera.on(f.lay, g.p); if (p[2] < e[2] && Math.hypot((p[0] - e[0]) * c.aspect, p[1] - e[1]) < 2.3 / (p[2] * f.lay.ty)) s += k; }; over_(f.set[0], 0.7); if (q.lamp) over_(f.set[1], 0.4); const rx = m.r / (p[2] * f.lay.tx), ry = m.r / (p[2] * f.lay.ty), x = Math.abs(p[0]), y = Math.abs(p[1]); if (!q.moon && p[2] > 0.5 && x - rx < 1 && y - ry < 1 && (x + rx > 1.03 || y + ry > 1.03)) s += 1.1; /* whole or not at all: half a moon at the edge is neither */ } s += 1.2 * this.covered(f.lay, f.set[0]) + (q.lamp ? this.covered(f.lay, f.set[1]) : 0) + (q.moon ? 0.8 * this.covered(f.lay, m) : 0); if (sky) { if (q.moon && behind(m.p, dir)) s += K.moon; }
        if (s < low) { low = s; best = { key, yaw, tilt, ...q, t: 0, bad: 0 }; }
      }
    }
    this.cap = cap; return best;
  }

  /** The picture for ordinary play. */
  private play(w: World, dt: number): { shot: Shot; lens: Lens; free?: boolean } {
    const c = this.cam, a = w.walkers[w.active];
    if (this.mode === 'title') return { shot: { focus: a.pos, up: this.want(a.pos), tilt: 36 * DEG, zoom: 0, seat: this.seatFor(0, 36 * DEG), rise: 0 }, lens: { w: 1, vmax: 0.5 } };
    const N = this.bound(w), key = this.keyOf(w);
    // As the drag left it, for as long as that still shows all there is to see. Nothing is so tiresome as a camera that keeps improving itself.
    if (this.kept) { const K = this.kept, l = c.lay(K.shot), m = put(w), T = [this.her(w)]; if (!behind(m.p, l.dir)) T.push({ p: m.p, r: 1.8 }); if (N && !this.mine && K.lamp) T.push(this.tall(w, N)); if (K.key === key && (this.mine || this.holds(l, T, 0.05))) return { shot: K.shot, lens: { w: 2, vmax: 0.7 }, free: true }; this.kept = null; }
    if (this.mine) { // the player's own angle: only what it turns on is kept in it
      const P = this.pin, at = P?.at ?? a.pos, rise = P ? w.terrain.height(at) + 0.4 : this.riseOf(a), tilt = this.tilted ? this.keepTilt : Math.min(this.keepTilt, this.cap), s: Shot = { focus: at, up: this.want(at), tilt, zoom: this.keepZoom, seat: P ? P.seat : this.seatFor(this.keepZoom, tilt, a.alt), rise }, off = -c.shift[1];
      if (P) return { shot: this.fit(s, [this.tall(w, at)], 0, { off }).shot, lens: { w: 3, vmax: 0.9 } }; const f = this.fit(s, [this.her(w)], 0, { off }), wide = c.field(this.keepZoom) > this.far(0.98) ? this.fit(f.shot, [this.her(w), moonAt(w)], 0, { off }) : f; return { shot: wide.ok ? wide.shot : f.shot, lens: { w: 3, vmax: 0.9 } };
    }
    let V = this.view; if (!V || V.key !== key || (V.bad > 0.6 && V.t > 2.5)) { V = this.view = this.choose(w, key); this.yaw = V.yaw; this.cap = 9; this.peekT = 0; if ((this.tide || this.hand) && !V.moon && !behind(moonAt(w).p, c.lay(c).dir) && !a.vessel) this.kept = { shot: this.seek(w, [{ ...moonAt(w), k: 8 }, ...(N ? [{ ...this.tall(w, N), k: 4 }] : []), { ...this.her(w), k: 9 }], this.far(1.25)), key, lamp: true }; } // round a corner, then: she at one edge of a narrow window, the moon at the other
    const f = this.arrange(w, V); V.t += dt; V.bad = f.ok ? 0 : V.bad + dt; return { shot: f.shot, lens: { w: a.vessel ? 2 : 1.6, vmax: 0.8 } };
  }

  /** While the moon is held the picture does not swing: it only steps back, straight, until she is inside it (at the distance she has been sent to; and on a long way round, where she is going rather than where she passes); and follows someone who would walk or sail out of it. */
  private held_(w: World): Shot {
    const G = this.grip!, c = this.cam, m = headed(w), l = c.lay(G); if (!behind(m.p, l.dir)) { const y = this.gripHer ? Camera.on(l, this.her(w).p)[1] - G.seat[1] : 0, f = this.fit(G, [m], this.far(this.tallWindow ? 1.2 : 1.3), { still: true, rows: this.gripHer ? [Math.min(G.seat[1], -0.3 - y), Math.max(G.seat[1], 0.5 - y)] : undefined }); if (f.shot.zoom < G.zoom) G.zoom = f.shot.zoom; if (f.ok) G.seat = f.shot.seat; }
    const h = this.her(w), q = Camera.on(c.lay(G), h.p), e = norm(h.p); if (this.gripHer) { const x = clamp(q[0], -this.gripX, this.gripX) - q[0], y = clamp(q[1], -0.62, 0.72) - q[1]; if (x || y) { const go = (Math.hypot(x * c.aspect, y) * c.field(G.zoom)) / R, a = angle(G.focus, e); if (a > 1e-3) { const f = norm(slerp(G.focus, e, Math.min(1, go / a))); G.up = tangent(G.up, f); G.focus = f; } } }
    return G;
  }
  /** Where the hand has left her is part of the picture. If she is not in it whole, it moves over by that much; if all there is to see has ended up on one side of it, it comes over a little and nearer. Neither the angle nor the way up changes. */
  private whole(w: World, G: Shot): Shot {
    const c = this.cam, m = put(w), M = { ...m, r: m.r * 0.94 }, H = this.her(w), l = c.lay(G), N = this.bound(w), T = N && dot(N, l.dir) > 0.3 && this.holds(l, [{ ...this.tall(w, N), r: 0 }], 0.05) ? [this.tall(w, N)] : [], far = this.far(1.3); let f = this.fit(G, [M, H, ...T], far, { side: 1.4 }); if (!f.ok) f = this.fit(G, [M, H], far, { side: 1.4 }); if (!f.ok) return this.seek(w, [{ ...M, k: 9 }, { ...H, k: 6 }], far);
    const [L, Q, B, U] = this.safe, set = [M, H, ...T], box = (k: Lay) => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const g of set) { const p = Camera.on(k, g.p), rx = g.r / (p[2] * k.tx), ry = g.r / (p[2] * k.ty); x0 = Math.min(x0, p[0] - rx); x1 = Math.max(x1, p[0] + rx); y0 = Math.min(y0, p[1] - ry); y1 = Math.max(y1, p[1] + ry); } return [x0, x1, y0, y1]; }, [x0, x1, y0, y1] = box(f.lay), mid = (x0 + x1 - L - Q) / 2, off = clamp(mid, -0.2, 0.2) - mid, s = f.shot;
    if (Math.abs(off) < 0.05) return s; const near = clamp(Math.max((x1 - x0) / (Q - L), (y1 - y0) / (U - B)) * 1.25, 0.72, 1), q: Shot = { ...s, seat: [s.seat[0] + off, s.seat[1]], zoom: c.zoomFor(Math.min(f.lay.h, Math.max(f.lay.h * near, c.field(this.zoom)))) }, g = this.fit(q, set, far, { side: 1.4 }); return g.ok ? g.shot : s;
  }
  /** From here on the picture is the one the moon is being moved in. */
  private take(w: World, s: Shot) { const q = Camera.on(this.cam.lay(s), this.her(w).p); this.grip = s; this.gripT = 0; this.kept = null; this.gripKey = this.keyOf(w); this.gripHer = Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95 && q[2] > 0; this.gripX = clamp(Math.abs(q[0]) + 0.02, 0.7, 0.95); }
  private gripHer = true; /** how far out she may go: no further than she was when it began */ private gripX = 0.7;

  /** Low and close, beside the last lamp, with the sky behind her; in whatever part of the window the last words and the end plate leave free. */
  private closing(w: World): { shot: Shot; lens: Lens } {
    const d = w.def.closing, c = this.cam, a = w.walkers[w.active], own = !d?.at || d.at === a.id, spot = d?.at ? (typeof d.at === 'string' ? w.entityAt(d.at) ?? a.pos : d.at) : null, tall = this.tallWindow, half = d?.zoom !== undefined ? c.field(authored(d.zoom)) : tall ? 4.6 : lerp(2.5, 2.9, smooth(360, 640, c.px));
    // The last words stand along the bottom, as high as the longest of them so far; on a tall window the plate comes up over them.
    const V = this.cover, covered = V.left + V.right + V.top + V.bottom > 0.05; for (const r of this.words) if (r[3] < 0.3) this.sill = Math.max(this.sill, r[3]); const free: Rect = [-1 + 2 * V.left, 1 - 2 * V.right, -1 + 2 * V.bottom, 1 - 2 * V.top], foot = covered && tall ? free[2] + 0.1 : Math.max(-0.58, this.sill + 0.05), pad = 0.1, safe: Rect = [free[0] + pad, Math.min(free[1] - pad, this.scale - 0.03), foot, free[3] - pad];
    const room = Math.min((free[1] - free[0]) / 2, 1), span = [(free[1] - free[0]) / 2, (free[3] - foot) / 2], mid = [(free[0] + free[1]) / 2, (free[3] + foot) / 2], seat: [number, number] = [mid[0], mid[1] - (covered ? 0.1 : 0.2) * span[1]], m = moonAt(w);
    /** Everybody about her, where they are or where they are going to be when they have done walking; and the lamps they do it by. */
    const cast = (then: boolean) => { const place = (x: World['walkers'][number]) => { const g = then && x.goal && !x.vessel ? x.goal.then?.at ?? x.goal.at : null; return { x, at: g ?? x.pos, foot: g ? w.water.bed[cellAt(g)] : x.alt }; }, she = place(a), at = own ? she.at : spot ?? she.at, folk = w.walkers.map(place).filter((q) => q.x === a || angle(q.at, at) < 12 * DEG), lamps = w.lamps.filter((l) => l.kind !== 'light' && Math.min(angle(l.at, at), angle(l.at, she.at)) < 9 * DEG); return { she, at, folk, lamps, T: [...folk.map((q) => ({ p: scale(q.at, R + q.foot + 0.35), r: 0.45 })), ...lamps.map((l) => ({ p: scale(l.at, R + l.ground + 0.45), r: 0.5 }))] }; };
    const shoot = (C: ReturnType<typeof cast>, yaw: number, tilt: number, moon: boolean) => { const s: Shot = { focus: C.at, up: rotate(this.want(C.at), C.at, yaw), tilt, zoom: c.zoomFor(half / Math.max(0.55, Math.min(1, room * 1.15))), seat, rise: own ? C.she.foot + (this.riseOf(a) - a.alt) : w.terrain.height(C.at) + 0.4 }, max = half * (moon ? 2.7 : 1.5); let f = this.fit(s, moon ? [...C.T, m] : C.T, max, { side: 1.2, safe }); if (!f.ok && C.lamps.length > 1) f = this.fit(s, moon ? [...C.T.slice(0, C.folk.length), m] : C.T.slice(0, C.folk.length), max, { side: 1.2, safe }); return { s, f }; };
    const key = `${covered}|${Math.round(c.aspect * 8)}`, end = cast(true);
    if (!this.last || this.last.key !== key || (!a.goal && this.t - this.last.t > 1.5 && (this.lost > 1.2 || angle(this.last.at, end.she.at) > 2.5 * DEG))) { // from where can they be seen, and their faces, and the lamp, and none behind the other; and the moon with them, if she is up there?
      const S = this.sight, was = this.last?.yaw ?? 0, again = !!this.last, L = end.lamps.reduce<World['lamps'][number] | null>((p, l) => (!p || angle(l.at, end.she.at) < angle(p.at, end.she.at) ? l : p), null), nigh = L && angle(L.at, end.she.at) * R < 1.8, t0 = d?.tilt ?? 64, tilts = [t0, 54, 43, 32, 21].filter((t, i) => !i || t < t0 - 6), fixed = d?.yaw !== undefined; let low = 1e9;
      for (const y of fixed ? [0, 12, -12, 24, -24, 38, -38, 55, -55] : [0, 10, -10, 20, -20, 30, -30, 40, -40, 52, -52, 65, -65, 78, -78, 90, -90, 105, -105, 120, -120, 135, -135, 150, -150, 180] /* (steps of 20 miss the one place between two where both are seen; and once it stands, the picture turns only for a good reason) */) for (const t of tilts) {
        const yaw = (fixed ? d!.yaw! * DEG - this.yaw : was) + y * DEG, base = (Math.abs(y) / 57) * (fixed ? 1.2 : again ? 1 : 0.35) + (t0 - t) * (d?.tilt !== undefined ? 0.06 /* (somebody has looked at it, and chosen) */ : fixed ? 0.03 : 0.018); if (base - 1.8 >= low) continue; /* (the moon in it is worth 1.8) */ const plain = shoot(end, yaw, t * DEG, false), dir = plain.f.lay.dir, right = plain.f.lay.right; let cost = base + (plain.f.ok ? 0 : 1), back = 0;
        const see = (f: Lay, q: { at: V3; foot: number }) => { const p = Camera.on(f, scale(q.at, R + q.foot + 0.35)), over = (v: number, a: number, b: number) => Math.max(0, a - v, v - b); return over(p[0], safe[0] + 0.12 / c.aspect, safe[1] - 0.12 / c.aspect) + over(p[1], safe[2] + 0.1, safe[3] - 0.1); };
        for (const q of end.folk) { const k = q.x === a ? 1 : 0.6, sh = S ? S.share(figure(q.at, q.foot, 0.52, right), dir) : 1; cost += k * (3 * (1 - sh) + (sh < 0.5 ? 0.8 : 0) + 6 * see(plain.f.lay, q)); const e = tangent(dir, q.at); if (Math.hypot(...e) > 0.05) { if (!q.x.goal) back += k * 0.45 * smooth(0.25, -0.75, dot(norm(q.x.dir), norm(e))); if (L && nigh) { const o = tangent(sub(L.at, q.at), q.at); if (Math.hypot(...o) > 0.01) cost += k * 0.35 * smooth(0.1, -0.8, dot(norm(o), norm(e))); } } } /* (from the side of the light, and of their faces) */
        if (L && nigh) { if (S) cost += 1.4 * (1 - S.share([0.3, 0.55].map((u) => scale(L.at, R + L.ground + u)), dir)); const p = Camera.on(plain.f.lay, scale(end.she.at, R + end.she.foot + 0.35)), q = Camera.on(plain.f.lay, scale(L.at, R + L.ground + 0.5)); cost += (q[2] < p[2] ? 1.5 : 0.5) * (1 - smooth(0.25, 0.6, Math.hypot((p[0] - q[0]) * c.aspect, p[1] - q[1]) * plain.f.lay.h)); } /* (nor she behind the lamp) */
        if (cost - 1.8 >= low) continue; let v = cost + back, moon = false;
        if (!behind(m.p, dir)) { // (seen from behind, she is looking at the moon: that is as good as her face)
          const f = shoot(end, yaw, t * DEG, true).f, p = Camera.on(f.lay, m.p), h = Camera.on(f.lay, end.T[0].p), clash = Math.hypot((p[0] - h[0]) * c.aspect, p[1] - h[1]) < 2.6 / (p[2] * f.lay.ty), off = Math.max(0, Math.abs(h[0] - mid[0]) / span[0] - 0.62) + Math.max(0, Math.abs(h[1] - mid[1]) / span[1] - 0.8) /* she goes into no corner to make room for the moon */, disc = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].map(([x, z]) => mad(mad(m.p, f.lay.right, x * m.r * 0.5), f.lay.top, z * m.r * 0.5));
          if (f.ok && p[2] > 2 /* (or she is over our heads) */) { const u = cost + back * 0.35 - 1.8 + 0.9 * Math.log(f.lay.h / half) + 4.5 * off + 6 * see(f.lay, end.she) + (clash ? 2 : 0) + (p[1] < h[1] ? 0.5 : 0) + (S ? 2.2 * (1 - S.share(disc, dir)) : 0) /* (all of her, not her crown over the edge of the world) */; if (u < v) { v = u; moon = true; } }
        }
        if (v < low) { low = v; this.last = { yaw, tilt: t * DEG, moon, at: end.she.at, t: this.t, key }; }
      }
    }
    const q = this.last!, C = cast(false), { s, f } = shoot(C, q.yaw, q.tilt, q.moon); this.lost = q.moon && !f.ok ? this.lost + (this.t - this.lostT) : 0; this.lostT = this.t; const g = f.ok ? f : shoot(C, q.yaw, q.tilt, false).f; return { shot: g.ok ? g.shot : s, lens: { w: 0.95, vmax: 0.55 } };
  }

  /** Nothing solid between a point and an eye a long way off in direction `dir`. */
  private clear(w: World, p: V3, dir: V3): boolean {
    const bed = w.water.bed, own = norm(p); for (let s = 0.16; s < 4.2; s += s < 1 ? 0.12 : 0.2) { const q = mad(p, dir, s), r = Math.hypot(...q); if (r > R + 5) break; const n = scale(q, 1 / r); if (bed[cellAt(n)] + R > r + 0.02) return false; for (const b of this.bulk) if (r < R + b.h && angle(n, b.at) * R < b.r && angle(own, b.at) * R > b.r * 0.9) return false; }
    return true;
  }
  /** Lost behind a wall or in a pit: look further down until all of her can be seen, not only her hat. */
  private peek(w: World, dt: number) {
    if ((this.peekT -= dt) > 0) return; this.peekT = 0.3; const a = w.walkers[w.active], c = this.cam, F = c.focus, U = c.up, top = this.mine ? this.keepTilt : this.view?.tilt ?? this.playTilt(this.zoom), H = [0.15, 0.45].map((u) => scale(a.pos, R + a.alt + u)), at = (t: number): V3 => mad(scale(F, Math.cos(t)), U, -Math.sin(t)), sees = (t: number) => H.every((p) => this.clear(w, p, at(t))); let cap = 9;
    if (!a.vessel && !sees(top)) for (let t = top - 5 * DEG; t > 4 * DEG; t -= 5 * DEG) if (sees(t)) { cap = t - 1 * DEG; break; }
    if (cap < this.cap) { this.cap = cap; this.capT = this.t; } else if (this.t - this.capT > 1.6) this.cap = cap; // a tree she walks past is not a reason to nod
  }

  update(w: World, dt: number, dragging: boolean) {
    this.t += dt; const c = this.cam, a = w.walkers[w.active]; c.reach = Math.max(R * 1.75, w.moonR) + 4.5; if (dt <= 0) return; this.notice(w, dt, dragging);
    let s: Shot, lens: Lens = { w: 1.7, vmax: 0.8 }, free = false; const O = this.override, L = this.look, over = w.complete && (this.mode === 'play' || this.mode === 'complete') && !w.def.flora && w.completeT > 0.9;
    if (O) { const z = O.half !== undefined ? c.zoomFor(O.half) : O.zoom ?? this.zoom, up = O.up ?? this.want(O.focus); s = { focus: O.focus, up, tilt: O.tilt, zoom: z, seat: O.seat ?? [0, 0], rise: O.rise ?? 0.5 }; if (O.things) s = this.fit(s, O.things, c.field(z) * 1.6).shot; lens = { w: O.rate ?? 1, vmax: 0.8 }; free = !!O.up; }
    else if (this.closed || (over && (!L || (!L.keep && angle(L.focus, a.pos) < 14 * DEG)))) { ({ shot: s, lens } = this.closing(w)); free = true; } // (a close look the story asks for at the very end is at her: this is it)
    else if (this.asked) { s = this.asked; if (dragging && !behind(moonAt(w).p, c.lay(s).dir)) { const f = this.fit(s, [moonAt(w)], this.far(1.3), { still: true }); if (f.ok) s = this.asked = f.shot; } lens = { w: 2.6, vmax: 1.7 }; free = true; }
    else if (this.grip) { s = dragging || this.nearT < 5 ? this.held_(w) : this.grip; lens = { w: 4, vmax: 0.9, slip: lerp(1.6, 0.16, smooth(0.12, 0.6, this.still)) }; } // (under a finger that rests the picture hardly moves: it is she who comes)
    else if (L) { if (L.shot) { s = L.shot; free = true; } else { const z = L.zoom, tilt = L.tilt ?? this.playTilt(z), T = this.tall(w, L.focus), b: Shot = { focus: L.focus, up: this.want(L.focus), tilt, zoom: z, seat: this.seatFor(z, tilt), rise: w.terrain.height(L.focus) + 0.4 }; b.seat[1] = Math.min(b.seat[1], Math.max(0.08, b.seat[1] - 0.16)); s = this.fit(b, [T], c.field(z) * 1.5).shot; if (this.tide && z < 0.12 && !behind(moonAt(w).p, c.lay(s).dir)) { const f = this.fit(s, [T, this.her(w), moonAt(w)], this.far(1.21), { side: 0.95 }); if (f.ok) s = f.shot; } /* the whole world, and she is waiting: then with the moon */ } lens = { w: L.keep ? 2.2 : 1.6, vmax: L.keep ? 1.3 : 0.85 }; if (this.t > L.until) { this.look = null; this.glance = null; } }
    else if (this.held > 0) { s = this.opening(w); lens = { w: 1, vmax: 0.4 }; }
    else { const p = this.play(w, dt); s = p.shot; lens = p.lens; free = !!p.free; if (this.seen < 4 && !this.kept) lens = { w: 1.05, vmax: 0.45 }; }
    this.ease(s, lens, free, dt);
  }
  /** Keep track of what has just happened below and above. */
  private notice(w: World, dt: number, dragging: boolean) {
    const a = w.walkers[w.active], g = a.goal, c = this.cam; this.her_ = a.pos; this.done = w.complete; this.pushIn = damp(this.pushIn, 0, 0.5, dt); this.peek(w, dt); if (this.later && !this.talking && w.completeT > 2) { this.look = { ...this.later, until: this.t + 60 }; this.later = null; }
    if (this.held > 0) { this.openT += dt; this.held = Math.max(this.talking && this.openT < 7.5 ? 0.6 : 0, this.held - dt); this.seen = 0; if (this.mode === 'free' || this.mode === 'title') this.held = 0; } else this.seen += dt;
    // Sent nearer or farther, she is being moved like any other way, and has to be seen at it: whole, wherever that leaves her.
    this.nearT += dt; if (Math.abs(w.moon.nearTarget - this.near) > 0.002) { this.near = w.moon.nearTarget; if (this.mode === 'play' || this.mode === 'free') { if (this.nearT > 5 && !this.asked && !this.override && behind(moonAt(w).p, c.lay(c).dir)) this.toMoon(w); this.nearT = 0; } }
    const moving = dragging || this.nearT < 0.3;
    // The help's own picture is the one thing a drag does not break off: it is there to be dragged in.
    if (moving && !this.asked && !this.override && (dragging || !this.look?.keep)) { if (!this.grip) { const keep = this.now(); this.touched(); this.take(w, keep); this.fv = [0, 0, 0]; this.v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 }; } this.gripT = 0; } else if (moving) this.gripT = 0;
    else if (this.grip && (this.gripT += dt) > 0.6) { this.hand = !behind(put(w).p, c.lay(this.grip).dir); const s = this.hand ? this.whole(w, this.grip) : { ...this.grip }, l = c.lay(s), N = this.bound(w), key = this.keyOf(w); this.kept = this.mine || key === this.gripKey ? { shot: s, key, lamp: !!N && dot(N, l.dir) > 0.25 && this.holds(l, [this.tall(w, N)], 0.05) } : null; this.grip = null; } // (if she has been sent, or a lamp lit, while the moon was in the hand, that is a new picture) else if (!this.grip) this.gripT += dt;
    if (g !== this.order) { if (g && !(this.order as { then?: object } | null)?.then) { this.orders++; this.mine = this.hand = false; this.pin = this.look = this.later = null; this.held = 0; this.lightT = 1e9; this.grip = dragging ? this.grip : null; this.glance = null; if (a.state !== 'wait') this.tide = false; } this.order = g; }
    const on = (a.state === 'wait' && a.t > 0.4) || !!a.vessel; if (on && !this.tide) { this.tide = true; this.tideT = 0; } else if (!g && !a.vessel) this.tide = false; if (this.tide) this.tideT += dt;
    const n = w.litCount; if (this.lit >= 0 && n > this.lit && !w.complete) { this.lightT = 0; this.tide = this.hand = false; if (!dragging) { this.mine = false; this.pin = null; } } this.lit = n;
    if ((this.lightT += dt) > 1.7 && this.lightT < 50 && !this.talking) { // she has lit one, and all has been said about it: if the picture does not hold the next, go and look at it, once
      this.lightT = 1e9; const next = this.next(w), own = (w.def.beats ?? []).some((b) => b.look && b.on.split('|').some((k) => k === 'lamps:' + n || (k.startsWith('lamp:') && w.lamps.some((l) => l.lit && l.id === k.slice(5) && w.t - l.t < 12))));
      if (next && !own && !g && !this.look && !this.asked && !this.grip) { this.glance = next.id; const l = c.lay(c); if (!this.calm && !(this.view?.lamp && dot(next.at, l.dir) > 0.25)) this.look = { focus: next.at, zoom: 0.22, until: this.t + 4, tall: 1 }; }
    }
  }
  /** Critically damped springs, so that every move starts and ends softly and can be changed halfway. */
  private ease(s: Shot, k: Lens, free: boolean, dt: number) {
    const c = this.cam, v = this.v, w = k.w, e = Math.exp(-w * dt), sp = (x: number, to: number, n: keyof typeof v) => { const d = x - to, m = (v[n] + w * d) * dt; v[n] = (v[n] - w * m) * e; return to + (d + m) * e; };
    c.zoom = sp(c.zoom, s.zoom, 'zoom'); c.tilt = clamp(sp(c.tilt, s.tilt, 'tilt'), -78 * DEG, 78 * DEG); const far = (2 * (k.slip ?? 9)) / w, to = (i: 0 | 1) => c.seat[i] + clamp(s.seat[i] - c.seat[i], -far, far); c.seat = [sp(c.seat[0], to(0), 'x'), sp(c.seat[1], to(1), 'y')]; c.rise = sp(c.rise, s.rise, 'rise');
    // The focus runs on the sphere: the same spring, led by a carrot never further off than the top speed allows.
    const a = angle(c.focus, s.focus), d = scale(tangent(sub(s.focus, c.focus), c.focus), -Math.min(a, (2 * k.vmax) / w)), m = scale(add(this.fv, scale(d, w)), dt), nv = scale(sub(this.fv, scale(m, w)), e), mv = sub(scale(add(d, m), e), d), l = Math.hypot(...mv); this.fv = nv;
    if (l > 1e-9) { const ax = cross(c.focus, scale(mv, 1 / l)); c.focus = norm(rotate(c.focus, ax, l)); c.up = tangent(rotate(c.up, ax, l), c.focus); this.fv = rotate(this.fv, ax, l); }
    // …and the horizon is levelled as it goes, except close to the poles, where "north" would spin.
    const up = tangent(s.up, c.focus), q = angle(c.up, up), f = free ? 1 : clamp(1.35 - Math.abs(c.focus[1]) * 1.4, 0, 1); if (q > 1e-5 && f > 0) c.up = tangent(rotate(c.up, c.focus, Math.sign(dot(cross(c.up, up), c.focus) || 1) * q * (1 - Math.exp(-Math.min(1.1 * w * f, (0.9 * Math.max(1, k.vmax)) / q) * dt))), c.focus);
  }
}
/** The moon as she is drawn (or would be, sent to another distance), with a little air round her. Coming near she grows. */
export const moonAt = (w: World, near?: number): Thing => { const n = near ?? w.moon.near; return { p: scale(w.moon.dir, near === undefined ? w.moonR : R * (n < 0.5 ? lerp(2.15, 1.75, n * 2) : lerp(1.75, 1.46, n * 2 - 1))), r: 2 * (n < 0.5 ? lerp(0.8, 1, n * 2) : lerp(1, 1.22, n * 2 - 1)) }; };
/** …and where the hand has put her, which she may still be on her way to. */
const put = (w: World): Thing => { const m = moonAt(w, w.moon.nearTarget); return { p: scale(norm(w.moon.target), Math.hypot(...m.p)), r: m.r }; };
/** …and what a picture has to make room for while she is on her way there: her, as long as she is near it; the place itself, when she has the long way round to go. */
const headed = (w: World): Thing => { const a = moonAt(w, w.moon.nearTarget), b = put(w), k = smooth(0.35, 0.6, angle(w.moon.dir, w.moon.target)); return k ? { p: scale(slerp(norm(a.p), norm(b.p), k), Math.hypot(...a.p)), r: a.r } : a; };
/** Is this point, out where the moon goes, behind the world for somebody looking from `dir`? */
export const behind = (p: V3, dir: V3) => { const k = dot(p, dir); return k < 0 && Math.sqrt(Math.max(0, dot(p, p) - k * k)) < R + 0.6; };
/** Chapter authors gave closeness by eye when "close" was half as close as it is now: their numbers keep their meaning. */
const authored = (z: number) => z * 0.66;
