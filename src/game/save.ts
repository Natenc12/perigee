// What is remembered between visits. Every field is looked at before it is believed: a save from another version, or one that somebody has been at with an editor,
// costs at most the field that is wrong, never the game.
import { DEFAULTS, Progress, Settings } from './api.ts';
import { FIRSTS } from './firsts.ts';
const KEY = 'perigee.v1';
export interface Save { settings: Settings; progress: Progress }
export const fresh = (): Progress => ({ unlocked: 0, done: {}, finished: false, last: 0, told: [] });
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, or: number, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or);
const one = <T>(v: unknown, of: readonly T[], or: T): T => (of.includes(v as T) ? (v as T) : or);
export function clean(raw: unknown, levels = 13): Save {
  const s = obj(raw), a = obj(s.settings), p = obj(s.progress), D = DEFAULTS, done: Progress['done'] = {}, top = levels - 1;
  for (const [k, v] of Object.entries(obj(p.done))) if (v && typeof v === 'object') { const d = obj(v); done[k] = { secs: num(d.secs, 0, 0, 1e7), douses: Math.round(num(d.douses, 0, 0, 1e5)), swims: Math.round(num(d.swims, 0, 0, 1e5)) }; }
  return {
    settings: { music: num(a.music, D.music, 0, 1), sound: num(a.sound, D.sound, 0, 1), quality: one(a.quality, ['auto', 'high', 'medium', 'low'] as const, D.quality), text: one(a.text, ['normal', 'large'] as const, D.text), motion: one(a.motion, ['full', 'calm'] as const, D.motion), rings: one(a.rings, ['dragging', 'always', 'never'] as const, D.rings), hints: one(a.hints, [true, false], D.hints) },
    progress: { unlocked: Math.round(num(p.unlocked, 0, 0, top)), done, finished: p.finished === true, last: Math.round(num(p.last, 0, 0, top)), told: FIRSTS.filter((f) => Array.isArray(p.told) && p.told.includes(f)) },
  };
}
export function loadSave(): Save { let raw: unknown = null; try { raw = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* not ours, or not JSON */ } return clean(raw); }
export function store(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: the game simply forgets */ } }
export function hasSave() { try { return localStorage.getItem(KEY) !== null; } catch { return false; } }
/** Set the save aside (a copy stays under another name) and begin as on the first day. */
export function forget() { try { const s = localStorage.getItem(KEY); if (s !== null) localStorage.setItem(KEY + '.old', s); localStorage.removeItem(KEY); } catch { /* there was nothing to forget */ } }
