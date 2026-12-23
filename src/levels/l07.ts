import { go, ll } from '../core/math.ts';
import type { LevelDef } from '../sim/types.ts';
// STUB — replaced by the chapter's author.
const home = ll(25, 0);
export const L07: LevelDef = {
  id: 'the-whale', n: 7, title: 'The Whale', year: 'Ebba is thirty', palette: 'whale', seed: 49,
  terrain(t) { t.land(home, 18, 1.2); },
  moon: { at: go(home, 90, 80) }, hearth: go(home, 200, 3), walkers: [{ id: 'ebba', at: home, age: 'child' }], lamps: [{ id: 'a', at: go(home, 90, 5) }],
  beats: [], solution: [{ call: 'a', wait: 20 }],
};
