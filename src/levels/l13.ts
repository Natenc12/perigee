import { go, ll } from '../core/math.ts';
import type { LevelDef } from '../sim/types.ts';
// STUB — replaced by the chapter's author.
const home = ll(25, 0);
export const L13: LevelDef = {
  id: 'perigee', n: 13, title: 'Perigee', year: 'Ebba is eighty-one', palette: 'dawn', seed: 91,
  terrain(t) { t.land(home, 18, 1.2); },
  moon: { at: go(home, 90, 80) }, hearth: go(home, 200, 3), walkers: [{ id: 'ebba', at: home, age: 'child' }], lamps: [{ id: 'a', at: go(home, 90, 5) }],
  beats: [], solution: [{ call: 'a', wait: 20 }],
};
