import { V3, dot, go, ll, noise3, slerp, smooth } from '../core/math.ts';
import { polyline, type Terrain } from '../sim/terrain.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { by, homestead, trail } from './l01.ts';

// The Far Side — teaches: there are two high waters, and between them, a quarter turn from both, runs a ring of low water.
// The world is laid out like a clock with Ebba's house at its centre. A spoke of sandbars leads away from her door; a quarter of
// the way round the planet it meets a road that follows the rim; and at the far end of that road another spoke leads on, to the one
// place in the world that is as far from her door as anything can be. The night opens with the moon standing over that place, and the
// first crossing drowned all the same. No single place in the sky bares all three. The spokes want the moon off to one side (or rolled
// along, a quarter of the world ahead of her or behind); the rim wants her straight over the house, or straight under it, and then half
// the world comes up at once. The last spoke is the first one again, seen from its other end: whoever has understood it needs one move.
const home = ll(30, 0), H = homestead(home), OUT = 92, MILL = 58, PINES = 116;
const spoke = (d: number) => H.at(OUT, d), rim = (b: number, d = 90) => H.at(OUT - b, d), beyond = (d: number) => rim(PINES, d);
const step = spoke(46), gate = rim(0), mill = rim(MILL), pines = rim(PINES), islet = beyond(134), under = H.at(0, 180);
// The last bar comes ashore on the far island's shoulder, so that at the end, with the moon low in the east where the crossing from the pines leaves it, she waves with her arm clear of her head.
const shore = go(under, 78, 12), leeway = slerp(beyond(141), shore, 0.5), farLamp = go(under, 285, 2);
const BAR = -0.22;
// The first picture is the whole rule, drawn from the side: her house at one end of the long axis of the sea, the moon at the other, and the road lying dry across the waist between them.
// The eye stands 38° below this point, over H.at(60, 74).
const VIEW = ll(69.9, 69.6);
// The rim road wanders a little either side of the true ring, as anything laid by hand would.
const wander = (b: number) => 90 + 1.8 * Math.sin(b * 0.0838), belt: V3[] = [], beltH: number[] = [];
for (let b = 0; b <= PINES; b += PINES / 16) { belt.push(rim(b, wander(b))); beltH.push(BAR + 0.015 * Math.cos(b * 0.17)); }
/** Flat stones let into the sand, a few of them gone: paint only, but it sounds different under her feet. */
const paved = (t: Terrain, pts: V3[], w: number) => { const L = polyline(pts, pts.map(() => 0), false); return t.custom(L.c, L.r + w + 2, (p, h, pt) => { pt[1] = Math.max(pt[1], 0.85 * (1 - smooth(w * 0.5, w * 0.5 + 0.4, L.near(p).d + 0.7 * Math.max(0, noise3(p[0] * 9, p[1] * 9, p[2] * 9))))); return h; }); };
// Marker posts on the seaward side, wherever there is no island to walk on. Beyond the pines nobody has put any.
const posts: PropDef[] = [15, 21, 36.5, 43, 74, 80, 95.5, 102].map((b) => ({ kind: 'mooring_post', at: rim(b, wander(b) + 3), rot: b * 37, s: 1.45 }));

/** The rule of the chapter. It is said where it is wanted first, to whoever has her standing before a drowned road; or else on the road that was laid along it. */
const RULE = 'A quarter of the way round from me, the sea lies down. It makes a ring.', AIM = 'Drag the moon until the dashed ring lies over her road.', stands = (w: World) => w.walkers[0].state === 'wait', /** I am on the other side of the world from her (and the first road is still to be walked) */ away = (w: World) => dot(w.moon.dir, w.walkers[0].pos) < -0.7 && !w.has('lamp:a');

export const L02: LevelDef = {
  id: 'far-side', n: 2, title: 'The Far Side', year: 'Ebba is eight', palette: 'farside', seed: 14,
  terrain(t) {
    H.terrain(t);
    t.land(step, 11, 1.0, { edge: 6, top: 0.3 });
    t.land(gate, 11, 1.0, { edge: 6, top: 0.32 }).land(mill, 14, 1.15, { edge: 6, top: 0.4 }).land(pines, 12.5, 1.1, { edge: 6, top: 0.3 });
    // Knolls beside the long stretches: dry at every tide, a place to be when the moon makes a mistake.
    t.land(rim(29, 97), 8, 0.92, { edge: 5, top: 0.15 }).land(rim(88, 83), 8, 0.92, { edge: 5, top: 0.15 });
    t.land(islet, 10, 0.95, { edge: 6, top: 0.25 }).land(under, 13, 1.12, { edge: 6, top: 0.36 });
    // The first crossing lies a little higher than the rest: a hand that is new to this need not put her exactly.
    t.bar([spoke(16), spoke(26), spoke(39)], 5, [0, -0.12, -0.16]).bar([spoke(53), spoke(67), spoke(83)], 5, BAR);
    t.bar([beyond(98), beyond(112), beyond(127)], 5, BAR).bar([beyond(140), leeway, shore], 5, BAR);
    t.road(belt, 5, beltH, { edge: 4.5, paint: 0, only: 'raise', curve: false });
    trail(t, [go(H.house, 158, 3), H.at(88, 6), spoke(16), spoke(26), spoke(44)]); trail(t, [spoke(46), spoke(67), spoke(88)]); paved(t, belt, 1.7);
    trail(t, [pines, beyond(112), beyond(134), leeway, shore, go(farLamp, 80, 3)], 0.6, 0.4);
  },
  moon: { at: H.at(95, 169) },
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.at(90, 10), age: 'child' }], // already halfway down to the water; a picture that holds her and a moon on the far side of the world cannot reach much further back than this
  lamps: [
    { id: 'a', name: 'Pasture lamp', at: go(step, OUT + 90, 2), h: 3 }, { id: 'b', name: 'Arch lamp', at: go(gate, OUT + 180, 2.2), kind: 'stone', h: 3 }, { id: 'c', name: 'Mill lamp', at: rim(MILL, 87.6), kind: 'stone', h: 3 },
    { id: 'd', name: 'Pine lamp', at: rim(PINES, 87.8), kind: 'stone', h: 3 }, { id: 'e', name: 'Far lamp', at: farLamp, h: 3 },
  ],
  camera: { at: VIEW, zoom: 0, tilt: 38, yaw: 28.3 }, closing: { yaw: 262, zoom: 1.6, tilt: 52, moon: false },   // round to her front, wherever I am: she waves, and from behind nobody would know it
  props: [
    ...H.props, ...posts,
    { kind: 'scarecrow', at: H.at(292, 10.8), rot: 180 },
    // the near pasture
    { kind: 'sheep', at: go(step, 340, 4.4), rot: 80 }, { kind: 'sheep', at: go(step, 15, 3.6), rot: 200, v: 1 }, { kind: 'fence', at: go(step, 350, 6.6), rot: 350 }, { kind: 'fence', at: go(step, 30, 6.4), rot: 30 },
    // where the rim road starts
    { kind: 'arch', at: rim(8.5, wander(8.5)), rot: rim(20, wander(20)) },
    { kind: 'rock_tall', at: rim(29, 97), solid: 0.8 }, { kind: 'rock_flat', at: rim(33, 98), solid: 0.8 },
    { kind: 'windmill', at: rim(MILL, 95), rot: rim(MILL, 60), solid: 2.6 }, { kind: 'fence', at: rim(MILL + 7.5, 94), rot: OUT - 60 }, { kind: 'barrel', at: rim(MILL + 4, 95), solid: 0.5 },
    { kind: 'whale_bones', at: rim(88, 82), rot: rim(106, 84), solid: 2 },
    { kind: 'pine', at: rim(PINES - 3, 94.5), s: 1.25, solid: 0.8, v: 1 }, { kind: 'pine', at: rim(PINES + 1, 95.5), s: 1.5, solid: 0.8, v: 2 }, { kind: 'pine', at: rim(PINES + 5, 94), s: 1.1, solid: 0.8 }, { kind: 'hut', at: rim(PINES + 5, 85.5), rot: rim(PINES, 100), solid: 1.8 },
    // out beyond: somebody came by water once, and turned the boat over, and that is all there is to know
    { kind: 'rowboat_old', at: go(islet, 60, 4), rot: 20, solid: 1.6, v: 1 }, { kind: 'pine_bent', at: go(islet, 130, 4.4), rot: 100, solid: 0.8 },
    // the far side of the world: one length of fence, and a sheep. Nobody has ever explained this one either.
    { kind: 'sheep', at: go(farLamp, 262, 2.6), rot: 350 } /* (side on in the last picture: with her head behind the lamp's foot she was a cloak that nobody was in) */, { kind: 'fence', at: go(farLamp, 345, 3.4), rot: 345 },
  ],
  beats: [
    { on: 'start', after: 0.6, say: ['There are two high waters. One is underneath me.', "The other is on the far side of the world, where I can't see it. I have never been able to explain that one."] },
    { on: 'start', after: 4.6, unless: 'called|moved', look: { at: VIEW, zoom: -0.2, secs: 900 } }, // …and there it stays, moon and all, with a little more sky round it, until somebody does something
    { on: 'start', after: 11, unless: 'called', hint: 'Tap a lamp and she will walk to it.', until: 'called' },
    { on: 'event:wait', after: 0.5, unless: 'moved', look: { at: spoke(4), zoom: 0.175, secs: 300 } }, // her, the gap, and the whole of the moon to take hold of (any nearer the shore, and a phone on its side cannot hold all three)
    // (No sooner than there is room for it after the first two: said to somebody who is quick, it would come late, and by then I might well be near.)
    { on: 'time:12.4', after: 1.6, every: 3, when: (w) => stands(w) && away(w), once: 'far', say: "That's the other high water, on her road. I'm nowhere near it." },
    // Then the rule, moved or not, with the ring drawn strongly: while I have not stirred it lies along the road that is dry, down there in the same picture. And then what to do with it.
    { on: 'time:12.4', after: 3, every: 3, when: (w) => stands(w) && (!away(w) || w.has('said:far')), once: 'ring', say: RULE, ring: 16 },
    { on: 'said:ring', after: 6, unless: 'lamp:b', when: stands, hint: AIM, until: 'lamp' }, { on: 'event:wait', after: 13, every: 20, unless: 'lamp:c', when: (w) => stands(w) && w.has('said:ring'), hint: AIM, until: 'lamp' },
    { on: by(rim(14), 5.5), once: 'ring', say: RULE, ring: 16 }, // just past the arch: with the road under, that is as far as she gets
    { on: by(rim(30), 26), when: (w) => w.has('said:ring') && Math.abs(dot(w.moon.dir, home)) > 0.9, say: 'Somebody put a road on the ring.', ring: 12 }, { on: 'lamps:5', ring: 0.01 }, // …when it is so, and can be seen to be: with me over the house, or under it
    { on: by(under, 11.5), unless: 'complete', look: { at: farLamp, zoom: 1.1, tilt: 52, secs: 9 } }, // down beside her before she has lit it: she waves at once
    { on: 'complete', after: 3.2, say: ['She waved tonight.', 'At the lamp, I think.'] },
  ],
  // Off to one side of the spoke; then over the house, and the rim road comes up all at once; then off to the side again.
  solution: [
    { wait: 10 }, { call: 'a' }, { wait: 7 }, { moon: H.at(OUT + 90, 90) }, { until: 'lit:a', max: 30 },
    { wait: 5 }, { call: 'b' }, { until: 'lit:b', max: 30 },
    { wait: 6 }, { call: 'c' }, { moon: home }, { until: 'lit:c', max: 40 }, { call: 'd' }, { until: 'lit:d', max: 30 },
    { wait: 5 }, { call: 'e' }, { wait: 4 }, { moon: H.at(OUT - PINES + 90, 90) }, { until: 'lit:e', max: 50 },
  ],
};
