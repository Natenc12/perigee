import { DEG, V3, angle, dot, go, lerp, ll, noise3, sat, smooth } from '../core/math.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { Beat, LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { by, homestead, trail } from './l01.ts';

// The Boat — teaches: the sea has a height, and so does a boat on it. Once round the world, eastward:
//   the Yard    the old road is dry when the night begins: over it she goes, and climbs in. Then the boat wants the opposite.
//   the Candle  a cliff nobody can climb, unless the sea picks her up to the top of it.          (come closer)
//   the Quay    a harbour that dries. Overhead, its streets are awash and there is nowhere to land. (back off)
//   the Fold    a ring of pasture with a lake in it. In over the grass, through the gate, on the highest water;
//               then the sea goes down and leaves her on a table of sand by the last lamp, and the boat in the lake beside it.   (both)
const home = ll(24, 0), H = homestead(home), E = 112;
const yard = H.at(E, 44), SLIP = 160, Y = (b: number, d: number) => go(yard, SLIP + b, d);   // everything in the yard is laid out from the slip
const OUT = Y(0, 90), SIDE = Y(90, 90);
const candle = ll(4, 104), C = (b: number, d: number) => go(candle, b, d);
const quay = ll(-14, 176), Q = (b: number, d: number) => go(quay, b, d);
// (The sea stands high on the far side of the world too. The Fold lies where a moon that was left over the Candle, or over the Yard, does not fill the gate from there: she has to be fetched.)
const fold = ll(-34, -110), GATE = 115, F = (b: number, d: number) => go(fold, GATE + b, d);  // the gate is on the side away from the harbour, and toward whoever is looking. The moon comes over from the harbour: so she covers the table first and fills the gate last. And a moon that only looks as if she were overhead is really short of it on this side, where it does no harm
const ALONG = F(0, 90), ACROSS = F(90, 90);
// A boat needs 0.17 of water. BANK: too high for one, ever, and still under the highest water; so the lake runs off on every side at once as soon as the moon goes.
// TABLE: low enough to be under water while the moon is over the ring, so that she cannot step out until the moon has gone and the lake has run off; high enough to come dry whichever way the moon goes. That is what the last lamp is.
// STONE: what the lamp stands on, in the middle of the table. A boat cannot float over it, so the lamp, the boat and she never end up in one place.
const ROAD = -0.13, PASS = 0.24, BANK = 0.6, TABLE = 0.41, STONE = 0.74, QUAY = 0.6;
/** How high the ring stands above the bank, by the bearing from the gate: long dykes for whoever sleeps out there, clear of any tide, and low pasture between them, where the sea goes over. */
const DYKE: [number, number][] = [[14, 0], [22, 0.28], [32, 0.26], [40, 0.12], [50, 0.3], [70, 0.42], [90, 0.26], [108, 0.44], [122, 0.34], [131, 0], [145, 0], [154, 0.44], [176, 0.46], [186, 0], [200, 0], [209, 0.32], [230, 0.3], [239, 0], [254, 0], [264, 0.3], [288, 0.46], [298, 0], [318, 0], [328, 0.14], [335, 0.24], [342, 0.28], [348, 0]];

/** Under way: clear of the yard on whichever side she leaves it, too far out for anybody on foot; or, if she went some other way about it, well on toward another shore. */
const EAST = [0, -30, -60, -90].map((b) => by(Y(b, 20), 8)).join('|');
const WEST = [30, 60, 90].map((b) => by(Y(b, 20), 8)).join('|');
const ROWING = [EAST, WEST, ...[-120, -150].map((b) => by(Y(b, 20), 8)), by(candle, 24), by(quay, 30), by(fold, 28)].join('|');

/** Piecewise-linear profile: pairs of [distance, height]. */
const prof = (a: number, k: [number, number][]) => { for (let i = 1; i < k.length; i++) if (a < k[i][0]) return lerp(k[i - 1][1], k[i][1], sat((a - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k[k.length - 1][1]; };
/** A rock with sheer sides: no cell is ever half way up, so there is no scrambling onto it. */
const crag = (t: Terrain, c: V3, r: number, h: number, wob = 0.9) => t.custom(c, r + 2, (p, g, pt) => { const a = angle(p, c) / DEG + wob * noise3(p[0] * 9, p[1] * 9, p[2] * 9 + 4); if (a > r) return g; pt[1] = Math.max(pt[1], 0.5 * smooth(r - 1.2, r - 0.4, a)); return Math.max(g, h); });

/** She stands on some shore with nothing to do. */
const ashore = (w: World) => { const a = w.walkers[0]; return !w.complete && !a.vessel && !a.goal; };
const posts = (at: V3[], o: Partial<PropDef> = {}): PropDef[] => at.map((p) => ({ kind: 'mooring_post', at: p, ...o }));

export const L04: LevelDef = {
  id: 'the-boat', n: 4, title: 'The Boat', year: 'Ebba is fifteen', palette: 'dusk', seed: 28,
  terrain(t) {
    H.terrain(t);
    // The Yard, at the end of the low road: a flat rock with one ramp up, and a slip let into it, from the shed doors down to deep water.
    crag(t, yard, 9.6, 1.08);
    t.bar([H.at(E, 16), H.at(E + 2, 26), H.at(E, 36)], 5, ROAD);
    t.road([H.at(E, 32), H.at(E, 34.4), H.at(E, 38), H.at(E, 40.4)], 4.6, [ROAD, -0.08, 0.58, 1.08], { edge: 2, paint: 0.7 });
    t.custom(yard, 18, (p, h, pt) => {
      const x = Math.asin(dot(p, OUT)) / DEG, s = Math.asin(dot(p, SIDE)) / DEG, y = Math.abs(s);
      if (x < 0 || y > (s < 0 ? lerp(3.3, 6.2, smooth(7.2, 9, x)) : 3.3)) return h; // (its foot is wider on the side she comes home to, or she would stand on the rock above her own boat)
      pt[0] = Math.max(pt[0], 0.75 * (1 - smooth(1.9, 3.1, y))); return Math.min(h, prof(x, [[0.4, 1.08], [3.6, 0.36], [7, 0.36], [14, -0.8]]));
    });
    trail(t, [H.at(150, 4), H.at(E, 8), H.at(E, 17)], 0.7, 0.55); trail(t, [H.at(E, 39.5), Y(96, 4.4), Y(64, 6.4)], 0.8); trail(t, [H.at(E, 39.5), Y(150, 5.6), Y(-140, 5.2), Y(-60, 4.8)], 0.8);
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
    // The Fold: a ring of low pasture, a lake in the ring, a sandy table in the lake. One way in, with a path over it.
    // The sill of the gate is out between the posts, and the lake comes right up to it: a boat that sits on the sill is too far from the table for a jump, and a boat that is past it swims. The lake leans toward the moon, so its far shore runs dry: nowhere may that be near enough to the lamp for her to think of walking.
    t.custom(fold, 26, (p, h, pt) => {
      const a = angle(p, fold) / DEG; if (a > 25.5) return h;
      const w = noise3(p[0] * 5 + 2, p[1] * 5, p[2] * 5), x = Math.abs(Math.asin(dot(p, ACROSS)) / DEG), m = dot(p, ALONG) > 0 ? 1 - smooth(2.9, 4.4, x) : 0;
      const b = (Math.atan2(dot(p, ACROSS), dot(p, ALONG)) / DEG + 360 + 3 * w) % 360, k = Math.max(0, prof(b, DYKE) + 0.06 * noise3(p[0] * 11, p[1] * 11 + 3, p[2] * 11)) * (1 - smooth(1, 3.4, Math.abs(a - 13.4 + w * 0.9)));
      const top = lerp(BANK + k, PASS, m);
      if (m > 0.5 && a > 12.8 && a < 20) pt[0] = Math.max(pt[0], 0.9 * (1 - smooth(0.7, 1.5, x + w * 0.4)));
      if (a < 14) return lerp(prof(a, [[7.1, -0.42], [8.7, 0.42], [9.9, top]]), prof(a, [[7.1, -0.42], [10.4, -0.36], [13.2, PASS]]), m);
      // Before the gate the ground drops at once. She waits there for the moon, and the low water that runs ahead of it as it comes round would set her down on anything shallower.
      return Math.max(h, lerp(prof(a + w, [[14.8, top], [18.6, 0.08], [21.8, -0.36], [25, -1.5]]), prof(a, [[15.2, PASS - 0.02], [16.2, -0.75], [21.8, -0.9], [25, -1.5]]), m));
    });
    t.pad(fold, 3.6, TABLE, { edge: 1.1, path: 0.3 }).pad(fold, 1.7, STONE, { edge: 0.4, stone: 1 });
    // Somewhere else entirely.
    t.land(ll(56, 160), 11, 1.3, { edge: 8 }).land(ll(-62, 40), 7, 0.9);
  },
  // The second holds no water. It keeps the woods off the ring: nothing tree-high grows of itself in seven tenths of a pool, and one birch between her and whoever is looking would spoil the end.
  pools: [{ at: fold, r: 12, level: PASS - 0.02 }, { at: fold, r: 23, level: -9 }],
  moon: { at: ll(54, 82) },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'youth' }],
  boats: [{ id: 'boat', at: Y(13, 5), heading: Y(5, 20) }],
  // The Field lamp stands out of any sea that stands still, and burns through one that does not: when the moon is snatched away the whole lake goes over its stone once.
  lamps: [{ id: 'yard', name: 'Yard lamp', at: Y(-60, 5.8) }, { id: 'candle', name: 'Cliff lamp', at: candle, kind: 'stone' }, { id: 'quay', name: 'Harbour lamp', at: Q(200, 2.8) }, { id: 'fold', name: 'Field lamp', at: fold, kind: 'shrine', h: 3 }],
  camera: { at: ll(48, 26), zoom: 0 },   // the shell looks from 36° south of this
  props: [
    ...H.props.filter((p) => p.kind !== 'rowboat_old'), // (there is only one boat tonight)
    // the Yard: two summers of it
    { kind: 'boatshed', at: Y(180, 2.7), rot: SLIP, solid: 2.3 }, ...posts([Y(-31, 7.8), Y(31, 7.8)], { solid: 0.4 }),
    { kind: 'table', at: Y(-96, 5), rot: SLIP + 90, solid: 0.7 }, { kind: 'driftwood', at: Y(-114, 6.6), rot: 20 }, { kind: 'crate', at: Y(-124, 5.2), rot: 14, solid: 0.5 }, { kind: 'barrel', at: Y(52, 5.6), solid: 0.5 },
    { kind: 'net_rack', at: Y(76, 7.2), rot: SLIP + 70, solid: 1 }, { kind: 'pine_bent', at: Y(-146, 7.4), rot: 70, solid: 0.8 }, { kind: 'gull', at: Y(31, 7.8), up: 0.3, rot: 120 },
    // the Candle
    { kind: 'cairn', at: C(300, 6.2), solid: 0.8 }, { kind: 'bench', at: C(120, 2.4), rot: 120 }, { kind: 'pine_bent', at: C(40, 7.4), rot: 60, solid: 0.8 }, { kind: 'gull', at: C(150, 17), rot: 300 }, { kind: 'gull', at: C(153, 18), rot: 250, v: 1 },
    // the Quay
    { kind: 'windmill', at: Q(20, 2), rot: 200, solid: 2.4 }, { kind: 'house', v: 2, at: Q(110, 5.4), rot: 110, solid: 2.4 }, { kind: 'storehouse', at: Q(300, 6.2), rot: 300, solid: 2 }, { kind: 'house', v: 1, at: Q(56, 6.4), rot: 60, solid: 2.4 },
    { kind: 'lantern_string', at: Q(248, 7.6), rot: 250 }, { kind: 'bell', at: Q(268, 13), rot: 268, solid: 0.8 }, { kind: 'crate', at: Q(290, 11.6), rot: 30, solid: 0.5 }, { kind: 'barrel', at: Q(285, 12), solid: 0.5 }, ...posts([240, 285, 330, 15, 60, 105, 150, 195].map((b) => Q(b, 13.4)), { solid: 0.4 }),
    { kind: 'driftwood', at: Q(225, 19.5), rot: 200 }, { kind: 'buoy', at: Q(275, 22) }, { kind: 'buoy', at: Q(262, 24.5) }, { kind: 'anchor', at: Q(310, 20), rot: 40 }, { kind: 'crab', at: Q(295, 19), rot: 80 },
    // the Fold
    { kind: 'pebbles', at: fold, solid: 2.1 },
    { kind: 'gatepost', at: go(F(0, 14.2), GATE + 90, 3.3), solid: 0.4 }, { kind: 'gatepost', at: go(F(0, 14.2), GATE - 90, 3.3), solid: 0.4 },
    ...[6.2, 11.2].flatMap((d) => [-90, 90].map((s) => ({ kind: 'fence', at: F(s > 0 ? d * 4 : -d * 4, 14.2), rot: GATE + (s > 0 ? d * 4 : -d * 4) }))),
    { kind: 'hut', at: F(165, 13.6), rot: GATE + 345, solid: 1.8 }, { kind: 'willow', at: F(284, 13.2), solid: 0.9 },
    { kind: 'stone_wall', at: F(86, 14), rot: GATE + 84 }, { kind: 'reeds', at: F(46, 10.4) }, { kind: 'reeds', at: F(84, 10.2) }, { kind: 'reeds', at: F(126, 10.4) }, { kind: 'reeds', at: F(196, 10.3) },
    ...[[62, 13], [70, 13.9], [66, 12.2], [118, 13.8], [126, 13.2], [220, 13.4]].map(([b, d], i) => ({ kind: 'sheep', at: F(b, d), rot: i * 77, v: i % 2 })),
    // elsewhere
    { kind: 'standing_stone', at: ll(56, 156), rot: 90 }, { kind: 'standing_stone', at: ll(58, 164), rot: 200 }, { kind: 'pine_bent', at: ll(-62, 40), rot: 30 },
  ],
  beats: [
    { on: 'start', after: 0.6, say: "She's built a boat. It took two summers and it leans a little to the left." },
    { on: 'start', after: 1, unless: 'called|moved', look: { at: 'boat', zoom: 0.8, secs: 5.4 } }, // what the words are about; then her, the dry road and the boat, in one window however narrow
    { on: 'start', after: 6, unless: 'called|moved', look: { at: H.at(E, 25), zoom: 0.42, secs: 14 } },
    // The lamp first: she can walk to it tonight, and left for the end it would be no end at all.
    { on: 'start', after: 6.5, unless: 'called', hint: 'Tap the lamp by the boat and she will walk to it.', until: 'called' },
    { on: 'lamp:yard', after: 2, unless: 'call:boat|boarded|complete', look: { at: 'boat', zoom: 0.8, secs: 6 }, hint: 'Tap the boat and she will go to it.', until: 'boarded' }, // (it is small and brown, and lies in the light of the lamp: seen from near by)
    { on: 'event:aground', after: 2.2, every: 20, hint: 'The boat is aground. Bring the moon over it.', until: 'moved' },
    { on: 'event:float', after: 0.6, say: 'For once, the thing to do was to come closer.' },
    { on: 'event:float', after: 4.5, unless: 'call:candle|call:quay|call:fold', hint: 'Tap a lamp or a shore. While she is in the boat, she will row there.', until: 'called|seconds:8' },
    { on: ROWING, after: 0.5, say: "She sings when she rows. I can't hear it. I can see her mouth moving." },
    { on: EAST, after: 0.2, look: { at: Y(-62, 28), zoom: 0.8, tilt: 40, secs: 4 } }, { on: WEST, after: 0.2, look: { at: Y(84, 31), zoom: 0.76, tilt: 40, secs: 4 } }, // (ahead of her: she comes through the picture while it is said)
    { on: by(candle, 14.5), after: 0.3, look: { at: 'boat', zoom: 0.7, secs: 5 } },
    { on: by(candle, 14.5), after: 0.3, say: 'That cliff is too steep for anybody.' },
    // What the words are about is seen from near by: her on the top of the cliff, and at the lamp in the middle of the town. She has got there; nobody needs the moon just then. (With a tilt of its own: else the picture that stands would do.)
    { on: 'lamp:candle', after: 0.6, say: 'So I picked her up and put her on it.' },
    { on: 'lamp:candle', after: 0.2, unless: 'complete', look: { at: C(0, 1), zoom: 1.25, tilt: 48, secs: 5 } }, { on: 'lamp:quay', after: 0.2, unless: 'complete', look: { at: 'quay', zoom: 1.25, tilt: 48, secs: 5.4 } },
    // …and when that has been said, where it goes on. (The boat needs no word: sent to a lamp, she finds it by herself.)
    ...['candle', 'quay', 'fold'].map((id): Beat => ({ on: 'lamp:candle|lamp:quay|lamp:fold', after: 7.4, every: 3, when: (w) => ashore(w) && ['candle', 'quay', 'fold'].find((i) => !w.has('lamp:' + i)) === id, look: { at: id, zoom: 0.3, secs: 6 } })),
    { on: 'lamp:candle|lamp:quay|lamp:fold', after: 16, when: ashore, hint: 'Tap the lamp and she will row there.', until: 'called|boarded|seconds:9' },
    { on: by(quay, 18), after: 11, unless: 'lamp:quay', say: "If I stand right over a town, I'm in its streets. A little to one side of it, I'm at its steps." },
    { on: 'lamp:quay', after: 0.8, say: 'The whole town was indoors. Nobody saw her land but me.' },
    // As she comes to the ring: from well above it, with the whole world and the moon in the picture, so that what looks like over it is over it. And the ring again as she goes in, wherever the moon had to be fetched from meanwhile.
    { on: by(fold, 27), look: { at: fold, zoom: 0.17, secs: 40 } },
    { on: by(F(0, 11), 3), look: { at: F(0, 5), zoom: 0.6, secs: 9 } },
    { on: by(F(0, 11), 3), say: ["That's a field, most nights.", 'She rowed in through the gate.'] },
    { on: by(fold, 6), after: 7, unless: 'lamp:fold', say: 'Now I only had to put her down.' }, // (when the two before it have been said: any sooner and it waits for them, and may come when she is down already)
    { on: 'complete', after: 1.6, say: ['So now I can be right overhead and she can still get across.', 'I thought that would be the end of the worrying.'] },
  ],
  // She stays by the last one. On the table in the lake she goes round the light, away from the boat, so that each of the three has the water to itself: to the one side of it that is dry whichever way the moon has gone.
  // On the other shores she sits down where she can be seen too: at the top of the slip, over her boat; on the bench on the Candle; on the edge of the square.
  after: [{ to: F(88, 2.9), sit: true, face: home }, { to: Y(-28, 6.6), sit: true, face: Y(-20, 40) }, { to: C(120, 2.4), sit: true }, { to: Q(196, 6.4), sit: true, face: Q(196, 40) }],
  solution: [
    { wait: 6 }, { call: 'yard' }, { until: 'lit:yard', max: 30 }, { wait: 2 }, { call: 'boat' }, { until: 'aboard:ebba', max: 15 }, { wait: 3 }, { moon: yard }, { until: 'afloat:boat', max: 12 }, { wait: 4 },
    { call: 'candle' }, { wait: 9 }, { moon: candle }, { until: 'lit:candle', max: 40 }, { wait: 3 }, { call: 'boat' }, { until: 'aboard:ebba', max: 12 },
    { call: 'quay' }, { wait: 6 }, { moon: Q(270, 34) }, { until: 'lit:quay', max: 50 }, { wait: 3 }, { call: 'boat' }, { until: 'aboard:ebba', max: 25 },
    { call: 'fold' }, { wait: 9 }, { moon: fold }, { until: 'near:ebba fold', max: 40 }, { wait: 3 }, { moon: F(0, 70) }, { until: 'lit:fold', max: 40 },
  ],
};
