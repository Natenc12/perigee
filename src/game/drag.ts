// One continuous map between a hand on the glass and the moon on her sphere. Pure: a lens, a place, a movement in; a place out. Tested by tools/drag.mjs.
//
// What is drawn goes with the hand. Taken by her disc she is under the finger (`spot`), on whichever side of the world she is seen; moved from afar her drawn place
// goes the hand's way (`carry`, `tow`). Two things only a globe can do to that:
//   Her outline. Past it there is nothing under the finger. There she is held at the edge for a while (`pin`), so that the crossing is felt, and goes over the rim
//   and round the back if the hand goes on, the farther out the farther behind; and the same way home.
//   The world's own outline. A hand that takes her from behind across it wants her in front, not out of sight: she comes round to the near side, to that very place.
// So a pull inward always brings her to the front, and only a push past her outline hides her. When she is out of sight already, `carry` unrolls the sphere on the
// window: a pull inward winds her in over the rim. Nothing here remembers a camera: the answer depends on where she is now and which way the hand goes.
import { M4, V3, angle, clamp, cross, dot, lerp, mad, norm, scale, smooth, sub, tangent } from '../core/math.ts';

/** The part of a camera the map needs. */
export interface Lens { /** how far past her outline, CSS px, a hand has to go before she goes over the rim */ pin: number; eye: V3; right: V3; top: V3; /** from the scene toward the eye */ back: V3; /** focal length, CSS px */ f: number; /** where the optical axis meets the window, CSS px */ cx: number; cy: number; w: number; h: number }
export const lens = (c: { eye: V3; right: V3; top: V3; view: M4; proj: M4 }, w: number, h: number): Lens => ({ eye: c.eye, right: c.right, top: c.top, back: [c.view[2], c.view[6], c.view[10]], f: (c.proj[5] * h) / 2, cx: (w / 2) * (1 - c.proj[8]), cy: (h / 2) * (1 + c.proj[9]), w, h, pin: Math.max(48, Math.min(100, 0.16 * Math.min(w, h))) });

/** Where a world point is drawn: CSS px, and its depth before the eye (≤ 0: behind it). */
export function place(L: Lens, p: ArrayLike<number>): [number, number, number] {
  const v = sub(p, L.eye), z = -dot(v, L.back), k = L.f / (Math.abs(z) < 1e-6 ? 1e-6 : z); return [L.cx + dot(v, L.right) * k, L.cy - dot(v, L.top) * k, z];
}
/** How a small step t from p moves on the window, px (y up). */
function shift(L: Lens, p: V3, t: V3): [number, number] { const v = sub(p, L.eye), z = -dot(v, L.back), dz = -dot(t, L.back), k = L.f / z; return [(dot(t, L.right) - (dot(v, L.right) * dz) / z) * k, (dot(t, L.top) - (dot(v, L.top) * dz) / z) * k]; }

// Her outline: she is on the near side while cos β > M/D, β measured at the planet's centre from the eye.
const EDGE = 0.985; // from here on she counts as being at her outline: the last hundredth and a half of the way out is ten degrees of sky
const STEEP = 40;  // px a radian of her way must be worth at least, or she would leap there
const BACK = 1.5;  // on the back a pull works a little faster, so the way round to the front is short
const GONE = 2.4;   // …and once she is let over the rim she goes, before the hand comes to the end of the table
const CLOSE = 1.4; // an eye nearer than this many radii is treated as if it stood here: from inside her sphere there is no outline to speak of

/** Pixels to a radian of her way, taken all in all. */
const scaleOf = (L: Lens, M: number, D: number) => (L.f * M) / Math.sqrt(Math.max(D * D - M * M, 0.96 * M * M));
/** The angles from the eye's side at which she comes to her outline and, over the top, leaves it on the back. */
const rims = (M: number, D: number): [number, number] => { const h = Math.asin(EDGE), a = Math.asin(Math.min(1, (EDGE * M) / D)); return [h - a, Math.PI - h - a]; };

/** The tangent at n (radians per px) along which she answers a hand moving in the unit direction (ux, uy), y up. A key has no finger for her to keep to: it brings her straight in. */
function answer(L: Lens, M: number, n: V3, ux: number, uy: number, key: boolean): V3 {
  const D = Math.hypot(...L.eye), e = scale(L.eye, 1 / D), cb = dot(n, e); let a: V3 = mad(scale(n, cb), e, -1); a = Math.hypot(...a) < 1e-5 ? tangent(L.right, n) : norm(a);
  const b = cross(n, a), p = scale(n, M), A = shift(L, p, scale(a, M)), B = shift(L, p, scale(b, M)), lb = Math.hypot(...B) || 1, sx = B[0] / lb, sy = B[1] / lb; // (sx, sy) sideways on the window, (sy, −sx) outward
  let dt = ux * sx + uy * sy, x: number; const dr = ux * sy - uy * sx, out = A[0] * sy - A[1] * sx, skew = A[0] * sx + A[1] * sy, own = scaleOf(L, M, D), least = Math.max(STEEP, own * Math.sqrt(1 - EDGE * EDGE)), rim = D > M ? rims(M, D) : null, be = Math.acos(clamp(cb, -1, 1));
  if (rim && dr > 0 && be >= rim[0] - 1e-6 && be < rim[1]) x = (dr * (rim[1] - rim[0])) / L.pin; // held at the edge
  else if (cb * D > M) { x = dr / Math.max(out, least); if (rim) x = Math.min(x, Math.max(0, rim[0] - be) + 1e-5); }
  else {
    const q = Math.max(-out, own / 2.5), s = Math.abs(dt);
    if (dr >= 0) { const w = smooth(0.5, 0.8, s); x = (dr * ((1 - w) * BACK - w)) / q; if (x < 0 && rim) x = Math.max(x, Math.min(0, rim[1] - be)); } // mostly sideways: she keeps to the finger, as far as the outline
    else { x = (dr * lerp(BACK, 0, smooth(0.6, 1, s))) / q; if (key) dt *= smooth(0.8, 0.95, s); }
  }
  return mad(scale(a, x), b, (dt - x * skew) / lb);
}
/** The same view from a comfortable distance, looking straight at the planet: used when she is beside or behind the eye, where a drawn place means nothing. */
function aloof(L: Lens, M: number): Lens { const D = Math.hypot(...L.eye), back = scale(L.eye, 1 / D), top = tangent(L.top, back); return { ...L, eye: scale(back, Math.max(D, CLOSE * M)), back, top, right: cross(top, back) }; }
function heading(L: Lens, M: number, n: V3, ux: number, uy: number, key = false): V3 {
  const z = -dot(sub(scale(n, M), L.eye), L.back), k = smooth(0.2, 0.32, z / M); if (k >= 1) return answer(L, M, n, ux, uy, key); const far = answer(aloof(L, M), M, n, ux, uy, key); if (k <= 0) return far;
  const near = answer(L, M, n, ux, uy, key); return [lerp(far[0], near[0], k), lerp(far[1], near[1], k), lerp(far[2], near[2], k)];
}
const slide = (n: V3, t: V3): V3 => { const l = Math.hypot(...t); if (l < 1e-9) return n; const c = Math.cos(l), s = Math.sin(l) / l; return norm([n[0] * c + t[0] * s, n[1] * c + t[1] * s, n[2] * c + t[2] * s]); };

/** The moon at n (unit), on a sphere of radius M, carried by a hand that moves (dx, dy) CSS px, y down. */
export function carry(L: Lens, M: number, n: V3, dx: number, dy: number): V3 {
  const l = Math.hypot(dx, dy); if (l < 1e-4) return n; const k = Math.min(64, Math.ceil(l / 3)), s = l / k; for (let i = 0; i < k; i++) n = slide(n, scale(heading(L, M, n, dx / l, -dy / l), s)); return n;
}
/** The same map for keys and sticks: she turns by `a` radians toward (x, y) on the window, y up. */
export function roll(L: Lens, M: number, n: V3, x: number, y: number, a: number): V3 {
  const l = Math.hypot(x, y); if (l < 1e-4 || a <= 0) return n; const k = Math.min(16, Math.ceil(a / 0.02)); for (let i = 0; i < k; i++) { const t = heading(L, M, n, x / l, y / l, true), m = Math.hypot(...t); if (m > 1e-9) n = slide(n, scale(t, a / k / m)); } return n;
}

/** How much of her can be seen: 'near' and 'far' side of the world, how covered by the planet of radius R, how far (px) her disc of radius r lies outside the window (< 0: inside). */
export function sight(L: Lens, M: number, n: V3, r: number, R: number): { far: boolean; covered: boolean; outside: number; x: number; y: number; z: number; px: number } {
  const p = scale(n, M), [x, y, z] = place(L, p), v = sub(p, L.eye), d = Math.hypot(...v), D = Math.hypot(...L.eye), px = z > 0 ? (L.f * r) / Math.max(1e-3, Math.sqrt(Math.max(1e-3, z * z - r * r))) : 0;
  const t = -dot(v, L.eye) / d, far = t > 0 && t < d; const al = Math.acos(Math.max(-1, Math.min(1, t / D))), covered = far && al + 0.8 * Math.asin(Math.min(1, r / d)) < Math.asin(Math.min(1, R / D));
  // How far her disc clears each side plane of the picture: true whether she is before the eye or behind it.
  const X = dot(v, L.right), Y = dot(v, L.top), past = (q: number, u: number, s: number) => (s * (q - u * z)) / Math.hypot(1, u);
  const gap = Math.max(past(X, (L.w - L.cx) / L.f, 1), past(X, -L.cx / L.f, -1), past(Y, L.cy / L.f, 1), past(Y, (L.cy - L.h) / L.f, -1), z < 0 ? d : -1e9) - r;
  return { far, covered, outside: (gap * L.f) / Math.max(4, z), x, y, z, px };
}

/** The gain of a drag that began on open sea: a comfortable swipe (px) should be worth about a quarter turn, as far as that goes without her visibly running ahead of the hand. */
export function reach(L: Lens, M: number, n: V3, swipe: number, outside: number): number {
  const D = Math.max(Math.hypot(...L.eye), CLOSE * M), own = (L.f * M) / Math.max(D - M * dot(n, norm(L.eye)), 0.4 * M); return Math.max(1, Math.min((own * Math.PI) / 2 / swipe, lerp(1.7, 3.4, smooth(0, 160, outside))));
}

/** The direction of the line of sight through (x, y), and how near the world's centre it passes. */
function ray(L: Lens, x: number, y: number): V3 { const u = (x - L.cx) / L.f, v = (L.cy - y) / L.f; return norm([0, 1, 2].map((i) => L.right[i] * u + L.top[i] * v - L.back[i]) as V3); }
export function pass(L: Lens, x: number, y: number): number { const d = ray(L, x, y), b = -dot(L.eye, d), D = Math.hypot(...L.eye); return b <= 0 ? D : Math.sqrt(Math.max(0, D * D - b * b)); }

/** Where she has to be to be drawn at (x, y), on the near side or the far one; past her outline (by `over` px) held at the edge, then over the rim. */
export function spot(L: Lens, M: number, x: number, y: number, far: boolean): { n: V3; over: number } {
  const D = Math.hypot(...L.eye), e = scale(L.eye, 1 / D), d = ray(L, x, y), b = -dot(L.eye, d), h = b <= 0 ? D : Math.sqrt(Math.max(0, D * D - b * b)), H = EDGE * M;
  if (h < H) {
    const q = Math.sqrt(M * M - h * h), s = far ? b + q : b - q; if (far || -dot(d, L.back) * s > 0.32 * M) return { n: norm(mad(L.eye, d, s)), over: 0 };
    const A = aloof(L, M), c = place(L, [0, 0, 0]); return spot(A, M, x - c[0] + A.cx, y - c[1] + A.cy, false); // beside or behind the eye: as it would be from further off, and the camera is on its way there
  }
  const out = mad(d, e, -dot(d, e)), a = Math.hypot(...out) < 1e-6 ? tangent(L.top, e) : norm(out), [r0, r1] = rims(M, Math.max(D, H * 1.0001)), at = (t: number) => mad(scale(e, Math.cos(t)), a, Math.sin(t)), p = place(L, scale(at(r0), M)), over = p[2] > 0 ? Math.hypot(x - p[0], y - p[1]) : 0;
  return { n: norm(at(Math.min(Math.PI - 0.02, (far ? r1 : lerp(r0, r1, Math.min(1, over / L.pin))) + (GONE * Math.max(0, over - L.pin)) / scaleOf(L, M, D)))), over };
}

/** How a hand that found her in the sky beyond the world has her. */
export interface Trip { /** she is still on that side, and goes with the hand there */ back: boolean; /** px that hand has gone past her outline */ over: number }
const HIDES = 0.985; // of the world's radius: a line of sight nearer to the middle meets the world, not the sky behind it
/** Does a hand at (x, y) lie on the world itself? */
export const onWorld = (L: Lens, R: number, x: number, y: number) => pass(L, x, y) < HIDES * R;
/** Seen beyond the world, she goes with the hand (dx, dy) as she is drawn; across the world's edge she comes to the front; pushed past her own outline for long enough she is gone over the rim. */
export function tow(L: Lens, M: number, R: number, n: V3, T: Trip, dx: number, dy: number): V3 {
  const p = place(L, scale(n, M)), c = place(L, [0, 0, 0]); let x = p[0] + dx, y = p[1] + dy; if (T.over > 0) { const l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1; x += ((p[0] - c[0]) / l) * T.over; y += ((p[1] - c[1]) / l) * T.over; }
  if (onWorld(L, R * 0.96, x, y)) { T.back = false; T.over = 0; return spot(L, M, x, y, false).n; }
  const q = spot(L, M, x, y, true); T.over = q.over; if (q.over > L.pin) { T.back = false; T.over = 0; } return q.n;
}
/** The same for a key: `a` radians of her way in the direction (ux, uy), y up. */
export function tug(L: Lens, M: number, R: number, n: V3, T: Trip, ux: number, uy: number, a: number): V3 {
  const l = Math.hypot(ux, uy); if (l < 1e-4 || a <= 0) return n; const x = ux / l, y = -uy / l, t = { ...T }, one = angle(tow(L, M, R, n, t, x, y), n), k = a * scaleOf(L, M, Math.hypot(...L.eye)); return tow(L, M, R, n, T, x * (t.back ? Math.min(k, a / Math.max(one, 1e-6)) : 1), y * (t.back ? Math.min(k, a / Math.max(one, 1e-6)) : 1));
}
