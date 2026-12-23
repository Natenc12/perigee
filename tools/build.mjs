// node tools/build.mjs [--dev] [--out .tmp/mine.html]  →  dist/index.html (one self-contained file)
import { build } from 'esbuild'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const dev = process.argv.includes('--dev'); const b = await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'iife', write: false, target: ['es2022', 'safari16'], minify: !dev, legalComments: 'none', logLevel: 'error' });
const js = b.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'); const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'dist/index.html'; mkdirSync('dist', { recursive: true });
const banner = `/* PERIGEE. Hand-made WebGL2 engine, tidal simulation, models, music and words; built from TypeScript. Typefaces: IM FELL Great Primer and IM FELL French Canon, digitised by Igino Marini, SIL Open Font License 1.1. */\n`;
writeFileSync(out, readFileSync('src/index.html', 'utf8').replace('/*APP*/', () => banner + js)); console.log(out, (readFileSync(out).length / 1024).toFixed(0) + ' KB');
