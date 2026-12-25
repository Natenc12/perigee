// node tools/mech.mjs [name ...] [--v]      the mechanics, one small planet each, and the rules people keep on them ("rules" for those alone)
// node tools/mech.mjs --errands [chapter ...] [--moons=4 --per=30 --seed=1]   anybody sent anywhere, in every chapter: she may arrive or wait, but not walk on the spot; about 20 s each
// node tools/mech.mjs --whale [chapter ...] [--turns=12 --wild=6 --seed=1]   he is led into every corner of a chapter that has a whale, and out again; about two minutes, in the background
// node tools/mech.mjs --stranded [chapter ...] [--n=60 --seed=1]   the hand goes wild at every step of a chapter's script, and then everybody has to get on from where that has left her; one to five minutes a chapter, in the background. --scene=12: only that one again
// node tools/mech.mjs --sea [chapter ...]   every chapter's sea, two minutes of a wild hand and then rest; about 15 s each: name a few, or --part=0/4. --js: the solver for browsers without WebAssembly
import { load, args } from './lib.mjs'; const a = args(), { MECH, RULES, LEVELS, swing, errands, pod, strand, play, initOcean } = await load('tools/mech.ts', 'mech'); if (!a.js) await initOcean(); let bad = 0;
const mode = a.sea ?? a.errands ?? a.whale ?? a.stranded; if (mode) { // (--sea 9 and --sea with nothing after it; --whale means 7)
  const want = [...a._, ...(mode === true ? (a.whale ? [7] : []) : [mode])].map(String), [i, k] = a.part ? a.part.split('/').map(Number) : [0, 1];
  for (const d of LEVELS.filter((l, j) => (!want.length || want.includes(String(l.n)) || want.includes(l.id)) && j % k === i)) { const t = performance.now(), r = a.stranded ? strand(d, +(a.n ?? 60), +(a.seed ?? 1), +(a.scene ?? -1)) : a.whale ? pod(d, +(a.turns ?? 12), +(a.wild ?? 6), +(a.seed ?? 1)) : a.sea ? swing(d, +(a.secs ?? 120), +(a.seed ?? 1)) : errands(d, +(a.moons ?? 4), +(a.per ?? 30), +(a.seed ?? 1)); if (!r.ok) bad++; console.log((r.ok ? 'OK   ' : 'FAIL ') + String(d.n).padStart(2), d.id.padEnd(13), r.said, `| ${((performance.now() - t) / 1000).toFixed(0)} s`); }
  process.exit(bad ? 1 : 0);
}
for (const [k, d] of Object.entries(MECH)) { if (a._.length && !a._.includes(k)) continue; const r = play(d, d.solution, { verbose: !!a.v, limit: 120 }); console.log((r.ok ? 'OK   ' : 'FAIL ') + k.padEnd(8), r.time.toFixed(1) + 's', r.ok ? '' : r.why); if (!r.ok) { bad++; if (!a.v) console.log('   ' + r.log.slice(-8).join('\n   ')); } r.world.dispose(); }
if (!a._.length || a._.includes('rules')) for (const [k, f] of Object.entries(RULES)) { let e; try { e = f(); } catch (x) { e = String(x.stack ?? x); } if (e) bad++; console.log((e ? 'FAIL ' : 'OK   ') + k + (e ? ': ' + e : '')); }
process.exit(bad ? 1 : 0);
