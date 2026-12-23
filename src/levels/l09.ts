import { DEG, V3, angle, dot, go, lerp, ll, noise3, sat, scale, smooth } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

// The Frozen Sea — teaches: the sea freezes wherever the moon has gone from, at the height it was standing when it froze.
// Four lamps, four things a moon can do for somebody:
//     the Strait    leave                                 low ice is a road
//     the Slip      come back, then stand at the edge     last night's high tide froze over a low lamp
//     the Harbour   come close, then leave                stone holds the tide up until the frost has it
//     the Rock      go right round to the other side      the far bulge stands high in the dark, and freezes high
// What buries the Slip is what reaches the Rock.
const TIDE = 0.8;
/** Flat-map coordinates round a place, in degrees: x along a compass bearing, y to the right of it. */
const site = (c: V3, brg: number) => {
  const X = go(c, brg, 90), Y = go(c, brg + 90, 90);
  return {
    c, brg, at: (x: number, y = 0) => go(c, brg + Math.atan2(y, x) / DEG, Math.hypot(x, y)),
    xy: (p: V3): [number, number] => { const u = dot(p, X), v = dot(p, Y), k = angle(p, c) / DEG / (Math.hypot(u, v) || 1); return [u * k, v * k]; },
  };
};
const prof = (a: number, k: [number, number][]) => { for (let i = 0; i < k.length; i++) if (a < k[i][0]) return i ? lerp(k[i - 1][1], k[i][1], sat((a - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))) : k[0][1]; return k[k.length - 1][1]; };
/** n bearings from a to b. */
const ring = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const wob = (p: V3, s: number, f = 8) => noise3(p[0] * f + s, p[1] * f, p[2] * f - s);

const home = ll(22, -18), H = homestead(home), START = ll(3, -106);
const strait = ll(-14, -50), rock = ll(40.5, 24), slipIsle = ll(-18, 66), town = ll(-37, -4);

// The Harbour: x runs seaward from the middle of the basin, away from the town.
const B = site(go(town, 0, 9), 0), SILL = 0.42;
const lampB = B.at(9.2, 1);
// The Rock: x runs out along the broken steps.
const K = site(rock, 212), LIP = 0.64, EDGE = 9.6;
const lampD = K.at(1.4, 3), school = K.at(-3.2, -0.8);
// The Slip: x runs down it, southward.
const L = site(slipIsle, 204), SLIP = -0.16;
const lampC = L.at(13, 1.4);
const lampA = go(strait, 20, 2.2);
const vantage = ll(29, 5);
/** The edge of everybody's sky at once: the sea lies low from the strait to the slip. */
const AWAY = ll(74, -130);

export const L09: LevelDef = {
  id: 'frozen-sea', n: 9, title: 'The Frozen Sea', year: 'Ebba is forty', palette: 'ice', seed: 63, tide: TIDE,
  terrain(t) {
    H.terrain(t);
    t.custom(home, 15, (p, h) => h + 0.3 * (1 - smooth(6, 15, angle(p, home) / DEG)));
    t.land(strait, 10.5, 1.4, { edge: 6, top: 0.3 }).pad(lampA, 1.8, 1.32, { path: 0.7 });
    // The Slip: a low island, and a tongue of dressed stone running down off it for the boats.
    t.land(slipIsle, 10, 1.4, { edge: 6, top: 0.3 });
    t.road([L.at(3), L.at(7), L.at(11.5), L.at(16)], 4.4, [1.1, 0.7, SLIP, SLIP - 0.05], { edge: 1.4, stone: 1, paint: 0.2 }).pad(lampC, 1.2, SLIP, { edge: 1, stone: 1 });
    // The Harbour.
    t.land(town, 15, 1.5, { edge: 6, top: 0.36, wobble: 1.5 });
    t.custom(B.c, 17, (p, h, pt) => {
      const [x, y] = B.xy(p), r = Math.hypot(x, y), b = Math.abs(Math.atan2(y, x)) / DEG, w = wob(p, 4); let g = h;
      const isle = Math.min(Math.abs(r - 7.2) - 1.7, Math.hypot(x - 9.2, y) - 3.2) + w * 0.35; // the breakwater, thick where the light stands
      if (b < 62) { if (isle < 0) { g = 1.06; pt[1] = 0.8; } }
      else if (b < 90) { if (r > 5.5 && r < 8.9) { g = SILL; pt[1] = 0.9; } }
      else if (r < 8.9) { g = 1.02; pt[1] = 0.8; }
      if (r < 5.5) { g = -0.5; pt[1] = 0.5; }
      if (x > 4.8 && x < 9 && Math.abs(y) < 1.9) { g = prof(x, [[6.4, 0.64], [8.6, 1.06]]); pt[1] = 1; }
      if (x < -1.5 && x > -9.4 && Math.abs(y + 0.5) < 2) { g = prof(-x, [[2.4, -0.5], [9.4, 1.06]]); pt[1] = 1; }
      return g;
    });
    // The Rock: sheer all round. The steps down stop where high water used to be.
    t.custom(rock, 15, (p, h, pt) => {
      const [x, y] = K.xy(p), r = Math.hypot(x, y) + wob(p, 9) * 0.9; let g = h;
      if (r < 8.4) g = 1.44 + 0.46 * smooth(0.6, 4.2, -x - 0.25 * y);
      if (x > 0.9 && x < EDGE + 0.6 && Math.abs(y) < 2.1) { g = prof(x, [[0.9, 1.44], [8.4, LIP]]); pt[1] = 1; }
      return Math.max(h, g);
    }).pad(school, 2.6, 1.92, { edge: 1.4 });
    // ways trodden in the snow: hers go down to the ice, the children's go everywhere
    trail(t, [go(H.house, 158, 3), H.at(70, 5), H.at(62, 12), H.at(60, 20)], 0.7, 0.5); trail(t, [go(strait, 40, 9), go(lampA, 60, 1.2)], 0.6, 0.5);
    trail(t, [B.at(-9.6, -0.5), B.at(-14, 0.2), B.at(-16.4, 2.6)], 0.8, 0.55); trail(t, [B.at(-13, 0), B.at(-16.2, -3.4)], 0.7, 0.5);
    trail(t, [K.at(2.4), K.at(1.2, 2.2), K.at(-0.6, 0.4)], 0.8, 0.6); trail(t, [K.at(1.2, 2.2), K.at(-0.6, 4.8)], 0.5, 0.5); trail(t, [K.at(1.6, -0.6), K.at(0.6, -4.4)], 0.5, 0.45);
    t.land(ll(46, 142), 14, 1.3, { edge: 8 }).land(ll(-52, 118), 9, 1.0, { edge: 7 });
  },
  pools: [{ at: B.c, r: 5.6, level: -0.25 }],
  ice: { angle: 78, thaw: 66, time: 4.5 },
  moon: { at: START, speed: 1.3 }, hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'woman' }],
  // h: only the Slip stands low enough to go out, and only with the moon all but on top of it
  lamps: [{ id: 'strait', at: lampA, h: 0.9 }, { id: 'slip', at: lampC, h: 0.8 }, { id: 'harbour', at: lampB, h: 0.9 }, { id: 'rock', at: lampD, h: 1.2 }],
  camera: { at: vantage, zoom: 0 },
  props: [
    ...H.props,
    { kind: 'snow_pine', at: H.at(84, 11), s: 1.1, solid: 0.8 }, { kind: 'snow_pine', at: H.at(94, 12.4), s: 0.85, solid: 0.7, v: 1 }, { kind: 'snow_pine', at: H.at(90, 9), s: 0.7, solid: 0.7, v: 1 }, { kind: 'fence', at: H.at(18, 6.4), rot: 20 }, { kind: 'fence', at: H.at(74, 6.6), rot: 70 },
    // the strait light: a hut for whoever watches the ice
    { kind: 'hut', at: go(strait, 235, 4.6), rot: 60, solid: 1.8 }, { kind: 'pine_bent', at: go(strait, 335, 5.4), rot: 60, solid: 0.8 }, { kind: 'cairn', at: go(strait, 95, 5.2), solid: 0.6 },
    // the slip: posts to tie up to, all of them short that winter
    { kind: 'boatshed', at: L.at(2.2, -3.4), rot: L.at(20, -3.4), solid: 2.2 }, { kind: 'rowboat_old', at: L.at(3.4, 4.6), rot: L.brg + 80, solid: 1.3 }, { kind: 'rowboat_old', at: L.at(0.4, 5.4), rot: L.brg + 95, solid: 1.3, v: 1 },
    ...[8.6, 11.8, 15].flatMap((x, i): PropDef[] => [-1, 1].map((k) => ({ kind: 'mooring_post', at: L.at(x, k * 2.7), s: 2.1 - 0.12 * i, rot: i * 90 + k * 30 }))),
    // the harbour
    { kind: 'boatshed', at: B.at(-12.2, -6.4), rot: B.at(0, -4), solid: 2.2 }, { kind: 'storehouse', at: B.at(-12.4, 5.6), rot: B.c, solid: 2.2 }, { kind: 'house', at: B.at(-18.2, -4.4), rot: B.c, solid: 2.7, v: 1 }, { kind: 'house', at: B.at(-18, 3.4), rot: B.c, solid: 2.7, v: 2 },
    { kind: 'lantern_string', at: B.at(-10.8, -0.5), rot: 0, s: 1.1 }, { kind: 'barrel', at: B.at(-9.8, 4.2), solid: 0.5 }, { kind: 'crate', at: B.at(-9.2, 3.2), rot: 25, solid: 0.5 }, { kind: 'net_rack', at: B.at(-5.6, 9.6), rot: 60, solid: 1 },
    ...[62, 90].flatMap((b, i): PropDef[] => [-1, 1].map((k) => ({ kind: 'pillar', at: B.at(7.2 * Math.cos((b + (i ? 5 : -5)) * DEG), k * 7.2 * Math.sin((b + (i ? 5 : -5)) * DEG)), s: 0.8, v: i }))),
    { kind: 'stairs', at: B.at(6.4), rot: B.at(20) }, { kind: 'bench', at: B.at(9.8, -1.9), rot: 90 },
    // a parapet along the outside of the breakwater, so the only way on is off the harbour
    ...[27, 41, 55].flatMap((b): PropDef[] => [-1, 1].map((k) => ({ kind: 'stone_wall', at: B.at(8.1 * Math.cos(b * DEG), k * 8.1 * Math.sin(b * DEG)), rot: B.brg + k * b, s: 0.62, solid: 1.35 }))),
    ...[-68, -34, 0, 34, 68].map((b, i): PropDef => ({ kind: 'stone_wall', at: B.at(9.2 + 2.6 * Math.cos(b * DEG), 2.6 * Math.sin(b * DEG)), rot: B.brg + b, s: 0.45, solid: 0.95, v: i })),
    // the Rock, and the school on it: a bell, a fence at the edge, steps that stop
    { kind: 'longhouse', at: school, rot: K.at(20, 2), solid: 3.2, s: 0.86 }, { kind: 'bell', at: K.at(-1, 6), rot: K.brg - 20, solid: 0.9 },
    ...ring(10, 35, 325).map((b): PropDef => ({ kind: 'fence', at: K.at(7.4 * Math.cos(b * DEG), 7.4 * Math.sin(b * DEG)), rot: K.brg + b, s: 0.72, solid: 2.05 })),
    { kind: 'stairs', at: K.at(8.7), rot: rock, s: 1.42, up: 0.06 }, { kind: 'mooring_post', at: K.at(EDGE - 0.6, 2.5) }, { kind: 'mooring_post', at: K.at(EDGE - 0.6, -2.5) },
    { kind: 'snow_pine', at: K.at(-5.6, 3.6), s: 1.15, solid: 0.8 }, { kind: 'snow_pine', at: K.at(-4, 5.4), s: 0.85, solid: 0.7, v: 1 },
  ] as PropDef[],
  beats: [
    { on: 'start', after: 0.6, say: ["That winter, wherever I wasn't, the sea stopped.", "It froze where it stood, and it stood where I'd left it."] },
    { on: by(ll(7, -33), 6), after: 2.6, hint: 'Take the moon away and the sea freezes. Bring it close and it melts.', until: 'seconds:8' },
    { on: by(ll(-1, -39), 7), say: "I've never made anything that lasted till morning." },
    { on: 'event:iced', after: 0.6, hint: 'The flame is under the ice. Bring the moon close to melt it.', until: 'seconds:8' },
    { on: 'event:swim', after: 1.2, say: 'I came back to see how she was, and it melted.' },
    { on: by(rock, 30), after: 0.3, look: { at: K.at(7), zoom: 0.42, secs: 5 } },
    { on: by(rock, 30), after: 0.7, say: ['Flora was at the school on the Rock.', 'The steps only come down as far as high water.'] },
    { on: 'complete', after: 0.4, say: 'They walked home over a tide that was hours old.' },
  ],
  solution: [
    { wait: 6 }, { call: 'strait' }, { wait: 5 }, { moon: ll(0, -145) }, { until: 'lit:strait', max: 30 },
    { wait: 1 }, { moon: go(L.at(13), 330, 14), settle: 2.5 }, { moon: AWAY }, { call: 'slip' }, { until: 'lit:slip', max: 45 },
    { call: B.at(-13, 0), wait: 25 }, { moon: B.c, settle: 2.5 }, { moon: AWAY }, { call: 'harbour' }, { until: 'lit:harbour', max: 30 },
    { call: H.at(66, 12.5), wait: 25 }, { moon: rock, settle: 2.5 }, { moon: ll(48, -150), settle: 0 }, { moon: scale(rock, -1) }, { call: 'rock' }, { until: 'lit:rock', max: 45 },
  ],
};
