// The instrument cupboard. Notes are made on the bench a few milliseconds at a time, the ones about to be needed first;
// a few widely spaced notes of everything come before the rest, so there is always something to play.
import { bar, blow, body, cicadas, creak, cricket, fire, flare, foam, foghorn, gull, gurgle, hiss, ice, knock, paper, pink, piano, pluck, rain, ratchet, skin, songbird, spicc, splash, step, thunder, thunk, whaleSong, type Clip, type Job } from './dsp.ts';
import { toBuffer } from './desk.ts';
import type { InstName } from './score.ts';

export type Kind = 'piano' | 'pianoSoft' | 'harp' | 'kantele' | 'box' | 'celesta' | 'glass' | 'bell' | 'spicc' | 'foghorn' | 'drum';
const RANGE: Record<Kind, [number, number, number]> = { piano: [33, 85, 4], pianoSoft: [33, 85, 4], harp: [38, 86, 4], kantele: [46, 90, 4], box: [67, 87, 5], celesta: [60, 100, 5], glass: [58, 98, 5], bell: [74, 74, 1], spicc: [36, 72, 4], foghorn: [38, 38, 1], drum: [36, 40, 2] };
const MAKE: Record<Kind, (m: number) => Job> = { piano: (m) => piano(m, 1), pianoSoft: (m) => piano(m, 0), harp: (m) => pluck(m, 'harp'), kantele: (m) => pluck(m, 'kantele'), box: (m) => bar(m, 'box'), celesta: (m) => bar(m, 'celesta'), glass: (m) => bar(m, 'glass'), bell: (m) => bar(m, 'bell'), spicc: (m) => spicc(m), foghorn: (m) => foghorn(m), drum: (m) => skin(m) };
const GROUNDS = ['sand', 'grass', 'stone', 'wet', 'wood', 'snow', 'ice'];
/** Seconds, and semitones above the key's low D. The first and last are things you have heard before. */
const WHALE: [number, number][][] = [
  [[0, -2], [0.7, 0], [2.0, 0], [3.3, 7], [4.4, 7], [5.6, 10], [6.3, 10], [7.4, 9], [9, 9]],
  [[0, 7], [1.2, 7], [2.6, 4], [3.4, 4], [4.6, 2], [6.4, 0], [7.2, 0]],
  [[0, -5], [0.9, -5], [2.2, 0], [3.6, 0], [4.7, 2], [5.6, 4], [7.6, 4.2], [8.4, 2]],
];
const one: Record<string, () => Job> = {
  pink: () => pink(), foam: () => foam(), gurgle: () => gurgle(), rain: () => rain(), thunder0: () => thunder(3), thunder1: () => thunder(12), hiss: () => hiss(), flare: () => flare(), fire: () => fire(), blow: () => blow(), cicadas: () => cicadas(), ratchet: () => ratchet(),
  cricket0: () => cricket(3650), cricket1: () => cricket(3980), 'splash-s': () => splash(0.12, 5), 'splash-m': () => splash(0.45, 6), 'splash-l': () => splash(1, 7), 'oar0': () => splash(0.05, 8), oar1: () => splash(0.08, 9),
  tick: () => knock(1250, 0.6), press: () => knock(620, 1.1), back: () => knock(430, 1.2), paper0: () => paper(0), paper1: () => paper(1), paper2: () => paper(2), petal: () => paper(3), drift: () => drift(),
};
for (const k of [0, 1, 2]) { one['whale' + k] = () => whaleSong(WHALE[k], k + 2); one['gull' + k] = () => gull(k * 9 + 4); one['bird' + k] = () => songbird(k * 5 + 2); one['ice' + k] = () => ice(k * 3 + 5); one['creak' + k] = () => creak(k * 4 + 3); for (const g of GROUNDS) one[`step-${g}${k}`] = () => step(g, k); }
for (const k of [0, 1]) one['thunk' + k] = () => thunk(k + 1);
/** Not a sound: the small unsteadiness of a hand, used to bend pitch and pressure. */
function* drift(): Job { const sr = 8000, n = sr * 13, ch = [new Float32Array(n)], K = 91, v = Array.from({ length: K }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1 * 2 - (Math.sin(i * 12.9898) > 0 ? 1 : -1)); for (let i = 0; i < n; i++) { const q = i / n * K, a = q | 0, x = q - a, s = x * x * (3 - 2 * x); ch[0][i] = v[a] + (v[(a + 1) % K] - v[a]) * s; } yield; return { sr, ch }; }

interface Task { key: string; make: () => Job; prio: number; job?: Job }
export const KINDS: Partial<Record<InstName, Kind[]>> = { piano: ['piano', 'pianoSoft'], harp: ['harp'], kantele: ['kantele'], box: ['box'], celesta: ['celesta'], glass: ['glass'], bell: ['bell'], spicc: ['spicc'], foghorn: ['foghorn'], drum: ['drum'] };

export class Bank {
  private notes = new Map<Kind, Map<number, AudioBuffer>>(); private misc = new Map<string, AudioBuffer>(); private clips = new Map<string, Clip>();
  private tasks: Task[] = []; private asked = new Set<string>(); /** ms spent at the bench */ spent = 0; onReady?: (key: string) => void;
  get idle() { return !this.tasks.length; }
  /** Ask for instruments; `prio` 0 is now. */
  instruments(ks: Kind[], prio: number) {
    for (const k of ks) { const [a, b, s] = RANGE[k], all: number[] = []; for (let m = a; m <= b; m += s) all.push(m); all.forEach((m, i) => this.add(`${k}:${m}`, () => MAKE[k](m), prio + (i % 3 === 1 ? 0 : 1) + (k === 'pianoSoft' ? 1 : 0))); }
  }
  sounds(ns: string[], prio: number) { for (const n of ns) if (one[n]) this.add(n, one[n], prio); }
  /** For things only the caller knows how to make (the room, the fiddles' bodies). */
  special(key: string, make: () => Job, prio: number) { this.add(key, make, prio); }
  private add(key: string, make: () => Job, prio: number) { if (this.asked.has(key)) { const t = this.tasks.find((x) => x.key === key); if (t && prio < t.prio) t.prio = prio; return; } this.asked.add(key); this.tasks.push({ key, make, prio }); }
  /** Work for about `ms` milliseconds. */
  pump(ms: number, now: () => number = () => performance.now()) {
    const t0 = now(); let cur: Task | undefined;
    while (this.tasks.length && now() - t0 < ms) {
      if (!cur) { cur = this.tasks.find((t) => t.job) ?? this.tasks.reduce((a, b) => (b.prio < a.prio ? b : a)); cur.job ??= cur.make(); }
      const r = cur.job!.next(); if (!r.done) continue;
      const { key } = cur, i = key.indexOf(':'); this.tasks.splice(this.tasks.indexOf(cur), 1); cur = undefined;
      if (i > 0) { const k = key.slice(0, i) as Kind; if (!this.notes.has(k)) this.notes.set(k, new Map()); this.notes.get(k)!.set(+key.slice(i + 1), toBuffer(r.value)); } else if (key[0] === '@') this.clips.set(key, r.value); else this.misc.set(key, toBuffer(r.value));
      this.onReady?.(key);
    }
    this.spent += now() - t0;
  }
  note(k: Kind, m: number): { buf: AudioBuffer; rate: number } | null { const N = this.notes.get(k); if (!N) return null; let best = -1, bd = 1e9; for (const x of N.keys()) { const d = Math.abs(x - m) + (x < m ? 0.1 : 0); if (d < bd) { bd = d; best = x; } } return best < 0 ? null : { buf: N.get(best)!, rate: Math.pow(2, (m - best) / 12) }; }
  drum(m: number) { return this.notes.get('drum')?.get(m) ?? null; }
  sound(n: string) { return this.misc.get(n) ?? null; }
  clip(n: string) { return this.clips.get(n) ?? null; }
}
export const bodyJob = (sr: number, big: number, ring: number): Job => body(sr, big, 7 + big * 10, ring);
