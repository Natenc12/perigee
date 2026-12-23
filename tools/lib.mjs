import { build } from 'esbuild'; import { mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
/** Bundle a TS entry for node and import it. Unique output per process so agents can run tools concurrently. */
export async function load(entry, name = 'm') {
  mkdirSync('.tmp', { recursive: true }); const out = resolve(`.tmp/${name}-${process.pid}.mjs`);
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error', external: [] });
  const m = await import(pathToFileURL(out)); (await import('node:fs')).unlinkSync(out); return m;
}
export const args = () => { const o = { _: [] }; const a = process.argv.slice(2); for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const [k, v] = a[i].slice(2).split('='); o[k] = v ?? (a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true); } else o._.push(a[i]); return o; };
