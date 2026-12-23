// Development harness: no UI, everything scriptable from outside. Used by tools/shot.mjs.
import { LEVELS, levelById } from './levels/index.ts';
import { Camera } from './render/camera.ts';
import { Renderer } from './render/renderer.ts';
import { initOcean } from './sim/water.ts';
import { World } from './sim/world.ts';
import * as M from './core/math.ts';
import { play } from './sim/bot.ts';
const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'; document.body.style.margin = '0'; document.body.append(cv);
const api: any = { M, LEVELS, ready: false };
(window as any).P = api;
(async () => {
  await initOcean(); const r = new Renderer(cv), cam = new Camera(); let time = 0;
  api.r = r; api.cam = cam;
  api.load = (id: string, q = 2) => { api.w?.dispose(); r.quality = q as 0 | 1 | 2; const w = (api.w = new World(levelById(id) ?? LEVELS[0])); for (const _ of r.load(w)); const e = w.def.camera?.at ?? w.walkers[0].pos; cam.focus = M.norm(e as any); cam.up = M.tangent([0, 1, 0], cam.focus); cam.zoom = w.def.camera?.zoom ?? 0; };
  api.sim = (secs: number) => { for (let i = 0; i < secs * 60; i++) { api.w.step(); for (const e of api.w.events) r.event(e, api.w); api.w.events.length = 0; } };
  /** Run the chapter's own solution up to game time t, leaving the world there. */
  api.solve = (t: number) => { const res = play(api.w.def, api.w.def.solution, { limit: t }); api.w.dispose(); api.w = res.world; };
  api.draw = (dt = 1 / 60) => { time += dt; r.resize(innerWidth, innerHeight, devicePixelRatio); cam.update(innerWidth / innerHeight); r.render(api.w, cam, { dt, time }); r.gl.finish(); };
  api.look = (lat: number, lon: number) => { cam.focus = M.ll(lat, lon); cam.up = M.tangent([0, 1, 0], cam.focus); };
  /** Centre the camera on a walker/entity. */
  api.on = (id: string, zoom = 1, tilt = 55, yaw = 0) => { cam.focus = api.w.entityAt(id); cam.up = M.tangent([0, 1, 0], cam.focus); cam.tilt = tilt * M.DEG; cam.zoom = zoom; cam.orbit(yaw * M.DEG, 0); };
  api.err = () => r.gl.getError(); api.ready = true;
})().catch((e) => { api.error = String(e?.stack ?? e); });
