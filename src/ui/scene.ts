// Where the words may go. Reads the shell's world and camera (never writes them) and answers two questions about a rectangle of screen:
// how much would be hidden if words were printed there, and whether it lies on the sky or on the world.
import { R, cellDir } from '../core/grid.ts';
import { angle, dot, mad, norm, project, scale, slerp, type V3 } from '../core/math.ts';
import type { Host } from '../game/api.ts';
import type { Camera } from '../render/camera.ts';
import type { Box } from './core.ts';

/** Something worth seeing: centre and radius in CSS px, how much it matters, and how much air it wants round it. */
export interface Spot { x: number; y: number; r: number; k: number; air?: number; /** one of the two */ one?: boolean; moon?: boolean }
/** The disc of a moon standing over `dir`, or of the noon sun, which hangs in the same sky: about as large as the renderer draws it (it is never let fill the picture). Null behind the eye. */
export function disc(host: Host, dir?: V3, c: Camera | undefined = host.cam): { x: number; y: number; r: number } | null {
  const w = host.world; if (!w || !c) return null; const d = dir ?? w.moon.dir, q = project(c.vp, scale(d, w.moonR)); if (q[2] <= 0.5) return null;
  const n = w.moon.near, s = (1.9 * c.proj[5]) / Math.max(0.05, project(c.vp, scale(d, (1 + w.recede * 3.8) * R * 1.75))[2]), cap = 0.33 * Math.min(1, c.proj[5] / c.proj[0]); return { x: ((q[0] + 1) / 2) * innerWidth, y: ((1 - q[1]) / 2) * innerHeight, r: ((s / Math.pow(1 + (s / cap) ** 4, 0.25)) * (n < 0.5 ? 0.76 + 0.48 * n : 0.66 + 0.68 * n) * innerHeight) / 2 };
}
/** What must not be printed over while there is any other place for the words: her, the lamp she is sent to or has just lit; then the one that is next, and the moon, who may be wanted at any moment. */
const HER = 40, NOW = 40, NEXT = 26, MOON = 18, FRESH = 7;
/** `c`: the picture they are looked for in, the one that stands or the one that is on its way. */
export function spots(host: Host, c: Camera | undefined = host.cam): Spot[] {
  const w = host.world, W = innerWidth, H = innerHeight, out: Spot[] = []; if (!w || !c) return out;
  const px = H / 2 * c.proj[5], put = (p: V3, size: number, k: number) => {
    { const b = dot(p, norm([c.eye[0] - p[0], c.eye[1] - p[1], c.eye[2] - p[2]])); if (b < 0 && dot(p, p) - b * b < R * R * 0.98) return; } // (hidden once the world is in the way; what stands on its very rim is still to be seen)
    const q = project(c.vp, p); if (q[2] <= 0.5) return; const x = ((q[0] + 1) / 2) * W, y = ((1 - q[1]) / 2) * H, r = (size * px) / q[2]; if (x > -r && x < W + r && y > -r && y < H + r) out.push({ x, y, r: Math.max(r, 14), k }); };
  const on = (at: V3, h: number, size: number, k: number) => put(scale(at, R + w.terrain.height(at) + h), size, k), me = w.walkers[w.active], goals = w.walkers.map((x) => x.goal?.then?.target ?? x.goal?.target);
  const signs = host.signs ?? []; w.walkers.forEach((e, i) => { const n = out.length; put(scale(e.pos, R + e.alt + 0.3), 0.5, e === me ? HER : HER * 0.7); if (out.length > n) { out[n].one = true; const g = signs[i]; if (g) out.push({ x: out[n].x + g.x, y: out[n].y + g.y, r: g.r + 4, k: 16 }); /* (the sign beside her, that says what she is waiting for) */ } });
  for (const l of w.lamps) { const lit = l.lit && l.t > 0 && w.t - l.t < FRESH, sent = goals.includes(l.id), /** at the end: the one they stand by is in every picture of them */ by = w.complete && w.walkers.some((e) => angle(e.pos, l.at) * R < 2); if (l.lit && !lit && !sent && !by) continue; const n = out.length; on(l.at, 0.4, 0.5, lit || sent ? NOW : by || l.id === host.due ? NEXT : 9); if (out.length > n) out[n].air = 20; } // each wears a small mark, and it is what everybody is looking for
  for (const s of w.sluices) on(s.at, 0.3, 0.6, 5);
  for (const e of w.walkers) if (e.goal && e.state !== 'wait') { const to = e.goal.at, d = angle(e.pos, to) * R, near = Math.min(d, 1.8); on(slerp(e.pos, to, near / Math.max(d, 1e-3)), 0.3, 0.5, 16); if (d > 2.4) on(to, 0.3, 0.5, d < 6 ? 12 : 5); } /* (where whoever is walking will be before the words have been read) */ if (w.sun?.scorch) for (const e of w.walkers) for (let i = e.pi + 8; e.goal && i < e.path.length && i < e.pi + 96; i += 12) on(cellDir(e.path[i]), 0.1, 0.4, 4); /* (at noon the road before her is what the shadow is drawn along) */ for (const b of w.boats) on(b.at, 0.2, 0.7, 4); for (const b of w.whales) on(b.at, 0.2, 1.3, 6);
  const m = disc(host, c === host.cam ? undefined : w.moon.target, c); if (m) out.push({ ...m, k: w.complete && !w.def.closing?.moon ? 8 : MOON, moon: true }); if (w.sun?.scorch) { const s = disc(host, w.sun.dir, c); if (s && !behind(c.eye, scale(w.sun.dir, w.moonR))) out.push({ x: s.x, y: s.y, r: s.r * 0.75, k: 6 }); } // (a small seal with long rays)
  const q = host.about; if (q?.moon) { const g = disc(host, q.moon, c); if (g) out.push({ ...g, k: 24 }); } if (q?.at) on(q.at, 0.4, 0.5, 30); // (words that say "here" and lie on it are no use)
  return out;
}
/** Can the head of a lamp that stands there be seen in the picture? */
export function inPicture(host: Host, at: V3): boolean {
  const w = host.world, c = host.cam; if (!w || !c) return false; const p = scale(at, R + w.terrain.height(at) + 0.4), q = project(c.vp, p); return q[2] > 0.5 && Math.abs(q[0]) < 0.97 && Math.abs(q[1]) < 0.96 && dot(at, norm([c.eye[0] - p[0], c.eye[1] - p[1], c.eye[2] - p[2]])) > -0.06;
}
/** The rings of the help, as boxes for a mark at the edge to keep off: the thing it speaks of, and where the moon is to stand. */
export function rings(host: Host): Box[] {
  const q = host.about, w = host.world, c = host.cam, out: Box[] = [], box = (x: number, y: number, r: number) => { if (x > -r && x < innerWidth + r && y > -r && y < innerHeight + r) out.push({ left: x - r, right: x + r, top: y - r, bottom: y + r }); }; if (!q || !w || !c) return out;
  if (q.at) { const p = project(c.vp, scale(q.at, R + w.terrain.height(q.at) + 0.35)); if (p[2] > 0.5) box(((p[0] + 1) / 2) * innerWidth, ((1 - p[1]) / 2) * innerHeight, 24); } if (q.moon) { const g = disc(host, q.moon); if (g) box(g.x, g.y, g.r); } return out;
}
/** Is the world between the eye and this? */
export const behind = (e: V3, p: V3) => { const v: V3 = [p[0] - e[0], p[1] - e[1], p[2] - e[2]], d = Math.hypot(...v), t = -dot(v, e) / d; return t > 0 && t < d && dot(e, e) - t * t < (R - 0.3) ** 2; };
export const cross = (a: Box, b: Box) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
/** What printing over `b` would cost. */
export function cost(b: Box, S: Spot[]): number {
  let s = 0; for (const p of S) { const dx = Math.max(b.left - p.x, 0, p.x - b.right), dy = Math.max(b.top - p.y, 0, p.y - b.bottom), d = Math.hypot(dx, dy), a = p.air ?? 10; if (d < p.r + a) s += p.k * (d < p.r ? 1 - (0.5 * d) / p.r : 0.5 * (1 - (d - p.r) / a)); } // (the thing itself, and then less and less, the air round it)
  return s;
}
/** The share of a rectangle that lies on the world rather than on the sky, 0..1; or, `sea`, on open water (what freezes is as pale as the shore). The sea is taken where it stands: at the very end that is far above the globe it began on. */
export function onWorld(host: Host, b: Box, sea = false, c: Camera | undefined = host.cam): number {
  const w = host.world; if (!c || !w || (sea && w.def.ice)) return 0; let n = 0; const ee = dot(c.eye, c.eye), skin = (p: V3) => R + 0.05 + Math.max(-1, w.water.surfaceAt(p));
  for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
    const x = b.left + ((b.right - b.left) * (i + 0.5)) / 7, y = b.top + ((b.bottom - b.top) * (j + 0.5)) / 3, d = c.ray((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), t = dot(c.eye, d); if (t >= 0) continue;
    let p: V3 | null = norm(mad(c.eye, d, -t)); for (let k = 0; k < 2 && p; k++) { const q: number = t * t - ee + skin(p) ** 2; p = q > 0 ? norm(mad(c.eye, d, -t - Math.sqrt(q))) : null; } if (p && (!sea || w.water.depthAt(p) > 0.1)) n++;
  }
  return n / 21;
}
/** Push a mark of radius `r` out of every box by the shortest way that stays in the window. */
export function clearOf(x: number, y: number, r: number, boxes: Box[], W = innerWidth, H = innerHeight): [number, number] {
  const e = r + 8, ok = (a: number, b: number) => a >= e && a <= W - e && b >= e && b <= H - e; x = Math.min(W - e, Math.max(e, x)); y = Math.min(H - e, Math.max(e, y));
  for (let n = 0; n < 8; n++) {
    const b = boxes.find((q) => x > q.left - e && x < q.right + e && y > q.top - e && y < q.bottom + e); if (!b) break;
    const to = ([[b.left - e - 1, y], [b.right + e + 1, y], [x, b.top - e - 1], [x, b.bottom + e + 1]] as [number, number][]).filter(([p, q]) => ok(p, q)).sort((p, q) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y));
    const free = to.find(([p, q]) => !boxes.some((o) => p > o.left - e && p < o.right + e && q > o.top - e && q < o.bottom + e)) ?? to[0]; if (!free) break; [x, y] = free;
  }
  return [x, y];
}
/** The same for a mark that belongs on the edge of the window in a direction: slide along the edge, whichever way is shorter, until nothing is under it. */
export function edgeAt(x: number, y: number, r: number, boxes: Box[], W = innerWidth, H = innerHeight): [number, number] {
  const e = r + 8, a = W / 2 - e, b = H / 2 - e, on = (t: number): [number, number] => { const c = Math.cos(t), s = Math.sin(t), k = Math.min(a / Math.max(1e-4, Math.abs(c)), b / Math.max(1e-4, Math.abs(s))); return [W / 2 + c * k, H / 2 + s * k]; }, t0 = Math.atan2(y, x);
  for (let i = 0; i < 90; i++) for (const s of i ? [1, -1] : [1]) { const p = on(t0 + s * i * 0.02); if (!boxes.some((q) => p[0] > q.left - e && p[0] < q.right + e && p[1] > q.top - e && p[1] < q.bottom + e)) return p; }
  return clearOf(...on(t0), r, boxes, W, H);
}
