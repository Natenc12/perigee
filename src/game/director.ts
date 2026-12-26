// The camera's manners. The world hangs in the middle of the window, like a globe on a desk, and only ever turns: it is never pushed into a corner to make room for something, and never cut off on one side while there is bare sky on the other (`compose`).
// There is one picture that stands, and it lies still under the hand: nobody can lay the moon where she is wanted if the paper is pulled about meanwhile. She may walk about in the middle of it as she likes;
// near its edge the globe turns along with her, by just so much, and on a long way till she has it before her (`along`). A moon pulled on past the rim stays at her longest there, and only under a finger that rests at the very edge of the window does the world turn on beneath her, slowly (`onward`). When she has been let go of it stands for `REST`, whatever is wanted; and one move is not followed by another before `PAUSE`. Another is made only for a reason (`owe`): she has been sent to a place that is not in it, she has stopped at the water and the moon is not, she cannot be seen, the lamp that is next
// lies round the corner. Then there is one move to a picture with all of that in it, and of all such pictures it is the one that turns the world least and leaves the moon nearest to where she lies on the screen.
//
// Every frame there is one Shot (where to look, from what angle, how close, and where in the frame the subject stands) and the camera eases into it.
// `compose` is the heart of it: given things that must be in the picture, it steps back until they are, with the world in its place. `seek` stands on it, and looks from anywhere at all; it takes some frames, and until it is done the picture stands.
// (`fit` is the same for the pictures close beside somebody, where there is no globe to be seen: it slides the plate by as little as it can.)
//
// What the player has set up with their own hands is the picture that stands, like any other. A look of the story's takes its place for a moment and gives it back; it waits while there is something else in hand, and where there is enough to be seen already it is not taken.
import { R, cellAt } from '../core/grid.ts';
import { DEG, V3, add, angle, clamp, cross, dot, lerp, mad, norm, rotate, scale, smooth, sub, tangent } from '../core/math.ts';
import { Camera, Lay, Shot } from '../render/camera.ts';
import type { World } from '../sim/world.ts';
import { Sight, figure, onward } from './sight.ts';

/** Something that ought to be in the picture: its middle, and how much room it wants round it, in world units; `px`: and never less than that on the screen (the ring round what the help is about keeps its size). */
export interface Thing { p: V3; r: number; px?: number; /** it is she herself: where the hand has just left her, there she should stay */ moon?: boolean }
/** …and what it costs to do without it. `hand`: a moon, or the place for one, where a hand has to be able to take her: on the near side, well inside the outline of her sphere. */
export interface Part extends Thing { k: number; hand?: boolean; /** what the picture is for: it belongs near the middle */ mid?: boolean; /** somebody: seen from the feet up, and not over a wall */ who?: V3[] }
export type Rect = [l: number, r: number, b: number, t: number];
interface Look { focus: V3; id?: string; zoom: number; until: number; secs?: number; tall: number; tilt?: number; shot?: Shot; /** the player asked for it: it keeps its place until they do something else */ keep?: boolean; /** the moon stays in the picture, if there is room: she has only just been put where she is */ sky?: boolean; /** how it is turned */ yaw?: number }
interface Lens { w: number; vmax: number }
/** Where the last picture is seen from, and how things stood when that was worked out. */
interface Vista { yaw: number; tilt: number; moon: boolean; at: V3; /** …and all of them */ all: V3[]; /** where the moon hung */ sky: V3; t: number; key: string }

const TALL = 0.62;  // she herself, hat and all
const TOWER = 2.5; // the lighthouse, with a little sky over it
const KEEP = 40;   // s a view the player asked for stands when they do nothing at all
const SLICE = 0.14; // of a frame may go into looking for a better picture (2 to 6 ms)
const SOON = 0.35; // s after the hand has done something before the picture may
const REST = 1.5;  // …and so long it lies still once the moon has been let go of, whatever is wanted: whoever has laid her down reaches for her again, or for the lamp beside her
const PAUSE = 4;   // s from the beginning of one move to that of the next: one thing happens, and the picture moves once
const WORLD = 7.5; // a picture of more than this half-height is one of the world, and that hangs in its place; one of less, of somebody
const FREE: Rect = [-0.7, 0.7, -0.5, 0.64]; // where she may walk about without its moving; and so far round the world:
const ROUND = 50 * DEG;
const WAY: Rect = [-0.52, 0.52, -0.42, 0.48]; // …and on a long way
const GRIP = 0.04; // so much of the moon must be in the picture: her middle. Then a hand can take her, and she may lie as it has left her
/** Why another picture may be wanted. */
type Reason = 'first' | 'sent' | 'stop' | 'next' | 'other' | 'lost' | 'lead';
/** How tall and how wide the solid things are that she can be lost behind. */
const BULK: Record<string, [h: number, r: number]> = { house: [0.95, 0.5], hut: [0.8, 0.4], longhouse: [0.95, 0.6], boatshed: [0.95, 0.5], lighthouse: [2.4, 0.4], chapel: [1.4, 0.45], windmill: [1.7, 0.4], storehouse: [1.1, 0.45], pine: [1.3, 0.35], pine_bent: [1, 0.4], willow: [1.2, 0.5], maple: [1.3, 0.5], birch: [1.3, 0.3], olive: [0.9, 0.4], snow_pine: [1.3, 0.35], sea_stack: [1.4, 0.35], rock_tall: [1, 0.3], standing_stone: [0.8, 0.15], pavilion: [0.9, 0.5] };
/** …and the lamps that are more than a post. */ const STOUT: Record<string, [h: number, r: number]> = { shrine: [0.72, 0.26], stone: [0.5, 0.2] };

export class Director {
  /** Player's preferred closeness 0..1, how far the world is turned round the focus (rad), and tilt offset. */
  zoom = 0.33; yaw = 0; tilt = 0; calm = false; drop = 0; /** what the shell is doing, and whether somebody is speaking: kept up to date by the guide */ mode = 'title'; talking = false; /** s since the finger that holds the moon has moved */ still = 0;
  /** Parts of the window under paper (the end plate), 0..1 from each edge. */ cover = { left: 0, right: 0, top: 0, bottom: 0 };
  /** What is printed over the picture, in −1..1: where the scale of distances begins, and the boxes that words, names and buttons take up. The guide measures them. */ scale = 1; taken: Rect[] = []; /** …and of these, what is being said */ words: Rect[] = []; /** what stands in the way of the eye; made when the chapter closes */ sight: Sight | null = null;
  override: null | { focus: V3; zoom?: number; tilt: number; rate?: number; seat?: [number, number]; rise?: number; /** half-height of the picture, instead of `zoom` */ half?: number; up?: V3; things?: Thing[] } = null;
  /** How much the player has turned and zoomed so far (radians; log of the factor): the prompts look at it. */ turned = 0; zoomed = 0;
  /** The picture it is on its way to. */ to: Shot | null = null;
  /** The lamp the camera has just turned to by itself, so that it can be made to glint. */ glance: string | null = null;
  /** The lamp the chapter means to have lit next. (The nearest one may be one that the roads still to come will drown.) */ aim: string | null = null;
  /** Counts the times the player has asked to be shown something, and what it was: help that is about something else makes way. */ sought = 0; what: V3 | 'moon' | null = null;
  /** s since a mouse was last moved: nothing sets out while somebody is taking aim. The shell keeps it. */ pointed = 9;
  private t = 0; private look: Look | null = null; private later: Look | null = null; /** a look that waits until the hand is done, and until when it is worth having */ private pend: { L: Look; till: number } | null = null; private asked: Shot | null = null; /** s the opening picture still stands, and has stood */ private held = 0; private openT = 0; private first: V3 = [0, 0, 1]; private openZoom = 0;
  /** the picture that stands */ private stand: Shot | null = null; /** why it may have to give way, and since when */ private owe = new Map<Reason, number>(); private search: { g: Generator<void, Shot>; why: Reason } | null = null; /** how far out she may go in it before it goes with her, and how far round: no further than she was when it was made */ private room: Rect = [...FREE]; private round = ROUND;
  /** it is as the player has turned or zoomed it */ private mine = false; /** s since they last did; since the last new picture; since she was let go */ private turnT = 99; private newT = 99; private loose = 99; /** s since the picture last set out for another place of its own accord */ private moveT = 99; /** how much closer she is wanted, asked for while the picture was still on its way to her */ private more = 1; /** she has just been let go: is she whole in the picture? */ private slack = false; /** s that nothing can be seen of the girl */ private goneT = 0;
  private order: object | null = null; private wasHer = ''; private halt = false; private aboard = false; private lit = -1; private seen = 0; private closed: Shot | null = null; private last: Vista | null = null; /** how high the last words have stood; and how low, where they stand along the top */ private sill = -1; private lid = 1; /** s the moon has been missing from the last picture though she was meant to be in it */ private lost = 0; private lostT = 0;
  private fv: V3 = [0, 0, 0]; private v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 }; private house: V3 | null = null; private bulk: { at: V3; h: number; r: number }[] = [];
  private her_: V3 = [0, 0, 1]; private done = false; /** the tilt it had when they took it over */ private keepTilt = 0; /** the distance the moon was last sent to, and s since */ private near = 0; private nearT = 99;
  /** what is being looked for, a slice at a time: a picture for somebody who has asked, and one for the end */ private job: { g: Generator<void, Shot>; put: (s: Shot) => void } | null = null; private vista: { key: string; g: Generator<void, Vista> } | null = null;
  /** the boat each of them has stepped out of */ private rode = new Map<string, string>(); /** the picture shows something the player has asked for, and she need not be in it */ private apart = false; /** s that nothing has been seen of her */ private strayT = 0; /** s since the player last moved the moon */ private handT = 1e9; /** they have done something in this chapter */ private used = false;
  constructor(private cam: Camera) {}

  reset(w: World) {
    const c = w.def.camera, C = this.cam; this.first = norm(c?.at ?? w.walkers[0].pos); this.yaw = (c?.yaw ?? 0) * DEG; this.tilt = 0; this.zoom = 0.36 + 0.06 * (1 - smooth(360, 640, C.px)); this.openZoom = authored(c?.zoom ?? 0);
    C.focus = this.first; C.up = this.want(C.focus); C.reach = w.moonR + 4.5; this.override = this.look = this.later = this.pend = this.asked = this.stand = this.closed = this.order = this.glance = this.last = this.aim = this.what = this.search = this.job = this.vista = null; this.drop = 0; this.held = 4.5; this.openT = 0; this.mode = 'loading'; this.mine = this.brisk = this.done = this.halt = this.aboard = this.used = false; this.lit = w.litCount; this.calmDown(); this.owe.clear(); this.owe.set('first', 0); this.rode.clear(); this.apart = false; this.room = [...FREE]; this.round = ROUND; this.turnT = this.newT = this.loose = this.pointed = this.moveT = 99; this.more = 1; this.called = 0; this.along = 0; this.led = null; this.goneT = this.strayT = this.aheadT = 0;
    this.near = w.moon.nearTarget; this.nearT = 99; this.scale = w.moon.range[1] - w.moon.range[0] > 0.01 ? 0.84 : 1; this.taken = []; this.words = []; this.sight = null; this.sill = -1; this.lid = 1; this.lost = 0; this.her_ = w.walkers[w.active].pos; this.wasHer = w.walkers[w.active].id; this.handT = 1e9;
    this.house = (w.def.props ?? []).find((p) => p.kind === 'lighthouse')?.at ?? null; const solid = (at: V3, [h, r]: [number, number], s = 1, up = 0) => ({ at, h: w.terrain.height(at) + h * s + up, r: r * s });
    this.bulk = [...(w.def.props ?? []).filter((p) => BULK[p.kind]).map((p) => solid(p.at, BULK[p.kind], p.s, p.up)), ...w.lamps.filter((l) => STOUT[l.kind]).map((l) => solid(l.at, STOUT[l.kind]))];
    // The world as the end has left it opens on the last picture of the end.
    const parted = w.recede > 0.2, s = parted ? this.parted(w) : this.opening(w); if (parted) { this.stand = s; this.owe.clear(); } C.tilt = s.tilt; C.zoom = s.zoom; C.seat = s.seat; C.rise = s.rise; C.focus = s.focus; C.up = s.up;
  }

  // ------------------------------------------------------------ what others ask of it
  /** The picture is the player's own just now: nothing else holds it. */
  get own() { return this.mine && !this.look && !this.asked && !this.closed && !this.override; }
  /** What the picture is about just now, in a word (for tools/still.mjs). */
  get why() { return this.override ? 'override' : this.closed || (this.done && !this.look) ? 'closing' : this.asked ? 'help' : this.loose === 0 ? 'hand' : this.look ? (this.look.keep ? 'asked to show' : 'story look') : this.held > 0 ? 'opening' : this.mine ? 'own' : this.newT < 4 ? 'new picture: ' + this.cause : 'goes along with her'; }
  /** The moon is in the hand, or has only just left it. */
  get grip() { return this.loose < 0.5; }
  /** Where she stops, or floats, or waits for a boat to lift: the moon is wanted. */
  private waits(w: World) { const a = w.walkers[w.active], b = a.vessel && [...w.boats, ...w.whales].find((x) => x.id === a.vessel); return a.state === 'wait' || (!!b && b.v < 0.05); }
  /** Look at something for a while. */
  lookAt(at: V3, zoom = 0.55, secs = 3, /** from how low, degrees (0 straight down) */ tilt?: number, /** who or what it is, if it can go somewhere: then the picture goes along */ id?: string) {
    if (this.asked || (this.look?.keep && !this.done)) return; /* the player has a question; the story can wait */ const L: Look = { focus: norm(at), zoom: authored(zoom), until: this.t + secs, secs, tall: 0.6, tilt: tilt === undefined ? undefined : tilt * DEG, id, sky: this.handT < 6 || (!this.used && this.seen < 12) /* (and in the first words of a chapter: she is who we are) */ };
    if (this.done && zoom <= 0.05) this.later = L; /* the wide world is for when everything has been said: until then we are beside her */ else if (this.done || this.held > 0) this.look = L; else this.pend = { L, till: this.t + 8 }; if (!this.pend) this.held = 0;
  }
  /** Turn the world until this place can be seen, with her in the picture too if she is near, and stay there. */
  find(w: World, at: V3) {
    const near = angle(at, this.her_) < 60 * DEG, L: Look = { focus: norm(at), zoom: near ? 0 : Math.max(0.2, Math.min(this.zoom, 0.4)), until: this.t + KEEP, tall: 1, keep: true }; this.sought++; this.used = true; this.what = at; this.job = null;
    if (near) L.shot = this.hunt(w, [{ ...this.tall(w, at), k: 9, mid: true }, { ...this.her(w), k: 4 }], this.far(1), (s) => { L.shot = s; }, 9, [0.8 * this.far(1), this.far(1)]); this.look = L; this.asked = this.pend = null; this.held = 0;
  }
  /** Turn the view until the moon is in it, and her with it: from somewhere both can always be seen. */
  findMoon(w: World) { this.sought++; this.what = 'moon'; this.toMoon(w); }
  /** (Where the two are far apart the moon is not brought to the near side, for that would put the girl behind the world: whole beside it will do. A hand can take her there as well.) */
  private toMoon(w: World) {
    const L: Look = { focus: w.moon.dir, zoom: 0, until: this.t + KEEP, tall: 0, keep: true }; L.shot = this.hunt(w, [{ ...moonAt(w), k: 9, hand: angle(w.moon.dir, this.her_) < 105 * DEG }, { ...this.her(w), k: 8 }], this.far(1.25), (s) => { L.shot = s; });
    this.look = L; this.asked = this.pend = null; this.held = 0;
  }
  /** Back to her: the picture for ordinary play, whatever else was being looked at. */
  findHer(w: World) { this.sought++; this.what = null; this.touched(); this.asked = this.job = null; this.mine = false; this.owe.clear(); this.owe.set('first', this.t); this.brisk = true; this.stand = this.now(); this.search = { g: this.another(w, 'first'), why: 'first' }; this.called = 99; this.more = 1; }
  /** (asked for: at the ordinary pace, and not as slowly as at the start) */ private brisk = false;
  /** Nothing can be seen of the one the player is with, and will not be until they do something about it: which way she is, from the middle of the picture (x right, y down, unit length), whether the world hides her, and if so
   *  the nearest place on its rim, CSS px. Null while she is in the picture, or on her way back into it. */
  strayed(w: World, /** s that it has been so */ after = 0.5): { x: number; y: number; hidden: boolean; at?: { x: number; y: number }; id: string } | null {
    if (this.strayT < after) return null; const a = w.walkers[w.active]; return this.mark(scale(a.pos, R + a.alt + 0.35), sunkBelow(a, this.cam.eye), a.id);
  }
  private mark(p: V3, hidden: boolean, id: string) {
    const c = this.cam, q = c.see(p), H = c.px, W = H * c.aspect, D = Math.hypot(...c.eye), o = c.see([0, 0, 0]);
    const from = hidden ? o : [0, 0], k = q[2] > 0 ? 1 : -1, x = (q[0] - from[0]) * k * c.aspect, y = (from[1] - q[1]) * k, l = Math.hypot(x, y) || 1, rim = (R * c.proj[5]) / Math.sqrt(Math.max(1, D * D - R * R)), X = ((o[0] + 1) * W) / 2 + (x / l) * rim * (H / 2), Y = ((1 - o[1]) * H) / 2 + (y / l) * rim * (H / 2);
    return { x: x / l, y: y / l, hidden, id, at: hidden && X > 0 && X < W && Y > 0 && Y < H ? { x: X, y: Y } : undefined };
  }
  /** None of the lamps still to be lit can be seen, and nobody is on the way to one: which way the next one is. */
  ahead(w: World): ReturnType<Director['strayed']> {
    const N = this.next(w); if (this.aheadT < 2 || !N) return null; const p = this.tall(w, N.at).p, e = this.cam.eye; return this.mark(p, dot(norm(p), norm(e)) < R / Math.hypot(...e), N.id);
  }
  /** s that this has been so */ private aheadT = 0;
  /** Hold a picture with all of these in it (the help button's answer), until `present(w, null)`. `stay`: the moon has been put where she is in this very picture, so it goes on as one that a drag has left. */
  present(w: World, parts: Part[] | null, stay = false) {
    void stay; if (!parts) { if (this.asked) { this.take(w, this.asked); this.asked = this.job = null; } return; } // (what the help has shown is the picture that stands, and the moon is where she was put in it)
    this.look = this.pend = null; this.held = 0; if (!parts.some((g) => g.moon)) parts = [{ ...put(w), k: 2 }, ...parts]; this.asked = this.hunt(w, parts, this.far(1.3), (s) => { if (this.asked) this.asked = s; });
  }
  /** The chapter is over: come down beside her. (It happens by itself once a chapter is complete; this is for whoever wants it sooner.) */
  close() { this.closed ??= { ...this.now() }; }
  /** The player's own turn, radians: the land goes x to the right and y up. The world stays where it hangs. */
  orbit(x: number, y: number) { this.claim(); this.turned += Math.hypot(x, y); const c = this.cam; this.spin(c.top, -x); this.spin(c.lay(c).right, y); this.fv = [0, 0, 0]; this.yaw = this.facing(this.her_); }
  /** Turn it so that this place on the sphere comes to lie at (X, Y) in the window: what is under a finger stays under it. (Towards the rim, where a little of the window is a long way round, the hand is given less.) */
  grab(p: V3, X: number, Y: number, own = true) {
    this.claim(); const c = this.cam; for (let i = 0; i < 3; i++) { const l = c.lay(c, c.aspect, c.back), q = Camera.on(l, p), k = q[2] / (Math.hypot(...p) * Math.max(0.5, dot(norm(p), l.dir))), x = clamp((X - q[0]) * l.tx * k, -0.6, 0.6), y = clamp((Y - q[1]) * l.ty * k, -0.6, 0.6); if (own) this.turned += Math.hypot(x, y); this.spin(l.top, -x); this.spin(l.right, y); if (Math.hypot(x, y) < 1e-3) break; } if (own) this.fv = [0, 0, 0]; this.yaw = this.facing(this.her_);
  }
  /** The eye goes round the world, and with it the picture that stands: nothing moves in the window but the land. */
  private spin(ax: V3, a: number) { if (Math.abs(a) > 1e-7) for (const s of this.stand ? [this.cam, this.stand] : [this.cam]) { const f = norm(rotate(s.focus, ax, a)); s.up = tangent(rotate(s.up, ax, a), f); s.focus = f; } }
  /** The hand has the moon at the very edge of the window, and stays there (or a key wants her further that way than she can go in this picture; x right, y up, unit length): the world turns under her, by `a` radians, until that would take the girl out of sight. How much of it was done. */
  onward(w: World, x: number, y: number, a: number): number {
    const c = this.cam, l = c.lay(c), ax = norm(cross(l.dir, add(scale(l.right, x), scale(l.top, y)))), at = w.walkers[w.active].pos, k = dot(at, l.dir); if (k > 0.1 && dot(at, rotate(l.dir, ax, 0.02)) < k) a *= smooth(0.24, 0.42, k); { const m = w.moon.target, was = dot(at, m), is = dot(at, rotate(m, ax, 0.02)); if (is < was) a *= smooth(-0.1, 0.05, was); } /* (nor so far round that the sea at her feet comes up again: nothing is to be had there that is not to be had on this side) */
    if (a < 1e-5) return 0; const P = (this.stand ??= this.now()), h = c.field(P.zoom); this.spin(ax, a); if (!this.mine && h > WORLD * 0.8) { const [X, Y] = this.compose(P, [], h, h).shot.seat, k = 1 - Math.exp(-2.4 * a); P.seat = [lerp(P.seat[0], X, k), lerp(P.seat[1], Y, k)]; } /* (it had made room for her on the other side) */ this.yaw = this.facing(this.her_); return a;
  }
  /** The hand has taken her to the edge of a picture that is a close one: a step back, by a part `a` of what it shows, under the hand and not after it. Is there room for that? */
  back(a: number): boolean {
    const c = this.cam, P = (this.stand ??= this.now()), h = c.field(P.zoom), most = this.far(this.tallWindow ? 1.12 : 1.06); if (this.mine || h > most * 0.995) return false; const to = Math.min(most, h * Math.exp(a)), keep = this.compose(P, [], to, to, true).shot.seat, home = this.compose(P, [], to, to).shot.seat, k = clamp(Math.log(to / h) / Math.log(most / h), 0, 1); P.zoom = c.zoomFor(to); P.seat = [lerp(keep[0], home[0], k), lerp(keep[1], home[1], k)]; /* (and by the time all of it is to be seen the globe is in its place) */ return true;
  }
  /** …and their own closeness: 1:1 with a pinch, and the picture stays with whatever they are looking at. A wheel comes in lumps, and those are smoothed. */
  zoomBy(f: number, /** the picture is on its way, and comes closer when it is there */ after = false) {
    const P = this.claim(), c = this.cam; this.zoomed += Math.log(f); this.zoom = P.zoom = clamp(c.zoomFor(c.field(P.zoom) / f), c.zoomFor(this.far(1.28)), 1); if (!after) this.v.zoom = 0; if (!after) c.zoom = lerp(c.zoom, P.zoom, lerp(1, 0.35, smooth(0.06, 0.14, Math.abs(Math.log(f)))));
    P.tilt = lerp(this.keepTilt, Math.max(this.keepTilt, 60 * DEG), smooth(0.62, 1, P.zoom)); // (right down beside her one looks along the ground, and not onto her hat)
    const h = c.field(P.zoom); P.seat = this.compose(P, [], h, h, f > 1 || h < this.far(0.95)).shot.seat; // (the further off, the more of the world is in the picture, and it goes back to its place)
  }
  /** Somebody has been asked for, and the picture is still turning to her. */
  turning(w: World) { return this.called > 0 || w.walkers[w.active].id !== this.wasHer; } /** s of that still to come; more than ninety: she is being looked for */ private called = 0;
  /** Closer to her the player is with, for want of a place that is pointed at: she is what they want to see. If the picture is still turning to her it turns first; if there is nothing to be seen of her it turns now. */
  nearer(w: World, f: number) {
    const a = w.walkers[w.active], h = this.her(w).p, q = this.cam.see(h); if (this.called <= 0 && a.id === this.wasHer && (q[2] < 0.5 || Math.abs(q[0]) > 0.97 || Math.abs(q[1]) > 0.97 || sunkBelow(a, this.cam.eye))) { if (this.mine) { this.zoomBy(f); return; } /* (they have turned away from her themselves) */ this.findHer(w); } if (this.called > 90 || a.id !== this.wasHer) { this.more *= f; return; }
    const on = this.called > 0 && !!this.stand; if (on) { const s = this.stand!; if (!this.mine) { this.mine = true; this.owe.clear(); } this.stand = this.refocus(s, h); this.keepTilt = this.stand.tilt; } else this.toward(h);
    this.zoomBy(f, on); const P = this.stand!, c = this.cam, H = c.field(P.zoom), k = f > 1 ? 1 - 1 / f : 0, to = this.seatFor(P.zoom, P.tilt, P.rise); P.seat = this.compose({ ...P, seat: [lerp(P.seat[0], 0, k), lerp(P.seat[1], to[1], k)] }, [], H, H, true).shot.seat; /* (and little by little into the middle) */ for (let i = 0; i < 4; i++) { const l = c.lay(P), q = Camera.on(l, h); if (!this.roll(P, l, clamp(q[0], -0.5, 0.5) - q[0], clamp(q[1], -0.45, 0.5) - q[1], a.pos, angle(a.pos, l.dir) - ROUND)) break; }
  }
  /** Is it still on its way to where they have zoomed to? */
  get nearing() { const s = this.stand, c = this.cam; return !!s && Math.max(Math.abs(s.zoom - c.zoom), Math.abs(s.tilt - c.tilt), Math.abs(s.seat[0] - c.seat[0]), Math.abs(s.seat[1] - c.seat[1])) > 0.004; }
  /** Something of the player's stops every move the camera was making of its own accord. */
  private touched() { this.look = this.later = null; this.held = 0; this.glance = null; }
  /** Speed is forgotten: what comes next begins from rest. */
  private calmDown() { this.fv = [0, 0, 0]; this.v = { zoom: 0, tilt: 0, x: 0, y: 0, rise: 0 }; }
  /** From here the picture is the player's: it goes on from where it is. */
  private claim(): Shot {
    if (!this.mine || !this.stand || this.look || this.asked || this.search) { this.stand = this.now(); this.calmDown(); this.mine = true; this.keepTilt = this.cam.tilt; this.search = null; this.owe.clear(); this.called = 0; this.more = 1; }
    this.touched(); this.asked = this.pend = this.job = null; this.turnT = 0; this.goneT = 0; this.outer(); return this.stand;
  }
  /** This is the picture now, and she may be in it wherever she is. */
  private take(w: World, s: Shot) { this.apart = false; this.stand = { ...s, seat: [...s.seat] }; this.search = null; this.mine = false; this.yaw = this.turnedAt(s, w.walkers[w.active].pos); this.outer(); }
  private outer() { this.room = [-9, 9, -9, 9]; this.round = Math.PI; this.along = 0; }

  // ------------------------------------------------------------ composing
  private north(f: V3, yaw: number): V3 { return tangent(rotate(tangent([0, 1, 0], f), f, yaw), f); }
  private want(f: V3): V3 { return this.north(f, this.yaw); }
  /** How far a picture is turned from north, carried over to another place. */
  private facing(p: V3) { return this.turnedAt(this.cam, p); }
  private turnedAt(c: { focus: V3; up: V3 }, p: V3) { const a = angle(c.focus, p), u = tangent(a > 1e-5 && a < 3.1 ? rotate(c.up, norm(cross(c.focus, p)), a) : c.up, p), n = tangent([0, 1, 0], p); return Math.atan2(dot(cross(n, u), p), dot(n, u)); }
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
  /** The globe in a picture: its middle, and half its size across and up, −1..1. */
  private globe(l: Lay): [x: number, y: number, rx: number, ry: number] { const o = Camera.on(l, [0, 0, 0]), r = R / Math.sqrt(Math.max(1, o[2] * o[2] - R * R)); return [o[0], o[1], r / l.tx, r / l.ty]; }
  /** …and where its middle belongs. */
  private get home(): [number, number] { return this.tallWindow ? [0, 0.07] : [0, 0]; }
  /** How far from there it may lie, along one side of the window; `r`: half its size there. A globe that is all in the picture hangs in the middle, within a little; one that is larger than the window fills it, but for the sky over the shoulder of the world when we are close. Only for the moon
   *  beside it (she reaches from `lo` to `hi`, seen from its middle) does it move over, by as much as she needs and no more than leaves it four fifths of itself. */
  private berth(r: number, at: number, lo: number, hi: number): [number, number] {
    const free = r < 1 ? Math.min(0.1, Math.max(0.03, 1 - r)) : r - 0.97 + 0.3 * smooth(1.15, 1.9, r), most = Math.max(free, Math.min(1 - 0.6 * r, r - 0.16)); return [Math.min(at - free, Math.max(0.97 - hi, -most)), Math.max(at + free, Math.min(-0.97 - lo, most))];
  }
  /** The world in its place, seen the way `s0` sees it: no nearer than a half-height of `h`, and from there back until all the things are in the picture, but no further than `max`. */
  private compose(s0: Shot, things: Thing[], h: number, max: number, /** it moves over only as far as it must */ stay = false): { shot: Shot; ok: boolean; lay: Lay } {
    const c = this.cam, S = this.safe, at = this.home, s: Shot = { ...s0, seat: [...s0.seat], zoom: c.zoomFor(Math.min(h, max)) }; let l = c.lay(s), ok = false;
    for (let n = 0; n < 14; n++) {
      const G = this.globe(l), lo = [-9, -9], hi = [9, 9], m0 = [0, 0], m1 = [0, 0]; for (const g of things) { const p = Camera.on(l, g.p); if (p[2] <= 0.5) continue; const y = this.girth(l, g, p[2]), e = [(y * l.ty) / l.tx, y], sky = Math.hypot(...g.p) > R + 4; for (const i of [0, 1]) { const d = p[i] - G[i]; const free = sky && !(i && (g as Part).hand /* (what is pointed out does not lie under the words that do it) */); lo[i] = Math.max(lo[i], (free ? -0.97 : S[2 * i]) + e[i] - d); hi[i] = Math.min(hi[i], (free ? 0.97 : S[2 * i + 1]) - e[i] - d); if (sky) { m0[i] = Math.min(m0[i], d - e[i]); m1[i] = Math.max(m1[i], d + e[i]); } } }
      let k = 1, by = 0; ok = true; for (const i of [0, 1]) { const [a, b] = this.berth(G[2 + i], at[i], m0[i], m1[i]), A = Math.max(a, lo[i]), B = Math.min(b, hi[i]); if (A > B + 0.004) { ok = false; k = Math.max(k, 1 + 0.6 * (A - B)); } const to = clamp(A > B ? (A + B) / 2 : clamp(stay ? G[i] : at[i], A, B), a, b); s.seat[i] += to - G[i]; by = Math.max(by, Math.abs(to - G[i])); }
      if (ok && by < 0.012) break; if (!ok) { if (l.h > max * 0.998) { l = c.lay(s); break; } s.zoom = c.zoomFor(Math.min(max, l.h * clamp(k, 1.025, 1.3))); } l = c.lay(s);
    }
    return { shot: s, ok, lay: l };
  }
  /** The same picture, said of another place in it: the one that stays put when it comes closer or tips. */
  private refocus(s: Shot, p: V3): Shot {
    const c = this.cam, l = c.lay(s), n = norm(p), foot = norm(mad(n, l.right, -dot(n, l.right))), a = Math.cos(s.tilt), t = Math.atan2(dot(foot, l.top), dot(foot, l.dir)); if (Math.cos(t) < 0.3) return s; const G = this.globe(l), q: Shot = { focus: foot, up: tangent(add(scale(l.top, Math.cos(t)), scale(l.dir, -Math.sin(t))), foot), tilt: t, zoom: c.zoomFor(l.h + l.ty * (R + s.rise) * (a - Math.cos(t))), seat: [...s.seat], rise: s.rise };
    for (let i = 0; i < 2; i++) { const g = this.globe(c.lay(q)); q.seat = [q.seat[0] + G[0] - g[0], q.seat[1] + G[1] - g[1]]; } return q;
  }
  /** Whoever comes closer comes closer to this. */
  toward(p: V3) { this.claim(); const s = this.refocus(this.stand!, p); if (s === this.stand) return; const q = this.refocus(this.now(), p); this.stand = s; this.keepTilt = s.tilt; Object.assign(this.cam, { focus: q.focus, up: q.up, tilt: q.tilt, zoom: q.zoom, seat: q.seat }); this.calmDown(); }
  /** How much of it lies under something printed: 0 clear, 1 its middle. */
  private covered(l: Lay, g: Thing) { const p = Camera.on(l, g.p), ry = this.girth(l, g, p[2]), rx = (ry * l.ty) / l.tx; let most = 0; for (const [L, Q, B, T] of this.taken) { const x = Math.min(p[0] + rx - L, Q - p[0] + rx) / rx, y = Math.min(p[1] + ry - B, T - p[1] + ry) / ry; if (x > 0.15 && y > 0.15) most = Math.max(most, Math.min(1, x) * Math.min(1, y)); } return most; }
  /** How badly placed a moon is for a hand: 0 well inside the outline of her sphere as seen from this eye, 1 at the outline and beyond, where a finger's breadth is a quarter of the sky. */
  private outOfReach(p: V3, l: Lay) { const M = Math.hypot(...p), D = Math.hypot(...l.eye), rim = Math.acos(Math.min(1, M / D)), b = angle(norm(p), norm(l.eye)); return smooth(rim - 22 * DEG, rim - 9 * DEG, b); }
  /** Have a picture found, and put where it belongs. Until then the present one stands. */
  private hunt(w: World, parts: Part[], max: number, put: (s: Shot) => void, most?: number, hs?: number[]): Shot { this.job = { g: this.seek(w, parts, max, most, hs), put }; return this.now(); }
  /** How much of this thing down there a moon hangs in front of: 0 clear, 1 all of it, with the ring round it. */
  private veiled(l: Lay, g: Thing, m: Thing) { const a = Camera.on(l, g.p), b = Camera.on(l, m.p); if (b[2] > a[2] || b[2] <= 0.5) return 0; const ry = this.girth(l, g, a[2]), big = (0.95 * m.r) / (b[2] * l.ty), d = Math.hypot(((a[0] - b[0]) * l.tx) / l.ty, a[1] - b[1]); return smooth(big + ry, Math.max(0, big - ry * 0.5), d); }
  /** Find the picture in which all the parts can be seen and none is behind the world, or do without the cheapest. The last one is what the picture stands on. For looking round corners: a thousand tries, a slice of them a frame, the smallest turns first.
   *  Of those that will do it takes the one that turns the world least (every turn costs whoever is looking at it their bearings) and leaves the moon nearest to where she lies on the screen, with room beside her to be moved on; and it comes no closer and goes no further than it must. */
  private *seek(w: World, parts: Part[], max: number, /** how far it may turn the picture, all in all */ most = 9, /** half-heights to begin with */ hs?: number[]): Generator<void, Shot> {
    const c = this.cam, A = c.aspect, n0 = c.lay(c), subj = norm(parts[parts.length - 1].p), M = parts.find((g) => g.moon), at = this.home, h0 = hs?.[0] ?? clamp(n0.h, c.field(0.45), c.field(0.1)); hs ??= [h0]; let best: Shot = this.now(), low = 1e9, from: [V3, V3] = [n0.dir, n0.top];
    // What is to stay where it is on the screen: the moon, if she can be seen; and if there is none in this picture, the one it stands on.
    const spot = (g: Part): [number, number] | null => { const q = c.see(g.p), r = g.r / (q[2] * n0.ty); return q[2] < 0.5 || Math.abs(q[0]) - r / A > 1 || Math.abs(q[1]) - r > 1 || (Math.hypot(...g.p) > R + 4 ? sunk(g.p, n0.dir) > 0.6 : dot(norm(g.p), n0.dir) < 0.1) ? null : [clamp(q[0], -0.9, 0.9), clamp(q[1], -0.9, 0.9)]; }, pinned = M ?? parts[parts.length - 1], pin = spot(pinned), short = 2 * Math.min(1, A);
    const home = (w.def.camera?.yaw ?? 0) * DEG, slant = (dir: V3, up: V3) => { const n = tangent([0, 1, 0], dir), q = Math.atan2(dot(cross(n, up), dir), dot(n, up)) - home; return Math.abs(Math.atan2(Math.sin(q), Math.cos(q))); }, lean = (dir: V3, up: V3) => { const q = slant(dir, up); return 0.16 * q + 1.6 * Math.max(0, q - 65 * DEG); }, lean0 = lean(n0.dir, n0.top) * 0.5, turn = this.calm ? 1.7 : 1;
    const price = (dir: V3, up: V3) => { const t = Math.acos(clamp((dot(dir, n0.dir) + dot(up, n0.top) + dot(cross(up, dir), n0.right) - 1) / 2, -1, 1)); return t > most ? 1e9 : 0.95 * turn * t + (t > 0.01 ? Math.max(0, lean(dir, up) - lean0) : 0); };
    const look = (dir: V3, up0: V3, sum: number, h1: number) => {
      let base = sum; const seen: Part[] = []; for (const g of parts) { const r = Math.hypot(...g.p), k = dot(g.p, dir) / r, gone = g.hand ? smooth(0.62, 0.42, k) : r < R + 4 ? smooth(0.46, 0.32, k) : sunk(g.p, dir) /* (whole beside the world, better than half behind it) */; base += g.k * gone + (g.who ? 1.5 : 0.35) * (1 - k); if (gone < 1) seen.push(g); } if (base >= low) return;
      // The focus must lie in the upright plane through the middle of the picture: take the foot of the last thing (her) on it.
      const right = cross(up0, dir), foot = norm(mad(subj, right, -dot(subj, right))), F = dot(foot, dir) > 0.22 ? foot : dir /* (she is round the other side: then on the middle of what is seen) */, tilt = Math.atan2(dot(F, up0), dot(F, dir)), up = tangent(norm(add(scale(up0, Math.cos(tilt)), scale(dir, -Math.sin(tilt)))), F), s: Shot = { focus: F, up, tilt, zoom: c.zoomFor(h1), seat: [at[0], at[1] + ((R + 0.3) * Math.sin(tilt)) / h1], rise: 0.3 };
      let lost = 0; for (let set = seen; set.length; ) {
        const f = this.compose(s, set, h1, max); if (f.ok) {
          const l = f.lay; let total = base + lost + 1.15 * Math.max(0, Math.log(l.h / h0)) + 0.5 * Math.abs(Math.log(l.h / n0.h)); if (total >= low) break;
          for (const g of set) { if (g.hand) total += g.k * this.outOfReach(g.p, l); total += 0.4 * Math.min(8, g.k) * this.covered(l, g); if (total < low && Math.hypot(...g.p) < R + 4) for (const m of set) if (Math.hypot(...m.p) > R + 4) total += 0.16 * Math.min(8, g.k) * this.veiled(l, g, m); }
          if (pin && set.includes(pinned)) { const q = Camera.on(l, pinned.p); total += (M ? 1.7 : 0.8) * Math.min(1.2, Math.hypot((q[0] - pin[0]) * A, q[1] - pin[1]) / short); }
          if (M) total += this.beside_(l, M, subj, set.includes(M)); for (const g of set) if (g.mid || g === parts[parts.length - 1]) { const q = Camera.on(l, g.p), k = g.mid ? 0.2 : 0.5; total += (g.mid ? 2.2 : 1.1) * (Math.max(0, Math.abs(q[0]) - k) + Math.max(0, Math.abs(q[1]) - k)); }
          { const [x, y, rx, ry] = this.globe(l); total += 0.9 * (Math.max(0, Math.abs(x - at[0]) + Math.min(rx, 1) - 1) + Math.max(0, Math.abs(y - at[1]) + Math.min(ry, 1) - 1)); } /* (even for the moon's sake it is better not cut) */
          if (total >= low) break; for (const g of set) if (total < low) { if (g.who) for (const p of g.who) total += this.clear(w, p, dir) ? 0 : 2.4; else if (Math.hypot(...g.p) < R + 4 && !this.clear(w, g.p, dir)) total += Math.min(1.2, 0.3 * g.k); } if (total < low) { low = total; best = f.shot; from = [dir, up0]; } break;
        }
        const out = set.reduce((a, b) => (b.k < a.k ? b : a)); lost += out.k; set = set.filter((g) => g !== out); if (base + lost > low) break;
      }
    };
    for (const h of [...hs, ...(hs.some((h) => Math.abs(Math.log(h / n0.h)) < 0.1) || n0.h > max ? [] : [n0.h])]) look(n0.dir, n0.top, 0, h); yield;
    const tries: [number, V3, V3][] = [], X = n0.right, Y = n0.top, put_ = (d: V3) => { const a = angle(n0.dir, d), up = tangent(a > 1e-5 && a < 3.1 ? rotate(n0.top, norm(cross(n0.dir, d)), a) : n0.top, d); for (const q of [0, 13, -13, 27, -27, 43, -43, 65, -65, 95, -95, 135, -135, 180]) { const u = rotate(up, d, q * DEG), v = price(d, u); if (v < 1e8) tries.push([v, d, u]); } const u = this.north(d, 0), v = price(d, u); if (v < 1e8) tries.push([v, d, u]); };
    for (const [t, n] of [[0, 1], [9, 6], [19, 8], [31, 10], [45, 12], [61, 14], [79, 14], [99, 14], [121, 11], [146, 7], [175, 2]]) for (let i = 0; i < n; i++) { const a = (i + (t % 2) * 0.5) * ((2 * Math.PI) / n); put_(norm(add(scale(n0.dir, Math.cos(t * DEG)), scale(add(scale(X, Math.cos(a)), scale(Y, Math.sin(a))), Math.sin(t * DEG))))); } yield;
    tries.sort((a, b) => a[0] - b[0]); let n = 0; for (const [v, d, u] of tries) { if (v >= low) break; for (const h of hs) look(d, u, v, h); if (++n % 6 === 0) yield; }
    // Near the best of them there is a better one.
    for (const step of [6, 3]) { const [d, u] = from, x = cross(u, d); if (low < 1e9) for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, t = step * DEG, e = norm(mad(mad(d, x, Math.cos(a) * t), u, Math.sin(a) * t)); for (const r of [0, step, -step]) { const q = rotate(tangent(u, e), e, r * DEG); for (const h of hs) look(e, q, price(e, q), h); } yield; } }
    return best;
  }
  /** What it costs to have the moon lie like this: cut by the edge, or with no room to go on, away from what lies under her. */
  private beside_(l: Lay, m: Thing, at: V3, meant: boolean) {
    const p = Camera.on(l, m.p), ry = m.r / (p[2] * l.ty), rx = (ry * l.ty) / l.tx, A = l.tx / l.ty; if (p[2] < 0.5 || sunk(m.p, l.dir) > 0.6) return 0; if (Math.abs(p[0]) + rx > 1 || Math.abs(p[1]) + ry > 1) return Math.abs(p[0]) - rx < 1 && Math.abs(p[1]) - ry < 1 ? 1.4 : 0; if (!meant) return 0; /* (whole or not at all: half a moon at the edge is neither) */
    const q = Camera.on(l, scale(at, R)), x = (p[0] - q[0]) * A, y = p[1] - q[1], d = Math.hypot(x, y); if (d < ry * 1.5) return 0; const go = 2.4 * ry, X = Math.abs(p[0] + (x / d) * (go / A)) - 1 + rx * 0.4, Y = Math.abs(p[1] + (y / d) * go) - 1 + ry * 0.4; return 0.9 * smooth(0, go, Math.max(0, X * A, Y));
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
      if (this.cam.field(zoom) > WORLD) for (let n = dark.length; n >= 0; n--) { const f = this.compose(s, [...things.filter((g) => g.r < 9), ...dark.slice(0, n), m], this.cam.field(zoom), this.far(1.3)); if (f.ok) return f.shot; }
      const corner = this.taken.filter((q) => q[2] > 0.5 && q[0] < -0.7 && q[1] < 0), rects: Rect[] = [round]; if (corner.length) rects.push([Math.min(-0.2, Math.max(...corner.map((q) => q[1])) + 0.03), round[1], round[2], round[3]], [round[0], round[1], round[2], Math.max(0.5, Math.min(...corner.map((q) => q[2])) - 0.03)]);
      for (let n = dark.length; n >= 0; n--) { let best: { shot: Shot } | null = null, low = 1e9; for (const safe of rects) { const f = this.fit(s, [...things, ...dark.slice(0, n), m], this.far(1.45), { safe, side: 1.2 }), v = Math.log(f.lay.h) + 0.8 * this.covered(f.lay, m); if (f.ok && v < low - 0.02) { low = v; best = f; } } if (best) return best.shot; }
    }
    if (this.cam.field(zoom) > WORLD) for (let n = dark.length; n >= 0; n--) { const f = this.compose(s, [...things.filter((g) => g.r < 9), ...dark.slice(0, n)], this.cam.field(zoom), this.far(1.24)); if (f.ok || !n) return f.shot; }
    for (let n = dark.length; n >= 0; n--) { const f = this.fit(s, [...things, ...dark.slice(0, n)], this.far(1.2), { safe: round }); if (f.ok || !n) return f.shot; }
    return s;
  }

  // ------------------------------------------------------------ ordinary play
  /** Where she is bound for; if nowhere, the lamp that is next. */
  private bound(w: World): V3 | null { const g = w.walkers[w.active].goal; return (w.def.camera?.lead ?? 1) <= 0 ? null : g ? g.then?.at ?? g.at : this.next(w)?.at ?? null; }
  /** The next lamp to be lit: the one the chapter means, or the nearest whose time has come. */
  private next(w: World) { const e = w.walkers[w.active].pos, A = w.lamps.find((l) => l.id === this.aim && !l.lit && !w.saved(l)); if (A) return A; let best: World['lamps'][number] | null = null, d = 9; for (const l of w.lamps) if (!l.lit && !w.saved(l)) { const a = angle(l.at, e); if (a < d) { d = a; best = l; } } return best; }
  private riseOf(a: { alt: number }) { return clamp(a.alt, -0.5, 4) + 0.3; }
  /** The boat she has stepped out of, while she is about: it is her way back. */
  private hull(w: World): Thing | null { const a = w.walkers[w.active], id = a.vessel ? undefined : this.rode.get(a.id), b = id ? w.boats.find((x) => x.id === id && !x.rider) : undefined; return b && a.goal?.target !== b.id && angle(b.at, a.pos) < 55 * DEG ? { p: scale(b.at, R + b.alt + 0.25), r: 0.8 } : null; }
  /** Can this place be seen in it: in the window, and on the side of the world that is turned to us? */
  private sees(l: Lay, p: V3, k = 0.96) { const q = Camera.on(l, p); return q[2] > 0.5 && Math.abs(q[0]) < k && Math.abs(q[1]) < k && dot(norm(p), l.dir) > 0.16; }
  /** How the moon lies in it: whole, cut by the edge, gone from it, or behind the world. */
  private moonIn(l: Lay, m: Thing): 'whole' | 'cut' | 'gone' | 'hid' { if (sunk(m.p, l.dir) > 0.6) return 'hid'; const p = Camera.on(l, m.p), r = (0.9 * m.r) / Math.max(0.1, p[2]), x = Math.abs(p[0]), y = Math.abs(p[1]), rx = r / l.tx, ry = r / l.ty; return p[2] < 0.5 || x - rx > 1 || y - ry > 1 ? 'gone' : x + rx > 1 || y + ry > 1 ? 'cut' : 'whole'; }
  /** Her height, CSS px. */
  private size(l: Lay) { return (TALL / (2 * l.h)) * this.cam.px; }

  /** Is there a reason to give the picture up? What has happened is kept in mind (`owe`) until it has been seen to, or turns out to be in the picture already. */
  private wanted(w: World, P: Shot): Reason | null {
    const c = this.cam, O = this.owe, l = c.lay(P), a = w.walkers[w.active], N = this.bound(w), m = put(w), lies = this.moonIn(l, m), her = this.sees(l, this.her(w).p) && !sunkBelow(a, l.eye), sky = this.moonIn(l, { ...m, r: m.r * GRIP }) === 'whole' || (lies === 'hid' && this.used && this.handT < 6) /* (the hand has only just put her there) */, shade = !!w.sun?.scorch, all = her && !!N && this.sees(l, this.tall(w, N).p) && lies === 'whole';
    if (O.has('first')) { if (this.brisk || !this.used || !all || this.size(l) < 15 || l.h > this.far(1.3)) return 'first'; O.delete('first'); O.delete('sent'); O.delete('other'); this.newT = Math.max(this.newT, 0); } /* (everything is there already) */ if (this.leads(w) && !(this.own && this.turnT < 6) && !this.fronts(w, l) && !(this.led && this.led.g === (a.goal?.then ?? a.goal) && angle(this.led.at, a.pos) < 25 * DEG)) return 'lead'; if (O.has('other')) { if (!her) return 'other'; O.delete('other'); this.slack = true; this.called = 0; if (this.more !== 1) { const k = this.more; this.more = 1; this.nearer(w, k); } /* (at most over by a little, for the moon) */ }
    if (O.has('sent') && !a.goal && this.t - O.get('sent')! > 0.5) O.delete('sent'); /* (she is there already) */ if (O.has('sent')) { if (!her || !(N && this.sees(l, this.tall(w, N).p)) || (shade && lies !== 'whole') || (!this.mine && this.size(l) < 15)) return 'sent'; O.delete('sent'); }
    if (O.has('stop')) { if (!this.waits(w)) O.delete('stop'); /* (she has gone on) */ else if (!her || !sky) return 'stop'; else if (this.t - O.get('stop')! > 1) O.delete('stop'); }
    if (O.has('next') && this.t > O.get('next')!) { if (!a.goal && !this.own) this.glance = this.next(w)?.id ?? null; /* (it glints, whether there is anything to turn for or not) */ if (a.goal || this.own || w.lamps.every((q) => q.lit || w.saved(q) || !this.sees(l, this.tall(w, q.at).p))) return a.goal || this.own ? (O.delete('next'), null) : 'next'; O.delete('next'); }
    return this.goneT > 0.9 && this.newT > 5 && this.turnT > 5 ? 'lost' : null;
  }
  /** Another picture, for this reason: with her in it, what she is bound for, and the moon. */
  private another(w: World, why: Reason) {
    const c = this.cam, a = w.walkers[w.active], near = (this.zoom < 0.5 ? 1 : 1.1) * c.field(clamp(this.zoom, -0.2, 1)), N = this.bound(w), g = a.goal, m = put(w), H: Part = { ...this.her(w), k: 30, who: [0.15, 0.45].map((u) => scale(a.pos, R + a.alt + u)) }, P: Part[] = [], hull = this.hull(w), b = w.walkers.length > 1 ? w.walkers[1 - w.active] : null, light = w.lamps.find((l) => l.kind === 'light')?.at ?? this.house;
    if (b && angle(a.pos, b.pos) < 60 * DEG) P.push({ ...this.her(w, 1 - w.active), k: 1.2 }); if (hull) P.push({ ...hull, k: 1 }); if (light && light !== N && angle(light, a.pos) < 50 * DEG) P.push({ ...this.tall(w, light), k: 0.4 });
    if (why !== 'first' && this.stand) { const l = c.lay(this.stand); for (const q of w.lamps) if (!q.lit && !w.saved(q) && !(N && angle(q.at, N) < 0.01) && this.sees(l, this.tall(w, q.at).p)) P.push({ ...this.tall(w, q.at), k: 1.3 }); } /* (dark lamps that can be seen now) */ if (N) P.push({ ...this.tall(w, N), k: g || why === 'next' ? 8 : 5 }); const tight = (!N || angle(N, a.pos) < 48 * DEG) && angle(w.moon.target, a.pos) < 62 * DEG, hs = [...(a.vessel || tight ? [0.6 * near] : []), 0.8 * near, near]; /* (as close as it goes in: they are small people. The world may well be a little larger than the window, if it is so on both sides) */ if (why === 'lead') P.push(this.leads(w)!); P.push({ ...m, r: m.r * 1.04, k: this.waits(w) || w.sun?.scorch || why === 'stop' ? 14 : this.used && this.handT < 60 ? 6 : 4 }, H); return this.seek(w, P, this.far(this.tallWindow ? 1.18 : 1.24), 9, hs);
  }
  /** He swims to where the moon stands: to bring him to a lamp she has to be drawn on past it. That place, for whoever sits on him and is bound for one. */
  private leads(w: World): Part | null {
    const a = w.walkers[w.active], g = a.goal, h = g && w.whales.find((x) => x.id === (a.vessel ?? (g.then ? g.target : null))) /* (or is on her way to him, to be taken there) */; if (!g || !h || h.stranded || h.shore) return null; const N = g.then?.at ?? g.at, d = angle(h.at, N); if (d < 4 * DEG || d > 2.6) return null;
    const m = put(w); return { p: scale(norm(rotate(N, norm(cross(h.at, N)), 16 * DEG)), Math.hypot(...m.p)), r: m.r, k: 9, hand: true };
  }
  /** Do he, the lamp and that place all lie before us in this picture? */
  private fronts(w: World, l: Lay) { const L = this.leads(w), N = this.bound(w); return !L || !N || (dot(N, l.dir) > 0.4 && this.sees(l, this.tall(w, N).p, 0.9) && this.sees(l, this.her(w).p) && this.outOfReach(L.p, l) < 0.6 && this.sees(l, L.p, 0.92)); }
  /** …and it has been seen to, for this errand, with him there */ private led: { g: unknown; at: V3 } | null = null;
  /** Is it worth the move? Not if it does not show what it was looked for, and all it would do is come a little closer. */
  private worth(w: World, P: Shot, s: Shot, why: Reason) {
    const c = this.cam, l = c.lay(s), l0 = c.lay(P), N = this.bound(w); if (why === 'next') return !!N && this.sees(l, this.tall(w, N).p) && this.sees(l, this.her(w).p); if (why === 'lead') return this.fronts(w, l) || angle(l.dir, l0.dir) > 12 * DEG; if (why !== 'sent' && (why !== 'first' || this.brisk || !this.used)) return true;
    return l.h < 0.66 * l0.h || !this.sees(l0, this.her(w).p) || !(N && this.sees(l0, this.tall(w, N).p)) || (!!w.sun?.scorch && this.moonIn(l0, put(w)) !== 'whole');
  }
  /** The picture for ordinary play: the one that stands, until there is a reason. */
  private play(w: World, dt: number): { shot: Shot; lens: Lens } {
    const c = this.cam, a = w.walkers[w.active], first = this.owe.has('first');
    if (this.mode === 'title') return { shot: { focus: a.pos, up: this.want(a.pos), tilt: 36 * DEG, zoom: 0, seat: this.seatFor(0, 36 * DEG), rise: 0 }, lens: { w: 1, vmax: 0.5 } };
    let P = (this.stand ??= this.now()); this.newT += dt; const rest = this.loose <= REST; if (!first && !rest) this.trail(w, P, dt);
    const why = w.complete && this.mode !== 'free' ? null : this.wanted(w, P);
    // Let go of at the edge of the window, or cut by it while somebody waits for her: a step back, and nothing else changes. (As long as she can be taken hold of there, she may lie as the hand has left her.)
    if (!why && !rest && this.moveT > PAUSE && !this.mine && (this.slack || this.waits(w))) { this.slack = false; const l = c.lay(P), m = put(w); if (['cut', 'gone'].includes(this.moonIn(l, { ...m, r: m.r * GRIP }))) { const f = this.compose(P, [m, this.her(w)], l.h, this.far(1.3)); if (f.ok) { this.take(w, f.shot); P = this.stand; this.newT = 0; this.cause = 'cut'; } } }
    if (!why) this.search = null;
    else if (this.search?.why !== why) this.search = (this.brisk || why === 'other' /* (they have asked to see somebody) */ || (!rest && (this.moveT > PAUSE || !this.sees(c.lay(P), this.her(w).p)))) && (why === 'sent' || !this.mine || this.turnT > 4 /* (they have just turned it so) */) && (this.pointed > SOON || this.owed(why) > 1.4) /* (not while somebody is taking aim; but an arrow that never rests is not waited for) */ ? { why, g: this.another(w, why) } : null;
    if (this.search) { const s = slice(this.search.g, dt * 1.6); if (s) { this.search = null; this.owe.delete(why!); if (first || why === 'lead') for (const k of ['sent', 'other'] as const) this.owe.delete(k); if (why === 'lead') this.led = { g: a.goal?.then ?? a.goal, at: a.pos }; if (this.worth(w, P, s, why!)) { this.take(w, s); this.cause = why!; this.newT = first && !this.brisk ? -1 : 0; if (first || why === 'other') this.called = Math.min(this.called, 1.8); if (this.more !== 1 && this.called > 0) { const k = this.more; this.more = 1; this.nearer(w, k); } } else this.newT = 0; if (first) this.brisk = false; } }
    return { shot: this.stand!, lens: this.newT < 0 ? { w: 1.3, vmax: 0.6 } : this.newT < 4 && (this.cause === 'next' || this.cause === 'lead') ? { w: 1.7, vmax: 0.7 } /* (nobody has asked for it: slowly) */ : this.newT < 3 ? { w: this.calm ? 1.8 : 2.7, vmax: this.calm ? 0.8 : 1.5 } : { w: 2, vmax: 0.7 } };
  }
  private owed(why: Reason) { return this.t - (this.owe.get(why) ?? this.t - this.goneT); }

  /** While the moon is held the picture lies still (past the rim, see `onward`). When she has been sent to another distance it steps back by as much as it takes to see her there. */
  private held_(w: World, dragging: boolean): Shot {
    const G = (this.stand ??= this.now()); if (!dragging) { const l = this.cam.lay(G), m = put(w); if (['cut', 'gone'].includes(this.moonIn(l, m))) { const f = this.compose(G, [m, this.her(w)], l.h, this.far(1.3), true); if (f.ok) this.stand = f.shot; } } this.trail(w, this.stand!, 0, true); return this.stand!;
  }
  /** Move a picture along with her, by just so much that she stays this far inside it, and on this side of the world. It is the globe that turns under her, straight along her way.
   *  Has she a good way to go, and is at the edge, or her goal is not to be seen, the edges draw in little by little (`along`), until she walks well inside it, with where she goes before her. */
  private trail(w: World, P: Shot, dt = 0, held = false) {
    const c = this.cam, a = w.walkers[w.active], h = this.her(w).p, l = c.lay(P), q = Camera.on(l, h), X = q[0], Y = q[1], D = this.room, F = FREE, t = angle(a.pos, l.dir); if (q[2] < 0.5 || Math.abs(X) > 1.02 || Math.abs(Y) > 1.02 || sunkBelow(a, l.eye)) return; // (she has gone out of it, or been left out: that is another matter)
    const w0 = held ? 0.92 : 0; D[0] = Math.min(F[0], -w0, Math.max(D[0], X)); D[1] = Math.max(F[1], w0, Math.min(D[1], X)); D[2] = Math.min(F[2], -w0, Math.max(D[2], Y)); D[3] = Math.max(F[3], w0, Math.min(D[3], Y)); this.round = Math.max(ROUND, Math.min(this.round, t)); let B: Rect = D, round = this.round;
    if (held) this.along = 0; else {
      const g = a.goal, going = !!g && (a.state === 'walk' || w.boats.some((b) => b.id === a.vessel && b.v > 0.1)), far = going ? angle(g.at, a.pos) : 0; this.along = clamp(this.along + (far > (this.along > 0.2 ? 5 : 16) * DEG && this.handT > 3 /* (not while somebody is at work with the moon) */ && !(this.mine && this.turnT < 4) ? dt / 8 : -dt / 2.5), 0, 1);
      if (this.along > 0 && g) { const d = tangent(g.at, a.pos), x = dot(d, l.right), y = dot(d, l.top), n = Math.hypot(x, y) || 1, e = Camera.on(l, this.tall(w, g.at).p), lead = dot(g.at, l.dir) < 0.16 || e[2] < 0.5 ? 1 : Math.max(smooth(0.62, 0.3, dot(g.at, l.dir)) /* (on the rim is hardly seen) */, smooth(0.25, 0.6, Math.max(Math.abs(e[0]), Math.abs(e[1])))), to = [-x / n, x / n, -y / n, y / n] /* (which side she is going to; the one she is leaving can wait) */; B = D.map((v, i) => lerp(v, WAY[i] * (1 - 0.8 * lead * Math.max(0, to[i])), this.along * smooth(-0.75, -0.25, to[i]))) as Rect; round = lerp(round, lerp(ROUND, 34 * DEG, lead), this.along); }
    }
    const by = (B: Rect, r: number) => [clamp(X, B[0], B[1]) - X, clamp(Y, B[2], B[3]) - Y, Math.max(0, t - r)], [x, y, o] = by(D, this.round), [x1, y1, o1] = by(B, round), k = Math.min(1, (0.13 * dt * R) / Math.max(1e-6, Math.hypot((x1 - x) * c.aspect * l.h, (y1 - y) * l.h) + (o1 - o) * R)) /* (that much no faster than she walks) */; this.roll(P, l, lerp(x, x1, k), lerp(y, y1, k), a.pos, lerp(o, o1, k));
  }
  /** Turn the world in a picture, till this place has gone so far across and up it, and `over` radians further from the rim. Was there anything to be done? */
  private roll(P: Shot, l: Lay, x: number, y: number, at: V3, over: number): boolean {
    const c = this.cam; if (Math.abs(x) + Math.abs(y) + Math.max(0, over) < 1e-4) return false;
    let go = add(scale(l.right, (-x * c.aspect * l.h) / R), scale(P.up, (-y * l.h) / R)); if (over > 0) { const d = tangent(at, l.dir); go = add(go, add(scale(l.right, over * dot(d, l.right)), scale(P.up, over * dot(d, l.top)))); } const n = Math.hypot(...go); if (n < 1e-6) return false;
    const ax = norm(cross(P.focus, go)), r = Math.min(n, 0.3); P.focus = norm(rotate(P.focus, ax, r)); P.up = tangent(rotate(P.up, ax, r), P.focus); return true;
  }
  private along = 0; /** the hand had the moon a frame ago */ private held1 = false;

  /** The closing picture that is wanted now: has the eye got there, and how long have its words waited for that, s? */ private scene: { w: World | null; d: unknown; there: boolean; late: number; t: number } = { w: null, d: null, there: false, late: 0, t: -1 };
  /** Low and close, beside the last lamp, with the sky behind her. The part of the window that the end plate is going to take is left to the sea and the sky from the first moment, so that nothing has to move over for it. */
  private closing(w: World, dt: number): { shot: Shot; lens: Lens } {
    const d = w.closing(() => { this.last = this.vista = null; }), c = this.cam, a = w.walkers[w.active], E = this.scene.w === w && this.scene.d === d ? this.scene : (this.scene = { w, d, there: false, late: 0, t: -1 }), going = !!a.goal && !a.vessel, /** a first picture of somebody on her way is a picture of the way, and goes along with her */ way = going && !d?.at && !!d && d !== w.def.closing && d === w.def.closing?.first, own = !d?.at || d.at === a.id, spot = d?.at ? (typeof d.at === 'string' ? w.entityAt(d.at) ?? a.pos : d.at) : null, wide = c.aspect > 1;
    // (somebody has to be known, sitting too: an eighth of the picture's height standing, whatever the window; and only for the moon's sake a little less)
    const near = TALL / (2 * 0.12), far = d?.moon || d?.with ? 1.6 : 1.16, half = Math.min(near, d?.zoom !== undefined ? c.field(authored(d.zoom)) : near);
    const V = this.cover, plate = V.left + V.right + V.top + V.bottom > 0.05, of = `${Math.round(c.px)}x${c.aspect.toFixed(2)}`; if (this.plate.of !== of) this.plate = { of, wide: 0, tall: clamp(397 / c.px, 0.3, 0.62) }; if (plate) this.plate = wide ? { ...this.plate, wide: V.right } : { ...this.plate, tall: Math.max(this.plate.tall, V.bottom) }; /* (a lower one than was made room for moves nothing) */ const none = !!w.def.flora, right = none || !wide ? 0 : this.plate.wide || Math.min(0.44, 0.034 + Math.max(258, 0.407 * c.px) / (c.px * c.aspect)), below = none || wide ? 0 : this.plate.tall, /** (in a tall window the last words stand between her feet and the plate, so she is no taller than leaves them room) */ least = below ? TALL / (0.68 * (1 - below)) : 0;
    // The last words stand along the bottom, as high as the longest of them so far (where they have made way for somebody they are no floor to the picture); on a tall window the plate comes up over them.
    for (const r of this.words) if (r[3] < 0.3) { if (r[2] < -0.6) this.sill = Math.max(this.sill, r[3]); } else if (below && r[2] > 0.3) this.lid = Math.min(this.lid, r[2]); const free: Rect = [-1, 1 - 2 * right, -1 + 2 * below, 1], foot = below ? free[2] + 0.08 : Math.max(-0.5 /* (or the words, finding her feet where they want to stand, go up into her lamp) */, this.sill + 0.05), pad = 0.1, safe: Rect = [free[0] + pad, free[1] - pad * 0.4 /* (the scale of distances has gone by now) */, foot, free[3] - pad], mid = [(free[0] + free[1]) / 2 + (wide ? 0.06 : 0), (free[3] + foot) / 2], span = [(free[1] - free[0]) / 2, (free[3] - foot) / 2], seat: [number, number] = [mid[0], mid[1] - 0.2 * span[1]], m = moonAt(w);
    /** Everybody about her, where they are or where they are going to be when they have done walking; and the lamps they do it by. */
    const cast = (then: boolean, far = 1.6) => { const place = (x: World['walkers'][number]) => { const g = then && x.goal && !x.vessel ? x.goal.then?.at ?? x.goal.at : null; const on = then && way ? onward(a, far, x) : null, at = on?.at ?? g ?? (!then && x.state === 'walk' ? norm(mad(x.pos, x.dir, 0.065)) : x.pos) /* (a little ahead of whoever walks: the picture is always that much behind) */, foot = on ? w.floorAt(cellAt(at)) : g ? w.water.bed[cellAt(g)] : x.alt, up = norm(sub(m.p, scale(at, R + foot))); return { x, at, foot, /** which way they look: whoever is not sitting, or going somewhere, has turned to the moon by then, if she is up */ dir: on?.dir ?? (x.state === 'sit' || x.goal || x.vessel || dot(up, at) < -0.1 ? x.dir : tangent(up, at)) }; }, she = place(a), at = own ? she.at : spot ?? she.at, folk = w.walkers.map(place).filter((q) => (q.x === a && (own || !d?.with)) || angle(q.at, at) < 13 * DEG), posts = w.lamps.filter((l) => l.kind !== 'light'), by = posts.filter((l) => angle(l.at, she.at) * R < 2).sort((p, q) => angle(p.at, she.at) - angle(q.at, she.at))[0], lamps = posts.filter((l) => (l === by && (own || angle(l.at, at) < 13 * DEG)) /* (one: a second would push the people out of the middle) */ || (!own && angle(l.at, at) * R < 1.2)), beasts = w.whales.filter((x) => angle(x.at, she.at) * R < 4.5), home = !then && folk.length > 1 && folk.some((q) => q.x.goal && angle(q.at, q.x.goal.then?.at ?? q.x.goal.at) * R > 2); return { she, at, folk, lamps, beasts, /** (on the way home they are seen from further off, both of them, and with room about them) */ wide: home && !way ? 1.7 : 1, T: [...folk.map((q) => ({ p: scale(q.at, R + q.foot + 0.35), r: 0.42, px: home && !way ? 0.18 * c.px * Math.min(1, c.aspect) : 0 })), ...(d?.with ?? []).map((x) => ({ p: scale(x.at, R + w.terrain.spot(x.at) + (x.h ?? 0.35)), r: x.r ?? 0.35 })), ...lamps.map((l) => ({ p: scale(l.at, R + l.ground + 0.45), r: 0.45 })), ...beasts.map((x) => (angle(x.at, she.at) * R < 1.6 ? { p: scale(norm(mad(x.at, x.dir, 0.06)), R + x.alt + 0.1), r: 0.5 } /* (his head, when he lies beside her: there is too much of him) */ : { p: scale(x.at, R + x.alt), r: 0.8 }))] }; };
    /** The people first: with the moon and the lamps if they will go in with them, else with the lamps, else alone. */
    const shoot = (C: ReturnType<typeof cast>, yaw: number, tilt: number, moon: boolean) => { const s: Shot = { focus: C.at, up: rotate(this.want(C.at), C.at, yaw), tilt, zoom: c.zoomFor(Math.max(half, least)), seat, rise: own ? C.she.foot + (this.riseOf(a) - a.alt) : w.terrain.height(C.at) + 0.4 }, n = C.folk.length + (d?.with?.length ?? 0), more = C.T.length > n, roomy = C.beasts.length ? 1.3 : 0 /* (for him too) */, o = { side: 1.2, safe }; let f = this.fit(s, moon ? [...C.T, m] : C.T, Math.max(near * roomy, moon ? Math.min(near * far, d?.moon ? 99 : half * (way ? 1.05 : 1.5)) : Math.min(near * (d?.with ? far : 1.08), half * 2.5) /* (where faces are asked for, not a long way back for the moon's sake, or the lamp's) */) * C.wide, o); if (!f.ok && moon && more && !C.beasts.length /* (he is what the line is about: rather without the moon) */) f = this.fit(s, [...C.T.slice(0, n), m], Math.min(near * far, d?.moon ? 99 : half * (way ? 1.05 : 1.5)) * C.wide, o); if (!f.ok && !moon && more) f = this.fit(s, C.T.slice(0, n), near * (d?.with ? far : 1.3) * C.wide, o); return f; };
    /** From where can all of them be seen, each by himself, and their faces, and the lamp, and nothing in front of anybody; and the moon with them, if she is up there? The nearest such place to the one that was asked for. */
    const survey = function* (this: Director): Generator<void, Vista> {
      const S = this.sight, was = this.last?.yaw ?? 0, again = !!this.last, place = own || !spot ? null : scale(spot, R + w.terrain.spot(spot) + 0.4), hulls = w.boats.filter((b) => !b.rider && angle(b.at, end.she.at) * R < 2.6), L = end.lamps.reduce<World['lamps'][number] | null>((p, l) => (!p || angle(l.at, end.she.at) < angle(p.at, end.she.at) ? l : p), null), nigh = L && angle(L.at, end.she.at) * R < 1.8, t0 = d?.tilt ?? 64, tilts = [t0, 54, 43, 32, 21].filter((t, i) => !i || t < t0 - 6), fixed = d?.yaw !== undefined; let low = 1e9, best: Vista = { yaw: was, tilt: t0 * DEG, moon: false, at: end.she.at, all: end.folk.map((q) => q.at), sky: w.moon.dir, t: this.t, key };
      const share = (l: Lay, ps: V3[]) => (S ? ps.reduce((n, p) => n + (S.clear(p, norm(sub(l.eye, p))) ? 1 : 0), 0) / ps.length : 1);
      for (const y of fixed ? [0, 10, -10, 20, -20, 30, -30, 41, -41, 52, -52, 64, -64, 90, -90, 120, -120, 150, -150, 180] : [0, 10, -10, 20, -20, 30, -30, 40, -40, 52, -52, 65, -65, 78, -78, 90, -90, 105, -105, 120, -120, 135, -135, 150, -150, 180] /* (steps of 20 miss the one place between two where both are seen; and once it stands, the picture turns only for a good reason) */) { for (const t of tilts) {
        const yaw = (fixed ? d!.yaw! * DEG - this.yaw : was) + y * DEG, base = (fixed ? (0.9 / 57) * Math.min(Math.abs(y), 48 + Math.abs(y) / 4) /* (from the other side altogether, if she has ended in another place than was thought of) */ : (Math.abs(y) / 57) * (again ? 1 : 0.35)) + (t0 - t) * (d?.tilt !== undefined ? 0.06 /* (somebody has looked at it, and chosen) */ : fixed ? 0.03 : 0.018); const U = rotate(this.want(end.at), end.at, yaw), dir = add(scale(end.at, Math.cos(t * DEG)), scale(U, -Math.sin(t * DEG))), sky = behind(m.p, dir) || d?.moon === false ? 0 : d?.moon ? 3.5 : 1.5 /* (what the moon in it is worth; more, where the lines are about her) */; if (base - sky >= low) continue; const plain = shoot(end, yaw, t * DEG, false), l = plain.lay; let cost = base + (plain.ok ? 0 : 1.5), back = 0;
        const see = (f: Lay, q: { at: V3; foot: number }) => { const p = Camera.on(f, scale(q.at, R + q.foot + 0.35)), over = (v: number, a: number, b: number) => Math.max(0, a - v, v - b); return over(p[0], safe[0] + 0.1 / c.aspect, safe[1] - 0.1 / c.aspect) + over(p[1], safe[2] + 0.06, safe[3] - 0.1); };
        for (const q of end.folk) { const k = q.x === a ? 1 : 0.8, e = norm(sub(l.eye, scale(q.at, R))); cost += k * 6 * see(l, q); const f = tangent(e, q.at); if (Math.hypot(...tangent(dir, q.at)) > 0.02) { back += k * (q.x.goal && !way ? 0.5 : 1) * (fixed ? 1.8 : 1.1) * smooth(0.35, -0.55, dot(norm(q.dir), f)); if (L && nigh) { const o = tangent(sub(L.at, q.at), q.at); cost += k * 0.35 * smooth(0.1, -0.8, dot(o, f)); } } } /* (from the side of the light, and of their faces) */
        for (let i = 0; i < end.folk.length; i++) for (let j = 0; j < i; j++) { const [A, B] = [i, j].map((n) => scale(end.folk[n].at, R + end.folk[n].foot + 0.3)), p = Camera.on(l, A), q = Camera.on(l, B), gap = Math.hypot((p[0] - q[0]) * c.aspect, 0.4 * (p[1] - q[1])) * l.h, apart = Math.min(0.5, Math.max(0.2, Math.hypot(...sub(A, B)))); cost += 3 * (1 - smooth(0.45, 0.85, gap / apart)); } /* (two of them are to be two: beside each other, and not one looking over the other's head) */
        if (L && nigh) { const p = Camera.on(l, scale(end.she.at, R + end.she.foot + 0.35)), q = Camera.on(l, scale(L.at, R + L.ground + 0.5)); cost += (q[2] < p[2] ? 1.6 : 0.5) * (1 - smooth(0.25, 0.6, Math.hypot((p[0] - q[0]) * c.aspect, p[1] - q[1]) * l.h)); } /* (nor she behind the lamp) */
        for (const b of hulls) { const p = Camera.on(l, scale(b.at, R + b.alt + 0.25)); for (const [g, k] of [[scale(end.she.at, R + end.she.foot + 0.35), 1], ...(L && nigh ? [[scale(L.at, R + L.ground + 0.5), 0.5]] : [])] as [V3, number][]) { const q = Camera.on(l, g); cost += k * (p[2] < q[2] ? 1.6 : 0.5) * (1 - smooth(0.35, 0.95, Math.hypot((p[0] - q[0]) * c.aspect, p[1] - q[1]) * l.h)); } } /* (nor either of them behind an empty boat) */
        for (const q of end.folk) if (cost - sky < low) { const sh = share(l, figure(q.at, q.foot, 0.52, l.right)); cost += (q.x === a ? 1 : 0.8) * (6 * (1 - sh) + (sh < 0.7 ? 1.5 : 0)); } for (const z of further) if (cost - sky < low) { const f = shoot(z, yaw, t * DEG, false).lay; for (const q of z.folk) cost += 2.5 * (1 - share(f, figure(q.at, q.foot, 0.52, f.right))); } /* (nor may they walk behind a tree while it is being said) */ if (L && nigh && cost - sky < low) cost += 1.2 * (1 - share(l, [0.3, 0.55].map((u) => scale(L.at, R + L.ground + u)))); for (const x of d?.with ?? []) if (cost - sky < low) { const p = scale(x.at, R + w.terrain.spot(x.at) + (x.h ?? 0.35)), r = 0.7 * (x.r ?? 0.35); cost += 3 * (1 - share(l, [p, mad(p, l.right, r), mad(p, l.right, -r)])) + 3 * see(l, { at: x.at, foot: Math.hypot(...p) - R - 0.35 }); for (const z of end.lamps) cost += 1.5 * (1 - smooth(r + 0.1, r + 0.3, Math.hypot(...[l.right, l.top].map((e) => dot(e, sub(p, scale(z.at, R + z.ground + 0.45))))))); } /* (what is spoken of is to be seen, and not taken for a lamp) */ if (cost - sky >= low) continue; let v = cost + back, moon = false;
        if (sky) { // (seen from behind, she is looking at the moon: that is as good as her face)
          const f = shoot(end, yaw, t * DEG, true), p = Camera.on(f.lay, m.p), h = Camera.on(f.lay, end.T[0].p), clash = Math.hypot((p[0] - h[0]) * c.aspect, p[1] - h[1]) < 2.6 / (p[2] * f.lay.ty), o = place ? Camera.on(f.lay, place) : h, off = [h, o].reduce((n, e) => Math.max(n, Math.max(0, Math.abs(e[0] - mid[0]) / span[0] - 0.62) + Math.max(0, Math.abs(e[1] - mid[1]) / span[1] - 0.8)), 0) /* neither she nor the place it is about goes into a corner to make room for the moon */, disc = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].map(([x, z]) => mad(mad(m.p, f.lay.right, x * m.r * 0.5), f.lay.top, z * m.r * 0.5));
          if (f.ok && p[2] > 2 /* (or she is over our heads) */) { const u = cost + back * 0.4 - sky + 1.6 * Math.max(0, Math.log(f.lay.h / Math.max(half, near * 0.9))) + 7 * off + 6 * see(f.lay, end.she) + (clash ? 2 : 0) + (p[1] < h[1] ? 0.5 : 0) + 2.2 * Math.max(setting(m, f.lay.eye), 1 - share(f.lay, disc)) /* (all of her, not her crown over the edge of the world) */; if (u < v) { v = u; moon = true; } }
        }
        if (v < low) { low = v; best = { yaw, tilt: t * DEG, moon, at: end.she.at, all: end.folk.map((q) => q.at), sky: w.moon.dir, t: this.t, key }; } yield;
      } yield; }
      return best;
    };
    const key = String(Math.round(c.aspect * 8)), end = cast(true), further = way ? [0 /* (where they are while it turns that way) */, 2.8, 4].map((z) => cast(true, z)) : [], moved = this.last && angle(this.last.sky, w.moon.dir) > 10 * DEG && angle(w.moon.dir, w.moon.target) < 1 * DEG;
    if (own && w.def.after && w.completeT < 0.52) return { shot: this.now(), lens: { w: 1.4, vmax: 0.5 } }; // (in half a second she knows where she is going, and it is looked for from there)
    if (!this.last || this.last.key !== key || (this.t - this.last.t > 1.5 && (angle(this.last.at, end.she.at) > 2.5 * DEG /* (she walks home when all is done: then at once the picture that will do there, and there with her in it) */ || (!a.goal && !plate && (this.lost > 1.2 || moved)) || (end.folk.every((q) => !q.x.goal) && (end.folk.length !== this.last.all.length || end.folk.some((q, i) => angle(q.at, this.last!.all[i]) * R > 0.12))) /* (on a bench each of them moves up for the other) */))) {
      if (this.vista?.key !== key) this.vista = { key, g: survey.call(this) }; const found = slice(this.vista.g, dt); if (found) { this.last = found; this.last.t = this.t; this.vista = null; this.lost = 0; }
    }
    // Every line waits till what it speaks of can be seen, though not for ever: the clock of the end stands meanwhile, and with it all that was to come after.
    const hush = () => { const Q = w['queued'], soon = w.completeT > 0.55 + dt /* (never back over the half second at which they are sent home) */ ? Q.filter((q) => q.b.say && q.t < w.t + 0.12) : []; if ((!E.there && E.late < 3 && soon.length) || (E.late < 9 && soon.some((q) => q.b.till && !q.b.till(w))) || (way && !plate && E.late < 14 && w.completeT > w.def.closing!.first!.secs - 0.25 && angle(a.pos, a.goal!.then?.at ?? a.goal!.at) * R > 2 /* (and a picture of the way lasts till they are nearly there: the next one would look for them behind the house) */)) { for (const q of Q) q.t += dt; w.completeT -= dt; E.late += dt; } }, fresh = E.t !== this.t; E.t = this.t;
    if (!this.last) { if (fresh) hush(); return { shot: this.now(), lens: { w: 1.4, vmax: 0.5 } }; } // (mostly it is known by the time it is wanted)
    this.closed ??= this.now(); // (the last lamp burns, and off we go: whatever else was being looked at)
    const q = this.last, C = cast(false), f = shoot(C, q.yaw, q.tilt, q.moon); this.lost = q.moon && !f.ok ? this.lost + (this.t - this.lostT) : 0; this.lostT = this.t; const g = f.ok ? f : shoot(C, q.yaw, q.tilt, false); if (below) { const y = C.folk.flatMap((p) => [0, 0.7].map((u) => Camera.on(g.lay, scale(p.at, R + p.foot + u))[1])); g.shot.seat[1] -= clamp(Math.max(...y) - this.lid + 0.03, 0, Math.max(0, Math.min(...y) - free[2] - 0.03)); } /* (nobody stands with their head in the words, if there is any room left under them) */ 
    if (fresh) { const to = c.lay(g.shot), at = c.lay(c); E.there ||= angle(at.dir, to.dir) < 12 * DEG && at.h < to.h * 1.3 && C.T.every((x) => { const p = Camera.on(at, x.p), q = Camera.on(to, x.p); return p[2] > 0.5 && Math.hypot((p[0] - q[0]) * c.aspect, p[1] - q[1]) < 0.34 && Math.max(Math.abs(p[0]), Math.abs(p[1])) < 0.98; }); hush(); } // (it is there when everything lies all but where it is going to lie)
    return { shot: g.shot, lens: !E.there ? { w: 2.1, vmax: 1.4 } : a.state === 'walk' ? { w: way ? 3.2 : 2.4, vmax: 1.3 } /* (all the way home with them: slower, a narrow window loses them, and close by they climb out of it) */ : { w: 1.15, vmax: 0.7 } };
  }

  /** Nothing solid between a point and an eye a long way off in direction `dir`. */
  private clear(w: World, p: V3, dir: V3): boolean {
    const bed = w.water.bed, own = norm(p); for (let s = 0.16; s < 4.2; s += s < 1 ? 0.12 : 0.2) { const q = mad(p, dir, s), r = Math.hypot(...q); if (r > R + 5) break; const n = scale(q, 1 / r); if (bed[cellAt(n)] + R > r + 0.02) return false; for (const b of this.bulk) if (r < R + b.h && angle(n, b.at) * R < b.r && angle(own, b.at) * R > b.r * 0.9) return false; }
    return true;
  }
  update(w: World, dt: number, dragging: boolean) {
    this.t += dt; const c = this.cam, a = w.walkers[w.active]; c.reach = Math.max(R * 1.75, w.moonR) + 4.5; if (dt <= 0) return; this.notice(w, dt, dragging);
    if (this.job) { const J = this.job, found = slice(J.g, dt); if (found) { this.job = null; J.put(found); } }
    let s: Shot, lens: Lens = { w: 1.7, vmax: 0.8 }; const O = this.override, L = this.look, ends = w.complete && (this.mode === 'play' || this.mode === 'complete') && !w.def.flora, over = ends && w.completeT > 0.9; if (ends && !over && !O && this.sight) this.closing(w, dt); // (from here on it is looked for)
    if (O) { const z = O.half !== undefined ? c.zoomFor(O.half) : O.zoom ?? this.zoom, up = O.up ?? this.want(O.focus); s = { focus: O.focus, up, tilt: O.tilt, zoom: z, seat: O.seat ?? [0, 0], rise: O.rise ?? 0.5 }; if (O.things) s = this.fit(s, O.things, c.field(z) * 1.6).shot; lens = { w: O.rate ?? 1, vmax: 0.8 }; }
    else if (this.closed || (over && (!L || (!L.keep && angle(L.focus, a.pos) < 14 * DEG)))) { ({ shot: s, lens } = this.closing(w, dt)); } // (a close look the story asks for at the very end is at her: this is it)
    else if (this.asked) { s = this.asked; const m = moonAt(w), q = Camera.on(c.lay(s), m.p); if (dragging && !behind(m.p, c.lay(s).dir) && Math.max(Math.abs(q[0]), Math.abs(q[1])) > 0.98 /* (on her way to the ring she is not to have the ring move away from her) */) { const f = this.compose(s, [m], c.lay(s).h, this.far(1.3), true); if (f.ok) s = this.asked = f.shot; } lens = { w: 2.6, vmax: 1.7 }; }
    else if ((dragging || this.nearT < 1.2) && !L?.keep) { s = this.held_(w, dragging); lens = { w: dragging ? 4 : 2.2, vmax: 0.9 }; }
    else if (L) { s = L.shot ??= this.framed(w, L); if (L.id && !L.keep && !this.job) { const q = w.entityAt(L.id), a = q ? angle(q, L.focus) : 0; if (q && a > 1e-4 && a < 0.4) { const ax = norm(cross(L.focus, q)); s.focus = norm(rotate(s.focus, ax, a)); s.up = tangent(rotate(s.up, ax, a), s.focus); L.focus = norm(q); } } lens = { w: L.keep ? 2.2 : 1.7, vmax: L.keep ? 1.3 : 0.95 }; if (this.t > L.until && (L.keep || this.moveT > PAUSE)) { this.look = null; this.glance = null; if (L.keep) { this.take(w, s); this.apart = true; } else if (this.shows_(w, s)) { this.take(w, s); this.newT = 0; this.cause = 'story'; } else if (!this.mine && !this.done && this.stand && !this.shows_(w, this.stand)) { this.stand = this.now(); this.owe.set('first', this.t); } } } // (nor does it go back, if this one will do to play in; and if the one before will not do any more, then at once to one that does, and not by way of it)
    else if (this.held > 0) { s = this.opening(w); lens = { w: 1, vmax: 0.4 }; }
    else { const p = this.play(w, dt); s = p.shot; lens = p.lens; }
    // Is anything to be seen of her, now or as soon as the camera has got there?
    const gone = [c.lay(c), c.lay(s)].every((l) => { const h = this.her(w).p, p = Camera.on(l, h); return p[2] < 0.5 || Math.abs(p[0]) > 0.97 || Math.abs(p[1]) > 0.97 || sunkBelow(a, l.eye); }); this.strayT = gone && this.used && !(L && !L.keep) /* (while the story is showing something else, nobody has lost her) */ && !O && !this.closed && !over && this.mode === 'play' ? this.strayT + dt : 0; { const was = this.to; if (was && was !== s ? this.other(was, s) : false) this.moveT = 0; else this.moveT += dt; } this.ease(s, lens, dt);
  }
  /** Another picture, and not the same one gone along a little. */
  private other(p: Shot, q: Shot) { const A = frame(p), B = frame(q), c = this.cam; return dot(A[0], B[0]) + dot(A[1], B[1]) + dot(A[2], B[2]) < 2.995 /* (4 degrees) */ || Math.abs(Math.log(c.field(p.zoom) / c.field(q.zoom))) > 0.06 || Math.hypot(p.seat[0] - q.seat[0], p.seat[1] - q.seat[1]) > 0.06; }
  /** Is that in the picture already, and near enough to be looked at? (While the moon is wanted, or has only just been moved, it is enough that it can be seen at all: it will shine.) */
  private shown(w: World, L: Look) {
    const c = this.cam, P = this.stand, T = this.tall(w, L.focus); if (!P) return false; const l = c.lay(P), h = c.field(L.zoom); if (!this.sees(l, T.p, 0.92)) return false;
    return L.zoom < 0.12 ? l.h > h * 0.75 && this.moonIn(l, moonAt(w)) === 'whole' : l.h < h * (this.waits(w) || (this.handT < 6 && L.tilt === undefined /* (else the chapter wants it seen just so) */) ? 9 : L.tilt !== undefined ? 1.6 : this.used ? 3.2 : 1.8) && this.holds(l, [T], 0.08);
  }
  /** Is there all in this picture that is wanted for playing: she, the moon, and where she is bound for? */
  private shows_(w: World, s: Shot) { const l = this.cam.lay(s), N = this.bound(w); return this.sees(l, this.her(w).p) && this.moonIn(l, moonAt(w)) === 'whole' && !!N && this.sees(l, this.tall(w, N).p); }
  /** The picture for a look. In the middle of a chapter the wide world is not set upright for the occasion, unless it lies on its side; and when she waits, and it is a place in the sky that is meant (the sun, or where the moon is wanted), it means that, the moon and her. */
  private framed(w: World, L: Look): Shot {
    const c = this.cam, z = L.zoom, tilt = L.tilt ?? (L.keep && c.field(z) > WORLD ? 14 * DEG /* (asked for: then in the middle of it) */ : this.playTilt(z)), T = this.tall(w, L.focus), waits = this.waits(w); if (this.used && z < 0.2 && L.yaw === undefined && !L.keep) { const e = this.facing(L.focus) - this.yaw; L.yaw = this.yaw + clamp(Math.atan2(Math.sin(e), Math.cos(e)), -50 * DEG, 50 * DEG); }
    const spot = w.sun?.scorch ? w.sun.dir : w.terrain.height(L.focus) < w.sea - 0.3 ? norm(L.focus) : null; /* (a place out at sea, while she waits, is one for the moon) */
    if (!L.keep && z < 0.12 && waits && spot) { const N = this.bound(w); return this.hunt(w, [{ p: scale(spot, w.moonR), r: w.sun?.scorch ? 2 : put(w).r, k: 9, hand: true }, ...(N ? [{ ...this.tall(w, N), k: 3 }] : []), { ...put(w), k: 6 }, { ...this.her(w), k: 9 }], this.far(1.3), (q) => { if (this.look === L) { this.take(w, q); this.look = null; this.newT = 0; this.cause = 'story'; } }); }
    // The wide world, in the middle of a chapter, is a picture to play in: so it is the one for the road that comes next, and nothing has to be put right when she is sent there.
    { const N = this.bound(w); if (!L.keep && this.used && !this.done && z < 0.2 && (L.secs ?? 0) >= 12 && N) return this.hunt(w, [...(angle(N, L.focus) > 0.02 ? [{ ...T, k: 3 }] : []), { ...this.tall(w, N), k: 8 }, { ...put(w), k: waits || w.sun?.scorch ? 14 : 6 }, { ...this.her(w), k: 30 }], this.far(1.28), (q) => { if (this.look === L) { this.take(w, q); this.look = null; this.newT = 0; this.cause = 'story'; } }, 9, [0.8 * c.field(z), c.field(z)]); }
    // …nor does the picture go away and come back, if one can be had with that in it as well as her and the moon: then it is that one from now on.
    if (!L.keep && this.used && !this.done && z >= 0.12 && L.tilt === undefined) { const N = this.bound(w); return this.hunt(w, [...(N && angle(N, L.focus) > 0.02 ? [{ ...this.tall(w, N), k: 4 }] : []) /* (and where it goes on from here: that is the next thing to be wanted) */, { ...put(w), k: 5 }, { ...T, k: 9 }, { ...this.her(w), k: 8 }], this.far(1.2), (q) => { L.shot = q; const l = c.lay(q); if (this.look === L && this.sees(l, this.her(w).p) && this.sees(l, T.p)) { this.take(w, q); this.look = null; this.newT = 0; this.cause = 'story'; } }, 9, [Math.max(c.field(z), 0.7 * c.field(clamp(this.zoom, -0.2, 1)))]); }
    const b: Shot = { focus: L.focus, up: this.north(L.focus, L.yaw ?? this.yaw), tilt, zoom: z, seat: this.seatFor(z, tilt), rise: w.terrain.height(L.focus) + 0.4 }; b.seat[1] = Math.min(b.seat[1], Math.max(0.08, b.seat[1] - 0.16)); if (c.field(z) > WORLD) { const M = moonAt(w), sky = !behind(M.p, c.lay(b).dir), her = this.shows(w, c.lay(b), []) || waits || L.sky ? [this.her(w)] : [], sets = [...(sky && !L.keep ? [[T, ...her, M]] : []), [T, ...her], [T]]; for (const q of sets) { const f = this.compose(b, q, c.field(z), this.far(1.28)); if (f.ok) return f.shot; } return this.compose(b, [], c.field(z), this.far(1.28)).shot; }
    let s = this.fit(b, [T], c.field(z) * 1.5).shot;
    if (waits && z < 0.12 && !behind(moonAt(w).p, c.lay(s).dir)) { const f = this.fit(s, [T, this.her(w), moonAt(w)], this.far(1.3), { side: 0.95 }); if (f.ok) return f.shot; } /* the whole world, and she is waiting: then with the moon */
    if (!L.keep && !this.done && !this.holds(c.lay(s), [this.her(w)], 0.03)) { const a = w.walkers[w.active], first = this.tallWindow && !this.used /* (before anything has been done they have still to see where she stands; and an upright window is narrow) */, f = this.fit(s, [T, this.her(w)], c.lay(s).h * (first ? 1.7 : 1.3), { side: 0.9 }); if (f.ok && (this.shows(w, f.lay, []) || (first && !sunkBelow(a, f.lay.eye) && this.clear(w, scale(a.pos, R + a.alt + 0.45), norm(f.lay.eye))))) s = f.shot; } /* (nor is she cut off by the edge, or just beyond it, if a step back will do) */ return this.sky(w, s, T, L);
  }
  /** A look of the story's shows the moon whole or not at all; and if the player has only just put her there, or has not touched her yet and is still to see what there is to be moved, then whole, wherever a little more sky will do it. */
  private sky(w: World, s: Shot, T: Thing, L: Look): Shot {
    const c = this.cam, m = moonAt(w), l = c.lay(s), lies = this.moonIn(l, m); if (this.done || lies === 'whole' || lies === 'hid' || behind(m.p, l.dir) || (lies === 'gone' && !L.sky)) return s;
    const f = this.fit(s, L.sky ? [T, this.her(w), m] : [T, m], L.sky ? Math.max(l.h * 1.7, c.field(0.2)) : l.h * 1.4, { side: 0.95 }), q = Camera.on(f.lay, T.p); return f.ok && (l.h > WORLD || (Math.abs(q[0]) < 0.5 && Math.abs(q[1]) < 0.62)) /* (a close look at somebody does not put them into the corner for her sake: her sign at the edge says where she is) */ ? f.shot : s;
  }
  /** Keep track of what has just happened below and above. */
  private notice(w: World, dt: number, dragging: boolean) {
    const a = w.walkers[w.active], g = a.goal, c = this.cam, O = this.owe; this.her_ = a.pos; if (dragging || g || this.mine) this.used = true; this.handT = dragging || this.nearT < 0.3 ? 0 : this.handT + dt; this.turnT += dt; if (this.called > 0 && (this.called -= this.called > 90 ? dt / 9 : dt) <= 0) this.more = 1; this.done = w.complete; if (this.later && !this.talking && w.completeT > 2) { this.look = { ...this.later, until: this.t + 60 }; this.later = null; }
    if (this.held > 0) { this.openT += dt; this.held = Math.max(this.talking && this.openT < 7.5 ? 0.6 : 0, this.held - dt); this.seen = 0; if (this.mode === 'free' || this.mode === 'title') this.held = 0; } else this.seen += dt;
    // Sent nearer or farther, she is being moved like any other way, and has to be seen at it: whole, wherever that leaves her.
    this.nearT += dt; if (Math.abs(w.moon.nearTarget - this.near) > 0.002) { this.near = w.moon.nearTarget; if (this.mode === 'play' || this.mode === 'free') { if (this.nearT > 5 && !this.asked && !this.override && behind(moonAt(w).p, c.lay(c).dir)) this.toMoon(w); this.nearT = 0; } }
    // Under the hand every move the camera was making stops where it is. (The help's own picture is the one thing a drag does not break off: it is there to be dragged in.)
    const moving = dragging || this.nearT < 0.3; if (moving) { if (this.loose > 0 && !this.asked && !this.override && (dragging || !this.look?.keep)) { this.take(w, this.now()); this.calmDown(); this.touched(); O.delete('first'); O.delete('next'); this.called = 0; this.more = 1; } this.loose = 0; this.slack = true; } else this.loose += dt; if (this.held1 && !dragging && this.stand && !this.asked && !this.override && !this.look) { this.stand = this.now(); this.calmDown(); } this.held1 = dragging; /* (let go of, it stands where it is) */
    // What may be a reason for another picture. It is asked of the picture that stands whether it is one (`wanted`).
    if (a.id !== this.wasHer) { this.wasHer = a.id; this.order = g; this.aboard = !!a.vessel; this.halt = false; this.called = 99; O.set('other', this.t); O.delete('next'); O.delete('sent'); }
    if (g !== this.order) { if (g && !(this.order as { then?: object } | null)?.then) { const S = this.look?.shot, l = S && c.lay(S), N = this.bound(w); if (l && this.sees(l, this.her(w).p) && (!N || this.sees(l, this.tall(w, N).p))) this.take(w, S); else if (this.look && this.stand) this.take(w, this.now()); /* (it goes on from here, and not back first) */ this.look = this.later = this.pend = null; this.held = 0; this.glance = null; O.set('sent', this.t); O.delete('next'); } this.order = g; }
    const stops = a.state === 'wait' && a.t > 0.3 && !a.vessel; if ((stops && !this.halt) || (!!a.vessel && !this.aboard)) O.set('stop', this.t); this.halt = stops; this.aboard = !!a.vessel; if (a.vessel) this.rode.set(a.id, a.vessel);
    const n = w.litCount; if (this.lit >= 0 && n > this.lit && !w.complete) { // (with a moment for the flame; and if the chapter has something of its own to show for this lamp, that is what is looked at)
      if (!(w.def.beats ?? []).some((b) => b.look && b.on.split('|').some((k) => k === 'lamps:' + n || (k.startsWith('lamp:') && w.lamps.some((l) => l.lit && l.id === k.slice(5) && w.t - l.t < 12))))) O.set('next', this.t + 0.6); } this.lit = n;
    if (this.pend && this.leads(w) && (dragging || this.led?.g === (g?.then ?? g) || !this.fronts(w, c.lay(this.stand ?? c)))) this.pend = null; /* (he is being led already, or there is a picture on its way that has more to say about that road) */
    if (this.pend && !this.asked && !this.look && !dragging && this.loose > 2.5 && this.turnT > 5 && this.moveT > PAUSE) { const { L } = this.pend, wide = L.zoom < 0.2 && (L.secs ?? 0) >= 12; this.pend = null; if (this.shown(w, L)) { if (wide) O.delete('first'); } else { // the wide world is shown until somebody does something: that is a picture to play in, and not one to come back from
        L.until = this.t + (L.secs ?? 3); L.shot = this.framed(w, L); const l = c.lay(L.shot); if (!this.job && ((wide && this.sees(l, this.her(w).p)) || this.shows_(w, L.shot))) { this.take(w, L.shot); this.newT = 0; this.cause = 'story'; O.delete('first'); O.delete('next'); } else this.look = L; } } else if (this.pend && this.t > this.pend.till) this.pend = null;
    // Can she be seen? She may be behind the world, out of the window, or behind a wall.
    if ((this.goneBeat -= dt) <= 0) { this.goneBeat = 0.2; const l = c.lay(c); this.aheadT = w.complete || g || this.mode !== 'play' || this.asked || this.held > 0 || (this.look && !this.look.keep) || w.lamps.some((q) => !q.lit && !w.saved(q) && this.sees(l, this.tall(w, q.at).p, 0.86)) ? 0 : this.aheadT + 0.2; const free = (this.mine || this.apart) && !g && !this.waits(w), away = !this.sees(l, this.her(w).p, 0.99) || sunkBelow(a, l.eye), out = !free && (away || [0.15, 0.45].every((u) => !this.clear(w, scale(a.pos, R + a.alt + u), l.dir))); this.goneT = out && !this.look && !this.asked && this.held <= 0 ? this.goneT + (away ? (a.state === 'walk' ? 0.09 : 0.2) : a.state === 'walk' || a.state === 'light' ? 0.04 /* (she comes out from behind it by herself) */ : 0.12) : 0; }
  }
  private cause = 'first'; private goneBeat = 0; /** how much of a window the end plate takes: from the right, or on a tall one from below. What it was the last time, or on a tall one the most it has been; before the first, what a long title takes */ private plate = { of: '', wide: 0, tall: 0 };
  /** Critically damped springs, so that every move starts and ends softly and can be changed halfway. The world turns from the one picture to the other in one piece, about one axis and by the shortest way, while it comes nearer and finds its place. */
  private ease(s: Shot, k: Lens, dt: number) { this.to = s;
    const c = this.cam, v = this.v, w = k.w, e = Math.exp(-w * dt), sp = (x: number, to: number, n: keyof typeof v, f = 1) => { const W = w * f, E = f === 1 ? e : Math.exp(-W * dt), d = x - to, m = (v[n] + W * d) * dt; v[n] = (v[n] - W * m) * E; return to + (d + m) * E; }, A = frame(c), B = frame(s);
    const a = Math.acos(clamp((dot(A[0], B[0]) + dot(A[1], B[1]) + dot(A[2], B[2]) - 1) / 2, -1, 1)); let to = s.zoom; // how far it has still to turn
    if (to > c.zoom + 1e-3) { const p = scale(s.focus, R + s.rise), far = (q: V3) => (q[2] > 0.5 ? Math.max(Math.abs(q[0]), Math.abs(q[1])) : 2), at = far(c.see(p)), lim = Math.max(0.55, far(Camera.on(c.lay(s), p)) + 0.05); if (at > lim) to = Math.min(to, c.zoomFor((c.field(c.zoom) * at) / lim)); } /* (first it turns there, and then it comes closer: or what it is going to would be out of the picture halfway) */
    c.zoom = sp(c.zoom, to, 'zoom', to < c.zoom - 0.12 ? 1.7 : 1); /* (and going away the other way about) */ c.tilt = clamp(sp(c.tilt, s.tilt, 'tilt'), -78 * DEG, 78 * DEG); c.seat = [sp(c.seat[0], s.seat[0], 'x'), sp(c.seat[1], s.seat[1], 'y')]; c.rise = sp(c.rise, s.rise, 'rise');
    // About what: the spring runs along that, led by a carrot never further off than the top speed allows.
    let ax = add(add(cross(A[0], B[0]), cross(A[1], B[1])), cross(A[2], B[2])); if (a > 3.1) ax = add(A[0], B[0]); const n = Math.hypot(...ax);
    const d = n > 1e-9 ? scale(ax, -Math.min(a, (2 * k.vmax) / w) / n) : ([0, 0, 0] as V3), m = scale(add(this.fv, scale(d, w)), dt), mv = sub(scale(add(d, m), e), d), l = Math.hypot(...mv); this.fv = scale(sub(this.fv, scale(m, w)), e); let [dir, top] = A; if (l > 1e-9) { const u = scale(mv, 1 / l); dir = norm(rotate(dir, u, l)); top = tangent(rotate(top, u, l), dir); }
    const ct = Math.cos(c.tilt), st = Math.sin(c.tilt); c.focus = norm(add(scale(dir, ct), scale(top, st))); c.up = tangent(sub(scale(top, ct), scale(dir, st)), c.focus);
  }
}
/** Which way a picture is taken: toward the eye, up the window, and to the right in it. */
const frame = (s: { focus: V3; up: V3; tilt: number }): [V3, V3, V3] => { const a = Math.cos(s.tilt), b = Math.sin(s.tilt), d = sub(scale(s.focus, a), scale(s.up, b)), t = add(scale(s.focus, b), scale(s.up, a)); return [d, t, cross(t, d)]; };
/** A little more of a search: what it found, or null if it is not done yet. */
const slice = <T>(g: Generator<void, T>, dt: number): T | null => { const end = performance.now() + clamp(dt * 1000 * SLICE, 2, 6); for (;;) { const r = g.next(); if (r.done) return r.value; if (performance.now() > end) return null; } };
/** She is below the horizon of whoever looks from `eye`, hat and all. (From low down one sees somebody who stands up well beyond the place where the ground goes out of sight.) */
const sunkBelow = (a: { pos: V3; alt: number }, eye: V3) => angle(a.pos, norm(eye)) > Math.acos(Math.min(1, R / Math.hypot(...eye))) + Math.acos(R / (R + Math.max(0, a.alt) + 0.35));
/** How far a moon has gone down behind the world for somebody looking from `dir`: 0 whole beside it (or before it), 1 out of sight. */
const sunk = (p: V3, dir: V3) => { const k = dot(p, dir); return k >= 0 ? 0 : smooth(R + 3, R + 1.4, Math.sqrt(Math.max(0, dot(p, p) - k * k))); };
/** …and how much of her disc the world hides from an eye as near as it really is, 0..1: more than from far off. */
const setting = (m: Thing, eye: V3) => { const to = sub(m.p, eye), d = Math.hypot(...to), D = Math.hypot(...eye), al = angle(scale(to, 1 / d), scale(eye, -1 / D)), be = Math.asin(Math.min(1, R / D)), ga = Math.asin(Math.min(1, (m.r * 0.5) / d)); return d * d < D * D - R * R ? 0 : clamp((be + ga - al) / (2 * ga), 0, 1); };
/** The moon as she is drawn (or would be, sent to another distance), with a little air round her. Coming near she grows. */
export const moonAt = (w: World, near?: number): Thing => { const n = near ?? w.moon.near; return { p: scale(w.moon.dir, near === undefined ? w.moonR : (1 + w.recede * 3.8) * R * (n < 0.5 ? lerp(2.15, 1.75, n * 2) : lerp(1.75, 1.46, n * 2 - 1))), r: 2 * (n < 0.5 ? lerp(0.8, 1, n * 2) : lerp(1, 1.22, n * 2 - 1)), moon: true }; };
/** …and where the hand has put her, which she may still be on her way to. */
const put = (w: World): Thing => { const m = moonAt(w, w.moon.nearTarget); return { p: scale(norm(w.moon.target), Math.hypot(...m.p)), r: m.r, moon: true }; };
/** Is this point, out where the moon goes, behind the world for somebody looking from `dir`? */
export const behind = (p: V3, dir: V3) => { const k = dot(p, dir); return k < 0 && Math.sqrt(Math.max(0, dot(p, p) - k * k)) < R + 0.6; };
/** Chapter authors gave closeness by eye when "close" was half as close as it is now: their numbers keep their meaning. */
const authored = (z: number) => z * 0.66;
