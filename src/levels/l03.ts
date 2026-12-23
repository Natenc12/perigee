import { DEG, V3, angle, go, ll, slerp } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { homestead, trail } from './l01.ts';

// Low Lamps — teaches: a lamp set low goes out when the sea climbs to it, so every one she lights takes away a piece of the sky.
//
// Three places a quarter of the world apart, and one rule between them: the road joining any two is bare only while the moon
// stands over the third (or over its far side, which the sea can't tell apart).
//     home (the slip, LOW) — chapel        wants the moon over the harbour: that drowns the harbour steps, and the pier
//     home                 — harbour (LOW) wants the moon over the chapel: drowns nothing that burns
//     harbour              — the bell      wants the moon over home: that drowns the slip
// So the chapel comes before the harbour, and the bell before the slip. The lamp by her own door, the first one anybody
// lights, has to be the last. Nothing is ever lost for good: high lamps stay lit, and every road can always be opened again.
/** `d` degrees from a toward b. */
const to = (a: V3, b: V3, d: number) => slerp(a, b, (d * DEG) / angle(a, b));

const home = ll(28.5, 2.7), H = homestead(home);
const SLIP = 188, foot = H.at(SLIP, 19.5), slip = go(foot, 98, 2);
const chapel = go(foot, 131, 92), harbour = go(foot, 222, 91), bell = go(foot, 317, 90), pierIsle = H.at(54, 60);

// The harbour: an island with a bite out of it, two stone arms, steps down to the mud.
const mouth = 104, bay = go(harbour, mouth, 12), quay = go(harbour, mouth, 0.5), steps = go(harbour, mouth, 9.6), stepsLamp = go(steps, mouth + 90, 1.7);
const mole = (s: number) => [150, 122, 94, 66, 40].map((a) => go(bay, mouth + s * a, 7.8));
// The pier: long, low, and under water half the time.
const PIER = 76, pierRoot = go(pierIsle, PIER, 4), pierHead = go(pierIsle, PIER, 21), pierLamp = go(pierIsle, PIER, 20.4);
const chapelLamp = to(chapel, home, 3.8), bellLamp = to(bell, harbour, 3.8);
// The sea roads.
const pilgrims = [H.at(121, 16), to(chapel, H.at(121, 16), 11)];
const sands = [H.at(224, 17), go(slerp(home, harbour, 0.42), 130, 3), go(slerp(home, harbour, 0.68), 310, 3), to(harbour, home, 12)];
const strand = [to(harbour, bell, 12), go(slerp(harbour, bell, 0.36), 90, 2.5), go(slerp(harbour, bell, 0.64), 270, 2.5), to(bell, harbour, 11)];
const half = go(slerp(home, pierIsle, 0.55), 320, 4), nets = [H.at(56, 17), half, to(pierIsle, home, 10)];
// Three skies, named for what the moon is standing over.
const overHarbour = go(foot, 222, 82), farHarbour = go(foot, 42, 98), overChapel = go(foot, 131, 84), overHome = ll(8, 0);
const vantage = ll(26, -3);

export const L03: LevelDef = {
  id: 'low-lamps', n: 3, title: 'Low Lamps', year: 'Ebba is ten', palette: 'kelp', seed: 21,
  terrain(t) {
    H.terrain(t);
    t.land(chapel, 14, 1.25, { edge: 6, top: 0.2, wobble: 1.2 }).land(bell, 14, 1.25, { edge: 6, top: 0.2, wobble: 1.2 }).land(pierIsle, 12.5, 1.15, { edge: 6, top: 0.2, wobble: 1.5 });
    t.land(harbour, 15, 1.3, { edge: 7, top: 0.4, wobble: 1.2 }).land(half, 6, 0.5, { edge: 5, top: 0.3 });
    // the harbour bay, draining out through its mouth
    t.basin(bay, 6.8, -0.3, { edge: 1.6, wobble: 0.3 }).trench([go(bay, mouth + 180, 3), bay, go(bay, mouth, 9), go(bay, mouth, 16)], 5, [-0.28, -0.32, -0.5, -1], { edge: 3 });
    t.wall(mole(1), 2.2, [1.3, 1.15, 1, 0.95, 0.95], { edge: 0.9, stone: 1 }).wall(mole(-1), 2.2, [1.3, 1.15, 1, 0.95, 0.95], { edge: 0.9, stone: 1 });
    t.road(pilgrims, 4, -0.31, { edge: 2.8, only: 'raise', paint: 0.2, stone: 0.85 });
    t.bar(sands, 4.6, -0.27).bar(strand, 4.6, -0.33).bar(nets, 4.6, -0.22);
    // worked ground
    t.pad(go(chapel, 117, 1.5), 3, 1.45, { edge: 3 }).pad(go(bell, 348, 1.5), 2.6, 1.5, { edge: 3.2 });
    t.pad(chapelLamp, 2.2, 1.16, { edge: 1.6, path: 0.7 }).pad(bellLamp, 2.2, 1.16, { edge: 1.6, path: 0.7 });
    const lip = H.at(SLIP, 8.5); t.road([lip, H.at(SLIP, 14), foot, go(foot, SLIP, 4)], 3.8, [t.height(lip), 0.8, -0.2, -0.55], { edge: 1.6, stone: 1, paint: 0.2 }).pad(slip, 1.1, -0.17, { edge: 0.9, stone: 1 });
    t.road([go(harbour, mouth + 180, 4), quay, steps], 4, [1.28, 1.25, -0.2], { edge: 1.3, stone: 1, paint: 0.2 }).pad(stepsLamp, 1.1, -0.17, { edge: 1, stone: 1 });
    t.road([pierRoot, go(pierIsle, PIER, 12.5), pierHead], 3.6, [1.1, -0.04, -0.1], { edge: 1.3, stone: 1, paint: 0.2 }).pad(pierHead, 2.2, -0.11, { edge: 1.2, stone: 1 });
    // ways worn by feet
    trail(t, [go(H.house, 158, 3), H.at(178, 6), H.at(SLIP, 10)]); trail(t, [go(H.house, 158, 3), H.at(110, 7.5), pilgrims[0], H.at(121, 21)]); trail(t, [go(H.house, 158, 3), H.at(215, 6), ...sands, quay]); trail(t, [go(H.house, 158, 3), H.at(60, 7), ...nets, pierRoot]);
    trail(t, [quay, to(harbour, bell, 5), ...strand, bellLamp]); trail(t, [pilgrims[1], chapelLamp, to(chapel, home, 2)]);
  },
  moon: { at: ll(24, 44) }, // 45° off the slip: the lamp there starts with its cap just out of the water
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'child' }],
  lamps: [
    { id: 'slip', at: slip, kind: 'stone', h: 0.24 }, { id: 'chapel', at: chapelLamp, h: 0.6 }, { id: 'steps', at: stepsLamp, kind: 'stone', h: 0.24 },
    { id: 'bell', at: bellLamp, h: 0.6 }, { id: 'pier', at: pierLamp, kind: 'stone', h: 0.24 },
  ],
  camera: { at: vantage, zoom: 0 }, // the shell looks from 36° south of this
  props: [
    ...H.props.filter((p) => p.kind !== 'rowboat_old'),
    // the slip: a shed for the boats, and two turned over until spring
    { kind: 'boatshed', at: H.at(243, 11.6), rot: 226, solid: 2.2 }, { kind: 'rowboat_old', at: H.at(202, 13.4), rot: 205, solid: 1.3 }, { kind: 'rowboat_old', at: H.at(212, 15), rot: 228, solid: 1.3, v: 1 },
    { kind: 'mooring_post', at: go(foot, 278, 2.3) },
    // the pilgrims' road to the chapel: a stone every so often, tall enough to walk by when the water is thinking about it
    ...[25, 40, 55, 70, 85].map((d, i): PropDef => ({ kind: 'standing_stone', at: go(to(home, chapel, d), 40, i % 2 ? 2.6 : -2.6), rot: 130, s: 0.8 + 0.12 * ((i * 7) % 3), v: i })),
    { kind: 'chapel', at: go(chapel, 117, 1.5), rot: 297, solid: 2.4 }, { kind: 'gatepost', at: go(chapelLamp, 330, 2.6) }, { kind: 'gatepost', at: go(chapelLamp, 262, 2.6) },
    { kind: 'gravestone', at: go(chapel, 190, 4.6), rot: 280 }, { kind: 'gravestone', at: go(chapel, 172, 4.9), rot: 286 }, { kind: 'pine_bent', at: go(chapel, 45, 6), rot: 120, solid: 0.8 },
    // the harbour
    { kind: 'longhouse', at: go(harbour, 262, 8), rot: quay, solid: 3 }, { kind: 'storehouse', at: go(harbour, 212, 6.8), rot: quay, solid: 2.2 }, { kind: 'house', at: go(harbour, 312, 7.2), rot: quay, solid: 2.7, v: 1 },
    { kind: 'net_rack', at: go(quay, 8, 4.2), rot: 90, solid: 1 }, { kind: 'lantern_string', at: go(harbour, 232, 4.4), rot: 232 },
    { kind: 'pillar', at: go(mole(1)[4], mouth, 0), s: 0.9 }, { kind: 'pillar', at: go(mole(-1)[4], mouth, 0), s: 0.9 }, { kind: 'mooring_post', at: go(bay, mouth + 60, 3.6), s: 1.5 }, { kind: 'anchor', at: go(bay, mouth - 140, 4.4), rot: 60 },
    // the bell, for fog
    { kind: 'bell', at: go(bell, 348, 1.5), rot: 168, solid: 1, s: 1.25 }, { kind: 'pine', at: go(bell, 20, 5), s: 1.25, solid: 0.8, v: 1 }, { kind: 'pine', at: go(bell, 45, 6), s: 1.05, solid: 0.8, v: 2 },
    // the pier
    { kind: 'hut', at: go(pierIsle, 200, 4.4), rot: 60, solid: 1.8 },
    ...[11, 14.5, 18].map((d, i): PropDef => ({ kind: 'mooring_post', at: go(go(pierIsle, PIER, d), PIER + (i % 2 ? 90 : -90), 2), s: 1.35 })), { kind: 'jetty', at: go(pierHead, PIER, 1.6), rot: PIER },
    { kind: 'sea_stack', at: go(pierIsle, 150, 16.5), s: 1.4 }, { kind: 'pine_bent', at: go(half, 300, 1.4), rot: 60, solid: 0.8 },
  ],
  beats: [
    { on: 'start', after: 0.8, say: ['Her mother set some of the lamps low, down where the boats come in.', 'Signe. She used to row out to them.'] },
    { on: 'start', after: 4.6, look: { at: 'slip', zoom: 0.5, secs: 4 } },
    { on: 'event:douse', after: 0.7, say: 'That was me. I came too near and it went out.' },
    { on: 'event:douse', after: 5, hint: 'Tap a dark lamp to send her back to it.', until: 'seconds:7' },
    { on: 'lamp:bell', after: 2.5, say: 'Signe always lit the slip last, on her way in. I never wondered why.' },
    { on: 'lamps:4', after: 1, say: "Every one she lights is somewhere I can't go now." },
    { on: 'complete', after: 0.4, say: ["She keeps a tally on the door of the lamps she's lit.", "There isn't a column for me."] },
    { on: 'complete', after: 3, look: { at: vantage, zoom: 0, secs: 60 } },
  ],
  solution: [
    { call: 'slip' }, { wait: 2 }, { moon: farHarbour }, { until: 'lit:slip', max: 20 },
    { call: 'chapel' }, { until: 'lit:chapel', max: 30 }, { call: H.door, wait: 30 },
    { call: 'steps' }, { moon: overChapel }, { until: 'lit:steps', max: 30 },
    { call: 'bell' }, { moon: overHome }, { until: 'lit:bell', max: 30 },
    { call: quay, wait: 30 }, { call: 'pier' }, { moon: overChapel }, { until: 'lit:pier', max: 40 },
    { call: 'slip' }, { until: 'lit:slip', max: 40 },
  ],
};
