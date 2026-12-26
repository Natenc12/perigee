// Dresses a planet: the chapter's hero props exactly where the author put them, then what would have grown, fallen or
// washed up there by itself. Groves and clearings rather than sprinkle; nothing in the way of anyone's feet or eyes.
import { CELLS, R, cellAt, cellDir, grid } from '../core/grid.ts';
import { DEG, M4, V3, angle, cross, dot, fbm, frame, go, mad, mix3, norm, rng, rotate, scale, slerp, smooth, tangent } from '../core/math.ts';
import { findPath } from '../sim/path.ts';
import type { Paint } from '../sim/terrain.ts';
import type { PaletteId } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { Batches, FLOATS } from './kit.ts';
import { PALETTES, rgb } from './palette.ts';

// ------------------------------------------------------------------ what grows where
const enum Size { Low, Mid, Tall }
type Hue = 'leaf' | 'grass' | 'rock' | 'none';
type Place = 'land' | 'cliff' | 'shore' | 'marsh' | 'bed' | 'soil';
/** How strongly a kind takes on the palette's greens (or its rock), and the sRGB it was mixed at. */
const HUE: Record<string, [Hue, number]> = {
  pine: ['leaf', 0.3], pine_bent: ['leaf', 0.35], willow: ['leaf', 0.35], birch: ['leaf', 0.12], olive: ['leaf', 0.2], bush: ['leaf', 0.65], fern: ['leaf', 0.6], reeds: ['leaf', 0.45], grass_tuft: ['grass', 0.9], grass_dry: ['none', 0], flowers: ['leaf', 0.12], heather: ['leaf', 0.15], sunflower: ['none', 0],
  rock: ['rock', 0.6], rock_flat: ['rock', 0.6], rock_tall: ['rock', 0.6], sea_stack: ['rock', 0.45], cairn: ['rock', 0.35], pebbles: ['rock', 0.3],
};
/** Kinds with numbered siblings; when an author gives no `v`, the place decides. */
const VARIANTS: Record<string, number> = { rock: 3, pine: 3, birch: 2, willow: 2, maple: 3, bush: 2, flowers: 3, driftwood: 2, kelp: 2, snow_pine: 2, grass_tuft: 2, house: 3, pillar: 2 };
const WILD = new Set(['rock', 'pine', 'birch', 'willow', 'maple', 'bush', 'driftwood', 'kelp', 'snow_pine', 'grass_tuft']);
/** Things that lie on the ground follow its slope; things that grow stand up. */
const LIES = new Set(['rock_flat', 'pebbles', 'leaf_litter', 'driftwood', 'driftwood_1', 'starfish', 'shell', 'wrack', 'grass_dry', 'grass_tuft', 'grass_tuft_1', 'heather', 'fern', 'rowboat_old', 'wreck', 'buoy']);

/** Half the length of the long ones: they bridge a hollow rather than follow it. */
const LONG: Record<string, number> = { rowboat_old: 0.45, wreck: 0.6, driftwood: 0.35, rock_flat: 0.3 };
/** Which way is up for something lying at `p`. On the lip of a drop it keeps to the ground it is on, and nothing lies on a slope it would have slid down. */
function rest(w: World, p: V3, half: number): V3 {
  const n = tangent([0, 1, 0], p), e = cross(n, p), lie = (a: number) => { const H = (d: V3, k: number) => w.terrain.height(norm(mad(p, d, (k * a) / R))); return [(H(n, 1) - H(n, -1)) / (2 * a), (H(e, 1) - H(e, -1)) / (2 * a)]; };
  let g = lie(half), l = Math.hypot(g[0], g[1]); const s = lie(0.07), q = Math.hypot(s[0], s[1]); if (q < l) { g = s; l = q; } const k = Math.min(1, 0.84 / (l || 1)); return norm(mad(mad(p, n, -g[0] * k), e, -g[1] * k));
}

interface Layer { k: Record<string, number>; /** one per this many suitable cells (≈ square degrees) */ per: number; size: Size; at?: Place; /** members per clump, clump radius ° */ group?: [number, number]; spread?: number; s?: [number, number]; /** −1…1: higher = rarer, tighter groves */ cut?: number; /** what gathers at the foot of each */ under?: Record<string, number>; h?: [number, number]; /** drowned, it would shine up through the shallows like a lamp: it keeps above the highest tide */ dry?: boolean; /** plain turf, which may grow right up to a lamp */ turf?: boolean }
const L = (k: Record<string, number>, per: number, size: Size, o: Partial<Layer> = {}): Layer => ({ k, per, size, ...o });
const { Low, Mid, Tall } = { Low: Size.Low, Mid: Size.Mid, Tall: Size.Tall } as const;
const trees = (k: Record<string, number>, per: number, o: Partial<Layer> = {}) => L(k, per, Tall, { group: [2, 5], spread: 2.6, s: [0.62, 0.98], cut: 0.05, ...o });
const grass = (per: number, k: Record<string, number> = { grass_tuft: 2, grass_tuft_1: 1 }) => L(k, per, Low, { group: [3, 7], spread: 1.8, s: [0.7, 1.3], cut: -0.15, turf: true });
const bloom = (k: Record<string, number>, per: number, o: Partial<Layer> = {}) => L(k, per, Low, { group: [3, 6], spread: 1.3, s: [0.75, 1.15], cut: 0.1, dry: true, ...o });
const shrub = (k: Record<string, number>, per: number, o: Partial<Layer> = {}) => L(k, per, Mid, { group: [1, 3], spread: 1.7, s: [0.65, 1.1], cut: 0, dry: true, ...o });
const CRAG = L({ rock: 1, rock_1: 1, rock_2: 1, rock_tall: 0.6 }, 26, Mid, { at: 'cliff', group: [1, 3], spread: 1.4, s: [0.6, 1.25], cut: -1 });
const STONES = L({ rock: 1, rock_2: 1, rock_flat: 0.8 }, 150, Mid, { group: [1, 2], spread: 1.5, s: [0.45, 0.85], cut: 0 });
const strand = (more: Record<string, number> = {}, per = 34) => L({ pebbles: 3, shell: 1.2, driftwood: 0.5, driftwood_1: 0.9, wrack: 1.2, starfish: 0.5, rock_flat: 0.5, ...more }, per, Low, { at: 'shore', group: [1, 3], spread: 1.6, s: [0.75, 1.1], cut: -0.1 });
const reed = (per: number) => L({ reeds: 1 }, per, Mid, { at: 'marsh', group: [3, 6], spread: 1.5, s: [0.7, 1.1], cut: 0.12 });
const bed = (per: number, k: Record<string, number> = { kelp: 2, kelp_1: 1, coral: 0.7 }) => L(k, per, Low, { at: 'bed', group: [3, 7], spread: 2.4, s: [0.8, 1.35], cut: 0.05 });
const LAND: Record<PaletteId, Layer[]> = {
  prussian: [trees({ pine: 3, pine_1: 2 }, 44), CRAG, STONES, shrub({ bush: 1 }, 95), bloom({ flowers: 1 }, 42), grass(11), strand(), reed(120), bed(48)],
  farside: [trees({ pine_2: 3, birch: 1.2, pine_1: 0.6 }, 40, { under: { fern: 2, mushroom: 1 } }), CRAG, STONES, shrub({ bush: 1 }, 110), bloom({ flowers_1: 1 }, 48), grass(12), strand(), bed(50)],
  kelp: [trees({ pine: 1, willow_1: 0.7 }, 84, { group: [1, 3] }), CRAG, STONES, shrub({ bush: 1 }, 130), bloom({ flowers_2: 1, flowers: 0.6 }, 60), grass(10), reed(26), strand({ wrack: 4, starfish: 1.2 }, 20), bed(18)],
  dusk: [trees({ birch: 2, birch_1: 1, pine: 0.8 }, 44, { under: { grass_tuft: 1, flowers_1: 1 } }), CRAG, STONES, shrub({ bush: 1, bush_1: 0.7 }, 110), bloom({ flowers_1: 2, flowers: 1 }, 34), grass(12), strand(), reed(100), bed(60)],
  locks: [trees({ willow: 1, willow_1: 1, birch: 1.3 }, 56, { group: [1, 3], spread: 3 }), CRAG, STONES, shrub({ bush: 1, bush_1: 0.8 }, 80), bloom({ flowers: 1, flowers_1: 0.5 }, 44), L({ fern: 1 }, 70, Low, { dry: true, group: [2, 4], spread: 1.2, cut: 0.1 }), grass(12), reed(40), strand({}, 44), bed(60)],
  wreck: [trees({ pine_bent: 1 }, 110, { group: [1, 2], s: [0.6, 0.9] }), CRAG, STONES, L({ heather: 1 }, 30, Low, { group: [3, 6], spread: 1.6, s: [0.8, 1.3], cut: 0 }), bloom({ flowers_2: 1 }, 60), grass(11, { grass_tuft: 1, grass_dry: 1 }), strand({ driftwood: 2, driftwood_1: 2 }, 24), bed(46)],
  whale: [trees({ pine_2: 2, pine: 1 }, 50, { s: [0.55, 0.95] }), CRAG, STONES, L({ heather: 1 }, 42, Low, { group: [3, 6], spread: 1.5, s: [0.8, 1.2], cut: 0 }), bloom({ flowers_2: 1 }, 60), grass(12), strand(), bed(34)],
  garden: [trees({ willow: 1.2, willow_1: 1, maple_1: 0.25, birch: 0.5 }, 60, { group: [1, 3], spread: 3 }), CRAG, STONES, shrub({ bush: 1, bush_1: 2 }, 58), bloom({ moonflower: 1 }, 62, { spread: 1.7, s: [0.75, 1.15] }), bloom({ flowers: 2, flowers_1: 1.4 }, 22), L({ moonflower: 1, flowers: 1.5, fern: 1 }, 15, Low, { at: 'soil', group: [2, 5], spread: 1.4, s: [0.75, 1.1], cut: -0.3 }), L({ fern: 1 }, 60, Low, { dry: true, group: [2, 4], spread: 1.2, cut: 0 }), grass(16), reed(80), strand({}, 50), bed(80)],
  ice: [trees({ snow_pine: 2, snow_pine_1: 1.3 }, 36, { s: [0.6, 1.05] }), CRAG, STONES, L({ ice_spike: 1 }, 60, Mid, { at: 'shore', group: [1, 4], spread: 1.7, s: [0.45, 1.0], cut: 0.12 }), L({ grass_dry: 1 }, 34, Low, { group: [2, 4], spread: 1.4, s: [0.6, 0.95], cut: 0 }), strand({ wrack: 0, starfish: 0 }, 70), bed(90)],
  noon: [trees({ olive: 1 }, 54, { group: [2, 4], spread: 3, s: [0.7, 1.05], cut: 0, under: { grass_dry: 1 } }), CRAG, STONES, bloom({ sunflower: 1 }, 40, { group: [4, 8], spread: 1.8, s: [0.7, 1.05], cut: 0.2 }), shrub({ bush: 1 }, 120), grass(12, { grass_dry: 1 }), strand({ wrack: 0.4 }, 36), bed(60)],
  maple: [trees({ maple: 2, maple_1: 1.5, maple_2: 0.8, birch: 1 }, 38, { group: [2, 4], spread: 3.1, under: { leaf_litter: 3, mushroom: 0.7 } }), CRAG, STONES, shrub({ bush: 1 }, 130), L({ leaf_litter: 1 }, 60, Low, { group: [1, 3], spread: 2, s: [0.8, 1.3], cut: -0.2 }), L({ fern: 1, mushroom: 0.4 }, 70, Low, { dry: true, group: [2, 4], spread: 1.2, cut: 0 }), grass(14, { grass_dry: 1, grass_tuft: 1 }), strand(), reed(120), bed(70)],
  storm: [trees({ pine_bent: 1 }, 52, { group: [1, 3], s: [0.62, 1.05], spread: 3 }), CRAG, STONES, L({ heather: 1 }, 34, Low, { group: [3, 6], spread: 1.6, s: [0.8, 1.3], cut: 0 }), bloom({ flowers_2: 1 }, 80), grass(10, { grass_tuft: 1, grass_dry: 1 }), strand({ driftwood: 2, driftwood_1: 2, wrack: 2.5 }, 24), bed(60)],
  dawn: [trees({ birch: 1, pine: 1, willow: 0.5, maple_1: 0.4 }, 48, { group: [1, 4] }), CRAG, STONES, shrub({ bush_1: 1 }, 80), bloom({ flowers: 2, flowers_1: 1 }, 24), grass(13), strand({ shell: 2.5, starfish: 2, wrack: 2 }, 24), bed(20, { kelp: 1, kelp_1: 1, coral: 1.4, starfish: 0.7, shell: 0.7, pebbles: 0.6 })],
};
/** Rough triangle costs, enough to keep the whole planet under budget. */
const COST: Record<string, number> = { willow: 510, willow_1: 510, maple: 468, maple_1: 468, maple_2: 342, birch: 362, birch_1: 254, olive: 324, pine: 308, pine_1: 312, pine_2: 161, pine_bent: 388, snow_pine: 251, snow_pine_1: 251, bush: 134, bush_1: 184, rock_tall: 144, driftwood: 164, moonflower: 300, sunflower: 116, ice_spike: 117, coral: 156, flowers: 84, flowers_1: 121, flowers_2: 87, reeds: 87, mushroom: 90, rock: 95, rock_2: 95, rock_flat: 105, rock_1: 70, heather: 63, grass_tuft: 21, grass_tuft_1: 15 };
const MAX_INST = 760, MAX_TRIS = 58000, LUSH = 1.9;

// ------------------------------------------------------------------ hues
const mid = (a: number[], b: number[], t: number) => mix3(a, b, t);
const BASE = { leaf: mid(rgb('#4c6f54'), rgb('#8aa874'), 0.45), grass: mid(rgb('#5f8160'), rgb('#93ac78'), 0.5), rock: mid(rgb('#6c6e7e'), rgb('#b7b5b6'), 0.5), none: [1, 1, 1] as V3 };
/** Palettes whose ground is no guide to their leaves. */
const LEAF: Partial<Record<PaletteId, string>> = { noon: '#8f8d52', ice: '#7f9a94', maple: '#a18a4c', dusk: '#86917a' };
const CAST: Partial<Record<PaletteId, V3>> = { ice: [0.9, 1, 1.35], storm: [0.88, 0.92, 0.95], wreck: [0.92, 0.95, 0.95] };
function hues(pal: PaletteId) {
  const P = PALETTES[pal], cast = CAST[pal], target = { leaf: LEAF[pal] ? rgb(LEAF[pal]!) : mid(rgb(P.grass), rgb(P.meadow), 0.5), grass: mid(rgb(P.grass), rgb(P.meadow), 0.75).map((c) => c * 1.12), rock: mid(rgb(P.rock), rgb(P.stone), 0.35), none: BASE.none };
  return (kind: string, q: number, u: number): V3 => {
    const [hue, k] = HUE[kind] ?? HUE[kind.replace(/_\d$/, '')] ?? ['none', 0], b = BASE[hue], t = target[hue], v = 0.88 + q * 0.26, warm = (u - 0.5) * 0.14;
    return [0, 1, 2].map((i) => (1 + (Math.min(2.2, Math.max(0.45, t[i] / b[i])) - 1) * k) * v * (1 + warm * (i === 0 ? 1 : i === 2 ? -1 : 0)) * (cast && hue !== 'rock' ? cast[i] : 1)) as V3;
  };
}
const hash = (p: V3) => { const x = Math.sin(p[0] * 1271.7 + p[1] * 3117.3 + p[2] * 7473.1) * 43758.5453; return x - Math.floor(x); };

// ------------------------------------------------------------------ entry
/** The night garden, before Flora is anybody who can be sent anywhere: she is four, and asleep by the fire at the door, where she has been told to stay. The place, or null when there is no such child. */
export const cotOf = (w: World): V3 | null => (w.def.id === 'night-garden' && w.hearth ? go(w.hearth, 205, 2.7) : null);
export function dress(w: World, b: Batches) {
  const hue = hues(w.def.palette), day = w.def.palette === 'noon';
  for (const p of w.def.props ?? []) {
    if (p.kind === 'lighthouse' && w.lamps.some((l) => l.kind === 'light' && angle(l.at, p.at) < 6 * DEG)) continue; // a tower that can be lit is raised by its lamp (actors.ts)
    if (p.kind === 'scarecrow' && w.terrain.height(p.at) < w.sea + w.amp) continue; // nobody guards a field that the tide comes over; and up to his hat in the sea he is somebody drowning
    const h = w.terrain.height(p.at) + (p.up ?? 0), n = tangent([0, 1, 0], p.at), q = hash(p.at), nv = VARIANTS[p.kind] ?? 1;
    const f = Array.isArray(p.rot) ? tangent([p.rot[0] - p.at[0], p.rot[1] - p.at[1], p.rot[2] - p.at[2]], p.at) : rotate(n, p.at, (-(p.rot ?? 0) * Math.PI) / 180);
    const v = p.v !== undefined ? ((p.v % nv) + nv) % nv : WILD.has(p.kind) ? Math.floor(q * nv) : 0, kind = v ? `${p.kind}_${v}` : p.kind;
    b.addStatic(kind, frame(scale(p.at, R + h - 0.02), LIES.has(kind) && !p.up ? rest(w, p.at, (LONG[p.kind] ?? 0.2) * (p.s ?? 1)) : p.at, f, p.s ?? 1), HUE[p.kind] ? hue(p.kind, 0.46, 0.5) : undefined, p.kind === 'lighthouse' || p.kind === 'moonflower' ? 0 : day ? 0.12 : 1);
  }
  scatter(w, b, hue);
  // Statics are copied to the GPU each frame by `begin`; let the living ones breathe first.
  const tend = tending(w, b); b.begin = () => { tend(); Batches.prototype.begin.call(b); };
}

// ------------------------------------------------------------------ scatter
function scatter(w: World, b: Batches, hue: ReturnType<typeof hues>) {
  const def = w.def, T = w.terrain, G = w.ground, g = grid(), r = rng(def.seed * 7919 + def.n * 101 + 13), pick = (k: Record<string, number>) => { let t = 0; for (const x in k) t += k[x]; t *= r(); for (const x in k) { t -= k[x]; if (t <= 0 && k[x] > 0) return x; } return Object.keys(k)[0]; };
  // --- where not to: 1 = nothing at all, 2 = nothing taller than grass, 4 = nothing tree-high, 8 = grass if you like, but no blossom, stone or shell, 16 = nothing washed up
  const no = new Uint8Array(CELLS), seen = new Int32Array(CELLS), D = g.dir, stack: number[] = []; let stamp = 0;
  const mark = (p: V3, deg: number, bit: number) => { const lim = Math.cos((deg + 0.4) * DEG); stamp++; stack.length = 0; stack.push(cellAt(p)); seen[stack[0]] = stamp; while (stack.length) { const c = stack.pop()!; no[c] |= bit; for (let k = 0; k < 4; k++) { const q = g.nb[c * 4 + k]; if (seen[q] !== stamp && D[q * 3] * p[0] + D[q * 3 + 1] * p[1] + D[q * 3 + 2] * p[2] >= lim) { seen[q] = stamp; stack.push(q); } } } };
  const lamps = w.lamps.map((l) => l.at), feet = [...lamps, ...def.walkers.map((x) => x.at), ...(w.hearth ? [w.hearth] : []), ...(def.finish ? [def.finish.at] : []), ...w.sluices.map((s) => s.at), ...w.boats.map((x) => x.at)];
  { const p = cotOf(w); if (p) for (const k of [1, 2, 8]) mark(p, 2.6, k); }
  for (const p of feet) { mark(p, 1.4, 1); mark(p, 2.4, 2); mark(p, 3.2, 4); }
  // A lamp has to be the only thing of its size where it stands, from whichever side it is looked for. The tower gets the whole hilltop, where she will be standing at the end.
  for (const l of w.lamps) { const k = l.kind === 'light' ? 1.8 : 1; mark(l.at, 4.4 * k, 8); mark(l.at, 3.8, 2); mark(l.at, 5.2, 4); } for (const p of def.lamps2 ?? []) { mark(p, 2.2, 8); mark(p, 2.2, 2); } if (def.flora) mark(def.flora.to, 4, 8);
  for (const x of w.boats) mark(x.at, 2.4, 1); for (const x of w.whales) mark(x.at, 4.5, 1); for (const p of def.pools ?? []) mark(p.at, p.r * 0.7, 4);
  for (const s of w.sluices) for (const c of s.cells) mark(cellDir(c), 1.1, 1);
  for (const s of w.rafts) mark(s.at, s.r + s.long + 0.8, 1); for (const s of w.blooms) for (const p of s.pts) { mark(p, s.w / 2 + 0.6, 1); mark(p, s.w / 2 + 2, 4); }
  for (const s of def.sun?.shade ?? []) mark(s.at, s.r, 2);
  for (const p of def.props ?? []) { const big = Math.max(p.solid ?? 0, FOOT[p.kind] ?? 1.15) * (p.s ?? 1); mark(p.at, big + 0.35, 1); mark(p.at, big + 0.9, 2); mark(p.at, big + 1.7, 4); }
  // The eye stands to the south and looks down: keep crowns out of the line to anything that matters.
  const eye = [...lamps, ...def.walkers.map((x) => x.at), ...(w.hearth ? [w.hearth] : []), ...(def.props ?? []).filter((p) => FOOT[p.kind] >= 2.4).map((p) => p.at)]; for (const p of eye) for (const [brg, d, rad] of [[180, 3.6, 2.2], [180, 6, 2.4], [160, 4.8, 1.8], [200, 4.8, 1.8]]) mark(go(p, brg, d), rad, 4);
  // Where feet will go: walk it now, over bare ground, with no sea; and where the sea lies on it as the chapter opens, once more by the shortest wading, for that is where she will stand and wait.
  const enter = (a: number, c: number, d: number) => { if (w.block[c] || G[c] < -0.7) return 0; const rise = G[c] - G[a]; if ((rise > 0 ? rise : -rise * 0.8) > 1.35 * d + 0.03) return 0; return 1 + Math.max(0, rise / d) * 0.8 + (G[c] < -0.08 ? 1.5 - G[c] * 4 : 0); };
  const sea = (c: number) => (w.water.open[c] ? w.water.d[c] : 0), wade = (a: number, c: number, d: number) => { const k = enter(a, c, d), q = sea(c); return k && (q > 0.09 ? 6 + q * 26 : 1 + Math.max(0, (G[c] - G[a]) / d) * 0.8); };
  const road = new Set<number>(), stops = [...lamps, ...def.walkers.slice(0, 2).map((x) => x.at), ...(def.finish ? [def.finish.at] : [])];
  stops.forEach((p, i) => { const near = stops.map((q, j) => ({ q, j, a: angle(p, q) })).filter((x) => x.j !== i && x.a < 75 * DEG && x.a > 2 * DEG).sort((x, y) => x.a - y.a).slice(0, 2); for (const { q, a } of near) { const path = findPath(cellAt(p), cellAt(q), enter, 16000, 0.4); if (path.reached) for (const c of path.cells) road.add(c); if (path.reached && path.cells.some((c) => sea(c) > 0.09)) for (const c of findPath(cellAt(p), cellAt(q), wade, 16000, 0.4).cells) road.add(c); for (let t = 0; t <= 1; t += (0.8 * DEG) / a) { const c = cellAt(slerp(p, q, t)); if (G[c] > -0.3 && !path.reached) road.add(c); } } });
  for (const c of road) { const p = cellDir(c); mark(p, 1.25, 2); mark(p, 1.9, 4); mark(p, 0.7, 16); }
  // --- the lie of the land
  const paint: Paint = [0, 0, 0, 0], slope = new Float32Array(CELLS), foot = new Uint8Array(CELLS), kept = new Float32Array(CELLS), soil = new Float32Array(CELLS);
  for (let c = 0; c < CELLS; c++) { if (G[c] < -1.4) continue; let s = 0, up = 0; for (let k = 0; k < 4; k++) { const q = g.nb[c * 4 + k], d = G[q] - G[c]; s = Math.max(s, Math.abs(d) / g.nbDist[c * 8 + k]); up = Math.max(up, d, G[g.nb[q * 4 + k]] - G[c]); } slope[c] = s; if (up > 0.34 && s < 1.5) foot[c] = 1; if (G[c] > 0.1) { T.height(cellDir(c), paint); kept[c] = Math.max(paint[0], paint[1]); soil[c] = paint[2]; } }
  for (let c = 0; c < CELLS; c++) if (kept[c] > 0.3) { const p = cellDir(c); mark(p, 0.9, 2); mark(p, 1.6, 4); }
  const lived = (p: V3) => { let m = 9; for (const q of feet) m = Math.min(m, angle(p, q)); return 1 - 0.4 * smooth(18 * DEG, 36 * DEG, m); };
  const high = w.sea + w.amp - 0.2; // the highest tide just reaches the leaves
  const ok = (c: number, l: Layer) => {
    const h = G[c]; if (no[c] & 1 || w.block[c] || (l.size > Low && no[c] & 2) || (l.size > Mid && no[c] & 4) || (no[c] & 8 && !l.turf) || (l.dry && h < high) || (l.size === Tall && h < high - 0.2)) return false;
    switch (l.at ?? 'land') {
      case 'land': return h > (l.size === Tall ? 0.34 : 0.27) && kept[c] < 0.12 && soil[c] < 0.3 && slope[c] < (l.size === Tall ? 0.62 : l.size === Mid ? 0.7 : 0.85);
      case 'soil': return h > 0.2 && soil[c] > 0.3 && kept[c] < 0.15 && slope[c] < 0.8;
      case 'cliff': return h > -0.05 && foot[c] === 1 && kept[c] < 0.12;
      case 'shore': return h > -0.1 && h < 0.2 && slope[c] < 0.7 && !(no[c] & 16);
      case 'marsh': return h > -0.03 && h < 0.24 && slope[c] < 0.4 && !(no[c] & 2);
      case 'bed': return h < -0.56 && h > -1.12 && slope[c] < 0.9;
    }
  };
  // --- count first, then share the budget out
  const layers = LAND[def.palette], cells: number[][] = layers.map(() => []), want = layers.map(() => 0);
  for (let c = 0; c < CELLS; c++) if (G[c] > -1.15) layers.forEach((l, i) => { if (ok(c, l)) { cells[i].push(c); want[i] += lived(cellDir(c)) / l.per; } });
  const avg = (k: Record<string, number>) => { let t = 0, s = 0; for (const x in k) { t += k[x]; s += k[x] * (COST[x] ?? 45); } return s / t; };
  let inst = 0, tris = 0; layers.forEach((l, i) => { const u = l.under ? 0.7 : 0; inst += want[i] * (1 + u); tris += want[i] * (avg(l.k) + u * (l.under ? avg(l.under) : 0)); }); const share = Math.min(LUSH, MAX_INST / inst, MAX_TRIS / tris);
  // --- plant
  const wind = 60 + r() * 60, s1 = def.seed * 0.37, placed: { p: V3; rad: number; size: Size }[] = [], bins = new Map<number, number[]>(), GAP = [0.5, 1.1, 1.75];
  const crowded = (p: V3, size: Size, rad: number) => { const c = cellAt(p); for (const o of [c, ...g.nb8.subarray(c * 8, c * 8 + 8)]) { if (o < 0) continue; for (const q of [o, ...g.nb.subarray(o * 4, o * 4 + 4)]) for (const i of bins.get(q) ?? []) { const x = placed[i], a = size === Tall && x.size === Tall ? GAP[2] : size === Low || x.size === Low ? Math.min(rad, x.rad) * 0.9 + 0.12 : Math.max(rad, x.rad); if (angle(p, x.p) < a * DEG) return true; } } return false; };
  const put = (kind: string, p: V3, s: number, size: Size, tight = false) => {
    const h = T.height(p, paint); if (paint[0] > 0.12 || paint[1] > 0.12) return false; const rad = GAP[size] * (0.6 + s * 0.4); if (crowded(p, size, tight ? rad * 0.5 : rad)) return false;
    const e = 0.35, n0 = tangent([0, 1, 0], p), e0 = cross(n0, p), H = (d: V3) => T.height(norm(mad(p, d, e * DEG))), dn = (H(n0) - H(scale(n0, -1))) / (2 * e * DEG * R), de = (H(e0) - H(scale(e0, -1))) / (2 * e * DEG * R), sl = Math.hypot(dn, de); if (sl > (size === Tall ? 0.75 : size === Mid ? 1 : 0.95)) return false;
    const up = LIES.has(kind) ? norm([p[0] - n0[0] * dn - e0[0] * de, p[1] - n0[1] * dn - e0[1] * de, p[2] - n0[2] * dn - e0[2] * de]) : p, fwd = kind === 'pine_bent' ? go(p, wind + (r() - 0.5) * 34, 1).map((x, i) => x - p[i]) as V3 : rotate(n0, p, r() * Math.PI * 2), sink = LIES.has(kind) ? 0.012 : 0.02 + sl * (size === Tall ? 0.05 : 0.09) * s;
    b.addStatic(kind, frame(scale(p, R + h - sink), up, fwd, s), hue(kind, r(), r()), kind === 'moonflower' ? 0 : 1); const i = placed.length, c = cellAt(p); placed.push({ p, rad, size }); (bins.get(c) ?? bins.set(c, []).get(c)!).push(i); return true;
  };
  /** One clump round a point: a big one, its lesser neighbours, whatever gathers underneath. Returns how many took. */
  const clump = (l: Layer, at: V3, room: number) => {
    const [g0, g1] = l.group ?? [1, 1], sp = l.spread ?? 1.5, [s0, s1x] = l.s ?? [0.8, 1.1], size = g0 + Math.floor(r() * (g1 - g0 + 1)), kind0 = pick(l.k); let n = 0;
    for (let k = 0; k < size * 2 && n < room; k++) {
      const d = n ? sp * Math.sqrt(0.08 + 0.92 * r()) : 0.3 * r(), p = go(at, r() * 360, d); if (!ok(cellAt(p), l)) continue;
      const kind = l.at === 'shore' || r() < 0.3 ? pick(l.k) : kind0, s = s0 + (s1x - s0) * (n ? r() * (1 - 0.45 * (d / sp)) : 0.7 + r() * 0.3);
      if (!put(kind, p, s, l.size)) continue; n++;
      if (l.under && r() < 0.7) { const q = go(p, r() * 360, 0.7 + r() * 1.3), cq = cellAt(q); if (!(no[cq] & 9) && G[cq] > 0.25) put(pick(l.under), q, 0.75 + r() * 0.4, Low, true); }
      if (k >= size - 1 && r() < 0.5) break;
    }
    return n;
  };
  layers.forEach((l, li) => {
    const pool = cells[li], goal = Math.round(want[li] * share); if (!pool.length) return;
    for (let tries = 0, n = 0; tries < goal * 14 && n < goal; tries++) { const at = cellDir(pool[Math.floor(r() * pool.length)]), f = 5.2; if (fbm(at[0] * f + s1 + li * 5.3, at[1] * f, at[2] * f - s1, 2) >= (l.cut ?? 0) * (1 - tries / (goal * 14)) && r() < lived(at)) n += clump(l, at, goal - n); }
  });
  // --- no island left bare: whatever the noise passed over gets a clump or two of its own
  const isle = new Int16Array(CELLS), isles: number[][] = [[]]; for (let c = 0; c < CELLS; c++) if (!isle[c] && G[c] > 0.2) { const id = isles.length, list = [c]; isle[c] = id; for (let i = 0; i < list.length; i++) for (let k = 0; k < 4; k++) { const q = g.nb[list[i] * 4 + k]; if (!isle[q] && G[q] > 0.2) { isle[q] = id; list.push(q); } } isles.push(list); }
  const has = new Array<number>(isles.length).fill(0), WEIGHT = [0.3, 1, 2.5]; for (const x of placed) has[isle[cellAt(x.p)]] += WEIGHT[x.size];
  const green = layers.filter((l) => !l.at || l.at === 'soil'), turf = green.map((l) => 1 / Math.sqrt(l.per)), sum = turf.reduce((x, y) => x + y, 0);
  for (let id = 1; id < isles.length; id++) for (let t = 0, need = Math.min(14, isles[id].length / 16); t < 50 && has[id] < need && placed.length < MAX_INST; t++) { let u = r() * sum, i = 0; while (i < green.length - 1 && (u -= turf[i]) > 0) i++; const at = cellDir(isles[id][Math.floor(r() * isles[id].length)]); if (ok(cellAt(at), green[i])) has[id] += clump(green[i], at, 6) * WEIGHT[green[i].size]; }
}
/** Ground each kind of hero prop needs to itself, in degrees. */
const FOOT: Record<string, number> = { house: 3.2, hut: 2.4, longhouse: 5.4, boatshed: 4.2, lighthouse: 3.4, chapel: 3.4, windmill: 3.2, storehouse: 2.9, jetty: 1.6, wreck: 4.2, whale_bones: 5, net_rack: 3, bell: 1.8, sea_stack: 2.4, stone_wall: 2.4, mended_wall: 2.4, stairs: 2.2, arch: 3, pavilion: 3.6, well: 1.8, willow: 2.8, maple: 2.2, garden_bed: 2.6, olive: 2.2, fence: 2.4, laundry: 3, lantern_string: 3, rowboat_old: 2.4, table: 1.8, scarecrow: 1.4, pine: 1.4, birch: 1.6, pine_bent: 2 };

// ------------------------------------------------------------------ the living ones
/** Moonflowers open as the moon climbs over them, sunflowers keep their faces to the sun. Edits the packed statics in place. */
function tending(w: World, b: Batches): () => void {
  const fixed = b['fixed'] as Map<string, number[]>, F = FLOATS, dirOf = (a: number[], i: number): V3 => norm([a[i * F + 3], a[i * F + 7], a[i * F + 11]]), jobs: (() => void)[] = []; let last = w.t, dt = 0; b.living('moonflower', 'moonflower_open', 'sunflower');
  const mf = fixed.get('moonflower'); if (mf) {
    const n = mf.length / F, at = Array.from({ length: n }, (_, i) => dirOf(mf, i)), lag = at.map(hash), open = at.map((p, i) => want(w, p, lag[i])), head = [0.015, 0.262, 0.03];
    for (let i = 0; i < n; i++) { const m = new Float32Array(16) as M4; for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) m[c * 4 + k] = mf[i * F + k * 4 + c]; for (let k = 0; k < 3; k++) m[12 + k] = mf[i * F + k * 4] * head[0] + mf[i * F + k * 4 + 1] * head[1] + mf[i * F + k * 4 + 2] * head[2] + mf[i * F + k * 4 + 3]; m[15] = 1; b.addStatic('moonflower_open', m, undefined, 1); }
    const fl = fixed.get('moonflower_open')!, rest = fl.slice(); jobs.push(() => { for (let i = 0; i < n; i++) { const o = (open[i] += (want(w, at[i], lag[i]) - open[i]) * (1 - Math.exp(-dt * (0.9 + lag[i])))), s = 0.02 + 0.98 * smooth(0.05, 0.95, o); for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) fl[i * F + k * 4 + c] = rest[i * F + k * 4 + c] * s * (c === 1 ? 0.6 + 0.4 * o : 1); fl[i * F + 15] = 0.1 + 0.9 * o; mf[i * F + 15] = o * 0.75; } });
  }
  const sf = fixed.get('sunflower'); if (sf && w.sun) { // and these face the light, as they should
    const keep = Array.from({ length: sf.length / F }, (_, i) => { const p = dirOf(sf, i), o = i * F; return { at: [sf[o + 3], sf[o + 7], sf[o + 11]] as V3, p, s: Math.hypot(sf[o], sf[o + 4], sf[o + 8]), f: tangent(w.sun!.dir, p), k: (hash(p) - 0.5) * 0.7 }; });
    const turn = () => keep.forEach((q, i) => { const t = tangent(w.sun!.dir, q.p), e = 1 - Math.exp(-dt * 1.2); q.f = tangent([q.f[0] + (t[0] - q.f[0]) * e, q.f[1] + (t[1] - q.f[1]) * e, q.f[2] + (t[2] - q.f[2]) * e], q.p); const m = frame(q.at, q.p, rotate(q.f, q.p, q.k), q.s); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) sf[i * F + r * 4 + c] = m[c * 4 + r]; });
    turn(); jobs.push(turn);
  }
  return () => { dt = Math.min(0.1, Math.max(0, w.t - last)); last = w.t; for (const j of jobs) j(); };
}
const want = (w: World, p: V3, lag: number) => smooth(Math.cos((58 - lag * 8) * DEG), Math.cos((36 - lag * 6) * DEG), dot(w.moon.dir, p));
