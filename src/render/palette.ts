// Thirteen nights, thirteen sets of blocks. Colours are sRGB hex as you would mix them; the renderer linearises.
import type { PaletteId } from '../sim/types.ts';
export interface Palette {
  /** sky gradient, top → horizon, and star brightness */ skyTop: string; sky: string; skyLow: string; stars: number;
  /** water by depth */ deep: string; sea: string; shallow: string; foam: string;
  sand: string; wet: string; grass: string; meadow: string; rock: string; path: string; stone: string; garden: string; snow: string;
  /** key light, sky fill, shadow tint, outline ink */ light: string; fill: string; shade: string; ink: string;
  lamp: string; halo: string;
  /** the moon's paper and the ink of her seas; the ring of the hint; noon's sun */ moon: string; mare: string; hint: string; sun: string;
  /** the palest a thing may be under the full moon, before lamplight, as linear luminance: snow and dry sand stop here, a shade below bare paper, and keep their lines and shadows */ top: number; /** how much more of the sky's fill the land and what stands on it are given on the side turned away from her: 0, or more where a chapter has its people walk there */ night: number; /** where the sky is about as pale as she is behind the world she would be lost in it: how much darker she is there, 0..1 */ dim: number;
  /** light multipliers */ key: number; amb: number; lampK: number; bloom: number;
}
const P = (o: Partial<Palette>, base?: Palette): Palette => ({ ...(base as Palette), ...o });
const prussian: Palette = {
  skyTop: '#0a1836', sky: '#14305c', skyLow: '#3d6a8f', stars: 1,
  deep: '#0d2c5e', sea: '#1f5b8c', shallow: '#7fb9b5', foam: '#f3ecd9',
  sand: '#d2ba92', wet: '#857562', grass: '#446b62', meadow: '#74936f', rock: '#5d6480', path: '#cbb187', stone: '#a3a6ab', garden: '#6b5647', snow: '#e8ebee',
  light: '#dfe9f5', fill: '#33558c', shade: '#1b2f63', ink: '#0b1430', lamp: '#ffab4a', halo: '#a9cbe0', moon: '#e9f0f7', mare: '#8fa9c6', hint: '#ffb95e', sun: '#e2412c', top: 1, night: 0, dim: 0, key: 0.98, amb: 0.56, lampK: 1, bloom: 0.55,
};
export const PALETTES: Record<PaletteId, Palette> = {
  prussian,
  farside: P({ skyTop: '#07122b', sky: '#0f2a4a', skyLow: '#2d6472', deep: '#0c3152', sea: '#1a6476', shallow: '#86c4a9', grass: '#4f7a62', meadow: '#86a468', fill: '#376f93', shade: '#1d4470', rock: '#667490', mare: '#8bb0bd', amb: 0.68 }, prussian),
  kelp: P({ skyTop: '#0a1c2a', sky: '#123a44', skyLow: '#4b7f73', deep: '#0b3340', sea: '#1c6a63', shallow: '#a3c79a', sand: '#d3b98a', grass: '#6b7f4a', meadow: '#a1a45c', fill: '#32707a', shade: '#1c4559', amb: 0.62, night: 1, moon: '#eef2ea', mare: '#96b5ac' }, prussian),
  dusk: P({ skyTop: '#241f4d', sky: '#5a3f74', skyLow: '#d98d7a', stars: 0.5, deep: '#262a68', sea: '#5a5b9c', shallow: '#d9a9a0', foam: '#fbeee0', sand: '#e0b792', grass: '#6c7d6a', meadow: '#a3a072', rock: '#76647e', fill: '#6a5596', shade: '#33265f', light: '#f6dccf', halo: '#efb3a0', moon: '#f7e9e2', mare: '#b79bb0' }, prussian),
  locks: P({ skyTop: '#101c40', sky: '#28477c', skyLow: '#8fa8bf', deep: '#15316e', sea: '#2f68a6', shallow: '#93c6cf', grass: '#567a5a', meadow: '#8caf6d', stone: '#b7b3ab', mare: '#92add0', night: 1 }, prussian),
  wreck: P({ skyTop: '#141b22', sky: '#2c3b40', skyLow: '#74857c', stars: 0.35, deep: '#132a30', sea: '#335a58', shallow: '#94aa93', foam: '#e8e4d2', sand: '#b7a685', wet: '#6e6755', grass: '#5a6b54', meadow: '#7d8762', rock: '#5c6266', fill: '#4a6a6c', shade: '#253a42', amb: 0.74, light: '#e4ead9', halo: '#a5b8a8', moon: '#eceee2', mare: '#93a69f' }, prussian),
  whale: P({ skyTop: '#050d2c', sky: '#0f2366', skyLow: '#3f6bb0', deep: '#0a2260', sea: '#1f4f9c', shallow: '#7fb4d8', grass: '#5d7f82', meadow: '#8aa88e', rock: '#6d779a', fill: '#44659c', shade: '#233f84', light: '#e6eefc', mare: '#8ba6dc', amb: 0.66, sand: '#d6c3a0' }, prussian),
  garden: P({ skyTop: '#18122b', sky: '#2e2944', skyLow: '#5c8272', deep: '#0f2738', sea: '#285a61', shallow: '#9fbfa6', grass: '#3f6248', meadow: '#6f8f58', sand: '#cbb596', fill: '#42696f', shade: '#213c4b', amb: 0.64, light: '#f3ecdf', halo: '#d8b9b4', moon: '#f3eee4', mare: '#a9b4ac' }, prussian),
  ice: P({ dim: 1, skyTop: '#26365a', sky: '#6485a8', skyLow: '#cfdbe0', stars: 0.4, deep: '#1f4872', sea: '#4c86a8', shallow: '#b6d9d9', foam: '#ffffff', top: 0.7, sand: '#cfd3d2', wet: '#8f9aa3', grass: '#dfe6ea', meadow: '#f1f4f5', rock: '#7c879a', path: '#b9b5ae', garden: '#8d8f96', fill: '#86a3c4', shade: '#4a6591', light: '#fdf6ea', halo: '#e6eef2', amb: 0.75, moon: '#fbf8f0', mare: '#a3bccd', hint: '#ffb04a' }, prussian),
  noon: P({ skyTop: '#d68a3e', sky: '#f0b968', skyLow: '#fbe3ae', stars: 0, deep: '#1f5f7a', sea: '#3f97a0', shallow: '#c4dcb4', foam: '#fffaf0', sand: '#e4bd7e', wet: '#a98560', grass: '#a59a4e', meadow: '#cdb45e', rock: '#a8694e', path: '#f5e6c0', stone: '#d2b18f', garden: '#8d5c3c', light: '#fff1d2', fill: '#a08a98', shade: '#5c4169', ink: '#3b1b2a', lamp: '#ff9a4c', halo: '#ffe0a8', key: 1.02, amb: 0.68, lampK: 0.62, bloom: 0.45, moon: '#d6e8f1', mare: '#86abbf', hint: '#fff0a6' }, prussian),
  maple: P({ skyTop: '#1b1a3a', sky: '#3e3358', skyLow: '#b9786a', stars: 0.7, deep: '#182a52', sea: '#3a5f86', shallow: '#8fb0ae', lampK: 0.82, grass: '#95583f', meadow: '#c78849', sand: '#d8b58a', rock: '#6f5f6c', fill: '#5a4a7c', shade: '#2c2350', light: '#f7e6cf', halo: '#e2a98a', moon: '#f6ead8', mare: '#b79f9c' }, prussian),
  storm: P({ skyTop: '#17222e', sky: '#4b6470', skyLow: '#b3c0b2', stars: 0.05, deep: '#0b2140', sea: '#1c4668', shallow: '#83a3a8', foam: '#e6e6dc', sand: '#b3a78c', wet: '#6b6a66', grass: '#53785c', meadow: '#7c9666', rock: '#7f8b9e', fill: '#587587', shade: '#2d455e', light: '#dfe6dc', halo: '#a9bdb8', path: '#b9ab8c', stone: '#adb5b6', amb: 0.74, moon: '#eef1ea', mare: '#94a7a8' }, prussian),
  dawn: P({ dim: 0.5, skyTop: '#5c7fae', sky: '#c5b6c4', skyLow: '#f8d3b4', stars: 0.25, deep: '#2f6a97', sea: '#67a9bb', shallow: '#cfe2c9', foam: '#fffdf4', top: 0.6, sand: '#ebcf9f', wet: '#bfa27e', grass: '#86a86c', meadow: '#bcc67e', rock: '#9a8e9c', fill: '#a4a3c6', shade: '#5f6a9c', light: '#fff0dc', ink: '#2a3157', halo: '#fff0dc', amb: 0.78, moon: '#f3f6f8', mare: '#a9c3d6', hint: '#ffab3d' }, prussian),
};
/** While she covers the sun the whole sky goes the colour of a grape and some stars come out: what the day's blocks turn to, as far as `all` goes, and how much of the light is left. The stones outside
 *  her shadow stay as bright and hot as they are to walk on, only redder, and what is in the shade goes darker: with everything in one dusk nobody could tell the one from the other. */
export const ECLIPSE = { skyTop: '#1d1a45', sky: '#5d3a66', skyLow: '#e0956c', light: '#ffd29a', fill: '#6d5a94', halo: '#f0b48c', all: 0.88, key: 0.98, stars: 0.75 };
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };
