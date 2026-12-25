import { DEG, V3, add, angle, cross, dot, go, lerp, ll, norm, rng, scale, slerp, smooth, sub, tangent, toLL } from '../core/math.ts';
import { Terrain, polyline } from '../sim/terrain.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';

// Perigee — the moon is as close as it will ever be. Four lamps, an old woman, a long way round; and then the only words anyone says.
// Under the sea lies everything from the twelve chapters before, joined up by roads nobody has walked in sixty years.
//
// Her round is a ring with one gap in it: home, Signe's, the orchard, the chapel, the hill; and the hill stands next to home, behind the only water that never goes.
// Each sand between two of them is bare while I am at the edge of its sky. They can be opened one at a time, and most people will. But there is a place to either side
// of the whole ring, a hand's breadth wide, from which all four lie bare at once: whoever finds it can stand still and watch her walk. The last sand lies lowest.
const hill = ll(31, 1), yard = ll(3, 9), signe = ll(-17, -20), orchard = ll(8, -48), shoulder = ll(38, -42);
const SEED = 91;
const NORTH = go(hill, 0, 90), EAST = go(hill, 90, 90);
const light = go(hill, 20, 1.5), door = go(yard, 200, 2.2), a = go(signe, 250, 3.2), b = go(orchard, 280, 3), c = go(shoulder, 45, 3);

// ---- the drowned country ------------------------------------------------------------------------------------------------
const flora = go(hill, 78, 47);
const N: Record<string, V3> = {
  flora, wreck: go(yard, 112, 36), locks: go(flora, 150, 40), garden: go(flora, 60, 38), whale: go(signe, 200, 38), stones: go(orchard, 262, 38), chapel: go(shoulder, 338, 36), farm: go(hill, 20, 40),
  south: ll(-62, 40), quay: ll(-48, 118), tower: ll(-8, 158), birch: ll(38, 150), far: ll(-30, -140), reef: ll(12, -128), pole: ll(72, 170),
};
const E: [V3, V3][] = [
  [hill, N.flora], [yard, N.wreck], [N.wreck, N.locks], [N.flora, N.locks], [N.flora, N.garden], [hill, N.farm], [N.farm, N.garden], [N.farm, N.chapel], [orchard, N.stones], [signe, N.whale], [N.whale, N.south], [N.wreck, N.south],
  [N.south, N.quay], [N.locks, N.quay], [N.quay, N.tower], [N.garden, N.tower], [N.garden, N.birch], [N.birch, N.tower], [N.birch, N.pole], [N.chapel, N.pole], [N.stones, N.reef], [N.reef, N.far], [N.far, N.south], [N.pole, N.reef], [N.tower, N.far],
];
const mid = (p: V3, q: V3, side: number) => go(slerp(p, q, 0.5), 0, side);
const P: PropDef[] = [], put = (kind: string, at: V3, brg: number, dist: number, rot: number | V3 = 0, o: Partial<PropDef> = {}) => P.push({ kind, at: go(at, brg, dist), rot, ...o });

// The hill: her old island, all that is left of it.
put('bench', hill, 171, 7, 180, { solid: 0.5 }); put('pine_bent', hill, 52, 6.4, 100, { solid: 0.7 }); put('fence', hill, 208, 8.7, 208); put('fence', hill, 243, 9.2, 243); for (const b of [203, 237]) put('fence', hill, b, 3.1, b, { s: 0.55, solid: 1.1 }); put('sheep', hill, 152, 3.4, 250); put('sheep', hill, 130, 3.7, 60);
put('house', yard, 20, 2.4, door, { solid: 3 }); put('bench', yard, 266, 3.4, 200, { solid: 0.5 }); put('laundry', yard, 88, 4.5, 30); put('barrel', yard, 338, 4.4, 0, { solid: 0.5 }); put('cat', yard, 236, 3.4, 220); put('garden_bed', yard, 126, 3.9, 126); put('gatepost', yard, 216, 6.1, 230); put('gatepost', yard, 245, 6.1, 230); put('pine_bent', yard, 56, 5.8, 70, { s: 0.8, solid: 0.7 });
put('gravestone', signe, 236, 4.6, 60, { solid: 0.5 }); put('flowers', signe, 226, 4.2); put('willow', signe, 36, 4.8, 0, { solid: 0.9 }); put('stone_wall', signe, 176, 4, 0, { solid: 0.5 }); put('rock', signe, 110, 5.4, 0, { solid: 0.6 }); put('gull', signe, 140, 4.4);
put('olive', orchard, 20, 4.4, 0, { solid: 0.8 }); put('olive', orchard, 62, 5.6, 0, { solid: 0.8 }); put('beehive', orchard, 336, 4.4, 160, { solid: 0.5 }); put('beehive', orchard, 350, 5, 160, { solid: 0.5 }); put('scarecrow', orchard, 200, 4.6, 40); put('fence', orchard, 236, 5.2, 236); put('table', orchard, 150, 4, 20, { solid: 0.6 });
put('chapel', shoulder, 305, 4.8, shoulder, { solid: 2.2 }); put('birch', shoulder, 232, 5, 0, { solid: 0.7 }); put('birch', shoulder, 250, 6, 0, { solid: 0.7 }); put('cairn', shoulder, 130, 5.4, 0, { solid: 0.6 });
// Under water, for now.
put('house', N.flora, 30, 3, N.flora, { solid: 3 }); put('lantern_string', N.flora, 100, 3.6, 20); put('sunflower', N.flora, 140, 4.4); put('sunflower', N.flora, 152, 4.6); put('boatshed', N.flora, 200, 5.4, 200, { solid: 1.6 });
put('wreck', N.wreck, 0, 1, 50, { solid: 2.2 }); put('sea_stack', N.wreck, 40, 6, 0, { solid: 1 }); put('sea_stack', N.wreck, 300, 7, 0, { solid: 1 }); put('anchor', N.wreck, 170, 4, 20); put('kelp', N.wreck, 90, 4);
put('arch', N.locks, 0, 4, 0, { solid: 1 }); put('pillar', N.locks, 60, 4, 0, { solid: 0.6 }); put('pillar', N.locks, 100, 4, 0, { solid: 0.6 }); put('stone_wall', N.locks, 200, 5, 20, { solid: 0.5 }); put('stone_wall', N.locks, 222, 5.4, 42, { solid: 0.5 }); put('storehouse', N.locks, 300, 5, 120, { solid: 2 });
put('pavilion', N.garden, 0, 3, 0, { solid: 0.4 }); for (let k = 0; k < 7; k++) put('moonflower', N.garden, k * 51, 4.4 + (k % 2) * 1.2); put('garden_bed', N.garden, 200, 6, 20);
put('whale_bones', N.whale, 0, 1, 70, { solid: 1.4 }); put('rock_flat', N.whale, 120, 5); put('coral', N.whale, 200, 4); put('coral', N.whale, 260, 5); put('crab', N.whale, 300, 3);
for (let k = 0; k < 6; k++) put('standing_stone', N.stones, k * 60, 4.4, k * 60, { solid: 0.5 }); put('shell', N.stones, 0, 1);
put('chapel', N.chapel, 200, 3, 20, { solid: 2.2 }); put('bell', N.chapel, 80, 4.4, 80, { solid: 0.6 }); put('gravestone', N.chapel, 300, 4); put('gravestone', N.chapel, 316, 4.4); put('snow_pine', N.chapel, 350, 6, 0, { solid: 0.8 }); put('snow_pine', N.chapel, 20, 6.6, 0, { solid: 0.8 });
put('windmill', N.farm, 10, 3, 200, { solid: 1.6 }); put('hut', N.farm, 250, 4.4, 70, { solid: 1.6 }); put('well', N.farm, 130, 3.4, 0, { solid: 0.8 }); put('fence', N.farm, 80, 6, 0); put('fence', N.farm, 92, 6.2, 12);
put('longhouse', N.south, 40, 4, 100, { solid: 2.4 }); put('net_rack', N.south, 200, 4, 20, { solid: 0.6 }); put('hut', N.south, 300, 5, 30, { solid: 1.6 }); put('jetty', N.quay, 180, 4, 180); put('house', N.quay, 20, 4, 200, { solid: 3 }); put('house', N.quay, 80, 5, 260, { solid: 3 }); put('crate', N.quay, 200, 3); put('barrel', N.quay, 222, 3.2);
put('rock_tall', N.tower, 0, 3, 0, { solid: 1 }); put('arch', N.tower, 120, 4, 30, { solid: 1 }); put('pillar', N.tower, 200, 4, 0, { solid: 0.6 }); put('house', N.birch, 20, 4, 200, { solid: 3 }); for (let k = 0; k < 4; k++) put('birch', N.birch, 120 + k * 30, 5, 0, { solid: 0.7 }); put('rowboat_old', N.far, 40, 3, 20); put('house', N.far, 160, 4, 340, { solid: 3 }); put('coral', N.reef, 20, 3); put('sea_stack', N.reef, 200, 5, 0, { solid: 1 }); put('standing_stone', N.pole, 0, 3); put('cairn', N.pole, 180, 3);

/** How the land is made. (A function of its own: the lamps below have to know the lie of it.) */
const land = (t: Terrain) => {
  for (const p of Object.values(N)) t.land(p, 9.5, 0.62, { base: -1.5, edge: 9, top: 0.5, k: 0.2 }).custom(p, 24, (q, h) => { const d = angle(q, p) * 57.3; return d < 16 ? h - 0.9 * (d < 11 ? 1 : (16 - d) / 5) : h; });
  for (const [i, [p, q]] of E.entries()) t.road([p, mid(p, q, (i % 3 - 1) * 5), q], 2.6, -0.6, { edge: 4.5, paint: 0.85, only: 'raise' });
  t.land(hill, 11.5, 2.05, { edge: 6, top: 0.28, wobble: 1.4 }).land(yard, 9.5, 0.95, { edge: 6, top: 0.3, wobble: 1 }).land(signe, 9.5, 1.0, { edge: 6, top: 0.3 }).land(orchard, 10, 1.0, { edge: 6, top: 0.25 }).land(shoulder, 10, 1.0, { edge: 6, top: 0.25 });
  t.trench([go(slerp(yard, hill, 0.46), 270, 16), slerp(yard, hill, 0.46), go(slerp(yard, hill, 0.46), 90, 16)], 3.4, -1.5, { edge: 2.4 });
  // The hill has one way up for her, and it goes round the front where she can be seen: cliffs at the back, and an inlet, so that nobody walks round behind to look for another.
  t.custom(hill, 9, (p, h) => { const d = angle(p, hill) / DEG, brg = Math.atan2(dot(p, EAST), dot(p, NORTH)) / DEG; return brg < -66 || brg > 48 ? h : d < 5.8 ? Math.max(h, 2.03) : lerp(Math.max(h, 2.03), Math.min(h, 0.7), smooth(5.8, 6.7, d)); }).trench([go(hill, 345, 7.6), go(hill, 345, 16)], 2.4, -1.4, { edge: 1.2 });
  const bar = (p: V3, q: V3, h: number, bow = 0) => t.bar([slerp(p, q, 0.24), go(slerp(p, q, 0.5), 0, bow), slerp(p, q, 0.76)], 4.4, h);
  bar(yard, signe, -0.12); bar(signe, orchard, -0.14); bar(orchard, shoulder, -0.04); bar(shoulder, hill, -0.28, 3);
  t.pad(go(hill, 285, 4.3), 2.7, 2.05, { edge: 0.8 }); // room at the top for two, side by side, to the left of the light
  // Up from the last sand: along the front to the bench, and there it turns, and comes out on the left of the light with nothing behind her but sky.
  t.pad(go(hill, 184, 6.5), 1.7, 1.2, { edge: 1.2 }).road([slerp(hill, shoulder, 0.33), go(hill, 270, 8.8), go(hill, 232, 8.5), go(hill, 200, 7.8), go(hill, 182, 6.6), go(hill, 200, 5.1), go(hill, 230, 4.7), go(hill, 258, 4.4), go(hill, 285, 3)], 2, [0.42, 0.72, 0.86, 1.05, 1.2, 1.3, 1.46, 1.8, 2.05], { edge: 0.8 });
  t.road([go(hill, 72, 11.4), go(hill, 92, 9.2), go(hill, 110, 7.2), go(hill, 98, 5.2), go(hill, 72, 3.6)], 1.6, [0.05, 0.55, 1.15, 1.65, 2.05], { edge: 1.2, paint: 0.6 }); // and the other way, from the road out to Flora's
  t.pad(light, 1.5, 2.05, { path: 0.9 }).pad(a, 1.7, 0.92, { path: 0.8 }).pad(b, 1.7, 0.85, { path: 0.8 }).pad(c, 1.7, 0.95, { path: 0.8 }).pad(go(yard, 30, 1.4), 4.4, 1.0, { edge: 2 });
  t.road([go(yard, 212, 2), go(yard, 226, 5), go(yard, 235, 8.8)], 2.2, [1, 0.72, 0.16], { edge: 1.8, paint: 0.7 }); // from her door to the first sand
};
/** Her round, for lamps to wake along; its sands are made with the islands. */
const ROUND: [V3, V3, number][] = [[yard, signe, 0], [signe, orchard, 0], [orchard, shoulder, 0], [shoulder, hill, 3]];
/** What a waking lamp has to keep clear of, in degrees from the middle: what is solid, and what is only long. */
const LONG: Record<string, number> = { jetty: 5, lantern_string: 4.6, laundry: 3.6, wreck: 4, whale_bones: 4, net_rack: 3, fence: 2.9, garden_bed: 2.6, house: 3.8, chapel: 3.6, longhouse: 5, rowboat_old: 2.4 };
/** Lamps along every road, now to the left of it and now to the right, and a few round each place: what the finale lights. None in anybody's wall, none on a cliff, none too deep to come up. */
const wake = (): V3[] => {
  const T = new Terrain(SEED); land(T); const L: V3[] = [], r = rng(13), own = [a, b, c, light], fall = (p: V3) => { let lo = 9, hi = -9; for (let i = 0; i < 8; i++) { const h = T.height(go(p, i * 45, 1)); lo = Math.min(lo, h); hi = Math.max(hi, h); } return hi - lo; };
  const ok = (p: V3) => T.height(p) > -0.68 && L.every((q) => angle(p, q) > 0.085) && own.every((q) => angle(p, q) > 0.12) && P.every((q) => angle(p, q.at) > (Math.max(q.solid ?? 0, LONG[q.kind] ?? 0.8) + 1.5) * DEG) && fall(p) < 0.26;
  /** The first of a few places that will do. */ const put = (f: (k: number) => V3) => { for (let k = 0; k < 10; k++) { const p = f(k); if (ok(p)) { L.push(p); return; } } };
  const along = (p: V3, m: V3, q: V3) => {
    const way = polyline([p, m, q], [0, 0, 0]).pts, at = (t: number) => { const u = Math.min(1, Math.max(0, t)) * (way.length - 1), i = Math.min(way.length - 2, Math.floor(u)); return slerp(way[i], way[i + 1], u - i); }, n = Math.max(2, Math.round(angle(p, q) / 0.16));
    for (let k = 0; k <= n; k++) put((i) => { const t = (k + (i >> 1) * (i & 2 ? 0.14 : -0.14)) / n, s = at(t), on = tangent(sub(at(t + 0.02), at(t - 0.02)), s), side = (k + i) % 2 ? 1 : -1; return norm(add(s, scale(cross(s, on), side * (1.35 + 0.35 * r()) * DEG))); });
  };
  for (const [p, q, bow] of ROUND) along(p, mid(p, q, bow), q);
  for (const [i, [p, q]] of E.entries()) along(p, mid(p, q, (i % 3 - 1) * 5), q);
  for (const p of Object.values(N)) for (let k = 0; k < 3; k++) put(() => go(p, k * 120 + r() * 100, 2.5 + r() * 4.5));
  return L;
};
let woken: V3[] | null = null;

export const L13: LevelDef = {
  id: 'perigee', n: 13, title: 'Perigee', year: 'Ebba is eighty-one', palette: 'dawn', seed: SEED, sea: 0.22, tide: 0.75,
  terrain: land,
  moon: { at: ll(-49, -38), near: 1, range: [1, 1], speed: 1.2 },
  hearth: door, walkers: [{ id: 'ebba', at: go(yard, 215, 3.4), age: 'old', speed: 0.78 }],
  lamps: [{ id: 'a', name: 'Signe’s lamp', at: a, kind: 'stone', h: 9 }, { id: 'b', name: 'Orchard lamp', at: b, h: 9 }, { id: 'c', name: 'Chapel lamp', at: c, kind: 'shrine', h: 9 }, { id: 'light', name: 'The lighthouse', at: light, kind: 'light', h: 9, last: true }],
  props: P, get lamps2() { return (woken ??= wake()); }, flora: { from: go(N.flora, 210, 2), to: go(hill, 254, 5.9) }, // `to`: halfway from it to the light is where the two of them stand on the title page afterwards. (Tonight finale.ts finds Flora a place at Ebba’s left by itself.)
  camera: { at: yard, zoom: 0.5 },
  beats: [
    { on: 'start', say: ['It takes her longer every year.', 'I’ve nowhere to be.'], after: 1.5 },
    // As she sets foot there and not when it burns: so it is true if she only walks past on the way to another, and then it is a reminder.
    { on: `at:${toLL(signe).map((x) => x.toFixed(1))},8.4`, say: 'That one’s Signe’s. It’s been the first one for seventy years.' },
    // Whichever of the two comes first: that is never the third lamp, and the third has a line of its own.
    { on: 'lamp:b|lamp:c', say: 'Flora offered to come and carry the oil. She was told where she could put the oil.', after: 0.8 },
    { on: 'event:lantern-out', unless: 'complete', say: 'Now I’ve got her wet, at her age. She’ll have to go back for a light.', after: 0.8 },
    { on: 'event:saving', say: 'Not that one yet. That one’s for the end.', after: 0.3 },
    { on: 'lamps:3', say: 'That leaves the big one. She’s been saving it.', look: { at: 'light', zoom: 0.4, secs: 6 }, after: 0.8 },
  ],
  // Two places for the moon do for all four. (Somewhere between them there is one that does: see above.)
  solution: [
    { wait: 3 }, { moon: ll(-78, -80) }, { call: 'a' }, { until: 'lit:a', max: 45 }, { call: 'b' }, { until: 'lit:b', max: 45 },
    { call: 'c' }, { until: 'lit:c', max: 45 }, { moon: ll(-48, -42) }, { call: 'light' }, { until: 'lit:light', max: 60 },
  ],
};
