import { V3, go, ll } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

// The Far Side — teaches: there are two high waters, and between them, a quarter turn from both, runs a ring of low water.
// The world is laid out like a clock with Ebba's house at its centre. A spoke of sandbars leads away from her door; a quarter of
// the way round the planet it meets a road that follows the rim. The night opens with the moon as far from the house as she can get,
// and the first crossing drowned all the same. No single place in the sky bares both: the spoke wants the moon off to one side or
// behind the house; the rim wants her straight over the house (or straight under it), and then half the world comes up at once.
const home = ll(24, 0), H = homestead(home), OUT = 67;
const spoke = (d: number) => H.at(OUT, d), rim = (b: number, d = 90) => H.at(OUT + b, d);
const step = spoke(46), gate = rim(0), mill = rim(75), pines = rim(150), last = rim(225), under = H.at(0, 180);
const BAR = -0.22;
// The rim road wanders a little either side of the true ring, as anything laid by hand would.
const wander = (b: number) => 90 + 1.8 * Math.sin(b * 0.0838), belt: V3[] = [], beltH: number[] = [];
for (let b = 0; b <= 225; b += 7.5) { belt.push(rim(b, wander(b))); beltH.push(BAR + 0.015 * Math.cos(b * 0.17)); }
// Marker posts on the seaward side, wherever there is no island to walk on.
const posts: PropDef[] = [];
for (const b of [19, 28, 48, 57, 93, 102, 122, 133, 167, 177, 199, 208]) posts.push({ kind: 'mooring_post', at: rim(b, wander(b) + 3), rot: b * 37, s: 1.45 });

export const L02: LevelDef = {
  id: 'far-side', n: 2, title: 'The Far Side', year: 'Ebba is eight', palette: 'farside', seed: 14,
  terrain(t) {
    H.terrain(t);
    t.land(step, 11, 1.0, { edge: 6, top: 0.3 });
    t.land(gate, 11, 1.0, { edge: 6, top: 0.32 }).land(mill, 14, 1.15, { edge: 6, top: 0.4 }).land(pines, 12, 1.1, { edge: 6, top: 0.3 }).land(last, 10.5, 1.0, { edge: 6, top: 0.28 });
    // Knolls beside the long stretches: dry at every tide, a place to be when the moon makes a mistake.
    t.land(rim(38, 97), 8, 0.92, { edge: 5, top: 0.15 }).land(rim(112, 83), 8, 0.92, { edge: 5, top: 0.15 }).land(rim(188, 97), 8, 0.92, { edge: 5, top: 0.15 });
    t.bar([spoke(16), spoke(26), spoke(39)], 5, BAR).bar([spoke(53), spoke(67), spoke(83)], 5, BAR);
    t.road(belt, 5, beltH, { edge: 4.5, paint: 0, only: 'raise', curve: false });
    trail(t, [go(H.house, 158, 3), spoke(6), spoke(26), spoke(44)]); trail(t, [spoke(46), spoke(67), spoke(88)]); trail(t, belt);
    t.land(under, 9, 0.95, { edge: 6, top: 0.3 });
  },
  moon: { at: spoke(171) },
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'child' }],
  lamps: [
    { id: 'a', at: go(step, OUT + 90, 2), h: 3 }, { id: 'b', at: go(gate, OUT + 180, 2.2), kind: 'stone', h: 3 }, { id: 'c', at: rim(75, 87.6), kind: 'stone', h: 3 },
    { id: 'd', at: rim(150, 87.8), kind: 'stone', h: 3 }, { id: 'e', at: rim(225.5, 88.4), kind: 'stone', h: 3 },
  ],
  camera: { at: ll(56, 45), zoom: 0 }, // the shell looks from 36° south of this
  props: [
    ...H.props, ...posts,
    { kind: 'scarecrow', at: H.at(292, 10.8), rot: 180 },
    // the near pasture
    { kind: 'sheep', at: go(step, 20, 4.4), rot: 80 }, { kind: 'sheep', at: go(step, 345, 3.6), rot: 200, v: 1 }, { kind: 'fence', at: go(step, 350, 6.6), rot: 350 }, { kind: 'fence', at: go(step, 30, 6.4), rot: 30 },
    // where the rim road starts
    { kind: 'arch', at: rim(8.5, wander(8.5)), rot: rim(20, wander(20)) },
    { kind: 'cairn', at: rim(38, 97), solid: 0.8 }, { kind: 'rock_tall', at: rim(42, 99), solid: 0.8 },
    { kind: 'windmill', at: rim(75, 95), rot: rim(75, 60), solid: 2.6 }, { kind: 'fence', at: rim(67.5, 94), rot: OUT + 60 }, { kind: 'barrel', at: rim(71, 95), solid: 0.5 },
    { kind: 'whale_bones', at: rim(112, 82), rot: rim(130, 84), solid: 2 },
    { kind: 'pine', at: rim(147, 94.5), s: 1.25, solid: 0.8, v: 1 }, { kind: 'pine', at: rim(151, 95.5), s: 1.5, solid: 0.8, v: 2 }, { kind: 'pine', at: rim(155, 94), s: 1.1, solid: 0.8 }, { kind: 'hut', at: rim(146, 85.5), rot: rim(146, 100), solid: 1.8 },
    { kind: 'bell', at: rim(188, 97), rot: rim(188, 60), solid: 0.8 },
    { kind: 'pine_bent', at: rim(230, 92), rot: 100, solid: 0.8 }, { kind: 'bench', at: rim(222, 87.5), rot: rim(222, 60) },
    // the far side of the world. Nobody has ever explained this one either.
    { kind: 'sheep', at: go(under, 40, 1), rot: 130 }, { kind: 'fence', at: go(under, 120, 3.5), rot: 120 },
  ],
  beats: [
    { on: 'start', after: 0.6, say: ['There are two high waters. One is underneath me.', "The other is on the far side of the world, where I can't see it. I have never been able to explain that one."] },
    { on: 'event:wait', after: 2.2, say: 'I was as far from her as I can get, and the road was still under.' },
    { on: 'event:wait', after: 7, hint: 'The moon is behind the world. Drag to bring it round.', until: 'moved' },
    { on: 'lamp:a', after: 1.5, hint: 'While you drag, a dashed ring shows where the sea lies lowest.', until: 'seconds:9' },
    { on: 'lamp:b', after: 1.2, look: { at: rim(42, 80), zoom: 0, secs: 4 } },
    { on: by(rim(22), 5), say: 'A quarter of the way round from me, the sea lies down. It makes a ring. Somebody put a road on it.' },
    { on: 'complete', after: 0.2, say: ['She waved tonight.', 'At the lamp, I think.'] },
    { on: 'complete', after: 3, look: { at: home, zoom: 0, secs: 60 } },
  ],
  // Off to one side of the spoke; then home, and the rim road comes up all at once. (Rolling the moon along ahead of her works too.)
  solution: [
    { wait: 10 }, { call: 'a' }, { wait: 7 }, { moon: rim(90) }, { until: 'lit:a', max: 30 },
    { wait: 5 }, { call: 'b' }, { until: 'lit:b', max: 30 },
    { wait: 6 }, { moon: home }, { call: 'c', wait: 40 }, { call: 'd', wait: 30 }, { call: 'e', wait: 30 },
  ],
};
