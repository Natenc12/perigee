// The shell: owns the loop, the flow between screens, and the wiring between world, eyes, ears and hands.
import { R, cellAt } from '../core/grid.ts';
import { V3, angle, clamp, cross, damp, dot, norm, scale, slerp, smooth, tangent } from '../core/math.ts';
import { LEVELS } from '../levels/index.ts';
import { Camera, type Shot } from '../render/camera.ts';
import { Renderer } from '../render/renderer.ts';
import type { GameEvent, LevelDef } from '../sim/types.ts';
import { P2 } from '../sim/water.ts';
import { STEP, World } from '../sim/world.ts';
import type { Audio, Host, HudState, Settings, Ui, UiSound } from './api.ts';
import { Director } from './director.ts';
import { Finale } from './finale.ts';
import { Guide } from './guide.ts';
import { Hands } from './hands.ts';
import { Input } from './input.ts';
import { Plate } from './plate.ts';
import { Save, fresh, store } from './save.ts';
import { Sight } from './sight.ts';

type Mode = 'title' | 'loading' | 'play' | 'complete' | 'ending' | 'free';

export class Game implements Host {
  readonly levels: LevelDef[] = LEVELS; readonly cam = new Camera(); readonly dir = new Director(this.cam); readonly input: Input;
  world!: World; mode: Mode = 'loading'; index = 0; paused = false; time = 0;
  private acc = 0; private aside = 1; private lastT = 0; private fade = 1; private fadeTo = 1; private fadeRate = 1.6; private busyLoading = false; private token = 0; private flow = 0;
  private pulse = 0; /** the title has been reached once */ private booted = false; /** what has been printed last, and with what */ private printed: [Renderer, World] | null = null; private hudT = 0; private hung = false; private stats = { secs: 0, douses: 0, swims: 0 }; /** when each of them was last in the water, s of the world's time */ private wet: Record<string, number> = {}; private speech: Promise<void> = Promise.resolve(); private broken = new Set<string>(); private sleepers: { t: number; f: () => void }[] = [];
  readonly hands: Hands; readonly guide: Guide; readonly plate: Plate; private still = matchMedia('(prefers-reduced-motion: reduce)');
  finale: Finale | null = null; /** the graphics context is gone */ lost = false; /** tell the player something the game itself cannot show (null: it is over) */ trouble: (what: 'lost' | 'broken' | null, e?: unknown) => void = () => {};

  constructor(readonly canvas: HTMLCanvasElement, public r: Renderer, readonly ui: Ui, readonly audio: Audio, private save: Save) {
    const H = (this.hands = new Hands(this)); this.guide = new Guide(this); this.plate = new Plate(this);
    this.input = new Input(canvas, {
      press: (x, y) => H.press(x, y), dragStart: (x, y) => H.dragStart(x, y), drag: (dx, dy, x, y) => H.drag(dx, dy, x, y), dragEnd: () => H.dragEnd(), tap: (x, y) => { if (this.bared) this.bare(false); else if (this.enough) this.enough(); else H.tap(x, y); }, hover: (at) => H.hover(at), orbit: (dx, dy, x, y) => H.orbit(dx, dy, x, y), zoom: (f, x, y) => H.zoom(f, x, y),
      cycle: (d) => { this.bare(false); H.cycle(d); }, callTarget: () => { if (this.bared) this.bare(false); else if (this.enough) this.enough(); else H.callChosen(); }, walker: (i) => H.walker(i), hint: () => { this.bare(false); this.hint(); }, pause: () => (this.bared ? this.bare(false) : this.paused ? this.resume() : this.pause()), bare: () => this.bare(), full: () => this.full?.toggle(),
    });
    this.input.enabled = () => this.inPlay && !this.paused && !this.ui.busy(); this.input.soon = () => this.inPlay && !this.paused && this.ui.hushed();
    H.idly(canvas); addEventListener('visibilitychange', () => { if (document.hidden) { this.input.release(); this.audio.pause(true); if (this.mode === 'play') this.pause(); } else if (!this.paused) this.audio.pause(false); this.lastT = 0; });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.pause(); this.trouble('lost'); }); canvas.addEventListener('webglcontextrestored', () => this.reprint());
    // Browsers let sound begin only inside a press. Caught on its way down, or the menus, which keep their keys to themselves, would leave a keyboard player in silence.
    const wake = () => void this.audio.unlock().catch(() => {}); for (const k of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(k, wake, { passive: true, capture: true });
    this.still.addEventListener?.('change', () => this.applySettings());
  }
  /** A chapter or a wander is on, whether or not it is paused. */
  get inPlay() { return this.mode === 'play' || this.mode === 'free'; }
  get device() { return this.input.last; }
  get about() { return this.guide.about; }
  get due() { return this.dir.aim; }
  /** The director says where the picture is going (`to`); laid out once for each frame it is asked for in, and not at all when it has all but come to rest. */
  get coming(): Camera | null {
    if (this.comingAt === this.time) return this.coming_; this.comingAt = this.time; const s = this.dir.to, c = this.cam; if (!s || this.aside > 0.01) return (this.coming_ = null);
    const q = Object.assign((this.then ??= new Camera()), { focus: s.focus, up: s.up, tilt: s.tilt, zoom: s.zoom, seat: s.seat, rise: s.rise, reach: c.reach, shift: c.shift, back: c.back }); q.update(c.aspect, c.px); const O: V3 = [0, 0, 0], F = scale(s.focus, R), a = [c.see(O), c.see(F)], b = [q.see(O), q.see(F)];
    return (this.coming_ = a.every((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < 0.04) ? null : q);
  }
  /** Read off what the last picture kept them clear of: three marks for each walker, then the rest, and among it the signs, each nearest to the one it belongs to. */
  get signs() {
    const B = this.r.fx['bars'], out: ({ x: number; y: number; r: number } | null)[] = this.world.walkers.map(() => null), n = out.length;
    for (let i = n * 12; i < B.length; i += 4) if (B[i + 3] === 4) { let k = 0, best = Infinity; for (let j = 0; j < n; j++) { const d = Math.hypot(B[i] - B[j * 12 + 4], B[i + 1] - B[j * 12 + 5]); if (d < best) { best = d; k = j; } } out[k] = { x: B[i] - B[k * 12 + 4], y: B[k * 12 + 5] - B[i + 1], r: B[i + 2] }; } return out;
  }
  private then: Camera | null = null; private coming_: Camera | null = null; private comingAt = -1;
  get settings() { return this.save.settings; }
  get progress() { return this.save.progress; }

  // ------------------------------------------------------------ flow
  /** Run one part of the game so that, if it fails, the others and the picture go on. It is said once, not sixty times a second. */
  private guard(what: string, f: () => void) { try { f(); } catch (e) { if (!this.broken.has(what)) { this.broken.add(what); console.error('perigee: ' + what, e); } } }
  /** Seconds of play: they stand still while the game is paused. */
  private sleep(secs: number) { return new Promise<void>((f) => this.sleepers.push({ t: secs, f })); }
  /** The driver has given the graphics back, empty. Everything drawn is made by code, so it can simply be made again: a new renderer, and in it the world that is on, unless a chapter that was just being
   *  set has already found its way into the new one. While the game itself is still being set, `setUp` sees to the rest. */
  private async reprint() {
    if (!this.lost) return; try {
      const r = (this.r = new Renderer(this.canvas)); this.applySettings(); r.quality = this.plate.quality(); const by = () => this.r !== r;
      while (this.booted) {
        while (this.busyLoading) { await pause(30); if (by()) return; } const w = this.world; if (!w || (this.printed?.[0] === r && this.printed[1] === w)) break;
        let t = performance.now(), whole = true; for (const _ of r.load(w)) { void _; if (performance.now() - t > 14) { await pause(0); t = performance.now(); } if (by()) return; if (this.world !== w) { whole = false; break; } } if (whole) this.printed = [r, w];
      }
      this.lost = false; this.broken.clear(); this.lastT = 0; this.trouble(null);
    } catch (e) { console.error(e); this.trouble('lost', e); }
  }
  async boot() {
    this.applySettings(); await this.setUp(this.titleLevel(), this.progress.finished, (k) => this.ui.loading(0.2 + 0.7 * k), true); this.unseen();
    this.booted = true; this.mode = 'title'; this.ui.loading(null); this.audio.scene('title'); this.ui.title(); this.fadeTo = 0; this.fadeRate = 0.9;
  }
  /** Set a world, whatever becomes of the graphics meanwhile. What fails while they are gone is nobody's fault: wait for the new renderer, and begin again with that. */
  private async setUp(def: LevelDef, after = false, onK?: (k: number) => void, prove = false): Promise<boolean> {
    for (let n = 0; ; n++) {
      const r = this.r; let ok = false, fault: unknown = null; try { ok = await this.stage(def, after, onK); if (prove && ok) await this.proof(); } catch (e) { fault = e; }
      if (this.r === r && !r.lost) { if (fault) throw fault; return ok; } if (n > 4) throw new Error('lost'); while (this.r === r) await pause(60);
    }
  }
  /** Look at every program the driver was given, now, behind the loading bar, and not at its first use in the middle of a chapter. */
  private async proof() { const n = this.r.building; for (let i = 0; i < 500 && this.r.building; i++) { this.ui.loading(0.9 + 0.1 * (1 - this.r.building / Math.max(1, n))); await pause(20); } const bad = this.r.check(); if (bad) throw new Error('shader: ' + bad); }
  /** One picture of a new world while the curtain is still down: the first one costs the driver more than those after it, and nobody has to see that. */
  private unseen() { if (!this.lost) this.guard('first picture', () => { this.fade = 1; this.tick(0); }); }
  private titleLevel() { return this.progress.finished ? LEVELS[LEVELS.length - 1] : LEVELS[Math.min(this.progress.last, LEVELS.length - 1)] ?? LEVELS[0]; }
  /** Build a world and its meshes in slices small enough to keep the page alive. */
  private async stage(def: LevelDef, after = false, onK?: (k: number) => void) {
    const my = ++this.token; this.busyLoading = true; this.finale = null; for (const s of this.sleepers.splice(0)) s.f(); this.guide.reset(); this.hands.reset(); const breathe = () => new Promise<void>((f) => setTimeout(f, 0));
    await breathe(); const w = new World(def); this.cam.far = after ? 240 : 140; if (after) Finale.after(w); let t = performance.now();
    const old = this.world; this.world = w; old?.dispose(); this.r.quality = this.plate.quality();
    const r = this.r; for (const k of r.load(w)) { if (performance.now() - t > 12) { onK?.(k); await breathe(); t = performance.now(); } if (my !== this.token) return false; } this.printed = [r, w];
    this.dir.reset(w); this.dir.sight = new Sight(w, r.batches['fixed']); this.acc = 0; this.stats = { secs: 0, douses: 0, swims: 0 }; this.wet = {}; this.enough = null; this.guide.reset(); if (def.id === 'perigee' && !after) this.finale = new Finale(this);
    this.busyLoading = false; this.lastT = 0; return true;
  }
  async begin(i: number, free = false) {
    if (this.mode === 'loading') return; i = clamp(Math.round(i) || 0, 0, LEVELS.length - 1); const def = LEVELS[i], my = ++this.flow; // one press, one chapter
    this.bare(false); this.mode = 'loading'; this.paused = false; this.index = i; this.ui.clear(); this.input.release(); this.hands.reset(); this.audio.scene('between'); this.audio.pause(false); this.fadeTo = 1; this.fadeRate = 2.6; await pause(480); if (my !== this.flow) return;
    try { const card = free ? Promise.resolve() : this.ui.card(def); const k = free ? (k: number) => this.ui.loading(0.1 + 0.9 * k) : undefined; k?.(0); if (!(await this.setUp(def, free && def.id === 'perigee', k))) return; if (free) this.idyll(def); this.unseen(); if (free) this.ui.loading(null); await card; } catch (e) { console.error(e); this.trouble('broken', e); return; } if (my !== this.flow) return;
    if (!free) { this.progress.last = i; store(this.save); } this.mode = free ? 'free' : 'play'; // (a wander is no place to go on from)
    if (free) this.finale = null;
    this.hudT = 0; this.audio.scene('chapter', def); this.ui.play(); this.fadeTo = 0; this.fadeRate = 1.1;
  }
  /** A world to wander in: its story is told and its lamps are lit, all of them, and nothing in it wants anything. */
  private idyll(def: LevelDef) { const w = this.world; w.beats.length = 0; w.moon.range = [0, 1]; if (def.id === 'perigee') return; /* (that one has had its own evening made for it) */ for (const l of w.lamps) l.lit = true; w.complete = true; w.completeT = 99; }
  freePlay(i: number) { void this.begin(i, true); }
  restart() { void this.begin(this.index, this.mode === 'free'); }
  next() { if (this.index + 1 < LEVELS.length) void this.begin(this.index + 1); else this.toTitle(); }
  async toTitle() { if (this.mode === 'loading') return; const my = ++this.flow; this.bare(false); this.mode = 'loading'; this.paused = false; this.ui.clear(); this.audio.pause(false); this.fadeTo = 1; this.fadeRate = 2.4; this.input.release(); await pause(520); if (my !== this.flow) return; try { const k = (k: number) => this.ui.loading(0.1 + 0.9 * k); k(0); if (!(await this.setUp(this.titleLevel(), this.progress.finished, k))) return; this.unseen(); } catch (e) { console.error(e); this.trouble('broken', e); return; } this.mode = 'title'; this.ui.loading(null); this.audio.scene('title'); this.ui.title(); this.fadeTo = 0; this.fadeRate = 1; }
  /** Nothing printed over the picture: for looking at it, or for taking it along. The sea goes on, the moon can be moved and the world turned; a tap, or somebody speaking, brings everything back. */
  bared = false;
  bare(on = !this.bared) { if (on === this.bared || (on && (!this.inPlay || this.paused))) return; this.bared = on; this.ui.bare?.(on); }
  alone() { this.resume(); this.bare(true); }
  pause() { if (!this.inPlay || this.paused) return; this.bare(false); this.paused = true; this.input.release(); this.hands.dragEnd(); this.audio.pause(true); this.ui.pause(true); }
  resume() { if (!this.paused || this.lost) return; this.paused = false; this.audio.pause(false); this.ui.pause(false); this.lastT = 0; }
  erase() { this.save.progress = fresh(); store(this.save); void this.toTitle(); }
  set<K extends keyof Settings>(k: K, v: Settings[K]) { this.settings[k] = v; store(this.save); this.applySettings(); }
  sound(k: UiSound) { this.audio.ui(k); }
  distance(u: number) { this.finale?.distance(u); }
  near(k: number) { this.world.setNear(k); this.guide.progress(5); }
  selectWalker(id: string) { const i = this.world.walkers.findIndex((w) => w.id === id); if (i < 0) return; if (this.world.active === i) return this.guide.showing ? undefined : this.findHer(); /* (she is already the one: then it is a wish to see her) */ this.hands.forget(); this.world.active = i; }
  hint() { this.guide.ask(); }
  /** Turn the world until this lamp is in view and make it glint. */
  findLamp(id: string) { const at = this.world.entityAt(id); if (!at || this.hands.aside) return; this.dir.find(this.world, at); this.r.fx.beckon = id; }
  /** The sign that stands for a lamp out of sight was pressed: it means the lamp. */
  goTo(id: string) { if (!this.hands.aside) this.hands.go(id); }
  /** Turn the view until the moon is in the picture. */
  findMoon() { if (!this.hands.aside) this.dir.findMoon(this.world); }
  /** Turn the view back to the one the player is with. */
  findHer() { if (!this.hands.aside) this.dir.findHer(this.world); }
  /** Asked anew every time: an embedding page may allow it or not, and Escape leaves it without asking anybody. A refusal is no fault; the window simply stays as it is. */
  get full(): Host['full'] {
    const d = document as Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?(): void }, e = d.documentElement as HTMLElement & { webkitRequestFullscreen?(): void }; if (!(d.fullscreenEnabled ?? d.webkitFullscreenEnabled) || !(e.requestFullscreen ?? e.webkitRequestFullscreen)) return null; const on = !!(d.fullscreenElement ?? d.webkitFullscreenElement);
    return { on, toggle: () => { try { const p = on ? (d.exitFullscreen ?? d.webkitExitFullscreen)?.call(d) : e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen!(); (p as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* not here */ } } };
  }
  private applySettings() { const s = this.settings, calm = s.motion === 'calm' || this.still.matches; this.audio.volumes(s.music, s.sound); this.dir.calm = calm; (this.r.fx as { calm?: boolean }).calm = calm; this.plate.apply(); }

  private get vh() { return this.canvas.clientHeight || innerHeight; }
  private get vw() { return this.canvas.clientWidth || innerWidth; }
  // ------------------------------------------------------------ the loop
  frame = (now: number) => {
    requestAnimationFrame(this.frame); const raw = this.lastT ? (now - this.lastT) / 1000 : 1 / 60, first = !this.lastT; this.lastT = now; if (raw <= 0.0005) return; if (!first) this.plate.tick(raw, !!this.world && !this.busyLoading && !this.lost); this.tick(Math.min(raw, 0.1));
  };
  /** One rendered frame. Public so tests can drive the game without a clock. Every part is run on its own: a gamepad, a sound card or a prompt that fails must not take the picture with it. */
  tick(dt: number) {
    if (!(this.vw > 1 && this.vh > 1)) return; /* folded away by whoever shows the page: a picture of no width has no middle, and the eye would never find back from there */ this.time += dt; this.guard('input', () => this.input.poll(this.paused || this.ui.busy() || this.mode === 'title' || this.mode === 'complete')); const w = this.world; if (!w || this.busyLoading) { this.fade = damp2(this.fade, this.fadeTo, this.fadeRate, dt); return; }
    const live = !this.paused && this.mode !== 'loading', H = this.hands, play = this.inPlay;
    if (live) {
      this.guard('hands', () => H.hold(dt)); if (this.mode === 'title') this.attract(dt); this.guard('finale', () => this.finale?.update(dt)); if (this.mode === 'free') this.guard('finale', () => { if (w.def.flora) Finale.again(w, dt); Finale.hold(this); }); this.acc = Math.min(this.acc + dt, STEP * 4); let n = 0; while (this.acc >= STEP && n < 4) { this.acc -= STEP; n++; this.guard('world', () => H.step(w)); this.drain(); }
      if (this.mode === 'play' && !w.complete) this.stats.secs += dt; this.dir.still = H.dragging ? H.idle : 0; this.dir.pointed = H['atT']; this.guard('director', () => this.dir.update(w, dt, H.steering && play)); for (const s of this.sleepers.slice()) if ((s.t -= dt) <= 0) { this.sleepers.splice(this.sleepers.indexOf(s), 1); s.f(); }
    }
    this.guard('guide', () => this.guide.update(live ? dt : 0));
    const moving = H.moving, rings = this.settings.rings; this.r.planet.pull = damp(this.r.planet.pull, this.mode === 'title' || rings === 'never' ? 0 : rings === 'always' ? 0.8 : moving && play ? 1 : 0, moving ? 5 : 1.4, dt); this.pulse = damp(this.pulse, moving && this.mode !== 'title' ? 1 : 0, 4, dt);
    this.fade = damp2(this.fade, this.fadeTo, this.fadeRate, dt);
    this.guard('plate', () => this.plate.size(this.vw, this.vh));
    { const t = this.mode === 'title' ? 1 : 0; this.aside = this.busyLoading ? t : damp(this.aside, t, 1.1, dt); if (this.aside > 1e-3) this.hung_ = this.besideWord(); const [x, y, back] = this.hung_; H.steady(dt); this.cam.shift = [x * this.aside, y * this.aside + this.dir.drop]; this.cam.back = 1 + (back - 1) * this.aside; } this.cam.update(this.vw / Math.max(1, this.vh), this.vh); if (live) this.guard('hands', () => H.seat(dt));
    if (!this.lost) { this.guard('clock', () => this.plate.begin()); this.guard('picture', () => H.drawn(w, () => this.r.render(w, this.cam, { dt: live ? dt : 0, time: this.time, fade: this.fade, pulse: this.pulse }))); this.guard('clock', () => this.plate.end()); }
    this.guard('sound', () => {
      const f = this.cam.focus, tide = P2(dot(w.moon.dir, f)); let surf = 0; { const v = w.water.vel, c = this.focusCells(f); for (const q of c) surf += Math.hypot(v[q * 3], v[q * 3 + 1], v[q * 3 + 2]); surf /= Math.max(1, c.length); }
      this.audio.frame({ right: this.cam.right, dt, time: this.time, world: w, focus: f, zoom: this.cam.zoom, dragging: moving, moonSpeed: H.speed, tide, surf, ending: this.finale?.progress ?? 0, talking: this.guide.speaking });
    });
    // Ten times a second is enough for the marks along the edges. What hangs on the scene itself, a name or the way to the moon, moves with it.
    this.guard('interface', () => { const name = H.point(dt), away = play ? H.away() : null, her = play ? H.strayed() : null, ahead = play ? H.ahead() : null, lead = play && !H.dragging ? this.guide.lead() : null, hung = !!name || !!away || !!her || !!ahead || !!lead; if ((this.hudT -= dt) <= 0 || hung || this.hung) { this.hudT = 0.1; this.hung = hung; if (play) this.ui.hud({ ...this.hud(name, away), herAway: her, ahead, lead }); } });
  }
  private hung_: [number, number, number] = [0, 0, 1];
  /** On the title the world hangs beside the word, or above it: as large as the window allows, and clear of it with all that stands on its rim. How far the picture is moved for that, and how far the eye steps back. */
  private besideWord(): [number, number, number] {
    const c = this.cam, W = this.vw, H = Math.max(1, this.vh), as = W / H, wide = as > 1.05, q = this.ui.room?.() ?? { left: wide ? W * 0.48 : 0, right: W, top: 0, bottom: wide ? H : H * 0.6 }, l = c.lay(c, as, 1), D = l.h / l.ty, ez = dot(l.eye, l.dir) - D, RIM = 1.13, CLEAR = 32;
    // px it would like to measure from the middle to the shore, and the most there is room for
    const like = (H / 2) * (R / (l.ty * Math.sqrt((ez + D * (1 + (wide ? clamp(0.56 - 0.22 * as, 0.14, 0.33) : 0.1))) ** 2 - R * R))), roof = wide ? 0 : Math.min(0.075 * H, 60), most = wide ? (q.right - q.left - CLEAR) / (RIM + 1.18 - 0.24 * smooth(1.1, 1.45, as)) /* (a wide window may cut a little off her far side; a square one has nothing else to show) */ : (q.bottom - CLEAR - roof) / (2 * RIM), r = Math.max(24, Math.min(like, most));
    const x = wide ? Math.max(0.735 * W, q.left + CLEAR + RIM * r) : W / 2, y = wide ? H * 0.525 : clamp(roof + (q.bottom - CLEAR - roof) * 0.54, roof + RIM * r, q.bottom - CLEAR - RIM * r), back = (Math.hypot((R * H) / (2 * l.ty * r), R) - ez) / D, o = c.lay(c, as, back);
    return [o.ox - ((2 * x) / W - 1), o.oy - (1 - (2 * y) / H), back];
  }
  private cells: number[] = []; private cellsAt: V3 = [0, 0, 0];
  /** A sprinkling of cells round the focus, to hear how rough the water is there. */
  private focusCells(f: V3) { if (angle(f, this.cellsAt) > 0.08 || !this.cells.length) { this.cellsAt = f; this.cells = []; const x = tangent([0.3, 1, 0.1], f), y = cross(f, x); for (let i = 0; i < 48; i++) { const a = i * 2.4, r = 0.32 * Math.sqrt((i + 0.5) / 48), d = norm([0, 1, 2].map((k) => f[k] + (x[k] * Math.cos(a) + y[k] * Math.sin(a)) * r) as V3); this.cells.push(cellAt(d)); } } return this.cells; }
  /** Behind the title: she hangs in the clear sky beside the planet, and comes and goes as the word says. Where the window leaves her no room beside it she hangs higher, so that all of her is in the picture. */
  private astray = false;
  private attract(dt: number) {
    const w = this.world, t = this.time, c = this.cam, K = 1.44, o = c.see([0, 0, 0]), ball = (R * c.proj[5]) / Math.sqrt(Math.max(1, o[2] * o[2] - R * R)), d = this.r.disc(w, c).r + 0.05, room = (1 - o[0]) * c.aspect - d, up = Math.acos(clamp(room / (K * ball), 0, 1)), low = up > 0.66 ? up : 0.66, high = Math.max(low, Math.asin(clamp((1 - o[1] - d) / (K * ball), 0, 1)) - 0.02); // (on the first frame the camera is not there yet, and `up` is no number)
    w.moon.nearTarget = w.recede ? 0 : 0.42 - 0.4 * Math.cos(t * 0.21); const home = this.r.beside(w, c, Math.min(high, low + 0.11 + 0.11 * Math.sin(t * 0.13)) || 0.8, K), far = angle(w.moon.dir, home); if (this.hands.dragging) this.astray = true; else if (this.astray && far > 0.08) w.steer(slerp(w.moon.dir, home, 0.05 / far)); /* (somebody has played with her: she takes her time going back) */ else { this.astray = false; w.steer(home); } this.dir.zoom = 0; this.dir.yaw += (this.dir.calm ? 0 : 0.012) * dt;
  }
  private drain() {
    const w = this.world, ev = w.events; for (let i = 0; i < ev.length; i++) { const e = ev[i]; this.guard('picture of ' + e.type, () => this.r.event(e, w)); this.guard('sound of ' + e.type, () => this.audio.event(e, w, this.cam.focus)); if (this.mode === 'play') this.guard('story of ' + e.type, () => this.story(e)); } ev.length = 0;
  }
  private story(e: GameEvent) {
    const w = this.world;
    switch (e.type) {
      case 'say': this.bare(false); this.speech = this.ui.say(e.lines); break;
      case 'hint': this.guide.tell(e); break;
      case 'look': this.dir.lookAt(e.at, e.zoom ?? 0.45, e.secs ?? 3, e.tilt, e.id); if (e.id && !w.complete) { this.r.fx.beckon = null; this.r.fx.beckon = e.id; } break; // (what we are to look at shines, or a wheel among stones is one more stone)
      case 'light': this.guide.progress(); break;
      case 'douse': this.bare(false); /* (nothing goes out in silence) */ if (!this.guide.asked(e.id)) this.stats.douses++; /* (what the help has asked for is not held against anybody) */ break; case 'swim': if (w.t - (this.wet[e.who] ?? -99) > 8 && !this.guide.asked(e.who)) this.stats.swims++; this.wet[e.who] = w.t; break; /* (who bobs about in one wave has got wet once) */ case 'lantern-out': this.bare(false); break; case 'board': case 'freed': case 'sluice': this.guide.progress(); break;
      case 'complete': if (this.finale) { this.finale.start(); break; } void this.finish(w); break;
    }
  }
  /** Brings the plate before its time. */ private enough: (() => void) | null = null;
  private async finish(w: World) {
    const def = w.def, p = this.progress; p.done[def.id] = { ...this.stats }; /* this time, not the best one: it is no race, and the almanac tells what happened */ p.unlocked = Math.max(p.unlocked, Math.min(LEVELS.length - 1, this.index + 1)); p.last = Math.min(LEVELS.length - 1, this.index + 1); store(this.save);
    // Last lamp; whoever has somewhere to go goes there; the camera comes down beside her (the director does that by himself); what is still to be said is said; the last line stands
    // alone for a while; a breath; the plate. All of it in time that stops with the game: paused anywhere in here, it goes on from there.
    const here = () => this.world === w && this.mode === 'play', T = () => this.time; this.ui.hint(null); const t0 = T(); await this.sleep(0.7);
    for (let s: unknown = null; here() && (s !== this.speech || w.pending); ) {
      while (here() && (s !== this.speech || w.pending)) { await (s = this.speech); await this.sleep(0.12); }
      if (def.after?.length) for (let i = 0; i < 60 && here() && w.walkers.some((q) => q.goal || q.state === 'walk'); i++) await this.sleep(0.2);
      // (a line counts as spoken once it has been up for as long as it takes to read, two and a half seconds at least; then it has the picture to itself, by the game's clock and by that of the words, whichever is slower. Whoever has read and looked enough by then may press for the plate)
      const alone = Math.max(LAST_LINE, 4.6 - (T() - t0)) + (def.closing?.hold ?? 0); await Promise.race([Promise.all([this.sleep(alone), this.ui.rest(alone)]), new Promise<void>((f) => { this.enough = f; })]); this.enough = null;
    }
    while (here() && this.paused) await this.sleep(0.2); if (!here()) return; // (never on top of the pause menu)
    this.bare(false); this.mode = 'complete'; this.input.release(); this.hands.reset(); this.audio.scene('between', def); this.ui.complete(def, this.index === LEVELS.length - 1, p.done[def.id]);
  }
  /** The last chapter ends itself: called by the finale once the moon has gone. */
  async ended() { const p = this.progress; p.finished = true; p.done.perigee = { ...this.stats }; p.unlocked = LEVELS.length - 1; p.last = 0; store(this.save); this.mode = 'ending'; this.hands.reset(); this.audio.scene('ending'); await this.ui.ending(); await this.toTitle(); }
  say(lines: string[], opt?: { speaker?: 'moon' | 'ebba'; slow?: boolean }) { return (this.speech = this.ui.say(lines, opt)); }
  private hud(hover: HudState['hover'], moonAway: HudState['moonAway']): HudState {
    const w = this.world, m = w.moon, F = this.finale, H = this.hands;
    return { lamps: F?.phase === 'gone' || this.mode === 'free' /* (nothing to count) */ ? [] : w.lamps.slice(0, w.def.lamps.length).map((l, i) => ({ id: l.id, lit: l.lit, saved: !l.lit && w.saved(l), peril: this.r.fx.peril[i] })), walkers: H.walkers(), near: m.range[1] - m.range[0] > 0.01 && !F?.lockHud ? { value: m.nearTarget, min: m.range[0], max: m.range[1], mark: F?.phase === 'letgo' && F.taken > 0 ? 0 : this.guide.mark } : null,
      moonAway, hover, canHint: this.guide.canAsk, /* the setting silences what comes unasked, not an answer */ asking: this.guide.showing, waiting: w.walkers.some((x) => x.state === 'wait'), free: this.mode === 'free', paused: this.paused, done: this.mode === 'play' && w.complete, held: H.held };
  }
}
/** How much longer the last line has the picture to itself, once there has been time to read it, s. (To read it takes a second and a half longer than to write it, so this makes it nearly six seconds from the last word to the plate. It is mostly the best line of the chapter: the plate is to come when it has been felt, and not with it.) */
const LAST_LINE = 4.2;
const pause = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
const damp2 = (a: number, b: number, r: number, dt: number) => (a < b ? Math.min(b, a + r * dt) : Math.max(b, a - r * dt));
