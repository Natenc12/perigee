// node tools/film/mix.mjs parts [id…]   every shot with its own words on it → .tmp/film/p-<id>.mp4 (four at a time)
// node tools/film/mix.mjs join          the parts, the dissolves and the sound → .tmp/film/trailer.mp4 (1080p); `small` makes trailer-720.mp4 from it
import { execFileSync, spawn } from 'node:child_process'; import { existsSync, readFileSync } from 'node:fs'; import { CUT, LEAD, times } from './cut.mjs';
const F = '.tmp/film', [, , mode, ...ids] = process.argv, cut = times(JSON.parse(readFileSync(`${F}/bars.json`))), titles = JSON.parse(readFileSync(`${F}/titles.json`)), TAIL = 1, /** one gain for the whole film: the song keeps its own quiet and loud */ GAIN = 3, fps = 30, fr = (t) => Math.round(t * fps), end = fr(cut.at(-1).to + TAIL) / fps, X = 0.7;
const run = (a) => new Promise((ok, no) => { const p = spawn('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'] }); p.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())); }), S = 'fps=30,scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p';
if (mode === 'parts') {
  const jobs = cut.filter((c) => !ids.length || ids.includes(c.id)).map((c) => async () => {
    const i = cut.findIndex((x) => x.id === c.id), last = i === cut.length - 1, a = fr(c.from), len = fr(last ? end : c.to) - a + (cut[i + 1]?.id === 'c0' ? fr(X) : 0), inp = ['-i', `${F}/${c.id}.mp4`], g = [`[0:v]${S},tpad=stop_mode=clone:stop_duration=2,trim=end_frame=${len},setpts=PTS-STARTPTS[v0]`]; let n = 1, v = 'v0';
    if (c.id === 'a2' && existsSync(`${F}/hand/0000.png`)) { inp.push('-framerate', '30', '-i', `${F}/hand/%04d.png`); g.push(`[${n++}:v]format=rgba[h]`, `[${v}][h]overlay=eof_action=pass[vh]`); v = 'vh'; }
    for (const [k, t] of titles.entries()) { if (t.from < c.from - 0.01 || t.from >= c.to) continue; const at = t.from - a / fps, d = (t.hold ? end : t.to) - t.from, q = d < 3.2, x = q ? 0.28 : 0.6, y = q ? 0.22 : 0.5; inp.push('-loop', '1', '-framerate', '30', '-t', d.toFixed(3), '-i', `${F}/t-${k}.png`); g.push(`[${n++}:v]format=rgba,fade=in:st=0:d=${x}:alpha=1${t.hold ? '' : `,fade=out:st=${(d - y).toFixed(3)}:d=${y}:alpha=1`},setpts=PTS+${at.toFixed(3)}/TB[t${k}]`, `[${v}][t${k}]overlay=eof_action=pass[w${k}]`); v = `w${k}`; }
    await run([...inp, '-filter_complex', g.join(';'), '-map', `[${v}]`, '-frames:v', String(len), '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '9', '-pix_fmt', 'yuv420p', `${F}/p-${c.id}.mp4`]); console.log(c.id, len);
  });
  await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift()); ) await j(); }));
}
if (mode === 'join') {
  const c0 = cut.at(-1), inp = ['-f', 'lavfi', '-i', `color=c=0x0a0f2c:s=1920x1080:r=30:d=${LEAD + X}`, ...cut.flatMap((c) => ['-i', `${F}/p-${c.id}.mp4`]), '-i', `${F}/music.wav`, '-i', `${F}/world.wav`], N = cut.length, TB = 'fps=30,settb=1/30';
  const g = [`[0:v]${S},${TB}[dark]`, ...cut.map((c, i) => `[${i + 1}:v]setsar=1,${TB}[${c.id}]`), `[dark][a1]xfade=transition=fade:duration=${X}:offset=${LEAD},${TB}[open]`, `[open]${cut.slice(1, -1).map((c) => `[${c.id}]`).join('')}concat=n=${N - 1}:v=1,${TB}[run]`, `[run][c0]xfade=transition=fade:duration=${X}:offset=${fr(c0.from) / fps},fade=out:st=${end - 1.4}:d=1.4:color=0x0a0f2c,format=yuv420p[v]`,
    `[${N + 1}:a]volume=1.0[m]`, `[${N + 2}:a]volume=0.62[w]`, `[m][w]amix=inputs=2:normalize=0,atrim=end=${end},volume=${GAIN}dB,alimiter=limit=0.84:level=disabled:attack=4:release=120,afade=in:st=0:d=1.2,afade=out:st=${end - 3.2}:d=3.2[a]`];
  await run([...inp, '-filter_complex', g.join(';'), '-map', '[v]', '-map', '[a]', '-t', String(end), '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-tune', 'animation', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', `${F}/trailer.mp4`]); console.log('length', end.toFixed(2), 's,', CUT.length, 'shots');
}
if (mode === 'small') execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${F}/trailer.mp4`, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-b:v', '780k', '-maxrate', '2600k', '-bufsize', '5200k', '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', `${F}/trailer-720.mp4`], { stdio: 'inherit' });
