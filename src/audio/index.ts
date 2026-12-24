// The ears of the game. One desk, one bank of home-made instruments, one song at a time, the sea underneath, and the moon herself, who hums when she moves.
import { angle, clamp, cross, dot, norm, smooth, type V3 } from '../core/math.ts';
import type { Audio, AudioFrame, UiSound } from '../game/api.ts';
import type { GameEvent, LevelDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { Bank, bodyJob } from './bank.ts';
import { Desk } from './desk.ts';
import { Field } from './field.ts';
import { Hands, Player, type NoteLog } from './player.ts';
import { between, RELEASE, songFor, TITLE, type Song } from './score.ts';
import { Sea } from './sea.ts';
import { Fx } from './sfx.ts';
import { Rim, warm, type Kit } from './voices.ts';

type Scene = 'title' | 'chapter' | 'between' | 'ending';
const PLAIN: V3 = [0, 1, 0];
/** Nothing here has anything to say above sixteen kilohertz, and every string, wave and filter costs by the sample. */ export const RATE = 32000;
/** For small machines: a duller edge on the ice and the glass, two thirds of the work again. */ export const RATE_LITE = 24000;
/** Everything that makes sound, on any kind of context: the game runs it live, the tests run it offline. */
export class Engine {
  readonly desk: Desk; readonly hands: Hands; readonly sea: Sea; readonly fx: Fx; readonly field: Field; private kit: Kit; private world: World | null = null; private stale = false; private held = false; private ghost: Rim | null = null; private talk = 0; player: Player | null = null; private old: Player[] = []; private slots: (string | null)[] = []; private rims: Rim[] = []; private tone = -1; private toneAt = 0; private hum = 0; private hand = 0; private tired = 0; private f: AudioFrame | null = null; private right: V3 | null = [1, 0, 0]; private key = 0; private shaded = 0; private warming = true; private opened = false; private rimDry: GainNode; private rimWet: GainNode; private toldDry: GainNode; private toldWet: GainNode; private lastTick = 0;
  /** `lite`: a shorter room and fewer hands, for phones. */
  constructor(readonly ctx: BaseAudioContext, readonly bank: Bank, lite = false) {
    this.desk = new Desk(ctx); this.hands = new Hands(this.desk, bank, lite ? 26 : 44); this.kit = { bank, bodies: new Map(), shelf: new Map(), warmed: 0, lite }; this.sea = new Sea(this.desk, bank); this.fx = new Fx(this.desk, bank, this.hands, () => this.player); this.field = new Field(this.desk, this.kit, this.hands, this.fx);
    this.rimDry = ctx.createGain(); this.rimDry.connect(this.desk.musicDry); this.rimWet = ctx.createGain(); this.rimWet.connect(this.desk.musicWet); this.toldDry = ctx.createGain(); this.toldDry.connect(this.desk.sfxDry); this.toldWet = ctx.createGain(); this.toldWet.connect(this.desk.sfxWet); // (an answer is not music: it is there with the music turned off)
    const sr = ctx.sampleRate; bank.sounds(['drift', 'pink'], -2); bank.special('@viola', () => bodyJob(sr, 1.25, 0), -1); bank.special('@cello', () => bodyJob(sr, 1.9, 0), -1); bank.special('@keyed', () => bodyJob(sr, 1.05, 3), 1); bank.special('@room', () => Desk.room(sr, lite), 0); this.fx.want(null);
  }
  /** A new world has come on stage, perhaps while its card is still up: the bench starts on its music and its noises, and forgets the last one's. */
  private meet(w: World) {
    this.world = w; this.bank.turn(); this.stale = true; const d = w.def, S = songFor(d.id, d.n), cur = this.player?.song; if (cur) this.bank.song(cur, 0); this.bank.song(S, 1); this.sea.want(); this.fx.want(w); this.bank.song(between(S.key), 5); if (S.id === 'perigee') this.bank.song(RELEASE, 4);
  }
  /** key of the chord to hold once the tune has ended */ private after: number | null = null;
  private begin(song: Song, lamps: number, delay: number, fadeOut: number, fadeIn: number) {
    const now = this.ctx.currentTime; if (this.player) { this.player.stop(now, fadeOut); this.old.push(this.player); }
    this.bank.song(song, 0);
    this.key = song.key; this.player = new Player(this.hands, this.kit, song, lamps, now + delay, fadeIn); for (const r of this.rims) r.end(now, 0.4); this.tone = -1;
  }
  scene(s: Scene, def?: LevelDef) {
    const cur = this.player?.song.id;
    if (s === 'title') { if (cur !== 'title') { this.begin(TITLE, 0, 0.5, 2.5, 2); this.sea.scene('prussian', 0, 0.8); } return; }
    this.after = null;
    if (s === 'between') {
      const key = def ? songFor(def.id, def.n).key : this.key, p = this.player; if (cur === 'between') return;
      // the last lamp has only just been lit: let the band finish the tune, and hold the chord after that
      if (def && p?.ending && !p.finished) { this.after = key; return; } this.begin(between(key), 0, 0.8, 4, 3); return;
    }
    // Called when Ebba begins to speak (chapter thirteen is still playing: it stops short of its last note, and waits), and again when the credits start.
    if (s === 'ending') { if (cur === 'perigee') { this.player!.finish(); return; } if (cur !== 'release') this.begin(RELEASE, 0, 0.6, 2.5, 1.5); this.player!.let = 1; this.player!.finish(); return; }
    if (!def) return; const song = songFor(def.id, def.n); this.field.reset(); this.slots = def.lamps.map((l) => (l.lit ? l.id : null)); this.begin(song, def.lamps.length, 0.7, 2.5, 1.5); this.player!.lit(this.slots.map((x) => x !== null)); this.sea.scene(def.palette, song.key);
  }
  /** Follow the lamps: each takes the lowest empty chair, and gives the same one back when it drowns. */
  private lamps(w: World) {
    let ch = false; if (this.slots.length !== w.lamps.length) this.slots = w.lamps.map(() => null); for (let i = 0; i < this.slots.length; i++) { const id = this.slots[i]; if (id !== null && !w.lamps.some((l) => l.id === id && l.lit)) { this.slots[i] = null; ch = true; } }
    for (const l of w.lamps) if (l.lit && !this.slots.includes(l.id)) { const i = this.slots.indexOf(null); if (i >= 0) { this.slots[i] = l.id; ch = true; } } if (ch) this.player?.lit(this.slots.map((x) => x !== null));
  }
  frame(f: AudioFrame) {
    if (f.world && f.world !== this.world) this.meet(f.world);
    this.f = f; if (f.talking !== undefined) this.talk = f.talking ? 1 : 0; else this.talk = Math.max(0, this.talk - f.dt); this.fx.hush(this.talk > 0); { const t = this.talk > 0, last = !!this.player?.ending, go = f.ending > 0.002; this.desk.duck(t ? (last && !go ? 0.72 : go ? 0.86 : 0.93) : 1, t ? 0.45 : 1.3); /* −2.9 dB under the last lines, less where the music has the floor */ } const given = f.right; this.right = given ?? (Math.abs(f.focus[1]) > 0.985 ? null : norm(cross(PLAIN, f.focus))); this.sea.set(f, Math.min(0.1, f.dt)); this.fx.look(f, this.right); this.fx.frame(f);
    const p = this.player, w = f.world; if (!p) return; const id = p.song.id, inPlay = id !== 'title' && id !== 'between' && id !== 'release'; if (w && inPlay) this.lamps(w);
    if (f.ending > 0.002 && id !== 'release' && inPlay) { this.begin(RELEASE, 0, 0.5, 3, 1); this.player!.let = f.ending; }
    if (this.player!.song.id === 'release') { this.player!.let = Math.max(this.player!.let, f.ending); if (f.ending >= 0.9) this.player!.finish(); }
    if (w?.sun?.scorch) { const e = w.eclipse(), k = e && angle(e.at, w.walkers[w.active]?.pos ?? w.walkers[0].pos) * 10 < e.r ? 1 : 0; if (k !== this.shaded) { this.shaded = k; p.shade(k); this.sea.cic = k ? 0.04 : 1; } } else if (this.shaded) { this.shaded = 0; this.sea.cic = 1; p.shade(0); }
    if (w) this.moon(f, w);
  }
  /** Moving the moon draws a finger round a glass: height above Ebba's horizon chooses which chord tone, speed how firmly. She tires, so nobody gets tired of her. */
  private moon(f: AudioFrame, w: World) {
    if (this.held) return;
    const now = this.ctx.currentTime, dt = Math.min(0.1, f.dt), k = 1 - Math.exp(-dt * (f.moonSpeed > this.hum ? 7 : 2.4)); this.hum += (Math.min(3, f.moonSpeed) - this.hum) * k; this.hand = f.dragging ? 1 : this.hand * Math.exp(-dt / 1.1); const v = smooth(0.025, 1.1, this.hum) * smooth(0.03, 0.4, this.hand); // she sings when she is moved, not when the story moves her
    this.tired = clamp(this.tired + (v > 0.05 ? v * dt / 22 : -dt / 14), 0, 1);
    this.rims = this.rims.filter((r) => r.until > now); if (v < 0.02) { for (const r of this.rims) r.end(now, 0.9); this.tone = -1; return; }
    const who = w.walkers[w.active] ?? w.walkers[0], h = who ? dot(w.moon.dir, who.pos) : 0, T = this.fx.tones(now + 0.05, 64 + (this.key > 3 ? this.key - 5 : 0), 91), x = Math.pow((clamp(h, -1, 1) + 1) / 2, 0.9) * (T.length - 1); let m = this.tone;
    if (!T.includes(m) || Math.abs(T.indexOf(m) - x) > 0.72) m = T[Math.round(x)] ?? -1;
    if (m !== this.tone && now - this.toneAt > 0.16 && this.rims.length < 5) { for (const r of this.rims) r.end(now, 0.5); this.tone = m; this.toneAt = now; if (m > 0) this.rims.push(new Rim(this.ctx, this.bank, m, this.rimDry, this.rimWet, this.right ? clamp(dot(w.moon.dir, this.right) * 0.6, -0.6, 0.6) : 0, now)); }
    const r = this.rims[this.rims.length - 1]; if (r && r.until === Infinity) r.level(0.047 * v * (1 - 0.62 * this.tired) * (r.m > 79 ? Math.pow(0.955, r.m - 79) : 1), now, 0.14);
  }
  /** (The world stands still in a menu, and the moon's speed with it: left alone she would hum on for as long as it is open.) */
  pause(on: boolean) { this.held = on; this.desk.pause(on); if (on) this.still(0.35); }
  private still(tau: number) { for (const r of this.rims) r.end(this.ctx.currentTime, tau); this.tone = -1; this.hum = this.hand = 0; }
  /** Help is a second moon, so it has the moon's voice, only fainter: she sets out on one tone, and settles on a higher one where she wants to be followed to. */
  private help(there: boolean, at?: V3) {
    const now = this.ctx.currentTime, T = this.fx.tones(now + 0.1, 67, 86), m = T[there ? Math.min(3, T.length - 1) : 0]; this.ghost?.end(now, 0.45); if (!m) return;
    const r = (this.ghost = new Rim(this.ctx, this.bank, m, this.toldDry, this.toldWet, at ? this.fx.side(at) * 0.6 : 0, now)); r.level(there ? 0.03 : 0.024, now, there ? 0.1 : 0.22); r.end(now + (there ? 0.5 : 1.7), there ? 0.55 : 0.6); if (there) this.hands.play('glass', now + 0.02, m + 12, 1, 0.3, this.toldWet, 1.5);
  }
  ui(k: UiSound, at?: V3) { if (k === 'help' || k === 'ghost') this.help(k === 'ghost', at); else this.fx.ui(k, at); }
  event(e: GameEvent, w: World, focus: V3) {
    if (e.type === 'light' && w.lamps.findIndex((l) => l.id === e.id) >= w.def.lamps.length) { this.field.wake(e.at, w); return; }
    if (e.type === 'say') this.talk = Math.max(this.talk, e.lines.reduce((a, l) => a + 2 + l.length * 0.06, 0)); this.fx.event(e, w, focus); if (e.type === 'light' || e.type === 'douse') this.lamps(w); if (e.type === 'complete') this.player?.finish(); }
  /** Keep the next `ahead` seconds of music and sea on the desk. */
  tick(ahead: number) {
    if (!this.opened) { const c = this.bank.clip('@room'); if (c) { this.desk.open(c); this.opened = true; this.bank.done('@room'); } }
    const now = this.ctx.currentTime, to = now + ahead; this.player?.tick(to); this.old = this.old.filter((p) => { if (p.tick(to)) return true; p.dispose(); return false; }); this.field.tick(to); if (this.stale && !this.old.length) { this.stale = false; this.bank.sweep(); }
    if (this.after !== null && this.player?.finished) { const k = this.after; this.after = null; this.begin(between(k), 0, 0.4, 5, 3.5); }
    if (now - this.lastTick > 0.18 || now < this.lastTick) { this.lastTick = now; if (this.warming) this.warming = warm(this.kit, this.ctx); this.sea.tick(now + Math.max(ahead, 0.3) + 0.2); for (const b of this.sea.buoy(now)) { const p = this.ctx.createStereoPanner(), g = this.ctx.createGain(), wt = this.ctx.createGain(); p.pan.value = b.pan; g.gain.value = 0.1; wt.gain.value = 0.32; p.connect(g); p.connect(wt); g.connect(this.desk.sfxDry); wt.connect(this.desk.sfxWet); this.hands.play('bell', b.t, b.m, 3, b.v, p, 1); } }
  }
  set log(f: ((n: NoteLog) => void) | undefined) { this.hands.log = f; }
}

/** Phones and two-core machines: fewer hands, a shorter room, a lower rate. */
const small = () => (globalThis.navigator?.hardwareConcurrency ?? 8) <= 2 || !!globalThis.matchMedia?.('(pointer: coarse) and (max-width: 1100px)').matches;
function context(lite: boolean): AudioContext { const latencyHint = lite ? 'playback' : 'balanced'; try { return new AudioContext({ latencyHint, sampleRate: lite ? RATE_LITE : RATE }); } catch { return new AudioContext({ latencyHint }); } }
export function createAudio(): Audio {
  const bank = new Bank(), lite = small(); let ctx: AudioContext | null = null, eng: Engine | null = null, wanted: [Scene, LevelDef?] | null = null, vol: [number, number] = [0.8, 0.9], held = false, gap = 0.05, last = 0, timer: ReturnType<typeof setTimeout> | undefined, bench: ReturnType<typeof setTimeout> | undefined;
  const clock = () => performance.now(), doc = typeof document === 'undefined' ? null : document;
  // Timers slow down in hidden tabs and stall while levels load, so the desk is always filled further ahead than the last worst gap.
  const tick = () => { if (!eng || !ctx || ctx.state !== 'running') return; const n = clock(), d = (n - last) / 1000; last = n; gap = Math.max(d, gap * 0.985); eng.tick(clamp(gap * 1.8 + 0.12, 0.22, 1.6)); };
  const beat = () => { tick(); timer = setTimeout(beat, 60); };
  // The bench: a few milliseconds at a time, in idle time when the browser will say when that is.
  const work = () => {
    bench = undefined; if (bank.idle) return; const ric = (globalThis as { requestIdleCallback?: (f: (d: { timeRemaining(): number }) => void, o: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric((d) => { bank.pump(clamp(d.timeRemaining() * 0.7, 3.5, 9)); more(); }, { timeout: 70 }); else { bank.pump(4); more(); }
  }, more = () => { if (!bench && !bank.idle) bench = setTimeout(work, 14); };
  bank.sounds(['drift', 'pink'], -2); bank.song(TITLE, 0); more();
  const safe = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { try { f(...a); } catch (e) { console.warn('audio:', e); } };
  const api: Audio = {
    async unlock() {
      try {
        if (!ctx) {
          ctx = context(lite); const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start();
          eng = new Engine(ctx, bank, lite); eng.desk.volumes(...vol); last = clock(); if (wanted) eng.scene(...wanted); if (held) eng.pause(true); if (!timer) beat(); more();
          doc?.addEventListener('visibilitychange', () => { if (!ctx || !eng) return; if (doc.hidden) { eng.desk.silence(true); setTimeout(() => { if (doc.hidden) void ctx!.suspend(); }, 260); } else { last = clock(); void ctx.resume().then(() => eng!.desk.silence(false)); } });
        }
        if (ctx.state !== 'running' && !doc?.hidden) await Promise.race([ctx.resume(), new Promise<void>((r) => setTimeout(r, 400))]);
      } catch (e) { console.warn('audio unavailable:', e); }
    },
    volumes: safe((m: number, s: number) => { vol = [m, s]; eng?.desk.volumes(m, s); }),
    scene: safe((s: Scene, def?: LevelDef) => { wanted = [s, def]; eng?.scene(s, def); more(); }),
    frame: safe((f: AudioFrame) => { if (!eng) return; eng.frame(f); tick(); }),
    event: safe((e: GameEvent, w: World, focus: V3) => { eng?.event(e, w, focus); }),
    ui: safe((k: UiSound, at?: V3) => { eng?.ui(k, at); }),
    pause: safe((on: boolean) => { held = on; eng?.pause(on); }),
  };
  return api;
}
