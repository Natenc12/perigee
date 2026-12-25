// Before the help asks for a moon it tries it, on a sea of its own: which lamps would go out for it, and who would be taken by the water? A calm sea can be reckoned (Calm, in plan.ts), but it is the swell on
// the way there that drowns things, half as high again as what comes to rest. So it is played: the same water, the same moon on her way, four or five seconds of it, a few milliseconds at a time.
import { CELLS, cellAt, grid } from '../core/grid.ts';
import { DEG, V3, angle, clamp, damp, turnToward } from '../core/math.ts';
import { Way, flood } from '../sim/path.ts';
import { Water } from '../sim/water.ts';
import { STEP, type World } from '../sim/world.ts';

export interface Stage { moon: V3; near: number }
export interface Loss { /** a lamp, or somebody */ id: string; /** how far the moon still had to go then, radians: not where she was sent, but the way there has done it */ left: number; /** she only just gets away: it is said, but no ground for another answer */ just?: true }
const GASP = 1.5, SWIM = 0.32, THIGH = 0.25, KNEE = 0.2, WADE = 0.11; // as in world.ts, or a shade stricter: with the sea at her knees it is luck whether she gets away
const LOOK = 24;     // steps between two looks at whether a road has opened
const SETTLE = 3.2;                          // s after she has come to rest: then the highest of it is over

export class Foresight {
  private sea: Water | null = null; private deck = new Float32Array(0); private dyn = new Uint8Array(0); private way: Way | null = null;
  constructor(private w: World) {}
  dispose() { this.sea?.dispose(); this.sea = null; }
  /** The moon goes from where she is through all of these. What is lost by it, the first loss first? `sure`: a way round is only worth asking for if nobody so much as has to run from it. */
  *through(S: Stage[], sure = false): Generator<void, Loss[]> {
    const w = this.w, W = w.water, X = (this.sea ??= new Water(W.bed)), { nb8: nb, nbDist } = grid(), out: Loss[] = []; if (!this.way) { this.deck = w.deck.slice(); this.dyn = w['land'].dyn.slice(); this.way = new Way({ ...w['land'], bed: X.bed, d: X.d, open: X.open, deck: this.deck, dyn: this.dyn }); } const deck = this.deck, dyn = this.dyn, Y = this.way; deck.set(w.deck); dyn.set(w['land'].dyn); X.fill(0, 0); X.bed.set(W.bed); X.d.set(W.d); X.open.set(W.open); yield;
    const lamps = w.lamps.filter((l) => l.lit).map((l) => ({ l, gasp: l.gasp })), floor = (c: number) => Math.max(X.bed[c], deck[c]), wet = (c: number) => (X.open[c] === 0 ? 0 : Math.max(0, X.bed[c] + X.d[c] - floor(c)));
    const folk = w.walkers.filter((x) => !x.vessel && x.state !== 'swim').map((x) => { const on = x.state === 'walk' && !!x.goal, wait = x.state === 'wait' && !!x.goal && x.age !== 'old'; return { x, c: cellAt(x.pos), k: 0, w: 0, top: 0, /** cells she had to run */ far: 0, /** the way she would set out on */ a: wait ? x.path.slice(x.pi) : [], p: on ? x.path.slice(x.pi) : [], i: 0, s: 0, open: false, run: false }; }), m = w.moon, max = w.def.moon.speed ?? 1.5; let dir = m.dir, near = m.near, av = 0, k = 0, rest = 0;
    // The frost, as in world.ts (but for the levelling of the youngest ice).
    const I = w.def.ice, cold = I && w.cold.slice(), D = grid().dir, frost = (c0: number) => { const cf = Math.cos((I!.angle ?? 78) * DEG), ct = Math.cos((I!.thaw ?? 66) * DEG), rate = (STEP * 8) / (I!.time ?? 2.5);
      for (let c = c0; c < CELLS; c += 8) { const q = D[c * 3] * dir[0] + D[c * 3 + 1] * dir[1] + D[c * 3 + 2] * dir[2]; if (q < cf && X.d[c] > 0.015) cold![c] = Math.min(1, cold![c] + rate); else if (q > ct) cold![c] = Math.max(0, cold![c] - rate * 2.2);
        if (X.open[c] !== 0 && cold![c] >= 1 && X.d[c] > 0.015) { X.open[c] = 0; deck[c] = X.bed[c] + X.d[c]; dyn[c] |= 2; } else if (X.open[c] === 0 && cold![c] < 0.35) { X.open[c] = 1; deck[c] = -99; dyn[c] &= ~2; } } };
    for (let n = 0; n < 60 * 14 && (rest < SETTLE || folk.some((q) => q.run && q.k >= 0)); n++) {
      const T = S[k], a = angle(dir, T.moon); av = damp(av, Math.min(max, a * 7), 9, STEP); dir = turnToward(dir, T.moon, Math.min(a, av * STEP)); near = damp(near, T.near, 2.2, STEP); if (k < S.length - 1 && a < 0.1) k++; const there = k === S.length - 1 && a < 0.01; rest = there ? rest + STEP : 0;
      const p = w.amp * (near < 0.5 ? 0.45 + 1.1 * near : 1 + 1.5 * (near - 0.5)) * (1 - w.recede * 0.72), s = w.sun; X.setPotential(s ? [{ dir, amp: p }, { dir: s.dir, amp: s.amp }] : [{ dir, amp: p }]); X.step(I ? 0 : rest);
      if (I) frost(n & 7);
      let left = angle(dir, S[S.length - 1].moon); for (let i = k; i < S.length - 1; i++) left += angle(S[i].moon, S[i + 1].moon);
      for (const q of lamps) { const o = X.bed[q.l.cell] + X.d[q.l.cell] - q.l.ground - q.l.h; q.gasp = o > 0 ? q.gasp + STEP : Math.max(0, q.gasp - 2 * STEP); if (q.gasp > (o > 0.3 ? 1.1 : GASP) && !out.some((x) => x.id === q.l.id)) out.push({ id: q.l.id, left }); }
      if (n % 2 === 0) for (const r of w.rafts) { let h = 0, i = 0, top = -9; for (const c of r.cells) if (X.d[c] > 0.06) { const z = X.bed[c] + X.d[c]; h += z; top = Math.max(top, z); i++; } const alt = i > r.cells.length * 0.3 ? Math.max(clamp(h / i + 0.07, r.base, r.max), Math.min(top - 0.08, r.max)) /* (no wave goes over it) */ : r.base; for (const c of r.cells) deck[c] = alt; }
      for (const q of folk) {
        const d = wet(q.c), g = q.x.goal; if (q.k < 0) continue; q.top = Math.max(q.top, d); q.k = d > KNEE ? q.k + 1 : 0; if (d > WADE) q.w++; if (d > (sure ? WADE : THIGH) || q.k > 5 /* (more than a splash) */ || q.w > 60 /* (a long way through it) */) { q.k = -1; if (!out.some((x) => x.id === q.x.id)) out.push({ id: q.x.id, left }); continue; }
        // She runs from it as she does in world.ts: to the nearest ground that is dry and a little higher, and be it all the way back over the flat she has come across.
        if (d > WADE && !q.run) { const up = floor(q.c) + d + 0.07, ok = (a: number, b: number) => !w.block[b] && Math.abs(floor(b) - floor(a)) < 0.3 && wet(b) < SWIM * 1.2, p = flood(q.c, ok, (c) => c !== q.c && wet(c) === 0 && floor(c) > up) ?? flood(q.c, ok, (c) => c !== q.c && wet(c) < 0.02); if (p) { q.p = p; q.i = 1; q.s = 0; q.run = true; q.far = Math.max(q.far, p.length); } }
        if (q.run && q.i >= q.p.length) { q.run = false; q.p = []; }
        // Whoever waits for a road sets out on the first that opens, and that may be one that the sea is only passing over; and whoever is under way goes on.
        if (!q.run && (!g || q.x.age === 'old')) continue; if (!q.run && g && n % (sure ? LOOK / 2 : LOOK) === 0) { Y.begin(q.c, g.cell, g.target ? 0.42 : 0, 'open'); while (!Y.run(4000)) yield; if (Y.route.reached) { q.open = true; if (Y.route.cells.length > 1) { q.p = Y.route.cells; q.i = 1; } } else if (q.open && sure) { q.k = -1; out.push({ id: q.x.id, left }); continue; } /* (open, and shut again: whether she is on it by then is luck) */ }
        if (!q.run && !q.p.length && q.a.length && n % 6 === 0) { const A = q.a.filter((c) => c !== q.c); if (A.length && A.slice(0, 5).every((c) => wet(c) <= WADE)) { q.p = A; q.i = 0; q.s = 0; q.a = []; } } /* (a few steps of it will do for her, though it be under water further on) */
        if (q.p.length) { q.s += q.x.speed * (q.run ? 1.05 : 1) * STEP; for (; q.i < q.p.length; q.i++) { const c = q.p[q.i], e = nb.subarray(q.c * 8, q.c * 8 + 8).indexOf(c), l = e < 0 ? 0 : nbDist[q.c * 8 + e]; if (q.s < l) break; if (wet(c) > (q.run ? SWIM * 1.2 : WADE)) { if (!q.run) q.a = q.p.slice(q.i); q.p = []; q.run = false; break; } q.s -= l; q.c = c; } } else q.s = 0;
      }
      if (sure && out.length) return out; if (n % 4 === 3) yield;
    }
    const wetter = out.length ? 0.15 : KNEE; for (const q of folk) if (q.k >= 0 && (q.top > wetter || q.far > 7 /* (a long way to run from it: she may not be fast enough) */)) out.push({ id: q.x.id, left: 0, just: true }); return out;
  }
}
