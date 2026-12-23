// A camera that treats the planet as a stage: it keeps a focus (usually Ebba) standing upright on her horizon,
// and can pull back until the whole globe and its moon are in frame.
import { R } from '../core/grid.ts';
import { DEG, M4, V3, clamp, cross, dot, invert4, lerp, lookAt, mad, mul4, norm, perspective, rotate, scale, slerp, smooth, sub, tangent, angle } from '../core/math.ts';
export class Camera {
  /** Unit direction of the point being looked after, and the tangent that points "up the screen" there. */
  focus: V3 = [0, 0, 1]; up: V3 = [0, 1, 0];
  /** 0 looks straight down on the focus; 60° sets it on the horizon */ tilt = 38 * DEG;
  /** 0 = whole planet and moon, 1 = close company */ zoom = 0;
  fov = 30 * DEG; near = 1; far = 140; aspect = 1.6;
  dir: V3 = [0, 0, 1]; dist = 46; eye: V3 = [0, 0, 46]; at: V3 = [0, 0, 0];
  view: M4 = new Float32Array(16); proj: M4 = new Float32Array(16); vp: M4 = new Float32Array(16); inv: M4 = new Float32Array(16);
  right: V3 = [1, 0, 0]; top: V3 = [0, 1, 0]; shift: [number, number] = [0, 0]; back = 1;
  /** Turn around the focus / change tilt, radians. */
  orbit(yaw: number, tilt: number) { this.up = tangent(rotate(this.up, this.focus, yaw), this.focus); this.tilt = clamp(this.tilt + tilt, 0, 78 * DEG); }
  /** Glide the focus toward a direction by at most `max` radians, carrying `up` along without twist. */
  follow(to: V3, max: number) { const a = angle(this.focus, to); if (a < 1e-6) return; let ax = cross(this.focus, to); const l = Math.hypot(...ax); if (l < 1e-7) ax = this.up; else ax = scale(ax, 1 / l); const t = Math.min(a, max); this.focus = norm(rotate(this.focus, ax, t)); this.up = tangent(rotate(this.up, ax, t), this.focus); }
  /** Ease back to north-up, except near the poles. */
  level(dt: number, rate = 0.6) { const k = clamp(1 - Math.abs(this.focus[1]) * 1.1, 0, 1); if (k <= 0) return; this.up = tangent(slerp(this.up, tangent([0, 1, 0], this.focus), 1 - Math.exp(-rate * k * dt)), this.focus); }
  update(aspect: number) {
    this.aspect = aspect; const z = this.zoom, narrow = aspect < 1.05;
    const lean = lerp(0.16, 0.97, smooth(0, 1, Math.pow(z, 0.7))), D = 45 * Math.pow(13 / 45, z) * this.back, ct = Math.cos(this.tilt), st = Math.sin(this.tilt);
    this.at = scale(this.focus, R * lean); this.dir = norm([0, 1, 2].map((i) => this.focus[i] * ct - this.up[i] * st) as V3); this.eye = mad(this.at, this.dir, D); this.dist = Math.hypot(...this.eye);
    const fy = narrow ? 2 * Math.atan(Math.tan(this.fov / 2) * Math.min(1.95, 1.05 / aspect)) : this.fov;
    this.view.set(lookAt(this.eye, this.at, this.up)); this.proj.set(perspective(fy, aspect, this.near, this.far)); this.proj[8] = this.shift[0]; this.proj[9] = this.shift[1];
    mul4(this.proj, this.view, this.vp); this.inv = invert4(this.vp); this.right = [this.view[0], this.view[4], this.view[8]]; this.top = [this.view[1], this.view[5], this.view[9]];
  }
  /** World-space ray through a point in normalised device coordinates. */
  ray(x: number, y: number): V3 { const m = this.inv, q = [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] + m[12 + i]); return norm(sub([q[0] / q[3], q[1] / q[3], q[2] / q[3]], this.eye)); }
  /** Surface direction under a screen point; with `limb`, misses snap to the nearest point on the disc's edge. */
  hit(x: number, y: number, r = R + 0.3, limb = false): V3 | null { const d = this.ray(x, y), b = dot(this.eye, d), c = dot(this.eye, this.eye) - r * r, q = b * b - c; if (q < 0) return limb ? norm(mad(this.eye, d, -b)) : null; return norm(mad(this.eye, d, -b - Math.sqrt(q))); }
}
