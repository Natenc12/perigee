import { DEG, V3, angle, go, ll, noise3, slerp, smooth, toLL } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { Terrain, polyline } from '../sim/terrain.ts';

/** A trodden line: paint only, the ground keeps its shape. */
export const trail = (t: Terrain, pts: V3[], w = 0.9, k = 0.62) => {
  const L = polyline(pts, pts.map(() => 0));
  t.custom(L.c, L.r + w + 2, (p, h, pt) => { pt[0] = Math.max(pt[0], k * (1 - smooth(w * 0.5, w * 0.5 + 0.8, L.near(p).d + 0.55 * noise3(p[0] * 13, p[1] * 13, p[2] * 13)))); return h; });
};
/** Beat trigger: a walker comes within r degrees of p. */
export const by = (p: V3, r: number) => `at:${toLL(p).map((x) => x.toFixed(1)).join(',')},${r}`;

/** Ebba's island, the same place in the first two chapters: the house in the lee of the hill, the light on the hill, the boats on the south shore.
 *  Everything is given as (bearing, degrees) from the island's centre. High water reaches about 15° out, mean water 21°. */
export const homestead = (c: V3) => {
  const at = (b: number, d: number) => go(c, b, d);
  const house = at(325, 4.2), light = at(20, 11.5);
  return {
    at, house, light, hearth: go(go(house, 158, 3.1), 248, 1.9), door: go(house, 158, 4.4),
    terrain(t: Terrain) {
      // High enough that even a moon in a hurry only wets the grass, and domed so what does come over runs off again.
      t.land(c, 21, 1.46, { edge: 7, top: 0.46, wobble: 2 }).custom(c, 12, (p, h) => h + 0.1 * (1 - smooth(1, 11, angle(p, c) / DEG)));
      t.pad(light, 2.2, 2.05, { edge: 6.5 }).pad(house, 2.9, 1.56, { edge: 1.6 });
      t.paint('garden', at(286, 8), 1.5, 0.9, 0.7);
      trail(t, [go(house, 158, 3), at(40, 4), go(light, 200, 2)], 0.5, 0.45); trail(t, [go(house, 158, 3), at(150, 4), at(178, 8), at(171, 14)], 0.7, 0.55);
    },
    props: [
      { kind: 'house', at: house, rot: 158, solid: 2.7 },
      { kind: 'lighthouse', at: light, rot: 200, solid: 1.8 },
      { kind: 'pine', at: at(352, 10.2), s: 0.95, solid: 0.8, v: 1 }, { kind: 'pine', at: at(338, 11.8), s: 1.15, solid: 0.8, v: 2 }, { kind: 'pine_bent', at: at(42, 13), rot: 60, solid: 0.8 },
      { kind: 'laundry', at: at(112, 6), rot: 150 },
      { kind: 'garden_bed', at: at(286, 8), rot: 68, solid: 1.2 },
      { kind: 'jetty', at: at(171, 14.6), rot: 171 },
      { kind: 'rowboat_old', at: at(196, 11.4), rot: 212, solid: 1.6 }, { kind: 'rowboat_old', at: at(211, 12.6), rot: 236, solid: 1.6, v: 1 },
      { kind: 'net_rack', at: at(136, 13), rot: 140, solid: 1 }, { kind: 'barrel', at: at(160, 11.2), solid: 0.5 }, { kind: 'crate', at: at(157, 9.8), rot: 20, solid: 0.5 },
    ] as PropDef[],
  };
};

// The Low Road — teaches: tap to call; drag the moon; the sea is high beneath you and low at the edge of your sky.
// Two roads leave the island, one east, one south-west. Getting out of the way of the first puts the moon on top of the second.
const home = ll(18, 0), H = homestead(home), E = 84, W = 228;
const lampA = H.at(256, 10.8);
const isle = H.at(E, 48), lampB = go(isle, 62, 3.8);
const skerry = H.at(W, 56), lampC = go(skerry, 222, 2.8), bench = go(lampC, 120, 2.6);
// Both come up off the island and sink as they go. The first lies high: a small move bares it, and it stays open for the way home. The second is longer, a little lower, and has the moon over it once the first is open; the gate stands on a hump halfway, where she can wait if the sea comes back.
const eastAt = (d: number) => H.at(E - 3 * Math.sin(((d - 16) / 25) * Math.PI), d), westAt = (d: number) => H.at(W + 4 * Math.sin(((d - 16) / 33) * Math.PI), d);
const east = [16, 20, 23, 26, 30, 36, 41], EAST = [0.32, 0.25, 0.2, 0.145, 0.075, 0.01, -0.02], west = [16, 20, 24, 28, 32, 36, 41, 49], WEST = [0.28, 0.02, -0.02, 0.02, 0.12, 0.02, -0.06, -0.06], gate = westAt(32);
// Where she comes down to the second road: from the house, or along the south shore from the other island.
const shore = H.at(W - 7, 14.5);
// Marker posts, so that a drowned road still shows where it runs.
const posts = [...[19, 25, 31, 37].map((d): PropDef => ({ kind: 'mooring_post', at: go(eastAt(d), E - 90, 2.7), rot: d * 37, s: 1.2 + 0.1 * (d % 3) })), ...[20, 26, 38, 44].map((d): PropDef => ({ kind: 'mooring_post', at: go(westAt(d), W + 90, 2.7), rot: d * 37, s: 1.25 + 0.1 * (d % 3) }))];

// What the wall came down to: stumps in line with the gate, lower and further apart the further from it.
const off = (side: 1 | -1, d: number) => go(gate, W + 86 + (side > 0 ? 0 : 180), d);
const wall: PropDef[] = ([1, -1] as const).flatMap((k): PropDef[] => [
  { kind: 'stone_wall', at: off(k, 6.1), rot: W + 176 + 4 * k, s: 0.95, solid: 1.6 }, { kind: 'rock', at: off(k, 3.6), s: 0.4, solid: 1, v: k > 0 ? 0 : 1 }, { kind: 'rock_flat', at: off(k, 9.8), rot: 40 * k, s: 0.6 }, { kind: 'stone_wall', at: off(k, 13 + k), rot: W + 176 - 9 * k, s: 0.7 }, { kind: 'rock', at: off(k, 17 + k), s: 0.45, v: 2 },
]);

const ROAD = 'The road to the next one is under the water. I brought the water.';
export const L01: LevelDef = {
  id: 'low-road', n: 1, title: 'The Low Road', year: 'Ebba is seven', palette: 'prussian', seed: 11,
  terrain(t) {
    H.terrain(t);
    t.land(isle, 12, 1.0, { edge: 7, top: 0.32 }).land(skerry, 12, 1.05, { edge: 7, top: 0.32 });
    t.bar(east.map(eastAt), 5, EAST).bar(west.map(westAt), 5, WEST);
    t.bar([off(1, 18), off(1, 9), gate, off(-1, 9), off(-1, 18)], 1.6, [-0.5, -0.32, 0.12, -0.32, -0.5], { edge: 3 }); // the wall's footing
    t.pad(lampA, 1.6, 1.24, { path: 0.8 }).pad(lampB, 1.6, 0.97, { path: 0.8 }).pad(lampC, 1.8, 1.02, { path: 0.8 });
    trail(t, [go(H.house, 158, 3), H.at(262, 5), go(lampA, 70, 1)]);
    trail(t, [go(H.house, 158, 3), H.at(E, 6), ...east.map(eastAt), go(isle, 180 + E, 3), lampB]);
    trail(t, [go(H.house, 158, 3), H.at(W + 6, 7), ...west.map(westAt), go(skerry, 40, 4), lampC]);
    // Lands nobody is going to tonight.
    t.land(ll(46, -92), 15, 1.4, { edge: 9 }).land(ll(-45, 150), 17, 1.2, { edge: 10 }).land(ll(8, 168), 7, 0.8);
  },
  moon: { at: H.at(255, 14) },
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'child' }],
  // h: nothing goes out in the first two chapters; that lesson belongs to the third.
  lamps: [{ id: 'a', name: 'House lamp', at: lampA, h: 3 }, { id: 'b', name: 'Hut lamp', at: lampB, h: 3 }, { id: 'c', name: 'Bench lamp', at: lampC, h: 3 }],
  // The shell looks from 36° below this. Turned so that home stands up in the picture, the moon hangs clear of the world beside it, and the first road runs down and away from her.
  camera: { at: H.at(16, 16.6), zoom: 0.04, yaw: 25 },
  props: [
    ...H.props, ...posts,
    // at high water only its back shows: the gate on the second road, and on either side what is left of the wall it stood in
    { kind: 'arch', at: gate, rot: W + 176, s: 1.15 }, ...wall,
    // the wall by the first lamp, and who sits on it
    { kind: 'stone_wall', at: H.at(243, 9.4), rot: 330 }, { kind: 'cat', at: H.at(241, 8.8), rot: 40, up: 0.17, s: 1.5 },
    // the nearer island: somebody dries nets here in summer
    { kind: 'hut', at: go(isle, 150, 4.6), rot: 235, solid: 1.8 }, { kind: 'net_rack', at: go(isle, 200, 5.6), rot: 290, solid: 1 }, { kind: 'pine_bent', at: go(isle, 350, 5.2), rot: 80, solid: 0.8 },
    // the far one: a bench, and a mooring kept for a boat that isn't there
    { kind: 'bench', at: bench, rot: 215 }, { kind: 'jetty', at: go(skerry, 205, 9.4), rot: 205 }, { kind: 'mooring_post', at: go(skerry, 214, 9.2) }, { kind: 'cairn', at: go(skerry, 320, 5), solid: 0.8 },
    { kind: 'pine', at: ll(48, -88), s: 1.2, v: 1 }, { kind: 'pine', at: ll(45, -96), v: 2 }, { kind: 'pine', at: ll(-43, 146), s: 1.1 }, { kind: 'pine_bent', at: ll(8, 168) },
  ],
  // The first minute: a line, down to her with the second, one lamp close by, and then the water; whoever plays has the moon in hand some twenty seconds after beginning. One thing to do at a time.
  beats: [
    { on: 'start', after: 0.1, say: ['Somebody has to light the lamps.', "Tonight it's her."] },
    { on: 'start', after: 2.4, look: { at: slerp(H.door, lampA, 0.6), zoom: 0.72, secs: 60 } }, // down to her, and stay until she is sent: a girl, and a lamp that can be seen to be one
    { on: 'start', after: 3.2, hint: 'Tap a lamp and she will walk to it.', until: 'called' }, { on: 'time:34', unless: 'called', hint: 'Tap a lamp and she will walk to it.', until: 'called' },
    // Each lamp has its moment: nothing turns away until it has caught.
    { on: by(lampA, 9.4), unless: 'call:b|call:c', look: { at: lampA, zoom: 0.7, secs: 2.2 } },
    { on: by(lampB, 5), look: { at: lampB, zoom: 0.55, secs: 4.6 } },
    { on: by(lampC, 4.5), look: { at: lampC, zoom: 0.55, secs: 4 } },
    // On to the water: sent, or, if nobody has thought of sending her, of her own accord. (Whoever has moved the moon already may have opened the road.)
    { on: 'lamp:a', after: 1.1, unless: 'call:b|call:c', look: { at: eastAt(29), zoom: 0.3, secs: 20 } },
    { on: 'lamp:a', after: 0.4, unless: 'moved', once: 'road', say: ROAD }, { on: 'event:wait', after: 0.2, unless: 'lamps:2', once: 'road', say: ROAD },
    { on: 'lamp:a', after: 4.2, unless: 'call:b|call:c', go: 'b' },
    { on: 'event:wait', after: 0.3, hint: 'Drag the moon. The sea goes with it.', until: 'moved|lamps:2', unless: 'moved|lamps:2' },
    { on: 'moved', after: 1.4, say: "I can't touch anything down there. Only the sea. I lean, and it leans." },
    { on: 'event:wait', after: 20, when: (w) => angle(w.moon.target, eastAt(29)) < 60 * DEG /* (from further round it would only come back over it, or cannot be seen to: then the help finds its own words) */, hint: 'Drag the moon away from the road.', until: 'moved|lamps:2', unless: 'lamps:2' },
    // The rule, where it is wanted: she stands before the second road, and the moon is over it, in the picture.
    { on: by(shore, 5.6), after: 1, look: { at: gate, zoom: 0.02, secs: 40 } },
    { on: by(shore, 5.6), after: 2, say: "It's highest right underneath me. If I go and stand at the edge of her sky, it lies down.", ring: 16 }, { on: 'lamps:3', ring: 0.01 }, // (what the dashed line is, said while it is brightest; and it is gone from the last picture)
    { on: by(shore, 5.6), after: 12, hint: 'Drag the moon until the dashed line lies across the road.', until: 'lamp:c|seconds:16', unless: 'lamp:c' },
    { on: by(westAt(26), 2.5), look: { at: gate, zoom: 0.6, secs: 3.4 }, say: 'That gate had a wall once. I took the wall.' },
    { on: 'complete', after: 0.2, say: ['All three.', 'She sat down and watched the sea, as if someone might row in.', 'Nobody did. I could have told her that.'] },
  ],
  after: [{ to: bench, sit: true }, { to: go(isle, 232, 7.5), sit: true, face: go(isle, 215, 40) }, { to: H.at(236, 13), sit: true, face: H.at(215, 40) }], // (or wherever else she has lit the last of them)
  closing: { yaw: -33, tilt: 64 }, // from the sea she is watching: her, the gate behind her, and the first lamp through it
  solution: [
    { wait: 6 }, { call: 'a', wait: 20 }, { wait: 5 }, { call: 'b' }, { wait: 7 }, { moon: H.at(E + 180, 60) }, { until: 'lit:b', max: 30 },
    { wait: 5 }, { call: 'c' }, { wait: 7 }, { moon: H.at(W + 180, 52) }, { until: 'lit:c', max: 40 },
  ],
};
