// The shell: owns the loop, the flow between screens, and the wiring between world, eyes, ears and hands.
import { cellAt } from '../core/grid.ts';
import { V3, angle, clamp, cross, damp, dot, norm, rotate, tangent } from '../core/math.ts';
import { LEVELS } from '../levels/index.ts';
import { Camera } from '../render/camera.ts';
import type { Renderer } from '../render/renderer.ts';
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

type Mode = 'title' | 'loading' | 'play' | 'complete' | 'ending' | 'free';

export class Game implements Host {
  readonly levels: LevelDef[] = LEVELS; readonly cam = new Camera(); readonly dir = new Director(this.cam); readonly input: Input;
  world!: World; mode: Mode = 'loading'; index = 0; paused = false; time = 0;
  private acc = 0; private aside = 1; private lastT = 0; private fade = 1; private fadeTo = 1; private fadeRate = 1.6; private busyLoading = false; private token = 0;
  private pulse = 0; private hudT = 0; private stats = { secs: 0, douses: 0, swims: 0 }; private speech: Promise<void> = Promise.resolve();
  readonly hands: Hands; readonly guide: Guide; readonly plate: Plate;
  finale: Finale | null = null;

  constructor(readonly canvas: HTMLCanvasElement, readonly r: Renderer, readonly ui: Ui, readonly audio: Audio, private save: Save) {
    const H = (this.hands = new Hands(this)); this.guide = new Guide(this); this.plate = new Plate(this);
    this.input = new Input(canvas, {
      dragStart: () => H.dragStart(), drag: (dx, dy) => H.drag(dx, dy), dragEnd: () => H.dragEnd(), tap: (x, y) => H.tap(x, y), hover: (x, y) => H.hover(x, y), orbit: (dx, dy) => H.orbit(dx, dy), zoom: (f) => H.zoom(f),
      cycle: (d) => H.cycle(d), callTarget: () => H.callCycled(), walker: (i) => H.walker(i), hint: () => this.hint(), pause: () => (this.paused ? this.resume() : this.pause()),
    });
    this.input.enabled = () => this.inPlay && !this.paused && !this.ui.busy();
    addEventListener('visibilitychange', () => { if (document.hidden) { this.input.release(); this.audio.pause(true); if (this.mode === 'play') this.pause(); } else if (!this.paused) this.audio.pause(false); this.lastT = 0; });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.pause(); }); canvas.addEventListener('webglcontextrestored', () => location.reload());
    const wake = () => this.audio.unlock().catch(() => {}); for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, wake, { passive: true });
  }
  /** A chapter or a wander is on, whether or not it is paused. */
  get inPlay() { return this.mode === 'play' || this.mode === 'free'; }
  get device() { return this.input.last; }
  get settings() { return this.save.settings; }
  get progress() { return this.save.progress; }

  // ------------------------------------------------------------ flow
  async boot() { this.applySettings(); await this.stage(this.titleLevel(), this.progress.finished, (k) => this.ui.loading(0.2 + 0.8 * k)); this.mode = 'title'; this.ui.loading(null); this.audio.scene('title'); this.ui.title(); this.fadeTo = 0; this.fadeRate = 0.9; }
  private titleLevel() { return this.progress.finished ? LEVELS[LEVELS.length - 1] : LEVELS[Math.min(this.progress.last, LEVELS.length - 1)] ?? LEVELS[0]; }
  /** Build a world and its meshes in slices small enough to keep the page alive. */
  private async stage(def: LevelDef, after = false, onK?: (k: number) => void) {
    const my = ++this.token; this.busyLoading = true; this.finale = null; this.guide.reset(); this.hands.reset(); const breathe = () => new Promise<void>((f) => setTimeout(f, 0));
    await breathe(); const w = new World(def); this.cam.far = after ? 240 : 140; if (after) Finale.after(w); let t = performance.now();
    const old = this.world; this.world = w; old?.dispose(); this.r.quality = this.plate.quality();
    for (const k of this.r.load(w)) { if (performance.now() - t > 12) { onK?.(k); await breathe(); t = performance.now(); } if (my !== this.token) return false; }
    this.dir.reset(w); this.acc = 0; this.stats = { secs: 0, douses: 0, swims: 0 }; this.guide.reset(); if (def.id === 'perigee' && !after) this.finale = new Finale(this);
    this.busyLoading = false; this.lastT = 0; return true;
  }
  async begin(i: number, free = false) {
    if (this.mode === 'loading' && this.world && this.busyLoading) return; i = clamp(i, 0, LEVELS.length - 1); const def = LEVELS[i];
    this.mode = 'loading'; this.paused = false; this.index = i; this.ui.clear(); this.input.release(); this.hands.reset(); this.audio.scene('between'); this.audio.pause(false); this.fadeTo = 1; this.fadeRate = 2.6; await new Promise((f) => setTimeout(f, 480));
    const card = free ? Promise.resolve() : this.ui.card(def); const ok = await this.stage(def, free && def.id === 'perigee'); if (!ok) return; await card;
    this.progress.last = i; store(this.save); this.mode = free ? 'free' : 'play'; if (free) { this.finale = null; this.world.beats.length = 0; this.world.moon.range = [0, 1]; }
    this.audio.scene('chapter', def); this.ui.play(); this.fadeTo = 0; this.fadeRate = 1.1;
  }
  freePlay(i: number) { void this.begin(i, true); }
  restart() { void this.begin(this.index, this.mode === 'free'); }
  next() { if (this.index + 1 < LEVELS.length) void this.begin(this.index + 1); else this.toTitle(); }
  async toTitle() { this.mode = 'loading'; this.paused = false; this.ui.clear(); this.audio.pause(false); this.fadeTo = 1; this.fadeRate = 2.4; await new Promise((f) => setTimeout(f, 520)); if (!(await this.stage(this.titleLevel(), this.progress.finished))) return; this.mode = 'title'; this.audio.scene('title'); this.ui.title(); this.fadeTo = 0; this.fadeRate = 1; }
  pause() { if (this.mode !== 'play' && this.mode !== 'free') return; this.paused = true; this.input.release(); this.hands.reset(); this.audio.pause(true); this.ui.pause(true); }
  resume() { this.paused = false; this.audio.pause(false); this.ui.pause(false); this.lastT = 0; }
  erase() { this.save.progress = fresh(); store(this.save); void this.toTitle(); }
  set<K extends keyof Settings>(k: K, v: Settings[K]) { this.settings[k] = v; store(this.save); this.applySettings(); }
  sound(k: UiSound) { this.audio.ui(k); }
  near(k: number) { this.world.setNear(k); this.guide.progress(5); }
  selectWalker(id: string) { const i = this.world.walkers.findIndex((w) => w.id === id); if (i >= 0) this.world.active = i; }
  hint() { this.guide.ask(); }
  /** Turn the world until this lamp is in view and make it glint. */
  findLamp(id: string) { const at = this.world.entityAt(id); if (at) this.dir.lookAt(at, Math.max(this.dir.zoom, 0.3), 3); }
  /** Turn the view until the moon is in the picture. */
  findMoon() { this.dir.lookAt(this.world.moon.dir, 0, 2.5); }
  private applySettings() { const s = this.settings; this.audio.volumes(s.music, s.sound); this.dir.calm = s.motion === 'calm'; (this.r.fx as { calm?: boolean }).calm = s.motion === 'calm'; this.plate.apply(); }

  private get vh() { return this.canvas.clientHeight || innerHeight; }
  private get vw() { return this.canvas.clientWidth || innerWidth; }
  // ------------------------------------------------------------ the loop
  frame = (now: number) => {
    requestAnimationFrame(this.frame); const raw = this.lastT ? (now - this.lastT) / 1000 : 1 / 60; this.lastT = now; if (raw <= 0.0005) return; this.tick(Math.min(raw, 0.1), raw);
  };
  /** One rendered frame. Public so tests can drive the game without a clock. */
  tick(dt: number, raw = dt) {
    this.time += dt; this.input.poll(this.paused || this.ui.busy() || this.mode === 'title' || this.mode === 'complete'); const w = this.world; if (!w || this.busyLoading) { this.fade = damp2(this.fade, this.fadeTo, this.fadeRate, dt); return; }
    this.plate.tune(raw); const live = !this.paused && this.mode !== 'loading';
    if (live) { this.hands.hold(dt); if (this.mode === 'title') this.attract(dt); this.finale?.update(dt); this.acc = Math.min(this.acc + dt, STEP * 4); let n = 0; while (this.acc >= STEP && n < 4) { this.acc -= STEP; n++; w.step(); this.drain(); } if (this.mode === 'play' && !w.complete) this.stats.secs += dt; this.dir.update(w, dt, this.hands.steering); }
    this.guide.update(live ? dt : 0);
    const moving = this.hands.moving, rings = this.settings.rings; this.r.planet.pull = damp(this.r.planet.pull, this.mode === 'title' || rings === 'never' ? 0 : rings === 'always' ? 0.8 : moving && (this.mode === 'play' || this.mode === 'free') ? 1 : 0, moving ? 5 : 1.4, dt); this.pulse = damp(this.pulse, moving && this.mode !== 'title' ? 1 : 0, 4, dt);
    this.fade = damp2(this.fade, this.fadeTo, this.fadeRate, dt);
    this.plate.size(this.vw, this.vh);
    { const t = this.mode === 'title' ? 1 : 0, wide = this.vw / Math.max(1, this.vh) > 1.05; this.aside = this.busyLoading ? t : damp(this.aside, t, 1.1, dt); this.cam.shift = wide ? [-0.4 * this.aside, 0] : [0, -0.3 * this.aside]; this.cam.shift[1] += this.dir.drop; this.cam.back = 1 + (wide ? 0.16 : 0.1) * this.aside; } this.cam.update(this.vw / Math.max(1, this.vh));
    this.r.render(w, this.cam, { dt: live ? dt : 0, time: this.time, fade: this.fade, pulse: this.pulse });
    const f = this.cam.focus, tide = P2(dot(w.moon.dir, f)); let surf = 0; { const v = w.water.vel, c = this.focusCells(f); for (const q of c) surf += Math.hypot(v[q * 3], v[q * 3 + 1], v[q * 3 + 2]); surf /= Math.max(1, c.length); }
    this.audio.frame({ right: this.cam.right, dt, time: this.time, world: w, focus: f, zoom: this.cam.zoom, dragging: moving, moonSpeed: Math.hypot(...w.moon.vel), tide, surf, ending: this.finale?.progress ?? 0 });
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.1; if (this.mode === 'play' || this.mode === 'free') this.ui.hud(this.hud()); }
  }
  private cells: number[] = []; private cellsAt: V3 = [0, 0, 0];
  /** A sprinkling of cells round the focus, to hear how rough the water is there. */
  private focusCells(f: V3) { if (angle(f, this.cellsAt) > 0.08 || !this.cells.length) { this.cellsAt = f; this.cells = []; const x = tangent([0.3, 1, 0.1], f), y = cross(f, x); for (let i = 0; i < 48; i++) { const a = i * 2.4, r = 0.32 * Math.sqrt((i + 0.5) / 48), d = norm([0, 1, 2].map((k) => f[k] + (x[k] * Math.cos(a) + y[k] * Math.sin(a)) * r) as V3); this.cells.push(cellAt(d)); } } return this.cells; }
  private attract(dt: number) { const w = this.world, d = rotate(w.moon.target, norm([0.25, 1, 0.12]), 0.11 * dt); w.steer(d); this.dir.zoom = 0; this.dir.yaw += (this.dir.calm ? 0 : 0.012) * dt; }
  private drain() {
    const w = this.world, ev = w.events; for (let i = 0; i < ev.length; i++) { const e = ev[i]; this.r.event(e, w); this.audio.event(e, w, this.cam.focus); if (this.mode === 'play') this.story(e); } ev.length = 0;
  }
  private story(e: GameEvent) {
    const w = this.world;
    switch (e.type) {
      case 'say': this.speech = this.ui.say(e.lines); break;
      case 'hint': this.guide.tell(e); break;
      case 'look': this.dir.lookAt(e.at, e.zoom ?? 0.45, e.secs ?? 3); break;
      case 'light': this.guide.progress(); this.dir.nudge(); break;
      case 'douse': this.stats.douses++; break; case 'swim': this.stats.swims++; break; case 'board': case 'freed': case 'sluice': this.guide.progress(); break;
      case 'complete': if (this.finale) { this.finale.start(); break; } void this.finish(w); break;
    }
  }
  private async finish(w: World) {
    const def = w.def, p = this.progress, old = p.done[def.id]; p.done[def.id] = old && old.secs < this.stats.secs ? old : { ...this.stats }; p.unlocked = Math.max(p.unlocked, Math.min(LEVELS.length - 1, this.index + 1)); p.last = Math.min(LEVELS.length - 1, this.index + 1); store(this.save);
    this.ui.hint(null); await wait(700); for (let s: unknown = null; this.world === w && this.mode === 'play' && (s !== this.speech || w.pending); ) { await (s = this.speech); await wait(120); } await wait(700); if (this.world !== w || this.mode !== 'play') return; this.mode = 'complete'; this.input.release(); this.hands.reset(); this.audio.scene('between', def); this.ui.complete(def, this.index === LEVELS.length - 1);
  }
  /** The last chapter ends itself: called by the finale once the moon has gone. */
  async ended() { const p = this.progress; p.finished = true; p.done.perigee = { ...this.stats }; p.unlocked = LEVELS.length - 1; p.last = 0; store(this.save); this.mode = 'ending'; this.audio.scene('ending'); await this.ui.ending(); await this.toTitle(); }
  say(lines: string[], opt?: { speaker?: 'moon' | 'ebba'; slow?: boolean }) { return (this.speech = this.ui.say(lines, opt)); }
  private hud(): HudState {
    const w = this.world, m = w.moon, F = this.finale, H = this.hands;
    return { lamps: F?.phase === 'gone' ? [] : w.lamps.slice(0, w.def.lamps.length).map((l) => ({ id: l.id, lit: l.lit, saved: !l.lit && w.saved(l) })), walkers: H.walkers(), near: m.range[1] - m.range[0] > 0.01 && !F?.lockHud ? { value: m.nearTarget, min: m.range[0], max: m.range[1], mark: null } : null,
      moonAway: H.away(), hover: H.hoverLabel(), canHint: this.guide.canAsk && this.settings.hints, asking: this.guide.showing, waiting: w.walkers.some((x) => x.state === 'wait'), free: this.mode === 'free', paused: this.paused };
  }
}
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
const damp2 = (a: number, b: number, r: number, dt: number) => (a < b ? Math.min(b, a + r * dt) : Math.max(b, a - r * dt));
