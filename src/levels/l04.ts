import { DEG, V3, angle, dot, go, lerp, ll, noise3, sat, smooth } from '../core/math.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

// The Boat — teaches: the sea has a height, and so does a boat on it. Once round the world, eastward:
//   the Yard    the old low road, one last time; then the boat in its dry slip, which wants the opposite.
//   the Candle  a cliff nobody can climb, unless the sea picks her up to the top of it.          (come closer)
//   the Quay    a harbour that dries. Overhead, its streets are awash and there is nowhere to land. (back off)
//   the Fold    a ring of pasture with a lake in it. In over the hill, through the gate, on the highest water;
//               then the sea goes down and leaves the boat, and her, on a table of sand by the last lamp.   (both)
const home = ll(24, 0), H = homestead(home), E = 112;
const yard = H.at(E, 44), SLIP = 160, Y = (b: number, d: number) => go(yard, SLIP + b, d);   // everything in the yard is laid out from the slip
const OUT = Y(0, 90), SIDE = Y(90, 90);
const candle = ll(9, 93), C = (b: number, d: number) => go(candle, b, d);
const quay = ll(-14, 176), Q = (b: number, d: number) => go(quay, b, d);
const fold = ll(-17, -52), GATE = 52, F = (b: number, d: number) => go(fold, GATE + b, d);  // the gate looks toward home
const ALONG = F(0, 90), ACROSS = F(90, 90);
const PASS = 0.48, TABLE = 0.53, PLINTH = 0.6, QUAY = 0.6;    // a boat needs 0.17 of water: 0.6 is just too high for one, ever

/** Piecewise-linear profile: pairs of [distance, height]. */
const prof = (a: number, k: [number, number][]) => { for (let i = 1; i < k.length; i++) if (a < k[i][0]) return lerp(k[i - 1][1], k[i][1], sat((a - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k[k.length - 1][1]; };
/** A rock with sheer sides: no cell is ever half way up, so there is no scrambling onto it. */
const crag = (t: Terrain, c: V3, r: number, h: number, wob = 0.9) => t.custom(c, r + 2, (p, g, pt) => { const a = angle(p, c) / DEG + wob * noise3(p[0] * 9, p[1] * 9, p[2] * 9 + 4); if (a > r) return g; pt[1] = Math.max(pt[1], 0.5 * smooth(r - 1.2, r - 0.4, a)); return Math.max(g, h); });

const posts = (at: V3[], o: Partial<PropDef> = {}): PropDef[] => at.map((p) => ({ kind: 'mooring_post', at: p, ...o }));

export const L04: LevelDef = {
  id: 'the-boat', n: 4, title: 'The Boat', year: 'Ebba is fifteen', palette: 'dusk', seed: 28,
  terrain(t) {
    H.terrain(t);
    // The Yard, at the end of the low road: a flat rock with one ramp up and a slip cut through it to deep water.
    crag(t, yard, 9.6, 1.08);
    t.bar([H.at(E, 16), H.at(E + 2, 26), H.at(E, 36)], 5, -0.17);
    t.road([H.at(E, 32), H.at(E, 34.4), H.at(E, 38), H.at(E, 40.4)], 4.6, [-0.17, -0.1, 0.58, 1.08], { edge: 2, paint: 0.7 });
    t.custom(yard, 18, (p, h, pt) => {
      const x = Math.asin(dot(p, OUT)) / DEG, y = Math.abs(Math.asin(dot(p, SIDE)) / DEG); if (x < 1.4 || y > 1.75) return h;
      pt[1] = Math.max(pt[1], x < 10 ? 0.8 : 0); return Math.min(h, prof(x, [[6.4, 0.36], [14, -0.8]]));
    });
    trail(t, [H.at(150, 4), H.at(E, 8), H.at(E, 17)], 0.7, 0.55); trail(t, [H.at(E, 39.5), Y(90, 3.6), Y(62, 6)], 0.8); trail(t, [H.at(E, 39.5), Y(150, 5.6), Y(-140, 5.2), Y(-60, 4.8)], 0.8);
    // The Candle: sheer all round, a cone on top, and two chips off it in the water.
    crag(t, candle, 10.6, 1.08);
    t.custom(candle, 10, (p, h) => { const a = angle(p, candle) / DEG; return a < 8.6 ? Math.max(h, lerp(2, 1.08, Math.max(0, (a - 1.6) / 7))) : h; });
    crag(t, C(150, 17), 2.6, 1.35, 0.6); crag(t, C(166, 20.5), 1.8, 1.0, 0.5);
    // The Sands, a hand under the mean sea, and the Quay standing up out of the middle of them: a wide paved step, a mound, the mill.
    // Its wall is one clean drop to a shingle foot: she can jump down it, not climb it (so nobody walks in, and nobody is marooned).
    t.custom(quay, 33, (p, h, pt) => {
      const w = noise3(p[0] * 5, p[1] * 5, p[2] * 5 + 9), a = angle(p, quay) / DEG, m = 1 - smooth(23, 30, a + 2.4 * w); if (m <= 0) return h;
      if (a < 14.8 + w * 0.7) { pt[1] = Math.max(pt[1], smooth(4.4, 6, a) * 0.8); return Math.max(h, QUAY); }
      return Math.max(h, lerp(-1.6, -0.13 + 0.05 * noise3(p[0] * 9, p[1] * 9 + 4, p[2] * 9), m), lerp(0.15, -1, smooth(16.4 + w * 0.7, 20.4 + w, a)));
    });
    t.pad(quay, 3.9, 1.0, { edge: 1.8 });
    // The Fold: a ring of pasture, a lake in the ring, a sandy table in the lake. One low pass, with a path over it.
    t.custom(fold, 26, (p, h, pt) => {
      const a = angle(p, fold) / DEG; if (a > 25.5) return h;
      const w = noise3(p[0] * 5 + 2, p[1] * 5, p[2] * 5), x = Math.abs(Math.asin(dot(p, ACROSS)) / DEG), m = dot(p, ALONG) > 0 ? 1 - smooth(2.7, 6.3, x) : 0;
      const top = lerp(1.38 + 0.2 * noise3(p[0] * 7, p[1] * 7 + 5, p[2] * 7), PASS, m);
      if (m > 0.5 && a > 9 && a < 20) pt[0] = Math.max(pt[0], 0.9 * (1 - smooth(0.7, 1.5, x + w * 0.4)));
      if (a < 13.5) return prof(a, [[6, -0.42], [8.3, 0.42], [13.5, top]]);
      return Math.max(h, prof(a + w, [[14.6, top], [17.6, lerp(0.05, PASS, m)], [21.4, -0.36], [25, -1.5]]));
    });
    t.pad(fold, 3.4, TABLE, { edge: 1.8, path: 0.3 }).pad(fold, 1.1, PLINTH, { edge: 0.5, stone: 1 });
    // Somewhere else entirely.
    t.land(ll(56, 160), 11, 1.3, { edge: 8 }).land(ll(-62, 40), 7, 0.9);
  },
  pools: [{ at: fold, r: 12, level: PASS - 0.02 }],
  moon: { at: go(ll(12, 22), 54, 51) },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'youth' }],
  boats: [{ id: 'boat', at: Y(0, 4), heading: Y(0, 20) }],
  lamps: [{ id: 'yard', at: Y(-58, 5.2) }, { id: 'candle', at: candle, kind: 'stone' }, { id: 'quay', at: Q(200, 2.8) }, { id: 'fold', at: fold, kind: 'shrine' }],
  camera: { at: ll(48, 22), zoom: 0 },   // the shell looks from 36° south of this
  props: [
    ...H.props,
    // the Yard: two summers of it
    { kind: 'boatshed', at: Y(180, 2), rot: SLIP, solid: 2.3 }, ...posts([Y(-29, 7.8), Y(29, 7.8)], { solid: 0.4 }),
    { kind: 'table', at: Y(-92, 4.6), rot: SLIP + 90, solid: 0.7 }, { kind: 'driftwood', at: Y(-112, 6.6), rot: 20 }, { kind: 'crate', at: Y(-74, 3.6), rot: 14, solid: 0.5 }, { kind: 'barrel', at: Y(48, 5), solid: 0.5 },
    { kind: 'net_rack', at: Y(76, 7.2), rot: SLIP + 70, solid: 1 }, { kind: 'pine_bent', at: Y(-146, 7.4), rot: 70, solid: 0.8 }, { kind: 'gull', at: Y(29, 7.8), up: 0.3, rot: 120 },
    // the Candle
    { kind: 'cairn', at: C(300, 6.2), solid: 0.8 }, { kind: 'bench', at: C(120, 2.4), rot: 120 }, { kind: 'pine_bent', at: C(40, 7.4), rot: 60, solid: 0.8 }, { kind: 'gull', at: C(150, 17), rot: 300 }, { kind: 'gull', at: C(153, 18), rot: 250, v: 1 },
    // the Quay
    { kind: 'windmill', at: Q(20, 2), rot: 200, solid: 2.4 }, { kind: 'house', v: 2, at: Q(110, 5.4), rot: 110, solid: 2.4 }, { kind: 'storehouse', at: Q(300, 6.2), rot: 300, solid: 2 }, { kind: 'house', v: 1, at: Q(56, 6.4), rot: 60, solid: 2.4 },
    { kind: 'lantern_string', at: Q(248, 7.6), rot: 250 }, { kind: 'bell', at: Q(268, 13), rot: 268, solid: 0.8 }, { kind: 'crate', at: Q(290, 11.6), rot: 30, solid: 0.5 }, { kind: 'barrel', at: Q(285, 12), solid: 0.5 }, ...posts([240, 285, 330, 15, 60, 105, 150, 195].map((b) => Q(b, 13.4)), { solid: 0.4 }),
    { kind: 'rowboat_old', at: Q(225, 19.5), rot: 200 }, { kind: 'buoy', at: Q(275, 22) }, { kind: 'buoy', at: Q(262, 24.5) }, { kind: 'anchor', at: Q(310, 20), rot: 40 }, { kind: 'crab', at: Q(295, 19), rot: 80 },
    // the Fold
    { kind: 'gatepost', at: go(F(0, 14.2), GATE + 90, 3.3), solid: 0.4 }, { kind: 'gatepost', at: go(F(0, 14.2), GATE - 90, 3.3), solid: 0.4 },
    ...[6.2, 11.2].flatMap((d) => [-90, 90].map((s) => ({ kind: 'fence', at: F(s > 0 ? d * 4 : -d * 4, 14.2), rot: GATE + (s > 0 ? d * 4 : -d * 4) }))),
    { kind: 'hut', at: F(-78, 13.8), rot: GATE + 100, solid: 1.8 }, { kind: 'willow', at: F(120, 11.2), solid: 0.9 }, { kind: 'scarecrow', at: F(205, 13.6), rot: 30 },
    ...[[98, 13.4], [106, 14.2], [103, 12.4], [160, 13.8], [232, 13], [238, 14]].map(([b, d], i) => ({ kind: 'sheep', at: F(b, d), rot: i * 77, v: i % 2 })),
    // elsewhere
    { kind: 'standing_stone', at: ll(56, 156), rot: 90 }, { kind: 'standing_stone', at: ll(58, 164), rot: 200 }, { kind: 'pine_bent', at: ll(-62, 40), rot: 30 },
  ],
  beats: [
    { on: 'start', after: 0.6, say: "She's built a boat. It took two summers and it leans a little to the left." },
    { on: 'start', after: 1.2, look: { at: 'boat', zoom: 0.75, secs: 4.5 } },
    { on: 'start', after: 7, hint: 'Tap the boat and she will go to it.', until: 'called' },
    { on: 'boarded', after: 1, hint: 'The boat is aground. Bring the moon over it.', until: 'event:float' },
    { on: 'event:float', after: 0.6, say: 'For once the thing to do was come closer.' },
    { on: 'event:float', after: 5, hint: 'Tap a lamp or a shore and she will row there.', until: 'seconds:8' },
    { on: by(Y(0, 18), 8), after: 0.8, say: "She sings when she rows. I can't hear it. I can see her mouth moving." },
    { on: by(candle, 8.4), after: 0.4, say: ["That cliff is too steep for anybody.", 'I picked her up and put her on it.'] },
    { on: by(F(0, 11), 3), say: ["That's a field, most nights.", 'She rowed in through the gate.'] },
    { on: 'complete', after: 1.6, say: ['So now I can be right overhead and she can still get across.', 'I thought that would be the end of the worrying.'] },
  ],
  solution: [
    { wait: 6 }, { call: 'yard' }, { wait: 5 }, { moon: H.at(E + 180, 60) }, { until: 'lit:yard', max: 40 }, { call: 'boat' }, { until: 'aboard:ebba', max: 15 }, { wait: 3 }, { moon: yard }, { until: 'afloat:boat', max: 12 }, { wait: 3 },
    { call: 'candle' }, { wait: 6 }, { moon: candle }, { until: 'lit:candle', max: 40 }, { call: 'boat' }, { until: 'aboard:ebba', max: 12 },
    { call: 'quay' }, { wait: 6 }, { moon: Q(90, 32) }, { until: 'lit:quay', max: 50 }, { call: 'boat' }, { until: 'aboard:ebba', max: 25 },
    { wait: 3 }, { moon: Q(210, 12) }, { until: 'afloat:boat', max: 15 }, { call: 'fold' }, { wait: 6 }, { moon: fold }, { until: 'near:ebba fold', max: 40 }, { wait: 2 }, { moon: F(0, 70) }, { until: 'lit:fold', max: 40 },
  ],
};
