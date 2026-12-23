import { DEFAULTS, Progress, Settings } from './api.ts';
const KEY = 'perigee.v1';
export interface Save { settings: Settings; progress: Progress }
export const fresh = (): Progress => ({ unlocked: 0, done: {}, finished: false, last: 0 });
export function loadSave(): Save {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { settings: { ...DEFAULTS, ...s.settings }, progress: { ...fresh(), ...s.progress } }; } catch { return { settings: { ...DEFAULTS }, progress: fresh() }; }
}
export function store(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: the game simply forgets */ } }
