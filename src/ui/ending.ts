// The credits. The Moon really is leaving, at 3.8 centimetres a year, and it is the tides that send it. So: the distance, counting up, and a few names.
import { h, words, cap, type Ctx, type Panel, type Wait } from './core.ts';
import { MORNING, Wordmark } from './wordmark.ts';

const KM = 384400, CM = 3.8, num = (n: number) => Math.floor(n).toLocaleString('en-GB');
/** Past a hundred, by tens: near enough for a sentence, and the number beside it goes by the same figure. */
const hundreds = (v: number) => { const t = Math.round(v / 10), h = Math.floor(t / 10); return words(h) + ' hundred' + (t % 10 ? ' and ' + words((t % 10) * 10) : ''); };
function years(y: number): string {
  if (y < 1.5) return 'in a year'; if (y < 20) return `in ${words(Math.round(y))} years`; if (y < 95) return `in ${words(Math.round(y / 10) * 10)} years`; if (y < 950) return `in ${y < 150 ? 'a' : words(Math.round(y / 100))} hundred years`;
  const say = (v: number, unit: string) => (v < 1.5 ? `in a ${unit} years` : `in ${v < 99.5 ? words(Math.round(v)) : hundreds(v)} ${unit} years`);
  return y < 950e3 ? say(y / 1e3, 'thousand') : say(y / 1e6, 'million');
}
/** The number of years the sentence actually says, so that the distance beside it is true. */
function said(y: number): number { if (y < 1.5) return 1; if (y < 20) return Math.round(y); if (y < 95) return Math.round(y / 10) * 10; if (y < 950) return y < 150 ? 100 : Math.round(y / 100) * 100; const u = y < 950e3 ? 1e3 : 1e6, v = y / u; return u * (v < 1.5 ? 1 : v < 99.5 ? Math.round(v) : Math.round(v / 10) * 10); }
function extra(cm: number): string { if (cm < 100) return `and ${words(Math.max(1, Math.round(cm)))} ${cm < 1.5 ? 'centimetre' : 'centimetres'}`; const m = Math.round(cm / 100); return m < 1000 ? `and ${m < 100 ? words(m) : num(m)} ${m === 1 ? 'metre' : 'metres'}` : ''; }

const LAST = 'In six hundred million years. Too far away, by then, to cover the Sun.';
/** A number with a sentence under it. The longest sentence there will be is set there too, unseen, so that the number stands on one line from the first to the last of them, on any telephone and in any size of type. */
const count = (km: string, line: string) => `<p class="km cn"><span>${km}</span><small>km</small></p><p class="sm two"><span class="say">${line}</span><span class="room" aria-hidden="true">${LAST}</span></p>`;
export class Ending implements Panel {
  el = h('section', 'screen end-s', '', { role: 'region', 'aria-label': 'Credits' }); cur = null; private word: Wordmark; private hold: Wait | null = null; private over = false; running = false; private t0 = 0;
  constructor(private c: Ctx) { this.word = new Wordmark(c.clock, () => c.calm(), { style: MORNING }); this.el.append(h('div', 'wash')); this.el.addEventListener('pointerdown', () => this.next()); }
  first = () => null;
  private next() { if (performance.now() - this.t0 > 700) { this.t0 = performance.now(); this.hold?.end(); } }
  key = (k: string) => { if (k === 'Enter') this.next(); return k !== 'Escape'; };
  back = () => { this.over = true; this.hold?.end(); };
  private async spread(html: string, secs: number, during?: (u: number, el: HTMLElement) => void, el = h('div', 'sp', html)) {
    if (this.over) return; if (!el.parentElement) this.el.append(el); void el.offsetWidth; el.classList.add('on'); let t = 0; const off = during ? this.c.clock.add((dt) => { t += dt; during(Math.min(1, t / secs), el); }) : null; during?.(0, el);
    await (this.hold = this.c.clock.wait(secs, true)).p; during?.(1, el); if (during && !this.over) await (this.hold = this.c.clock.wait(3.4, true)).p; off?.(); el.classList.remove('on'); await this.c.clock.wait(this.over ? 0.3 : 1.5, true).p; el.remove();
  }
  async play(): Promise<void> {
    if (this.running) return; this.running = true; this.over = false; this.t0 = performance.now(); this.el.classList.add('modal'); this.c.nav.open(this, false); await (this.hold = this.c.clock.wait(1.6, true)).p;
    await this.spread(count('384,400', 'That is how far away the Moon is tonight, give or take.'), 6.5);
    await this.spread(`<p class="big">It is leaving. The tides are what send it.</p>`, 6);
    let was = ''; await this.spread(count('', ''), 21, (u, el) => { this.c.host.distance?.(u); const e = u * u * (3 - 2 * u) * 0.35 + u * 0.65, y = Math.pow(10, e * Math.log10(6e8)), km = KM + (said(y) * CM) / 1e5, ex = extra(said(y) * CM), s = num(km) + '|' + (ex ? ex + ', ' + years(y) : cap(years(y))) + '.'; if (s === was) return; was = s; const [a, b] = s.split('|'); el.querySelector('span')!.textContent = a; el.querySelector('.say')!.textContent = u >= 1 ? LAST : cap(b); });
    if (!this.over) { const el = h('div', 'sp', ''); el.append(this.word.el, h('span', 'vh', 'Perigee.')); this.el.append(el); this.lay(el); this.word.perch(); const go = this.c.clock.wait(2.2, true); void go.p.then(() => this.word.depart(15)); const ro = () => this.lay(el); addEventListener('resize', ro); await this.spread('', 11, undefined, el); go.end(); removeEventListener('resize', ro); this.word.stop(); }
    await this.spread(`<p class="sm" style="margin:0">Geometry, light, sea and music all made in code, while you watched.</p><p class="sm" style="margin-top:.5em">Set in the Fell Types, after Igino Marini.</p>`, 6);
    await this.spread(`<p class="big">Thank you for keeping your distance.</p>`, 6.5);
    this.el.querySelectorAll('.sp').forEach((e) => e.remove()); this.el.classList.remove('modal'); this.c.nav.close(this); this.running = false;
  }
  private lay(el: HTMLElement) { const w = Math.min(innerWidth * (innerWidth < innerHeight ? 0.74 : 0.52), innerHeight * 0.8), left = parseFloat(getComputedStyle(el).left) || 60; this.word.layout(w, left, Math.min(innerWidth - left - w, w * 0.4)); }
  stop() { this.over = true; this.hold?.end(); }
}
