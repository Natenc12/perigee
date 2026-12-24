// Plays a chapter from its script. Used by the test-suite, by authors, and by the in-game hint moon.
import { R, cellAt } from '../core/grid.ts';
import { V3, angle, DEG, toLL } from '../core/math.ts';
import type { BotStep, LevelDef } from './types.ts';
import { STEP, World } from './world.ts';

export interface BotResult { ok: boolean; time: number; failedAt?: number; why?: string; log: string[]; world: World }
const f = (p: ArrayLike<number>) => toLL(p).map((x) => x.toFixed(0)).join(',');

export function check(w: World, cond: string): boolean {
  const [k, v = ''] = [cond.split(':')[0], cond.slice(cond.indexOf(':') + 1)];
  const [id, arg] = v.split(' '), who = w.walkers.find((x) => x.id === id) ?? w.walkers[0];
  switch (k) {
    case 'lit': return !!w.lamps.find((l) => l.id === v)?.lit;
    case 'complete': return w.complete;
    case 'dry': return w.water.depthAt(w.entityAt(v)!) < 0.05;                    // dry:<entity>
    case 'afloat': return !!w.boats.find((b) => b.id === v)?.afloat;
    case 'free': return !!w.whales.find((b) => b.id === v && !b.stranded);
    case 'aboard': return !!who.vessel;                                            // aboard:<walker>
    case 'ashore': return !who.vessel && who.state !== 'hop' && who.state !== 'swim';
    case 'open': return !!w.blooms.find((b) => b.id === v)?.solid || !!w.sluices.find((s) => s.id === v && s.k === 1);
    case 'idle': return ['idle', 'wait'].includes(who.state) && !who.goal;         // idle:<walker>
    case 'near': { const p = w.entityAt(arg); return !!p && angle(who.pos, p) * R < 1.6; } // near:<walker> <entity>
    case 'on': return !!w.rafts.find((r) => r.id === arg)?.cells.includes(cellAt(who.pos)); // on:<walker> <raft>: near it may still be the bank
    case 'whale': { const h = w.whales[0], p = w.entityAt(v); return !!p && angle(h.at, p) * R < 3; } // whale:<entity>
    case 'event': return w.has(cond);
    case 'flame': return who.flame;
    default: throw new Error('unknown condition ' + cond);
  }
}

export function play(def: LevelDef, steps: BotStep[] = def.solution, opt: { verbose?: boolean; limit?: number; onStep?: (w: World) => void } = {}): BotResult {
  const w = new World(def), log: string[] = [], limit = opt.limit ?? 900;
  const say = (s: string) => { const l = `[${w.t.toFixed(1)}s] ${s}`; log.push(l); if (opt.verbose) console.log(l); };
  const tick = (secs: number, until?: () => boolean) => {
    const end = w.t + secs;
    while (w.t < end) {
      if (until?.()) return true; if (w.t > limit) return false;
      w.step(); opt.onStep?.(w);
      for (const e of w.events) if (!['step', 'say', 'hint', 'look', 'call', 'breach'].includes(e.type)) say(`· ${e.type} ${'id' in e ? e.id : 'who' in e ? e.who : ''} ${'at' in e ? '@' + f(e.at) : ''}${'n' in e ? ' ' + e.n : ''}`);
      w.events.length = 0;
    }
    return until ? until() : true;
  };
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]; let ok = true;
    if ('moon' in s) { say(`moon → ${f(s.moon)}`); w.steer(s.moon); ok = tick(20, () => w.complete || angle(w.moon.dir, s.moon) < 0.5 * DEG); tick(s.settle ?? 1.5); }
    else if ('near' in s && typeof s.near === 'number') { say(`near → ${s.near}`); w.setNear(s.near); tick(s.settle ?? 2); }
    else if ('call' in s) { say(`call ${s.who ?? w.walkers[0].id} → ${typeof s.call === 'string' ? s.call : f(s.call)}`); w.call(s.call, s.who); const who = w.walkers.find((x) => x.id === (s.who ?? w.walkers[w.active].id))!; if (s.wait) ok = tick(s.wait, () => !who.goal && who.state !== 'light'); }
    else if ('until' in s) ok = tick(s.max, () => check(w, s.until));
    else if ('wait' in s) tick(s.wait as number);
    if (!ok) { const why = `step ${i} ${JSON.stringify(s)} timed out; ` + w.walkers.map((x) => `${x.id} ${x.state}@${f(x.pos)} goal=${x.goal?.target ?? (x.goal ? f(x.goal.at) : '-')} flame=${x.flame} vessel=${x.vessel}`).join(' | '); say('FAIL ' + why); return { ok: false, time: w.t, failedAt: i, why, log, world: w }; }
  }
  const ok = w.complete || tick(6, () => w.complete);
  if (!ok) say('FAIL solution ran out before chapter completed; lit ' + w.litCount + '/' + w.lamps.length);
  return { ok, time: w.t, why: ok ? undefined : 'incomplete', log, world: w };
}
export { STEP };
