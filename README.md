# Volcano: lava into the ocean

Lava runs from a crater down to the sea, cools as it goes, builds its own banks, and freezes into new land where it meets the water. Built on the Predator Engine, pulled out of fx-lab.

**Live:** https://dstewart3919.github.io/volcano-lavaflow-ocean/

| Page | What it is |
|---|---|
| `index.html` | the lava demo |
| `engine.html` | the bare engine, no effects library: the template to start a new demo from |
| `classic.html` | the first 2D canvas version, kept as it was |

## Folders

- `src/engine/` the Predator Engine, file for file from fx-lab. Do not edit it here.
- `src/lib/engine-lib.js` the 0.9 MB of fx-lab's 19 MB effects library that the engine really uses (generated).
- `src/host/` the page round the engine: WebGL helpers, settings panel, main loop, and `engine-patches.cjs`, fixes the engine needs that are not in fx-lab yet.
- `src/volcano/` the demo: `world.js` island, `lava_sim.js` flow and cooling, `lava_draw.js` surface, `lava_air.js` volumetric glow and heat shimmer (after FX Lab's Magma), `steam.js` steam and spatter, `haze.js`, `system.js` ties it to the engine, `app.js` settings and views.
- `dist/` built files.

## Commands

    node tools/sync-engine.cjs ../fx-lab     take a newer engine from an fx-lab checkout
    node tools/build.cjs                     build dist/ and the pages
    node tools/shot.cjs index.html out/      headless picture (needs Playwright)

## A new demo from the template

1. Copy `src/host/app.js` into `src/<name>/app.js` and set the starting values.
2. Add your systems as classes: `class X extends PESystem {...}`, ending with `Predator.auto(X,'Name');`.
3. Add an entry to `APPS` in `tools/build.cjs` and build.

## How the lava works

A grid over the whole island on the GPU (384 x 384 cells, 256 x 256 on low tiers). Each cell keeps molten depth, temperature, skin temperature and solid rock. Lava moves only where its depth and the slope beat its strength, and gets stiffer as it cools. Flow has momentum, so strong eruptions burst the banks and run over the crater's rim. The skin cools fast and is torn open where the flow moves; the core cools slowly. Water quenches both and makes steam. Frozen rock raises the ground, so the flow blocks itself and finds new ways; rock that gets too steep crumbles, so it builds a cone and a delta, not towers; and every few seconds the new rock is handed to the engine as real ground, so the shoreline and foam follow it.

Hosting: GitHub Pages, branch `main`, folder `/`. Keep `.nojekyll`.
