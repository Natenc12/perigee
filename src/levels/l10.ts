import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, smooth, tangent } from '../core/math.ts';
import { Terrain, polyline } from '../sim/terrain.ts';
import type { BotStep, LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

// Noon — teaches: the moon before the sun is a roof the width of a house, and the sea comes up to see what's going on.
// The day side of the world is a sundial. The sun stands over the middle of it; everything is given as (degrees from the sun, hour).
//   Ten      home, and a causeway in from it. The shade at the door, the shade of the grove, a pavilion's: one eclipse joins them up.
//   Noon     the stone in the middle, which at noon points at nobody. No shade at all: carry her in.
//   Three    an olive grove across the dial. Carry her out.
//   Five     the afternoon road, long and bare, bending down to the evening quay. The long escort.
//   Seven    the rim road, round the edge of the day. It is always cool there, and always drowned, except when sun and moon pull along one line:
//            she needs no shade now, and the moon must stand before the sun all the same.
const S = ll(-22, 44), home = ll(25, -13), H = homestead(home);
const N0 = tangent([0, 1, 0], S), E0 = cross(N0, S);
const brg = (p: V3) => Math.atan2(dot(p, E0), dot(p, N0)) / DEG;
const TEN = brg(home), hour = (h: number) => TEN + (h - 10) * 30;
/** d degrees from the point under the sun, along the hour h. */
const P = (d: number, h: number) => go(S, hour(h), d);
/** Where the moon stands to lay her shadow on p. */
const shade = (p: V3) => { const a = angle(p, S); return go(S, brg(p), Math.asin(Math.min(0.999, Math.sin(Math.min(a, 90 * DEG)) / 1.75)) / DEG); };
/** Walk her: the shadow goes from place to place at her pace. */
const escort = (pts: V3[], settle = 0.7): BotStep[] => pts.map((p) => ({ moon: shade(p), settle }));
const rag = (p: V3, k = 0, f = 9) => noise3(p[0] * f + k, p[1] * f, p[2] * f - k);

const IN = (() => { const n = tangent([0, 1, 0], home), t = tangent([S[0] - home[0], S[1] - home[1], S[2] - home[2]], home); return Math.atan2(dot(t, cross(n, home)), dot(t, n)) / DEG; })();
/** On Ebba's island: d degrees from its middle toward the sun, w to the right of that line. */
const I = (d: number, w = 0) => go(H.at(IN, d), IN + 90, w);

const PLAZA = 1.38, FACE = 0.4, STEP = 0.66, LOW = -0.53, WIDE = 2.3;
const ten = P(41, 10), three = P(37, 3), quay = P(95, 5.25), last = P(97, 7.25);
const inRoad = [I(12), I(17), I(23), ten, P(24, 10), P(11, 10)], outRoad = [P(11, 3), P(24, 3), three];
const afternoon = [three, P(42, 3.45), P(46, 3.95), P(48.5, 4.55), P(48, 5.1), P(50, 5.55), P(57, 5.8), P(67, 5.75), P(81, 5.45), quay];
const rim = [quay, P(98, 5.65), P(94.5, 6.05), P(97.5, 6.45), P(95, 6.85), last];

/** A dressed edge: a kerb, then straight down. Nothing in between that she could step onto and not get back from. */
const sheer = (top: number, h: number, out: number) => {
  if (h > top - 0.45) return lerp(top, h, smooth(0, 1.2, out));
  const drop = (top - h) * smooth(0, 0.9, out); return top - (drop < 0.07 ? drop : drop < 0.3 ? 0.07 : Math.max(Math.min(0.72, top - h), drop));
};
const causeway = (t: Terrain, pts: V3[], hs: number[]) => {
  const L = polyline(pts, hs);
  t.custom(L.c, L.r + WIDE + 2, (p, h, pt) => { const q = L.near(p), out = q.d - WIDE + rag(p, 5) * 0.12; if (out > 1.2) return h; const inn = 1 - smooth(-0.7, 0, out); pt[1] = Math.max(pt[1], 0.95 * inn); pt[0] = Math.max(pt[0], 0.35 * inn); return sheer(q.h, h, out); });
};
const block = (t: Terrain, c: V3, r: number, top: number, stone = 0) => t.custom(c, r + 3, (p, h, pt) => { const out = angle(p, c) / DEG - r + rag(p, 2) * 0.7; if (out > 1.2) return h; pt[1] = Math.max(pt[1], stone * (1 - smooth(-1, 0, out))); return sheer(top, h, out); });

export const L10: LevelDef = {
  id: 'noon', n: 10, title: 'Noon', year: 'Ebba is fifty-one', palette: 'noon', seed: 70, tide: 0.7,
  terrain(t) {
    H.terrain(t);
    // The dial: a round stone table in the sea, a step down all round it, and twelve hours let into the face.
    t.custom(S, 38, (p, h, pt) => {
      const a = angle(p, S) / DEG + rag(p) * 0.25; if (a > 35) return h;
      let g = Math.max(h, lerp(-0.16, -2, smooth(33, 34.4, a))), s = a < 33 ? 0.5 : 0, w = 0;
      if (a < 30) { g = Math.max(g, lerp(lerp(FACE + 0.08, FACE - 0.1, a / 30), g, smooth(29, 29.8, a))); s = 0.85; }
      const q = (brg(p) - TEN) / 30 + 34, off = Math.abs(q - Math.round(q)) * 30 * Math.sin(a * DEG), big = Math.round(q) % 3 === 0;
      if (Math.abs(a - 27.4) < 0.5 || Math.abs(a - 15.6) < 0.35) w = 0.8;
      if (a > (big ? 19.4 : 21.4) && a < 26 && off < (big ? 1.9 : 1.3)) { g = Math.max(g, 1.06); s = 1; }
      if (a < 14.2) { g = Math.max(g, STEP); s = 1; } if (a < 12.6) g = PLAZA - 0.04 * smooth(4, 12.6, a); if (a < 4.4) g = PLAZA + 0.12;
      pt[1] = Math.max(pt[1], s); pt[0] = Math.max(pt[0], w); return g;
    });
    // The roads: walls with a pavement on top. The sea comes a long way up them, and no further unless it is hurried.
    block(t, ten, 5.4, 1.2, 0.7); block(t, three, 6.6, 1.24);
    causeway(t, inRoad, [1.4, 1.26, 1.12, 1.2, 1.26, PLAZA - 0.03]); causeway(t, outRoad, [PLAZA - 0.03, 1.28, 1.24]);
    t.land(quay, 9, 1.0, { edge: 6, top: 0.4 }).land(last, 10, 1.2, { edge: 6, top: 0.35 });
    causeway(t, afternoon, [1.24, 1.14, 1.08, 1.05, 1.05, 1.03, 0.98, 0.94, 0.92, 1.0]);
    // The edge of the day.
    t.bar(rim, 5, [0.4, LOW, LOW, LOW, LOW, 0.4], { edge: 4 });
    trail(t, [...rim]); trail(t, [H.door, I(6), I(13)], 0.8, 0.6);
    // Elsewhere.
    t.land(ll(48, 118), 11, 1.2, { edge: 8 });
  },
  sun: { at: S, scorch: true, amp: 0.35, shade: [{ at: I(-0.6), r: 3.3 }, { at: I(12), r: 4 }, { at: ten, r: 3.7 }, { at: three, r: 4.8 }] },
  moon: { at: ll(28, 86), speed: 0.5 },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'elder' }],
  lamps: [{ id: 'ten', at: go(ten, hour(10) + 90, 3) }, { id: 'noon', at: P(6, 7) }, { id: 'three', at: go(three, hour(3), 3.4) }, { id: 'five', at: quay }, { id: 'last', at: last }],
  camera: { at: ll(37, 17), zoom: 0 },   // the shell looks from 36° south of this
  props: [
    ...H.props.filter((p) => !['net_rack', 'crate', 'barrel'].includes(p.kind)),
    // Ten: planted by the door the year Flora was born, and the ones they grew from; then somewhere to sit half way over
    { kind: 'olive', at: I(3.9, 1.3), s: 1, solid: 0.8 }, { kind: 'olive', at: I(3.2, -2.6), s: 1.1, solid: 0.8 },
    { kind: 'olive', at: I(12, 3), solid: 0.8 }, { kind: 'olive', at: I(14, -3), solid: 0.8 }, { kind: 'olive', at: I(10, -2.8), solid: 0.8 },
    { kind: 'pavilion', at: ten, rot: hour(10) }, { kind: 'cat', at: go(ten, hour(10) + 270, 1.4), rot: 120, up: 0.07, s: 1.3 }, { kind: 'barrel', at: go(ten, hour(10) + 235, 4.2), solid: 0.5 },
    // Noon: the stone, its hours, and what sits on them
    { kind: 'standing_stone', at: S, rot: hour(6), s: 2.4, solid: 1.6 },
    ...[0, 1, 2, 4, 5, 6, 7, 8, 9, 11].map((h): PropDef => ({ kind: 'standing_stone', at: P(h % 3 ? 24.4 : 23.4, h), rot: S, s: h % 3 ? 0.8 : 1.25, solid: 0.8 })),
    ...[[21.6, 12], [22.4, 7.05], [22.6, 5], [21.4, 9]].map(([d, h], i): PropDef => ({ kind: 'gull', at: P(d, h), rot: 70 * i })),
    // Three: the flock has had the same idea
    ...[[40, 2.8, 1], [300, 3.2, 1.1], [185, 3.4, 0.95], [350, 4.6, 0.8]].map(([b, d, s]): PropDef => ({ kind: 'olive', at: go(three, b, d), s, solid: 0.8 })),
    { kind: 'sheep', at: go(three, 20, 1.4), rot: 200 }, { kind: 'sheep', at: go(three, 330, 1.7), rot: 80, v: 1 }, { kind: 'sheep', at: go(three, 60, 4.4), rot: 280 }, { kind: 'bench', at: go(three, 200, 2), rot: 20 },
    // The afternoon: the road was going to have a roof once
    ...[[P(43.4, 4.05), 0], [P(46.4, 4.6), 0], [P(45.6, 5.12), 1], [P(48, 5.68), 0]].map(([at, v], i): PropDef => ({ kind: 'pillar', at: at as V3, v: v as number, rot: i * 25 })),
    { kind: 'arch', at: P(87.5, 5.34), rot: quay, s: 1.15 },
    // Five: the evening quay
    { kind: 'boatshed', at: go(quay, 292, 4.8), rot: 292, solid: 2 }, { kind: 'jetty', at: go(quay, 318, 9.6), rot: 318 }, { kind: 'net_rack', at: go(quay, 240, 5), rot: 330, solid: 1 },
    { kind: 'bench', at: go(quay, 30, 2.6), rot: 205 }, { kind: 'rowboat_old', at: go(quay, 218, 7), rot: 250, solid: 1.6 },
    // Seven, or a little after: across the water from her own back door
    { kind: 'windmill', at: go(last, 318, 4.6), rot: 200, solid: 1.8 }, { kind: 'bench', at: go(last, 80, 3), rot: 85 }, { kind: 'beehive', at: go(last, 105, 4.8), rot: 150, solid: 0.5 }, { kind: 'beehive', at: go(last, 118, 5.2), rot: 160, solid: 0.5 },
    { kind: 'sunflower', at: go(last, 240, 4.4), s: 1.2 }, { kind: 'sunflower', at: go(last, 254, 5.3) }, { kind: 'fence', at: go(last, 247, 6.8), rot: 247 },
    { kind: 'hut', at: ll(47, 116), rot: 210 },
  ],
  beats: [
    { on: 'start', after: 0.6, say: ["Day. I'm not usually up.", 'The stones were too hot to cross that summer. But I know one trick.'] },
    { on: 'event:wait', after: 1, look: { at: ll(37, 24), zoom: 0, secs: 6 } },
    { on: 'event:wait', after: 1.4, hint: 'Put the moon in front of the sun to make shade. The sun stands over the stone dial.', until: 'lamp' },
    { on: by(I(5.4), 1.6), after: 0.3, say: ["If I stand in exactly the right place, it's night for the width of a house.", "It's the only shade I've got. She can have it."] },
    { on: 'lamp:ten', after: 1.5, hint: 'Lead her with the shadow. She walks as long as she is in it.', until: 'seconds:9' },
    { on: 'lamp:noon', after: 0.8, say: 'The sun pulls too. When we stand in one line, the sea gets it from both of us.' },
    { on: 'lamp:three', after: 0.9, look: { at: ll(-26, 116), zoom: 0.02, secs: 4.5 } }, // the whole of the afternoon, and what is at the end of it
    { on: 'lamp:five', after: 0.9, look: { at: ll(-24, -112), zoom: 0.04, secs: 3.6 } },
    { on: 'idle:24', hint: 'Small moves. The shadow goes much further than the moon does.', until: 'seconds:8' },
    { on: by(P(97.5, 5.58), 3), after: 0.8, say: "The road round the edge of the day is never hot. It's hardly ever there, either. Only when the sun and I pull in one line." },
    { on: 'complete', after: 0.3, say: ['All the birds stopped at once.', 'She laughed at me. I saw her do it.'] },
  ],
  solution: [
    { wait: 6 }, { call: 'ten' }, { wait: 5 }, { moon: shade(P(60, 10)) }, { wait: 3 }, { moon: shade(P(51, 10)) }, { until: 'lit:ten', max: 30 },
    { call: 'noon' }, { wait: 2 }, ...escort([ten, P(33, 10), P(24, 10), P(15, 10), P(8, 9.4), P(4, 8)]), { until: 'lit:noon', max: 20 },
    { call: 'three' }, { wait: 1 }, ...escort([P(3, 4), P(12, 3), P(21, 3), P(30, 3), P(37, 3)]), { until: 'lit:three', max: 20 },
    { call: 'five' }, { wait: 2 }, ...escort([three, P(40, 3.4), P(44, 3.75), P(46, 4.1), P(48, 4.5), P(48, 4.9), P(48, 5.25), P(50, 5.5), P(54, 5.7), P(59, 5.7), P(64, 5.6), P(58, 5.6), P(63, 5.5)]), { until: 'lit:five', max: 30 },
    { call: 'last' }, { wait: 5 }, { moon: S }, { until: 'lit:last', max: 40 },
  ],
};
