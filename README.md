# Rene Shooter

![Rene and the water monsters at Sunbreak Bay](assets/og-art2.jpg)

[Play the published game](https://lemonadev03.github.io/rene-shooter/)

Fight through five waves on a tropical coast. Choose Easy, Normal or Hard before you start. Each difficulty has its own local high score when browser storage is available.

## Campaign

- **Sunbreak Bay** — Jump onto the beach stands and bait a Brute into a slam. Keep away from swelling Gushers. After wave two, choose a third jump, faster dashes or faster recharging.
- **Driftwood Docks** — Use the shipping containers to break sightlines, watch for Jetters and take down the Rain Shaman before it heals the pack. After wave four, choose extra damage, healing on kills or cheaper shots.
- **Neon Atoll** — Fight The Undertow. Jump over the spreading rings, strafe past the jets and dash out of the geyser. Watch for a second ring in the final phase.

Win to unlock **Endless** for that run. Keep your score and both upgrades as the arenas cycle with faster spawns. Play again starts a fresh campaign.

## Controls

| Action | Desktop |
| --- | --- |
| Move and sprint | WASD or arrows, Shift |
| Look | Mouse, drag when unlocked, J and L to turn |
| Fire and aim | Left and right mouse buttons |
| Heat Ray and Sponge Burst | 1 and 2 |
| Jump | Space, again in the air for a double jump |
| Slide | C or Ctrl while sprinting |
| Dash through danger | E |
| Boost charging in a sun pool | Hold R |
| Nova | Q sends a shockwave up to 15 metres |
| Stasis | F freezes enemies and their jets for four seconds |
| Surge | X chains lightning through up to six visible enemies |
| Pause | P |

On touchscreens, steer with the left stick and drag on the right to look. Drag the fire button to aim while shooting. Tap the weapon slots and power icons directly. Sound and music have separate controls on the menu and pause screen.

Follow the gold radar circles to moving sun pools. Kills restore solar charge. Release the trigger to recharge faster on land. A short swim heals you, but drains charge and risks a rip current. Red dots mark enemies and mint squares mark pickups.

## Run locally

Use Node 22.13+ or 24+ and run `npm run serve`. Open [the local game](http://127.0.0.1:8765/index.html). The browser loads native ES modules and Three.js 0.187.0 from jsDelivr. There is no production build.

See [AGENTS.md](AGENTS.md) for developer setup, tests and renderer constraints. Append `?debug=1` to see frame timing, or use `?q=low`, `medium`, `high` or `ultra` to override automatic quality selection.
