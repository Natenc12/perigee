import { DEG, V3, angle, clamp, cross, dot, go, lerp, ll, mad, noise3, norm, scale, slerp, smooth, tangent } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import { cellAt } from '../core/grid.ts';
import { by, homestead } from './l01.ts';

// The Wreck — teaches: how near she stands is a second hand on the sea. Once round the world westward:
//   the Saltings   a stone causeway a hand above the sea, and the moon right over it.     further off: the sea hardly minds her
//   the Rock       a bar no ordinary ebb has ever bared.                                 closer, at the edge of the sky: lower lows
//   the Mole       behind a wall above any ordinary flood, with a raft at the foot of it. closer, overhead: higher highs
//   Halfway        a rock out at sea with steps down into the water.                      as near as that night, and at the edge
//   the wreck      from there on the road lies open already. Nothing is asked of anyone but to keep still while she goes, and to say it.
// The reef stands in sight of Ebba's own door. The only road to it is the long way round: Signe's round, though nobody says so.
const home = ll(26, -2), H = homestead(home), WAY = 284;

// The Strand is laid out from the place the moon must stand to bare it: x degrees along (0 = the wreck, eastward), y degrees toward the moon.
const PERCH = ll(76, 170), signe = tangent(ll(6, 44), PERCH), EAST = cross(PERCH, signe);
const G = (x: number, y = 0): V3 => norm(mad(mad(scale(signe, Math.cos(x * DEG) * Math.cos(y * DEG)), EAST, Math.sin(x * DEG) * Math.cos(y * DEG)), PERCH, Math.sin(y * DEG)));
const along = (p: V3) => { const a = Math.atan2(dot(p, EAST), dot(p, signe)) / DEG; return a < -60 ? a + 360 : a; }, aside = (p: V3) => Math.asin(clamp(dot(p, PERCH), -1, 1)) / DEG;
/** Where the mole ends and the sand begins, and where the mole begins. */
const FOOT = 163, HEAD = 199, bend = (x: number) => 3 * Math.sin(x * 0.07 + 0.6) * smooth(4, 28, x) * (1 - smooth(HEAD - 25, HEAD, x)), S = (x: number, y = 0) => G(x, bend(x) + y);
/** The floor of the sea: too deep for any moon at her usual distance, and with her near there is some 20° to spare either way. */
const bed = (x: number) => -0.52 + 0.025 * smooth(100, 60, x);
/** Banks in it, where the anchor lies, and the whale, and between. They dry out first, one after another, and so show the way before it is open; and they drown last: whoever is caught between two lamps by a little too much sea has somewhere to stand. */
const ANCHOR = 136, WHALE = 57, bank = (x: number, y: number) => { let k = 0; for (const c of [154, ANCHOR, 120, 84, WHALE, 31]) k = Math.max(k, Math.exp(-(((x - c) / 5.5) ** 2))); return 0.41 * k * (1 - smooth(2.5, 7, y)); };
/** The reef: a horseshoe round the wreck. Tall on the moon's side, broken toward the house, low toward us, open to the Strand. */
const REEF = 10.4, MOUTH = 54, R = (b: number, d = REEF): V3 => G(d * Math.cos(b * DEG), d * Math.sin(b * DEG));
const reef: PropDef[] = ([['rock_tall', 64, 1.0], ['sea_stack', 84, 0.6], ['sea_stack', 112, 1.0], ['rock_tall', 129, 1.5], ['rock_tall', 152, 1.15], ['sea_stack', 169, 0.55], ['rock_tall', 196, 1.2], ['rock', 208, 1.2], ['rock_flat', 226, 1.2], ['rock_flat', 262, 1.3], ['rock', 300, 0.7]] as const)
  .map(([kind, b, k], i) => ({ kind, at: R(b, REEF + (i % 3) * 0.5), s: k, rot: i * 73, solid: kind === 'sea_stack' ? 1.9 * k : 1.1, v: i % 3 }));

// The Rock: u degrees along the Strand's line (east positive), v toward the perch, from the middle of the cleft that splits it.
const DOCK = HEAD + 15, K = (u: number, v: number) => G(DOCK + u, v), dock = K(0.4, -0.4);
const LEDGE = 1.54, QUAY = 0.98;
/** It ends where the moon over the raft still keeps the sand covered. So she waits on it, dry and beside a flame, until the moon has gone well aside: then the whole road comes up at once. */
const PIER = 176, MOLE = [[HEAD - 1.4, LEDGE], [HEAD - 3, LEDGE], [HEAD - 10, 1.36], [PIER + 3, 1.28], [PIER - 3, 1.28], [PIER - 7, 0.42], [PIER - 11.4, -0.5], [FOOT, -0.52], [FOOT - 5, -0.54]];
const lampB = K(6.6, 7.6), lampC = S(PIER, 2.7), rockShore = K(17, 8.5);

/** The rock at Halfway: the lamp on top, and steps on the side of the road that go down to the sand. */
const HALF = 108, halfway = S(HALF, -16.5), steps = [halfway, S(HALF, -14.4), S(HALF - 0.6, -2.8), S(HALF - 1, 0.5)];
const saltings = ll(36, -62), toHome = 100, toRock = 219, S0 = (b: number, d: number) => go(saltings, b, d), lampA = S0(toHome - 34, 6);
const way = [H.at(WAY, 11.4), H.at(WAY, 15.5), H.at(WAY, 19), H.at(WAY + 2, 27), S0(toHome, 14), S0(toHome, 9)];
const deep = [S0(toRock, 9), S0(toRock, 13), go(slerp(saltings, rockShore, 0.5), 300, 2.5), K(23, 11), rockShore, K(12, 5)];

const TEN = "Ten years ago there was a light on the water. I'd never seen one, so I came down to look.";
/** Four of them burn, and the bay is empty from her end of it to the wreck. */
const BARE = (w: World) => w.litCount > 3 && [92, 76, 60, 44, 28, 14].every((x) => w.wetAt(cellAt(S(x))) < 0.12);
/** …and she is down there without a light. */
const DARK = (w: World) => w.litCount > 3 && !w.complete && !w.walkers[0].flame;

export const L06: LevelDef = {
  id: 'the-wreck', n: 6, title: 'The Wreck', year: 'Ebba is seventeen', palette: 'wreck', seed: 42, floor: { h: -1.5, amp: 0.3 },
  terrain(t) {
    H.terrain(t);
    t.custom(home, 14, (p, h) => h + 0.4 * (1 - smooth(3, 13, angle(p, home) / DEG))); // the house stands higher than it used to need to
    // The Saltings: marsh, a hand above the sea, and one dry knoll.
    t.land(saltings, 14, 0.56, { edge: 6, top: 0.55, wobble: 2.4 }).pad(S0(300, 6), 3, 1.5, { edge: 6 }).pad(lampA, 1.6, 0.8, { edge: 1.4, path: 0.7 });
    t.road(way, 3.4, [1.36, 0.7, 0.3, 0.3, 0.3, 0.46], { edge: 1.1, stone: 0.9, paint: 0.3 });
    // The bar to the Rock.
    t.bar(deep.slice(0, 5), 5, [0.4, -0.52, -0.52, -0.52, 0.5], { edge: 4 });
    // The Strand. Broad flats, narrow necks, hollows that keep a little water.
    t.custom(G(FOOT / 2), 180, (p, h) => {
      const y0 = aside(p); if (Math.abs(y0) > 26) return h; const x = along(p); if (x < -20 || x > FOOT + 22) return h;
      const n = 0.7 * noise3(p[0] * 3.1, p[1] * 3.1 + 7, p[2] * 3.1) + 0.45 * noise3(p[0] * 7, p[1] * 7 + 7, p[2] * 7), y = Math.abs(y0 - bend(x));
      const w = 6 + 5 * n + 4 * (1 - smooth(6, 22, x)), over = Math.max(x - FOOT - 2, 1 - x, 0), a = Math.hypot(y, over * 0.9) + 0.6 * noise3(p[0] * 19, p[1] * 19, p[2] * 19);
      const m = 1 - smooth(w, w + 7.5, a); if (m <= 0) return h;
      const hollow = 0.16 * smooth(0.12, 0.6, noise3(p[0] * 9, p[1] * 9, p[2] * 9 + 11)) * smooth(2.4, 4.4, y);
      return Math.max(h, lerp(h, bed(x) + bank(x, y) - hollow + 0.02 * noise3(p[0] * 17, p[1] * 17, p[2] * 17), m));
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
    t.pad(S(PIER, 1.9), 2.9, 1.28, { edge: 0.8, stone: 1 }).pad(lampB, 1.8, 1.3, { edge: 2.8, path: 0.7 });
    // Halfway. Whoever the sea catches out on the Strand has somewhere to swim to, and once its lamp burns there is fire here too.
    t.land(halfway, 6.6, 1.85, { edge: 6, top: 0.4, wobble: 1.2 }).pad(halfway, 1.7, 1.58, { edge: 1.6 }).road(steps, 2.8, [1.58, 1.58, -0.5, -0.52], { edge: 0.9, stone: 1, paint: 0.25 });
  },
  moon: { at: ll(32, -31), range: [0, 1], speed: 0.6 }, hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'youth', speed: 1.85 }],
  rafts: [{ id: 'raft', name: 'Raft', at: K(0.4, -2.8), to: K(0.4, 2), r: 2.05 },
    // The other one lies outside the reef and asks for nothing. The nearest dry land to the wreck is Ebba's own shore, and from there the whole round would have to be walked again: whoever loses her here at the very last is given something that floats.
    { id: 'landing', name: 'Landing', at: S(21.5, 5), to: S(21.5, 8), r: 1.6 }],
  // None of them can be put out: tonight it is enough that the sea comes up round their feet. Hers is kept for last: whatever has been lit in whatever order, it ends there.
  lamps: [{ id: 'saltings', name: 'Marsh lamp', at: lampA, h: 3 }, { id: 'rock', name: 'Quay lamp', at: lampB, h: 3 }, { id: 'mole', name: 'Pier lamp', at: lampC, h: 3 }, { id: 'halfway', name: 'Rock lamp', at: halfway, h: 3 }, { id: 'signe', name: 'Reef lamp', at: signe, kind: 'shrine', h: 9, last: true }],
  camera: { at: ll(38, 12), zoom: 0 }, // the shell looks from 36° south of this: her door in the middle, the first lamp on one side of it and the reef on the other. All of the story is in that picture, so the eye need not go anywhere
  closing: { moon: true, yaw: 0, tilt: 34, first: { moon: true, yaw: 180, tilt: 44, zoom: 1.9, secs: 12.6 } }, // her face in the light of the lamp, while she looks up; then round behind her, to what she is looking at: from high enough that the moon stands clear of the world. (She may have come over the bared sea with the moon at either pole of it: both are counted from there)
  props: [
    ...H.props,
    // the Saltings: summer grazing, if you count the tides
    { kind: 'hut', at: S0(300, 6), rot: toHome, solid: 1.8 }, { kind: 'scarecrow', at: S0(250, 6), rot: 60 }, { kind: 'stone_wall', at: S0(318, 8.6), rot: 50 }, { kind: 'stone_wall', at: S0(280, 9), rot: 12 },
    ...[[262, 8], [240, 7.4], [246, 9], [330, 6.4], [20, 7]].map(([b, d], i): PropDef => ({ kind: 'sheep', at: S0(b, d), rot: i * 97, v: i % 2 })), ...[[140, 9], [150, 10.4], [128, 10.6], [60, 11], [48, 10], [190, 10.5]].map(([b, d]): PropDef => ({ kind: 'reeds', at: S0(b, d) })),
    { kind: 'gatepost', at: go(way[5], 10, 2.3) }, { kind: 'gatepost', at: go(way[5], 190, 2.3) },
    // the Rock: the quay, and the Ledge over it
    { kind: 'boatshed', at: K(13.4, 2), rot: K(4, 1), solid: 2.1 }, { kind: 'crate', at: K(8.4, 1.6), rot: 20, solid: 0.5 }, { kind: 'barrel', at: K(7.4, 3.4), solid: 0.5 }, { kind: 'mooring_post', at: K(3.7, 3.8), s: 1.3 }, { kind: 'mooring_post', at: K(3.7, -4.6), s: 1.3 },
    { kind: 'pine_bent', at: K(-13.4, 4.4), rot: 60, solid: 0.8 }, { kind: 'cairn', at: K(-8, 0.5), s: 1.2, solid: 0.9 }, { kind: 'bench', at: K(-9.8, -2.6), rot: S(140) },
    // the mole, and what is left of the longer one it used to be, going on out over the sand
    { kind: 'gatepost', at: S(HEAD - 3, 2.1), solid: 0.3 }, { kind: 'gatepost', at: S(HEAD - 3, -2.1), solid: 0.3 },
    ...[159, 154, 147, 139].map((x, i): PropDef => ({ kind: 'pillar', at: S(x, i % 2 ? 2.4 : -2.4), s: [0.9, 0.75, 0.8, 0.55][i], rot: i * 50, v: i % 2, solid: 0.35 })),
    // the Strand
    { kind: 'anchor', at: S(ANCHOR, 3.2), rot: S(150, 9), s: 2.1, solid: 0.9 }, ...[[131, 5], [128, -4], [126, 3], [124, 6.5], [122, -5.5], [120, 4], [118, -3], [117, 7], [114, 4.6], [111, 5.6]].map(([x, y], i): PropDef => ({ kind: 'kelp', at: S(x, y), s: 1.2 + 0.25 * (i % 3), v: i % 2, rot: i * 61 })),
    { kind: 'rock_flat', at: S(95, 5), s: 1.3 }, { kind: 'buoy', at: S(82, -3.6), rot: 140, s: 1.2 }, { kind: 'shell', at: S(74, 2), s: 1.4 }, { kind: 'whale_bones', at: S(WHALE, 0.4), rot: S(90), s: 1.75 }, { kind: 'crab', at: S(48, 2.4), rot: 30, s: 1.3 },
    { kind: 'barrel', at: S(38, 2.8), rot: 40 }, { kind: 'crate', at: S(31, -2.8), rot: 70 }, { kind: 'driftwood', at: S(24, -2.6), rot: 100 },
    // Halfway: somebody used to tie up here
    { kind: 'pine_bent', at: go(halfway, 205, 3.4), rot: 60, solid: 0.8 }, { kind: 'mooring_post', at: S(HALF + 2.3, -7.6), s: 1.3 },
    // the reef
    ...reef, { kind: 'wreck', at: G(-4.7, -2.9), rot: G(20, 6), s: 1.35, solid: 1.9 }, { kind: 'kelp', at: R(160, 7.6), v: 1 }, { kind: 'kelp', at: R(188, 8), s: 1.2 }, { kind: 'driftwood', at: G(3.4, -5.6), rot: 60, v: 1 }, { kind: 'crab', at: G(11.5, 2.6), rot: 200 }, { kind: 'shell', at: G(1.8, 2.8) },
  ],
  beats: [
    { on: 'start', after: 0.8, say: "There's something I haven't said." },
    { on: 'start', after: 6, when: (w) => Math.abs(w.moon.nearTarget - 0.5) < 0.05 /* (not for somebody who has found it) */, hint: 'Use the scale on the right to send the moon away, or bring it closer.', until: 'near|lamp:saltings' },
    { on: 'call:saltings', after: 13, unless: 'lamp:saltings', hint: 'Send the moon further away. The sea lies flatter then.', until: 'lamp:saltings' },
    { on: 'event:saving', after: 0.4, every: 40, say: 'Not there. Not yet.' },
    { on: 'lamp:saltings', after: 0.8, unless: 'lamp:rock|lamp:mole|lamp:halfway', say: ["I can come closer. I've known how for ten years.", 'The high water gets higher. The low water gets lower.'] },
    // Prompts only for somebody who has had time to try, and has been sent to that very lamp; and none of them outstays its reading.
    { on: 'call:rock', after: 17, unless: 'lamp:rock', hint: 'Bring the moon closer, and the dashed ring over her road.', until: 'near|lamp:rock|seconds:12' },
    { on: 'call:rock', after: 38, unless: 'lamp:rock', hint: 'Drag the moon until the dashed ring lies over her road.', until: 'moved|lamp:rock|seconds:9' },
    { on: by(K(0.4, -2.8), 2), after: 14, unless: 'lamp:mole|call:halfway', hint: 'Drag the moon right over her, and keep it close.', until: 'moved|lamp:mole|seconds:12' }, // she is on the raft by then
    { on: 'lamp:mole', after: 0.7, say: "I've been this close once before." },
    // The next one is a rock on the dark side: the eye goes there by the road she will have to take.
    { on: 'lamp:mole', after: 4.2, unless: 'call:halfway|lamp:halfway', look: { at: S(HALF, -11), zoom: 0.3, secs: 4 } },
    // Said as she sets out from the end of the mole, and not when she is asked: lit in another order, she may still have the raft to ride, and that wants the moon overhead.
    { on: by(S(168), 3), after: 0.3, unless: 'near:halfway', say: 'As close as I can come. But well to one side of her, this time.' },
    { on: 'call:halfway', after: 34, unless: 'lamp:halfway', hint: 'Drag the moon until the dashed ring lies over her road.', until: 'moved|lamp:halfway|seconds:9' },
    // Now the bay lies empty, and there it is. From half way between them: her at the one end of the sands and the wreck at the other, and nothing on the road; and there it is told, whether she has been sent or not.
    { on: 'time:1', after: 0.9, when: BARE, unless: 'lamp:signe', look: { at: S(58, -5), zoom: 0.2, secs: 13 } },
    { on: 'time:1', after: 2.2, when: BARE, unless: 'lamp:signe', once: 'ten', say: TEN },
    // The rest of it when she is down there. (And all of it, if it has not been said.)
    { on: by(S(93), 10.5), once: 'ten', say: TEN }, { on: by(S(93), 10.5), after: 0.4, say: 'The sea came with me.' },
    // If the sea takes her light on this road. (What is to be done about it is said in every chapter.)
    { on: 'time:1', after: 0.8, when: DARK, say: 'Not again.' },
    { on: by(S(44), 9), look: { at: G(2, 0), zoom: 0.5, secs: 7 } },
    { on: 'lamp:signe', after: 0.6, say: "Her mother's lantern was still in the bow." },
    // …and then nobody says anything for a while.
    { on: 'complete', after: 6.6, say: 'Ebba looked up for a long time.' },
    { on: 'complete', after: 15.4, say: "I'd like to tell you I looked back." },
  ],
  solution: [
    { wait: 4 }, { call: 'saltings' }, { wait: 6 }, { near: 0 }, { until: 'lit:saltings', max: 30 },
    { call: 'rock' }, { wait: 3 }, { moon: ll(-45, -15) }, { near: 1 }, { until: 'lit:rock', max: 40 },
    { call: 'mole' }, { wait: 5 }, { moon: dock }, { until: 'lit:mole', max: 30 },
    { call: 'halfway' }, { wait: 3 }, { moon: PERCH }, { until: 'lit:halfway', max: 50 },
    { call: 'signe' }, { until: 'lit:signe', max: 60 },
  ],
};
