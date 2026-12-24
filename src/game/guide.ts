// Help, in two sizes: the short prompts a chapter hangs on its story, and the button that answers one question: who has to go where, and where must the moon
// stand for it? What the answer is, plan.ts works out; here it is put on the stage, and kept there until it has been followed.
//
// An answer is `up` (words, ring, ghost) until it has been followed, judged by what is seen: discs that lie on one another are in the same place, whatever the
// sphere says. Then the sea and she have their time (`wait`), and if more is wanted the next answer is thought out. It ends with words or with the button going out, never in between.
import { R } from '../core/grid.ts';
import { V3, angle, damp, norm, slerp, smooth } from '../core/math.ts';
import type { GameEvent } from '../sim/types.ts';
import type { Walker, World } from '../sim/world.ts';
import { Part, moonAt } from './director.ts';
import type { Game } from './game.ts';
import { Answer, Planner, THERE } from './plan.ts';

const HOLD = 20;   // s an answer stays when nobody does anything about it
const CLOSE = 0.09; // on the scale of distances: near enough to the notch
const ON = 0.6;    // of a radius: two discs that lie so close are one on top of the other; let go of a little further off, she was still meant to be there (a whole radius)
interface Help { a: Answer; /** `up`: to be read and followed; `held`: the hand has her in the ring and has not let go; `wait`: done, now the sea and she have to do their part */ state: 'up' | 'held' | 'wait'; t: number; /** s since the player last did anything */ idle: number; /** they have moved the moon since the answer came */ tried: boolean; /** s the hand has kept her in the ring; s nobody has stirred */ on: number; still: number; from: V3; way: V3[]; dir: V3; k: number; /** its lamp was not lit yet (they may all have to come to one that is) */ dark: boolean; /** where the one it is about was bound for */ errand: string }
interface Prompt { text: string; until: string; /** s it has been up to be read */ seen: number; moon: V3; near: number; lit: number; goals: unknown[]; turned: number; zoomed: number }

export class Guide {
  /** seconds since anything went right */ stuck = 0;
  /** where the notch on the scale of distances goes while help is showing one */ mark: number | null = null;
  private help: Help | null = null; private thinking: Generator<void, Answer | null> | null = null; private thought = 0; /** answers given since the button was pressed, and how many of them in a row were only "wait" */ private steps = 0; private idles = 0;
  private prompt: Prompt | null = null; private plan: Planner | null = null; private of: World | null = null; private beat = 0; private a = 0; private last: unknown = null; private talking = false; private words = ''; private shown: string | null = null; private glanced: string | null = null; private moon0 = 0; private sung = true; private sought = 0; private quiet = 0;
  constructor(private g: Game) {}
  reset() { this.end(); this.prompt = null; this.shown = null; this.stuck = 0; this.plan = null; this.of = null; this.a = 0; this.quiet = 0; this.sought = this.g.dir.sought; this.talking = false; const r = this.g.r; r.ghost = null; r.ghostTarget = null; r.fx.pointing = false; r.fx.beckon = null; if (this.moon0) r.moonSize = this.moon0; else this.moon0 = r.moonSize; /* (the finale makes her small) */ }
  /** Something has gone right (k: only a little). */
  progress(k = Infinity) { this.stuck = Math.max(0, this.stuck - k); const h = this.help; if (k === Infinity && h) { if (this.done(h)) this.end(); else if (h.state === 'up' && h.a.kind === 'moon') this.follow(h); } }
  /** She is saying something just now. */
  get speaking() { return this.talking; }
  /** The answer is on the stage. */
  get showing() { return !!this.thinking || (!!this.help && this.help.state !== 'wait'); }
  /** Always to be had while somebody waits for the sea; otherwise once nothing has gone right for a while. */
  get canAsk() { const g = this.g; return g.mode === 'play' && !g.finale?.running && !g.world.complete && (this.showing || this.stuck > 20 || g.world.walkers.some((w) => (w.state === 'wait' && w.t > 2) || (!!w.vessel && !!w.goal))); }

  // ------------------------------------------------------------ the answer
  ask() { const g = this.g; if (g.mode !== 'play' || g.finale?.running || g.world.complete) return; this.end(); this.steps = this.idles = 0; this.stuck = Math.min(this.stuck, 21); this.sung = false; this.think(); }
  private think() { this.thinking = this.planner().answer(); this.thought = 0; }
  private planner() { const w = this.g.world; if (this.of !== w || !this.plan) { this.of = w; this.plan = new Planner(w); } return this.plan; }
  /** `mine`: the player has turned to something else; what glints now glints for them. */
  private end(mine = false) { const g = this.g; if (this.help && !mine) { g.r.fx.beckon = null; g.r.fx.pointing = false; } this.help = null; this.thinking = null; this.mark = null; if (g.world) g.dir.present(g.world, null); this.hush(); }
  private hush() { if (this.words) { this.words = ''; this.show(this.prompt?.text ?? null); } }
  private give(a: Answer | null) {
    const g = this.g, w = g.world; if (!a) { this.end(); return; } const m = w.moon, dir = a.moon ?? m.dir, b = w.walkers[a.who]; if (a.kind === 'watch' && ((this.steps && b.state !== 'wait') || ++this.idles > 2)) { this.end(); return; } if (a.kind !== 'watch') this.idles = 0;
    this.steps++; const h: Help = (this.help = { a, state: 'up', t: 0, idle: 0, tried: false, on: 0, still: 0, from: a.moon ? m.dir : dir, way: [...(a.via ?? []), dir], dir: m.dir, k: 0, dark: !!a.id && w.lamps.some((l) => l.id === a.id && !l.lit), errand: errand(b) }); this.mark = a.near ?? null; if (a.kind !== 'moon') this.a = 0;
    if (a.kind === 'moon' && !a.lead && this.true(h)) { this.follow(h); return; } // she is there already: then it is the sea's turn
    this.words = say(w, a); this.show(this.words); if (!this.sung) { this.sung = true; if (a.kind === 'moon') g.audio.ui('help', m.dir); else g.audio.ui('ghost', a.at); } g.r.fx.beckon = null; g.r.fx.beckon = a.id ?? null; this.stage();
  }
  /** Everything the answer is about, in one picture: the place for the moon where a hand can get at it, the moon, the thing with the ring round it, and her. `moon`: the player is looking for her. */
  private stage(moon = false) {
    const g = this.g, w = g.world, h = this.help; if (!h) return; const a = h.a, b = w.walkers[a.who], at = this.where(a), her: Part = { p: up(b.pos, R + 0.45 + b.alt), r: 0.9, k: 3 }, there: Part = { p: up(at, R + 0.45 + w.terrain.height(at)), r: 1, k: a.kind === 'moon' ? 7 : 14 }, two = angle(at, b.pos) * R > 0.6;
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
    return !a.moon || angle(w.moon.dir, a.moon) < THERE * 0.6 || (h.tried && Math.min(off(a.near ?? w.moon.near), off(w.moon.near)) < (h.idle > 0.5 ? 1 : ON));
  }
  /** It has been followed. From here she settles into her place by herself, and nothing more is said until it shows whether more is wanted. */
  private follow(h: Help) { const g = this.g, w = g.world; if (h.a.moon && !h.a.lead) w.steer(h.a.moon); h.state = 'wait'; h.t = h.still = 0; h.errand = errand(w.walkers[h.a.who]); this.mark = null; g.r.fx.pointing = false; g.dir.present(w, null, h.tried && h.a.kind === 'moon'); this.hush(); }
  private step(dt: number) {
    const g = this.g, w = g.world, r = g.r, H = g.hands; if (this.thinking) { const t0 = performance.now(), most = this.thought > 1 ? 12 : this.thought > 0.4 ? 7 : 3; this.thought += dt; let s = this.thinking.next(); while (!s.done && performance.now() - t0 < most) s = this.thinking.next(); if (s.done) { this.thinking = null; this.give(s.value); } }
    const h = this.help, show = !!h && h.a.kind === 'moon' && h.state === 'up'; this.a = damp(this.a, show ? 1 : 0, show ? 4 : 3, dt); if (r.ghost && !show) { if (this.a < 0.02) r.ghost = null; else r.ghost.a = this.a; } r.ghostTarget = h && h.state === 'up' ? up(this.where(h.a), 1) : null; if (!h) return;
    const a = h.a, m = w.moon, b = w.walkers[a.who], go = errand(b); h.t += dt; if (H.steering && a.kind === 'moon') h.tried = true; h.idle = H.steering || H.idle < 0.3 ? 0 : h.idle + dt; if (this.done(h)) { this.end(); return; }
    // Sent elsewhere by the player, or another lamp looked for: this is not the question any more.
    if (go && go !== h.errand && go !== (str(a.to) ?? str(a.id)) && !(a.to && typeof a.to !== 'string' && b.goal && angle(b.goal.at, a.to) < 0.12)) { this.end(); return; }
    if (h.state === 'wait') { this.wait(h, dt); return; }
    if (show) {
      if (a.lead) { const d = this.planner().shade(b); if (d) h.way = [d]; } // the shade goes ahead of her as she walks
      // It leaves her once, along a line of beads, and then waits at the place, breathing.
      const n = h.way.length, T = 1.1 + 0.5 * n; if (h.k < 1 && h.k + dt / T >= 1 && this.steps === 1) g.audio.ui('ghost', h.way[n - 1]); h.k = Math.min(1, h.k + dt / T); const s = smooth(0, 1, h.k) * n, i = Math.min(n - 1, Math.floor(s)), p = i ? h.way[i - 1] : h.from, to = slerp(p, h.way[i], s - i); h.dir = h.k < 1 ? norm(to) : angle(h.dir, h.way[n - 1]) > 1e-3 ? norm(slerp(h.dir, h.way[n - 1], 1 - Math.exp(-3 * dt))) : h.dir;
      r.ghost = { dir: h.dir, a: this.a * (a.moon ? 1 : 0.9), near: a.near ?? m.near };
    }
    if (a.kind !== 'moon') { if (a.kind === 'watch' ? h.t > 5 : go && h.t > 0.3) { if (a.kind === 'watch') this.next(); else this.follow(h); return; } }
    else if (a.lead) { if (!b.goal) { this.follow(h); return; } }
    else if (this.seen(h)) {
      h.on += dt; if (H.steering) { if (h.state === 'up' && h.on > 0.6 && this.far(h)) { h.state = 'held'; g.r.fx.pointing = false; this.hush(); g.audio.ui('hit', m.dir); } } // in the ring, and the hand is still on her
      else if (this.far(h)) { this.follow(h); return; } else if (a.moon) { w.steer(a.moon); h.a = { ...a, moon: undefined }; h.way = [a.moon]; h.k = 1; this.words = say(w, h.a); this.show(this.words); this.stage(); return; } // there, but not yet as near or as far as she should be
    } else { h.on = 0; if (h.state === 'held') { h.state = 'up'; this.words = say(w, a); this.show(this.words); } }
    if (h.idle > HOLD || h.t > 90) this.end();
  }
  /** The sea needs its time, and so does she. When neither stirs any more, there is something else to be done. */
  private wait(h: Help, dt: number) {
    const w = this.g.world, m = w.moon, b = w.walkers[h.a.who], busy = angle(m.dir, m.target) > 0.02 || Math.abs(m.near - m.nearTarget) > 0.03 || w.walkers.some((x) => STIRS.has(x.state) || (!!x.vessel && !!x.goal && [...w.boats, ...w.whales].some((v) => v.id === x.vessel && Math.abs(v.v) > 0.3))); if (this.thinking) return;
    h.still = busy ? 0 : h.still + dt; if (h.still > (h.a.kind === 'moon' ? (b.goal ? 4 : 1) : 1.4) || h.t > 45) this.next();
  }
  private next() { if (this.steps > 24) this.end(); else this.think(); }
  private where(a: Answer): V3 { return (a.id && this.g.world.entityAt(a.id)) || a.at; }

  // ------------------------------------------------------------ prompts
  /** A chapter's own prompt. One that has been obeyed before it is given is not given. */
  tell(e: GameEvent & { type: 'hint' }) {
    const g = this.g, w = g.world; if (!g.settings.hints || w.complete) return; /* the last lamp is lit: there is nothing left to teach */ const until = e.until ?? 'seconds:9';
    if (until.split('|').some((u) => !/^(moved|called|near|lamp|boarded|zoomed|turned|seconds:.*)$/.test(u) && w.has(u))) return;
    this.prompt = { text: e.text, until, seen: 0, moon: w.moon.target, near: w.moon.nearTarget, lit: w.litCount, goals: w.walkers.map((x) => x.goal), turned: g.dir.turned, zoomed: g.dir.zoomed }; if (!this.words) this.show(e.text);
  }
  private show(t: string | null) { if (t === this.shown) return; this.shown = t; this.g.ui.hint(t); this.g.r.fx.pointing = !!t && /\blamps?\b/i.test(t); }
  private obeyed(p: Prompt, u: string): boolean {
    const g = this.g, w = g.world, H = g.hands; switch (u.split(':')[0]) {
      case 'seconds': return p.seen > +u.slice(8);
      case 'moved': return H.idle < 0.3 && angle(w.moon.target, p.moon) > 0.14;
      case 'near': return u === 'near' ? Math.abs(w.moon.nearTarget - p.near) > 0.05 : w.has(u);
      case 'called': return w.walkers.some((x, i) => !!x.goal && x.goal !== p.goals[i]);
      case 'lamp': return u === 'lamp' ? w.litCount > p.lit : w.has(u);
      case 'boarded': return w.walkers.some((x) => !!x.vessel);
      case 'turned': return g.dir.turned > p.turned + 0.3; case 'zoomed': return Math.abs(g.dir.zoomed - p.zoomed) > 0.12;
      default: return w.has(u);
    }
  }
  private stepPrompt(dt: number) {
    const p = this.prompt; if (!p) return; if (!this.talking && !this.words) p.seen += dt; // (the interface keeps it back while she speaks; that time does not count)
    if (p.seen > 25 || p.until.split('|').some((u) => this.obeyed(p, u))) { this.prompt = null; if (!this.words) this.show(null); }
  }

  /** What is printed over the picture: where the scale of distances begins, and the box round the words. Read from the page itself, four times a second. */
  private measure() {
    const g = this.g, D = g.dir, W = g.canvas.clientWidth || innerWidth, H = g.canvas.clientHeight || innerHeight, box = (q: string) => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return r && r.width > 1 ? r : null; };
    let x = Infinity; for (const e of document.querySelectorAll('.hud.on .near:not([hidden]), .hud.on .near:not([hidden]) .lb')) { const r = e.getBoundingClientRect(); if (r.width > 1) x = Math.min(x, r.left); } D.scale = x < Infinity ? (2 * x) / W - 1 : 1;
    D.taken = ['.voice .ln:not(.old)', '.hint.on', '.hud.on .lamps', '.hud.on .tools', '.hud.on .ask.say .tab', '.hud.on .who'].map(box).filter((r) => !!r).map((r) => [(2 * r.left) / W - 1, (2 * r.right) / W - 1, 1 - (2 * r.bottom) / H, 1 - (2 * r.top) / H]);
  }
  /** How much of the window the end plate covers; and once the last word has been said, how much it is going to: the view makes room before it comes, not after. */
  private cover(dt: number) {
    const g = this.g, w = g.world, c = g.ui.cover?.(); if (c && c.left + c.right + c.top + c.bottom > 0) return c; this.quiet = w?.complete && !w.def.flora && g.mode === 'play' && w.completeT > 1.6 && !this.talking && !w.pending ? this.quiet + dt : 0; if (this.quiet < 0.25) return c;
    const s = document.querySelector('.done .slip')?.getBoundingClientRect(), wide = innerWidth > innerHeight; return { left: 0, top: 0, right: wide ? (s && s.width > 1 ? Math.min(0.5, (innerWidth - s.left) / innerWidth) : 0.3) : 0, bottom: wide ? 0 : 0.42 };
  }

  update(dt: number) {
    const g = this.g, D = g.dir, w = g.world; D.mode = g.mode; D.cover = this.cover(dt) ?? D.cover; if (!w || dt <= 0) return; this.stuck += dt;
    { const s = g['speech'] as Promise<void>; if (s !== this.last) { this.last = s; this.talking = true; void s.then(() => { if (this.last === s) this.talking = false; }); } D.talking = this.talking || w.pending; }
    if (D.glance !== this.glanced) { this.glanced = D.glance; if (D.glance && !this.help) g.r.fx.beckon = D.glance; }
    if (D.sought !== this.sought) { this.sought = D.sought; const h = this.help; if (D.what !== 'moon') { if (h && h.state === 'up' && h.a.id && w.entityAt(h.a.id) === D.what) this.stage(); else if (this.showing || h) this.end(true); } else if (h && h.state === 'up' && h.a.kind === 'moon') this.stage(true); }
    if ((this.beat -= dt) <= 0) { this.beat = 0.25; this.measure(); if (g.mode === 'play') { this.planner().follow(); D.aim = this.planner().ahead(); } }
    if (g.mode === 'play' ? w.complete && (this.showing || this.help) : this.showing || this.help) this.end();
    if (w.complete && this.prompt && g.mode === 'play' && !g.finale) { this.prompt = null; this.show(null); }
    this.step(dt); this.stepPrompt(dt);
  }
}
const STIRS = new Set<Walker['state']>(['walk', 'light', 'crank', 'hop', 'flee', 'swim']);
/** Where somebody has been sent, whatever they turn aside for. */
const errand = (b: Walker) => { const g = b.goal?.then ?? b.goal; return g ? g.target ?? g.at.map((x) => x.toFixed(2)).join() : ''; };
const up = (d: ArrayLike<number>, r: number): V3 => [d[0] * r, d[1] * r, d[2] * r];

/** The answer in words, in the voice of the prompts. */
export function say(w: World, a: Answer): string {
  const b = w.walkers[a.who], two = w.walkers.length > 1, name = b.id[0].toUpperCase() + b.id.slice(1), her = two ? name : 'her', she = two ? name : 'she', She = two ? name : 'She', kind = (id?: string) => (!id ? '' : w.lamps.some((l) => l.id === id) ? 'lamp' : w.boats.some((x) => x.id === id) ? 'boat' : w.whales.some((x) => x.id === id) ? 'whale' : w.sluices.some((x) => x.id === id) ? 'wheel' : id === 'hearth' ? 'fire' : w.rafts.some((x) => x.id === id) ? 'raft' : ''), k = kind(a.id), to = kind(str(a.to)), old = w.lamps.some((l) => l.id === a.to && l.lit);
  if (a.back) return `First send ${her} back to the shore.`; // (what comes next would melt the ice, or lift the sea, under her feet)
  if (a.kind === 'send' || a.kind === 'go') return old ? `Send ${her} here${two ? ', too' : ''}.` : to === 'lamp' ? (a.kind === 'go' ? `The way is open. Send ${her} to this lamp.` : `Send ${her} to this lamp.`) : a.to === 'finish' ? `Send ${her} here${two ? ', too' : ''}.` : to ? `First send ${her} to the ${to}.` : `First send ${her} here.`;
  if (a.kind === 'watch') return b.state === 'walk' ? `${She} is on ${two ? 'the' : 'her'} way.` : 'Give the sea a moment.';
  const m = w.moon, far = a.near !== undefined && Math.abs(a.near - m.nearTarget) > CLOSE ? (a.near < m.nearTarget ? -1 : 1) : 0, put = a.lead ? 'Bring the moon here.' : a.moon && angle(a.moon, m.dir) > 0.05 ? (far < 0 ? 'Move the moon here, and send it further away.' : `Bring the moon here${far ? ', and closer' : ''}.`) : far ? (far < 0 ? 'Send the moon further away.' : 'Bring the moon closer.') : 'Bring the moon here.';
  const then = a.lead ? `Then ${she} can walk in its shade.` : a.raft ? `Then ${she} can step off the raft.` : b.vessel ? (k === 'boat' ? 'Then the boat will float.' : k === 'whale' || w.whales.some((x) => x.id === b.vessel) ? 'The whale follows it.' : k === 'lamp' ? 'Then the boat can get to this lamp.' : 'Then the boat can get here.') : k === 'boat' ? 'Then the boat will float.' : k === 'whale' ? 'Then the whale can swim.' : k === 'lamp' ? `Then ${she} can cross to this lamp.` : k === 'raft' ? `Then ${she} can step onto the raft.` : k === 'wheel' ? `Then ${she} can turn the wheel.` : k ? `Then ${she} can get to the ${k}.` : `Then ${she} can go on.`;
  return put + ' ' + then;
}
const str = (x: string | V3 | undefined) => (typeof x === 'string' ? x : undefined);
