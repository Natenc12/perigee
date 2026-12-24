// Help, in two sizes: the short prompts a chapter hangs on its story, and the button that answers one question: who has to go where, and where must the moon
// stand for it? What the answer is, plan.ts works out; here it is put on the stage, and kept there until it has been followed.
//
// An answer is `up` (words, ring, ghost) until it has been followed, judged by what is seen: discs that lie on one another are in the same place, whatever the
// sphere says. Then the sea and she have their time (`wait`), and if more is wanted the next answer is thought out. It ends with words or with the button going out, never in between.
//
// Teaching words come before the deed and go when it is done: when what they ask for has been done, and also when things have moved on and they are no longer true (`moot`). The button is offered to
// somebody who is at a loss, that is, when nobody below is getting anywhere and no hand has stirred for a while; never while somebody walks, rows or rides on her way.
import { R } from '../core/grid.ts';
import { TAU, V3, angle, damp, dot, norm, scale, slerp, smooth } from '../core/math.ts';
import { Camera } from '../render/camera.ts';
import type { GameEvent } from '../sim/types.ts';
import { P2 } from '../sim/water.ts';
import type { Walker, World } from '../sim/world.ts';
import { Part, type Rect, moonAt } from './director.ts';
import { lens, spot } from './drag.ts';
import type { Game } from './game.ts';
import { Answer, Planner, THERE } from './plan.ts';

const LOST = 8;    // s without a hand's turn, and nobody getting anywhere, after which help is offered…
const SUNK = 4;    // …and to somebody who has had her soaked, or run the boat aground, and moved the moon since in vain
const READ = 6.5;  // s a prompt has to itself before the next may take its place
const GOES = 20;   // s of doing nothing after which help that has been followed no longer goes on by itself
const HOLD = 20;   // s an answer stays when nobody does anything about it
const CLOSE = 0.09; // on the scale of distances: near enough to the notch
const ON = 0.6;    // of a radius: two discs that lie so close are one on top of the other…
const LET = 1.7;   // …and let go of so close, one overlapping the other, she was still meant to be there: the rest of the way she goes by herself
const ENOUGH = 7;  // answers to one press of the button. It leads as far as the next lamp, and not to the end of the chapter: then it can be pressed again
interface Help { a: Answer; /** `up`: to be read and followed; `held`: the hand has her in the ring and has not let go; `wait`: done, now the sea and she have to do their part */ state: 'up' | 'held' | 'wait'; t: number; /** s since the player last did anything */ idle: number; /** they have moved the moon since the answer came */ tried: boolean; /** s the hand has kept her in the ring; s nobody has stirred */ on: number; still: number; from: V3; way: V3[]; dir: V3; k: number; /** its lamp was not lit yet (they may all have to come to one that is) */ dark: boolean; /** where the one it is about was bound for */ errand: string; /** the picture for it has been composed */ set: boolean; /** let go of short of the ring, and told so */ short: boolean }
interface Prompt { e: GameEvent & { type: 'hint' }; text: string; until: string; /** s it has been up to be read, and s it has been waiting for its turn */ seen: number; late: number; moon: V3; near: number; lit: number; goals: unknown[]; turned: number; zoomed: number; /** where the hand that shows it goes */ way?: [number, number]; /** …and where in the sky she belongs, if that is known */ to?: { t: number; at: V3 | null } }

export class Guide {
  /** seconds since anything went right */ stuck = 0; /** seconds a newcomer has had with the moon since first moving it */ private tried = 0;
  /** where the notch on the scale of distances goes while help is showing one */ mark: number | null = null;
  private help: Help | null = null; private thinking: Generator<void, Answer | null> | null = null; private thought = 0; /** answers given since the button was pressed, and how many of them in a row were only "wait" */ private steps = 0; private idles = 0;
  private prompt: Prompt | null = null; private plan: Planner | null = null; private of: World | null = null; private beat = 0; private a = 0; private last: unknown = null; private talking = false; private words = ''; private shown: string | null = null; private glanced: string | null = null; private moon0 = 0; private sung = true; private sought = 0; private quiet = 0; /** lamps that burned when the button was pressed */ private lit0 = 0; /** where everybody was when anything last changed, and when that was */ private stood: { at: V3[]; sig: string; t: number } | null = null; /** s that is still to be said that nothing helps here */ private sorry = 0; /** strength of the rings of the tide while the words speak of them */ private rings = 0; private open_ = { t: -9, yes: false }; /** since when he has been where the words want him */ private pooled = -1;
  constructor(private g: Game) {}
  reset() { this.end(); this.prompt = this.queue = null; this.shown = null; this.stuck = this.tried = 0; this.plan = null; this.of = null; this.a = 0; this.quiet = this.sorry = this.rings = 0; this.pooled = -1; this.stood = null; this.open_.t = -9; this.sought = this.g.dir.sought; this.talking = false; const r = this.g.r; r.ghost = null; r.ghostTarget = null; r.fx.pointing = false; r.fx.beckon = null; if (this.moon0) r.moonSize = this.moon0; else this.moon0 = r.moonSize; /* (the finale makes her small) */ }
  /** Something has gone right (k: only a little). */
  progress(k = Infinity) { this.stuck = Math.max(0, this.stuck - k); const h = this.help; if (k === Infinity && h) { if (this.done(h)) this.rest(); else if (h.state === 'up' && h.a.kind === 'moon') this.follow(h); } }
  /** She is saying something just now. */
  get speaking() { return this.talking; }
  /** The answer is on the stage. */
  get showing() { return !!this.thinking || this.sorry > 0 || (!!this.help && this.help.state !== 'wait'); }
  /** Somebody who has never finished a chapter, and wants to be told things. */
  private get green() { return this.g.settings.hints && !Object.keys(this.g.progress.done).length; }
  /** To be had when somebody waits for the sea, or nothing has gone right for a while, once no hand has stirred for some seconds and nobody is getting anywhere by herself: an offer of help while she walks says that something is wrong. A newcomer is first shown how the moon is moved, and then left alone with it for a moment. */
  get canAsk() { const g = this.g; return g.mode === 'play' && !g.finale?.running && !g.world.complete && (this.showing || (!(this.green && g.world.has('moved') && this.tried < 8) && g.world.idle > this.patience && !this.stirs() && (this.stuck > 20 || g.world.walkers.some((w) => (w.state === 'wait' && w.t > (this.green && !g.world.has('moved') ? 16 : 2)) || (!!w.vessel && !!w.goal))))); }
  private get patience() { const w = this.g.world; return w.has('moved') && w.walkers.some((x) => (x.state === 'wait' && w.has('event:swim')) || (!!x.goal && w.boats.some((b) => b.id === x.vessel && !b.afloat))) ? SUNK : LOST; }
  /** The ring that says "send her here" is round this place: a tap in it means just that, whatever else may lie under the finger. */
  get ring(): { to: string | V3; at: V3 } | null { const h = this.help; return h && h.state === 'up' && (h.a.kind === 'send' || h.a.kind === 'go') && h.a.to !== undefined && h.a.who === this.g.world.active ? { to: h.a.to, at: this.where(h.a) } : null; }

  /** What an answer that is still to be followed is about: the place shown for the moon, and the thing with the ring round it. The words keep off both. */
  get about(): { moon: V3 | null; at: V3 | null } | null { const h = this.help; return h && h.state !== 'wait' ? { moon: h.a.moon ?? null, at: this.where(h.a) ?? null } : null; }

  // ------------------------------------------------------------ the answer
  ask() { const g = this.g; if (g.mode !== 'play' || g.finale?.running || g.world.complete) return; this.end(); this.steps = this.idles = this.since = 0; this.lit0 = g.world.litCount; this.stuck = Math.min(this.stuck, 21); this.sung = false; this.think(); }
  private think() { this.thinking = this.planner().answer(); this.thought = 0; }
  private planner() { const w = this.g.world; if (this.of !== w || !this.plan) { this.of = w; this.plan = new Planner(w); } return this.plan; }
  /** `mine`: the player has turned to something else; what glints now glints for them. */
  private end(mine = false) { const g = this.g; if (this.help && !mine) { g.r.fx.beckon = null; g.r.fx.pointing = false; } this.help = null; this.thinking = null; this.mark = null; this.after = null; this.sorry = 0; if (g.world) g.dir.present(g.world, null); this.hush(); }
  /** What the answer was about is done. Whoever had to ask for it will most likely have to ask for the next thing too: so it comes by itself, once nobody stirs or speaks, unless they have meanwhile
   *  begun something of their own, or have been looking on for a good while. One press goes as far as the next lamp; then there is quiet, and the button is there again for whoever wants it. It never comes to anyone who has not asked. `again`: there was nothing to say just then. */
  private rest(again = 0) { const w = this.g.world, left = w.lamps.filter((l) => !l.lit), on = this.since < GOES && !w.complete && w.litCount === this.lit0 && this.steps < ENOUGH && !(left.length === 1 && w.def.lamps.find((l) => l.id === left[0].id)?.last) /* (the one that has been saved for the end: nobody is hurried to that) */; this.end(); if (!on) this.stuck = Math.max(this.stuck, 15); if (on) this.after = { still: 0, again, moon: w.moon.target, near: w.moon.nearTarget, on: w.walkers.map(errand), sought: this.g.dir.sought }; }
  private carry(dt: number) {
    const A = this.after!, g = this.g, w = g.world, m = w.moon; if (w.complete || g.hands.steering || angle(m.target, A.moon) > 0.03 || Math.abs(m.nearTarget - A.near) > 0.02 || g.dir.sought !== A.sought || w.walkers.some((x, i) => { const e = errand(x); return e !== '' && e !== A.on[i]; })) { this.after = null; return; }
    if (this.talking || w.pending || this.stirs()) A.still = 0; else { this.since += dt; if ((A.still += dt) > (A.again ? 3 : 1.6)) { this.idles = A.again; this.think(); } else if (this.since > GOES) this.after = null; }
  }
  private hush() { if (this.words) { this.words = ''; this.show(this.prompt?.text ?? null); } }
  private give(a: Answer | null) {
    const g = this.g, w = g.world; if (!a) { if (this.steps && this.idles < 2) this.rest(this.idles + 1); else if (this.lost()) this.giveUp(); else this.end(); return; } this.after = null; const m = w.moon, dir = a.moon ?? m.dir, b = w.walkers[a.who]; if (a.kind === 'moon' && !b.flame && b.goal?.then && !b.vessel) a = { ...a, id: b.goal.target, at: b.goal.at }; /* (she is on her way for fire: it is that she needs the road for) */
    if (a.kind === 'watch' && this.steps && b.state !== 'wait' && this.idles < 3) { this.rest(this.idles + 1); return; } if (a.kind === 'watch' && (this.steps || this.idles > 2) && (b.state !== 'wait' || ++this.idles > 2)) { this.end(); return; } if (a.kind !== 'watch') this.idles = 0;
    // Round and round: a dozen answers followed, and all this while nobody has got anywhere, nothing burns that did not, no door has moved. Then it is only honest to say so.
    if (this.lost(45) && this.steps > 6) { this.giveUp(); return; }
    if (a.kind !== 'watch' && w.active !== a.who && !g.hands.dragging) g.selectWalker(b.id); // (whoever it is about is the one a tap sends)
    this.steps++; const h: Help = (this.help = { a, state: 'up', t: 0, idle: 0, tried: false, on: 0, still: 0, from: a.moon ? m.dir : dir, way: [...(a.via ?? []), dir], dir: m.dir, k: 0, dark: !!a.id && w.lamps.some((l) => l.id === a.id && !l.lit), errand: errand(b), set: false, short: false }); this.mark = a.near ?? null; if (a.kind !== 'moon') this.a = 0;
    if (a.kind === 'moon' && !a.lead && this.true(h)) { this.follow(h); return; } // she is there already: then it is the sea's turn
    this.words = say(w, a); this.show(this.words); if (!this.sung) { this.sung = true; if (a.kind === 'moon') g.audio.ui('help', m.dir); else g.audio.ui('ghost', a.at); } g.r.fx.beckon = null; g.r.fx.beckon = a.id ?? null; // (the picture is composed when the words are on the page, in `step`: round them, and not under them)
  }
  /** Nobody has got anywhere for so long, whatever was done. */
  private lost(secs = 20) { const w = this.g.world, at = [...w.walkers.map((x) => x.pos), ...w.boats.map((x) => x.at), ...w.whales.map((x) => x.at)], sig = w.lamps.map((l) => +l.lit).join('') + w.sluices.map((x) => +x.open).join('') + w.walkers.map((x) => x.vessel ?? '').join(), S = this.stood; if (!S || S.sig !== sig || S.at.some((p, i) => angle(p, at[i]) * R > 1.5)) this.stood = { at, sig, t: w.t }; return w.t - this.stood!.t > secs; }
  private giveUp() { this.end(); this.sorry = 12; this.words = NO_WAY; this.show(NO_WAY); }
  /** Everything the answer is about, in one picture: the place for the moon where a hand can get at it, the moon, the thing with the ring round it, and her. `moon`: the player is looking for her. */
  private stage(moon = false) {
    const g = this.g, w = g.world, h = this.help; if (!h) return; const a = h.a, b = w.walkers[a.who], at = this.where(a), her: Part = { p: up(b.pos, R + 0.45 + b.alt), r: 0.9, k: 3 }, there: Part = { p: up(at, R + 0.45 + w.terrain.height(at)), r: 1, px: 27, k: a.kind === 'moon' ? 7 : 14 }, two = angle(at, b.pos) * R > 0.6;
    if (a.kind !== 'moon') { g.dir.present(w, two ? [her, there] : [there]); return; }
    const now: Part = { ...moonAt(w, a.moon ? undefined : a.near), k: moon ? 14 : 5, hand: !a.moon || moon }, T: Part[] = [now]; // (she can be taken hold of on the far half of her sphere too, as long as she can be seen; the place she is to come to has to be on the near one)
    if (a.moon) { const M = moonAt(w, a.near ?? w.moon.near); T.push({ p: up(a.moon, Math.hypot(...M.p)), r: M.r, k: 30, hand: true }); } g.dir.present(w, two ? [...T, there, her] : [...T, { ...her, k: 7 }]);
  }
  private done(h: Help) { return h.dark && this.g.world.lamps.some((l) => l.id === h.a.id && l.lit); }
  /** The moon stands where she should, as the sky has it… */
  private true(h: Help) { const a = h.a, m = this.g.world.moon; return (!a.moon || angle(m.dir, a.moon) < THERE * 0.8) && this.far(h); }
  private far(h: Help) { return h.a.near === undefined || Math.abs(this.g.world.moon.nearTarget - h.a.near) < CLOSE; }
  /** …or as it looks: her disc lies on the ring, or the hand has sent her there and she is on her way. That is all a hand can do about it. */
  private seen(h: Help) {
    const g = this.g, w = g.world, a = h.a, c = g.cam, at = [g.r.disc(w, c), g.r.disc(w, c, w.moon.target)], off = (near: number) => { const G = g.r.disc(w, c, a.moon!, near); return Math.min(...at.map((M) => (G.w > 0.5 && M.w > 0.5 ? Math.hypot((G.x - M.x) * c.aspect, G.y - M.y) / Math.max(G.r, M.r) : 9))); };
    return !a.moon || angle(w.moon.dir, a.moon) < THERE * 0.6 || (h.tried && Math.min(off(a.near ?? w.moon.near), off(w.moon.near)) < (h.idle > 0.4 ? LET : ON));
  }
  /** It has been followed. From here she settles into her place by herself, and nothing more is said until it shows whether more is wanted. */
  private follow(h: Help) { const g = this.g, w = g.world; this.since = 0; if (h.a.moon && !h.a.lead) w.steer(h.a.moon); h.state = 'wait'; h.t = h.still = 0; h.errand = errand(w.walkers[h.a.who]); this.mark = null; g.r.fx.pointing = false; g.dir.present(w, null, h.tried && h.a.kind === 'moon'); this.hush(); }
  private step(dt: number) {
    const g = this.g, w = g.world, r = g.r, H = g.hands; if (this.thinking) { const t0 = performance.now(), most = this.thought > 1 ? 12 : this.thought > 0.4 ? 7 : 3; this.thought += dt; let s = this.thinking.next(); while (!s.done && performance.now() - t0 < most) s = this.thinking.next(); if (s.done) { this.thinking = null; this.give(s.value); } }
    if (this.after && !this.thinking) this.carry(dt); if (this.sorry > 0 && (this.sorry -= dt) <= 0) this.end(); const h = this.help; if (h && !h.set && h.state === 'up' && h.t > 0.07) { h.set = true; this.measure(); this.stage(); } const show = !!h && h.a.kind === 'moon' && h.state === 'up'; this.a = damp(this.a, show ? 1 : 0, show ? 4 : 3, dt); if (r.ghost && !show) { if (this.a < 0.02) r.ghost = null; else r.ghost.a = this.a; } r.ghostTarget = h && h.state === 'up' ? up(this.where(h.a), 1) : null; if (!h) return;
    const a = h.a, m = w.moon, b = w.walkers[a.who], go = errand(b); h.t += dt; if (H.steering && a.kind === 'moon') h.tried = true; h.idle = H.steering || H.idle < 0.3 ? 0 : h.idle + dt; if (this.done(h)) { if (h.state !== 'up' || h.tried || go) this.since = 0; this.rest(); return; }
    // Sent elsewhere by the player, or another lamp looked for: this is not the question any more.
    if (go && go !== h.errand && go !== (str(a.to) ?? str(a.id)) && !(a.to && typeof a.to !== 'string' && b.goal && angle(b.goal.at, a.to) < 0.12)) { this.end(); return; }
    if (h.state === 'wait') { this.wait(h, dt); return; }
    if (show) {
      if (a.lead) { const d = this.planner().shade(b); if (d) h.way = [d]; } // the shade goes ahead of her as she walks
      // It leaves her once, along a line of beads, and then waits at the place, breathing.
      const n = h.way.length, T = 1.1 + 0.5 * n; if (h.k < 1 && h.k + dt / T >= 1 && this.steps === 1) g.audio.ui('ghost', h.way[n - 1]); h.k = Math.min(1, h.k + dt / T); const s = smooth(0, 1, h.k) * n, i = Math.min(n - 1, Math.floor(s)), p = i ? h.way[i - 1] : h.from, to = slerp(p, h.way[i], s - i); h.dir = h.k < 1 ? norm(to) : angle(h.dir, h.way[n - 1]) > 1e-3 ? norm(slerp(h.dir, h.way[n - 1], 1 - Math.exp(-3 * dt))) : h.dir;
      r.ghost = { dir: h.dir, a: this.a * (a.moon ? 1 : 0.9), near: a.near ?? m.near };
    }
    // Done as told: she has set out for it, or sits in it already (whoever stands beside the boat is aboard before anybody has seen her go). An errand from before is no answer to this.
    if (a.kind !== 'moon') { if (a.kind === 'watch' ? h.t > 5 : ((go && (go !== h.errand || go === str(a.to))) || (!!b.vessel && b.vessel === a.to)) && h.t > 0.3) { if (a.kind === 'watch') this.next(); else this.follow(h); return; } }
    else if (a.lead) { if (!b.goal) { this.follow(h); return; } }
    else if (this.seen(h)) {
      h.on += dt; if (H.steering) { if (h.state === 'up' && h.on > 0.6 && this.far(h)) { h.state = 'held'; g.r.fx.pointing = false; this.hush(); g.audio.ui('hit', m.dir); } } // in the ring, and the hand is still on her
      else if (this.far(h)) { this.follow(h); return; } else if (a.moon) { w.steer(a.moon); h.a = { ...a, moon: undefined }; h.way = [a.moon]; h.k = 1; this.words = say(w, h.a); this.show(this.words); this.stage(); return; } // there, but not yet as near or as far as she should be
    } else {
      h.on = 0; if (h.state === 'held') { h.state = 'up'; this.words = say(w, a); this.show(this.words); }
      // Let go of on the way, and not there yet: said once, and the beads run from where she is now.
      if (h.tried && a.moon && !H.steering && h.idle > 1.2 && !h.short && angle(m.dir, m.target) < 0.02) { h.short = true; h.from = m.dir; h.k = 0; this.words = 'A little further: as far as the ring.'; this.show(this.words); } else if (H.steering) h.short = false;
    }
    if (h.idle > HOLD || h.t > 90) this.end();
  }
  /** The sea needs its time, and so does she. When neither stirs any more, there is something else to be done. */
  private wait(h: Help, dt: number) {
    const w = this.g.world, b = w.walkers[h.a.who], busy = this.stirs(); if (this.thinking) return;
    h.still = busy ? 0 : h.still + dt; if (h.still > (h.a.kind === 'moon' ? (b.goal ? 4 : 1) : 1.4) || h.t > 45) this.next();
  }
  /** The moon, or anybody below, is still on the way. */
  private stirs() { const m = this.g.world.moon; return angle(m.dir, m.target) > 0.02 || Math.abs(m.near - m.nearTarget) > 0.03 || this.under(); }
  /** Somebody walks, rows or rides. */
  private under() { const w = this.g.world; return w.walkers.some((x) => STIRS.has(x.state) || (!!x.vessel && !!x.goal && [...w.boats, ...w.whales].some((v) => v.id === x.vessel && Math.abs(v.v) > 0.3))); }
  private next() { if (this.steps > 40) this.end(); else this.think(); }
  private where(a: Answer): V3 { return (a.id && this.g.world.entityAt(a.id)) || a.at; }

  // ------------------------------------------------------------ prompts
  /** one answer has been seen to: the next is on its way */ private after: { still: number; again: number; moon: V3; near: number; on: string[]; sought: number } | null = null; /** s of idleness since help was asked for, or was last followed */ private since = 0;
  private queue: Prompt | null = null;
  /** A chapter's own prompt. One that has been obeyed before it is given is not given. */
  tell(e: GameEvent & { type: 'hint' }) {
    const g = this.g, w = g.world; if (!g.settings.hints || w.complete) return; /* the last lamp is lit: there is nothing left to teach */ const until = e.until ?? 'seconds:9';
    if (until.split('|').some((u) => !/^(moved|called|near|lamp|boarded|zoomed|turned|seconds:.*)$/.test(u) && w.has(u))) return;
    if (/^tap a lamp/i.test(e.text) && w.walkers.length === 1 && (w.walkers[0].goal || w.litCount > w.def.lamps.filter((l) => l.lit).length)) return; // (she has been sent already: whoever did that does not have to be told how)
    if (this.prompt && this.prompt.text !== e.text && this.green && /^seconds/.test(until) && !/^seconds/.test(this.prompt.until)) return; // for somebody who has never done any of it a reminder of everything does not push out the one thing that has still to be tried
    this.put({ e, text: e.text, until, seen: 0, late: 0, moon: w.moon.target, near: w.moon.nearTarget, lit: w.litCount, goals: w.walkers.map((x) => x.goal), turned: g.dir.turned, zoomed: g.dir.zoomed });
  }
  /** One thing at a time, and time to read it; and nothing that is not so just now. What is asked for counts as done from the moment it was first to be said. */
  private put(p: Prompt) { p.text = this.wording(p.text); if ((this.prompt && this.prompt.seen < READ && this.prompt.text !== p.text) || this.moot(p)) { this.queue = p; return; } this.prompt = p; const g = this.g, w = g.world, one = /^send (\w+) (?!and\b)/i.exec(p.text), i = one ? w.walkers.findIndex((x) => x.id === one[1].toLowerCase()) : -1; if (i >= 0 && w.active !== i && !g.hands.dragging && !this.showing) g.selectWalker(w.walkers[i].id); /* (named in it: then a tap has to send her, and not the other one) */ if (!this.words) this.show(p.text); }
  /** Two were to be sent, and one of them is there: then it is about the other. */
  private wording(t: string): string { const w = this.g.world, f = w.def.finish, q = /^send (?:ebba and flora|them both) (to .*)\.$/i.exec(t); if (!q || !f || w.walkers.length < 2) return t; const L = w.walkers.filter((x) => angle(x.pos, f.at) * R >= (f.r ?? 0.8) && x.goal?.target !== 'finish'); return L.length === 1 ? `Send ${L[0].id[0].toUpperCase() + L[0].id.slice(1)} ${q[1]}, too.` : t; }
  /** The way to where the one the player is with has been sent, or to the lamp the words are about, lies open. Looked at twice a second. */
  private opened(p: Prompt): boolean {
    const w = this.g.world, O = this.open_; if (Math.abs(w.t - O.t) < 0.5) return O.yes; O.t = w.t; const a = w.walkers[w.active], g = a.goal, can = (x: Walker, at: V3) => !x.vessel && !!at && w.canWalk(x, at), L = p.until.split('|').filter((u) => u.startsWith('lamp:')).map((u) => w.lamps.find((l) => l.id === u.slice(5) && !l.lit)).find((l) => !!l), free = (l: World['lamps'][number]) => w.floorAt(l.cell) <= l.ground + Math.min(l.h, 0.5) && w.wetAt(l.cell) <= l.h, aim = g && w.lamps.find((l) => l.id === g.target);
    return (O.yes = g ? (!aim || free(aim)) && can(a, g.at) : !!L && free(L) && w.walkers.some((x) => can(x, L.at)));
  }
  /** Is there nothing in it any more, as things stand? The words themselves say what they are about. */
  private moot(p: Prompt): boolean {
    const w = this.g.world, t = p.text, a = w.walkers[w.active], to = a.goal?.then?.target ?? a.goal?.target, moon = /\b(the moon|dashed (ring|line))\b/i.test(t) && /^(drag|bring|send|take|now|move|the sea has)/i.test(t), bound = (L: { id: string }[]) => L.some((x) => x.id === to || x.id === a.goal?.target || x.id === a.vessel);
    if (/^(the boat is aground|he is aground)/i.test(t)) return /^he/i.test(t) ? w.whales.every((x) => !x.stranded) : w.boats.every((x) => x.afloat);
    if (/^(when her lantern is out|the sea put a lantern out)/i.test(t)) return w.walkers.every((x) => x.flame);
    if (/^flora needs a light/i.test(t)) return !!w.walkers.find((x) => x.id === 'flora')?.flame;
    if (/^tap the boat/i.test(t)) return !!a.goal || bound(w.boats); // (sent anywhere across the water, she takes it by herself)
    if (/^tap the whale/i.test(t)) return bound(w.whales);
    if (/\beach of them to the wheel/i.test(t) && w.lamps.some((l) => !l.lit && !w.saved(l))) return true; // (the sea has had one of their lamps since)
    if (/^now drag the moon a long way/i.test(t) && w.whales.length) { const L = w.lamps.find((l) => p.until.split(/[|:]/).includes(l.id)); if (!L || !w.whales.some((h) => angle(h.at, L.at) * R < 3)) this.pooled = -1; else if (this.pooled < 0) this.pooled = w.t; if (this.pooled < 0 || w.t - this.pooled < 1) return true; } // (not before he is right inside: any sooner and he is shut out)
    if (/\bin front of the sun\b/i.test(t) && (a.state === 'walk' || !w.lamps.some((l) => !l.lit && angle(l.at, a.pos) * R < 3))) return true; // (she has first to stand where it counts)
    if (/^tap (a|the) lamp/i.test(t)) return (/in the boat/i.test(t) && !a.vessel) || (w.walkers.length === 1 && bound(w.lamps));
    if (/^tap the wheel/i.test(t)) return a.state === 'crank' || bound(w.sluices);
    // What the moon should do for somebody's road, while she is walking on it.
    if (/^(drag|bring|send|now drag) the moon/i.test(t) && /\b(road|cross)\b/i.test(t) && a.state === 'walk' && a.t > 0.8 && !!a.goal) return true;
    // …or has dried it, or when there is nobody left who waits for it.
    if (moon && !w.sun?.scorch && !w.walkers.some((x) => x.vessel) && (/\broad\b/i.test(t) || /\blamp:/.test(p.until)) && (this.opened(p) || (/\baway from the road\b/i.test(t) && !w.walkers.some((x) => x.state === 'wait')))) return true;
    if (/\bbring him\b/i.test(t) && /\bcliff\b/i.test(t)) return !!a.vessel || (a.state === 'walk' && bound(w.whales)); // (she has found a way to him)
    return false;
  }
  private show(t: string | null) { if (t === this.shown) return; this.shown = t; this.g.ui.hint(t); this.g.r.fx.pointing = !!t && /\blamps?\b/i.test(t); }
  private obeyed(p: Prompt, u: string): boolean {
    const g = this.g, w = g.world, H = g.hands; switch (u.split(':')[0]) {
      case 'seconds': return p.seen > +u.slice(8);
      case 'moved': { if (/\baground\b/i.test(p.text)) return false; /* (until there is water under it, wherever the moon has been put) */ const q = angle(w.moon.target, p.moon); return H.idle < 0.3 && (q > 0.14 || (q > 0.05 && w.walkers.some((x) => x.state === 'walk' && !!x.goal))); } // (a small move that has opened the road is all that was asked)
      case 'near': return u === 'near' ? Math.abs(w.moon.nearTarget - p.near) > 0.05 : w.has(u);
      case 'called': return w.walkers.some((x, i) => !!x.goal && x.goal !== p.goals[i]);
      case 'lamp': return u === 'lamp' ? w.litCount > p.lit : w.has(u);
      case 'boarded': return w.walkers.some((x) => !!x.vessel);
      case 'turned': return g.dir.turned > p.turned + 0.3; case 'zoomed': return Math.abs(g.dir.zoomed - p.zoomed) > 0.12;
      default: return w.has(u);
    }
  }
  /** Shown to those who have not yet finished a chapter, while they are being asked to drag her and have not: which way a hand would take her, CSS px. To where it dries the road of whoever is waiting, and where there is room. */
  lead(): [number, number] | null {
    const g = this.g, w = g.world, p = this.prompt; const boat = p && /^the boat is aground/i.test(p.text) ? w.boats.find((b) => !b.afloat) : undefined; if (!p || p.seen < 0.7 || this.words || this.talking || g.hands.dragging || (!boat && (!/^drag the moon/i.test(p.text) || (!p.until.split('|').includes('moved') && w.has('moved')) || !this.green))) { if (p) p.way = undefined; return null; }
    const W = g.canvas.clientWidth || innerWidth, H = g.canvas.clientHeight || innerHeight, d = g.r.disc(w, g.cam), x = ((d.x + 1) * W) / 2, y = ((1 - d.y) * H) / 2, r = (d.r * H) / 2; if (d.w <= 0.5 || (!d.front && d.over > 0.5) || x < 0 || y < 0 || x > W || y > H) return null;
    // Where she belongs is known, over the boat or between somebody and the noon sun: then straight there, or as far as the hand goes.
    const a0 = w.walkers[w.active], T = boat ? boat.at : w.sun?.scorch && a0.goal ? ((p.to && w.t - p.to.t < 0.5) || (p.to = { t: w.t, at: this.planner().shade(a0) }), p.to.at) : null, q = T && g.r.disc(w, g.cam, T); if (q && q.w > 0.5) { const X = ((q.x + 1) * W) / 2 - x, Y = ((1 - q.y) * H) / 2 - y, l = Math.hypot(X, Y); if (l < 24) return null; const k = Math.min(1, Math.min(200, Math.min(W, H) * 0.42) / l); return [X * k, Y * k]; }
    if (!p.way) { const a = w.walkers[w.active], h = Camera.on(g.cam.lay(g.cam), scale(a.pos, R + a.alt)), u = [x - ((h[0] + 1) * W) / 2, y - ((1 - h[1]) * H) / 2], l = Math.hypot(...u) || 1, far = Math.min(170, Math.max(90, Math.min(W, H) * 0.3)), mid = a.goal && norm(slerp(a.pos, a.goal.at, 0.5)), L = lens(g.cam, W, H), dry = mid ? P2(dot(w.moon.dir, mid)) : 0; let best = -99;
      for (const F of mid ? [far, far * 0.6] : [far]) for (let i = 0; i < 16; i++) { const c = Math.cos(i * TAU / 16), s = Math.sin(i * TAU / 16), X = x + c * F, Y = y + s * F, out = Math.max(0, r - X, X - W + r, r * 0.8 + 30 - Y, Y - H * 0.8 + r * 0.8), v = (mid ? 8 * (dry - P2(dot(spot(L, w.moonR, X, Y, false).n, mid))) /* (to where it lets the sea fall lowest, half way along her road) */ : (c * u[0] + s * u[1]) / l) + 0.3 * Math.abs(c) - 0.4 * smooth(100, 30, Math.min(X, W - X, Y, H * 0.8 - Y)) /* (with room round it, so that it can be seen to have got somewhere) */ - out / 14; if (v > best) { best = v; p.way = [c * F, s * F]; } } }
    return p.way ?? null;
  }
  /** The one thing a prompt is about, that is to glint while it is up: the wheel, the boat. (Lamps have a mark of their own.) */
  private meant(p: Prompt): string | null {
    const w = this.g.world, a = w.walkers[w.active].pos, near = (L: { id: string; at: V3 }[]) => L.reduce<{ id: string; at: V3 } | null>((q, x) => (!q || angle(x.at, a) < angle(q.at, a) ? x : q), null)?.id ?? null, named = (L: { id: string; at: V3 }[]) => L.find((x) => p.until.split(/[|:]/).includes(x.id))?.id ?? near(L);
    return /\bwheel\b/i.test(p.text) ? named(w.sluices) : /^tap the boat|^the boat is aground/i.test(p.text) ? named(w.boats.filter((b) => !b.rider || /aground/.test(p.text))) : /^tap the whale/i.test(p.text) ? named(w.whales) : null;
  }
  private stepPrompt(dt: number) {
    const Q = this.queue; if (Q && ((Q.late += dt) > 25 || Q.until.split('|').some((u) => !/^seconds/.test(u) && this.obeyed(Q, u)))) this.queue = null; // (done before it was said, or too long ago)
    const p = this.prompt; if (p) {
      if (!this.talking && !this.words) { // (the interface keeps it back while she speaks; that time does not count)
        if (!this.help && p.seen % 5 < dt) { const id = this.meant(p); if (id) { this.g.r.fx.beckon = null; this.g.r.fx.beckon = id; } } p.seen += dt;
      }
      if (p.seen > 25 || this.moot(p) || p.until.split('|').some((u) => this.obeyed(p, u))) { this.prompt = null; if (!this.words) this.show(null); }
    }
    if (this.queue && !this.moot(this.queue) && (!this.prompt || this.prompt.seen >= READ)) { const q = this.queue; this.queue = this.prompt = null; this.put(q); }
  }

  /** What is printed over the picture: where the scale of distances begins, and the box round the words. Read from the page itself, four times a second. */
  private measure() {
    const g = this.g, D = g.dir, W = g.canvas.clientWidth || innerWidth, H = g.canvas.clientHeight || innerHeight, box = (q: string) => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return r && r.width > 1 ? r : null; };
    let x = Infinity; for (const e of document.querySelectorAll('.hud.on .near:not([hidden]), .hud.on .near:not([hidden]) .lb')) { const r = e.getBoundingClientRect(); if (r.width > 1) x = Math.min(x, r.left); } D.scale = x < Infinity ? (2 * x) / W - 1 : 1;
    const all = (q: string[]) => q.map(box).filter((r) => !!r).map((r): Rect => [(2 * r.left) / W - 1, (2 * r.right) / W - 1, 1 - (2 * r.bottom) / H, 1 - (2 * r.top) / H]); D.words = all(['.voice .ln:not(.old)']); D.taken = [...D.words, ...all(['.hint.on', '.hud.on .lamps', '.hud.on .tools', '.hud.on .ask.say .tab', '.hud.on .who'])];
  }
  /** How much of the window the end plate covers; and once the last word has been said, how much it is going to: the view makes room before it comes, not after. */
  private cover(dt: number) {
    const g = this.g, w = g.world, c = g.ui.cover?.(); if (c && c.left + c.right + c.top + c.bottom > 0) return c; this.quiet = w?.complete && !w.def.flora && g.mode === 'play' && w.completeT > 1.6 && !this.talking && !w.pending ? this.quiet + dt : 0; if (this.quiet < 0.25) return c;
    const s = document.querySelector('.done .slip')?.getBoundingClientRect(), wide = innerWidth > innerHeight; return { left: 0, top: 0, right: wide ? (s && s.width > 1 ? Math.min(0.5, (innerWidth - s.left) / innerWidth) : 0.3) : 0, bottom: wide ? 0 : 0.42 };
  }

  update(dt: number) {
    const g = this.g, D = g.dir, w = g.world; D.mode = g.mode; D.cover = this.cover(dt) ?? D.cover; if (!w || dt <= 0) return; if (!this.under()) this.stuck += dt; /* (to watch her walk is not to be stuck) */ if (w.has('moved') && !g.hands.dragging) this.tried += dt;
    { const s = g['speech'] as Promise<void>; if (s !== this.last) { this.last = s; this.talking = true; void s.then(() => { if (this.last === s) this.talking = false; }); } D.talking = this.talking || w.pending; }
    if (D.glance !== this.glanced) { this.glanced = D.glance; if (D.glance && !this.help) g.r.fx.beckon = D.glance; }
    if (D.sought !== this.sought) { this.sought = D.sought; const h = this.help; if (D.what !== 'moon') { if (h && h.state === 'up' && h.a.id && w.entityAt(h.a.id) === D.what) this.stage(); else if (this.showing || h) this.end(true); } else if (h && h.state === 'up' && h.a.kind === 'moon') this.stage(true); }
    if ((this.beat -= dt) <= 0) { this.beat = 0.25; this.measure(); this.lost(); if (g.mode === 'play') { this.planner().follow(); D.aim = this.planner().ahead(); } }
    if (g.mode === 'play' ? w.complete && (this.showing || this.help) : this.showing || this.help) this.end();
    if (w.complete && this.prompt && g.mode === 'play' && !g.finale) { this.prompt = this.queue = null; this.show(null); }
    // Whatever goes wrong in here, nothing may be left standing over the picture: least of all over an eclipse.
    try { this.step(dt); } catch (e) { this.end(); this.a = 0; g.r.ghost = null; g.r.ghostTarget = null; throw e; }
    this.stepPrompt(dt); { const f = w.def.finish, p = this.prompt; if (f && p && !this.help && !this.words && p.seen > 0.3 && /^send .* to the (top|table)/i.test(p.text)) g.r.ghostTarget = up(f.at, 1); } // (the place they are to come to, ringed)
    // What the words speak of can be seen while they are up: the ring where the sea lies lowest.
    const say = !!this.shown && /\bdashed (ring|line)\b/i.test(this.shown) && !/\bwill show\b/i.test(this.shown) && g.settings.rings !== 'never' && g.mode === 'play'; this.rings = damp(this.rings, say ? 0.85 : 0, 2, dt); if (this.rings > 0.02) g.r.planet.pull = Math.max(g.r.planet.pull, this.rings);
  }
}
const STIRS = new Set<Walker['state']>(['walk', 'light', 'crank', 'hop', 'flee', 'swim']);
/** Where somebody has been sent, whatever they turn aside for. */
const errand = (b: Walker) => { const g = b.goal?.then ?? b.goal; return g && !(b.vessel && g.target === b.vessel) ? g.target ?? g.at.map((x) => x.toFixed(2)).join() : ''; };
const up = (d: ArrayLike<number>, r: number): V3 => [d[0] * r, d[1] * r, d[2] * r];

const NO_WAY = 'Nothing leads on from here any more. Restart the chapter from the pause menu.';
/** The answer in words, in the voice of the prompts. */
export function say(w: World, a: Answer): string {
  const b = w.walkers[a.who], two = w.walkers.length > 1, name = b.id[0].toUpperCase() + b.id.slice(1), her = two ? name : 'her', she = two ? name : 'she', She = two ? name : 'She', kind = (id?: string) => (!id ? '' : w.lamps.some((l) => l.id === id) ? 'lamp' : w.boats.some((x) => x.id === id) ? 'boat' : w.whales.some((x) => x.id === id) ? 'whale' : w.sluices.some((x) => x.id === id) ? 'wheel' : id === 'hearth' ? 'fire' : w.rafts.some((x) => x.id === id) ? 'raft' : ''), k = kind(a.id), to = kind(str(a.to)), old = w.lamps.some((l) => l.id === a.to && l.lit);
  if (a.back) return `First send ${her} back to the shore.`; // (what comes next would melt the ice, or lift the sea, under her feet)
  if (to === 'wheel' && !b.vessel && angle(b.pos, w.entityAt(str(a.to)!)!) * R < 1.1) return `Tap the wheel again. ${She} will turn it.`; // (she stands at it)
  if (a.fire) return `${two ? `${name}’s` : 'Her'} lantern is out. First send ${her} ${to === 'fire' ? 'to the fire' : 'to this lamp for a light'}.`;
  if (a.kind === 'send' || a.kind === 'go') return old ? `Send ${her} here${two ? ', too' : ''}.` : to === 'lamp' ? (a.kind === 'go' ? `The way is open. Send ${her} to this lamp.` : `Send ${her} to this lamp.`) : a.to === 'finish' ? `Send ${her} here${two ? ', too' : ''}.` : to ? `First send ${her} to the ${to}.` : `First send ${her} here.`;
  if (a.kind === 'watch') return b.state === 'walk' ? `${She} is on ${two ? 'the' : 'her'} way.` : 'Give the sea a moment.';
  // Where the sea freezes it takes two moves: high water first, and then the frost, that keeps it so. Which of them this is has to be said, and nothing promised that only the other will bring.
  if (w.def.ice && a.moon && !a.raft && a.near === undefined) { const far = (angle(a.moon, a.at) * 180) / Math.PI; return far < (w.def.ice.thaw ?? 66) - 4 ? `Bring the moon here first${far < 25 ? `, over ${k === 'lamp' ? 'this lamp' : 'it'}` : ''}. The ice melts, and the sea rises.` : `Take the moon away, to here. The sea freezes as it lies, and then ${she} can cross on it.`; }
  const m = w.moon, far = a.near !== undefined && Math.abs(a.near - m.nearTarget) > CLOSE ? (a.near < m.nearTarget ? -1 : 1) : 0, put = a.lead ? 'Bring the moon here.' : a.moon && angle(a.moon, m.dir) > 0.05 ? (far < 0 ? 'Move the moon here, and send it further away.' : `Bring the moon here${far ? ', and closer' : ''}.`) : far ? (far < 0 ? 'Send the moon further away.' : 'Bring the moon closer.') : 'Bring the moon here.';
  const then = a.lead ? `Then ${she} can walk in its shade.` : a.raft ? `Then ${she} can step off the raft.` : b.vessel ? (k === 'boat' ? 'Then the boat will float.' : k === 'whale' || w.whales.some((x) => x.id === b.vessel) ? 'The whale follows it.' : k === 'lamp' ? 'Then the boat can get to this lamp.' : 'Then the boat can get here.') : k === 'boat' ? 'Then the boat will float.' : k === 'whale' ? 'Then the whale can swim.' : !b.flame && b.goal?.then && (k === 'lamp' || k === 'fire') ? (w.lamps.some((l) => l.id === a.id && l.lit) ? `Then ${she} can get fire from this lamp.` : `Then ${she} can go back for fire.`) : k === 'lamp' ? `Then ${she} can cross to this lamp.` : k === 'raft' ? `Then ${she} can step onto the raft.` : k === 'wheel' ? `Then ${she} can turn the wheel.` : k ? `Then ${she} can get to the ${k}.` : `Then ${she} can go on.`;
  return put + ' ' + then;
}
const str = (x: string | V3 | undefined) => (typeof x === 'string' ? x : undefined);
