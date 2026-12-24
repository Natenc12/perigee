// The frozen sea as it is drawn. The frost takes the sea cell by cell, each at the height its water happened to have, and drawn like that it is a floor of
// square tiles. Here the tiles become one sheet: how high it stands, how much of it is ice, how cold the open water beside it is, and where one level breaks against another.
import { CELLS, N, cellAt, cellsWithin, grid } from '../core/grid.ts';
import { noise3 } from '../core/math.ts';
import type { World } from '../sim/world.ts';
import { GL, texture } from './gl.ts';

const M = N + 2, LEN = 6 * M * M, F = () => new Float32Array(LEN), NONE = -9;
/** Where a cell lies in the six bordered squares everything here is reckoned in. */
const at = (c: number) => { const f = (c / (N * N)) | 0, o = c - f * N * N, j = (o / N) | 0; return (f * M + j + 1) * M + (o - j * N) + 1; };
export class Floes {
  /** height of the sheet, share of ice, frost, and how far this place stands above the ice round about */ readonly tex: WebGLTexture;
  private out = new Float32Array(LEN * 4); private seen = new Float32Array(CELLS); private near = new Uint8Array(CELLS);
  private t = F(); private ice = F(); private wet = F(); private cold = F(); private h = F(); private film = F(); private wide = F();
  private rim: Int32Array; private from: Int32Array; private jog: Int32Array | null = null; private stage = -1; private fresh = true;
  constructor(private gl: GL) {
    this.tex = texture(gl, { w: M, h: M, layers: 6, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }); const B = grid().border, r: number[] = [], s: number[] = [];
    for (let i = 0; i < LEN; i++) if (at(B[i]) !== i) { r.push(i); s.push(at(B[i])); } this.rim = Int32Array.from(r); this.from = Int32Array.from(s);
  }
  /** Lay the first sheet ahead of the first frame, in slices. That frame then makes do with it, unless the frost has done more than breathe since. */
  *ready(w: World): Generator<void> {
    this.where(); yield;
    for (let k = 0; k < 2; k++) { for (let i = 0; i < LEN; i++) { this.h[i] = i % 5 ? 0.01 * (i % 7) : NONE; this.ice[i] = this.cold[i] = 0.13 * (i % 8); this.wet[i] = i % 3 ? 0.9 : 0; } this.stage = 2; do { this.step(w); yield; } while (this.stage >= 0); } // (a rehearsal on made-up ice, which nobody sees: when the whole sea freezes over at once, that must not be the first time these loops have real work)
    do { this.step(w); yield; } while (this.stage >= 0); this.fresh = this.laid = true;
  }
  private laid = false;
  private asLaid(w: World) { this.laid = false; const { seen } = this, { cold } = w; for (let c = 0; c < CELLS; c++) if (Math.abs(seen[c] - cold[c]) > 0.05 || (seen[c] >= 1) !== (cold[c] >= 1)) return false; return true; }
  /** nothing half done */ get idle() { return this.stage < 0 && !this.fresh; }
  reset() { this.seen.fill(-1); this.stage = -1; this.fresh = true; this.laid = false; }
  /** Every cell borrows its frost from one up to four strides off, chosen by a slow noise: the frost line follows a circle round the moon, and that would be a ruled edge. */
  private where() { if (this.jog) return this.jog; const D = grid().dir, J = (this.jog = new Int32Array(CELLS)), k = 7.5, s = 0.13; for (let c = 0; c < CELLS; c++) { const x = D[c * 3], y = D[c * 3 + 1], z = D[c * 3 + 2]; J[c] = cellAt([x + s * noise3(x * k, y * k, z * k + 9), y + s * noise3(x * k + 31, y * k, z * k), z + s * noise3(x * k, y * k - 17, z * k)]); } return J; }
  private seam(v: Float32Array) { const { rim, from } = this; for (let i = 0; i < rim.length; i++) v[rim[i]] = v[from[i]]; }
  private soft(v: Float32Array, times: number) { const t = this.t; for (; times--; ) { this.seam(v); t.set(v); for (let f = 0; f < 6; f++) for (let j = 1; j <= N; j++) for (let i = 1, o = (f * M + j) * M + 1; i <= N; i++, o++) v[o] = (t[o] * 2 + t[o - 1] + t[o + 1] + t[o - M] + t[o + M]) / 6; } this.seam(v); }
  /** Levels run together, however far apart. Only the skin on a rock or a quay (film) keeps to itself unless it lies level with its neighbour: that is no part of the sheet. */
  private level(v: Float32Array, times: number) {
    const { t, film } = this; for (; times--; ) { this.seam(v); t.set(v); for (let f = 0; f < 6; f++) for (let j = 1; j <= N; j++) for (let i = 1, o = (f * M + j) * M + 1; i <= N; i++, o++) {
      const h = t[o]; if (h < -8) continue; const k = film[o], a = t[o - 1] - h, b = t[o + 1] - h, c = t[o - M] - h, d = t[o + M] - h;
      const wa = Math.max(0, 1 - Math.max(k, film[o - 1]) * a * a), wb = Math.max(0, 1 - Math.max(k, film[o + 1]) * b * b), wc = Math.max(0, 1 - Math.max(k, film[o - M]) * c * c), wd = Math.max(0, 1 - Math.max(k, film[o + M]) * d * d);
      v[o] = h + (a * wa + b * wb + c * wc + d * wd) / (1.5 + wa + wb + wc + wd); } }
  }
  /** One refresh is shared out over six frames; the frost is slower than that. */
  update(w: World) { if (this.laid && this.asLaid(w)) { this.fresh = false; return; } do this.step(w); while (this.fresh && this.stage >= 0); this.fresh = false; }
  private step(w: World) {
    const W = w.water, { seen, ice, wet, cold, h, film, wide } = this;
    if (this.stage < 0) { let same = true; for (let c = 0; c < CELLS; c++) if (seen[c] !== w.cold[c]) { seen[c] = w.cold[c]; same = false; } if (same) return; this.stage = 0; }
    switch (this.stage++) {
      case 0: { const J = this.where(), near = this.near; near.fill(0); for (const p of w.walkers) for (const c of cellsWithin(p.pos, 3.5)) near[c] = 1; // where somebody stands the drawing owes them the truth
        for (let c = 0; c < CELLS; c++) { const o = at(c), on = !W.open[c]; h[o] = on ? w.deck[c] : NONE; film[o] = W.d[c] < 0.12 ? 12 : 0.8; let q = near[c] ? c : J[c]; if (W.open[q] && W.d[q] <= 0.015) q = c; const frozen = !W.open[q], sea = on || frozen || W.d[c] > 0.015; wet[o] = sea ? 1 : 0; ice[o] = frozen && sea ? 1 : 0; cold[o] = !sea ? 0 : frozen ? 1 : w.cold[q]; } this.seam(film); break; }
      case 1: this.soft(ice, 3); this.soft(wet, 3); this.soft(cold, 3); break;
      case 2: this.level(h, 4); wide.set(h); break;
      case 3: case 4: this.level(wide, 3); break;
      default: { const { t, out } = this; for (let o = 0; o < LEN; o++) wide[o] = h[o] < -8 ? 0 : h[o] - wide[o]; this.seam(wide);
        // the sheet goes on a little under the snow of the coast, and out over the open water
        for (let k = 0; k < 3; k++) { this.seam(h); t.set(h); for (let f = 0; f < 6; f++) for (let j = 1; j <= N; j++) for (let i = 1, o = (f * M + j) * M + 1; i <= N; i++, o++) if (t[o] < -8) { const a = t[o - 1], b = t[o + 1], c = t[o - M], d = t[o + M]; let s = 0, n = 0; if (a > -8) { s += a; n++; } if (b > -8) { s += b; n++; } if (c > -8) { s += c; n++; } if (d > -8) { s += d; n++; } if (n) h[o] = s / n; } } this.seam(h);
        for (let o = 0, i = 0; o < LEN; o++, i += 4) { const n = wet[o], ok = n > 0.02; out[i] = h[o] > -8 ? h[o] : 0; out[i + 1] = ok && h[o] > -8 ? ice[o] / n : 0; out[i + 2] = ok ? cold[o] / n : 0; out[i + 3] = wide[o]; }
        const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, M, M, 6, gl.RGBA, gl.FLOAT, out); this.stage = -1; }
    }
  }
}
