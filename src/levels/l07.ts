import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, norm, slerp, smooth, turnToward } from '../core/math.ts';
import type { Beat, LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { cellDir } from '../core/grid.ts';
import { Terrain, polyline } from '../sim/terrain.ts';
import { by, homestead, trail } from './l01.ts';

const home = ll(24, 0), H = homestead(home);
// The Rigg: a high back of rock running out from the house to a headland. No way down to the water anywhere along it.
const rigg = [H.at(118, 7), H.at(113, 20), H.at(114, 34), H.at(121, 48), H.at(130, 60)], tip = rigg[4], riggH = [1.5, 1.74, 1.78, 1.78, 1.78];
const RIGG = polyline(rigg, riggH);
// The cove, in the crook between the jetty and the cliff: the only place where the shore is low.
const COVE = 147, deep = H.at(COVE + 3, 30), BAY = go(home, 206, 90);
// The Pan: his pool, in the sand under the headland.
const pan = go(tip, 252, 16.5), panLamp = go(tip, 262, 3.2);
// The Saw: a crest of five blunt teeth on a skerry, turf round their feet. (s along the crest, eastward; e down the green side, southward; each tooth: s, e, height, how much of it is still flat on top)
const saw = ll(4, -50), LIE = 84, SX = go(saw, LIE, 90), SE = go(saw, LIE + 90, 90), S = (s: number, e: number): V3 => go(go(saw, LIE, s), LIE + 90, e);
const TEETH = [[-8, 0.8, 1.4, 0.5], [-4.8, 0, 1.95, 0.5], [-1, 0.5, 1.6, 0.4], [3, -0.2, 2.3, 0.6], [7, 0.7, 1.6, 0.6]], sLamp = S(-1.6, 6);
// The Holm: a meadow, some nights.
const holm = ll(-16, -100), WAY = 84, HX = go(holm, WAY, 90), HY = go(holm, WAY + 90, 90);
// The Kettle. (x toward the gate, y to the left of it, degrees)
const kettle = ll(5, -166), GATE = 100;
const KX = go(kettle, GATE, 90), KY = go(kettle, GATE - 90, 90), K = (x: number, y: number): V3 => go(go(kettle, GATE, x), GATE - 90, y);
const kLamp = K(-6.4, 0.8), kSeat = K(-3.4, -2.6), STEP = 0.92, SILL = 0.1;

/** On the Rigg: t of the way from one post to the next, o degrees to the right of the path. */
const R = (i: number, t: number, o = 0): V3 => { const c = slerp(rigg[i], rigg[i + 1], t); return turnToward(c, norm(cross(rigg[i + 1], c)), o * DEG); };

/** Where the camera is sent: the bay as it is first seen, with her, him and the lamp; and the water between him and the jetty. */
const OPEN = ll(-8, 18), BAYSIDE = H.at(150, 23);
/** …and then, whenever he is to go somewhere: a place well on the way there, so that he and the lamp are both on this side of the world, and the moon, when it is drawn over the lamp, is not far from being over it. */
const ahead = (from: V3, to: V3, d: number): V3 => slerp(to, from, (d * DEG) / angle(to, from));

/** It is the pool that he makes for, or lies in: he does not only come by the gate, while the moon is still outside. */
const inside = (w: World) => { const P = w.whales[0].path; return P.length > 0 && angle(cellDir(P[P.length - 1]), K(2, 0)) < 10 * DEG; };
/** He has been let go, she has never been on his back, and he is not yet where she could get on (or he is: then it is she who is wanted). */
const JETTY = H.at(COVE, 16), first = (w: World, there: boolean) => w.has('event:freed') && !w.has('boarded') && !w.whales[0].stranded && (angle(w.whales[0].at, JETTY) < 24 * DEG && w.nears(w.walkers[0], w.whales[0])) === there;
/** …and that is where he is wanted: the lamp in there comes last. */
const last = (w: World) => inside(w) && w.litCount > 2;
/** She is on his back, on her way to that lamp, and he has stopped short of it. */
const bound = (w: World) => !!w.walkers[0].vessel && w.walkers[0].goal?.target === 'kettle' && w.lacks(w.walkers[0]) === 'near';
/** He lies in the pool behind the ring wall, and she wants him somewhere else. */
const shut = (w: World) => angle(w.whales[0].at, kettle) < 13.5 * DEG && !w.lamps[3].lit && (off(w) || shore(w));
/** She sits on his back, with a lamp in mind that is not the last, and he lies too far out for her; or she stands on a shore and waits for him. */
const off = (w: World) => !!w.walkers[0].vessel && w.lacks(w.walkers[0]) === 'near' && w.walkers[0].goal?.target !== 'kettle', shore = (w: World) => !w.walkers[0].vessel && w.lacks(w.walkers[0]) === 'near';

export const L07: LevelDef = {
  id: 'the-whale', n: 7, title: 'The Whale', year: 'Ebba is thirty', palette: 'whale', seed: 49,
  terrain(t) {
    H.terrain(t);
    t.custom(deep, 13, (p, h) => Math.min(h, lerp(-1.3, h, smooth(8.6, 12.4, angle(p, deep) / DEG + 0.8 * noise3(p[0] * 6, p[1] * 6, p[2] * 6))))).paint('path', H.at(COVE, 15.4), 2.7, 0.8, 1.2); // deep water off the cove: he can come right in
    // The Strand: ribbed sand a hand under the mean sea, his pool in the middle of it, a gully scoured along the foot of the rock.
    t.custom(pan, 28, (p, h) => {
      const r = angle(p, pan) / DEG, a = r + 2.2 * noise3(p[0] * 5, p[1] * 5 + 2, p[2] * 5), g = Math.min(RIGG.near(p).d - 2.7, angle(p, tip) / DEG - 6);
      const sand = -0.12 + 0.03 * Math.sin(dot(p, KX) * 70 + 4 * noise3(p[0] * 4, p[1] * 4, p[2] * 4)), bank = lerp(sand, -1.5, Math.max(smooth(14, 21, a), 1 - smooth(1.2, 4.6, g)));
      return Math.min(Math.max(h, bank), lerp(-0.38, 9, smooth(5.4, 7.8, r)));
    });
    t.custom(RIGG.c, RIGG.r + 12, (p, h, pt) => {
      const q = RIGG.near(p), d = Math.min(q.d - 2.7, angle(p, tip) / DEG - 6) + 0.9 * noise3(p[0] * 8, p[1] * 8, p[2] * 8);
      // Near the house it comes down to the bay in a long green slope that she can walk, and to the other side in screes that she can't; where they stop, the sea has dug along the foot of it.
      if (d > 0) { const bay = dot(p, BAY) > 0, from = angle(p, home) / DEG + 1.2 * noise3(p[0] * 5, p[1] * 5, p[2] * 5 + 9); return from < (bay ? 27.5 : 20.6) ? Math.max(h, q.h - (bay ? lerp(0.2, 0.55, smooth(24, 27.5, from)) : 0.42) * d) : lerp(Math.min(h, -0.75), h, smooth(1.4, 4.6, d)); }
      pt[1] = Math.max(pt[1], 0.45 * smooth(-1.4, -0.4, d)); return Math.max(h, q.h);
    });
    trail(t, [go(H.house, 158, 3), H.at(120, 6), ...rigg.slice(1, 4), go(tip, 300, 4), panLamp], 0.7, 0.6); trail(t, [H.at(146, 5), H.at(152, 9.5), H.at(COVE, 14)], 0.6, 0.55);
    // The Saw. Broad and low, and it shows its teeth to the south; nobody but gulls goes up between them.
    t.custom(saw, 15, (p, h, pt) => {
      const n = noise3(p[0] * 9, p[1] * 9, p[2] * 9 + 4), m = noise3(p[0] * 5 + 3, p[1] * 5, p[2] * 5), x = Math.asin(dot(p, SX)) / DEG, e = Math.asin(dot(p, SE)) / DEG, out = Math.hypot(x / 1.75, e - 2.8) + 0.9 * m + 0.5 * n - 5.9; if (out > 0) return h;
      let g = STEP + 0.02 * n + 0.22 * smooth(2.6, 0.9, e + 0.8 * m) * smooth(-2.4, -1, e) * (0.6 + m); // low between the teeth: she can go through, and get down to him on either side
      for (const [tx, te, up, flat] of TEETH) { const dx = x - tx + 0.5 * m, de = e - te + 0.5 * n; g = Math.max(g, up + 0.14 * dx - Math.max(0, Math.hypot(dx * (dx < 0 ? 0.7 : 1.3), de * (de < 0 ? 1.1 : 0.7)) - flat) * 0.5); }
      pt[1] = Math.max(pt[1], 0.45 * Math.max(smooth(1.2, 0.2, e - 0.6 * n), smooth(-1, -0.2, out))); return Math.max(h, g);
    });
    // The Holm: a salt meadow with a dyke round it, a green mound in the middle and a raised path to the mound from either side. The grass in between is under water whenever I am near;
    // two creeks let the sea in and out. He can lie alongside the dyke wherever he likes: from there she has a dry way to the lamp, between two sheets of water that were a meadow.
    t.custom(holm, 27, (p, h, pt) => {
      const a = angle(p, holm) / DEG, n = noise3(p[0] * 6 + 3, p[1] * 6, p[2] * 6), e = a - 3.4 * Math.max(0, noise3(p[0] * 4 + 8, p[1] * 4, p[2] * 4) + 0.1) - 0.5 * n;
      if (e > 15) return Math.max(h, lerp(-0.75, -1.5, smooth(15, 17, e)));
      const creek = Math.abs(Math.asin(dot(p, HX)) / DEG) + 0.6 * n, way = Math.abs(Math.asin(dot(p, HY)) / DEG + 0.5 * noise3(p[0] * 9, p[1] * 9 + 5, p[2] * 9)), gap = smooth(1.2, 2.4, creek), dyke = smooth(10.6, 12.6, e) * smooth(0.4, 1.2, creek) /* (no wider than a ditch: a gap that he might fit through is a gap that he is sent through) */, path = 1 - smooth(1.4, 3, way);
      pt[0] = Math.max(pt[0], 0.5 * gap * Math.max(smooth(12.2, 12.9, e) * (1 - smooth(13.7, 14.4, e)), (1 - smooth(0.4, 1.1, way)) * smooth(1.8, 2.6, a)));
      const lea = lerp(0.18, 0.25 + 0.012 * Math.min(creek, 10), smooth(0.6, 2.2, creek)); // (it falls toward the creek, or it would never dry; and the creek is too shallow and too narrow for him, or he would be left in it)
      return Math.max(h, lerp(lea, 0.85, Math.max(dyke, path * smooth(1, 3, creek))), lea + 0.78 * (1 - smooth(2.4, 6.2, a)));
    });
    // The Kettle: the rim of something that went out a long time ago, in steps, high on one side and low on the other, open to the sea in one place, toward the meadow.
    // Inside the gate a deep pool with a beach all along it, like a harbour, and the lamp at the top of the beach. All of the beach is under water while I am near and dry when I go: she can step off wherever
    // he lies, but not before. Whoever has me over the lamp, or a little short of it, or a little past it, has me nearest to the pool: the sea behind and beside the rim is full of what fell off it, nothing
    // there for him, so that he comes in by the gate and does not go round the back. The sill of the gate lies so high that he only just swims across while I am over the lamp: if I leave in a hurry it is
    // shut before he can come after me.
    t.custom(kettle, 32, (p, h, pt) => {
      if (dot(p, kettle) < 0.5) return h;
      const x = Math.asin(dot(p, KX)) / DEG, y = Math.asin(dot(p, KY)) / DEG, n = noise3(p[0] * 7, p[1] * 7, p[2] * 7 + 6);
      const cx = Math.max(-5, Math.min(3.5, x)), dx = x - cx, d = Math.hypot(dx, y) + 0.4 * n; if (d > 13.5) return x < 2 ? Math.max(h, lerp(0.2 + 0.35 * Math.max(0, n), h, smooth(24, 26, d + 1.5 * n + 7 * smooth(-8, 4, x)))) : h;
      const run = y >= 0 ? cx - dx : 40 - cx + dx, i = Math.floor(run / 2.7 + 0.42 * Math.sin(run * 0.8)), rib = i & 1, high = smooth(-7, 6, y - 0.42 * x);
      const top = lerp(1.45, 2.35, high) + lerp(0.22, 0.6, high) * (rib + 0.25 * Math.sin(i * 1.7)) + 0.12 * Math.max(0, Math.sin(i * 0.9)), lip = 11.9 - 0.5 * rib, foot = lip - lerp(0.25, 0.9, smooth(1.9, 2.4, top)); // (sheer: she can walk on the rim, but not down off it, nor along the foot of it)
      const notch = x > 4 ? smooth(6.9, 7.1, Math.abs(y)) : 1;
      const shingle = lerp(0.18 + 0.014 * Math.max(0, Math.min(10, -x)), 0.38, 1 - smooth(1.3, 3.8, Math.min(angle(p, kLamp), angle(p, K(-6.4, -1.2)), angle(p, kSeat)) / DEG)), r = Math.hypot(Math.max(0, 3.9 - x), Math.max(0, Math.abs(y) - 1.8)) - 4.4 - 0.4 * n, floor = lerp(shingle - 0.38 * smooth(3, 0, r), -1.2, smooth(0.6, -0.8, r));
      pt[1] = Math.max(pt[1], 0.45 * smooth(9, 10.4, d) * notch);
      if (x > 4) { const sill = lerp(floor, SILL, smooth(10.6, 11.8, x)) - 1.2 * smooth(13.2, 14.4, x); return lerp(d > 10 && x > 14.2 ? Math.min(h, sill) : sill, top, notch * smooth(foot, lip, d)); }
      return lerp(floor, top, smooth(foot, lip, d));
    });
  },
  pools: [{ at: pan, r: 7.6, level: -0.1 }, { at: K(6, 0), r: 9, level: SILL }, ...[holm, K(-7, 0)].map((at) => ({ at, r: 20, level: -9 })) /* dry: only tells the undergrowth that no tree stands this much salt */],
  moon: { at: ll(64, 2) },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'woman' }],
  whales: [{ id: 'whale', name: 'The whale', at: pan, heading: go(pan, 120, 20) }],
  lamps: [{ id: 'pan', name: 'Cliff lamp', at: panLamp, h: 3 }, { id: 'saw', name: 'Skerry lamp', at: sLamp, h: 3 }, { id: 'holm', name: 'Meadow lamp', at: go(holm, 90, 1.5), h: 3 }, { id: 'kettle', name: 'Crater lamp', at: kLamp, kind: 'stone', h: 3, last: true }],
  camera: { at: ll(-14, 14), zoom: 0.3, tilt: 46, yaw: 40 }, closing: { yaw: 46, zoom: 1.9, tilt: 58 }, // over the notch, into the bowl: his head, her hand on it, the lamp
  after: [{ to: kSeat, sit: true, face: K(6, 0) }], // on the bank beside the lamp, by his pool
  props: [
    ...H.props.filter((q) => q.kind !== 'net_rack'), { kind: 'bench', at: H.at(224, 4.4), rot: 200 }, { kind: 'cat', at: H.at(222, 5.6), rot: 170, s: 1.4 },
    // the Rigg: everything on it has been leaned on by the same wind
    { kind: 'pine_bent', at: R(0, 0.75, 1.9), rot: 75, s: 0.85, v: 1 }, { kind: 'pine_bent', at: R(1, 0.12, -2), rot: 70, s: 1.05 }, { kind: 'pine_bent', at: R(1, 0.3, 2), rot: 80, s: 0.75, v: 1 }, { kind: 'pine_bent', at: R(2, 0.55, -1.9), rot: 72, s: 0.9 },
    { kind: 'fence', at: R(1, 0.55, 1.9), rot: R(1, 0.55, 9) }, { kind: 'fence', at: R(1, 0.84, 1.9), rot: R(1, 0.84, 9) }, { kind: 'standing_stone', at: R(2, 0.06, -1.8), rot: 30, s: 0.9 }, { kind: 'cairn', at: R(2, 0.94, 2), s: 0.8 },
    { kind: 'hut', at: go(tip, 36, 3.4), rot: 215, solid: 1.8 }, { kind: 'net_rack', at: go(tip, 78, 4), rot: 350, solid: 0.7 }, { kind: 'barrel', at: go(tip, 2, 3.2), solid: 0.4 }, { kind: 'bench', at: go(tip, 236, 4), rot: 250 }, { kind: 'gull', at: go(tip, 206, 4.8), rot: 230, s: 1.3 },
    // the Strand: what became of the last one
    { kind: 'whale_bones', at: go(pan, 200, 10.6), rot: 120, s: 1.35 }, { kind: 'driftwood', at: go(pan, 330, 10), rot: 40 }, { kind: 'crab', at: go(pan, 150, 9.4), rot: 80, s: 1.3 }, { kind: 'shell', at: go(pan, 174, 10), s: 1.4 }, { kind: 'kelp', at: go(pan, 262, 11), v: 1 }, { kind: 'kelp', at: go(pan, 276, 11.6), rot: 50 },
    // the Saw: gulls, and nobody else
    { kind: 'gull', at: S(1.8, 6.4), rot: 70, s: 1.4 }, { kind: 'gull', at: S(3.2, 5.7), rot: 120, s: 1.3 }, { kind: 'gull', at: S(-4.4, 5.4), rot: 20, s: 1.3 }, // (no mooring post beside the lamp: from above it is a small person in a striped jersey, and everybody asks who that is)
    // the Holm: somebody's summer grazing, and the mound they built for when it isn't
    ...[[250, 3.4], [300, 3.2], [342, 3.6], [215, 3.6], [20, 3.8]].map(([b, d], i): PropDef => ({ kind: 'sheep', at: go(holm, b, d), rot: 60 + i * 97, v: i % 2 })), { kind: 'gatepost', at: go(holm, WAY - 5.5, 13.4), s: 1.1 }, { kind: 'gatepost', at: go(holm, WAY + 5.5, 13.4), s: 1.1 },
    { kind: 'fence', at: go(holm, 128, 8), rot: 128 }, { kind: 'fence', at: go(holm, 140, 8.4), rot: 146 }, { kind: 'driftwood', at: go(holm, 322, 9), rot: 80, v: 1 }, { kind: 'scarecrow', at: go(holm, 186, 7.6), rot: 200 },
    // the Kettle: nobody's, until the lamp
    { kind: 'cairn', at: K(-12, 1.6), solid: 0.6 }, { kind: 'pillar', at: K(-8.4, 6.2), s: 0.8, solid: 0.5 }, { kind: 'rowboat_old', at: K(-8, -5.6), rot: 30, solid: 1.4 }, { kind: 'kelp', at: K(-1, 6.4) }, { kind: 'kelp', at: K(1.2, -8), v: 1 }, { kind: 'anchor', at: K(-4.4, -7.4), rot: 70, solid: 0.6 },
    // nobody lives here
    { kind: 'buoy', at: ll(-14, 76), rot: 30, s: 1.2 },
  ],
  beats: [
    { on: 'start', after: 0.8, say: ['I kept my distance for some years. It was better for everybody.', 'Then I left in a hurry one night, and the water went out from under him.'] },
    { on: 'start', after: 7, unless: 'call:pan', look: { at: OPEN, zoom: 0.3, secs: 60 } }, // hold it: her, him and the lamp, until she is sent
    { on: 'start', after: 9, unless: 'call:pan', hint: 'Tap the lamp on the cliff, above the whale.', until: 'call:pan|lamp:pan' },
    { on: 'time:12', every: 40, when: (w) => !w.has('call:pan') && w.has('called') && w.walkers[0].state !== 'walk', look: { at: 'pan', zoom: 0.3, secs: 30 } }, // (sent somewhere else first, she has taken the picture with her: what the words name has to be in it)
    { on: 'lamp:pan', after: 1.6, hint: 'Bring the moon over the whale.', until: 'event:freed' },
    { on: 'event:freed', after: 0.4, say: 'Go on. Go on, go on.' },
    { on: 'event:freed', after: 1, look: { at: BAYSIDE, zoom: 0.17, secs: 16 } },
    // One thing at a time, and the first of them for as long as it takes: where he is to go, with the jetty ringed; and when he is there, what he is there for.
    { on: 'time:1', after: 4.5, every: 25, when: (w) => first(w, false), hint: 'He goes where the moon goes. Bring him to the jetty.', mark: JETTY, until: 'said:cove|boarded' },
    { on: 'time:1', after: 0.5, when: (w) => first(w, true), once: 'cove', look: { at: H.at(COVE, 13), zoom: 0.4, secs: 6 } },
    { on: 'said:cove', after: 0.8, unless: 'boarded', hint: 'Tap the whale and she will climb on.', until: 'boarded' },
    { on: 'call:whale', after: 7, unless: 'event:board', hint: 'The cliff is too steep for her. Bring him right up to the jetty.', mark: JETTY, until: 'boarded' },
    { on: 'call:whale', after: 2, unless: 'event:board', look: { at: BAYSIDE, zoom: 0.17, secs: 12 } },
    { on: 'event:strand', after: 4, every: 20, when: (w) => w.whales[0].stranded && !w.lamps[3].lit, hint: 'He is aground. Bring the moon back to him.', until: 'seconds:30' }, // (as often as it happens; the words themselves know when he is off again)
    { on: 'event:board', after: 1, say: "He follows me. They all do. I'd never had anywhere to lead one before." },
    { on: 'event:board', after: 0.4, unless: 'lamp:kettle', look: { at: 'whale', zoom: 1, tilt: 46, secs: 6.5 } }, // the two of them, near enough to be seen; nothing has to be done until it has been said
    { on: 'event:board', after: 8, unless: 'call:saw|call:holm|call:kettle', hint: 'Tap a lamp. She steps off when he passes close to it.', until: 'called|event:alight' },
    ...([['saw', ahead(BAYSIDE, saw, 28)], ['holm', ahead(saw, holm, 20)], ['kettle', ahead(holm, kettle, 26)]] as [string, V3][]).map(([id, at]): Beat => ({ on: 'call:' + id, after: 0.2, unless: 'lamp:' + id, look: { at, zoom: 0.2, secs: 8 } })),
    { on: 'time:20', every: 25, when: (w) => off(w) && !shut(w) && w.whales[0].rest > 5, hint: 'Drag the moon on past the lamp, until he is beside it.', until: 'lamp' },
    { on: 'time:20', every: 25, when: (w) => bound(w) && !inside(w) && w.whales[0].rest > 5, hint: 'Bring the moon over the crater lamp. He comes in at the gate.', until: 'lamp:kettle' },
    { on: 'time:20', every: 25, when: (w) => w.has('lamp:saw|lamp:holm') && shore(w) && !shut(w) && w.walkers[0].t > 5, hint: 'Bring the moon over her. He comes in to the shore.', until: 'boarded' },
    { on: 'time:20', every: 25, when: (w) => shut(w) && w.whales[0].rest > 3, hint: 'He is inside the wall. Bring the moon outside the gate and he comes out.', mark: K(22, 0), until: 'lamp' },
    { on: 'lamp:saw', after: 1.4, say: 'Nobody lives on that one but gulls. They moved up for her.' },
    { on: 'lamp:saw|lamp:holm', after: 9, hint: 'Tap the whale, and bring him in to her.', until: 'called|boarded' },
    { on: by(holm, 32), after: 0.2, unless: 'lamp:holm', say: "It's a meadow, until I stand over it." },
    { on: 'event:saving', after: 0.3, say: "Not that one yet. Nobody gets out of there in a hurry." },
    { on: [by(K(-28, 0), 9), by(K(-8, 23), 9), by(K(-8, -23), 9)].join('|'), after: 0.6, unless: 'lamp:kettle', hint: 'No way in on this side. Bring him round to the gate.', until: 'moved|lamp:kettle' },
    { on: by(K(33, 0), 24), after: 0.2, unless: 'lamp:kettle|call:kettle', look: { at: ahead(holm, kettle, 26), zoom: 0.2, secs: 8 } }, // (led here before anybody has said where to: this is a cove, and that is its gate)
    { on: by(K(6, 0), 7), after: 0.3, unless: 'lamp:kettle', when: last, look: { at: K(-1, 0), zoom: 0.42, secs: 22 } },
    { on: by(K(5, 0), 6), after: 1.2, unless: 'lamp:kettle', when: last, say: "I left him in a hurry once. This time it's on purpose." },
    { on: by(K(5, 0), 6), after: 9, every: 25, unless: 'lamp:kettle', when: (w) => last(w) && angle(w.moon.target, kettle) < 45 * DEG, hint: 'Now drag the moon a long way from the gate, quickly. The sea goes out, and leaves him a small pool.', until: 'lamp:kettle' },
    { on: by(K(5, 0), 6), after: 9, every: 25, unless: 'lamp:kettle', when: (w) => last(w) && angle(w.moon.target, kettle) > 60 * DEG && w.still > 3 && !w.walkers[0].goal && !!w.walkers[0].vessel, hint: 'Tap the crater lamp and she will go to it.', until: 'called|lamp:kettle' },
    { on: 'call:kettle', after: 40, unless: 'lamp:kettle', hint: 'Lead him in at the gate, then drag the moon a long way from it, quickly.', until: 'lamp:kettle' },
    { on: 'complete', after: 4, till: (w) => !w.walkers[0].goal && w.whales[0].v < 0.12, say: 'He came back every winter to be scratched.' },
  ],
  solution: [
    { wait: 3 }, { call: 'pan' }, { until: 'lit:pan', max: 30 },
    { moon: pan, settle: 1 }, { until: 'free:whale', max: 12 }, { call: 'whale' }, { moon: H.at(168, 21), settle: 2 }, { until: 'aboard:ebba', max: 40 },
    { call: 'saw' }, { moon: S(0, 12), settle: 2 }, { until: 'lit:saw', max: 30 },
    { call: 'whale' }, { until: 'aboard:ebba', max: 30 }, { call: 'holm' }, { moon: go(holm, 74, 8), settle: 2 }, { until: 'lit:holm', max: 35 },
    { call: 'whale' }, { until: 'aboard:ebba', max: 30 }, { call: 'kettle' }, { moon: K(-5, 0), settle: 1 }, { until: 'whale:kettle', max: 25 }, { moon: K(-62, 0), settle: 2 }, { until: 'lit:kettle', max: 30 },
  ],
};
