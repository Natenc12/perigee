import { go, ll } from '../core/math.ts';
import type { LevelDef } from '../sim/types.ts';
// STUB — replaced by the chapter's author.
const home = ll(25, 0);
export const L11: LevelDef = {
  id: 'two-lanterns', n: 11, title: 'Two Lanterns', year: 'Ebba is sixty. Flora is thirty.', palette: 'maple', seed: 77,
  terrain(t) { t.land(home, 18, 1.2); },
  moon: { at: go(home, 90, 80) }, hearth: go(home, 200, 3), walkers: [{ id: 'ebba', at: home, age: 'child' }], lamps: [{ id: 'a', at: go(home, 90, 5) }],
  beats: [], solution: [{ call: 'a', wait: 20 }],
};
