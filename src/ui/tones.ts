// Which ink goes on which paper, chapter by chapter: everything the interface prints over the scene takes its colours from the chapter's own blocks.
import { PALETTES, type Palette } from '../render/palette.ts';

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a: string, b: string, k: number) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k).toString(16).padStart(2, '0')).join('');
const lum = (c: string) => hex(c).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const PAPER = '#f3ecd9';
/** Take a colour toward `to` until paper-white (or `ink`) can be read on it. */
const until = (c: string, to: string, ink: string, k: number) => { for (let i = 0; i < 14 && contrast(c, ink) < k; i++) c = mix(c, to, 0.12); return c; };

export interface Inks { ground: string; text: string; lit: string; dark: string; fig: string }
/** The two or three blocks a chapter's card is printed from. */
export function inks(p: Palette, id: string): Inks {
  if (id === 'ice') return { ground: mix(p.skyLow, p.sky, 0.14), text: '#16264d', lit: '#ffffff', dark: mix(p.skyLow, p.sky, 0.38), fig: '#c8432f' };
  if (id === 'dawn') return { ground: mix(p.skyLow, PAPER, 0.18), text: p.ink, lit: '#fffaf0', dark: mix(p.skyLow, p.sky, 0.45), fig: '#c8432f' };
  if (id === 'noon') return { ground: mix(p.sky, p.skyLow, 0.3), text: p.ink, lit: '#fff8e6', dark: mix(p.sky, p.skyTop, 0.22), fig: '#b5341f' };
  const ground = until(mix(p.skyTop, p.sky, 0.5), '#0b1533', PAPER, 7.5); return { ground, text: PAPER, lit: '#f7f0dd', dark: mix(ground, p.skyLow, 0.24), fig: '#c8432f' };
}
/** Is this chapter's sky pale enough at the foot of the picture to print on in dark ink? */
export const pale = (id: string) => { const p = PALETTES[id as keyof typeof PALETTES]; return !!p && lum(mix(p.skyLow, p.sky, 0.5)) > 0.36; };
const rgb = (c: string) => hex(c).join(',');
/** Colours for everything that lies over the scene, as CSS variables: `key`, the ink line round every mark; `say` and `say-w`, the ink of the words and the wash behind them; `sea` and `sea-w`, the same where the words lie
 *  on open water; `deep`, the slips of dark paper. One ink to a chapter, whatever the words happen to fall on: a sentence that is dark on the snow and white on the sea beside it reads as two people speaking. */
export function tones(id: string): Record<string, string> {
  const p = PALETTES[id as keyof typeof PALETTES], light = pale(id), ink = mix(p.ink, '#0b1430', id === 'noon' ? 0 : 0.35), deep = until(mix(light ? p.deep : inks(p, id).ground, ink, light ? 0.35 : 0.12), ink, PAPER, 9);
  const say = light ? (id === 'ice' ? '#16264d' : mix(p.ink, '#0b1430', 0.2)) : PAPER, wash = light ? until(mix(p.skyLow, PAPER, 0.35), '#fffaf0', say, 8) : deep;
  return { '--key': rgb(ink), '--say': say, '--say-w': rgb(wash), '--sea': light ? PAPER : say, '--sea-w': rgb(deep), '--foam': rgb(light ? until(mix(p.sea, '#ffffff', 0.62), '#ffffff', say, 8) : wash), '--deep': rgb(light ? until(mix(p.shade, ink, 0.55), ink, PAPER, 9) : deep) };
}
