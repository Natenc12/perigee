// node tools/map.mjs <level-id> [--moon lat,lon] [--near 0..1] [--t secs] [--out file.png] [--view lat,lon] 
//   Fast CPU map (no browser). Default: equirectangular chart, north up, lon −180..180. --view gives an orthographic globe from that point.
//   blue = water (darker = deeper), sand/green/grey = land by height & slope, red dots = lamps, yellow = walkers, white = moon, magenta = boats/whales/rafts, cyan lines = 0-contour.
import { load, args } from './lib.mjs'; import { deflateSync, crc32 } from 'node:zlib'; import { writeFileSync, mkdirSync } from 'node:fs'; import { dirname } from 'node:path';
const a = args(), { levelById, LEVELS, World, initOcean, M, G } = await load('tools/headless.ts', 'map', a._); await initOcean();
const def = levelById(a._[0]) ?? LEVELS.find((l) => String(l.n) === a._[0]); if (!def) { console.error('no such level; have', LEVELS.map((l) => l.id).join(' ')); process.exit(1); }
const w = new World(def); if (a.moon) { const m = M.ll(...a.moon.split(',').map(Number)); w.moon.dir = w.moon.target = m; } if (a.near) w.moon.near = w.moon.nearTarget = +a.near;
for (let i = 0; i < 60 * (+a.t || 8); i++) { w.step(); w.events.length = 0; }
const W = a.view ? 900 : 1440, H = a.view ? 900 : 720, px = new Uint8Array(W * H * 3);
const v = a.view && M.ll(...a.view.split(',').map(Number)), up = v && M.tangent([0, 1, 0], v), rt = v && M.cross(up, v);
const dirAt = (x, y) => { if (!v) return M.ll(90 - (180 * (y + 0.5)) / H, (360 * (x + 0.5)) / W - 180); const u = (x / W - 0.5) * 2.1, q = (0.5 - y / H) * 2.1, r = u * u + q * q; if (r > 1) return null; const z = Math.sqrt(1 - r); return [0, 1, 2].map((i) => rt[i] * u + up[i] * q + v[i] * z); };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const d = dirAt(x, y), o = (y * W + x) * 3; if (!d) { px[o] = px[o + 1] = 12; px[o + 2] = 20; continue; }
  const h = w.terrain.height(d), s = w.water.surfaceAt(d), dep = s - h, c = G.cellAt(d); let col;
  const e = 0.01, t1 = M.anyPerp(d), t2 = M.cross(d, t1), hx = w.terrain.height(M.norm(M.mad(d, t1, e))) - h, hy = w.terrain.height(M.norm(M.mad(d, t2, e))) - h, sl = Math.hypot(hx, hy) / (e * 10), shade = M.clamp(0.8 + (hx + hy) * 5, 0.5, 1.15);
  if (w.water.open[c] === 0) col = [215, 230, 240]; else if (dep > 0.02) { const k = M.sat(dep / 1.6); col = [M.lerp(120, 12, k), M.lerp(190, 40, k), M.lerp(205, 95, k)]; if (dep < 0.11) col = [170, 215, 205]; }
  else col = (sl > 0.95 ? [120, 115, 120] : h < 0.05 ? [226, 208, 160] : h < 0.25 ? [210, 200, 140] : [120, 160, 95]).map((q) => q * shade);
  if (w.deck[c] > w.water.bed[c]) col = [205, 120, 205]; if (w.block[c]) col = [70, 40, 40]; if (Math.abs(h) < 0.02) col = col.map((q) => q * 0.8);
  px[o] = M.clamp(col[0], 0, 255); px[o + 1] = M.clamp(col[1], 0, 255); px[o + 2] = M.clamp(col[2], 0, 255);
}
const plot = (p, r, c) => { let x, y; if (v) { const z = M.dot(p, v); if (z < 0) return; x = (M.dot(p, rt) / 2.1 + 0.5) * W; y = (0.5 - M.dot(p, up) / 2.1) * H; } else { const [la, lo] = M.toLL(p); x = ((lo + 180) / 360) * W; y = ((90 - la) / 180) * H; } for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = Math.round(x + i), Y = Math.round(y + j), q = i * i + j * j; if (q > r * r || X < 0 || Y < 0 || X >= W || Y >= H) continue; const o = (Y * W + X) * 3, k = q > (r - 1.6) ** 2 ? [0, 0, 0] : c; px[o] = k[0]; px[o + 1] = k[1]; px[o + 2] = k[2]; } };
for (const p of def.props ?? []) plot(p.at, 3, [90, 60, 40]); for (const q of [...w.boats, ...w.whales, ...w.rafts, ...w.sluices]) plot(q.at, 6, [230, 40, 230]); if (w.hearth) plot(w.hearth, 5, [255, 140, 0]); for (const l of w.lamps) plot(l.at, 6, l.lit ? [255, 230, 80] : [230, 40, 30]); for (const e of w.walkers) plot(e.pos, 6, [255, 240, 0]); plot(w.moon.dir, 10, [255, 255, 255]); plot(M.scale(w.moon.dir, -1), 5, [190, 190, 190]); if (w.sun) plot(w.sun.dir, 9, [255, 120, 40]);
const raw = Buffer.alloc(H * (W * 3 + 1)); for (let y = 0; y < H; y++) Buffer.from(px.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
const ch = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)) >>> 0, 8 + d.length); return b; }; const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
const out = a.out ?? `shots/map-${def.id}.png`; mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))])); console.log(out);
