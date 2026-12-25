// Every mark the interface prints: moons by phase, the lamp, Ebba at five ages, the gestures. Coordinates are a little uneven on purpose, as if cut by hand.
import type { Age } from '../sim/types.ts';
import type { Device, Gesture } from './verbs.ts';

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
/** Thirteen chapters, most of a month: a crescent, the full moon on the seventh, a crescent again. (Never thinner than that: a sliver on a plate this small is read as a dark disc.) */
export const phaseOf = (index: number, of = 13) => ((50 + (index / (of - 1)) * 260) / 360) * TAU;

let discs = 0;
/** A moon as inline SVG. CSS colours it: .m-dark (the unlit disc), .m-lit, .m-mare (its seas, or the full one is an empty ring), .m-rim. */
export function moon(a: number, cls = '', tilt = -20): string {
  const id = 'pg-m' + discs++, d = litPath(23.4, a); return `<svg class="moon ${cls}" viewBox="-26 -26 52 52" aria-hidden="true"><g transform="rotate(${tilt})"><circle class="m-dark" r="23.4"/><path class="m-lit" d="${d}"/><clipPath id="${id}"><path d="${d}"/></clipPath><path class="m-mare" clip-path="url(#${id})" d="${MARE}"/><circle class="m-rim" r="23.4"/></g></svg>`;
}

/** Outer edge of the whole lamp in ink (`.u`, shown only in play): the mark has to be read on the moon's own face as well as on the night. */
const L_ROOF = 'M8.8 2.2 15.6 8.3 15.1 9.6 2.6 9.5 2.2 8.4Z', L_GLASS = 'M4.2 10.6 13.7 10.7 12.6 18.4 5.4 18.3Z', L_POST = 'M8.1 19.4 10 19.4 10.2 28.6 12.6 29.4 12.7 31.2 5.2 31.1 5.4 29.3 7.9 28.7Z', L_GLOW = 'M9 .8 9 -3M2.2 4.2-.6 1.6M15.8 4.2 18.6 1.6', L_SMOKE = 'M8.6 7.4C6 4.6 11.4 2.8 8.9-.6 7.4-2.6 9.6-4.4 9-6.4M11.6 6.6C13.8 4.2 10.4 2.2 12.4-.4';
export const LAMP = `<svg class="lamp" viewBox="0 0 18 32" aria-hidden="true"><path class="u" d="${L_ROOF}${L_GLASS}${L_POST}M8 9H10V20H8Z"/><path class="u u-glow" d="${L_GLOW}"/><path class="l-glow" d="${L_GLOW}"/><path class="l-roof" d="${L_ROOF}"/><path class="l-glass" d="${L_GLASS}"/><path class="l-post" d="${L_POST}"/><g class="l-smoke"><path class="u" d="${L_SMOKE}"/><path d="${L_SMOKE}"/></g></svg>`;
/** The same, dark, without a frame: for the mark that points to one. 18 × 32. */
export const POST = `<path class="b" d="${L_ROOF}${L_GLASS}${L_POST}M8 9H10V20H8Z"/><path d="${L_ROOF}${L_POST}"/><path class="g" d="${L_GLASS}"/>`;
/** Hand lantern, for the walkers. */
export const LANTERN = `<svg class="lantern" viewBox="0 0 14 20" aria-hidden="true"><path class="l-ring" d="M4.2 5.4C4.2 1 9.9 1 9.9 5.4"/><path class="l-roof" d="M2.6 5.6 11.4 5.5 11.9 7.4 2.2 7.5Z"/><path class="l-glass" d="M3.4 8.5 10.7 8.5 10.2 15.6 3.9 15.6Z"/><path class="l-roof" d="M2.4 16.6 11.7 16.5 11.6 18.4 2.5 18.5Z"/></svg>`;

export type Who = Age | 'flora';
const FIG: Record<Who, string> = {
  // viewBox 0 0 44 60, feet at y 59, facing right. One block, one colour: hair, a gap, the coat, the lantern on its hook.
  child: `<path d="M12.3 35.4C11 27.6 15.4 23.4 20.4 23.5 25.6 23.6 28.6 27.5 28 32.4 27.6 35.9 25.4 38.3 22.2 38.7L13.2 38.6C12.5 37.6 12.4 36.5 12.3 35.4Z"/><path d="M15.6 40.2 24.6 40.3C26.4 42 27.2 43.4 28.2 44.8L33.6 43.6 34 45.7 27.9 47.7C28.8 50.4 29.5 53 30.3 55.8 24 57 14.8 57.1 9.2 55.6 10.4 49.6 12.2 44.2 15.6 40.2Z"/><path d="M14.6 57.6 18.2 57.7 18.1 59.5 14.2 59.5ZM21.8 57.7 25.4 57.5 26 59.5 21.8 59.5Z"/><path d="M32.2 47.2 36.6 47.1 36.2 53.6 32.6 53.6Z"/>`,
  youth: `<path d="M13.6 23C12.6 15.6 16.7 11.4 21.2 11.5 26 11.6 28.6 15.3 28 19.8 27.6 23 25.6 25.2 22.8 25.6L17.6 25.4C16.6 27.8 14.8 29.4 12 29.8 13.4 27.6 13.8 25.4 13.6 23Z"/><path d="M17 27.2 25.2 27.2C26.9 29.4 27.8 31.6 28.8 33.6L34.8 32 35.3 34.2 28.6 37C29.6 42.4 30.8 48.4 31.6 54 25.2 55.4 15.6 55.4 9.6 53.9 11 44 12.8 34 17 27.2Z"/><path d="M15.4 56.1 19 56.3 18.9 59.4 14.8 59.4ZM22.6 56.3 26 56.1 26.8 59.4 22.6 59.4Z"/><path d="M33.4 35.9 38.2 35.8 37.8 42.8 33.9 42.8Z"/>`,
  woman: `<path d="M13.4 17.4C12.6 10 16.9 6 21.6 6.1 26.4 6.2 29 9.9 28.4 14.4 28 17.6 26 19.8 23.2 20.2L15 20.1C13.9 19.3 13.5 18.4 13.4 17.4ZM12.9 9.8C10 9.4 8.8 11.4 9.2 13.6 9.6 15.4 11 16.2 12.2 15.9 11.8 13.6 12.1 11.6 12.9 9.8Z"/><path d="M16.8 21.8 25.6 21.8C27.7 24.6 28.6 27.4 29.6 30.2L36 28.6 36.6 30.9 29.6 33.9C31 40.6 32.4 47.4 33.4 53.8 26.4 55.5 15 55.5 8.2 53.7 9.8 42.6 11.8 30.4 16.8 21.8Z"/><path d="M15 56.2 18.8 56.4 18.7 59.4 14.4 59.4ZM23 56.4 26.6 56.2 27.4 59.4 23 59.4Z"/><path d="M34.6 32.6 39.6 32.5 39.2 39.8 35.1 39.8Z"/>`,
  elder: `<path d="M15.6 21C14.6 13.8 18.7 9.8 23.4 9.9 28.1 10 30.7 13.6 30.1 18 29.7 21.2 27.7 23.3 24.9 23.7L16.9 23.5C16 22.8 15.7 21.9 15.6 21ZM15 13.4C12.2 13 11 15 11.4 17.1 11.8 18.9 13.1 19.7 14.3 19.4 14 17.2 14.2 15.2 15 13.4Z"/><path d="M17.4 25.2 26.8 25.3C28.6 27.6 29.4 30 30.2 32.6L36.2 31.4 36.7 33.6 30.4 36.3C31.6 42.4 32.8 48.2 33.6 54 26.6 55.7 14.4 55.7 7.4 53.9 8.6 43.6 11.4 32.6 17.4 25.2Z"/><path d="M14.4 56.3 18.2 56.5 18.1 59.4 13.8 59.4ZM23 56.5 26.6 56.3 27.4 59.4 23 59.4Z"/><path d="M34.8 35.3 39.6 35.2 39.2 42.2 35.3 42.2Z"/><path d="M17 24.4 27.2 24.5C32.8 28.4 35 34 35.4 41.2L31.8 38.8 28.6 42.4 24 39.2 18.6 43.8 14 40.6 8.6 45.6 7.6 41.6 2.6 43.8C5 35.6 10 27.8 17 24.4Z"/>`,
  old: `<path d="M20.4 28.2C19 21.2 22.9 17 27.6 17 32.2 17 34.9 20.5 34.4 24.8 34 28 32.1 30.2 29.3 30.6L22 30.4C21 29.8 20.6 29.1 20.4 28.2ZM19.6 20.8C16.8 20.6 15.8 22.6 16.3 24.6 16.8 26.3 18.1 27 19.3 26.6 18.8 24.6 19 22.6 19.6 20.8Z"/><path d="M19.4 31.4C22 31.2 26 31.8 29.4 32.2 30.8 34.2 31.4 36 32 37.8L37.2 37.4 37.5 39.4 32.2 41C32.8 45.6 33 49.8 33.2 54 26.4 55.7 13.6 55.7 6.8 53.9 7.6 44.6 11.6 35.4 19.4 31.4Z"/><path d="M14.2 56.3 18 56.5 17.9 59.4 13.6 59.4ZM23 56.5 26.6 56.3 27.4 59.4 23 59.4Z"/><path d="M37.4 35.8 39.2 35.7 40.6 59.3 38.9 59.4Z"/>`,
  // her own hat, which has been sat on, and one long plait
  flora: `<path d="M5.4 13.4C8.4 10.7 12.6 9.9 15.1 9.3 15.5 5.2 17.9 2.9 21.6 2.8 25.3 2.8 27.5 5.1 28 8.8 31.4 9.1 35.8 10.6 38.4 12.9 37 14.7 34 14.9 31 14.3 25 13.1 18 13.3 12.2 15 9.4 15.8 6.8 15.4 5.4 13.4Z"/><path d="M14.9 16.3C19 15.1 24.4 14.9 28.7 15.8 28.3 18.3 26.2 20 23.6 20.3L17.2 20.3C15.9 19.4 15.1 18 14.9 16.3Z"/><path d="M13.1 17.2C11.9 20.2 9.8 22.4 9.6 26.2 9.5 28.8 10.7 30.8 12.3 32 12.4 28.6 13.4 25 15.4 21.4 14.2 20.4 13.3 19 13.1 17.2Z"/><path d="M17.2 21.9 25.8 21.9C27.8 24.6 28.7 27.4 29.6 30.2L36 28.6 36.6 30.9 29.6 33.9C30.8 40.6 32 47.4 32.8 53.8 26 55.5 15.6 55.5 9.4 53.7 10.8 46.4 12 40.4 13.6 34.4 15.6 32.2 16.6 27.6 17.2 21.9Z"/><path d="M15 56.2 18.8 56.4 18.7 59.4 14.4 59.4ZM23 56.4 26.6 56.2 27.4 59.4 23 59.4Z"/><path d="M34.6 32.6 39.6 32.5 39.2 39.8 35.1 39.8Z"/>`,
};
/** The same without a frame, to be set into another drawing: 44 × 60. */
export const person = (w: Who) => FIG[w];
export const figure = (age: Who, cls = '') => `<svg class="fig ${cls}" viewBox="0 0 44 60" aria-hidden="true">${FIG[age]}</svg>`;

/** The stamp: a worn square with a lit lamp cut out of it. */
export const SEAL = `<svg class="seal" viewBox="0 0 64 64" aria-hidden="true"><path fill-rule="evenodd" d="M4.6 3.2C16 2.2 30 3.4 41 2.6 49 2 56 2.6 60.6 3.4 61.8 14 60.8 24 61.4 34 61.8 43 61.2 53 60.2 60.6 50 61.8 40 60.8 30 61.4 20 62 11 61.4 3.8 60.4 2.6 50 3.6 41 3 31 2.5 21 2.8 11 4.6 3.2ZM31.8 9.4 46.4 21.8 45.2 24.8 18.6 24.6 17.7 22.2ZM21.8 27.2 42.4 27.5 40.2 42.2 24.2 42ZM29.8 44.4 34.2 44.5 34.9 50.6 40.6 52 40.8 55.2 23.6 55 23.9 51.9 29.2 50.7ZM10.6 13.8 15.4 17.6 13.9 19.6 8.9 15.8ZM53.6 13.6 55.3 15.7 50.3 19.7 48.8 17.7Z"/><path d="M32 29.6C34.8 33 36 35 35.3 37.4 34.7 39.4 33.6 40 32 40 30.2 40 29.1 39.2 28.7 37.4 28.2 35 29.9 32.4 32 29.6Z"/></svg>`;

export const PAUSE = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M10.4 6.6 13.6 6.2 13.9 25.4 10.8 25.9ZM18.6 6.3 21.8 6.6 21.5 25.8 18.3 25.5Z"/></svg>`;
export const ASK = `<svg viewBox="0 0 32 32" aria-hidden="true"><path class="ask-m" d="M15.4 3.4A12.8 12.8 0 1 0 28.6 17.6 10.6 10.6 0 0 1 15.4 3.4Z"/><path class="ask-q" d="M20.6 6.4C20.6 3.7 22.3 2.2 24.6 2.2 27 2.2 28.7 3.7 28.6 5.9 28.5 7.7 27.3 8.5 26.3 9.4 25.5 10.1 25.2 10.7 25.3 11.8L23.6 11.9C23.4 10.3 23.8 9.3 24.8 8.3 25.6 7.5 26.2 6.9 26.2 5.8 26.2 4.6 25.5 3.8 24.5 3.8 23.4 3.8 22.7 4.6 22.8 6.3ZM23.2 13.6 25.6 13.5 25.7 15.8 23.3 15.9Z"/></svg>`;
export const ARROW = (d: 'l' | 'r') => `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${d === 'l' ? 'M19.6 6.2 21.8 7.8 12.6 16 21.9 24.4 19.8 26 9 16.1Z' : 'M12.4 6.2 10.2 7.8 19.4 16 10.1 24.4 12.2 26 23 16.1Z'}"/></svg>`;

const HAND = 'M17.8 17.6C16.6 16.2 18.3 14.6 19.7 15.8L23.4 19.2 23.4 9.6C23.4 7.5 26.4 7.5 26.5 9.6L26.7 16.2C30 15.9 34.6 17 34.8 19.8 35 23 34.4 26 33.2 28.6L24.6 28.6C22.6 25.2 20.4 20.8 17.8 17.6Z';
const CURSOR = 'M21.6 9.4 34.2 20.8 28.6 21.4 31.8 27.6 29 28.9 26 22.6 22 26.4Z';
/** The figures on the number keys, drawn in a 32 box: the Fell one is a small capital I, and "press I" is no help to anybody. */
export const FIGURE: Record<number, string> = { 1: 'M11.6 11.4C14 10.8 15.6 9.6 16.8 7.8V24.2M12.4 24.3H21', 2: 'M11 12.2C11 9.2 13 7.6 16 7.6 19 7.6 21 9.4 20.9 12 20.8 15.6 14.2 18.8 11 24.2 14 23.6 18 24.6 21.6 23.8' };
/** A key as it is printed on a keyboard, a little out of true. */
const key = (x: number, w: number, label: string, y = 5, hh = 23) => `<path class="g-line" d="M${x + 1.4} ${y + 0.3}L${x + w - 1.2} ${y}Q${x + w} ${y} ${x + w} ${y + 1.4}L${x + w + 0.2} ${y + hh - 1.6}Q${x + w} ${y + hh} ${x + w - 1.4} ${y + hh}L${x + 1.2} ${y + hh + 0.2}Q${x} ${y + hh} ${x} ${y + hh - 1.6}L${x + 0.1} ${y + 1.6}Q${x} ${y + 0.3} ${x + 1.4} ${y + 0.3}Z"/>` + (label === '\u21b5' ? `<path class="g-line" d="M${x + w * 0.72} ${y + hh * 0.3}V${y + hh * 0.6}H${x + w * 0.28}M${x + w * 0.44} ${y + hh * 0.4}L${x + w * 0.27} ${y + hh * 0.6} ${x + w * 0.44} ${y + hh * 0.8}"/>` : /^[12]$/.test(label) ? `<path class="g-line" transform="translate(${x + w / 2 - 12.6} ${y + hh / 2 - 12.8}) scale(.78)" d="${FIGURE[+label]}"/>` : `<text class="g-t" x="${x + w / 2}" y="${y + hh * 0.7}">${label}</text>`);
const stick = (label: string) => `<circle class="g-line" cx="28" cy="17" r="12.6"/><path class="g-body" d="M28 .4 31 4H25ZM28 33.6 31 30H25ZM11.4 17 15 14V20ZM44.6 17 41 14V20Z"/><g class="g-stick"><circle class="g-moon" cx="28" cy="17" r="7.4"/><text class="g-t g-in" x="28" y="21">${label}</text></g>`;
const face = (on: number) => [[28, 6.4], [38.4, 17], [28, 27.6], [17.6, 17]].map(([x, y], i) => `<circle class="${i === on ? 'g-moon g-blink' : 'g-line'}" cx="${x}" cy="${y}" r="${i === on ? 5.4 : 4.4}"/>`).join('');
const trigger = (x: number, l: string) => `<path class="g-line" d="M${x} 29V13C${x} 6 ${x + 5} 3.4 ${x + 9} 3.4 ${x + 13} 3.4 ${x + 18} 6 ${x + 18} 13V29Z"/><text class="g-t" x="${x + 9}" y="22">${l}</text>`;
const mouse = (part: string) => `<path class="g-line" d="M17 14C17 6 22 2.6 28 2.6 34 2.6 39 6 39 14V21C39 28 34 31.4 28 31.4 22 31.4 17 28 17 21ZM17 14.4H39M28 2.6V14.4"/>${part}`;
type Pic = [x: number, w: number, svg: string];
/** The hand by itself, the tip of its finger at 0, 0. */
export const palm = (dev: Device) => (dev === 'touch' ? `<svg viewBox="-12 -6 24 30" aria-hidden="true"><path class="g-body" transform="translate(-25 -8.6)" d="${HAND}"/></svg>` : `<svg viewBox="-12 -6 24 30" aria-hidden="true"><path class="g-body" transform="translate(-21.6 -9.4)" d="${CURSOR}"/></svg>`);
/** The picture that goes with a prompt: what the hand does, on the thing it is holding. */
function picture(g: Gesture, dev: Device): Pic {
  const touch = dev === 'touch', body = `<path class="g-body" d="${touch ? HAND : CURSOR}"/>`;
  if (g === 'who') return dev === 'keys' ? [2, 46, key(3, 20, '1') + key(27, 20, '2')] : dev === 'pad' ? [10, 36, face(0)] : [6, 46, `<g transform="translate(8 2) scale(.46)">${FIG.elder}</g><g transform="translate(29 2) scale(.46)">${FIG.flora}</g>`];
  if (dev === 'keys') return g === 'drag' ? [4, 52, `<path class="g-line" d="M22.6 3.2 37.2 3 37.5 15 22.4 15.2ZM5.2 17.4 20 17.2 20.2 29.2 5 29.4ZM22.4 17.2 37.6 17.1 37.4 29.3 22.6 29.2ZM39.9 17.2 54.8 17.4 55 29.3 39.8 29.1Z"/><path class="g-body" d="M30 6 33.4 11.2 26.6 11.3ZM9.4 23.3 14.8 19.9 14.9 26.6ZM30 26.4 26.6 21.2 33.4 21.1ZM50.5 23.3 45.1 19.9 45 26.6Z"/>`]
    : g === 'tap' ? [0, 62, key(1, 29, 'Tab') + key(34, 26, '\u21b5')] : g === 'near' ? [2, 46, key(3, 20, 'Z') + key(27, 20, 'X')] : g === 'turn' ? [2, 46, key(3, 20, 'Q') + key(27, 20, 'E')] : [2, 46, key(3, 20, '–') + key(27, 20, '=')];
  if (dev === 'pad') return g === 'drag' ? [9, 38, stick('L')] : g === 'turn' ? [9, 38, stick('R')] : g === 'tap' ? [10, 36, face(2)] : g === 'near' ? [4, 48, trigger(6, 'L') + trigger(31, 'R')]
    : [11, 34, `<path class="g-line" d="M22.6 2.6H33.4V11.6H42.4V22.4H33.4V31.4H22.6V22.4H13.6V11.6H22.6Z"/><path class="g-body g-blink" d="M28 6 31 10H25ZM28 28 31 24H25Z"/>`];
  if (g === 'drag') return [2, 57, `<path class="g-line g-dash" d="M4 24C14 9 38 5 56 15"/><g class="g-move"><circle class="g-moon" cx="20" cy="12" r="8.2"/><g transform="translate(-3.6 3.4)">${body}</g></g>`];
  if (g === 'tap') return [8, 32, `<ellipse class="g-line g-ring" cx="${touch ? 25 : 22}" cy="${touch ? 9 : 10}" rx="7" ry="5.6"/><ellipse class="g-line g-ring g-ring2" cx="${touch ? 25 : 22}" cy="${touch ? 9 : 10}" rx="13" ry="9.6"/><g class="g-press">${body}</g>`];
  if (g === 'near') return [19, 20, `<path class="g-line" d="M30 3V29M25 3H30M27 9.5H30M25 16H30M27 22.5H30M25 29H30"/><circle class="g-moon g-slide" cx="30" cy="9" r="5.6"/>`];
  if (g === 'turn') return touch ? [6, 46, `<path class="g-line g-dash" d="M9 23C17 30 39 30 47 23"/><path class="g-line" d="M41.6 21.8 47.6 22.4 46.4 28.4"/><g class="g-swing"><circle class="g-line" cx="22" cy="12" r="7"/><circle class="g-line" cx="36" cy="10" r="7"/><circle class="g-moon" cx="22" cy="12" r="3.6"/><circle class="g-moon" cx="36" cy="10" r="3.6"/></g>`]
    : [4, 48, mouse('<path class="g-moon" d="M29.8 4.4C34 4.8 37.2 7.8 37.4 12.8H29.8Z"/>') + '<path class="g-line" d="M11.6 12.6 6.4 17 11.6 21.4M44.4 12.6 49.6 17 44.4 21.4"/>'];
  return touch ? [10, 36, `<path class="g-line" d="M20 24 13 30.6M13.2 24.8 12.6 31 18.8 31M36 10 43 3.4M42.8 9.2 43.4 3 37.2 3"/><circle class="g-line" cx="24.4" cy="20.4" r="4.6"/><circle class="g-line" cx="31.6" cy="13.6" r="4.6"/>`]
    : [10, 36, mouse('<rect class="g-moon g-roll" x="25.8" y="5.4" width="4.4" height="7.4" rx="2.2"/>')];
}
export function gesture(g: Gesture, dev: Device): string { const [x, w, d] = picture(g, dev); return `<svg class="gest g-${g}" viewBox="${x} 0 ${w} 34" style="width:${(w / 17).toFixed(2)}em" aria-hidden="true">${d}</svg>`; }
