// Everything a hand can do, turned into a few intentions. Pointer (mouse, pen, touch), keyboard, gamepad.
export interface Intent {
  /** One finger or the left button: where the press began, then every movement since (the first one includes the few px it took to be sure it was a drag). */ dragStart(x: number, y: number): void; drag(dx: number, dy: number, x: number, y: number): void; dragEnd(): void;
  /** A press has come down on the world, whatever becomes of it. */ press(x: number, y: number): void; tap(x: number, y: number): void; /** The pointer rests here; null: it is nowhere over the world. */ hover(at: { x: number; y: number } | null): void;
  /** Two fingers or the right button turn the view, px; and where the hand is by then. */ orbit(dx: number, dy: number, x: number, y: number): void; /** …and zoom, with the place between the fingers or under the arrow. */ zoom(f: number, x?: number, y?: number): void;
  cycle(d: number): void; callTarget(): void; hint(): void; pause(): void; walker(i: number): void; /** nothing but the picture, or everything back */ bare(): void; /** the whole screen, or the window again */ full(): void;
}
type Press = { x: number; y: number; t: number; /** the button of the mouse it began with, as a bit of `buttons` */ bit: number; turn: boolean; on: boolean; tap: boolean; slack: number };
const HELD = /^(Arrow(Up|Down|Left|Right)|Key[WASDQETGZX]|Minus|Equal|NumpadAdd|NumpadSubtract)$/, ONCE = /^(Tab|Enter|NumpadEnter|Space|Key[HV]|Digit[12]|Numpad[12])$/;

export class Input {
  /** Held analogue state, −1..1: moon steering, camera, distance. */
  moon = { x: 0, y: 0 }; cam = { x: 0, y: 0 }; near = 0; zoomAxis = 0; /** what the player last used */ last: 'mouse' | 'touch' | 'keys' | 'pad' = typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (hover: none)').matches ? 'touch' : 'mouse';
  enabled = () => true; /** not yet, but in a moment */ soon = () => false; private keys = new Set<string>(); private pts = new Map<number, { x: number; y: number }>(); private press: Press | null = null;
  private span = 0; private mid = { x: 0, y: 0 }; private padPrev: boolean[] = []; private padMenu = 0; private padOff = false; private at = { x: -1, y: -1 };
  constructor(private el: HTMLElement, private on: Intent) {
    el.style.touchAction = 'none'; el.addEventListener('contextmenu', (e) => e.preventDefault()); el.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault()); // (no autoscroll under a middle-button turn)
    addEventListener('pointerdown', (e) => { this.last = e.pointerType === 'touch' ? 'touch' : 'mouse'; }, { capture: true, passive: true });
    el.addEventListener('pointerdown', (e) => {
      const late = !this.enabled(); if (late && !this.soon()) return; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } on.hover(null); on.press(e.clientX, e.clientY);
      this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.pts.size > 1) { this.endDrag(); this.press = null; this.gather(); return; }
      this.press = { x: e.clientX, y: e.clientY, t: performance.now(), bit: e.pointerType !== 'mouse' ? 0xff : e.button === 2 ? 2 : e.button === 1 ? 4 : 1, turn: e.button > 0 || e.shiftKey, on: false, tap: e.button === 0 && !late, slack: e.pointerType === 'touch' ? 10 : 5 };
    });
    // On the window, not the canvas: a press that is no longer captured must still be let go of.
    addEventListener('pointermove', (e) => {
      const p = this.pts.get(e.pointerId), mouse = e.pointerType !== 'touch';
      if (mouse && Math.hypot(e.clientX - this.at.x, e.clientY - this.at.y) > 1.5) { if (this.at.x >= 0) this.last = 'mouse'; this.at = { x: e.clientX, y: e.clientY }; }
      if (!p) { if (mouse) on.hover(this.enabled() && e.target === el && !e.buttons ? { x: e.clientX, y: e.clientY } : null); return; }
      if (mouse && !e.buttons) { this.lift(e, false); return; } // the button came up somewhere we were not told about
      { const d = this.press; if (mouse && d && !(e.buttons & d.bit)) { this.endDrag(); this.press = { x: e.clientX, y: e.clientY, t: 0, bit: e.buttons & 1 || e.buttons & 6, turn: !(e.buttons & 1), on: false, tap: false, slack: d.slack }; } } // of two buttons the first came up: the browser says so only here, and from now on the hand does what the other one means
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (!this.enabled() || (!dx && !dy)) return;
      if (this.pts.size > 1) { const s = this.span, m = this.mid; this.gather(); if (s > 8 && this.span > 8) on.zoom(this.span / s, m.x, m.y); on.orbit(this.mid.x - m.x, this.mid.y - m.y, this.mid.x, this.mid.y); return; }
      const d = this.press; if (!d) return; if (d.on) { if (d.turn) on.orbit(dx, dy, p.x, p.y); else on.drag(dx, dy, p.x, p.y); return; }
      if (Math.hypot(p.x - d.x, p.y - d.y) <= d.slack) return; d.on = true; if (d.turn) on.orbit(p.x - d.x, p.y - d.y, p.x, p.y); else { on.dragStart(d.x, d.y); on.drag(p.x - d.x, p.y - d.y, p.x, p.y); }
    }, { passive: true });
    addEventListener('pointerup', (e) => this.lift(e, true)); addEventListener('pointercancel', (e) => this.lift(e, false)); el.addEventListener('lostpointercapture', (e) => { if (e.pointerType !== 'touch' && !e.buttons) this.lift(e, false); });
    document.documentElement.addEventListener('pointerleave', () => on.hover(null));
    const wheel = (k: number, e: Event) => { const { clientX: x, clientY: y } = e as Event & { clientX?: number; clientY?: number }; if (this.enabled()) on.zoom(Math.exp(Math.max(-0.5, Math.min(0.5, k))), x, y); };
    el.addEventListener('wheel', (e) => { e.preventDefault(); wheel(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016) * (e.ctrlKey ? 5 : 1), e); }, { passive: false });
    { let s = 1; const g = (e: Event) => { e.preventDefault(); const k = (e as Event & { scale?: number }).scale ?? 1; if (e.type === 'gesturechange' && !this.pts.size) wheel(Math.log(k / s), e); s = e.type === 'gesturestart' ? 1 : k; }; for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, g, { passive: false }); } // Safari's word for a pinch on the trackpad; from fingers on the glass we have it already
    addEventListener('keydown', (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return; const k = e.code; if (e.key === 'Escape' || k === 'KeyP') { if (!e.repeat) on.pause(); return; } if (k === 'KeyF') { if (!e.repeat) on.full(); return; } // the interface has first refusal of every key; what it leaves is ours
      const held = HELD.test(k); if (!this.enabled() || !(held || ONCE.test(k))) return; const f = document.activeElement; if (f && f !== document.body && f !== el && !held && k !== 'KeyH' && k !== 'KeyV') return; // Tab and Enter belong to a button that has the focus; the moon's keys are always the moon's
      e.preventDefault(); this.last = 'keys'; const first = !this.keys.has(k); if (e.repeat && first) return; this.keys.add(k); if (!first || held) return;
      if (k === 'Tab') on.cycle(e.shiftKey ? -1 : 1); else if (k === 'KeyH') on.hint(); else if (k === 'KeyV') on.bare(); else if (/[12]$/.test(k)) on.walker(+k.slice(-1) - 1); else on.callTarget();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.key === 'Meta') this.keys.clear(); }); // (macOS keeps the keyup of anything released under ⌘ to itself)
    addEventListener('blur', () => this.release());
  }
  /** The middle of all fingers, and how far they stand from it. Measured afresh whenever one comes or goes, so the picture never jumps. */
  private gather() { const p = [...this.pts.values()], n = p.length || 1; let x = 0, y = 0, s = 0; for (const q of p) { x += q.x / n; y += q.y / n; } for (const q of p) s += Math.hypot(q.x - x, q.y - y) / n; this.mid = { x, y }; this.span = s; }
  private endDrag() { const d = this.press; if (d?.on && !d.turn) this.on.dragEnd(); }
  private lift(e: PointerEvent, clean: boolean) {
    if (!this.pts.delete(e.pointerId)) return; const n = this.pts.size, d = this.press;
    if (n > 1) return this.gather(); if (n === 1) { const [q] = this.pts.values(); this.press = { x: q.x, y: q.y, t: 0, bit: 0xff, turn: false, on: false, tap: false, slack: 22 }; return; } // the finger left over from a pinch may take the moon, once it plainly means to; it never taps
    this.press = null; if (!d) return; if (d.on) { if (!d.turn) this.on.dragEnd(); return; } if (clean && d.tap && !d.turn && performance.now() - d.t < 1200 && this.enabled()) this.on.tap(e.clientX, e.clientY);
  }
  /** Let go of everything. */
  release() { this.keys.clear(); this.endDrag(); this.press = null; this.pts.clear(); this.moon = { x: 0, y: 0 }; this.cam = { x: 0, y: 0 }; this.near = this.zoomAxis = 0; }
  private pad(): Gamepad | null { if (this.padOff) return null; try { return [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected && p.mapping === 'standard') ?? null; } catch { this.padOff = true; return null; } } // some embedded pages are not allowed to ask, and are told so by an exception, every frame
  /** Call once per frame. menu = a panel is open: the pad then speaks to the interface as arrow/enter/escape keys. */
  poll(menu: boolean) {
    const K = (...a: string[]) => (a.some((k) => this.keys.has(k)) ? 1 : 0), on = !menu && this.enabled();
    let mx = on ? K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA') : 0, my = on ? K('ArrowUp', 'KeyW') - K('ArrowDown', 'KeyS') : 0, cx = on ? K('KeyE') - K('KeyQ') : 0, cy = on ? K('KeyT') - K('KeyG') : 0, n = on ? K('KeyX') - K('KeyZ') : 0, zm = on ? K('Equal', 'NumpadAdd') - K('Minus', 'NumpadSubtract') : 0;
    const l0 = Math.hypot(mx, my); if (l0 > 1) { mx /= l0; my /= l0; }
    const pad = this.pad();
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), b = pad.buttons.map((x) => x.pressed), hit = (i: number) => b[i] && !this.padPrev[i]; const lx = dz(pad.axes[0] ?? 0), ly = -dz(pad.axes[1] ?? 0);
      if (b.some(Boolean) || lx || ly || dz(pad.axes[2] ?? 0) || dz(pad.axes[3] ?? 0)) this.last = 'pad';
      if (menu) { const now = performance.now(), key = (k: string) => { const t = document.activeElement ?? document.body; t.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true })); if (k === 'Enter' && t instanceof HTMLElement && t !== document.body) t.click(); }; const dir = hit(12) || (ly > 0.6 && now > this.padMenu) ? 'ArrowUp' : hit(13) || (ly < -0.6 && now > this.padMenu) ? 'ArrowDown' : hit(14) || (lx < -0.6 && now > this.padMenu) ? 'ArrowLeft' : hit(15) || (lx > 0.6 && now > this.padMenu) ? 'ArrowRight' : ''; if (dir) { this.padMenu = now + 240; key(dir); } if (hit(0)) key('Enter'); if (hit(1) || hit(9)) key('Escape'); }
      else if (this.enabled()) { mx += lx; my += ly; cx += dz(pad.axes[2] ?? 0); cy += -dz(pad.axes[3] ?? 0); n += (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0); zm += +!!b[12] - +!!b[13]; if (hit(5)) this.on.cycle(1); if (hit(4)) this.on.cycle(-1); if (hit(0)) this.on.callTarget(); if (hit(2)) this.on.hint(); if (hit(3)) this.on.walker(-1); if (hit(9)) this.on.pause(); if (hit(8)) this.on.bare(); }
      this.padPrev = b;
    }
    this.moon = { x: mx, y: my }; this.cam = { x: cx, y: cy }; this.near = n; this.zoomAxis = zm;
  }
}
