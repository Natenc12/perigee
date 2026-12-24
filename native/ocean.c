// PERIGEE ocean core — the same local-inertial shallow-water scheme as the fallback in src/sim/water.ts,
// laid out per cube face so the compiler can vectorise it. Built with: node tools/ocean.mjs
#define N 80
#define M (N + 2)
#define CELLS (6 * N * N)
typedef float f32;
#define EXPORT(name) __attribute__((export_name(name)))

// Two things keep the sea from tearing itself into spikes (a wave may not cross more than a cell in a step, or it feeds on itself):
// DEEP   a wave runs no faster than in this much water, however high the sea has been heaped up;
// AHEAD  each cell is judged a little by where its surface is going. That stills chop a cell or two wide at once and leaves long waves alone.
#define DEEP 2.4f
#define AHEAD 0.18f

// Public, cell-indexed (face*N*N + j*N + i)
static f32 bed[CELLS], d[CELLS], eta[CELLS], surf[CELLS], speed[CELLS], foam[CELLS], vel[CELLS * 3], openc[CELLS];
static f32 dir[CELLS * 3], eu[CELLS * 3], ev[CELLS * 3];   // x of every cell, then y of every cell, then z
static int nb[CELLS * 4], border[6 * M * M]; static f32 cold[CELLS];
// Metric terms are identical on every face
static f32 wx[N][N + 1], ix[N][N + 1], wy[N + 1][N], iy[N + 1][N], ia[N][N], ar[N][N];
static int ghost[6][4][N];           // cell feeding each border: 0:-u 1:+u 2:-v 3:+v
// Private, padded
static f32 Pb[6][M][M], Pd[6][M][M], Pe[6][M][M], Po[6][M][M], Pk[6][M][M];
static f32 fx[6][N][N + 1], fy[6][N + 1][N];
static f32 del[CELLS], tmp[CELLS]; static int ti[CELLS + 1], tj[CELLS];

static f32 *const table[] = { bed, d, eta, surf, speed, foam, vel, openc, dir, eu, ev, (f32 *)nb, &wx[0][0], &ix[0][0], &wy[0][0], &iy[0][0], &ia[0][0], &ar[0][0], (f32 *)ghost };
EXPORT("ptr") f32 *ptr(int i) { return table[i]; }

static void pad(f32 P[6][M][M], const f32 *restrict s) {
  for (int f = 0; f < 6; f++) {
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) P[f][j + 1][i + 1] = s[f * N * N + j * N + i];
    for (int k = 0; k < N; k++) {
      P[f][k + 1][0] = s[ghost[f][0][k]]; P[f][k + 1][N + 1] = s[ghost[f][1][k]];
      P[f][0][k + 1] = s[ghost[f][2][k]]; P[f][N + 1][k + 1] = s[ghost[f][3][k]];
    }
  }
}
static inline f32 mx(f32 a, f32 b) { return a > b ? a : b; }
static inline f32 mn(f32 a, f32 b) { return a < b ? a : b; }
static inline f32 ab(f32 a) { return a < 0 ? -a : a; }

EXPORT("reset") void reset(void) {
  for (int i = 0; i < 6 * N * (N + 1); i++) { (&fx[0][0][0])[i] = 0; (&fy[0][0][0])[i] = 0; }
  for (int i = 0; i < CELLS; i++) { speed[i] = foam[i] = cold[i] = del[i] = 0; openc[i] = 1; }
}
EXPORT("tide") void tide(f32 x, f32 y, f32 z, f32 a, int clear) {
  const f32 *restrict X = dir, *restrict Y = dir + CELLS, *restrict Z = dir + 2 * CELLS; f32 *restrict e = eta; const f32 keep = clear ? 0.0f : 1.0f;
  for (int c = 0; c < CELLS; c++) { f32 k = X[c] * x + Y[c] * y + Z[c] * z; e[c] = e[c] * keep + a * (1.5f * k * k - 0.5f); }
}

EXPORT("step") void step(f32 dt, int sub, f32 g, f32 drag, f32 rest, f32 fric) {
  pad(Pb, bed); pad(Pk, openc);
  const f32 dtg = dt * g, dtf = dt * g * fric;
  for (int s = 0; s < sub; s++) {
    pad(Pd, d);
    for (int c = 0; c < CELLS; c++) tmp[c] = bed[c] + d[c] + AHEAD * del[c] - eta[c]; // what drives the water: how high it stands (and is about to) over where the tide would have it
    pad(Pe, tmp);
#define FLUX(q, I, ba, bb, da, db, ea, eb, ka, kb) { \
      f32 hf = mx((ba) + (da), (bb) + (db)) - mx(ba, bb), h = mx(hf, 1e-4f), q0 = q; \
      f32 hh = h * h, cv = mn(h, DEEP), nq = (q0 + dtg * cv * ((ea) - (eb)) * (I)) * (drag - rest * cv) * hh / (hh + dtf * ab(q0)); \
      f32 lim = h * 7.0f; nq = mn(mx(nq, -lim), lim) * (ka) * (kb); \
      q = (hf > 1e-4f) & (ab(nq) > 1e-7f) ? nq : 0.0f; }
    for (int f = 0; f < 6; f++) {
      for (int j = 0; j < N; j++) {
        f32 *restrict q = fx[f][j]; const f32 *restrict b = Pb[f][j + 1], *restrict D = Pd[f][j + 1], *restrict e = Pe[f][j + 1], *restrict k = Pk[f][j + 1], *restrict I = ix[j];
        for (int i = 0; i <= N; i++) FLUX(q[i], I[i], b[i], b[i + 1], D[i], D[i + 1], e[i], e[i + 1], k[i], k[i + 1])
      }
      for (int j = 0; j <= N; j++) {
        f32 *restrict q = fy[f][j]; const f32 *restrict b = Pb[f][j], *restrict b1 = Pb[f][j + 1], *restrict D = Pd[f][j], *restrict D1 = Pd[f][j + 1];
        const f32 *restrict e = Pe[f][j], *restrict e1 = Pe[f][j + 1], *restrict k = Pk[f][j], *restrict k1 = Pk[f][j + 1], *restrict I = iy[j];
        for (int i = 0; i < N; i++) FLUX(q[i], I[i], b[i + 1], b1[i + 1], D[i + 1], D1[i + 1], e[i + 1], e1[i + 1], k[i + 1], k1[i + 1])
      }
    }
    // Outflow limiter: no cell gives more than it has.
    for (int f = 0; f < 6; f++) for (int j = 0; j < N; j++) {
      f32 *restrict o = tmp + f * N * N + j * N; const f32 *restrict q = fx[f][j], *restrict y0 = fy[f][j], *restrict y1 = fy[f][j + 1], *restrict D = Pd[f][j + 1];
      const f32 *restrict w = wx[j], *restrict v0 = wy[j], *restrict v1 = wy[j + 1], *restrict A = ar[j];
      for (int i = 0; i < N; i++) {
        f32 out = (mx(q[i + 1], 0) * w[i + 1] + mx(-q[i], 0) * w[i] + mx(y1[i], 0) * v1[i] + mx(-y0[i], 0) * v0[i]) * dt, v = D[i + 1] * A[i];
        o[i] = out > v ? v / out : 1.0f;
      }
    }
    pad(Po, tmp);
    for (int f = 0; f < 6; f++) {
      for (int j = 0; j < N; j++) { f32 *restrict q = fx[f][j]; const f32 *restrict o = Po[f][j + 1]; for (int i = 0; i <= N; i++) q[i] *= q[i] > 0 ? o[i] : o[i + 1]; }
      for (int j = 0; j <= N; j++) { f32 *restrict q = fy[f][j]; const f32 *restrict o = Po[f][j], *restrict o1 = Po[f][j + 1]; for (int i = 0; i < N; i++) q[i] *= q[i] > 0 ? o[i + 1] : o1[i + 1]; }
      for (int j = 0; j < N; j++) {
        f32 *restrict D = d + f * N * N + j * N, *restrict L = del + f * N * N + j * N; const f32 *restrict q = fx[f][j], *restrict y0 = fy[f][j], *restrict y1 = fy[f][j + 1], *restrict w = wx[j], *restrict v0 = wy[j], *restrict v1 = wy[j + 1], *restrict A = ia[j];
        for (int i = 0; i < N; i++) { f32 g = dt * A[i] * (q[i] * w[i] - q[i + 1] * w[i + 1] + y0[i] * v0[i] - y1[i] * v1[i]); L[i] = g; D[i] = mx(0, D[i] + g); }
      }
    }
  }
}

// Derived fields. ks/kf are the per-step smoothing factors for speed and foam.
EXPORT("finish") void finish(f32 dt, f32 ks, f32 kf, f32 dry) {
  f32 X[N], Y[N], Z[N]; const f32 kq = 1 - ks;
  for (int f = 0; f < 6; f++) for (int j = 0; j < N; j++) {
    const int o = f * N * N + j * N; const f32 *restrict q = fx[f][j], *restrict y0 = fy[f][j], *restrict y1 = fy[f][j + 1], *restrict D = d + o, *restrict B = bed + o, *restrict a = eu + o, *restrict b = ev + o;
    f32 *restrict sp = speed + o, *restrict fo = foam + o, *restrict S = surf + o, *restrict V = vel + o * 3;
    #pragma clang loop vectorize(enable) vectorize_width(4)
    for (int i = 0; i < N; i++) {
      f32 h = D[i], k = h > dry ? 0.5f / (h + 0.02f) : 0.0f, u = (q[i] + q[i + 1]) * k, v = (y0[i] + y1[i]) * k;
      f32 x = a[i] * u + b[i] * v, y = a[i + CELLS] * u + b[i + CELLS] * v, z = a[i + 2 * CELLS] * u + b[i + 2 * CELLS] * v, m = __builtin_sqrtf(x * x + y * y + z * z);
      X[i] = x; Y[i] = y; Z[i] = z;
      f32 s = sp[i] * kq + m * ks; sp[i] = s < 1e-6f ? 0.0f : s;
      f32 w = mn(1.0f, fo[i] * kf + mx(m - 0.9f, 0) * (h < 0.35f ? 1.3f : 0.35f) * dt); fo[i] = w < 1e-6f ? 0.0f : w;
      S[i] = h > dry ? B[i] + h : 1e9f;
    }
    for (int i = 0; i < N; i++) { V[i * 3] = X[i]; V[i * 3 + 1] = Y[i]; V[i * 3 + 2] = Z[i]; }
  }
  // Carry the water's level two cells in under dry land, so the waterline is cut by the ground and not by the grid.
  int n = 0; for (int c = 0; c < CELLS; c++) { ti[n] = c; n += surf[c] > 1e8f; }
  for (int p = 0; p < 2; p++) {
    int left = 0, got = 0;
    for (int i = 0; i < n; i++) {
      int c = ti[i]; f32 s = 0; int k = 0;
      for (int m = 0; m < 4; m++) { f32 v = surf[nb[c * 4 + m]]; if (v < 1e8f) { s += v; k++; } }
      if (k) { tmp[got] = mn(s / k, bed[c] + dry); tj[got++] = c; } else ti[left++] = c;
    }
    for (int i = 0; i < got; i++) surf[tj[i]] = tmp[i];
    n = left;
  }
  // Inland, bury the sheet under the lowest neighbour, and deeper where the ground is broken: what a cell knows of a crag is not all there is to it.
  for (int i = 0; i < n; i++) { int c = ti[i]; f32 lo = bed[c], hi = lo; for (int m = 0; m < 4; m++) { f32 b = bed[nb[c * 4 + m]]; lo = mn(lo, b); hi = mx(hi, b); } surf[c] = lo - 0.15f - 0.6f * (hi - lo); }
}

// Pack the sea into two half-float textures: (surface, speed, foam, wet sand) and (velocity, frost or ice).
typedef unsigned short u16; typedef unsigned int u32; typedef unsigned long long u64;
static inline u32 hf16(f32 v) {
  union { f32 f; u32 u; } a, m; a.f = v; u32 s = (a.u >> 16) & 0x8000u; a.u &= 0x7fffffffu; m.f = a.f + 0.5f;
  u32 lo = m.u - 0x3f000000u, hi = (a.u - 0x38000000u) >> 13; hi = hi > 0x7bffu ? 0x7bffu : hi; return s | (a.u < 0x38800000u ? lo : hi);
}
static f32 wet[CELLS]; static u32 cs[CELLS * 2] __attribute__((aligned(16))), cf[CELLS * 2] __attribute__((aligned(16))), t0[CELLS], t1[CELLS], t2[CELLS], t3[CELLS]; static u64 ts[6 * M * M], tf[6 * M * M];
EXPORT("pack") void pack(f32 dry, int ice) {
  const f32 I = ice ? 1.0f : 0.0f;
  for (int c = 0; c < CELLS; c++) wet[c] = d[c] > 0.015f ? 1.0f : wet[c] * dry;
  for (int c = 0; c < CELLS; c++) { t0[c] = hf16(surf[c]) | hf16(speed[c]) << 16; t1[c] = hf16(foam[c]) | hf16(wet[c]) << 16; }
  for (int c = 0; c < CELLS; c++) t3[c] = hf16((openc[c] != 0 ? cold[c] * 0.4f : 1.0f) * I) << 16;
  for (int c = 0; c < CELLS; c++) { cs[c * 2] = t0[c]; cs[c * 2 + 1] = t1[c]; cf[c * 2] = hf16(vel[c * 3]) | hf16(vel[c * 3 + 1]) << 16; cf[c * 2 + 1] = hf16(vel[c * 3 + 2]) | t3[c]; }
  const u64 *s = (const u64 *)cs, *q = (const u64 *)cf; for (int i = 0; i < 6 * M * M; i++) { ts[i] = s[border[i]]; tf[i] = q[border[i]]; }
}
static void *const packed[] = { ts, tf, border, cold };
EXPORT("packed") void *packedptr(int i) { return packed[i]; }
