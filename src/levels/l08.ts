import { go, ll } from '../core/math.ts';
import type { LevelDef } from '../sim/types.ts';
// STUB — replaced by the chapter's author.
const home = ll(25, 0);
export const L08: LevelDef = {
  id: 'night-garden', n: 8, title: 'The Night Garden', year: 'Ebba is thirty-four', palette: 'garden', seed: 56,
  terrain(t) { t.land(home, 18, 1.2); },
  moon: { at: go(home, 90, 80) }, hearth: go(home, 200, 3), walkers: [{ id: 'ebba', at: home, age: 'child' }], lamps: [{ id: 'a', at: go(home, 90, 5) }],
  beats: [], solution: [{ call: 'a', wait: 20 }],
};
