// Everything that stands still in PERIGEE. Kinds in DESIGN.md's vocabulary plus numbered variants (`house_1`, `rock_2` …) that dress.ts picks between.
import type { Mesh } from '../kit.ts';
import { BUILDINGS } from './props-buildings.ts';
import { FLORA } from './props-flora.ts';
import { LIFE } from './props-life.ts';
import { SHORE } from './props-shore.ts';
import { STONE } from './props-stone.ts';
export const PROPS: Record<string, () => Mesh> = { ...BUILDINGS, ...STONE, ...FLORA, ...SHORE, ...LIFE };
/** Chimney mouths in model space, for whoever makes the smoke; and the heart of the lighthouse's lantern room. */
export const SMOKE: Record<string, [number, number, number]> = { house: [0.264, 1.19, -0.06], house_1: [-0.216, 1.15, 0.025], house_2: [-0.016, 1.35, -0.19], hut: [0.194, 0.79, -0.08], longhouse: [-0.42, 1.29, 0], lighthouse: [0.59, 0.79, -0.1] };
export const LANTERN_ROOM: [number, number, number] = [0.013, 2.09, 0];
