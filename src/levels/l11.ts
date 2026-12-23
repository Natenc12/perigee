import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, norm, sat, scale, slerp, smooth, sub, tangent, add } from '../core/math.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead, trail } from './l01.ts';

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

const LM = go(mile, 200, 2.6), LB = go(bell, 170, 14.6), LO = go(orchard, 196, 15), LT = go(table, 196, 2.4);

const LANE = -0.15, RING = 0.88, STEP = 0.98, LAKE = 0.62, MOUND = 0.98, COURT = 0.9, WALL = 1.62, DOOR = 1.4;
const IN = 7.6, OUT = 12, R0 = OUT + 1.6, R1 = OUT + 3.2;   // the pontoon in the garden's moat, along the way in from Flora's
const LOW = 0.1;          // the two lamps on the beach: a standing tide reaches the flame inside about 37° of me (or of the far side), a surge sooner

/** A lane on the sea floor, wandering a little. */
const lane = (t: Terrain, a: V3, b: V3, from: number, to: number, bend: number) => {
  const S = site(a, b), n = Math.round((to - from) / 9), pts = Array.from({ length: n + 1 }, (_, i) => { const x = lerp(from, to, i / n); return go(S.at(x), S.brg + 90, i && i < n ? bend * Math.sin((i / n) * Math.PI * 2) : 0); });
  t.bar(pts, 5, LANE); trail(t, pts, 0.7, 0.5);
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
const P = (kind: string, at: V3, rot: number | V3 = 0, o: Partial<PropDef> = {}): PropDef => ({ kind, at, rot, ...o });

export const L11: LevelDef = {
  id: 'two-lanterns', n: 11, title: 'Two Lanterns', year: 'Ebba is sixty. Flora is thirty.', palette: 'maple', seed: 77,
  terrain(t) {
    H.terrain(t);
    t.land(flora, 17, 1.38, { edge: 7, top: 0.26 }).land(mile, 10, 0.98, { edge: 6, top: 0.2 }).land(birches, 9, 0.9, { edge: 5, top: 0.18 });
    t.land(bell, 15.5, 1.6, { edge: 7, top: 0.2 }).land(orchard, 16, 1.6, { edge: 7, top: 0.2 });
    lane(t, home, garden, 15, 58, 2.2); lane(t, flora, garden, 9, 56, -2.2);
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
      if (x > 0 && y1 < 4.4 && r > OUT - 1.6 && r < OUT + 0.7) put(1.5, 0.95); if (x > IN && x < OUT + 1 && y1 < 1.75) put(RING);
      if (f > OUT - 0.2 && f < OUT + 5 && g1 < 2.1) put(berth(f, g, R0, R1) ? RING : -0.95);
      pt[1] = Math.max(pt[1], s); return k;
    });
    // The Table: a walled yard on a rock, a door at either end and no way round. The wall is only a parapet where there is nothing outside it but the drop.
    t.custom(table, 21, (p, h, pt) => {
      const [x, y] = T.xy(p), r = Math.hypot(x, y), x1 = Math.abs(x), y1 = Math.abs(y); let k = r < 18 ? Math.min(h, lerp(-0.95, h, smooth(14, 18, r))) : h, s = 0; const put = (v: number, stone = 1) => { k = v; s = stone; };
      if (x1 > 6 && y1 < 2.4) { const q = prof(x1, [[13, COURT], [19.8, LANE]]); if (q > k) put(q, 0.7); }
      if (x1 > 6 && x1 < 13 && y1 < 3.9 + wob(p, 4) * 0.3) put(COURT, 0.8);
      const south = dot(tangent([0, 1, 0], table), sub(p, table)) < 0;
      if (r < 8.2 + wob(p, 9) * 0.2) put(south && x1 < 4.6 ? 1.12 : WALL, 0.95); if (r < 6.5) put(COURT, r > 5.6 ? 0.8 : 0);
      if (x1 > 5.8 && x1 < 9 && y1 < 1.7) put(COURT);
      pt[1] = Math.max(pt[1], s); return k;
    });
  },
  pools: [{ at: garden, r: IN + 0.3, level: LAKE }],
  moon: { at: H.at(EAST + 225, 20), speed: 1.25 },
  hearth: H.hearth,
  walkers: [{ id: 'ebba', at: H.door, age: 'elder' }, { id: 'flora', at: go(flora, 200, 3), age: 'woman', speed: 2.25 }],
  rafts: [{ id: 'pontoon', at: Gf.at(R0), to: Gf.at(R1), r: 1.6 }],
  sluices: [
    { id: 'door', at: Gh.at(8.4, 3.5), from: Gh.at(11.2, -1.7), to: Gh.at(11.2, 1.7), closed: DOOR, openH: RING, w: 1.9 },
    { id: 'bell-door', at: T.at(-10.4, 2.6), from: T.at(7.3, -1.7), to: T.at(7.3, 1.7), closed: DOOR, openH: COURT, w: 1.9 },
    { id: 'orchard-door', at: T.at(10.4, -2.6), from: T.at(-7.3, -1.7), to: T.at(-7.3, 1.7), closed: DOOR, openH: COURT, w: 1.9 },
  ],
  lamps: [
    { id: 'mile', at: LM, h: 0.62 }, { id: 'garden', at: garden, h: 0.75 },
    { id: 'bell', at: LB, kind: 'stone', h: 0.24 }, { id: 'orchard', at: LO, kind: 'stone', h: 0.24 }, { id: 'table', at: LT, kind: 'shrine', h: 0.75 },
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
    P('maple', go(table, 4, 5), 0, { s: 2, v: 0, solid: 1.1 }), P('table', go(table, 20, 2), T.brg, { solid: 0.8 }), P('bench', go(go(table, 20, 2), T.brg, 1.9), go(table, 20, 2), { solid: 0.4 }), P('bench', go(go(table, 20, 2), T.brg + 180, 1.9), go(table, 20, 2), { solid: 0.4 }),
    // nobody's
    P('sea_stack', ll(24, -150), 20, { solid: 1.4 }),
  ],
  beats: [
    { on: 'start', after: 0.6, say: ["Flora goes ahead now. Ebba says it's her knees.", "It isn't her knees."] },
    { on: 'start', after: 8, hint: 'Tap Flora, or her name, to call her instead.', until: 'seconds:8' },
    { on: 'lamp:mile', after: 0.8, say: ['Whichever one I bring along, I have to stand over the other.', "I can't be fair. I can take turns."] },
    { on: by(Gf.at(OUT + 6), 3), after: 0.4, hint: 'The pontoon rides as high as the sea does.', until: 'seconds:6' },
    { on: 'lamp:garden', after: 0.6, hint: "Flora can light her lantern from Ebba's, or from any lamp.", until: 'event:lantern-lit' },
    { on: 'lamps:4', after: 0.7, look: { at: 'table', zoom: 0.24, secs: 3.4 }, say: ["Each wheel opens the other one's door.", 'Whoever built it had a sister.'] },
    { on: 'idle:26', hint: 'Tap a lamp or a wheel to send her. Drag the moon to move the sea.', until: 'seconds:8' },
    { on: 'complete', after: 0.4, say: ['There was one lamp left over and they argued about who should light it.', 'They both did, in the end. It took ages.'] },
  ],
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
