# Perigee

**You are the Moon.** Drag her around a tiny planet and the sea follows, under real tidal physics. Down there a
lamplighter called Ebba walks the seabed you uncover. Thirteen chapters, one life from seven to eighty-one.

It runs in a browser with a mouse or a finger. Land, light, music and people are all made by code, and the build is a
single HTML file that loads nothing else.

## Build and play

```sh
npm install
npm run build
```

Then open `dist/index.html`.

## Work on it

| Command | What it does |
| --- | --- |
| `npm run check` | Type check |
| `npm run play` | Bots play every chapter without a browser |
| `node tools/e2e.mjs 1 2 3` | Plays those chapters in a real browser (needs Playwright with Chromium) |
| `node tools/ocean.mjs` | Rebuilds the WebAssembly ocean from `native/ocean.c` |

`DESIGN.md` holds the rules of the game, the tone, the look and a map of the code.
