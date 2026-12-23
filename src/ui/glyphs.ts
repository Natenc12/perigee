// Every mark the interface prints: moons by phase, the lamp, Ebba at five ages, the gestures. Coordinates are a little uneven on purpose, as if cut by hand.
import type { Age } from '../sim/types.ts';

export const TAU = Math.PI * 2;
/** Deterministic noise for cut edges. */
export const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const f1 = (v: number) => Math.round(v * 100) / 100;

/** The lit part of a moon of radius r at the origin. `a` runs 0 new → π full → 2π new; waxing light comes from the right. */
export function litPath(r: number, a: number): string {
  a = ((a % TAU) + TAU) % TAU; const wax = a <= Math.PI, k = Math.cos(a), rx = f1(Math.abs(k) * r); r = f1(r);
  return wax ? `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r}Z` : `M0 ${-r}A${r} ${r} 0 0 0 0 ${r}A${rx} ${r} 0 0 ${k > 0 ? 1 : 0} 0 ${-r}Z`;
}
/** The same shape for large sizes, with the small unevenness of a block cut by hand. */
export function cutPath(r: number, a: number, seed = 1): string {
  a = ((a % TAU) + TAU) % TAU; const n = 150, R = rng(seed), w = [R() * 6, R() * 6, R() * 6, R() * 6], wob = (t: number) => r * (1 + 0.0024 * Math.sin(t * 4 + w[0]) + 0.0017 * Math.sin(t * 9 + w[1]) + 0.0009 * Math.sin(t * 19 + w[2]) + 0.0006 * Math.sin(t * 41 + w[3])), wax = a <= Math.PI, k = Math.cos(a), p: string[] = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI, q = wob(wax ? t : -t); p.push(`${f1((wax ? 1 : -1) * Math.sin(t) * q)} ${f1(-Math.cos(t) * q)}`); } for (let i = n; i >= 0; i--) { const t = (i / n) * Math.PI, q = wob(t + 9) * (Math.abs(k) > 0.999 ? wob(wax ? -t : t) / wob(t + 9) : 1); p.push(`${f1((wax ? 1 : -1) * k * Math.sin(t) * q)} ${f1(-Math.cos(t) * wob(wax ? t : -t))}`); }
  return 'M' + p.join('L') + 'Z';
}
/** The grey seas, for a disc of radius 23.4. */
export const MARE = 'M-10.6-14.2C-5-17.6 1-14.8 .4-9.6-.4-5.6-4.6-6.2-6-2.4-7.6 1.8-13.8 2.2-16.6-2-18.4-6.2-15.6-11.4-10.6-14.2ZM4.6-6.8C8.4-9.2 14.2-7.6 15.2-3.4 15.6 .4 11.8 1.8 8.6 1.4 4.4 .8 2-4.8 4.6-6.8ZM-8.6 7.4C-4.4 5 .8 7 1.4 10.8 1.8 14.6-2.8 16-6.6 15-10.8 14.2-12.8 10-8.6 7.4ZM10.4 8.4C12.8 7.4 15.6 9 15.2 11.2 14.6 13.8 11.4 14.2 10 12.8 8.6 11.4 8.4 9.4 10.4 8.4Z';
/** Thirteen chapters, one month: a sliver, the full moon on the seventh, a sliver again. */
export const phaseOf = (index: number, of = 13) => ((30 + (index / (of - 1)) * 300) / 360) * TAU;

/** A moon as inline SVG. CSS colours it: .m-dark (the unlit disc), .m-lit, .m-rim. */
export function moon(a: number, cls = '', tilt = -20): string {
  return `<svg class="moon ${cls}" viewBox="-26 -26 52 52" aria-hidden="true"><g transform="rotate(${tilt})"><circle class="m-dark" r="23.4"/><path class="m-lit" d="${litPath(23.4, a)}"/><circle class="m-rim" r="23.4"/></g></svg>`;
}

export const LAMP = `<svg class="lamp" viewBox="0 0 18 32" aria-hidden="true"><path class="l-glow" d="M9 .8 9 -3M2.2 4.2-.6 1.6M15.8 4.2 18.6 1.6"/><path class="l-roof" d="M8.8 2.2 15.6 8.3 15.1 9.6 2.6 9.5 2.2 8.4Z"/><path class="l-glass" d="M4.2 10.6 13.7 10.7 12.6 18.4 5.4 18.3Z"/><path class="l-post" d="M8.1 19.4 10 19.4 10.2 28.6 12.6 29.4 12.7 31.2 5.2 31.1 5.4 29.3 7.9 28.7Z"/></svg>`;
/** Hand lantern, for the walkers. */
export const LANTERN = `<svg class="lantern" viewBox="0 0 14 20" aria-hidden="true"><path class="l-ring" d="M4.2 5.4C4.2 1 9.9 1 9.9 5.4"/><path class="l-roof" d="M2.6 5.6 11.4 5.5 11.9 7.4 2.2 7.5Z"/><path class="l-glass" d="M3.4 8.5 10.7 8.5 10.2 15.6 3.9 15.6Z"/><path class="l-roof" d="M2.4 16.6 11.7 16.5 11.6 18.4 2.5 18.5Z"/></svg>`;

const FIG: Record<Age, string> = {
  // viewBox 0 0 44 60, feet at y 59, facing right. One block, one colour: hair, a gap, the coat, the lantern on its hook.
  child: `<path d="M12.3 35.4C11 27.6 15.4 23.4 20.4 23.5 25.6 23.6 28.6 27.5 28 32.4 27.6 35.9 25.4 38.3 22.2 38.7L13.2 38.6C12.5 37.6 12.4 36.5 12.3 35.4Z"/><path d="M15.6 40.2 24.6 40.3C26.4 42 27.2 43.4 28.2 44.8L33.6 43.6 34 45.7 27.9 47.7C28.8 50.4 29.5 53 30.3 55.8 24 57 14.8 57.1 9.2 55.6 10.4 49.6 12.2 44.2 15.6 40.2Z"/><path d="M14.6 57.6 18.2 57.7 18.1 59.5 14.2 59.5ZM21.8 57.7 25.4 57.5 26 59.5 21.8 59.5Z"/><path d="M32.2 47.2 36.6 47.1 36.2 53.6 32.6 53.6Z"/>`,
  youth: `<path d="M13.6 23C12.6 15.6 16.7 11.4 21.2 11.5 26 11.6 28.6 15.3 28 19.8 27.6 23 25.6 25.2 22.8 25.6L17.6 25.4C16.6 27.8 14.8 29.4 12 29.8 13.4 27.6 13.8 25.4 13.6 23Z"/><path d="M17 27.2 25.2 27.2C26.9 29.4 27.8 31.6 28.8 33.6L34.8 32 35.3 34.2 28.6 37C29.6 42.4 30.8 48.4 31.6 54 25.2 55.4 15.6 55.4 9.6 53.9 11 44 12.8 34 17 27.2Z"/><path d="M15.4 56.1 19 56.3 18.9 59.4 14.8 59.4ZM22.6 56.3 26 56.1 26.8 59.4 22.6 59.4Z"/><path d="M33.4 35.9 38.2 35.8 37.8 42.8 33.9 42.8Z"/>`,
  woman: `<path d="M13.4 17.4C12.6 10 16.9 6 21.6 6.1 26.4 6.2 29 9.9 28.4 14.4 28 17.6 26 19.8 23.2 20.2L15 20.1C13.9 19.3 13.5 18.4 13.4 17.4ZM12.9 9.8C10 9.4 8.8 11.4 9.2 13.6 9.6 15.4 11 16.2 12.2 15.9 11.8 13.6 12.1 11.6 12.9 9.8Z"/><path d="M16.8 21.8 25.6 21.8C27.7 24.6 28.6 27.4 29.6 30.2L36 28.6 36.6 30.9 29.6 33.9C31 40.6 32.4 47.4 33.4 53.8 26.4 55.5 15 55.5 8.2 53.7 9.8 42.6 11.8 30.4 16.8 21.8Z"/><path d="M15 56.2 18.8 56.4 18.7 59.4 14.4 59.4ZM23 56.4 26.6 56.2 27.4 59.4 23 59.4Z"/><path d="M34.6 32.6 39.6 32.5 39.2 39.8 35.1 39.8Z"/>`,
  elder: `<path d="M15.6 21C14.6 13.8 18.7 9.8 23.4 9.9 28.1 10 30.7 13.6 30.1 18 29.7 21.2 27.7 23.3 24.9 23.7L16.9 23.5C16 22.8 15.7 21.9 15.6 21ZM15 13.4C12.2 13 11 15 11.4 17.1 11.8 18.9 13.1 19.7 14.3 19.4 14 17.2 14.2 15.2 15 13.4Z"/><path d="M17.4 25.2 26.8 25.3C28.6 27.6 29.4 30 30.2 32.6L36.2 31.4 36.7 33.6 30.4 36.3C31.6 42.4 32.8 48.2 33.6 54 26.6 55.7 14.4 55.7 7.4 53.9 8.6 43.6 11.4 32.6 17.4 25.2Z"/><path d="M14.4 56.3 18.2 56.5 18.1 59.4 13.8 59.4ZM23 56.5 26.6 56.3 27.4 59.4 23 59.4Z"/><path d="M34.8 35.3 39.6 35.2 39.2 42.2 35.3 42.2Z"/>`,
  old: `<path d="M20.4 28.2C19 21.2 22.9 17 27.6 17 32.2 17 34.9 20.5 34.4 24.8 34 28 32.1 30.2 29.3 30.6L22 30.4C21 29.8 20.6 29.1 20.4 28.2ZM19.6 20.8C16.8 20.6 15.8 22.6 16.3 24.6 16.8 26.3 18.1 27 19.3 26.6 18.8 24.6 19 22.6 19.6 20.8Z"/><path d="M19.4 31.4C22 31.2 26 31.8 29.4 32.2 30.8 34.2 31.4 36 32 37.8L37.2 37.4 37.5 39.4 32.2 41C32.8 45.6 33 49.8 33.2 54 26.4 55.7 13.6 55.7 6.8 53.9 7.6 44.6 11.6 35.4 19.4 31.4Z"/><path d="M14.2 56.3 18 56.5 17.9 59.4 13.6 59.4ZM23 56.5 26.6 56.3 27.4 59.4 23 59.4Z"/><path d="M37.4 35.8 39.2 35.7 40.6 59.3 38.9 59.4Z"/>`,
};
export const figure = (age: Age, cls = '') => `<svg class="fig ${cls}" viewBox="0 0 44 60" aria-hidden="true">${FIG[age]}</svg>`;

/** The stamp: a worn square with a lit lamp cut out of it. */
export const SEAL = `<svg class="seal" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="M4.6 3.2C16 2.2 30 3.4 41 2.6 49 2 56 2.6 60.6 3.4 61.8 14 60.8 24 61.4 34 61.8 43 61.2 53 60.2 60.6 50 61.8 40 60.8 30 61.4 20 62 11 61.4 3.8 60.4 2.6 50 3.6 41 3 31 2.5 21 2.8 11 4.6 3.2ZM31.8 9.4 46.4 21.8 45.2 24.8 18.6 24.6 17.7 22.2ZM21.8 27.2 42.4 27.5 40.2 42.2 24.2 42ZM29.8 44.4 34.2 44.5 34.9 50.6 40.6 52 40.8 55.2 23.6 55 23.9 51.9 29.2 50.7ZM10.6 13.8 15.4 17.6 13.9 19.6 8.9 15.8ZM53.6 13.6 55.3 15.7 50.3 19.7 48.8 17.7Z"/><path d="M32 29.6C34.8 33 36 35 35.3 37.4 34.7 39.4 33.6 40 32 40 30.2 40 29.1 39.2 28.7 37.4 28.2 35 29.9 32.4 32 29.6Z"/></svg>`;

export const PAUSE = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10.4 6.6 13.6 6.2 13.9 25.4 10.8 25.9ZM18.6 6.3 21.8 6.6 21.5 25.8 18.3 25.5Z"/></svg>`;
export const ASK = `<svg viewBox="0 0 32 32" aria-hidden="true"><path class="ask-m" d="M15.4 3.4A12.8 12.8 0 1 0 28.6 17.6 10.6 10.6 0 0 1 15.4 3.4Z"/><path class="ask-q" d="M20.6 6.4C20.6 3.7 22.3 2.2 24.6 2.2 27 2.2 28.7 3.7 28.6 5.9 28.5 7.7 27.3 8.5 26.3 9.4 25.5 10.1 25.2 10.7 25.3 11.8L23.6 11.9C23.4 10.3 23.8 9.3 24.8 8.3 25.6 7.5 26.2 6.9 26.2 5.8 26.2 4.6 25.5 3.8 24.5 3.8 23.4 3.8 22.7 4.6 22.8 6.3ZM23.2 13.6 25.6 13.5 25.7 15.8 23.3 15.9Z"/></svg>`;
export const ARROW = (d: 'l' | 'r') => `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${d === 'l' ? 'M19.6 6.2 21.8 7.8 12.6 16 21.9 24.4 19.8 26 9 16.1Z' : 'M12.4 6.2 10.2 7.8 19.4 16 10.1 24.4 12.2 26 23 16.1Z'}"/></svg>`;

const HAND = 'M17.8 17.6C16.6 16.2 18.3 14.6 19.7 15.8L23.4 19.2 23.4 9.6C23.4 7.5 26.4 7.5 26.5 9.6L26.7 16.2C30 15.9 34.6 17 34.8 19.8 35 23 34.4 26 33.2 28.6L24.6 28.6C22.6 25.2 20.4 20.8 17.8 17.6Z';
const CURSOR = 'M21.6 9.4 34.2 20.8 28.6 21.4 31.8 27.6 29 28.9 26 22.6 22 26.4Z';
export type Gesture = 'drag' | 'tap' | 'near' | 'keys' | 'turn' | 'zoom' | 'who';
/** Which drawing belongs with a prompt, read from its words. */
export function gestureOf(text: string): Gesture | null {
  const t = text.toLowerCase();
  if (/\b(keys?|arrows?|press|spacebar|space bar|wasd|button|stick)\b/.test(t)) return 'keys';
  if (/\b(zoom|pinch|scroll|wheel)\b/.test(t)) return 'zoom';
  if (/\b(closer|nearer|farther|further|far away|far off|distance|scale|slider?|near)\b/.test(t) && !/\b(tap|click)\b/.test(t)) return 'near';
  if (/\b(switch|swap|choose who|names?)\b/.test(t)) return 'who';
  if (/\b(turn|rotate|orbit|spin|look (a)?round|empty sky)\b/.test(t)) return 'turn';
  if (/\b(tap|click|call|touch)\b/.test(t)) return 'tap';
  if (/\b(drag|move|pull|swing|slide|moon)\b/.test(t)) return 'drag';
  return null;
}
export function gesture(g: Gesture, touch: boolean): string {
  const p = touch ? HAND : CURSOR, body = `<path class="g-body" d="${p}"/>`;
  const inner: Record<Gesture, string> = {
    drag: `<path class="g-line g-dash" d="M4 24C14 9 38 5 56 15"/><path class="g-line" d="M50.8 9.8 56.4 15.2 49.4 17.4"/><g class="g-move"><circle class="g-moon" cx="20" cy="12" r="8.2"/><g transform="translate(-3.6 3.4)">${body}</g></g>`,
    tap: `<ellipse class="g-line g-ring" cx="${touch ? 25 : 22}" cy="${touch ? 9 : 10}" rx="7" ry="5.6"/><ellipse class="g-line g-ring g-ring2" cx="${touch ? 25 : 22}" cy="${touch ? 9 : 10}" rx="13" ry="9.6"/><g class="g-press">${body}</g>`,
    near: `<path class="g-line" d="M30 3V29M25 3H30M27 9.5H30M25 16H30M27 22.5H30M25 29H30"/><circle class="g-moon g-slide" cx="30" cy="9" r="5.6"/>`,
    keys: `<path class="g-line" d="M22.6 3.2 37.2 3 37.5 15 22.4 15.2ZM5.2 17.4 20 17.2 20.2 29.2 5 29.4ZM22.4 17.2 37.6 17.1 37.4 29.3 22.6 29.2ZM39.9 17.2 54.8 17.4 55 29.3 39.8 29.1Z"/><path class="g-body" d="M30 6 33.4 11.2 26.6 11.3ZM9.4 23.3 14.8 19.9 14.9 26.6ZM30 26.4 26.6 21.2 33.4 21.1ZM50.5 23.3 45.1 19.9 45 26.6Z"/>`,
    turn: `<circle class="g-line" cx="26" cy="16" r="11.4"/><path class="g-line g-dash" d="M10 21.4C20 27.4 36 27 46 20.6"/><path class="g-line" d="M40 19.6 46.6 20.2 45 26.6"/>`,
    zoom: `<circle class="g-line g-dash" cx="28" cy="16" r="13"/><circle class="g-line g-pulse" cx="28" cy="16" r="6.4"/>`,
    who: `<g transform="translate(8 2) scale(.46)">${FIG.woman}</g><g transform="translate(30 2) scale(.46)" opacity=".5">${FIG.elder}</g>`,
  };
  const [x, w] = ({ drag: [2, 57], tap: [8, 32], near: [19, 20], keys: [4, 52], turn: [8, 41], zoom: [13, 30], who: [6, 46] } as Record<Gesture, number[]>)[g];
  return `<svg class="gest g-${g}" viewBox="${x} 0 ${w} 34" style="width:${(w / 17).toFixed(2)}em" aria-hidden="true">${inner[g]}</svg>`;
}
