// The cut: which shot stands on which bars of the song, and what is heard and written there. Everything is timed from the song's own bars, so the picture cannot drift from the music.
export const LEAD = 2; /** seconds of quiet sea in the dark before the first note */
export const SONG = { secs: 85, lead: LEAD, let: [[0, 12, 0, 0.12], [12, 24, 0.12, 0.4], [24, 28, 0.4, 0.55]], finish: 21.4 };
/** [shot, first bar, first bar of the next shot] */
export const CUT = [['a1', 'A0', 'A2'], ['a2', 'A2', 'A4'], ['a3', 'A4', 'A6'], ['a4', 'A6', 'A7'], ['a5', 'A7', 'home0'], ['h0', 'home0', 'home1'], ['h1', 'home1', 'home3'], ['h3', 'home3', 'home4'], ['h4', 'home4', 'home5'], ['h5', 'home5', 'home6'], ['h6', 'home6', 'home7'], ['h7', 'home7', 'tag0'], ['t0', 'tag0', 'tag2'], ['t2', 'tag2', 'coda0'], ['c0', 'coda0', 'coda5']];
/** Film time of every cut. */
export const times = (bars) => { const at = (k) => LEAD + bars.find((b) => b.sec + b.i === k).t; return CUT.map(([id, a, b]) => ({ id, from: at(a), to: at(b) })); };
export const events = (bars, log) => {
  const T = Object.fromEntries(times(bars).map((x) => [x.id, x])), lit = log('a4'), k = lit ? lit.moon.findIndex((m) => m[2] >= 7) / lit.fps : 1.1, air = { a1: 'prussian', a5: 'dusk', h0: 'wreck', h1: 'whale', h3: 'garden', h4: 'ice', h5: 'noon', h6: 'maple', h7: 'storm', t0: 'dawn' };
  return [{ t: 0, air: 'prussian' }, ...Object.entries(air).slice(1).map(([id, a]) => ({ t: T[id].from - 0.1, air: a })), { t: T.a4.from + Math.max(0, k), ev: { type: 'light' } }, { t: T.a5.from + 0.2, shot: 'oar0', v: 0.3 }, { t: T.a5.from + 1.5, shot: 'oar1', v: 0.3 }, { t: T.h1.from + 0.3, sing: 0, v: 0.26 }, { t: T.h1.from + 2.9, shot: 'blow', v: 0.3 }, { t: T.h3.from + 0.1, ev: { type: 'bloom' } }, { t: T.h4.from + 0.3, shot: 'ice1', v: 0.26 }, { t: T.h4.from + 1.6, shot: 'ice2', v: 0.2 }].sort((a, b) => a.t - b.t);
};
