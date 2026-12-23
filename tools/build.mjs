// node tools/build.mjs [--dev]  →  dist/index.html (one self-contained file)
import { build } from 'esbuild'; import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const dev = process.argv.includes('--dev'); const b = await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'iife', write: false, target: ['es2022', 'safari16'], minify: !dev, legalComments: 'none', logLevel: 'error' });
const js = b.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'); mkdirSync('dist', { recursive: true });
const banner = `/* PERIGEE. Hand-made WebGL2 engine, tidal simulation, models, music and words; built from TypeScript. Typefaces: IM FELL Great Primer and IM FELL French Canon, digitised by Igino Marini, SIL Open Font License 1.1. */\n`;
writeFileSync('dist/index.html', readFileSync('src/index.html', 'utf8').replace('/*APP*/', () => banner + js)); console.log('dist/index.html', (readFileSync('dist/index.html').length / 1024).toFixed(0) + ' KB');
