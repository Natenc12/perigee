// PERIGEE ocean core — the same local-inertial shallow-water scheme as the fallback in src/sim/water.ts, laid out per cube face and worked through
// row by row, so that everything one row needs is at hand (in the nearest cache) while it is being worked on. Built with: node tools/ocean.mjs
// Whoever changes the order of the sums changes the last digit of the sea, and with it, after a minute, where everybody stands: compare a long run before and after.
#include <wasm_simd128.h>
#define N 80
#define M (N + 2)
#define CELLS (6 * N * N)
typedef float f32; typedef unsigned short u16; typedef unsigned int u32; typedef unsigned long long u64;
#define EXPORT(name) __attribute__((export_name(name)))
#define A16 __attribute__((aligned(16)))

// Two things keep the sea from tearing itself into spikes (a wave may not cross more than a cell in a step, or it feeds on itself):
// DEEP   a wave runs no faster than in this much water, however high the sea has been heaped up;
// AHEAD  each cell is judged a little by where its surface is going. That stills chop a cell or two wide at once and leaves long waves alone.
#define DEEP 2.4f
#define AHEAD 0.18f

// Everything lies in three blocks, so that one pointer into each and a fixed distance from it reach every field: public and cell-indexed (face*N*N + j*N + i); private, a face of N rows
// with a border of one cell round it, rows a multiple of four long and beginning on one; and the metric terms, which are identical on every face, laid out like one of those.
#define S 88
#define FS (S * (N + 2))
#define AT(f, j, i) ((f) * FS + ((j) + 1) * S + 4 + (i))
static struct { f32 bed[CELLS], d[CELLS], eta[CELLS], del[CELLS], open[CELLS], surf[CELLS], speed[CELLS], foam[CELLS], bury[CELLS], wet[CELLS], cold[CELLS], eu[CELLS * 3], ev[CELLS * 3] /* x of every cell, then y of every cell, then z */; } A A16;
static struct { f32 b[6 * FS], d[6 * FS], e[6 * FS], o[6 * FS], k[6 * FS], x[6 * FS] /* flow over the edge between a cell and the one before it in the row */, y[6 * FS] /* … and the one in the row before */; } P A16;
static struct { f32 wx[FS], ix[FS], wy[FS], iy[FS], ia[FS], ar[FS]; } G A16;
static f32 dir[CELLS * 3] A16, vel[CELLS * 3] A16; static int nb[CELLS * 4], border[6 * M * M];
static f32 wx[N][N + 1], ix[N][N + 1], wy[N + 1][N], iy[N + 1][N], ia[N][N], ar[N][N]; static int ghost[6][4][N]; // as they are handed in; ghost: cell feeding each border: 0:-u 1:+u 2:-v 3:+v
static int gs[24 * N], gd[24 * N], stale = 1;

static f32 *const table[] = { A.bed, A.d, A.eta, A.surf, A.speed, A.foam, vel, A.open, dir, A.eu, A.ev, (f32 *)nb, &wx[0][0], &ix[0][0], &wy[0][0], &iy[0][0], &ia[0][0], &ar[0][0], (f32 *)ghost };
EXPORT("ptr") f32 *ptr(int i) { return table[i]; }

static inline f32 mn(f32 a, f32 b) { return a < b ? a : b; }
static inline f32 mx(f32 a, f32 b) { return a > b ? a : b; }
/** The border of a field: what lies beyond the edge of each face. */
static void rim(f32 *restrict P) { for (int k = 0; k < 24 * N; k++) P[gd[k]] = P[gs[k]]; }

static u64 ts[6 * M * M] A16, tf[6 * M * M] A16; static int bs[24 * (N + 1)], bd[24 * (N + 1)];
EXPORT("reset") void reset(void) {
  for (int i = 0; i < 6 * FS; i++) P.x[i] = P.y[i] = 0;
  for (int i = 0; i < CELLS; i++) { A.speed[i] = A.foam[i] = A.cold[i] = A.del[i] = 0; A.open[i] = 1; }
  for (int j = 0; j < N; j++) for (int i = 0; i <= N; i++) { G.wx[AT(0, j, i)] = wx[j][i]; G.ix[AT(0, j, i)] = ix[j][i]; G.wy[AT(0, i, j)] = wy[i][j]; G.iy[AT(0, i, j)] = iy[i][j]; }
  for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { G.ia[AT(0, j, i)] = ia[j][i]; G.ar[AT(0, j, i)] = ar[j][i]; }
  int n = 0; for (int f = 0; f < 6; f++) for (int m = 0; m < 4; m++) for (int k = 0; k < N; k++) { int c = ghost[f][m][k]; gd[n] = m == 0 ? AT(f, k, -1) : m == 1 ? AT(f, k, N) : m == 2 ? AT(f, -1, k) : AT(f, N, k); gs[n++] = AT(c / (N * N), c / N % N, c % N); }
  n = 0; for (int f = 0; f < 6; f++) for (int j = 0; j < M; j++) for (int i = 0; i < M; i++) if (j == 0 || i == 0 || j == M - 1 || i == M - 1) { int o = (f * M + j) * M + i, c = border[o]; bd[n] = o; bs[n++] = (c / (N * N) * M + c / N % N + 1) * M + c % N + 1; }
  stale = 1;
}

#define V v128_t
#define VEC(x) wasm_f32x4_splat(x)
#define IN(p, F, i) wasm_v128_load((p)->F + (i))
#define OUT(p, F, i, v) wasm_v128_store((p)->F + (i), v)
// The compiler may not have its own ideas about the order of a sum, whatever it is told on its command line.
#define ASIS(x) ({ V v_ = (x); __asm__("" : "+r"(v_)); v_; })
#define add(a, b) ASIS(wasm_f32x4_add(a, b))
#define sub(a, b) ASIS(wasm_f32x4_sub(a, b))
#define mul(a, b) ASIS(wasm_f32x4_mul(a, b))
#define lesser wasm_f32x4_pmin  /* (plain comparison: the other kind must mind what is no number, and costs seven times as much on most desks) */
#define more wasm_f32x4_pmax
typedef const __typeof__(G) *Gp; typedef const __typeof__(A) *Ap;
#define SHIFT(p, i) ((void *)((char *)&(p) + (i) * 4))
EXPORT("tide") void tide(f32 x, f32 y, f32 z, f32 a, int clear) {
  for (int c = 0; c < CELLS; c += 4) { const V k = add(add(mul(wasm_v128_load(dir + c + CELLS), VEC(y)), mul(wasm_v128_load(dir + c), VEC(x))), mul(wasm_v128_load(dir + c + 2 * CELLS), VEC(z))), e = mul(add(mul(mul(k, k), VEC(1.5f)), VEC(-0.5f)), VEC(a)); wasm_v128_store(A.eta + c, clear ? e : add(wasm_v128_load(A.eta + c), e)); }
}

/** The new flow over one edge, from the bed, depth and drive on both sides of it. */
static inline __attribute__((always_inline)) V flux(V q, V I, V ba, V bb, V da, V db, V ea, V eb, V dtg, V dtf, V drag, V rest) {
  const V hf = sub(more(add(ba, da), add(bb, db)), more(ba, bb)), h = more(hf, VEC(1e-4f)), hh = mul(h, h), cv = lesser(h, VEC(DEEP));
  V n = wasm_f32x4_div(mul(mul(sub(drag, mul(cv, rest)), hh), add(mul(mul(mul(sub(ea, eb), dtg), I), cv), q)), add(hh, mul(wasm_f32x4_abs(q), dtf))); const V lim = mul(h, VEC(7));
  return wasm_v128_and(lesser(more(n, wasm_f32x4_neg(lim)), lim), wasm_f32x4_gt(hf, VEC(1e-4f)));
}
#define THIN(v) wasm_v128_and(v, wasm_f32x4_gt(wasm_f32x4_abs(v), VEC(1e-7f)))
static inline __attribute__((always_inline)) void sweep(f32 dt, V dtg, V dtf, V drag, V rest, const int icy) {
  const V zero = VEC(0), one = VEC(1), DT = VEC(dt);
  for (int f = 0; f < 6; f++) for (int j = -1; j < N; j++) {
    __typeof__(P) *p = SHIFT(P, AT(f, j, 0)); Gp g = SHIFT(G, AT(0, j, 0));
    for (int i = 0; i < N; i += 4, p = SHIFT(*p, 4), g = SHIFT(*g, 4)) { // over the edges between this row and the next
      V q = flux(IN(p, y, S), IN(g, iy, S), IN(p, b, 0), IN(p, b, S), IN(p, d, 0), IN(p, d, S), IN(p, e, 0), IN(p, e, S), dtg, dtf, drag, rest); if (icy) q = mul(mul(q, IN(p, k, 0)), IN(p, k, S)); OUT(p, y, S, THIN(q));
    }
    if (j < 0) continue; p = SHIFT(P, AT(f, j, 0)); g = SHIFT(G, AT(0, j, 0));
    for (int i = 0; i < N + 4; i += 4, p = SHIFT(*p, 4), g = SHIFT(*g, 4)) { // over those in the row (the last three of them lie in the margin)
      V q = flux(IN(p, x, 0), IN(g, ix, 0), IN(p, b, -1), IN(p, b, 0), IN(p, d, -1), IN(p, d, 0), IN(p, e, -1), IN(p, e, 0), dtg, dtf, drag, rest); if (icy) q = mul(mul(q, IN(p, k, -1)), IN(p, k, 0)); OUT(p, x, 0, THIN(q));
    }
    p = SHIFT(P, AT(f, j, 0)); g = SHIFT(G, AT(0, j, 0));
    for (int i = 0; i < N; i += 4, p = SHIFT(*p, 4), g = SHIFT(*g, 4)) { // No cell gives more than it has.
      const V out = mul(add(add(add(mul(more(IN(p, x, 1), zero), IN(g, wx, 1)), mul(more(wasm_f32x4_neg(IN(p, x, 0)), zero), IN(g, wx, 0))), mul(more(IN(p, y, S), zero), IN(g, wy, S))), mul(more(wasm_f32x4_neg(IN(p, y, 0)), zero), IN(g, wy, 0))), DT), v = mul(IN(p, d, 0), IN(g, ar, 0));
      OUT(p, o, 0, wasm_v128_bitselect(wasm_f32x4_div(v, out), one, wasm_f32x4_gt(out, v)));
    }
  }
}
EXPORT("step") void step(f32 dt, int subs, f32 g0, f32 drag, f32 rest, f32 fric) {
  const V dtg = VEC(dt * g0), dtf = VEC(dt * g0 * fric), zero = VEC(0), DT = VEC(dt); int icy = 0;
  for (int s = 0; s < subs; s++) {
    V odd = zero, shut = zero;
    for (int f = 0; f < 6; f++) for (int j = 0; j < N; j++) {
      Ap a = SHIFT(A, (f * N + j) * N); __typeof__(P) *p = SHIFT(P, AT(f, j, 0));
      for (int i = 0; i < N; i += 4, a = SHIFT(*a, 4), p = SHIFT(*p, 4)) {
        const V b = IN(a, bed, 0), d = IN(a, d, 0); if (!s) { const V k = IN(a, open, 0); odd = wasm_v128_or(odd, wasm_v128_xor(b, IN(p, b, 0))); shut = wasm_v128_or(shut, wasm_f32x4_ne(k, VEC(1))); OUT(p, b, 0, b); OUT(p, k, 0, k); }
        OUT(p, d, 0, d); OUT(p, e, 0, sub(add(add(b, d), mul(VEC(AHEAD), IN(a, del, 0))), IN(a, eta, 0))); // what drives the water: how high it stands (and is about to) over where the tide would have it
      }
    }
    if (!s) { rim(P.b); if (wasm_v128_any_true(odd)) stale = 1; if ((icy = wasm_v128_any_true(shut))) rim(P.k); }
    rim(P.d); rim(P.e); if (icy) sweep(dt, dtg, dtf, VEC(drag), VEC(rest), 1); else sweep(dt, dtg, dtf, VEC(drag), VEC(rest), 0); rim(P.o);
    for (int f = 0; f < 6; f++) for (int j = -1; j < N; j++) {
      __typeof__(P) *p = SHIFT(P, AT(f, j, 0)); Gp g = SHIFT(G, AT(0, j, 0)); __typeof__(A) *a = SHIFT(A, (f * N + j) * N);
      if (j < 0) { for (int i = 0; i < N; i += 4, p = SHIFT(*p, 4)) { const V q = IN(p, y, S); OUT(p, y, S, mul(q, wasm_v128_bitselect(IN(p, o, 0), IN(p, o, S), wasm_f32x4_gt(q, zero)))); } continue; }
      V x0 = IN(p, x, 0); x0 = mul(x0, wasm_v128_bitselect(IN(p, o, -1), IN(p, o, 0), wasm_f32x4_gt(x0, zero)));
      for (int i = 0; i < N; i += 4, p = SHIFT(*p, 4), g = SHIFT(*g, 4), a = SHIFT(*a, 4)) {
        V y = IN(p, y, S), x1 = IN(p, x, 4); y = mul(y, wasm_v128_bitselect(IN(p, o, 0), IN(p, o, S), wasm_f32x4_gt(y, zero))); x1 = mul(x1, wasm_v128_bitselect(IN(p, o, 3), IN(p, o, 4), wasm_f32x4_gt(x1, zero))); OUT(p, y, S, y); OUT(p, x, 0, x0);
        const V r = wasm_i32x4_shuffle(x0, x1, 1, 2, 3, 4), n = mul(mul(IN(g, ia, 0), DT), sub(add(mul(x0, IN(g, wx, 0)), mul(IN(p, y, 0), IN(g, wy, 0))), add(mul(r, IN(g, wx, 1)), mul(y, IN(g, wy, S))))); OUT(a, del, 0, n); OUT(a, d, 0, more(add(IN(p, d, 0), n), zero)); x0 = x1;
      }
      OUT(p, x, 0, x0);
    }
  }
}

// Derived fields. ks/kf are the per-step smoothing factors for speed and foam.
EXPORT("finish") void finish(f32 dt, f32 ks, f32 kf, f32 dry) {
  // Inland the sheet lies buried under the lowest neighbour, and deeper where the ground is broken: what a cell knows of a crag is not all there is to it.
  if (stale) { stale = 0; for (int c = 0; c < CELLS; c++) { f32 lo = A.bed[c], hi = lo; for (int m = 0; m < 4; m++) { f32 b = A.bed[nb[c * 4 + m]]; lo = mn(lo, b); hi = mx(hi, b); } A.bury[c] = lo - 0.15f - 0.6f * (hi - lo); } }
  const V zero = VEC(0), none = VEC(1e8f), one = VEC(1), far = VEC(1e9f), film = VEC(dry);
  for (int f = 0; f < 6; f++) for (int j = 0; j < N; j++) {
    __typeof__(A) *a = SHIFT(A, (f * N + j) * N); __typeof__(P) *p = SHIFT(P, AT(f, j, 0)); f32 *W = vel + (f * N + j) * N * 3;
    for (int i = 0; i < N; i += 4, a = SHIFT(*a, 4), p = SHIFT(*p, 4), W += 12) {
      const V h = IN(a, d, 0), in = wasm_f32x4_gt(h, film), k = wasm_v128_and(wasm_f32x4_div(VEC(0.5f), add(h, VEC(0.02f))), in), u = mul(add(IN(p, x, 1), IN(p, x, 0)), k), v = mul(add(IN(p, y, S), IN(p, y, 0)), k);
      const V x = add(mul(IN(a, ev, 0), v), mul(IN(a, eu, 0), u)), y = add(mul(IN(a, ev, CELLS), v), mul(IN(a, eu, CELLS), u)), z = add(mul(IN(a, ev, 2 * CELLS), v), mul(IN(a, eu, 2 * CELLS), u)), m = wasm_f32x4_sqrt(add(add(mul(y, y), mul(x, x)), mul(z, z)));
      const V was = IN(a, speed, 0), s = add(mul(sub(m, was), VEC(ks)), was), w = lesser(add(mul(mul(wasm_v128_bitselect(VEC(1.3f), VEC(0.35f), wasm_f32x4_lt(h, VEC(0.35f))), VEC(dt)), more(add(m, VEC(-0.9f)), zero)), mul(IN(a, foam, 0), VEC(kf))), one);
      OUT(a, speed, 0, wasm_v128_and(s, wasm_f32x4_ge(s, VEC(1e-6f)))); OUT(a, foam, 0, wasm_v128_and(w, wasm_f32x4_ge(w, VEC(1e-6f)))); OUT(p, d, 0, wasm_v128_bitselect(add(IN(a, bed, 0), h), far, in));
      const V q = wasm_i32x4_shuffle(x, y, 0, 4, 1, 5), r = wasm_i32x4_shuffle(x, y, 2, 6, 3, 7); // x0 y0 z0 x1 · y1 z1 x2 y2 · z2 x3 y3 z3
      wasm_v128_store(W, wasm_i32x4_shuffle(q, z, 0, 1, 4, 2)); wasm_v128_store(W + 4, wasm_i32x4_shuffle(wasm_i32x4_shuffle(q, z, 3, 5, 3, 5), r, 0, 1, 4, 5)); wasm_v128_store(W + 8, wasm_i32x4_shuffle(r, z, 6, 2, 3, 7));
    }
  }
  // Carry the water's level two cells in under dry land, so the waterline is cut by the ground and not by the grid.
  for (int t = 0; t < 2; t++) {
    rim(t ? P.e : P.d);
    for (int f = 0; f < 6; f++) for (int j = 0; j < N; j++) {
      __typeof__(A) *a = SHIFT(A, (f * N + j) * N); __typeof__(P) *p = SHIFT(P, AT(f, j, 0));
      for (int i = 0; i < N; i += 4, a = SHIFT(*a, 4), p = SHIFT(*p, 4)) {
#define SF(o) (t ? IN(p, e, o) : IN(p, d, o))
        const V me = SF(0), bare = wasm_f32x4_ge(me, none); V r = me;
        if (wasm_v128_any_true(bare)) {
          V s = zero, k = zero; const V q[4] = { SF(1), SF(-1), SF(S), SF(-S) }; for (int m = 0; m < 4; m++) { const V w = wasm_f32x4_lt(q[m], none); s = add(s, wasm_v128_and(q[m], w)); k = add(k, wasm_v128_and(one, w)); }
          r = wasm_v128_bitselect(wasm_v128_bitselect(lesser(wasm_f32x4_div(s, k), add(IN(a, bed, 0), film)), t ? IN(a, bury, 0) : far, wasm_f32x4_gt(k, zero)), me, bare);
        }
        if (t) OUT(a, surf, 0, r); else OUT(p, e, 0, r);
      }
    }
  }
}

// Pack the sea into two half-float textures: (surface, speed, foam, wet sand) and (velocity, frost or ice).
static inline v128_t hf16(v128_t f) {
  const v128_t s = wasm_v128_and(wasm_u32x4_shr(f, 16), wasm_i32x4_splat(0x8000)), a = wasm_v128_and(f, wasm_i32x4_splat(0x7fffffff)), lo = wasm_i32x4_sub(wasm_f32x4_add(a, wasm_f32x4_splat(0.5f)), wasm_i32x4_splat(0x3f000000)), hi = wasm_u32x4_min(wasm_u32x4_shr(wasm_i32x4_sub(a, wasm_i32x4_splat(0x38000000)), 13), wasm_i32x4_splat(0x7bff));
  return wasm_v128_or(s, wasm_v128_bitselect(lo, hi, wasm_u32x4_lt(a, wasm_i32x4_splat(0x38800000))));
}
#define TWO(a, b) wasm_v128_or(hf16(a), wasm_i32x4_shl(hf16(b), 16))
EXPORT("pack") void pack(f32 dry, int ice) {
  const v128_t one = wasm_f32x4_splat(1), film = wasm_f32x4_splat(0.015f), zero = wasm_f32x4_splat(0), keep = wasm_f32x4_splat(dry), rime = wasm_f32x4_splat(0.4f);
  for (int f = 0; f < 6; f++) for (int j = 0; j < N; j++) {
    const int c = (f * N + j) * N; u64 *s = ts + (f * M + j + 1) * M + 1, *q = tf + (f * M + j + 1) * M + 1; const f32 *W = vel + c * 3;
    for (int i = 0; i < N; i += 4, W += 12) {
      v128_t w = wasm_v128_bitselect(one, wasm_f32x4_mul(wasm_v128_load(A.wet + c + i), keep), wasm_f32x4_gt(wasm_v128_load(A.d + c + i), film)); wasm_v128_store(A.wet + c + i, w);
      v128_t a = TWO(wasm_v128_load(A.surf + c + i), wasm_v128_load(A.speed + c + i)), b = TWO(wasm_v128_load(A.foam + c + i), w);
      wasm_v128_store(s + i, wasm_i32x4_shuffle(a, b, 0, 4, 1, 5)); wasm_v128_store(s + i + 2, wasm_i32x4_shuffle(a, b, 2, 6, 3, 7));
      const v128_t t = wasm_i32x4_shl(ice ? hf16(wasm_v128_bitselect(wasm_f32x4_mul(wasm_v128_load(A.cold + c + i), rime), one, wasm_f32x4_ne(wasm_v128_load(A.open + c + i), zero))) : zero, 16);
      const v128_t v0 = hf16(wasm_v128_load(W)), v1 = hf16(wasm_v128_load(W + 4)), v2 = hf16(wasm_v128_load(W + 8)); // x0 y0 z0 x1 · y1 z1 x2 y2 · z2 x3 y3 z3
      const v128_t xs = wasm_i32x4_shuffle(wasm_i32x4_shuffle(v0, v1, 0, 3, 6, 6), v2, 0, 1, 2, 5), ys = wasm_i32x4_shuffle(wasm_i32x4_shuffle(v0, v1, 1, 4, 7, 7), v2, 0, 1, 2, 6), zs = wasm_i32x4_shuffle(wasm_i32x4_shuffle(v0, v1, 2, 5, 5, 5), v2, 0, 1, 4, 7);
      const v128_t e = wasm_v128_or(xs, wasm_i32x4_shl(ys, 16)), g = wasm_v128_or(zs, t); wasm_v128_store(q + i, wasm_i32x4_shuffle(e, g, 0, 4, 1, 5)); wasm_v128_store(q + i + 2, wasm_i32x4_shuffle(e, g, 2, 6, 3, 7));
    }
  }
  for (int k = 0; k < 24 * (N + 1); k++) { ts[bd[k]] = ts[bs[k]]; tf[bd[k]] = tf[bs[k]]; }
}
static void *const packed[] = { ts, tf, border, A.cold };
EXPORT("packed") void *packedptr(int i) { return packed[i]; }
