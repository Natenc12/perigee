// The shell: owns the loop, the flow between screens, and the wiring between world, eyes, ears and hands.
import { R } from '../core/grid.ts';
import { DEG, V3, angle, clamp, cross, damp, dot, norm, project, rotate, scale, sat, tangent } from '../core/math.ts';
import { LEVELS } from '../levels/index.ts';
import { Camera } from '../render/camera.ts';
import { Quality, Renderer } from '../render/renderer.ts';
import type { GameEvent, LevelDef } from '../sim/types.ts';
import { P2 } from '../sim/water.ts';
import { STEP, World } from '../sim/world.ts';
import type { Audio, Host, HudState, Settings, Ui, UiSound } from './api.ts';
import { Director } from './director.ts';
import { Finale } from './finale.ts';
import { Input } from './input.ts';
import { Save, fresh, store } from './save.ts';

type Mode = 'title' | 'loading' | 'play' | 'complete' | 'ending' | 'free';
const NAMES: Record<string, string> = { ebba: 'Ebba', flora: 'Flora' };

export class Game implements Host {
  readonly levels: LevelDef[] = LEVELS; readonly cam = new Camera(); readonly dir = new Director(this.cam); readonly input: Input;
  world!: World; mode: Mode = 'loading'; index = 0; paused = false; time = 0;
  private acc = 0; private aside = 1; private lastT = 0; private fade = 1; private fadeTo = 1; private fadeRate = 1.6; private busyLoading = false; private token = 0;
  private dragging = false; private dragSign = 1; private dragIdle = 0; private pulse = 0; private hoverAt: { x: number; y: number } | null = null; private cycleId: string | null = null; private cycleT = 0; private hudT = 0; private lastTick = 0;
  private hintUntil: { until?: string; t: number } | null = null; private stats = { secs: 0, douses: 0, swims: 0 }; private sinceProgress = 0;
  private ghost: { steps: { moon?: V3; near?: number; target?: V3 }[]; i: number; t: number; dir: V3; a: number } | null = null; private emaDt = 1 / 60; private slow = 0; private good = 0; private speech: Promise<void> = Promise.resolve();
  finale: Finale | null = null;

  constructor(readonly canvas: HTMLCanvasElement, readonly r: Renderer, readonly ui: Ui, readonly audio: Audio, private save: Save) {
    this.input = new Input(canvas, {
      dragStart: () => { this.dragging = true; this.dragSign = dot(this.world.moon.dir, this.cam.dir) >= -0.1 ? 1 : -1; },
      drag: (dx, dy) => this.steer(dx * this.radPerPx(), -dy * this.radPerPx()), dragEnd: () => { this.dragging = false; },
      tap: (x, y) => this.tap(x, y), hover: (x, y) => { this.hoverAt = { x, y }; },
      orbit: (dx, dy) => this.dir.orbit(-dx * 0.006, dy * 0.004), zoom: (f) => { this.dir.zoomBy(f); this.finale?.zoomed(f); },
      cycle: (d) => this.cycle(d), callTarget: () => this.callCycled(), hint: () => this.hint(), pause: () => (this.paused ? this.resume() : this.pause()),
      walker: (i) => { const w = this.world.walkers; if (w.length > 1) this.selectWalker(w[i < 0 ? (this.world.active + 1) % w.length : Math.min(i, w.length - 1)].id); },
    });
    this.input.enabled = () => (this.mode === 'play' || this.mode === 'free') && !this.paused && !this.ui.busy();
    addEventListener('visibilitychange', () => { if (document.hidden) { this.input.release(); this.audio.pause(true); if (this.mode === 'play') this.pause(); } else if (!this.paused) this.audio.pause(false); this.lastT = 0; });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.pause(); }); canvas.addEventListener('webglcontextrestored', () => location.reload());
    const wake = () => this.audio.unlock().catch(() => {}); for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, wake, { passive: true });
  }
  get settings() { return this.save.settings; }
  get progress() { return this.save.progress; }

  // ------------------------------------------------------------ flow
  async boot() { this.applySettings(); await this.stage(this.titleLevel(), this.progress.finished, (k) => this.ui.loading(0.2 + 0.8 * k)); this.mode = 'title'; this.ui.loading(null); this.audio.scene('title'); this.ui.title(); this.fadeTo = 0; this.fadeRate = 0.9; }
  private titleLevel() { return this.progress.finished ? LEVELS[LEVELS.length - 1] : LEVELS[Math.min(this.progress.last, LEVELS.length - 1)] ?? LEVELS[0]; }
  /** Build a world and its meshes in slices small enough to keep the page alive. */
  private async stage(def: LevelDef, after = false, onK?: (k: number) => void) {
    const my = ++this.token; this.busyLoading = true; this.finale = null; this.ghost = null; this.cycleId = null; const breathe = () => new Promise<void>((f) => setTimeout(f, 0));
    await breathe(); const w = new World(def); this.cam.far = after ? 240 : 140; if (after) Finale.after(w); let t = performance.now();
    const old = this.world; this.world = w; old?.dispose(); this.r.quality = this.quality();
    for (const k of this.r.load(w)) { if (performance.now() - t > 12) { onK?.(k); await breathe(); t = performance.now(); } if (my !== this.token) return false; }
    this.dir.reset(w); this.acc = 0; this.stats = { secs: 0, douses: 0, swims: 0 }; this.sinceProgress = 0; this.hintUntil = null; if (def.id === 'perigee' && !after) this.finale = new Finale(this);
    this.busyLoading = false; this.lastT = 0; return true;
  }
  async begin(i: number, free = false) {
    if (this.mode === 'loading' && this.world && this.busyLoading) return; i = clamp(i, 0, LEVELS.length - 1); const def = LEVELS[i];
    this.mode = 'loading'; this.paused = false; this.index = i; this.ui.clear(); this.input.release(); this.dragging = false; this.audio.scene('between'); this.audio.pause(false); this.fadeTo = 1; this.fadeRate = 2.6; await new Promise((f) => setTimeout(f, 480));
    const card = free ? Promise.resolve() : this.ui.card(def); const ok = await this.stage(def, free && def.id === 'perigee'); if (!ok) return; await card;
    this.progress.last = i; store(this.save); this.mode = free ? 'free' : 'play'; if (free) { this.finale = null; this.world.beats.length = 0; this.world.moon.range = [0, 1]; }
    this.audio.scene('chapter', def); this.ui.play(); this.fadeTo = 0; this.fadeRate = 1.1;
  }
  freePlay(i: number) { void this.begin(i, true); }
  restart() { void this.begin(this.index, this.mode === 'free'); }
  next() { if (this.index + 1 < LEVELS.length) void this.begin(this.index + 1); else this.toTitle(); }
  async toTitle() { this.mode = 'loading'; this.paused = false; this.ui.clear(); this.audio.pause(false); this.fadeTo = 1; this.fadeRate = 2.4; await new Promise((f) => setTimeout(f, 520)); if (!(await this.stage(this.titleLevel(), this.progress.finished))) return; this.mode = 'title'; this.audio.scene('title'); this.ui.title(); this.fadeTo = 0; this.fadeRate = 1; }
  pause() { if (this.mode !== 'play' && this.mode !== 'free') return; this.paused = true; this.input.release(); this.dragging = false; this.audio.pause(true); this.ui.pause(true); }
  resume() { this.paused = false; this.audio.pause(false); this.ui.pause(false); this.lastT = 0; }
  erase() { this.save.progress = fresh(); store(this.save); void this.toTitle(); }
  set<K extends keyof Settings>(k: K, v: Settings[K]) { this.settings[k] = v; store(this.save); this.applySettings(); }
  sound(k: UiSound) { this.audio.ui(k); }
  near(k: number) { this.world.setNear(k); this.sinceProgress = Math.max(0, this.sinceProgress - 5); }
  selectWalker(id: string) { const i = this.world.walkers.findIndex((w) => w.id === id); if (i >= 0) this.world.active = i; }
  private applySettings() { const s = this.settings; this.audio.volumes(s.music, s.sound); this.dir.calm = s.motion === 'calm'; (this.r.fx as { calm?: boolean }).calm = s.motion === 'calm'; if (s.quality !== 'auto') this.r.scale = 1; this.r.quality = this.quality(); }
  private quality(): Quality { const q = this.settings.quality; if (q === 'high') return 2; if (q === 'medium') return 1; if (q === 'low') return 0; const small = Math.min(screen.width, screen.height) < 820 && matchMedia('(pointer: coarse)').matches; return small ? 1 : 2; }

  // ------------------------------------------------------------ hands
  private get vh() { return this.canvas.clientHeight || innerHeight; }
  private get vw() { return this.canvas.clientWidth || innerWidth; }
  /** Radians the moon turns per pixel, so that she keeps up with the finger when she is on the near side. */
  private radPerPx() { const f = 1 / this.cam.proj[5], depth = Math.max(12, this.cam.dist - this.world.moonR * 0.35); return clamp((2 * f * depth) / this.vh / this.world.moonR, 0.0016, 0.012) * 1.15; }
  steer(right: number, up: number) {
    if (this.finale?.locked) return;
    const w = this.world, s = this.dragSign; let d = w.moon.target; if (right) d = rotate(d, this.cam.top, right * s); if (up) d = rotate(d, this.cam.right, -up * s); w.steer(d); this.dragIdle = 0;
  }
  private ndc(x: number, y: number): [number, number] { const b = this.canvas.getBoundingClientRect(); return [((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2]; }
  /** What lies under a screen point: prefers things (projected distance) over ground. */
  private under(x: number, y: number): { id?: string; at: V3 | null } {
    const w = this.world, [nx, ny] = this.ndc(x, y), px = this.vw / 2, py = this.vh / 2, touch = this.input.last === 'touch'; let best: { id: string; at: V3 } | null = null, bd = touch ? 40 : 26;
    const t = (id: string, at: V3, h: number, k = 1) => { const c = scale(at, R + w.terrain.height(at) + h), p = project(this.cam.vp, c); if (p[2] <= 0) return; const v = norm([this.cam.eye[0] - c[0], this.cam.eye[1] - c[1], this.cam.eye[2] - c[2]]); if (dot(at, v) < -0.12) return; const d = Math.hypot((p[0] - nx) * px, (p[1] - ny) * py) / k; if (d < bd) { bd = d; best = { id, at }; } };
    for (const l of w.lamps) t(l.id, l.at, 0.35, l.kind === 'light' ? 1.8 : 1.15); for (const b of w.boats) if (!b.rider) t(b.id, b.at, 0.15, 1.2); for (const h of w.whales) if (!h.rider) t(h.id, h.at, 0.4, 1.9); for (const s of w.sluices) t(s.id, s.at, 0.3); if (w.hearth) t('hearth', w.hearth, 0.25, 0.8); if (w.def.finish) t('finish', w.def.finish.at, 0.2, 0.7);
    if (w.walkers.length > 1) for (const e of w.walkers) if (e !== w.walkers[w.active]) t('@' + e.id, e.pos, 0.3, 0.9);
    if (best) return best; return { at: this.surface(nx, ny) };
  }
  /** March the view ray against land and sea so a tap lands where it looks like it lands. */
  private surface(nx: number, ny: number): V3 | null {
    const d = this.cam.ray(nx, ny), e = this.cam.eye, b = dot(e, d), hi = R + 2.6, c = dot(e, e) - hi * hi, q = b * b - c; if (q < 0) return null; let s = -b - Math.sqrt(q); const w = this.world;
    for (let i = 0; i < 90; i++) { const p: V3 = [e[0] + d[0] * s, e[1] + d[1] * s, e[2] + d[2] * s], r = Math.hypot(...p), n: V3 = [p[0] / r, p[1] / r, p[2] / r], g = Math.max(w.terrain.height(n), w.water.surfaceAt(n)) + R, gap = r - g; if (gap < 0.02) return n; if (dot(p, d) > 0 && r > hi) return null; s += Math.max(0.03, gap * 0.45); }
    return null;
  }
  private tap(x: number, y: number) {
    if (this.finale?.running) return;
    const u = this.under(x, y); if (!u.at) return; if (u.id?.startsWith('@')) { this.selectWalker(u.id.slice(1)); this.audio.ui('tick'); return; }
    this.world.call(u.id ?? u.at); this.cycleId = null;
  }
  private targets(): { id: string; at: V3 }[] { const w = this.world, e = w.walkers[w.active]; const T = [...w.lamps.filter((l) => !l.lit || !e.flame), ...w.boats.filter((b) => !b.rider), ...w.whales.filter((b) => !b.rider), ...w.sluices, ...(w.hearth && !e.flame ? [{ id: 'hearth', at: w.hearth }] : []), ...(w.def.finish ? [{ id: 'finish', at: w.def.finish.at }] : [])]; return T.sort((a, b) => angle(a.at, e.pos) - angle(b.at, e.pos)); }
  private cycle(d: number) { const T = this.targets(); if (!T.length) return; const i = T.findIndex((t) => t.id === this.cycleId); this.cycleId = T[(i < 0 ? (d > 0 ? 0 : T.length - 1) : i + d + T.length) % T.length].id; this.cycleT = 6; const at = this.world.entityAt(this.cycleId)!; this.dir.lookAt(at, Math.min(this.dir.zoom, 0.4), 1.6); this.audio.ui('move'); }
  private callCycled() { if (this.finale?.running) return; if (!this.cycleId || !this.targets().some((t) => t.id === this.cycleId)) this.cycleId = this.targets()[0]?.id ?? null; if (this.cycleId) { this.world.call(this.cycleId); this.cycleT = 3; } }
  private label(id: string) { const w = this.world, l = w.lamps.find((x) => x.id === id); if (l) return l.kind === 'light' ? 'The lighthouse' : l.lit ? 'Lit' : 'Lamp'; if (id === 'hearth') return 'Home fire'; if (id === 'finish') return 'Here'; if (id.startsWith('@')) return NAMES[id.slice(1)] ?? ''; if (w.boats.some((b) => b.id === id)) return 'Boat'; if (w.whales.some((b) => b.id === id)) return 'Whale'; if (w.sluices.some((b) => b.id === id)) return 'Sluice'; return ''; }

  /** A ghost of the moon acts out the next few moves of the chapter's own solution. */
  hint() {
    if (this.mode !== 'play' || this.ghost) return; const w = this.world, seg: { moon?: V3; near?: number; target?: V3 }[] = []; let m: V3 | undefined, n: number | undefined, found = false;
    for (const s of w.def.solution) {
      if ('moon' in s) { m = s.moon; seg.push({ moon: m }); } else if ('near' in s) { n = s.near as number; seg.push({ near: n }); }
      else { const id = 'call' in s ? (typeof s.call === 'string' ? s.call : undefined) : 'until' in s && s.until.startsWith('lit:') ? s.until.slice(4) : undefined; const l = id && w.lamps.find((x) => x.id === id); if ('call' in s && !l) { const at = typeof s.call === 'string' ? w.entityAt(s.call) : s.call; if (at) seg.push({ target: at }); } if (l) { if (l.lit) { seg.length = 0; if (m) seg.push({ moon: m }); if (n !== undefined) seg.push({ near: n }); } else { seg.push({ target: l.at }); found = true; if ('until' in s || ('wait' in s && s.wait)) break; } } }
    }
    if (!seg.length || (!found && !w.def.finish)) return; this.ghost = { steps: seg.slice(-9), i: 0, t: 0, dir: w.moon.dir, a: 0 }; this.sinceProgress = 0; this.audio.ui('open');
  }
  private stepGhost(dt: number) {
    const g = this.ghost; this.r.ghost = null; if (!g) return; const s = g.steps[g.i]; g.t += dt;
    if (!s) { g.a = damp(g.a, 0, 4, dt); if (g.a < 0.03) this.ghost = null; else this.r.ghost = { dir: g.dir, a: g.a }; return; }
    g.a = damp(g.a, 1, 3, dt); let done = g.t > 1.6; if (s.moon) { g.dir = rotTo(g.dir, s.moon, 1.1 * dt); done = angle(g.dir, s.moon) < 0.01 && g.t > 1; } if (s.target) { this.r.ghostTarget = s.target; } else this.r.ghostTarget = null; if (s.near !== undefined) done = g.t > 1;
    if (done) { g.i++; g.t = 0; } this.r.ghost = { dir: g.dir, a: g.a }; if (g.i >= g.steps.length) this.r.ghostTarget = null;
  }

  // ------------------------------------------------------------ the loop
  frame = (now: number) => {
    requestAnimationFrame(this.frame); const raw = this.lastT ? (now - this.lastT) / 1000 : 1 / 60; this.lastT = now; if (raw <= 0.0005) return; this.tick(Math.min(raw, 0.1), raw);
  };
  /** One rendered frame. Public so tests can drive the game without a clock. */
  tick(dt: number, raw = dt) {
    this.time += dt; this.input.poll(this.paused || this.ui.busy() || this.mode === 'title' || this.mode === 'complete'); const w = this.world; if (!w || this.busyLoading) { this.fade = damp2(this.fade, this.fadeTo, this.fadeRate, dt); return; }
    this.tune(raw); const live = !this.paused && this.mode !== 'loading';
    if (live) { this.hold(dt); if (this.mode === 'title') this.attract(dt); this.finale?.update(dt); this.acc = Math.min(this.acc + dt, STEP * 4); let n = 0; while (this.acc >= STEP && n < 4) { this.acc -= STEP; n++; w.step(); this.drain(); } this.lastTick = n; if (this.mode === 'play' && !w.complete) this.stats.secs += dt; this.dir.update(w, dt, this.dragging || Math.hypot(this.input.moon.x, this.input.moon.y) > 0.1); }
    this.dragIdle += dt; this.sinceProgress += dt; this.stepGhost(dt); this.checkHint(dt);
    const moving = this.dragging || this.dragIdle < 0.35, rings = this.settings.rings; this.r.planet.pull = damp(this.r.planet.pull, this.mode === 'title' || rings === 'never' ? 0 : rings === 'always' ? 0.8 : moving && (this.mode === 'play' || this.mode === 'free') ? 1 : 0, moving ? 5 : 1.4, dt); this.pulse = damp(this.pulse, moving && this.mode !== 'title' ? 1 : 0, 4, dt);
    this.fade = damp2(this.fade, this.fadeTo, this.fadeRate, dt);
    const dpr = devicePixelRatio || 1; this.r.plate = this.r.quality > 1 && dpr < 1.4 ? 1.45 : 1; this.r.resize(this.vw, this.vh, Math.min(dpr, this.r.quality > 1 ? 2 : 1.75));
    { const t = this.mode === 'title' ? 1 : 0, wide = this.vw / Math.max(1, this.vh) > 1.05; this.aside = this.busyLoading ? t : damp(this.aside, t, 1.1, dt); this.cam.shift = wide ? [-0.4 * this.aside, 0] : [0, -0.3 * this.aside]; this.cam.shift[1] += this.dir.drop; this.cam.back = 1 + (wide ? 0.16 : 0.1) * this.aside; } this.cam.update(this.vw / Math.max(1, this.vh));
    this.r.render(w, this.cam, { dt: live ? dt : 0, time: this.time, fade: this.fade, pulse: this.pulse });
    const f = this.cam.focus, tide = P2(dot(w.moon.dir, f)); let surf = 0; { const v = w.water.vel, c = this.focusCells(f); for (const q of c) surf += Math.hypot(v[q * 3], v[q * 3 + 1], v[q * 3 + 2]); surf /= Math.max(1, c.length); }
    this.audio.frame({ right: this.cam.right, dt, time: this.time, world: w, focus: f, zoom: this.cam.zoom, dragging: moving, moonSpeed: Math.hypot(...w.moon.vel), tide, surf, ending: this.finale?.progress ?? 0 });
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.1; if (this.mode === 'play' || this.mode === 'free') this.ui.hud(this.hud()); }
  }
  private cells: number[] = []; private cellsAt: V3 = [0, 0, 0];
  private focusCells(f: V3) { if (angle(f, this.cellsAt) > 0.08 || !this.cells.length) { this.cellsAt = f; this.cells = []; const x = tangent([0.3, 1, 0.1], f), y = cross(f, x); for (let i = 0; i < 48; i++) { const a = i * 2.4, r = 0.32 * Math.sqrt((i + 0.5) / 48), d = norm([0, 1, 2].map((k) => f[k] + (x[k] * Math.cos(a) + y[k] * Math.sin(a)) * r) as V3); this.cells.push(this.cellOf(d)); } } return this.cells; }
  private cellOf(d: V3) { return cellAt(d); }
  private hold(dt: number) {
    const i = this.input, m = Math.hypot(i.moon.x, i.moon.y); if ((this.mode === 'play' || this.mode === 'free') && m > 0.02) { if (this.dragIdle > 0.3) this.dragSign = dot(this.world.moon.dir, this.cam.dir) >= -0.1 ? 1 : -1; this.steer(i.moon.x * 1.15 * dt, i.moon.y * 1.15 * dt); }
    if (i.cam.x || i.cam.y) this.dir.orbit(i.cam.x * 1.5 * dt, -i.cam.y * 0.9 * dt); if (i.zoomAxis) { const f = Math.exp(i.zoomAxis * dt * 1.6); this.dir.zoomBy(f); this.finale?.zoomed(f); } if (i.near) this.near(this.world.moon.nearTarget + i.near * dt * 0.6); this.cycleT -= dt;
  }
  private attract(dt: number) { const w = this.world, d = rotate(w.moon.target, norm([0.25, 1, 0.12]), 0.11 * dt); w.steer(d); this.dir.zoom = 0; this.dir.yaw += (this.dir.calm ? 0 : 0.012) * dt; }
  private drain() {
    const w = this.world, ev = w.events; for (let i = 0; i < ev.length; i++) { const e = ev[i]; this.r.event(e, w); this.audio.event(e, w, this.cam.focus); if (this.mode === 'play') this.story(e); } ev.length = 0;
  }
  private story(e: GameEvent) {
    const w = this.world;
    switch (e.type) {
      case 'say': this.speech = this.ui.say(e.lines); break;
      case 'hint': if (this.settings.hints) { this.ui.hint(e.text); this.hintUntil = { until: e.until, t: 0 }; this.r.fx.pointing = /\blamp\b/i.test(e.text); } break;
      case 'look': this.dir.lookAt(e.at, e.zoom ?? 0.45, e.secs ?? 3); break;
      case 'light': this.sinceProgress = 0; this.dir.nudge(); break;
      case 'douse': this.stats.douses++; break; case 'swim': this.stats.swims++; break; case 'board': case 'freed': case 'sluice': this.sinceProgress = 0; break;
      case 'complete': if (this.finale) { this.finale.start(); break; } void this.finish(w); break;
    }
  }
  private async finish(w: World) {
    const def = w.def, p = this.progress, old = p.done[def.id]; p.done[def.id] = old && old.secs < this.stats.secs ? old : { ...this.stats }; p.unlocked = Math.max(p.unlocked, Math.min(LEVELS.length - 1, this.index + 1)); p.last = Math.min(LEVELS.length - 1, this.index + 1); store(this.save);
    this.ui.hint(null); await wait(700); for (let s: unknown = null; this.world === w && this.mode === 'play' && (s !== this.speech || w.pending); ) { await (s = this.speech); await wait(120); } await wait(700); if (this.world !== w || this.mode !== 'play') return; this.mode = 'complete'; this.input.release(); this.dragging = false; this.audio.scene('between', def); this.ui.complete(def, this.index === LEVELS.length - 1);
  }
  /** The last chapter ends itself: called by the finale once the moon has gone. */
  async ended() { const p = this.progress; p.finished = true; p.done.perigee = { ...this.stats }; p.unlocked = LEVELS.length - 1; p.last = 0; store(this.save); this.mode = 'ending'; this.audio.scene('ending'); await this.ui.ending(); await this.toTitle(); }
  say(lines: string[], opt?: { speaker?: 'moon' | 'ebba'; slow?: boolean }) { return (this.speech = this.ui.say(lines, opt)); }
  private checkHint(dt: number) {
    const h = this.hintUntil; if (!h) return; h.t += dt; const u = h.until ?? 'seconds:7', w = this.world; if ((u.startsWith('seconds:') && h.t > +u.slice(8)) || (h.t > 0.8 && w.has(u)) || (u === 'moved' && h.t > 1 && this.dragIdle < 0.3 && this.dragging)) { this.ui.hint(null); this.hintUntil = null; this.r.fx.pointing = false; }
  }
  private hud(): HudState {
    const w = this.world, m = w.moon, mp = scale(m.dir, w.moonR), p = project(this.cam.vp, mp); let away: HudState['moonAway'] = null; const out = Math.max(Math.abs(p[0]), Math.abs(p[1])); if (!this.finale?.locked && (p[2] <= 0 || out > 1.02)) { const x = dot(mp, this.cam.right), y = dot(mp, this.cam.top), l = Math.hypot(x, y) || 1; away = { x: x / l, y: -y / l }; }
    let hover: HudState['hover'] = null; const cyc = this.cycleT > 0 && this.cycleId ? this.world.entityAt(this.cycleId) : null; if (cyc && this.cycleId) { const q = project(this.cam.vp, scale(cyc, R + w.terrain.height(cyc) + 0.9)); hover = { x: ((q[0] + 1) / 2) * this.vw, y: ((1 - q[1]) / 2) * this.vh, text: this.label(this.cycleId) }; }
    else if (this.hoverAt && this.input.last === 'mouse' && !this.dragging && !this.paused) { const u = this.under(this.hoverAt.x, this.hoverAt.y); if (u.id) hover = { x: this.hoverAt.x, y: this.hoverAt.y, text: this.label(u.id) }; this.canvas.style.cursor = u.id ? 'pointer' : 'grab'; } if (this.dragging) this.canvas.style.cursor = 'grabbing';
    return { lamps: this.finale?.phase === 'gone' ? [] : w.lamps.slice(0, w.def.lamps.length).map((l) => ({ id: l.id, lit: l.lit })), walkers: this.finale?.running ? [] : w.walkers.map((x, i) => ({ id: x.id, name: NAMES[x.id] ?? x.id, flame: x.flame, active: i === w.active })), near: m.range[1] - m.range[0] > 0.01 && !this.finale?.lockHud ? { value: m.nearTarget, min: m.range[0], max: m.range[1] } : null, moonAway: away, hover, canHint: this.mode === 'play' && !this.finale?.running && this.settings.hints && this.sinceProgress > 20 && !this.ghost, free: this.mode === 'free', paused: this.paused };
  }
  /** Auto quality: shed resolution before frames. */
  private stalls = 0;
  private tune(raw: number) {
    if (this.settings.quality !== 'auto') return; if (raw > 0.25) { if (++this.stalls < 3) return; raw = 0.25; } else this.stalls = 0; // one long frame is a hiccup; three are a slow machine
    this.emaDt += (raw - this.emaDt) * 0.05; if (this.emaDt > 1 / 48) { this.slow += raw; this.good = 0; } else { this.slow = Math.max(0, this.slow - raw * 0.5); this.good += raw; }
    if (this.slow > 1.2 && this.r.scale > 0.5) { this.r.scale = Math.max(0.5, this.r.scale * 0.84); this.slow = 0; this.emaDt = 1 / 60; } else if (this.good > 14 && this.r.scale < 1 && this.emaDt < 1 / 57) { this.r.scale = Math.min(1, this.r.scale * 1.1); this.good = 0; }
  }
}
import { cellAt } from '../core/grid.ts';
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
const damp2 = (a: number, b: number, r: number, dt: number) => (a < b ? Math.min(b, a + r * dt) : Math.max(b, a - r * dt));
const rotTo = (a: V3, b: V3, max: number): V3 => { const w = angle(a, b); if (w <= max) return b; const ax = cross(a, b), l = Math.hypot(...ax); return norm(rotate(a, l < 1e-6 ? tangent([0, 1, 0], a) : scale(ax, 1 / l), max)); };
void DEG; void sat;
