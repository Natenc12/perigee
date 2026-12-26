# PERIGEE — the bible

*perigee, n. the point at which the Moon comes closest to the Earth.*

**You are the Moon.** You cannot touch anything on the little planet below except the sea. Where you stand, the sea stands up;
at the edge of your sky it lies down. A lamplighter called Ebba lives down there. You want to help her. Coming close to help is what drowns her road.

One verb (move across the sky), real tidal physics, one life from seven to eighty-one, thirteen chapters, about an hour. No deaths, no timers, no score.
Everything — geometry, light, music — is made by code. No external assets, no libraries at runtime.

## The rule the whole game stands on
Sea level offset at a point = `pull × P2(cos θ)`, θ = angle between that point and the moon seen from the planet's centre.
- θ = 0° (under the moon) and θ = 180° (the far side): **+1 × pull** — high water. There are TWO bulges.
- θ = 54.7° / 125.3°: 0.  θ = 90° (moon on that point's horizon): **−½ × pull** — the low road.
- `pull` = level `tide` (default 0.75) × distance factor: near 0 → 0.45, near 0.5 → 1, near 1 → 1.75.
So a sandbar at height h (mean sea = 0) is walkable (wading ≤ 0.11) when `0.75·P2 < h + 0.11`. h −0.05 → θ>57°; −0.15 → θ>65°ish; −0.25 → θ>71°; −0.35 → θ>78° (tight); −0.45 and lower → only with a closer moon.
Water is really simulated (shallow-water equations, 38 400 cells, 60 Hz). It sloshes, lags the moon by a second or two, overshoots, and stays in anything shaped like a bowl.

## Tone
Shin-hanga night prints; The Little Prince; a tide table. Quiet, dry, tender, a bit funny, never cute, never mystical, never "epic". Concrete nouns.
The narrator is the Moon: first person, plain, observant, rueful. Short lines. She (the Moon) cannot hear, only see. No exclamation marks. No em-dash pileups, no "whispers", "echoes", "dances", "ancient", "tapestry". If a line could be on a poster, cut it.

## Look
A moonlit woodblock print you can hold like a globe. Prussian blues, wiped gradations (bokashi), flat colour blocks with carved edges, indigo contour ink slightly out of register, washi grain, small warm lamplight. Big quiet areas; detail clustered where people live. Restraint beats clutter. Silhouettes must read at 30 px.
Scale: planet radius 10. Ebba is about 0.62 tall (child 0.45). A cottage ~0.9 wide. 1° of arc ≈ 0.175 units ≈ one sim cell.

## The picture (src/game/director.ts, hands.ts)
- The world hangs in the middle of the window (a little above it on a tall one) and only turns. A picture that shows more than about three quarters of it is composed round the globe: it steps back until what matters fits, and does not slide aside. Closer than that it is a picture of somebody.
- It lies still until there is a reason: she was sent, she stopped, a lamp is lit, she has gone out of sight; and then only if what is needed now is not in it. Once the moon has been let go of it stands for a second and a half whatever is wanted. One event, one move: the next does not set out within four seconds, unless she has left the picture. After a lamp it is a slow one, and ends in the picture for the road that comes next.
- On a long way the globe turns along under her, so that she walks well inside the picture with where she goes before her. While a whale is being led to a lamp, he, the lamp and the place for the moon beyond it lie in front.
- What the hand has hold of stays under it. The land: it turns the world, without end either way. The moon: pulled further out than she can go she stays at her longest distance on that side, and nothing else stirs. Only under a finger that rests at the very edge of the window does the picture step back or the world turn on beneath her, after a second and slowly; never so far that Ebba is lost behind it, or the moon, or that the sea at Ebba's feet comes up again.
- In closer: whatever is under the pointer stays there. If that is the sky, or the pointer has not been moved yet, it is she who is meant; and if the picture is still turning to her it turns first. Out again: the whole world, in its place. Her name, her mark at the edge, or a lamp at the top: the world turns until it can be seen.
- Going to something it turns first and then comes closer; going away it steps back first.
- Measures: `tools/still.mjs` (does it lie still, is the globe in its place), `tools/desk.mjs` (turned, pulled, zoomed, asked), `tools/still.mjs --ends=NAME` (the last picture of every chapter).

## Code map (TypeScript, esbuild; `npx tsc --noEmit -p .` must stay clean)
- `src/core/` math (vectors, `ll(lat,lon)`, `go(p, bearingDeg, distDeg)`, noise), grid (cube-sphere). Frozen.
- `src/sim/` world logic, deterministic, no DOM: `terrain.ts` (sculpting DSL), `water.ts`, `path.ts`, `world.ts`, `types.ts` (**the contract**), `bot.ts`.
- `src/levels/lNN.ts` one file per chapter, registered in `index.ts`.
- `src/render/` WebGL2. `kit.ts` = modelling kit (`Mesh`) and instancing (`Batches`), `renderer.ts`, `planet.ts` (terrain+water shaders), `sky.ts`, `post.ts`, `palette.ts`, `actors.ts` (world → instances), `models/`.
- `src/audio/`, `src/ui/`, `src/game/` (shell: input, camera, save, flow; interfaces in `src/game/api.ts`).

## Tools (run from the project root; all finish in seconds)
- `node tools/playtest.mjs <id> [--v] [--jitter] [--shortcuts --part=0/4]` — bot plays the chapter's `solution`. `--jitter` replays it 6× with sloppy human-ish aim (±7°) and hesitation: must mostly pass. `--shortcuts` lists parked-moon positions from which every lamp is walkable.
- `node tools/map.mjs <id> [--moon lat,lon] [--near k] [--t secs] [--view lat,lon] [--out f.png]` — fast chart (no browser). Read the PNG.
- `node tools/shot.mjs <id> [--moon lat,lon] [--t s] [--solve secs] [--look lat,lon | --on entityId] [--zoom 0..1] [--tilt deg] [--yaw deg] [--size WxH] [--out f.png] [--js "code using P"]` — real rendered frame in headless Chromium (~5 s).
- `node tools/mech.mjs` — per-mechanic proving grounds. Must stay green.
The machine has 4 cores shared by several agents: run at most two heavy things at once, never leave processes running, write scratch files only under `.tmp/` or `shots/` with your own prefix.

## Prop vocabulary (`PropDef.kind`) — level authors may use any of these; the props author builds every one
Buildings: `house` (0.9 wide cottage, lit windows), `hut`, `longhouse`, `boatshed`, `lighthouse` (~2.2 tall), `chapel`, `windmill`, `storehouse`
Shore & work: `jetty` (long along +Z, 1.6), `mooring_post`, `net_rack`, `barrel`, `crate`, `rowboat_old` (upturned), `buoy`, `anchor`, `bell` (on a frame), `wreck` (Signe's broken boat, 1.4 long), `driftwood`, `whale_bones`
Stone: `rock`, `rock_flat`, `rock_tall`, `sea_stack` (~1.4 tall), `cairn`, `standing_stone`, `stone_wall` (1.0 long along X), `stairs` (rise 0.4 over 0.8 along +Z), `arch`, `pillar`, `pavilion` (shade roof, 1.2 wide), `well`, `gravestone`
Growing: `pine`, `pine_bent` (wind-bent), `willow`, `maple`, `birch`, `bush`, `reeds`, `grass_tuft`, `flowers`, `moonflower` (opens with instance glow), `kelp`, `coral`, `garden_bed`, `olive`, `sunflower`, `snow_pine`, `ice_spike`
Small life: `fence` (1.0 along X), `gatepost`, `bench`, `table`, `laundry` (1.2 along X), `beehive`, `scarecrow`, `lantern_string` (1.6 along X, emissive), `sheep`, `cat`, `gull`, `crab`, `shell`
Vegetation/rock scatter is added automatically by `render/dress.ts`; level authors place only hero props that tell the story of the place, 15–45 per chapter, clustered, with `solid` (degrees) on things she must not walk through (house ≈ 3, tree ≈ 0.8). Never block a route.

## The thirteen chapters
Each teaches ONE idea, then twists it. Lamps: 3–7. First-time human time 3–6 min; bot solution ≥ 45 s of game time from ch. 3 on. Every chapter needs one moment you would describe to a friend. The north-ish region (lat 15–40, lon −15…15) is always Ebba's home island with `house`, `hearth` beside the door, and `lighthouse` on the high ground (unlit until ch. 12/13): the same place, changed by years.
Design for humans: every required moon position needs a generous window (≥ 20° across), the way must be readable from the terrain itself, she must never be able to get permanently stuck, and no lamp may be reachable without engaging the idea.
The texts below are the spine of the story as it was first set down. What is really said, and when, stands in `src/levels/lNN.ts`: a few lines were added or mended there after people had played it. `hint`s are the voice of the game and not of the Moon: short, imperative, no metaphors.

1. **The Low Road** — *Ebba is seven.* `prussian`. id `low-road`. Drag the moon; tap to call; high beneath, low at the edge.
   start: "Somebody has to light the lamps. / Tonight it's her." · first lamp: "I can't touch anything down there. Only the sea. I lean, and it leans." · waits at the water: "The road to the next one is under the water. I brought the water." · road opens (`event`/time after moon moved, before lamp b): "It's highest right underneath me. If I go and stand at the edge of her sky, it lies down." · all lit: "All three. / She sat by the last one and watched the sea, as if someone might row in. / Nobody did. I could have told her that."
2. **The Far Side** — *Ebba is eight.* `farside`. id `far-side`. The second bulge: crossing where the obvious move (moon opposite) floods the road from behind.
   start: "There are two high waters. One is underneath me. / The other is on the far side of the world, where I can't see it. I have never been able to explain that one." · complete: "She waved tonight. / At the lamp, I think."
3. **Low Lamps** — *Ebba is ten.* `kelp`. id `low-lamps`. Lamps set low get drowned and must be relit; every lamp lit takes away part of the sky.
   start: "Her mother set some of the lamps low, down where the boats come in. / Signe. She used to row out to them." · first douse: "The sea came up and the light went out. That was me." · the home lamp: "Signe always lit the one below the house last, on her way home. I never wondered why." · complete: "She keeps a tally on the door of the lamps she's lit. / There isn't a column for me."
4. **The Boat** — *Ebba is fifteen.* `dusk`. id `the-boat`. High water is now useful: float her, sail her, set her down.
   start: "She's built a boat. It took two summers and it leans a little to the left." · float: "For once, the thing to do was to come closer." · board: "She sings when she rows. I can't hear it. I can see her mouth moving." · complete: "So now I can be right overhead and she can still get across. / I thought that would be the end of the worrying."
5. **Held Water** — *Ebba is sixteen.* `locks`. id `held-water`. Basins, sluices, moored rafts: water stays where stone tells it to.
   start: "The sea forgets me the moment I look away. / But cup it in stone and it stays where I left it." · first raft/sluice use: "It's the nearest I've come to giving anybody anything." · complete: "She put the stones back one higher than she found them."
6. **The Wreck** — *Ebba is seventeen.* `wreck`. id `the-wreck`. Unlocks near/far. Closer moon: higher highs AND lower lows. Only by coming as close as that night can the deepest road be bared.
   start: "There's something I haven't said." · near unlocked hint; line: "I can come closer. I've known how for ten years. / The high water gets higher. The low water gets lower." · the road to the wreck lies dry: "Ten years ago there was a light on the water. I'd never seen one, so I came down to look. / The sea came with me." · takes the lantern (the wreck's lamp lit): "Her mother's lantern was still in the bow." · complete: "Ebba looked up for a long time. / I'd like to tell you I looked back."
7. **The Whale** — *Ebba is thirty.* `whale`. id `the-whale`. A whale left in a pool; free it, lead it (it swims to wherever the moon stands), ride it.
   start: "I kept my distance for some years. It was better for everybody. / Then I left in a hurry one night, and the water went out from under him." · freed: "Go on. Go on, go on." · board: "He follows me. They all do. I'd never had anywhere to lead one before." · complete: "He came back every winter to be scratched."
8. **The Night Garden** — *Ebba is thirty-four.* `garden`. id `night-garden`. Moon-blossom bridges open only with the moon high above them — exactly where the water is highest.
   start: "There's a flower on the terraces that only opens when I'm overhead. / I'm told it isn't about me." · first bloom crossed: "The small one asleep by the stove is Flora. She'll be along later." · complete: "Flora tried to pick me up out of a puddle. / She got very wet. She wasn't put off."
9. **The Frozen Sea** — *Ebba is forty.* `ice`. id `frozen-sea`. Wherever the moon isn't, the sea freezes at the height she left it.
   start: "That winter, wherever I wasn't, the sea stopped. / It froze where it stood, and it stood where I'd left it." · first freeze walked: "I've never made anything that lasted till morning." · complete: "They walked home over a tide that was hours old."
10. **Noon** — *Ebba is fifty-one.* `noon`. id `noon`. Day. The sun burns the terraces; the moon's shadow is the only moving shade. Lead her in it. Sun and moon pull together.
   start: "Day. I'm not usually up. / The stones were too hot to cross that summer. But I know one trick." · first eclipse on her: "If I stand in exactly the right place, it's night for the width of a house. / It's the only shade I've got. She can have it." · complete: "All the birds stopped at once. / She laughed at me. I saw her do it."
11. **Two Lanterns** — *Ebba is sixty. Flora is thirty.* `maple`. id `two-lanterns`. Two walkers, one sky.
   start: "Flora goes ahead now. Ebba says it's her knees. / It isn't her knees." · complete: "There was one lamp left over and they argued about who should light it. / They both did, in the end. It took ages."
12. **High Water** — *Ebba is seventy.* `storm`. id `high-water`. The moon has drifted close and cannot be sent far (range [0.72, 1]): everything is violent, everything earlier comes back.
   start: "I should say how near I was by then. / I hadn't meant it. You lean toward a thing for sixty years." · mid: "The sea came over the doorstep that autumn." · complete: "Everyone got up the hill. / They looked at the water for a while. Then they looked at me."
13. **Perigee** — *Ebba is eighty-one.* `dawn`. id `perigee`. Written by the director. Ebba climbs to the lighthouse and says the only words anyone says: "I know it was you. / I've known since I was seventeen. / You've been very kind. You've been much too close. / Go on, now. Go on, go on." The player lets go. The sea goes down. Everything it covered comes back up, lit.

## Working rules for the test-and-fix round
- Build to your own file (`node tools/build.mjs --out .tmp/<you>.html`) and point the tools at it (`GAME=.tmp/<you>.html node tools/play.mjs start PORT …`). `dist/index.html` belongs to the director; never write it.
- `LampDef.last` = nobody lights it until the others are lit. `event:saving` fires if she is sent to it early.
- What she does by herself: within reach of a lamp that has never burned she lights it in passing and goes on; with nothing to do beside any dark lamp she lights it; a lamp the sea has put out is not lit again in passing, nor one marked `last` or `both`. When the sea has taken her light she goes to the nearest fire, and from there on to where she had been sent. While the moon is still being moved she does not step down onto ground the sea will come back to. A wave takes her after a quarter of a second under, or at once where it is deeper than 0.8.
- Where two are waiting, the word about the tide rings the place for the moon that costs neither of them anything, or says what stands against it (`Planner.spare`, `Guide.both`). For one it names a direction only if that is true for a hand on the picture as it lies (`Guide.which`).
- Unlit lamps glint (render/fx.ts `glints`). Water about to freeze shows frost (planet.ts, `world.cold`).
