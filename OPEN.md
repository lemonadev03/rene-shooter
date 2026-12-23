# Renae: Carry the Sun open work

## Startup and transitions

- [ ] Reduce the first-visit “Preparing graphics” stall by spreading or hiding shader and Metal compilation — weigh the change against cold-cache results on M2 (5.9 s frame, about 8.7 s frozen in total, 6.3 s frame on `ca686e9`) — [L78](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L78)
- [ ] Reduce the first Play hover frame of 83–100 ms without flashing the button — cold-cache rasterization cost remains after prepainting the hidden end button — [L80](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L80)
- [ ] Check whether the 33–50 ms end-screen frame can be reduced — pointer unlock and browser compositing account for the delay — [L81](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L81)
- [ ] Trace intermittent RS-11 texture body failures and check whether fetch preloads contribute — `withRetry` in [assets.js](src/core/assets.js) masks the failure — [L82](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L82)

## Art, sound and types

- [ ] Revisit first-person hands with a licensed rig for a public web game — parked until bare brown arms match Renae and fingers, knuckles and nails are distinct. PR #36's MakeHuman pose looked closed. J-Toastie had fused fingers and gloves, Mixamo had gloves and unclear rights. Blender Studio's Rain (CC BY) remains unposed — [L79](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L79)
- [ ] Listen for a steady Heat Ray hum in play — the recording verified trigger timing only. If `setHeatRayLoop` still sounds like a train, check growl and slam at 0.5–0.7 pitch — [L85](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L85)
- [ ] Listen to the score, voices and cues on speakers, headphones and a phone — they were checked by measurement and spectrogram only, never by ear. Voices are the likeliest to need a level or pitch change (`SPEECH` in [audio.js](src/core/audio.js))
- [ ] Reproduce the dark patch in a water creature close-up and check whether the NaN cap paints black — one capture after PR #44, unconfirmed in play — [L86](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L86)
- [ ] Extend [type checking](tsconfig.json) to `src/core/state.js`, `src/main.js`, `src/enemies/monsters.js`, `src/core/renderer.js` and remaining world builders — as each file gains types — [L87](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L87)
- [ ] Check that both prepainted end titles match the visible win and loss titles — whenever either title changes — [L83](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L83)

## Deferred optimizations

- [ ] Evaluate self-hosting a pinned minified Three.js build — potential saving of about 135 KB with jsDelivr minifying on demand — [L84](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L84)
- [ ] Share duplicate textures across the three tree GLBs — requires repacking for an estimated 758 KB and 12 GPU textures — [L84](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L84)
- [ ] Measure separate static and dynamic shadow casters — large change with unknown benefit — [L84](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L84)
- [ ] Measure an MRT normal buffer for GTAO — large change with unknown benefit — [L84](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L84)
- [ ] Evaluate KTX2 textures — image quality would change — [L84](https://github.com/lemonadev03/rene-shooter/blob/c6e3043317357bc6aab800afdc7286e650fafb20/AGENTS.md#L84)
