// Capture the title backdrops and the share image from the game itself, so the
// art always matches what players see. Writes assets/menu-*.webp and
// assets/og-renae.jpg. Needs a Mac GPU, ffmpeg and cwebp.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

/** Arena, game mode and camera for each picture. Yaw zero faces the sea. */
const SHOTS = [
  { file: "menu-bay", arena: 0, eye: [6, 3.4, -11], at: [-7, 6.4, 40] },
  { file: "menu-rush", arena: 1, eye: [5, 2.6, -13], at: [-3, 7.2, 40] },
  { file: "menu-duel", arena: 2, boss: true, eye: [5, 2, -9], at: [1, 6, 30] },
];

const server = await startServer();
const temp = await mkdtemp(path.join(tmpdir(), "renae-art-"));
const browser = await chromium.launch({
  channel: "chromium",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1672, height: 941 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${server.url}/index.html?q=high`);
  await page.waitForFunction(
    () => !document.getElementById("playBtn")?.disabled && window.__game,
    null,
    { timeout: 90000 },
  );
  await page.addStyleTag({
    content: ".shooting > :not(#app){opacity:0!important}",
  });
  for (const { file, arena, boss, eye, at } of SHOTS) {
    await page.evaluate(
      async ({ arena, boss, eye, at }) => {
        const { state, camera, player, enemies, killAll } = window.__game;
        const load = (name) => import(new URL(name, location.href).href);
        const { setArena } = await load("src/world/beach.js");
        const { addEnemy, updateMonsters } = await load(
          "src/enemies/monsters.js",
        );
        const { renderFrame } = await load("src/core/renderer.js");
        const { updateMonsterLights } = await load(
          "src/enemies/monsterLights.js",
        );
        document.body.classList.add("shooting");
        killAll();
        state.arena = arena;
        setArena(arena);
        player.pos.set(0, 0, -12);
        if (boss) {
          state.mode = "play";
          addEnemy(1, -3, 11, true);
          for (let i = 0; i < 40; i++)
            updateMonsters(1 / 60, (state.time += 1 / 60), () => {});
        }
        // The title mode idles the frame loop, so these frames are the only ones drawn.
        state.mode = "title";
        for (let i = 0; i < 20; i++) {
          await new Promise(requestAnimationFrame);
          camera.position.set(...eye);
          camera.lookAt(...at);
          camera.updateMatrixWorld(true);
          updateMonsterLights();
          renderFrame(1 / 60);
        }
        enemies.length = boss ? 1 : 0;
      },
      { arena, boss, eye, at },
    );
    const png = path.join(temp, `${file}.png`);
    await page.screenshot({ path: png });
    execFileSync("cwebp", [
      "-quiet",
      "-q",
      "86",
      png,
      "-o",
      `assets/${file}.webp`,
    ]);
  }
  // Share image: the real title screen with its controls hidden.
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.reload();
  await page.waitForFunction(
    () => !document.getElementById("playBtn")?.disabled,
    null,
    { timeout: 90000 },
  );
  await page.addStyleTag({
    content:
      ".deck,.utility,#tip,#loadingProgress{visibility:hidden!important}#title h1{top:50%!important}",
  });
  await page.screenshot({
    path: "assets/og-renae.jpg",
    type: "jpeg",
    quality: 88,
  });
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("Wrote assets/menu-*.webp and assets/og-renae.jpg");
} finally {
  await browser.close();
  await server.close();
  await rm(temp, { recursive: true, force: true });
}
