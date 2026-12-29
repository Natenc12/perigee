// The trailer's sound, made by the game's own sound engine on an offline clock: 'music' is the closing song with the band joining in; 'world' is the sea, the wind and what happens in the picture.
import { Bank } from '../../src/audio/bank.ts'; import { Engine } from '../../src/audio/index.ts'; import { RELEASE } from '../../src/audio/score.ts';
(window as any).go = async (o: any) => {
  const sr = 48000, C = new OfflineAudioContext(2, Math.ceil(o.secs * sr), sr), bank = new Bank(), e: any = new Engine(C as any, bank, false), world = o.track === 'world'; e.desk.volumes(0.9, 0.95);
  const lamp = { id: 'l', lit: false, at: [0, 0, 1] }, def = { id: 'perigee', n: 13, palette: 'prussian', lamps: [lamp], boats: [{}], rafts: [], ice: {}, whales: [{}], sluices: [], blooms: [{}], walkers: [{}] }, w: any = { def, lamps: [lamp], walkers: [{ id: 'ebba', pos: [0, 0, 1], state: 'idle' }], active: 0, boats: [], rafts: [], whales: [], blooms: [], sluices: [], moon: { dir: [0, 0, 1], near: 0.5 }, hearth: null, sun: null, eclipse: () => null, litCount: 0, complete: false };
  e.begin(RELEASE, 0, o.lead, 0.1, 0.4); const p = e.player; if (world) { e.fx.want(w); e.sea.want?.(); for (const q of ['out', 'outWet']) p[q].disconnect(); } while (!bank.idle) bank.pump(200);
  const bars: any[] = [], seen = new Set(), ev = (o.events ?? []).slice(); let asked = false;
  const step = () => {
    const t = C.currentTime, T = t - o.lead; p.let = o.let.reduce((v: number, [a, b, x, y]: number[]) => (T >= a ? x + (y - x) * Math.min(1, (T - a) / (b - a)) : v), 0); if (!asked && T > o.finish) { asked = true; p.finish(); }
    if (world) while (ev.length && ev[0].t <= t + 0.05) { const x = ev.shift(); if (x.air) e.sea.scene(x.air, 0, x.level ?? 1); else if (x.sing !== undefined) e.fx.sing([0, 0, 1], x.sing, x.v ?? 0.2, 0); else if (x.shot) e.fx.shot(x.shot, x.v ?? 0.3, { at: [0, 0, 1], wet: x.wet ?? 0.3, rate: x.rate ?? 1 }); else e.fx.event({ at: [0, 0, 1], id: 'l', who: 'ebba', ...x.ev }, w, [0, 0, 1]); }
    e.frame({ dt: 0.05, time: t, world: null, focus: [0, 0, 1], right: [1, 0, 0], zoom: o.zoom ?? 0.6, dragging: false, moonSpeed: 0, tide: 0.2, surf: o.surf ?? 0.5, ending: 0, talking: false }); e.tick(0.25); for (const b of p.bars) { const k = b.sec + b.i; if (!seen.has(k)) { seen.add(k); bars.push({ t: b.t0 - o.lead, dur: b.dur, sec: b.sec, i: b.i }); } }
  };
  step(); const Q = 128 / sr, chain = (t: number) => { if (t >= o.secs - 0.01) return; void C.suspend(Math.round(t / Q) * Q).then(() => { step(); chain(t + 0.05); void C.resume(); }); }; chain(0.05);
  const b = await C.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), f = new Float32Array(L.length * 2); let pk = 0; for (let i = 0; i < L.length; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); f[i * 2] = L[i]; f[i * 2 + 1] = R[i]; }
  const u = new Uint8Array(f.buffer); (window as any).out = u; return { len: u.length, pk, bars };
};
