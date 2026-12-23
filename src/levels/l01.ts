import { go, ll, slerp } from '../core/math.ts';
import type { LevelDef } from '../sim/types.ts';

// The Low Road — teaches: drag the moon; tap to call; the sea is high beneath you and low at the edge of your sky.
const home = ll(18, 0), lampA = go(home, 285, 8.5);
const isle = go(home, 82, 36), lampB = go(isle, 60, 4);
const skerry = go(isle, 350, 36), lampC = go(skerry, 0, 3);

export const L01: LevelDef = {
  id: 'low-road', n: 1, title: 'The Low Road', year: 'Ebba is seven', palette: 'prussian', seed: 11,
  terrain(t) {
    t.land(home, 15, 1.05, { edge: 8, top: 0.35 });
    t.land(isle, 11, 0.95, { edge: 7, top: 0.3 }).land(skerry, 10, 1.0, { edge: 7, top: 0.3 });
    t.bar([go(home, 82, 12), slerp(home, isle, 0.5), go(isle, 262, 8)], 5, -0.16);
    t.bar([go(isle, 350, 8), slerp(go(isle, 350, 10), go(skerry, 170, 10), 0.5), go(skerry, 170, 8)], 4.6, -0.16);
    t.pad(lampA, 1.6, 0.72, { path: 0.8 }).pad(lampB, 1.6, 0.8, { path: 0.8 }).pad(lampC, 1.8, 0.85, { path: 0.8 });
    t.land(ll(-30, 20), 8, 0.6).land(ll(-14, -60), 10, 0.8).land(ll(40, -100), 15, 1.4, { edge: 9 }).land(ll(-45, 150), 17, 1.2, { edge: 10 }).land(ll(5, 165), 7, 0.7);
  },
  moon: { at: go(home, 70, 24) },
  hearth: go(home, 200, 2.2),
  walkers: [{ id: 'ebba', at: go(home, 150, 3), age: 'child' }],
  lamps: [{ id: 'a', at: lampA }, { id: 'b', at: lampB }, { id: 'c', at: lampC }],
  props: [],
  beats: [],
  solution: [
    { call: 'a', wait: 20 }, { moon: go(home, 262, 60) }, { call: 'b', wait: 40 }, { moon: go(isle, 262, 78) }, { call: 'c', wait: 40 },
  ],
};
