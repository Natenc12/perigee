// Help, in two sizes: the short prompts a chapter hangs on its story, and the button that shows where the moon should stand.
import { V3, angle, cross, damp, norm, rotate, scale, tangent } from '../core/math.ts';
import type { GameEvent } from '../sim/types.ts';
import type { Game } from './game.ts';

type Step = { moon?: V3; near?: number; target?: V3 };
export class Guide {
  /** seconds since anything went right */ stuck = 0;
  private ghost: { steps: Step[]; i: number; t: number; dir: V3; a: number } | null = null; private prompt: { until?: string; t: number } | null = null;
  constructor(private g: Game) {}
  reset() { this.ghost = null; this.prompt = null; this.stuck = 0; this.g.r.ghost = null; this.g.r.ghostTarget = null; this.g.r.fx.pointing = false; }
  progress(k = Infinity) { this.stuck = Math.max(0, this.stuck - k); }
  /** The ghost is acting something out. */
  get showing() { return !!this.ghost; }
  get canAsk() { return this.g.mode === 'play' && !this.g.finale?.running && this.stuck > 20 && !this.ghost; }

  /** A ghost of the moon acts out the next few moves of the chapter's own solution. */
  ask() {
    if (this.g.mode !== 'play' || this.ghost) return; const w = this.g.world, seg: Step[] = []; let m: V3 | undefined, n: number | undefined, found = false;
    for (const s of w.def.solution) {
      if ('moon' in s) { m = s.moon; seg.push({ moon: m }); } else if ('near' in s) { n = s.near as number; seg.push({ near: n }); }
      else { const id = 'call' in s ? (typeof s.call === 'string' ? s.call : undefined) : 'until' in s && s.until.startsWith('lit:') ? s.until.slice(4) : undefined; const l = id && w.lamps.find((x) => x.id === id); if ('call' in s && !l) { const at = typeof s.call === 'string' ? w.entityAt(s.call) : s.call; if (at) seg.push({ target: at }); } if (l) { if (l.lit) { seg.length = 0; if (m) seg.push({ moon: m }); if (n !== undefined) seg.push({ near: n }); } else { seg.push({ target: l.at }); found = true; if ('until' in s || ('wait' in s && s.wait)) break; } } }
    }
    if (!seg.length || (!found && !w.def.finish)) return; this.ghost = { steps: seg.slice(-9), i: 0, t: 0, dir: w.moon.dir, a: 0 }; this.stuck = 0; this.g.audio.ui('open');
  }
  /** A chapter's own prompt. */
  tell(e: GameEvent & { type: 'hint' }) { if (!this.g.settings.hints) return; this.g.ui.hint(e.text); this.prompt = { until: e.until, t: 0 }; this.g.r.fx.pointing = /\blamp\b/i.test(e.text); }
  update(dt: number) { this.stuck += dt; this.stepGhost(dt); this.stepPrompt(dt); }
  private stepGhost(dt: number) {
    const g = this.ghost, r = this.g.r; r.ghost = null; if (!g) return; const s = g.steps[g.i]; g.t += dt;
    if (!s) { g.a = damp(g.a, 0, 4, dt); if (g.a < 0.03) this.ghost = null; else r.ghost = { dir: g.dir, a: g.a }; return; }
    g.a = damp(g.a, 1, 3, dt); let done = g.t > 1.6; if (s.moon) { g.dir = rotTo(g.dir, s.moon, 1.1 * dt); done = angle(g.dir, s.moon) < 0.01 && g.t > 1; } r.ghostTarget = s.target ?? null; if (s.near !== undefined) done = g.t > 1;
    if (done) { g.i++; g.t = 0; } r.ghost = { dir: g.dir, a: g.a }; if (g.i >= g.steps.length) r.ghostTarget = null;
  }
  private stepPrompt(dt: number) {
    const h = this.prompt; if (!h) return; h.t += dt; const u = h.until ?? 'seconds:7', w = this.g.world, H = this.g.hands;
    if ((u.startsWith('seconds:') && h.t > +u.slice(8)) || (h.t > 0.8 && w.has(u)) || (u === 'moved' && h.t > 1 && H.idle < 0.3 && H.dragging)) { this.g.ui.hint(null); this.prompt = null; this.g.r.fx.pointing = false; }
  }
}
const rotTo = (a: V3, b: V3, max: number): V3 => { const w = angle(a, b); if (w <= max) return b; const ax = cross(a, b), l = Math.hypot(...ax); return norm(rotate(a, l < 1e-6 ? tangent([0, 1, 0], a) : scale(ax, 1 / l), max)); };
