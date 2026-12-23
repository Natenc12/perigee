// The narration, and the small practical voice under it.
import { figure, gesture, gestureOf } from './glyphs.ts';
import { esc, h, typo, type Ctx, type Wait } from './core.ts';

interface Line { text: string; ebba: boolean; slow: boolean; done?: () => void }
export class Voice {
  el = h('div', 'voice', '', { 'aria-hidden': 'true' }); hintEl = h('div', 'hint', '', { role: 'status' }); private live = h('div', 'vh', '', { 'aria-live': 'polite' });
  private queue: Line[] = []; private running = false; private wait: Wait | null = null; private cur: HTMLElement | null = null; private gen = 0; private hintText: string | null = null; private hintTimer = 0;
  constructor(private c: Ctx) { c.root.append(this.el, this.hintEl, this.live); }

  say(lines: string[], opt: { speaker?: 'moon' | 'ebba'; slow?: boolean } = {}): Promise<void> {
    const ls = lines.map((s) => s.trim()).filter(Boolean); if (!ls.length) return Promise.resolve();
    return new Promise((done) => { ls.forEach((text, i) => this.queue.push({ text, ebba: opt.speaker === 'ebba', slow: !!opt.slow, done: i === ls.length - 1 ? done : undefined })); if (!this.running) void this.run(); });
  }
  private async run() {
    this.running = true; const gen = this.gen;
    while (this.queue.length && gen === this.gen) {
      const l = this.queue.shift()!, text = typo(l.text), prev = this.cur, k = l.slow ? 1.55 : 1, step = 0.075 * k;
      if (prev) { this.retire(prev); await (this.wait = this.c.clock.wait(0.34)).p; if (gen !== this.gen) { l.done?.(); return; } }
      const ws = text.split(' '), e = h('p', 'ln' + (l.ebba ? ' ebba' : ''), (l.ebba ? figure('old') : '') + ws.map((w, i) => `<span class="w" style="animation-delay:${(0.12 + i * step).toFixed(3)}s">${esc(w)}</span>`).join(' '));
      this.cur = e; this.el.append(e); this.live.textContent = text;
      await (this.wait = this.c.clock.wait((ws.length * step * 0.55 + 1.1 + text.length * 0.055 + (l.ebba ? 0.9 : 0)) * k)).p; if (gen !== this.gen) { l.done?.(); return; }
      if (!this.queue.length) { this.retire(e); this.cur = null; }
      l.done?.();
    }
    if (gen === this.gen) this.running = false;
  }
  private retire(e: HTMLElement) { e.classList.add('old'); const off = this.c.clock.wait(0.7, true); void off.p.then(() => e.remove()); }
  get speaking() { return this.running; }

  /** Says "tap" to a finger and "click" to a mouse, whichever the chapter's author wrote. */
  private word(t: string) { return this.c.touch() ? t.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap').replace(/\bScroll\b/g, 'Pinch').replace(/\bscroll\b/g, 'pinch') : t.replace(/\bTap\b/g, 'Click').replace(/\btap\b/g, 'click').replace(/\bPinch\b/g, 'Scroll').replace(/\bpinch\b/g, 'scroll'); }
  hint(text: string | null) {
    clearTimeout(this.hintTimer); this.hintText = text; if (!text) { this.hintEl.classList.remove('on'); this.hintTimer = window.setTimeout(() => { if (!this.hintText) this.hintEl.replaceChildren(); }, 500); return; }
    const t = this.word(text), g = gestureOf(t), put = () => { this.hintEl.innerHTML = (g ? gesture(g, this.c.touch()) : '') + `<p>${esc(typo(t))}</p>`; this.hintEl.classList.add('on'); };
    if (this.hintEl.classList.contains('on')) { this.hintEl.classList.remove('on'); this.hintTimer = window.setTimeout(put, 280); } else put();
  }
  /** The player changed from mouse to touch or back. */
  retune() { if (this.hintText) this.hint(this.hintText); }
  clear() { this.gen++; const q = this.queue; this.queue = []; this.running = false; this.wait?.end(); this.wait = null; if (this.cur) this.retire(this.cur); this.cur = null; this.live.textContent = ''; for (const l of q) l.done?.(); this.hint(null); }
}
