import { load, args } from './lib.mjs'; const a = args(), { MECH, play, initOcean } = await load('tools/mech.ts', 'mech'); await initOcean(); let bad = 0;
for (const [k, d] of Object.entries(MECH)) { if (a._.length && !a._.includes(k)) continue; const r = play(d, d.solution, { verbose: !!a.v, limit: 120 }); console.log((r.ok ? 'OK   ' : 'FAIL ') + k.padEnd(8), r.time.toFixed(1) + 's', r.ok ? '' : r.why); if (!r.ok) { bad++; if (!a.v) console.log('   ' + r.log.slice(-8).join('\n   ')); } r.world.dispose(); }
process.exit(bad ? 1 : 0);
