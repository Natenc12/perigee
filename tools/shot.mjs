// node tools/shot.mjs <level-id> [--out shots/x.png] [--moon lat,lon] [--near k] [--t secs settle] [--solve gameSecs] [--look lat,lon | --on entityId] [--zoom 0 (whole globe) .. 1 (close)] [--tilt deg] [--yaw deg] [--size WxH] [--dpr 1] [--q 0..2] [--js "code using P"] 
//   Renders the real WebGL frame in headless Chromium (software GL: a 1280x720 frame takes a few seconds).
import { build } from 'esbuild'; import { args, only } from './lib.mjs'; import { mkdirSync, writeFileSync } from 'node:fs'; import { dirname } from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const a = args(), out = a.out ?? `shots/${a._[0] ?? 'dev'}.png`; mkdirSync(dirname(out), { recursive: true });
const b = await build({ entryPoints: ['src/dev.ts'], bundle: true, format: 'iife', write: false, target: 'es2022', logLevel: 'error', plugins: only(a._) });
const [W, H] = (a.size ?? '1280x720').split('x').map(Number);
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await br.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: +(a.dpr ?? 1) });
pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) console.log(m.type() + ':', m.text()); }); pg.on('pageerror', (e) => console.log('pageerror:', e.message));
await pg.setContent('<!doctype html><body></body>'); await pg.addScriptTag({ content: b.outputFiles[0].text }); await pg.waitForFunction('P.ready||P.error', null, { timeout: 60000 });
const e = await pg.evaluate('P.error'); if (e) { console.log(e); await br.close(); process.exit(1); }
const q = (s) => s.split(',').map(Number); const t0 = Date.now();
await pg.evaluate(({ id, a, m, look }) => { const P = window.P; P.load(id, a.q === undefined ? 2 : +a.q); if (a.solve) P.solve(+a.solve); if (m) { const d = P.M.ll(m[0], m[1]); P.w.moon.target = d; if (!a.solve) P.w.moon.dir = d; } if (a.near) P.w.moon.near = P.w.moon.nearTarget = +a.near; P.sim(+(a.t ?? 3)); if (look) P.look(look[0], look[1]); if (a.on) P.on(a.on); if (a.zoom) P.cam.zoom = +a.zoom; if (a.tilt) P.cam.tilt = +a.tilt * P.M.DEG; if (a.yaw) P.cam.orbit(+a.yaw * P.M.DEG, 0); if (a.js) (0, eval)(a.js); P.draw(); P.draw(); }, { id: a._[0], a, m: a.moon && q(a.moon), look: a.look && q(a.look) });
const url = await pg.evaluate(() => { window.P.draw(); return document.querySelector('canvas').toDataURL('image/png'); }); writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
console.log(out, 'glError', await pg.evaluate('P.err()'), Date.now() - t0 + 'ms'); await br.close();
