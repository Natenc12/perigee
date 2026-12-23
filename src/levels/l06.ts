import { DEG, V3, angle, clamp, cross, dot, go, lerp, ll, mad, noise3, norm, scale, slerp, smooth, tangent } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { by, homestead } from './l01.ts';

// The Wreck — teaches: how near she stands is a second hand on the sea. Four lamps, four distances, once round the world westward:
//   the Saltings   a stone causeway a hand above the sea, and the moon right over it.     further off: the sea hardly minds her
//   the Rock       a bar no ordinary ebb has ever bared.                                 closer, at the edge of the sky: lower lows
//   the Ledge      above any ordinary flood, with a raft in the cleft below it.          closer, overhead: higher highs
//   the Strand     half the way round the world, over the floor of the sea, to the reef.  as near as that night, and at the edge
// The reef stands in sight of Ebba's own door. The only road to it is the long way round.
const home = ll(26, -2), H = homestead(home), WAY = 284;

// The Strand is laid out from the place the moon must stand to bare it: x degrees along (0 = the wreck, eastward), y degrees toward the moon.
const PERCH = ll(76, 170), signe = tangent(ll(6, 44), PERCH), EAST = cross(PERCH, signe);
const G = (x: number, y = 0): V3 => norm(mad(mad(scale(signe, Math.cos(x * DEG) * Math.cos(y * DEG)), EAST, Math.sin(x * DEG) * Math.cos(y * DEG)), PERCH, Math.sin(y * DEG)));
const along = (p: V3) => { const a = Math.atan2(dot(p, EAST), dot(p, signe)) / DEG; return a < -60 ? a + 360 : a; }, aside = (p: V3) => Math.asin(clamp(dot(p, PERCH), -1, 1)) / DEG;
/** Where the mole ends and the sand begins, and where the mole begins. */
const FOOT = 142, HEAD = 199, bend = (x: number) => 3 * Math.sin(x * 0.07 + 0.6) * smooth(4, 28, x) * (1 - smooth(HEAD - 25, HEAD, x)), S = (x: number, y = 0) => G(x, bend(x) + y);
/** The floor of the sea, falling a little all the way to the wreck. */
const bed = (x: number) => lerp(-0.62, -0.55, smooth(0, FOOT, x));
/** The reef: a horseshoe round the wreck. Tall on the moon's side, broken toward the house, low toward us, open to the Strand. */
const REEF = 10.4, MOUTH = 54, R = (b: number, d = REEF): V3 => G(d * Math.cos(b * DEG), d * Math.sin(b * DEG));
const reef: PropDef[] = ([['rock_tall', 64, 1.0], ['sea_stack', 84, 0.6], ['sea_stack', 112, 1.35], ['rock_tall', 129, 1.5], ['rock_tall', 152, 1.15], ['sea_stack', 169, 0.55], ['rock_tall', 196, 1.2], ['rock', 208, 1.2], ['rock_flat', 226, 1.2], ['rock_flat', 262, 1.3], ['rock', 300, 0.7]] as const)
  .map(([kind, b, k], i) => ({ kind, at: R(b, REEF + (i % 3) * 0.5), s: k, rot: i * 73, solid: kind === 'sea_stack' ? 1.9 * k : 1.1, v: i % 3 }));

// The Rock: u degrees along the Strand's line (east positive), v toward the perch, from the middle of the cleft that splits it.
const DOCK = HEAD + 15, K = (u: number, v: number) => G(DOCK + u, v), dock = K(0.4, -0.4);
const LEDGE = 1.46, QUAY = 0.98;
/** It goes down slowly enough that she can follow the water out along it, and be standing somewhere dry each time the sea changes its mind. */
const MOLE = [[HEAD + 1, LEDGE], [HEAD - 3, LEDGE], [HEAD - 9, 1.1], [172, 0.68], [158, 0.3], [150, -0.1], [FOOT, -0.54], [FOOT - 5, -0.56]];
const lampB = K(10.5, 6.5), lampC = K(-8, 0.5), rockShore = K(17, 8.5);

const halfway = S(68, -17);
const saltings = ll(36, -62), toHome = 100, toRock = 219, S0 = (b: number, d: number) => go(saltings, b, d), lampA = S0(toHome - 34, 6);
const way = [H.at(WAY, 15.5), H.at(WAY, 19), H.at(WAY + 2, 27), S0(toHome, 14), S0(toHome, 9)];
const deep = [S0(toRock, 9), S0(toRock, 13), go(slerp(saltings, rockShore, 0.5), 300, 2.5), K(23, 11), rockShore, K(12, 5)];

export const L06: LevelDef = {
  id: 'the-wreck', n: 6, title: 'The Wreck', year: 'Ebba is seventeen', palette: 'wreck', seed: 42, floor: { h: -1.5, amp: 0.3 },
  terrain(t) {
    H.terrain(t);
    t.custom(home, 14, (p, h) => h + 0.4 * (1 - smooth(3, 13, angle(p, home) / DEG))); // the house stands higher than it used to need to
    // The Saltings: marsh, a hand above the sea, and one dry knoll.
    t.land(saltings, 14, 0.56, { edge: 6, top: 0.55, wobble: 2.4 }).pad(S0(300, 6), 3, 1.5, { edge: 6 }).pad(lampA, 1.6, 0.68, { edge: 1.2, path: 0.7 });
    t.road(way, 3.4, [0.6, 0.3, 0.3, 0.3, 0.46], { edge: 1.1, stone: 0.9, paint: 0.3 });
    // The bar to the Rock.
    t.bar(deep.slice(0, 5), 5, [0.4, -0.52, -0.52, -0.52, 0.5], { edge: 4 });
    // The Strand. Broad flats, narrow necks, hollows that keep a little water.
    t.custom(G(FOOT / 2), 180, (p, h) => {
      const y0 = aside(p); if (Math.abs(y0) > 26) return h; const x = along(p); if (x < -20 || x > FOOT + 22) return h;
      const n = 0.7 * noise3(p[0] * 3.1, p[1] * 3.1 + 7, p[2] * 3.1) + 0.45 * noise3(p[0] * 7, p[1] * 7 + 7, p[2] * 7), y = Math.abs(y0 - bend(x));
      const w = 6 + 5 * n + 4 * (1 - smooth(6, 22, x)), over = Math.max(x - FOOT - 2, 1 - x, 0), a = Math.hypot(y, over * 0.9) + 0.6 * noise3(p[0] * 19, p[1] * 19, p[2] * 19);
      const m = 1 - smooth(w, w + 7.5, a); if (m <= 0) return h;
      const hollow = 0.16 * smooth(0.12, 0.6, noise3(p[0] * 9, p[1] * 9, p[2] * 9 + 11)) * smooth(2.4, 4.4, y);
      return Math.max(h, lerp(h, bed(x) - hollow + 0.02 * noise3(p[0] * 17, p[1] * 17, p[2] * 17), m));
    });
    // The reef: sheer to seaward, but sloping in toward the wreck, so nobody washed up on it has to stay there.
    t.custom(signe, 16, (p, h) => {
      const x = along(p), y = aside(p), a = Math.hypot(x, y), b = Math.abs(Math.atan2(y, x)) / DEG, w = noise3(p[0] * 8, p[1] * 8 + 3, p[2] * 8); if (b < MOUTH - 4) return h;
      const d = a - REEF + 0.8 * w, m = d > 0 ? 1 - smooth(1.3, 2, d) : 1 - smooth(1, 6, -d); if (m <= 0) return h;
      return Math.max(h, lerp(h, lerp(-0.5, lerp(-0.56, 0, smooth(-7, 5, y)), smooth(MOUTH, 80, b)) + 0.34 * w * smooth(-11, -1, y), m));
    });
    // The Rock: a quay that slopes into the water, a cleft with a raft in it, and the Ledge. Sheer all round: the only ways up are the raft, and the stair at the back.
    t.custom(K(-2, 0), 26, (p, h, pt) => {
      const u = along(p) - DOCK, v = aside(p), w = noise3(p[0] * 8, p[1] * 8, p[2] * 8 + 5), wob = 1.1 * w;
      if (u > -1.9 && u < 2.9) return Math.abs(v) < 11 ? Math.max(h, lerp(-0.2, h, smooth(7.5, 11, Math.abs(v)))) : h;
      if (u >= 2.9) {
        const a = Math.hypot(u - 7.5, (v - 2.5) * 0.92) + wob, m = 1 - smooth(9.4, 11.4, a); if (m <= 0) return h;
        const g = clamp(-0.16 + (v + 5.4) * 0.175, -0.2, QUAY); if (u < 9) pt[1] = Math.max(pt[1], 0.75 * m * (1 - smooth(6, 9, u))); return Math.max(h, lerp(h, g, m));
      }
      const a = Math.hypot(u + 9, v * 0.86) + wob; if (a > 9.6 && u < -3 || Math.abs(v) > 9.5 + wob) return h;
      pt[1] = Math.max(pt[1], 0.7 * smooth(6.6, 8.4, a)); return Math.max(h, LEDGE + 0.72 * (1 - smooth(1.2, 7, Math.hypot(u + 8, v - 0.5))));
    });
    // The mole: down the back of the Rock and out along the bottom. Somebody once had business there.
    t.road(MOLE.map(([x]) => S(x)), 3.6, MOLE.map(([, h]) => h), { edge: 1, stone: 1, paint: 0.25 });
    t.pad(lampB, 1.8, 1.5, { edge: 3.4, path: 0.7 });
    // Halfway, a rock beside the Strand: whoever the sea catches out there has somewhere to swim to, and can walk off it again when the road is dry.
    t.land(halfway, 6.5, 1.75, { edge: 6, top: 0.24, wobble: 1.2 }).bar([halfway, go(slerp(halfway, S(62), 0.55), 20, 1), S(62)], 4.6, -0.53, { edge: 4 });
  },
  moon: { at: ll(32, -31), range: [0, 1], speed: 0.6 }, hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'youth' }],
  rafts: [{ id: 'raft', at: K(0.4, -2.8), to: K(0.4, 2), r: 2.05 }],
  lamps: [{ id: 'saltings', at: lampA, h: 0.8 }, { id: 'rock', at: lampB, h: 0.75 }, { id: 'ledge', at: lampC, kind: 'stone', h: 0.75 }, { id: 'signe', at: signe, kind: 'shrine', h: 9 }],
  camera: { at: ll(48, 8), zoom: 0 }, // the shell looks from 36° south of this,
  props: [
    ...H.props,
    // the Saltings: summer grazing, if you count the tides
    { kind: 'hut', at: S0(300, 6), rot: toHome, solid: 1.8 }, { kind: 'scarecrow', at: S0(250, 6), rot: 60 }, { kind: 'stone_wall', at: S0(318, 8.6), rot: 50 }, { kind: 'stone_wall', at: S0(280, 9), rot: 12 },
    ...[[262, 8], [240, 7.4], [246, 9], [330, 6.4], [20, 7]].map(([b, d], i): PropDef => ({ kind: 'sheep', at: S0(b, d), rot: i * 97, v: i % 2 })), ...[[140, 9], [150, 10.4], [128, 10.6], [60, 11], [48, 10], [190, 10.5]].map(([b, d]): PropDef => ({ kind: 'reeds', at: S0(b, d) })),
    { kind: 'gatepost', at: go(way[4], 10, 2.3) }, { kind: 'gatepost', at: go(way[4], 190, 2.3) },
    // the Rock: the quay, and the Ledge over it
    { kind: 'boatshed', at: K(13.4, 2), rot: K(4, 1), solid: 2.1 }, { kind: 'crate', at: K(8.4, 1.6), rot: 20, solid: 0.5 }, { kind: 'barrel', at: K(7.4, 3.4), solid: 0.5 }, { kind: 'mooring_post', at: K(3.7, 3.8), s: 1.3 }, { kind: 'mooring_post', at: K(3.7, -4.6), s: 1.3 },
    { kind: 'pine_bent', at: K(-13.4, 4.4), rot: 60, solid: 0.8 }, { kind: 'cairn', at: K(-11, -4.6), solid: 0.8 }, { kind: 'bench', at: K(-9.8, -2.6), rot: S(140) },
    // the mole, and what is left of whoever built it
    { kind: 'gatepost', at: S(HEAD - 3, 2.1), solid: 0.3 }, { kind: 'gatepost', at: S(HEAD - 3, -2.1), solid: 0.3 },
    ...[188, 180, 172, 164, 156, 148].map((x, i): PropDef => ({ kind: 'pillar', at: S(x, i % 2 ? 2.2 : -2.2), s: [0.9, 0.9, 0.75, 0.85, 0.6, 0.7][i], rot: i * 50, v: i % 2, solid: 0.35 })),
    // the Strand
    { kind: 'anchor', at: S(127, 3.2), rot: S(150, 9), s: 2.1, solid: 0.9 }, ...[[118, 5], [115, -4], [113, 3], [111, 6.5], [109, -5.5], [107, 4], [105, -3], [104, 7], [101, 4.6], [99, -5]].map(([x, y], i): PropDef => ({ kind: 'kelp', at: S(x, y), s: 1.2 + 0.25 * (i % 3), v: i % 2, rot: i * 61 })),
    { kind: 'whale_bones', at: S(80, 0.4), rot: S(110), s: 1.75 }, { kind: 'crab', at: S(73, 2.4), rot: 30, s: 1.3 }, { kind: 'buoy', at: S(60, -3.6), rot: 140, s: 1.2 }, { kind: 'shell', at: S(66, 2), s: 1.4 },
    { kind: 'rock_flat', at: S(50, 4.8), s: 1.3 }, { kind: 'barrel', at: S(41, 2.8), rot: 40 }, { kind: 'crate', at: S(34, -2.8), rot: 70 }, { kind: 'driftwood', at: S(27, 2.6), rot: 100 },
    // the reef
    ...reef, { kind: 'wreck', at: G(-3.6, -2.6), rot: G(20, 4), s: 1.12, solid: 1.5 }, { kind: 'kelp', at: R(160, 7.6), v: 1 }, { kind: 'kelp', at: R(188, 8), s: 1.2 }, { kind: 'driftwood', at: G(3.4, -5.6), rot: 60, v: 1 }, { kind: 'crab', at: G(4.6, 3.4), rot: 200 }, { kind: 'shell', at: G(1.8, 2.8) },
    { kind: 'pine_bent', at: go(halfway, 40, 1.6), rot: 60, solid: 0.8 }, { kind: 'cairn', at: go(halfway, 250, 2), solid: 0.6 },
  ],
  beats: [
    { on: 'start', after: 0.8, say: "There's something I haven't said." },
    { on: 'start', after: 1.2, look: { at: signe, zoom: 0.22, secs: 3.6 } },
    { on: 'start', after: 6, hint: 'Slide the moon further away, or closer.', until: 'lamp:saltings' },
    { on: 'lamp:saltings', after: 0.8, say: ["I can come closer. I've known how for ten years.", 'The high water gets higher. The low water gets lower.'] },
    { on: by(deep[0], 3), after: 8, hint: 'Bring the moon closer, then move it to the edge of her sky.', until: 'lamp:rock' },
    { on: by(dock, 3), after: 5, hint: 'Bring the moon closer, right over the raft.', until: 'lamp:ledge' },
    { on: 'lamp:ledge', after: 0.7, say: "I've been this close once before." },
    { on: by(G(48, 1), 12), say: ["Ten years ago there was a light on the water. I'd never seen one, so I came down to look.", 'The sea came with me.'] },
    { on: 'lamp:signe', after: 0.05, say: "Her mother's lantern was still in the bow." },
    { on: 'lamp:signe', after: 0.1, look: { at: signe, zoom: 0.7, secs: 7.5 } },
    { on: 'complete', after: 0.3, say: ['Ebba looked up for a long time.', "I'd like to tell you I looked back."] },
    { on: 'complete', after: 9, look: { at: G(13, -3), zoom: 0.03, secs: 60 } },
  ],
  solution: [
    { wait: 4 }, { call: 'saltings' }, { wait: 6 }, { near: 0 }, { until: 'lit:saltings', max: 30 },
    { call: 'rock' }, { wait: 3 }, { moon: ll(-45, -15) }, { near: 1 }, { until: 'lit:rock', max: 40 },
    { call: 'ledge' }, { wait: 5 }, { moon: dock }, { until: 'lit:ledge', max: 30 },
    { call: 'signe' }, { moon: PERCH }, { until: 'lit:signe', max: 60 },
  ],
};
