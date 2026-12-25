// Proving grounds: one tiny planet per mechanic, played by bots. Run: node tools/mech.mjs [name]
// RULES: what the people on it may and may not do, one by one. node tools/mech.mjs rules
// errands(): anybody, set down anywhere and sent anywhere, in every chapter: does she ever walk on the spot? node tools/mech.mjs --errands [chapter ...] [--moons=4 --per=30 --seed=1]
// pod(): the whale, led into every corner he can get into: does he ever lie where he is while the moon is elsewhere, and can he always be led out again? node tools/mech.mjs --whale [chapter ...] [--turns=12 --wild=6 --seed=1]
// strand(): the hand goes wild at every step of the script: does anybody end where nothing leads on? node tools/mech.mjs --stranded [chapter ...] [--n=60 --seed=1 --scene=12] [--part=0/4]
// swing(): every chapter's sea under a hand that throws the moon about for two minutes. node tools/mech.mjs --sea [chapter ...] [--js] [--part=0/4]
import { CELLS, R, cellAt, cellDir, cellsWithin, grid } from '../src/core/grid.ts';
import { DEG, angle, dot, go, ll, norm, rng, scale, turnToward } from '../src/core/math.ts';
import type { V3 } from '../src/core/math.ts';
import type { GameEvent, LevelDef } from '../src/sim/types.ts';
import { World } from '../src/sim/world.ts';
import { LEVELS } from '../src/levels/index.ts'; export { LEVELS };
import { check } from '../src/sim/bot.ts'; export { play } from '../src/sim/bot.ts'; export { initOcean } from '../src/sim/water.ts'; export * as M from '../src/core/math.ts';
const A = ll(0, 0), B = go(A, 90, 34);
const base = (o: Partial<LevelDef>): LevelDef => ({ id: 'x', n: 0, title: '', year: '', palette: 'prussian', seed: 3, terrain: (t) => { t.land(A, 11, 1.1, { wobble: 0.5 }).land(B, 11, 1.1, { wobble: 0.5 }); }, moon: { at: go(A, 0, 89) }, hearth: go(A, 200, 2), walkers: [{ id: 'ebba', at: A, age: 'woman' }], lamps: [{ id: 'b', at: go(B, 90, 2) }], beats: [], solution: [], ...o });
export const MECH: Record<string, LevelDef> = {
  boat: base({ boats: [{ id: 'boat', at: go(A, 90, 13) }], solution: [{ call: 'boat', wait: 12 }, { until: 'aboard:ebba', max: 5 }, { moon: go(A, 90, 17), settle: 1 }, { until: 'afloat:boat', max: 6 }, { call: 'b' }, { until: 'lit:b', max: 40 }] }),
  whale: base({ terrain: (t) => { t.land(A, 11, 1.1, { wobble: 0.5 }).land(B, 11, 1.1, { wobble: 0.5 }).basin(go(A, 0, 24), 7, -0.7, { rim: 0.1, rimWidth: 4 }); }, whales: [{ id: 'whale', at: go(A, 0, 24) }], pools: [{ at: go(A, 0, 24), r: 6, level: -0.5 }],
    solution: [{ wait: 2 }, { moon: go(A, 0, 26), settle: 2 }, { until: 'free:whale', max: 10 }, { moon: go(A, 60, 24), settle: 5 }, { call: 'whale' }, { moon: go(A, 80, 17), settle: 4 }, { until: 'aboard:ebba', max: 25 }, { call: 'b' }, { moon: go(B, 265, 10), settle: 3 }, { until: 'lit:b', max: 40 }] }),
  bloom: base({ terrain: (t) => { t.mesa(A, 9, 1.3, { cliff: 1.5 }).mesa(go(A, 90, 26), 9, 1.3, { cliff: 1.5 }); }, lamps: [{ id: 'b', at: go(A, 90, 30) }], blooms: [{ id: 'vine', from: go(A, 90, 8), to: go(A, 90, 18), w: 3 }], solution: [{ call: 'b' }, { wait: 5 }, { moon: go(A, 90, 40), settle: 2 }, { until: 'lit:b', max: 25 }] }),
  raft: base({ terrain: (t) => { t.mesa(A, 9, 0.5, { cliff: 1.5 }).mesa(go(A, 90, 26), 9, 0.5, { cliff: 1.5 }); }, lamps: [{ id: 'b', at: go(A, 90, 30), h: 1 }], rafts: [{ id: 'raft', at: go(A, 90, 9.4), to: go(A, 90, 16.6), r: 1.6 }], solution: [{ call: 'b' }, { wait: 6 }, { moon: go(A, 90, 45), settle: 2 }, { until: 'lit:b', max: 30 }] }),
  sluice: base({ terrain: (t) => { t.land(A, 16, 1.2, { wobble: 0.5, top: 0.7 }).basin(go(A, 90, 6), 4, 0.1).trench([go(A, 90, 8), go(A, 90, 22)], 2.6, 0.1); t.land(B, 11, 1.1, { wobble: 0.5 }); }, pools: [{ at: go(A, 90, 6), r: 4, level: 0.7 }], sluices: [{ id: 'gate', at: go(A, 60, 10), from: go(go(A, 90, 10.5), 0, 2.2), to: go(go(A, 90, 10.5), 180, 2.2), closed: 1.2, openH: 0.1 }], lamps: [{ id: 'b', at: go(A, 270, 3) }], solution: [{ wait: 1 }, { call: 'gate', wait: 14 }, { wait: 3 }, { call: 'b', wait: 15 }] }),
  ice: base({ ice: { angle: 78 }, palette: 'ice', moon: { at: go(A, 270, 60) }, solution: [{ call: 'b' }, { wait: 5 }, { moon: go(A, 270, 95), settle: 5 }, { until: 'lit:b', max: 40 }] }),
  noon: base({ palette: 'noon', terrain: (t) => { t.land(A, 30, 1.4, { wobble: 1, top: 0.8 }); }, moon: { at: go(A, 0, 60) }, sun: { at: A, scorch: true, amp: 0.3, shade: [{ at: go(A, 270, 14), r: 3 }, { at: go(A, 90, 14), r: 3 }] }, walkers: [{ id: 'ebba', at: go(A, 270, 14), age: 'elder' }], hearth: undefined, lamps: [{ id: 'b', at: go(A, 90, 14) }],
    solution: [{ call: 'b' }, { wait: 3 }, { moon: go(A, 270, 8), settle: 1 }, { wait: 1 }, ...[6, 4, 2, 0, -2, -4, -6, -8].flatMap((x) => [{ moon: go(A, 270, x), settle: 0.9 }]), { until: 'lit:b', max: 20 }] }),
  near: base({ moon: { at: go(A, 0, 89), range: [0, 1] }, terrain: (t) => { t.land(A, 11, 1.1, { wobble: 0.5 }).land(B, 11, 1.1, { wobble: 0.5 }).bar([go(A, 90, 9), go(B, 270, 9)], 4, -0.52); }, solution: [{ call: 'b' }, { wait: 6 }, { near: 1, settle: 3 }, { until: 'lit:b', max: 30 }] }),
};

/** The open sea, how rough: the worst step from a cell to the mean of its four neighbours, all of them open water; highest surface, deepest water, fastest. */
export function rough(w: World) {
  const { d, bed, open, speed } = w.water, nb = grid().nb; let worst = 0, hi = -9, deep = 0, fast = 0, sum = 0;
  for (let c = 0; c < CELLS; c++) {
    sum += d[c]; if (!open[c] || d[c] < 0.05) continue; const z = bed[c] + d[c]; if (z > hi) hi = z; if (d[c] > deep) deep = d[c]; if (speed[c] > fast) fast = speed[c];
    let q = 0, k = 0; for (; k < 4; k++) { const x = nb[c * 4 + k]; if (!open[x] || d[x] < 0.05) break; q += bed[x] + d[x]; } if (k === 4) worst = Math.max(worst, Math.abs(q / 4 - z));
  }
  return { worst, hi, deep, fast, sound: Number.isFinite(sum) };
}
/** Two minutes of a hand that throws the moon about, then twenty seconds of peace. A sea that heaps itself up feeds on its own height and never lies down again: a step of more than about 1.2 between neighbours is the beginning of that. */
export function swing(def: LevelDef, secs = 120, seed = 1): { ok: boolean; said: string } {
  const w = new World(def), r = rng(seed * 991 + def.n), v0 = w.water.measure(); let next = 0, worst = 0, hi = -9, deep = 0, sound = true;
  const any = (): V3 => { const y = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - y * y); return [q * Math.cos(a), y, q * Math.sin(a)]; }, run = () => { w.step(); w.events.length = 0; };
  for (let i = 0; i < secs * 60; i++) {
    if (w.t >= next) { const k = r(); w.steer(k < 0.6 ? any() : k < 0.8 ? go(w.moon.dir, r() * 360, 20 + r() * 40) : scale(w.moon.dir, -1)); if (def.moon.range) w.setNear(r() < 0.6 ? 1 : r()); next = w.t + (r() < 0.5 ? 0.3 + r() * 1.5 : 2 + r() * 8); }
    run(); if (i % 15 === 0) { const q = rough(w); worst = Math.max(worst, q.worst); hi = Math.max(hi, q.hi); deep = Math.max(deep, q.deep); sound &&= q.sound; }
  }
  // And one that has been heaped up already, house-high, from cell to cell, has to lie down by itself.
  const { d, open } = w.water; for (let c = 0; c < CELLS; c++) if (open[c] && d[c] > 1) d[c] *= r() < 0.5 ? 0.2 : 1.8; const heaped = rough(w).worst; w.steer(w.moon.dir); const v1 = w.water.measure(); for (let i = 0; i < 20 * 60; i++) run(); const q = rough(w), lost = Math.abs(w.water.measure() - v1) / v1; w.dispose();
  const ok = sound && q.sound && worst < 1.2 && hi < 3 && deep < 5.5 && q.worst < 0.03 && q.fast < 0.12 && lost < 1e-3;
  return { ok, said: `swinging: step ${worst.toFixed(2)}, surface ${hi.toFixed(2)}, depth ${deep.toFixed(2)} | heaped to ${heaped.toFixed(1)}, 20 s later: step ${q.worst.toFixed(4)}, speed ${q.fast.toFixed(3)} | water lost ${(lost * 100).toFixed(3)}% of ${v0.toFixed(0)}` };
}

/** Under some moon, with the gates and lamps in any state and the sea brought to a stand, she is put down on dry ground and sent to a thing or to bare ground, again and again. Waiting is an answer; walking for four seconds within half a pace of one spot is not. */
export function errands(def: LevelDef, moons = 4, per = 30, seed = 1): { ok: boolean; said: string } {
  const q = rng(seed * 131 + def.n), bad: string[] = []; let tries = 0, done = 0, wait = 0, longest = 0; const any = (): V3 => { const y = q() * 2 - 1, a = q() * 6.283, s = Math.sqrt(1 - y * y); return [s * Math.cos(a), y, s * Math.sin(a)]; };
  for (let m = 0; m < moons; m++) {
    const w = new World({ ...def, beats: [] }), r = w.moon.range, step = () => { w.step(); w.events.length = 0; }, go1 = (s: number) => { for (let i = 0; i < s * 60; i++) step(); }; w.moon.near = w.moon.nearTarget = r[0] + q() * (r[1] - r[0]);
    if (q() < 0.5) { w.steer(any()); go1(12); } for (const x of w.sluices) if (q() < 0.5) x.open = !x.open; w.steer(any()); go1(24); w.water.step = () => {};
    const ids = [...w.lamps, ...w.sluices, ...w.boats].map((x) => x.id).concat(w.hearth ? 'hearth' : []), dry = (p: V3) => { for (let z = 0; z < 400; z++) { const k = 0.06 + q() * 1.8, c = cellAt(norm([p[0] + (q() - 0.5) * k, p[1] + (q() - 0.5) * k, p[2] + (q() - 0.5) * k])); if (!w.block[c] && w.wetAt(c) < 0.02 && !w.sunlit(cellDir(c))) return c; } return -1; };
    for (let i = 0; i < per; i++) {
      const e = w.walkers[Math.floor(q() * w.walkers.length)], id = ids[Math.floor(q() * ids.length)], c = dry(w.entityAt(id)!), g = q() < 0.3 ? dry(w.entityAt(id)!) : -1; if (c < 0) continue; const to = g < 0 ? id : cellDir(g);
      for (const l of w.lamps) l.lit = q() < 0.4; for (const v of [...w.boats, ...w.whales]) v.rider = null; w.complete = false; for (const o of w.walkers) Object.assign(o, { vessel: null, goal: null, doing: null, path: [], pi: 0, state: 'idle', t: 0, on: -1 }); e.pos = cellDir(c); e.alt = w.floorAt(c); e.flame = q() < 0.8; w.active = w.walkers.indexOf(e);
      w.call(to, e.id); if (!e.goal) continue; tries++; let at = e.pos, t = w.t, worst = 0, spot = at; const t0 = w.t; while (e.goal && w.t - t0 < 45 && !(e.state === 'wait' && e.t > 8)) { step(); if (e.state !== 'walk' || far(at, e.pos) > 0.6) { at = e.pos; t = w.t; } if (w.t - t > worst) { worst = w.t - t; spot = at; } }
      const L = (p: V3) => [Math.asin(p[1]) * 57.296, Math.atan2(p[0], p[2]) * 57.296].map((x) => x.toFixed(1)).join(); longest = Math.max(longest, worst); if (!e.goal) done++; else if (e.state === 'wait') wait++; if (worst > 4) bad.push(`${e.id} from ${L(cellDir(c))} to ${g < 0 ? id : L(cellDir(g))}: ${worst.toFixed(0)} s on the spot at ${L(spot)} (moon ${L(w.moon.dir)})`);
    }
    w.dispose();
  }
  return { ok: !bad.length, said: `${tries} errands: ${done} done, ${wait} waiting for the sea, ${tries - done - wait} under way after 45 s; longest on one spot ${longest.toFixed(1)} s` + bad.map((b) => '\n       ' + b).join('') };
}

/** The whale is led at every lamp from `turns` sides, with the moon held over the land behind it, and then `wild` times about at random with somebody sending her here and there; and after each of these he is led off to the open sea, once with the moon a little way ahead of him down the middle of the water, and once by putting her there and waiting.
 *  Afloat, with a way to go, he must not lie still for five seconds; and he has to come. (Aground is an answer: he says so, and the moon has to come back for him. So is a harbour that has fallen shut.) */
export function pod(def: LevelDef, turns = 12, wild = 6, seed = 1): { ok: boolean; said: string } {
  const w = new World({ ...def, beats: [] }), h = w.whales[0], e = w.walkers[0], q = rng(seed * 77 + 3), G = grid(), bad: string[] = [], n = { led: 0, sent: 0, came: 0, aground: 0, shut: 0 }; if (!h) return { ok: true, said: 'no whale' };
  const crest = w.sea + w.amp - 0.02, high = (c: number) => crest - w.ground[c], swims = (c: number) => high(c) > 0.62, deep = (p: V3) => high(cellAt(p)) > 1.3, L = (p: V3) => [Math.asin(p[1]) * 57.296, Math.atan2(p[0], p[2]) * 57.296].map((x) => x.toFixed(0)).join(), D = (a: V3, b: V3) => angle(a, b) / DEG;
  let what = '', at = h.at, t0 = 0, worst = 0; /** He is afloat and has somewhere to go. */ const eager = () => !h.stranded && h.path.length > 1 && far(cellDir(h.path[h.path.length - 1]), h.at) > 1.6;
  const secs = (s: number, until?: () => boolean) => { for (let i = 0; i < s * 60; i++) { if (i % 10 === 0 && until?.()) return true; w.step(); w.events.length = 0; w.complete = false; if (!eager() || far(at, h.at) > 0.5) { at = h.at; t0 = w.t; } if (w.t - t0 > worst) worst = w.t - t0; if (w.t - t0 > 5) { bad.push(`${what}: he lies at ${L(h.at)} with the moon at ${L(w.moon.dir)}`); t0 = w.t; } } return !!until?.(); };
  /** The way by water, as the highest calm tide has it. */ const channel = (a: V3, b: V3) => { const z = cellAt(b), from = new Int32Array(CELLS).fill(-2), o = [z]; from[z] = -1; const c0 = cellAt(a); for (let i = 0; i < o.length; i++) { const c = o[i]; if (c === c0) break; for (let k = 0; k < 8; k++) { const x = G.nb8[c * 8 + k]; if (x >= 0 && from[x] === -2 && (swims(x) || far(cellDir(x), a) < 1)) { from[x] = c; o.push(x); } } } const P: number[] = []; for (let c = from[c0] === -2 ? -1 : c0; c >= 0; c = from[c]) P.push(c); return P; };
  const open = (near: V3): V3 => { for (;;) { const p = go(near, q() * 360, 24 + q() * 20); if (deep(p) && deep(go(p, 0, 4)) && deep(go(p, 180, 4)) && deep(go(p, 90, 4)) && deep(go(p, 270, 4))) return p; } };
  const away = () => {
    const from = h.at, T = open(from), F = [h.at, h.dir, w.moon.dir] as V3[], here = L(from); for (const how of ['led', 'sent'] as const) {
      if (how === 'sent') { h.at = F[0]; h.dir = F[1]; h.v = 0; h.path = []; w.steer(F[2]); w.moon.dir = F[2]; secs(5); } what = `${how} from ${here} to ${L(T)}`; n[how]++;
      if (how === 'led') { w.steer(h.at); secs(4); const P = channel(h.at, T); let i = 0; if (!P.length) { bad.push(what + ': no way at all'); continue; } if (!secs(8 + P.length / 4, () => { while (i < P.length - 1 && D(cellDir(P[i + 1]), h.at) <= D(cellDir(P[i]), h.at) + 0.01) i++; let best = i; for (let k = i; k < Math.min(P.length, i + 14); k++) if (D(cellDir(P[k]), h.at) < D(cellDir(P[best]), h.at)) best = k; i = best; w.steer(cellDir(P[Math.min(P.length - 1, i + 9)])); return D(h.at, T) < 7; })) bad.push(`${what}: after ${(8 + P.length / 4).toFixed(0)} s he is at ${L(h.at)}, ${h.stranded ? 'aground' : 'afloat'}`); continue; }
      w.steer(h.at); secs(3); w.steer(T); if (secs(22, () => D(h.at, T) < 7)) n.came++; else if (h.stranded) n.aground++; else if (!eager() && channelNow(h.at, T)) n.shut++; else bad.push(`${what}: he is at ${L(h.at)}`);
    }
  };
  /** Is he shut in by low water? */ const channelNow = (a: V3, b: V3) => { const c0 = cellAt(a), z = cellAt(b), seen = new Uint8Array(CELLS), o = [c0]; seen[c0] = 1; for (let i = 0; i < o.length; i++) for (let k = 0; k < 4; k++) { const x = G.nb[o[i] * 4 + k]; if (!seen[x] && w.water.d[x] > 0.5) { seen[x] = 1; o.push(x); } } return !seen[z] && (o.length > 40 || w.water.d[c0] < 0.5 /* (or in a hollow no deeper than himself) */); };
  h.freed = true; for (const l of w.lamps) l.lit = true;
  for (const l of w.lamps) for (let i = 0; i < turns; i++) {
    const b = ((i + q()) * 360) / turns; let d = 36; while (d > 8 && !deep(go(l.at, b, d))) d--; h.at = go(l.at, b, d); h.dir = norm(go(h.at, b + 180, 90)); h.stranded = false; h.v = 0; h.path = []; e.vessel = h.rider = null; if (q() < 0.5) { h.rider = e.id; e.vessel = h.id; } const m = go(l.at, b, d + 8); w.moon.dir = m; w.steer(m); what = 'to ' + l.id; secs(3); w.steer(go(l.at, b + (q() - 0.5) * 60, q() * Math.min(18, d))); secs(9); away();
  }
  for (let i = 0; i < wild; i++) { what = 'about'; for (let k = 0; k < 14; k++) { const l = w.lamps[Math.floor(q() * w.lamps.length)], near = q(); w.steer(near < 0.5 ? go(h.at, q() * 360, q() * 40) : near < 0.85 ? go(l.at, q() * 360, q() * 24) : h.at); if (q() < 0.3) w.call(h.id); else if (e.vessel && q() < 0.4) w.call(l.id); secs(0.7 + q() * 6); } away(); }
  w.dispose(); return { ok: !bad.length, said: `led off ${n.led} times: ${n.led - bad.filter((b) => b.startsWith('led') && b.includes('after')).length} came; sent for ${n.sent} times: ${n.came} came, ${n.aground} ran aground, ${n.shut} shut in by low water; longest still with somewhere to go ${worst.toFixed(1)} s` + bad.map((b) => '\n       ' + b).join('') };
}

/** Everything in a world that moves, put away, and set back again as often as it is wanted. */
const KEPT = ['t', 'steps', 'moon', 'sun', 'walkers', 'lamps', 'boats', 'rafts', 'blooms', 'sluices', 'whales', 'complete', 'completeT', 'idle', 'active', 'still', 'frozenCount', 'last', 'happened', 'when', 'ends', 'told'], FIELDS = ['deck', 'dyn', 'cold', 'born'];
export function keep(w: World) {
  const o = w as unknown as Record<string, unknown>, W = w.water as unknown as { x: { memory: WebAssembly.Memory } | null } & Record<string, Float32Array>, mem = W.x ? new Uint8Array(W.x.memory.buffer).slice() : null, sea = ['bed', 'd', 'eta', 'surf', 'speed', 'foam', 'vel', 'open'].map((k) => [k, mem ? null : W[k].slice()] as const), was = structuredClone(Object.fromEntries(KEPT.filter((k) => k !== 'ends').map((k) => [k, o[k]]))) as Record<string, unknown>, F = FIELDS.map((k) => (o[k] as Float32Array).slice());
  return () => {
    const now = structuredClone(was); for (const k in now) if (Array.isArray(now[k]) && k !== 'last') { const L = o[k] as object[]; L.length = (now[k] as object[]).length; (now[k] as object[]).forEach((x, i) => { L[i] = Object.assign(L[i], x); }); } else o[k] = now[k];
    if (mem) new Uint8Array(W.x!.memory.buffer).set(mem); else for (const [k, a] of sea) W[k].set(a!); FIELDS.forEach((k, i) => (o[k] as Float32Array).set(F[i])); for (const k of ['ways', 'toils', 'ends']) (o[k] as Map<unknown, unknown>).clear(); w.events.length = 0;
  };
}
/** The script is played, and from every step of it the hand goes wild: with lamps burning or dark as it comes, the moon is thrown somewhere and nobody told anything; or it is thrown about while they are sent here and there. Then each of them in turn has to get on from where that has left her:
 *  to the hearth, or to a lamp that she could not walk to before, by whatever carries her, under sixty moons at the most. Whoever does not is marooned. */
export function strand(def: LevelDef, n = 60, seed = 1, only = -1): { ok: boolean; said: string } {
  let q = rng(1); const w = new World({ ...def, beats: [] }), any = (): V3 => { const y = q() * 2 - 1, a = q() * 6.283, s = Math.sqrt(1 - y * y); return [s * Math.cos(a), y, s * Math.sin(a)]; }, L = (p: V3) => [Math.asin(p[1]) * 57.296, Math.atan2(p[0], p[2]) * 57.296].map((x) => x.toFixed(0)).join(), one = <T,>(a: T[]) => a[Math.floor(q() * a.length)];
  const secs = (s: number, until?: () => boolean, each?: () => void) => { for (let i = 0; i < s * 60; i++) { if (i % 15 === 0 && until?.()) return true; each?.(); w.step(); w.events.length = 0; w.complete = false; w.completeT = 0; } return !!until?.(); };
  const scenes: (() => void)[] = [], bad: string[] = [], range = w.moon.range, script = def.solution.flatMap((s) => ('moon' in s ? [s.moon] : [])); let once = 0, tries = 0, most = 0, boats = 0;
  for (const s of def.solution) { // (played as in bot.ts; that the script itself comes to its end is playtest's business)
    if ('moon' in s) { w.steer(s.moon); secs(20, () => angle(w.moon.dir, s.moon) < 0.01); secs(s.settle ?? 1.5); } else if ('near' in s && typeof s.near === 'number') { w.setNear(s.near); secs(s.settle ?? 2); } else if ('call' in s) { w.call(s.call, s.who); const x = w.walkers.find((y) => y.id === (s.who ?? w.walkers[0].id))!; if (s.wait) secs(s.wait, () => !x.goal && x.state !== 'light'); } else if ('until' in s) secs(s.max, () => (s.until === 'complete' ? true : check(w, s.until))); else secs((s as { wait: number }).wait);
    scenes.push(keep(w));
  }
  /** Sun, she and the moon in one line, a little ahead of her on her way: the shade that she can walk in. */ const lead = (e: World['walkers'][number]) => { const s = w.sun!.dir, p = e.path.length ? cellDir(e.path[Math.min(e.path.length - 1, e.pi + 5)]) : e.pos, a = Math.min(angle(p, s), 1.55); if (a > 0.01) w.steer(turnToward(s, p, Math.asin(Math.sin(a) / (w.moonR / R)))); else w.steer(s); };
  for (let i = 0; i < n; i++) {
    if (only >= 0 && i !== only) continue; q = rng(seed * 313 + def.n + i * 7919); const k = Math.floor(((i + q()) * scenes.length) / n), lits = w.lamps.map(() => q() < 0.5), quiet = q() < 0.5, T = Array.from({ length: quiet ? 1 : 3 + Math.floor(q() * 4) }, () => ({ m: q() < 0.7 ? any() : one(script) ?? any(), near: range[0] + q() * (range[1] - range[0]), t: quiet ? 25 : 2 + q() * 9, who: one(w.walkers).id, to: q() < 0.75 ? one([...w.lamps, ...w.boats, ...w.whales, ...w.sluices, ...(w.hearth ? [{ id: 'hearth' }] : [])]).id : any() }));
    scenes[k](); w.lamps.forEach((l, j) => { l.lit = lits[j]; l.t = -99; }); if (w.lamps.every((l) => l.lit)) w.lamps[i % w.lamps.length].lit = false; for (const t of T) { if (!quiet) w.call(t.to, t.who); w.steer(t.m); w.setNear(t.near); secs(t.t); } const after = keep(w);
    for (let j = 0; j < w.walkers.length; j++) {
      if (j) after(); const e = w.walkers[j], from = L(e.pos), places = () => [...(w.hearth ? [{ id: 'hearth', at: w.hearth }] : []), ...w.lamps], can = (at: V3) => !e.vessel && e.state !== 'swim' && w.canWalk(e, at); secs(8, () => e.state !== 'swim'); const had = new Set(places().filter((x) => can(x.at)).map((x) => x.id)); if (had.has('hearth')) { once++; continue; }
      const out = () => places().some((x) => !had.has(x.id) && can(x.at)); let m = 0; const near = (p: V3, d: number) => go(p, q() * 360, d); let free = false; if (e.vessel) boats++;
      for (; m < 60 && !free; m++) {
        const to = one([...places().filter((x) => !had.has(x.id) && !w.lamps.some((l) => l.id === x.id && !l.lit && w.saved(l))), ...(e.vessel || !w.boats.length ? [] : w.boats), ...(e.vessel || !w.whales.length ? [] : w.whales)]) ?? { id: 'hearth', at: e.pos }, mid = norm([0, 1, 2].map((x) => e.pos[x] + to.at[x] * 0.999) as V3), v = w.boats.find((b) => b.id === (e.vessel ?? to.id)) ?? w.whales.find((b) => b.id === (e.vessel ?? to.id)); w.call(to.id, e.id);
        const p = w.sun?.scorch && q() < 0.5 ? null : one([() => near(mid, 90), () => near(mid, 80), () => near(e.pos, 90), () => near(e.pos, q() * 30), () => near(to.at, q() * 30), () => near(v?.at ?? e.pos, q() * 12), () => one(script) ?? any(), any])(); if (p) w.steer(p); w.setNear(q() < 0.5 ? range[1] : range[0] + q() * (range[1] - range[0])); const moves = () => ['walk', 'swim', 'hop', 'light', 'crank'].includes(e.state) || (!!v && Math.abs(v.v) > 0.3);
        free = secs(9, out, p ? undefined : () => lead(e)) || secs(1, out); for (let t = 0; t < 30 && !free && moves(); t += 3) free = secs(3, out, p ? undefined : () => lead(e));
      }
      tries += m; most = Math.max(most, m); if (!free) bad.push(`scene ${i} (after step ${k}, ${quiet ? 'one throw' : T.length + ' throws'} to ${T.map((t) => L(t.m)).join(' ')}): ${e.id} at ${from}, now ${L(e.pos)}, ${e.vessel ? 'in ' + e.vessel : e.state}${w.boats.map((b) => `, ${b.id} at ${L(b.at)}`).join('')}, dark ${w.lamps.filter((l) => !l.lit).map((l) => l.id).join()}`);
    }
  }
  w.dispose(); return { ok: !bad.length, said: `${n} nights gone wild: ${once} could walk home from where they were, the others were away after ${(tries / Math.max(1, n * def.walkers.length - once)).toFixed(1)} moons, at the most ${most}; ${bad.length} marooned` + bad.map((b) => '\n       ' + b).join('') };
}

const run = (w: World, secs: number, each?: () => void) => { const ev: GameEvent[] = []; for (let i = 0; i < secs * 60; i++) { w.step(); each?.(); ev.push(...w.events); w.events.length = 0; } return ev; };
const said = (ev: GameEvent[]) => ev.flatMap((e) => (e.type === 'say' ? e.lines : [])), far = (a: V3, b: V3) => angle(a, b) * R, two: LevelDef['walkers'] = [{ id: 'ebba', at: go(A, 90, 3), age: 'woman' }, { id: 'flora', at: go(A, 270, 3), age: 'child' }];
/** Each returns what is wrong, or nothing. */
export const RULES: Record<string, () => string | false> = {
  'a lamp kept for the end is refused at once, and she stays': () => {
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }, { id: 'end', at: go(A, 180, 5), last: true, h: 3 }] })); run(w, 1); w.call('end'); const e = w.events.find((q) => q.type === 'refuse'); if (!e || w.walkers[0].goal) return 'no refusal, or she set out';
    if (!w.has('event:saving') || !w.has('event:refuse')) return 'no trigger'; w.call('x'); run(w, 8); w.call('end'); run(w, 8); return !w.complete && 'the end was never lit';
  },
  'another tap during the gesture lights nothing from afar': () => {
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }, { id: 'y', at: go(A, 180, 5), h: 3 }, { id: 'end', at: go(A, 90, 6), h: 3, last: true }] })); let d = 0; w.call('x'); run(w, 9, () => { if (w.lamps[1].lit && !d) d = far(w.walkers[0].pos, w.lamps[1].at); if (w.walkers[0].state === 'light' && w.walkers[0].t > 0.3 && !w.has('call:y')) w.call('y'); if (w.walkers[0].state === 'light') w.call('end'); });
    const [x, y, z] = w.lamps; return z.lit ? 'the last one is lit' : !x.lit ? 'the first is not lit' : !y.lit ? 'she forgot the second' : d > 0.7 && 'the second was lit from ' + d.toFixed(1);
  },
  'without fire she fetches it, and takes the first flame that comes in reach': () => {
    const w = new World(base({ walkers: two, lamps: [{ id: 'x', at: go(A, 180, 6), h: 3 }] })); w.call('x', 'flora'); run(w, 12); if (!w.has('event:fetch')) return 'no trigger'; if (!w.lamps[0].lit) return 'never lit';
    const v = new World(base({ walkers: two, hearth: undefined, lamps: [{ id: 'x', at: go(A, 180, 6), h: 3 }] })), [e, f] = v.walkers; e.flame = false; v.call('x', 'flora'); run(v, 10); if (!f.goal) return 'with no fire anywhere she gave the errand up'; e.flame = true; run(v, 12); return !v.lamps[0].lit && 'she did not go on when there was fire again';
  },
  'a lamp that has never burned she lights in passing and goes on, one that has gone out she leaves; and with nothing to do she lights whichever stands beside her': () => {
    const lamps = [{ id: 'mid', at: go(A, 0, 4), h: 3 }, { id: 'end', at: go(A, 0, 10), h: 3 }], w = new World(base({ walkers: [{ id: 'ebba', at: go(A, 180, 5), age: 'woman' }], lamps })), [mid, end] = w.lamps; w.call('end'); let turned = 0; run(w, 16, () => { if (mid.lit && !end.lit && !w.walkers[0].goal) turned++; }); if (!mid.lit) return 'she went past it'; if (turned || !end.lit) return 'she forgot where she was going';
    mid.lit = end.lit = false; w.call(go(A, 180, 5)); run(w, 14); if (mid.lit) return 'the one that had gone out was lit in passing'; w.call(go(go(A, 0, 4), 90, 4.6)); run(w, 14); if (!mid.lit) return 'she stands beside a dark one and does nothing';
    const v = new World(base({ walkers: [{ id: 'ebba', at: go(A, 0, 6.5), age: 'woman' }], lamps })); run(v, 6); return v.lamps[0].lit && 'nobody had sent her, and she lit the one beside her door';
  },
  'on her way to a place, or with nowhere to go, the sea puts her light out: she goes for fire by herself, and then on': () => {
    const at = go(A, 180, 5); for (const to of [at, null]) { const w = new World(base({ walkers: [{ id: 'ebba', at: go(A, 90, 5), age: 'woman' }], lamps: [{ id: 'x', at: go(A, 0, 9), h: 3 }] })), e = w.walkers[0]; run(w, 1); Object.assign(e, { flame: false, out: true }); if (to) { w.call(to); e.out = true; } run(w, 14); if (!e.flame) return `${to ? 'on her way' : 'standing about'} she stays in the dark`; if (to && far(e.pos, to) > 0.5) return 'she never got to where she was sent'; }
    return false;
  },
  'a wick under water is not lit': () => { const w = new World(base({ moon: { at: go(A, 90, 9.5) }, lamps: [{ id: 'x', at: go(A, 90, 10.6), h: 0.05 }] })); run(w, 4); w.call('x'); const ev = run(w, 12); return ev.some((e) => e.type === 'light') && w.lamps[0].t > 0 && !w.lamps[0].lit ? 'it was lit under water' : false; },
  'a dry boat says so, not more often than every twelve seconds': () => { const w = new World(base({ boats: [{ id: 'boat', at: go(A, 90, 8) }] })); run(w, 1); let n = 0; for (let k = 0; k < 10; k++) { w.call(k < 2 ? 'boat' : go(A, 90, 60)); n += w.events.concat(run(w, 2)).filter((e) => e.type === 'aground').length; } return !w.has('event:aground') ? 'never said' : n !== 2 && `said ${n} times in 20 s`; },
  'beats: a|b, unless, every, call:id': () => {
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }, { id: 'y', at: go(A, 180, 5), h: 3 }], beats: [{ on: 'lamp:nobody|call:x', say: 'one' }, { on: 'call:x', after: 9, unless: 'nothing|lamp:x', say: 'late' }, { on: 'call:x', after: 0.2, unless: 'lamp:x', say: 'early' }, { on: 'idle:4', every: 5, say: 'again' }, { on: 'call:y', every: 3, say: 'y' }] }));
    w.call('x'); const a = said(run(w, 12)).sort().join(); if (a !== 'again,again,early,one') return 'heard ' + a; w.call('y'); w.call('y'); const b = said(run(w, 2)); return b.join() !== 'y' && 'then heard ' + b.join();
  },
  'at the foot of a wall she is not beside the lamp on top of it: she goes round, or waits': () => {
    // A shelf that ends in a cliff right under the lamp, and a road up to it at the far side; or that road with a pit across it, and a raft lying deep in the pit; or no road.
    const top = go(A, 0, 7), foot = go(top, 40, 10), head = go(top, 40, 3), pit = go(top, 40, 6);
    for (const how of ['road', 'pit', 'none']) {
      const w = new World(base({ terrain: (t) => { t.land(A, 22, 0.5, { wobble: 0 }).pad(go(top, 0, 2.2), 3.2, 1.7, { edge: 0.6 }); if (how !== 'none') t.road([foot, head], 2.4, [0.5, 1.7], { edge: 0.8 }); if (how === 'pit') t.trench([go(pit, 130, 2.4), go(pit, 310, 2.4)], 2, -0.3, { edge: 0.5 }); }, rafts: how === 'pit' ? [{ id: 'raft', at: pit, r: 0.7 }] : [], walkers: [{ id: 'ebba', at: go(top, 180, 6), age: 'woman' }], lamps: [{ id: 'x', at: top, h: 9 }] })), e = w.walkers[0];
      w.call('x'); let at = e.pos, t = 0, worst = 0; run(w, 40, () => { if (e.state !== 'walk' || far(at, e.pos) > 0.6) { at = e.pos; t = w.t; } worst = Math.max(worst, w.t - t); }); if (worst > 3) return `${how}: ${worst.toFixed(0)} s on the spot`; if (w.lamps[0].lit !== (how === 'road')) return how + (how === 'road' ? ': she never got up there' : ': she lit it from below'); if (how !== 'road' && e.state !== 'wait') return `${how}: she is in state ${e.state}`;
    }
    return false;
  },
  'when it is over they walk off, sit down and look at the water': () => {
    const seat = go(A, 45, 7), sea = go(A, 45, 30), w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }], after: [{ to: seat, sit: true, face: sea }] })); w.call('x'); const ev = run(w, 16), e = w.walkers[0]; if (e.state !== 'sit' || !ev.some((q) => q.type === 'sit') || !w.has('event:sit')) return 'she is ' + e.state;
    return far(e.pos, seat) > 0.35 ? 'not there' : angle(e.dir, sea) > 1.57 && 'looks the other way';
  },
  'there is a bench: they sit down before it, each at her end': () => {
    const seat = go(A, 45, 7), sea = go(A, 45, 30); for (const [off, rot] of [[0, sea], [6, go(A, 225, 20)]] as [number, V3][]) {
      const w = new World(base({ walkers: two, props: [{ kind: 'bench', at: seat, rot, solid: 0.7 }], lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }], after: [{ to: go(seat, 100, off), sit: true, face: sea }, { who: 'flora', to: seat, sit: true }] })); w.call('x'); run(w, 18);
      for (const e of w.walkers) { const d = far(e.pos, seat), f = dot(e.dir, norm(rot.map((x, k) => x - seat[k]) as V3)); if (e.state !== 'sit') return `${e.id} is ${e.state}`; if (e.id === 'ebba' && off) continue; if (d > 0.9) return `${e.id} sits ${d.toFixed(2)} from the bench`; if (f < 0.8) return `${e.id} looks the wrong way`; }
    }
    return false;
  },
  'close under a wall, or on top of one, nobody trembles': () => {
    // A wall lower than she can climb down from, all round the compass so that the grid lies across it in every way; and a cliff beside it.
    const w = new World(base({ terrain: (t) => { t.land(A, 18, 0.8, { wobble: 0 }); for (let b = 0; b < 360; b += 45) t.wall([go(A, b, 4), go(A, b + 20, 9)], 0.5, 1.45); } })), e = w.walkers[0]; run(w, 0.1); w.water.step = () => {};
    for (let k = 0; k < 160; k++) { const b = Math.floor(k / 20) * 45, f = ((k % 20) + 0.5) / 20, c = cellAt(go(go(A, b + 20 * f, 4 + 5 * f), k * 90, 0.12 * (k % 4))); e.pos = go(cellDir(c), k * 47, 0.4 + 0.3 * (k % 3)); e.alt = w.floorAt(cellAt(e.pos)); run(w, 1); let p = e.pos, way = 0; run(w, 1, () => { way += far(p, e.pos); p = e.pos; }); if (way > 0.12) return `she moved ${way.toFixed(2)} in a second, standing still (${k})`; }
    return false;
  },
  'in the hand she is brisker, sent she is as she was; and a lamp kept back says so at once': () => {
    const t = (held: boolean) => { const w = new World(base({})); w.moon.held = held; w.steer(go(w.moon.dir, 90, 10)); let n = 0; while (angle(w.moon.dir, w.moon.target) > 0.01 && n < 600) { w.step(); n++; } return n; }, [a, b] = [t(true), t(false)]; if (a > b * 0.8) return `${a} steps held, ${b} sent`;
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5) }, { id: 'end', at: go(A, 180, 5), last: true }] })); return w.refuse('x') ? 'refused one that is free' : !w.refuse('end') || !w.events.some((e) => e.type === 'refuse' && e.target === 'end') ? 'no refusal' : !!w.walkers[0].goal && 'she set out';
  },
  'when all is lit they walk home at their ease, both of them; and where there is no dry way they go to the second place': () => {
    for (const dry of [true, false]) { const far = dry ? go(A, 180, 7) : B, w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }], after: [{ to: far, pace: 0.7 }, { join: { id: 'flora', at: A, age: 'child', speed: 0.8 }, to: go(far, 90, 2) }, { to: go(A, 90, 4), face: A }, { who: 'flora', to: go(A, 90, 6) }] })); w.call('x'); run(w, 9, () => w.complete); run(w, 3); if (dry && w.walkers.some((e) => e.v > 0.85)) return 'in a hurry'; run(w, 14); const to = dry ? [far, go(far, 90, 2)] : [go(A, 90, 4), go(A, 90, 6)], off = w.walkers.map((e, i) => (angle(e.pos, to[i]) * R).toFixed(2)); if (w.walkers.length !== 2 || off.some((d) => +d > 0.5)) return `${dry ? 'dry' : 'no way'}: they end ${off} from where they were to go`; }
    return false;
  },
  'led away slowly by a hand, she has been moved all the same; a thing is said once, and nobody is sent who is busy': () => {
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }, { id: 'y', at: go(A, 180, 6), h: 3 }], beats: [{ on: 'moved', say: 'moved' }, { on: 'lamp:x', after: 0.2, once: 'q', say: 'one' }, { on: 'call:x', after: 9, once: 'q', say: 'two' }, { on: 'call:x', after: 0.1, go: 'y' }, { on: 'lamp:x', after: 1, go: 'y' }] })); w.call('x'); let k = 0; const ev = run(w, 10, () => { w.moon.held = true; w.steer(go(w.moon.target, 90, 0.02)); if (w.walkers[0].goal?.target === 'y' && !w.lamps[0].lit) k++; });
    return said(ev).sort().join() !== 'moved,one' ? 'heard ' + said(ev).join() : k ? 'she was called away from the first' : !w.lamps[1].lit && 'she did not go on by herself';
  },
  'two of them do not stand in one another': () => { const w = new World(base({ walkers: two })); w.call(go(A, 0, 5), 'ebba'); w.call(go(A, 0, 5), 'flora'); run(w, 10); const d = far(w.walkers[0].pos, w.walkers[1].pos); return d < 0.3 && 'only ' + d.toFixed(2) + ' apart'; },
  'where only a boat goes, and it lies beside her, she takes it without being told; what carries her already is no errand': () => {
    const at = (o: Partial<LevelDef>) => new World(base({ boats: [{ id: 'boat', at: go(A, 90, 9.4) }], moon: { at: go(A, 90, 17) }, ...o })), w = at({}), e = w.walkers[0]; run(w, 6); w.call('b'); const ev = run(w, 4); if (!ev.some((q) => q.type === 'board')) return 'she never got in: ' + e.state;
    if (e.goal?.target !== 'b' || !e.vessel) return 'aboard, she has forgotten the lamp'; w.call('boat'); if (e.goal?.target !== 'b') return 'tapping the boat made her forget the lamp'; run(w, 30); if (!w.lamps[0].lit) return 'she never lit it';
    const v = at({ lamps: [{ id: 'b', at: go(A, 0, 6), h: 9 }] }); run(v, 4); v.call('b'); if (run(v, 12).some((q) => q.type === 'board') || !v.lamps[0].lit) return 'she took the boat to a lamp she could walk to';
    // …and to a lamp that stands on something solid, which nobody can stand on.
    const p = at({ props: [{ kind: 'pebbles', at: go(B, 90, 2), solid: 2.1 }] }); run(p, 6); p.call('b'); if (!run(p, 4).some((q) => q.type === 'board')) return 'a heap of stones under the lamp keeps her ashore';
    // On top of a pillar in the sea: no boat gets there either. She stays ashore.
    const u = at({ terrain: (t) => { t.land(A, 11, 1.1, { wobble: 0.5 }).pad(B, 6, 2.6, { edge: 0.4 }); } }); run(u, 4); u.call('b'); return run(u, 12).some((q) => q.type === 'board') && 'she set out for a place that no boat gets to';
  },
  'from a wheel she goes on to the lamp she was sent to before, with or without fire': () => {
    for (const flame of [true, false]) {
      const w = new World(base({ sluices: [{ id: 'gate', at: go(A, 60, 6), from: go(A, 20, 9), to: go(A, 25, 9), closed: 0.6, openH: 0.4, w: 1 }], moon: { at: go(A, 0, 89) }, lamps: [{ id: 'x', at: go(A, 270, 7), h: 9 }], walkers: [{ id: 'ebba', at: A, age: 'woman', flame }] })), e = w.walkers[0]; w.call('x'); run(w, 0.1); w.call('gate'); if (e.goal?.target !== 'gate') return 'she does not go to the wheel first';
      run(w, 20); if (!w.sluices[0].open) return 'the wheel was not turned'; if (!w.lamps[0].lit) return 'the lamp was forgotten'; run(w, 4); w.call('gate'); run(w, 10); if (e.goal) return 'with nothing before it, a wheel is the whole errand';
    }
    return false;
  },
  'a lamp for two: whoever is there first waits, and they light it together': () => {
    const w = new World(base({ walkers: two.map((x) => ({ ...x, flame: true })), lamps: [{ id: 'x', at: go(A, 0, 6), h: 9, both: true }] })), [e, f] = w.walkers; w.call('x', 'ebba'); run(w, 9); if (w.lamps[0].lit) return 'one of them lit it alone'; if (!w.has('event:company') || e.state !== 'wait') return 'she does not say that she is waiting';
    w.call('x', 'flora'); let near = 9; run(w, 9, () => { if (w.lamps[0].lit && near === 9) near = Math.max(far(e.pos, w.lamps[0].at), far(f.pos, w.lamps[0].at)); }); return !w.lamps[0].lit ? 'together they did not light it' : near > 0.95 && `one of them was ${near.toFixed(2)} away`;
  },
  'when it is over, somebody may come in and sit down beside her': () => {
    const seat = go(A, 45, 7), w = new World(base({ props: [{ kind: 'bench', at: seat, rot: go(A, 45, 30), solid: 0.7 }], lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }], after: [{ to: seat, sit: true }, { join: { id: 'flora', at: go(A, 200, 6), age: 'child' }, to: seat, sit: true }] })); w.call('x'); run(w, 0.5); if (w.walkers.length !== 1) return 'she is there from the start';
    run(w, 22); const [e, f] = w.walkers; return !f ? 'nobody came' : f.flame ? 'she carries fire' : e.state !== 'sit' || f.state !== 'sit' ? `they are ${e.state} and ${f.state}` : far(e.pos, f.pos) < 0.25 && 'they sit in one another';
  },
  'one ducking is one ducking; a jump over deep water ends on what she jumped to': () => {
    const w = new World(base({ terrain: (t) => { t.land(A, 14, -0.05, { wobble: 0, edge: 3 }); }, moon: { at: go(A, 0, 88) }, walkers: [{ id: 'ebba', at: A, age: 'woman' }] })); run(w, 2); let n = 0; const e = w.walkers[0], c = cellAt(e.pos), d = w.water.d, near = [...Array(8).keys()].map((k) => grid().nb8[c * 8 + k]); w.water.step = () => {}; w.steer(w.moon.dir);
    for (let k = 0; k < 4; k++) { for (const q of [cellAt(e.pos), ...near]) d[q] = 0.6; n += run(w, 0.4).filter((x) => x.type === 'swim').length; for (let q = 0; q < CELLS; q++) if (d[q] > 0.5 && angle(cellDir(q), A) < 0.2) d[q] = 0.02; n += run(w, 0.5).filter((x) => x.type === 'swim').length; } if (n !== 1) return `${n} times in the water for one swell`;
    const v = new World(base({ terrain: (t) => { t.land(A, 9, 0.5, { wobble: 0 }).trench([go(A, 0, 4), go(A, 180, 4)], 3, -1.2, { edge: 0.4 }); } })), g = v.walkers[0], a = go(A, 270, 3.4), b = go(A, 90, 3.4); run(v, 1); Object.assign(g, { pos: a, alt: 0.9, state: 'hop', t: 0, hopFrom: a, hopTo: b, hopT: 0 }); let low = 9; run(v, 0.54, () => { low = Math.min(low, g.alt); }); return low < v.floorAt(cellAt(b)) - 0.15 && `she dipped to ${low.toFixed(2)} on the way`;
  },
  'what is looked at has its name with it, and which lamp went out can be told': () => {
    const w = new World(base({ moon: { at: go(A, 0, 89) }, lamps: [{ id: 'x', at: go(A, 90, 9.6), h: 0.05, lit: true }, { id: 'y', at: go(A, 180, 2), h: 9 }], beats: [{ on: 'start', look: { at: 'y', zoom: 0.5, tilt: 20 } }, { on: 'douse:y', say: 'y' }, { on: 'douse:x', say: 'x', look: { at: A } }] })), ev = run(w, 1); const l = ev.find((e) => e.type === 'look'); if (!l || l.type !== 'look' || l.id !== 'y' || l.tilt !== 20) return 'no name, or no tilt';
    w.steer(go(A, 90, 9)); const on = run(w, 8), q = on.find((e) => e.type === 'look'); return said(on).join() !== 'x' ? 'heard ' + said(on).join() : !!q && q.type === 'look' && q.id !== undefined && 'a bare place has a name';
  },
  'the shadow of the moon slides off the world by its middle, not all at once': () => {
    const w = new World(base({ sun: { at: A, scorch: true, amp: 0 } })), rim = go(A, 90, 86); let last = false, off = 0; for (let a = 20; a < 50; a += 0.5) { w.moon.dir = go(A, 90, a); w.moon.target = w.moon.dir; run(w, 1 / 60); const lit = w.sunlit(rim), e = w.eclipse(); if (e && Math.hypot(...e.at) > 1.001 && !lit) off++; if (last && !lit && a > 45) return 'it came back'; last ||= !lit; } return !last ? 'it never got to the rim' : !off && 'the rim is in the sun as soon as the middle has gone';
  },
  'as the last lamp is lit under a darkened sun, a moon that is nearly before it comes right before it; one further off stays': () => {
    for (const [d, want] of [[4, 0], [9, 9]]) { const w = new World(base({ moon: { at: go(A, 90, d) }, sun: { at: A, scorch: true, amp: 0 }, lamps: [{ id: 'x', at: go(A, 0, 5), h: 9 }] })); w.lamps[0].lit = true; run(w, 3); if (!w.complete) return 'not complete'; const is = angle(w.moon.dir, w.sun!.dir) / DEG; if (Math.abs(is - want) > 0.2) return `from ${d} degrees off she ends ${is.toFixed(1)} off`; }
    return false;
  },
  'a wave that goes by leaves a lamp burning, standing water does not, and a new flame is seen to burn first; lit again, it is news': () => {
    const w = new World(base({ moon: { at: go(A, 0, 89) }, lamps: [{ id: 'x', at: go(A, 90, 6), h: 0.05 }, { id: 'y', at: go(A, 180, 6), h: 9 }], beats: [{ on: 'event:relit', say: 'again' }] })), l = w.lamps[0], step = w.water.step, under = (secs: number) => { w.water.step = () => {}; const was = w.water.d[l.cell]; w.water.d[l.cell] = l.ground + l.h - w.water.bed[l.cell] + 0.1; const ev = run(w, secs); w.water.d[l.cell] = was; w.water.step = step; return ev; };
    w.call('x'); run(w, 9, () => { if (l.lit && l.t > w.t - 0.05) w.water.d[l.cell] = 0; }); if (!l.lit) return 'not lit'; under(1); if (!l.lit) return 'a wave of one second put it out'; run(w, 3); under(2.5); if (l.lit) return 'it burns under water';
    w.call('x'); run(w, 6, () => {}); if (!l.lit) return 'not lit again'; l.t = w.t; under(2.6); if (!l.lit) return 'it was out before anybody had seen it'; return said(run(w, 0.5)).length + (w.has('event:relit') ? 1 : 0) < 1 && 'nobody was told';
  },
  'whoever has turned a wheel that says so stays beside it': () => {
    const w = new World(base({ sluices: [{ id: 'gate', at: go(A, 60, 6), from: go(A, 20, 9), to: go(A, 25, 9), closed: 0.6, openH: 0.4, w: 1, stay: true }], moon: { at: go(A, 0, 89) }, lamps: [{ id: 'x', at: go(A, 270, 7), h: 9 }] })), e = w.walkers[0]; w.call('x'); run(w, 0.1); w.call('gate'); run(w, 14); return !w.sluices[0].open ? 'the wheel was not turned' : w.lamps[0].lit || e.goal ? 'she went on' : far(e.pos, w.sluices[0].at) > 1.2 && 'she wandered off';
  },
  'a prompt for somebody who stands waiting is not given to her when she has gone on, but the next time she stands': () => {
    const w = new World(base({ lamps: [{ id: 'b', at: go(B, 90, 2) }, { id: 'x', at: go(A, 180, 5), h: 9 }], beats: [{ on: 'event:wait', after: 5, unless: 'lamp:b', hint: 'now' }] })), hints = (ev: GameEvent[]) => ev.filter((q) => q.type === 'hint').length; const wait = () => { w.call('b'); for (let i = 0; i < 20 && w.walkers[0].state !== 'wait'; i++) run(w, 1); run(w, 0.5); return w.walkers[0].state === 'wait'; };
    if (!wait()) return 'she does not wait'; w.call('x'); if (hints(run(w, 9))) return 'she was not waiting any more'; if (!wait()) return 'she does not wait again'; return hints(run(w, 6)) !== 1 && 'and then it never came';
  },
  'a closing in two pictures: the first for its time, then the other, and it is told that it has changed': () => {
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3 }], closing: { yaw: 1, first: { yaw: 2, secs: 3 } } })); w.call('x'); run(w, 9, () => {}); let n = 0, at = -1; const seen: (number | undefined)[] = []; w.completeT = 0; run(w, 5, () => { const y = w.closing(() => { n++; at = w.completeT; })?.yaw; if (seen[seen.length - 1] !== y) seen.push(y); }); return !w.complete ? 'not complete' : seen.join() !== '2,1' ? 'seen ' + seen.join() : n !== 1 ? `told ${n} times` : Math.abs(at - 3) > 0.1 && 'at ' + at.toFixed(1);
  },
  'at eighty-one she does not set out on a road that is going to be under water, though it is dry just now': () => {
    for (const age of ['old', 'woman'] as const) {
      const w = new World(base({ terrain: (t) => { t.land(A, 11, 1.1, { wobble: 0.5 }).land(B, 11, 1.1, { wobble: 0.5 }).road([A, B], 2.4, -0.12); }, lamps: [{ id: 'b', at: go(B, 90, 2), h: 9 }], walkers: [{ id: 'ebba', at: go(A, 90, 7), age }] })), e = w.walkers[0]; let out = 0; const on = () => { if (angle(e.pos, A) / DEG > 14) out++; };
      run(w, 12); w.steer(go(A, 90, 17)); w.call('b'); run(w, 2.5, on); if ((age === 'woman') !== out > 0) return age === 'old' ? 'she set out' : 'the road is no test'; if (age === 'woman') continue; run(w, 6, on); if (out) return 'she set out into it'; w.steer(go(A, 0, 89)); run(w, 45); if (!w.lamps[0].lit) return 'she never went';
    }
    return false;
  },
  'put down by the sea on a ledge with no way off it, she jumps down when she is wanted': () => {
    const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 9 }] })), c = cellAt(go(A, 45, 5)), e = w.walkers[0]; run(w, 0.5); w.water.bed[c] += 0.7; Object.assign(e, { pos: cellDir(c), alt: w.floorAt(c), on: -1 }); w.call('x'); run(w, 0.4); if (e.alt < w.floorAt(c) - 0.1) return 'she fell off'; run(w, 12); return !w.lamps[0].lit && `she is still up there: ${e.state} at ${e.alt.toFixed(2)}`;
  },
  'he is wished for from any shore: a tap on the water beside him will do, the wish is kept, what is wanting is told, and he comes in to let her off again': () => {
    const pool = go(A, 0, 24), w = new World(base({ whales: [{ id: 'whale', at: pool }], terrain: (t) => { t.land(A, 11, 0.7, { wobble: 0.3 }).land(B, 11, 0.7, { wobble: 0.3 }); }, moon: { at: pool }, lamps: [{ id: 'b', at: go(B, 0, 3), h: 9 }] })), e = w.walkers[0], h = w.whales[0]; run(w, 6); if (h.stranded) return 'he lies dry'; w.steer(go(A, 0, 50)); run(w, 8);
    w.call(go(h.at, 40, 7)); if (e.goal?.target !== 'whale') return 'a tap beside him is not for him'; run(w, 8); if (e.vessel) return 'he was in reach already'; if (e.state !== 'wait' || w.lacks(e) !== 'near') return `she stands there, ${e.state}, and wants ${w.lacks(e)}`; w.steer(go(A, 0, 15)); run(w, 14); if (!e.vessel) return 'he came, and she did not get on';
    w.steer(go(B, 0, 34)); run(w, 14); e.flame = true; w.call('b'); run(w, 6); if (!e.vessel) return 'she got off too soon'; if (w.lacks(e) !== 'near') return `far from the shore she wants ${w.lacks(e)}`; w.steer(go(B, 0, 22)); run(w, 16); return !w.lamps[0].lit && `he does not bring her ashore: she is ${e.state}, ${(far(e.pos, B)).toFixed(1)} from there`;
  },
  'in a boat that lies dry she asks for the sea to rise': () => {
    const w = new World(base({ boats: [{ id: 'boat', at: go(A, 90, 9) }], moon: { at: go(A, 0, 89) } })), e = w.walkers[0]; run(w, 4); w.call('boat'); run(w, 9); if (!e.vessel) return 'she never got in'; if (w.lacks(e)) return 'she wants something though she is not going anywhere'; w.call('b'); run(w, 3); if (w.lacks(e) !== 'lift') return `she wants ${w.lacks(e)}`; w.steer(go(A, 90, 17)); run(w, 6); return !!w.lacks(e) && 'afloat and on her way she still wants ' + w.lacks(e);
  },
  'wherever he lets her off she can get on again; from a cliff nobody gets on, nor is anybody let off where no calm tide would bring him up again': () => {
    for (const up of [1.4, 1.55, 1.78]) {
      const lie = go(A, 0, 15.5), w = new World(base({ whales: [{ id: 'whale', at: lie }], terrain: (t) => { t.mesa(A, 9, up, { cliff: 1 }); }, moon: { at: lie }, walkers: [{ id: 'ebba', at: go(A, 0, 7), age: 'woman' }] })), e = w.walkers[0], h = w.whales[0]; run(w, 6); if (h.stranded) return 'he lies dry'; const wants = () => { for (const p of [lie, go(A, 0, 11), go(A, 0, 6), lie]) { w.steer(p); if (run(w, 7).some((q) => q.type === 'board')) return true; } return false; };
      Object.assign(e, { vessel: h.id, pos: h.at }); h.rider = e.id; w.call(go(A, 0, 6)); run(w, 9); const off = !e.vessel; if (!off) { h.rider = e.vessel = null; Object.assign(e, { pos: go(A, 0, 7), alt: up, goal: null }); } w.call('whale'); const on = wants(); if (off && !on) return `at ${up} he lets her off, and she never gets on again`; if (up < 1.5 && !off) return `at ${up} she cannot get off`; if (up > 1.7 && (on || off)) return `she goes ${on ? 'down' : 'up'} the cliff`;
    }
    return false;
  },
  'when it is over the ice bears them home and the moon comes up for the picture; for whoever wanders there afterwards the ice melts and the moon stays where she is put': () => {
    const w = new World(base({ ice: { angle: 78 }, palette: 'ice', hearth: undefined, moon: { at: go(A, 270, 60) }, walkers: [{ id: 'ebba', at: B, age: 'woman' }], after: [{ to: A }] })), e = w.walkers[0]; run(w, 5); w.steer(go(A, 270, 95)); run(w, 14); w.steer(go(A, 90, 17)); run(w, 0.5); w.lamps[0].lit = true; const ev = run(w, 16); if (!w.complete || !w.frozenCount) return 'the ice is no test';
    if (ev.some((q) => q.type === 'swim' || q.type === 'flee') || far(e.pos, A) > 0.6) return `she comes no further than ${far(e.pos, A).toFixed(1)} from home`; const later = (def: LevelDef) => { const x = new World(def); x.beats.length = 0; for (const l of x.lamps) l.lit = true; x.complete = true; x.completeT = 99; return x; }, x = later(w.def); x.steer(go(A, 270, 60)); run(x, 14); const n = x.frozenCount; x.steer(go(A, 90, 17)); run(x, 14); const lost = [A, B].every((p) => x.water.open[cellAt(go(p, 0, 16))] > 0); if (!n || !lost) return 'where one wanders the ice never melts';
    const v = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 5), h: 3, lit: true }], closing: { moon: true, first: { secs: 1, yaw: 180 } } })), off = () => angle(v.moon.dir, v.walkers[0].pos) / DEG; run(v, 9); if (off() > 76) return `the moon stays under the edge, at ${off().toFixed(0)}`; const u = later(v.def); u.steer(go(A, 0, 89)); run(u, 9); return angle(u.moon.dir, u.walkers[0].pos) / DEG < 85 && 'she comes up by herself where one wanders';
  },
  'in the harbour of chapter 7 she asks for the sea to fall, not for him to come nearer; and when all is done he comes in to her by himself': () => {
    for (const m of [go(LEVELS[6].lamps[3].at, 100, 2), ll(-4, -157)]) { const w = new World({ ...LEVELS[6], beats: [] }), e = w.walkers[0], h = w.whales[0], k = w.lamps[3].at; for (const l of w.lamps) l.lit = l.id !== 'kettle'; w.steer(m); run(w, 9); Object.assign(h, { at: go(k, 100, 11), freed: true, stranded: false, tarn: undefined, rider: e.id, alt: 0.4 }); Object.assign(e, { vessel: h.id, pos: h.at }); w.call('kettle'); run(w, 9);
    if (!e.vessel || w.lacks(e) !== 'fall') return `she is ${e.state} and wants ${w.lacks(e)}`; w.steer(go(k, 100, 70)); for (let i = 0; i < 40 && !w.complete; i++) run(w, 1); if (!w.complete) return 'she never lit it'; run(w, 9); const d = far(h.at, e.pos); if (d > 1.8) return `he lies ${d.toFixed(1)} from her`; w.dispose(); }
  },
  'the front of a wave that is past in a blink does not take her; water that stands over her does': () => {
    for (const secs of [0.15, 1]) { const w = new World(base({ lamps: [{ id: 'x', at: go(A, 0, 9), h: 3 }] })), e = w.walkers[0]; run(w, 0.5); for (let i = 0; i < secs * 60; i++) { for (const c of cellsWithin(e.pos, 9)) w.water.d[c] = 0.5; w.step(); } if (e.flame !== secs < 0.5) return e.flame ? 'she stands in it with her lantern lit' : 'a splash put her light out'; }
    return false;
  },
  'shut in behind the gate of chapter 7 he lies in the pool, not across the sill or with his nose on the beach': () => {
    const k = ll(5, -166), K = (x: number) => go(k, 100, x), w = new World({ ...LEVELS[6], beats: [] }), h = w.whales[0]; Object.assign(h, { at: K(24), dir: norm(go(K(24), 280, 90)), stranded: false, freed: true }); w.steer(K(2)); w.moon.dir = K(2); run(w, 14); const q = angle(h.at, k) / DEG; if (q > 11) return 'he never came in: ' + q.toFixed(0);
    w.steer(K(60)); run(w, 14); const dry = [-0.85, -0.45, 0, 0.45, 0.85].filter((z) => w.water.d[cellAt(norm([0, 1, 2].map((i) => h.at[i] + (h.dir[i] * z) / R) as V3))] < 0.3).length; return dry > 0 && `${dry} parts of him are dry, his middle ${(angle(h.at, k) / DEG).toFixed(0)} from the middle of the bowl`;
  },
  'where the moon rests over a gate he comes to rest in it, and does not swim in and out': () => {
    const w = new World({ ...LEVELS[6], beats: [] }), e = w.walkers[0], h = w.whales[0], at = go(LEVELS[6].lamps[3].at, 95, 2); for (const l of w.lamps) l.lit = l.id !== 'kettle'; w.steer(ll(1, -143)); run(w, 9); Object.assign(h, { at: ll(-1, -144), freed: true, stranded: false, tarn: undefined, rider: e.id, alt: 0.4 }); Object.assign(e, { vessel: h.id, pos: h.at }); w.call('kettle'); run(w, 2); w.steer(ll(4, -154)); run(w, 20);
    let way = 0; for (let i = 0; i < 15 * 60; i++) { const p = h.at; w.step(); way += far(p, h.at); } return way > 0.5 && `he swam ${way.toFixed(1)} in 15 s, and is at ${far(at, h.at).toFixed(1)} from the lamp`;
  },
  'at eighty-one she lets a swinging sea come to rest before she takes the low road, though it lies dry now and will lie dry then': () => {
    const w = new World(base({ walkers: [{ id: 'ebba', at: A, age: 'old' }], terrain: (t) => { t.land(A, 11, 1.1, { wobble: 0.5 }).land(B, 11, 1.1, { wobble: 0.5 }).road([go(A, 90, 9), go(B, 270, 9)], 2.4, 0.06); }, moon: { at: go(A, 0, 89) }, lamps: [{ id: 'b', at: go(B, 90, 2), h: 9 }] })), e = w.walkers[0], W = w.water; run(w, 14); if (e.pos[2] < 0.97) return 'she has wandered off'; const step = W.step; W.step = () => {}; const was = W.d.slice(), lie = (z: number) => { for (let c = 0; c < CELLS; c++) W.d[c] = Math.max(0, was[c] - (was[c] > 0.3 ? z : 0)); };
    lie(0.5); w.call('b'); run(w, 5); if (e.state !== 'wait') return `she set out in the trough (${e.state})`; lie(0); run(w, 9); W.step = step; return e.state === 'wait' && 'and when the sea has come to rest she stands there still';
  },
  'below the Rock in chapter 9 she waits dry, up on the ledge, wherever the moon may be, and what she wants is the wheel': () => {
    for (const m of [ll(19, 85), ll(22, 172), ll(-38, 38)]) { const w = new World({ ...LEVELS[8], beats: [] }), e = w.walkers[0]; for (const l of w.lamps) l.lit = l.id !== 'rock'; Object.assign(e, { pos: w.entityAt('strait')!, alt: w.floorAt(cellAt(w.entityAt('strait')!)) }); w.steer(m); run(w, 20); w.call('rock'); for (let i = 0; i < 40 && !(e.state === 'wait' && e.t > 3); i++) run(w, 1);
      if (e.state !== 'wait' || w.water.open[cellAt(e.pos)] === 0 || e.alt < 0.55 || far(e.pos, w.sluices[0].at) > 1.4) return `with the moon at ${m.map((x) => x.toFixed(1)).join()} she is ${e.state} at ${e.alt.toFixed(2)}, ${far(e.pos, w.sluices[0].at).toFixed(1)} from the wheel`; if (w.first(e) !== 'gate') return `she wants ${w.first(e)}`; w.sluices[0].open = false; if (w.first(e)) return 'it is shut, and she still wants it'; w.dispose(); }
  },
  'shut in by the wall in chapter 12, or up on it and wanted below, one asks for the sea to fall while it stands against the gate, and then for the wheel': () => {
    for (const [i, at, to] of [[0, ll(17, -22), 'bend'], [1, ll(16, -18), 'door']] as [number, V3, string][]) { const w = new World({ ...LEVELS[11], beats: [] }), e = w.walkers[i], s = w.sluices[0]; w.steer(at); w.setNear(0.95); run(w, 18); for (const l of w.lamps) l.lit = false; Object.assign(e, { pos: at, alt: w.floorAt(cellAt(at)) }); w.call(to, e.id); run(w, 5);
      if (e.state !== 'wait' || w.lacks(e) !== 'fall' || w.first(e)) return `${e.id} (${e.state}) wants ${w.lacks(e)}, ${w.first(e)}`; w.steer(go(at, 0, 85)); run(w, 16); if (w.first(e) !== s.id || w.lacks(e)) return `the sea has gone, and ${e.id} (${e.state}) wants ${w.lacks(e)}, ${w.first(e)}`; s.open = true; if (w.first(e)) return 'it is open, and it is still wanted'; w.dispose(); }
  },
  'with his nose in a gap, across a rib of rock or afloat on a shoal the whale gets off and goes where the moon is, and lies still there; and he comes from beside a rock where he has rested': () => {
    // (places he once lay in for good, as they were found)
    for (const [at, dir, moon, v, off] of [[[0.6013, -0.10251, 0.79242], [0.60353, 0.70819, -0.36636], [0.5776, -0.24462, 0.7788], 0], [[-0.33269, 0.34767, -0.87661], [-0.11635, -0.93759, -0.3277], [-0.19109, 0.52106, -0.83185], -0.3], [[-0.44549, 0.11629, -0.8877], [-0.77962, 0.43707, 0.44851], [-0.43866, 0.59866, -0.67021], 0.05], [[0.47813, -0.368, 0.79748], [0.82873, 0.48972, -0.27089], [0.83602, -0.50623, 0.21165], 0.28], [[0.49286, -0.37295, 0.78612], [-0.75902, 0.25744, 0.59801], [0.83602, -0.50623, 0.21165], -0.12], [[-0.25498, -0.05432, -0.96542], [-0.64247, -0.73665, 0.21114], [-0.09361, -0.47719, -0.8738], 0.06, true /* (a harbour that is running dry: there it is enough that he gets off) */]] as [V3, V3, V3, number, true?][]) {
      const w = new World({ ...LEVELS[6], beats: [] }), h = w.whales[0], p = norm(at); h.freed = true; w.moon.dir = norm(moon); w.steer(norm(moon)); const run = (s: number, held = false) => { for (let i = 0; i < s * 60; i++) { if (held) { h.at = p; h.dir = norm(dir); h.v = 0; } w.step(); w.events.length = 0; } };
      run(7, true); Object.assign(h, { v, back: true, held: 5, tight: w.t + 0.7, mark: p, stranded: false, tarn: undefined, path: [], repath: 0 }); run(14); const left = far(h.at, cellDir(h.path[h.path.length - 1])), was = h.at; run(4); w.dispose();
      if (far(h.at, p) < 0.5) return 'he is still where he was'; if (off) continue; if (left > 0.7) return `he is ${left.toFixed(1)} short of where he was going`; if (far(was, h.at) > 0.6) return 'he does not come to rest';
    }
    const w = new World({ ...LEVELS[6], beats: [] }), h = w.whales[0], p = norm([-0.31821, -0.02792, -0.94761]), run = (s: number, held = false) => { for (let i = 0; i < s * 60; i++) { if (held) { h.at = p; h.dir = norm([0.0848, 0.99472, -0.05778]); h.v = 0; } w.step(); w.events.length = 0; } };
    h.freed = true; w.moon.dir = p; w.steer(p); run(3, true); Object.assign(h, { held: 0, mark: p, back: false, stranded: false, tarn: undefined }); run(9); w.steer(norm([-0.33402, 0.09374, -0.93789])); run(14); const left = far(h.at, cellDir(h.path[h.path.length - 1])); w.dispose();
    return left > 0.7 && `called away from where he had rested he is ${left.toFixed(1)} short`;
  },
  'in a boat that can get no nearer she says what is wanting: more water at the gate of the Fold, less of it over the table inside': () => {
    const L = LEVELS[3], w = new World({ ...L, beats: [] }), e = w.walkers[0], b = w.boats[0], fold = w.entityAt('fold')!; for (const [d, want] of [[17, 'lift'], [4, 'fall']] as const) { const at = go(fold, 115, d); w.steer(want === 'lift' ? go(fold, 295, 40) : fold); run(w, 14); Object.assign(b, { at, rider: e.id }); Object.assign(e, { vessel: b.id, pos: at, alt: b.alt }); w.call('fold'); run(w, 14); if (!e.vessel) return `${want}: she got out`; if (w.lacks(e) !== want) return `${(far(b.at, fold) * 5.73).toFixed(0)} degrees from the lamp she wants ${w.lacks(e)}`; } return false;
  },
  'whom a boat can only set down short of where she is going gets out there once, and not in and out of it for ever; and when she is sent somewhere else, or the sea stands otherwise, she takes it again': () => {
    const w = new World({ ...LEVELS[11], beats: [] }), e = w.walkers[1], b = w.boats[0], at = ll(10, -15), n = (ev: GameEvent[], type: string) => ev.filter((q) => q.type === type).length; for (const l of w.lamps) l.lit = l.id === 'home' || l.id === 'door'; w.steer(at); w.setNear(0.93); Object.assign(b, { at, rider: e.id }); Object.assign(e, { vessel: b.id, pos: at, flame: false }); run(w, 12);
    w.call('door', 'flora'); const ev = run(w, 20); if (e.vessel || e.state !== 'wait') return `she is ${e.vessel ? 'aboard' : e.state}`; if (n(ev, 'alight') !== 1 || n(ev, 'board')) return `out ${n(ev, 'alight')} times, in ${n(ev, 'board')} times`; w.call('home', 'flora'); return !n(run(w, 9), 'board') && 'sent home she does not take the boat';
  },
  'where she stands too high above his back to get on, and could a few steps off, there she goes': () => {
    const w = new World({ ...LEVELS[6], beats: [] }), e = w.walkers[0], h = w.whales[0], at = ll(3.6, 23.1), p = ll(9.5, 27.6); h.freed = true; w.steer(at); w.moon.dir = at; Object.assign(h, { at, stranded: false, tarn: undefined }); Object.assign(e, { pos: p, alt: w.floorAt(cellAt(p)) }); run(w, 7); const high = e.alt - h.alt; if (high < 1.15 || far(e.pos, h.at) > 2) return `it is no test: ${high.toFixed(2)} above him, ${far(e.pos, h.at).toFixed(1)} off`; w.call('whale'); run(w, 9); return !e.vessel && `she stands there still, ${(e.alt - h.alt).toFixed(2)} above him`;
  },
  'whoever has lit a lamp that stands in the other one\'s high water goes up from it, and keeps her light when it goes under': () => {
    const w = new World({ ...LEVELS[10], beats: [] }), f = w.walkers[1], o = w.lamps.find((l) => l.id === 'orchard')!; w.steer(LEVELS[10].solution.flatMap((s) => ('moon' in s ? [s.moon] : []))[1]); run(w, 12); Object.assign(f, { pos: go(o.at, 20, 3), flame: true }); w.call('orchard', 'flora'); for (let i = 0; i < 9 && !o.lit; i++) run(w, 1); if (!o.lit) return 'she never lit it'; run(w, 1.5); w.steer(o.at); run(w, 12); return o.lit ? 'the lamp is no test' : !f.flame && 'her lantern went out with it';
  },
  'when the last lamp is lit on the ice it bears them, and the sea lies still, wherever the moon goes then; it is the end of a chapter, and not of the frost': () => {
    const w = new World(base({ ice: { angle: 78 }, palette: 'ice', moon: { at: go(A, 270, 95) }, lamps: [{ id: 'x', at: go(A, 0, 5), h: 9, lit: true }] })); run(w, 9); const n = w.frozenCount, sea = w.water.d.slice(); if (!w.complete || n < 1000) return 'the ice is no test'; w.steer(A); run(w, 9); let most = 0; for (let c = 0; c < CELLS; c++) most = Math.max(most, Math.abs(w.water.d[c] - sea[c])); return w.frozenCount < n ? 'it melts' : most > 0.15 && `the sea moves by ${most.toFixed(2)}`;
  },
  'nobody stands in a boulder, or over the edge of a cliff': () => {
    const rock = go(A, 0, 6), w = new World(base({ terrain: (t) => { t.mesa(A, 12, 1.6, { cliff: 0.6 }); }, props: [{ kind: 'boulder', at: rock, solid: 2 }] })); w.call(rock); run(w, 8); const e = w.walkers[0]; if (w.block[cellAt(e.pos)]) return 'she is in the boulder'; if (e.goal) return 'she never got there';
    for (const b of [90, 135, 180, 225, 270]) for (const d of [11.6, 12]) { w.call(go(A, b, d)); run(w, 7); const c = cellAt(e.pos), nb = grid().nb8; if (e.alt - w.floorAt(c) > 0.3) return `in the air at ${b}, ${d}`; for (let k = 0; k < 8; k++) { const q = nb[c * 8 + k]; if (q >= 0 && e.alt - w.floorAt(q) > 0.45 && far(e.pos, cellDir(q)) < 0.2) return `on the very edge at ${b}, ${d}`; } }
    return false;
  },
};
