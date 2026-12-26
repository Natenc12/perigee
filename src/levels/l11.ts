import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, norm, sat, scale, slerp, smooth, sub, tangent, add } from '../core/math.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { by, homestead, trail } from './l01.ts';
import { lasting } from './l09.ts';

// Two Lanterns — teaches: two people, one sky. Two roads cross on the sea floor, a quarter of the world from either door.
//   Ebba's:   home, the Milestone, the Garden, and straight on to the Quarter Bell.   Bare when the moon stands over Flora's house.
//   Flora's:  her house, the Birches, the Garden, and straight on to the Orchard.     Bare when the moon stands over Ebba's.
// So whoever I bring along, I have to stand over the other one (her front door, or the far side of the world from it: it comes to the same).
//   the Garden    a ring of wall with old rain in it. Flora gets in over the top, on a pontoon, at high water; the wheel is inside. She lets Ebba in,
//                 and Ebba brings the fire. One lantern, then two.
//   the far lamps stand on the beach, each on the other's high water: they cannot be kept while anybody is still walking.
//   the Table     between them, on the one road that is bare when I stand over the Garden: the single place that suits them both.
//                 Two doors, two wheels, and each wheel opens the other one's door.
const neg = (p: V3) => scale(p, -1);
const toward = (a: V3, b: V3) => { const n = tangent([0, 1, 0], a), t = tangent(sub(b, a), a); return Math.atan2(dot(t, cross(n, a)), dot(t, n)) / DEG; };
/** Flat-map coordinates round a place, in degrees: x toward another place, y to the right of it. */
const site = (c: V3, to: V3) => {
  const brg = toward(c, to), X = go(c, brg, 90), Y = go(c, brg + 90, 90);
  return { c, brg, at: (x: number, y = 0) => go(c, brg + Math.atan2(y, x) / DEG, Math.hypot(x, y)), xy: (p: V3): [number, number] => { const u = dot(p, X), v = dot(p, Y), k = angle(p, c) / DEG / (Math.hypot(u, v) || 1); return [u * k, v * k]; } };
};
/** Piecewise-linear profile: pairs of [distance, height]; a repeated distance is a sheer step. */
const prof = (a: number, k: [number, number][]) => { for (let i = 0; i < k.length; i++) if (a < k[i][0]) return i ? lerp(k[i - 1][1], k[i][1], sat((a - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))) : k[0][1]; return k[k.length - 1][1]; };
const wob = (p: V3, s: number, f = 8) => noise3(p[0] * f + s, p[1] * f, p[2] * f - s);
/** The stone at either end of a pontoon is cut to its shape, so there is never a wet gap to step across. */
const berth = (x: number, y: number, x0: number, x1: number) => { const d = Math.abs(y), e = x < x0 ? x0 - x : x - x1; return d < 2.1 && e > 0 && e < 3 && Math.hypot(e, d) > 1.72; };

// Three places a quarter of the world from one another, and what lies behind them.
const home = ll(32, -14), EAST = 64, H = homestead(home);
const flora = H.at(EAST, 80), garden = H.at(EAST + 81.5, 80), orchard = neg(flora), bell = neg(home), table = neg(norm(add(home, flora)));
/** Where to stand: edge-on to Ebba's road (over Flora's house), edge-on to Flora's (over Ebba's), and edge-on to the road between the far lamps (over the Garden). */
const forEbba = norm(cross(home, garden)), forFlora = norm(cross(garden, flora)), forBoth = norm(cross(flora, home));
const Gh = site(garden, home), Gf = site(garden, flora), T = site(table, bell);
const mid = (a: V3, b: V3, t = 0.5) => slerp(a, b, t);
const mile = mid(home, garden), birches = mid(flora, garden), farBell = mid(garden, bell, 0.47), farOrchard = mid(garden, orchard, 0.53);

const LM = go(mile, 200, 2.6), LB = go(bell, 170, 14.6), LO = go(orchard, 196, 15), LT = T.at(2.3, -0.5), SEAT = T.at(-1.3, -0.2);
/** The wheels: one inside the Garden's wall, one before either door of the Table. Their ropes run through the yard to the other door, along the north side, behind whoever sits there. */
const W0 = Gh.at(8.4, 3.5), W1 = T.at(-10.4, 2.9), W2 = T.at(10.4, 2.9);

const LANE = -0.15, RING = 0.88, STEP = 0.98, LAKE = 0.62, MOUND = 0.98, COURT = 0.9, WALL = 1.62, DOOR = WALL;   // (a shut door is as good as the wall it stands in: nobody climbs either)
const IN = 7.6, OUT = 12, R0 = OUT + 1.6, R1 = OUT + 3.2;   // the pontoon in the garden's moat, along the way in from Flora's
const LOW = 0.1;          // the two lamps on the beach: a standing tide reaches the flame inside about 37° of me (or of the far side), a surge sooner

/** A lane on the sea floor, wandering a little; `dry`: the first stretch of it, up to there, lies a little higher. */
const lane = (t: Terrain, a: V3, b: V3, from: number, to: number, bend: number, dry = 0) => {
  const S = site(a, b), n = Math.round((to - from) / 9), pts = Array.from({ length: n + 1 }, (_, i) => { const x = lerp(from, to, i / n); return go(S.at(x), S.brg + 90, i && i < n ? bend * Math.sin((i / n) * Math.PI * 2) : 0); });
  t.bar(pts, 5, pts.map((_, i) => (lerp(from, to, i / n) < dry ? LANE + 0.07 : LANE))); trail(t, pts, 0.7, 0.5);
};

/** A lamp down on the shingle, and a flat stone above it to light it from: half a wave out of the way, with a clear run up the hill behind. */
const ledge = (t: Terrain, lamp: V3, hill: V3) => {
  const S = site(lamp, hill);
  t.custom(lamp, 10, (p, h, pt) => {
    const [x, y] = S.xy(p), y1 = Math.abs(y) + wob(p, 6) * 0.3; if (y1 > 4 || x < -5 || x > 8) return h; const m = 1 - smooth(2.2, 4, y1);
    if (x > 1.5 && x < 4.4 && y1 < 2) pt[1] = 0.8;
    return lerp(h, x < 1.6 ? Math.min(h, LOW - 0.012 * Math.max(0, -x)) : prof(x, [[1.6, 0.54], [4.2, 0.57], [8, 1.2]]), m);
  });
};
const TURNED = 'sluice:bell-door|sluice:orchard-door', WHEELS = 'call:bell-door|call:orchard-door|' + TURNED;
/** For `when`: the sea has taken one of them, and not for the first time thereabouts. */
const again = (r: number) => {
  const of = new WeakMap<World, { at: V3[]; in: Set<string>; yes: boolean }>();
  return (w: World) => { let o = of.get(w); if (!o) of.set(w, (o = { at: [], in: new Set(), yes: false })); for (const x of w.walkers) if (x.state !== 'swim') o.in.delete(x.id); else if (!o.in.has(x.id)) { o.in.add(x.id); if (o.at.some((p) => angle(p, x.pos) < r * DEG)) o.yes = true; o.at.push([...x.pos]); } return o.yes; };
};
/** In the Garden, and on her way to the shore Ebba comes from (for a light, most of the time): that way out is the gate. */
const walled = (x: World['walkers'][number]) => { if (!x.goal || angle(x.pos, garden) > OUT * DEG) return false; const [a, b] = Gh.xy(x.goal.at); return a > OUT && Math.abs(b) < a; };
/** Inside the Table's wall, wants to be out on that side of it. */
const shutOut = (x: World['walkers'][number], side: number) => !!x.goal && T.xy(x.pos)[0] * side > 3 && angle(x.pos, table) < 7.3 * DEG && T.xy(x.goal.at)[0] * side > 7.3;
/** The two of them have come to the same end of the Table, and its door is shut. */
const same = (w: World) => { const [a, b] = w.walkers.map((x) => (angle(x.pos, table) < 50 * DEG ? Math.sign(T.xy(x.pos)[0]) : 0)); return a !== 0 && a === b && !w.sluices[a > 0 ? 1 : 2].open; };
const P = (kind: string, at: V3, rot: number | V3 = 0, o: Partial<PropDef> = {}): PropDef => ({ kind, at, rot, ...o });

export const L11: LevelDef = {
  id: 'two-lanterns', n: 11, title: 'Two Lanterns', year: 'Ebba is sixty. Flora is thirty.', palette: 'maple', seed: 77,
  terrain(t) {
    H.terrain(t);
    t.land(flora, 17, 1.38, { edge: 7, top: 0.26 }).land(mile, 10, 0.98, { edge: 6, top: 0.2 }).land(birches, 9, 0.9, { edge: 5, top: 0.18 });
    t.land(bell, 15.5, 1.6, { edge: 7, top: 0.2 }).land(orchard, 16, 1.6, { edge: 7, top: 0.2 });
    lane(t, home, garden, 15, 58, 2.2, 38); lane(t, flora, garden, 9, 56, -2.2);
    lane(t, garden, bell, 16, 90, 2.6); lane(t, garden, orchard, 16, 90, -2.6);
    lane(t, bell, table, 7, 23, 0); lane(t, orchard, table, 7, 23, 0);
    // a mark half way along either far lane
    t.land(farBell, 6.6, 0.86, { edge: 5, top: 0.12, wobble: 0.8 }).land(farOrchard, 6.2, 0.84, { edge: 5, top: 0.12, wobble: 0.8 });
    ledge(t, LB, bell); ledge(t, LO, orchard);
    t.pad(LM, 1.5, 0.95, { path: 0.7 });
    // The Garden: a ring of wall, four pools of old rain, and paved ways across them to the lamp in the middle.
    // (The paving is nowhere lower than the brim: whatever a wave leaves in there stays, and must not stand in her way.)
    t.custom(garden, 29, (p, h, pt) => {
      const [x, y] = Gh.xy(p), [f, g] = Gf.xy(p), r = Math.hypot(x, y), y1 = Math.abs(y), g1 = Math.abs(g); if (r > 28.5) return h;
      let k = r < OUT + 7 ? Math.min(h, lerp(-0.95, h, smooth(OUT + 3, OUT + 7, r))) : h, s = 0; const put = (v: number, stone = 1) => { k = v; s = stone; }, over = (v: number, stone = 0.8) => { if (v > k) put(v, stone); };
      // roads up out of the sea: a doorstep for Ebba, a stand by the moat for Flora, and a stile over the wall on either far side
      if (x > OUT - 1 && y1 < 2.7) over(prof(x, [[OUT + 5, STEP], [OUT + 12, LANE]]));
      if (f > OUT + 4 && g1 < 2.6) over(prof(f, [[OUT + 8, RING], [OUT + 14.4, LANE]]));
      if (x < -9 && y1 < 2.2) over(prof(-x, [[OUT - 0.2, RING], [OUT + 6.4, LANE]])); if (f < -9 && g1 < 2.2) over(prof(-f, [[OUT - 0.2, RING], [OUT + 6.4, LANE]]));
      if (r < OUT) {
        put(r > OUT - 0.9 && !(x < 0 && y1 < 2.2) && g1 > 2.2 ? 1.14 : RING, 0.9);
        if (r < IN) { const w = Math.min(y1, g1); put(r < 2.3 ? MOUND : w < 1.5 ? prof(r, [[2.3, MOUND], [IN, RING]]) : -0.66, 1); }
      }
      // the gatehouse: too high to climb from outside, and the only way in from that side is the door
      if (x > 0 && y1 < 4.4 && r > OUT - 1.6 && r < OUT + 0.7) put(WALL, 0.95); if (x > IN && x < OUT + 1 && y1 < 1.75) put(RING);
      if (f > OUT - 0.2 && f < OUT + 5 && g1 < 2.1) put(berth(f, g, R0, R1) ? RING : -0.95);
      pt[1] = Math.max(pt[1], s); return k;
    });
    // The Table: a walled yard on a rock, a door at either end and no way round. The wall is only a parapet where there is nothing outside it but the drop.
    t.custom(table, 21, (p, h, pt) => {
      const [x, y] = T.xy(p), r = Math.hypot(x, y), x1 = Math.abs(x), y1 = Math.abs(y); let k = r < 18 ? Math.min(h, lerp(-0.95, h, smooth(14, 18, r))) : h, s = 0; const put = (v: number, stone = 1) => { k = v; s = stone; };
      if (x1 > 6 && y1 < 2.4) { const q = prof(x1, [[13, COURT], [19.8, LANE]]); if (q > k) put(q, 0.7); }
      if (x1 > 6 && x1 < 13 && y1 < 3.9 + wob(p, 4) * 0.3) put(COURT, 0.8);
      const south = dot(tangent([0, 1, 0], table), sub(p, table)) < 0;
      if (r < 8.2 + wob(p, 9) * 0.2) put(south && x1 < 4.6 ? 1.12 : WALL, 0.95); if (r < 6.5) { put(COURT, r > 5.6 ? 0.8 : 0); pt[0] = Math.max(pt[0], 0.2); }   // (swept: nothing grows where they sit)
      if (x1 > 5.8 && x1 < 9 && y1 < 1.7) put(COURT);
      pt[1] = Math.max(pt[1], s); return k;
    });
  },
  pools: [{ at: garden, r: IN + 0.3, level: LAKE }],
  moon: { at: H.at(340, 20), speed: 1.25 }, patient: 1,
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'elder' }, { id: 'flora', at: go(flora, 200, 3), age: 'woman', speed: 2.25 }],
  rafts: [{ id: 'pontoon', at: Gf.at(R0), to: Gf.at(R1), r: 1.6 }],
  sluices: [
    { id: 'door', name: 'Wheel for the gate', at: W0, from: Gh.at(11.2, -1.7), to: Gh.at(11.2, 1.7), closed: DOOR, openH: RING, w: 1.9, first: (w, x) => !w.sluices[0].open && (angle(x.pos, Gh.at(OUT + 3)) < 5 * DEG || walled(x)) },
    { id: 'bell-door', name: 'Wheel for the other door', at: W1, from: T.at(7.3, -1.7), to: T.at(7.3, 1.7), closed: DOOR, openH: COURT, w: 1.9, first: (w, x) => !w.sluices[1].open && (angle(x.pos, T.at(10)) < 4 * DEG || shutOut(x, 1)), court: { at: table, r: 13 } },
    { id: 'orchard-door', name: 'Wheel for the other door', at: W2, from: T.at(-7.3, -1.7), to: T.at(-7.3, 1.7), closed: DOOR, openH: COURT, w: 1.9, first: (w, x) => !w.sluices[2].open && (angle(x.pos, T.at(-10)) < 4 * DEG || shutOut(x, -1)), court: { at: table, r: 13 } },
  ],
  lamps: [
    { id: 'mile', name: 'Milestone lamp', at: LM, h: 0.62 }, { id: 'garden', name: 'Garden lamp', at: garden, h: 0.75 },
    { id: 'bell', name: 'Bell lamp', at: LB, kind: 'stone', h: 0.24, low: true, rest: site(LB, bell).at(9) }, { id: 'orchard', name: 'Orchard lamp', at: LO, kind: 'stone', h: 0.24, low: true, rest: site(LO, orchard).at(9) }, { id: 'table', at: LT, kind: 'shrine', h: 0.75, last: true, both: true, argue: 5.2, name: 'The table lamp' },
  ],
  finish: { at: LT, r: 0.9 },
  camera: { at: ll(41, 33), zoom: 0 },   // the shell looks from 36° south of this
  props: [
    ...H.props.filter((p) => !['net_rack', 'crate'].includes(p.kind)),
    // home: the trees have come up, and there is a bench that looks at Flora's house
    P('maple', H.at(303, 9.6), 0, { s: 1.25, v: 0, solid: 0.8 }), P('maple', H.at(272, 12), 0, { s: 0.95, v: 1, solid: 0.8 }), P('bench', H.at(EAST, 12.4), flora, { solid: 0.7 }),
    // the Milestone
    P('standing_stone', go(mile, 30, 2.6), garden, { s: 0.9, solid: 0.6 }), P('maple', go(mile, 318, 5), 0, { v: 1, solid: 0.8 }),
    // the Birches
    ...[[350, 3], [22, 4.2], [318, 4.6]].map(([b, d], i) => P('birch', go(birches, b, d), i * 80, { s: [1.15, 1, 0.9][i], v: i % 2, solid: 0.7 })),
    // Flora's: a house, a hive, and a bench that looks at Ebba's
    P('house', go(flora, 345, 3.6), 176, { v: 1, solid: 2.6 }), P('maple', go(flora, 28, 7), 0, { s: 1.4, v: 0, solid: 0.9 }), P('maple', go(flora, 306, 8.4), 0, { s: 1.05, v: 1, solid: 0.8 }), P('bench', go(flora, toward(flora, home), 9.6), home, { solid: 0.7 }),
    P('laundry', go(flora, 104, 5.4), 20), P('beehive', go(flora, 62, 9), 200, { solid: 0.6 }), P('garden_bed', go(flora, 262, 5), 80, { solid: 1.2 }),
    // the Garden
    P('maple', go(garden, 268, 9.8), 0, { s: 1.2, v: 0, solid: 0.8 }), P('birch', go(garden, 92, 9.8), 30, { s: 0.9, solid: 0.7 }), P('bench', go(garden, 186, 9.6), garden, { solid: 0.7 }), P('cat', go(garden, 179, 9.2), garden, { s: 1.4 }), P('crate', go(garden, 299.5, 10.1), 24, { solid: 0.5 }), P('barrel', go(garden, 307, 10.3), 0, { solid: 0.4 }),
    ...[-2.1, 2.1].flatMap((d) => [P('pillar', Gf.at(OUT - 1, d), 0, { s: 0.7, solid: 0.4 }), P('gatepost', Gh.at(1 - OUT, d), garden, { solid: 0.4 }), P('gatepost', Gf.at(1 - OUT, d), garden, { solid: 0.4 })]),
    // the marks on the far lanes
    P('cairn', go(farBell, 20, 1.6), 0, { s: 1.2, solid: 0.6 }), P('rowboat_old', go(farOrchard, 320, 2.4), 50, { solid: 1.3 }),
    // the Quarter Bell
    P('bell', go(bell, 330, 3), 190, { s: 1.25, solid: 0.8 }), P('bench', go(bell, 250, 5.2), 200, { solid: 0.6 }), P('maple', go(bell, 24, 6.6), 0, { s: 1.15, v: 2, solid: 0.8 }), P('maple', go(bell, 300, 7.4), 0, { v: 0, solid: 0.8 }),
    // the Orchard
    ...[[-3.4, 3], [0.4, 3.4], [4, 3], [-1.8, 6.4], [2.4, 6.6]].map(([x, y], i) => P('maple', go(orchard, Math.atan2(x, y) / DEG, Math.hypot(x, y)), i * 70, { s: 0.72 + (i % 3) * 0.06, v: 1, solid: 0.7 })), P('crate', go(orchard, 70, 5.4), 20, { solid: 0.5 }), P('fence', go(orchard, 180, 5.4), 0),
    // the Table, laid for two
    P('maple', go(table, 4, 5), 0, { s: 2, v: 0, solid: 1.1 }), P('table', T.at(-1.3, -3.2), T.brg + 90, { solid: 0.7 }), P('bench', SEAT, T.at(-1.3, -10), { solid: 0.4 }),
    // a string of lights over every wheel, so that it can be found from up here
    ...[[W0, garden], [W1, table], [W2, table]].map(([w, c]) => P('lantern_string', go(w, toward(w, c) + 180, 0.9), toward(w, c) + 180, { s: 0.7 })),
    // nobody's
    P('sea_stack', ll(24, -150), 20, { solid: 1.4 }),
  ],
  beats: [
    { on: 'start', after: 0.6, say: ["Flora goes ahead now. Ebba says it's her knees.", "It isn't her knees."] },
    { on: 'event:lantern-out', after: 0.3, unless: 'complete', say: 'I put a lantern out. Any fire will light it again.' }, // (spoken, for a prompt would wait behind the help, and by then nobody knows what it is about)
    // (She stands at the first strait, and I in the right quarter of the sky but too near: there is no telling from the sign over her that it is only a matter of further.)
    { on: 'time:5', every: 24, unless: 'lamp:mile', when: lasting(8, (w: World) => w.walkers[0].state === 'wait' && w.still > 2 && angle(w.walkers[0].pos, home) < 24 * DEG && angle(w.moon.target, mid(home, mile, 0.55)) < 62 * DEG), hint: "Drag the moon on, further from Ebba's road.", until: 'lamp:mile|seconds:14' },
    { on: 'time:5', after: 1.6, unless: 'complete', when: again(16), say: ['The road is only there while I stay put.', "I'll have to wait till she's across."] },
    { on: 'lamp:mile', after: 0.8, say: ['Whichever one I bring along, I have to stand over the other.', "I can't be fair. I can take turns."] },
    // Ebba, before a shut gate
    { on: by(Gh.at(OUT + 5), 3), after: 1.6, unless: 'sluice:door', look: { at: 'door', zoom: 0.9, secs: 5 }, say: 'The wheel for that gate is on the inside.' },
    // (Only now is there anything for the other one to do: and that she can be called, too, only for whoever has not found it out.)
    { on: 'time:5', unless: 'call:door|sluice:door|lamp:garden', when: lasting(8, (w) => w.active === 0 && w.walkers[0].state === 'wait' && angle(w.walkers[0].pos, Gh.at(OUT + 3)) < 5 * DEG), look: { at: 'flora', zoom: 0.42, secs: 4.5 }, hint: 'Tap Flora, or her name, to call her instead.', until: 'called|seconds:8' },
    { on: by(Gh.at(OUT + 5), 3), after: 24, unless: 'call:door|sluice:door|lamp:garden', look: { at: 'door', zoom: 0.9, secs: 8 }, hint: 'Send Flora to the wheel inside the wall.', until: 'call:door|seconds:9' },
    { on: 'time:5', every: 40, unless: 'sluice:door|lamp:garden', when: lasting(40, (w: World) => w.walkers.some((x) => w.first(x) === 'door' && !walled(x)) && !w.walkers.some((x) => x.goal?.target === 'door')), look: { at: 'door', zoom: 0.9, secs: 6 }, hint: 'Send Flora to the wheel inside the wall.', until: 'seconds:9' },
    { on: by(Gf.at(OUT + 6), 3), after: 0.4, unless: 'sluice:door|lamp:garden', hint: 'The raft rides as high as the sea does.', until: 'sluice:door|lamp:garden|seconds:8' },
    // (Sent to a dark lamp with a dark lantern, she makes for the nearest fire: across the sea, if it must be.)
    ...['Ebba', 'Flora'].map((n, i) => ({ on: 'time:5', every: 30, unless: 'sluice:door|lamp:garden', when: lasting(7, (w: World) => w.walkers[i].state === 'wait' && walled(w.walkers[i]) && w.first(w.walkers[i]) === 'door'), hint: `The gate is shut. Send ${n} to the wheel inside the wall.`, until: 'seconds:9' })),
    { on: 'event:fetch', after: 1.2, unless: 'event:lantern-out|event:lantern-lit|lamp:garden', hint: "Flora needs a light, from Ebba's lantern or from any lamp.", until: 'event:lantern-lit|seconds:9' },
    { on: 'sluice:door', after: 0.8, look: { at: 'garden', zoom: 0.75, secs: 6 }, say: ['Somebody has to go first and open the gate.', 'It used to be Ebba.'] },
    // (She can hand the fire in through the bars, and then it is easily forgotten that she is still standing there.)
    { on: 'lamp:garden', after: 5, unless: 'call:door|sluice:door', look: { at: 'door', zoom: 0.9, secs: 8 }, hint: 'Send Flora to the wheel. It lets Ebba in.', until: 'call:door|sluice:door' },
    { on: 'lamp:bell|lamp:orchard', after: 1.5, unless: 'sluice:door', hint: 'Ebba is still outside the garden. The wheel for her gate is inside.', until: 'call:door|seconds:12' },
    // (From above the Table both far shores can be seen, and which of the two has gone out.)
    { on: 'event:douse', after: 0.5, unless: 'lamps:4', look: { at: 'table', zoom: 0.1, secs: 7 } },
    { on: 'event:douse', after: 1.2, unless: 'lamps:4', say: ["Those two lamps stand in each other's high water.", 'There must be somewhere I can stand that suits them both.'] },
    { on: 'event:saving', after: 0.3, every: 40, say: "Not that one yet. That one's for both of them." },
    // (…told as soon as anybody has to do with one of them, however early: nobody could guess it.)
    { on: `lamps:4|${WHEELS}|${by(T.at(10), 4.2)}|${by(T.at(-10), 4.2)}`, after: 0.7, look: { at: 'table', zoom: 0.44, secs: 4 }, say: ["Each wheel opens the other one's door.", 'Whoever built it had a sister.'] },
    { on: 'lamps:4', after: 10, unless: WHEELS, when: (w) => !same(w), look: { at: 'bell-door', zoom: 0.8, secs: 3.4 }, hint: 'Send each of them to the wheel by her door.', until: TURNED },
    { on: 'lamps:4', after: 13.2, unless: WHEELS, look: { at: 'orchard-door', zoom: 0.8, secs: 5 } },
    { on: 'time:5', every: 40, unless: 'complete', when: lasting(6, (w: World) => !same(w) && !w.sluices[1].open && !w.sluices[2].open && w.lamps.slice(0, 4).every((l) => l.lit) /* (as long as another lamp is dark this is never shown, and only keeps the word about the tide from being said) */ && w.walkers.some((x) => { const id = w.first(x); return !!id && angle(x.pos, table) < 14 * DEG && !w.walkers.some((o) => o !== x && o.goal?.target === id); })), hint: 'This door is shut. Send each of them to the wheel by her door.', until: 'seconds:20' } /* (not until a wheel is turned: it may have been before, and for `until` that is enough) */,
    { on: 'time:5', every: 40, unless: 'complete', when: lasting(7, (w: World) => same(w) && w.lamps.slice(0, 4).every((l) => l.lit) && w.walkers.every((x) => x.state !== 'walk' && !x.goal?.round)), look: { at: 'table', zoom: 0.3, secs: 5 }, hint: 'They are both at the same end. One of them has to go round to the other door.', until: 'called|seconds:14' },
    // Both of them at the Table, and one of the two lamps on the shores behind them is out.
    ...['bell', 'orchard'].map((id, i) => ({ on: 'time:5', every: 50, unless: 'complete', when: lasting(3, (w: World) => { const dark = (l: string) => !w.lamps.find((x) => x.id === l)!.lit; return dark(id) && !(i && dark('bell')) && w.walkers.every((x) => x.state !== 'walk' && angle(x.pos, table) < 15 * DEG); }), look: { at: id, zoom: 0.5, secs: 5 }, say: 'Behind them a lamp was dark. Only I could see it.' })),
    // Sent to the lamp while the doors are shut; and later, when they are open, the picture stays close: this is what they came for.
    { on: 'call:table', after: 0.4, unless: TURNED, when: (w) => !same(w) && w.lamps.slice(0, 4).every((l) => l.lit), hint: 'The doors are shut. Send each of them to the wheel by her door.', until: TURNED },
    { on: 'call:table', after: 0.2, every: 0.5, look: { at: 'table', zoom: 0.8, secs: 5 } },
    { on: 'sluice:bell-door', after: 0.1, look: { at: 'table', zoom: 0.8, secs: 5 } }, { on: 'sluice:orchard-door', after: 0.1, look: { at: 'table', zoom: 0.8, secs: 5 } },
    // One door is open, and one of them stands before the other: it is said who has to turn, and as long as it is so it is said again.
    ...['Ebba', 'Flora'].map((who, i) => ({ on: 'time:5', every: 40, unless: 'complete', when: lasting(12, (w: World) => { const x = w.walkers[i], o = w.walkers[1 - i], s = T.xy(x.pos)[0] > 0 ? 1 : 2; return angle(x.pos, table) < 14 * DEG && angle(x.pos, table) > 7.3 * DEG && x.state !== 'walk' && !w.sluices[s].open && w.sluices[3 - s].open && !same(w) && !(o.goal?.target === w.sluices[s].id && (o.state !== 'wait' || o.goal.round /* (on her way round to it: it is only the sea she waits for) */)) && w.lamps.slice(0, 4).every((l) => l.lit); }), hint: `Send ${i ? 'Ebba' : 'Flora'} to the other wheel. ${who}'s door is still shut.`, until: 'seconds:20' })),
    { on: 'time:5', every: 40, unless: 'complete', when: lasting(2.5, (w: World) => w.sluices.slice(1).every((s) => s.open) && w.lamps.slice(0, 4).every((l) => l.lit)), hint: 'Send them both to the table.', until: 'complete' },
    // (Whoever is there first waits beside it.)
    { on: 'event:company', after: 6, unless: 'complete', look: { at: 'table', zoom: 0.8, secs: 5 }, hint: 'Send them both to the table.', until: 'complete' },
    // (The lamp stays dark for as long as the first of these stands there.)
    { on: 'event:both', after: 0.2, look: { at: 'table', zoom: 0.8, secs: 6 }, say: 'There was one lamp left over and they argued about who should light it.' },
    { on: 'complete', after: 0.4, say: 'They both did, in the end. It took ages.' },
  ],
  // From the south, over the low wall: the two of them on the bench, the lamp at its end, the maple behind. From the side a gatepost would stand before them.
  closing: { yaw: 0, tilt: 62 },
  after: [{ who: 'ebba', to: SEAT, sit: true }, { who: 'flora', to: SEAT, sit: true }],
  solution: [
    { wait: 7 }, { call: 'mile', who: 'ebba' }, { wait: 4 }, { moon: forEbba }, { until: 'lit:mile', max: 30 }, { call: 'garden', who: 'ebba' }, { wait: 2 },
    { call: 'door', who: 'flora' }, { wait: 4 }, { moon: forFlora }, { until: 'near:flora pontoon', max: 30 }, { wait: 2 }, { moon: garden }, { until: 'open:door', max: 15 },
    { until: 'lit:garden', max: 30 }, { call: 'garden', who: 'flora' }, { until: 'flame:flora', max: 15 }, { wait: 1 }, { moon: forEbba },
    { call: go(bell, 0, 1), who: 'ebba', wait: 40 }, { call: 'orchard', who: 'flora' }, { wait: 2 }, { moon: forFlora }, { until: 'lit:orchard', max: 40 },
    { call: 'bell', who: 'ebba' }, { moon: forBoth }, { until: 'lit:bell', max: 20 },
    { call: 'orchard-door', who: 'ebba' }, { call: 'bell-door', who: 'flora' }, { until: 'open:orchard-door', max: 25 }, { until: 'open:bell-door', max: 25 },
    { call: 'table', who: 'flora' }, { call: 'table', who: 'ebba' }, { until: 'complete', max: 20 },
  ],
};
