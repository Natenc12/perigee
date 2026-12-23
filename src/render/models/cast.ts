// Everything that moves or is moved, as kinds for the batches. See cast-figures (people), cast-things (what they use), cast-whale.
import { Mesh } from '../kit.ts';
import { FIGURES } from './cast-figures.ts';
import { THINGS } from './cast-things.ts';
import { WHALE_PARTS } from './cast-whale.ts';
export const CAST: Record<string, () => Mesh> = { ...FIGURES, ...THINGS, ...WHALE_PARTS };
