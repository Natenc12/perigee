// How finely the picture is printed: plate size for this screen, and shedding resolution before frames.
import type { Quality } from '../render/renderer.ts';
import type { Game } from './game.ts';
export class Plate {
  private ema = 1 / 60; private slow = 0; private good = 0; private stalls = 0;
  constructor(private g: Game) {}
  quality(): Quality { const q = this.g.settings.quality; if (q === 'high') return 2; if (q === 'medium') return 1; if (q === 'low') return 0; const small = Math.min(screen.width, screen.height) < 820 && matchMedia('(pointer: coarse)').matches; return small ? 1 : 2; }
  apply() { if (this.g.settings.quality !== 'auto') this.g.r.scale = 1; this.g.r.quality = this.quality(); }
  size(vw: number, vh: number) { const r = this.g.r, dpr = devicePixelRatio || 1; r.plate = r.quality > 1 && dpr < 1.4 ? 1.45 : 1; r.resize(vw, vh, Math.min(dpr, r.quality > 1 ? 2 : 1.75)); }
  /** Auto quality. `raw` = true seconds since the last frame. */
  tune(raw: number) {
    const r = this.g.r; if (this.g.settings.quality !== 'auto') return; if (raw > 0.25) { if (++this.stalls < 3) return; raw = 0.25; } else this.stalls = 0; // one long frame is a hiccup; three are a slow machine
    this.ema += (raw - this.ema) * 0.05; if (this.ema > 1 / 48) { this.slow += raw; this.good = 0; } else { this.slow = Math.max(0, this.slow - raw * 0.5); this.good += raw; }
    if (this.slow > 1.2 && r.scale > 0.5) { r.scale = Math.max(0.5, r.scale * 0.84); this.slow = 0; this.ema = 1 / 60; } else if (this.good > 14 && r.scale < 1 && this.ema < 1 / 57) { r.scale = Math.min(1, r.scale * 1.1); this.good = 0; }
  }
}
