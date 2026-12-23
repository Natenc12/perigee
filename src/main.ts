import { createAudio } from './audio/index.ts';
import { Game } from './game/game.ts';
import { loadSave } from './game/save.ts';
import { Renderer } from './render/renderer.ts';
import { initOcean } from './sim/water.ts';
import { createUi } from './ui/index.ts';

const canvas = document.getElementById('sea') as HTMLCanvasElement, root = document.getElementById('ui') as HTMLElement, sorry = (m: string) => { const p = document.getElementById('sorry')!; p.hidden = false; p.querySelector('p')!.textContent = m; };
(async () => {
  const ui = createUi(), audio = createAudio(), save = loadSave(); let r: Renderer;
  try { r = new Renderer(canvas); } catch (e) { console.error(e); return sorry(String(e).includes('webgl2') ? 'Perigee draws its sea with WebGL 2, and this browser has it switched off. Any recent Chrome, Edge, Firefox or Safari will do.' : 'The graphics driver refused to print. ' + String(e).slice(0, 200)); }
  const game = new Game(canvas, r, ui, audio, save); (window as unknown as { perigee: Game }).perigee = game;
  ui.mount(root, game); ui.loading(0.05); await initOcean(); ui.loading(0.2); await game.boot(); requestAnimationFrame(game.frame);
})().catch((e) => { console.error(e); sorry('Something went wrong while the tide was being set. ' + String(e?.message ?? e).slice(0, 200)); });
