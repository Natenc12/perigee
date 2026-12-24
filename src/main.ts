import { createAudio } from './audio/index.ts';
import { Game } from './game/game.ts';
import { forget, hasSave, loadSave } from './game/save.ts';
import { Renderer } from './render/renderer.ts';
import { initOcean } from './sim/water.ts';
import { createUi } from './ui/index.ts';

const $ = (id: string) => document.getElementById(id)!, canvas = $('sea') as HTMLCanvasElement, root = $('ui'), plate = $('sorry');
/** The one screen that must work when nothing else does: plain words, and something to press. */
const sorry = (m: string | null, ...ways: [string, () => void][]) => {
  plate.hidden = m === null; if (m === null) return; plate.querySelector('p')!.textContent = m;
  plate.querySelector('div')!.replaceChildren(...ways.map(([t, f]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; return b; })); plate.querySelector('button')?.focus();
};
let late = 0; // lost graphics mostly come back within a second or two, and the chapter goes on: only when they do not is there something to press, so that nobody who is just pressing Enter loses it
addEventListener('keydown', (e) => { if (!plate.hidden) e.stopImmediatePropagation(); }, { capture: true }); // registered before anybody else's: while it is up, Tab and Enter are its own
let failed = false; // once the game could not be set, nothing takes that plate away again
const again: [string, () => void] = ['Reload', () => location.reload()], afresh: [string, () => void] = ['Set the saved game aside and start afresh', () => { forget(); location.reload(); }];
const broke = (e: unknown) => {
  console.error(e); failed = true; const s = String((e as Error)?.message ?? e), ways = hasSave() ? [again, afresh] : [again];
  if (/lost/.test(s) || canvas.getContext('webgl2')?.isContextLost() || /^shader: .*: ?(null|undefined)?$/.test(s.split('\n')[0])) /* a driver that refuses a plate says why; one that has gone says nothing */ sorry('The graphics card let go of the picture before it was finished. Loading the page again usually mends it.', again);
  else if (/^shader|compile|link/i.test(s)) sorry('This graphics driver would not take one of the plates Perigee is printed from. A newer browser or driver may. ' + (s.match(/ERROR:[^\n]{0,120}/)?.[0] ?? ''), again);
  else if (s === 'webgl2') sorry('Perigee draws its sea with WebGL 2, and this browser has it switched off. Any recent Chrome, Edge, Firefox or Safari will do.', again);
  else sorry('Something went wrong while the tide was being set. ' + s.slice(0, 160), ...ways);
};
// The browser gives lost graphics back only if somebody says beforehand that they are wanted. Come back too late for this page, they are there for the next.
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { if (!failed) return; try { if (sessionStorage.getItem('perigee.again')) return; sessionStorage.setItem('perigee.again', '1'); } catch { return; } location.reload(); });
(async () => {
  const ui = createUi(), audio = createAudio(), save = loadSave(), game = new Game(canvas, new Renderer(canvas), ui, audio, save); (window as unknown as { perigee: Game }).perigee = game;
  game.trouble = (what, e) => { clearTimeout(late); if (what === 'lost' && !e && !failed) { const m = 'The graphics card let go of the picture. It usually comes back by itself in a moment.'; sorry(m); late = window.setTimeout(() => { if (!failed && !plate.hidden) sorry('The graphics card let go of the picture, and has not brought it back yet. ' + (hasSave() ? 'Your place is saved: load the page, and go on from this chapter.' : 'Loading the page again usually mends it.'), again); }, 7000); return; } return (failed ? undefined : what === null ? sorry(null) : what === 'lost' ? sorry('The picture could not be printed again. ' + (hasSave() ? 'Your place is saved: load the page and go on from this chapter.' : 'Load the page again, please.'), again) : broke(e)); };
  ui.mount(root, game); ui.loading(0.05); await initOcean(); ui.loading(0.2); requestAnimationFrame(game.frame); await game.boot();
})().catch(broke);
