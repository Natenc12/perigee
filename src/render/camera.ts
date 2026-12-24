// A camera that treats the planet as a globe on a desk: it keeps a focus (usually Ebba) upright, at a chosen place in the frame, and can draw back until
// the whole world and its moon are in the picture. The lens is long and stays pointed near the planet's centre; the picture is moved by sliding the plate
// behind it, as with a view camera, so the globe stays round wherever in the frame it lies. Only close to somebody does it turn to face them.
import { R } from '../core/grid.ts';
import { DEG, M4, V3, angle, clamp, cross, dot, invert4, lerp, lookAt, mad, mul4, norm, perspective, rotate, scale, slerp, smooth, sub, tangent } from '../core/math.ts';

/** Everything that decides a picture. The director solves for one of these; the camera eases into it. */
export interface Shot { focus: V3; up: V3; tilt: number; zoom: number; seat: [number, number]; rise: number }
/** A shot worked out for a window of some shape: enough to say where on the screen a thing falls. */
export interface Lay { dir: V3; right: V3; top: V3; eye: V3; tx: number; ty: number; ox: number; oy: number; h: number }

export class Camera implements Shot {
  /** Unit direction of the point being looked after, and the tangent that points "up the screen" there. */
  focus: V3 = [0, 0, 1]; up: V3 = [0, 1, 0];
  /** 0 looks straight down on the focus; 60° sets it on the horizon; below 0 it is seen from beyond */ tilt = 38 * DEG;
  /** 0 = the whole planet, 1 = close company; below 0 there is room round it for the moon as well */ zoom = 0;
  /** Where the focus stands in the frame, −1..1 each way, y up. */ seat: [number, number] = [0, 0.24];
  /** How far above the sphere the thing itself is (a hill, a tower): kept, or it climbs out of the frame when we come close. */ rise = 0;
  near = 1; far = 140; aspect = 1.6; /** height of the window in CSS px: small ones are shown less, larger */ px = 720; /** how far from the planet's centre there is anything to draw */ reach = 26;
  dir: V3 = [0, 0, 1]; dist = 46; eye: V3 = [0, 0, 46]; at: V3 = [0, 0, 0];
  view: M4 = new Float32Array(16); proj: M4 = new Float32Array(16); vp: M4 = new Float32Array(16); inv: M4 = new Float32Array(16);
  right: V3 = [1, 0, 0]; top: V3 = [0, 1, 0]; /** the shell's own shift, for the title */ shift: [number, number] = [0, 0]; back = 1;

  /** Half the height of the picture, in world units at the focus, for a zoom. */
  field(z: number, aspect = this.aspect) { const [a, b] = this.ends(aspect); return a * Math.pow(b / a, z); }
  /** …and the zoom for a wanted half-height. */
  zoomFor(h: number, aspect = this.aspect) { const [a, b] = this.ends(aspect); return Math.log(h / a) / Math.log(b / a); }
  private ends(aspect: number): [number, number] { const tall = aspect < 1.05; return [Math.max(11.9, 11.1 / aspect), (tall ? 2.05 : 1.6) * lerp(0.78, 1, smooth(360, 640, this.px))]; }

  /** Turn around the focus / change tilt, radians. */
  orbit(yaw: number, tilt: number) { this.up = tangent(rotate(this.up, this.focus, yaw), this.focus); this.tilt = clamp(this.tilt + tilt, -70 * DEG, 78 * DEG); }
  /** Glide the focus toward a direction by at most `max` radians, carrying `up` along without twist. */
  follow(to: V3, max: number) { const a = angle(this.focus, to); if (a < 1e-6) return; let ax = cross(this.focus, to); const l = Math.hypot(...ax); if (l < 1e-7) ax = this.up; else ax = scale(ax, 1 / l); const t = Math.min(a, max); this.focus = norm(rotate(this.focus, ax, t)); this.up = tangent(rotate(this.up, ax, t), this.focus); }
  /** Ease back to north-up, except near the poles. */
  level(dt: number, rate = 0.6) { const k = clamp(1 - Math.abs(this.focus[1]) * 1.1, 0, 1); if (k <= 0) return; this.up = tangent(slerp(this.up, tangent([0, 1, 0], this.focus), 1 - Math.exp(-rate * k * dt)), this.focus); }

  /** Work a shot out for a window. `back` steps away from it by a factor. */
  lay(s: Shot, aspect = this.aspect, back = 1): Lay {
    const h = this.field(s.zoom, aspect) * back, ct = Math.cos(s.tilt), st = Math.sin(s.tilt), F = s.focus, U = s.up, r = R + s.rise, small = Math.min(h, h * aspect);
    const dir: V3 = [F[0] * ct - U[0] * st, F[1] * ct - U[1] * st, F[2] * ct - U[2] * st], top: V3 = [F[0] * st + U[0] * ct, F[1] * st + U[1] * ct, F[2] * st + U[2] * ct], right = cross(U, F);
    // The long side of the picture never takes in more than about 14° from the axis; close by, a little more, for company.
    const T = lerp(0.35, 0.25, smooth(1.4, 5.5, small)) / clamp(aspect, 1, 1.78), D = h / T, ez = r * ct + D, turn = 1 - smooth(1.5, 8, small);
    const cx = -s.seat[0] * h * aspect, cy = r * st - s.seat[1] * h, lx = cx * turn, ly = cy * turn;
    return { dir, right, top, eye: [dir[0] * ez + right[0] * lx + top[0] * ly, dir[1] * ez + right[1] * lx + top[1] * ly, dir[2] * ez + right[2] * lx + top[2] * ly], tx: T * aspect, ty: T, ox: s.seat[0] * (1 - turn), oy: (s.seat[1] - (r * st) / h) * (1 - turn), h };
  }
  /** Where a world point falls in a shot: x, y in −1..1 and the depth. */
  static on(l: Lay, p: ArrayLike<number>): V3 { const q: V3 = [p[0] - l.eye[0], p[1] - l.eye[1], p[2] - l.eye[2]], w = -dot(q, l.dir); return [dot(q, l.right) / (w * l.tx) + l.ox, dot(q, l.top) / (w * l.ty) + l.oy, w]; }

  update(aspect: number, px = this.px) {
    this.aspect = aspect; this.px = px; const l = this.lay(this, aspect, this.back);
    this.dir = l.dir; this.eye = l.eye; this.dist = dot(l.eye, l.dir); this.at = sub(l.eye, l.dir); this.near = Math.max(0.4, this.dist - this.reach - 1); this.far = this.dist + this.reach + 2;
    this.view.set(lookAt(this.eye, this.at, this.up)); this.proj.set(perspective(2 * Math.atan(l.ty), aspect, this.near, this.far)); this.proj[8] = this.shift[0] - l.ox; this.proj[9] = this.shift[1] - l.oy;
    mul4(this.proj, this.view, this.vp); this.inv = invert4(this.vp); this.right = [this.view[0], this.view[4], this.view[8]]; this.top = [this.view[1], this.view[5], this.view[9]];
  }
  /** Where a world point is in the picture as it stands now: x, y in −1..1 and the depth. */
  see(p: ArrayLike<number>): V3 { const m = this.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w]; }
  /** World-space ray through a point in normalised device coordinates. */
  ray(x: number, y: number): V3 { const m = this.inv, q = [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] + m[12 + i]); return norm(sub([q[0] / q[3], q[1] / q[3], q[2] / q[3]], this.eye)); }
  /** Surface direction under a screen point; with `limb`, misses snap to the nearest point on the disc's edge. */
  hit(x: number, y: number, r = R + 0.3, limb = false): V3 | null { const d = this.ray(x, y), b = dot(this.eye, d), c = dot(this.eye, this.eye) - r * r, q = b * b - c; if (q < 0) return limb ? norm(mad(this.eye, d, -b)) : null; return norm(mad(this.eye, d, -b - Math.sqrt(q))); }
}
