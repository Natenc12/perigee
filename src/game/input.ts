// Everything a hand can do, turned into a few intentions. Pointer (mouse, pen, touch), keyboard, gamepad.
export interface Intent {
  /** One-finger / left-button drag, in CSS pixels */ drag(dx: number, dy: number): void; dragStart(x: number, y: number): void; dragEnd(): void;
  tap(x: number, y: number): void; hover(x: number, y: number): void;
  orbit(dx: number, dy: number): void; zoom(f: number): void;
  cycle(d: number): void; callTarget(): void; hint(): void; pause(): void; walker(i: number): void;
}
export class Input {
  /** Held analogue state, −1..1: moon steering, camera, distance. */
  moon = { x: 0, y: 0 }; cam = { x: 0, y: 0 }; near = 0; zoomAxis = 0; last: 'mouse' | 'touch' | 'keys' | 'pad' = 'mouse';
  enabled = () => true; private keys = new Set<string>(); private pts = new Map<number, { x: number; y: number }>(); private down: { x: number; y: number; t: number; moved: boolean; button: number; multi: boolean } | null = null;
  private pinch = 0; private mid = { x: 0, y: 0 }; private padPrev: boolean[] = []; private padMenu = 0;
  constructor(el: HTMLElement, private on: Intent) {
    el.style.touchAction = 'none';
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled()) return; this.last = e.pointerType === 'touch' ? 'touch' : 'mouse'; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pts.size === 1) this.down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, button: e.button || (e.shiftKey ? 2 : 0), multi: false };
      else if (this.pts.size === 2) { if (this.down) { if (this.down.moved && !this.down.multi) on.dragEnd(); this.down.multi = true; } const [a, b] = [...this.pts.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pts.get(e.pointerId); if (!p) { if (e.pointerType !== 'touch' && this.enabled()) on.hover(e.clientX, e.clientY); return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const d = this.down; if (!d || !this.enabled()) return;
      if (this.pts.size >= 2) { const [a, b] = [...this.pts.values()], q = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; if (this.pinch > 0 && q > 0) on.zoom(q / this.pinch); this.pinch = q; on.orbit(m.x - this.mid.x, m.y - this.mid.y); this.mid = m; return; }
      if (d.multi) return; if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 9 : 5)) { d.moved = true; if (d.button === 0) on.dragStart(d.x, d.y); }
      if (d.moved) d.button === 0 ? on.drag(dx, dy) : on.orbit(dx, dy);
    });
    const up = (e: PointerEvent) => { if (!this.pts.delete(e.pointerId)) return; const d = this.down; if (this.pts.size || !d) return; this.down = null; if (d.moved && !d.multi && d.button === 0) on.dragEnd(); if (!d.moved && !d.multi && d.button === 0 && e.type === 'pointerup' && performance.now() - d.t < 600 && this.enabled()) on.tap(e.clientX, e.clientY); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.enabled()) on.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016) * (e.ctrlKey ? 4 : 1))); }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return; if (e.key === 'Escape' && !e.defaultPrevented) { on.pause(); return; } if (!this.enabled()) return;
      const k = e.code; if (/^(Arrow|Key[WASDQERFZX]|Space|Tab|Enter|Minus|Equal)/.test(k)) { if (document.activeElement && document.activeElement !== document.body && (k === 'Enter' || k === 'Space' || k === 'Tab' || k.startsWith('Arrow'))) return; e.preventDefault(); }
      this.last = 'keys'; if (e.repeat && !this.keys.has(k)) return; const first = !this.keys.has(k); this.keys.add(k); if (!first) return;
      if (k === 'Tab') on.cycle(e.shiftKey ? -1 : 1); else if (k === 'Enter' || k === 'Space') on.callTarget(); else if (k === 'KeyH') on.hint(); else if (k === 'KeyP') on.pause(); else if (k === 'Digit1') on.walker(0); else if (k === 'Digit2') on.walker(1);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); });
  }
  release() { this.keys.clear(); if (this.down?.moved && !this.down.multi && this.down.button === 0) this.on.dragEnd(); this.down = null; this.pts.clear(); }
  /** Call once per frame. menu = a panel is open: the pad then speaks to the interface as arrow/enter/escape keys. */
  poll(menu: boolean) {
    const K = (a: string, b?: string) => (this.keys.has(a) || (b !== undefined && this.keys.has(b)) ? 1 : 0), on = !menu && this.enabled();
    let mx = on ? K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA') : 0, my = on ? K('ArrowUp', 'KeyW') - K('ArrowDown', 'KeyS') : 0, cx = on ? K('KeyE') - K('KeyQ') : 0, cy = on ? K('KeyR') - K('KeyF') : 0, n = on ? K('KeyX') - K('KeyZ') : 0; const zm = on ? K('Equal') - K('Minus') : 0;
    const l0 = Math.hypot(mx, my); if (l0 > 1) { mx /= l0; my /= l0; }
    const pad = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].find((p) => p && p.connected && p.mapping === 'standard') : null;
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), b = pad.buttons.map((x) => x.pressed), hit = (i: number) => b[i] && !this.padPrev[i]; const lx = dz(pad.axes[0] ?? 0), ly = -dz(pad.axes[1] ?? 0);
      if (b.some(Boolean) || lx || ly) this.last = 'pad';
      if (menu) { const now = performance.now(), key = (k: string) => { const t = document.activeElement ?? document.body; t.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true })); if (k === 'Enter' && t instanceof HTMLElement && t !== document.body) t.click(); }; const dir = hit(12) || (ly > 0.6 && now > this.padMenu) ? 'ArrowUp' : hit(13) || (ly < -0.6 && now > this.padMenu) ? 'ArrowDown' : hit(14) || (lx < -0.6 && now > this.padMenu) ? 'ArrowLeft' : hit(15) || (lx > 0.6 && now > this.padMenu) ? 'ArrowRight' : ''; if (dir) { this.padMenu = now + 240; key(dir); } if (hit(0)) key('Enter'); if (hit(1) || hit(9)) key('Escape'); }
      else if (this.enabled()) { mx += lx; my += ly; cx += dz(pad.axes[2] ?? 0); cy += -dz(pad.axes[3] ?? 0); n += (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0); if (hit(5)) this.on.cycle(1); if (hit(4)) this.on.cycle(-1); if (hit(0)) this.on.callTarget(); if (hit(2)) this.on.hint(); if (hit(3)) this.on.walker(-1); if (hit(9)) this.on.pause(); }
      this.padPrev = b;
    }
    this.moon = { x: mx, y: my }; this.cam = { x: cx, y: cy }; this.near = n; this.zoomAxis = zm;
  }
}
