// What a player is told once in their life, whichever chapter it first happens in: that her light has gone out, and what she does about it; and that without it she goes for fire before she goes to any lamp.
// A chapter that has words of its own for either has the first right to it. Never both in one chapter; and it counts as told when it has been up long enough to be read.
import type { LevelDef } from '../sim/types.ts';
import type { Walker, World } from '../sim/world.ts';

export type First = 'out' | 'fetch';
/** (all that a save may say) */
export const FIRSTS: readonly First[] = ['out', 'fetch'];
const OF: Record<First, string> = { out: 'event:lantern-out', fetch: 'event:fetch' };
/** What the chapter itself has to say about these. */
const own = (d: LevelDef, f: First) => d.beats.some((b) => (b.say || b.hint) && b.on.split('|').includes(OF[f]));

/** Whoever stands there without a light, and the first of these that nobody has told the player yet. `late`: the same, for when she has fire again before anybody could say it (the moon was speaking): what they have seen her do wants explaining all the more. */
export function first(w: World, told: readonly string[]): { id: First; who: Walker; text: string; late: string } | null {
  const b = w.walkers.find((x) => !x.flame && !x.vessel && x.state !== 'swim'); if (!b) return null; const name = w.walkers.length > 1 ? `${b.id[0].toUpperCase()}${b.id.slice(1)}’s` : 'Her';
  if (!told.includes('out') && w.has(OF.out) && !own(w.def, 'out')) return { id: 'out', who: b, text: `${name} light has gone out. She has to fetch fire.`, late: `${name} light had gone out. She went back for fire.` };
  if (!told.includes('fetch') && b.goal?.then && w.has(OF.fetch) && !own(w.def, 'fetch') && !own(w.def, 'out')) return { id: 'fetch', who: b, text: `${name} lantern is out, so she goes for fire first.`, late: `${name} lantern was out, so she went for fire first.` };
  return null;
}
/** What this chapter has said in its own words since. */
export const heard = (w: World, hints: boolean): First[] => FIRSTS.filter((f) => w.has(OF[f]) && w.def.beats.some((b) => ((hints && b.hint) || /\blight\b/i.test(String(b.say ?? ''))) && b.on.split('|').includes(OF[f])));
