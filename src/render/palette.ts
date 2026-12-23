// Thirteen nights, thirteen sets of blocks. Colours are sRGB hex as you would mix them; the renderer linearises.
import type { PaletteId } from '../sim/types.ts';
export interface Palette {
  /** sky gradient, top → horizon, and star brightness */ skyTop: string; sky: string; skyLow: string; stars: number;
  /** water by depth */ deep: string; sea: string; shallow: string; foam: string;
  sand: string; wet: string; grass: string; meadow: string; rock: string; path: string; stone: string; garden: string; snow: string;
  /** key light, sky fill, shadow tint, outline ink */ light: string; fill: string; shade: string; ink: string;
  lamp: string; halo: string;
  /** light multipliers */ key: number; amb: number; lampK: number; bloom: number;
}
const P = (o: Partial<Palette>, base?: Palette): Palette => ({ ...(base as Palette), ...o });
const prussian: Palette = {
  skyTop: '#0a1836', sky: '#14305c', skyLow: '#3d6a8f', stars: 1,
  deep: '#0d2c5e', sea: '#1f5b8c', shallow: '#7fb9b5', foam: '#f3ecd9',
  sand: '#d2ba92', wet: '#857562', grass: '#446b62', meadow: '#74936f', rock: '#5d6480', path: '#cbb187', stone: '#a3a6ab', garden: '#6b5647', snow: '#e8ebee',
  light: '#dfe9f5', fill: '#33558c', shade: '#1b2f63', ink: '#0b1430', lamp: '#ffab4a', halo: '#a9cbe0', key: 0.98, amb: 0.56, lampK: 1, bloom: 0.55,
};
export const PALETTES: Record<PaletteId, Palette> = {
  prussian,
  farside: P({ skyTop: '#07122b', sky: '#0f2a4a', skyLow: '#2d6472', deep: '#0a2b4a', sea: '#17606f', shallow: '#86c4a9', grass: '#4f7a62', meadow: '#86a468', fill: '#2a5a7a' }, prussian),
  kelp: P({ skyTop: '#0a1c2a', sky: '#123a44', skyLow: '#4b7f73', deep: '#0b3340', sea: '#1c6a63', shallow: '#a3c79a', sand: '#d3b98a', grass: '#6b7f4a', meadow: '#a1a45c', fill: '#2a6268', shade: '#173a4c' }, prussian),
  dusk: P({ skyTop: '#241f4d', sky: '#5a3f74', skyLow: '#d98d7a', stars: 0.5, deep: '#262a68', sea: '#5a5b9c', shallow: '#d9a9a0', foam: '#fbeee0', sand: '#e0b792', grass: '#6c7d6a', meadow: '#a3a072', rock: '#76647e', fill: '#6a5596', shade: '#33265f', light: '#f6dccf', halo: '#efb3a0' }, prussian),
  locks: P({ skyTop: '#101c40', sky: '#28477c', skyLow: '#8fa8bf', deep: '#15316e', sea: '#2f68a6', shallow: '#93c6cf', grass: '#567a5a', meadow: '#8caf6d', stone: '#b7b3ab' }, prussian),
  wreck: P({ skyTop: '#141b22', sky: '#2c3b40', skyLow: '#74857c', stars: 0.35, deep: '#132a30', sea: '#335a58', shallow: '#94aa93', foam: '#e8e4d2', sand: '#b7a685', wet: '#6e6755', grass: '#5a6b54', meadow: '#7d8762', rock: '#5c6266', fill: '#3f5c62', shade: '#1e3038', light: '#e4ead9', halo: '#a5b8a8' }, prussian),
  whale: P({ skyTop: '#050d2c', sky: '#0f2366', skyLow: '#3f6bb0', deep: '#081f63', sea: '#1c4fa8', shallow: '#7fb4d8', grass: '#4d6f77', meadow: '#7f9c86', rock: '#5f6890', fill: '#2c4a9c', shade: '#142463', light: '#e6eefc' }, prussian),
  garden: P({ skyTop: '#0c1420', sky: '#1d2b36', skyLow: '#5e6f68', deep: '#0f2738', sea: '#285a61', shallow: '#9fbfa6', grass: '#3f6248', meadow: '#6f8f58', sand: '#cbb596', fill: '#355a5a', shade: '#1a2f38', light: '#f3ecdf', halo: '#d8b9b4' }, prussian),
  ice: P({ skyTop: '#26365a', sky: '#6485a8', skyLow: '#cfdbe0', stars: 0.4, deep: '#1f4872', sea: '#4c86a8', shallow: '#b6d9d9', foam: '#ffffff', sand: '#cfd3d2', wet: '#8f9aa3', grass: '#dfe6ea', meadow: '#f1f4f5', rock: '#7c879a', path: '#b9b5ae', garden: '#8d8f96', fill: '#86a3c4', shade: '#4a6591', light: '#fdf6ea', halo: '#e6eef2', amb: 0.75 }, prussian),
  noon: P({ skyTop: '#c9603a', sky: '#e79a58', skyLow: '#f6d9a0', stars: 0, deep: '#1f5f7a', sea: '#3f97a0', shallow: '#c4dcb4', foam: '#fffaf0', sand: '#efcf94', wet: '#b48f64', grass: '#a59a4e', meadow: '#cdb45e', rock: '#a8694e', path: '#f0d9ab', stone: '#dcc6a2', garden: '#8d5c3c', light: '#fff1d2', fill: '#c98a62', shade: '#6d3f56', ink: '#3b1b2a', lamp: '#ff7a3c', halo: '#ffe0a8', key: 1.15, amb: 0.7, bloom: 0.45 }, prussian),
  maple: P({ skyTop: '#1b1a3a', sky: '#3e3358', skyLow: '#b9786a', stars: 0.7, deep: '#182a52', sea: '#3a5f86', shallow: '#c2b59c', grass: '#9c5a3c', meadow: '#cf8a45', sand: '#d8b58a', rock: '#6f5f6c', fill: '#5a4a7c', shade: '#2c2350', light: '#f7e6cf', halo: '#e2a98a' }, prussian),
  storm: P({ skyTop: '#12161c', sky: '#29333b', skyLow: '#66716a', stars: 0.05, deep: '#101f2b', sea: '#2c4a55', shallow: '#8a9f93', foam: '#e6e6dc', sand: '#a59a80', wet: '#5f5a50', grass: '#4a5c4c', meadow: '#67765a', rock: '#4f545c', fill: '#3a4c58', shade: '#18232e', light: '#dfe6dc', halo: '#93a39a' }, prussian),
  dawn: P({ skyTop: '#5c7fae', sky: '#c5b6c4', skyLow: '#f8d3b4', stars: 0.25, deep: '#2f6a97', sea: '#67a9bb', shallow: '#cfe2c9', foam: '#fffdf4', sand: '#f0d6a8', wet: '#bfa27e', grass: '#86a86c', meadow: '#bcc67e', rock: '#9a8e9c', fill: '#a4a3c6', shade: '#5f6a9c', light: '#fff0dc', ink: '#2a3157', halo: '#fff0dc', amb: 0.78 }, prussian),
};
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [lin(((n >> 16) & 255) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };
