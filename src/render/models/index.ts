import { Mesh } from '../kit.ts';
import { BASICS } from './basics.ts';
import { CAST } from './cast.ts';
import { PROPS } from './props.ts';
/** kind → builder. Built lazily, once. Later spreads win. */
export const MODELS: Record<string, () => Mesh> = { ...BASICS, ...PROPS, ...CAST };
