# Renae: Carry the Sun

Read `~/bscale-labs/AGENTS.md` before working here if it isn't already loaded.

Renae is an original character. Never give her or anyone in the game a real person's name, face, jersey number, school or life story, and never show anyone drowning or being hurt by the sea.

Railway serves this Three.js game at https://renae-carry-the-sun.up.railway.app/ (project `renae` in the Bscale Labs workspace). Deploy with `railway up` from a clean checkout. [Dockerfile](Dockerfile) lists every file that is served, so add new top-level files there. GitHub Pages also serves `main` at the old address. Use native browser ES modules. There is no production build. npm supplies development tools only.

- Keep the Three.js 0.187.0 import map identical in [index.html](index.html), [monster lab](tools/monster-lab.html) and [weapon lab](tools/weapon-lab.html). Upgrade `@types/three` with all three maps. `tsconfig.json` maps `three` and `three/addons/*` to those types.
- Cleanup must preserve gameplay, visuals, random-call order, frame order and restarts. Compare affected behavior and both labs directly. A smoke pass alone cannot prove equivalence.
- Freeze spawn and next-wave timers while `document.hidden`. New wall-clock gameplay timers should use `scheduleTimer` in [waves.js](src/enemies/waves.js). The `visibilitychange` handler in `src/main.js` calls `pauseWaveTimers` and `resumeWaveTimers`. See the [manual browser check](README.md#hidden-tab-check). Playwright keeps pages visible.
- Reset new per-run state in the appropriate `startGame` hooks (`resetWaves`, `resetInput`, `resetController`, `hideBanner`). Keep the exact win and loss titles in `warmDom` (`src/warmup.js`) in sync with `gameOver` (`src/main.js`) for prepainting.
- Renae holds a lantern, never a gun. The held model is [lantern.js](src/weapons/lantern.js). Keep it hands-free in first person. `emberPulse` makes Ember flare.
- Read player choices from [settings.js](src/core/settings.js) and use its `reducedMotion` instead of a new `matchMedia` check. Controller buttons in [gamepad.js](src/core/gamepad.js) send the matching key, so add a new action as a key first.
- See [open work](OPEN.md) for outstanding checks and performance measurements.

## Local checks

From the root, use Node 22.x (22.13 or later) or Node 24+. Run `npm ci`, then `npx playwright install chromium` (Linux uses `npx playwright install --with-deps chromium`).

- `npm run serve` serves http://127.0.0.1:8765/index.html. Tools start their own server on a free port. Run one browser at a time locally. Each script closes its own.
- `npm run lint` checks source, scripts and inline HTML scripts. New warnings above each rule's ceiling fail.
- Run `npm run format` instead of hand-formatting. Prettier writes source, scripts, tests and `eslint.config.mjs`. HTML, CSS and Markdown are ignored. Verify with `npm run format:check`.
- `npm run check` checks syntax, import maps, paths, named exports and preloads.
- `npm run typecheck` checks types without emitting files (`tsc --noEmit`). Coverage is limited to [tsconfig.json](tsconfig.json) `include`. To opt a file in, add `// @ts-check` and JSDoc types, then add it to that list.
- `npm test` runs `test/*.test.mjs`. Tests import only `src/config/*`, `src/enemies/waveComposition.js` and the story's `config`, `progress`, `scenes` and `script` modules. Keep them loadable in plain Node without the DOM or `three`.
- `npm run smoke` plays waves 1 and 2 and fails on page or console errors or `#err` text. Smoke and e2e default to software WebGL. On a Mac use `SMOKE_GPU=metal npm run smoke` or `E2E_GPU=metal npm run e2e` for the GPU.
- `npm run e2e` runs every block in order. `E2E_QUALITY` defaults to `low`. `E2E_SHARD=i/n` runs only one shard. `E2E_SHARD=1/4 node scripts/e2e.mjs --list` previews the split without a browser.
- Add a named case to [e2e.mjs](scripts/e2e.mjs) for each gameplay fix. Drive real Playwright input, module functions, `state`, `input`, `look` and `window.__game`. Each block owns its contexts and pages. Keep dependent cases together (RS-04, RS-07 and RS-05 in `desktop-restarts`, all of `story`).
- To rebalance, download CI `e2e-results-*` artifacts into `test-results/`, run `npm run e2e:timings` and commit [the weights](scripts/e2e-timings.json). [CI](.github/workflows/checks.yml) runs static checks, smoke and four isolated shards in parallel.
- `npm run perf [-- --runs 3 --q high --json out.json --url <deployed base URL>]` runs locally on the Mac GPU, outside CI. See [regression cases and measurements](README.md#browser-checks).

## Startup

- Preload exactly the modules reachable from `src/main.js` plus pinned `three.core.js` with `modulepreload` in `index.html`. Add a preload for each startup HDR, GLB and texture. Remove unused hints. `npm run check` requires matching files and loaders.
- Match destinations and modes to avoid double downloads. Put `loadHDR`, `loadGLTF` and bitmap `loadTexture` assets in `fetch-preloads` JSON. Inject `as="fetch" crossorigin` outside WebKit only.
- Decode off-thread with `ImageBitmapLoader` (`imageOrientation: "flipY"`, `premultiplyAlpha: "none"`, `colorSpaceConversion: "none"`). Keep the `TextureLoader` fallback where unsupported (Safari before 17, Firefox before 98).
- Wrap every startup load in `trackAssetTask` in [assets.js](src/core/assets.js) so `assetsReady` cannot resolve between attempts. Allow three attempts, waiting 300 ms then 1 s. Only final failures and rejected groups reach `failures` and the error UI. 

## Game modes

Use Campaign, Sky Rush and Boss duel in the menu. Only Campaign has a story. Endless continues a campaign win. Sunfall is the charged solar strike. Shatter is a dash through a frozen enemy. Keep Sky Rush independent of wave timers, combat controls and the viewmodel. Reset the course, ghost, Sunfall, active powers and tracked targets on restart or arena change. Campaign travel preserves upgrades and stored solar power. Reversal intercepts one hit through the controller damage hook. Reset Reversal and Overdrive at each arena change, and keep trophies earned during travel in the run summary.

## Story

- Lines live in [script.js](src/story/script.js), staging in [scenes.js](src/story/scenes.js). `npm test` checks that every scene is staged. Change a line only when asked.
- Step story timing with game time inside the director's generators. Never use timers or `Math.random` in `src/story`, or pausing and seeded tests break.
- A scene must end in `beginArena` or `endRun` through its `done` callback. Clear new story state in `resetStory`.
- The next campaign wave starts from `rest` in [waves.js](src/enemies/waves.js), on game time. Tests light the brazier with `lightBrazier` in [scripts/story.mjs](scripts/story.mjs).
- Check scenes at 360 wide as well as on desktop. `frame` in [stage.js](src/story/stage.js) widens the lens on tall screens.

## Tuning and rendering

- [main.js](src/main.js) owns startup, transitions and frame order. Use [the code guide](README.md#code-guide) to find systems and debug hooks.
- Keep gameplay numbers in [src/config](src/config), one dependency-free `// @ts-check` module per area. Document each constant's unit in JSDoc. Keep shader, material and art constants with their users.
- Preserve separate title and new-run defaults in `session.js`. Player Z and the first powerup timer differ. In `waves.js`, spawn stagger and next-wave delay use wall time in ms. Clear delay uses game time in seconds.
- Never add or remove lights during play. Changing light counts recompiles lit shaders. Match each `MON.glow` to its `makeGlow` anchor. `monsterLights.js` copies anchors into fixed slots each frame. Derive `MAX_MONSTER_LIGHTS` and `MONSTER_POOL_SIZE` from `maxGlowing()` and `maxAliveByKind()` in [waveComposition.js](src/enemies/waveComposition.js). `npm test` pins both results.
- Batch static prop details with `mergeStaticChildren` in [staticBatch.js](src/world/staticBatch.js) to save main and shadow draw calls. Put every animated or later-referenced child in `exclude`. Sculpted monsters are single meshes and need no batching.
- Fragment shaders must never write NaN or Inf. Bloom spreads a bad HDR pixel across the canvas. Keep the ripple normal guard and final output cap in [waterCreature.js](src/enemies/waterCreature.js). Apply the same cap to any new shader that divides or normalizes.
