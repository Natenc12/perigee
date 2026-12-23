// Drives the real built game in headless Chromium: dist/index.html, or the file named by the GAME environment variable (GAME=.tmp/mine.html node tools/…).
//   import { open } from './drive.mjs'; const g = await open({ size: '960x600', save: {...} });
//   g.ff(secs)  run the game that long without drawing (fast) · g.shot('name') → shots/name.png · g.js(fn, arg) · g.key('KeyA', secs) · g.drag([x0,y0],[x1,y1]) · g.close()
//   Always `await g.close()`. From the shell: node tools/drive.mjs --chapter 1 --t 5 --shots play [--size 390x844 --touch] [--finished]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const require = createRequire('/opt/node22/lib/node_modules/'), { chromium } = require('playwright');
export async function open(o = {}) {
  const [width, height] = (o.size ?? '960x600').split('x').map(Number), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: o.dpr ?? 1, hasTouch: !!o.touch, isMobile: !!o.touch, reducedMotion: o.calm ? 'reduce' : 'no-preference' }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message + '\n' + (e.stack ?? '').split('\n').slice(0, 4).join('\n'))); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|fallback/.test(m.text())) errors.push(m.type() + ' ' + m.text()); });
  if (o.save) await page.addInitScript((s) => localStorage.setItem('perigee.v1', JSON.stringify(s)), o.save);
  // Drawing is slow without a GPU: the page's own loop is parked, and tests turn the crank.
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.__park = true; window.requestAnimationFrame = (f) => raf((t) => { if (f.name === 'frame' || (window.perigee && f === window.perigee.frame)) { if (!window.__park) f(t); } else f(t); }); });
  await page.goto(pathToFileURL(resolve(o.file ?? process.env.GAME ?? 'dist/index.html')).href); mkdirSync('shots', { recursive: true });
  const js = (f, a) => page.evaluate(f, a), g = {
    page, js, errors, async ready() { await page.waitForFunction(() => window.perigee && window.perigee.mode !== 'loading' && !window.perigee.busyLoading, null, { timeout: 45000 }); },
    /** Advance `secs` of game time without drawing; lets timers and promises run in between. */
    ff: (secs, dt = 1 / 30) => js(async ([secs, dt]) => { const p = window.perigee, r = p.r, d = r.render; r.render = (w, cam, o) => { r.lights.length = 0; r.batches.begin(); r.actors.collect(w, cam, o); r.fx.collect(w, cam, o); r.planet.upload(w, o.dt); }; try { for (let t = 0, i = 0; t < secs; t += dt, i++) { p.tick(dt); if (i % 20 === 19) await new Promise((f) => setTimeout(f, 0)); } } finally { r.render = d; } }, [secs, dt]),
    draw: (n = 1) => js((n) => { for (let i = 0; i < n; i++) window.perigee.tick(1 / 60, 1 / 60); }, n),
    async shot(name, n = 1) { await g.draw(n); await g.js(() => new Promise((f) => setTimeout(f, 30))); const path = `shots/${name}.png`; await js(() => { const c = document.getElementById('sea'); window.perigee.tick(1 / 60, 1 / 60); const i = window.__img ??= Object.assign(document.body.insertBefore(new Image(), c.nextSibling), { style: 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none' }); i.src = c.toDataURL('image/jpeg', 0.95); i.hidden = false; return i.decode().catch(() => {}); }); await page.screenshot({ path }); await js(() => { window.__img.hidden = true; }); console.log(path); return path; },
    async begin(i) { await js((i) => { window.perigee.begin(i); }, i); }, async key(code, secs) { await page.keyboard.down(code); await g.ff(secs); await page.keyboard.up(code); }, async drag(a, b, steps = 12) { await page.mouse.move(...a); await page.mouse.down(); for (let i = 1; i <= steps; i++) { await page.mouse.move(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps); await g.ff(0.05); } await page.mouse.up(); },
    async close() { if (errors.length) console.log('ERRORS\n' + errors.join('\n')); await browser.close(); return errors; },
  };
  await g.ready(); return g;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = {}; for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) { const v = process.argv[i + 1]; a[process.argv[i].slice(2)] = !v || v.startsWith('--') ? true : v; }
  const save = a.finished ? { progress: { unlocked: 12, done: {}, finished: true, last: 0 }, settings: { quality: a.hq ? 'high' : 'medium' } } : a.chapter ? { progress: { unlocked: 12, done: {}, finished: false, last: 0 }, settings: { quality: a.hq ? 'high' : 'medium' } } : undefined;
  const g = await open({ size: a.size, touch: a.touch, save }); try { const n = a.shots === true || !a.shots ? 'drive' : a.shots; if (a.chapter) { await g.begin(+a.chapter - 1); await g.page.waitForFunction(() => window.perigee.mode === 'play', null, { timeout: 40000 }); } await g.ff(+(a.t ?? 2)); if (a.js) console.log(await g.js((s) => (0, eval)(s), a.js)); await g.shot(n); } finally { await g.close(); }
}
