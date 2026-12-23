import { build } from 'esbuild'; import { mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path'; import { IDS } from './ids.mjs';
/** esbuild plugin: when level ids are named, the level index contains only those files — so one author's half-written chapter never breaks another's tools. */
export const only = (ids) => { const ns = [...new Set(ids.map((x) => (IDS.indexOf(String(x)) + 1) || +x).filter((n) => n >= 1 && n <= 13))]; if (!ns.length) return []; const f = (n) => String(n).padStart(2, '0');
  return [{ name: 'only', setup(b) { b.onLoad({ filter: /src\/levels\/index\.ts$/ }, () => ({ loader: 'ts', contents: ns.map((n) => `import { L${f(n)} } from './l${f(n)}.ts';`).join('\n') + `\nexport const LEVELS = [${ns.map((n) => 'L' + f(n)).join(',')}];\nexport const levelById = (id: string) => LEVELS.find((l) => l.id === id || String(l.n) === id);` })); } }]; };
/** Bundle a TS entry for node and import it. Unique output per process so agents can run tools concurrently. */
export async function load(entry, name = 'm', ids = []) {
  mkdirSync('.tmp', { recursive: true }); const out = resolve(`.tmp/${name}-${process.pid}.mjs`);
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error', plugins: only(ids) });
  const m = await import(pathToFileURL(out)); (await import('node:fs')).unlinkSync(out); return m;
}
export const args = () => { const o = { _: [] }; const a = process.argv.slice(2); for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const [k, v] = a[i].slice(2).split('='); o[k] = v ?? (a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true); } else o._.push(a[i]); return o; };
