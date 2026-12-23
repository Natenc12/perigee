// How the music is written down. Parts are strings a musician can read: "A3q D4h | E4h F#4q". Everything is written in D
// and carried to each chapter's key afterwards. A bar that does not add up throws, so a wrong note value never ships.
//   durations  w h q e s, dotted with ".", tied with "+": D4h+q     rest  rq     chord  [D3 A3]h.
//   after a note:  ~ slur into the next   > accent   ' short   - quieter   = much quieter
export interface Ev { /** beats from the bar line */ t: number; /** beats */ d: number; /** midi, low to high */ m: number[]; /** relative velocity */ v: number; slur: boolean; short: boolean }
export type Part = Ev[][];                 // by bar

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, DUR: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };
export const midi = (s: string): number => { const m = /^([A-G])(#|b)?(-?\d)$/.exec(s); if (!m) throw new Error('note? ' + s); return PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
export const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const beats = (s: string) => s.split('+').reduce((a, d) => a + DUR[d[0]] * (d[1] === '.' ? 1.5 : 1), 0);

export function part(src: string, beatsPerBar: number): Part {
  return src.trim().replace(/\|\s*$/, '').split('|').map((bar, bi) => {
    const out: Ev[] = []; let t = 0;
    for (const tok of bar.match(/\[[^\]]*\]\S+|\S+/g) ?? []) {
      const m = /^(\[[^\]]*\]|r|[A-G][#b]?\d)((?:[whqes]\.?)(?:\+[whqes]\.?)*)([~>'=-]*)$/.exec(tok); if (!m) throw new Error(`token "${tok}" in bar ${bi + 1}: ${bar}`);
      const d = beats(m[2]), f = m[3];
      if (m[1] !== 'r') out.push({ t, d, m: (m[1][0] === '[' ? m[1].slice(1, -1).trim().split(/\s+/) : [m[1]]).map(midi).sort((a, b) => a - b), v: (f.includes('>') ? 1.22 : 1) * (f.includes('-') ? 0.72 : 1) * (f.includes('=') ? 0.5 : 1), slur: f.includes('~'), short: f.includes("'") });
      t += d;
    }
    if (Math.abs(t - beatsPerBar) > 1e-6) throw new Error(`bar ${bi + 1} has ${t} beats, wants ${beatsPerBar}: ${bar}`);
    return out;
  });
}

/** Harmony: one or more voicings per bar, bass first, "D3 A3 D4 F#4 A4 | G2 B3 D4 G4 B4 ; A2 A3 D4 E4 A4 @2". */
export interface Voicing { t: number; d: number; m: number[] }
export function harmony(src: string, beatsPerBar: number): Voicing[][] {
  return src.trim().replace(/\|\s*$/, '').split('|').map((bar) => {
    const v = bar.split(';').map((x) => { const at = /@([\d.]+)/.exec(x); return { t: at ? +at[1] : 0, d: 0, m: x.replace(/@[\d.]+/, '').trim().split(/\s+/).map(midi) }; });
    v.forEach((x, i) => { x.d = (v[i + 1]?.t ?? beatsPerBar) - x.t; }); return v;
  });
}
/** Break the harmony into a figure: tokens are voice indices with durations, "0q 2e 3e (34)q", x = rest. Follows chord changes inside the bar. `figs` alternate bar by bar. */
export function figure(h: Voicing[][], figs: string | string[], beatsPerBar: number, oct = 0): Part {
  const F = typeof figs === 'string' ? [figs] : figs;
  return h.map((vs, b) => {
    const out: Ev[] = []; let t = 0; const f = F[b % F.length]; if (f === '-') return out;
    for (const tok of f.trim().split(/\s+/)) {
      const m = /^(x|\d|\(\d+\))((?:[whqes]\.?)(?:\+[whqes]\.?)*)([~>'=-]*)$/.exec(tok); if (!m) throw new Error('figure? ' + tok);
      const d = beats(m[2]), v = vs.reduce((a, x) => (x.t <= t + 1e-6 ? x : a), vs[0]), fl = m[3];
      if (m[1] !== 'x') out.push({ t, d, m: [...new Set([...m[1].replace(/[()]/g, '')].map((i) => { const k = +i, n = v.m.length; return v.m[k < n ? k : k - n + 2] + (k < n ? 0 : 12) + 12 * oct; }))].sort((a, c) => a - c), v: (fl.includes('>') ? 1.22 : 1) * (fl.includes('-') ? 0.72 : 1) * (fl.includes('=') ? 0.5 : 1), slur: fl.includes('~'), short: fl.includes("'") });
      t += d;
    }
    if (Math.abs(t - beatsPerBar) > 1e-6) throw new Error(`figure has ${t} beats, wants ${beatsPerBar}: ${f}`);
    return out;
  });
}
/** Hold chosen voices of the harmony as chords: a pad. */
export const held = (h: Voicing[][], idx: number[], oct = 0): Part => h.map((vs) => vs.map((x) => ({ t: x.t, d: x.d, m: idx.filter((i) => i < x.m.length).map((i) => x.m[i] + 12 * oct), v: 1, slur: true, short: false })));

// ---- transformations
export const shift = (p: Part, semis: number): Part => p.map((b) => b.map((e) => ({ ...e, m: e.m.map((x) => x + semis) })));
/** Re-time a part: `map` sends old beat positions (within `group` old bars) to new ones; every group becomes one bar. */
export function retime(p: Part, bar: number, group: number, map: (t: number) => number): Part {
  const out: Part = []; for (let i = 0; i < p.length; i += group) { const b: Ev[] = []; for (let k = 0; k < group && i + k < p.length; k++) for (const e of p[i + k]) { const a = map(k * bar + e.t), z = map(k * bar + e.t + e.d); b.push({ ...e, t: a, d: z - a }); } out.push(b); } return out;
}
/** Stretch: each old bar fills `n` new bars of the same length (augmentation). Notes across the bar line stay whole. */
export function augment(p: Part, bar: number, n: number): Part {
  const out: Part = Array.from({ length: p.length * n }, () => []); p.forEach((b, i) => { for (const e of b) { const t = e.t * n, k = Math.floor(t / bar + 1e-6); out[i * n + k].push({ ...e, t: t - k * bar, d: e.d * n }); } }); return out;
}
export const join = (...ps: Part[]): Part => ([] as Part).concat(...ps);
/** The same tune a while later: canon. */
export const later = (p: Part, bars: number): Part => p.map((_, i) => p[(i - bars + p.length) % p.length]);
