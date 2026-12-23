import { Mesh } from '../kit.ts';
import { BASICS } from './basics.ts';
export const MODELS: Record<string, () => Mesh> = { ...BASICS };
