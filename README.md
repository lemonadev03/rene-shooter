# RENE SHOOTER — Beach Dry-Out Showdown

![RENE SHOOTER key art — Rene in a #2 jersey evaporating water monsters with a solar heat blaster on a tropical beach](assets/og-art2.jpg)

**▶ Play it live: https://lemonadev03.github.io/rene-shooter/**

A first-person beach shooter built with Three.js. You play Rene: a 3D model based on the Ateneo #2 photo (white "ATENEO" #2 jersey with "RENE" on the back, blue shorts, grey knee brace on the left leg, white shoes), armed with the Solar Soaker (Sun-Dry 3000) heat blaster, fighting waves of water monsters on a beach. Firing drains solar charge; drifting sun pools (patches of concentrated sunlight) recharge it fast, plain beach sunshine trickle-charges it, and saltwater shorts it out.

Powerups drop around the beach (⚡ Rapid Ray, ☀️ Mega Heat, 👟 Speed Soda, ❤️ +40 HP, 🧂 Salt Storm). Charge the gun in the drifting ☀️ sun pools — A short swim in the ocean heals 6 HP a second but drains charge, and after 4 seconds the rip current drains HP harder the longer you stay in.

Eight monster types, each with its own trick: zigzag **Droplets**; **Tide Brutes** that ground-slam (jump to dodge); water-jet **Jetters** (burst-fire on later waves); **Surfers** that telegraph then lunge; **Gushers** that swell up and burst up close; **Puddlers** that pop into two droplets; **Coral Wardens** hiding behind breakable shell shields; and **Rain Shamans** that heal their pack. Water monsters regenerate and speed up in the ocean, but dry out (damage + slow) inside sun pools — lure them onto dry sand and into the light — kill them first. Waves ramp in count, HP, and speed across all five waves.

## Run

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory .
```

Open http://127.0.0.1:8765/index.html

With Node 22.13+ installed, `npm run serve` serves the same address without Python. Developer checks (`npm run lint`, `check`, `smoke`, `perf`) are described in `AGENTS.md`.

## Controls

- WASD move, mouse look (pointer lock; drag also works)
- LMB blast (1 = heat ray, 2 = sponge burst), RMB aim (shoulder zoom)
- Shift sprint, Space double-jump, Ctrl/C slide
- R charge-boost inside a sun pool (standing in one charges automatically; the meter is solar charge)
- 1 / 2 switch Stream / Burst
- Touch: virtual joystick + FIRE/AIM/JUMP buttons

Survive 5 waves of water monsters, from droplets and surfers to coral wardens and rain shamans.

Files: `index.html`, `style.css`, `src/` native ES modules (Three.js 0.187.0 via jsDelivr import map).

## Hidden-tab check

Hide a real browser tab mid-wave for about 12 seconds. On return, confirm pending spawns have not fired. The next-wave countdown must also keep its remaining time. This check is manual. Automating it requires a patched Playwright with focus emulation off.

## Browser checks

- [The regression suite](scripts/e2e.mjs) has seven independent blocks. Use `desktop-loading`, `desktop-effects-creatures-slam`, `desktop-weapons`, `desktop-restarts` and `desktop-audio` for desktop cases, `mobile` for touch emulation and `startup` for fresh pages. It continues after a failed case, reports a pass/fail table and fails on unexpected request, page or console errors.
- Full runs write `test-results/e2e.json`. Shards write `test-results/e2e-shard-<i>.json`. The timing weights include startup and use the median per block. The Nov 17, 2026 baseline recorded 19 cases and about 210 seconds unsharded on software WebGL.
- Check jumping during a Brute slam, empty charge, lethal Gusher end stats, banner timing and restart state. Mobile cases RS-02 and RS-06 cover touch slots and the look gesture after restart. A buffered jump or touch-look finger must not carry over.
- RS-10 requires every frame before Play to match the same frame drawn with the viewmodel scene hidden. Keep the Heat Ray beam and sand scorches in the scene. Show the beam while firing. Spawn all eight creature kinds through `acquireMonster` and verify the Coral Warden shield breaks.
- RS-11 aborts one sand texture request. The retry must enable Play without page errors or `#err` text. If every request fails, show “A game file couldn't load” and leave Play disabled.
- In a blank sky-blue capture, check shader output first. In [the flicker case](https://github.com/lemonadev03/rene-shooter/pull/44), bloom spread invalid values through the half-float HDR target. The transparent canvas exposed the page background with the WebGL context still intact.
- [The performance script](scripts/perf.mjs) seeds `Math.random`. Each wave from 1 to 5 reports the longest frame, frames over 33 and 50 ms and shader program counts. `play` covers Play becoming available, a one-second hover and three seconds after the click. `end` covers wave 5 clearing through two seconds after the end screen appears.

## Code guide

- [Core](src/core) holds state, rendering, input, audio, assets, collisions, events, springs, helpers and quality tiers. [World](src/world) holds beach, ocean, sun pools, sky and scenery. [Effects](src/vfx) and [UI](src/ui) provide feedback.
- [Player](src/player), [weapons](src/weapons) and [enemies](src/enemies) implement gameplay. `monsterModel.js` wraps the matching `waterCreature.js` kind. It adds glow anchors and the HP bar and pools monsters with `acquireMonster` and `releaseMonster`. `monsters.js` owns spawning, damage, death, abilities and `updateMonsters`. `waveComposition.js` holds pure `pickKind`, `waveCount`, `waveKinds` and capacity calculations.
- `window.__game` exposes `renderer`, `scene`, `camera`, `state`, `player`, `enemies`, `quality`, `killAll` and `aimAt`. Use `?debug=1` for frame times and `?q=low|medium|high|ultra` to override automatic quality.

### Gameplay configuration

In [src/config](src/config), choose the module for the value you need.

- `session.js` holds HP and charge caps and the title and new-run defaults.
- `player.js` sets radius, ocean grace, rip current, movement, jumping, gravity and regeneration. `src/core/state.js` re-exports `OCEAN_GRACE` and `PLAYER_R`.
- `weapons.js` holds IDs, cadence, costs, damage, spread and projectile values including water jets.
- `waves.js` sets the final wave, count, stagger, clear delay, rewards and banner text (`WAVE_SUBS`).
- `powerups.js` sets pickup, lifetime, cadence, cap and healing values. `src/ui/powerups.js` re-exports `PU_TYPES`.
- `monsters.js` holds one `MON` entry per kind. `splitsInto` lists the kinds spawned on death. In `monsterModel.js`, `createMonster` rejects a mismatch between `glow` and the builder.
