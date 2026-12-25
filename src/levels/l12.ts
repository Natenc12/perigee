import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, sat, slerp, smooth, sub, tangent } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { by, trail } from './l01.ts';
import { lasting } from './l09.ts';

// High Water — teaches nothing new. The moon has drifted close and cannot be sent far; the old island is one hill, with a village drowned at its foot.
// Everybody has to get up it. The steps are too high for anyone, so the sea has to do the lifting; and each tide that lifts somebody drowns something else.
//     the Yard     Ebba's own, below high water, behind a wall. Its gate is worked from the top of the wall, by whoever is up there already.
//     the Slip     Flora's way round: the old low road, then the boat, and a high tide to put her on the hill.              (away; then over the hill)
//     the Village  bare only while the moon is gone. Out at the gate, along the street to the bell and onto the lower raft.   (away)
//     the Lift     a raft in a cleft. If somebody has shut the gate behind her, the lamp by her door burns on, below the level of the sea.  (over the hill)
//     the Well     a tide well: a raft in a walled pool that lies as high as the sea does, whatever the waves are doing.
//                  No ordinary tide brings it to the last step. The highest there has ever been does.                       (as near as I can come)
// Low water here is anything past about 65°. The moon is heavy in this chapter: any faster, and a good swing alone would throw the raft up to the last step, and the sea over the wall.
/** Flat-map coordinates round a place, in degrees: x along a compass bearing, y to the right of it. */
const site = (c: V3, brg: number) => {
  const X = go(c, brg, 90), Y = go(c, brg + 90, 90);
  return {
    c, brg, at: (x: number, y = 0) => go(c, brg + Math.atan2(y, x) / DEG, Math.hypot(x, y)),
    xy: (p: V3): [number, number] => { const u = dot(p, X), v = dot(p, Y), k = angle(p, c) / DEG / (Math.hypot(u, v) || 1); return [u * k, v * k]; },
  };
};
const toward = (a: V3, b: V3) => { const n = tangent([0, 1, 0], a), t = tangent(sub(b, a), a); return Math.atan2(dot(t, cross(n, a)), dot(t, n)) / DEG; };
/** `d` degrees from a toward b. */
const to = (a: V3, b: V3, d: number) => slerp(a, b, (d * DEG) / angle(a, b));
/** Cliff edges, d = degrees inside: sheer, so that no cell is ever half way up and there is no ledge to be left on. */
const inside = (d: number) => (d > 0 ? 1 : 0);
const wob = (p: V3, s: number, f = 8) => noise3(p[0] * f + s, p[1] * f, p[2] * f - s);
/** The stone at either end of a raft's way is cut to its shape, so there is never a wet gap to step across. */
const berth = (across: number, along: number, a0: number, a1: number) => { const e = along < a0 ? a0 - along : along - a1; return Math.abs(across) < 2.05 && e > 0 && e < 3 && Math.hypot(across, e) > 1.72; };

const HILL = ll(28, -8), H = site(HILL, 90);                                            // x east, y south
const STREET = -0.27, YARD = 0.46, GREEN = 1.34, BROW = 1.38, SILL = 1.45, PARAPET = 1.62, STEP = 1.71, WALL = 1.94, RIM = 2.42, TOP = 2.85, PIER = 5.8;
const LIFT = [9.5, 11.6, 13.2], WELL = [-1, 5.2, 6.8], POOL = 0.6, GUTTER = 0.94;      // the two rafts: x, y from, y to
const YX = -15.5, YY = 15, RIN = 5.7, ROUT = 9.2, GATE = 22;                              // Ebba's yard, its wall, and where the gate is
const Yd = (a: number, d: number) => H.at(YX + d * Math.cos(a * DEG), YY + d * Math.sin(a * DEG));   // round the yard, from east clockwise
const bell = H.at(23, 21.6), gutter = (x: number) => 3.3 - 0.13 * (x - 3);
// Flora's side of the world. The slip lies almost on the line from her to the hill: so whichever way the picture is turned when she is sent for, her boat is in the middle of it.
const flora = go(HILL, 66, 98), slip = go(HILL, 96, 74), S = site(slip, toward(slip, HILL));   // x runs out along the slip toward the hill
const lowRoad = [to(flora, slip, 14), go(slerp(flora, slip, 0.36), 95, 2.4), go(slerp(flora, slip, 0.6), 275, 2.4), to(slip, flora, 15.6)];
const OVER = H.at(2, 6), AWAY = go(HILL, 100, 88), SEAT = H.at(4.2, -5.6);
/** Somebody stands before the last step, or on the upper raft; and somebody is past it. */
const LEDGE = [by(H.at(WELL[0], 8.7), 1.8), by(H.at(WELL[0], 5.8), 1.9)].join('|'), UP = 'lamp:step|lamp:bend|lamp:top';

/** The sea in the street, before the gate: as long as it stands higher than the yard nobody opens. (She may well be up there by the very tide that would come in.) */
const FRONT = Yd(GATE, 12), against = (w: World) => w.water.surfaceAt(FRONT) > YARD - 0.1;
// Who is where, for the prompts: waiting to be lifted; in the yard; and whether somebody can still get to the wheel.
const open = (w: World) => w.sluices[0].open, yard = (at: V3, r = RIN + 0.8) => angle(at, H.at(YX, YY)) < r * DEG, inYard = (w: World, id: string) => w.walkers.some((x) => x.id === id && within(x)), onDeck = (w: World, /** or before it, up on the quay; or by the other one */ top = 9) => w.walkers.some((x) => x.state !== 'walk' && !x.vessel && (w.rafts[0].cells.includes(x.on) || angle(x.pos, H.at(LIFT[0], 14)) < (x.state === 'wait' ? 4.6 : 1.6) * DEG || (top > 1 && [8.7, 5.8].some((y) => angle(x.pos, H.at(WELL[0], y)) < 1.9 * DEG))) && x.alt < top);
/** On the lower raft, and sent to the wheel: from down there it is only to be had by way of the green. */
const forWheel = (w: World) => w.walkers.some((x) => x.state === 'wait' && w.rafts[0].cells.includes(x.on) && (x.goal?.then?.target ?? x.goal?.target) === 'gate');
/** Down in the yard, as far as the very foot of its wall. */
const within = (x: World['walkers'][number]) => yard(x.pos, x.alt < 1.4 ? 7.4 : undefined);
/** Somebody waits in the yard who wants to be out of it, or the other way about, and the gate is shut. */
const shutIn = (w: World, not = '') => !open(w) && w.walkers.some((x) => x.id !== not && x.state === 'wait' && !!x.goal && yard(x.pos, ROUT) && within(x) !== yard(x.goal.at));
const atWheel = (w: World, id: string) => w.walkers.some((x) => x.id === id && w.canWalk(x, w.sluices[0].at));

const P = (kind: string, at: V3, rot: number | V3 = 0, o: Partial<PropDef> = {}): PropDef => ({ kind, at, rot, ...o });

export const L12: LevelDef = {
  id: 'high-water', n: 12, title: 'High Water', year: 'Ebba is seventy', palette: 'storm', seed: 84, tide: 0.8,
  terrain(t) {
    t.custom(HILL, 34, (p, h, pt) => {
      const [x, y] = H.xy(p); if (Math.hypot(x, y) > 33.5) return h;
      const w = wob(p, 3), v = wob(p, 11, 5); let g = h, s = 0; const put = (k: number, stone = 1) => { g = k; s = stone; };
      const rock = (d: number, k: number, stone = 0) => { const m = inside(d); if (m > 0) { g = lerp(g, Math.max(g, k), m); s = d < 0.5 ? Math.max(stone, 0.5) : stone; } };
      // the floor of the village
      g = lerp(g, -0.52 + 0.05 * v, 1 - smooth(0.74, 1.04, Math.hypot((x + 2.5) / 24, (y - 19) / 11) + w * 0.05));
      // the green, with a parapet round it, and the hill standing up behind
      const d1 = (1 - Math.hypot((x - 0.5) / 19, (y - 4) / 11.3)) * 11.3 + w * 0.6, d2 = (1 - Math.hypot((x + 0.5) / 12.5, (y + 6.5) / 8.7)) * 8.7 + v * 0.7;
      rock(d1, GREEN - 0.02 + 0.03 * smooth(0, 4, d1)); rock(d2, 2.25 + 0.5 * smooth(0, 6, d2));
      const [lx, l0, l1] = LIFT, u = Math.abs(x - lx); rock(Math.min(4.6 - u + w * 0.3, 15.7 - y, y - 9), GREEN, 0.8);
      if (d1 > -0.1 && d1 < 1.1 && d2 < 0 && u > 1.8 && g > 1) put(PARAPET);
      // the lift: a cleft in the front of it, with a low brow to keep the spray off the green
      if (u > 1.8 && u < 2.9 && y > l0 - 1.8 && y < 15.5) put(PARAPET);
      if (u < 2.9 && y <= l0 - 1.8 && y > l0 - 5) put(Math.max(g, lerp(GREEN, BROW, sat((y - l0 + 5) / 2.2))), 0.8);
      if (u < 1.8 && y > l0 - 1.8 && y < 15.8) put(!berth(x - lx, y, l0, l1) ? -0.5 : y > l1 ? STREET : BROW);
      // the tide well: walled all round, one way in for feet, over a sill; one for the sea, by a gutter too narrow for a wave
      const [kx, k0, k1] = WELL, a = Math.abs(x - kx), e = Math.max(a - 5.2, y - 9.2, 2.4 - y);
      if (e < 1.2 && y > 1) put(Math.max(g, RIM)); if (e < 0) put(POOL);
      if (a < 2.05 && y > k1 && y < 12.6) put(berth(x - kx, y, k0, k1) || y > k1 + 2.9 ? lerp(SILL, GREEN, sat((y - 10) / 2.4)) : POOL);
      if (a < 2.05 && y < k0 && y > 0.6) put(berth(x - kx, y, k0, k1) || y < k0 - 2.9 ? STEP : POOL);
      const q = y - gutter(x), cove = x > 7.8 ? 1.8 : 0.62;
      if (x > kx + 5 && d1 > 0 && q < 0 && g < 2.25) put(2.32 + 0.1 * v, d1 < 0.7 || q > -0.8 ? 0.6 : 0.1);                                    // nothing north of the gutter to be left on
      if (x > kx + 4.6 && x < 21.5 && g > GUTTER) { if (Math.abs(q) < cove) put(cove > 1 ? -1.1 : GUTTER); else if (q > 0 && q < cove + 1 && g < WALL && x > kx + 5) put(x > 8.2 && x < 10.6 ? 1.32 : Math.max(g, 1.5)); }   // (and a gap in its wall, for anyone washed in there)
      // the quay: a tongue of stone out into the open sea. Under a cliff a boat that waits for the tide is lost to sight from half the sky; off the end of this it is seen from nearly everywhere
      if (x > 17 && x < 22.4 && Math.abs(y - PIER) < 1.4) put(GREEN, 0.9);
      // the wall, and what it keeps the sea out of
      const r = Math.hypot(x - YX, y - YY) + w * 0.25, m = inside(ROUT - r); if (m > 0) { g = lerp(g, WALL, m); s = r > ROUT - 0.6 || r < RIN + 0.6 ? 0.9 : 0; if (r < RIN) put(YARD, 0); }
      const c = Math.cos(GATE * DEG), n = Math.sin(GATE * DEG), i = (x - YX) * c + (y - YY) * n, j = (y - YY) * c - (x - YX) * n; if (i > RIN - 1 && i < ROUT + 0.9 && Math.abs(j) < 1.5) put(YARD, 0.9);
      pt[1] = Math.max(pt[1], s); return g;
    });
    // from the last step up to the light
    t.pad(H.at(1.5, -8), 4.6, TOP, { edge: 2.4 });
    t.road([H.at(-1, 2), H.at(-3.4, 0.2), H.at(-7.8, -1.4), H.at(-9.4, -5), H.at(-7.4, -8.4), H.at(-3.6, -9), H.at(-0.8, -8)], 3, [STEP, 1.8, 2.1, 2.36, 2.6, 2.78, TOP], { edge: 0.7, stone: 0.5, paint: 0.6 });
    // up onto the wall
    t.road([H.at(-4.4, 12.9), H.at(-8.8, 12.3)], 2.8, [GREEN, WALL], { edge: 0.5, stone: 0.9, paint: 0.3, curve: false });
    // the street, and what stood along it
    t.pad(H.at(4, 24), 3, -0.14, { edge: 2.2 }).pad(H.at(-4.2, 25), 2.4, -0.2, { edge: 2 }).pad(H.at(11.4, 23), 2.4, -0.2, { edge: 2 });
    for (const [x0, x1] of [[-0.2, -0.6], [7.9, 8.6]]) t.trench([H.at(x0, 17.5), H.at(x1, 31)], 2, [-0.46, -0.6], { edge: 1.4 });   // lanes down to the old shore, or the street would keep the tide
    t.road([Yd(GATE, 9.4), H.at(-0.8, 19.6), H.at(5, 19), H.at(9.5, 16.6)], 3.8, [YARD, STREET, STREET, STREET], { edge: 1.1, stone: 0.8, paint: 0.3 });
    t.pad(bell, 4.4, 1.6, { edge: 0.05 }).road([H.at(8, 18), H.at(11, 18.4), H.at(15.6, 19.8), H.at(20.6, 21.2), H.at(22, 21.5)], 4.4, [STREET, STREET, 0.65, 1.6, 1.6], { edge: 0.05, stone: 0.7, paint: 0.4 });
    // Flora's: her house, the low road, and the yard where the boat is kept, which is mostly under water now itself
    t.land(flora, 11, 1.5, { edge: 6, wobble: 1, top: 0.4 });
    t.custom(slip, 16, (p, h, pt) => {
      const [x, y] = S.xy(p), r = Math.hypot(x, y), w = wob(p, 5), m = inside(8.8 - r + w * 0.7); let g = h;
      if (m > 0) { g = lerp(h, Math.max(h, lerp(1, 1.55, 1 - smooth(1.6, 4, Math.hypot(x + 4.5, y - 1) + w * 0.4))), m); if (r > 7.6) pt[1] = 0.6; if (x > -1.5) pt[0] = Math.max(pt[0], 0.45 * (1 - smooth(3, 4.4, Math.abs(y) + w * 0.6))); }   // (swept, or a pine would lean over the boat)
      if (x > 0.6 && Math.abs(y) < 1.75) { g = Math.min(g, lerp(0.4, -0.9, sat((x - 6) / 8))); pt[1] = x < 10 ? 0.8 : 0; }
      return g;
    });
    t.road([to(flora, slip, 9), ...lowRoad, to(slip, flora, 9.3), to(slip, flora, 7)], 4.4, [0.5, STREET, STREET, STREET, STREET, 1, 1], { edge: 2.4, only: 'raise', paint: 0.3 });
    trail(t, [go(flora, 200, 3), to(flora, slip, 9), ...lowRoad, to(slip, flora, 6)]);
  },
  moon: { at: H.at(-16, -12), range: [0.72, 1], near: 0.76, speed: 0.42 },
  hearth: H.at(-16, 14),
  walkers: [{ id: 'ebba', at: H.at(-12.8, 11.5), age: 'elder', speed: 1.35 }, { id: 'flora', at: go(flora, 200, 3), age: 'woman', flame: true, speed: 2.25 }],
  boats: [{ id: 'boat', name: "Flora's boat", at: S.at(4), heading: S.at(20) }],
  rafts: [{ id: 'lift', name: 'Lower raft', at: H.at(LIFT[0], LIFT[1]), to: H.at(LIFT[0], LIFT[2]), r: 1.7 }, { id: 'well', name: 'Upper raft', at: H.at(WELL[0], WELL[1]), to: H.at(WELL[0], WELL[2]), r: 1.7 }],
  sluices: [{ id: 'gate', name: 'Wheel for the gate', at: Yd(GATE - 34, 7.1), from: go(Yd(GATE, 7.45), GATE, 1.2), to: go(Yd(GATE, 7.45), GATE + 180, 1.2), closed: WALL, openH: YARD, w: 2.2, first: (w, x) => !open(w) && yard(x.pos, ROUT) && within(x) !== yard(x.goal!.at) /* (from the yard, or from the top of its wall down into it) */, hold: against, stay: true /* (whoever opened it has to shut it again: she is not to wander off onto a raft) */ }],
  lamps: [
    { id: 'home', name: 'Flora\'s lamp', at: go(flora, 160, 4.4), lit: true }, { id: 'door', name: 'Yard lamp', at: H.at(-13.2, 14), kind: 'shrine', h: 0.4 }, { id: 'bell', name: 'Bell lamp', at: go(bell, 240, 1.8), h: 0.6 },
    { id: 'quay', name: 'Quay lamp', at: H.at(21.6, PIER), h: 0.75 }, { id: 'step', name: 'Step lamp', at: H.at(-4.4, -1.3), h: 0.6 }, { id: 'bend', name: 'Path lamp', at: H.at(-7.7, -4.6), h: 0.6 }, { id: 'top', name: 'Hilltop lamp', at: H.at(0.4, -6.2), h: 0.6 },
  ],
  // Everybody up the hill: anywhere above the last step will do.
  finish: { at: H.at(-1.6, -5), r: 1.2 },
  camera: { at: go(HILL, 180, 3), zoom: 0.3, yaw: -15, lead: 0.5 },   // the town upright and in the middle, the moon over its shoulder, and Flora's rock at the edge; and when she is first called on, her boat, which half the usual pull toward the lamps leaves in the picture
  props: [
    // the top of the hill, and everybody who got there first
    P('lighthouse', H.at(3.4, -9.8), 200, { solid: 1.8 }), P('bench', SEAT, 210, { solid: 0.6 }), P('cat', H.at(2.7, -4.4), 230, { s: 1.4 }),
    ...[[6.8, -7.4], [8, -5.6], [6.2, -4.2]].map(([x, y], i) => P('sheep', H.at(x, y), 40 + i * 110, { v: i % 2 })), P('crate', H.at(-2.6, -10.8), 20, { solid: 0.5 }), P('barrel', H.at(-1.6, -11.4), 0, { solid: 0.4 }), P('table', H.at(-0.2, -11.2), 60, { solid: 0.6 }),
    P('pine_bent', H.at(-7.4, -11), 70, { solid: 0.7 }), P('pine_bent', H.at(8.8, -9.6), 60, { s: 1.15, solid: 0.7 }),
    // the green
    P('house', H.at(13.8, 10.3), 200, { v: 1, solid: 2.4 }), P('longhouse', H.at(-14, 1.6), 170, { solid: 3 }), P('rowboat_old', H.at(6, 8.4), 60, { solid: 1.3 }), P('net_rack', H.at(12, 5.6), 90, { solid: 0.8 }), P('mooring_post', H.at(19, PIER - 0.9), 0, { solid: 0.3 }), P('mooring_post', H.at(19, PIER + 0.9), 0, { solid: 0.3 }), P('lantern_string', H.at(4.6, 13.2), 172),
    // the yard
    P('house', H.at(-17.4, 12.2), 140, { solid: 2.6 }), P('garden_bed', H.at(-18.6, 16.8), 60, { solid: 1.1 }), P('laundry', H.at(-15, 19.4), 100),
    P('gatepost', Yd(GATE - 14, 9.6), 0), P('gatepost', Yd(GATE + 14, 9.6), 0),
    // the village
    P('chapel', H.at(4, 24), 350, { solid: 2 }), P('house', H.at(-4.2, 25), 10, { v: 2, solid: 2.2 }), P('hut', H.at(11.4, 23), 340, { solid: 1.7 }), P('well', H.at(0.2, 23), 0, { solid: 0.8 }),
    P('gravestone', H.at(6.6, 25.8), 350), P('gravestone', H.at(1.2, 25.6), 8), P('kelp', H.at(-1.6, 22.4)), P('kelp', H.at(8.8, 21.4)), P('coral', H.at(14.6, 16)), P('crab', H.at(4.4, 20.8), 200),
    // the bell
    P('bell', go(bell, 40, 1.2), 230, { solid: 0.7, s: 1.2 }), P('pine_bent', go(bell, 110, 2.6), 60, { s: 0.8, solid: 0.6 }),
    // Flora's
    P('house', go(flora, 345, 3.6), 176, { v: 1, solid: 2.6 }), P('maple', go(flora, 28, 7), 0, { s: 1.4, v: 0, solid: 0.9 }), P('beehive', go(flora, 70, 6.4), 220, { solid: 0.6 }),
    P('boatshed', S.at(-4.5, 1), S.brg, { solid: 2 }), P('mooring_post', S.at(7.4, 2.8), 0, { solid: 0.4 }), P('mooring_post', S.at(7.4, -2.8), 0, { solid: 0.4 }),
  ],
  beats: [
    { on: 'start', after: 0.8, say: ['I should say how near I was by then.', "I hadn't meant it. You lean toward a thing for sixty years."] },
    { on: 'start', after: 10, unless: 'lamp:step', hint: 'Light the lamps, and get Ebba and Flora up the hill.', until: 'seconds:8' },
    { on: 'idle:26', unless: 'call:boat|boarded', hint: 'Flora has a boat on the next island. Low water bares the road to it.', until: 'call:boat|boarded|seconds:10' },
    // The wall. While its last line is spoken we see who is meant: Flora, outside, on her own island.
    { on: 'lamp:door|lamp:quay|call:gate', after: 2.2, say: ['The sea came over the doorstep that autumn.', 'Flora built the wall. She put the wheel on top of it.', 'She said somebody ought to be outside when it shut.'] },
    { on: 'lamp:door', after: 11.4, unless: 'call:boat|boarded', look: { at: 'flora', zoom: 0.5, secs: 5.5 } },
    // The gate: what it does, before; that it must be shut again, after. (No lamp is named in these: a prompt with the word in it makes the next one glint, and that is another one.)
    { on: 'lamp:quay', after: 10, unless: 'call:gate|sluice:gate', look: { at: 'gate', zoom: 0.45, secs: 3 }, hint: 'Send Flora to the wheel on the wall.', until: 'call:gate|seconds:10' },
    ...['Ebba', 'Flora'].map((n) => ({ on: 'call:gate', after: 0.4, unless: 'sluice:gate', when: (w: World) => (inYard(w, 'flora') && !inYard(w, 'ebba')) === (n === 'Flora'), hint: `The wheel opens the gate. That lets ${n} out, and the sea in.`, until: 'sluice:gate|seconds:9' })),
    { on: 'sluice:gate', after: 0.6, look: { at: H.at(-3, 19), zoom: 0.42, secs: 3.2 } },
    { on: 'sluice:gate', after: 5, unless: 'event:douse', when: (w) => open(w) && !(onDeck(w) && (inYard(w, 'ebba') || inYard(w, 'flora'))) /* (then the one below says what comes first) */, hint: 'Shut the gate again before high water.', until: 'seconds:8' },
    { on: 'event:douse', after: 1, say: 'Over the doorstep again.' }, ...['quay', 'door'].map((id) => ({ on: 'douse:' + id, after: 0.8, unless: 'complete', look: { at: id, zoom: 0.45, secs: 3 } })),
    { on: 'event:douse', after: 3, every: 45, hint: 'Let the sea go down. The gate has to be shut before it comes up again.', until: 'moved|seconds:10' },
    // Up on the wall, and the sea stands against the gate.
    { on: 'time:5', every: 30, when: lasting(5, (w) => against(w) && w.walkers.some((x) => x.state === 'wait' && x.goal?.target === 'gate' && angle(x.pos, w.sluices[0].at) < 5 * DEG && x.alt > w.terrain.height(w.sluices[0].at) - 0.4 /* (up there, and not on the raft below: that one waits for the very opposite) */)), hint: 'The sea stands against the gate. Drag the moon away from the town, and it can be opened.', until: 'moved|seconds:20' },
    // (Nobody is left outside to turn it: a high sea has set Flora down in the yard. Her boat is not far.)
    { on: 'time:5', every: 30, when: lasting(6, (w: World) => !open(w) && inYard(w, 'ebba') && inYard(w, 'flora') && w.walkers.every((x) => !x.vessel && x.state !== 'walk' && x.goal?.target !== 'boat') && yard(w.boats[0].at, 14) && w.boats[0].alt < 1.6 /* (on the wall itself no sea reaches it) */), look: { at: 'boat', zoom: 0.4, secs: 4 }, hint: 'They are both shut in. Send Flora to the boat.', until: 'called|seconds:14' },
    { on: 'time:5', every: 24, when: lasting(3, (w: World) => !open(w) && inYard(w, 'ebba') && inYard(w, 'flora') && !w.boats[0].afloat && w.boats[0].alt < 1.6 && w.walkers.some((x) => x.goal?.target === 'boat' && x.state === 'wait')), hint: 'The boat is aground. Bring the moon closer, right over the boat.', until: 'seconds:20' },
    ...['Ebba', 'Flora'].map((n) => ({ on: 'time:5', every: 30, when: lasting(6, (w: World) => shutIn(w, n.toLowerCase()) && !inYard(w, n.toLowerCase()) && !w.walkers.some((x) => x.id === n.toLowerCase() && x.goal?.target === 'gate')), hint: `The gate is shut. Send ${n} to the wheel on the wall.`, until: 'seconds:14' })),
    { on: 'lamp:bell', after: 1, unless: 'complete', say: 'They used to ring that bell for high water. That autumn it would never have stopped.' },
    { on: 'lamp:quay', after: 1.2, unless: 'complete', say: 'Everybody said that quay was built too high. Then I came closer.' },
    // The scale: what it is good for, said once, when somebody has pulled it down and sees nothing come of it.
    { on: 'time:5', after: 0.6, unless: UP, when: (w) => w.moon.nearTarget > 0.92, say: "The nearer I am, the higher I lift the sea. But only where I'm standing." },
    // The lower raft. What a high sea would do as things are, before anything else; and what to do, for whoever has stood there for a while.
    ...['Ebba', 'Flora'].map((n) => ({ on: 'time:5', every: 25, when: lasting(1, (w: World) => open(w) && onDeck(w) && inYard(w, n.toLowerCase())), hint: `Send ${n} out of the yard first. The gate is open, and high water would fill it.`, until: 'called|seconds:12' })),
    ...['Flora', 'Ebba'].map((n) => ({ on: 'time:5', every: 25, when: lasting(1, (w: World) => open(w) && onDeck(w) && !inYard(w, 'ebba') && !inYard(w, 'flora') && w.lamps[1].lit && atWheel(w, n.toLowerCase())), hint: `Send ${n} to shut the gate first. High water would fill the yard.`, until: 'seconds:12' })),
    ...[false, true].map((o) => ({ on: 'time:5', every: 20, when: lasting(4, (w: World) => forWheel(w) && w.rafts[0].alt < 0.6 && (open(w) && w.lamps[1].lit) === o && !(open(w) && w.walkers.some((x) => inYard(w, x.id) || atWheel(w, x.id)))), hint: o ? 'Only the raft goes up to the wheel. High water lifts it, but the gate is open, and the yard lamp will go out.' : 'Only the raft goes up to the wheel. Drag the moon over the town, and the sea lifts it.', until: 'moved|seconds:14' })),
    { on: 'time:5', every: 30, when: lasting(15, (w) => onDeck(w, 0.6) && !forWheel(w) && !(open(w) && w.lamps[1].lit) && w.water.surfaceAt(FRONT) < 0.6 && !w.walkers.some((x) => inYard(w, x.id) || (open(w) && atWheel(w, x.id)))), hint: 'The raft lies too low. Drag the moon over the town, and the sea lifts it.', until: 'moved|seconds:12' },
    { on: 'time:5', every: 30, when: lasting(8, (w) => onDeck(w, 0.6) && !forWheel(w) && open(w) && w.lamps[1].lit && w.water.surfaceAt(FRONT) < 0.6 && !w.walkers.some((x) => inYard(w, x.id) || atWheel(w, x.id))), hint: 'High water lifts the raft. But the gate is open, and the yard lamp will go out.', until: 'moved|seconds:12' },
    // The last step. The prompt goes when anybody is sent anywhere else, and comes round again only while somebody still stands there.
    { on: LEDGE, after: 0.5, unless: UP, say: ["The last step is higher than I've ever lifted anybody.", "I'd have to stand right over it, and as near as I can."] },   // ("come right down" was taken for the scale alone, which stood at near already)
    { on: LEDGE, after: 0.7, every: 16, unless: UP, when: (w) => !open(w), hint: 'Bring the moon closer, right over the raft.', until: 'called|' + UP },
    { on: 'all-lit', after: 5, unless: 'complete', look: { at: 'finish', zoom: 0.35, secs: 4 }, say: "All seven. But they weren't both up the hill." },
    { on: 'all-lit', after: 8, unless: 'complete', hint: 'Send Ebba and Flora to the top of the hill.', until: 'complete' },
    // The end: the water, while the two of them go to the bench; then the two of them; and a silence before the plate.
    { on: 'complete', after: 0.8, say: 'Everyone got up the hill.' },
    { on: 'complete', after: 4.4 /* (by then the picture has come most of the way up to them) */, say: 'They looked at the water for a while.' },
    { on: 'complete', after: 8.7, say: 'Then they looked at me.' },
    { on: 'complete', after: 13.1 },   // (nothing: the plate waits for the last of these)
  ],
  // First from the south-west, up the path: the town, the water they look at, and the moon coming up over the well. Then, for the line about her, what she sees: the two of them side by side on the bench, and both their faces.
  closing: { yaw: -34, zoom: 2.1, tilt: 56, first: { at: H.at(6.6, -1.2), yaw: -68, tilt: 64, secs: 8.5 } },
  after: [{ who: 'ebba', to: SEAT, sit: true }, { who: 'flora', to: SEAT, sit: true }],
  // (Onto the raft by a place on it, not by its name or by what comes after: the help reads this, and from the edge of the street she counts as being at the raft.)
  solution: [
    { wait: 7 }, { call: 'door', who: 'ebba' }, { call: 'boat', who: 'flora' }, { until: 'aboard:flora', max: 25 },
    { moon: slip }, { until: 'afloat:boat', max: 12 }, { wait: 2 }, { call: 'quay', who: 'flora' }, { wait: 5 }, { moon: OVER }, { until: 'lit:quay', max: 25 },
    { call: 'bell', who: 'ebba' }, { moon: AWAY }, { wait: 2 }, { call: 'gate', who: 'flora' }, { until: 'lit:bell', max: 30 }, { call: 'gate', who: 'flora' }, { call: H.at(LIFT[0], 12.4), who: 'ebba', wait: 20 },
    { moon: OVER }, { call: 'step', who: 'ebba' }, { until: 'on:ebba well', max: 25 }, { call: 'bend', who: 'flora' }, { wait: 4 }, { near: 1 }, { until: 'lit:step', max: 30 }, { until: 'lit:bend', max: 15 }, { call: 'top', who: 'ebba' }, { until: 'lit:top', max: 15 }, { until: 'complete', max: 30 },
  ],
};
