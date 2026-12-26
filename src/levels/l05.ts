import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, sat, slerp, smooth, sub, tangent } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

// Held Water — teaches: the sea goes when I go, but whatever got over a stone lip stays behind, and holds a pontoon up at the lip's height.
// The same stair of water, three steps of it, each a hand higher than the last; and then the same stone used the other way round.
//     the Cup    brim-full when the night begins. Taking the moon away is all it wants.                     (it stays)
//     the Works  a lock, and above it a pond in the middle of a town. Fill them, then get out of the way.   (keep it)
//     the Well   behind a wall no tide gets over. The pond has to be let down into it.                      (pass it on)
//     the Dock   a hollow lower than the sea, full of somebody's old tide. Let it out; and before I come back
//                to float her over to the last lamp, shut the gate.                                         (keep it out)
/** Flat-map coordinates round a place, in degrees: x along a compass bearing, y to the right of it. */
const site = (c: V3, brg: number) => {
  const X = go(c, brg, 90), Y = go(c, brg + 90, 90);
  return {
    c, brg, at: (x: number, y = 0) => go(c, brg + Math.atan2(y, x) / DEG, Math.hypot(x, y)),
    xy: (p: V3): [number, number] => { const u = dot(p, X), v = dot(p, Y), k = angle(p, c) / DEG / (Math.hypot(u, v) || 1); return [u * k, v * k]; },
  };
};
const toward = (a: V3, b: V3) => { const n = tangent([0, 1, 0], a), t = tangent(sub(b, a), a); return Math.atan2(dot(t, cross(n, a)), dot(t, n)) / DEG; };
/** Piecewise-linear profile: pairs of [distance, height]; a repeated distance is a sheer step. */
const prof = (a: number, k: [number, number][]) => { for (let i = 0; i < k.length; i++) if (a < k[i][0]) return i ? lerp(k[i - 1][1], k[i][1], sat((a - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))) : k[0][1]; return k[k.length - 1][1]; };
/** Cliff edges: d = degrees inside. Cut over most of a cell so the rock face reads as a face, not a staircase; but never halfway, or somebody ends up sitting on it. */
const inside = (d: number, k = 0.45) => { const m = smooth(-k, k, d); return m < 0.5 ? m * 0.4 : 1 - (1 - m) * 0.3; };
const wob = (p: V3, s: number, f = 8) => noise3(p[0] * f + s, p[1] * f, p[2] * f - s);

/** The stone at either end of a pontoon is cut to its shape, so there is never a wet gap to step across. */
const berth = (x: number, y: number, [x0, x1, y0]: number[], r = 1.72) => { const d = Math.abs(y - y0), e = x < x0 ? x0 - x : x - x1; return d < 2.05 && e > 0 && e < 3 && Math.hypot(e, d) > r; };
/** The bed is deeper under a pontoon, so that a dry one lies too low to be jumped down to: there is no way into an empty bowl. */
const under = (x: number, y: number, [x0, x1, y0]: number[], r = 1.8) => Math.hypot(Math.max(x0 - x, x - x1, 0), y - y0) < r;
const home = ll(27, -12), H = homestead(home);
const works = ll(1, 75), dock = ll(-44, 32);
const E = toward(home, works), HS = site(home, E);
const C = site(HS.at(30.5, 3), toward(HS.at(30.5, 3), works) - 4);                      // x runs from home's side to the Works' side
const X = site(works, toward(works, C.at(19))), U = site(works, toward(works, dock));   // out along the canal; out through the south gate
const K = site(dock, toward(dock, works));
const hill = site(go(works, 32, 25), 216);                                              // x runs down toward the pond
const town = (a: number, d: number) => go(works, X.brg + a, d);                           // round the pond, from the canal clockwise

const LANE = -0.02;   // the sea roads: bare when the moon is 51° off or more, and pale long before that
const RAIL = 0.9;     // where one steps on and off the last raft: it is up there only under a sea that would drown the lamp in the bowl, if the gate were open
const CUP = 0.08, LOCK = 0.38, SILL = 0.36, TOW = 0.52, INLET = -0.4, POND = 0.42, PATH = 0.5, QUAY = 1.06, SOUTH = 1.13, CREST = 1.18, WALL = 1.68;
// Where the pontoons lie, in each place's own coordinates: from, to, across.
const R_CUP = [-2.8, 2.8, 0], R_LOCK = [13.7, 15.3, 0], R_POND = [2.6, 4.9, 0], R_WELL = [14.8, 16.7, -0.5], R_DOCK = [-13.9, -11.5, 0];
const slipW = (v: number) => lerp(0.86, -0.15, sat((v + 2.6) / 4.1));
const slip = (v: number) => lerp(0.86, 0.3, sat((v + 2.6) / 4.1));                      // the well's landings slope, so some part of them is level with the pontoon whatever the well holds
const TERR: [number, number][] = [[14.5, 1.45], [11.2, 1.8], [7.6, 2.2], [4, 2.6]];     // steps up the hill, a paddy on each of the upper two: radius, height

const LOW = K.at(-0.6, -3.1);     // the lamp at the bottom, on the far side from us, where the rim does not hide it

/** Open sea, well inside the first picture in a tall window too, and so far from the bowl (more than 60°) that the first road lies bare, with ten degrees to spare on every side. */
const AWAY = ll(-34, -6), /** half way between it and the first raft: from over there both are seen, and her, and me */ SEE = slerp(C.at(0), AWAY, 0.5);
/** The dock, as the last picture has it. */
const ALL = { at: K.at(-10, -0.8), zoom: 0.9, tilt: 30 };

export const L05: LevelDef = {
  id: 'held-water', n: 5, title: 'Held Water', year: 'Ebba is sixteen', palette: 'locks', seed: 35,
  terrain(t) {
    H.terrain(t);
    t.bar([HS.at(15, -1), HS.at(19, 0), C.at(-6.8)], 5, LANE);
    // The Cup: a stone bowl in the shallows, its far side let into a rock.
    t.custom(C.c, 24, (p, h, pt) => {
      const [x, y] = C.xy(p), r = Math.hypot(x, y), w = wob(p, 3); let g = Math.max(h, prof(r, [[7.3, CUP], [8.8, -0.4], [12, -1.4]]));
      if (r < 7.3) pt[1] = 1;
      const m = inside(8.5 - Math.hypot(x - 11, y) - w * 0.7, r < 9 ? 0.05 : 0.45); if (m > 0) { g = lerp(g, 1.02, m); pt[1] = r < 7.6 ? 0.8 : 0; }
      if (r < 4.7 && !berth(x, y, R_CUP)) { g = -0.5; pt[1] = 1; }
      else if (Math.abs(y) < 2 && x > 0) { const q = prof(x, [[7.4, CUP + 0.02], [12, 1.02], [14.2, 1.02], [19.8, LANE]]); g = x < 18 ? q : Math.max(h, q); pt[1] = 1; pt[0] = 0.3; }
      return g;
    });
    t.bar([C.at(18.6), slerp(C.at(18.6), X.at(27.5), 0.5), X.at(27.5)], 5, LANE);
    // The Works.
    t.custom(works, 34, (p, h, pt) => {
      const [x, y] = X.xy(p), [u, v] = U.xy(p), a = Math.hypot(x, y) + wob(p, 7) * 0.9, o = Math.hypot(x + 1.4, y), y1 = Math.abs(y); let g = h, s = 0;
      const put = (k: number, stone = 1) => { g = k; s = stone; }, rock = (d: number, k: number, stone = 0) => { const m = inside(d); if (m > 0) { g = lerp(g, Math.max(g, k), m); s = stone; } };
      rock(Math.min(20 - a, Math.hypot(u - 23.6, v) - 8), QUAY, a > 18.7 || o < 11.8 || (u > 7 && v < 0) /* a paved yard, so that nothing grows in front of the wheel */ ? 0.85 : 0);
      rock(6.1 - Math.hypot(u - 23.6, v) - wob(p, 7) * 0.5, CREST);
      // the pond, the towpath round it, and the island in it
      if (u > 5 && u < 13.2 && Math.abs(v) < 7.4 && o < 15) put(o < 9 ? CREST + 0.14 : SOUTH); else if (o < 10.4) put(PATH);
      if (o < 8 && !berth(x, y, R_POND)) put(under(x, y, R_POND) ? -0.35 : -0.05); if (Math.hypot(x + 2, y) < 2.9) put(0.6, 0.9);
      // the canal: a mouth, a forecourt, a mole with steps up out of the water's way, a tower to keep the mole from the quay; then the lock
      rock(Math.min(x - 15, 24.4 - x, y + 7.4, -y), QUAY, 0.85); rock(Math.min(x - 19.4, 24.4 - x, y, 8 - y), 1.02, 0.85); rock(2.3 - Math.hypot(x - 18, y - 8.6), 1.85, 0.9);
      if (x > 14.2 && x < 17.6 && y > 3 && y < 8.4) put(1.45);
      if (x > 17 && x < 22.2 && y > -4.9 && y < 7) put(y < INLET ? LOCK : x < 19.4 ? TOW : prof(y, [[2.8, TOW], [5.4, 1.02]]));
      if (x > 6.6 && x < 29 && y > (x > 17 ? -4.9 : -3.1) && y < (x > 22 ? 2.5 : 3.1) && (x < 25 || y1 < 2.5)) {
        // the tide goes in along one wall; she waits on the towpath beside it. The far landing is awash until I've gone
        const q = prof(x, [[10, POND], [11.9, SILL], [17, SILL], ...(y < INLET ? [[17, LOCK], [24.4, LOCK]] : [[17, TOW], [23.6, TOW]]) as [number, number][], [28.8, LANE]]); put(x < 24.4 ? q : Math.max(h, q));
        if (x > 12 && x < 17 && !berth(x, y, R_LOCK)) put(-1);
      } else if (y1 < 6.6 && x > 8.4 && x < 10.8) put(lerp(POND, QUAY, (y1 - 3.1) / 3.5));
      // the well: two high walls standing out from the town, and the cut the pond comes down by
      if (u > 12.2 && u < 19.6 && v > -4.5 && v < 6) put(WALL, 0.9);
      if (v > 1.7 && v < 4.1 && u > 5.5 && u < 13.2) put(u < 10.3 ? -0.05 : -0.35);
      if (u > 13 && u < 18.5 && v > -2.6 && v < 4.1) put(berth(u, v, R_WELL) ? (u < 15.7 ? slipW(v) : slip(v)) : -0.35);
      if (u > 10.6 && u < 13 && v > -6.8 && v < 1.7) put(v > -2.6 ? slipW(v) : lerp(0.86, SOUTH, (-2.6 - v) / 4.2));
      if (u > 18.5 && u < 33.4 && Math.abs(v) < 2.1) { const q = prof(u, [[18.5, slip(v)], [23.6, CREST], [26.6, CREST], [33.4, LANE]]); put(u < 28 ? q : Math.max(h, q)); }
      pt[1] = Math.max(pt[1], s); return g;
    });
    // The hill behind it, with a paddy on every step.
    t.custom(hill.c, 16, (p, h, pt) => {
      const [x, y] = hill.xy(p), r = Math.hypot(x, y) + wob(p, 11, 5) * 0.3, b = Math.abs(Math.atan2(y, x)) / DEG; if (r > TERR[0][0] || angle(p, works) / DEG < 13.2) return h;
      let i = TERR.length - 1; while (r >= TERR[i][0]) i--;
      const lip = r > TERR[i][0] - 1.4, wet = i === 3 ? r < 2.7 : i > 0 && b < 64 && !lip, m = inside(TERR[i][0] - 0.4 - r, 0.4);
      if (i > 0 && (lip || wet)) pt[1] = Math.max(pt[1], 0.9);
      return Math.max(h, wet ? TERR[i][1] - 0.2 : lerp(i ? TERR[i - 1][1] : h, TERR[i][1], m));
    });
    t.bar([U.at(31), slerp(U.at(31), K.at(14), 0.5), K.at(14)], 5, LANE);
    // The Dock: a ring of stone with the sea on the wrong side of it.
    t.custom(dock, 25, (p, h, pt) => {
      const [x, y] = K.xy(p), r = Math.hypot(x, y), w = wob(p, 5), y1 = Math.abs(y); let g = h, s = 0; const put = (k: number, stone = 1) => { g = k; s = stone; };
      if (x < -9 && x > -16 && y1 < 3.4) put(berth(x, y, R_DOCK) ? RAIL : -0.55, 0.6);
      { const m = inside(Math.max(9.8 - r - w * 0.4, 2.8 - Math.hypot(x - 7.4, y + 7.2), 2.9 - Math.hypot(x + 1.5, y - 10.6))); if (m > 0) put(lerp(g, QUAY, m), 0.85); }
      if (r < 5.6) put(-0.1);
      if (Math.abs(x) < 1.3 && y < -4 && y > -13) put(y > -10 ? -0.12 : Math.min(h, -0.5));
      if (y1 < 1.9 && x > 9) { const q = prof(x, [[9.4, QUAY], [15.6, LANE]]); put(x < 10 ? q : Math.max(h, q)); }
      if (y1 < 1.6 && x > 1.2 && x < 7.2) put(prof(x, [[1.4, -0.1], [7, QUAY]]));
      // the stack, across the water
      { const m = inside(3.8 - Math.hypot(x + 19.4, y) - w * 0.3); if (m > 0) put(lerp(g, 1.05, m), 0.5); }
      if (y1 < 1.9 && x < -7 && x > -9.8) put(prof(-x, [[7, QUAY], [8.8, RAIL]])); if (y1 < 1.9 && x < -15.6 && x > -18.7) put(prof(-x, [[17, RAIL], [18.7, 1.05]]));
      pt[1] = Math.max(pt[1], s); return g;
    });
    trail(t, [go(H.house, 158, 3), HS.at(8, -1), HS.at(15, -1), HS.at(20)], 0.7);
    // Somewhere else entirely.
    t.land(ll(44, -120), 13, 1.3, { edge: 8 }).land(ll(-20, -100), 8, 0.9).land(ll(-48, 150), 11, 1.1, { edge: 8 });
  },
  pools: [
    { at: dock, r: 5.7, level: 0.5 },
    { at: hill.c, r: 2.6, level: 2.55 }, ...[1, 2].flatMap((i) => [-56, -42, -28, -14, 0, 14, 28, 42, 56].map((b) => ({ at: go(hill.c, hill.brg + b, (TERR[i][0] - 1.4 + TERR[i + 1][0]) / 2), r: 1.5, level: TERR[i][1] - 0.05 }))),
  ],
  moon: { at: HS.at(3, -4) },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'youth' }],
  rafts: ([['r-cup', C, R_CUP], ['r-lock', X, R_LOCK], ['r-pond', X, R_POND], ['r-well', U, R_WELL], ['r-dock', K, R_DOCK]] as const).map(([id, f, [a, b, y]]) => ({ id, at: f.at(a, y), to: f.at(b, y), r: 1.6 })),
  sluices: [
    { id: 'weir', at: U.at(9.6, -3.4), from: U.at(9.3, 1.2), to: U.at(9.3, 4.6), closed: SOUTH, openH: -0.05, w: 2 },
    { id: 'gate', at: K.at(4.4, -5.6), from: K.at(1.7, -7.6), to: K.at(-1.7, -7.6), closed: QUAY, openH: -0.12, w: 2 },
  ],
  // h: only the one at the bottom of the Dock can be put out by the sea.
  lamps: [
    { id: 'cup', name: 'Willow lamp', at: C.at(13.2, -3.4), h: 3 }, { id: 'pond', name: 'Town lamp', at: X.at(-1.6, 1.4), kind: 'shrine', h: 3 }, { id: 'well', name: 'Pine lamp', at: U.at(25.8, -2.6), h: 3 },
    { id: 'dock', name: 'Low lamp', at: LOW, kind: 'stone' }, { id: 'stack', name: 'Rock lamp', at: K.at(-20.2, 0.4), h: 3, last: true },
  ],
  camera: { at: ll(33, 28), zoom: 0 },   // the shell looks from 36° south of this
  closing: { at: K.at(-11, -0.8), with: [{ at: K.at(-9.1), h: 0.2, r: 0.88 }], yaw: 100, tilt: 50, zoom: 1.1 },   // across the wall she mended, both arms of it, and across the raft: she and the last lamp, and she looks our way; in front the dry bowl with the other one in it; the sea standing about it as far as the edge of the world. (On a tall window the wall is below her and not beside her, and so the picture can come closer.)
  props: [
    ...H.props,
    // the rock behind the Cup
    { kind: 'willow', at: C.at(11.5, 5.4), solid: 0.9 }, { kind: 'pine_bent', at: C.at(8, -5.4), rot: 250, solid: 0.8 }, { kind: 'bench', at: C.at(14.6, 4.2), rot: C.at(0) },
    // the canal
    { kind: 'arch', at: X.at(23.2, -0.9), rot: X.brg, s: 1.6 },
    { kind: 'storehouse', at: town(-39, 16.3), rot: town(-39, 4), solid: 2.3 },
    // the town, and everybody in it asleep
    { kind: 'house_1', at: town(47, 15.4), rot: town(47, 4), solid: 2.3 }, { kind: 'chapel', at: town(128, 15.6), rot: town(128, 4), solid: 2.4 }, { kind: 'house_2', at: town(156, 15.2), rot: town(156, 4), solid: 2.3 },
    { kind: 'longhouse', at: town(190, 15.4), rot: town(190, 4), solid: 3 }, { kind: 'house', at: town(216, 15.4), rot: town(216, 4), solid: 2.3 },
    { kind: 'laundry', at: town(172, 13.2), rot: X.brg + 84 }, { kind: 'bench', at: town(207, 12.4), rot: town(207, 0) }, { kind: 'cat', at: town(209, 11.6), rot: 20, s: 1.4 },
    { kind: 'maple', at: town(172, 17.4), solid: 0.8 }, { kind: 'birch', at: town(143, 17.6), solid: 0.6 }, { kind: 'birch', at: town(202, 17.4), solid: 0.6 }, { kind: 'willow', at: town(108, 11.6), solid: 0.9 },
    { kind: 'pavilion', at: hill.c, rot: works, s: 1.35 },
    // a row of lights over each of the two wheels, and nowhere else: that is how one is found at night
    { kind: 'lantern_string', at: U.at(8.4, -3.8), rot: U.brg, s: 0.7 }, { kind: 'lantern_string', at: K.at(5.3, -7.2), rot: K.brg - 54, s: 0.55 },
    // the keeper's yard, and the south gate
    { kind: 'crate', at: U.at(13.8, -10.4), rot: 30, solid: 0.5 }, { kind: 'barrel', at: U.at(14.8, -9.2), solid: 0.5 }, { kind: 'barrel', at: U.at(12.8, -11.8), solid: 0.5, v: 1 },
    { kind: 'pillar', at: U.at(19.6, 2.9), solid: 0.5 }, { kind: 'pillar', at: U.at(19.6, -2.9), solid: 0.5 }, { kind: 'pine_bent', at: U.at(25, 3.8), rot: 120, solid: 0.7 },
    // the Dock, and the boat at the bottom of it
    { kind: 'rowboat_old', at: K.at(-3.4, 1.2), rot: K.brg + 60, solid: 1.4 }, { kind: 'hut', at: K.at(-1.5, 10.8), rot: K.c, solid: 1.7 }, { kind: 'bell', at: K.at(4.4, 7.2), rot: K.c, solid: 0.6 }, { kind: 'anchor', at: K.at(7.4, 4.4), rot: 40, solid: 0.7 },
    ...[-150, -116, 150, 40].map((b) => ({ kind: 'stone_wall', at: go(dock, K.brg + b, 9.1), rot: K.brg + b })), ...[-150, 150].map((b) => ({ kind: 'stone_wall', at: go(dock, K.brg + b, 9.1), rot: K.brg + b, up: 0.2 })),   // one higher, on either side of the raft
    { kind: 'rock_tall', at: K.at(-21, -2.4), s: 0.8, solid: 0.6 }, { kind: 'gull', at: K.at(-18.6, -2.6), rot: 200, s: 1.4 },
    // far off
    { kind: 'chapel', at: ll(44, -120), rot: 90 }, { kind: 'pine', at: ll(48, -128), s: 1.2, v: 2 }, { kind: 'standing_stone', at: ll(-20, -100) }, { kind: 'pine', at: ll(-46, 146) },
  ] as PropDef[],
  after: [{ to: K.at(-18.4, 1.6), sit: true, face: dock }],   // she sits down by the last one and looks across at the bowl
  beats: [
    { on: 'start', after: 0.6, say: ['The sea forgets me the moment I look away.', 'But cup it in stone and it stays where I left it.'] },
    { on: 'start', after: 18, unless: 'moved', hint: 'Drag the moon over the open sea, far from her, and her road falls dry.', mark: AWAY, until: 'lamp:cup' }, // (where that is, ringed: and the hand on the page goes there, if it can be reached from where I hang)
    { on: 'start', after: 7.6, unless: 'called|moved', look: { at: SEE, zoom: 0, secs: 300 } }, { on: 'event:wait', after: 0.5, unless: 'moved|lamp:cup', look: { at: SEE, zoom: 0, secs: 300 } }, // her, me, the road, and the place I am wanted at, before the words are about it
    { on: 'event:wait', after: 11, every: 20, unless: 'lamp:cup', when: (w) => w.walkers[0].state === 'wait', hint: 'Drag the moon over the open sea, far from her, and her road falls dry.', mark: AWAY, until: 'lamp:cup' }, // (not before there has been time to try; and far from her, not from a bowl: there are five of those)
    { on: by(C.at(0), 3), say: "It's the nearest I've come to giving anybody anything." },
    { on: 'lamp:cup', after: 1.2, unless: 'lamp:pond', look: { at: works, zoom: 0.8, secs: 3.5 } },
    { on: by(X.at(20), 3.5), after: 5, unless: 'lamp:pond', hint: 'Drag the moon over this bowl and it fills.', mark: X.at(14.5), until: 'moved|lamp:pond' },   // (there are three of them in sight, and she stands before this one)
    { on: 'lamp:pond', after: 0.6, say: ["Somebody built this to keep the sea in after I'd gone.", "I'd like to have met them."] },
    { on: 'lamp:pond', after: 3.6, unless: 'call:weir|sluice:weir', look: { at: 'weir', zoom: 1.5, secs: 16 } },
    { on: 'lamp:pond', after: 4, unless: 'call:weir|sluice:weir', hint: 'Tap the wheel and she will turn it.', until: 'call:weir|seconds:14' },
    // What it does: one bowl running down into the next. From before she takes hold of the wheel until the raft in the lower one has come up, and from high enough to see in over the walls: the water is there two seconds after the gate, and a picture that only set out then came too late.
    { on: by(U.at(9.6, -3.4), 8), when: (w) => w.walkers[0].goal?.target === 'weir', unless: 'sluice:weir', look: { at: U.at(12.6, -0.6), zoom: 1.15, tilt: 24, secs: 9.5 } },
    { on: 'sluice:weir', after: 7, unless: 'lamp:well', hint: 'Tap the lamp and she will go on.', until: 'called|lamp:well|seconds:14' },
    { on: 'lamp:well', after: 1, unless: 'lamp:dock', look: { at: dock, zoom: 0.8, secs: 3.5 } },
    // The whole of it, as the last picture has it: the bowl with the lamp under water, the gate and its wheel, the raft, and the lamp on the stack beyond it. As she comes; again while it runs out; and whenever the gate is what matters.
    { on: by(dock, 9.6), after: 0.6, unless: 'sluice:gate', look: { ...ALL, secs: 14 } },
    { on: by(dock, 9.6), after: 7, unless: 'call:gate|sluice:gate', hint: 'Tap the wheel to let the water out.', until: 'call:gate' },
    { on: 'sluice:gate', after: 0.1, unless: 'lamp:dock', look: { ...ALL, secs: 9 } },
    { on: 'sluice:gate', after: 10, unless: 'lamp:dock', hint: 'Tap the lamp and she will go on.', until: 'called|lamp:dock|seconds:14' },
    // the stack is kept for last: nobody can float her over to it but me, and I am the sea the gate is there to shut out
    { on: 'event:refuse', every: 30, after: 0.3, say: 'She does the far one last. It\'s a rule of hers.' },
    { on: 'lamp:dock', after: 0.6, say: ['That one sits below high water.', "I'd want the gate shut, if I were her. I'd shut it on me."] },
    { on: 'lamp:dock', every: 4, after: 0.6, unless: 'complete', look: { ...ALL, secs: 8 } },
    { on: 'event:douse', every: 20, after: 0.6, say: 'That was me. I let myself in.', look: { ...ALL, secs: 5 } },
    { on: 'event:douse', every: 20, after: 14, unless: 'complete', hint: 'Tap the wheel to open or shut the gate.', until: 'called' },
    { on: 'complete', after: 0.8, say: ['Most winters I take a stone or two off that wall.', 'She put the stones back one higher than she found them.'] },
  ],
  solution: [
    { wait: 6 }, { call: 'cup' }, { wait: 3 }, { moon: ll(-38, 20), settle: 1 }, { until: 'lit:cup', max: 40 },
    { call: 'pond' }, { wait: 9 }, { moon: works, settle: 8 }, { moon: ll(-38, 0), settle: 1 }, { until: 'lit:pond', max: 40 },
    { call: 'weir', wait: 15 }, { wait: 6 }, { call: 'well' }, { until: 'lit:well', max: 25 },
    { moon: ll(30, -5) }, { call: 'gate', wait: 30 }, { wait: 4 }, { call: 'dock' }, { until: 'lit:dock', max: 25 }, { call: 'gate', wait: 15 }, { call: 'stack' }, { wait: 3 }, { moon: dock }, { until: 'lit:stack', max: 25 },
  ],
};
