// One continuous map between a hand on the glass and the moon on her sphere. Pure: a lens, a place, a movement in; a place out. Tested by tools/drag.mjs.
//
// What is drawn goes with the hand. Taken by her disc she is under the finger (`spot`), on whichever side of the world she is seen. Two
// things only a globe can do to that:
//   Her outline. Past it there is nothing under the finger, and there she stays at the edge, on a string that gives a little (`out`), however far the hand goes on. She is not sent behind the world by that: she would have to run away
//   from the finger to get there, nobody has ever meant it, and there is nothing she could do behind the world that she cannot do in front of it (every tide has its like on the other side).
//   The world's own outline. Over the world there are two places under every finger, one before it and one behind. She is always in front there, whatever has gone before: a hand on the land wants her
//   where it is, and nobody who has her behind the world can tell why. That may be a third of the sky, and it is one place in the picture: she is drawn before the world at once, and the sea comes after at its own pace (`Hands.step`).
// So a pull inward always ends in front, and no hand ever hides her; only the view turns her behind the world, or a key. Nothing here remembers a camera, or the way the hand has come: the answer depends on where it is now, and on which half
// of her way she is on (`hold`). Keys have no place on the window, only a direction: for them the sphere is unrolled on it (`roll`), and a pull inward winds her in over the rim.
import { M4, V3, angle, clamp, cross, dot, lerp, mad, norm, scale, smooth, sub, tangent } from '../core/math.ts';

/** The part of a camera the map needs. */
export interface Lens { /** how far past her outline, CSS px, a key has to push before she goes over the rim; to a hand, how softly it gives */ pin: number; eye: V3; right: V3; top: V3; /** from the scene toward the eye */ back: V3; /** focal length, CSS px */ f: number; /** where the optical axis meets the window, CSS px */ cx: number; cy: number; w: number; h: number }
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

/** The map for keys and sticks: she turns by `a` radians toward (x, y) on the window, y up. */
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

/** The direction of the line of sight through (x, y), and how near the world's centre it passes. */
function ray(L: Lens, x: number, y: number): V3 { const u = (x - L.cx) / L.f, v = (L.cy - y) / L.f; return norm([0, 1, 2].map((i) => L.right[i] * u + L.top[i] * v - L.back[i]) as V3); }
export function pass(L: Lens, x: number, y: number): number { const d = ray(L, x, y), b = -dot(L.eye, d), D = Math.hypot(...L.eye); return b <= 0 ? D : Math.sqrt(Math.max(0, D * D - b * b)); }

/** Where she has to be to be drawn at (x, y), on the near side or the far one; past her outline (by `over` px) held at the edge, giving a little, on the half where she is. */
export function spot(L: Lens, M: number, x: number, y: number, far: boolean): { n: V3; over: number } {
  const D = Math.hypot(...L.eye), e = scale(L.eye, 1 / D), d = ray(L, x, y), b = -dot(L.eye, d), h = b <= 0 ? D : Math.sqrt(Math.max(0, D * D - b * b)), H = EDGE * M;
  if (h < H) {
    const q = Math.sqrt(M * M - h * h), s = far ? b + q : b - q; if (far || -dot(d, L.back) * s > 0.32 * M) return { n: norm(mad(L.eye, d, s)), over: 0 };
    const A = aloof(L, M), c = place(L, [0, 0, 0]); return spot(A, M, x - c[0] + A.cx, y - c[1] + A.cy, false); // beside or behind the eye: as it would be from further off, and the camera is on its way there
  }
  const out = mad(d, e, -dot(d, e)), a = Math.hypot(...out) < 1e-6 ? tangent(L.top, e) : norm(out), [r0, r1] = rims(M, Math.max(D, H * 1.0001)), at = (t: number) => mad(scale(e, Math.cos(t)), a, Math.sin(t)), p = place(L, scale(at(r0), M)), over = p[2] > 0 ? Math.hypot(x - p[0], y - p[1]) : 0;
  return { n: norm(at(far ? r1 : lerp(r1, r0, 0.6 + 0.4 * Math.exp(-over / L.pin)))), over };
}

/** How far out she would have to stand, the way she stands, to be drawn `px` further from the middle of the world: 1 where she is, 1.1 a tenth further out. Past her outline that is all a string can give. */
export function out(L: Lens, M: number, n: V3, px: number): number {
  if (px < 0.3) return 1; const c = place(L, [0, 0, 0]), at = (k: number) => { const p = place(L, scale(n, M * k)); return p[2] > 0.32 * M ? Math.hypot(p[0] - c[0], p[1] - c[1]) : 1e9; }, r = at(1); if (r > 1e8) return 1; let lo = 1, hi = 2.6; for (let i = 0; i < 16; i++) { const k = (lo + hi) / 2; if (at(k) < r + px) lo = k; else hi = k; } return lo;
}

/** What there is to know about a hand that has her. */
export interface Trip { /** she is on the far half of her way, beside the world, and goes with the hand there */ back: boolean; /** px that hand has pulled her toward the middle of the world, without turning back */ in: number; /** (keys) px she has been pushed past her outline */ over: number; /** (on the far half) how far from the world's middle that hand has had her at most */ most?: number }
const HIDES = 0.96; // of the world's radius: a line of sight nearer to the middle meets the world, not the sky behind it
const TOUCH = 0.9;  // so near to the world's edge a line of sight passes when her disc begins to touch it
const PULL = 10;    // px: a hand that goes along the edge of the world wavers by less
const FIRM = 0.5;   // of the pin's length: brought nearer to the world by so much, she is meant to come, wherever in the sky she is
/** Does a hand at (x, y) lie on the world itself? */
export const onWorld = (L: Lens, R: number, x: number, y: number) => pass(L, x, y) < HIDES * R;
/** …or so near to its edge that this is what the finger was laid on? `slack`: a finger's half, px */
export const atRim = (L: Lens, R: number, x: number, y: number, slack: number) => { const c = place(L, [0, 0, 0]), l = Math.hypot(x - c[0], y - c[1]) || 1, k = Math.max(0, 1 - slack / l); return pass(L, c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k) < R; };
/** Is she on the far half of her way: over the rim of her sphere, as seen from here? (While she is pinned to it from this side she is not.) From inside her sphere there is no
 *  rim, and all that can be seen of it is far. */
export function beyond(L: Lens, M: number, n: V3): boolean {
  const D = Math.hypot(...L.eye), z = -dot(sub(scale(n, M), L.eye), L.back); if (z < 0.32 * M) return false; /* (beside or behind the eye) */ return D < 1.001 * M || Math.acos(clamp(dot(n, L.eye) / D, -1, 1)) > rims(M, D)[1] - 0.01;
}
/** Which half of her way a hand at (x, y) wants her on, if she is at n now. Over the world, the near one, always. In the sky, the one she is on; but if she is pulled in from the far half, by a hand's breadth
 *  or until her disc touches the world, that too is a hand that wants her on the land, and it need not go all the way. */
export function half(L: Lens, M: number, R: number, T: Trip, n: V3, x: number, y: number): boolean { const h = pass(L, x, y); return h >= HIDES * R && (h > R + TOUCH ? ((T.most ?? 0) - h) * L.f < FIRM * L.pin * Math.hypot(...L.eye) : T.in < PULL) && beyond(L, M, n); }
/** The moon in the hand: where she belongs while that hand is at (x, y), and she at n. */
export function hold(L: Lens, M: number, R: number, T: Trip, n: V3, x: number, y: number): V3 { T.back = half(L, M, R, T, n, x, y); T.most = T.back ? Math.max(T.most ?? 0, pass(L, x, y)) : 0; return spot(L, M, x, y, T.back).n; }
/** The hand has moved by (dx, dy) and was at (x, y): how far has it pulled her in? */
export function pulled(L: Lens, T: Trip, x: number, y: number, dx: number, dy: number) { const c = place(L, [0, 0, 0]), u = c[0] - x, v = c[1] - y; T.in = Math.max(0, T.in + (dx * u + dy * v) / (Math.hypot(u, v) || 1)); }

/** Seen beyond the world, she goes the way of a key as she is drawn: (dx, dy) px. At the world's edge she is let go of, and past her own outline, pushed for long enough, she is gone over the rim. */
export function tow(L: Lens, M: number, R: number, n: V3, T: Trip, dx: number, dy: number): V3 {
  const p = place(L, scale(n, M)), c = place(L, [0, 0, 0]); let x = p[0] + dx, y = p[1] + dy; if (T.over > 0) { const l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1; x += ((p[0] - c[0]) / l) * T.over; y += ((p[1] - c[1]) / l) * T.over; }
  const h = pass(L, x, y); if (h < HIDES * R || (h < R + TOUCH && dx * (c[0] - p[0]) + dy * (c[1] - p[1]) > 0.5 * Math.hypot(dx, dy) * Math.hypot(c[0] - p[0], c[1] - p[1]))) { T.back = false; T.over = 0; return n; }
  const q = spot(L, M, x, y, true); T.over = q.over; if (q.over > L.pin) { T.back = false; T.over = 0; } return q.n;
}
/** `a` radians of that in the direction (ux, uy), y up. At the world's edge she is handed over to `roll`, which brings her up over her outline and down the front. */
export function tug(L: Lens, M: number, R: number, n: V3, T: Trip, ux: number, uy: number, a: number): V3 {
  const l = Math.hypot(ux, uy); if (l < 1e-4 || a <= 0) return n; const x = ux / l, y = -uy / l, t = { ...T }, one = angle(tow(L, M, R, n, t, x, y), n), k = t.back ? Math.min(a * scaleOf(L, M, Math.hypot(...L.eye)), a / Math.max(one, 1e-6)) : 1; return tow(L, M, R, n, T, x * k, y * k);
}
