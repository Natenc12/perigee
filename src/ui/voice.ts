// The narration, and the small practical voice under it. One of them speaks at a time.
//
// The moon's lines come first. A prompt that arrives while she is speaking waits until she has done; one that is up when she begins steps back and returns after her.
// It goes the moment the shell says it has been obeyed (`hint(null)`), and in any case after 25 seconds of being looked at.
import { figure, gesture } from './glyphs.ts';
import { esc, h, typo, type Box, type Ctx, type Wait } from './core.ts';
import { cost, onWorld, spots, type Spot } from './scene.ts';
import { forDevice, gestureOf, type Device, type Gesture } from './verbs.ts';

interface Line { text: string; ebba: boolean; slow: boolean; done?: () => void }
const PROMPT_SECS = 25;
export class Voice {
  el = h('div', 'voice', '', { 'aria-hidden': 'true' }); hintEl = h('div', 'hint', '', { role: 'status' }); private live = h('div', 'vh', '', { 'aria-live': 'polite' });
  private queue: Line[] = []; private running = false; private wait: Wait | null = null; private cur: HTMLElement | null = null; private gen = 0; private side = 'l';
  private want: string | null = null; private shown: string | null = null; private dev: Device = 'mouse'; private going = false; private life: Wait | null = null;
  constructor(private c: Ctx, /** told what the prompt on screen is about, so that the control in question can come forward */ private about: (g: Gesture | null) => void) { c.root.append(this.el, this.hintEl, this.live); addEventListener('resize', () => { if (this.shown !== null) this.print(); }); }

  say(lines: string[], opt: { speaker?: 'moon' | 'ebba'; slow?: boolean } = {}): Promise<void> {
    const ls = lines.map((s) => s.trim()).filter(Boolean); if (!ls.length) return Promise.resolve();
    return new Promise((done) => { ls.forEach((text, i) => this.queue.push({ text, ebba: opt.speaker === 'ebba', slow: !!opt.slow, done: i === ls.length - 1 ? done : undefined })); if (!this.running) void this.run(); });
  }
  private async run() {
    this.running = true; const gen = this.gen; let fresh = true; if (this.shown !== null) { this.settle(); await (this.wait = this.c.clock.wait(0.3)).p; if (gen !== this.gen) return; }
    while (this.queue.length && gen === this.gen) {
      const l = this.queue.shift()!, text = typo(l.text), prev = this.cur, k = l.slow ? 1.55 : 1, step = 0.075 * k;
      if (prev) { this.retire(prev); await (this.wait = this.c.clock.wait(0.34)).p; if (gen !== this.gen) { l.done?.(); return; } }
      const ws = text.split(' '), e = h('p', 'ln' + (l.ebba ? ' ebba' : ''), (l.ebba ? figure('old') : '') + `<span class="tx"><span class="bk"><i data-t="${esc(text)}"></i></span>` + ws.map((w, i) => `<span class="w" style="animation-delay:${(0.12 + i * step).toFixed(3)}s">${esc(w)}</span>`).join(' ') + '</span>');
      this.cur = e; this.el.append(e); this.place(e, fresh); fresh = false; this.live.textContent = text;
      await (this.wait = this.c.clock.wait(Math.max(2.5, ws.length * step * 0.55 + 1.3 + text.length * 0.056 + (l.ebba ? 0.9 : 0)) * k)).p; if (gen !== this.gen) { l.done?.(); return; }
      l.done?.();
    }
    if (gen !== this.gen) return; this.running = false; const last = this.cur; // the last line stays a little longer than it must, unless somebody has something practical to say
    if (last) { await (this.wait = this.c.clock.wait(this.want !== null ? 1.1 : 1.8)).p; if (gen !== this.gen || this.running) return; if (this.cur === last && this.kept !== last) { this.retire(last); this.cur = null; if (this.want !== null) { await this.c.clock.wait(0.4).p; if (gen !== this.gen || this.running) return; } } }
    this.settle();
  }
  /** Choose a corner for a line, a lower one if it can be, and its measure: whichever hides least of what matters. Inside one speech the corner only changes for a good reason. */
  private place(e: HTMLElement, fresh: boolean) {
    const S = spots(this.c.host), marks = this.c.marks(), ws = [...e.querySelectorAll('.w')], room = this.edge - 16; e.classList.remove('on-sea'); let best = Infinity, pick = ['l', ''], over = 0;
    for (const slim of [false, true]) {
      e.dataset.at = 'l' + (slim ? ' slim' : ''); e.style.width = ''; const x0 = e.getBoundingClientRect().left; e.style.maxWidth = this.edge < innerWidth ? Math.max(150, room - x0) + 'px' : ''; const cut = () => (e.style.width = Math.ceil(Math.max(...ws.map((x) => x.getBoundingClientRect().right)) - x0 + 1) + 'px'); let w = cut();
      { const q = e.getBoundingClientRect(), m = marks.filter((k) => k.left < q.right + 6 && k.right > q.left && k.top < q.bottom && k.bottom > q.top && k.left > x0 + 130); if (m.length) { e.style.width = ''; e.style.maxWidth = Math.min(...m.map((k) => k.left)) - x0 - 8 + 'px'; w = cut(); } } // the distance scale comes down this far on a small telephone: stop short of it
      // a balanced paragraph is narrower than its measure: shrink the box to the words
      for (const high of innerHeight > innerWidth ? [false, true] : [false]) for (const side of ['l', 'r']) { // (a tall window has room at the top too, for when the moon is down where the words go)
        e.dataset.at = side + (high ? ' top' : '') + (slim ? ' slim' : ''); const q = e.getBoundingClientRect(), b = { left: q.left, top: q.top, right: q.right, bottom: q.bottom }, on = onWorld(this.c.host, b);
        const v = cost(b, S, marks) + (slim ? 2.5 : 0) + (high ? 4.5 : 0) + (side === 'r' ? 1.2 : 0) + (side !== this.side ? (fresh ? 0.6 : 3) : 0) + on * 1.5 + (q.right > room ? 99 : 0); if (v < best) { best = v; pick = [e.dataset.at!, w]; over = on; }
      }
    }
    e.dataset.at = pick[0]; e.style.width = pick[1]; this.side = pick[0][0]; e.classList.toggle('on-sea', over > 0.15);
  }
  private retire(e: HTMLElement) { e.classList.add('old'); const off = this.c.clock.wait(0.7, true); void off.p.then(() => e.remove()); }
  get speaking() { return this.running; }
  /** The chapter is over and its plate is coming in on the right: what she said last can still be read beside it. */
  linger(edge: number) {
    this.edge = edge; const e = this.cur; if (!e) return; if (e.getBoundingClientRect().right > edge - 12) this.place(e, true); if (this.running) return;
    this.kept = e; const gen = this.gen; void this.c.clock.wait(5).p.then(() => { if (gen === this.gen && this.cur === e) { this.retire(e); this.cur = null; } });
  }
  private edge = Infinity; private kept: HTMLElement | null = null;

  hint(text: string | null) { if (text !== null && text === this.want) { this.renew(); return; } this.want = text; this.settle(); }
  /** Bring what is on screen into line with what is wanted. */
  private settle() {
    const t = this.running || this.cur ? null : this.want; if (t === this.shown) return;
    if (this.shown !== null) { // the slip keeps its words until it cannot be seen any more, however slowly the pictures come
      this.shown = null; this.life?.end(); this.life = null; this.watch?.(); this.watch = null; this.hintEl.classList.remove('on'); this.about(null); this.going = true; void Promise.allSettled(this.hintEl.getAnimations().map((a) => a.finished)).then(() => { this.going = false; this.hintEl.replaceChildren(); this.settle(); }); return;
    }
    if (t === null) return; // (a click may bring a prompt, but what she has just said keeps its time)
    if (this.going) return; // (the one before has not quite gone: this one comes after it)
    this.shown = t; this.print(); this.hintEl.classList.add('on'); this.about(gestureOf(t)); this.renew(); let since = 0; this.watch = this.c.clock.add((dt) => { if (!this.c.clock.held && (since += dt) > 0.5) { since = 0; this.shift(); } });
  }
  private renew() { if (this.shown === null) return; this.life?.end(); const l = (this.life = this.c.clock.wait(PROMPT_SECS)); void l.p.then(() => { if (this.life === l && this.shown !== null && this.shown === this.want) this.hint(null); }); }
  private print() { const t = this.shown!, g = gestureOf(t); this.dev = this.c.device(); this.hintEl.innerHTML = (g ? gesture(g, this.dev) : '') + `<p>${esc(typo(forDevice(t, this.dev)))}</p>`; this.hintEl.style.width = '';
    const e = this.hintEl.lastElementChild as HTMLElement, r = document.createRange(); r.selectNodeContents(e); const L = [...r.getClientRects()]; e.style.width = L.length > 1 ? Math.ceil(Math.max(...L.map((q) => q.right)) - e.getBoundingClientRect().left + 1) + 'px' : ''; // the slip is cut to the longest line, not to the measure
    this.spot = 0; this.late = 0; this.shift(true); }
  private watch: (() => void) | null = null; private spot = 0; private late = 0;
  /** A prompt belongs at the foot of the picture, in the middle. It gives way to what it would hide (her, a dark lamp, the noon sun), and moves over if one of them comes to stand behind it: not for a trifle, and not twice in a row. Going up a row costs more the lower the window is: there the second row is the middle of the picture. */
  private shift(first = false) {
    const e = this.hintEl, w = e.offsetWidth, h = e.offsetHeight, W = innerWidth, side = Math.min((W - w) / 2, Math.max(14, W * 0.054)), base = e.offsetTop, S: Spot[] = spots(this.c.host), marks = this.c.marks(), at = (i: number): [number, number] => [i === 1 ? side : i === 2 ? W - w - side : (W - w) / 2, i < 3 ? 0 : -(i - 2) * (h + 10)];
    const price = (i: number) => { const [x, y] = at(i); return cost({ left: x, top: base + y, right: x + w, bottom: base + y + h }, S, marks) + (i < 3 ? [0, 2, 2.2][i] : 2 - (14 * y) / innerHeight); }, all = [0, 1, 2, 3, 4].map(price), best = all.indexOf(Math.min(...all));
    if (!first) { if (best === this.spot || all[best] + 3 > all[this.spot]) { this.late = this.late < 0 ? this.late + 1 : 0; return; } if (++this.late < 2) return; this.late = -6; }
    this.spot = best; const [x, y] = at(best); e.style.transitionProperty = first ? 'opacity' : ''; e.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
  }
  /** The player put down the mouse and picked up something else. */
  retune() { if (this.shown !== null && this.c.device() !== this.dev) this.print(); }
  /** Where words are printed just now. */
  boxes(): Box[] { const o: Box[] = []; for (const e of [this.cur, this.shown !== null ? this.hintEl : null]) if (e?.isConnected) { const r = e.getBoundingClientRect(); if (r.width) o.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }); } return o; }
  clear() { this.gen++; this.edge = Infinity; const q = this.queue; this.queue = []; this.running = false; this.wait?.end(); this.wait = null; if (this.cur) this.retire(this.cur); this.cur = null; this.live.textContent = ''; for (const l of q) l.done?.(); this.hint(null); }
}
