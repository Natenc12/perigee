// How finely the picture is printed: a plate to suit this screen, and giving up fineness before giving up frames.
import type { Quality } from '../render/renderer.ts';
import type { Game } from './game.ts';
/** One rung after another, each cheaper than the last. What nobody misses goes first: the extra-fine plate, two of the four samples; only then pixels, and never below the point where you can count them. */
const RUNGS: { fine: number; q: Quality; scale: number }[] = [{ fine: 1.45, q: 2, scale: 1 }, { fine: 1, q: 2, scale: 1 }, { fine: 1, q: 1, scale: 1 }, { fine: 1, q: 1, scale: 0.85 }, { fine: 1, q: 1, scale: 0.72 }, { fine: 1, q: 1, scale: 0.62 }, { fine: 1, q: 0, scale: 0.62 }];
/** Most pixels a plate may have, by quality. Beyond this it is memory, not beauty. */
const MOST = [2.6e6, 4.2e6, 7e6];
export class Plate {
  /** seconds between two pictures on this display when nothing is being drawn */ beat = 1 / 60; rung = 0;
  private idle: number[] = []; private seen: number[] = []; private slow = 0; private hitch = 0; private good = 0; private patience = 14; private from: { rung: number; pace: number; n: number } | null = null; private max = 0; private size_ = ''; private was = '';
  constructor(private g: Game) {}
  private get auto() { return this.g.settings.quality === 'auto'; }
  quality(): Quality { const q = this.g.settings.quality; if (q === 'high') return 2; if (q === 'medium') return 1; if (q === 'low') return 0; const small = Math.min(screen.width, screen.height) < 820 && matchMedia('(pointer: coarse)').matches; return small ? 1 : 2; }
  /** A setting was changed: start afresh if it was this one. */
  apply() { const q = this.g.settings.quality; if (q === this.was) return; this.was = q; this.rung = this.first; this.from = null; this.slow = this.good = 0; this.patience = 14; }
  /** The highest rung that is any different from full quality on this machine. */
  private get first() { const q = this.quality(); return q === 2 ? ((devicePixelRatio || 1) < 1.4 ? 0 : 1) : q === 1 ? 2 : 0; }
  size(vw: number, vh: number) {
    const r = this.g.r, q = this.quality(), S = this.auto ? RUNGS[this.rung] : RUNGS[0], dpr0 = devicePixelRatio || 1; r.quality = Math.min(q, S.q) as Quality; r.scale = S.scale; let dpr = Math.min(dpr0, q > 1 ? 2 : 1.75), fine = q > 1 && dpr0 < 1.4 ? S.fine : 1;
    const area = Math.max(1, vw * vh), most = MOST[q]; if (area * (dpr * fine) ** 2 > most) { fine = Math.max(1, Math.sqrt(most / area) / dpr); if (area * dpr * dpr > most) dpr = Math.sqrt(most / area); }
    const m = (this.max ||= r.gl.getParameter(r.gl.MAX_RENDERBUFFER_SIZE) || 4096), long = Math.max(vw, vh) * dpr * fine; if (long > m) dpr *= m / long; r.plate = fine; r.resize(vw, vh, dpr);
    const k = `${vw}x${vh}`; if (k !== this.size_) { this.size_ = k; this.seen.length = 0; } // another window, another measure
  }
  /** Every frame: `raw` = true seconds since the one before it; `drew` = that frame was drawn (behind the chapter card none is, which shows how fast the display itself goes). */
  tick(raw: number, drew: boolean) {
    if (raw > 3 || document.hidden) { this.seen.length = 0; return; } // somebody was away
    if (!drew) { if (raw > 0.004 && raw < 0.08) this.idle.push(raw); if (this.idle.length >= 24) { this.idle.sort((a, b) => a - b); this.beat = Math.min(0.05, this.idle[8]); this.idle.length = 0; } return; }
    if (!this.auto || !this.g.inPlay || this.g.paused) { this.seen.length = 0; return; }
    if (raw <= 0.25) this.hitch = 0; else if (++this.hitch < 4) { this.seen.length = 0; return; } // one long frame is a hiccup; four in a row are a card in trouble
    this.seen.push(raw); const secs = this.seen.reduce((a, b) => a + b, 0); if (this.seen.length < 40 && secs < 2.5) return; const pace = this.seen.sort((a, b) => a - b)[this.seen.length >> 1]; this.seen.length = 0;
    const due = Math.max(this.beat, 1 / 60); // a screen that shows thirty pictures a second is not a slow card
    if (pace > due * 1.3) {
      this.good = 0; if ((this.slow += secs) < 1.2 || this.rung >= RUNGS.length - 1) return; this.slow = 0; this.from ??= { rung: this.rung, pace, n: 0 };
      if (this.from.n >= 3 && pace > this.from.pace * 0.92) { this.rung = this.from.rung; this.beat = pace; this.from = null; return; } // three steps and no faster: it is not the pixels. Put them back, and take this pace for what it is
      this.rung = Math.min(RUNGS.length - 1, this.rung + (pace > due * 2.4 ? 2 : 1)); this.from.n++;
    } else {
      this.slow = 0; this.good += secs; if (this.good > 6) this.from = null;
      if (this.good > this.patience && this.rung > this.first) { this.good = 0; this.patience = Math.min(240, this.patience * 2); this.rung--; } // each try waits twice as long as the last, so it never goes back and forth in front of somebody
    }
  }
}
