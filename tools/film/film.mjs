// node tools/film/film.mjs still <id…>            start, middle and end of these shots, small → shots/film-<id>.jpg
// node tools/film/film.mjs shoot <id…> [--size 1920x1080] [--fps 30] [--q high]   the real thing: every frame drawn by the game → .tmp/film/<id>.mp4 and .json (where the moon stands)
import { build } from 'esbuild'; import { execFileSync, spawn } from 'node:child_process'; import { mkdirSync, writeFileSync } from 'node:fs'; import { open } from '../drive.mjs'; import { SHOTS } from './shots.mjs';
const [, , mode, ...rest] = process.argv, opt = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1]; }, ids = rest.filter((x, i) => !x.startsWith('--') && !rest[i - 1]?.startsWith('--')), still = mode === 'still';
const size = opt('size', still ? '640x360' : '1920x1080'), fps = +opt('fps', 30), quality = opt('q', still ? 'medium' : 'high'); mkdirSync('.tmp/film', { recursive: true });
const js = (await build({ entryPoints: ['tools/film/page.ts'], bundle: true, format: 'iife', write: false, logLevel: 'error' })).outputFiles[0].text;
for (const s of ids.length ? SHOTS.filter((x) => ids.includes(x.id)) : SHOTS) {
  const t0 = Date.now(), g = await open({ size, save: { progress: { unlocked: 12, done: {}, finished: false, last: 0 }, settings: { quality, rings: s.rings ? 'always' : 'never' } } });
  try {
    await g.page.addScriptTag({ content: js }); await g.begin(s.ch - 1); await g.page.waitForFunction(() => window.perigee.mode === 'play', null, { timeout: 60000 });
    const ok = await g.js(async (s) => {
      const F = window.F, p = window.perigee, f = s.from; F.take(); document.querySelector('.pg')?.classList.add('bare'); let since = null, let_ = false;
      const back = f.plus < 0 ? -f.plus : 0; // (a start before something happens: the chapter is played twice, once to know when)
      const hit = (S, w) => { if (p.finale?.phase === 'letgo' && !let_) { let_ = true; p.near(0); } const on = f.t !== undefined ? w.t >= f.t : f.step !== undefined ? S.i >= f.step : f.lit ? w.lamps.find((l) => l.id === f.lit)?.lit : p.finale?.phase === f.phase; if (on && since === null) since = p.time; return since !== null && p.time - since >= Math.max(0, f.plus ?? 0); };
      if (f.at === undefined) { const r = await F.until(hit, 260); return r ? { t: p.world.t, back } : null; } return { t: (await F.until((S, w) => w.t >= f.at, 260), p.world.t), back: 0 };
    }, s);
    if (!ok) { console.log(s.id, 'never came'); continue; }
    if (ok.back) { SHOTS.find((x) => x.id === s.id).from = { t: ok.t - ok.back, plus: 0 }; await g.close(); const again = SHOTS.find((x) => x.id === s.id); rest.length = 0; await film(again); continue; }
    await take(g, s, t0);
  } finally { await g.close().catch(() => {}); }
}
async function film(s) { const t0 = Date.now(), g = await open({ size, save: { progress: { unlocked: 12, done: {}, finished: false, last: 0 }, settings: { quality, rings: s.rings ? 'always' : 'never' } } }); try { await g.page.addScriptTag({ content: js }); await g.begin(s.ch - 1); await g.page.waitForFunction(() => window.perigee.mode === 'play', null, { timeout: 60000 }); await g.js(async (t) => { window.F.take(); document.querySelector('.pg')?.classList.add('bare'); await window.F.until((S, w) => w.t >= t, 260); }, s.from.t); await take(g, s, t0); } finally { await g.close().catch(() => {}); } }
async function take(g, s, t0) {
  await g.js((s) => { const F = window.F; if (s.keys) { F.keys = s.keys; F.t = 0; } }, s); const n = Math.round(s.secs * fps), log = [];
  if (still) { const files = []; let at = 0; for (const [j, k] of [0.02, 0.5, 0.98].entries()) { const go = s.secs * k * (s.speed ?? 1) - at; at += go; await g.js(async (x) => { const p = window.perigee, e = p.time + x; await window.F.until(() => p.time >= e, x + 1); }, go); const r = await g.js(() => window.F.shoot(1 / 30, 0.85)), f = `.tmp/film/${s.id}-${j}.jpg`; writeFileSync(f, Buffer.from(r.s, 'base64')); files.push(f); if (j === 1) console.log(s.id, 'world t', r.wt.toFixed(1), 'step', r.i, 'moon', r.moon.map((x) => x.toFixed(2)).join(' ')); } execFileSync('convert', [...files, '+append', '-gravity', 'NorthWest', '-pointsize', '26', '-fill', 'white', '-undercolor', '#0008', '-annotate', '+6+6', `${s.id} ch${s.ch}`, '-quality', '88', `shots/film-${s.id}.jpg`]); return; }
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p', `.tmp/film/${s.id}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < n; i++) { const r = await g.js(([dt, k]) => window.F.shoot(dt, 0.96, k), [1 / fps, s.speed ?? 1]); log.push([+r.moon[0].toFixed(4), +r.moon[1].toFixed(4), r.i]); if (!ff.stdin.write(Buffer.from(r.s, 'base64'))) await new Promise((f) => ff.stdin.once('drain', f)); if (i % 20 === 19) await new Promise((f) => setTimeout(f, 0)); }
  ff.stdin.end(); await new Promise((f) => ff.once('close', f)); writeFileSync(`.tmp/film/${s.id}.json`, JSON.stringify({ fps, n, moon: log })); console.log(s.id, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
