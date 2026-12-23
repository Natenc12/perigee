// The score. One tune, written for one life.
//
// EBBA'S THEME — eight bars of three. Every bar is short–long or long–short (an oar stroke, a swell coming in and going out) until the seventh,
//   which simply walks down the beach. It climbs D–E–F#–A–B, hesitates, goes back for the low D, and reaches — but the top of the tide is a C natural:
//   the note that isn't in the scale you were hoping for, one step short of home. For twelve chapters nobody in this game sings the octave,
//   and there is no leading note (C#) anywhere. In the thirteenth the moon lets go, and the C finally goes up instead of down.
// SIGNE'S MOTIF — D A C B: a call across water that goes out, up, and sinks back. It is already inside the theme (bars 5–6), where you don't notice it.
//   It is hidden in the inner voices of chapters 1–5, played plainly by one viol in 6, drives the storm in 12, and comes home in 13 as D A C# D.
// FLORA'S TUNE — all quick feet where the theme stands still. A lullaby on its own in chapter 8; in chapter 11 you find out it was a duet.
import { augment, figure, harmony, held, join, later, part, retime, type Ev, type Part, type Voicing } from './notation.ts';

export type InstName = 'piano' | 'harp' | 'kantele' | 'box' | 'celesta' | 'glass' | 'drum' | 'spicc' | 'bell' | 'foghorn' | 'viol' | 'key' | 'bass' | 'horn' | 'reed' | 'strings' | 'halo';
export interface LayerDef {
  /** 0 = always there; n = arrives with the nth voice, voices being shared out over however many lamps the chapter has */ v: number;
  inst: InstName; part: string; /** dB */ g: number; pan?: number; /** reverb send, dB relative to the dry sound */ wet?: number; oct?: number;
  /** extra beats a struck note may ring */ ring?: number; /** only while this voice is NOT yet there: a sketch of what is coming */ until?: number;
  /** ending: comes in once the moon has let go this much */ at?: number; /** timing looseness, ms */ hum?: number;
}
export interface Section { bars: number; h: Voicing[][]; parts: Record<string, Part>; /** bar length factors */ pace?: number[]; dyn?: number[] }
export interface Song {
  id: string; /** semitones from D */ key: number; /** quarter notes per minute */ bpm: number; beats: number; /** beats: smallest step things may be quantised to */ grid: number;
  form: string[]; /** where a newly lit lamp makes the tune begin again */ entry: string[]; fin: string[]; rest: string; sections: Record<string, Section>; layers: LayerDef[]; voices: number;
  /** overall trim, dB */ trim?: number;
}

type P = string | Part;
const sec = (beats: number, h: Voicing[][], parts: Record<string, P>, { tacet, ...o }: { pace?: number[]; dyn?: number[]; /** parts that sit this one out */ tacet?: string } = {}): Section => {
  const out = tacet?.split(' ') ?? [], q: Record<string, Part> = {}; for (const [k, p] of Object.entries(parts)) { if (out.includes(k)) continue; q[k] = typeof p === 'string' ? part(p, beats) : p; if (q[k].length !== h.length) throw new Error(`${k}: ${q[k].length} bars against ${h.length}`); }
  return { bars: h.length, h, parts: q, ...o };
};
const ARC = [0.88, 0.94, 1, 0.95, 1, 1.08, 0.98, 0.86];

// ================================================================= the material, in D, in three
export const THEME = 'A3q D4h~ | E4h F#4q~ | A4q B4h~ | A4h F#4q | D4q A4h~ | C5h B4q~ | A4q~ F#4q~ E4q~ | D4h.';
/** the same, with somebody's fingers in it */
const THEME_2 = 'A3q D4q.~ C4e | E4q.~ D4e F#4q~ | A4q B4q.~ A4e~ | A4h F#4e~ E4e | D4q A4h~ | C5q. A4e B4q~ | A4e~ G4e~ F#4q~ E4q~ | D4h.';
export const THEME_B = 'G4q.~ A4e~ B4q~ | A4h F#4q | G4q.~ F#4e~ E4q~ | F#4h D4q | E4q.~ F#4e~ G4q~ | B4h. | A4q~ G4q~ F#4q~ | E4h.';
/** the tide lets go: C# at last, and the octave */
export const THEME_HOME = 'A3q D4h~ | E4h F#4q~ | A4q B4h~ | A4h F#4q | D4q A4h~ | C#5q D5h~ | A4q~ F#4q~ E4q~ | D4h.';
export const THEME_DOR = 'A3q D4h~ | E4h F4q~ | A4q B4h~ | A4h F4q | D4q A4h~ | C5h B4q~ | A4q~ F4q~ E4q~ | D4h.';
const THEME_DOR_B = 'G4q.~ A4e~ B4q~ | A4h F4q | G4q.~ F4e~ E4q~ | F4h D4q | E4q.~ F4e~ G4q~ | B4h. | A4q~ G4q~ F4q~ | E4h.';
export const THEME_AEOL = 'A3q D4h~ | E4h F4q~ | A4q Bb4h~ | A4h F4q | D4q A4h~ | C5h Bb4q~ | A4q~ F4q~ E4q~ | D4h.';
export const FLORA = 'F#5q.~ E5e~ D5q | B4e D5e B4q A4q | D5h G5q~ | F#5q~ E5q~ D5q | G5h~ F#5e~ E5e~ | E5h D5q~ | D5q.~ B4e~ A4q~ | A4h.';
export const FLORA_B = "D5h. | F#5e E5e D5q A4q | B4h E5q | D5e C5e B4h | E5h D5q~ | D5e E5e G5h~ | E5h D5q | E5q D5e C5e B4q";
/** the voice underneath: falls when the theme rises */
const ALTO = 'F#4h~ E4q~ | D4h. | B3h~ D4q~ | D4h A3q | G3h~ B3q | E4h~ D4q | D4h~ C4q~ | A3h.';
const ALTO_B = 'D4h.~ | D4h A3q | B3h. | D4h B3q | G3h~ C4q~ | D4h. | C4h~ A3q | C4h~ A3q';
const BONES = 'A4h. | rh. | A4h. | rh. | D4h. | C5h. | rh. | D4h.';

const h3 = (s: string) => harmony(s, 3);
const D = 'D3 A3 D4 F#4 A4', G = 'G2 B3 D4 G4 B4', DF = 'F#2 A3 D4 F#4 A4', C = 'C3 C4 E4 G4 C5', GB = 'B2 B3 D4 G4 B4', AS = 'A2 A3 E4 A4 D5', EM = 'E3 B3 D4 G4 B4', BM = 'B2 A3 D4 F#4 B4';
const HA = h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | ${C} ; ${GB} @2 | ${G} ; ${AS} @2 | ${D}`);
const HB = h3(`${G} | ${DF} | E3 B3 E4 G4 B4 | B2 B3 D4 F#4 B4 | ${C} | ${GB} | A2 C4 E4 G4 C5 ; A2 A3 D4 F#4 A4 @2 | ${AS}`);
/** Signe walks through here: D, A, C, B in the middle of the texture. */
const HL = h3(`${D} | ${DF} | ${C} | ${GB} | ${EM} | ${C} | ${AS} | ${AS}`);
const SIGNE_3 = 'D4h.~ | A4h.~ | C5h.~ | B4h. | G4h. | E4h. | C4h E4q | E4h.';
const HREST = h3(`${D} | ${D} | D3 B3 D4 G4 B4 | ${D}`);
const RIT = [1, 1, 1, 1.01, 1.03, 1.06, 1.14, 1.3, 1.3, 1.4];
const HFIN = h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | ${C} ; ${GB} @2 | ${G} ; ${AS} @2 | ${D} | ${D} | ${D}`);
/** Append `n` bars that hold the last note of a melody. */
const hold = (p: P, n: number, beats = 3): Part => { const q = typeof p === 'string' ? part(p, beats) : p.map((b) => b.slice()); const l = q.length - 1, e = q[l][q[l].length - 1]; if (e) q[l][q[l].length - 1] = { ...e, d: e.d + n * beats }; for (let i = 0; i < n; i++) q.push([]); return q; };
const none = (n: number): Part => Array.from({ length: n }, () => []);

// ================================================================= 1  The Low Road — a music box, seven years old
const LEADS = new Set(['mel', 'alto', 'far', 'flora', 'ebba', 'solo', 'under', 'whale', 'ans', 'line', 'hi', 'box', 'hid', 'signe', 'goon', 'goon2', 'goon3']);
/** Good manners in the accompaniment: whatever holds or ripples underneath leaves out any tone that would rub a semitone against a tune while it sounds. */
const polite = (s: Song): Song => {
  const layers = s.layers.map((l, i) => ({ ...l, part: LEADS.has(l.part) || l.inst === 'drum' ? l.part : l.part + '#' + i })), sections: Song['sections'] = {};
  for (const [n, x] of Object.entries(s.sections)) {
    const parts = { ...x.parts }, lead: { a: number; z: number; m: number }[] = [];
    for (const l of s.layers) if (LEADS.has(l.part)) x.parts[l.part]?.forEach((b, i) => b.forEach((e) => e.m.forEach((m) => lead.push({ a: i * s.beats + e.t, z: i * s.beats + e.t + e.d, m: m + 12 * (l.oct ?? 0) }))));
    s.layers.forEach((l, i) => {
      const p = x.parts[l.part]; if (!p || LEADS.has(l.part) || l.inst === 'drum') return;
      parts[l.part + '#' + i] = p.map((b, bi) => b.map((e) => { const a = bi * s.beats + e.t, z = a + e.d; return { ...e, m: e.m.filter((m) => { const k = m + 12 * (l.oct ?? 0); return !lead.some((q) => { const o = Math.min(z, q.z) - Math.max(a, q.a), d = Math.abs(k - q.m); return ((d === 1 || d === 13) && o > 0.7) || (d === 2 && o > 1.4 && k < 64); }); }) }; }).filter((e) => e.m.length));
    });
    sections[n] = { ...x, parts };
  }
  return { ...s, layers, sections };
};
const s1: Song = (() => {
  const pad = (h: Voicing[][]) => held(h, [1, 2]), waltz = (h: Voicing[][]) => figure(h, ["0q (12)q'- (23)q'=", "0q (23)q'- (12)q'="], 3), spark = (h: Voicing[][]) => figure(h, ['xh 4e- 3e=', 'xq. 3e- 4q='], 3, 1), root = (h: Voicing[][]) => figure(h, ['0h.-', '-'], 3), low = (h: Voicing[][]) => figure(h, '0h.', 3);
  const all = (h: Voicing[][]) => ({ pad: pad(h), waltz: waltz(h), spark: spark(h), root: root(h), low: low(h) });
  return {
    id: 'low-road', trim: 1, key: 0, bpm: 92, beats: 3, grid: 0.5, form: ['A', 'A2', 'B', 'A', 'L'], entry: ['A', 'B'], fin: ['fin'], rest: 'rest', voices: 3,
    sections: {
      A: sec(3, HA, { ...all(HA), mel: THEME, bones: BONES, alto: ALTO }, { dyn: ARC }),
      A2: sec(3, HA, { ...all(HA), mel: THEME_2, bones: 'rh. | E4h. | rh. | A4h. | rh. | C5h B4q | rh. | rh.', alto: ALTO }, { dyn: ARC }),
      B: sec(3, HB, { ...all(HB), mel: THEME_B, bones: 'G4h. | rh. | rh. | F#4h. | rh. | B4h. | rh. | E4h.', alto: ALTO_B }, { dyn: ARC }),
      L: sec(3, HL, { ...all(HL), hid: SIGNE_3, bones: 'rh. | rh. | rh. | rh. | rh. | G4h. | rh. | E4h.', mel: 'rh. | rh. | rh. | D4e= G4e= B4h= | rh. | E4e= G4e= C5h= | rh. | rh.' }, { tacet: 'low' }),
      fin: sec(3, HFIN, { ...all(HFIN), mel: hold(THEME, 2), alto: hold(ALTO, 2), waltz: join(waltz(HA).slice(0, 7), figure(HREST.slice(0, 3), ['0e 1e 2e 3e 4e 5e', '6h.-', '-'], 3)), spark: join(spark(HA).slice(0, 7), none(3)) }, { pace: RIT, dyn: [1, 1, 1.05, 1, 1.05, 1.12, 1.02, 0.9, 0.8, 0.7] }),
      rest: sec(3, HREST, { pad: pad(HREST), root: root(HREST), bones: 'rh. | rh. | rq B4h= | rh.' }, { pace: [1.3, 1.3, 1.3, 1.3] }),
    },
    layers: [
      { v: 0, inst: 'reed', part: 'pad', g: -7, wet: -8 }, { v: 0, inst: 'reed', part: 'hid', g: -8, pan: -0.2, wet: -6 }, { v: 0, inst: 'piano', part: 'root', g: -7, ring: 3, wet: -9 },
      { v: 0, inst: 'box', part: 'bones', oct: 1, g: -6, pan: 0.15, until: 1, wet: -6 },
      { v: 1, inst: 'box', part: 'mel', oct: 1, g: 0, pan: 0.12, wet: -8 },
      { v: 2, inst: 'kantele', part: 'waltz', g: -6, pan: -0.25, ring: 1, wet: -10 }, { v: 2, inst: 'piano', part: 'low', g: -5, ring: 0.5 },
      { v: 3, inst: 'viol', part: 'alto', g: -4, pan: 0.3 }, { v: 3, inst: 'celesta', part: 'spark', g: -11, pan: 0.45, ring: 3, wet: -5 }, { v: 3, inst: 'strings', part: 'pad', g: -9 },
    ],
  };
})();

// ================================================================= 2  The Far Side — a canon with the other side of the world, two bars late
const s2: Song = (() => {
  const H = h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | A2 C4 E4 G4 A4 | A2 A3 D4 F#4 A4 | G2 G3 D4 G4 D5`);
  const HT = h3(`${D} | A2 A3 C4 E4 A4 | C3 G3 C4 E4 G4 | B2 G3 D4 G4 B4 | ${EM} | ${C} | ${AS} | ${AS}`);
  const all = (h: Voicing[][]) => ({ pad: held(h, [1, 2]), low: held(h, [0]), arp: figure(h, ['0e- 2e- 3e 4e- 3e- 2e=', '0e- 3e- 4e 5e- 4e- 3e='], 3), str: held(h, [1, 2, 3]) });
  const HF = h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | A2 C4 E4 G4 A4 | A2 A3 D4 F#4 A4 | G2 G3 D4 G4 D5 | ${D} | ${D} | ${D}`), T = part(THEME, 3);
  return {
    id: 'far-side', trim: 0.5, key: 5, bpm: 84, beats: 3, grid: 0.5, form: ['A', 'A', 'T', 'B', 'A', 'T'], entry: ['A'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(3, H, { ...all(H), mel: T, far: later(T, 2), bones: 'D4h. | rh. | rh. | rh. | D4q= A4h- | rh. | rh. | rh.', ping: 'rh. | rh. | D4h. | rh. | rh. | rh. | D4q= A4h- | rh.', alto: 'F#3h.~ | F#3h. | G3h.~ | A3h. | G3h.~ | G3h. | F#3h. | G3h.' }, { dyn: ARC }),
      B: sec(3, HB, { ...all(HB), mel: THEME_B, far: 'rh. | rh. | rh. | rh. | rh. | rh. | rh. | rq B4e= A4e= E4q=', bones: 'rh. | rh. | G4q= E4h= | rh. | rh. | rh. | rh. | rh.', ping: 'rh. | rh. | rh. | rh. | G4q= E4h= | rh. | rh. | rh.', alto: ALTO_B }, { dyn: ARC }),
      T: sec(3, HT, { ...all(HT), hid: 'D3h. | A3h. | C4h. | B3h. | rh. | rh. | rh. | rh.', mel: 'rh. | rh. | rh. | rh. | B4q G4h | rh. | E4q A3h- | rh.', far: 'rh. | rh. | rh. | rh. | rh. | G4q B4h | rh. | A4q E4h-', ping: 'rh. | rh. | rh. | rh. | rh. | G4q= B4h= | rh. | rh.', alto: 'rh. | rh. | rh. | rh. | B3h.~ | C4h.~ | A3h.~ | A3h.' }, { tacet: 'str' }),
      fin: sec(3, HF, { ...all(HF), arp: join(figure(H, ['0e- 2e- 3e 4e- 3e- 2e=', '0e- 3e- 4e 5e- 4e- 3e='], 3), figure(h3(`${D} | ${D} | ${D}`), ['0e 1e 2e 3e 4e 5e', '-', '-'], 3)), mel: hold(join(T.slice(0, 7), part('D4h.', 3)), 3), far: join(none(2), T.slice(0, 5), part('C5h B4q | A4q~ F#4q~ E4q~ | D4h.', 3), none(1)), alto: hold('F#3h.~ | F#3h. | G3h.~ | A3h. | G3h.~ | G3h. | F#3h. | G3h.~ | A3h.', 2) }, { pace: [1, 1, 1, 1, 1, 1.02, 1.04, 1.06, 1.14, 1.3, 1.4], dyn: [1, 1, 1.05, 1, 1.05, 1.1, 1, 1, 0.9, 0.8, 0.7] }),
      rest: sec(3, HREST, { pad: held(HREST, [1, 2]), ping: 'rh. | D4q= A4h= | rh. | rh.' }, { pace: [1.3, 1.3, 1.3, 1.3] }),
    },
    layers: [
      { v: 0, inst: 'reed', part: 'pad', g: -9, wet: -7 }, { v: 0, inst: 'piano', part: 'low', oct: -1, g: -8, wet: -9 }, { v: 0, inst: 'piano', part: 'hid', g: -5, ring: 3, wet: -8 },
      { v: 0, inst: 'piano', part: 'bones', g: -5, pan: -0.35, until: 1, ring: 3 }, { v: 0, inst: 'glass', part: 'ping', oct: 1, g: -11, pan: 0.6, until: 2, wet: 2, ring: 4 },
      { v: 1, inst: 'piano', part: 'mel', g: 3.5, pan: -0.32, wet: -13, ring: 0.6 },
      { v: 2, inst: 'glass', part: 'far', oct: 1, g: -11, pan: 0.62, wet: 3, ring: 1 },
      { v: 3, inst: 'kantele', part: 'arp', g: -11, pan: 0.05, ring: 1.5, wet: -9 },
      { v: 4, inst: 'viol', part: 'alto', g: -6, pan: -0.1, wet: -8 },
      { v: 5, inst: 'strings', part: 'str', g: -8, wet: -6 }, { v: 5, inst: 'bass', part: 'low', oct: -1, g: -9 },
    ],
  };
})();

// ================================================================= 3  Low Lamps — dorian, and the bass keeps going under
const s3: Song = (() => {
  const Dm = 'D3 A3 D4 F4 A4', H = h3(`${Dm} | C3 A3 C4 E4 A4 | B2 B3 D4 G4 B4 | A2 A3 C4 F4 A4 | G2 B3 D4 G4 B4 | A2 C4 E4 G4 C5 | F2 A3 C4 F4 A4 ; E2 G3 B3 E4 G4 @2 | ${Dm}`);
  const HD = h3('G2 B3 D4 G4 B4 | F2 A3 C4 F4 A4 | C3 G3 C4 E4 G4 | D3 A3 D4 F4 A4 | A2 A3 C4 E4 A4 | B2 B3 D4 G4 B4 | F2 A3 C4 F4 A4 | A2 A3 C4 E4 A4');
  const HS = h3('D3 A3 D4 F4 A4 | F2 A3 C4 F4 A4 | A2 A3 C4 E4 A4 | G2 B3 D4 G4 B4 | F2 A3 C4 F4 A4 | D3 A3 D4 F4 A4 | E2 G3 B3 E4 G4 | A2 A3 C4 E4 A4');
  const HF = h3(`${Dm} | C3 A3 C4 E4 A4 | B2 B3 D4 G4 B4 | A2 A3 C4 F4 A4 | G2 B3 D4 G4 B4 | A2 C4 E4 G4 C5 | F2 A3 C4 F4 A4 ; E2 G3 B3 E4 G4 @2 | ${Dm} | ${Dm} | ${Dm}`), HR = h3(`${Dm} | ${Dm} | G2 B3 D4 G4 B4 | ${Dm}`);
  const all = (h: Voicing[][]) => ({ pad: held(h, [1, 2]), low: held(h, [0]), weed: figure(h, ['0e 2e- 3e- 1e 0e- 2e-', '3e 1e- 0e- 2e 3e- 1e-'], 3), drip: figure(h, ['xe 4e xe 3e- xe 2e=', '-', 'xq. 5e- 4q=', '-'], 3, 0), drum: figure(h.map(() => [{ t: 0, d: 3, m: [36, 38, 40] }]), ['0h.-', 'xh 1q=']  , 3) });
  const alto = 'A4h.~ | A4h. | rq G4h~ | F4h A4q | G4q D4h | E4h G4q | C4h~ B3q~ | A3h.';
  return {
    id: 'low-lamps', key: -5, bpm: 72, beats: 3, grid: 0.5, form: ['A', 'B', 'A', 'S'], entry: ['A'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(3, H, { ...all(H), mel: THEME_DOR, alto, bones: 'A3h. | rh. | B4h. | rh. | rh. | C5h. | rh. | D4h.' }, { dyn: ARC }),
      B: sec(3, HD, { ...all(HD), mel: THEME_DOR_B, alto: 'D4h. | C4h. | E4h C4q | A3h. | C4h. | D4h G4q | C4h.~ | C4h A3q', bones: 'rh. | A4h. | rh. | F4h. | rh. | B4h. | rh. | E4h.' }, { dyn: ARC }),
      S: sec(3, HS, { ...all(HS), hid: 'D4h. | A4h. | C5h. | B4h. | rh. | F4h. | E4h. | rh.', alto: 'rh. | rh. | rh. | rh. | C4h.~ | D4h. | B3h.~ | C4h.' }, { tacet: 'drum' }),
      fin: sec(3, HF, { ...all(HF), weed: join(all(H).weed.slice(0, 7), figure(HR.slice(0, 3), ['0e 1e 2e 3e 4e 5e', '-', '-'], 3)), mel: hold(THEME_DOR, 2), alto: hold(alto, 2), drip: join(all(H).drip.slice(0, 7), none(3)) }, { pace: RIT, dyn: [1, 1, 1.05, 1, 1.05, 1.12, 1.02, 0.9, 0.8, 0.7] }),
      rest: sec(3, HR, { pad: held(HR, [1, 2]), low: figure(HR, '0h.-', 3), bones: 'rh. | rh. | rq B4h= | rh.' }, { pace: [1.25, 1.25, 1.25, 1.25] }),
    },
    layers: [
      { v: 0, inst: 'reed', part: 'pad', g: -6, wet: -6 }, { v: 0, inst: 'piano', part: 'low', g: -5, ring: 0.5, wet: -8 }, { v: 0, inst: 'harp', part: 'bones', oct: 1, g: -7, pan: 0.25, until: 2, ring: 4, wet: -3 }, { v: 0, inst: 'harp', part: 'hid', oct: 1, g: -4, pan: 0.2, ring: 4, wet: -2 },
      { v: 1, inst: 'harp', part: 'weed', g: -4, pan: -0.2, ring: 1.5, wet: -8 },
      { v: 2, inst: 'viol', part: 'mel', g: 0, pan: 0.05, wet: -7 },
      { v: 3, inst: 'celesta', part: 'drip', oct: 1, g: -10, pan: 0.45, ring: 3, wet: -2 },
      { v: 4, inst: 'key', part: 'alto', g: -7, pan: -0.35, wet: -7 },
      { v: 5, inst: 'strings', part: 'pad', g: -8, oct: 0 }, { v: 5, inst: 'drum', part: 'drum', g: -9, wet: -6 }, { v: 5, inst: 'bass', part: 'low', g: -9, oct: 0 },
    ],
  };
})();

// ================================================================= 4  The Boat — the theme in six-eight turns out to have been a rowing song
const s4: Song = (() => {
  const mel = 'A3e D4q E4q~ F#4e | A4e B4q A4q~ F#4e | D4e A4q C5q~ B4e | A4e~ F#4e~ E4e~ D4q.', mel2 = 'A3e D4e~ C4e E4q~ F#4e | A4e B4e~ A4e A4e~ G4e~ F#4e | D4e A4q C5e~ A4e~ B4e | A4e~ F#4e~ E4e~ D4q.', melB = 'G4e.~ A4s~ B4e A4q~ F#4e | G4e.~ F#4s~ E4e F#4q~ D4e | E4e.~ F#4s~ G4e B4q. | A4e~ G4e~ F#4e~ E4q.';
  const HAb = `${D} ; ${BM} @1.5 | ${G} ; ${DF} @1.5 | ${EM} ; ${C} @1.5 | ${AS} ; ${D} @1.5`, HBb = `${G} ; ${DF} @1.5 | E3 B3 E4 G4 B4 ; B2 B3 D4 F#4 B4 @1.5 | ${C} ; ${GB} @1.5 | A2 C4 E4 G4 C5 ; ${AS} @1.5`;
  const A = h3(HAb + ' | ' + HAb), B = h3(HBb + ' | ' + HAb), F = h3(`${HAb} | ${D} | ${D}`), HF = h3(HAb + ' | ' + HAb + ` | ${D} | ${D}`);
  const al = 'F#3e A3q B3q~ D4e | D4e G4q F#4q~ D4e | B3e E4q E4q~ G4e | D4e~ D4e~ B3e~ A3q.', alB = 'D4q.~ D4q~ A3e | B3q. D4q~ B3e | C4q. D4q. | C4q~ A3e B3q~ A3e';
  const all = (h: Voicing[][]) => ({ rock: figure(h, '(12)q- (12)e= (23)q- (12)e=', 3), low: figure(h, '0q.- 1q.=', 3), low2: figure(h, '0q. 0q.-', 3), arp: figure(h, '0e 2e- 3e- 1e 3e- 4e-', 3), str: held(h, [2, 3]), drum: figure(h.map(() => [{ t: 0, d: 3, m: [36, 38, 40] }]), ['0q 2e= 1q- 2e=', '0q 2e= 1e- 1e= 2e='], 3), bell: figure(h, ['-', '-', '-', 'xq. 4e- 5e- 3e='], 3) });
  const j = (a: string, b: string) => part(a + ' | ' + b, 3), drone = (h: Voicing[][]) => h.map(() => [{ t: 0, d: 3, m: [50, 57], v: 1, slur: true, short: false }] as Ev[]);
  return {
    id: 'the-boat', trim: -0.5, key: 3, bpm: 86, beats: 3, grid: 0.5, form: ['A', 'B', 'C', 'A2', 'B', 'C'], entry: ['A', 'A2', 'B'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(3, A, { ...all(A), mel: j(mel, mel2), alto: j('rh. | rh. | rh. | rh.', al), bones: 'rh. | B4q. A4q. | rh. | rh. | rh. | B4q. A4q. | D4q. C5q. | rh.', drone: drone(A) }, { dyn: ARC }),
      A2: sec(3, A, { ...all(A), mel: j(mel, mel2), alto: j(al, al), bones: 'A3q. E4q. | rh. | rh. | rh. | A3q. E4q. | rh. | rh. | rh.', drone: drone(A) }, { dyn: ARC }),
      B: sec(3, B, { ...all(B), mel: j(melB, mel), alto: j(alB, al), bones: 'G4q. A4q. | rh. | rh. | rh. | rh. | rh. | D4q. C5q. | rh.' }, { dyn: ARC }),
      C: sec(3, HL, { ...all(HL), hid: 'D3h. | A3h. | C4h. | B3h. | rh. | rh. | rh. | rh.', mel: 'rh. | rh. | rh. | rh. | G4q.~ B4q.~ | G4q.~ E4q. | E4q.~ D4q.~ | E4h.', alto: 'F#4q.~ A4q. | D4q.~ F#4q. | E4q.~ G4q. | D4q.~ G4q. | B3q.~ D4q.~ | C4h.~ | A3h.~ | A3h.' }, { tacet: 'drum str' }),
      fin: sec(3, HF, { ...all(HF), arp: join(all(A).arp.slice(0, 7), figure(h3(`${AS} ; ${D} @1.5 | ${D} | ${D}`), ['0e 1e 3e 0e 2e 3e', '4e 5e 6h', '-'], 3)), drum: join(all(A).drum.slice(0, 7), part('C2h. | rh. | rh.', 3)), bell: none(10), mel: hold(j(mel, mel), 2), alto: hold(j(al, al), 2), rock: join(all(A).rock, none(2)), low: join(all(A).low.slice(0, 7), part('A2q. D3q.+h.+h. ', 9).slice(0, 1), none(2)) }, { pace: RIT, dyn: [1, 1, 1.05, 1, 1.05, 1.12, 1.05, 0.95, 0.8, 0.7] }),
      rest: sec(3, HREST, { rock: figure(HREST, '(12)q- (12)e= (23)q- (12)e=', 3), low: figure(HREST, '0h.=', 3), bones: 'rh. | rh. | rq. B4q.= | rh.' }, { pace: [1.15, 1.15, 1.15, 1.15] }),
    },
    layers: [
      { v: 0, inst: 'reed', part: 'rock', g: -8, wet: -8 }, { v: 0, inst: 'piano', part: 'low', oct: -1, g: -7, ring: 1 }, { v: 0, inst: 'harp', part: 'bones', g: -7, until: 2, pan: 0.2, ring: 4, wet: -5 }, { v: 0, inst: 'harp', part: 'hid', g: -4, pan: 0.2, ring: 3, wet: -6 },
      { v: 1, inst: 'kantele', part: 'arp', g: -8, pan: -0.28, ring: 1, wet: -10 },
      { v: 2, inst: 'key', part: 'mel', g: -2.5, pan: 0.08, wet: -9 }, { v: 2, inst: 'strings', part: 'drone', oct: 0, g: -16 },
      { v: 3, inst: 'drum', part: 'drum', g: -8, wet: -9 }, { v: 3, inst: 'bass', part: 'low2', oct: -1, g: -8 },
      { v: 4, inst: 'viol', part: 'alto', g: -6, pan: -0.35, wet: -8 },
      { v: 5, inst: 'celesta', part: 'bell', oct: 1, g: -11, pan: 0.45, ring: 3, wet: -4 }, { v: 5, inst: 'strings', part: 'str', g: -10, wet: -6 },
    ],
  };
})();

// ================================================================= 5  Held Water — a hymn that fills up one stone at a time, and spills
const h4 = (s: string) => harmony(s, 4);
const HYMN = h4(`D3 A3 D4 F#4 A4 ; B2 B3 D4 F#4 B4 @2 | E3 B3 E4 G4 B4 ; D3 A3 D4 F#4 A4 @3 | F#2 A3 D4 F#4 A4 ; G2 B3 D4 G4 B4 @2 | A2 A3 D4 F#4 A4 ; F#2 A3 D4 F#4 A4 @3 | B2 B3 D4 F#4 B4 ; A2 A3 D4 F#4 A4 @2 | C3 C4 E4 G4 C5 ; B2 B3 D4 G4 B4 @3 | A2 A3 D4 F#4 A4 ; ${AS} @2 | D3 A3 D4 F#4 A4`);
const THEME_4 = 'A3h D4h~ | E4h. F#4q~ | A4h B4h~ | A4h. F#4q | D4h A4h~ | C5h. B4q~ | A4q.~ F#4e~ E4h~ | D4w';
const s5: Song = (() => {
  const HBh = h4(`${G} | ${DF} | E3 B3 E4 G4 B4 | B2 B3 D4 F#4 B4 | ${C} | ${GB} | A2 C4 E4 G4 C5 ; A2 A3 D4 F#4 A4 @2 | ${AS}`), HLk = h4(`${D} | ${DF} | ${C} | ${GB} | ${EM} | ${C} | ${AS} | ${AS}`);
  const FILL = ['0e 1e 2e xe xh', '0e 1e 2e 3e xh', '0e 1e 2e 3e 4e xe xq', '0e 1e 2e 3e 4e 5e xq', '0e 1e 2e 3e 4e 5e 6e xe', '0e 1e 2e 3e 4e 5e 6e 7e', '7e 6e 5e 4e 3e 2e 1e 0e', '0e 2e 4e 6e xh'];
  const all = (h: Voicing[][]) => ({ low: held(h, [0, 1]), up: held(h, [2, 3]), fill: figure(h, FILL, 4), pno: figure(h, ['0h (12)h=', '0h. 0q-'], 4), drop: figure(h, ['xh 5q- xq', '-', 'xq 6q- xh', 'xh. 4q='], 4), str: held(h, [1, 2, 3]) });
  const Hf = [...HYMN, ...h4(`${D} | ${D}`)], HR = h4(`${D} | D3 B3 D4 G4 B4 | ${D} | ${D}`);
  const alto = 'F#3h B3h~ | B3h. A3q~ | A3h B3h~ | D4h. A3q | B3h D4h~ | E4h. D4q~ | D4h~ C4h~ | A3w';
  return {
    id: 'held-water', trim: -0.8, key: -2, bpm: 66, beats: 4, grid: 0.5, form: ['A', 'A', 'B', 'K'], entry: ['A', 'B'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(4, HYMN, { ...all(HYMN), mel: THEME_4, alto, bones: 'A3w | rw | rw | A4w | rw | C5w | rw | D4w' }, { dyn: ARC }),
      B: sec(4, HBh, { ...all(HBh), mel: 'G4q.~ A4e~ B4h~ | A4h. F#4q | G4q.~ F#4e~ E4h~ | F#4h D4h | E4q.~ F#4e~ G4h~ | B4w | A4q~ G4q~ F#4h~ | E4w', alto: 'D4w~ | D4h. A3q | B3w~ | B3w | C4h~ C4h | D4w | C4h~ D4h~ | C4w', bones: 'rw | A4w | rw | F#4w | rw | B4w | rw | E4w' }, { dyn: ARC }),
      K: sec(4, HLk, { ...all(HLk), hid: 'D4w | A4w | C5w | B4w | rw | rw | rw | rw', mel: 'rw | rw | rw | rw | G4w~ | E4w~ | C4w~ | E4w' }, { tacet: 'str' }),
      fin: sec(4, Hf, { ...all(Hf), fill: join(figure(HYMN, FILL, 4).slice(0, 7), figure(h4(`${D} | ${D} | ${D}`), ['0e 1e 2e 3e 4e 5e 6q', '-', '-'], 4)), drop: join(all(HYMN).drop.slice(0, 7), none(3)), pno: join(all(HYMN).pno.slice(0, 7), part('[D3 A3]w | rw | rw', 4)), mel: hold(THEME_4, 2, 4), alto: hold(alto, 2, 4) }, { pace: [1, 1, 1, 1, 1.02, 1.05, 1.12, 1.2, 1.2, 1.3], dyn: [1, 1, 1.05, 1.02, 1.06, 1.14, 1.05, 0.95, 0.8, 0.7] }),
      rest: sec(4, HR, { low: held(HR, [0, 1]), bones: 'rw | rh B4h= | rw | rw' }, { pace: [1.2, 1.2, 1.2, 1.2] }),
    },
    layers: [
      { v: 0, inst: 'reed', part: 'low', g: -4, wet: -5 }, { v: 0, inst: 'harp', part: 'bones', oct: 1, g: -7, until: 3, pan: 0.2, ring: 4, wet: -2 }, { v: 0, inst: 'harp', part: 'hid', oct: 0, g: -5, pan: 0.2, ring: 4, wet: -3 },
      { v: 1, inst: 'harp', part: 'fill', g: -5, pan: -0.18, ring: 2.5, wet: -7 },
      { v: 2, inst: 'reed', part: 'up', g: -7, wet: -5 }, { v: 2, inst: 'viol', part: 'alto', g: -5, pan: -0.3, wet: -5 },
      { v: 3, inst: 'viol', part: 'mel', g: 0, pan: 0.18, wet: -5 }, { v: 3, inst: 'celesta', part: 'mel', oct: 1, g: -12, pan: 0.3, ring: 1, wet: -4 },
      { v: 4, inst: 'piano', part: 'pno', g: -6, ring: 0.5, oct: -1, wet: -7 }, { v: 4, inst: 'celesta', part: 'drop', oct: 1, g: -12, pan: 0.5, ring: 4, wet: 0 },
      { v: 5, inst: 'strings', part: 'str', g: -7, wet: -4 },
    ],
  };
})();

// ================================================================= 6  The Wreck — almost nothing. One viol says it plainly.
const s6: Song = (() => {
  const Em = 'E2 B2 G3 B3 E4', H = h4(`E2 B2 G3 D4 E4 | A2 E3 G3 C4 E4 | ${Em} | ${Em} | G2 D3 B3 D4 G4 | C3 G3 C4 E4 G4 | A2 E3 G3 C4 E4 | ${Em} | A2 E3 A3 C4 E4 | ${Em} | C3 G3 C4 E4 G4 | C3 G3 C4 E4 G4 | B2 F#3 A3 D4 F#4 | A2 E3 A3 C4 E4 | ${Em} | ${Em}`);
  const solo = 'D4h~ A4h~ | A4q~ C5h.~ | B4w | rw | D4h~ A4h~ | C5h.~ B4q~ | A4q~ G4q~ E4h | rw | A3h~ E4h~ | G4h.~ F#4q~ | E4w | rw | D4h~ A4h~ | C5w~ | B4w | rw';
  const under = 'G3w~ | E3w~ | E3w | rw | B3w~ | G3w~ | E3w | rw | C4w~ | B3w~ | G3w | rw | F#3w~ | E3w~ | E3w | rw';
  const box = 'rw | rw | rw | A3q D4h E4q | rw | rw | rw | rq A3q- D4h- | rw | rw | rw | A3q D4q E4q F#4q | rw | rw | rw | D4q= A4h.=';
  const HF = h4(`E2 B2 G3 D4 E4 | C3 G3 C4 E4 G4 | G2 D3 B3 D4 G4 | F#2 D3 A3 D4 F#4 | E2 B2 G3 D4 E4 | A2 E3 G3 C4 E4 | ${Em} | ${Em}`), HR = h4(`${Em} | ${Em} | C3 G3 C4 E4 G4 | ${Em}`);
  const five = (h: Voicing[][]) => held(h, [0, 1]), toll = (h: Voicing[][]) => figure(h, ['0w-', '-', '0w-', '-'], 4);
  return {
    id: 'the-wreck', key: 0, bpm: 48, beats: 4, grid: 0.5, form: ['A'], entry: ['A'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(4, H, { five: five(H), toll: toll(H), solo, under, box, pno: figure(H, ['xq (23)h.=', '-', '0h (12)h=', '-'], 4), str: held(H, [1, 2, 3]) }),
      fin: sec(4, HF, { five: five(HF), toll: figure(HF, '0w-', 4), solo: 'D4h~ A4h~ | C5h.~ B4q | rw | rw | D4h~ A4h~ | C5h.~ B4q~ | B4w | rw', under: 'G3w~ | E3h.~ G3q~ | B3w~ | A3w~ | G3w~ | E3w~ | E3w~ | E3w', box: 'rw | rw | A3h D4h | E4h. F#4q | rw | rw | rw | rw', pno: none(8), str: held(HF, [1, 2, 3]) }, { pace: [1, 1, 1, 1.03, 1, 1.05, 1.15, 1.2], dyn: [1, 1, 0.9, 0.9, 1, 1.05, 0.8, 0.6] }),
      rest: sec(4, HR, { five: five(HR), toll: figure(HR, ['0w=', '-', '-', '-'], 4) }),
    },
    layers: [
      { v: 0, inst: 'strings', part: 'five', g: -13, wet: -3 }, { v: 0, inst: 'piano', part: 'toll', g: -6, ring: 4, wet: -5 },
      { v: 1, inst: 'viol', part: 'solo', g: 0, pan: 0.05, wet: -4 },
      { v: 2, inst: 'piano', part: 'pno', g: -6, ring: 2, wet: -5 },
      { v: 3, inst: 'viol', part: 'under', g: -7, pan: -0.35, wet: -3 },
      { v: 4, inst: 'box', part: 'box', oct: 1, g: -9, pan: 0.45, wet: 0 },
      { v: 5, inst: 'strings', part: 'str', g: -15, wet: -1 },
    ],
  };
})();

// ================================================================= 7  The Whale — he sings the first half of everything; she answers
const h6 = (s: string) => harmony(s, 6);
const s7: Song = (() => {
  const H = h6('D2 A2 A3 D4 F#4 | D2 A2 B3 D4 F#4 | D2 B2 B3 D4 G4 | D2 A2 A3 D4 F#4 | D2 B2 B3 E4 G4 | D2 C3 C4 E4 G4 ; D2 B2 B3 D4 G4 @4 | D2 A2 A3 D4 F#4 ; D2 A2 A3 E4 G4 @4 | D2 A2 A3 D4 F#4'), HBw = h6('G2 D3 B3 D4 G4 | F#2 D3 A3 D4 F#4 | E2 B2 B3 E4 G4 | B2 F#3 B3 D4 F#4 | C3 G3 C4 E4 G4 | B2 G3 B3 D4 G4 | A2 E3 C4 E4 G4 ; A2 F#3 A3 D4 F#4 @4 | A2 E3 A3 E4 A4');
  const HF = [...H, ...h6('D2 A2 A3 D4 F#4')], HR = h6('D2 A2 A3 D4 F#4 | D2 A2 B3 D4 F#4');
  const all = (h: Voicing[][]) => ({ deep: held(h, [0, 1]), mid: held(h, [2, 3, 4]), wide: figure(h, ['0h- 2h- 4h=', '0h- 3h- 4h='], 6), glint: figure(h, ['xh. xh 5q=', '-', 'xh 4q- 5q= xh', '-'], 6), toll: figure(h, ['0w.', '-'], 6) });
  return {
    id: 'the-whale', trim: -4.5, key: -4, bpm: 58, beats: 6, grid: 1, form: ['A', 'B'], entry: ['A', 'B'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(6, H, { ...all(H), whale: 'A2h~ D3w~ | E3w~ F#3h | rw. | rw. | D3h~ A3w~ | C4w~ B3h | rw. | D3w.', ans: 'rw. | rw. | A4h~ B4w~ | A4w~ F#4h | rw. | rw. | A4h~ F#4h~ E4h~ | D4w.' }),
      B: sec(6, HBw, { ...all(HBw), whale: 'G3h.~ A3q~ B3h~ | A3w~ F#3h | rw. | rw. | E3h.~ F#3q~ G3h~ | B3w. | rw. | rw.', ans: 'rw. | rw. | G4h.~ F#4q~ E4h~ | F#4w~ D4h | rw. | rw. | A4h~ G4h~ F#4h~ | E4w.' }),
      fin: sec(6, HF, { ...all(HF), whale: 'A2h~ D3w~ | E3w~ F#3h | rw. | rw. | D3h~ A3w~ | C4w~ B3h~ | A3h~ F#3h~ E3h~ | D3w.~ | D3w.', ans: 'rw. | rw. | A4h~ B4w~ | A4w~ F#4h | rw. | E4w~ D4h~ | A4h~ F#4h~ E4h~ | D4w.~ | D4w.' }, { pace: [0.85, 0.85, 0.85, 0.85, 0.85, 0.88, 0.95, 1, 1.1], dyn: [1, 1, 1, 1, 1.05, 1.1, 1, 0.85, 0.7] }),
      rest: sec(6, HR, { deep: held(HR, [0, 1]), glint: none(2) }),
    },
    layers: [
      { v: 0, inst: 'strings', part: 'deep', g: -5, wet: -5 }, { v: 0, inst: 'piano', part: 'toll', g: -5, ring: 3, wet: -4 }, { v: 0, inst: 'glass', part: 'glint', oct: 1, g: -17, pan: 0.4, ring: 6, wet: 3 },
      { v: 1, inst: 'bass', part: 'whale', g: 0, pan: -0.15, wet: -3 },
      { v: 2, inst: 'viol', part: 'ans', g: -2, pan: 0.25, wet: -3 },
      { v: 3, inst: 'harp', part: 'wide', g: -5, ring: 5, pan: -0.1, wet: -4 },
      { v: 4, inst: 'reed', part: 'mid', g: -10, wet: -4 },
      { v: 5, inst: 'strings', part: 'mid', g: -10, wet: -2 }, { v: 5, inst: 'horn', part: 'whale', oct: 0, g: -10, pan: 0.1, wet: 0 },
    ],
  };
})();

// ================================================================= 8  The Night Garden — a harp that opens upward, and somebody small asleep by the stove
const s8: Song = (() => {
  const HN = h3(`${D} | D3 B3 E4 G4 B4 | ${D} | D3 C4 E4 G4 C5 | D3 B3 D4 G4 B4 | ${D} | D3 A3 D4 E4 A4 | ${D}`);
  const OPEN = ['0q 2e- 3e- 4e 5e', '0q 1e- 3e- 5e- 6e', '0q 2e- 3e- 4e 6e-', '0q 1e- 2e- 4e- 5e'];
  const all = (h: Voicing[][]) => ({ sleep: figure(h, ['0q- xq 2q=', '0q- xq 3q='], 3), open: figure(h, OPEN, 3), pad: held(h, [1, 2]), low: held(h, [0]), str: held(h, [1, 2, 3]) });
  const HFl = h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | ${C} ; ${GB} @2 | ${G} ; ${AS} @2 | ${D} | ${D} | ${D}`);
  return {
    id: 'night-garden', trim: 0.5, key: 1, bpm: 78, beats: 3, grid: 0.5, form: ['A', 'N', 'B', 'A', 'N'], entry: ['A', 'B'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(3, HA, { ...all(HA), flora: FLORA, bones: 'F#5h. | rh. | D5h. | rh. | rh. | E5h. | rh. | A4h.', alto: 'D4h.~ | D4h. | B3h.~ | A3h. | G3h.~ | G3h. | B3h~ C4q~ | A3h.', hum: 'rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh.' }, { dyn: ARC }),
      B: sec(3, HB, { ...all(HB), flora: FLORA_B, bones: 'rh. | F#5h. | rh. | D5h. | rh. | G5h. | rh. | rh.', alto: ALTO_B }, { dyn: ARC }),
      N: sec(3, HN, { ...all(HN), bones: 'rh. | rh. | F#5h- D5q= | rh. | rh. | rh. | rq E5h= | rh.', alto: 'F#4h~ E4q~ | G4h~ E4q | F#4h~ E4q~ | G4h~ E4q | D4h.~ | D4h. | E4h.~ | D4h.' }, { tacet: 'str low' }),
      fin: sec(3, HFl, { ...all(HFl), open: join(figure(HA, OPEN, 3).slice(0, 7), figure(h3(`${D} | ${D} | ${D}`), ['0e 1e 2e 3e 4e 5e', '6e 7e 5h-', '-'], 3)), flora: hold('F#5q.~ E5e~ D5q | B4e D5e B4q A4q | D5h G5q~ | F#5q~ E5q~ D5q | G5h~ F#5e~ E5e~ | E5h D5q~ | D5q.~ B4e~ A4q~ | A4h.', 2), alto: hold('D4h.~ | D4h. | B3h.~ | A3h. | G3h.~ | G3h. | B3h~ C4q~ | A3h.', 2) }, { pace: RIT, dyn: [0.95, 0.95, 1, 1, 1.05, 1.08, 1, 0.9, 0.75, 0.65] }),
      rest: sec(3, HREST, { pad: held(HREST, [1, 2]), sleep: figure(HREST, ['0q- xq 2q=', '0q- xq 3q='], 3) }, { pace: [1.25, 1.25, 1.25, 1.25] }),
    },
    layers: [
      { v: 0, inst: 'harp', part: 'sleep', g: -3, pan: -0.15, ring: 3, wet: -6 }, { v: 0, inst: 'reed', part: 'pad', g: -12, wet: -6 }, { v: 0, inst: 'celesta', part: 'bones', g: -9, until: 2, pan: 0.3, ring: 4, wet: -2 },
      { v: 1, inst: 'harp', part: 'open', g: -4, pan: 0.12, ring: 2.5, wet: -7 },
      { v: 2, inst: 'celesta', part: 'flora', g: 1, pan: 0.2, ring: 0.8, wet: -6 },
      { v: 3, inst: 'piano', part: 'low', oct: -1, g: -5, ring: 0.5 }, { v: 3, inst: 'reed', part: 'pad', g: -8 },
      { v: 4, inst: 'viol', part: 'alto', g: -5, pan: -0.3, wet: -6 },
      { v: 5, inst: 'strings', part: 'str', g: -9, wet: -4 }, { v: 5, inst: 'kantele', part: 'flora', oct: -1, g: -9, pan: 0.35, ring: 0.5 },
    ],
  };
})();

// ================================================================= 9  The Frozen Sea — notes that stay where they were left
const s9: Song = (() => {
  const H = h4('E3 B3 D4 G4 B4 | E3 B3 D4 G4 B4 | C3 G3 B3 E4 G4 | C3 G3 B3 E4 G4 | B2 A3 D4 F#4 B4 | A2 G3 C4 E4 A4 | G2 B3 D4 G4 B4 | G2 B3 D4 G4 B4');
  /** each chord gathers one tone at a time and none of them leave until the harmony turns */
  const gather = (h: Voicing[][], idx: number[]): Part => { const out: Part = []; let n = 0, prev = ''; h.forEach((vs, i) => { const v = vs[0], k = v.m.join(); n = k === prev ? n : 0; prev = k; const ev: Ev[] = []; for (const t of [0, 2]) { n = Math.min(idx.length, n + 1); ev.push({ t, d: 2, m: idx.slice(0, n).map((x) => v.m[x]), v: 1, slur: true, short: false }); } out[i] = ev; }); return out; };
  const T9 = 'A4h D5h | E4h. F#5q | A4h B5h | A4h. F#5q | D5h A4h | C6h. B4q | A5q. F#4e E5h | D5w';
  const line = 'B4w~ | D5w~ | E5w~ | E5h~ D5h~ | D5w~ | C5h.~ B4q~ | B4w~ | B4w';
  const all = (h: Voicing[][]) => ({ ice: gather(h, [2, 4, 3, 1]), frost: figure(h, ['5e- xe 4e= xe 3e= xe xq', '-', 'xq 6e- xe 5e= xe 4e= xe', '-'], 4), pno: figure(h, ['0h- (12)h=', 'xh (23)h='], 4), warm: held(h, [1, 2]), root: held(h, [0]) });
  const HW = [...HYMN, ...h4(`${D} | ${D}`)], HR = h4(`${D} | ${D} | D3 B3 D4 G4 B4 | ${D}`);
  return {
    id: 'frozen-sea', trim: 1.5, key: 4, bpm: 56, beats: 4, grid: 0.5, form: ['A', 'A', 'B'], entry: ['A'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(4, H, { ...all(H), mel: T9, line, bones: 'B4w | rw | E5w | rw | rw | C5w | rw | rw' }),
      B: sec(4, h4('A2 C4 E4 G4 B4 | A2 C4 E4 G4 B4 | E3 B3 D4 G4 B4 | E3 B3 D4 G4 B4 | C3 C4 E4 G4 B4 | C3 C4 E4 G4 B4 | A2 A3 D4 E4 A4 | A2 A3 D4 E4 A4'), { ...all(h4('A2 C4 E4 G4 B4 | A2 C4 E4 G4 B4 | E3 B3 D4 G4 B4 | E3 B3 D4 G4 B4 | C3 C4 E4 G4 B4 | C3 C4 E4 G4 B4 | A2 A3 D4 E4 A4 | A2 A3 D4 E4 A4')), mel: 'G4q. A5e B4h | rw | G5q. F#4e E5h | rw | E4q. F#5e G4h | B5w | A4q G5q F#4h | E5w', line: 'E5w~ | D5w~ | B4w~ | D5w | E5w~ | B4w | D5w~ | E5w', bones: 'rw | G5w | rw | rw | rw | B4w | rw | rw' }),
      fin: sec(4, HW, { ice: held(HW, [2, 3]), frost: none(10), pno: join(figure(HYMN, ['0h- (12)h=', '0h- (23)q= 1q='], 4), none(2)), warm: held(HW, [1, 2]), root: held(HW, [0]), mel: hold('A4h D5h | E5h. F#5q | A5h B5h | A5h. F#5q | D5h A5h | C6h. B5q | A5q. F#5e E5h | D5w', 2, 4), line: hold('F#4h D4h~ | E4h. D4q~ | D4h~ D4h | D4h. D4q | F#4h~ F#4h~ | G4h.~ G4q~ | F#4h~ E4h~ | F#4w', 2, 4) }, { pace: [1, 1, 1, 1, 1, 1.03, 1.08, 1.15, 1.2, 1.2], dyn: [0.9, 0.95, 1, 1, 1.05, 1.1, 1, 0.9, 0.8, 0.7] }),
      rest: sec(4, HR, { ice: gather(HR, [2, 4, 3]), root: held(HR, [0]) }),
    },
    layers: [
      { v: 0, inst: 'halo', part: 'ice', g: -6, wet: -2 }, { v: 0, inst: 'glass', part: 'bones', oct: 0, g: -8, until: 1, pan: -0.3, ring: 6, wet: 2 },
      { v: 1, inst: 'glass', part: 'mel', oct: 0, g: -2, pan: 0.15, ring: 2.5, wet: -1 },
      { v: 2, inst: 'celesta', part: 'frost', oct: 0, g: -12, pan: -0.4, ring: 3, wet: 0 },
      { v: 3, inst: 'viol', part: 'line', g: -11, pan: 0.35, wet: 0 },
      { v: 4, inst: 'piano', part: 'pno', oct: 0, g: -4, ring: 2, wet: -4 },
      { v: 5, inst: 'reed', part: 'root', oct: -1, g: -7, wet: -5 }, { v: 5, inst: 'strings', part: 'warm', g: -11, wet: -3 },
    ],
  };
})();

// ================================================================= 10  Noon — the theme with a limp in it, seven quavers, everything plucked
const s10: Song = (() => {
  const lim = (t: number) => (t <= 2 ? t : 2 + (t - 2) * 1.5), re = (p: string) => retime(part(p, 3), 3, 1, lim), rh = (h: Voicing[][]) => h.map((vs) => vs.map((v) => ({ ...v, t: lim(v.t), d: lim(v.t + v.d) - lim(v.t) })));
  const A = rh(HA), B = rh(HB), V = rh(h3(`${D} | D3 A3 D4 F#4 A4 | D3 C4 E4 G4 C5 | ${D} | ${D} | ${D} | ${C} | ${GB}`));
  const all = (h: Voicing[][]) => ({ pizz: figure(h, ["0q 1q- 0q.-", "0q 1q- 1e- 0q-"], 3.5), strum: figure(h, ["xe (23)e- 4e (23)e= xe (34)e- (23)e=", "xe (23)e- 4e- (23)e= 3e (24)e- (23)e="], 3.5), drum: figure(h.map(() => [{ t: 0, d: 3.5, m: [36, 38, 40] }]), ['0q 1q- 1e- 2e= 2e=', '0e. 2s= 1q- 1e 2e= 1e='], 3.5), haze: held(h, [1, 2]) , star: held(h, [2, 3, 4]) });
  const HF = rh(h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | ${C} ; ${GB} @2 | ${G} ; ${AS} @2 | ${D} | ${D} | ${D}`)), HR = rh(HREST);
  return {
    id: 'noon', trim: 1.5, key: -5, bpm: 102, beats: 3.5, grid: 0.5, form: ['A', 'V', 'A2', 'B', 'A', 'V'], entry: ['A', 'A2', 'B'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(3.5, A, { ...all(A), mel: re(THEME), alto: re(ALTO), bones: re(BONES) }, { dyn: ARC }),
      A2: sec(3.5, A, { ...all(A), mel: re(THEME_2), alto: re(ALTO), bones: re(BONES) }, { dyn: ARC }),
      B: sec(3.5, B, { ...all(B), mel: re(THEME_B), alto: re(ALTO_B), bones: re('G4h. | rh. | rh. | F#4h. | rh. | B4h. | rh. | E4h.') }, { dyn: ARC }),
      V: sec(3.5, V, { ...all(V), bones: re('rh. | rh. | rh. | F#4h. | rh. | rh. | rh. | rh.'), mel: re('rh. | rh. | rh. | rh. | A4e- B4e- A4e- F#4e- E4q- | D4h.- | rh. | rh.') }, { tacet: 'star alto' }),
      fin: sec(3.5, HF, { ...all(HF), mel: hold(re(THEME), 2, 3.5), alto: hold(re(ALTO), 2, 3.5), pizz: join(all(A).pizz.slice(0, 7), re('D3h. | rh. | rh.')), strum: join(all(A).strum.slice(0, 7), re('[A3 D4 F#4]q rh | rh. | rh.')), drum: join(all(A).drum.slice(0, 7), re('C2h. | rh. | rh.')) }, { pace: [1, 1, 1, 1, 1, 1.03, 1.1, 1.3, 1.3, 1.3], dyn: [1, 1, 1.05, 1, 1.05, 1.1, 1, 0.9, 0.7, 0.6] }),
      rest: sec(3.5, HR, { haze: held(HR, [1, 2]), pizz: figure(HR, ['0q= 1q= xq.', '-'], 3.5) }, { pace: [1.2, 1.2, 1.2, 1.2] }),
    },
    layers: [
      { v: 0, inst: 'harp', part: 'pizz', oct: 0, g: -3, ring: 0, wet: -12, pan: -0.05 }, { v: 0, inst: 'reed', part: 'haze', g: -14, wet: -8 }, { v: 0, inst: 'kantele', part: 'bones', oct: 1, g: -7, until: 2, pan: 0.2, ring: 3, wet: -7 },
      { v: 1, inst: 'kantele', part: 'strum', g: -8, oct: 1, pan: -0.32, ring: 0, wet: -12 },
      { v: 2, inst: 'kantele', part: 'mel', oct: 1, g: 3, pan: 0.12, ring: 0.4, wet: -10 },
      { v: 3, inst: 'drum', part: 'drum', g: -8, wet: -12, pan: 0.05 },
      { v: 4, inst: 'key', part: 'alto', oct: 0, g: -6, pan: 0.38, wet: -8 },
      { v: 5, inst: 'piano', part: 'mel', oct: 0, g: -8, pan: -0.12, ring: 0 }, { v: 5, inst: 'strings', part: 'star', g: -13, wet: -4 },
    ],
  };
})();

// ================================================================= 11  Two Lanterns — it was always a duet
const s11: Song = (() => {
  const HQ = h3(`${D} | ${D} | ${BM} | ${BM} | ${G} | ${DF} | ${AS} | ${AS}`);
  const all = (h: Voicing[][]) => ({ pad: held(h, [1, 2]), low: held(h, [0]), step: figure(h, ['0q (12)q- (12)q=', '0q (23)q- (12)q='], 3), arp: figure(h, ['0e- 1e- 2e- 3e- 2e- 1e=', '0e- 1e- 3e- 4e- 3e- 1e='], 3), leaf: figure(h, ['-', 'xq xe 5e= 4e= 3e=', '-', '-'], 3, 1), str: held(h, [1, 2, 3]) });
  const HF = h3(`${D} | ${BM} | ${G} | ${DF} | ${EM} | ${C} ; ${GB} @2 | ${G} ; ${AS} @2 | ${D} | ${D} | ${D}`);
  return {
    id: 'two-lanterns', trim: -2.5, key: -3, bpm: 86, beats: 3, grid: 0.5, form: ['A', 'B', 'A', 'Q'], entry: ['A', 'B'], fin: ['fin'], rest: 'rest', voices: 5,
    sections: {
      A: sec(3, HA, { ...all(HA), ebba: THEME, flora: FLORA, bones: 'rh. | rh. | A3h. | rh. | D4h. | C5h. | rh. | D4h.', bonesF: 'F#5h. | rh. | rh. | rh. | G5h. | rh. | rh. | rh.' }, { dyn: ARC }),
      B: sec(3, HB, { ...all(HB), ebba: THEME_B, flora: FLORA_B, bones: 'G4h. | rh. | rh. | rh. | rh. | B4h. | rh. | rh.', bonesF: 'rh. | rh. | rh. | D5h. | rh. | rh. | rh. | rh.' }, { dyn: ARC }),
      /** they argue about who should light it */
      Q: sec(3, HQ, { ...all(HQ), ebba: 'A3q D4h | rh. | A3q D4q E4q | rh. | D4q E4q F#4q | rh. | A4q~ F#4q~ E4q~ | E4h.', flora: 'rh. | A4q D5h | rh. | A4q D5q E5q | rh. | D5q E5q F#5q | rh. | E5h.', bones: 'rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh.', bonesF: 'rh. | rh. | A4h. | rh. | rh. | rh. | rh. | rh.' }, { tacet: 'str' }),
      fin: sec(3, HF, { ...all(HF), step: join(all(HA).step.slice(0, 7), none(3)), arp: join(all(HA).arp.slice(0, 7), figure(h3(`${D} | ${D} | ${D}`), ['0e 1e 2e 3e 4e 5e', '-', '-'], 3)), leaf: none(10), ebba: hold(THEME, 2), flora: hold('F#5q.~ E5e~ D5q | B4e D5e B4q A4q | D5h G5q~ | F#5q~ E5q~ D5q | G5h~ F#5e~ E5e~ | E5h D5q~ | D5q~ D5q~ E5q~ | D5h.', 2) }, { pace: RIT, dyn: [1, 1, 1.05, 1, 1.06, 1.14, 1.05, 0.95, 0.8, 0.7] }),
      rest: sec(3, HREST, { pad: held(HREST, [1, 2]), low: figure(HREST, '0h.=', 3), bones: 'rh. | A3q= D4h= | rh. | rh.', bonesF: 'rh. | rh. | rh. | A4q= D5h=' }, { pace: [1.2, 1.2, 1.2, 1.2] }),
    },
    layers: [
      { v: 0, inst: 'reed', part: 'pad', g: -8, wet: -7 }, { v: 0, inst: 'piano', part: 'low', oct: 0, g: -5, ring: 0.5, wet: -8 }, { v: 0, inst: 'piano', part: 'bones', oct: 0, g: -6, until: 2, pan: -0.3, ring: 3 }, { v: 0, inst: 'kantele', part: 'bonesF', oct: 0, g: -9, until: 1, pan: 0.35, ring: 3, wet: -4 },
      { v: 1, inst: 'key', part: 'flora', g: 2, pan: 0.34, wet: -8 },
      { v: 2, inst: 'viol', part: 'ebba', g: 0, pan: -0.28, wet: -7 },
      { v: 3, inst: 'harp', part: 'arp', g: -7, ring: 1.5, pan: 0.05, wet: -9 },
      { v: 4, inst: 'bass', part: 'low', oct: 0, g: -8 }, { v: 4, inst: 'piano', part: 'step', g: -9, ring: 0, pan: -0.1 },
      { v: 5, inst: 'celesta', part: 'leaf', oct: 0, g: -13, pan: 0.5, ring: 3, wet: -2 }, { v: 5, inst: 'strings', part: 'str', g: -9, wet: -5 },
    ],
  };
})();

// ================================================================= 12  High Water — her mother's four notes, going round and round
const s12: Song = (() => {
  const v: Record<string, string> = { Dm: 'D2 A2 D3 F3 A3', C: 'C2 G2 C3 E3 G3', Gm: 'G2 D3 G3 Bb3 D4', DF: 'F2 A2 D3 F3 A3', Bb: 'Bb1 F2 Bb2 D3 F3', DA: 'A1 A2 D3 F3 A3', Am: 'A1 A2 C3 E3 A3' };
  const cell: Record<string, string> = { Dm: 'D3 A3 C4 Bb3', C: 'C3 G3 Bb3 A3', Gm: 'G3 D4 F4 E4', DF: 'D3 A3 C4 Bb3', Bb: 'Bb2 F3 A3 G3', DA: 'A2 A3 C4 Bb3', Am: 'A2 E3 G3 F3' };
  const slow = ['Dm', 'Dm', 'C', 'C', 'Gm', 'Gm', 'DF', 'DF', 'Bb', 'Bb', 'C', 'C', 'DA', 'Am', 'Dm', 'Dm'], fast = ['Dm', 'C', 'Gm', 'DF', 'Bb', 'C', 'Am', 'Dm'];
  const H = (n: string[]) => h3(n.map((x) => v[x]).join(' | '));
  const ost = (n: string[]) => part(n.map((x, i) => { const [a, b, c, d] = cell[x].split(' '); return i % 2 ? `${a}s> ${b}s- ${c}s- ${d}s ${a}s- ${b}s- ${c}s> ${d}s- ${a}s- ${b}s ${c}s- ${d}s-` : `${a}s> ${b}s- ${c}s- ${d}s> ${a}s- ${b}s- ${c}s> ${d}s- ${a}s- ${b}s> ${c}s- ${d}s-`; }).join(' | '), 3);
  const all = (n: string[]) => ({ low: held(H(n), [0, 1]), ost: ost(n), heart: figure(H(n).map(() => [{ t: 0, d: 3, m: [36, 38, 40] }]), ['0h.', '-'], 3), drum: figure(H(n).map(() => [{ t: 0, d: 3, m: [36, 38, 40] }]), ['0q 2e- 1e- 0e- 1e-', '0q. 1e- 1e 2e=', '0q 2e- 1e- 0e- 1e-', '0e 1e- 0e- 1e- 1e 1e-'], 3), oct: figure(H(n), ['0h.', '0h 0q-'], 3), str: held(H(n), [2, 3, 4]) });
  const T = augment(part(THEME_AEOL, 3), 3, 2), hi = 'A4h.~ | A4h. | G4h.~ | A4h. | D5h.~ | D5h.~ | D5h. | A4h. | F4h.~ | F4h. | E4h.~ | G4h. | D4h.~ | C4h. | A3h.~ | A3h.';
  const Dm = 'D3 A3 D4 F4 A4', HF = h3(`${Dm} | C3 G3 C4 E4 G4 | G2 Bb3 D4 G4 Bb4 | F2 A3 D4 F4 A4 | Bb2 Bb3 D4 F4 Bb4 | C3 C4 E4 G4 C5 | A2 A3 D4 F4 A4 ; A2 A3 C4 E4 A4 @2 | D3 A3 D4 A4 D5 | D3 A3 D4 A4 D5 | D3 A3 D4 A4 D5`), HR = h3('D2 A2 D3 A3 D4 | D2 A2 D3 A3 D4');
  return {
    id: 'high-water', trim: -1.7, key: -2, bpm: 98, beats: 3, grid: 0.5, form: ['A', 'X', 'A', 'M'], entry: ['A', 'X'], fin: ['fin'], rest: 'rest', voices: 6,
    sections: {
      A: sec(3, H(slow), { ...all(slow), mel: T, hi, fog: join(part('D2h.+h. ', 6), none(15)), bell: join(none(4), part('D5h.', 3), none(5), part('C5h.', 3), none(5)) }, { dyn: [0.9, 0.95, 1, 1, 1, 1.04, 1, 0.96, 1, 1.04, 1.08, 1.1, 1.06, 1, 0.94, 0.9] }),
      /** the music box from chapter one, somewhere out in it */
      X: sec(3, H(fast), { ...all(fast), box: THEME_AEOL, hi: 'rh. | rh. | rh. | rh. | F4h.~ | E4h.~ | C4h.~ | A3h.', fog: none(8), mel: none(8) }),
      M: sec(3, H(['Dm', 'Dm', 'Dm', 'Dm', 'Bb', 'Bb', 'C', 'Am']), { ...all(['Dm', 'Dm', 'Dm', 'Dm', 'Bb', 'Bb', 'C', 'Am']), hi: 'rh. | rh. | D4h.~ | D4h.~ | F4h.~ | F4h.~ | G4h.~ | E4h.', fog: join(none(1), part('D2h.+h.', 6), none(6)), mel: 'rh. | rh. | rh. | rh. | D4h.~ | D4h. | C4h.~ | C4h.' }),
      fin: sec(3, HF, { low: held(HF, [0, 1, 2, 3]), str: held(HF, [1, 2, 3]), mel: none(10), hi: hold(THEME_AEOL, 2), fog: join(none(8), part('D2h.+h.', 6), none(1)), heart: join(part('C2h.', 3), none(9)), oct: figure(HF, ['0h.', '0h.', '0h.', '0h.', '0h.', '0h.', '0h.', '0h.', '-', '-'], 3), box: join(none(8), part('rq D4h | A4h.', 3)) }, { pace: [1.5, 1.5, 1.5, 1.5, 1.55, 1.6, 1.7, 1.8, 1.8, 1.8], dyn: [0.9, 0.9, 0.95, 0.95, 1, 1.05, 0.95, 0.8, 0.7, 0.6] }),
      rest: sec(3, HR, { low: held(HR, [0, 1]), heart: figure(HR.map(() => [{ t: 0, d: 3, m: [36] }]), ['0h.=', '-'], 3) }, { pace: [1.6, 1.6] }),
    },
    layers: [
      { v: 0, inst: 'strings', part: 'low', g: -4, wet: -8 }, { v: 0, inst: 'drum', part: 'heart', g: -4, wet: -5 }, { v: 0, inst: 'foghorn', part: 'fog', g: -9, pan: -0.45, wet: 1 },
      { v: 1, inst: 'spicc', part: 'ost', g: -5, pan: -0.12, ring: 0, wet: -13 },
      { v: 2, inst: 'drum', part: 'drum', g: -5, wet: -10 },
      { v: 3, inst: 'horn', part: 'mel', g: 2, pan: 0.2, wet: -4 }, { v: 3, inst: 'box', part: 'box', oct: 1, g: -5, pan: 0.4, wet: -2 },
      { v: 4, inst: 'viol', part: 'hi', g: -2, pan: -0.25, wet: -6 },
      { v: 5, inst: 'piano', part: 'oct', oct: 0, g: -3, ring: 0 }, { v: 5, inst: 'bell', part: 'bell', g: -12, pan: 0.5, ring: 6, wet: 0 },
      { v: 6, inst: 'strings', part: 'str', oct: 1, g: -8, wet: -5 }, { v: 6, inst: 'key', part: 'hi', oct: 1, g: -13, pan: 0.3, wet: -3 },
    ],
  };
})();

// ================================================================= 13  Perigee — one old woman, one old piano, half the speed
const s13: Song = (() => {
  const lh = (h: Voicing[][]) => figure(h, ['0q- 1h=', '0q- 2h='], 3), all = (h: Voicing[][]) => ({ lh: lh(h), pad: held(h, [1, 2]), deep: held(h, [0]), far: figure(h, ['-', 'xh 5q=', '-', '-'], 3) });
  const HF = h3(`${EM} | ${C} | A2 A3 D4 F#4 A4 | A2 A3 D4 E4 A4`), HR = h3('D3 A3 D4 A4 D5 | D3 A3 D4 A4 D5');
  return {
    id: 'perigee', trim: 2.5, key: 0, bpm: 54, beats: 3, grid: 0.5, form: ['A', 'B', 'A', 'L'], entry: [], fin: ['fin'], rest: 'rest', voices: 4,
    sections: {
      A: sec(3, HA, { ...all(HA), mel: THEME, alto: ALTO }, { dyn: ARC, pace: [1, 1, 1, 1.04, 1, 1.02, 1.05, 1.15] }),
      B: sec(3, HB, { ...all(HB), mel: THEME_B, alto: ALTO_B }, { dyn: ARC, pace: [1, 1, 1, 1.03, 1, 1.03, 1.05, 1.15] }),
      L: sec(3, HL, { ...all(HL), mel: 'rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh.', signe: 'D4h.- | A4h.- | C5h.- | B4h.- | rh. | rh. | rh. | rh.', alto: 'rh. | rh. | rh. | rh. | B3h.~ | C4h.~ | A3h.~ | A3h.' }),
      /** she stops on the way up, before the end of the tune */
      fin: sec(3, HF, { ...all(HF), mel: 'D4q A4h | C5h B4q | A4h. | rh.', alto: 'G3h~ B3q | E4h.~ | D4h.~ | D4h.' }, { pace: [1.1, 1.2, 1.3, 1.4], dyn: [1, 0.95, 0.8, 0.6] }),
      rest: sec(3, HR, { pad: held(HR, [1]), far: 'rh. | rh.' }, { pace: [1.4, 1.4] }),
    },
    layers: [
      { v: 0, inst: 'piano', part: 'mel', g: 3, pan: 0.05, ring: 0.8, wet: -9, hum: 14 }, { v: 0, inst: 'piano', part: 'signe', g: 0, ring: 1.5, wet: -7 }, { v: 0, inst: 'piano', part: 'lh', g: -4, pan: -0.12, ring: 0.6, wet: -10, hum: 16 },
      { v: 1, inst: 'reed', part: 'pad', g: -12, wet: -5 },
      { v: 2, inst: 'glass', part: 'far', oct: 0, g: -16, pan: 0.4, ring: 5, wet: 2 },
      { v: 3, inst: 'strings', part: 'pad', g: -14, wet: -3 },
      { v: 4, inst: 'viol', part: 'alto', g: -10, pan: -0.3, wet: -3 },
    ],
  };
})();

/** The letting go. Layers come in with AudioFrame.ending; `glory` is the whole tune with everybody in it, and then they leave one by one. */
export const RELEASE: Song = polite((() => {
  const HAr = h3(`${D} | ${BM} | ${G} | ${DF} | ${BM} | C#3 A3 E4 A4 C#5 ; ${D} @1 | ${G} ; A2 A3 C#4 E4 G4 @2 | ${D}`), T = 'D3 A3 D4 F#4 A4', GD = 'D3 B3 D4 G4 B4';
  const HC = h3(`${T} | ${T} | ${GD} | ${T} | ${T} | ${GD} | ${T} | ${T} | ${T} | ${T} | ${T} | ${T}`);
  const all = (h: Voicing[][]) => ({ pad: held(h, [1, 2]), str: held(h, [1, 2, 3]), high: held(h, [3, 4]), lh: figure(h, ['0q 1q- 2q-', '0q 2q- 1q-'], 3), arp: figure(h, ['0e 1e- 2e- 3e 4e- 5e-', '6e 5e- 4e- 3e 2e- 1e-'], 3), low: held(h, [0]), kan: figure(h, ["xe 4e- 3e= xe 5e- 4e=", "xe 3e- 4e= xe 4e- 5e="], 3), drum: figure(h.map(() => [{ t: 0, d: 3, m: [36, 38, 40] }]), ['0q 2e= 1e- 2q=', '0q 1q= 1e- 2e='], 3), spark: figure(h, ['xh 4e- 5e-', 'xq. 6e- 5q='], 3) });
  const FLORA_HOME = 'F#5q.~ E5e~ D5q | B4e D5e B4q A4q | D5h G5q~ | F#5q~ E5q~ D5q | F#5h~ E5q~ | E5q F#5h~ | D5q~ D5q~ C#5q~ | D5h.', SIGNE_HOME = 'D4h.~ | D4h. | A4h.~ | A4h. | F#4h. | C#5q D5h~ | B4h~ A4q~ | A4h.', ALTO_HOME = 'F#4h~ E4q~ | D4h. | B3h~ D4q~ | D4h A3q | D4h.~ | E4q~ F#4h | D4h~ C#4q~ | D4h.';
  const p = (s: string) => part(s, 3), off = (n: number) => none(12 - n);
  return {
    id: 'release', trim: -1.5, key: 0, bpm: 60, beats: 3, grid: 0.5, form: ['A', 'B', 'A'], entry: [], fin: ['home', 'tag', 'coda', 'hush', 'box'], rest: 'after', voices: 1,
    sections: {
      A: sec(3, HA, { ...all(HA), mel: THEME, flora: FLORA, signe: 'D4h.~ | D4h. | G4h.~ | A4h. | G4h.~ | G4h. | D4h~ E4q~ | D4h.', alto: ALTO }, { dyn: ARC }),
      B: sec(3, HB, { ...all(HB), mel: THEME_B, flora: FLORA_B, signe: 'G4h.~ | F#4h. | E4h.~ | D4h. | C4h.~ | D4h. | C4h.~ | E4h.', alto: ALTO_B }, { dyn: ARC }),
      home: sec(3, HAr, { ...all(HAr), mel: THEME_HOME, flora: FLORA_HOME, signe: SIGNE_HOME, alto: ALTO_HOME }, { dyn: [0.95, 1, 1.05, 1.02, 1.08, 1.2, 1.08, 1], pace: [1, 1, 1, 1, 1, 1.03, 1.03, 1.03] }),
      /** the last four bars again, wider: once to say it and once to mean it */
      tag: sec(3, HAr.slice(4), Object.fromEntries(Object.entries({ ...all(HAr), mel: THEME_HOME, flora: FLORA_HOME, signe: SIGNE_HOME, alto: ALTO_HOME }).map(([k, x]) => [k, (typeof x === 'string' ? p(x) : x).slice(4)])), { dyn: [1.2, 1.32, 1.18, 1.05], pace: [1.06, 1.14, 1.2, 1.25] }),
      /** go on, now. go on. go on. */
      coda: sec(3, HC, {
        str: join(held(HC, [1, 2, 3]).slice(0, 7), off(7)), pad: join(held(HC, [1, 2]).slice(0, 9), off(9)), high: off(0), lh: join(figure(HC, ['0q 1q- 2q-', '0q 2q- 1q-'], 3).slice(0, 6), p('[D3 A3]h.-'), off(7)), arp: join(figure(HC, ['0e 1e- 2e- 3e 4e- 5e-', '6e 5e- 4e- 3e 2e- 1e-'], 3).slice(0, 5), p('D3e- B3e- D4e- G4q.='), off(6)),
        low: join(figure(HC, '0h.', 3).slice(0, 4), off(4)), kan: none(12), drum: join(p('C2h.'), off(1)), spark: none(12), alto: join(p('D4h.~ | D4h.~ | D4h.~ | D4h.'), off(4)), signe: join(p('rh. | D4q A4h~ | B4h~ A4q~ | A4h.'), off(4)), flora: none(12),
        goon: join(none(4), p('D4q- A4h- | rh. | rh.'), off(7)), goon2: join(none(6), p('D4q- A4h- | rh. | rh.'), off(9)), goon3: join(none(9), p('D4h.= | A4h.= | rh.')),
      }, { dyn: [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.66, 0.64, 0.7, 0.62, 0.6], pace: [1.12, 1.12, 1.15, 1.18, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5, 1.6, 2] }),
      hush: sec(3, h3(`${T} | ${T} | ${T}`), {}, { pace: [1.25, 1.25, 1.25] }),
      /** Under the credits a child's music box runs down, and does not reach the end of the tune. Something very far off does it for her. */
      box: sec(3, [...HAr, ...h3(`${T} | ${T} | ${T}`)], { wind: join(p(THEME_HOME).slice(0, 7), p('rh. | rh. | rh. | rh.')), last: join(p('rh. | rh. | rh. | rh. | rh. | rh. | rh. | rh. | D4h.- | rh. | rh.')) }, { pace: [1.05, 1.08, 1.12, 1.18, 1.26, 1.4, 1.66, 1.1, 1.3, 1.5, 1.5], dyn: [1, 0.98, 0.95, 0.92, 0.88, 0.84, 0.78, 1, 1, 1, 1] }),
      after: sec(3, h3(`${T} | ${T}`), {}, { pace: [2, 2] }),
    },
    layers: [
      { v: 0, inst: 'piano', part: 'mel', g: 2, ring: 0.8, wet: -9, pan: 0.04, hum: 12 }, { v: 0, inst: 'piano', part: 'lh', g: -5, ring: 0.5, wet: -10, pan: -0.1 },
      { v: 0, inst: 'reed', part: 'pad', g: -9, at: 0.03, wet: -6 }, { v: 0, inst: 'strings', part: 'str', g: -7, at: 0.1, wet: -5 }, { v: 0, inst: 'harp', part: 'arp', g: -6, at: 0.18, pan: -0.25, ring: 1.5, wet: -8 },
      { v: 0, inst: 'bass', part: 'low', g: -5, at: 0.26 }, { v: 0, inst: 'viol', part: 'mel', g: 0, at: 0.3, pan: -0.15, wet: -6 }, { v: 0, inst: 'key', part: 'flora', g: -4, at: 0.42, pan: 0.32, wet: -7 },
      { v: 0, inst: 'kantele', part: 'kan', g: -12, at: 0.5, pan: 0.42, ring: 0.5, wet: -9 }, { v: 0, inst: 'celesta', part: 'spark', oct: 1, g: -13, at: 0.55, pan: 0.5, ring: 3, wet: -3 }, { v: 0, inst: 'drum', part: 'drum', g: -8, at: 0.62, wet: -8 },
      { v: 0, inst: 'horn', part: 'signe', g: -4, at: 0.7, pan: 0.18, wet: -2 }, { v: 0, inst: 'viol', part: 'alto', g: -7, at: 0.78, pan: -0.42, wet: -6 }, { v: 0, inst: 'key', part: 'mel', oct: 1, g: -10, at: 0.85, pan: 0.1, wet: -4 },
      { v: 0, inst: 'piano', part: 'goon', oct: 1, g: -3, ring: 3, wet: -3 }, { v: 0, inst: 'celesta', part: 'goon2', oct: 1, g: -8, ring: 4, wet: 0, pan: 0.15 }, { v: 0, inst: 'glass', part: 'goon3', oct: 1, g: -8, ring: 8, wet: 4, pan: 0 },
      { v: 0, inst: 'box', part: 'wind', oct: 1, g: -3, ring: 2, wet: -8, pan: 0.05 }, { v: 0, inst: 'glass', part: 'last', oct: 1, g: -6, ring: 8, wet: 5, pan: 0 },
    ],
  };
})());

// ================================================================= title, and the page between chapters
export const TITLE: Song = polite((() => {
  const all = (h: Voicing[][]) => ({ lh: figure(h, ['0q- 1h=', '0q- 2h='], 3), pad: held(h, [1, 2]), glint: figure(h, ['-', '-', 'xh 5q=', '-'], 3) });
  return {
    id: 'title', key: 0, bpm: 72, beats: 3, grid: 0.5, form: ['I', 'A', 'L', 'B', 'A', 'L', 'I'], entry: [], fin: ['A'], rest: 'I', voices: 1,
    sections: {
      I: sec(3, HREST, { pad: held(HREST, [1, 2]), lh: figure(HREST, ['0q- 1h=', '-'], 3), glint: 'rh. | rh. | rq B4h= | rh.' }),
      A: sec(3, HA, { ...all(HA), mel: THEME, alto: ALTO }, { dyn: ARC, pace: [1, 1, 1, 1.03, 1, 1.02, 1.05, 1.12] }),
      B: sec(3, HB, { ...all(HB), mel: THEME_B, alto: ALTO_B }, { dyn: ARC, pace: [1, 1, 1, 1.03, 1, 1.02, 1.05, 1.12] }),
      L: sec(3, HL, { ...all(HL), mel: 'D4h.- | A4h.- | C5h.- | B4h.- | rh. | rh. | rh. | rh.', alto: 'rh. | rh. | rh. | rh. | B3h.~ | C4h.~ | A3h.~ | A3h.' }),
    },
    layers: [
      { v: 0, inst: 'piano', part: 'mel', g: 2, ring: 0.8, pan: 0.05, wet: -8, hum: 12 }, { v: 0, inst: 'piano', part: 'lh', g: -5, ring: 0.6, pan: -0.12, wet: -10, hum: 12 }, { v: 0, inst: 'reed', part: 'pad', g: -10, wet: -5 },
      { v: 0, inst: 'glass', part: 'glint', oct: 0, g: -15, pan: 0.4, ring: 5, wet: 2 }, { v: 0, inst: 'viol', part: 'alto', g: -12, pan: -0.3, wet: -2 },
    ],
  };
})());
export const between = (key: number): Song => {
  const H = h4(`${D} | ${D} | D3 B3 D4 G4 B4 | ${D}`);
  return { id: 'between', trim: 4, key, bpm: 50, beats: 4, grid: 0.5, form: ['H'], entry: [], fin: ['H'], rest: 'H', voices: 1, sections: { H: sec(4, H, { a: held(H, [1, 2]), b: held(H, [2, 4]), c: figure(H, ['0w=', '-', '-', '-'], 4) }) },
    layers: [{ v: 0, inst: 'reed', part: 'a', g: -9, wet: -4 }, { v: 0, inst: 'halo', part: 'b', g: -13, wet: 0 }, { v: 0, inst: 'piano', part: 'c', g: -8, ring: 4, wet: -4 }] };
};

export const SONGS: Record<string, Song> = Object.fromEntries([s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13].map((s) => [s.id, polite(s)]));
export const songFor = (id: string, n: number): Song => SONGS[id] ?? Object.values(SONGS)[Math.max(0, Math.min(12, n - 1))];
