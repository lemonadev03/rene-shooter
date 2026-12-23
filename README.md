# Renae: Carry the Sun

![Renae stands on a rock above a sea of clouds, facing an eclipsed sun among floating isles and hot-air balloons, with the title Renae: Carry the Sun](assets/og-renae.jpg)

[Play the published game](https://renae-carry-the-sun.up.railway.app/)

Choose Campaign, Sky Rush or Boss duel. Campaign and Boss duel offer Easy, Normal and Hard. Use the left and right arrow keys to switch modes and Enter to play. The trophy button lists 13 goals. The game saves story progress, trophies, scores, times, ghosts and settings locally when browser storage is available.

## Sky Rush

Race through the hoops on Breakwater, Crane Dive or Prism Circuit. The clock starts when you move. Sprint forward to follow turns, jump onto high platforms and dash on straights. Each hoop restores your dash. Orange pads launch you toward aerial gates. Miss one and a recovery pad appears below it.

Finish to earn a medal. On your next run, the pink trail replays your fastest route. Each gate shows how far ahead or behind you are. The ghost recorder holds up to three minutes. Longer runs still save times and splits.

## Boss duel

Face the Hush alone with Sunfall charged. Jump over incoming rings, move sideways past the jets and dash clear of the red marks before a smash or geyser. A golden eye signals extra damage and a charge refill. The timer stops when the boss is freed.

## Campaign

Every evening the lamplighters of the Lantern Isles carry the last of the sunlight home, and every morning they give it back. One morning there is nothing to give. Renae sets out with the one ember that is left.

Each chapter opens on a scene. Click, tap or press Space to finish a line and go on, or choose Skip. After a wave the isle is calm for 45 seconds. Light the brazier to go on sooner, talk to Keeper Sinag or Basti, or look for the three lanterns hidden on each isle. A lantern tells its story, refills your charge and stays lit between visits. The isles brighten as you free creatures. At the end you choose how to help the Hush, and the choice changes the ending.

The game saves the last chapter you reached. Continue picks it up with the upgrades and score you had. If you lose, Try again restarts the chapter.

- **Sunbreak Isle** — Jump onto the beach stands and bait a Gloam Brute into a slam. Keep away from Swellers. After wave two, choose a third jump, faster dashes or faster recharging.
- **Driftwood Docks** — Use the shipping containers to break sightlines, watch for Spitters and free the Dusk Shaman before it mends the others. After wave four, choose extra damage, healing on kills or cheaper light.
- **Aurora Atoll** — Face the Hush. Jump over the spreading rings, strafe past the jets and dash out of the geyser. Watch for a second ring in the final phase.

Finish the story to unlock **Endless** for that run. Keep your score and both upgrades as the arenas cycle with faster spawns. Play again starts a fresh campaign.

Chain five kills within the combo window to start **Overdrive**. Both lights work faster without using charge for five seconds. Every fifth kill in the same chain refreshes the timer. The arrow near the crosshair points to the closest offscreen enemy within eight meters and turns red when an attack is imminent.

## Controls

| Action | Desktop |
| --- | --- |
| Move and sprint | WASD or arrows, Shift |
| Look | Mouse, drag when unlocked, J and L to turn |
| Fire and aim | Left and right mouse buttons |
| Sunbeam and Sparks | 1 and 2 |
| Jump | Space, again in the air for a double jump |
| Slide | C or Ctrl while sprinting |
| Dash through danger | E |
| Talk, light a lantern or light the brazier | T |
| Boost charging in a sun pool | Hold R |
| Nova | Q sends a shockwave up to 15 meters |
| Stasis | F freezes enemies and their jets for four seconds |
| Surge | X chains lightning through up to six visible enemies |
| Reversal | G blocks one hit for 0.65 seconds. A hit in the first 0.25 seconds sends a wave back and restores up to 30 charge |
| Sunfall | V calls down a solar strike. Kills in midair charge it faster |
| Shatter | Dash through enemies frozen by Stasis |
| Pause or resume | P |

On touchscreens, steer with the left stick and drag on the right to look. Drag the fire button to aim while shooting. Tap the prompt to talk or light a lantern. Tap the weapon slots and power icons directly. Settings, on the menu and the pause screen, has sound and music volume, look speed, inverted look and reduced camera motion.

A controller works everywhere, menus included. How to play lists its buttons once you use one.

Follow the gold radar circles to moving sun pools. Kills restore solar charge. Release the trigger to recharge faster on land. The cloud sea heals you, slows a fall and springs a jump higher. After four seconds an updraft carries you back to the isle. Clouds never hurt. Red dots mark enemies and mint squares mark pickups.

## Run locally

Use Node 22.13+ or 24+ and run `npm run serve`. Open [the local game](http://127.0.0.1:8765/index.html). The browser loads native ES modules and Three.js 0.187.0 from jsDelivr. There is no production build.

See [AGENTS.md](AGENTS.md) for developer setup, tests and renderer constraints. Append `?debug=1` to see frame timing, or use `?q=low`, `medium`, `high` or `ultra` to override automatic quality selection.

## Hidden-tab check

Hide a real browser tab mid-wave for about 12 seconds. On return, confirm pending spawns have not fired. The next-wave countdown must also keep its remaining time. This check is manual. Automating it requires a patched Playwright with focus emulation off.

## Browser checks

The 41 cases include the prologue, lanterns, the brazier, both endings, Continue, directional warnings, Reversal, Overdrive, trophy persistence, campaign upgrades, movement limits, power combinations, boss phases, Endless, Sky Rush records and replay, Boss duel and touch casting.

- [The regression suite](scripts/e2e.mjs) has eight independent blocks. Use `desktop-loading`, `desktop-effects-creatures-slam`, `desktop-weapons`, `desktop-restarts` and `desktop-audio` for desktop cases, `story` for the campaign's scenes and saves, `mobile` for touch emulation and `startup` for fresh pages. It continues after a failed case, reports a pass/fail table and fails on unexpected request, page or console errors.
- Full runs write `test-results/e2e.json`. Shards write `test-results/e2e-shard-<i>.json`. The timing weights include startup and use the median per block. The Nov 17, 2026 baseline recorded 19 cases and about 210 seconds unsharded on software WebGL.
- Check jumping during a Brute slam, empty charge, lethal Sweller end stats, banner timing and restart state. Mobile cases RS-02 and RS-06 cover touch slots and the look gesture after restart. A buffered jump or touch-look finger must not carry over.
- RS-10 requires every frame before Play to match the same frame drawn with the viewmodel scene hidden. Keep the Sunbeam and sand scorches in the scene. Show the beam while firing. Spawn all eight creature kinds through `acquireMonster` and verify the Coral Warden shield breaks.
- RS-11 aborts one sand texture request. The retry must enable Play without page errors or `#err` text. If every request fails, show “A game file couldn't load” and leave Play disabled.
- [The story helpers](scripts/story.mjs) skip scenes, light the brazier and make the final choice for the suite, the smoke test and the performance script.
- In a blank sky-blue capture, check shader output first. In [the flicker case](https://github.com/lemonadev03/rene-shooter/pull/44), bloom spread invalid values through the half-float HDR target. The transparent canvas exposed the page background with the WebGL context still intact.
- [The performance script](scripts/perf.mjs) seeds `Math.random`. Each wave from 1 to 5 reports the longest frame, frames over 33 and 50 ms and shader program counts. `play` covers Play becoming available, a one-second hover and three seconds after the click. `end` covers wave 5 clearing, the skipped ending and two seconds of the end screen.

## Code guide

- [The director](src/story/story.js) plays the campaign's story. A scene sets `state.mode` to `"scene"` and runs as a generator stepped once per frame, so pausing holds it and a restart drops it. Radio beats run beside the action. [The script](src/story/script.js) holds the words, [scenes](src/story/scenes.js) hold camera moves and marks by line and [config](src/story/config.js) holds timing, light levels and where lanterns, braziers and people stand.
- [Stage](src/story/stage.js) owns the cast, camera and one lamp. [People](src/story/people.js) and [props](src/story/props.js) are modeled in code with the [sculpting kit](src/story/sculpt.js). [Places](src/story/places.js) handles what the player can walk up to. [Dialogue](src/story/dialogue.js) draws text, [title](src/story/title.js) runs the menu's live world at 30 frames a second and [progress](src/story/progress.js) saves chapters, lanterns and the ending.
- [Arcade](src/ui/arcade.js) switches modes and saves times. [Sky Rush](src/world/skyRush.js) places and updates gates. [Ghosts](src/world/ghost.js) record and replay positions at fixed intervals. [Sunfall](src/player/sunfall.js) handles the solar strike and Shatter. [The Hush](src/enemies/undertow.js) handles the boss model, attack patterns and vulnerability windows.
- [Reversal](src/player/breaker.js) handles timed blocks and the returning wave. [Trophies](src/ui/trophies.js) tracks achievements and Overdrive.
- [Campaign](src/ui/campaign.js) handles difficulty and upgrades. [Arenas](src/world/arenas.js) supply landmarks and colliders. Switch through `setArena` in [beach.js](src/world/beach.js) so sky, water, scenery, physics and recharge routes change together.
- [Core](src/core) holds state, rendering, input, audio, assets, collisions, events, springs, helpers and quality tiers. [World](src/world) holds beach, ocean, sun pools, sky and scenery. [Effects](src/vfx) and [UI](src/ui) provide feedback.
- [Player](src/player), [weapons](src/weapons) and [enemies](src/enemies) implement gameplay. `monsterModel.js` wraps the matching `waterCreature.js` kind. It adds glow anchors and the HP bar and pools monsters with `acquireMonster` and `releaseMonster`. `monsters.js` owns spawning, damage, death, abilities and `updateMonsters`. `waveComposition.js` holds pure `pickKind`, `waveCount`, `waveKinds` and capacity calculations.
- The score is written in [score.js](src/core/score.js) and played live, half a second ahead of the audio clock. [soundWorker.js](src/core/soundWorker.js) builds its instruments ([instruments.js](src/core/instruments.js)) and the cues, voices and cloud sounds ([soundbank.js](src/core/soundbank.js)) off the main thread. [audio.js](src/core/audio.js) mixes them with the recorded clips. `setMood` picks the music and `speak` voices one syllable. Without a call to `setMood`, the music follows the action.
- `node scripts/soundtrack.mjs <folder> [name…]` renders every mood, cue and voice to WAV through the game's mixer. Use it to measure loudness after changing an arrangement.
- `window.__game` exposes `renderer`, `scene`, `camera`, `state`, `player`, `enemies`, `quality`, `rush`, `rest`, `progress`, `killAll` and `aimAt`. Use `?debug=1` for frame times and `?q=low|medium|high|ultra` to override automatic quality.

### Gameplay configuration

In [src/config](src/config), choose the module for the value you need.

- `session.js` holds HP and charge caps and the title and new-run defaults.
- `player.js` sets radius, time in the clouds, the updraft, movement, jumping, gravity and regeneration. `src/core/state.js` re-exports `OCEAN_GRACE` and `PLAYER_R`.
- `weapons.js` holds IDs, cadence, costs, damage, spread and projectile values including water jets.
- `arcade.js` and `skyRush.js` set Sunfall charge, ghost limits, routes and medal times. `powers.js` controls Nova, Stasis and Surge.
- `waves.js` sets arenas, difficulty, lineups, Endless rotation, stagger, clear delay, rewards and banner text (`WAVE_SUBS`).
- `powerups.js` sets pickup, lifetime, cadence, cap and healing values. `src/ui/powerups.js` re-exports `PU_TYPES`.
- `monsters.js` holds one `MON` entry per kind. `splitsInto` lists the kinds spawned on death. In `monsterModel.js`, `createMonster` rejects a mismatch between `glow` and the builder.
