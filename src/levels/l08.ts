import { DEG, V3, angle, clamp, cross, dot, go, lerp, ll, noise3, sat, smooth, tangent } from '../core/math.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

// The Night Garden — teaches: the flower only makes a bridge with the moon over it, which is where the sea is highest.
// One long garden, wound round a hill like the thread of a shell, and cut through wherever the sea could get in:
//   home ~~ Gate Garden          a flower over deep water.                                            (come and stand here)
//   Gate Garden __ Kitchen       no flower; a paved path on the sea floor, under it all that same time. (now go away)
//   Kitchen ~~ Water Garden      a flower that hangs so low it drowns with the moon straight overhead. (near, not too near)
//   ~~ Willow Walk ~~ Nursery    three flowers running, and one of me. Go with her, from one to the next; or find the one place,
//   ~~ Tea Hill                  inside the bend, that is over all three. The last goes over a garden nobody can see just then. (stand in the middle)
//   __ the Sunk Garden           which is down there, dry, whenever the moon is somewhere else.        (go away, one more time)
// The last one is kept for last: every way round to the others leads over it, with the moon on top, and it would only go out again.
const heart = ll(-5, 22), home = ll(33, -12), H = homestead(home);
const N0 = tangent([0, 1, 0], heart), E0 = cross(N0, heart);

// The walk: s = degrees along it from the Gate Garden's west wall, y = degrees off its centre line, positive outward and uphill.
const LAST = 140, rho = (s: number) => 42 - 9 * sat(s / LAST);
const BRG: number[] = [-20 / Math.sin(42 * DEG)]; for (let s = -20; s < 180; s++) BRG.push(BRG[BRG.length - 1] + 1 / Math.sin(rho(s + 0.5) * DEG));
const brg = (s: number) => { const i = clamp(Math.floor(s + 20), 0, BRG.length - 2); return lerp(BRG[i], BRG[i + 1], s + 20 - i); };
export const W = (s: number, y = 0) => go(heart, brg(s), rho(s) + y);
export const sy = (p: V3): [number, number] => {
  let b = Math.atan2(dot(p, E0), dot(p, N0)) / DEG; if (b < -90) b += 360;
  let lo = 0, hi = BRG.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (BRG[m] <= b) lo = m; else hi = m; }
  const s = lo - 20 + (b - BRG[lo]) / (BRG[hi] - BRG[lo]); return [s, angle(p, heart) / DEG - rho(s)];
};
const rag = (p: V3, k = 0, f = 9) => noise3(p[0] * f + k, p[1] * f, p[2] * f - k);

const TOP = 1.26, HIGH = 1.54, LOW = 0.44, SEA = -0.1, HALF = 6;   // dry on any night; awash with the moon overhead; bare without it
/** Signed distance to a rounded box, given how far outside it a point is on each axis. */
const box = (x: number, z: number, c: number) => Math.hypot(Math.max(0, x + c), Math.max(0, z + c)) + Math.min(0, Math.max(x + c, z + c)) - c;
/** Outside a wall: straight down, then rubble well under the lowest water. No ledge anywhere to scramble onto, or be left on. */
const foot = (h: number, d: number) => (h < -0.65 ? lerp(-0.65, h, smooth(0, 1.6, d)) : h);
/** A length of terrace, `h` high along the inside. Past y0 the ground takes a step (`beds`: y0, height, how far short of the ends it stops):
 *  up, where the walk is seen from below; down toward the sea on the south side, so nothing ever stands between her and whoever is looking. */
const UP: [number, number, number][] = [[1.2, 1.74, 3], [3.9, 2.22, 4.6]], DOWN: [number, number, number][] = [[1.4, 1.24, -9], [3.9, 0.94, -9]];
const terrace = (t: Terrain, [a, b]: number[], h = TOP, beds = UP) => {
  t.custom(W((a + b) / 2), (b - a) / 2 + HALF + 4, (p, h0, pt) => {
    const [s, y] = sy(p), w = rag(p) * 0.6, e = Math.max(a - s, s - b), d = box(e, Math.abs(y) - HALF, 3.4) + w; if (d > 1.6) return h0; if (d > 0) return foot(h0, d);
    let g = h, lip = d > -0.5;
    for (const [y0, top, inset] of beds) {
      const q = Math.max(box(e + inset, y0 - y, 1.6), inset < 0 ? -9 : d + 0.8) + w * 0.5; if (q > 0.3) { lip = lip || q < 0.5; continue; }
      g = inset < 0 ? (q > 0 ? g : top) : lerp(top, g, sat((q + 0.7) / 1)); lip = lip || q > -0.7;   // the walls lean back a little pt[2] = q < -0.6 && d < -0.8 ? 0.95 : 0;
    }
    pt[1] = lip ? 0.8 : 0; return g;
  });
};
/** Shallows under a bridge: a gorge, not an ocean. Never quite dry. */
const shoal = (t: Terrain, a: V3, b: V3) => t.bar([a, b], 9, -0.8, { edge: 5 });

// Where the walk is cut.
const GATE = [0, 14], KITCHEN = [34, 47], WATER = [56, 75], WILLOWS = [84, 111], NURSERY = [120, 140];
export const S5 = 133, b5 = brg(S5), hill = (b: number, d: number) => go(heart, b5 + b, d);
const FLANK = hill(90, 90), lee = (p: V3) => Math.asin(dot(p, FLANK)) / DEG;   // degrees to the stairs' side of the long bridge
const court = hill(30, 21.5), STEPS = go(court, 18, 90), bench = go(court, 74, 5.5), pond = go(court, 238, 1), /** where I lie in it, at the end: between the lamp and the edge, right before Flora */ MIRROR = go(pond, 180, 1.4), tip = W(-9);
const toward = (a: V3, b: V3) => { const n = tangent([0, 1, 0], a), t = tangent([b[0] - a[0], b[1] - a[1], b[2] - a[2]], a); return Math.atan2(dot(t, cross(n, a)), dot(t, n)) / DEG; };
export const HB = toward(home, tip), HD = angle(home, tip) / DEG;

const P = (kind: string, at: V3, rot: number | V3 = 0, o: Partial<PropDef> = {}): PropDef => ({ kind, at, rot, ...o });
const along = (s: number) => toward(W(s), W(s + 1));

export const L08: LevelDef = {
  id: 'night-garden', n: 8, title: 'The Night Garden', year: 'Ebba is thirty-four', palette: 'garden', seed: 56, floor: { h: -1.6, amp: 0.35 },
  terrain(t) {
    H.terrain(t);
    // Home's end of it: the east shore has gone into the sea, and left a lawn with a sheer edge.
    t.custom(H.at(HB, 23), 16, (p, h) => Math.min(h, lerp(-0.95, h, smooth(8, 13, angle(p, H.at(HB, 23)) / DEG))));
    t.custom(H.at(HB, HD - 5), 13, (p, h, pt) => {
      const x = angle(p, home) / DEG - HD, y = Math.asin(dot(p, H.at(HB + 90, 90))) / DEG, d = box(x, Math.abs(y) - 4.4, 3) + rag(p) * 0.5; if (d > 1.6 || x < -12) return h; if (d > 0) return foot(h, d);
      if (d > -0.5 && h < 0.9) pt[1] = Math.max(pt[1], 0.8); return lerp(h, TOP, smooth(-12, -7, x));
    });
    for (const s of [51.5, 79.5, 115.5]) shoal(t, W(s - 7), W(s + 7)); shoal(t, W(-12), W(4));
    // the Wash, between the first two gardens
    t.bar([W(12), W(24), W(36)], 7, SEA - 0.16, { edge: 4 });
    terrace(t, GATE); terrace(t, KITCHEN);
    t.road([W(12.4, -2), W(20.4, -1), W(27.6, -1), W(35.6, -2)], 4, [TOP, SEA, SEA, TOP], { edge: 0.6, stone: 1, paint: 0.2, curve: false });
    // the Water Garden: its first step is a paddy
    terrace(t, WATER, TOP, [[1.4, 1.74, 9]]);
    t.custom(W(58), 9, (p, h, pt) => { const [s, y] = sy(p); if (s > 62.4 || Math.abs(y) > 7 || h < LOW) return h; if (s < 61 && s > 57 && Math.abs(y) < 4.8 && Math.abs(y + 1.4) > 1.8) pt[2] = 0.9; else if (s > 61.4) pt[1] = 0.8; return s < 62 ? LOW : h; });
    t.road([W(58, -1.4), W(60.4, -1.4), W(65.4, -1.4), W(67, -1.4)], 3.6, [LOW, LOW, TOP, TOP], { edge: 0.5, stone: 1, paint: 0.2, curve: false });
    terrace(t, WILLOWS, HIGH, DOWN); terrace(t, NURSERY, HIGH, DOWN);
    // the Tea Hill, and the garden at the foot of it, which the sea has the use of half the time
    t.custom(court, 12, (p, h, pt) => {
      const x = lee(p), a = angle(p, court) / DEG, d = Math.max(box(a - 8, 4.4 - x, 1.5), -9) + rag(p, 8) * 0.3; if (d > 1.6 || h > 0.6) return h; if (d > 0) return foot(h, d);
      const drain = angle(p, hill(17, 17.8)) < 2 * DEG, wall = d > -1.3 && !drain, seat = angle(p, bench) < 3.4 * DEG, b = angle(p, pond) / DEG; pt[1] = Math.max(pt[1], wall || seat || Math.abs(b - 2.6) < 0.6 ? 0.9 : 0);
      return Math.max(h, wall ? (dot(p, STEPS) > 0.77 * Math.sin(a * DEG) ? 0.9 : 0.46) /* too high to get up on, and higher beside the steps: she waits for the floor */ : seat ? SEA + 0.15 : b < 2.1 ? SEA - 0.08 : SEA - (drain ? 0.05 : 0.01 + 0.015 * smooth(12, 4, x)));   // …with a round pond in it, which keeps its water when the sea has gone
    });
    t.custom(heart, 17, (p, h, pt) => {
      const a = angle(p, heart) / DEG + rag(p, 3, 7) * 0.6; if (a > 13.8) return foot(h, a - 13.8); let g = h;
      for (const [r, top, soil] of [[13.8, TOP, 0], [10, 1.75, 0.95], [7.4, 2.24, 0.95], [4.9, 2.73, 0]] as const) if (a < r + 0.5) { g = r > 13 ? top : lerp(top, g, sat(a - r + 0.5)); pt[2] = a < r - 0.8 ? soil : 0; pt[1] = a > r - 0.6 ? 0.8 : 0; }
      return g;
    });
    t.road([hill(14, 12.4), hill(14, 11.6), hill(14, 3.8), hill(14, 3)], 2.4, [TOP, TOP, 2.73, 2.73], { edge: 0.5, stone: 1, paint: 0.1, curve: false });
    t.road([hill(72, 12), hill(68, 13.6), hill(43, 20), hill(36, 21.5)], 3, [TOP, TOP, SEA, SEA], { edge: 0.6, stone: 1, paint: 0.2, curve: false });
    trail(t, [go(H.house, 158, 3), H.at(HB, 8), H.at(HB, HD - 1)]); trail(t, [W(1), W(6, -2), W(13, -2)]); trail(t, [W(35.5, -2), W(42, -2), W(46, -0.4)]); trail(t, [W(67, -1.4), W(74)]);
    trail(t, [W(85), W(91, -0.6), W(104, -0.6), W(110)]); trail(t, [W(121), W(126, -1.2), W(S5, -1.8), W(S5, -4.8)]); trail(t, [hill(0, 12.6), hill(14, 12), hill(71, 12.2)]);
    // Elsewhere.
    t.land(ll(20, -130), 10, 1.0, { edge: 8 });
  },
  moon: { at: ll(24, -56), speed: 1.2 },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'woman' }],
  blooms: [
    { id: 'first', from: H.at(HB, HD - 0.8), to: W(0.9), angle: 30 },
    { id: 'low', from: W(46.2), to: W(57.2), angle: 46 },
    { id: 'walk', from: W(74.2), to: W(84.8), angle: 32 },
    { id: 'nursery', from: W(110.2), to: W(120.8), angle: 36 },
    { id: 'long', from: W(S5, -5), to: hill(0, 12.8), angle: 42, w: 2.8 },
  ],
  lamps: [
    { id: 'gate', name: 'Arch lamp', at: W(8.5, -4) }, { id: 'kitchen', name: 'Beehive lamp', at: W(41, -4) }, { id: 'water', name: 'Willow lamp', at: W(69.5, -4), kind: 'stone' }, { id: 'tea', name: 'Hilltop lamp', at: hill(50, 3.7) }, { id: 'under', name: 'Low garden lamp', at: pond, kind: 'stone', last: true },
  ],
  pools: [{ at: pond, r: 2.1, level: SEA }],
  camera: { at: ll(36, 11), zoom: 0 },   // the shell looks from 36° south of this
  // Afterwards she sits down in the garden that isn't there most of the time, on the bench by the pond, and Flora at the edge of it has found me in the water; seen from the west, with the rest of the garden up behind them.
  after: [{ to: bench, sit: true }, { join: { id: 'flora', at: hill(76, 12.4), age: 'child', speed: 1.1 }, to: go(pond, 163, 2.7), face: MIRROR }], closing: { yaw: -80, zoom: 2.1, tilt: 50, with: [{ at: MIRROR, h: 0, r: 0.16 }], mirror: MIRROR },
  props: [
    ...H.props.filter((p) => !['rowboat_old', 'net_rack', 'crate'].includes(p.kind)),
    // home, seventeen years on: she has started planting
    P('garden_bed', H.at(262, 9.4), 82, { solid: 1.2 }), P('moonflower', H.at(274, 5.6)), P('moonflower', H.at(281, 5.9), 40, { s: 0.8 }), P('rowboat_old', H.at(204, 12), 224, { solid: 1.6 }), P('beehive', H.at(318, 9.4), 150, { solid: 0.8 }),
    P('lantern_string', H.at(HB, 12.6), HB), P('gatepost', go(H.at(HB, HD - 1.4), HB + 90, 2.3), HB, { solid: 0.4 }), P('gatepost', go(H.at(HB, HD - 1.4), HB - 90, 2.3), HB, { solid: 0.4 }),
    // (moonflowers by the ends of the first two bridges: they start to open well before the bridge does, so one can see one is getting warmer)
    P('moonflower', go(H.at(HB, HD - 3.2), HB + 90, 3.1), 0, { s: 1.1 }), P('moonflower', go(H.at(HB, HD - 4.4), HB - 90, 3.2), 60),
    // the Gate Garden
    P('moonflower', W(1.6, 3.4), 30, { s: 1.1 }), P('arch', W(3.6, -0.7), along(3.6), { s: 1.15 }), P('garden_bed', W(7.4, 2.8), heart), P('willow', W(11.6, -3.6), 0, { s: 0.8, solid: 0.8 }), 
    // the Kitchen Garden: beans, bees, and somebody to mind them
    P('garden_bed', W(39, 2.7), heart), P('garden_bed', W(42.6, 2.7), heart), P('beehive', W(37.3, 0.2), heart, { solid: 0.8 }), P('beehive', W(44.6, 0.4), heart, { solid: 0.8 }), P('moonflower', W(45.6, -3.6), 80, { s: 1.1 }),
    // the Water Garden
    ...[[58.2, 2.6], [59.4, 3.6], [60.2, 1.9], [58.8, -4.4]].map(([s, y], i) => P('reeds', W(s, y), i * 70, { s: 0.9 })), P('willow', W(71.8, 3.2), 0, { v: 1 }), P('bench', W(68.2, 0.6), heart, { solid: 0.7 }), P('gatepost', W(66.6, -3.5), along(66)), P('gatepost', W(66.6, 0.7), along(66)),
    // the Willow Walk
    ...[89, 97.4, 105.6].map((s, i) => P('willow', W(s, -4.5), i * 130, { s: [1, 0.86, 1.05][i], v: i, solid: 0.8 })), P('bench', W(93.2, -3.4), W(93.2, 9), { solid: 0.7 }), P('cat', W(93.5, -3.4), W(95, 9), { up: 0.17, s: 1.4 }), P('lantern_string', W(101.5, -3.8), heart), P('moonflower', W(86, -3), 0, { s: 1.1 }), P('moonflower', W(109, -2.8), 50, { s: 1.1 }), P('garden_bed', W(92, 2.7), W(92, 20)), P('garden_bed', W(101, 2.7), W(101, 20)),
    // the Nursery
    P('hut', W(125.6, -3.7), W(125.6, 9), { solid: 1.8 }), P('garden_bed', W(125.4, 2.7), W(125.4, 20)), P('garden_bed', W(130.6, 2.7), W(130.6, 20)), P('moonflower', W(S5 - 2.4, -4.2), 0, { s: 1.2 }), P('moonflower', W(S5 + 2.4, -4), 70, { s: 1.1 }), P('moonflower', W(137.6, -2.6), 20), P('scarecrow', W(128, 4.9), W(128, 20)),
    // the Tea Hill
    P('pavilion', hill(190, 1.1), b5, { s: 0.9, solid: 2.6 }), P('willow', go(heart, 18, 6.1), 0, { s: 1.15, solid: 0.8 }), P('maple', go(heart, 112, 8.7), 0, { s: 0.85, v: 1 }), P('lantern_string', hill(-34, 12), heart), P('lantern_string', hill(118, 12), heart), P('bench', hill(94, 12.4), hill(94, 40), { solid: 0.7 }),
    // the Sunk Garden: what does well there is kelp
    P('pillar', go(court, 38, 7.4), 0, { s: 0.75, solid: 0.6 }), P('pillar', go(court, -2, 7.5), 0, { s: 0.75, v: 1, solid: 0.6 }), ...[[208, 5.6], [226, 5.2], [312, 5.4]].map(([b, d], i) => P('kelp', go(court, b, d), i * 50, { v: i })), P('coral', go(court, 196, 4.9)), P('shell', go(court, 118, 3.4)), P('crab', go(court, 296, 3.7), 200), P('bench', bench, court, { solid: 0.6 }),
    P('pine_bent', ll(21, -130), 40), P('cairn', ll(18, -126)),
  ],
  beats: [
    { on: 'start', after: 0.6, say: ["There's a flower on the terraces that only opens when I'm overhead.", "I'm told it isn't about me."] },
    { on: 'called', after: 0.7, say: "The small one asleep by the stove is Flora. She's been told to stay there.", look: { at: go(H.hearth, 205, 2.7), zoom: 1.05, tilt: 44, secs: 7 } },   // as she shuts the door on her, with the window lit; and near enough for a yellow spot in the grass to be a child under her coat
    { on: 'idle:20|time:45', unless: 'called', hint: 'Tap a lamp and she will go to it.', until: 'called' },
    { on: 'event:wait', after: 9, hint: 'Bring the moon high over the closed flower.', until: 'event:bloom' },
    { on: by(W(55), 2.4), after: 0.3, say: "Too far and it's shut. Too close and it drowns. I know the problem." },
    { on: by(W(49), 2.2), after: 7, unless: 'lamp:water', hint: 'A flower stays open while she stands on it. You can take the sea away now.', until: 'lamp:water|moved' },
    { on: by(W(73.6), 2.4), after: 0.5, unless: 'lamp:tea', say: 'Three more flowers, and one of me.' },
    // Stopped at the second of them, or the third, she has got away from the picture the moon was last put into, and a flower that is seen edgeways is hard to be over: so look at it, from above, with her and the moon.
    ...([[W(110), 'nursery'], [W(S5, -4.2), 'long']] as [V3, string][]).map(([p, at]) => ({ on: by(p, 2.2), after: 0.9, unless: 'lamp:tea', look: { at, zoom: 0.15, secs: 30 } })),
    { on: 'event:saving', after: 0.3, every: 45, say: 'Not that one yet. It would be out again as soon as I came near.' },
    { on: 'lamps:4', after: 1.4, say: "There's a garden under the garden. That one's for when I'm away." },
    { on: 'lamps:4', after: 2, look: { at: 'under', zoom: 0.2, secs: 4 } }, // (from no nearer: it is for when I am away, and there has to be room to go there)
    { on: 'complete', after: 0.8, till: (w) => w.walkers.every((x) => !x.goal), say: ['Flora tried to pick me up out of a puddle.', "She got very wet. She wasn't put off."] }, // (when she has got to it)
  ],
  solution: [
    { wait: 6 }, { call: 'gate' }, { wait: 6 }, { moon: W(-4) }, { until: 'lit:gate', max: 20 },
    { call: 'kitchen' }, { wait: 5 }, { moon: ll(-20, -40) }, { until: 'lit:kitchen', max: 25 },
    { call: 'water' }, { wait: 5 }, { moon: go(W(51.7), 0, 36) }, { until: 'lit:water', max: 25 },
    { call: 'tea' }, { wait: 6 }, { moon: W(96.6, -12) }, { until: 'lit:tea', max: 30 },
    { call: 'under' }, { wait: 7 }, { moon: ll(28, -74) }, { until: 'lit:under', max: 30 },
  ],
};
