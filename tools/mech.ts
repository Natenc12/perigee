// Proving grounds: one tiny planet per mechanic, played by bots. Run: node tools/mech.mjs [name]
// RULES: what the people on it may and may not do, one by one. node tools/mech.mjs rules
// errands(): anybody, set down anywhere and sent anywhere, in every chapter: does she ever walk on the spot? node tools/mech.mjs --errands [chapter ...] [--moons=4 --per=30 --seed=1]
// swing(): every chapter's sea under a hand that throws the moon about for two minutes. node tools/mech.mjs --sea [chapter ...] [--js] [--part=0/4]
import { CELLS, R, cellAt, cellDir, grid } from '../src/core/grid.ts';
import { DEG, angle, dot, go, ll, norm, rng, scale } from '../src/core/math.ts';
import type { V3 } from '../src/core/math.ts';
import type { GameEvent, LevelDef } from '../src/sim/types.ts';
import { World } from '../src/sim/world.ts';
export { LEVELS } from '../src/levels/index.ts';
export { play } from '../src/sim/bot.ts'; export { initOcean } from '../src/sim/water.ts'; export * as M from '../src/core/math.ts';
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
  'nobody stands in a boulder, or over the edge of a cliff': () => {
    const rock = go(A, 0, 6), w = new World(base({ terrain: (t) => { t.mesa(A, 12, 1.6, { cliff: 0.6 }); }, props: [{ kind: 'boulder', at: rock, solid: 2 }] })); w.call(rock); run(w, 8); const e = w.walkers[0]; if (w.block[cellAt(e.pos)]) return 'she is in the boulder'; if (e.goal) return 'she never got there';
    for (const b of [90, 135, 180, 225, 270]) for (const d of [11.6, 12]) { w.call(go(A, b, d)); run(w, 7); const c = cellAt(e.pos), nb = grid().nb8; if (e.alt - w.floorAt(c) > 0.3) return `in the air at ${b}, ${d}`; for (let k = 0; k < 8; k++) { const q = nb[c * 8 + k]; if (q >= 0 && e.alt - w.floorAt(q) > 0.45 && far(e.pos, cellDir(q)) < 0.2) return `on the very edge at ${b}, ${d}`; } }
    return false;
  },
};
