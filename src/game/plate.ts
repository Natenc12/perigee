// How finely the picture is printed: a plate to suit this screen and this card. It starts with one that any card can carry, goes up as soon as this one has shown what it can do (on the title already, so that
// a good machine is at its best before anybody has pressed a key), and gives up fineness before it gives up frames.
import type { Quality, Renderer } from '../render/renderer.ts';
import type { Game } from './game.ts';
/** One rung after another, each cheaper than the last: finer than the screen can show, on ordinary monitors; as many pixels as the screen has, up to `most`; fewer, which on a dense screen is hard to see; two samples for
 *  four; only then fewer than one to a CSS pixel, and never below the point where you can count them. */
const RUNGS: { fine: number; q: Quality; most: number; scale: number }[] = [{ fine: 1.45, q: 2, most: 7e6, scale: 1 }, { fine: 1, q: 2, most: 7e6, scale: 1 }, { fine: 1, q: 2, most: 4.6e6, scale: 1 }, { fine: 1, q: 2, most: 3e6, scale: 1 }, { fine: 1, q: 1, most: 3e6, scale: 1 }, { fine: 1, q: 1, most: 3e6, scale: 0.85 }, { fine: 1, q: 1, most: 3e6, scale: 0.72 }, { fine: 1, q: 1, most: 3e6, scale: 0.62 }, { fine: 1, q: 0, most: 3e6, scale: 0.62 }];
/** Most pixels a plate may have, by quality, whoever asks for it. Beyond this it is memory, not beauty. */
const MOST = [2.6e6, 4.2e6, 7e6];
/** What a card calls itself, and whether that is the name of a strong one. Those that share the memory of the machine (Intel, most of AMD's in laptops, every telephone), and those that will not say, have to prove it. */
const STRONG = /nvidia|geforce|quadro|\brtx\b|\bgtx\b|radeon.{0,8}\b(rx|pro)\b|\bapple m\d/i, MODEST = /\bgt \d{3}\b|\bgt\d{3}m?\b|geforce (mx|[2-9]\d{2}m?\b)|quadro (k|m|nvs)|swiftshader|llvmpipe|basic render/i;
interface Plan { dpr: number; fine: number; q: Quality; scale: number; /** pixels in all */ n: number }
export class Plate {
  /** seconds between two pictures on this display when nothing is being drawn */ beat = 1 / 60; rung = 0;
  private idle: number[] = []; private seen: number[] = []; private slow = 0; private hitch = 0; private good = 0; private patience = 0; private from: { rung: number; pace: number; n: number } | null = null; private max = 0; private size_ = ''; private was = ''; private win: [number, number] = [1280, 720];
  constructor(private g: Game) {}
  private get auto() { return this.g.settings.quality === 'auto'; }
  quality(): Quality { const q = this.g.settings.quality; if (q === 'high') return 2; if (q === 'medium') return 1; if (q === 'low') return 0; const small = Math.min(screen.width, screen.height) < 820 && matchMedia('(pointer: coarse)').matches; return small ? 1 : 2; }
  /** A setting was changed: start afresh if it was this one. */
  apply() { const q = this.g.settings.quality; if (q === this.was) return; this.was = q; this.rung = this.first; this.from = null; this.slow = this.good = 0; this.patience = this.strong ? 0.6 : 7; }
  private strong_: boolean | null = null;
  get strong(): boolean {
    if (this.strong_ === null) { let name = ''; try { const gl = this.g.r.gl; name = String(gl.getParameter(gl.RENDERER) ?? ''); if (/^(webkit webgl|mozilla|)$/i.test(name.trim())) { const x = gl.getExtension('WEBGL_debug_renderer_info'); name = x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) ?? '') : ''; } } catch { /* then it is a stranger */ } this.strong_ = STRONG.test(name) && !MODEST.test(name); } return this.strong_;
  }
  /** Where it begins: a strong card with every pixel of the screen, any other with three million at most. */
  private get first() { const q = this.quality(); return q === 2 ? (this.strong ? 1 : 3) : q === 1 ? 4 : 0; }
  /** The rung it may climb to. The extra-fine plate costs twice the pixels and is for those who will not notice: strong cards, and any that has been timed. */
  private get top() { return this.quality() === 2 ? (this.strong || this.gpu ? 0 : 1) : this.first; }
  private plan(i: number, vw = this.win[0], vh = this.win[1]): Plan {
    const q = this.quality(), S = this.auto ? RUNGS[i] : RUNGS[0], dpr0 = devicePixelRatio || 1; let dpr = Math.min(dpr0, q > 1 ? 2 : 1.75), fine = q > 1 && dpr0 < 1.4 ? S.fine : 1; const area = Math.max(1, vw * vh), most = this.auto ? Math.min(MOST[q], Math.max(S.most, area)) : MOST[q]; /* (never fewer than one to a CSS pixel for the sake of a sum) */
    if (area * (dpr * fine) ** 2 > most) { fine = Math.max(1, Math.sqrt(most / area) / dpr); if (area * dpr * dpr > most) dpr = Math.sqrt(most / area); }
    const m = (this.max ||= this.g.r.gl.getParameter(this.g.r.gl.MAX_RENDERBUFFER_SIZE) || 4096), long = Math.max(vw, vh) * dpr * fine; if (long > m) dpr *= m / long; return { dpr, fine, q: Math.min(q, S.q) as Quality, scale: S.scale, n: area * (dpr * fine * S.scale) ** 2 };
  }
  /** The next rung up (−1) or down (1) that makes any difference on this screen; the same one if there is none. */
  private next(i: number, d: 1 | -1): number { const a = this.plan(i), end = d < 0 ? this.top : RUNGS.length - 1; for (let j = i + d; d < 0 ? j >= end : j <= end; j += d) { const b = this.plan(j); if (b.q !== a.q || Math.abs(b.n / a.n - 1) > 0.04) return j; } return i; }
  size(vw: number, vh: number) {
    this.win = [vw, vh]; const r = this.g.r, P = this.plan(this.rung, vw, vh); r.quality = P.q; r.scale = P.scale; r.plate = P.fine; r.resize(vw, vh, P.dpr);
    const k = `${vw}x${vh}`; if (k !== this.size_) { this.size_ = k; this.seen.length = 0; } // another window, another measure
  }
  /** Every frame: `raw` = true seconds since the one before it; `drew` = that frame was drawn (behind the chapter card none is, which shows how fast the display itself goes). */
  tick(raw: number, drew: boolean) {
    if (raw > 3 || document.hidden) { this.seen.length = 0; return; } // somebody was away
    if (!drew) { if (raw > 0.004 && raw < 0.08) this.idle.push(raw); if (this.idle.length >= 24) { this.idle.sort((a, b) => a - b); this.beat = Math.min(0.05, this.idle[8]); this.idle.length = 0; } return; }
    if (!this.auto || !(this.g.inPlay || this.g.mode === 'title') || this.g.paused) { this.seen.length = 0; return; }
    if (raw <= 0.25) this.hitch = 0; else if (++this.hitch < 4) { this.seen.length = 0; return; } // one long frame is a hiccup; four in a row are a card in trouble
    this.seen.push(raw); const secs = this.seen.reduce((a, b) => a + b, 0); if (this.seen.length < 40 && secs < 2.5) return; const pace = this.seen.sort((a, b) => a - b)[this.seen.length >> 1]; this.seen.length = 0;
    const due = Math.max(this.beat, 1 / 60); // a screen that shows thirty pictures a second is not a slow card
    if (pace > due * 1.3) {
      this.good = 0; const down = this.next(this.rung, 1); if ((this.slow += secs) < 1.2 || down === this.rung) return; this.slow = 0; this.from ??= { rung: this.rung, pace, n: 0 };
      if (this.from.n >= 3 && pace > this.from.pace * 0.92) { this.rung = this.from.rung; this.beat = pace; this.from = null; return; } // three steps and no faster: it is not the pixels. Put them back, and take this pace for what it is
      this.rung = pace > due * 2.4 ? this.next(down, 1) : down; this.from.n++; this.patience = Math.max(this.patience, 14); this.times.length = 0;
    } else {
      this.slow = 0; this.good += secs; if (this.good > 6) this.from = null; const up = this.next(this.rung, -1); if (up === this.rung) return;
      // A display shows a picture when it is due and not before, so its pace says nothing about how much the card has left. Where the driver will tell how long the drawing took, that decides, and soon; where not, it is tried,
      // and each try waits twice as long as the last, so that it never goes back and forth in front of somebody.
      const g = this.gpu, room = g ? (g * this.plan(up).n) / this.plan(this.rung).n < due * 550 : this.good > this.patience; if (!room || this.good < 0.6) return;
      this.good = 0; if (!g || this.from) this.patience = Math.min(240, Math.max(7, this.patience * 2)); this.rung = up; this.times.length = 0;
    }
  }

  // ------------------------------------------------------------ the card's own word for it
  /** ms the last pictures took to draw, by the driver's clock */ private times: number[] = []; private asked: WebGLQuery | null = null; private open = false; private clock: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null; private of: Renderer | null = null; private n = 0;
  /** How long this card takes over a picture, ms; 0: nobody knows. */
  private get gpu() { const t = this.times; return t.length < 8 ? 0 : [...t].sort((a, b) => a - b)[Math.floor(t.length * 0.7)]; }
  /** Round the drawing of a frame: every few frames the driver is asked how long it takes. The answer comes some frames later, and nobody waits for it. */
  begin() {
    const r = this.g.r, gl = r.gl; if (this.of !== r) { this.of = r; this.asked = null; this.open = false; this.times.length = 0; this.strong_ = null; try { this.clock = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch { this.clock = null; } } const C = this.clock; if (!C || !this.auto) return;
    if (this.asked) { if (!gl.getQueryParameter(this.asked, gl.QUERY_RESULT_AVAILABLE)) return; const ms = gl.getQueryParameter(this.asked, gl.QUERY_RESULT) / 1e6; if (!gl.getParameter(C.GPU_DISJOINT_EXT) && ms > 0.05) { this.times.push(ms); if (this.times.length > 24) this.times.shift(); } gl.deleteQuery(this.asked); this.asked = null; }
    if (++this.n % 3) return; this.asked = gl.createQuery(); if (this.asked) { gl.beginQuery(C.TIME_ELAPSED_EXT, this.asked); this.open = true; }
  }
  end() { if (this.open) { this.open = false; this.g.r.gl.endQuery(this.clock!.TIME_ELAPSED_EXT); } }
}
