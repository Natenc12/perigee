import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, smooth, tangent } from '../core/math.ts';
import { Terrain, polyline } from '../sim/terrain.ts';
import type { BotStep, LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';
import { lasting } from './l09.ts';

// Noon — teaches: the moon before the sun is a roof the width of a house, and the sea comes up to see what's going on.
// The day side of the world is a sundial. The sun stands over the middle of it; everything is given as (degrees from the sun, hour).
// Grass is cool, stone is not, and nearly every road here is stone: once round the clock, and in at the middle.
//   Ten      home, and a causeway in from it. One shadow, put in the right place, covers it: that is the trick.
//   The dial the way across goes round the foot of the clock, past eleven, twelve, one, two. The shadow has to walk with her.
//            On top stands the noon lamp, over her head as she goes by, and there is no way up from here.
//   Three    an olive grove across the dial, and grass. Then the afternoon road, long and bare, bending down to a meadow where the evening begins.
//   Five     the evening quay. The road on runs round the edge of the day: always cool, and drowned in the middle, except when sun and moon pull along one line.
//            She needs no shade there, and the moon must stand before the sun all the same.
//   Seven    and from there the last road leads straight in. With every step she takes the moon comes nearer to the sun.
//   Noon     the clock is split through the middle, right under the sun, and a night flower is all that spans it. It opens when the moon is overhead,
//            and overhead is where the sun is: whoever lights this lamp does it in an eclipse.
const S = ll(-22, 44), home = ll(25, -13), H = homestead(home);
/** Which way b lies, seen from a. */
const toward = (a: V3, b: V3) => { const n = tangent([0, 1, 0], a), t = tangent([b[0] - a[0], b[1] - a[1], b[2] - a[2]], a); return Math.atan2(dot(t, cross(n, a)), dot(t, n)) / DEG; };
const TEN = toward(S, home), hour = (h: number) => TEN + (h - 10) * 30;
/** d degrees from the point under the sun, along the hour h. */
const P = (d: number, h: number) => go(S, hour(h), d);
/** Where the moon stands to lay her shadow on p. */
const shade = (p: V3) => { const a = angle(p, S); return a < 0.01 ? S : go(S, toward(S, p), Math.asin(Math.min(0.999, Math.sin(Math.min(a, 90 * DEG)) / 1.75)) / DEG); };
/** Walk her: the shadow goes from place to place at her pace. */
const escort = (pts: V3[], settle = 0.7): BotStep[] => pts.map((p) => ({ moon: shade(p), settle }));
const rag = (p: V3, k = 0, f = 9) => noise3(p[0] * f + k, p[1] * f, p[2] * f - k);

const IN = toward(home, S);
/** On Ebba's island: d degrees from its middle toward the sun, w to the right of that line. */
const I = (d: number, w = 0) => go(H.at(IN, d), IN + 90, w);
/** Beside a place on the dial: x toward the sun, y to the right of that. */
const near = (c: V3, x: number, y: number) => go(c, toward(c, S) + Math.atan2(y, x) / DEG, Math.hypot(x, y));

const FACE = 0.4, FOOT = 1.27, TOP = 1.74, DRUM = 12.6, CUT = 3.1, CLEFT = -0.3, LOW = -0.53, WIDE = 2.3;
const ten = P(41, 10), three = P(37, 3), quay = P(95, 5.25), seven = P(97, 7);
const lampTen = near(ten, -0.4, 3.5), lampNoon = P(7, 1), lampThree = near(three, 2.2, -3.2);
// In by ten, round the foot of the clock, and out by three.
const round = [P(41, 10), P(31, 10), P(24, 10.05), P(18.8, 10.5), P(17.2, 11.2), P(17, 12), P(17, 13), P(17.2, 13.8), P(18.8, 14.5), P(24, 14.95), P(30, 3), three];
const inRoad = [I(12), I(17), I(23), ten];
const afternoon = [three, P(42, 3.45), P(46, 3.95), P(48.5, 4.55), P(48, 5.1), P(50, 5.55), P(57, 5.8)], evening = [P(56, 5.78), P(67, 5.75), P(81, 5.45), quay];
const rim = [quay, P(91, 5.48), P(87.3, 5.74), P(86, 6), P(86.3, 6.22), P(88.5, 6.45), P(91, 6.62), seven];
const spit = [seven, P(88, 7), P(76, 7.08)], last = [P(74.7, 7.07), P(64, 6.94), P(52, 7.06), P(40, 6.96), P(29, 7), P(22, 7), P(DRUM - 0.4, 7)];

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
    // The dial: a round stone table in the sea with the hours standing round it…
    t.custom(S, 38, (p, h, pt) => {
      const a = angle(p, S) / DEG + rag(p) * 0.25; if (a > 35) return h;
      let g = Math.max(h, lerp(-0.16, -2, smooth(33, 34.4, a))), s = a < 33 ? 0.5 : 0, w = 0;
      if (a < 30) { g = Math.max(g, lerp(lerp(FACE + 0.08, FACE - 0.1, a / 30), g, smooth(29, 29.8, a))); s = 0.85; }
      const q = (toward(S, p) - TEN) / 30 + 34, off = Math.abs(q - Math.round(q)) * 30 * Math.sin(a * DEG), big = Math.round(q) % 3 === 0;
      if (Math.abs(a - 27.4) < 0.5) w = 0.8;
      if (a > (big ? 20.6 : 21.4) && a < 26 && off < (big ? 1.9 : 1.3)) { g = Math.max(g, 1.06); s = 1; }
      pt[1] = Math.max(pt[1], s); pt[0] = Math.max(pt[0], w); return g;
    });
    // The roads: walls with a pavement on top. The sea comes a long way up them, and no further unless it is hurried.
    block(t, near(ten, 0, -1.2), 6.4, 1.2, 0.7); block(t, three, 6.6, 1.24);
    causeway(t, inRoad, [1.4, 1.26, 1.14, 1.2]); causeway(t, round, [1.2, 1.24, ...Array(8).fill(FOOT), 1.26, 1.24]);
    t.land(quay, 9, 1.0, { edge: 6, top: 0.4 }).land(seven, 10, 1.2, { edge: 6, top: 0.35 });
    t.bar(evening, 7, [0.94, 0.96, 0.96, 1.0], { edge: 5 }).bar(spit, 7, [1.16, 1.02, 0.96], { edge: 5 });
    causeway(t, afternoon, [1.24, 1.14, 1.08, 1.05, 1.05, 1.03, 0.98]); causeway(t, last, [0.98, 1.0, 1.05, 1.13, 1.22, 1.33, TOP - 0.04]);
    // …and the clock itself, a drum too high to climb: the only way up is from seven. It is split through the middle, right under the sun, and the noon lamp stands on the far half.
    t.custom(S, DRUM + 2, (p, h, pt) => {
      const a = angle(p, S) / DEG + rag(p) * 0.12; if (a > DRUM) return h; const x = Math.abs(a * Math.cos((toward(S, p) - hour(1)) * DEG)); if (x < CUT) { pt[1] = 0.8; return CLEFT; }
      pt[1] = 1; pt[0] = 0; return TOP + 0.05 * (1 - smooth(3, 11, a));
    });
    // The edge of the day.
    t.bar(rim, 5, [0.6, 0.4, 0.2, LOW, LOW, 0.2, 0.4, 0.6], { edge: 4 });
    trail(t, [...rim]); trail(t, [H.door, I(6), I(13)], 0.8, 0.6);
    // Elsewhere.
    t.land(ll(48, 118), 11, 1.2, { edge: 8 });
  },
  sun: { at: S, scorch: true, amp: 0.35, shade: [{ at: home, r: 15.4 }, { at: ten, r: 4.6 }, { at: three, r: 7.4 }, { at: P(73, 5.68), r: 13.9 }, { at: P(88, 7.05), r: 11.2 }, { at: P(88, 6), r: 9 }, { at: P(90, 5.45), r: 8 }] },
  blooms: [{ id: 'flower', from: P(CUT + 0.7, 7), to: P(CUT + 0.7, 1), angle: 6 }],
  moon: { at: P(30, 11.1), speed: 0.36 },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'elder' }],
  lamps: [
    { id: 'ten', name: "Ten o'clock lamp", at: lampTen }, { id: 'three', name: "Three o'clock lamp", at: lampThree }, { id: 'five', name: "Five o'clock lamp", at: quay }, { id: 'seven', name: "Seven o'clock lamp", at: seven },
    { id: 'noon', name: 'Noon lamp', at: lampNoon, last: true },
  ],
  camera: { at: ll(37, 21.1), zoom: 0, yaw: -31.8 }, closing: { moon: true, yaw: 180, zoom: 1.8, tilt: 56, first: { with: [{ at: S, h: 7.8, r: 2.5 }], moon: true, yaw: 180, tilt: 80, secs: 6.4 }, hold: 2.5 }, // from under the moon, wherever she stands by the lamp: first the black sun, and she beneath it; then down from there to her face, turned up, for the line about it
  // The shell looks from 36° below this. Turned so that sun and moon stand to the right of the world and all of her fits a narrow window, with her shadow on the sea beside the road
  props: [
    ...H.props.filter((p) => !['net_rack', 'crate', 'barrel'].includes(p.kind)),
    // Ten: one planted by the door the year Flora was born, and the ones it grew from, where the grass ends; then somewhere to sit half way over
    { kind: 'olive', at: H.at(262, 6.4), s: 1, solid: 0.8 },
    { kind: 'olive', at: I(13.4, 3.9), s: 1.15, solid: 0.8 }, { kind: 'olive', at: I(11, -4.2), solid: 0.8 },
    { kind: 'pavilion', at: near(ten, 0.6, -4), rot: toward(ten, S) - 90 }, { kind: 'cat', at: near(ten, 0.2, -3.4), rot: 120, up: 0.07, s: 1.3 }, { kind: 'barrel', at: near(ten, -3.4, -4.4), solid: 0.5 },
    // Noon: the stone, its hours, and what sits on them
    { kind: 'standing_stone', at: P(10.8, 0.75), rot: hour(6), s: 2.4, solid: 1.6 },
    { kind: 'moonflower', at: go(P(5.4, 7), hour(4), 2.6), s: 1.1 }, { kind: 'moonflower', at: go(P(6.6, 7), hour(10), 3), rot: 60 }, { kind: 'moonflower', at: go(P(4.9, 1), hour(10), 3), rot: 140, s: 0.9 },
    ...[0, 1, 2, 4, 5, 6, 8, 9, 11].map((h): PropDef => ({ kind: 'standing_stone', at: P(h % 3 ? 24.4 : 23.4, h), rot: S, s: h % 3 ? 0.8 : 1.25, solid: 0.8 })),
    ...[[21.6, 12], [22.4, 8.05], [22.6, 5], [21.4, 9]].map(([d, h], i): PropDef => ({ kind: 'gull', at: P(d, h), rot: 70 * i })),
    // Three: the flock has had the same idea
    ...[[-3.4, 3.4, 1], [-4.6, -2.2, 1.1], [1.2, 4.8, 0.9]].map(([x, y, s]): PropDef => ({ kind: 'olive', at: near(three, x, y), s, solid: 0.8 })),
    { kind: 'sheep', at: near(three, -2, 1.2), rot: 200 }, { kind: 'sheep', at: near(three, -3.2, 0.2), rot: 80, v: 1 }, { kind: 'sheep', at: near(three, -1.6, -4.4), rot: 280 }, { kind: 'bench', at: near(three, -0.6, 3.6), rot: 20 },
    // The afternoon: the road was going to have a roof once
    ...[[P(43.4, 4.05), 0], [P(46.4, 4.6), 0], [P(45.6, 5.12), 1], [P(48, 5.68), 0]].map(([at, v], i): PropDef => ({ kind: 'pillar', at: at as V3, v: v as number, rot: i * 25 })),
    { kind: 'arch', at: P(79, 5.48), rot: quay, s: 1.15 },
    { kind: 'olive', at: go(P(66, 5.75), hour(11.4), 4.2), s: 1.1, solid: 0.8 }, { kind: 'sheep', at: go(P(70, 5.72), hour(2.6), 2.6), rot: 160 }, { kind: 'olive', at: go(P(82, 7.04), hour(10.6), 4), s: 0.95, solid: 0.8 },
    // Five: the evening quay
    { kind: 'boatshed', at: go(quay, 292, 4.8), rot: 292, solid: 2 }, { kind: 'jetty', at: go(quay, 318, 9.6), rot: 318 }, { kind: 'net_rack', at: go(quay, 240, 5), rot: 330, solid: 1 },
    { kind: 'bench', at: go(quay, 30, 2.6), rot: 205 }, { kind: 'rowboat_old', at: go(quay, 218, 7), rot: 250, solid: 1.6 },
    // Seven: across the water from her own back door
    { kind: 'windmill', at: go(seven, 4, 5.2), rot: quay, solid: 1.8 }, { kind: 'bench', at: go(seven, 80, 3), rot: 85 }, { kind: 'beehive', at: go(seven, 105, 4.8), rot: 150, solid: 0.5 }, { kind: 'beehive', at: go(seven, 118, 5.2), rot: 160, solid: 0.5 },
    { kind: 'sunflower', at: go(seven, 240, 4.4), s: 1.2 }, { kind: 'sunflower', at: go(seven, 254, 5.3) }, { kind: 'fence', at: go(seven, 247, 6.8), rot: 247 },
    { kind: 'hut', at: ll(47, 116), rot: 210 },
  ],
  beats: [
    { on: 'start', after: 0.6, say: ["Day. I'm not usually up.", 'The stones were too hot to cross that summer. But I know one trick.'] },
    { on: 'event:wait', after: 0.6, unless: 'near:ten', look: { at: P(44, 10), zoom: 0, secs: 45 } }, // the sun, the road, her, and the moon, in a window of any shape; and the moon on this side of the sky, all the way to where she is to go
    { on: 'event:wait', after: 1.2, unless: 'near:ten', hint: 'Drag the moon until its shadow lies on the road.', until: 'near:ten|lamp' },
    { on: by(I(18), 1.8), after: 0.3, say: ["If I stand in exactly the right place, it's night for the width of a house.", "It's the only shade I've got. She can have it."] },
    { on: 'lamp:ten', after: 1.5, hint: 'Lead her with the shadow. She walks as long as she is in it.', until: 'seconds:9' },
    // (Only for whoever has had it run away from under them.)
    { on: 'event:scorch', after: 0.5, every: 20, once: 'small', unless: 'lamp:five', when: (w) => w.lamps[0].lit, hint: 'Small moves. The shadow goes much further than the moon does.', until: 'seconds:8' },
    // After each lamp one look at what comes next, with the sun in it and her: chosen so that the picture has to turn as little as may be, there and for the way after.
    ...([['ten', P(40, 11)], ['three', P(36, 5)], ['five', P(80, 5.4)], ['seven', P(60, 7)]] as [string, V3][]).map(([id, at]) => ({ on: 'lamp:' + id, look: { at, zoom: 0, secs: 45 } })),
    { on: by(P(93, 5.4), 3), after: 1, look: { at: P(60, 7), zoom: 0, secs: 45 }, say: ['The road round the edge of the day is never hot.', 'The sun pulls too. When we stand in one line, the sea gets it from both of us.'] }, // (said where it is of use: the ford lies in front of her, and is dry only then)
    { on: 'event:saving', after: 0.3, every: 40, say: 'Not that one yet. She keeps it for noon.' },
    // (She has walked all the way in behind it: whoever is still at a loss by now, and not on the way there.)
    { on: 'time:20', every: 40, unless: 'lamp:noon', when: lasting(12, (w) => angle(w.walkers[0].pos, P(4.6, 7)) < 2 * DEG && w.still > 4 && angle(w.moon.target, S) > 5.5 * DEG), hint: 'Drag the moon right in front of the sun.', until: 'lamp:noon' },
    { on: 'complete', after: 1.4, say: 'All the birds stopped at once.' },
    { on: 'complete', after: 8.6, say: 'She laughed at me. I saw her do it.' }, // (when the picture has come round to her face)
  ],
  solution: [
    { wait: 6 }, { call: 'ten' }, { wait: 6 }, { moon: shade(P(52, 10)) }, { until: 'lit:ten', max: 30 },
    { call: 'three' }, { wait: 2 }, ...escort([P(37, 10), P(29, 10), P(23, 10.1), P(18.5, 10.6), P(17, 11.5), P(17, 12.5), P(17, 13.5), P(18.5, 14.4), P(24, 14.95), P(31, 3), P(36, 3)]), { until: 'lit:three', max: 20 },
    { call: 'five' }, { wait: 2 }, ...escort([three, P(40, 3.4), P(44, 3.75), P(46, 4.1), P(48, 4.5), P(48, 4.9), P(48, 5.25), P(50, 5.5), P(54, 5.7)]), { until: 'lit:five', max: 30 },
    { call: 'seven' }, { wait: 5 }, { moon: S }, { until: 'lit:seven', max: 40 },
    { call: 'noon' }, { wait: 5 }, ...escort([P(68, 7), P(61, 7), P(54, 7), P(47, 7), P(40, 7), P(33, 7), P(26, 7), P(19, 7), P(12, 7)]), { moon: S }, { moon: S }, { until: 'lit:noon', max: 20 },
  ],
};
