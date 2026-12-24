// The hamlet. Steep dark shingles that ease out at the eaves, limewash or tar beneath, small lit panes.
import { TAU, V3, rng } from '../../core/math.ts';
import { Col, Mesh } from '../kit.ts';
import { C, Face, at2, beam, blade, boulder, boards, chimney, cobble, door, drum, faces, flat, hull, mixc, pane, planks, post, rect, roof, roofY, shell, tone, warp, woodpile } from './props-kit.ts';

const PI = Math.PI;
/** Hand-made lean: shear x and z with height. */
const lean = (m: Mesh, x: number, z = 0) => warp(m, (a, b, c) => [a + b * x, b, c + b * z]);
/** Little lean-to roof against a wall: slopes down along +z of its face. */
function pent(m: Mesh, f: Face, x: number, y: number, w: number, d: number, drop: number, color: Col = C.roof, top: Col = C.roofTop) {
  const s = new Mesh(), r = rng(w * 991), n = Math.max(2, Math.round(w / 0.13)), rows = Math.max(2, Math.round(d / 0.09));
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = -w / 2 + (w * i) / n, b = a + w / n, t0 = j / rows, t1 = (j + 1) / rows, Y = (t: number) => -drop * (t * 1.15 - 0.15 * t * t), c = mixc(color, top, r() * 0.45); s.poly([[a, Y(t1) + 0.012, d * t1], [b, Y(t1) + 0.012, d * t1], [b, Y(t0), d * t0], [a, Y(t0), d * t0], [a, Y(t1) - 0.008, d * t1], [b, Y(t1) - 0.008, d * t1]], [[0, 1, 2, 3]], { color: c }).poly([[a, Y(t1) + 0.012, d * t1], [b, Y(t1) + 0.012, d * t1], [b, Y(t1) - 0.012, d * t1], [a, Y(t1) - 0.012, d * t1]], [[3, 2, 1, 0]], { color: tone(c, 0.6) }); }
  s.poly([[-w / 2, -0.02, 0], [w / 2, -0.02, 0], [w / 2, -drop - 0.02, d], [-w / 2, -drop - 0.02, d]], [[0, 1, 2, 3]], { color: tone(color, 0.6) });
  m.merge(s, { at: at2(f, x, y, 0), rot: [0, f.ry ?? 0, 0] });
}

/** Ebba's: limewashed, door by the hearth, wood stacked for winter. */
function house() {
  const m = new Mesh(), w = 0.84, d = 0.58; shell(m, { w, d, wall: 0.4, rise: 0.56, over: 0.16, gab: 0.1, seed: 4, sag: 0.022, horn: 0.035 });
  const F = faces(w, d);
  door(m, F.front, 0.1, 0.03, 0.155, 0.3, { color: C.teal }); pent(m, F.front, 0.1, 0.395, 0.28, 0.12, 0.05);
  pane(m, F.front, -0.19, 0.145, 0.17, 0.16, { cols: 3, rows: 2, shut: C.teal }); pane(m, F.front, 0.31, 0.16, 0.1, 0.13);
  pane(m, F.right, 0, 0.47, 0.12, 0.15); pane(m, F.right, 0.09, 0.14, 0.12, 0.15); pane(m, F.left, 0.0, 0.48, 0.09, 0.12); pane(m, F.back, 0.14, 0.15, 0.13, 0.14);
  chimney(m, [0.25, 0.68, -0.05], 0.125, 0.44, 2); woodpile(m, F.left, -0.04, 0, 0.42, 0.27);
  m.lathe([[0.05, 0], [0.062, 0.07], [0.052, 0.15]], 7, { at: [-0.345, 0, 0.345], color: C.woodDark, top: C.wood });
  return lean(m, 0.012, -0.008);
}
/** Tarred neighbour with a lean-to and white frames. */
function houseB() {
  const m = new Mesh(), w = 0.78, d = 0.56, o = { wallCol: C.tar, wallTop: C.tarTop, line: C.tarLine, corner: '#c9bfae' as Col }; shell(m, { ...o, w, d, wall: 0.38, rise: 0.54, seed: 9, n: 10 });
  const F = faces(w, d), fr = { frame: '#d9cfbd' as Col };
  door(m, F.front, -0.2, 0.03, 0.15, 0.29, { color: C.oxide, frame: '#c9bfae' }); pane(m, F.front, 0.05, 0.15, 0.13, 0.15, fr); pane(m, F.front, 0.27, 0.15, 0.13, 0.15, fr); pane(m, F.left, 0, 0.45, 0.11, 0.15, fr); pane(m, F.back, 0, 0.15, 0.14, 0.14, fr);
  const s = new Mesh(); post(s, 0.3, 0.44, 0.42, { at: [0, -0.2, 0], color: C.woodDark, top: C.wood }); boards(s, { at: [0.15, 0, 0], ry: PI / 2 }, 0.42, 0.02, 0.2, 5, C.woodDeep, 5); boards(s, { at: [0, 0, 0.21] }, 0.3, 0.02, 0.22, 5, C.woodDeep, 6); m.merge(s, { at: [w / 2 + 0.15, 0, -0.02] });
  pent(m, F.right, 0.02, 0.41, 0.52, 0.36, 0.2); pane(m, { at: [w / 2 + 0.16, 0, 0.19] }, 0, 0.08, 0.1, 0.1, { ...fr, sill: null });
  chimney(m, [-0.2, 0.68, 0.02], 0.12, 0.4, 5); return lean(m, -0.014, 0.004);
}
/** Tall narrow one, gable to the street. */
function houseC() {
  const s = new Mesh(), w = 0.72, d = 0.54; shell(s, { w, d, wall: 0.56, rise: 0.56, seed: 15, over: 0.13, gab: 0.1, flare: 0.4, color: '#4c4a60', top: '#77728a', wallCol: '#d6c3a4', wallTop: '#e9dcc2', line: '#bba88a' });
  const m = new Mesh().merge(s, { rot: [0, PI / 2, 0] }), F = faces(d, w);
  door(m, F.front, -0.12, 0.03, 0.15, 0.3, { color: '#5d6b57', light: true }); pane(m, F.front, 0.12, 0.15, 0.13, 0.16); pane(m, F.front, 0, 0.56, 0.16, 0.17, { cols: 3 }); rect(m, F.front, 0, 0.45, d + 0.02, 0.025, 0.008, C.woodDark);
  pane(m, F.right, 0.14, 0.17, 0.12, 0.15); pane(m, F.right, -0.17, 0.17, 0.12, 0.15); pane(m, F.left, 0, 0.17, 0.12, 0.15); pane(m, F.back, 0, 0.55, 0.11, 0.13);
  chimney(m, [-0.03, 0.86, -0.2], 0.12, 0.42, 8); beam(m, [0, 0.9, 0.36], [0, 0.93, 0.56], 0.03, { color: C.woodDark }); beam(m, [0, 0.92, 0.53], [0, 0.72, 0.53], 0.008, { color: C.rope }, 3);
  return lean(m, 0.01, 0.006);
}
/** Net hut: one room, one window, turf on top. */
function hut() {
  const m = new Mesh(), w = 0.58, d = 0.46; shell(m, { w, d, wall: 0.32, rise: 0.3, over: 0.1, gab: 0.08, seed: 21, courses: 3, seg: 3, flare: 0.15, sag: 0.03, horn: 0.0, thick: 0.05, color: C.turf, top: C.turfTop, ridge: C.turfTop, ragged: 0.1, barge: C.wood, wallCol: C.tar, wallTop: C.tarTop, line: C.tarLine, n: 8, corner: C.woodDark });
  const F = faces(w, d), r = rng(5); door(m, F.front, -0.12, 0.02, 0.15, 0.25, { color: C.woodDark, frame: C.wood }); pane(m, F.front, 0.14, 0.13, 0.12, 0.11, { frame: C.wood }); pane(m, F.right, 0, 0.13, 0.11, 0.11, { frame: C.wood });
  for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 0.62, z = (r() - 0.5) * 0.34, y = 0.36 + roofY(Math.abs(z) / 0.33, 0.3, 0.15) * 0.86; blade(m, [x, y, z], [r() - 0.5, 2, r() - 0.5], 0.09 + r() * 0.05, 0.012, { color: C.turfTop, top: '#b7c27c', sway: 0.25 }); }
  m.cyl(0.026, 0.026, 0.24, 5, { at: [0.17, 0.5, -0.08], color: C.iron, top: C.ironTop }); m.cone(0.045, 0.035, 5, { at: [0.17, 0.75, -0.08], color: C.iron });
  // floats and a coil on the wall
  for (const [x, y, c] of [[0.27, 0.2, '#b9694b'], [0.235, 0.15, '#d9c39a'], [0.285, 0.13, '#8c9a92']] as [number, number, string][]) m.ball(0.026, { at: [x - 0.02, y - 0.02, d / 2 + 0.025], seg: 5, color: c });
  return lean(m, 0.03, 0);
}
/** Long hall with a hog-backed ridge and crossed boards at the gables. */
function longhouse() {
  const m = new Mesh(), w = 1.7, d = 0.66; shell(m, { w, d, wall: 0.36, rise: 0.62, over: 0.17, gab: 0.12, seed: 33, courses: 6, seg: 5, sag: -0.1, horn: 0, flare: 0.42, n: 13, wallCol: '#bfa98c', wallTop: '#d9c7a8', line: '#94806a', barge: C.wood });
  const F = faces(w, d); door(m, F.front, -0.05, 0.03, 0.2, 0.29, { color: C.oxide }); pent(m, F.front, -0.05, 0.36, 0.36, 0.14, 0.05);
  for (const x of [-0.62, -0.35, 0.3, 0.6]) pane(m, F.front, x, 0.14, 0.15, 0.13, { cols: 3 }); for (const x of [-0.4, 0.4]) pane(m, F.back, x, 0.14, 0.13, 0.13, { sill: null }); pane(m, F.right, 0, 0.42, 0.13, 0.15, { sill: null }); pane(m, F.left, 0, 0.42, 0.13, 0.15, { sill: null });
  for (const s of [-1, 1]) for (const k of [-1, 1]) beam(m, [s * 0.985, 0.8, k * 0.12], [s * 1.02, 1.08, -k * 0.09], 0.03, { color: C.wood, top: C.bleach });
  chimney(m, [-0.42, 0.86, 0.0], 0.13, 0.36, 3); const s = new Mesh(); s.box(0.26, 0.1, 0.16, { color: C.woodDark, taper: 0.95 }); roof(s, { w: 0.34, d: 0.28, h: 0.12, y: 0.09, courses: 2, seg: 2, seed: 4 }); m.merge(s, { at: [0.34, 1.0, 0] });
  woodpile(m, F.right, -0.14, 0, 0.26, 0.17, 8); return m;
}
/** Open-mouthed shed on the tideline; a bow looks out. Slip runs down +Z. */
function boatshed() {
  const s = new Mesh(), w = 1.15, d = 0.8; shell(s, { w, d, wall: 0.44, rise: 0.56, seed: 41, over: 0.13, gab: 0.1, wallCol: C.tar, wallTop: C.tarTop, line: C.tarLine, n: 12, corner: C.woodDark, courses: 5, seg: 4, barge: C.bleach });
  const m = new Mesh().merge(s, { rot: [0, PI / 2, 0] }), F = faces(d, w), f = F.front; flat(m, f, [[-0.27, 0], [0.27, 0], [0.27, 0.4], [0.17, 0.52], [-0.17, 0.52], [-0.27, 0.4]], 0.008, '#26252f', { top: '#3a3540' });
  // one lamp left burning at the back of the dark
  flat(m, f, [[-0.27, 0.02], [0.27, 0.02], [0.2, 0.3], [0.12, 0.42], [-0.02, 0.46], [-0.14, 0.4], [-0.22, 0.26]], 0.011, '#4a3338', { top: '#7a4a34' }); beam(m, [0.07, 0.5, w / 2 + 0.02], [0.07, 0.4, w / 2 + 0.02], 0.008, { color: C.iron }, 3); post(m, 0.045, 0.065, 0.045, { at: [0.07, 0.34, w / 2 + 0.02], color: C.lit, top: C.litTop, emit: 0.9 });
  for (const k of [-1, 1]) { const q = new Mesh(); post(q, 0.26, 0.44, 0.025, { color: C.oxide, top: '#a4645a' }); for (const e of [-0.09, 0, 0.08]) rect(q, { at: [e, 0, 0.0126] }, 0, 0.01, 0.007, 0.42, 0.003, '#6d3834'); rect(q, { at: [0, 0, 0.0126] }, 0, 0.1, 0.26, 0.03, 0.006, '#c9a48f'); rect(q, { at: [0, 0, 0.0126] }, 0, 0.32, 0.26, 0.03, 0.006, '#c9a48f');
    for (let i = 0; i < 9; i++) { const g = (i / 5) | 0, j = i % 5, x = -0.088 + g * 0.1; if (j < 4) rect(q, { at: [x + j * 0.022, 0, 0.0126] }, 0, 0.152 + (i % 3) * 0.004, 0.0105, 0.145, 0.007, '#efe6d2'); else flat(q, { at: [x + 0.033, 0, 0.0126] }, [[-0.048, 0.18], [-0.042, 0.168], [0.05, 0.268], [0.044, 0.28]], 0.009, '#efe6d2'); } // somebody has been counting: five, and four
    m.merge(q, { at: [k * 0.38, 0.0, w / 2 + 0.07], rot: [0, k * 0.65, 0] }); }
  // the slip: two greased ways with the ground between them, wide enough apart for a hull to lie there in plain sight, and flush with the shore. No boat of its own: whoever looks for one should find the one that sails.
  for (const x of [-0.27, 0.27]) beam(m, [x, 0.0, 0.42], [x * 1.04, -0.2, 1.3], 0.036, { color: C.woodDark, top: C.wood }); for (let i = 0; i < 2; i++) m.box(0.6, 0.02, 0.05, { at: [0, -0.004 - i * 0.045, 0.47 + i * 0.2], rot: [0.22, 0.02 - i * 0.05, 0], color: C.wood, top: C.woodTop });
  { const q = new Mesh(); for (const k of [0, 1]) { beam(q, [0.02 * k, 0, 0.05 * k], [0.05 + 0.05 * k, 0.62, 0.02 * k], 0.02, { color: C.wood, top: C.woodTop }, 4); q.box(0.05, 0.16, 0.012, { at: [0.05 + 0.05 * k, 0.58, 0.02 * k], rot: [0, 0.3, -0.06], color: C.woodTop }); } m.merge(q, { at: [-0.55, 0, w / 2 - 0.02], rot: [-0.1, 0, 0] }); for (let i = 0; i < 3; i++) m.lathe([[0.075, 0], [0.088, 0.014], [0.075, 0.028]], 9, { at: [0.54, 0.026 * i, w / 2 + 0.12], color: C.rope }); }
  pane(m, F.right, 0.1, 0.17, 0.13, 0.12, { frame: C.wood }); pane(m, f, 0, 0.66, 0.1, 0.1, { frame: C.wood, sill: null }); beam(m, [0, 0.93, 0.58], [0, 0.95, 0.82], 0.032, { color: C.woodDark }); return lean(m, -0.02, 0);
}

/** The light at the top of the island. Tower, gallery, glass at 2.1, keeper's lean-to against its lee. */
function lighthouse() {
  const m = new Mesh(), SEG = 10, P: [number, number][] = [[0.335, 0.13], [0.3, 0.42], [0.262, 0.86], [0.232, 1.3], [0.212, 1.68], [0.205, 1.8]];
  // rock-cut foot
  drum(m, [[0.44, -0.3], [0.425, 0.05], [0.38, 0.09], [0.375, 0.14], [0.33, 0.15]].filter((_, i) => i !== 3) as [number, number][], 9, { color: C.stoneDark, top: C.stoneTop });
  const R = (y: number) => { for (let i = 1; i < P.length; i++) if (y <= P[i][1]) { const [r0, y0] = P[i - 1], [r1, y1] = P[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); } return 0.205; };
  // limewash over coursed stone, wiped grey at the foot; one tarred band so sailors know which light this is
  const band = (a: number, b: number, c: Col, t: Col) => drum(m, [[R(a), a], [R(b), b]], SEG, { color: c, top: t, emit: 0.06 });
  band(0.13, 0.62, '#b9b1a6', '#ddd3c1'); band(0.62, 1.12, '#ddd3c1', '#eee4d0'); band(1.12, 1.4, '#4b4f6c', '#5b6180'); band(1.4, 1.8, '#eadfca', '#f6eedd');
  const on = (a: number, y: number): Face => ({ at: [Math.sin(a) * R(y) * 0.97, 0, Math.cos(a) * R(y) * 0.97], ry: a }), r = rng(12);
  for (let i = 0; i < 5; i++) { const a = r() * TAU, k = Math.floor(r() * 13), y = 0.2 + k * 0.125; if (y > 1.08 && y < 1.42) continue; rect(m, { at: [Math.sin(a) * R(y) * 0.972, 0, Math.cos(a) * R(y) * 0.972], ry: (Math.floor((a / TAU) * SEG) + 0.5) * (TAU / SEG) }, 0, y, 0.06 + r() * 0.05, 0.008, 0.004, y < 0.7 ? '#9d968e' : '#c9bfad'); }
  // stair windows climbing round the tower
  pane(m, on(0.26, 0.84), 0, 0.8, 0.075, 0.15, { cols: 2, rows: 3, arch: true, sill: C.stone }); pane(m, on(-0.52, 1.56), 0, 1.5, 0.07, 0.13, { cols: 2, rows: 2, arch: true, sill: C.stone }); pane(m, on(-2.5, 1.0), 0, 0.92, 0.07, 0.13, { arch: true, sill: null });
  // door, two steps, hood
  const df: Face = { at: [0, 0.13, R(0.2) * 0.965], ry: 0 }; door(m, df, 0, 0, 0.15, 0.29, { color: C.oxide, frame: C.stoneDark, step: false }); post(m, 0.24, 0.24, 0.2, { at: [0, -0.12, 0.42], color: C.stoneDark, top: C.stoneTop }); post(m, 0.3, 0.2, 0.16, { at: [0.01, -0.15, 0.53], color: C.stoneDark, top: C.stone }); pent(m, df, 0, 0.35, 0.24, 0.1, 0.045);
  // corbels and gallery
  drum(m, [[0.205, 1.77], [0.315, 1.87], [0.325, 1.915], [0.17, 1.915]], SEG, { color: '#8e8b97', top: '#cfc7b8' });
  const rail = 0.312, G = 10; for (let i = 0; i < G; i++) { const a = ((i + 0.5) / G) * TAU, b = ((i + 1.5) / G) * TAU, p: V3 = [Math.sin(a) * rail, 1.915, Math.cos(a) * rail], q: V3 = [Math.sin(b) * rail, 1.915, Math.cos(b) * rail]; const u = Math.cos(a) * 0.009, v = -Math.sin(a) * 0.009; m.poly([[p[0] - u, p[1], p[2] - v], [p[0] + u, p[1], p[2] + v], [p[0] + u, p[1] + 0.125, p[2] + v], [p[0] - u, p[1] + 0.125, p[2] - v]], [[0, 1, 2, 3]], { color: C.iron }); for (const h of [0.06, 0.125]) m.poly([[p[0], p[1] + h - 0.006, p[2]], [q[0], q[1] + h - 0.006, q[2]], [q[0], q[1] + h + 0.006, q[2]], [p[0], p[1] + h + 0.006, p[2]]], [[0, 1, 2, 3]], { color: C.iron }); }
  // lantern room: eight panes, iron bars, a lens inside
  const L = 8, gr = 0.158, g0 = 1.98, g1 = 2.2; drum(m, [[0.175, 1.91], [0.165, 1.985]], L, { color: C.iron, top: C.ironTop }); drum(m, [[gr, g0], [gr, g1]], L, { color: '#b08a55', top: '#cfb98f', emit: 1 });
  for (let i = 0; i < L; i++) { const a = (i / L) * TAU, x = Math.sin(a) * (gr + 0.004), z = Math.cos(a) * (gr + 0.004); rect(m, { at: [x, 0, z], ry: a }, 0, g0, 0.022, g1 - g0, 0.002, C.iron); } drum(m, [[gr + 0.006, 2.085], [gr + 0.006, 2.098]], L, { color: C.iron });
  // the glass goes on over the shoulder of the room, as on every lamp here, so that from high up a lit one is a bright ring; the copper cap sits inside it
  drum(m, [[0.0001, 2.185], [0.226, 2.188], [0.23, 2.2]], L, { color: C.iron, top: C.ironTop }); drum(m, [[0.226, 2.2], [0.128, 2.318]], L, { color: '#dcc89c', top: '#efe0b8', emit: 1 });
  for (let i = 0; i < L; i++) { const a = ((i + 0.5) / L) * TAU, x = Math.sin(a), z = Math.cos(a); beam(m, [x * 0.228, 2.198, z * 0.228], [x * 0.13, 2.32, z * 0.13], 0.014, { color: C.iron }, 4); }
  drum(m, [[0.0001, 2.31], [0.15, 2.312], [0.105, 2.36], [0.072, 2.41], [0.034, 2.46], [0.042, 2.478], [0, 2.51]], L, { color: '#3f5a5c', top: '#7ba39a' });
  m.cyl(0.007, 0.004, 0.2, 3, { at: [0, 2.48, 0], color: C.iron }); m.poly([[0.0, 2.6, 0], [0.1, 2.585, 0], [0.075, 2.61, 0], [0.1, 2.64, 0], [0, 2.625, 0], [-0.05, 2.612, 0]], [[0, 1, 2, 3, 4], [0, 4, 5]], { color: C.iron, rot: [0, 0.6, 0] });
  // keeper's lean-to on the lee side
  const s = new Mesh(); shell(s, { w: 0.5, d: 0.42, wall: 0.28, rise: 0.36, over: 0.1, gab: 0.07, seed: 52, courses: 4, seg: 2, n: 5, wallCol: '#d3c8b4' }); const E = faces(0.5, 0.42); pane(s, E.front, 0.06, 0.1, 0.13, 0.12, { cols: 3 }); pane(s, E.right, 0, 0.32, 0.08, 0.1, { sill: null }); door(s, E.front, -0.13, 0.02, 0.1, 0.21, { color: C.woodDark, step: false }); chimney(s, [0.13, 0.44, -0.03], 0.09, 0.28, 11); m.merge(s, { at: [0.46, 0, -0.06], rot: [0, 0.12, 0] });
  cobble(m, [0.1, 0.1, 0.09], { at: [-0.4, 0.0, 0.2], seed: 5, color: C.stoneDark, top: C.stoneTop });
  return lean(m, 0.006, 0);
}

/** Timber chapel: tarred below, white bell-cote, a spire that can be seen from the water. Door at +Z. */
function chapel() {
  const s = new Mesh(), w = 0.92, d = 0.56; shell(s, { w, d, wall: 0.48, rise: 0.72, seed: 61, over: 0.13, gab: 0.08, flare: 0.5, courses: 7, seg: 4, wallCol: C.tar, wallTop: C.tarTop, line: C.tarLine, n: 11, corner: C.bleach, barge: C.bleach });
  const m = new Mesh().merge(s, { rot: [0, PI / 2, 0] }), F = faces(d, w), fr = { frame: C.bleach as Col, arch: true, rows: 3 };
  for (const f of [F.right, F.left]) for (const x of [-0.27, 0, 0.27]) pane(m, f, x, 0.13, 0.085, 0.24, fr);
  door(m, F.front, 0, 0.03, 0.18, 0.31, { color: C.oxide, frame: C.bleach, light: true }); m.lathe([[0.07, 0], [0.07, 0.012]], 8, { at: [0, 0.6, d * 0 + w / 2 + 0.004], rot: [PI / 2, 0, 0], color: C.bleach }); m.lathe([[0.052, 0], [0.052, 0.012]], 8, { at: [0, 0.6, w / 2 + 0.01], rot: [PI / 2, 0, 0], color: C.lit, emit: 0.95 }); rect(m, F.front, 0, 0.545, 0.01, 0.11, 0.026, C.bleach); rect(m, F.front, 0, 0.595, 0.11, 0.01, 0.026, C.bleach);
  // bell-cote and spire
  const z = 0.24; post(m, 0.27, 0.34, 0.27, { at: [0, 0.98, z], color: '#cfc4b0', top: C.limeTop }); for (let i = 0; i < 4; i++) { const f: Face = { at: [Math.sin((i * PI) / 2) * 0.135, 1.08, z + Math.cos((i * PI) / 2) * 0.135], ry: (i * PI) / 2 }; flat(m, f, [[-0.055, 0], [0.055, 0], [0.055, 0.1], [0.03, 0.145], [-0.03, 0.145], [-0.055, 0.1]], 0.004, C.woodDeep); rect(m, f, 0, -0.03, 0.27, 0.02, 0.006, C.woodDark); if (i % 2 === 0) flat(m, f, [[-0.035, 0.02], [0.035, 0.02], [0.024, 0.085], [0, 0.105], [-0.024, 0.085]], 0.008, C.bronzeTop); }
  m.lathe([[0.27, 1.3], [0.262, 1.32], [0.17, 1.4], [0.1, 1.58], [0.045, 1.8], [0, 2.02]], 4, { at: [0, 0, z], rot: [0, PI / 4, 0], color: C.roofLow, top: C.roofTop }); beam(m, [0, 1.98, z], [0, 2.18, z], 0.012, { color: C.iron }, 3); beam(m, [-0.045, 2.11, z], [0.045, 2.11, z], 0.012, { color: C.iron }, 3);
  // apse
  m.lathe([[0.19, -0.2], [0.185, 0.34]], 6, { at: [0, 0, -w / 2 - 0.05], color: C.tar, top: C.tarTop }); m.lathe([[0.25, 0.33], [0.14, 0.45], [0, 0.66]], 6, { at: [0, 0, -w / 2 - 0.05], color: C.roof, top: C.roofTop });
  return lean(m, 0.008, 0);
}
/** Smock mill, sails stopped mid-turn, half their cloth set. */
function windmill() {
  const m = new Mesh(), S = 8, rings: [number, number][] = [[0.4, 0.3], [0.375, 0.5], [0.345, 0.7], [0.315, 0.9], [0.285, 1.1], [0.262, 1.28]];
  m.lathe([[0.45, -0.25], [0.43, 0.2], [0.44, 0.3], [0.36, 0.3]], S, { color: C.stoneDark, top: C.stoneTop, wobble: 0.04 }); m.lathe([[0.54, 0.29], [0.54, 0.315], [0.38, 0.316]], S, { color: C.wood, top: C.woodTop });
  for (let i = 0; i < rings.length - 1; i++) m.lathe([[rings[i][0] + 0.012, rings[i][1]], [rings[i + 1][0], rings[i + 1][1]]], S, { color: i & 1 ? '#cdbfa8' : '#d8ccb6', top: i & 1 ? '#ddd0b8' : '#eadfca' });
  const f = (a: number, y: number, rr: number): Face => ({ at: [Math.sin(a) * rr, y, Math.cos(a) * rr], ry: a }); door(m, f(TAU / 16, 0, 0.405), 0, 0.02, 0.15, 0.26, { color: C.teal, step: true }); pane(m, f(TAU / 16, 0, 0.332), 0, 0.68, 0.09, 0.13); pane(m, f(-TAU / 16 - TAU / 8, 0, 0.345), 0, 0.58, 0.09, 0.13); pane(m, f(TAU / 16 + TAU / 4, 0, 0.332), 0, 0.68, 0.09, 0.13);
  // boat-shaped cap
  const c = new Mesh(); roof(c, { w: 0.62, d: 0.6, h: 0.32, y: 0, courses: 4, seg: 3, flare: 0.1, sag: -0.03, horn: 0, seed: 7 }); flat(c, { at: [0.27, 0, 0], ry: PI / 2 }, [[-0.24, -0.02], [0.24, -0.02], [0.13, 0.14], [0, 0.27], [-0.13, 0.14]], 0, C.wood); flat(c, { at: [-0.27, 0, 0], ry: -PI / 2 }, [[-0.24, -0.02], [0.24, -0.02], [0.13, 0.14], [0, 0.27], [-0.13, 0.14]], 0, C.wood); m.merge(c, { at: [0, 1.28, 0], rot: [0, PI / 2, 0] });
  // sails
  const hub: V3 = [0, 1.42, 0.44]; m.cyl(0.035, 0.035, 0.24, 5, { at: [0, 1.42, 0.24], rot: [PI / 2, 0, 0], color: C.woodDeep }); m.ball(0.05, { at: [0, 1.42, 0.47], seg: 6, color: C.ironTop });
  for (let k = 0; k < 4; k++) { const s = new Mesh(), n = 6, a = (k * PI) / 2 + 0.42; post(s, 0.03, 0.9, 0.026, { color: C.woodDark, top: C.wood, taper: 0.6 }); for (let i = 0; i < n; i++) rect(s, { at: [0.075, 0, 0] }, 0, 0.2 + i * 0.13, 0.16, 0.012, 0.012, C.woodTop); rect(s, { at: [0, 0, 0] }, 0.155, 0.19, 0.012, 0.67, 0.013, C.woodTop); if (k !== 1) { const y0 = 0.21, y1 = k === 2 ? 0.55 : 0.85; s.poly([[0.018, y0, 0.0], [0.15, y0, 0.02], [0.15, y1, 0.03], [0.018, y1, 0.0]], [[0, 1, 2, 3]], { color: '#cfc3ad', top: C.cloth }); } warp(s, (x, y, z) => [x, y, z + x * 0.25]); m.merge(s, { at: hub, rot: [0, 0, a] }); }
  beam(m, [0, 1.36, -0.3], [0.1, 0.32, -0.62], 0.028, { color: C.woodDark, top: C.wood }); boulder(m, [0.1, 0.13, 0.09], { at: [-0.42, 0, 0.32], seg: 5, seed: 4 }); return m;
}
/** Loft on staddle stones, wide on top so the mice give up. Fish drying under the eave. */
function storehouse() {
  const m = new Mesh(), w = 0.62, d = 0.52; for (const x of [-1, 1]) for (const z of [-1, 1]) { post(m, 0.1, 0.36, 0.1, { at: [x * 0.24, -0.24, z * 0.19], color: C.stoneDark, top: C.stone, taper: 0.8 }); m.lathe([[0.05, 0.12], [0.085, 0.135], [0.06, 0.165]], 6, { at: [x * 0.24, 0, z * 0.19], color: C.stone, top: C.stoneTop }); }
  post(m, w, 0.32, d, { at: [0, 0.165, 0], color: C.woodDark, top: C.wood }); const f0: Face = { at: [0, 0, d / 2] }, W = 0.82, D = 0.64; for (const [f, L] of [[f0, w], [{ at: [w / 2, 0, 0], ry: PI / 2 }, d], [{ at: [-w / 2, 0, 0], ry: -PI / 2 }, d]] as [Face, number][]) boards(m, f, L, 0.18, 0.28, 5, C.woodDeep, L * 100);
  door(m, f0, 0.02, 0.18, 0.15, 0.25, { color: C.woodDark, frame: C.bleach, step: false });
  const s = new Mesh(); shell(s, { w: W, d: D, wall: 0.27, rise: 0.5, over: 0.13, gab: 0.1, seed: 71, wallCol: '#8b7a70', wallTop: '#a8968a', line: C.woodDeep, plinth: null, foot: 0.0, corner: C.woodDark, barge: C.bleach }); m.merge(s, { at: [0, 0.48, 0] });
  // hide the loft walls' buried skirt behind a jetty beam
  const F = faces(W, D); for (const f of [F.front, F.back]) rect(m, f, 0, 0.45, W + 0.03, 0.045, 0.01, C.bleach, { top: C.bleachTop }); for (const f of [F.left, F.right]) rect(m, f, 0, 0.45, D + 0.03, 0.045, 0.01, C.bleach, { top: C.bleachTop });
  pane(m, F.front, 0.22, 0.56, 0.11, 0.11); flat(m, F.front, [[-0.09, 0.51], [0.07, 0.51], [0.07, 0.72], [-0.09, 0.72]], 0.006, C.woodDeep); pane(m, F.right, 0, 0.62, 0.11, 0.13);
  for (let i = 0; i < 5; i++) { const x = -0.33 + i * 0.045 + (i > 1 ? 0.0 : 0), y = 0.7; m.poly([[x, y, 0.37], [x + 0.016, y - 0.05, 0.374], [x, y - 0.115, 0.37], [x - 0.016, y - 0.05, 0.366], [x + 0.014, y - 0.14, 0.37], [x - 0.014, y - 0.14, 0.37]], [[0, 3, 2, 1], [2, 5, 4]], { color: '#a9b0b5', top: '#e6dcc4' }); } beam(m, [-0.37, 0.705, 0.37], [-0.11, 0.705, 0.37], 0.012, { color: C.woodDeep }, 3);
  for (const x of [-0.05, 0.09]) beam(m, [x, -0.1, 0.6], [x, 0.21, 0.3], 0.022, { color: C.wood, top: C.woodTop }); for (let i = 0; i < 4; i++) m.box(0.17, 0.016, 0.045, { at: [0.02, 0.0 + i * 0.055, 0.5 - i * 0.053], color: C.woodTop });
  return lean(m, 0.012, 0.0);
}
void cobble; void planks;
export const BUILDINGS: Record<string, () => Mesh> = { house, house_1: houseB, house_2: houseC, hut, longhouse, boatshed, lighthouse, chapel, windmill, storehouse };
