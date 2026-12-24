// The player's hands inside the world: holding the moon, picking what lies under a finger, naming it, and going from thing to thing by key.
import { R, cellAt } from '../core/grid.ts';
import { V3, angle, clamp, damp, dot, lerp, mad, norm, rotate, scale, smooth, sub } from '../core/math.ts';
import { Camera } from '../render/camera.ts';
import { LAMP_TOP } from '../render/models/cast-things.ts';
import type { Lamp } from '../sim/world.ts';
import type { HudState } from './api.ts';
import { type Lens, type Trip, beyond, hold, lens, onWorld, place, pulled, roll, sight, spot, tug } from './drag.ts';
import type { Game } from './game.ts';
import { Marks } from './marks.ts';

const NAMES: Record<string, string> = { ebba: 'Ebba', flora: 'Flora' }, NTH = 'First Second Third Fourth Fifth Sixth Seventh Eighth Ninth Tenth Eleventh Twelfth'.split(' ');
/** Something she can be sent to, as an upright of some thickness: from `lo` to `hi` above the sphere's surface, `half` to either side. `last`: gives way to its neighbours. */
interface Thing { id: string; at: V3; lo: number; hi: number; half: number; last: number }
const HALF: Record<string, number> = { post: 0.13, stone: 0.17, shrine: 0.2, light: 0.4 };

export class Hands {
  dragging = false; /** seconds since the moon was last steered by hand */ idle = 0; /** what the keys have chosen; Enter sends her there */ choice: string | null = null;
  /** s since a mouse was last moved */ private atT = 0; /** the hand has the world and not the moon */ private turning = false; /** the drag began on open sky, and she is still coming to the hand */ private afar = false; /** where she was let go for, until she is there */ private sent: V3 | null = null; private trip: Trip = { back: false, in: 0, over: 0 }; private swing = false; private grip: [number, number] = [0, 0]; private finger: [number, number] = [0, 0]; private push = 0; private led = 0; private at: { x: number; y: number } | null = null; private order: string[] = []; private orderT = 0; private seekT = 0; private over: string | null = null; private raftT = 0; private marks = new Marks();
  constructor(private g: Game) {}
  private get vh() { return this.g.canvas.clientHeight || innerHeight; }
  private get vw() { return this.g.canvas.clientWidth || innerWidth; }
  private get lens() { return lens(this.g.cam, this.vw, this.vh); }
  private get touch() { return this.g.input.last === 'touch'; }
  /** The last act: nothing here can be picked, named or pointed at until the title comes round again. */
  get aside() { const F = this.g.finale; return !!F && F.running && F.phase !== 'letgo'; }
  reset() { this.dragging = this.turning = this.afar = this.swing = false; this.sent = null; this.choice = null; this.order = []; this.at = null; this.over = null; this.led = 0; this.slid = [0, 0]; this.stood = this.under_ = null; this.marks.clear(); }
  /** Somebody else is being sent now: what was chosen for the one before, and the order it was gone through in, mean nothing to her. */
  forget() { this.choice = null; this.order = []; this.orderT = 0; this.fresh = 2.5; }
  /** In the hand, or still on her way to where the hand has let go of her: some moons are slow. */
  get moving() { return this.dragging || this.idle < 0.35 || !!this.sent; }
  /** Under the finger itself, and not on a string. */
  get held() { return this.dragging && !this.afar; }
  /** Being steered this instant, by finger, key or stick. */
  get steering() { return this.dragging || Math.hypot(this.g.input.moon.x, this.g.input.moon.y) > 0.1; }
  private canvasXY(x: number, y: number): [number, number] { const b = this.g.canvas.getBoundingClientRect(); return [x - b.left, y - b.top]; }

  // ------------------------------------------------------------ the moon
  /** Her place in the picture, by the size she is really drawn. Covered: nothing of her stands out over the edge of the world but, at most, a hair. */
  private moonSight(L: Lens, n: V3 = this.g.world.moon.dir) { const w = this.g.world, d = this.g.r.disc(w, this.g.cam, n), px = d.r * this.vh * 0.5, r = d.w > 0.5 ? (px * d.w) / L.f : 1.75, s = sight(L, w.moonR, n, r, R); return { ...s, covered: s.far && !d.front && (1 - d.over) * 2 * px < 3, disc: px }; }
  /** What is touched is what moves. The moon, by her disc, or by the sign that stands in for her at the edge: she is under that finger from then on. The world: it turns, and the sea is left in peace. The sky
   *  belongs to her: she goes as the hand goes, on a string that is drawn, and it is wound in a little with every movement, so that in the end she is under it. */
  dragStart(x: number, y: number) {
    const g = this.g, w = g.world; if (g.finale?.locked) return; const mark = !!document.elementFromPoint(x, y)?.closest('.away:not(.her)'); [x, y] = this.canvasXY(x, y); this.over = null; const L = this.lens, s = this.moonSight(L), disc = this.onMoon(s, x, y);
    if ((this.turning = !disc && !mark && (onWorld(L, R, x, y) || !!this.thingAt(x, y)))) return; /* (who stands against the sky stands on the world) */ this.dragging = true; this.sent = null; this.finger = [x, y]; const seen = s.z > 0.5 && !s.covered && s.outside < 0; this.afar = !disc && !mark && seen;
    this.grip = disc || this.afar ? [s.x - x, s.y - y] : [0, 0]; if (disc || this.afar) w.steer(w.moon.dir); this.trip = { back: beyond(L, w.moonR, w.moon.target), in: 0, over: 0 };
    // The picture may still be slid by a turn of the view. From here on the director makes room for her, and he must know where the picture is: what he can use of the slide becomes his, the rest gives way.
    if (this.slid[0] || this.slid[1]) { const c = g.cam, x = c.seat[0] + this.slid[0], y = c.seat[1] + this.slid[1]; c.seat = [clamp(x, -0.8, 0.8), clamp(y, -0.3, 0.72)]; this.slid = [x - c.seat[0], y - c.seat[1]]; } this.under_ = null;
  }
  /** On the title page there is nothing to do with her, and everybody tries it all the same: she can be taken there too, and goes where the hand goes. */
  idly(el: HTMLElement) {
    const g = this.g, on = () => g.mode === 'title' && !!g.world && !document.querySelector('.modal.on') /* (a page lies over it) */, over = (e: PointerEvent) => on() && e.target === el && this.onMoon(this.moonSight(this.lens), ...this.canvasXY(e.clientX, e.clientY)); let id = -1, x = 0, y = 0;
    el.addEventListener('pointerdown', (e) => { if (e.button || !over(e)) return; id = e.pointerId; try { el.setPointerCapture(id); } catch { /* synthetic */ } this.dragStart((x = e.clientX), (y = e.clientY)); });
    addEventListener('pointermove', (e) => { if (e.pointerId === id && this.dragging) { if (!on()) { this.dragEnd(); id = -1; return; } this.drag(e.clientX - x, e.clientY - y, (x = e.clientX), (y = e.clientY)); } else if (e.pointerType === 'mouse') this.idler = over(e); }, { passive: true });
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, (e) => { if ((e as PointerEvent).pointerId === id) { id = -1; if (g.mode === 'title') this.dragEnd(); } });
  }
  private idler = false;
  /** On her disc, with a finger's or an arrow's width to spare. Of the broken ring that shows through the world only the inside counts: round it is the world. */
  private onMoon(s: ReturnType<Hands['moonSight']>, x: number, y: number) { return s.z > 0.5 && Math.hypot(s.x - x, s.y - y) < s.disc + (s.far && onWorld(this.lens, R, x, y) ? 0 : this.touch ? 30 : 16); }
  /** In the hand, she belongs under the finger: wherever it goes, and though the camera moves while it is still. Laid on the ring of the help, or before the sun, she is meant to be where those are. */
  private follow(): V3 {
    const g = this.g, w = g.world, L = this.lens, M = w.moonR, x = this.finger[0] + this.grip[0], y = this.finger[1] + this.grip[1];
    const ring = g.r.ghost && g.r.ghost.a > 0.2 ? g.r.ghost.dir : null; for (const n of [ring, w.sun?.scorch ? w.sun.dir : null]) if (n) { const s = this.moonSight(L, n); if (s.z > 0.5 && (!s.covered || n === ring) && Math.hypot(s.x - x, s.y - y) < 0.9 * s.disc) { this.trip.back = beyond(L, M, n); return spot(L, M, x, y, this.trip.back).n; } }
    return hold(L, M, R, this.trip, w.moon.target, x, y);
  }
  drag(dx: number, dy: number, x: number, y: number) {
    const g = this.g, w = g.world; if (g.finale?.locked) return; if (this.turning) { this.orbit(dx, dy, x, y); return; } if (!this.dragging) return; [x, y] = this.canvasXY(x, y); pulled(this.lens, this.trip, this.finger[0] + this.grip[0], this.finger[1] + this.grip[1], dx, dy); this.finger = [x, y]; this.idle = 0;
    if (this.afar) { const l = Math.hypot(...this.grip), k = Math.max(0, 1 - (0.3 * Math.hypot(dx, dy)) / Math.max(1, l)), m = 24, X = clamp(x + this.grip[0] * k, Math.min(m, x), Math.max(this.vw - m, x)), Y = clamp(y + this.grip[1] * k, Math.min(m, y), Math.max(this.vh - m, y)); this.grip = [X - x, Y - y]; if (Math.hypot(...this.grip) < 1) this.afar = false; } // (never out of the picture: from afar nobody means that)
    w.steer(this.follow());
  }
  dragEnd() { if (this.dragging && angle(this.g.world.moon.dir, this.g.world.moon.target) > 0.03) this.sent = this.g.world.moon.target; this.dragging = this.turning = this.afar = false; }
  /** Keys and sticks, held; and the weight she has under any hand. Once per frame. */
  hold(dt: number) {
    const g = this.g, w = g.world, i = g.input, mx = i.moon.x, my = i.moon.y, m = Math.min(1, Math.hypot(mx, my)), top = w.def.moon.speed ?? 1.5; this.idle += dt; this.orderT -= dt; this.fresh -= dt;
    if (g.inPlay && m > 0.02 && !g.finale?.locked) {
      const L = this.lens; if (!this.push) { const s = this.moonSight(L, w.moon.target); this.trip = { back: s.far && s.z > 0.5 && !s.covered && s.outside < 0, in: 0, over: 0 }; } this.push = Math.min(1, this.push + dt / 0.25);
      const a = Math.min(1.15, top * 1.05) * m * (0.3 + 0.7 * this.push) * dt, was = this.trip.back; if (this.swing) this.swing = angle(w.moon.dir, w.moon.target) > 0.5; // (on her way round to the front: the keys wait for her)
      if (!this.swing) w.steer(was ? tug(L, w.moonR, R, w.moon.target, this.trip, mx, my, a) : roll(L, w.moonR, w.moon.target, mx, my, a)); if (was && !this.trip.back) this.swing = angle(w.moon.dir, w.moon.target) > 0.5; this.idle = 0;
    } else this.push = 0;
    if (this.dragging) w.moon.target = this.follow(); else if (this.sent && (this.push || this.sent !== w.moon.target || angle(w.moon.dir, w.moon.target) < 0.03)) this.sent = null; /* (there, or somebody else has the say) */ w.moon.held = g.inPlay && this.moving; // (she is heavy, but she is in the hand)
    if (i.cam.x || i.cam.y) g.dir.orbit(i.cam.x * 1.5 * dt, i.cam.y * 0.9 * dt); if (i.zoomAxis) this.zoom(Math.exp(i.zoomAxis * dt * 1.6)); if (i.near && w.moon.range[1] - w.moon.range[0] > 0.01) g.near(w.moon.nearTarget + i.near * dt * 0.6);
  }
  /** Turning the view. She is the pin the world turns on, and about a pin the land in front of us hardly moves, or moves against the hand: so the whole picture is slid by the difference, and what was under the finger stays under it.
   *  Close by, a little turn already goes a long way across the window: the hand is given less of it. */
  /** The last lamp burns, and the pictures of the end have begun: those are not the player's. */
  private get ended() { const g = this.g, w = g.world; return g.mode === 'play' && w.complete && !w.def.flora && w.completeT > 0.9; }
  orbit(dx: number, dy: number, x: number, y: number) {
    if (this.ended) return;
    const g = this.g, c = g.cam; [x, y] = this.canvasXY(x, y); const p = this.ground(x, y), at = () => Camera.on(c.lay(c, c.aspect, c.back), p), a = at(), h = c.field(c.zoom), k = clamp(h / (0.55 * c.field(0)), 0.35, 1), f = c.focus;
    // She is the axle: land beyond her and land on this side of her go opposite ways across the window. So it is asked how the place that is held would go, and the world is turned the way that brings it along; level with her no turn does, and there is little of it.
    const r = (Camera.on(c.lay(c, c.aspect, c.back), rotate(p, f, -0.02))[0] - a[0]) / 0.02, r0 = 0.3 / c.aspect, most = 0.009 * k * Math.abs(dx); g.dir.orbit(clamp(((2 * dx) / this.vw) * (r / (r * r + r0 * r0 * 0.25)), -most, most), dy * 0.004 * k);
    // From afar it is a globe that is turned, and sideways that is all. Close by it is a piece of ground, and that goes with the hand both ways, even if she, the pin, goes out of the picture by it.
    if (this.turnT >= 0.3) this.stood = null; /* a new turn goes on from the picture as it lies there */ const q = at(), near = 1 - smooth(6.5, 11, Math.min(h, h * c.aspect)), S = (this.stood ??= [c.seat[0] + this.slid[0], c.seat[1] + this.slid[1]]), was = S[1], by = clamp((-2 * dy) / this.vh - (q[1] - a[1]), -0.3, 0.3), bx = clamp((2 * dx) / this.vw - (q[0] - a[0]), -0.3, 0.3) * near;
    S[0] = bx > 0 ? Math.max(S[0], Math.min(1.7, S[0] + bx)) : Math.min(S[0], Math.max(-1.7, S[0] + bx)); S[1] = by > 0 ? Math.max(was, Math.min(lerp(0.8, 1.7, near), was + by)) : Math.min(was, Math.max(lerp(-0.55, -1.7, near), was + by)); this.turnT = 0; this.under_ = null;
  }
  /** What lies on the sphere under a point of the canvas; beside the world, its nearest edge. */
  private ground(x: number, y: number): V3 { const c = this.g.cam; return scale(c.hit((x / this.vw) * 2 - 1, 1 - (y / this.vh) * 2, R, true) ?? c.focus, R); }
  /** Closer, and what is under the fingers (or the arrow) stays there, for that is what is being looked at. A key has no place: it goes in where the picture stands. Further off it is the whole that is wanted,
   *  and the globe drifts back to its seat. */
  zoom(f: number, x?: number, y?: number) {
    const g = this.g, c = g.cam; if (x !== undefined && y !== undefined && g.inPlay && !this.dragging && f > 1) { [x, y] = this.canvasXY(x, y); this.stood ??= [c.seat[0] + this.slid[0], c.seat[1] + this.slid[1]]; this.under_ = { p: this.ground(x, y), x: (x / this.vw) * 2 - 1, y: 1 - (y / this.vh) * 2, t: 0 }; }
    else if (f < 1) { this.under_ = null; if (this.stood) { const k = f ** 1.6; this.stood = [lerp(c.seat[0], this.stood[0], k), lerp(c.seat[1], this.stood[1], k)]; } }
    g.dir.zoomBy(f); g.finale?.zoomed(f); if (this.under_) this.keep();
  }
  /** Slide the picture so that the place that was taken between the fingers is where it was. */
  private keep() { const c = this.g.cam, u = this.under_!, q = Camera.on(c.lay(c, c.aspect, c.back), u.p); if (q[2] < 0.5) return; this.stood = [clamp(c.seat[0] + u.x - q[0], -1.7, 1.7), clamp(c.seat[1] + u.y - q[1], -1.7, 1.7)]; this.turnT = 0; } // (she may go out of the picture by it: somebody looks closely at another place, and a mark leads back to her)
  private fresh = 0; /** how far the picture is slid just now, half-windows, right and up */ private slid: [number, number] = [0, 0]; private stood: [number, number] | null = null; private turnT = 9; private under_: { p: V3; x: number; y: number; t: number } | null = null;
  /** How far the picture is slid just now, right and up: she stays where the hand has put her until she is sent somewhere, or something else asks for the view. Far out it is the globe that is looked at, and it goes back to the middle. */
  slide(dt: number): [number, number] {
    const g = this.g, D = g.dir, c = g.cam, h = c.field(c.zoom), mine = this.stood !== null && g.inPlay && D.own && !this.aside && !this.ended, S = this.slid; this.turnT += dt; if (!mine) this.stood = this.under_ = null;
    if (this.dragging || D['grip']) { this.slid = [damp(S[0], 0, 5, dt), damp(S[1], 0, 5, dt)]; if (mine) this.stood = [clamp(c.seat[0] + this.slid[0], -0.75, 0.75), clamp(c.seat[1] + this.slid[1], -0.75, 0.8)]; return this.slid; } // the director is making room for the moon, and counts on the picture being where he put it
    if (this.under_ && (this.under_.t += dt) < 0.7) this.keep(); else this.under_ = null; // (a wheel comes in lumps, and the camera takes them slowly)
    const k = this.turnT < 0.3 ? 1 : 1 - smooth(6.5, 11, Math.min(h, h * c.aspect)), to = (i: 0 | 1) => { const t = mine ? (this.stood![i] - c.seat[i]) * k : 0; return this.turnT < 0.1 && mine ? t : damp(S[i], t, mine ? 8 : 2.2, dt); }; return (this.slid = [to(0), to(1)]);
  }

  // ------------------------------------------------------------ pointing
  private things(): Thing[] {
    const w = this.g.world, e = w.walkers[w.active], T: Thing[] = [], at = (id: string, p: V3, lo: number, hi: number, half: number, last: number) => T.push({ id, at: p, lo, hi, half, last });
    for (const l of w.lamps.slice(0, w.def.lamps.length)) at(l.id, l.at, l.ground, l.ground + (LAMP_TOP[l.kind] ?? LAMP_TOP.post), HALF[l.kind] ?? HALF.post, !l.lit ? 0 : e.flame ? 0.35 : 0.1);
    for (const b of w.boats) if (!b.rider) at(b.id, b.at, b.alt, b.alt + 0.3, 0.42, 0.15); for (const h of w.whales) if (!h.rider) at(h.id, h.at, h.alt, h.alt + 0.35, 0.85, 0.15);
    for (const s of w.sluices) { const h = w.terrain.height(s.at); at(s.id, s.at, h, h + 0.6, 0.25, 0.1); } if (w.hearth) { const h = w.terrain.height(w.hearth); at('hearth', w.hearth, h, h + 0.4, 0.2, e.flame ? 0.4 : 0); } if (w.def.finish) { const h = w.terrain.height(w.def.finish.at); at('finish', w.def.finish.at, h, h + 0.3, 0.25, 0.3); }
    for (const q of w.walkers) at('@' + q.id, q.pos, q.alt, q.alt + 0.6, 0.16, 0.2); return T;
  }
  /** Foot and head on the window, px, and whether the head can be seen at all: past the curve of the world a lamp is there as long as its light is. */
  private stand(L: Lens, t: Thing) {
    const h = scale(t.at, R + t.hi), a = place(L, scale(t.at, R + t.lo)), b = place(L, h), px = L.f / Math.max(0.1, b[2]), v = sub(h, L.eye), q = dot(v, v), s = -dot(v, L.eye) / q; const c = mad(L.eye, v, clamp(s, 0, 1));
    return { a, b, px, seen: b[2] > 0.3 && !(s < 1 && Math.hypot(...c) < R - 0.12), v };
  }
  /** A hill between the eye and it: it can still be meant, but what stands in front comes first. */
  private behindHill(t: Thing, v: V3) { const w = this.g.world, d = norm(v), p = scale(t.at, R + t.hi); for (let s = 0.3; s < 3.4; s += 0.3) { const q = mad(p, d, -s), r = Math.hypot(...q); if (w.terrain.height(scale(q, 1 / r)) + R > r) return true; } return false; }
  /** The thing drawn at a point of the canvas: anywhere on it from foot to lantern, a little beside it, and never less than a fingertip's width. */
  private thingAt(x: number, y: number): Thing | null {
    const L = this.lens, slack = this.touch ? 27 : 14; let best: Thing | null = null, low = 1.2;
    for (const t of this.things()) {
      const { a, b, px, seen, v } = this.stand(L, t); if (!seen) continue; const ux = b[0] - a[0], uy = b[1] - a[1], k = clamp(((x - a[0]) * ux + (y - a[1]) * uy) / Math.max(1e-6, ux * ux + uy * uy), 0, 1), d = Math.hypot(a[0] + ux * k - x, a[1] + uy * k - y), wide = t.half * px, out = (d - wide) / slack; if (out > 1) continue;
      const s = Math.max(0, out) * 0.7 + t.last * 0.6 + (0.2 * d) / (wide + slack) + (this.behindHill(t, v) ? 0.25 : 0); if (s < low) { low = s; best = t; }
    }
    return best;
  }
  /** March the view ray against land, decks and sea, so a tap lands where it looks as if it lands. */
  private surface(x: number, y: number): V3 | null {
    const cam = this.g.cam, d = cam.ray((x / this.vw) * 2 - 1, 1 - (y / this.vh) * 2), e = cam.eye, b = dot(e, d), hi = R + 2.6, c = dot(e, e) - hi * hi, q = b * b - c; if (q < 0) return null; let s = Math.max(0, -b - Math.sqrt(q)); const w = this.g.world;
    for (let i = 0; i < 90; i++) { const p: V3 = [e[0] + d[0] * s, e[1] + d[1] * s, e[2] + d[2] * s], r = Math.hypot(...p), n: V3 = [p[0] / r, p[1] / r, p[2] / r], g = Math.max(w.terrain.height(n), w.footing(n), w.water.surfaceAt(n)) + R, gap = r - g; if (gap < 0.02) return n; if (dot(p, d) > 0 && r > hi) return null; s += Math.max(0.03, gap * 0.45); }
    return null;
  }
  private raftAt(p: V3 | null) { const c = p ? cellAt(p) : -1; return c < 0 ? undefined : this.g.world.rafts.find((r) => r.cells.includes(c)); }
  /** What lies under a point of the window: a thing before the ground, a raft before the water it rides on. */
  under(x: number, y: number): { id?: string; at: V3 | null } { [x, y] = this.canvasXY(x, y); const t = this.thingAt(x, y); if (t) return { id: t.id, at: t.at }; const at = this.surface(x, y), r = this.raftAt(at); return r && at && angle(at, r.at) * R < 0.7 ? { id: r.id, at: r.at } : { at }; }
  /** Would the lowest tide there is ever let her stand here? Generous: a wave trough, a boat or a whale might. */
  private everDry(p: V3) {
    const w = this.g.world, c = cellAt(p); if (w.boats.length || w.whales.length || w.def.ice || w.dyn[c] || w.water.open[c] === 0 || w.wetAt(c) <= 0.5) return true; /* a way across may float, flower or freeze */ const n = w.moon.range[1], amp = w.amp * (n < 0.5 ? 0.45 + 1.1 * n : 1 + 1.5 * (n - 0.5)); return w.floorAt(c) > w.sea - 0.95 * amp - 0.6 * (w.sun?.amp ?? 0) - 0.4;
  }
  hover(at: { x: number; y: number } | null) { if (at) this.atT = 0; this.at = at; if (!at) this.over = null; }
  /** Four answers: ground she can go to (a ring on it), a thing (a ring closes round it), a lamp kept for later (the ring shakes its head), nothing (a small ring, and it is gone). */
  tap(x: number, y: number) {
    const g = this.g, w = g.world, fx = g.r.fx; if (this.aside) return; this.choice = null; this.order = [];
    // The help has put a ring round the place she should go to. Whoever taps the ring means that, whatever else lies under the finger.
    { const ring = g.guide.ring; if (ring && !(w.complete && g.mode === 'play')) { const [X, Y] = this.canvasXY(x, y), q = place(this.lens, scale(ring.at, R + w.terrain.height(ring.at) + 0.3)); if (q[2] > 0.3 && Math.hypot(q[0] - X, q[1] - Y) < (this.touch ? 27 : 21)) { if (typeof ring.to === 'string') this.send(ring.to); else w.call(ring.to); return; } } }
    const done = w.complete && g.mode === 'play', u = done ? { id: undefined, at: this.surface(...this.canvasXY(x, y)) } : this.under(x, y), at = u.at;
    if (!done && !u.id && (!at || !this.everDry(at))) { const l = this.darkNear(...this.canvasXY(x, y)); if (l) return this.send(l); } // (nothing else there: then it was the lamp beside it)
    if (!at) { this.marks.miss(...this.canvasXY(x, y)); g.audio.ui('miss'); return; }
    if (u.id) return this.send(u.id); if (done || !this.everDry(at)) { fx.ripple(at, 'miss'); g.audio.ui('miss'); return; }
    const l = this.besideDark(at); if (l) this.send(l.id); else w.call(at);
  }
  /** A dark lamp within a few steps of the place: whoever points there means the lamp, or she would stand beside it with her flame and do nothing. */
  private besideDark(at: V3): Lamp | null { const w = this.g.world; let best: Lamp | null = null, d = 1.1 / R; for (const l of w.lamps) if (!l.lit && !w.saved(l)) { const a = angle(l.at, at); if (a < d) { d = a; best = l; } } return best; }
  /** The dark lamp nearest to a point of the canvas, no more than a thumb's width off. */
  private darkNear(x: number, y: number): string | null { const w = this.g.world, L = this.lens; let best: string | null = null, d = 50; for (const t of this.things()) { const l = w.lamps.find((q) => q.id === t.id); if (!l || l.lit || w.saved(l)) continue; const { a, b, seen } = this.stand(L, t); if (!seen) continue; const e = Math.min(Math.hypot(a[0] - x, a[1] - y), Math.hypot(b[0] - x, b[1] - y), Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y)); if (e < d) { d = e; best = t.id; } } return best; }
  /** Send her to a thing, or say why not. */
  private send(id: string) {
    const g = this.g, w = g.world; if (id[0] === '@') { const q = w.walkers.find((e) => e.id === id.slice(1)); if (q) { g.selectWalker(q.id); g.r.fx.ripple(q.pos, 'hit', q.id); g.audio.ui('hit'); } return; }
    if (w.walkers[w.active].vessel === id) { g.r.fx.ripple(w.entityAt(id)!, 'hit', id); g.audio.ui('hit'); return; } // (what carries her already: no new order, or she would forget which lamp she was to step off at)
    const l = w.lamps.find((q) => q.id === id); if (l && !l.lit && w.saved(l)) g.r.fx.ripple(l.at, 'no', id); w.call(id); if (id === 'finish') this.choice = null; // (kept for the end: she shakes her head, and the world says why. Sent to the meeting place, they need no ring over them)
  }

  // ------------------------------------------------------------ from thing to thing by key
  private targets(): Thing[] { const w = this.g.world, e = w.walkers[w.active], T = this.things().filter((t) => { if (t.id[0] === '@') return false; const l = w.lamps.find((q) => q.id === t.id); return l ? !l.lit || !e.flame : t.id !== 'hearth' || !e.flame; }); for (const r of w.rafts) T.push({ id: r.id, at: r.at, lo: r.alt, hi: r.alt + 0.1, half: 0.45, last: 0 }); return T; }
  private inPicture(L: Lens, t: Thing) { const { b, seen } = this.stand(L, t), m = 34; /* room for its ring */ return seen && b[0] > m && b[0] < L.w - m && b[1] > m && b[1] < L.h - m ? b[0] : null; }
  /** What can be seen first, left to right as it is read; then the rest of the world, nearest to her first. It begins with what is nearest to her, for that is most often what is meant, and goes on from there.
   *  The order holds while somebody is going through it, though the picture turns. (Just after another has been called upon, the picture is still on its way to her: then it goes by nearness alone.) */
  cycle(d: number) {
    const g = this.g, w = g.world; if (this.aside || !g.inPlay || (w.complete && g.mode === 'play')) return; const T = this.targets(), L = this.lens; if (!T.length) return; const has = (id: string | null) => T.some((t) => t.id === id), e = w.walkers[w.active].pos, seen = (t: Thing) => (this.fresh > 0 ? null : this.inPicture(L, t));
    if (this.orderT <= 0 || this.order.length !== T.length || !this.order.every(has)) { const key = (t: Thing) => seen(t) ?? 1e5 + angle(t.at, e) * 1e3; this.order = T.map((t) => [key(t), t.id] as const).sort((a, b) => a[0] - b[0]).map((t) => t[1]); }
    this.orderT = 8; const n = this.order.length, i = this.choice && has(this.choice) ? this.order.indexOf(this.choice) : -1; if (i >= 0) this.choice = this.order[(i + d + n) % n]; else { // (what is kept for the end comes last: she would only shake her head)
      const far = (t: Thing) => angle(t.at, e) + (seen(t) === null ? 9 : 0), kept = (id: string) => +w.lamps.some((l) => l.id === id && !l.lit && w.saved(l)), j = this.order.indexOf(T.reduce((a, b) => (kept(b.id) - kept(a.id) || far(b) - far(a)) < 0 ? b : a).id);
      this.order = [...this.order.slice(j), ...this.order.slice(0, j)].sort((a, b) => kept(a) - kept(b)); this.choice = this.order[0]; } g.audio.ui('move');
    this.seekT = 2.4; this.seek(L, T);
  }
  /** The picture only turns if what was chosen is not in it, or is about to leave it with a move that had already begun. */
  private seek(L: Lens, T: Thing[]) { const t = T.find((q) => q.id === this.choice); if (this.seekT > 0 && t && this.inPicture(L, t) === null) { this.seekT = 0; this.g.dir.find(this.g.world, t.at); } }
  /** Enter: go there. With nothing chosen yet it only chooses, so nobody is ever sent somewhere unseen. */
  callChosen() { const g = this.g; if (this.aside || (g.world.complete && g.mode === 'play')) return; if (!this.choice || !this.targets().some((t) => t.id === this.choice)) { this.choice = null; this.cycle(1); return; } this.send(this.choice); }
  walker(i: number) { const w = this.g.world.walkers; if (w.length > 1 && !this.aside) this.g.selectWalker(w[i < 0 ? (this.g.world.active + 1) % w.length : Math.min(i, w.length - 1)].id); }
  /** The chapter may have a name for it. If not, lamps are counted as they are along the top of the screen, and the rest only when there are several. */
  private label(id: string): string {
    const w = this.g.world, D = w.def, nth = (a: { id: string; name?: string }[] | undefined, word: string) => { const i = a?.findIndex((x) => x.id === id) ?? -1; return i < 0 ? '' : a![i].name ?? (a!.length > 1 ? `${NTH[i] ?? 'Next'} ${word}` : word[0].toUpperCase() + word.slice(1)); };
    const l: Lamp | undefined = w.lamps.find((x) => x.id === id); if (l) { const d = D.lamps.find((x) => x.id === id), s = d?.name ?? (l.kind === 'light' && w.lamps.filter((x) => x.kind === 'light').length === 1 ? 'The lighthouse' : nth(D.lamps, 'lamp')); return s + (l.lit ? ', lit' : w.saved(l) ? ', kept for last' : ''); }
    if (id === 'hearth') return 'Home fire'; if (id === 'finish') return 'Where they meet'; if (id[0] === '@') return NAMES[id.slice(1)] ?? ''; return nth(D.boats, 'boat') || nth(D.whales, 'whale') || nth(D.sluices, 'wheel') || nth(D.rafts, 'raft');
  }

  // ------------------------------------------------------------ what the interface needs to know about all this
  /** No part of her can be seen: which way she is, and, if it is the world that hides her, where on its rim she went down. */
  away(): HudState['moonAway'] {
    const g = this.g, w = g.world; if (g.finale?.locked || this.aside || (w.complete && !g.finale && g.mode !== 'free')) return null; /* nothing left to do with her */ const L = this.lens, s = this.moonSight(L); if (!s.covered && s.outside < 0) return null;
    const p = scale(w.moon.dir, w.moonR), v = sub(p, L.eye); let x = dot(v, L.right), y = -dot(v, L.top); if (s.z > 0.5) { x = s.x - L.w / 2; y = s.y - L.h / 2; } let at: { x: number; y: number } | undefined;
    if (s.covered && s.z > 0.5 && s.x > 0 && s.x < L.w && s.y > 0 && s.y < L.h) {
      // Where she went down: the rim of the world nearest to her, or the edge of the picture if that comes first; and from there it points to where she is, behind it all.
      const D = Math.hypot(...L.eye), e = scale(L.eye, 1 / D), side = mad(w.moon.dir, e, -dot(w.moon.dir, e)); if (Math.hypot(...side) > 0.12) { // (straight behind there is no nearest)
        const a = norm(side), k = R / D, q = place(L, [0, 1, 2].map((i) => R * (e[i] * k + a[i] * Math.sqrt(1 - k * k))) as V3), dx = q[0] - s.x, dy = q[1] - s.y, m = 26, t = Math.max(0, Math.min(1, dx > 0 ? (L.w - m - s.x) / dx : dx < 0 ? (m - s.x) / dx : 1, dy > 0 ? (L.h - m - s.y) / dy : dy < 0 ? (m - s.y) / dy : 1));
        at = { x: s.x + dx * t, y: s.y + dy * t }; if (Math.hypot(dx, dy) * t > 4) { x = -dx; y = -dy; }
      }
    }
    const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l, hidden: s.covered, at };
  }
  /** The same of the one the player is with. */
  strayed(): HudState['herAway'] { const g = this.g, w = g.world; return this.aside || this.dragging || g.guide.showing || (w.complete && g.mode !== 'free') ? null : g.dir.strayed(w) ?? this.slidOff(); }
  /** The director knows his own picture, not how far the hand has slid it: she may be the middle of the one and out of the other. */
  private slidOff(): HudState['herAway'] {
    if (!this.stood || this.turnT < 0.5) return null; const g = this.g, a = g.world.walkers[g.world.active], c = g.cam, q = c.see(scale(a.pos, R + a.alt + 0.35)); if (q[2] < 0.5 || Math.max(Math.abs(q[0]), Math.abs(q[1])) < 0.97) return null;
    const x = q[0] * c.aspect, y = -q[1], l = Math.hypot(x, y); return { x: x / l, y: y / l, hidden: false, id: a.id };
  }
  /** The name of what is pointed at, or chosen, hung on the thing itself; and the marks of the hand. Once per frame. */
  point(dt: number): HudState['hover'] {
    const g = this.g, w = g.world, c = g.canvas.style, keys = g.input.last === 'keys' || g.input.last === 'pad', off = this.aside || g.mode === 'ending', live = g.inPlay && !g.paused && !off; this.atT += dt; let cur = off || (live && keys) || (g.bared && this.atT > 1.5 && !this.dragging) ? 'none' : this.dragging || this.turning ? 'grabbing' : g.mode === 'title' && this.idler ? 'grab' : 'default', name: HudState['hover'] = null; const L = this.lens; this.marks.calm = g.dir.calm;
    if (this.choice && ((w.complete && g.mode !== 'free') || !this.targets().some((t) => t.id === this.choice))) this.choice = null; // (that lamp is lit: Enter must not send her back to it)
    const hang = (t: Thing) => { const { b, px, seen } = this.stand(L, t); return seen ? { x: b[0], y: b[1] - Math.min(10, 0.1 * px), text: this.label(t.id) } : null; };
    { const T = live && keys && this.choice ? this.targets() : null, t = T?.find((q) => q.id === this.choice); if (T && (this.seekT -= dt) > 0) this.seek(L, T); const s = t ? this.stand(L, t) : null; if (t && s?.seen && !g.bared) { name = hang(t); const m = 13; this.marks.choose({ id: t.id, x: (s.a[0] + s.b[0]) / 2, y: (s.a[1] + s.b[1]) / 2, rx: Math.max(17, t.half * s.px + m), ry: Math.max(17, Math.abs(s.a[1] - s.b[1]) / 2 + m) }); } else this.marks.choose(null); }
    if (!live || g.input.last !== 'mouse' || this.dragging || !this.at || !w.walkers.length || (w.complete && g.mode === 'play')) this.over = null;
    else { const [x, y] = this.canvasXY(this.at.x, this.at.y), t = this.thingAt(x, y); if (t) { this.over = t.id; name = hang(t); } else if (w.rafts.length && (this.raftT -= dt) <= 0) { this.raftT = 0.1; this.over = this.raftAt(this.surface(x, y))?.id ?? null; } else if (!w.rafts.length) this.over = null; if (!t && this.over) { const r = w.rafts.find((q) => q.id === this.over); if (r) name = hang({ id: r.id, at: r.at, lo: r.alt, hi: r.alt + 0.1, half: 0.45, last: 0 }); } if (this.over) cur = 'pointer'; else if (!g.finale?.locked && this.onMoon(this.moonSight(L), x, y)) cur = 'grab'; }
    if (c.cursor !== cur) c.cursor = cur; { const d = document.documentElement.style, v = off && !g.paused ? 'none' : ''; if (d.cursor !== v) d.cursor = v; } // the credits too are watched, not pointed at
    // Some moons are slow by nature. As long as she is on her way, the place she is making for is shown: what is seen when the hand lets go is what will come. And when that place is not under the hand,
    // because the hand is past her outline or she is only being called to it from afar, a string says whose hand it is.
    { let a = 0, b = 0, s = null as ReturnType<Hands['moonSight']> | null; if (live && this.moving) { const h = this.moonSight(L), t = (s = this.moonSight(L, w.moon.target)); if (!t.covered && t.z > 0.5) { a = smooth(20, 60, Math.hypot(h.x - t.x, h.y - t.y)) * 0.95; if (this.dragging) { const dx = this.finger[0] - t.x, dy = this.finger[1] - t.y, l = Math.hypot(dx, dy) || 1, k = (t.disc + 5) / l; b = smooth(t.disc + 12, t.disc + 44, l) * 0.9; if (b > 0) this.marks.tie(t.x + dx * k, t.y + dy * k, this.finger[0], this.finger[1], b); if (a > 0) a = Math.max(a, b); /* (a string has something at both ends) */ } } }
      if (!b) this.marks.tie(0, 0, 0, 0, 0); this.led = damp(this.led, a, a > this.led ? 14 : 6, dt); if (s) this.marks.ahead(s.x, s.y, Math.max(8, s.disc), this.led); else this.marks.ahead(0, 0, 0, (this.led = 0)); }
    return name;
  }
  walkers(): HudState['walkers'] { const w = this.g.world; return this.g.finale?.running ? [] : w.walkers.slice(0, w.def.walkers.length) /* (who only comes in at the end is nobody's to send) */.map((x, i) => ({ id: x.id, name: NAMES[x.id] ?? x.id, flame: x.flame, active: i === w.active })); }
}

