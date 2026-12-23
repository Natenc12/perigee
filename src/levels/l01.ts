import { DEG, V3, angle, go, ll, noise3, smooth, toLL } from '../core/math.ts';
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
const isle = H.at(E, 43), lampB = go(isle, 62, 3.8);
const skerry = H.at(W, 56), lampC = go(skerry, 222, 2.8);
const BAR = -0.16;
const east = [H.at(E, 16), H.at(E - 3, 27), H.at(E, 36)], west = [H.at(W, 16), H.at(W + 4, 29), H.at(W, 49)];

export const L01: LevelDef = {
  id: 'low-road', n: 1, title: 'The Low Road', year: 'Ebba is seven', palette: 'prussian', seed: 11,
  terrain(t) {
    H.terrain(t);
    t.land(isle, 12, 1.0, { edge: 7, top: 0.32 }).land(skerry, 12, 1.05, { edge: 7, top: 0.32 });
    t.bar(east, 5, BAR).bar(west, 5, BAR);
    t.pad(lampA, 1.6, 1.24, { path: 0.8 }).pad(lampB, 1.6, 0.97, { path: 0.8 }).pad(lampC, 1.8, 1.02, { path: 0.8 });
    trail(t, [go(H.house, 158, 3), H.at(262, 5), go(lampA, 70, 1)]);
    trail(t, [go(H.house, 158, 3), H.at(E, 6), ...east, go(isle, 180 + E, 3), lampB]);
    trail(t, [go(H.house, 158, 3), H.at(W + 6, 7), ...west, go(skerry, 40, 4), lampC]);
    // Lands nobody is going to tonight.
    t.land(ll(46, -92), 15, 1.4, { edge: 9 }).land(ll(-45, 150), 17, 1.2, { edge: 10 }).land(ll(8, 168), 7, 0.8);
  },
  moon: { at: H.at(255, 14) },
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'child' }],
  // h: nothing goes out in the first two chapters; that lesson belongs to the third.
  lamps: [{ id: 'a', at: lampA, h: 3 }, { id: 'b', at: lampB, h: 3 }, { id: 'c', at: lampC, h: 3 }],
  camera: { at: ll(35, 8), zoom: 0.04 }, // the shell looks from 36° south of this
  props: [
    ...H.props,
    // the wall by the first lamp, and who sits on it
    { kind: 'stone_wall', at: H.at(243, 9.4), rot: 330 }, { kind: 'cat', at: H.at(241, 8.8), rot: 40, up: 0.17, s: 1.5 },
    // the nearer island: somebody dries nets here in summer
    { kind: 'hut', at: go(isle, 150, 4.6), rot: 235, solid: 1.8 }, { kind: 'net_rack', at: go(isle, 200, 5.6), rot: 290, solid: 1 }, { kind: 'pine_bent', at: go(isle, 350, 5.2), rot: 80, solid: 0.8 },
    // the far one: a bench, and a mooring kept for a boat that isn't there
    { kind: 'bench', at: go(lampC, 120, 2.6), rot: 215 }, { kind: 'jetty', at: go(skerry, 205, 9.4), rot: 205 }, { kind: 'mooring_post', at: go(skerry, 214, 9.2) }, { kind: 'cairn', at: go(skerry, 320, 5), solid: 0.8 },
    { kind: 'pine', at: ll(48, -88), s: 1.2, v: 1 }, { kind: 'pine', at: ll(45, -96), v: 2 }, { kind: 'pine', at: ll(-43, 146), s: 1.1 }, { kind: 'pine_bent', at: ll(8, 168) },
  ],
  beats: [
    { on: 'start', after: 0.6, say: ['Somebody has to light the lamps.', "Tonight it's her."] },
    { on: 'start', after: 5.5, hint: 'Tap a lamp and she will walk to it.', until: 'called' },
    { on: 'lamp:a', after: 0.8, say: "I can't touch anything down there. Only the sea. I lean, and it leans." },
    { on: 'event:wait', after: 0.4, say: 'The road to the next one is under the water. I brought the water.' },
    { on: 'event:wait', after: 3.5, hint: 'Drag the moon. The sea goes with it.', until: 'moved' },
    { on: 'moved', after: 2.6, say: "It's highest right underneath me. If I go and stand at the edge of her sky, it lies down." },
    { on: 'lamps:2', after: 1.2, look: { at: ll(34, -16), zoom: 0, secs: 4.5 } }, // both the house and the lamp that is left
    { on: 'lamps:2', after: 6.2, hint: 'Scroll to see more of the world.', until: 'seconds:7' },
    { on: 'idle:22', hint: 'Tap a lamp to send her. Drag the moon to move the sea.', until: 'seconds:8' },
    { on: 'complete', after: 0.2, say: ['All three.', 'She sat by the last one and watched the sea, as if someone might row in.', 'Nobody did. I could have told her that.'] },
  ],
  solution: [
    { wait: 6 }, { call: 'a', wait: 20 }, { wait: 5 }, { call: 'b' }, { wait: 7 }, { moon: H.at(E + 180, 60) }, { until: 'lit:b', max: 30 },
    { wait: 5 }, { call: 'c' }, { wait: 7 }, { moon: H.at(W + 180, 52) }, { until: 'lit:c', max: 40 },
  ],
};
