// Every control there is, on one printed sheet: a column each for mouse, touch, keys and gamepad. Where the four do not fit side by side, one at a time, and the one in your hand first.
import type { Host } from '../game/api.ts';
import { cap, h, type Ctx, type Panel } from './core.ts';
import { ASK, FIGURE, LAMP, PAUSE, figure } from './glyphs.ts';
import { fades, paperTile, ring, trim } from './print.ts';
import type { Device } from './verbs.ts';

const DEVS: [Device, string][] = [['mouse', 'Mouse'], ['touch', 'Touch'], ['keys', 'Keys'], ['pad', 'Gamepad']];
/** what · mouse · touch · keys · pad; `from` = the chapter that brings it in (nobody is told about it earlier) */
const ROWS: { what: string; how: [string, string, string, string]; from?: number; /** only where the page may fill the screen */ full?: boolean }[] = [
  { what: 'Move the moon', how: ['Drag the moon, or the sky', 'Drag the moon, or the sky', '[←] [↑] [↓] [→]', 'Left stick'] },
  { what: 'Send her', how: ['Click a lamp, or a place', 'Tap a lamp, or a place', '[Tab], then [Enter]', 'Bumpers, then [A]'] },
  { what: 'Turn the world', how: ['Drag the world', 'Drag the world, or two fingers', '[Q] [E], tilt [T] [G]', 'Right stick'] },
  { what: 'See less, see more', how: ['Wheel', 'Pinch', '[=] [–]', 'D-pad, up and down'] },
  { what: 'Moon far, near', how: ['The scale on the right', 'The scale on the right', '[Z] far, [X] near', 'Left, right trigger'], from: 6 },
  { what: 'Call the other one', how: ['Click her, or her name', 'Tap her, or her name', '[1] [2]', '[Y]'], from: 11 },
  { what: 'Find a lamp', how: ['Click {lamp} top left', 'Tap {lamp} top left', '[Tab]', 'Bumpers'] },
  { what: 'Be shown', how: ['Click {ask} top right', 'Tap {ask} top right', '[H]', '[X]'] },
  { what: 'Just the picture', how: ['In the pause menu', 'In the pause menu', '[V]', 'View button'] },
  { what: 'Full screen', how: ['In the pause menu', 'In the pause menu', '[F]', 'In the pause menu'], full: true },
  { what: 'Pause', how: ['Click {pause} top right', 'Tap {pause} top right', '[Esc] or [P]', 'Start'] },
];
const ARROWS: Record<string, string> = { '←': 'M22 16H9M14 10.6 8.4 16 14 21.4', '→': 'M10 16H23M18 10.6 23.6 16 18 21.4', '↑': 'M16 22V9M10.6 14 16 8.4 21.4 14', '↓': 'M16 10V23M10.6 18 16 23.6 21.4 18', '=': 'M9 13H23M9 19H23', '–': 'M9 16H23', '1': FIGURE[1], '2': FIGURE[2] }, SAY: Record<string, string> = { '←': 'left', '→': 'right', '↑': 'up', '↓': 'down', '=': 'equals', '–': 'minus', '1': 'one', '2': 'two' }, ICON: Record<string, string> = { lamp: LAMP, ask: ASK, pause: PAUSE };
const caps = (s: string) => s.replace(/\[(.+?)\]/g, (_, k: string) => `<kbd>${k.replace(/^[←→↑↓=–12]$/, (c) => `<svg viewBox="4 4 24 24" role="img" aria-label="${SAY[c]}"><path d="${ARROWS[c]}"/></svg>`)}</kbd>`).replace(/\{(\w+)\}/g, (_, k: string) => `<span class="ico i-${k}">${ICON[k]}</span>`);

export class ControlsPanel implements Panel {
  el = h('section', 'screen modal set ctl night', '', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Controls' }); cur: HTMLElement | null = null;
  private leaf = h('div', 'leaf'); private pick = h('div', 'opts', '', { role: 'radiogroup', 'aria-label': 'Controls for' }); private rows = h('div', 'rows', '', { tabindex: '-1' }); private end = h('div', 'end'); private markEl = h('span', 'mark', figure('child')); private dev: Device = 'mouse'; private doneB: HTMLElement; private fades = fades(this.rows);
  constructor(private c: Ctx, private done: () => void, private hand: () => Device) {
    this.leaf.style.backgroundImage = paperTile(); trim(this.leaf, 23); const head = h('div', 'top'); head.append(h('h2', 'cn', 'Controls'), this.pick); this.doneB = h('button', 'back', '<span>Done</span>', { 'data-f': '' }); this.doneB.onclick = () => { this.c.host.sound('back'); this.done(); };
    this.end.append(this.doneB); this.leaf.append(head, this.rows, this.end, this.markEl); this.el.append(h('div', 'wash'), this.leaf);
    DEVS.forEach(([d, name], i) => { const b = h('button', '', `${name}${ring(name.length * 17 + i)}`, { role: 'radio' }); b.dataset.d = d; b.onclick = () => { if (this.dev !== d) this.c.host.sound('tick'); this.show(d); this.c.nav.focus(b, true); }; this.pick.append(b); });
  }
  back = () => this.done();
  first = () => { this.fill(this.c.host); this.show(this.hand()); return this.narrow ? this.pick.querySelector<HTMLElement>('[data-f]') : this.doneB; };
  private get narrow() { return getComputedStyle(this.pick).display !== 'none'; }
  private fill(host: Host) {
    const far = Math.max(host.progress.unlocked, host.progress.finished ? 12 : 0) + 1; this.rows.replaceChildren(); const t = h('table'), hd = h('tr', '', '<th></th>' + DEVS.map(([d, n]) => `<th scope="col" data-d="${d}">${n}</th>`).join('')); t.append(hd);
    for (const r of ROWS) if ((!r.from || far >= r.from) && (!r.full || host.full)) t.append(h('tr', '', `<th scope="row">${cap(r.what)}</th>` + r.how.map((s, i) => `<td data-d="${DEVS[i][0]}">${caps(s)}</td>`).join(''))); this.rows.append(t);
  }
  private show(d: Device) { this.dev = d; this.leaf.dataset.d = d; for (const b of this.pick.children as unknown as HTMLElement[]) { const on = b.dataset.d === d; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on) b.dataset.f = ''; else delete b.dataset.f; } this.rows.scrollTop = 0; requestAnimationFrame(this.fades); }
  age(a: Parameters<typeof figure>[0]) { this.markEl.innerHTML = figure(a); }
  mark = (e: HTMLElement) => { this.el.querySelectorAll('.now').forEach((x) => x.classList.remove('now')); e.classList.add('now'); const l = this.leaf.getBoundingClientRect(), b = e.getBoundingClientRect(), em = parseFloat(getComputedStyle(this.leaf).fontSize), foot = this.end.contains(e); this.markEl.style.opacity = foot ? '1' : '0'; this.markEl.style.transform = `translate(${(b.left - l.left - 0.05 * em).toFixed(1)}px,${(b.top + b.height / 2 - l.top - 1.02 * em).toFixed(1)}px)`; };
  key(k: string, at: HTMLElement | null) {
    if (k === 'PageDown' || k === 'PageUp') { this.rows.scrollBy({ top: (k === 'PageDown' ? 0.8 : -0.8) * this.rows.clientHeight }); return true; } if (!this.narrow) { if (k !== 'ArrowDown' && k !== 'ArrowUp') return false; this.rows.scrollBy({ top: (k === 'ArrowDown' ? 0.5 : -0.5) * this.rows.clientHeight }); return true; }
    if (at && this.pick.contains(at) && (k === 'ArrowLeft' || k === 'ArrowRight')) { (this.pick.children[[...this.pick.children].indexOf(at) + (k === 'ArrowLeft' ? -1 : 1)] as HTMLElement | undefined)?.click(); return true; }
    if (k === 'ArrowDown' && at !== this.doneB && this.rows.scrollTop + this.rows.clientHeight < this.rows.scrollHeight - 4) { this.rows.scrollBy({ top: this.rows.clientHeight * 0.7 }); return true; } return false; // read to the foot of the sheet before leaving it
  }
}
