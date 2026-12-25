import { DEG, V3, angle, go, ll, slerp } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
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
const SLIP = 188, foot = H.at(SLIP, 19.5), slip = go(foot, 278, 2);
const chapel = go(foot, 131, 92), harbour = go(foot, 222, 91), bell = go(foot, 317, 90), pierIsle = H.at(54, 60);

// The harbour: an island with a bite out of it, two stone arms, steps down to the mud.
const mouth = 104, bay = go(harbour, mouth, 12), quay = go(harbour, mouth, 0.5), steps = go(harbour, mouth, 9.6), stepsLamp = go(steps, mouth + 90, 1.7);
const mole = (s: number) => [150, 122, 94, 66, 40].map((a) => go(bay, mouth + s * a, 7.8));
// The pier: long, low, and under water half the time.
const PIER = 76, pierRoot = go(pierIsle, PIER, 4), pierHead = go(pierIsle, PIER, 21), pierLamp = go(pierIsle, PIER, 20.4);
const chapelLamp = to(chapel, home, 3.8), bellLamp = to(bell, harbour, 3.8);
// The sea roads. Each lies lowest in the middle and climbs to both shores, so that the last of the water on it is out where it can be seen, and not a wet strip under the bank that looks like sand.
const kirk = H.at(121, 21), pilgrims = [H.at(121, 16), kirk, to(kirk, chapel, 11), to(chapel, kirk, 25), to(chapel, kirk, 14), to(chapel, kirk, 11)];
const sands = [H.at(224, 17), H.at(223, 22), go(H.at(222, 33), 130, 2), go(slerp(home, harbour, 0.62), 310, 3), go(to(harbour, home, 26), 310, 2), to(harbour, home, 15), to(harbour, home, 12)];
// A rock on the long road to the bell, about as far out as she can get before the moon is right: waiting there she keeps her flame more often than on the sand.
const skerry = go(slerp(harbour, bell, 0.3), 90, 1.5), strand = [to(harbour, bell, 12), skerry, go(slerp(harbour, bell, 0.56), 270, 2.5), go(to(bell, harbour, 25), 270, 1.5), to(bell, harbour, 14), to(bell, harbour, 11)];
const half = go(slerp(home, pierIsle, 0.55), 320, 4), nets = [H.at(56, 17), half, to(pierIsle, home, 10)];
// Three skies, named for what the moon is standing over.
const overHarbour = go(foot, 222, 82), farHarbour = go(foot, 42, 98), overChapel = go(foot, 131, 84), overHome = ll(8, 0);
// Where one stands to wait: for the road to the chapel, for the one to the harbour, and there for the one to the bell. (Each is close by the lamp before it, and says to anybody who comes in another order: home first, or across to the harbour first. The help puts a ring round it to be tapped, so it lies on the slope that can be seen from that lamp: on the bank by the harbour road, behind the hill from the chapel, a finger in the middle of the ring met the sky.)
const brow = H.at(SLIP, 15), landing = H.at(150, 12), stair = go(harbour, mouth, 5);

const SLATE = go(go(H.house, 158, 2.7), 68, 4.5);

const LAST = (w: World) => { const lit = (id: string) => w.lamps.find((l) => l.id === id)!.lit; return lit('bell') && !lit('slip'); };

export const L03: LevelDef = {
  id: 'low-lamps', n: 3, title: 'Low Lamps', year: 'Ebba is ten', palette: 'kelp', seed: 21,
  terrain(t) {
    H.terrain(t);
    t.land(chapel, 14, 1.25, { edge: 6, top: 0.2, wobble: 1.2 }).land(bell, 14, 1.25, { edge: 6, top: 0.2, wobble: 1.2 }).land(pierIsle, 12.5, 1.15, { edge: 6, top: 0.2, wobble: 1.5 });
    t.land(harbour, 15, 1.3, { edge: 7, top: 0.4, wobble: 1.2 }).land(half, 6, 0.5, { edge: 5, top: 0.3 }).land(skerry, 7.5, 1.2, { edge: 5, top: 0.1, wobble: 2 });
    // the harbour bay, draining out through its mouth
    t.basin(bay, 6.8, -0.3, { edge: 1.6, wobble: 0.3 }).trench([go(bay, mouth + 180, 3), bay, go(bay, mouth, 9), go(bay, mouth, 16)], 5, [-0.28, -0.32, -0.5, -1], { edge: 3 });
    t.wall(mole(1), 2.2, [1.3, 1.15, 1, 0.95, 0.95], { edge: 0.9, stone: 1 }).wall(mole(-1), 2.2, [1.3, 1.15, 1, 0.95, 0.95], { edge: 0.9, stone: 1 });
    t.road(pilgrims, 4, [-0.05, -0.1, -0.29, -0.29, -0.1, -0.05], { edge: 2.8, only: 'raise', paint: 0.2, stone: 0.85 });
    t.bar(sands, 5, [0, -0.04, -0.21, -0.22, -0.21, -0.04, 0]).bar(strand, 4.6, [-0.14, -0.3, -0.32, -0.31, -0.13, -0.05]).bar(nets, 4.6, -0.22);
    t.road([to(skerry, strand[0], 7.5), skerry, to(skerry, strand[2], 7)], 3, [0.02, 1.15, -0.25], { edge: 3, paint: 0.35 }); // steep enough at the water's edge that three steps back are enough
    // worked ground
    t.pad(go(chapel, 117, 1.5), 3, 1.45, { edge: 3 }).pad(go(bell, 348, 1.5), 2.6, 1.5, { edge: 3.2 });
    t.pad(chapelLamp, 2.2, 1.16, { edge: 1.6, path: 0.7 }).pad(bellLamp, 2.2, 1.16, { edge: 1.6, path: 0.7 });
    const lip = H.at(SLIP, 8.5); t.road([lip, H.at(SLIP, 14), foot, go(foot, SLIP, 4)], 3.8, [t.height(lip), 0.8, -0.2, -0.55], { edge: 1.6, stone: 1, paint: 0.2 }).pad(slip, 1.1, -0.17, { edge: 0.9, stone: 1 });
    t.road([go(harbour, mouth + 180, 4), quay, steps], 4, [1.28, 1.25, -0.2], { edge: 1.3, stone: 1, paint: 0.2 }).pad(stepsLamp, 1.1, -0.07, { edge: 1, stone: 1 });
    t.road([pierRoot, go(pierIsle, PIER, 12.5), pierHead], 3.6, [1.1, -0.04, -0.1], { edge: 1.3, stone: 1, paint: 0.2 }).pad(pierHead, 2.2, -0.04, { edge: 1.2, stone: 1 });
    // ways worn by feet
    trail(t, [go(H.house, 158, 3), H.at(178, 6), H.at(SLIP, 10)]); trail(t, [go(H.house, 158, 3), H.at(110, 7.5), pilgrims[0], H.at(121, 21)]); trail(t, [go(H.house, 158, 3), H.at(215, 6), ...sands, quay]); trail(t, [go(H.house, 158, 3), H.at(60, 7), ...nets, pierRoot]);
    trail(t, [quay, to(harbour, bell, 5), strand[0]]); trail(t, [...strand.slice(2), bellLamp]); trail(t, [pilgrims[5], chapelLamp, to(chapel, home, 2)]);
  },
  moon: { at: ll(24, 44) }, // 45° off the slip: the lamp there starts with its cap just out of the water
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'child' }],
  // The one below the house is the lowest: the road to the bell drowns it every time, and that is the lesson. The two at the harbour and on the pier stand a hand higher, on a plinth: they go out only with the moon well over them
  // (or under them), and not because she was carried past; or she who has learned it already has to walk half round the world again at the end, for a lamp there was nothing more to learn from.
  lamps: [
    { id: 'slip', name: 'Home lamp', at: slip, kind: 'stone', h: 0.24, low: true }, { id: 'chapel', name: 'Chapel lamp', at: chapelLamp, h: 0.6 }, { id: 'steps', name: 'Harbour lamp', at: stepsLamp, kind: 'stone', h: 0.34, low: true },
    { id: 'bell', name: 'Bell lamp', at: bellLamp, h: 0.6 }, { id: 'pier', name: 'Pier lamp', at: pierLamp, kind: 'stone', h: 0.34, low: true },
  ],
  camera: { at: ll(26, 8), zoom: 0, yaw: 9 }, // the shell looks from 36° south of this. Turned a little, so that every lamp and the whole moon stand clear of the first words in any window
  props: [
    ...H.props.filter((p) => p.kind !== 'rowboat_old'),
    { kind: 'slate', at: SLATE, rot: 146, s: 0.9 }, // by the door, turned a little to whoever stands there: the last lines are about it
    // the slip: a shed for the boats, and behind it two turned over until spring (out of the way of the last picture, which is of her and the lamp at the foot of the slip)
    { kind: 'boatshed', at: H.at(243, 11.6), rot: 250, solid: 2.2 }, { kind: 'rowboat_old', at: H.at(259, 12.8), rot: 258, solid: 1.3 }, { kind: 'rowboat_old', at: H.at(273, 12.2), rot: 264, solid: 1.3, v: 1 },
    { kind: 'mooring_post', at: go(foot, 98, 2.6) },
    // the pilgrims' road to the chapel: a stone every so often, tall enough to walk by when the water is thinking about it
    ...[25, 40, 55, 70, 85].map((d, i): PropDef => ({ kind: 'standing_stone', at: go(to(home, chapel, d), 40, i % 2 ? 2.6 : -2.6), rot: 130, s: 0.8 + 0.12 * ((i * 7) % 3), v: i })),
    { kind: 'chapel', at: go(chapel, 117, 1.5), rot: 297, solid: 2.4 }, { kind: 'gatepost', at: go(chapelLamp, 330, 2.6) }, { kind: 'gatepost', at: go(chapelLamp, 262, 2.6) },
    { kind: 'gravestone', at: go(chapel, 190, 4.6), rot: 280 }, { kind: 'gravestone', at: go(chapel, 172, 4.9), rot: 286 }, { kind: 'pine_bent', at: go(chapel, 45, 6), rot: 120, solid: 0.8 },
    // the harbour
    { kind: 'longhouse', at: go(harbour, 262, 8), rot: quay, solid: 3 }, { kind: 'storehouse', at: go(harbour, 212, 6.8), rot: quay, solid: 2.2 }, { kind: 'house', at: go(harbour, 312, 7.2), rot: quay, solid: 2.7, v: 1 },
    { kind: 'net_rack', at: go(quay, 8, 4.2), rot: 90, solid: 1 }, { kind: 'lantern_string', at: go(harbour, 232, 4.4), rot: 232 },
    { kind: 'pillar', at: go(mole(1)[4], mouth, 0), s: 0.9 }, { kind: 'pillar', at: go(mole(-1)[4], mouth, 0), s: 0.9 }, { kind: 'mooring_post', at: go(bay, mouth + 60, 3.6), s: 1.5 }, { kind: 'anchor', at: go(bay, mouth - 140, 4.4), rot: 60 },
    // on the way to the bell: a rock to wait on
    { kind: 'cairn', at: go(skerry, 20, 2.4), solid: 0.6 }, { kind: 'driftwood', at: go(skerry, 240, 7.4), rot: 70 },
    // the bell, for fog
    { kind: 'bell', at: go(bell, 348, 1.5), rot: 168, solid: 1, s: 1.25 }, { kind: 'pine', at: go(bell, 20, 5), s: 1.25, solid: 0.8, v: 1 }, { kind: 'pine', at: go(bell, 45, 6), s: 1.05, solid: 0.8, v: 2 },
    // the pier
    { kind: 'hut', at: go(pierIsle, 200, 4.4), rot: 60, solid: 1.8 },
    ...[10, 12.6, 15.2].map((d, i): PropDef => ({ kind: 'mooring_post', at: go(go(pierIsle, PIER, d), PIER + (i % 2 ? 90 : -90), 2), s: 1.35 })), { kind: 'jetty', at: go(pierHead, PIER, 1.6), rot: PIER },
    { kind: 'rock_tall', at: go(pierIsle, 150, 16.5), s: 1.4 }, { kind: 'pine_bent', at: go(half, 300, 1.4), rot: 60, solid: 0.8 },
  ],
  beats: [
    { on: 'start', after: 0.8, say: ['Her mother set some of the lamps low, down where the boats come in.', 'Signe. She used to row out to them.'] },
    { on: 'start', after: 4.6, look: { at: 'slip', zoom: 0.5, secs: 4 } },
    { on: 'event:douse', after: 0.7, unless: 'complete', say: 'The sea came up and the light went out. That was me.' }, // (one lamp or three)
    ...['pier', 'steps', 'slip'].map((id) => ({ on: 'douse:' + id, after: 2, every: 20, unless: 'complete', look: { at: id, zoom: 0.3, secs: 3.5 } })), // the one that went, every time; the slip, if they went together
    { on: 'event:douse', after: 3.5, unless: 'complete', hint: 'A lamp that has gone out can be lit again.', until: 'seconds:6|called' },
    // Without a flame she can light nothing. It is said when the sea takes hers, and again to anybody who sends her to a dark lamp all the same.
    { on: 'event:lantern-out', after: 0.6, unless: 'complete', say: "Now I've got her wet." },
    { on: 'event:lantern-out|event:fetch', after: 0.9, every: 8, unless: 'complete', hint: 'When her lantern is out, she has to go back to a fire first.', until: 'seconds:7' }, // (as a rule, because by the time it is read she may have it burning again)
    { on: 'event:fetch', after: 1.1, every: 8, unless: 'complete', look: { at: 'ebba', zoom: 0.2, secs: 4 } }, // (whoever had turned to the lamp to send her there sees nothing of her)
    { on: 'event:relit|lamp:steps|lamp:pier', after: 1.5, unless: 'complete', say: "Every low lamp she lights is somewhere I can't go now." },
    // The road to the bell is hardly to be had without drowning the lamp below the house. It is said when both are so, the bell lit and that one dark, whichever comes last: while it still burns nobody could tell which lamp is meant.
    { on: 'lamp:bell|douse:slip', after: 2, every: 3, when: LAST, once: 'last', say: 'Signe always lit the one below the house last, on her way home. I never wondered why.' },
    { on: 'said:last', after: 0.6, unless: 'complete', look: { at: 'slip', zoom: 0.6, secs: 5 } }, // (close enough that the moon, who has to be over the house for this, stands above the picture and not in front of it)
    { on: 'complete', after: 0.9, say: "By the door she keeps a tally of the lamps she's lit." }, { on: 'complete', after: 6.6, say: "There isn't a column for me." },
  ],
  // Up the slip and home, and there she stands beside the door they speak of, with her back to it. (From the other islands it is too far for a last line: there she stays by the lamp.)
  after: [{ to: go(go(H.house, 158, 3), 68, 1.9), face: go(H.house, 158, 30), within: 40 }],
  closing: { yaw: 0, tilt: 76, zoom: 1.5, first: { at: SLATE, with: [{ at: SLATE, h: 0.36, r: 0.42 }], yaw: 0, tilt: 74, zoom: 1.7, secs: 5.6 } }, // the front of the house, and her in front of it, looking out; near and low enough to see the door under its eaves
  solution: [
    { call: 'slip' }, { wait: 2 }, { moon: farHarbour }, { until: 'lit:slip', max: 20 },
    { call: brow, wait: 30 }, { call: 'chapel' }, { until: 'lit:chapel', max: 30 }, { call: landing, wait: 30 },
    { call: 'steps' }, { moon: overChapel }, { until: 'lit:steps', max: 30 },
    { call: stair, wait: 30 }, { call: 'bell' }, { moon: overHome }, { until: 'lit:bell', max: 30 },
    { call: quay, wait: 30 }, { call: 'pier' }, { moon: overChapel }, { until: 'lit:pier', max: 40 },
    { call: 'slip' }, { until: 'lit:slip', max: 40 },
  ],
};
