// The camera's manners. Keeps Ebba company, leans over the water when she is waiting for it, steps back when the moon is being moved and stays where it then
// is, shows where the next lamp is, looks where the player or the story points, and comes down beside her at the end.
//
// Every frame it has one Shot (where to look, from what angle, how close, and where in the frame the subject stands) and the camera eases into it.
// `fit` is the heart of it: given things that must be in the picture, it steps back and slides the plate by as little as it can. Two searches stand on it. When something
// has happened, `choose` turns the world, tilts it and steps back until she, the lamp that is next and the moon are in one picture, at the least cost; the view it finds is
// then kept, and only follows her. `seek` looks from anywhere at all, for the pictures somebody has asked for. Neither is done in one frame: what is on the paper stays there until it has been found.
//
// What the player has set up with their own hands is theirs (`mine`): their closeness and their angle last through walks, lamps and drags. A drag may borrow the picture to show the moon, a look of the
// story's may take it for a moment, and both give it back. It is let go only for what cannot be done in it: somebody sent to a place outside it, or a wait at a new piece of water with no moon in sight.
import { R, cellAt } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, damp, dot, lerp, mad, norm, rotate, scale, slerp, smooth, sub, tangent } from '../core/math.ts';
import { Camera, Lay, Shot } from '../render/camera.ts';
import type { World } from '../sim/world.ts';
import { Sight, figure } from './sight.ts';

/** Something that ought to be in the picture: its middle, and how much room it wants round it, in world units; `px`: and never less than that on the screen (the ring round what the help is about keeps its size). */
export interface Thing { p: V3; r: number; px?: number }
/** …and what it costs to do without it. `hand`: a moon, or the place for one, where a hand has to be able to take her: on the near side, well inside the outline of her sphere. */
export interface Part extends Thing { k: number; hand?: boolean }
export type Rect = [l: number, r: number, b: number, t: number];
interface Look { focus: V3; zoom: number; until: number; tall: number; tilt?: number; shot?: Shot; /** the player asked for it: it keeps its place until they do something else */ keep?: boolean; /** the moon stays in the picture, if there is room: she has only just been put where she is */ sky?: boolean; /** how it is turned */ yaw?: number }
interface Lens { w: number; vmax: number; /** how fast the picture may slide in the window, half-heights a second */ slip?: number }
/** How the world is turned and tilted for ordinary play, and what the picture holds besides her. */
interface View { key: string; yaw: number; tilt: number; lamp: boolean; yard: boolean; moon: boolean; mate: boolean; /** the one she has stepped out of */ boat: boolean; t: number; bad: number }

/** Where the last picture is seen from, and how things stood when that was worked out. */
interface Vista { yaw: number; tilt: number; moon: boolean; at: V3; /** where the moon hung */ sky: V3; t: number; key: string }

const TOWER = 2.5; // the lighthouse, with a little sky over it
const KEEP = 40;   // s a view the player asked for stands when they do nothing at all
const SLICE = 0.14; // of a frame may go into looking for a better picture (2 to 6 ms)
const LENT = 1.3;  // s after the moon has been let go that the player's own picture comes back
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
  private order: object | null = null; private orders = 0; private mine = false; private tide = false; private tideT = 0; private grip: Shot | null = null; private gripT = 9; private lit = -1; private lightT = 1e9; private seen = 0; private closed: Shot | null = null; private last: Vista | null = null; /** how high the last words have stood */ private sill = -1; /** s the moon has been missing from the last picture though she was meant to be in it */ private lost = 0; private lostT = 0;
  private fv: V3 = [0, 0, 0]; private v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 }; private cap = 9; private capT = 0; private peekT = 0; private house: V3 | null = null; private bulk: { at: V3; h: number; r: number }[] = [];
  private view: View | null = null; /** the picture as a drag has left it, for as long as nothing else has happened */ private kept: { shot: Shot; key: string; /** the lamp was in it */ lamp: boolean; /** it is still being looked for */ job?: object | null } | null = null; private gripKey = ''; /** the moon was put where she is by the player: she belongs in the picture */ private hand = false; private her_: V3 = [0, 0, 1]; private herAt: V3 = [0, 0, R]; private done = false;
  private keepTilt = 0; private keepZoom = 0; private tilted = false; /** what the player's own picture turns on, if it is not she */ private pin: { at: V3; seat: [number, number] } | null = null; /** the distance the moon was last sent to, and s since */ private near = 0; private nearT = 99;
  /** what is being looked for, a slice at a time: a picture for somebody who has asked, one for ordinary play, one for the end */ private job: { g: Generator<void, Shot>; put: (s: Shot) => void } | null = null; private search: { key: string; g: Generator<void, View>; t: number } | null = null; private vista: { key: string; g: Generator<void, Vista> } | null = null; /** when the picture for ordinary play was last on the paper */ private viewT = -9;
  /** pieces of water she has come to a stop at, and the last of them */ private halts = 0; private halt: V3 = [0, 0, 0]; /** the drag began in a picture the story was showing */ private told = false; /** s since the player had their own picture back */ private lentT = 99; /** the boat each of them has stepped out of */ private rode = new Map<string, string>(); /** s that nothing has been seen of her */ private strayT = 0; /** s since the player last moved the moon */ private handT = 1e9; /** they have done something in this chapter */ private used = false; /** the lamp that has just been lit: its moment comes before the next one's */ private glow: V3 | null = null; private stay = 0; /** times she has walked out of the picture that a drag left */ private outs = 0;
  constructor(private cam: Camera) {}

  reset(w: World) {
    const c = w.def.camera, C = this.cam; this.first = norm(c?.at ?? w.walkers[0].pos); this.yaw = (c?.yaw ?? 0) * DEG; this.tilt = 0; this.zoom = 0.36 + 0.06 * (1 - smooth(360, 640, C.px)); this.openZoom = authored(c?.zoom ?? 0);
    C.focus = this.first; C.up = this.want(C.focus); C.reach = w.moonR + 4.5; this.override = this.look = this.later = this.asked = this.grip = this.closed = this.order = this.glance = this.last = this.view = this.kept = this.pin = this.aim = this.what = null; this.pushIn = 0; this.drop = 0; this.held = 4.5; this.openT = 0; this.mode = 'loading'; this.mine = this.tide = this.hand = this.tilted = this.done = false; this.gripT = 9; this.lit = w.litCount; this.lightT = 1e9; this.cap = 9; this.fv = [0, 0, 0]; this.v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 };
    this.near = w.moon.nearTarget; this.nearT = 99; this.scale = w.moon.range[1] - w.moon.range[0] > 0.01 ? 0.84 : 1; this.taken = []; this.words = []; this.sight = null; this.sill = -1; this.lost = 0; this.her_ = w.walkers[w.active].pos; this.job = this.search = this.vista = null; this.viewT = -9; this.halts = 0; this.halt = [0, 0, 0]; this.told = false; this.lentT = 99; this.rode.clear(); this.strayT = 0; this.handT = 1e9; this.used = false; this.glow = null; this.stay = this.outs = 0;
    this.house = (w.def.props ?? []).find((p) => p.kind === 'lighthouse')?.at ?? null; const solid = (at: V3, [h, r]: [number, number], s = 1, up = 0) => ({ at, h: w.terrain.height(at) + h * s + up, r: r * s });
    this.bulk = [...(w.def.props ?? []).filter((p) => BULK[p.kind]).map((p) => solid(p.at, BULK[p.kind], p.s, p.up)), ...w.lamps.filter((l) => STOUT[l.kind]).map((l) => solid(l.at, STOUT[l.kind]))];
    // The world as the end has left it opens on the last picture of the end.
    const parted = w.recede > 0.2, s = parted ? this.parted(w) : this.opening(w); if (parted) this.kept = { shot: s, key: this.keyOf(w), lamp: false }; C.tilt = s.tilt; C.zoom = s.zoom; C.seat = s.seat; C.rise = s.rise; C.focus = s.focus; C.up = s.up;
  }

  // ------------------------------------------------------------ what others ask of it
  /** The picture is the player's own just now: nothing else holds it. */
  get own() { return this.mine && !this.look && !this.asked && !this.closed && !this.override; }
  /** Look at something for a while. */
  lookAt(at: V3, zoom = 0.55, secs = 3, /** from how low, degrees (0 straight down) */ tilt?: number) {
    if (this.asked || (this.look?.keep && !this.done)) return; /* the player has a question; the story can wait */ const L: Look = { focus: norm(at), zoom: authored(zoom), until: this.t + secs, tall: 0.6, tilt: tilt === undefined ? undefined : tilt * DEG, sky: this.handT < 6 || (!this.used && this.seen < 12) /* (and in the first words of a chapter: she is who we are) */ };
    if (this.done && zoom <= 0.05) this.later = L; /* the wide world is for when everything has been said: until then we are beside her */ else this.look = L; this.held = 0;
  }
  /** Lean in for a moment. */
  nudge(k = 0.16) { if (!this.calm) this.pushIn = k; }
  /** Turn the world until this place can be seen, with her in the picture too if she is near, and stay there. */
  find(w: World, at: V3) {
    const near = angle(at, this.her_) < 60 * DEG, L: Look = { focus: norm(at), zoom: near ? 0 : Math.max(0.2, Math.min(this.zoom, 0.4)), until: this.t + KEEP, tall: 1, keep: true }; this.sought++; this.what = at; this.job = null;
    if (near) L.shot = this.hunt(w, [{ ...this.tall(w, at), k: 9 }, { ...this.her(w), k: 4 }], 9.5 / Math.min(1, 1.1 * this.cam.aspect), (s) => { L.shot = s; }); this.look = L; this.asked = null; this.held = 0; this.grip = null;
  }
  /** Turn the view until the moon is in it, and her with it: from somewhere both can always be seen. */
  findMoon(w: World) { this.sought++; this.what = 'moon'; this.toMoon(w); }
  /** (Where the two are far apart the moon is not brought to the near side, for that would put the girl behind the world: whole beside it will do. A hand can take her there as well.) */
  private toMoon(w: World) {
    const L: Look = { focus: w.moon.dir, zoom: 0, until: this.t + KEEP, tall: 0, keep: true }; L.shot = this.hunt(w, [{ ...moonAt(w), k: 9, hand: angle(w.moon.dir, this.her_) < 105 * DEG }, { ...this.her(w), k: 8 }], this.far(1.25), (s) => { L.shot = s; });
    this.look = L; this.asked = null; this.held = 0; this.grip = null;
  }
  /** Back to her: the picture for ordinary play, whatever else was being looked at. */
  findHer(w: World) { void w; this.sought++; this.what = null; this.touched(); this.asked = this.grip = this.kept = this.view = this.pin = this.job = null; this.mine = false; }
  /** Nothing can be seen of the one the player is with, and will not be until they do something about it: which way she is, from the middle of the picture (x right, y down, unit length), whether the world hides her, and if so
   *  the nearest place on its rim, CSS px. Null while she is in the picture, or on her way back into it. */
  strayed(w: World): { x: number; y: number; hidden: boolean; at?: { x: number; y: number }; id: string } | null {
    if (this.strayT < 0.5) return null; const c = this.cam, a = w.walkers[w.active], q = c.see(scale(a.pos, R + a.alt + 0.35)), hidden = sunkBelow(a, c.eye), H = c.px, W = H * c.aspect, D = Math.hypot(...c.eye), o = c.see([0, 0, 0]);
    const from = hidden ? o : [0, 0], k = q[2] > 0 ? 1 : -1, x = (q[0] - from[0]) * k * c.aspect, y = (from[1] - q[1]) * k, l = Math.hypot(x, y) || 1, rim = (R * c.proj[5]) / Math.sqrt(Math.max(1, D * D - R * R)), X = ((o[0] + 1) * W) / 2 + (x / l) * rim * (H / 2), Y = ((1 - o[1]) * H) / 2 + (y / l) * rim * (H / 2);
    return { x: x / l, y: y / l, hidden, id: a.id, at: hidden && X > 0 && X < W && Y > 0 && Y < H ? { x: X, y: Y } : undefined };
  }
  /** Hold a picture with all of these in it (the help button's answer), until `present(w, null)`. `stay`: the moon has been put where she is in this very picture, so it goes on as one that a drag has left. */
  present(w: World, parts: Part[] | null, stay = false) {
    if (!parts) { const s = this.asked; if (s) this.job = null; this.asked = null; if (s && stay) this.take(w, s); return; }
    this.look = null; this.held = 0; this.asked = this.hunt(w, parts, this.far(1.3), (s) => { if (this.asked) this.asked = s; });
  }
  /** The chapter is over: come down beside her. (It happens by itself once a chapter is complete; this is for whoever wants it sooner.) */
  close() { this.closed ??= { ...this.now() }; }
  /** The player's own turn: the land goes with the hand, both ways. */
  orbit(dx: number, dy: number) { this.claim(); this.turned += Math.hypot(dx, dy); this.yaw += dx; this.cam.orbit(dx, 0); const t = clamp(this.cam.tilt - dy, -62 * DEG, 76 * DEG); if (Math.abs(dy) > 1e-4) this.tilted = true; if (!this.pin) this.tilt += t - this.cam.tilt; this.keepTilt = this.cam.tilt = t; }
  /** …and their own closeness: 1:1 with a pinch, and the picture stays with whatever they are looking at. A wheel comes in lumps, and those are smoothed. */
  zoomBy(f: number) { const was = this.mine && !this.kept; this.claim(); this.zoomed += Math.log(f); const c = this.cam, z = clamp(c.zoomFor(c.field(was ? this.keepZoom : c.zoom) / f), -0.2, 1); this.keepZoom = z; if (!this.pin) this.zoom = z; this.v.zoom = 0; c.zoom = lerp(c.zoom, z, lerp(1, 0.35, smooth(0.06, 0.14, Math.abs(Math.log(f))))); }
  /** Their picture will not do for what comes now: a new one is looked for. */
  private yield_() { this.mine = false; this.pin = this.view = null; }
  /** Something of the player's stops every move the camera was making of its own accord. */
  private touched() { this.look = this.later = null; this.held = 0; this.lightT = 1e9; this.pushIn = 0; this.glance = null; }
  /** From here the picture is the player's, until somebody is sent somewhere. It goes on from where it is: about her, or about the thing it was showing. */
  private claim() {
    const c = this.cam, L = this.look; if (!this.mine || L || this.asked) {
      const h = Camera.on(c.lay(c), this.herAt), near = h[2] > 0.5 && Math.abs(h[0]) < 0.95 && Math.abs(h[1]) < 0.95 && dot(this.her_, c.lay(c).dir) > 0.2, at = L?.keep ? L.focus : (L || this.asked) && !near /* (she is in it: then it is about her) */ ? c.focus : null, s = at && Camera.on(c.lay(c), scale(at, R + 0.4)); this.pin = at && s ? { at, seat: [clamp(s[0], -0.6, 0.6), clamp(s[1], -0.5, 0.5)] } : null;
      this.mine = true; this.tilted = false; this.keepZoom = c.zoom; this.keepTilt = c.tilt; this.yaw = this.facing(this.pin?.at ?? this.her_);
    }
    this.touched(); this.asked = this.grip = this.kept = this.job = null; this.gripT = this.lentT = 9;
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
  private tall(w: World, at: V3): Thing { const l = w.lamps.some((x) => x.kind === 'light' && angle(x.at, at) < 0.03) || at === this.house, h = l ? TOWER : 0.8; return { p: scale(at, R + w.terrain.spot(at) + h / 2), r: h / 2 + (l ? 0.12 : 0.35) }; }
  /** Half its height on the screen, in half-heights of it. */
  private girth(l: Lay, g: Thing, depth: number) { const y = g.r / (depth * l.ty); return g.px ? Math.max(y, (2 * g.px) / this.cam.px) : y; }
  /** All of these whole and inside the frame? */
  private holds(l: Lay, things: Thing[], slack = 0.02): boolean { const [L, Q, B, T] = this.safe; return things.every((g) => { const p = Camera.on(l, g.p), ry = this.girth(l, g, p[2]), rx = (ry * l.ty) / l.tx; return p[2] > 0.5 && p[0] - rx > L - slack && p[0] + rx < Q + slack && p[1] - ry > B - slack && p[1] + ry < T + slack; }); }

  /** …and can they be seen in it, she and all of these: on the near side, and a moon not half behind the world? */
  private shows(w: World, l: Lay, things: Thing[]): boolean { const T = [this.her(w), ...things]; return T.every((g) => (Math.hypot(...g.p) > R + 4 ? sunk(g.p, l.dir) < 0.5 : dot(norm(g.p), l.dir) > 0.25)) && this.holds(l, T, 0.05); }

  /** Step back (to a half-height of at most `max`) and slide the picture, as little as will do, until all the things are inside the frame. `off`: how far up the shell has slid the whole picture. */
  private fit(s: Shot, things: Thing[], max: number, o: { still?: boolean; side?: number; /** lowest and highest place for the focus itself */ rows?: [number, number]; safe?: Rect; off?: number } = {}): { shot: Shot; ok: boolean; lay: Lay } {
    const c = this.cam, S = o.safe ?? this.safe, off = o.off ?? 0, [L, Q] = S, B = S[2] - off, T = S[3] - off, side = o.side ?? 0.62, [lo, hi] = o.rows ?? [-side - 0.2, side + 0.2], q: Shot = { ...s, seat: [...s.seat] }; let l = c.lay(q), ok = false; max = Math.max(max, l.h);
    for (let n = 0; n < 7; n++) {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const g of things) { const p = Camera.on(l, g.p); if (p[2] <= 0.5) continue; const ry = this.girth(l, g, p[2]), rx = (ry * l.ty) / l.tx; x0 = Math.min(x0, p[0] - rx); x1 = Math.max(x1, p[0] + rx); y0 = Math.min(y0, p[1] - ry); y1 = Math.max(y1, p[1] + ry); }
      if (x0 > x1) return { shot: q, ok: true, lay: l };
      ok = x0 > L - 0.02 && x1 < Q + 0.02 && y0 > B - 0.02 && y1 < T + 0.02; if (ok) break; const [sx] = q.seat;
      const k = Math.max(o.still ? Math.max((x1 - sx) / Math.max(0.1, Q - sx), (sx - x0) / Math.max(0.1, sx - L)) : (x1 - x0) / (Q - L), (y1 - y0) / (T - B), /* no further than its rows, the focus can go */ (y1 - q.seat[1]) / Math.max(0.1, T - lo), (q.seat[1] - y0) / Math.max(0.1, hi - B)); if (k > 1.001 && l.h < max * 0.999) q.zoom = c.zoomFor(Math.min(max, l.h * Math.min(k, 1.6)));
      const slide = (a: number, b: number, lo: number, hi: number) => (b - a > hi - lo ? (lo + hi - a - b) / 2 : a < lo ? lo - a : b > hi ? hi - b : 0), kk = c.field(q.zoom) / l.h, [ux, uy] = q.seat;
      if (!o.still) q.seat[0] = clamp(ux + slide(ux + (x0 - ux) / kk, ux + (x1 - ux) / kk, L, Q), -side, side); q.seat[1] = clamp(uy + slide(uy + (y0 - uy) / kk, uy + (y1 - uy) / kk, B, T), lo, hi); l = c.lay(q);
    }
    return { shot: q, ok, lay: l };
  }
  /** How much of it lies under something printed: 0 clear, 1 its middle. */
  private covered(l: Lay, g: Thing) { const p = Camera.on(l, g.p), ry = this.girth(l, g, p[2]), rx = (ry * l.ty) / l.tx; let most = 0; for (const [L, Q, B, T] of this.taken) { const x = Math.min(p[0] + rx - L, Q - p[0] + rx) / rx, y = Math.min(p[1] + ry - B, T - p[1] + ry) / ry; if (x > 0.15 && y > 0.15) most = Math.max(most, Math.min(1, x) * Math.min(1, y)); } return most; }
  /** How badly placed a moon is for a hand: 0 well inside the outline of her sphere as seen from this eye, 1 at the outline and beyond, where a finger's breadth is a quarter of the sky. */
  private outOfReach(p: V3, l: Lay) { const M = Math.hypot(...p), D = Math.hypot(...l.eye), rim = Math.acos(Math.min(1, M / D)), b = angle(norm(p), norm(l.eye)); return smooth(rim - 22 * DEG, rim - 9 * DEG, b); }
  /** Have a picture found, and put where it belongs. Until then the present one stands. */
  private hunt(w: World, parts: Part[], max: number, put: (s: Shot) => void, most?: number): Shot { this.job = { g: this.seek(w, parts, max, most), put }; return this.now(); }
  /** How much of this thing down there a moon hangs in front of: 0 clear, 1 all of it, with the ring round it. */
  private veiled(l: Lay, g: Thing, m: Thing) { const a = Camera.on(l, g.p), b = Camera.on(l, m.p); if (b[2] > a[2] || b[2] <= 0.5) return 0; const ry = this.girth(l, g, a[2]), big = (0.95 * m.r) / (b[2] * l.ty), d = Math.hypot(((a[0] - b[0]) * l.tx) / l.ty, a[1] - b[1]); return smooth(big + ry, Math.max(0, big - ry * 0.5), d); }
  /** Find the view, as near as may be to the present one, from which all the parts can be seen and none is behind the world, or do without the cheapest. The last one is what the picture stands on. For looking round corners: a thousand tries, a slice of them a frame.
   *  A view that does is not given up for one that does a little better: every turn of the world costs whoever is looking at it their bearings. */
  private *seek(w: World, parts: Part[], max: number, /** how far it may turn the picture, all in all */ most = 9): Generator<void, Shot> {
    const c = this.cam, n0 = c.lay(c), h0 = clamp(n0.h, c.field(0.45), c.field(0.1)), z = c.zoomFor(h0), subj = norm(parts[parts.length - 1].p); let best: Shot = this.now(), low = 1e9, from: [V3, number] = [n0.dir, 0];
    const home = (w.def.camera?.yaw ?? 0) * DEG, slant = (x: number) => Math.atan2(Math.sin(x - home), Math.cos(x - home)); const look = (dir: V3, roll: number, first = false) => {
      let base = angle(dir, n0.dir) * 0.8; const seen: Part[] = []; for (const g of parts) { const r = Math.hypot(...g.p), k = dot(g.p, dir) / r, gone = g.hand ? smooth(0.62, 0.42, k) : r < R + 4 ? smooth(0.46, 0.32, k) : sunk(g.p, dir) /* (whole beside the world, better than half behind it) */; base += g.k * gone + 0.35 * (1 - k); if (gone < 1) seen.push(g); } if (base > low) return;
      const up0 = first ? n0.top : this.north(dir, roll); if (most < 4 && !first && dot(dir, n0.dir) + dot(up0, n0.top) + dot(cross(up0, dir), cross(n0.top, n0.dir)) < 1 + 2 * Math.cos(most)) return; const cost = base + (first ? 0 : 0.45 + 0.36 * Math.abs(slant(roll)) + 1.6 * Math.max(0, Math.abs(slant(roll)) - 65 * DEG) + 0.4 * angle(up0, tangent(n0.top, dir))); if (cost > low) return;
      // The focus must lie in the upright plane through the middle of the picture: take the foot of the last thing (her) on it.
      const right = cross(up0, dir), foot = norm(mad(subj, right, -dot(subj, right))), F = dot(foot, dir) > 0.22 ? foot : dir /* (she is round the other side: then on the middle of what is seen) */, tilt = Math.atan2(dot(F, up0), dot(F, dir)), up = norm(add(scale(up0, Math.cos(tilt)), scale(dir, -Math.sin(tilt)))), s: Shot = { focus: F, up: tangent(up, F), tilt, zoom: z, seat: this.seatFor(z, tilt), rise: 0.3 };
      let lost = 0; for (let set = seen; set.length; ) {
        const f = this.fit(s, set, max, { side: 2 }); if (f.ok) {
          let total = cost + lost + 1.3 * Math.max(0, Math.log(f.lay.h / h0)); for (const g of set) { if (g.hand) total += g.k * this.outOfReach(g.p, f.lay); total += 0.3 * g.k * this.covered(f.lay, g); if (total < low && Math.hypot(...g.p) < R + 4) for (const m of set) if (Math.hypot(...m.p) > R + 4) total += 0.16 * g.k * this.veiled(f.lay, g, m); }
          for (const g of set) if (total < low && Math.hypot(...g.p) < R + 4 && !this.clear(w, g.p, dir)) total += 0.3 * g.k; if (total < low) { low = total; best = f.shot; from = [dir, roll]; } break;
        }
        const out = set.reduce((a, b) => (b.k < a.k ? b : a)); lost += out.k; set = set.filter((g) => g !== out); if (cost + lost > low) break;
      }
    };
    look(n0.dir, 0, true); const rolls = [0, 30, -30, 60, -60, 90, -90, 130, -130, 180].map((x) => x * DEG); for (const q of rolls) look(n0.dir, q); yield; for (let i = 0; i < 110; i++) { const y = 1 - (2 * (i + 0.5)) / 110, s = Math.sqrt(1 - y * y), a = i * 2.399963, dir: V3 = [s * Math.cos(a), y, s * Math.sin(a)]; for (const q of rolls) look(dir, q); yield; }
    // Near the best of them there is a better one.
    for (const step of [9, 5]) { const [d, q] = from, x = tangent([0.3, 1, 0.2], d), y = cross(d, x); if (low < 1e9) for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, t = step * DEG, e = norm(mad(mad(d, x, Math.cos(a) * t), y, Math.sin(a) * t)); for (const r of [0, 14, -14]) look(e, q + r * DEG); yield; } }
    return best;
  }

  /** The finished world, for somebody who comes back to it: low beside the two of them at the light, and the moon, gone out as far as she has, set down in the free sky of this very window (the one thing here that is moved to suit the picture, and only as it opens). */
  private parted(w: World): Shot {
    const c = this.cam, a = w.walkers[w.active], f = a.pos, tall = this.tallWindow, s: Shot = { focus: f, up: this.north(f, 0), tilt: 66 * DEG, zoom: c.zoomFor(tall ? 5.2 : 3.6), seat: tall ? [0.12, -0.1] : [0.24, -0.16], rise: a.alt + 0.3 }, l = c.lay(s), [x, y] = tall ? [-0.34, 0.6] : [-0.4, 0.5], d = norm(add(scale(l.dir, -1), add(scale(l.right, (x - l.ox) * l.tx), scale(l.top, (y - l.oy) * l.ty)))), b = dot(l.eye, d), M = w.moonR;
    this.yaw = 0; const to = norm(add(l.eye, scale(d, -b + Math.sqrt(Math.max(0, b * b - dot(l.eye, l.eye) + M * M))))); w.moon.dir = to; w.steer(to); return s;
  }
  /** The first picture: all that matters in it, and nothing cut off by the edge. */
  private opening(w: World): Shot {
    const c = w.def.camera, focus = this.first, tilt = c?.tilt !== undefined ? c.tilt * DEG : 36 * DEG, zoom = this.openZoom, s: Shot = { focus, up: this.want(focus), tilt, zoom, seat: this.seatFor(zoom, tilt), rise: 0.3 }, dir = this.cam.lay(s).dir, things: Thing[] = [this.her(w)], round: Rect = [-0.96, Math.min(0.96, this.scale - 0.02), this.tallWindow ? -1 + 260 / Math.max(400, this.cam.px) /* (above the first words) */ : -0.95, 0.92];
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
  private bound(w: World): V3 | null { if (this.glow && this.stay > 0) return this.glow; const g = w.walkers[w.active].goal; return (w.def.camera?.lead ?? 1) <= 0 ? null : g ? g.then?.at ?? g.at : this.next(w)?.at ?? null; }
  /** The next lamp to be lit: the one the chapter means, or the nearest whose time has come. */
  private next(w: World) { const e = w.walkers[w.active].pos, A = w.lamps.find((l) => l.id === this.aim && !l.lit && !w.saved(l)); if (A) return A; let best: World['lamps'][number] | null = null, d = 9; for (const l of w.lamps) if (!l.lit && !w.saved(l)) { const a = angle(l.at, e); if (a < d) { d = a; best = l; } } return best; }
  private riseOf(a: { alt: number }) { return clamp(a.alt, -0.5, 4) + 0.3; }

  /** The picture that a view makes with things as they are now: she keeps her place, a little above the middle, and the rest is brought in by stepping back. */
  private arrange(w: World, v: Omit<View, 'key' | 't' | 'bad'>, cap = this.cap): { shot: Shot; ok: boolean; lay: Lay; set: Thing[] } {
    const c = this.cam, a = w.walkers[w.active], over = this.tide || !!a.vessel, lead = Math.min(1, w.def.camera?.lead ?? 1), z = clamp(this.zoom + this.pushIn, -0.2, 1), h = c.field(z), next = v.lamp ? this.bound(w) : null, far = next ? angle(next, a.pos) : 0; let to = a.pos;
    if (w.walkers.length > 1) { const b = w.walkers[1 - w.active], q = angle(a.pos, b.pos); if (q < 50 * DEG) to = slerp(a.pos, b.pos, 0.25); }
    // Only as far toward the place as it takes to see it over the curve of the world.
    if (next && far > 52 * DEG) to = norm(slerp(to, next, (Math.min(far - 52 * DEG, 26 * DEG, (0.45 * h * Math.min(1, c.aspect)) / R) / far) * lead));
    const up = this.north(to, v.yaw); let tilt = v.tilt; if (next && far < 100 * DEG) for (let i = 0; i < 12 && tilt > 14 * DEG; i++) { if (Math.cos(tilt) * dot(next, to) - Math.sin(tilt) * dot(next, up) > 0.36) break; tilt -= 4 * DEG; }
    tilt = clamp(Math.min(tilt, cap), -60 * DEG, 76 * DEG); const rise = this.riseOf(a), base: Shot = { focus: to, up, tilt, zoom: z, seat: this.seatFor(z, tilt, rise), rise }, set: Thing[] = [this.her(w)]; if (over || v.moon) set[0].r = 1.25;
    if (next) set.push(this.tall(w, next)); if (v.mate) set.push(this.her(w, 1 - w.active)); if (v.yard) set.push(this.tall(w, this.light(w)!)); if (v.boat) { const b = this.hull(w); if (b) set.push(b); } if (v.moon) set.push(moonAt(w));
    // It is she who keeps her place in the picture, however far the focus leans toward where she is going. With the moon or the lighthouse to be got in as well she may stand lower.
    const [hx, hy] = Camera.on(c.lay(base), scale(a.pos, R + rise)), lean = over ? 0 : hy - base.seat[1], reach = this.tallWindow ? 0.42 : 0.34, [lo, hi] = over || (v.moon && this.hand) ? [-0.5, 0.5] : v.moon ? [this.tallWindow ? -0.14 : 0.02, 0.5] : v.yard ? [0.04, 0.36] : [0.02, 0.33], rows: [number, number] = [lo - lean, hi - lean]; base.seat[1] = clamp(base.seat[1], Math.max(lo, 0.02) - lean, Math.min(hi, 0.33) - lean); base.seat[0] = clamp(clamp(hx, -reach, reach) - hx, -reach, reach);
    const max = v.moon ? this.far(this.tallWindow ? 1.12 : 1.22) : next ? this.far(1.02) : v.yard ? Math.min(h * 1.9, this.far(1.02)) : v.mate || v.boat ? h * 2 : h * 1.1; return { ...this.fit(base, set, max, { rows, side: v.moon ? 0.9 : this.tallWindow ? 0.5 : 0.6 }), set };
  }
  /** What the picture for ordinary play depends on. While this stays the same, so does the picture. */
  private keyOf(w: World) { return [this.orders, w.litCount, this.tide, this.halts, this.outs, w.active, w.walkers[w.active].goal ? '' : this.next(w)?.id].join(); }
  private light(w: World) { return w.lamps.find((l) => l.kind === 'light')?.at ?? this.house; }
  /** The boat she has stepped out of, while she is about: it is her way back, and must not lie behind the island she has landed on. */
  private hull(w: World): Thing | null { const a = w.walkers[w.active], id = a.vessel ? undefined : this.rode.get(a.id), b = id ? w.boats.find((x) => x.id === id && !x.rider) : undefined; return b && a.goal?.target !== b.id && angle(b.at, a.pos) < 55 * DEG ? { p: scale(b.at, R + b.alt + 0.25), r: 0.8 } : null; }
  /** Something has happened: how should the world be turned now? She must be seen; the place she is bound for, the moon if she was put there by hand or is being waited for, the lighthouse if it is near should be. Turning, stooping and stepping back all cost something. */
  private *choose(w: World, key: string): Generator<void, View> {
    const c = this.cam, a = w.walkers[w.active], z = clamp(this.zoom, -0.2, 1), h0 = c.field(z), over = this.tide || !!a.vessel, lead = Math.min(1, w.def.camera?.lead ?? 1), N = this.bound(w), far = N ? angle(N, a.pos) : 9, m = moonAt(w), tall = this.tallWindow, light = this.light(w), slides = w.moon.range[1] - w.moon.range[0] > 0.01, mate = w.walkers.length > 1 && angle(a.pos, w.walkers[1 - w.active].pos) < 60 * DEG;
    const cur = this.facing(a.pos), home = (w.def.camera?.yaw ?? 0) * DEG, turn = this.calm ? 2 : a.vessel ? 2.4 /* (she sits down in a boat: that is no reason to roll the world) */ : 1, top = over ? this.overTilt(z) + this.tilt * 0.35 : this.playTilt(z) + this.tilt, sky = !behind(m.p, c.lay(c).dir);
    const K = { lamp: N && lead > 0 && far < 128 * DEG ? 6 * lead * (far < 98 * DEG ? 1 : 0.7) : 0, yard: light && angle(light, a.pos) < 60 * DEG && light !== N ? 0.7 : 0, moon: !sky ? 0 : a.state === 'walk' && this.outs ? 1.2 /* (she has walked away from under it: now she comes first) */ : over || this.hand ? 8 : this.handT < 40 ? (w.walkers.length > 1 ? 6 /* (two of them, and the sea to be shared out between them: it is wanted again at once) */ : slides || !tall ? 3 : 2) : slides || !this.used /* (nobody has done anything yet: this is who they are) */ ? 3 : tall ? 1.7 : 0.9, mate: mate ? 1.4 : 0, boat: this.hull(w) ? 1.2 : 0 }, H = [0.15, 0.45].map((u) => scale(a.pos, R + a.alt + u)), NH = N && scale(N, R + w.terrain.spot(N) + 0.5);
    const masks = Array.from({ length: 32 }, (_, i) => ({ lamp: !!(i & 1), yard: !!(i & 2), moon: !!(i & 4), mate: !!(i & 8), boat: !!(i & 16) })).filter((q) => (Object.keys(K) as (keyof typeof K)[]).every((k) => !q[k] || K[k] > 0)).map((q) => ({ q, lost: (Object.keys(K) as (keyof typeof K)[]).reduce((s, k) => s + (q[k] ? 0 : K[k]), 0) })).sort((p, q) => p.lost - q.lost);
    let best: View = { key, yaw: cur, tilt: top, lamp: false, yard: false, moon: false, mate: false, boat: false, t: 0, bad: 0 }, low = 1e9, n = 0; const wrap = (x: number) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
    for (const d of TURNS) for (const down of DOWN) {
      const yaw = cur + d, tilt = top - down, swing = turn * 0.9 * Math.abs(d) + 0.4 * wrap(yaw - home) + 2 * Math.max(0, wrap(yaw - home) - 65 * DEG) /* (north stays more or less up: a house on its side is not the one she left) */ + (over || this.hand ? 0.9 : 2) * down; if (swing >= low || (down && tilt < 10 * DEG)) continue; let sight: number[] = [];
      for (const { q, lost } of masks) {
        if (swing + lost >= low) break; const f = this.arrange(w, { yaw, tilt, ...q }, 9), dir = f.lay.dir; if (!f.ok && q.moon) continue; let s = swing + lost + (f.ok ? 0 : 5) + 2.3 * Math.max(0, Math.log(f.lay.h / h0)); if (s >= low) continue;
        const i = q.lamp ? 1 : 0; sight[i] ??= (this.clear(w, H[0], dir) ? 0 : 2.2) + (this.clear(w, H[1], dir) ? 0 : 2.2) + (NH && q.lamp ? (dot(N, dir) < 0.3 ? K.lamp * smooth(0.3, 0.12, dot(N, dir)) + 0.6 : this.clear(w, NH, dir) ? 0 : 1) : 0); s += sight[i]; if (s >= low) continue;
        if (sky) { const p = Camera.on(f.lay, m.p), over_ = (g: Thing, k: number) => { const e = Camera.on(f.lay, g.p); if (p[2] < e[2] && Math.hypot((p[0] - e[0]) * c.aspect, p[1] - e[1]) < 2.3 / (p[2] * f.lay.ty)) s += k; }; over_(f.set[0], 0.7); if (q.lamp) over_(f.set[1], 0.4); const rx = m.r / (p[2] * f.lay.tx), ry = m.r / (p[2] * f.lay.ty), x = Math.abs(p[0]), y = Math.abs(p[1]); if (!q.moon && p[2] > 0.5 && x - rx < 1 && y - ry < 1 && (x + rx > 1.03 || y + ry > 1.03)) s += 1.1; /* whole or not at all: half a moon at the edge is neither */ } s += 1.2 * this.covered(f.lay, f.set[0]) + (q.lamp ? 3 * this.covered(f.lay, f.set[1]) /* (a tap on it would take hold of what is printed there) */ : 0) + (q.moon ? 0.8 * this.covered(f.lay, m) : 0); if (q.moon) s += K.moon * sunk(m.p, dir);
        if (s < low) { low = s; best = { key, yaw, tilt, ...q, t: 0, bad: 0 }; } if (++n % 3 === 0) yield;
      }
      yield;
    }
    return best;
  }

  /** The player's own picture: only what it turns on is kept in it. */
  private theirs(w: World): Shot {
    const c = this.cam, a = w.walkers[w.active], P = this.pin, at = P?.at ?? a.pos, low = lerp(this.keepTilt, Math.max(this.keepTilt, 60 * DEG), smooth(0.62, 1, this.keepZoom)) /* (right down beside her one looks along the ground, and not onto her hat) */, tilt = this.tilted ? this.keepTilt : Math.min(low, this.cap), s: Shot = { focus: at, up: this.want(at), tilt, zoom: this.keepZoom, seat: P ? P.seat : this.seatFor(this.keepZoom, tilt, a.alt), rise: P ? w.terrain.spot(at) + 0.4 : this.riseOf(a) }, off = -c.shift[1];
    if (P) return this.fit(s, [this.tall(w, at)], 0, { off }).shot; const f = this.fit(s, [this.her(w)], 0, { off }), wide = c.field(this.keepZoom) > this.far(0.98) ? this.fit(f.shot, [this.her(w), moonAt(w)], 0, { off }) : f; return wide.ok ? wide.shot : f.shot;
  }
  /** The picture for ordinary play. */
  private play(w: World, dt: number): { shot: Shot; lens: Lens; free?: boolean } {
    const c = this.cam, a = w.walkers[w.active];
    if (this.mode === 'title') return { shot: { focus: a.pos, up: this.want(a.pos), tilt: 36 * DEG, zoom: 0, seat: this.seatFor(0, 36 * DEG), rise: 0 }, lens: { w: 1, vmax: 0.5 } };
    const N = this.bound(w), key = this.stay > 0 && this.glow ? this.kept?.key ?? this.view?.key ?? this.keyOf(w) : this.keyOf(w);
    // As the drag left it, for as long as that still shows all there is to see. Nothing is so tiresome as a camera that keeps improving itself.
    if (this.kept) { const K = this.kept; if (K.job && K.job === this.job) return { shot: K.shot, lens: { w: 2, vmax: 0.7 }, free: true }; const off = !!a.goal && (a.state === 'walk' || !!a.vessel); if (off && K.key === key) this.trail(w, K.shot, this.tallWindow ? 0.6 : 0.68, [-0.42, 0.56]); const l = c.lay(K.shot), m = put(w), T = [this.her(w)]; if (!behind(m.p, l.dir) && !(a.state === 'walk' && !w.sun?.scorch)) T.push({ p: m.p, r: 1.8 }); if (N && K.lamp && !off) T.push(this.tall(w, N));
      // (On her way she comes first: the picture goes along with her, as little as it can and without turning, and the moon may be left behind; there is a mark that leads back to her.)
      if (K.key === key && this.holds(l, T, 0.05)) return { shot: K.shot, lens: { w: 2, vmax: 0.7 }, free: true }; this.kept = null; if (off && K.key === key && a.state === 'walk') { this.outs++; return this.play(w, dt); } }
    if (this.mine) { // (given back after a drag or a look it comes gently; under the player's hands it is quick)
      if (this.pin && a.goal && !a.vessel && a.v > 0.1 && !this.holds(c.lay(this.theirs(w)), [this.her(w)], 0.1)) { this.pin = null; this.yaw = this.facing(a.pos); } // she walks out of it: then it goes with her
      return { shot: this.theirs(w), lens: { w: lerp(1.2, 3, smooth(0.4, 2.4, this.lentT)), vmax: 0.9 } };
    }
    const nigh = a.state === 'light' || (a.state === 'walk' && !!a.goal && angle(a.goal.at, a.pos) < 14 * DEG); // (all but there: what comes next turns the picture soon enough, and twice in three seconds is once too often)
    let V = this.view; if (!V || ((V.key !== key || (V.bad > 0.6 && V.t > 2.5 && !nigh)) && (!w.complete || this.mode === 'free') /* (the last lamp burns: the next picture is the last one) */)) {
      let S = this.search; if (!S || S.key !== key || this.t - S.t > 0.4) S = this.search = { key, g: this.choose(w, key), t: 0 }; S.t = this.t; const found = slice(S.g, dt);
      if (found) { this.search = null; V = this.view = found; this.yaw = V.yaw; this.cap = 9; this.peekT = 0; if ((this.tide || this.hand) && !V.moon && !behind(moonAt(w).p, c.lay(c).dir) && !a.vessel) { const K: NonNullable<Director['kept']> = { shot: this.now(), key, lamp: true }; this.kept = K; this.hunt(w, [{ ...moonAt(w), k: 8 }, ...(N ? [{ ...this.tall(w, N), k: 4 }] : []), { ...this.her(w), k: 9 }], this.far(1.25), (s) => { K.shot = s; }); K.job = this.job; return { shot: K.shot, lens: { w: 2, vmax: 0.7 }, free: true }; } } // round a corner, then: she at one edge of a narrow window, the moon at the other
      else if (!V || this.t - this.viewT > 0.3) return { shot: this.now(), lens: { w: 1.6, vmax: 0.8 } }; // (nothing better known yet, and nothing to go on with)
    }
    this.viewT = this.t; const f = this.arrange(w, V); V.t += dt; V.bad = f.ok ? 0 : V.bad + dt; return { shot: f.shot, lens: { w: a.vessel ? 2 : 1.6, vmax: 0.8 } };
  }

  /** While the moon is held the picture does not swing: it only steps back, straight, until she is inside it (at the distance she has been sent to; and on a long way round, where she is going rather than where she passes); and follows someone who would walk or sail out of it. */
  private held_(w: World): Shot {
    const G = this.grip!, c = this.cam, m = headed(w), l = c.lay(G), inside = (p: V3) => { const q = Camera.on(l, p); return q[2] > 0.5 && Math.abs(q[0]) < 0.97 && Math.abs(q[1]) < 0.97; };
    // (Drawn in from the edge by the sign that stands for her she comes to the finger: to step back for her meanwhile would only pull the world away from under it.)
    const coming = !inside(moonAt(w).p) && inside(put(w).p) && angle(w.moon.dir, w.moon.target) > 4 * DEG; if (!behind(m.p, l.dir) && !coming) { const y = this.gripHer ? Camera.on(l, this.her(w).p)[1] - G.seat[1] : 0, S = this.safe, f = this.fit(G, [m], this.far(1.3), { still: true, safe: this.tallWindow ? [-0.76, Math.min(S[1], 0.76), S[2], S[3]] /* (with a finger's breadth of sky beside her: a thumb has to go somewhere) */ : S, rows: this.gripHer ? [Math.min(G.seat[1], -0.3 - y), Math.max(G.seat[1], 0.5 - y)] : undefined }); if (f.shot.zoom < G.zoom) G.zoom = f.shot.zoom; if (f.ok) G.seat = f.shot.seat; }
    if (this.gripHer) this.trail(w, G, this.gripX, [-0.62, 0.72]);
    return G;
  }
  /** Move a picture along with her, by just so much that she stays this far inside it. It does not turn. */
  private trail(w: World, G: Shot, wide: number, [lo, hi]: [number, number]) {
    const c = this.cam, h = this.her(w), q = Camera.on(c.lay(G), h.p), e = norm(h.p), x = clamp(q[0], -wide, wide) - q[0], y = clamp(q[1], lo, hi) - q[1]; if (!x && !y) return;
    const go = (Math.hypot(x * c.aspect, y) * c.field(G.zoom)) / R, a = angle(G.focus, e); if (a > 1e-3) { const f = norm(slerp(G.focus, e, Math.min(1, go / a))); G.up = tangent(G.up, f); G.focus = f; }
  }
  /** Where the hand has left her is part of the picture. If she is not in it whole, it moves over by that much; if all there is to see has ended up on one side of it, it comes over a little and nearer. Neither the angle nor the way up changes. Null: from this side they do not both go in. */
  private whole(w: World, G: Shot): Shot | null {
    const c = this.cam, m = put(w), M = { ...m, r: m.r * 0.94 }, H = this.her(w), l = c.lay(G), N = this.bound(w), T = N && dot(N, l.dir) > 0.3 && this.holds(l, [{ ...this.tall(w, N), r: 0 }], 0.05) ? [this.tall(w, N)] : [], far = this.far(1.3); let f = this.fit(G, [M, H, ...T], far, { side: 1.4 }); if (!f.ok) f = this.fit(G, [M, H], far, { side: 1.4 }); if (!f.ok) return null;
    const [L, Q, B, U] = this.safe, set = [M, H, ...T], box = (k: Lay) => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const g of set) { const p = Camera.on(k, g.p), rx = g.r / (p[2] * k.tx), ry = g.r / (p[2] * k.ty); x0 = Math.min(x0, p[0] - rx); x1 = Math.max(x1, p[0] + rx); y0 = Math.min(y0, p[1] - ry); y1 = Math.max(y1, p[1] + ry); } return [x0, x1, y0, y1]; }, [x0, x1, y0, y1] = box(f.lay), mid = (x0 + x1 - L - Q) / 2, off = clamp(mid, -0.2, 0.2) - mid, s = f.shot;
    if (Math.abs(off) < 0.05) return s; const near = clamp(Math.max((x1 - x0) / (Q - L), (y1 - y0) / (U - B)) * 1.25, 0.72, 1), q: Shot = { ...s, seat: [s.seat[0] + off, s.seat[1]], zoom: c.zoomFor(Math.min(f.lay.h, Math.max(f.lay.h * near, c.field(this.zoom)))) }, g = this.fit(q, set, far, { side: 1.4 }); return g.ok ? g.shot : s;
  }
  /** From here on the picture is the one the moon is being moved in. */
  private take(w: World, s: Shot) { const q = Camera.on(this.cam.lay(s), this.her(w).p); this.grip = s; this.gripT = 0; this.kept = null; this.gripKey = this.keyOf(w); this.gripHer = Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95 && q[2] > 0; this.gripX = clamp(Math.abs(q[0]) + 0.02, 0.7, 0.95); }
  private gripHer = true; /** how far out she may go: no further than she was when it began */ private gripX = 0.7;

  /** Low and close, beside the last lamp, with the sky behind her; in whatever part of the window the last words and the end plate leave free. */
  private closing(w: World, dt: number): { shot: Shot; lens: Lens } {
    const d = w.closing(() => { this.last = this.vista = null; }), c = this.cam, a = w.walkers[w.active], own = !d?.at || d.at === a.id, spot = d?.at ? (typeof d.at === 'string' ? w.entityAt(d.at) ?? a.pos : d.at) : null, tall = this.tallWindow, half = d?.zoom !== undefined ? c.field(authored(d.zoom)) : tall ? 4.6 : lerp(2.5, 2.9, smooth(360, 640, c.px));
    // The last words stand along the bottom, as high as the longest of them so far; on a tall window the plate comes up over them.
    const V = this.cover, covered = V.left + V.right + V.top + V.bottom > 0.05; for (const r of this.words) if (r[3] < 0.3) this.sill = Math.max(this.sill, r[3]); const free: Rect = [-1 + 2 * V.left, 1 - 2 * V.right, -1 + 2 * V.bottom, 1 - 2 * V.top], foot = covered && tall ? free[2] + 0.1 : Math.max(-0.58, this.sill + 0.05), pad = 0.1, safe: Rect = [free[0] + pad, Math.min(free[1] - pad, this.scale - 0.03), foot, free[3] - pad];
    const room = Math.min((free[1] - free[0]) / 2, 1), span = [(free[1] - free[0]) / 2, (free[3] - foot) / 2], mid = [(free[0] + free[1]) / 2, (free[3] + foot) / 2], seat: [number, number] = [mid[0], mid[1] - (covered ? 0.1 : 0.2) * span[1]], m = moonAt(w);
    /** Everybody about her, where they are or where they are going to be when they have done walking; and the lamps they do it by. */
    const cast = (then: boolean) => { const place = (x: World['walkers'][number]) => { const g = then && x.goal && !x.vessel ? x.goal.then?.at ?? x.goal.at : null; return { x, at: g ?? x.pos, foot: g ? w.water.bed[cellAt(g)] : x.alt }; }, she = place(a), at = own ? she.at : spot ?? she.at, folk = w.walkers.map(place).filter((q) => q.x === a || angle(q.at, at) < 12 * DEG), lamps = w.lamps.filter((l) => l.kind !== 'light' && Math.min(angle(l.at, at), angle(l.at, she.at)) < 9 * DEG); return { she, at, folk, lamps, T: [...folk.map((q) => ({ p: scale(q.at, R + q.foot + 0.35), r: 0.45 })), ...lamps.map((l) => ({ p: scale(l.at, R + l.ground + 0.45), r: 0.5 }))] }; };
    const shoot = (C: ReturnType<typeof cast>, yaw: number, tilt: number, moon: boolean) => { const s: Shot = { focus: C.at, up: rotate(this.want(C.at), C.at, yaw), tilt, zoom: c.zoomFor(half / Math.max(0.55, Math.min(1, room * 1.15))), seat, rise: own ? C.she.foot + (this.riseOf(a) - a.alt) : w.terrain.height(C.at) + 0.4 }, max = half * (moon ? (d?.yaw !== undefined ? 1.7 /* (somebody has chosen what is to be seen there: that is not to become a speck) */ : 2.7) : 1.5); let f = this.fit(s, moon ? [...C.T, m] : C.T, max, { side: 1.2, safe }); if (!f.ok && C.lamps.length > 1) f = this.fit(s, moon ? [...C.T.slice(0, C.folk.length), m] : C.T.slice(0, C.folk.length), max, { side: 1.2, safe }); return { s, f }; };
    /** From where can they be seen, and their faces, and the lamp, and none behind the other; and the moon with them, if she is up there? */
    const survey = function* (this: Director): Generator<void, Vista> {
      const S = this.sight, was = this.last?.yaw ?? 0, again = !!this.last, place = own || !spot ? null : scale(spot, R + w.terrain.spot(spot) + 0.4), hulls = w.boats.filter((b) => !b.rider && angle(b.at, end.she.at) * R < 2.6), L = end.lamps.reduce<World['lamps'][number] | null>((p, l) => (!p || angle(l.at, end.she.at) < angle(p.at, end.she.at) ? l : p), null), nigh = L && angle(L.at, end.she.at) * R < 1.8, t0 = d?.tilt ?? 64, tilts = [t0, 54, 43, 32, 21].filter((t, i) => !i || t < t0 - 6), fixed = d?.yaw !== undefined; let low = 1e9, best: Vista = { yaw: was, tilt: t0 * DEG, moon: false, at: end.she.at, sky: w.moon.dir, t: this.t, key };
      for (const y of fixed ? [0, 12, -12, 24, -24, 38, -38, 55, -55] : [0, 10, -10, 20, -20, 30, -30, 40, -40, 52, -52, 65, -65, 78, -78, 90, -90, 105, -105, 120, -120, 135, -135, 150, -150, 180] /* (steps of 20 miss the one place between two where both are seen; and once it stands, the picture turns only for a good reason) */) { for (const t of tilts) {
        const yaw = (fixed ? d!.yaw! * DEG - this.yaw : was) + y * DEG, base = (Math.abs(y) / 57) * (fixed ? 1.2 : again ? 1 : 0.35) + (t0 - t) * (d?.tilt !== undefined ? 0.06 /* (somebody has looked at it, and chosen) */ : fixed ? 0.03 : 0.018); if (base - 1.8 >= low) continue; /* (the moon in it is worth 1.8) */ const plain = shoot(end, yaw, t * DEG, false), dir = plain.f.lay.dir, right = plain.f.lay.right; let cost = base + (plain.f.ok ? 0 : 1), back = 0;
        const see = (f: Lay, q: { at: V3; foot: number }) => { const p = Camera.on(f, scale(q.at, R + q.foot + 0.35)), over = (v: number, a: number, b: number) => Math.max(0, a - v, v - b); return over(p[0], safe[0] + 0.12 / c.aspect, safe[1] - 0.12 / c.aspect) + over(p[1], safe[2] + 0.1, safe[3] - 0.1); };
        for (const q of end.folk) { const k = q.x === a ? 1 : 0.6, sh = S ? S.share(figure(q.at, q.foot, 0.52, right), dir) : 1; cost += k * (3 * (1 - sh) + (sh < 0.5 ? 0.8 : 0) + 6 * see(plain.f.lay, q)); const e = tangent(dir, q.at); if (Math.hypot(...e) > 0.05) { if (!q.x.goal) back += k * 0.45 * smooth(0.25, -0.75, dot(norm(q.x.dir), norm(e))); if (L && nigh) { const o = tangent(sub(L.at, q.at), q.at); if (Math.hypot(...o) > 0.01) cost += k * 0.35 * smooth(0.1, -0.8, dot(norm(o), norm(e))); } } } /* (from the side of the light, and of their faces) */
        if (L && nigh) { if (S) cost += 1.4 * (1 - S.share([0.3, 0.55].map((u) => scale(L.at, R + L.ground + u)), dir)); const p = Camera.on(plain.f.lay, scale(end.she.at, R + end.she.foot + 0.35)), q = Camera.on(plain.f.lay, scale(L.at, R + L.ground + 0.5)); cost += (q[2] < p[2] ? 1.5 : 0.5) * (1 - smooth(0.25, 0.6, Math.hypot((p[0] - q[0]) * c.aspect, p[1] - q[1]) * plain.f.lay.h)); } /* (nor she behind the lamp) */
        for (const b of hulls) { const p = Camera.on(plain.f.lay, scale(b.at, R + b.alt + 0.25)); for (const [g, k] of [[scale(end.she.at, R + end.she.foot + 0.35), 1], ...(L && nigh ? [[scale(L.at, R + L.ground + 0.5), 0.5]] : [])] as [V3, number][]) { const q = Camera.on(plain.f.lay, g); cost += k * (p[2] < q[2] ? 1.6 : 0.5) * (1 - smooth(0.35, 0.95, Math.hypot((p[0] - q[0]) * c.aspect, p[1] - q[1]) * plain.f.lay.h)); } } /* (nor either of them behind an empty boat) */
        if (cost - 1.8 >= low) continue; let v = cost + back, moon = false;
        if (!behind(m.p, dir)) { // (seen from behind, she is looking at the moon: that is as good as her face)
          const f = shoot(end, yaw, t * DEG, true).f, p = Camera.on(f.lay, m.p), h = Camera.on(f.lay, end.T[0].p), clash = Math.hypot((p[0] - h[0]) * c.aspect, p[1] - h[1]) < 2.6 / (p[2] * f.lay.ty), o = place ? Camera.on(f.lay, place) : h, off = [h, o].reduce((n, e) => Math.max(n, Math.max(0, Math.abs(e[0] - mid[0]) / span[0] - 0.62) + Math.max(0, Math.abs(e[1] - mid[1]) / span[1] - 0.8)), 0) /* neither she nor the place it is about goes into a corner to make room for the moon */, disc = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].map(([x, z]) => mad(mad(m.p, f.lay.right, x * m.r * 0.5), f.lay.top, z * m.r * 0.5));
          if (f.ok && p[2] > 2 /* (or she is over our heads) */) { const u = cost + back * 0.35 - 1.8 + 0.9 * Math.log(f.lay.h / half) + 4.5 * off + 6 * see(f.lay, end.she) + (clash ? 2 : 0) + (p[1] < h[1] ? 0.5 : 0) + (S ? 2.2 * (1 - S.share(disc, dir)) : 0) /* (all of her, not her crown over the edge of the world) */; if (u < v) { v = u; moon = true; } }
        }
        if (v < low) { low = v; best = { yaw, tilt: t * DEG, moon, at: end.she.at, sky: w.moon.dir, t: this.t, key }; } yield;
      } yield; }
      return best;
    };
    const key = String(Math.round(c.aspect * 8)), end = cast(true); // (the plate at the end is no reason for another picture: this one moves over for it)
    const moved = this.last && angle(this.last.sky, w.moon.dir) > 10 * DEG && angle(w.moon.dir, w.moon.target) < 1 * DEG;
    if (!this.last || this.last.key !== key || (this.t - this.last.t > 1.5 && (angle(this.last.at, end.she.at) > 2.5 * DEG /* (she walks home when all is done: then at once the picture that will do there, and there with her in it) */ || (!a.goal && !covered && (this.lost > 1.2 || moved))))) {
      if (this.vista?.key !== key) this.vista = { key, g: survey.call(this) }; const found = slice(this.vista.g, dt); if (found) { this.last = found; this.last.t = this.t; this.vista = null; this.lost = 0; }
    }
    if (!this.last) return { shot: this.now(), lens: { w: 1.4, vmax: 0.5 } }; // (mostly it is known by the time it is wanted)
    const q = this.last, C = cast(false), { s, f } = shoot(C, q.yaw, q.tilt, q.moon); this.lost = q.moon && !f.ok ? this.lost + (this.t - this.lostT) : 0; this.lostT = this.t; const g = f.ok ? f : shoot(C, q.yaw, q.tilt, false).f; const [hx, hy, hz] = c.see(scale(a.pos, R + a.alt + 0.35)), gone = hz < 0.5 || Math.max(Math.abs(hx), Math.abs(hy)) > 0.92 || sunkBelow(a, c.eye); return { shot: g.ok ? g.shot : s, lens: gone ? { w: 1.9, vmax: 1.3 } /* (the first of the last words are about her: they are not to be spoken over sea and stones) */ : { w: 1.15, vmax: 0.7 } };
  }

  /** Nothing solid between a point and an eye a long way off in direction `dir`. */
  private clear(w: World, p: V3, dir: V3): boolean {
    const bed = w.water.bed, own = norm(p); for (let s = 0.16; s < 4.2; s += s < 1 ? 0.12 : 0.2) { const q = mad(p, dir, s), r = Math.hypot(...q); if (r > R + 5) break; const n = scale(q, 1 / r); if (bed[cellAt(n)] + R > r + 0.02) return false; for (const b of this.bulk) if (r < R + b.h && angle(n, b.at) * R < b.r && angle(own, b.at) * R > b.r * 0.9) return false; }
    return true;
  }
  /** Lost behind a wall or in a pit: look further down until all of her can be seen, not only her hat. */
  private peek(w: World, dt: number) {
    if ((this.peekT -= dt) > 0) return; this.peekT = 0.3; const a = w.walkers[w.active], c = this.cam, F = c.focus, U = c.up, top = this.mine ? this.keepTilt : this.view?.tilt ?? this.playTilt(this.zoom), H = [0.15, 0.45].map((u) => scale(a.pos, R + a.alt + u)), at = (t: number): V3 => mad(scale(F, Math.cos(t)), U, -Math.sin(t)), sees = (t: number) => H.every((p) => this.clear(w, p, at(t))); let cap = 9;
    if (!sees(top)) for (let t = top - 5 * DEG; t > 4 * DEG; t -= 5 * DEG) if (sees(t)) { cap = t - 1 * DEG; break; }
    if (cap < this.cap) { this.cap = cap; this.capT = this.t; } else if (this.t - this.capT > 1.6) this.cap = cap; // a tree she walks past is not a reason to nod
  }

  update(w: World, dt: number, dragging: boolean) {
    this.t += dt; const c = this.cam, a = w.walkers[w.active]; c.reach = Math.max(R * 1.75, w.moonR) + 4.5; if (dt <= 0) return; this.notice(w, dt, dragging);
    if (this.job) { const J = this.job, found = slice(J.g, dt); if (found) { this.job = null; J.put(found); } }
    let s: Shot, lens: Lens = { w: 1.7, vmax: 0.8 }, free = false; const O = this.override, L = this.look, ends = w.complete && (this.mode === 'play' || this.mode === 'complete') && !w.def.flora, over = ends && w.completeT > 0.9; if (ends && !over && !O && this.sight) this.closing(w, dt); // (from here on it is looked for)
    if (O) { const z = O.half !== undefined ? c.zoomFor(O.half) : O.zoom ?? this.zoom, up = O.up ?? this.want(O.focus); s = { focus: O.focus, up, tilt: O.tilt, zoom: z, seat: O.seat ?? [0, 0], rise: O.rise ?? 0.5 }; if (O.things) s = this.fit(s, O.things, c.field(z) * 1.6).shot; lens = { w: O.rate ?? 1, vmax: 0.8 }; free = !!O.up; }
    else if (this.closed || (over && (!L || (!L.keep && angle(L.focus, a.pos) < 14 * DEG)))) { ({ shot: s, lens } = this.closing(w, dt)); free = true; } // (a close look the story asks for at the very end is at her: this is it)
    else if (this.asked) { s = this.asked; const m = moonAt(w), q = Camera.on(c.lay(s), m.p); if (dragging && !behind(m.p, c.lay(s).dir) && Math.max(Math.abs(q[0]), Math.abs(q[1])) > 0.98 /* (on her way to the ring she is not to have the ring move away from her) */) { const f = this.fit(s, [m], this.far(1.3), { still: true }); if (f.ok) s = this.asked = f.shot; } lens = { w: 2.6, vmax: 1.7 }; free = true; }
    else if (this.grip) { s = dragging || this.nearT < 5 ? this.held_(w) : this.grip; lens = { w: 4, vmax: 0.9, slip: lerp(1.6, 0.16, smooth(0.12, 0.6, this.still)) }; } // (under a finger that rests the picture hardly moves: it is she who comes)
    else if (L) {
      if (!L.shot && !L.keep && L.zoom < 0.12 && this.tide && w.sun?.scorch && !this.holds(c.lay(c), [{ p: scale(w.sun.dir, w.moonR), r: 2 }, moonAt(w), this.her(w)], 0.05) /* (or it is that picture already) */) { const N = this.bound(w); L.shot = this.hunt(w, [{ p: scale(w.sun.dir, w.moonR), r: 2, k: 9, hand: true }, { ...moonAt(w), k: 6 }, ...(N ? [{ ...this.tall(w, N), k: 3 }] : []), { ...this.her(w), k: 9 }], this.far(1.3), (q) => { L.shot = q; }, 80 * DEG); } // (where the sun burns and she waits for shade, the whole world means the sun, the moon and her)
      // The wide world in the middle of a chapter: if it can be seen already, with all that is in the sky, it stays as it is; and if not, it is not set upright for the occasion either, unless it lies on its side.
      if (!L.shot && !L.keep && this.used && L.zoom < 0.2 && L.yaw === undefined) { const e = this.facing(L.focus) - this.yaw; L.yaw = this.yaw + clamp(Math.atan2(Math.sin(e), Math.cos(e)), -50 * DEG, 50 * DEG); const m = moonAt(w), now = c.lay(c), all: Thing[] = [this.tall(w, L.focus), m]; if (w.sun) all.push({ p: scale(w.sun.dir, w.moonR), r: 2 }); if (now.h > c.field(L.zoom) * 0.75 && this.shows(w, now, all)) L.shot = this.now(); }
      if (L.shot) { s = L.shot; free = true; } else { const z = L.zoom, tilt = L.tilt ?? this.playTilt(z), T = this.tall(w, L.focus), b: Shot = { focus: L.focus, up: this.north(L.focus, L.yaw ?? this.yaw), tilt, zoom: z, seat: this.seatFor(z, tilt), rise: w.terrain.height(L.focus) + 0.4 }; b.seat[1] = Math.min(b.seat[1], Math.max(0.08, b.seat[1] - 0.16)); s = this.fit(b, [T], c.field(z) * 1.5).shot; if (this.tide && z < 0.12 && !behind(moonAt(w).p, c.lay(s).dir)) { const f = this.fit(s, [T, this.her(w), moonAt(w)], this.far(1.3), { side: 0.95 }); if (f.ok) s = f.shot; } /* the whole world, and she is waiting: then with the moon */ else { if (!L.keep && !this.done && !this.holds(c.lay(s), [this.her(w)], 0.03)) { const f = this.fit(s, [T, this.her(w)], c.lay(s).h * 1.3, { side: 0.9 }); if (f.ok && this.shows(w, f.lay, [])) s = f.shot; } /* (nor is she cut off by the edge, or just beyond it, if a step back will do) */ s = this.sky(w, s, T, L); } } lens = { w: L.keep ? 2.2 : 1.6, vmax: L.keep ? 1.3 : 0.85 }; if (this.t > L.until) { this.look = null; this.glance = null; } }
    else if (this.held > 0) { s = this.opening(w); lens = { w: 1, vmax: 0.4 }; }
    else { const p = this.play(w, dt); s = p.shot; lens = p.lens; free = !!p.free; if (this.seen < 4 && !this.kept) lens = { w: 1.05, vmax: 0.45 }; }
    // Is anything to be seen of her, now or as soon as the camera has got there?
    const gone = [c.lay(c), c.lay(s)].every((l) => { const h = this.her(w).p, p = Camera.on(l, h); return p[2] < 0.5 || Math.abs(p[0]) > 0.97 || Math.abs(p[1]) > 0.97 || sunkBelow(a, l.eye); }); this.strayT = gone && this.used && !(L && !L.keep) /* (while the story is showing something else, nobody has lost her) */ && !O && !this.closed && !over && this.mode === 'play' ? this.strayT + dt : 0; this.ease(s, lens, free, dt);
  }
  /** A look of the story's shows the moon whole or not at all; and if the player has only just put her there, or has not touched her yet and is still to see what there is to be moved, then whole, wherever a little more sky will do it. */
  private sky(w: World, s: Shot, T: Thing, L: Look): Shot {
    const c = this.cam, m = moonAt(w), l = c.lay(s), p = Camera.on(l, m.p), rx = m.r / (Math.max(0.1, p[2]) * l.tx), ry = m.r / (Math.max(0.1, p[2]) * l.ty); if (this.done || p[2] <= 0.5 || behind(m.p, l.dir) || (Math.abs(p[0]) + rx < 1 && Math.abs(p[1]) + ry < 1)) return s;
    const cut = Math.abs(p[0]) - rx < 1 && Math.abs(p[1]) - ry < 1; if (!cut && !L.sky) return s; const f = this.fit(s, L.sky ? [T, this.her(w), m] : [T, m], L.sky ? Math.max(l.h * 1.7, c.field(0.2)) : l.h * 1.4, { side: 0.95 }); return f.ok ? f.shot : s;
  }
  /** Keep track of what has just happened below and above. */
  private notice(w: World, dt: number, dragging: boolean) {
    const a = w.walkers[w.active], g = a.goal, c = this.cam; this.her_ = a.pos; this.herAt = this.her(w).p; if (dragging || g || this.mine) this.used = true; this.handT = dragging || this.nearT < 0.3 ? 0 : this.handT + dt; this.done = w.complete; this.pushIn = damp(this.pushIn, 0, 0.5, dt); this.peek(w, dt); if (this.later && !this.talking && w.completeT > 2) { this.look = { ...this.later, until: this.t + 60 }; this.later = null; }
    if (this.held > 0) { this.openT += dt; this.held = Math.max(this.talking && this.openT < 7.5 ? 0.6 : 0, this.held - dt); this.seen = 0; if (this.mode === 'free' || this.mode === 'title') this.held = 0; } else this.seen += dt;
    // Sent nearer or farther, she is being moved like any other way, and has to be seen at it: whole, wherever that leaves her.
    this.nearT += dt; if (Math.abs(w.moon.nearTarget - this.near) > 0.002) { this.near = w.moon.nearTarget; if (this.mode === 'play' || this.mode === 'free') { if (this.nearT > 5 && !this.asked && !this.override && behind(moonAt(w).p, c.lay(c).dir)) this.toMoon(w); this.nearT = 0; } }
    const moving = dragging || this.nearT < 0.3;
    // The help's own picture is the one thing a drag does not break off: it is there to be dragged in.
    if (moving && !this.asked && !this.override && (dragging || !this.look?.keep)) { if (!this.grip) { const keep = this.now(); this.told = !!this.look; this.touched(); this.take(w, keep); this.fv = [0, 0, 0]; this.v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 }; } this.gripT = 0; } else if (moving) this.gripT = 0;
    else if (this.grip) {
      if (this.mine && !this.gripT) this.grip = this.now(); // (no further out than it took)
      if ((this.gripT += dt) > (this.mine ? LENT : this.tallWindow ? 1.4 : 1)) { // she has been let go: is this the picture to go on with?
        this.hand = !behind(put(w).p, c.lay(this.grip).dir); const N = this.bound(w), key = this.keyOf(w), s = this.mine /* (it was only borrowed) */ || key !== this.gripKey /* (somebody has been sent, or a lamp lit, while the moon was in the hand: that is a new one) */ ? null : this.hand && !(w.sun?.scorch && this.holds(c.lay(this.grip), [this.her(w), put(w)], 0.05)) /* (leading somebody by a shadow takes many small moves, and the picture must not answer each of them) */ ? this.whole(w, this.grip) : { ...this.grip }, l = s && c.lay(s);
        this.kept = s && l && (!this.told || this.shows(w, l, N ? [this.tall(w, N)] : [])) /* (what the story was showing is no picture to play in, unless it happens to be one) */ ? { shot: s, key, lamp: !!N && dot(N, l.dir) > 0.25 && this.holds(l, [this.tall(w, N)], 0.05) } : null; this.grip = null; this.lentT = 0;
      }
    } else { this.gripT += dt; this.lentT += dt; }
    if (g !== this.order) { if (g && !(this.order as { then?: object } | null)?.then) { this.orders++; this.outs = 0; this.hand = false; this.look = this.later = null; if (this.mine && !this.shows(w, c.lay(this.theirs(w)), [this.tall(w, g.then?.at ?? g.at)])) this.yield_(); this.held = 0; this.lightT = 1e9; this.grip = dragging ? this.grip : null; this.glance = null; if (a.state !== 'wait') this.tide = false; } this.order = g; }
    // She stops at the water. Then the moon has to be seen as well; and at the next piece of water, further on, again.
    const stops = a.state === 'wait' && a.t > 0.4 && !a.vessel, on = stops || !!a.vessel, new_ = stops && (!this.tide || angle(a.pos, this.halt) > 9 * DEG); if (new_) { if (angle(a.pos, this.halt) > 9 * DEG) this.halts++; this.halt = a.pos; }
    if (new_ && this.mine && !this.shows(w, c.lay(this.theirs(w)), [moonAt(w), ...(g ? [this.tall(w, g.then?.at ?? g.at)] : [])])) this.yield_();
    if (on && !this.tide) { this.tide = true; this.tideT = 0; } else if (!g && !a.vessel) this.tide = false; if (this.tide) this.tideT += dt; if (a.vessel) this.rode.set(a.id, a.vessel);
    const n = w.litCount; if (this.lit >= 0 && n > this.lit && !w.complete) { this.lightT = 0; this.tide = this.hand = false; const l = w.lamps.reduce<World['lamps'][number] | null>((p, l) => (l.lit && (!p || l.t > p.t) ? l : p), null); this.glow = l && angle(l.at, a.pos) < 0.2 ? l.at : null; this.stay = n - w.def.lamps.filter((l) => l.lit).length === 1 ? 1.7 : 1; } this.lit = n; if (g || dragging || a.vessel) this.stay = 0; else this.stay = Math.max(0, this.stay - dt);
    if ((this.lightT += dt) > 1.7 && this.lightT < 50 && !this.talking) { // she has lit one, and all has been said about it: if the picture does not hold the next, go and look at it, once
      this.lightT = 1e9; const next = this.next(w), own = (w.def.beats ?? []).some((b) => b.look && b.on.split('|').some((k) => k === 'lamps:' + n || (k.startsWith('lamp:') && w.lamps.some((l) => l.lit && l.id === k.slice(5) && w.t - l.t < 12))));
      if (next && !own && !g && !this.look && !this.asked && !this.grip) { this.glance = next.id; const V = this.view, l = c.lay(!this.mine && V && V.key === this.keyOf(w) ? this.arrange(w, V).shot /* (where she is being taken, not where she has got to by now) */ : c); if (!this.calm && !(dot(next.at, l.dir) > 0.25 && (this.mine ? this.holds(l, [this.tall(w, next.at)], 0.05) : this.view?.lamp))) this.look = { focus: next.at, zoom: 0.22, until: this.t + 4, tall: 1 }; }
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
/** A little more of a search: what it found, or null if it is not done yet. */
const slice = <T>(g: Generator<void, T>, dt: number): T | null => { const end = performance.now() + clamp(dt * 1000 * SLICE, 2, 6); for (;;) { const r = g.next(); if (r.done) return r.value; if (performance.now() > end) return null; } };
/** She is below the horizon of whoever looks from `eye`, hat and all. (From low down one sees somebody who stands up well beyond the place where the ground goes out of sight.) */
const sunkBelow = (a: { pos: V3; alt: number }, eye: V3) => angle(a.pos, norm(eye)) > Math.acos(Math.min(1, R / Math.hypot(...eye))) + Math.acos(R / (R + Math.max(0, a.alt) + 0.35));
/** How far a moon has gone down behind the world for somebody looking from `dir`: 0 whole beside it (or before it), 1 out of sight. */
const sunk = (p: V3, dir: V3) => { const k = dot(p, dir); return k >= 0 ? 0 : smooth(R + 3, R + 1.4, Math.sqrt(Math.max(0, dot(p, p) - k * k))); };
/** The moon as she is drawn (or would be, sent to another distance), with a little air round her. Coming near she grows. */
export const moonAt = (w: World, near?: number): Thing => { const n = near ?? w.moon.near; return { p: scale(w.moon.dir, near === undefined ? w.moonR : (1 + w.recede * 3.8) * R * (n < 0.5 ? lerp(2.15, 1.75, n * 2) : lerp(1.75, 1.46, n * 2 - 1))), r: 2 * (n < 0.5 ? lerp(0.8, 1, n * 2) : lerp(1, 1.22, n * 2 - 1)) }; };
/** …and where the hand has put her, which she may still be on her way to. */
const put = (w: World): Thing => { const m = moonAt(w, w.moon.nearTarget); return { p: scale(norm(w.moon.target), Math.hypot(...m.p)), r: m.r }; };
/** …and what a picture has to make room for while she is on her way there: her, as long as she is near it; the place itself, when she has the long way round to go. */
const headed = (w: World): Thing => { const a = moonAt(w, w.moon.nearTarget), b = put(w), k = smooth(0.35, 0.6, angle(w.moon.dir, w.moon.target)); return k ? { p: scale(slerp(norm(a.p), norm(b.p), k), Math.hypot(...a.p)), r: a.r } : a; };
/** Is this point, out where the moon goes, behind the world for somebody looking from `dir`? */
export const behind = (p: V3, dir: V3) => { const k = dot(p, dir); return k < 0 && Math.sqrt(Math.max(0, dot(p, p) - k * k)) < R + 0.6; };
/** Chapter authors gave closeness by eye when "close" was half as close as it is now: their numbers keep their meaning. */
const authored = (z: number) => z * 0.66;
