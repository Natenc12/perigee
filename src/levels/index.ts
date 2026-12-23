import type { LevelDef } from '../sim/types.ts';
import { L01 } from './l01.ts';
export const LEVELS: LevelDef[] = [L01];
export const levelById = (id: string) => LEVELS.find((l) => l.id === id);
