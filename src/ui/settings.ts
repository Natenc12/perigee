// Settings, printed as a form: scales to slide a moon along, words to put a ring round.
import type { Settings } from '../game/api.ts';
import { figure, litPath, rng } from './glyphs.ts';
import { h, type Ctx, type Panel } from './core.ts';
import { paperTile, trim } from './print.ts';

type Opt = [value: Settings[keyof Settings], label: string];
const ROWS: { k: keyof Settings; label: string; opts?: Opt[] }[] = [
  { k: 'music', label: 'Music' }, { k: 'sound', label: 'Sound' },
  { k: 'text', label: 'Text', opts: [['normal', 'Normal'], ['large', 'Large']] },
  { k: 'motion', label: 'Motion', opts: [['full', 'Full'], ['calm', 'Calm']] },
  { k: 'rings', label: 'Tide rings', opts: [['dragging', 'While moving'], ['always', 'Always'], ['never', 'Never']] },
  { k: 'hints', label: 'Hints', opts: [[true, 'On'], [false, 'Off']] },
  { k: 'quality', label: 'Picture', opts: [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] },
];
/** A ring drawn round a word in one go, a little past where it began. */
const ring = (seed: number) => { const R = rng(seed), j = (n: number) => (R() - 0.5) * n; return `<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" vector-effect="non-scaling-stroke" d="M${66 + j(8)} ${4 + j(2)}C${36 + j(8)} ${0.5 + j(1)} ${3 + j(2)} ${5 + j(3)} ${2 + j(1)} ${20 + j(4)}C${1 + j(1)} ${35 + j(3)} ${28 + j(8)} ${39 + j(1)} ${52 + j(6)} ${38.6 + j(1)}C${82 + j(6)} ${38 + j(1)} ${99 + j(1)} ${32 + j(3)} ${98.5 + j(1)} ${19 + j(3)}C${98 + j(1)} ${7 + j(2)} ${74 + j(6)} ${1.6 + j(1)} ${52 + j(6)} ${2.6 + j(1.4)}"/></svg>`; };

export class SettingsPanel implements Panel {
  el = h('section', 'screen modal set night', '', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings' }); cur: HTMLElement | null = null;
  private leaf = h('div', 'leaf'); private rows = h('div', 'rows'); private markEl = h('span', 'mark', figure('child')); private end = h('div', 'end'); private asking = false;
  constructor(private c: Ctx, private done: () => void, private changed: () => void) {
    this.leaf.style.backgroundImage = paperTile(); trim(this.leaf, 12); this.leaf.append(h('h2', 'cn', 'Settings'), this.rows, this.end, this.markEl); this.el.append(h('div', 'wash'), this.leaf);
    for (const r of ROWS) this.rows.append(r.opts ? this.choice(r.k, r.label, r.opts) : this.slider(r.k as 'music' | 'sound', r.label)); this.foot();
  }
  back = () => { if (this.asking) { this.asking = false; this.foot('erase'); } else this.done(); };
  private put<K extends keyof Settings>(k: K, v: Settings[K]) { this.c.host.set(k, v); this.changed(); }

  private slider(k: 'music' | 'sound', label: string) {
    const row = h('div', 'row', `<span class="lab" id="pg-l-${k}"><span>${label}</span></span>`), s = h('div', 'sl', '', { role: 'slider', tabindex: '0', 'data-f': '', 'data-k': k, 'aria-labelledby': 'pg-l-' + k, 'aria-valuemin': '0', 'aria-valuemax': '100' });
    let d = 'M0 20H200'; for (let i = 0; i <= 10; i++) d += `M${i * 20} ${i % 5 ? 14.5 : 10}V20`; s.innerHTML = `<svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path class="rl" d="${d}"/></svg><span class="hd"><svg viewBox="-26 -26 52 52" aria-hidden="true"><circle class="m-dark" r="23"/><path class="m-lit"/><circle class="m-rim" r="23"/></svg></span>`;
    let held = false, tick = -1; const to = (v: number) => { v = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100; if (v === this.c.host.settings[k]) return; this.put(k, v); this.show(s, v); const n = Math.round(v * 20); if (n !== tick) { tick = n; this.c.host.sound('tick'); } };
    const at = (e: PointerEvent) => { const r = s.getBoundingClientRect(); to((e.clientX - r.left) / r.width); };
    s.addEventListener('pointerdown', (e) => { if (e.button) return; held = true; s.setPointerCapture(e.pointerId); at(e); }); s.addEventListener('pointermove', (e) => { if (held) at(e); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) s.addEventListener(t, () => (held = false));
    (s as any).nudge = (n: number) => to(this.c.host.settings[k] + n * 0.05); row.append(s); return row;
  }
  private show(s: HTMLElement, v: number) { const hd = s.querySelector<HTMLElement>('.hd')!; hd.style.left = v * 100 + '%'; hd.querySelector('.m-lit')!.setAttribute('d', litPath(23, Math.max(0.0001, v) * Math.PI)); s.setAttribute('aria-valuenow', String(Math.round(v * 100))); }
  private choice(k: keyof Settings, label: string, opts: Opt[]) {
    const row = h('div', 'row', `<span class="lab" id="pg-l-${k}"><span>${label}</span></span>`), g = h('div', 'opts', '', { role: 'radiogroup', 'aria-labelledby': 'pg-l-' + k, 'data-k': k });
    opts.forEach(([v, name], i) => { const b = h('button', '', `${name}${ring(name.length * 31 + i)}`, { role: 'radio' }); b.onclick = () => { if (this.c.host.settings[k] !== v) { this.c.host.sound('tick'); this.put(k, v as never); } this.sync(); this.c.nav.focus(b, true); }; g.append(b); }); (g as any).opts = opts; row.append(g); return row;
  }
  /** Redraw every control from the shell's settings. Only the ringed word of each row can be focused; left and right move the ring. */
  sync() {
    const s = this.c.host.settings; for (const k of ['music', 'sound'] as const) this.show(this.rows.querySelector(`.sl[data-k=${k}]`)!, s[k]);
    this.rows.querySelectorAll<HTMLElement>('.opts').forEach((g) => { const opts = (g as any).opts as Opt[]; [...g.children].forEach((b, i) => { const on = opts[i][0] === s[g.dataset.k as keyof Settings]; b.setAttribute('aria-checked', String(on)); (b as HTMLElement).tabIndex = on ? 0 : -1; if (on) (b as HTMLElement).dataset.f = ''; else delete (b as HTMLElement).dataset.f; }); });
  }
  first = () => { this.asking = false; this.foot(); this.sync(); return this.rows.querySelector<HTMLElement>('.sl'); };
  private foot(focus?: 'erase') {
    this.end.replaceChildren(); const back = h('button', 'back', '<span>Done</span>', { 'data-f': '' }); back.onclick = () => { this.c.host.sound('back'); this.done(); };
    if (this.asking) {
      const q = h('div', 'ask-erase', '<p>Erase every chapter?</p>', { role: 'group', 'aria-label': 'Erase every chapter?' }), keep = h('button', '', '<span>Keep them</span>', { 'data-f': '' }), yes = h('button', '', '<span>Erase</span>', { 'data-f': '' });
      keep.onclick = () => { this.c.host.sound('back'); this.asking = false; this.foot('erase'); }; yes.onclick = () => { this.c.host.sound('press'); this.asking = false; this.c.host.erase(); this.changed(); this.foot(); const p = this.end.querySelector('button')!; p.innerHTML = '<span>Erased</span>'; p.disabled = true; this.c.nav.focus(this.end.querySelector<HTMLElement>('.back'), true); };
      q.append(keep, yes); this.end.append(q, back); this.c.nav.focus(keep, true);
    } else { const er = h('button', 'erase', '<span>Erase progress</span>', { 'data-f': '' }); er.onclick = () => { this.c.host.sound('press'); this.asking = true; this.foot(); }; this.end.append(er, back); if (focus) this.c.nav.focus(er, true); }
  }
  mark = (e: HTMLElement) => {
    this.el.querySelectorAll('.now').forEach((x) => x.classList.remove('now')); const row = e.closest<HTMLElement>('.row'); (row ?? e).classList.add('now');
    const l = this.leaf.getBoundingClientRect(), base = (row ? row.querySelector('.lab')! : e).getBoundingClientRect(), em = parseFloat(getComputedStyle(this.leaf).fontSize); this.markEl.style.transform = `translate(${(Math.max(0.25 * em, base.left - l.left - 1.8 * em) + 1.9 * em).toFixed(1)}px,${(base.top + base.height / 2 - l.top + this.leaf.scrollTop - 1.02 * em).toFixed(1)}px)`;
    const t = (row ?? e).getBoundingClientRect(); if (t.top < l.top + 8) this.leaf.scrollTop -= l.top + 24 - t.top; else if (t.bottom > l.bottom - 8) this.leaf.scrollTop += t.bottom - l.bottom + 24;
  };
  age(a: Parameters<typeof figure>[0]) { this.markEl.innerHTML = figure(a); }
  key(k: string, at: HTMLElement | null) {
    if (at && (k === 'ArrowUp' || k === 'ArrowDown')) { // by row, whatever word in it is ringed; the foot is one row
      const rows: HTMLElement[] = [...this.rows.querySelectorAll<HTMLElement>('[data-f]')], foot = this.end.querySelector<HTMLElement>('[data-f]')!, n = rows.length, i = rows.indexOf(at), j = ((i < 0 ? n : i) + (k === 'ArrowUp' ? -1 : 1) + n + 1) % (n + 1); this.c.nav.focus(j === n ? foot : rows[j]); return true;
    }
    if (!at || (k !== 'ArrowLeft' && k !== 'ArrowRight')) return false; const d = k === 'ArrowLeft' ? -1 : 1;
    if ((at as any).nudge) { (at as any).nudge(d); return true; } const g = at.closest<HTMLElement>('.opts'); if (!g) return false;
    const i = [...g.children].indexOf(at) + d; (g.children[i] as HTMLElement | undefined)?.click(); return true;
  }
}
