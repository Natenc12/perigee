// node tools/e2e.mjs [chapter numbers…] [--shots] [--size=960x600] [--pre=e2e]  — plays chapters inside the real built game by their scripted solutions, checking the shell around them:
// card → reveal → captions → completion → save written → next offered; no page errors. ~10 s a chapter; run a few at a time in parallel processes.
import { build } from 'esbuild'; import { open } from './drive.mjs';
const nums = process.argv.slice(2).filter((x) => /^\d+$/.test(x)).map(Number), opt = (k, d) => process.argv.find((x) => x.startsWith(`--${k}=`))?.split('=')[1] ?? d, pre = opt('pre', 'e2e'), shots = process.argv.includes('--shots'), list = nums.length ? nums : [1];
const b = await build({ stdin: { contents: "import { check } from './src/sim/bot.ts'; window.__check = check;", resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false, logLevel: 'error' });
let bad = 0; const g = await open({ size: opt('size', '640x400'), touch: +opt('size', '640x400').split('x')[0] < 600, save: { progress: { unlocked: 12, done: {}, finished: false, last: 0 }, settings: {} } });
try {
  await g.page.addScriptTag({ content: b.outputFiles[0].text });
  for (const n of list) {
    const t0 = Date.now(); await g.begin(n - 1); await g.page.waitForFunction((n) => window.perigee.mode === 'play' && window.perigee.world.def.n === n, n, { timeout: 60000 }); if (shots) { await g.ff(2.5); await g.shot(`${pre}-${n}-a`); }
    const r = await g.js(async () => {
      const p = window.perigee, w = p.world, R = 10, draw = p.r.render, ang = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])); p.r.render = () => {}; let i = 0, n = 0;
      const tick = async (secs, until) => { for (let t = 0; t < secs; t += 1 / 30) { if (until?.()) return true; p.tick(1 / 30); if (++n % 40 === 0) await new Promise((f) => setTimeout(f, 0)); } return until ? until() : true; };
      try { for (const s of w.def.solution) { let ok = true; const j = JSON.stringify(s); if ('moon' in s) { w.steer(s.moon); ok = await tick(20, () => ang(w.moon.dir, s.moon) < 0.01); await tick(s.settle ?? 1.5); } else if ('near' in s) { p.near(s.near); await tick(s.settle ?? 2); } else if ('call' in s) { w.call(s.call, s.who); const who = w.walkers.find((x) => x.id === s.who) ?? w.walkers[w.active]; if (s.wait) ok = await tick(s.wait, () => !who.goal && who.state !== 'light'); } else if ('until' in s) ok = await tick(s.max, () => window.__check(w, s.until)); else if ('wait' in s) await tick(s.wait); if (!ok) return { ok: false, why: `step ${i} ${j}` }; i++; }
        await tick(6, () => w.complete); return { ok: w.complete, why: w.complete ? '' : 'not complete', t: w.t }; } finally { p.r.render = draw; void R; }
    });
    if (shots) await g.shot(`${pre}-${n}-b`); let after = ''; if (r.ok && n < 13) { for (const end = Date.now() + 110e3; Date.now() < end && after !== 'complete'; ) { await g.ff(0.25); await new Promise((f) => setTimeout(f, 230)); after = await g.js(() => window.perigee.mode); } if (after !== 'complete') r.ok = false, r.why = 'completion panel never came: ' + after; else { const s = await g.js(() => JSON.parse(localStorage.getItem('perigee.v1')).progress); if (!s.done[await g.js(() => window.perigee.world.def.id)]) r.ok = false, r.why = 'not saved'; } if (shots) await g.shot(`${pre}-${n}-c`); }
    console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${n} ${(r.t ?? 0).toFixed(0)}s game, ${((Date.now() - t0) / 1000).toFixed(0)}s real ${r.why}`); if (!r.ok) bad++;
  }
} catch (e) { console.log('FAIL', String(e).slice(0, 300)); bad++; } finally { const e = await g.close(); if (e.some((x) => !/no model/.test(x))) bad++; }
process.exit(bad ? 1 : 0);
