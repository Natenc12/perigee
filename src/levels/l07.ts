import { DEG, V3, angle, cross, dot, go, lerp, ll, noise3, norm, slerp, smooth, turnToward } from '../core/math.ts';
import type { LevelDef, PropDef } from '../sim/types.ts';
import { Terrain, polyline } from '../sim/terrain.ts';
import { by, homestead, trail } from './l01.ts';

const home = ll(24, 0), H = homestead(home);
// The Rigg: a high back of rock running out from the house to a headland. No way down to the water anywhere along it.
const rigg = [H.at(118, 7), H.at(113, 20), H.at(114, 34), H.at(121, 48), H.at(130, 60)], tip = rigg[4], riggH = [1.5, 1.74, 1.78, 1.78, 1.78];
const RIGG = polyline(rigg, riggH);
// The Pan: his pool, in the sand under the headland.
const pan = go(tip, 252, 16.5), panLamp = go(tip, 262, 3.2);
// The Needle, and the two that stand with it.
const needle = ll(-13, -42);
// The Holm: a meadow, some nights.
const holm = ll(-17, -112), HX = go(holm, 74, 90);
// The Kettle. (x toward the gate, y to the left of it, degrees)
const kettle = ll(12, 172), GATE = 98;
const KX = go(kettle, GATE, 90), KY = go(kettle, GATE - 90, 90), K = (x: number, y: number): V3 => go(go(kettle, GATE, x), GATE - 90, y);
const kLamp = K(-13.3, 1.4);

/** On the Rigg: t of the way from one post to the next, o degrees to the right of the path. */
const R = (i: number, t: number, o = 0): V3 => { const c = slerp(rigg[i], rigg[i + 1], t); return turnToward(c, norm(cross(rigg[i + 1], c)), o * DEG); };

/** A rock with sheer sides: no cell is ever half way up. */
const crag = (t: Terrain, c: V3, r: number, h: number, wob = 0.9) => t.custom(c, r + 2, (p, g, pt) => { const a = angle(p, c) / DEG + wob * noise3(p[0] * 9, p[1] * 9, p[2] * 9 + 4); if (a > r) return g; pt[1] = Math.max(pt[1], 0.5 * smooth(r - 1.2, r - 0.4, a)); return Math.max(g, h); });

/** A tapering stack of basalt, steep enough that nothing stands on it but gulls. */
const spire = (t: Terrain, c: V3, r: number, h: number) => t.custom(c, r + 1.5, (p, g, pt) => {
  const a = angle(p, c) / DEG + 0.4 * noise3(p[0] * 6, p[1] * 6, p[2] * 6 + 2); if (a > r) return g > 0.5 && a < r + 2 ? g + 0.55 * (r + 2 - a) : g; pt[1] = 0.42; // scree at the foot of it, where it stands on rock
  return Math.max(g, 2, lerp(h, 2, Math.pow(a / r, 1.2)) + 0.4 * noise3(p[0] * 21, p[1] * 21, p[2] * 21));
});

export const L07: LevelDef = {
  id: 'the-whale', n: 7, title: 'The Whale', year: 'Ebba is thirty', palette: 'whale', seed: 49,
  terrain(t) {
    H.terrain(t);
    t.custom(H.at(176, 27), 13, (p, h) => Math.min(h, lerp(-1.3, h, smooth(8.6, 12.4, angle(p, H.at(176, 27)) / DEG + 0.8 * noise3(p[0] * 6, p[1] * 6, p[2] * 6))))); // deep water off the jetty: he can come right in
    // The Strand: ribbed sand a hand under the mean sea, his pool in the middle of it, a gully scoured along the foot of the rock.
    t.custom(pan, 28, (p, h) => {
      const r = angle(p, pan) / DEG, a = r + 2.2 * noise3(p[0] * 5, p[1] * 5 + 2, p[2] * 5), g = Math.min(RIGG.near(p).d - 2.7, angle(p, tip) / DEG - 6);
      const sand = -0.12 + 0.03 * Math.sin(dot(p, KX) * 70 + 4 * noise3(p[0] * 4, p[1] * 4, p[2] * 4)), bank = lerp(sand, -1.5, Math.max(smooth(14, 21, a), 1 - smooth(1.2, 4.6, g)));
      return Math.min(Math.max(h, bank), lerp(-0.38, 9, smooth(5.4, 7.8, r)));
    });
    t.custom(RIGG.c, RIGG.r + 12, (p, h, pt) => {
      const q = RIGG.near(p), d = Math.min(q.d - 2.7, angle(p, tip) / DEG - 6) + 0.9 * noise3(p[0] * 8, p[1] * 8, p[2] * 8);
      // Near the house it comes down in screes, not cliffs; where they stop, the sea has dug along the foot of it.
      if (d > 0) return angle(p, home) / DEG + 1.2 * noise3(p[0] * 5, p[1] * 5, p[2] * 5 + 9) < 20.6 ? Math.max(h, q.h - 0.42 * d) : lerp(Math.min(h, -0.75), h, smooth(1.4, 4.6, d));
      pt[1] = Math.max(pt[1], 0.45 * smooth(-1.4, -0.4, d)); return Math.max(h, q.h);
    });
    trail(t, [go(H.house, 158, 3), H.at(120, 6), ...rigg.slice(1, 4), go(tip, 300, 4), panLamp], 0.7, 0.6);
    // The Needle: a spire, two broken ones behind it, and one flat step a person could stand on.
    crag(t, needle, 4.6, 0.92); spire(t, go(needle, 315, 5.4), 3.6, 4.4); spire(t, go(needle, 282, 10.5), 2.8, 3.1); spire(t, go(needle, 338, 11.5), 2, 2.4);
    // The Holm: a salt meadow, awash whenever I am near; one green mound that isn't, and a low dyke round it, with a creek at either end to let the sea in and out.
    t.custom(holm, 27, (p, h, pt) => {
      const a = angle(p, holm) / DEG, n = noise3(p[0] * 6 + 3, p[1] * 6, p[2] * 6), e = a - 3.4 * Math.max(0, noise3(p[0] * 4 + 8, p[1] * 4, p[2] * 4) + 0.1) - 0.5 * n;
      if (e > 15) return Math.max(h, lerp(-0.75, -1.5, smooth(15, 17, e)));
      pt[0] = Math.max(pt[0], 0.5 * smooth(12.2, 12.9, e) * (1 - smooth(13.7, 14.4, e)));
      const creek = Math.abs(Math.asin(dot(p, HX))) / DEG + 0.6 * n, lea = 0.44 + 0.016 * Math.min(creek, 11), ground = lerp(lerp(0.26, lea, smooth(0.9, 2.6, creek)), lea, 1 - smooth(5.6, 8, a)); // it falls toward the creek, or it would never dry
      return Math.max(h, ground + 0.54 * (1 - smooth(2.4, 6.2, a)) + 0.4 * smooth(9.8, 12.6, e) * smooth(2.2, 4.4, creek));
    });
    // The Kettle: the rim of something that went out a long time ago, in steps, high behind the lamp and low toward the south.
    // One notch in it, a hand under the mean sea; deep water inside the notch, wall to wall; then shingle, then the lamp on its mound.
    t.custom(kettle, 34, (p, h, pt) => {
      if (dot(p, kettle) < 0.5) return h;
      const x = Math.asin(dot(p, KX)) / DEG, y = Math.asin(dot(p, KY)) / DEG, n = noise3(p[0] * 7, p[1] * 7, p[2] * 7 + 6);
      const cx = Math.max(-12.5, Math.min(4, x)), dx = x - cx, dy = y - 0.08 * (5 - cx), d = Math.hypot(dx, dy) + 0.4 * n; if (d > 13.5) return h;
      const run = dy >= 0 ? cx - dx : 40 - cx + dx, i = Math.floor(run / 2.7 + 0.42 * Math.sin(run * 0.8)), rib = i & 1;
      const top = lerp(1.66, 2.3, smooth(-7, 7, y - 0.35 * x)) + rib * (0.52 + 0.12 * Math.sin(i * 1.7)) + 0.12 * Math.max(0, Math.sin(i * 0.9)), lip = 11.9 - 0.5 * rib, foot = lip - lerp(1.2, 3.1, smooth(1.9, 2.4, top));
      const notch = x > 6.5 ? smooth(4.4, 5.6, Math.abs(y)) : 1;
      const shingle = lerp(lerp(0.44, 0.3, smooth(-11, 0, x)), 1, 1 - smooth(1.2, 5.6, angle(p, kLamp) / DEG)), floor = lerp(shingle, -1.15, smooth(-0.6, 1.2, x + 0.4 * n));
      pt[1] = Math.max(pt[1], 0.45 * smooth(9, 10.4, d) * notch);
      if (notch < 1) { const sill = lerp(floor, -0.13, smooth(11.4, 14, x)); return lerp(d > 10 && x > 15.6 ? Math.min(h, sill) : sill, top, notch * smooth(8, 11, d)); }
      return lerp(floor, top, smooth(foot, lip, d));
    });
  },
  pools: [{ at: pan, r: 7.6, level: -0.1 }, { at: K(6.5, 0), r: 8, level: -0.12 }, ...[holm, K(-9, 0)].map((at) => ({ at, r: 20, level: -9 })) /* dry: only tells the undergrowth that no tree stands this much salt */],
  moon: { at: ll(4, 102) },
  hearth: H.hearth, walkers: [{ id: 'ebba', at: H.door, age: 'woman' }],
  whales: [{ id: 'whale', at: pan, heading: go(pan, 120, 20) }],
  lamps: [{ id: 'pan', at: panLamp, h: 3 }, { id: 'needle', at: go(needle, 160, 1.7), h: 3 }, { id: 'holm', at: go(holm, 90, 1.5), h: 3 }, { id: 'kettle', at: kLamp, kind: 'stone', h: 3 }],
  camera: { at: ll(34, 18), zoom: 0 },
  props: [
    ...H.props, { kind: 'bench', at: H.at(224, 4.4), rot: 200 }, { kind: 'cat', at: H.at(222, 5.6), rot: 170, s: 1.4 },
    // the Rigg: everything on it has been leaned on by the same wind
    { kind: 'pine_bent', at: R(0, 0.75, 1.9), rot: 75, s: 0.85, v: 1 }, { kind: 'pine_bent', at: R(1, 0.12, -2), rot: 70, s: 1.05 }, { kind: 'pine_bent', at: R(1, 0.3, 2), rot: 80, s: 0.75, v: 1 }, { kind: 'pine_bent', at: R(2, 0.55, -1.9), rot: 72, s: 0.9 },
    { kind: 'fence', at: R(1, 0.55, 1.9), rot: R(1, 0.55, 9) }, { kind: 'fence', at: R(1, 0.84, 1.9), rot: R(1, 0.84, 9) }, { kind: 'standing_stone', at: R(2, 0.06, -1.8), rot: 30, s: 0.9 }, { kind: 'cairn', at: R(2, 0.94, 2), s: 0.8 },
    { kind: 'hut', at: go(tip, 36, 3.4), rot: 215, solid: 1.8 }, { kind: 'net_rack', at: go(tip, 78, 4), rot: 350, solid: 0.7 }, { kind: 'barrel', at: go(tip, 2, 3.2), solid: 0.4 }, { kind: 'bench', at: go(tip, 236, 4), rot: 250 }, { kind: 'gull', at: go(tip, 206, 4.8), rot: 230, s: 1.3 },
    // the Strand: what became of the last one
    { kind: 'whale_bones', at: go(pan, 200, 10.6), rot: 120, s: 1.35 }, { kind: 'driftwood', at: go(pan, 330, 10), rot: 40 }, { kind: 'crab', at: go(pan, 150, 9.4), rot: 80, s: 1.3 }, { kind: 'shell', at: go(pan, 174, 10), s: 1.4 }, { kind: 'kelp', at: go(pan, 262, 11), v: 1 }, { kind: 'kelp', at: go(pan, 276, 11.6), rot: 50 },
    // the Needle
    { kind: 'gull', at: go(needle, 40, 3.2), rot: 70, s: 1.4 }, { kind: 'gull', at: go(needle, 62, 2.4), rot: 120, s: 1.3 }, { kind: 'mooring_post', at: go(needle, 100, 3.4), s: 1.2 },
    // the Holm: somebody's summer grazing, and the mound they built for when it isn't
    ...[[250, 3.4], [300, 3.2], [342, 3.6], [215, 3.6], [20, 3.8]].map(([b, d], i): PropDef => ({ kind: 'sheep', at: go(holm, b, d), rot: 60 + i * 97, v: i % 2 })), { kind: 'gatepost', at: go(holm, 355, 11.6), s: 1.1 }, { kind: 'gatepost', at: go(holm, 333, 11.6), s: 1.1 },
    { kind: 'fence', at: go(holm, 128, 8), rot: 128 }, { kind: 'fence', at: go(holm, 140, 8.4), rot: 146 }, { kind: 'driftwood', at: go(holm, 322, 9), rot: 80, v: 1 }, { kind: 'scarecrow', at: go(holm, 186, 7.6), rot: 200 },
    // the Kettle: nobody's, until the lamp
    { kind: 'cairn', at: K(-10.2, -4.8), solid: 0.6 }, { kind: 'pillar', at: K(-6.2, 4.6), s: 0.8, solid: 0.5 }, { kind: 'rowboat_old', at: K(-5.4, -4.6), rot: 30, solid: 1.4 }, { kind: 'kelp', at: K(-1.8, 3.4) }, { kind: 'kelp', at: K(-2, -3.6), v: 1 }, { kind: 'anchor', at: K(-3, -1.6), rot: 70, solid: 0.6 },
    // nobody lives here
    { kind: 'buoy', at: ll(-14, 76), rot: 30, s: 1.2 },
  ],
  beats: [
    { on: 'start', after: 0.8, say: ['I kept my distance for some years. It was better for everybody.', 'Then I left in a hurry one night, and the water went out from under him.'] },
    { on: 'start', after: 6.4, look: { at: 'whale', zoom: 0.45, secs: 5.5 } },
    { on: 'start', after: 9, hint: 'Tap the lamp above the pool.', until: 'lamp:pan' },
    { on: 'lamp:pan', after: 1.6, hint: 'Bring the moon over the whale.', until: 'event:freed' },
    { on: 'event:freed', after: 0.4, say: 'Go on. Go on, go on.' },
    { on: 'event:freed', after: 5, hint: 'He swims to the water beneath the moon. Lead him to a beach, and tap him.', until: 'boarded' },
    { on: 'boarded', after: 1, say: "He follows me. They all do. I'd never had anywhere to lead one before." },
    { on: 'boarded', after: 8, hint: 'Tap a lamp. She steps off when he passes close to it.', until: 'event:alight' },
    { on: by(holm, 17), after: 4, say: "If I stand over it there's nothing to step off onto. I have to be on my way somewhere else." },
    { on: by(K(6.5, 0), 6), after: 0.6, say: "I left him in a hurry once. This time it's on purpose." },
    { on: 'complete', after: 0.6, say: 'He came back every winter to be scratched.' },
    { on: 'complete', after: 1, look: { at: 'whale', zoom: 0.4, secs: 60 } },
  ],
  solution: [
    { wait: 3 }, { call: 'pan', wait: 25 }, { moon: pan, settle: 1 }, { until: 'free:whale', max: 12 }, { call: 'whale' }, { wait: 3 }, { moon: ll(-22, 5), settle: 2 }, { moon: ll(0, 2), settle: 2 }, { until: 'aboard:ebba', max: 30 }, { wait: 5 },
    { call: 'needle' }, { moon: go(needle, 60, 8) }, { until: 'lit:needle', max: 30 }, { call: 'whale' }, { until: 'aboard:ebba', max: 30 },
    { call: 'holm' }, { moon: ll(-20, -156), settle: 1 }, { until: 'lit:holm', max: 35 }, { call: 'whale' }, { wait: 3 }, { moon: go(holm, 270, 28), settle: 3 }, { moon: go(holm, 270, 14), settle: 3 }, { until: 'aboard:ebba', max: 30 },
    { call: 'kettle' }, { moon: K(34, 0), settle: 4 }, { moon: K(18, 0), settle: 4 }, { moon: K(5, 0), settle: 5 }, { moon: K(-50, 0) }, { until: 'lit:kettle', max: 30 },
  ],
};
