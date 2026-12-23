// node tools/playtest.mjs [level-id ...] [--v] [--jitter] [--shortcuts --part=i/4]
//   Plays each chapter's scripted solution headlessly. --v prints the event log.
//   --shortcuts also checks the chapter cannot be finished without moving the moon (parks it at 72 spots and tests reachability). ~20s; split with --part=0/4 … --part=3/4.
import { load, args } from './lib.mjs';
const a = args(), { LEVELS, play, initOcean, M, World } = await load('tools/headless.ts', 'play', a._); await initOcean();
let bad = 0;
for (const def of LEVELS.filter((l) => !a._.length || a._.includes(l.id) || a._.includes(String(l.n)))) {
  const t0 = performance.now(), r = play(def, def.solution, { verbose: !!a.v });
  const c = {}; for (const l of r.log) { const m = l.match(/· (\S+)/); if (m) c[m[1]] = (c[m[1]] ?? 0) + 1; }
  console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${String(def.n).padStart(2)} ${def.id.padEnd(16)} ${r.time.toFixed(1)}s game, ${(performance.now() - t0).toFixed(0)}ms real  ${JSON.stringify(c)}${r.ok ? '' : '\n     ' + r.why}`);
  if (!r.ok) bad++; r.world.dispose();
  if (a.jitter) { // Sloppy human: every moon target is off by up to 7°, everything happens late. Run in one process; ~10 s.
    let ok = 0; const n = 6, why = []; for (let k = 0; k < n; k++) { const r = M.rng(k * 77 + 5); const steps = def.solution.flatMap((s) => { const lag = { wait: 0.3 + r() * 1.6 }; return 'moon' in s ? [lag, { ...s, moon: M.go(s.moon, r() * 360, r() * 7), settle: (s.settle ?? 1.5) + r() }] : 'until' in s ? [{ ...s, max: s.max * 1.4 }] : [lag, 'wait' in s && s.wait && 'call' in s ? { ...s, wait: s.wait * 1.4 } : s]; }); const q = play(def, steps); if (q.ok) ok++; else why.push(q.why); q.world.dispose(); }
    console.log(`     jitter: ${ok}/${n} pass${why.length ? '\n       ' + why.slice(0, 3).join('\n       ') : ''}`);
  }
  if (a.shortcuts) { // Static analysis: with the moon parked, which lamps can be walked to, dry-shod, from the start?
    const wins = [], n = +(a.spots ?? 72), [i0, k] = a.part ? a.part.split('/').map(Number) : [0, 1];
    for (let i = i0; i < n; i += k) {
      const y = 1 - (2 * (i + 0.5)) / n, ph = i * 2.399963, s = Math.sqrt(1 - y * y), dir = [s * Math.cos(ph), y, s * Math.sin(ph)];
      const w = new World({ ...def, moon: { ...def.moon, at: dir } }); for (let q = 0; q < 90; q++) w.step();
      const can = w.lamps.filter((l) => w.walkers.some((e) => w.canWalk(e, l.at))); if (can.length === w.lamps.length) wins.push(M.toLL(dir).map((x) => x.toFixed(0)).join(',')); w.dispose();
    }
    console.log(`     parked-moon: all lamps walkable from ${wins.length} of ${n / k} spots${wins.length ? ': ' + wins.slice(0, 12).join(' | ') : ''}`);
  }
}
process.exit(bad ? 1 : 0);
