// The few marks that belong to the hand and not to the world: a ring round what the keys have chosen, a ring that opens where a tap found nothing but sky,
// and of the moon, when she is slower than the hand, the place she is making for, and a string from there to the hand whenever she is not right under it. Drawn over the canvas, so that they are one width at every distance.
const NS = 'http://www.w3.org/2000/svg', set = (e: Element, a: Record<string, string | number>) => { for (const k in a) e.setAttribute(k, String(a[k])); };
/** Two strokes, ink under cream: readable on the night, on snow and on the moon's own face. */
const pair = (root: Element, cls: string) => { const g = document.createElementNS(NS, 'g'); set(g, { class: cls }); for (const c of ['k', 'l']) { const e = document.createElementNS(NS, 'ellipse'); set(e, { class: c, pathLength: 100 }); g.append(e); } root.append(g); return g; };
export class Marks {
  private el = document.getElementById('hand'); private ring: SVGGElement | null = null; private lead: SVGGElement | null = null; private string: SVGGElement | null = null; private on = ''; private led = 0; private tied = 0;
  private still = false; set calm(v: boolean) { if (v !== this.still) { this.still = v; this.el?.classList.toggle('calm', v); } }
  constructor() { if (this.el) { this.string = document.createElementNS(NS, 'g'); set(this.string, { class: 'string', opacity: 0 }); for (const c of ['k', 'l']) { const e = document.createElementNS(NS, 'line'); set(e, { class: c }); this.string.append(e); } this.el.append(this.string); this.lead = pair(this.el, 'lead'); this.ring = pair(this.el, 'ring'); } }
  /** Round the chosen thing; null takes it away. `id` makes it close in afresh on something new. */
  choose(at: { id: string; x: number; y: number; rx: number; ry: number } | null) {
    const g = this.ring; if (!g) return; const id = at?.id ?? ''; if (id !== this.on) { this.on = id; g.classList.remove('on'); if (at) { void g.getBoundingClientRect(); g.classList.add('on'); } } if (!at) return;
    for (const e of g.children) set(e, { rx: at.rx.toFixed(1), ry: at.ry.toFixed(1) }); g.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
  }
  /** Where the moon has been sent, while she is still on her way; `a` 0..1. */
  ahead(x: number, y: number, r: number, a: number) { const g = this.lead; if (!g || (a < 0.01 && this.led < 0.01)) return; this.led = a; g.setAttribute('opacity', a.toFixed(2)); if (a < 0.01) return; for (const e of g.children) set(e, { rx: r.toFixed(1), ry: r.toFixed(1) }); g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); }
  /** The string between her place and the hand; `a` 0..1. */
  tie(x0: number, y0: number, x1: number, y1: number, a: number) { const g = this.string; if (!g || (a < 0.01 && this.tied < 0.01)) return; this.tied = a; g.setAttribute('opacity', a.toFixed(2)); if (a >= 0.01) for (const e of g.children) set(e, { x1: x0.toFixed(1), y1: y0.toFixed(1), x2: x1.toFixed(1), y2: y1.toFixed(1) }); }
  /** Nothing there: a ring opens on the sky and is gone. */
  miss(x: number, y: number) { if (!this.el) return; const g = pair(this.el, 'miss'); for (const e of g.children) set(e, { rx: 14, ry: 14 }); g.setAttribute('transform', `translate(${x} ${y})`); setTimeout(() => g.remove(), 700); }
  clear() { this.choose(null); this.ahead(0, 0, 0, 0); this.tie(0, 0, 0, 0, 0); }
}
