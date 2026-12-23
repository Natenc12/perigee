import { V3, angle, go, ll, slerp, rng } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';

// Perigee — the moon is as close as it will ever be. Four lamps, an old woman, a long way round; and then the only words anyone says.
// Under the sea lies everything from the twelve chapters before, joined up by roads nobody has walked in sixty years.
const hill = ll(31, 1), yard = ll(3, 9), signe = ll(-17, -20), orchard = ll(8, -48), shoulder = ll(38, -42);
const light = go(hill, 20, 1.5), door = go(yard, 200, 2.2), a = go(signe, 250, 3.2), b = go(orchard, 280, 3), c = go(shoulder, 330, 3);

// ---- the drowned country ------------------------------------------------------------------------------------------------
const flora = go(hill, 78, 47);
const N: Record<string, V3> = {
  flora, wreck: go(yard, 112, 36), locks: go(flora, 150, 40), garden: go(flora, 60, 38), whale: go(signe, 200, 38), stones: go(orchard, 262, 38), chapel: go(shoulder, 338, 36), farm: go(hill, 20, 40),
  south: ll(-62, 40), quay: ll(-48, 118), tower: ll(-8, 158), birch: ll(38, 150), far: ll(-30, -140), reef: ll(12, -128), pole: ll(72, 170),
};
const E: [V3, V3][] = [
  [hill, N.flora], [yard, N.wreck], [N.wreck, N.locks], [N.flora, N.locks], [N.flora, N.garden], [hill, N.farm], [N.farm, N.garden], [N.farm, N.chapel], [shoulder, N.chapel], [orchard, N.stones], [signe, N.whale], [N.whale, N.south], [N.wreck, N.south],
  [N.south, N.quay], [N.locks, N.quay], [N.quay, N.tower], [N.garden, N.tower], [N.garden, N.birch], [N.birch, N.tower], [N.birch, N.pole], [N.chapel, N.pole], [N.stones, N.reef], [N.reef, N.far], [N.far, N.south], [N.pole, N.reef], [N.tower, N.far],
];
const mid = (p: V3, q: V3, side: number) => go(slerp(p, q, 0.5), 0, side);
/** Lamps along every road, and a few round each place: what the finale lights. */
const lamps2: V3[] = (() => {
  const L: V3[] = [], r = rng(13), ok = (p: V3) => L.every((q) => angle(p, q) > 0.085) && [a, b, c, light].every((q) => angle(p, q) > 0.12);
  for (const [i, [p, q]] of E.entries()) { const w = angle(p, q), n = Math.max(2, Math.round(w / 0.16)), m = mid(p, q, (i % 3 - 1) * 5); for (let k = 0; k <= n; k++) { const t = k / n, s = slerp(slerp(p, m, t), slerp(m, q, t), t), z = go(s, r() * 360, 1.3 + r()); if (ok(z)) L.push(z); } }
  for (const p of Object.values(N)) for (let k = 0; k < 3; k++) { const z = go(p, k * 120 + r() * 60, 2.5 + r() * 4); if (ok(z)) L.push(z); }
  return L;
})();
const P: PropDef[] = [], put = (kind: string, at: V3, brg: number, dist: number, rot: number | V3 = 0, o: Partial<PropDef> = {}) => P.push({ kind, at: go(at, brg, dist), rot, ...o });

// The hill: her old island, all that is left of it.
put('bench', hill, 190, 3.4, 180, { solid: 0.5 }); put('pine_bent', hill, 52, 6.4, 100, { solid: 0.7 }); put('pine_bent', hill, 338, 8.4, 60, { solid: 0.7 }); put('fence', hill, 150, 6, 60); put('fence', hill, 128, 6, 38); put('sheep', hill, 95, 6.5, 200); put('sheep', hill, 84, 7.6, 20);
put('house', yard, 20, 2.4, door, { solid: 3 }); put('bench', yard, 262, 3.2, 200, { solid: 0.5 }); put('laundry', yard, 84, 4.4, 30); put('barrel', yard, 338, 4.2, 0, { solid: 0.5 }); put('cat', yard, 236, 3.4, 220); put('garden_bed', yard, 122, 4.6, 120); put('gatepost', yard, 232, 6, 0); put('gatepost', yard, 246, 6.2, 0); put('maple', yard, 60, 6, 0, { solid: 0.8 });
put('gravestone', signe, 236, 4.6, 60, { solid: 0.5 }); put('flowers', signe, 226, 4.2); put('willow', signe, 330, 4.6, 0, { solid: 0.9 }); put('stone_wall', signe, 180, 5, 0, { solid: 0.5 }); put('rock', signe, 110, 5.4, 0, { solid: 0.6 }); put('gull', signe, 140, 5);
put('olive', orchard, 20, 4.4, 0, { solid: 0.8 }); put('olive', orchard, 62, 5.6, 0, { solid: 0.8 }); put('beehive', orchard, 336, 4.4, 160, { solid: 0.5 }); put('beehive', orchard, 350, 5, 160, { solid: 0.5 }); put('scarecrow', orchard, 200, 4.6, 40); put('fence', orchard, 230, 6, 45); put('table', orchard, 150, 4, 20, { solid: 0.6 });
put('chapel', shoulder, 20, 4.4, shoulder, { solid: 2.2 }); put('birch', shoulder, 255, 5, 0, { solid: 0.7 }); put('birch', shoulder, 272, 6, 0, { solid: 0.7 }); put('cairn', shoulder, 130, 5.4, 0, { solid: 0.6 });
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

export const L13: LevelDef = {
  id: 'perigee', n: 13, title: 'Perigee', year: 'Ebba is eighty-one', palette: 'dawn', seed: 91, sea: 0.22, tide: 0.75,
  terrain(t) {
    for (const p of Object.values(N)) t.land(p, 9.5, 0.62, { base: -1.5, edge: 9, top: 0.5, k: 0.2 }).custom(p, 24, (q, h) => { const d = angle(q, p) * 57.3; return d < 16 ? h - 0.72 * (d < 11 ? 1 : (16 - d) / 5) : h; });
    for (const [i, [p, q]] of E.entries()) t.road([p, mid(p, q, (i % 3 - 1) * 5), q], 2.6, -0.5, { edge: 4.5, paint: 0.85, only: 'raise' });
    t.land(hill, 11.5, 2.05, { edge: 6, top: 0.28, wobble: 1.4 }).land(yard, 9.5, 0.95, { edge: 6, top: 0.3, wobble: 1 }).land(signe, 9.5, 0.9, { edge: 6, top: 0.25 }).land(orchard, 10, 1.0, { edge: 6, top: 0.25 }).land(shoulder, 10, 1.0, { edge: 6, top: 0.25 });
    t.trench([go(slerp(yard, hill, 0.46), 270, 16), slerp(yard, hill, 0.46), go(slerp(yard, hill, 0.46), 90, 16)], 3.4, -1.5, { edge: 2.4 });
    const bar = (p: V3, q: V3, h: number, bow = 0) => t.bar([slerp(p, q, 0.24), go(slerp(p, q, 0.5), 0, bow), slerp(p, q, 0.76)], 4.4, h);
    bar(yard, signe, -0.12); bar(signe, orchard, -0.14); bar(orchard, shoulder, -0.14); bar(shoulder, hill, -0.12, 3);
    t.road([slerp(hill, shoulder, 0.33), go(hill, 270, 7), go(hill, 200, 6), go(hill, 140, 4), go(hill, 60, 0.6)], 2.4, [0.42, 0.9, 1.4, 1.75, 2.0], { edge: 2.2 });
    t.pad(light, 1.5, 2.05, { path: 0.9 }).pad(a, 1.7, 0.8, { path: 0.8 }).pad(b, 1.7, 0.85, { path: 0.8 }).pad(c, 1.7, 0.95, { path: 0.8 }).pad(go(yard, 20, 2.4), 3, 1.0);
  },
  moon: { at: go(yard, 200, 38), near: 1, range: [1, 1], speed: 1.2 },
  hearth: door, walkers: [{ id: 'ebba', at: go(yard, 215, 3.4), age: 'old' }],
  lamps: [{ id: 'a', at: a, kind: 'stone', h: 9 }, { id: 'b', at: b, h: 9 }, { id: 'c', at: c, kind: 'shrine', h: 9 }, { id: 'light', at: light, kind: 'light', h: 9, last: true }],
  props: P, lamps2, flora: { from: go(N.flora, 210, 2), to: go(hill, 170, 1.5) },
  camera: { at: yard, zoom: 0.5 },
  beats: [
    { on: 'start', say: ['It takes her all night now.', 'I’ve nowhere to be.'], after: 1.5 },
    { on: 'lamp:a', say: 'That one’s Signe’s. It’s been the first one for seventy years.', after: 0.8 },
    { on: 'lamp:b', say: 'Flora offered to come and carry the oil. She’s been told where to put the oil.', after: 0.8 },
    { on: 'event:saving', say: 'Not that one yet. That one’s for the end.', after: 0.3 },
    { on: 'lamps:3', say: 'That leaves the big one. She’s been saving it.', look: { at: 'light', zoom: 0.4, secs: 3.4 }, after: 0.8 },
  ],
  solution: [
    { moon: go(yard, 148, 84) }, { call: 'a', wait: 45 }, { moon: go(signe, 48, 88) }, { call: 'b', wait: 45 }, { moon: go(orchard, 98, 88) }, { call: 'c', wait: 45 }, { moon: go(slerp(shoulder, hill, 0.5), 95, 86) }, { call: 'light', wait: 60 },
  ],
};
