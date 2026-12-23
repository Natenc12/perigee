// Small things every screen needs: elements, time, focus.
import type { Host } from '../game/api.ts';

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '', attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; for (const k in attrs) e.setAttribute(k, attrs[k]); if (tag === 'button') e.setAttribute('type', 'button'); return e;
}
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Set prose the way a compositor would: real quotes, ellipses, and no lonely "I" or last word at the end of a line. */
export function typo(s: string): string {
  return s.replace(/\.\.\./g, '…').replace(/(^|[\s(\[“])'/g, '$1‘').replace(/'/g, '’').replace(/(^|[\s(\[])"/g, '$1“').replace(/"/g, '”').replace(/\s--\s/g, ' – ').replace(/\b(I|a|A)\s(?=\S)/g, '$1\u00a0');
}
/** "Ebba is seven" stands alone without a stop; "Ebba is sixty. Flora is thirty." keeps both. */
export const yearLine = (s: string) => typo(s.trim().replace(/\.$/, '') + (/\.\s/.test(s) ? '.' : ''));
const ONES = 'no one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export const words = (n: number): string => (n < 20 ? ONES[n] : n < 100 ? TENS[(n / 10) | 0] + (n % 10 ? '-' + ONES[n % 10] : '') : String(n));
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One animation loop for the whole interface, running only while something needs it. `held` stops narration time while a menu is open. */
export class Clock {
  private subs = new Set<(dt: number) => void>(); private raf = 0; private last = 0; held = false;
  add(fn: (dt: number) => void): () => void { this.subs.add(fn); if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } return () => { this.subs.delete(fn); }; }
  private tick = (now: number) => { const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; this.last = now; for (const f of [...this.subs]) f(dt); this.raf = this.subs.size ? requestAnimationFrame(this.tick) : 0; };
  /** Time that stops when the tab hides, and (unless `always`) when the interface is held. */
  wait(secs: number, always = false): Wait { return new Wait(this, secs, always); }
}
export class Wait {
  readonly p: Promise<void>; private go!: () => void; private off: () => void; private t = 0;
  constructor(clock: Clock, secs: number, always: boolean) { this.p = new Promise((r) => (this.go = r)); this.off = clock.add((dt) => { if (clock.held && !always) return; if ((this.t += dt) >= secs) this.end(); }); if (secs <= 0) this.end(); }
  end() { this.off?.(); this.go(); }
}

export interface Panel {
  el: HTMLElement;
  /** what to focus when it opens */ first?: () => HTMLElement | null;
  /** Escape / gamepad B; absent = nothing happens */ back?: () => void;
  /** the marker follows the focus */ mark?: (to: HTMLElement) => void;
  /** first refusal on keys; true = handled */ key?: (k: string, at: HTMLElement | null) => boolean;
  /** the last focused control */ cur?: HTMLElement | null;
}
export interface Ctx { root: HTMLElement; host: Host; clock: Clock; nav: Nav; calm(): boolean; touch(): boolean }

/** A stack of panels. Arrow keys go to whatever is nearest in that direction, so the same rule serves a menu, a form and the almanac. */
export class Nav {
  stack: Panel[] = []; private quiet = 0; /** the focus is following a mouse, so nothing should move under it */ pointing = false;
  constructor(private host: () => Host) {}
  get top(): Panel | undefined { return this.stack[this.stack.length - 1]; }
  /** Stays true for a moment after closing so that the key which closed a panel is not also a move in the game. */
  get busy() { return this.stack.length > 0 || performance.now() < this.quiet; }
  open(p: Panel, focus = true) {
    if (this.stack.includes(p)) return; const under = this.top; if (under) { under.el.classList.remove('on'); under.el.inert = true; }
    this.stack.push(p); p.el.inert = false; p.el.classList.add('on'); if (focus) this.focus(p.first?.() ?? this.items(p)[0], true);
  }
  close(p = this.top) {
    if (!p) return; const was = this.top === p; this.stack = this.stack.filter((q) => q !== p); p.el.classList.remove('on'); p.el.inert = true; this.quiet = performance.now() + 140;
    if (was && this.top) { this.top.el.inert = false; this.top.el.classList.add('on'); this.focus(this.top.cur ?? this.items(this.top)[0], true); } else if (!this.top) (document.activeElement as HTMLElement | null)?.blur?.();
  }
  clear() { while (this.stack.length) { const p = this.stack.pop()!; p.el.classList.remove('on'); p.el.inert = true; this.quiet = performance.now() + 140; } if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.pg')) document.activeElement.blur(); }
  items(p: Panel): HTMLElement[] { return [...p.el.querySelectorAll<HTMLElement>('[data-f]')].filter((e) => !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0 && !e.closest('[inert]')); }
  focus(e: HTMLElement | null | undefined, silent = false) { if (!e) return; const p = this.top; if (p) { if (p.cur !== e && !silent) this.host().sound('move'); p.cur = e; p.mark?.(e); } if (document.activeElement !== e) e.focus({ preventScroll: true }); }
  wire(root: HTMLElement) {
    root.addEventListener('focusin', (ev) => { const e = (ev.target as HTMLElement).closest<HTMLElement>('[data-f]'), p = this.top; if (e && p && p.el.contains(e) && p.cur !== e) this.focus(e); });
    root.addEventListener('pointerover', (ev) => { if (ev.pointerType !== 'mouse' || ev.buttons) return; const e = (ev.target as HTMLElement).closest<HTMLElement>('[data-f]'), p = this.top; if (e && p && p.el.contains(e) && !(e as HTMLButtonElement).disabled && p.cur !== e) { this.pointing = true; this.focus(e); this.pointing = false; } });
  }
  /** Returns true when the key was used. */
  key(ev: KeyboardEvent): boolean {
    const p = this.top; if (!p || ev.ctrlKey || ev.metaKey || ev.altKey) return false; const k = ev.key === ' ' || ev.key === 'Spacebar' ? 'Enter' : ev.key; const items = this.items(p);
    const at = (p.cur && items.includes(p.cur) ? p.cur : items[0]) ?? null;
    if (k === 'Tab') { if (!items.length) return true; const i = at ? items.indexOf(at) : 0; this.focus(items[(i + (ev.shiftKey ? -1 : 1) + items.length) % items.length]); return true; }
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') { if (!p.back || ev.repeat) return !!p.back; this.host().sound('back'); p.back(); return true; }
    if (p.key?.(k, at)) return true;
    if (k === 'Enter') { if (!ev.repeat && at) { if (document.activeElement !== at) this.focus(at, true); const f = at.onclick; at.click(); at.onclick = null; setTimeout(() => (at.onclick ??= f)); } return true; } // a gamepad's Enter is followed by a click of its own: one press, one action
    const d = k === 'ArrowUp' ? [0, -1] : k === 'ArrowDown' ? [0, 1] : k === 'ArrowLeft' ? [-1, 0] : k === 'ArrowRight' ? [1, 0] : null;
    if (d) { if (at) this.focus(this.toward(items, at, d[0], d[1]) ?? at); return true; }
    if (k === 'Home' || k === 'End') { this.focus(items[k === 'Home' ? 0 : items.length - 1]); return true; }
    return false;
  }
  private toward(items: HTMLElement[], at: HTMLElement, dx: number, dy: number): HTMLElement | null {
    const a = at.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2; let best: HTMLElement | null = null, s = Infinity, far: HTMLElement | null = null, fs = 0;
    for (const e of items) { if (e === at) continue; const r = e.getBoundingClientRect(), along = dx ? dx * ((r.left + r.right) / 2 - ax) : dy * ((r.top + r.bottom) / 2 - ay);
      const across = dx ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
      if (along > 3) { const v = along + across * 4 + (across ? 60 : 0); if (v < s) { s = v; best = e; } } else if (dy && -along > fs && !across) { fs = -along; far = e; } }
    return best ?? far;
  }
}
