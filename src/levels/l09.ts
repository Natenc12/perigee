import { cellAt, cellDir } from '../core/grid.ts';
import { DEG, V3, angle, dot, go, lerp, ll, noise3, sat, smooth } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { by, homestead, trail } from './l01.ts';

// The Frozen Sea — teaches: the sea freezes wherever the moon has gone from, at the height it was standing when it froze.
// Four lamps, four things a moon can do for somebody:
//     the Strait    leave                                 low ice is a road
//     the Slip      come back, and leave again            the first night's far tide froze high, over a low lamp
//     the Harbour   come close, then leave                stone holds the tide up until the frost has it
//     the Rock      the same, and it all runs out again   somebody has to shut the gate behind it
// A fifth, at the school on the Rock, has been burning since the beginning: that is where she is going.
// The dock at the foot of the Rock is the Harbour once more, with a door in it. (Whoever thinks of the far side of the world can do without the door: there the whole sea stands high, and freezes high.)
// The open water is a hole in the ice that goes about with the moon. It is just narrower than the picture: with her at the edge of that, whatever we are looking at freezes.
const TIDE = 0.8;
/** Flat-map coordinates round a place, in degrees: x along a compass bearing, y to the right of it. */
const site = (c: V3, brg: number) => {
  const X = go(c, brg, 90), Y = go(c, brg + 90, 90);
  return {
    c, brg, at: (x: number, y = 0) => go(c, brg + Math.atan2(y, x) / DEG, Math.hypot(x, y)),
    xy: (p: V3): [number, number] => { const u = dot(p, X), v = dot(p, Y), k = angle(p, c) / DEG / (Math.hypot(u, v) || 1); return [u * k, v * k]; },
  };
};
const prof = (a: number, k: [number, number][]) => { for (let i = 0; i < k.length; i++) if (a < k[i][0]) return i ? lerp(k[i - 1][1], k[i][1], sat((a - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))) : k[0][1]; return k[k.length - 1][1]; };
/** n bearings from a to b. */
const ring = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const wob = (p: V3, s: number, f = 8) => noise3(p[0] * f + s, p[1] * f, p[2] * f - s);

const home = ll(22, -18), H = homestead(home), OUT = ll(8, 16) /* out on the ice, off the home shore: far enough for the last line to be said there */, START = ll(14, -87);
const strait = ll(-11, -53), rock = ll(38, 38), slipIsle = ll(-15, 73), town = ll(-37, -4);

// The Harbour: x runs seaward from the middle of the basin, away from the town. The way down to the ice (TOP) and the way up from it (TOE) end so low that any ice the sill has kept in takes her across, and back out again; and too high for the ice of the first night.
const B = site(go(town, 0, 5.6), 0), SILL = 0.23, TOE = 0.36, TOP = 0.32;
const lampB = B.at(2.9, 0.3);
// The Rock: x runs out along the broken steps. PIER: the quays, here and at the harbour. No tide comes up there; now and then a wave does, when the moon is in a hurry, and then she steps back onto the BANK along the outside.
const K = site(rock, 230), LIP = 0.5, EDGE = 9.4;
const lampD = K.at(2.2, 3.2), school = K.at(-3.2, -0.8), door = K.at(0.5, -0.5), lampS = K.at(-0.6, -4.7);
// The dock below them: r degrees from its middle, a degrees round it from the outer side, toward Ebba's island.
const Q = site(K.at(11.6), K.brg), dock = (r: number, a: number) => Q.at(r * Math.cos(a * DEG), r * Math.sin(a * DEG)), WALL = 0.25, PIER = 1.3, BANK = 1.52, GATE = -86, LAND = 0.6;
// The Slip: x runs down it, southward.
const L = site(slipIsle, 188), SLIP = -0.2;
const lampC = L.at(13, 1.4);
const lampA = go(strait, 20, 2.2);
const vantage = ll(29, 5);
/** Low in the north for the strait, the slip and the harbour, all three: the sea freezes low there. */
const AWAY = ll(66, 125);

/** For `when`: this has been so for `secs` on end. (Looked at twice a second; every world has its own clock.) */
export const lasting = (secs: number, so: (w: World) => boolean) => {
  const of = new WeakMap<World, { t: number; from: number }>();
  return (w: World) => { let o = of.get(w); if (!o) of.set(w, (o = { t: -1, from: -1 })); if (w.t - o.t >= 0.5) { o.t = w.t; if (!so(w)) o.from = -1; else if (o.from < 0) o.from = w.t; } return o.from >= 0 && w.t - o.from >= secs; };
};
// What she stands before, for the prompts: they speak only of what is so just now.
const sent = (w: World, id: string) => { const g = w.walkers[0].goal; return (g?.then?.target ?? g?.target) === id; }, waits = (w: World, p: V3, r: number) => w.walkers[0].state === 'wait' && angle(w.walkers[0].pos, p) < r * DEG;
const frozen = (w: World, p: V3) => w.water.open[cellAt(p)] === 0, level = (w: World, p: V3) => (frozen(w, p) ? w.deck[cellAt(p)] : w.water.surfaceAt(p)), away = (w: World, p: V3) => angle(w.moon.dir, p) / DEG;
const ICE = 60, dam = (w: World) => !w.sluices[0].open, topped = 0.18; // (how far away the moon has to be for the frost; and how high the pool and the dock have to lie)
const pool = (w: World) => sent(w, 'harbour') && waits(w, B.c, 11), below = (w: World) => sent(w, 'rock') && waits(w, Q.c, 12), upon = (w: World) => angle(w.walkers[0].pos, L.at(2)) < 7.2 * DEG && !w.lamps.find((l) => l.id === 'slip')!.lit;
/** The water that has only to freeze, and then she can go on. */
const nextIce = (w: World): V3 | null => { const x = w.walkers[0]; if (x.state !== 'wait' || !x.goal) return null; if (pool(w)) return level(w, B.at(-4, -0.5)) > topped ? B.at(-4, -0.5) : null; if (below(w)) return dam(w) && level(w, Q.c) > topped ? Q.c : null; if (upon(w)) return null; const c = x.path.find((q) => w.wetAt(q) > 0.11); return c === undefined ? null : cellDir(c); };
/** The moon has come over the ice she was on, or was going to walk on next, and she had to stop. */
const melted = (w: World) => { const x = w.walkers[0], c = x.state === 'wait' && x.goal ? x.path.slice(0, x.pi + 9).find((q) => w.wetAt(q) > 0.11) : undefined; return c !== undefined && w.thawed(c) < 30 && away(w, cellDir(c)) <= 25; }; // (further off than that there is another prompt for it)
/** She can neither get up from here nor back to the wheel. */
const homeward = (w: World) => w.completeT < 0.6 || w.walkers.every((x) => x.state !== 'swim' && w.canWalk(x, H.door)), stranded = (w: World) => w.completeT < 0.6 || !homeward(w), /** (it has melted, or it has frozen higher or lower than the foot of the steps) */ near = (w: World) => angle(w.moon.dir, rock) < 62 * DEG || angle(w.moon.dir, H.door) < 62 * DEG, /** Flora has come up out of the dock onto its wall, */ up = lasting(0, (w) => w.walkers.some((x) => x.id === 'flora' && angle(x.pos, rock) > 17.5 * DEG) || !homeward(w)), /** and they are down on the other side of it, with the frozen sea before them */ down = lasting(0, (w) => angle(w.walkers[0].pos, rock) > 21.5 * DEG || !homeward(w));
const lostBelow = (w: World) => w.walkers[0].state !== 'swim' && !w.canWalk(w.walkers[0], w.sluices[0].at) && !w.canWalk(w.walkers[0], lampD), noWay = (w: World) => !w.canWalk(w.walkers[0], lampD), shut = lasting(0, noWay);
const DOCK = by(dock(6.8, 10), 4), PIT = [by(K.at(6.4), 3.4), by(dock(0, 0), 3.6)].join('|');

export const L09: LevelDef = {
  id: 'frozen-sea', n: 9, title: 'The Frozen Sea', year: 'Ebba is forty', palette: 'ice', seed: 63, tide: TIDE,
  terrain(t) {
    H.terrain(t);
    t.custom(home, 15, (p, h) => h + 0.3 * (1 - smooth(6, 15, angle(p, home) / DEG)));
    t.land(strait, 10.5, 1.4, { edge: 6, top: 0.3 }).pad(lampA, 1.8, 1.32, { path: 0.7 });
    // The Slip: a stack of rock with a flat top, and a tongue of dressed stone running down off it for the boats. The top of it is out of reach of the swell that comes with the moon: whoever has been sent up out of the way stays dry.
    t.land(slipIsle, 12, 2.05, { edge: 6, top: 0.38 });
    t.road([L.at(1), L.at(5.4), L.at(11.2), L.at(16)], 4.4, [2.05, 1.25, SLIP, SLIP - 0.05], { edge: 1.4, stone: 1, paint: 0.2 }).pad(lampC, 1.2, SLIP, { edge: 1, stone: 1 });
    // The Harbour.
    t.land(town, 15.6, 1.5, { edge: 6, top: 0.36, wobble: 1.5 });
    // a round basin with quays that no tide covers, a mouth with a sill, and the light on a rock of its own in the middle: wherever she waits for it, she waits dry
    t.custom(B.c, 20, (p, h, pt) => {
      const [x, y] = B.xy(p), r = Math.hypot(x, y); let g = h;
      if (r < 9.8) { g = r < 8.6 ? PIER : BANK; pt[1] = 0.8; }
      if (r < 6.8) { g = -0.5; pt[1] = 0.5; }
      if (x > 4 && Math.abs(y) < 3 && r > 6.4) { g = x < 9.6 ? SILL : Math.min(h, -0.4); pt[1] = x < 11 ? 0.9 : 0.3; }
      if (x < -5.3 && x > -10.8 && Math.abs(y + 0.5) < 2) { g = prof(-x, [[6, TOP], [10.6, PIER]]); pt[1] = 1; }
      if (Math.hypot(x - 2.8, y) < 2 + wob(p, 4) * 0.3) { g = 1.25; pt[1] = 0.8; }
      if (x > -3.3 && x < 1.3 && Math.abs(y) < 1.7) { g = prof(x, [[-2.7, TOE], [1.3, 1.25]]); pt[1] = 1; }
      return g;
    });
    // The Rock: sheer all round, and the steps down stop at high water. Below them a dock that every high tide fills, over the wall. It would keep it, but for the gate.
    // On the outer side a pier, always dry, with stairs up out of the sea and a quay from it round to the foot of the cliff, under the lamp. A way down to the water on the far side of the pier, off the straight line to the steps: so she waits for the tide up on the quay, and not down there in it. It ends (LAND) a hand higher than the steps begin (LIP): what she can get down onto takes her across.
    t.custom(rock, 28, (p, h, pt) => {
      const [x, y] = K.xy(p), r = Math.hypot(x, y) + wob(p, 9) * 0.9, [u, v] = Q.xy(p), q = Math.hypot(u, v), a = Math.atan2(v, u) / DEG, side = q * Math.sin((a - GATE) * DEG); let g = h;
      if (q < 7.6) { g = q > 5.2 ? WALL : -0.6; pt[1] = q > 5.2 ? 0.85 : 0.4; }
      if (a > -56 && q > 5 && q < 8.2 || y > 3.4 && x > -4 && Math.hypot(x, y) < 10.4 && q > 5) { g = (q < 8.2 ? q > 6.9 : Math.hypot(x, y) > 9.3) ? BANK : PIER; pt[1] = 1; }
      if (a > -20 && a < 10 && q > 3.2 && q < 6.9) { g = prof(q, [[4.1, LAND], [6.9, PIER]]); pt[1] = 1; }
      if (Math.abs(a - GATE) < 60 && Math.abs(side) < 1.5 && q > 3.4 && q < 12) { g = Math.min(g, -0.5); pt[1] = 0.6; }
      if (r < 8) g = 1.85 + 0.25 * smooth(0.6, 4.2, -x - 0.25 * y);
      if (x > 0.9 && x < EDGE && Math.abs(y) < 2.1) { g = prof(x, [[0.9, 1.85], [7.8, LIP]]); pt[1] = 1; }
      return g;
    }).pad(school, 2.6, 2.1, { edge: 1.4 }).road([dock(7.8, 24), dock(11, 27), dock(17, 33)], 3, [BANK, 0.7, -0.5], { edge: 0.7, stone: 1, paint: 0.2, curve: false });
    // ways trodden in the snow: hers go down to the ice, the children's go everywhere
    trail(t, [go(H.house, 158, 3), H.at(70, 5), H.at(62, 12), H.at(60, 20)], 0.7, 0.5); trail(t, [go(strait, 40, 9), go(lampA, 60, 1.2)], 0.6, 0.5);
    trail(t, [B.at(-10, -0.5), B.at(-13.4, 0.2), B.at(-15.6, 2.4)], 0.8, 0.55); trail(t, [B.at(-13, 0), B.at(-15.4, -2.6)], 0.7, 0.5);
    trail(t, [K.at(2.4), K.at(1.2, 2.2), K.at(-0.6, 0.4)], 0.8, 0.6); trail(t, [K.at(1.2, 2.2), K.at(-0.6, 4.8)], 0.5, 0.5); trail(t, [K.at(1.6, -0.6), K.at(0.6, -4.4)], 0.5, 0.45);
    t.land(ll(46, 142), 14, 1.3, { edge: 8 }).land(ll(-52, 118), 9, 1.0, { edge: 7 });
  },
  pools: [{ at: B.c, r: 7, level: -0.25 }],
  ice: { angle: 60, thaw: 55, time: 4.5 },
  moon: { at: START, speed: 1.3 }, hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'woman' }],
  // h: none of them goes out tonight. The Slip's stands low, and every way from it to the harbour goes over it: a blink of surge must not send her back
  // The school's own has been burning all evening. (So whoever is thrown up on the steps in the dark finds a light there.)
  lamps: [
    { id: 'school', name: 'School lamp', at: lampS, kind: 'stone', lit: true }, { id: 'strait', name: 'Strait lamp', at: lampA, h: 0.9 }, { id: 'harbour', name: 'Harbour lamp', at: lampB, h: 0.9 },
    { id: 'slip', name: 'Slip lamp', at: lampC, h: 2 }, { id: 'rock', name: 'Rock lamp', at: lampD, h: 1.2, last: true },
  ],
  sluices: [{ id: 'gate', name: 'Gate wheel', at: dock(7.6, -40), from: dock(6.5, GATE - 14), to: dock(6.5, GATE + 14), closed: 1.02, openH: -0.5, w: 2.4, open: true, first: (w) => below(w) && !dam(w) && w.walkers[0].alt > LAND - 0.1 && noWay(w) }],
  camera: { at: vantage, zoom: 0 },
  // Flora, who is ten, comes out with her coat on, and they walk home: down the steps, over the ice of the tide that let Ebba up, across to the island. (If it has gone from under them in the meantime they stay on the steps, with the school behind them.)
  closing: { first: { tilt: 72, zoom: 1.5, secs: 8.4 } }, // near and low, and along with them: out of the school, over the wall, and all the way across the ice; the house only when that has been said
  after: [
    // (At home they turn round and look back along their own tracks, which come up from the south: and so into the picture.)
    { to: H.door, via: OUT, face: go(H.door, 155, 30), pace: 0.76 }, { join: { id: 'flora', at: door, age: 'child', speed: 0.76 }, to: go(H.door, 80, 2.6), via: OUT, face: go(H.door, 185, 30) },
    { to: K.at(2.6, 0.6), face: K.at(14, 2) }, { who: 'flora', to: K.at(1.6, -1.4), face: K.at(14, -3) },
  ],
  props: [
    ...H.props,
    { kind: 'snow_pine', at: H.at(84, 11), s: 1.1, solid: 0.8 }, { kind: 'snow_pine', at: H.at(94, 12.4), s: 0.85, solid: 0.7, v: 1 }, { kind: 'snow_pine', at: H.at(90, 9), s: 0.7, solid: 0.7, v: 1 }, { kind: 'fence', at: H.at(18, 6.4), rot: 20 }, { kind: 'fence', at: H.at(74, 6.6), rot: 70 },
    // the strait light: a hut for whoever watches the ice
    { kind: 'hut', at: go(strait, 235, 4.6), rot: 60, solid: 1.8 }, { kind: 'pine_bent', at: go(strait, 335, 5.4), rot: 60, solid: 0.8 }, { kind: 'cairn', at: go(strait, 95, 5.2), solid: 0.6 },
    // the slip: posts to tie up to, all of them short that winter
    { kind: 'boatshed', at: L.at(2.2, -3.4), rot: L.at(20, -3.4), solid: 2.2 }, { kind: 'rowboat_old', at: L.at(2.6, 4.2), rot: L.brg + 80, solid: 1.3 }, { kind: 'rowboat_old', at: L.at(-0.6, 4.5), rot: L.brg + 95, solid: 1.3, v: 1 },
    ...[8.6, 11.8, 15].flatMap((x, i): PropDef[] => [-1, 1].map((k) => ({ kind: 'mooring_post', at: L.at(x, k * 2.7), s: 2.1 - 0.12 * i, rot: i * 90 + k * 30 }))),
    // the harbour
    { kind: 'boatshed', at: B.at(-13, -6.4), rot: B.at(0, -4), solid: 2.2 }, { kind: 'storehouse', at: B.at(-13, 5.6), rot: B.c, solid: 2.2 }, { kind: 'house', at: B.at(-17.8, -3.8), rot: B.c, solid: 2.7, v: 1 }, { kind: 'house', at: B.at(-17.4, 3.4), rot: B.c, solid: 2.7, v: 2 },
    { kind: 'lantern_string', at: B.at(-11.4, -0.5), rot: 0, s: 1.1 }, { kind: 'barrel', at: B.at(-10.2, 4.2), solid: 0.5 }, { kind: 'crate', at: B.at(-9.6, 3.2), rot: 25, solid: 0.5 }, { kind: 'net_rack', at: B.at(-4, 9.2), rot: 60, solid: 1 },
    { kind: 'stairs', at: B.at(-0.7), rot: B.at(20) }, ...[-1, 1].flatMap((k): PropDef[] => [{ kind: 'pillar', at: B.at(8.4, k * 3.8), s: 0.8, v: k + 1 }, ...[30, 65, 100].map((b): PropDef => ({ kind: 'mooring_post', at: B.at(7.3 * Math.cos((b + 6) * DEG), k * 7.3 * Math.sin((b + 6) * DEG)), s: 1.2, rot: b }))]),
    ...ring(6, -2.9, 2.9).map((y, i): PropDef => ({ kind: 'mooring_post', at: B.at(8.4, y), s: 1.7, solid: 0.9, rot: i * 70 })), // stakes in the mouth: the sea goes through, and she does not
    // the Rock, and the school on it: a bell, a fence at the edge, steps that stop
    { kind: 'longhouse', at: school, rot: K.at(20, 2), solid: 3.2, s: 0.86 }, { kind: 'bell', at: K.at(-1, 6), rot: K.brg - 20, solid: 0.9 },
    ...ring(10, 35, 325).map((b): PropDef => ({ kind: 'fence', at: K.at(7.4 * Math.cos(b * DEG), 7.4 * Math.sin(b * DEG)), rot: K.brg + b, s: 0.72, solid: 2.05 })),
    { kind: 'stairs', at: K.at(8.3), rot: rock, s: 1.42, up: 0.06 }, { kind: 'mooring_post', at: K.at(EDGE - 0.6, 2.5) }, { kind: 'mooring_post', at: K.at(EDGE - 0.6, -2.5) },
    { kind: 'lantern_string', at: dock(7.6, -15), rot: Q.brg - 15, s: 0.62 }, // along the quay, as far as the wheel (a hint says so)
    // and all along the low wall
    ...ring(9, -130, -61).map((a, i): PropDef => ({ kind: 'mooring_post', at: dock(7.2, a), s: 1.7, solid: 0.95, rot: i * 70 })),
    { kind: 'snow_pine', at: K.at(-5.6, 3.6), s: 1.15, solid: 0.8 }, { kind: 'snow_pine', at: K.at(-4, 5.4), s: 0.85, solid: 0.7, v: 1 },
  ] as PropDef[],
  beats: [
    { on: 'start', after: 0.6, say: ["That winter, wherever I wasn't, the sea stopped.", "It froze where it stood, and it stood where I'd left it."] },
    { on: 'event:wait', after: 9 /* (my first words have said as much) */, unless: 'lamp:strait|call:slip|call:harbour|call:gate', hint: 'Drag the moon away from her, and the sea freezes behind it.', until: 'moved|lamp' },
    // Away, but not far enough; and once, after the first bath, what the way there does.
    { on: 'time:5', every: 14, when: lasting(2, (w) => { const p = nextIce(w); return !!p && !frozen(w, p) && away(w, p) > 25 && away(w, p) < ICE && w.still > 1 && w.still < 25; }), hint: 'Further. The sea does not freeze as near to the moon as that.', until: 'moved|seconds:9' },
    { on: 'time:5', every: 60, unless: 'sluice:gate', when: lasting(2, melted), hint: 'The ice melts wherever the moon passes. Take it round her, not over her.', until: 'moved|called|seconds:9' }, // (only while she stands before water that was her road a moment ago)
    { on: [by(ll(-4, -40), 11), by(ll(-9, -12), 7), by(ll(0, 18), 16), by(ll(-25, 32), 14)].join('|') /* out on the sea, whichever way she went */, say: "I've never made anything that lasted till morning." },
    // The slip, a step at a time: up onto the island first; and for whoever stands there and has not found the rest of it, one half, and then the other. (Not to the far side of the world: the sea stands high there too, and would freeze over the lamp once more.)
    { on: 'event:iced', after: 0.6, every: 30, unless: 'lamp:slip', hint: 'The lamp is under the ice. Tap the island to send her up.', until: 'called|moved|lamp:slip' },
    { on: 'time:5', every: 30, unless: 'lamp:slip', when: lasting(16, (w) => upon(w) && frozen(w, lampC) && level(w, lampC) > SLIP + 0.3), hint: 'The ice lies too high here. Bring the moon over the lamp, and it melts.', until: 'moved|lamp:slip|seconds:14' },
    { on: 'time:5', every: 30, unless: 'lamp:slip', when: lasting(10, (w) => upon(w) && !frozen(w, lampC) && away(w, lampC) < ICE), hint: 'Now the lamp is under water. Take the moon out to the edge of the world, and the sea freezes lower.', until: 'lamp:slip|seconds:14' },
    // The harbour: it is the pool that counts, and not the sea outside.
    { on: 'time:5', unless: 'lamp:harbour', when: lasting(17, (w) => pool(w) && level(w, B.at(-4, -0.5)) < topped), look: { at: B.c, zoom: 0.8, tilt: 24, secs: 5 }, mark: B.at(-4, -0.5), hint: 'The pool in the harbour has to freeze, and it lies too low for her.', until: 'moved|lamp:harbour|seconds:12' },
    { on: 'time:5', every: 40, unless: 'lamp:harbour', when: lasting(36, (w) => pool(w) && level(w, B.at(-4, -0.5)) < topped), hint: 'Bring the moon over the harbour. The sea comes in at the mouth, and the pool keeps it.', until: 'moved|lamp:harbour|seconds:14' },
    { on: 'time:5', every: 30, unless: 'lamp:harbour', when: lasting(12, (w) => pool(w) && level(w, B.at(-4, -0.5)) >= topped && !frozen(w, B.at(-4, -0.5)) && away(w, B.c) <= 25), hint: 'The pool is full. Take the moon away, and it freezes as it stands.', until: 'moved|lamp:harbour|seconds:14' },
    { on: 'event:swim|event:flee|lamp:slip', after: 0.8, unless: 'sluice:gate', say: 'I came back to see how she was, and it melted.' },
    { on: 'time:1', every: 1, once: 'dark', unless: 'complete', when: lasting(1, (w) => w.has('event:lantern-out') && !w.walkers[0].flame && w.walkers[0].state === 'walk' && !!w.walkers[0].goal?.then /* (on her way to it, and not only wishing to be) */), say: 'It put her light out. She went to the nearest fire for more.' },
    { on: 'event:saving', after: 0.3, every: 40, say: "Not that one yet. She's fetching Flora on the way home." },
    { on: 'lamps:4', after: 5, say: 'Flora was at the school on the Rock.', look: { at: K.at(3), zoom: 0.6, secs: 5 } },
    // The Rock. First what is wrong, then why, and only then, for whoever still stands there, what to do about it.
    { on: DOCK, after: 0.6, unless: 'lamp:rock', when: shut, say: 'The steps only come down as far as high water.', look: { at: dock(0, 0), zoom: 0.8, tilt: 24, secs: 6 } },
    { on: DOCK, after: 7, unless: 'sluice:gate|lamp:rock', when: shut, say: 'Somebody had left the gate open. I expect it was me.', look: { at: 'gate', zoom: 0.95, tilt: 24, secs: 7 } /* (from so high that one sees into the dock, and that it is open) */ },
    { on: 'time:5', every: 45, unless: 'sluice:gate|lamp:rock', when: lasting(15, (w) => w.litCount > 3 && w.walkers[0].state !== 'walk' && angle(w.walkers[0].pos, Q.c) < 12 * DEG /* (she waits further out than DOCK reaches) */ && noWay(w) && w.canWalk(w.walkers[0], w.sluices[0].at)), mark: dock(7.6, -40), hint: 'Tap the wheel where the lanterns end and she will shut the gate.', until: 'call:gate|sluice:gate', look: { at: 'gate', zoom: 0.95, tilt: 24, secs: 8 } },
    { on: 'sluice:gate', after: 1, unless: 'lamp:rock', say: 'Now it would keep whatever I brought it.' },
    { on: 'time:5', every: 30, unless: 'lamp:rock', when: lasting(17, (w) => below(w) && dam(w) && level(w, Q.c) < topped), mark: Q.c, hint: 'The dock lies too low for the steps. Bring the moon over the Rock, and it fills.', until: 'moved|lamp:rock|seconds:14' },
    { on: 'time:5', every: 30, unless: 'lamp:rock', when: lasting(12, (w) => below(w) && dam(w) && level(w, Q.c) >= topped && !frozen(w, Q.c) && away(w, Q.c) <= 25), hint: 'The dock is full. Take the moon to the other side of the world, and it freezes as it stands.', until: 'moved|lamp:rock|seconds:14' },
    // Now and then a wave carries her in over the quay, and leaves her on the steps with the gate still open and the wheel on the other side. The far side of the world gets her out: the sea stands high there too, and freezes so.
    { on: PIT, every: 40, unless: 'sluice:gate|lamp:rock', when: lasting(9, lostBelow), hint: 'She is cut off down there. Bring the moon over her, then take it to the other side of the world.', until: 'sluice:gate|lamp:rock|seconds:20' },
    { on: 'complete', after: 0.8, till: up, say: 'Flora already had her coat on.' }, // (when it can be seen; the next one when they are down on the ice, or the moon has come back and there is none)
    { on: 'complete', after: 3.2, when: homeward, till: down, say: 'They walked home over a tide that was hours old.' }, { on: 'complete', after: 3.2, when: (w) => stranded(w) && near(w), say: "I'd come back too soon. They had to wait for the ice." }, { on: 'complete', after: 3.2, when: (w) => stranded(w) && !near(w), say: 'The ice had set at the wrong height for the steps. They stayed for supper.' },
  ],
  solution: [
    { wait: 6 }, { call: 'strait' }, { wait: 5 }, { moon: ll(0, -130) }, { until: 'lit:strait', max: 30 },
    { call: 'harbour' }, { wait: 9 }, { moon: B.c, settle: 3 }, { moon: AWAY }, { until: 'lit:harbour', max: 30 },
    { wait: 1 }, { moon: go(L.at(13), 330, 14), settle: 2.5 }, { moon: AWAY }, { call: 'slip' }, { until: 'lit:slip', max: 45 },
    { call: 'gate', wait: 45 }, { moon: rock, settle: 3 }, { moon: AWAY }, { call: 'rock' }, { until: 'lit:rock', max: 45 },
  ],
};
