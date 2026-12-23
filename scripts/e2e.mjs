import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";
import { lightBrazier, seeEnding, skipScene } from "./story.mjs";
import { BEATS, CHAPTERS, LANTERNS, TALKS } from "../src/story/script.js";
import {
  SUNBEAM_COOLDOWN,
  SUNBEAM_COOLDOWN_RAPID,
  SPARK_COOLDOWN,
  SPARK_COOLDOWN_RAPID,
} from "../src/config/weapons.js";

// Regression suite for fixed gameplay bugs. Each case reproduces the original
// bug and asserts the fixed behavior. The RS-nn ids come from the bug report.
const backend = process.env.E2E_GPU || "swiftshader";
assert.ok(
  ["metal", "swiftshader"].includes(backend),
  "E2E_GPU must be metal or swiftshader",
);
const quality = process.env.E2E_QUALITY || "low";
const args =
  backend === "metal"
    ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]
    : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
let server;
let url;
const started = performance.now();
const report = {
  backend,
  quality,
  cases: [],
  blocks: [],
  pageErrors: [],
  consoleErrors: [],
  failedResponses: [],
  failedRequests: [],
};

// Seeded Math.random keeps spread and spawn positions repeatable.
const seedScript = () => {
  let seed = 20260611;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Builds the in-page test kit from the game's own exported modules.
const installKit = async (page) => {
  await page.evaluate(async () => {
    const load = async (path) => import(new URL(path, location.href).href);
    const [core, events, monsters, waves, controller, hud, projectiles] =
      await Promise.all([
        load("src/core/state.js"),
        load("src/core/events.js"),
        load("src/enemies/monsters.js"),
        load("src/enemies/waves.js"),
        load("src/player/controller.js"),
        load("src/ui/hud.js"),
        load("src/weapons/projectiles.js"),
      ]);
    const kit = {
      core,
      monsters,
      waves,
      controller,
      hud,
      projectiles,
      hurts: [],
      shots: [],
      banner: [],
    };
    events.on("hurt", (event) =>
      kit.hurts.push({ dmg: event.dmg, t: core.state.time }),
    );
    events.on("shot", (event) =>
      kit.shots.push({ weapon: event.weapon, t: core.state.time }),
    );
    const banner = document.getElementById("banner");
    new MutationObserver(() =>
      kit.banner.push({
        t: performance.now(),
        title: document.getElementById("bannerTitle").textContent,
        hidden: banner.classList.contains("hidden"),
      }),
    ).observe(banner, { attributes: true });
    // A clean mid-run state: no monsters, no pending spawns, full health and charge.
    kit.fixture = () => {
      const { state, player, enemies, waveState } = core;
      waves.resetWaves();
      controller.resetController();
      core.input.mouseDown = false;
      for (const enemy of enemies) monsters.releaseMonster(enemy);
      enemies.length = 0;
      projectiles.resetProjectiles();
      // Keeps the wave logic from clearing or advancing during a case.
      waveState.pending = 1;
      Object.assign(state, {
        hp: 100,
        water: 100,
        wave: 1,
        mode: "play",
        score: 0,
        kills: 0,
        combo: 0,
      });
      Object.assign(player, {
        vy: 0,
        onGround: true,
        jumps: 0,
        hurtCd: 0,
        oceanTime: 0,
      });
      player.pos.set(0, 0, -10);
      player.vel.set(0, 0, 0);
      state.pu = { rapid: 0, power: 0, speed: 0, freeze: 0 };
      hud.setWeapon(1);
      kit.hurts.length = 0;
      kit.shots.length = 0;
    };
    window.__e2e = kit;
  });
};

const bootPage = async (page, hasTouch) => {
  const response = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  assert.equal(response.status(), 200);
  await page.waitForFunction(
    () => {
      const button = document.getElementById("playBtn");
      return button && !button.disabled && window.__game;
    },
    null,
    { timeout: 120000 },
  );
  await installKit(page);
  if (hasTouch) {
    const coarse = await page.evaluate(
      () => matchMedia("(pointer: coarse)").matches,
    );
    assert.ok(coarse, "mobile context should report a coarse pointer");
  }
};

const watch = (page, group) => {
  page.on("pageerror", (error) =>
    report.pageErrors.push(`${group}: ${error.message}`),
  );
  page.on("console", (message) => {
    if (message.type() === "error")
      report.consoleErrors.push(`${group}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    report.failedRequests.push(
      `${group}: ${request.failure()?.errorText} ${request.url()}`,
    );
  });
  page.on("response", (response) => {
    if (response.status() >= 400)
      report.failedResponses.push(
        `${group}: ${response.status()} ${response.url()}`,
      );
  });
};

// Runs one named case. A failure is recorded and the suite carries on, so one
// run shows every broken behavior at once.
let currentBlock;
const runCase = async (group, name, body) => {
  const caseStarted = performance.now();
  const entry = { group, name, block: currentBlock };
  try {
    entry.detail = (await body()) || "";
    entry.result = "pass";
  } catch (error) {
    entry.result = "fail";
    entry.detail = error.message.split("\n")[0];
    entry.error = error.stack;
  }
  entry.ms = Math.round(performance.now() - caseStarted);
  report.cases.push(entry);
  console.log(
    `${entry.result.toUpperCase().padEnd(4)} ${group}: ${name} (${entry.ms} ms) ${entry.detail}`,
  );
};

// Game time advances per rendered frame, so waits use it rather than the wall
// clock: slow software rendering then changes nothing about what is asserted.
const waitGameTime = async (page, seconds, timeout = 60000) => {
  const end = await page.evaluate((s) => window.__game.state.time + s, seconds);
  await page.waitForFunction((t) => window.__game.state.time >= t, end, {
    timeout,
  });
};

const releasePointerLock = (page) =>
  page.evaluate(() => document.exitPointerLock?.());

// Campaign chapters open on a scene, which this skips.
const startRun = async (page, button) => {
  await page.locator(button).click({ timeout: 30000 });
  await page.waitForFunction(() =>
    ["play", "scene"].includes(window.__game.state.mode),
  );
  await skipScene(page);
  await page.waitForFunction(() => window.__game.state.mode === "play");
  await releasePointerLock(page);
};

const dieAndRestart = async (page) => {
  await page.evaluate(() => {
    window.__e2e.core.state.hp = 100;
    window.__e2e.controller.hurtPlayer(1000);
  });
  await page.waitForFunction(() => window.__game.state.mode === "end");
  await startRun(page, "#againBtn");
};

const mouseHold = async (page, down) => {
  if (down) {
    await page.mouse.move(500, 350);
    await page.mouse.down();
  } else {
    await page.mouse.up();
  }
};

// Records the lower-right quarter of the canvas, where the weapon sits, after every
// frame drawn to the canvas while the title loads. With hideWeapon the viewmodel scene
// is invisible, which gives the same frames without the weapon to compare against.
const recordLoadingFrames = async (browser, hideWeapon) => {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 700 },
  });
  try {
    const page = await context.newPage();
    watch(page, "loading");
    await page.addInitScript(seedScript);
    await page.addInitScript((hideWeapon) => {
      const frames = [];
      window.__loadingFrames = frames;
      let game;
      Object.defineProperty(window, "__game", {
        configurable: true,
        get: () => game,
        set(value) {
          game = value;
          const { renderer, vmScene } = value;
          if (hideWeapon) vmScene.visible = false;
          const gl = renderer.getContext();
          const render = renderer.render.bind(renderer);
          renderer.render = (...args) => {
            render(...args);
            const button = document.getElementById("playBtn");
            if (renderer.getRenderTarget() !== null) return;
            if (!button || !button.disabled || frames.length >= 300) return;
            const width = gl.drawingBufferWidth;
            const height = gl.drawingBufferHeight;
            const x = width >> 1;
            const w = width - x;
            const h = height >> 1;
            const pixels = new Uint8Array(w * h * 4);
            gl.readPixels(x, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            // Every 8th pixel in both directions is enough to see a weapon.
            const sample = [];
            for (let row = 0; row < h; row += 8)
              for (let column = 0; column < w; column += 8) {
                const i = (row * w + column) * 4;
                sample.push(pixels[i], pixels[i + 1], pixels[i + 2]);
              }
            frames.push(sample);
          };
        },
      });
    }, hideWeapon);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(
      () => {
        const button = document.getElementById("playBtn");
        return button && !button.disabled && window.__game;
      },
      null,
      { timeout: 120000 },
    );
    return await page.evaluate(() => window.__loadingFrames);
  } finally {
    await context.close();
  }
};

const desktopLoading = async (browser) => {
  const group = "desktop";
  // RS-10: the calibration frames draw the weapon so its programs compile, but it
  // must not reach the canvas before Play. Every frame drawn while loading must
  // match one drawn with the weapon scene hidden.
  await runCase(
    group,
    "RS-10 weapon stays off the canvas before Play",
    async () => {
      const withWeapon = await recordLoadingFrames(browser, false);
      const withoutWeapon = await recordLoadingFrames(browser, true);
      assert.ok(
        withWeapon.length >= 8 && withoutWeapon.length >= 8,
        `too few loading frames: ${withWeapon.length} and ${withoutWeapon.length}`,
      );
      const differing = (a, b) => {
        let count = 0;
        for (let i = 0; i < a.length; i += 3)
          if (
            Math.max(
              Math.abs(a[i] - b[i]),
              Math.abs(a[i + 1] - b[i + 1]),
              Math.abs(a[i + 2] - b[i + 2]),
            ) > 24
          )
            count++;
        return count / (a.length / 3);
      };
      // The best match among the weapon-free frames, so frame counts need not line up.
      const worst = Math.max(
        ...withWeapon.map((frame) =>
          Math.min(...withoutWeapon.map((clean) => differing(frame, clean))),
        ),
      );
      assert.ok(
        worst < 0.02,
        `weapon pixels reached the canvas: ${(worst * 100).toFixed(1)}% of the sampled pixels differ`,
      );
      return `${withWeapon.length} frames, worst ${(worst * 100).toFixed(2)}% differ`;
    },
  );
};

// Each desktop block owns a fresh page, including cleanup if setup fails.
const withDesktopPage = async (browser, body) => {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 700 },
  });
  try {
    const page = await context.newPage();
    watch(page, "desktop");
    await page.addInitScript(seedScript);
    await bootPage(page, false);
    await body(page);
  } finally {
    await context.close();
  }
};

const desktopEffectsCreaturesSlam = (browser) =>
  withDesktopPage(browser, async (page) => {
    const group = "desktop";

    await runCase(
      group,
      "short desktop guide opens at the top with power keys",
      async () => {
        const initial = page.viewportSize();
        try {
          await page.setViewportSize({ width: 720, height: 405 });
          await page.locator("#title .helpBtn").click();
          const layout = await page.locator("#guide").evaluate((dialog) => ({
            offset: dialog.scrollTop,
            fits: dialog.scrollHeight <= dialog.clientHeight,
            keys: [...dialog.querySelectorAll("#powerGuide kbd")]
              .filter((k) => k.offsetWidth)
              .map((k) => k.textContent),
          }));
          assert.deepEqual(layout, {
            offset: 0,
            fits: true,
            keys: ["Q", "F", "X"],
          });
        } finally {
          await page.evaluate(() => document.querySelector("#guide").close());
          await page.setViewportSize(initial);
        }
        const change = async (id, name) => {
          await page.locator(id).click();
          assert.equal(await page.locator("#level").textContent(), name);
        };
        await change("#easier", "Easy");
        await change("#easier", "Hard");
        await change("#easier", "Normal");
        await change("#harder", "Hard");
        await change("#easier", "Normal");
      },
    );
    await runCase(
      group,
      "effects stay in the scene after warm-up",
      async () => {
        const missing = await page.evaluate(() => {
          const scene = window.__game.scene;
          return ["Sunbeam", "Sunbeam sand scorches"].filter(
            (name) => scene.getObjectByName(name)?.parent !== scene,
          );
        });
        assert.deepEqual(missing, [], "effects missing from the scene");
      },
    );

    await startRun(page, "#playBtn");
    await page.evaluate(() => window.__e2e.fixture());

    // Every kind spawns through the pooled sculpted-creature models, and the
    // Coral Warden's reef shield still soaks, breaks and enrages it.
    await runCase(
      group,
      "all 8 creature kinds spawn and the Coral shield breaks",
      async () => {
        const spawned = await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          const kinds = [];
          for (let kind = 0; kind < 8; kind++) {
            const e = kit.monsters.addEnemy(kind, -14 + kind * 4, -22);
            kinds.push({
              kind: e.kind,
              creature: Boolean(e.creature?.group),
              inScene: e.g.parent === window.__game.scene,
            });
          }
          return kinds;
        });
        assert.deepEqual(
          spawned,
          Array.from({ length: 8 }, (_, kind) => ({
            kind,
            creature: true,
            inScene: true,
          })),
        );
        await waitGameTime(page, 0.5);
        const warden = await page.evaluate(() => {
          const kit = window.__e2e;
          const e = kit.core.enemies.find((enemy) => enemy.kind === 6);
          const before = { hp: e.hp, shield: e.shieldHp, speed: e.speed };
          kit.monsters.damageEnemy(e, before.shield + 10, e.pos.clone());
          return {
            before,
            after: { hp: e.hp, shield: e.shieldHp, speed: e.speed },
          };
        });
        assert.ok(warden.before.shield > 0, JSON.stringify(warden));
        assert.equal(warden.after.shield, 0, JSON.stringify(warden));
        assert.ok(warden.after.hp < warden.before.hp, JSON.stringify(warden));
        assert.ok(
          warden.after.speed > warden.before.speed,
          JSON.stringify(warden),
        );
        return `shield ${warden.before.shield}->0, hp ${warden.before.hp}->${warden.after.hp}`;
      },
    );

    // RS-01: a close Tide Brute slam. Jumping dodges it; grounded takes the slam.
    const bruteSlam = async (jump) => {
      await page.evaluate((jump) => {
        const kit = window.__e2e;
        kit.fixture();
        const brute = kit.monsters.addEnemy(1, 0, -7.6);
        brute.state = "windup";
        brute.stateT = 0.12;
        brute.speed = 0;
        kit.t0 = kit.core.state.time;
        kit.hurts.length = 0;
        if (jump) {
          for (const type of ["keydown", "keyup"])
            window.dispatchEvent(new KeyboardEvent(type, { code: "Space" }));
        }
      }, jump);
      await waitGameTime(page, 2.4);
      return page.evaluate(() =>
        window.__e2e.hurts.map((hurt) => ({
          dmg: hurt.dmg,
          t: +(hurt.t - window.__e2e.t0).toFixed(2),
        })),
      );
    };
    await runCase(group, "RS-01 grounded player takes the slam", async () => {
      const hurts = await bruteSlam(false);
      assert.equal(hurts[0]?.dmg, 16, JSON.stringify(hurts));
      assert.ok(hurts[0].t < 0.6, `slam landed late: ${JSON.stringify(hurts)}`);
      return JSON.stringify(hurts.slice(0, 2));
    });
    await runCase(
      group,
      "RS-01 jumping dodges the slam, melee resumes",
      async () => {
        const hurts = await bruteSlam(true);
        const early = hurts.filter((hurt) => hurt.t < 0.8);
        assert.deepEqual(
          early,
          [],
          `damage during the slam: ${JSON.stringify(hurts)}`,
        );
        const resumed = hurts.find((hurt) => hurt.t >= 0.8);
        assert.equal(
          resumed?.dmg,
          18,
          `no melee after recovery: ${JSON.stringify(hurts)}`,
        );
        assert.ok(
          resumed.t <= 1.8,
          `melee resumed late: ${JSON.stringify(hurts)}`,
        );
        return JSON.stringify(hurts.slice(0, 2));
      },
    );

    await runCase(
      group,
      "flank arrow tracks unseen attacks and clears under Stasis",
      async () => {
        const bearings = await page.evaluate(() => {
          const { fixture, core, hud, monsters } = window.__e2e;
          fixture();
          const arrow = document.getElementById("flank");
          const sample = () => {
            hud.updateFlank();
            return [
              arrow.classList.contains("hidden"),
              arrow.classList.contains("urgent"),
              arrow.style.transform,
            ];
          };
          const actor = monsters.addEnemy(0, 0, -6);
          core.look.yaw = 0;
          actor.tell.visible = false;
          const front = sample();
          actor.pos.set(-4, 0, -10);
          const right = sample();
          actor.tell.visible = true;
          const danger = sample();
          core.state.stasis = 1;
          const frozen = sample();
          core.state.stasis = 0;
          actor.pos.set(0, 0, -20);
          const far = sample();
          return { front, right, danger, frozen, far };
        });
        assert.ok(bearings.front[0] && bearings.frozen[0] && bearings.far[0]);
        assert.deepEqual(bearings.right.slice(0, 2), [false, false]);
        assert.match(bearings.right[2], /rotate\(90deg\)/);
        assert.deepEqual(bearings.danger.slice(0, 2), [false, true]);
      },
    );
    await runCase(
      group,
      "Reversal counters five enemies, triggers Overdrive and saves trophies",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          for (let x = -4; x <= 4; x += 2) kit.monsters.addEnemy(0, x, -3);
        });
        await page.keyboard.press("g");
        const counter = await page.evaluate(() => {
          const { breaker, state } = window.__game;
          state.water = 20;
          window.__e2e.controller.hurtPlayer(15);
          return [breaker.perfects, state.hp, state.water, state.kills];
        });
        // Damage travels with the crest. No targets should die on interception.
        assert.deepEqual(counter, [1, 100, 50, 0]);
        await page.waitForFunction(() => window.__game.state.kills === 5);
        await page.locator("#overdrive").waitFor({ state: "visible" });
        const burst = await page.evaluate(() => {
          const { core, hud, shots, projectiles } = window.__e2e;
          const { state, player, input } = core;
          const fire = (weapon, water) => {
            hud.setWeapon(weapon);
            state.water = water;
            input.mouseDown = true;
            player.fireCd = 0;
            projectiles.shoot(0);
            input.mouseDown = false;
            projectiles.shoot(0);
            return [player.fireCd, state.water];
          };
          return {
            combo: state.combo,
            remaining: state.overdrive,
            heat: fire(1, 12),
            sponge: fire(2, 0),
            shots: shots.map((shot) => shot.weapon),
          };
        });
        assert.equal(burst.combo, 5);
        assert.ok(burst.remaining > 4 && burst.remaining <= 5);
        assert.deepEqual(burst.heat, [SUNBEAM_COOLDOWN_RAPID, 12]);
        assert.deepEqual(burst.sponge, [SPARK_COOLDOWN_RAPID, 0]);
        assert.deepEqual(burst.shots, [1, 2]);
        await page.evaluate(() => {
          window.__game.state.overdrive = 0.02;
        });
        await page.locator("#overdrive").waitFor({ state: "hidden" });
        assert.equal(
          await page.evaluate(() => window.__game.state.overdrive),
          0,
        );

        await page.keyboard.press("p");
        await startRun(page, "#retry");
        assert.deepEqual(
          await page.evaluate(() => {
            const { breaker, state } = window.__game;
            return [
              breaker.active,
              breaker.cooldown,
              breaker.perfects,
              state.overdrive,
              state.combo,
            ];
          }),
          [0, 0, 0, 0, 0],
        );
        assert.equal(await page.locator("#overdrive").isVisible(), false);
        await page.keyboard.press("p");
        await page.locator(".home:visible").click();
        await page.locator("#cabinet").click();
        await page.locator("#trophies[open]").waitFor();
        const saved = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("rene.trophies")),
        );
        assert.ok(Array.isArray(saved));
        assert.ok(saved.includes("perfect"), "perfect guard trophy missing");
        assert.ok(saved.includes("combo"), "five-hit combo trophy missing");
        assert.equal(new Set(saved).size, saved.length);
        assert.equal(await page.locator("#collection li").count(), 13);
        assert.equal(
          await page.locator("#collection .earned").count(),
          saved.length,
        );
        await page.locator("#trophies button").click();
        assert.equal(await page.locator("#trophies").isVisible(), false);
        await page.keyboard.press("ArrowRight");
        assert.equal(
          await page.locator("#title").getAttribute("data-game"),
          "rush",
        );
        await page.keyboard.press("ArrowLeft");
        assert.equal(
          await page.locator("#title").getAttribute("data-game"),
          "campaign",
        );
      },
    );
    await runCase(
      group,
      "Enter selects the focused mode before launching",
      async () => {
        await page.locator("[data-mode=campaign]").focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        assert.equal(
          await page.locator("#title").getAttribute("data-game"),
          "rush",
        );
        assert.equal(
          await page.evaluate(() => window.__game.state.mode),
          "title",
        );
        await page.keyboard.press("ArrowLeft");
        assert.equal(
          await page.locator("#title").getAttribute("data-game"),
          "campaign",
        );
      },
    );
    await runCase(
      group,
      "a sun pool can finish an Overdrive combo",
      async () => {
        await startRun(page, "#playBtn");
        const result = await page.evaluate(() => {
          const { core, fixture, monsters } = window.__e2e;
          fixture();
          const { state, sunPoolSpots } = core;
          const spot = sunPoolSpots[0];
          const e = monsters.addEnemy(0, spot.x, spot.z);
          e.hp = 0.01;
          state.combo = 4;
          monsters.updateMonsters(1 / 60, state.time, () => {});
          return [state.combo, state.overdrive, state.kills];
        });
        assert.deepEqual(result, [5, 5, 1]);
      },
    );
  });

const desktopWeapons = (browser) =>
  withDesktopPage(browser, async (page) => {
    const group = "desktop";
    await startRun(page, "#playBtn");
    await page.evaluate(() => window.__e2e.fixture());

    // RS-03 and the beam: hold the trigger for 2 s of game time.
    const holdFire = async (weapon, water) => {
      await page.evaluate(
        ([weapon, water]) => {
          const kit = window.__e2e;
          kit.fixture();
          kit.core.state.water = water;
          kit.hud.setWeapon(weapon);
          const beam = window.__game.scene.getObjectByName("Sunbeam");
          kit.beamSeen = false;
          kit.beamTimer = setInterval(() => {
            if (beam.visible) kit.beamSeen = true;
          }, 10);
        },
        [weapon, water],
      );
      await mouseHold(page, true);
      await waitGameTime(page, 2);
      await mouseHold(page, false);
      return page.evaluate(() => {
        const kit = window.__e2e;
        clearInterval(kit.beamTimer);
        return { shots: kit.shots.length, beamSeen: kit.beamSeen };
      });
    };
    const heatNominal = 2 / SUNBEAM_COOLDOWN;
    const spongeNominal = 2 / SPARK_COOLDOWN;
    // The cloud sea holds the player up, heals, then an updraft carries them home.
    // It must never cost health or charge.
    await runCase(
      group,
      "the sea heals, never hurts and returns the player to shore",
      async () => {
        const swim = await page.evaluate(async () => {
          window.__e2e.fixture();
          const load = (name) => import(new URL(name, location.href).href);
          const [controller, ocean, { input }] = await Promise.all([
            load("src/player/controller.js"),
            load("src/world/ocean.js"),
            load("src/core/state.js"),
          ]);
          const { state, player } = window.__game;
          const notice = document.getElementById("oceanWarn");
          const inSea = () => ocean.inSea(player.pos.x, player.pos.z);
          const step = () => {
            controller.updatePlayer(1 / 60);
            controller.updateSurvival(1 / 60);
          };
          // One jump from standing, in frames in the air and metres.
          const jump = (z) => {
            window.__e2e.fixture();
            player.pos.set(0, 0, z);
            step();
            controller.tryJump();
            let frames = 0;
            let height = 0;
            do {
              step();
              frames++;
              height = Math.max(height, player.pos.y);
            } while (!player.onGround && frames < 600);
            return { frames, height };
          };
          const onLand = jump(-10);
          const onCloud = jump(21);

          window.__e2e.fixture();
          player.pos.set(0, 0, 21);
          state.hp = 40;
          state.water = 50;
          input.keys.KeyW = input.keys.ShiftLeft = true;
          const started = inSea();
          const result = {
            started,
            onLand,
            onCloud,
            lowest: state.hp,
            leastCharge: state.water,
            farthestStep: 0,
            peak: 0,
            notices: [],
            immune: true,
          };
          for (let i = 0; i < 60 * 7; i++) {
            const { x, y, z } = player.pos;
            step();
            const text = notice.classList.contains("hidden")
              ? ""
              : notice.textContent.replace(/[\d.]+/, "#");
            if (text && result.notices.at(-1) !== text)
              result.notices.push(text);
            if (text.startsWith("An updraft")) {
              // A hit while the wind has them must not land.
              player.hurtCd = 0;
              const { hp } = state;
              controller.hurtPlayer(10);
              result.immune &&= state.hp === hp;
              input.keys.KeyW = input.keys.ShiftLeft = false;
              result.peak = Math.max(result.peak, player.pos.y);
              result.farthestStep = Math.max(
                result.farthestStep,
                player.pos.distanceTo({ x, y, z }),
              );
            }
            result.lowest = Math.min(result.lowest, state.hp);
            result.leastCharge = Math.min(result.leastCharge, state.water);
          }
          input.keys.KeyW = input.keys.ShiftLeft = false;
          return {
            ...result,
            landed: !inSea() && player.onGround,
            hidden: notice.classList.contains("hidden"),
            hp: state.hp,
            mode: state.mode,
          };
        });
        assert.equal(swim.started, true, "case starts in the clouds");
        assert.ok(
          swim.onCloud.height > swim.onLand.height * 1.3,
          `clouds spring higher: ${swim.onCloud.height} against ${swim.onLand.height}`,
        );
        assert.ok(
          swim.onCloud.frames > swim.onLand.frames * 1.5,
          `clouds fall slower: ${swim.onCloud.frames} against ${swim.onLand.frames} frames`,
        );
        assert.equal(swim.lowest, 40, "health never drops");
        assert.equal(swim.leastCharge, 50, "charge never drops");
        assert.equal(swim.immune, true, "nothing hurts on the way home");
        assert.ok(swim.hp >= 60, `the clouds heal, got ${swim.hp}`);
        assert.deepEqual(swim.notices, [
          "Healing for # s",
          "An updraft is carrying you home",
        ]);
        assert.ok(swim.peak > 4, `the updraft lifts, got ${swim.peak} m`);
        assert.ok(
          swim.farthestStep < 0.35,
          `the arc is smooth, largest step ${swim.farthestStep} m`,
        );
        assert.equal(swim.landed, true, "the updraft lands the player");
        assert.equal(swim.hidden, true, "the notice clears after landing");
        assert.equal(swim.mode, "play");
        return `jump ${swim.onLand.height.toFixed(1)} m on sand, ${swim.onCloud.height.toFixed(1)} m on cloud`;
      },
    );

    await runCase(group, "RS-03 empty heat ray trickles on sand", async () => {
      const { shots } = await holdFire(1, 0);
      assert.ok(shots >= 1 && shots <= 8, `${shots} shots in 2 s`);
      return `${shots} shots`;
    });
    await runCase(group, "RS-03 empty sponge fires nothing", async () => {
      const { shots } = await holdFire(2, 0);
      assert.equal(shots, 0, `${shots} bursts in 2 s`);
      return `${shots} bursts`;
    });
    await runCase(group, "RS-03 full-charge cadence unchanged", async () => {
      const heat = await holdFire(1, 100);
      assert.ok(
        heat.shots >= heatNominal * 0.5 && heat.shots <= heatNominal + 1,
        `heat ray fired ${heat.shots} (nominal ${Math.round(heatNominal)})`,
      );
      const sponge = await holdFire(2, 100);
      assert.ok(
        sponge.shots >= 3 && sponge.shots <= spongeNominal + 1,
        `sponge fired ${sponge.shots} (nominal ${Math.round(spongeNominal)})`,
      );
      return `heat ray ${heat.shots}, sponge ${sponge.shots}`;
    });
    await runCase(group, "heat ray beam shows while firing", async () => {
      const { beamSeen } = await holdFire(1, 100);
      assert.ok(beamSeen, "beam never became visible");
      const inScene = await page.evaluate(
        () =>
          window.__game.scene.getObjectByName("Sunbeam")?.parent ===
          window.__game.scene,
      );
      assert.ok(inScene, "beam left the scene");
    });

    // RS-12: during sustained hip fire the barrel points at the crosshair, not above it.
    await runCase(
      group,
      "RS-12 hip-fire barrel points at the crosshair",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          kit.core.state.water = 100;
          kit.hud.setWeapon(1);
        });
        await mouseHold(page, true);
        await waitGameTime(page, 1);
        const degrees = await page.evaluate(async () => {
          const THREE = await import("three");
          const { sight } = window.__game.vmScene.userData.viewmodel;
          sight.updateWorldMatrix(true, false);
          const origin = sight.getWorldPosition(new THREE.Vector3());
          const bore = new THREE.Vector3(0, 0, -1).applyQuaternion(
            sight.getWorldQuaternion(new THREE.Quaternion()),
          );
          const toCrosshair = new THREE.Vector3(0, 0, -18)
            .sub(origin)
            .normalize();
          return THREE.MathUtils.radToDeg(bore.angleTo(toCrosshair));
        });
        await mouseHold(page, false);
        assert.ok(
          degrees < 4,
          `barrel is ${degrees.toFixed(1)}° off the crosshair`,
        );
        return `${degrees.toFixed(2)}° off`;
      },
    );
  });

const desktopRestarts = (browser) =>
  withDesktopPage(browser, async (page) => {
    const group = "desktop";
    await startRun(page, "#playBtn");
    await page.evaluate(() => window.__e2e.fixture());

    // RS-04: a shot that kills a Gusher inside its blast radius also kills the player.
    await runCase(
      group,
      "RS-04 lethal Gusher kill reaches the end screen",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          Object.assign(kit.core.state, {
            hp: 10,
            score: 0,
            kills: 0,
            combo: 0,
          });
          const gusher = kit.monsters.addEnemy(4, 0, -8);
          gusher.hp = 0.1;
          gusher.speed = 0;
          gusher.abCd = 99;
          gusher.state = "chase";
          window.__game.aimAt(
            gusher.pos.clone().add({ x: 0, y: 0.7 * gusher.s, z: 0 }),
          );
        });
        await mouseHold(page, true);
        await page.waitForFunction(
          () => window.__game.state.mode === "end",
          null,
          {
            timeout: 15000,
          },
        );
        await mouseHold(page, false);
        const result = await page.evaluate(() => ({
          score: window.__game.state.score,
          kills: window.__game.state.kills,
          shownScore: document.getElementById("stScore").textContent,
          shownKills: document.getElementById("stKills").textContent,
        }));
        assert.ok(
          result.kills >= 1,
          `kill not scored: ${JSON.stringify(result)}`,
        );
        assert.equal(
          result.shownScore,
          String(result.score),
          JSON.stringify(result),
        );
        assert.equal(
          result.shownKills,
          String(result.kills),
          JSON.stringify(result),
        );
        return JSON.stringify(result);
      },
    );
    await startRun(page, "#againBtn");

    // RS-07: a jump buffered just before death must not fire on the next run.
    await runCase(
      group,
      "RS-07 buffered jump does not survive a restart",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          for (let i = 0; i < 3; i++) {
            window.dispatchEvent(
              new KeyboardEvent("keydown", { code: "Space" }),
            );
            window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
          }
          kit.controller.hurtPlayer(1000);
          kit.maxY = 0;
          kit.maxJumps = 0;
          kit.jumpTimer = setInterval(() => {
            if (window.__game.state.mode !== "play") return;
            kit.maxY = Math.max(kit.maxY, window.__game.player.pos.y);
            kit.maxJumps = Math.max(kit.maxJumps, window.__game.player.jumps);
          }, 5);
        });
        await page.waitForFunction(() => window.__game.state.mode === "end");
        await startRun(page, "#againBtn");
        await waitGameTime(page, 0.6);
        const result = await page.evaluate(() => {
          clearInterval(window.__e2e.jumpTimer);
          return { maxY: window.__e2e.maxY, maxJumps: window.__e2e.maxJumps };
        });
        assert.equal(result.maxJumps, 0, JSON.stringify(result));
        assert.equal(result.maxY, 0, JSON.stringify(result));
        return JSON.stringify(result);
      },
    );

    // RS-05: the wave banner outlives an older banner's hide timer.
    const bannerVisibleMs = (title) =>
      page.evaluate((title) => {
        const log = window.__e2e.banner;
        const shown = log.findIndex(
          (entry) => entry.title.startsWith(title) && !entry.hidden,
        );
        if (shown < 0) throw new Error(`banner ${title} never shown`);
        const hidden = log.findIndex((entry, i) => i > shown && entry.hidden);
        if (hidden < 0) throw new Error(`banner ${title} never hidden`);
        return Math.round(log[hidden].t - log[shown].t);
      }, title);
    await runCase(
      group,
      "RS-05 WAVE 2 banner stays 2.2 s after a clear",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          kit.core.state.hp = 1000000;
          kit.banner.length = 0;
          kit.waves.spawnWave(1);
          window.__game.killAll();
        });
        await lightBrazier(page);
        await page.waitForFunction(() => window.__game.state.wave === 2, null, {
          timeout: 30000,
        });
        await page.waitForTimeout(3200);
        const ms = await bannerVisibleMs("Wave 2");
        assert.ok(ms >= 2150 && ms <= 3500, `WAVE 2 visible for ${ms} ms`);
        return `${ms} ms`;
      },
    );
    await runCase(
      group,
      "RS-05 restart mid-banner keeps the new WAVE 1",
      async () => {
        await page.evaluate(() => window.__e2e.fixture());
        await dieAndRestart(page);
        await page.waitForTimeout(700);
        await page.evaluate(() => {
          window.__e2e.banner.length = 0;
        });
        await dieAndRestart(page);
        await page.waitForTimeout(3200);
        const ms = await bannerVisibleMs("Wave 1");
        assert.ok(ms >= 2150 && ms <= 3500, `WAVE 1 visible for ${ms} ms`);
        return `${ms} ms`;
      },
    );
    await runCase(
      group,
      "dash and double jump respect their limits",
      async () => {
        const result = await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          const { player, look } = kit.core;
          look.yaw = 0;
          kit.controller.tryDash();
          for (let i = 0; i < 12; i++) kit.controller.updatePlayer(1 / 60);
          kit.controller.tryDash();
          for (let i = 0; i < 12; i++) kit.controller.updatePlayer(1 / 60);
          kit.controller.tryJump();
          for (let i = 0; i < 12; i++) kit.controller.updatePlayer(1 / 60);
          kit.controller.tryJump();
          kit.controller.tryJump();
          return [player.pos.z, player.jumps, player.pos.y];
        });
        assert.ok(Math.abs(result[0] + 4.6) < 0.01, JSON.stringify(result));
        assert.equal(result[1], 2);
        assert.ok(result[2] > 1);
      },
    );
    await runCase(
      group,
      "Stasis holds targets, Surge chains and Nova clears the Brute",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          kit.core.look.yaw = kit.core.look.pitch = 0;
          kit.monsters.addEnemy(1, 0, -2);
          kit.monsters.addEnemy(0, 2, -2);
          kit.monsters.addEnemy(0, -2, -2);
        });
        await page.waitForTimeout(400);
        await page.keyboard.press("f");
        const positions = () =>
          page.evaluate(() =>
            window.__game.enemies.map((e) => [e.pos.x, e.pos.z]),
          );
        const before = await positions();
        await page.waitForTimeout(450);
        assert.deepEqual(await positions(), before);
        await page.keyboard.press("x");
        await page.waitForFunction(
          () => window.__game.state.kills === 2,
          null,
          { timeout: 8000 },
        );
        await page.keyboard.press("q");
        await page.waitForFunction(
          () => window.__game.state.kills === 3,
          null,
          { timeout: 8000 },
        );
        assert.ok(
          await page.evaluate(() =>
            Object.values(window.__game.state.powers).every((t) => t > 0),
          ),
        );
      },
    );
    await runCase(
      group,
      "arena choices, boss phases, Endless and fresh run",
      async () => {
        const finishWave = (wave) =>
          page.evaluate((n) => {
            const { core } = window.__e2e;
            core.state.wave = n;
            window.__game.killAll();
            core.waveState.clearT = 1.61;
          }, wave);
        await finishWave(2);
        await lightBrazier(page);
        await startRun(page, "[data-perk=spring]");
        assert.deepEqual(
          await page.evaluate(() => {
            const { wave, arena, powers, perks } = window.__game.state;
            return [wave, arena, perks.spring, Object.values(powers)];
          }),
          [3, 1, true, [0, 0, 0]],
        );
        await finishWave(4);
        await lightBrazier(page);
        await startRun(page, "[data-perk=flare]");
        await lightBrazier(page);
        await page.waitForFunction(() =>
          window.__game.enemies.some((e) => e.boss),
        );
        for (const phase of [2, 3]) {
          await page.evaluate((phase) => {
            const boss = window.__game.enemies.find((e) => e.boss);
            boss.hp = boss.maxHp * (phase === 2 ? 0.5 : 0.25);
          }, phase);
          await page.waitForFunction(
            (phase) =>
              window.__game.enemies.find((e) => e.boss)?.phaseIndex === phase,
            phase,
            { timeout: 8000 },
          );
        }
        await finishWave(5);
        await seeEnding(page, "share");
        await startRun(page, "#endless");
        const snapshot = () =>
          page.evaluate(() => {
            const { wave, arena, perks } = window.__game.state;
            return [wave, arena, perks];
          });
        assert.deepEqual(await snapshot(), [
          6,
          0,
          { spring: true, flare: true },
        ]);
        await dieAndRestart(page);
        assert.deepEqual(await snapshot(), [1, 0, {}]);
      },
    );
    const returnHome = async () => {
      if (await page.evaluate(() => window.__game.state.mode === "play"))
        await page.keyboard.press("p");
      await page.locator(".home:visible").click();
    };
    await runCase(
      group,
      "Sky Rush clock, launch, checkpoint splits, ghost and next course",
      async () => {
        await returnHome();
        await page.locator("[data-mode=rush]").click();
        await startRun(page, "#playBtn");
        const snapshot = () =>
          page.evaluate(() => {
            const { state, rush, enemies } = window.__game;
            return [state.arena, rush.total, rush.elapsed, enemies.length];
          });
        assert.deepEqual(await snapshot(), [0, 15, 0, 0]);
        await page.keyboard.down("Shift");
        await page.keyboard.down("w");
        await page.waitForFunction(() => window.__game.rush.launches > 0);
        await page.keyboard.up("w");
        await page.keyboard.up("Shift");
        await page.keyboard.press("p");
        const paused = await snapshot();
        await page.waitForTimeout(250);
        assert.deepEqual(await snapshot(), paused);
        await startRun(page, "#resume");
        // Let the controller, checkpoint and results code process each crossing.
        await page.evaluate(() => {
          const cross = () => {
            const { state, rush, player } = window.__game;
            if (state.mode !== "play" || rush.finished) return;
            player.pos.copy(rush.target);
            player.pos.y -= 2.2;
            player.vel.set(0, 0, 0);
            player.vy = 0;
            player.onGround = false;
            requestAnimationFrame(cross);
          };
          cross();
        });
        await page.waitForSelector("#nextCourse:visible");
        assert.match(await page.locator("#endBest").textContent(), /new best/i);
        const record = await page.evaluate(() => {
          const key = Object.keys(localStorage).find((k) =>
            k.startsWith("rene.rush."),
          );
          return JSON.parse(localStorage.getItem(key));
        });
        assert.equal(record.splits.length, 15);
        assert.equal(record.splits.at(-1), record.time);
        assert.ok(atob(record.ghost).length >= 12);
        await startRun(page, "#againBtn");
        await page.keyboard.down("s");
        await page.waitForFunction(
          () => window.__game.scene.getObjectByName("Best run").visible,
        );
        await page.keyboard.up("s");
        await page.keyboard.press("p");
        await startRun(page, "#retry");
        assert.deepEqual(await snapshot(), [0, 15, 0, 0]);
        await returnHome();
        await page.locator("#harder").click();
        await startRun(page, "#playBtn");
        assert.deepEqual(await snapshot(), [1, 18, 0, 0]);
      },
    );
    await runCase(
      group,
      "Boss duel, Sunfall damage, personal best and campaign reset",
      async () => {
        await returnHome();
        await page.locator("[data-mode=duel]").click();
        await startRun(page, "#playBtn");
        await page.waitForFunction(() => window.__game.enemies[0]?.boss);
        await page.keyboard.press("v");
        await page.waitForFunction(
          () => window.__game.enemies[0].hp < window.__game.enemies[0].maxHp,
        );
        const damage = await page.evaluate(() => {
          const { enemies, state, killAll } = window.__game;
          const boss = enemies[0];
          const summary = [
            enemies.length,
            boss.maxHp - boss.hp,
            state.sun,
            state.arena,
          ];
          killAll();
          window.__e2e.core.waveState.clearT = 1.61;
          return summary;
        });
        assert.deepEqual(damage, [1, 330, 0, 2]);
        await page.waitForSelector("#end:visible");
        assert.equal(await page.locator("#endless").isVisible(), false);
        assert.match(await page.locator("#endBest").textContent(), /new best/i);
        await returnHome();
        await page.locator("[data-mode=campaign]").click();
        await startRun(page, "#playBtn");
        assert.deepEqual(
          await page.evaluate(() => {
            const { game, wave, arena, sun, peak, aerial } =
              window.__game.state;
            return [game, wave, arena, sun, peak, aerial];
          }),
          ["campaign", 1, 0, 40, 0, 0],
        );
      },
    );
    await runCase(
      group,
      "Stasis dash shatters frozen enemies and earns Sunfall charge",
      async () => {
        await page.evaluate(() => {
          const kit = window.__e2e;
          kit.fixture();
          kit.monsters.addEnemy(0, 0, -7);
        });
        await page.keyboard.press("f");
        await page.keyboard.press("e");
        await page.waitForFunction(
          () => window.__game.state.kills === 1,
          null,
          { timeout: 8000 },
        );
        assert.deepEqual(
          await page.evaluate(() => {
            const { sun, peak } = window.__game.state;
            return [sun, peak];
          }),
          [50, 1],
        );
      },
    );
  });

const desktopAudio = async (browser) => {
  const group = "desktop";
  // Recorded audio, in its own context after the shared page has closed.
  // With clip requests stalled, every sound call must play
  // the synth fallback without error; once released, every recorded sound
  // must load and play, ambience must start, and sustained Sunbeam fire
  // must never exceed the per-sound voice caps.
  await runCase(
    group,
    "recorded audio fallback, loading and voice caps",
    async () => {
      const context = await browser.newContext({
        viewport: { width: 1000, height: 700 },
      });
      try {
        const stalled = await context.newPage();
        watch(stalled, group);
        await stalled.addInitScript(seedScript);
        let releaseClips;
        const gate = new Promise((resolve) => (releaseClips = resolve));
        await context.route("**/assets/audio/**", async (route) => {
          await gate;
          await route.continue().catch(() => {});
        });
        await bootPage(stalled, false);
        await startRun(stalled, "#playBtn");
        const SIGNATURES = [
          // one entry per beep/noiseHit call-site pattern in src/
          ["beep", [1750, 0.025, "sine", 0.035, -550]],
          ["beep", [740, 0.1, "triangle", 0.07, 640]],
          ["beep", [900, 0.06, "square", 0.04]],
          ["beep", [220, 0.1, "sine", 0.05, -100]],
          ["beep", [320, 0.14, "sawtooth", 0.035, -160]],
          ["beep", [500, 0.25, "sine", 0.08, -350]],
          ["beep", [600, 0.18, "sine", 0.07, 500]],
          ["beep", [880, 0.08, "square", 0.03]],
          ["beep", [1100, 0.05, "square", 0.04]],
          ["beep", [240, 0.12, "sawtooth", 0.05, 300]],
          ["beep", [140, 0.2, "sawtooth", 0.06, 60]],
          ["beep", [140, 0.2, "sawtooth", 0.09, -60]],
          ["beep", [980, 0.12, "sine", 0.04, 220]],
          ["beep", [300, 0.1, "sine", 0.05, 200]],
          ["beep", [420, 0.1, "sine", 0.05, 200]],
          ["beep", [200, 0.15, "sine", 0.04, -80]],
          ["beep", [900, 0.05, "sine", 0.02]],
          ["beep", [220, 0.12, "sine", 0.035, -60]],
          ["beep", [180, 0.25, "sawtooth", 0.07, -80]],
          ["beep", [500, 0.08, "square", 0.05]],
          ["beep", [350, 0.08, "square", 0.05]],
          ["beep", [660, 0.09, "square", 0.06]],
          ["noiseHit", [0.035, 0.025, 1500]],
          ["noiseHit", [0.16, 0.08, 700]],
          ["noiseHit", [0.045, 0.035, 1800]],
          ["noiseHit", [0.35, 0.2, 900]],
          ["noiseHit", [0.3, 0.14, 1200]],
          ["noiseHit", [0.07, 0.07, 900]],
          ["noiseHit", [0.09, 0.05, 3000]],
          ["noiseHit", [0.3, 0.18, 300]],
        ];
        const before = await stalled.evaluate(async (signatures) => {
          const audio = await import(
            new URL("src/core/audio.js", location.href).href
          );
          for (const [fn, sig] of signatures) audio[fn](...sig);
          audio.stepSound(false);
          audio.stepSound(true);
          const debug = audio.audioDebug();
          // Sounds built in the page need no download, so they may be in.
          return {
            loaded: debug.recorded.filter((name) => debug.loaded.includes(name))
              .length,
            ambienceOn: debug.ambienceOn,
          };
        }, SIGNATURES);
        assert.equal(before.loaded, 0, "clips loaded while requests stalled");
        assert.equal(before.ambienceOn, false);
        releaseClips();
        for (let i = 0; ; i++) {
          const debug = await stalled.evaluate(async () => {
            const audio = await import(
              new URL("src/core/audio.js", location.href).href
            );
            const d = audio.audioDebug();
            return {
              missing: d.expected.filter((name) => !d.loaded.includes(name)),
              ambienceOn: d.ambienceOn,
            };
          });
          if (!debug.missing.length && debug.ambienceOn) break;
          assert.ok(i < 120, `clips never loaded: ${JSON.stringify(debug)}`);
          await stalled.waitForTimeout(500);
        }
        const after = await stalled.evaluate(async (signatures) => {
          const audio = await import(
            new URL("src/core/audio.js", location.href).href
          );
          for (const [fn, sig] of signatures) audio[fn](...sig);
          const debug = audio.audioDebug();
          const silent = [];
          for (const name of debug.sounds) {
            // Wait for a free voice, then the recorded buffer must play.
            let played = false;
            for (let i = 0; i < 40 && !played; i++) {
              played = audio.playSound(name);
              if (!played)
                await new Promise((resolve) => setTimeout(resolve, 150));
            }
            if (!played) silent.push(name);
          }
          // Sustained fire: 60 synchronous Sunbeam shots must respect caps.
          for (let i = 0; i < 60; i++) audio.noiseHit(0.035, 0.025, 1500);
          const peak = audio.audioDebug();
          return {
            loaded: peak.loaded.length,
            ambienceOn: peak.ambienceOn,
            silent,
            weld: peak.voices.weld || 0,
            weldCap: peak.caps.weld,
            sizzle: peak.voices.sizzle || 0,
            sizzleCap: peak.caps.sizzle,
            total: peak.totalVoices,
          };
        }, SIGNATURES);
        assert.deepEqual(after.silent, [], "sounds with no playable buffer");
        assert.ok(after.ambienceOn, "ambience did not start");
        assert.ok(
          after.weld <= after.weldCap && after.sizzle <= after.sizzleCap,
          `voice caps exceeded: weld ${after.weld}/${after.weldCap}, sizzle ${after.sizzle}/${after.sizzleCap}`,
        );
        assert.ok(
          after.total <= 24,
          `global voice cap exceeded: ${after.total}`,
        );
        return `${after.loaded} clips, peak weld ${after.weld}/${after.weldCap}, total ${after.total}`;
      } finally {
        await context.close();
      }
    },
  );
};

/* The story */

const plateReady = (page) =>
  page.waitForFunction(
    () => document.getElementById("plate").classList.contains("ready"),
    null,
    { timeout: 60000 },
  );
/** Finish the line that is typing, and return who said what. */
const readLine = async (page, act) => {
  const said = page.locator("#plate:not(.ready):visible");
  await said.waitFor({ timeout: 60000 }).catch(() => {});
  if (await said.count()) await act();
  await plateReady(page);
  return page.locator("#line").textContent();
};
const sceneScreens = (page) =>
  page.evaluate(() =>
    ["story", "plate", "choice", "card", "closing", "credits"].filter(
      (id) => !document.getElementById(id).classList.contains("hidden"),
    ),
  );
const fighting = (page) =>
  page.evaluate(() => {
    const { enemies, waveState } = window.__e2e.core;
    return enemies.length + waveState.pending;
  });
/** Stand next to a lantern of the current arena and wait for its prompt. */
const visitLantern = async (page, index) => {
  await page.evaluate(async (index) => {
    const load = async (path) => import(new URL(path, location.href).href);
    const [{ PLACES }, { groundAt }] = await Promise.all([
      load("src/story/config.js"),
      load("src/story/stage.js"),
    ]);
    const { state, player } = window.__game;
    const [x, z] = PLACES[state.arena].lanterns[index];
    player.pos.set(x - 0.8, groundAt(x, z), z);
    player.vel.set(0, 0, 0);
  }, index);
  // Let the prompt catch up with the move.
  await waitGameTime(page, 0.1);
  await page
    .locator("#interact:visible", { hasText: "the lantern" })
    .waitFor({ timeout: 10000 });
};
/** Free the Hush: a clear of the last wave, from wherever the run is. */
const finishCampaign = (page) =>
  page.evaluate(() => {
    const { core, fixture } = window.__e2e;
    fixture();
    core.state.wave = 5;
    core.waveState.pending = 0;
    core.waveState.clearT = 1.61;
  });
const goHome = async (page) => {
  if (
    ["play", "scene"].includes(
      await page.evaluate(() => window.__game.state.mode),
    )
  )
    await page.keyboard.press("p");
  await page.locator(".home:visible").click();
};
const storyGroup = (browser) =>
  withDesktopPage(browser, async (page) => {
    const group = "story";
    await runCase(
      group,
      "the prologue plays every line and wave 1 waits for it",
      async () => {
        await page.locator("#playBtn").click();
        await page.waitForFunction(() => window.__game.state.mode === "scene");
        const heard = [];
        for (let i = 0; i < BEATS.prologue.lines.length; i++) {
          heard.push(await readLine(page, () => page.keyboard.press("Space")));
          assert.equal(await fighting(page), 0, `enemies during line ${i}`);
          await page.keyboard.press(i % 2 ? "Enter" : "Space");
          await page
            .waitForFunction(
              (line) => document.getElementById("line").textContent !== line,
              heard[i],
              { timeout: i === BEATS.prologue.lines.length - 1 ? 1 : 10000 },
            )
            .catch((error) => {
              if (i < BEATS.prologue.lines.length - 1) throw error;
            });
        }
        assert.deepEqual(
          heard,
          BEATS.prologue.lines.map(([, line]) => line),
        );
        await page.locator("#card:visible").waitFor();
        assert.equal(
          await page.locator("#cardTitle").textContent(),
          CHAPTERS[0].title,
        );
        assert.equal(await fighting(page), 0, "enemies during the card");
        await page.waitForFunction(() => window.__game.state.mode === "play");
        await page.waitForFunction(() => window.__game.enemies.length > 0);
        assert.deepEqual(await sceneScreens(page), []);
        assert.equal(await page.evaluate(() => window.__game.player.jumps), 0);
        return `${heard.length} lines`;
      },
    );
    await runCase(
      group,
      "Skip ends the prologue and a restart mid-scene leaves nothing stuck",
      async () => {
        await goHome(page);
        assert.deepEqual(await sceneScreens(page), []);
        await page.locator("#playBtn").click();
        await readLine(page, () => page.keyboard.press("Space"));
        await page.keyboard.press("Space");
        await readLine(page, () => page.mouse.click(500, 300));
        // A paused scene holds its line.
        await page.keyboard.press("p");
        const held = await page.locator("#line").textContent();
        assert.equal(held, BEATS.prologue.lines[1][1]);
        await page.waitForTimeout(400);
        assert.equal(await page.locator("#line").textContent(), held);
        // Restart plays the scene again from its first line.
        await page.locator("#retry").click();
        await page.waitForFunction(() => window.__game.state.mode === "scene");
        assert.equal(
          await readLine(page, () => page.keyboard.press("Space")),
          BEATS.prologue.lines[0][1],
        );
        // Quit mid-scene, then start over and skip.
        await goHome(page);
        assert.deepEqual(await sceneScreens(page), []);
        assert.equal(await page.locator("#title").isVisible(), true);
        await page.locator("#playBtn").click();
        await page.locator("#skip:visible").click();
        await page.waitForFunction(
          () => window.__game.state.mode === "play",
          null,
          { timeout: 20000 },
        );
        assert.deepEqual(await sceneScreens(page), []);
        assert.equal(await page.locator("#hud").isVisible(), true);
        const { fov, wave } = await page.evaluate(() => ({
          fov: window.__game.camera.fov,
          wave: window.__game.state.wave,
        }));
        assert.equal(wave, 1);
        await waitGameTime(page, 0.5);
        const settled = await page.evaluate(() => window.__game.camera.fov);
        assert.ok(Math.abs(settled - fov) < 3, `the view jumped to ${settled}`);
      },
    );
    await runCase(
      group,
      "the next wave waits for the brazier, or for the calm to run out",
      async () => {
        const clearWave = (wave) =>
          page.evaluate((wave) => {
            const { core, fixture } = window.__e2e;
            fixture();
            core.state.wave = wave;
            core.waveState.pending = 0;
            core.waveState.clearT = 1.61;
          }, wave);
        await clearWave(1);
        await page.waitForFunction(() => window.__game.rest.left > 0);
        await waitGameTime(page, 3);
        assert.equal(await fighting(page), 0);
        assert.equal(await page.evaluate(() => window.__game.state.wave), 1);
        // Sinag has time to talk, and the calm holds while she does.
        await page.evaluate(() => {
          window.__game.player.pos.set(7.4, 0, -0.9);
        });
        await page.locator("#interact:visible").waitFor();
        await page.keyboard.press("t");
        const left = await page.evaluate(() => window.__game.rest.left);
        const talk = TALKS[0].talks[0];
        assert.equal(
          await readLine(page, () => page.keyboard.press("t")),
          talk[0][1],
        );
        await page.locator("#skip").click();
        await page.waitForFunction(() => window.__game.state.mode === "play");
        const after = await page.evaluate(() => window.__game.rest.left);
        assert.ok(left - after < 0.5, `talking cost ${left - after} s`);
        await lightBrazier(page);
        await page.waitForFunction(() => window.__game.state.wave === 2);
        // Nobody lights this one.
        await clearWave(1);
        await page.waitForFunction(() => window.__game.rest.left > 0);
        await page.evaluate(() => (window.__game.rest.left = 0.4));
        await page.waitForFunction(() => window.__game.state.wave === 2);
      },
    );
    await runCase(
      group,
      "a lantern tells its story, refills charge and stays lit after a reload",
      async () => {
        await page.evaluate(() => {
          window.__e2e.fixture();
          window.__game.state.water = 5;
        });
        await visitLantern(page, 0);
        assert.match(
          await page.locator("#interact").textContent(),
          /Light the lantern/,
        );
        await page.keyboard.press("t");
        await page.locator("#lantern:visible").waitFor();
        const told = await page.evaluate(() => [
          document.getElementById("lanternLine").textContent,
          window.__game.state.water,
        ]);
        assert.deepEqual(told, [LANTERNS[0][0], 100]);
        await bootPage(page, false);
        assert.deepEqual(
          await page.evaluate(() => window.__game.progress.lanterns),
          [true, ...Array(8).fill(false)],
        );
        await startRun(page, "#playBtn");
        await visitLantern(page, 0);
        assert.match(
          await page.locator("#interact").textContent(),
          /Read the lantern/,
        );
        // The ninth lantern earns the trophy.
        await page.evaluate(() => {
          window.__e2e.fixture();
          window.__game.progress.lanterns.fill(true, 0, 8);
          window.__game.progress.lanterns[1] = true;
          window.__game.progress.lanterns[8] = true;
          window.__game.progress.lanterns[2] = false;
        });
        await visitLantern(page, 2);
        await page.keyboard.press("t");
        await page.waitForFunction(() =>
          JSON.parse(localStorage.getItem("rene.trophies") || "[]").includes(
            "lanterns",
          ),
        );
      },
    );
    await runCase(
      group,
      "both endings play from the choice, and the choice is kept",
      async () => {
        const kept = () =>
          page.evaluate(() => JSON.parse(localStorage.getItem("rene.story")));
        const endings = {};
        for (const pick of ["share", "release"]) {
          if (pick === "release") await startRun(page, "#againBtn");
          await finishCampaign(page);
          await page.waitForFunction(
            () => window.__game.state.mode === "scene",
          );
          await page.locator("#skip:visible").click();
          await page.locator("#choice:visible").waitFor();
          // Skip never makes the choice.
          assert.equal(await page.locator("#skip").isVisible(), false);
          if (pick === "share") await page.keyboard.press("Enter");
          else {
            await page.keyboard.press("ArrowRight");
            await page.keyboard.press("Enter");
          }
          endings[pick] = await readLine(page, () =>
            page.keyboard.press("Space"),
          );
          assert.equal((await kept()).ending, pick);
          await page.locator("#skip").click();
          await page.waitForFunction(
            (line) => document.getElementById("line").textContent === line,
            BEATS.epilogue.lines[0][1],
            { timeout: 20000 },
          );
          await page.locator("#skip").click();
          await page.locator("#closing:visible").waitFor();
          await page.keyboard.press("Space");
          await page.locator("#credits:visible").waitFor();
          assert.match(
            await page.locator("#credits").textContent(),
            /This story is fiction/,
          );
          await page.locator("#skip").click();
          await page.locator("#end:visible").waitFor();
          assert.equal(await page.locator("#endless").isVisible(), true);
          assert.deepEqual(await sceneScreens(page), []);
        }
        assert.deepEqual(endings, {
          share: BEATS.share.lines[0][1],
          release: BEATS.release.lines[0][1],
        });
        assert.equal((await kept()).finished, true);
      },
    );
    await runCase(
      group,
      "Boss duel and Sky Rush start with no story",
      async () => {
        await goHome(page);
        for (const mode of ["duel", "rush"]) {
          await page.locator(`[data-mode=${mode}]`).click();
          assert.equal(await page.locator("#chapters").isVisible(), false);
          const seen = page.evaluate(async () => {
            const modes = new Set();
            const { state } = window.__game;
            for (let i = 0; i < 90; i++) {
              await new Promise(requestAnimationFrame);
              modes.add(state.mode);
            }
            return [...modes].filter((mode) => mode !== "title");
          });
          await page.locator("#playBtn").click();
          assert.deepEqual(await seen, ["play"]);
          await releasePointerLock(page);
          assert.deepEqual(await sceneScreens(page), []);
          for (const id of ["#radio", "#interact", "#beacon"])
            assert.equal(await page.locator(id).isVisible(), false, id);
          await goHome(page);
        }
        await page.locator("[data-mode=campaign]").click();
      },
    );
    await runCase(
      group,
      "Continue opens the last chapter reached with its upgrade",
      async () => {
        await page.evaluate(() =>
          localStorage.setItem(
            "rene.story",
            JSON.stringify({
              started: true,
              chapter: 1,
              reached: 1,
              checkpoints: [null, { perks: { spring: true }, score: 900 }],
            }),
          ),
        );
        await bootPage(page, false);
        assert.match(await page.locator("#playBtn").textContent(), /Continue/);
        assert.equal(
          await page.locator("#chapterName").textContent(),
          "Chapter Two: Driftwood Docks",
        );
        await page.locator("#playBtn").click();
        assert.equal(
          await readLine(page, () => page.keyboard.press("Space")),
          BEATS.docks.lines[0][1],
        );
        await skipScene(page);
        assert.deepEqual(
          await page.evaluate(() => {
            const { wave, arena, perks, score } = window.__game.state;
            return [wave, arena, perks, score];
          }),
          [3, 1, { spring: true }, 900],
        );
        // Losing gives the chapter back, not the whole story.
        await dieAndRestart(page);
        assert.deepEqual(
          await page.evaluate(() => {
            const { wave, arena, perks, score } = window.__game.state;
            return [wave, arena, perks, score];
          }),
          [3, 1, { spring: true }, 900],
        );
      },
    );
  });

const touchStory = async (page) => {
  await page.locator("#playBtn").tap({ timeout: 30000 });
  await page.waitForFunction(() => window.__game.state.mode === "scene");
  for (const i of [0, 1]) {
    const line = await readLine(page, () => page.touchscreen.tap(420, 120));
    assert.equal(line, BEATS.prologue.lines[i][1]);
    await page.touchscreen.tap(420, 120);
  }
  await page.locator("#skip").tap();
  await page.waitForFunction(() => window.__game.state.mode === "play");
  await page.evaluate(() => window.__e2e.fixture());
  await visitLantern(page, 1);
  await page.locator("#interact").tap();
  await page.locator("#lantern:visible").waitFor();
  assert.equal(
    await page.evaluate(() => window.__e2e.shots.length),
    0,
    "the tap fired",
  );
  await finishCampaign(page);
  await page.waitForFunction(() => window.__game.state.mode === "scene");
  await page.locator("#skip:visible").tap();
  await page.locator("#options [data-next=release]").tap();
  assert.equal(
    await readLine(page, () => page.touchscreen.tap(420, 120)),
    BEATS.release.lines[0][1],
  );
  await skipScene(page, 90000);
  await page.locator("#againBtn").tap();
  await page.waitForFunction(() => window.__game.state.mode === "scene");
  await skipScene(page);
};

const mobileGroup = async (browser) => {
  const group = "mobile";
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    watch(page, group);
    await page.addInitScript(seedScript);
    await bootPage(page, true);
    await runCase(
      group,
      "touch plays a scene, lights a lantern and makes the choice",
      () => touchStory(page),
    );

    // RS-02: tapping a weapon slot selects it, without looking around or firing.
    await runCase(
      group,
      "RS-02 tapping the Sparks slot selects it",
      async () => {
        await page.evaluate(() => window.__e2e.fixture());
        const slot = (index) =>
          page.evaluate((index) => {
            const slots = document.querySelectorAll(".slot");
            const box = slots[index].getBoundingClientRect();
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            const top = document.elementFromPoint(x, y)?.closest(".slot");
            return { x, y, onTop: top === slots[index] };
          }, index);
        const snapshot = () =>
          page.evaluate(() => {
            const { state, look } = window.__e2e.core;
            return {
              weapon: state.weapon,
              yaw: look.yaw,
              pitch: look.pitch,
              shots: window.__e2e.shots.length,
              on: [...document.querySelectorAll(".slot")].map((el) =>
                el.classList.contains("on"),
              ),
              ammo: document.getElementById("ammo").textContent,
            };
          });
        const heat = await slot(0);
        const sponge = await slot(1);
        assert.ok(sponge.onTop, "Sponge slot is covered by another element");
        const before = await snapshot();
        await page.touchscreen.tap(sponge.x, sponge.y);
        await waitGameTime(page, 0.3);
        const afterSponge = await snapshot();
        assert.equal(afterSponge.weapon, 2, "Sponge not selected");
        assert.deepEqual(afterSponge.on, [false, true]);
        assert.match(afterSponge.ammo, /Sparks/);
        await page.touchscreen.tap(heat.x, heat.y);
        await waitGameTime(page, 0.3);
        const afterHeat = await snapshot();
        assert.equal(afterHeat.weapon, 1, "Sunbeam not selected again");
        for (const after of [afterSponge, afterHeat]) {
          assert.equal(after.yaw, before.yaw, "tap moved the camera");
          assert.equal(after.pitch, before.pitch, "tap moved the camera");
          assert.equal(after.shots, before.shots, "tap fired the weapon");
        }
      },
    );

    await runCase(
      group,
      "touch power buttons cast without firing",
      async () => {
        await page.evaluate(() => window.__e2e.fixture());
        await page.locator('[data-power="stasis"]').tap({ timeout: 8000 });
        await page.locator('[data-power="nova"]').tap({ timeout: 8000 });
        assert.ok(
          await page.evaluate(
            () =>
              window.__game.state.stasis > 0 &&
              window.__game.state.powers.nova > 0 &&
              window.__e2e.shots.length === 0,
          ),
        );
      },
    );
    await runCase(
      group,
      "touch Sunfall casts once without firing",
      async () => {
        await page.evaluate(() => {
          window.__e2e.fixture();
          window.__game.state.sun = 100;
          window.__e2e.monsters.addEnemy(0, 0, 2);
        });
        await page.locator("#sunfall").tap({ timeout: 8000 });
        assert.deepEqual(
          await page.evaluate(() => [
            window.__game.state.sun,
            window.__e2e.shots.length,
          ]),
          [0, 0],
        );
      },
    );
    // RS-06: a look finger still down across a restart must not block new gestures.
    await runCase(
      group,
      "RS-06 new look gesture works after a restart",
      async () => {
        await page.evaluate(() => window.__e2e.fixture());
        const cdp = await context.newCDPSession(page);
        const touch = (type, points) =>
          cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: points.map(([id, x, y]) => ({ id, x, y })),
          });
        await touch("touchStart", [[31, 700, 300]]);
        await touch("touchMove", [[31, 740, 310]]);
        await page.evaluate(() => window.__e2e.controller.hurtPlayer(1000));
        await page.waitForFunction(() => window.__game.state.mode === "end");
        // The old finger stays down while the player restarts with a click.
        await page.locator("#againBtn").click();
        await page.waitForFunction(() => window.__game.state.mode === "play");
        const look = () => page.evaluate(() => ({ ...window.__e2e.core.look }));
        const before = await look();
        await touch("touchStart", [
          [31, 740, 310],
          [32, 700, 300],
        ]);
        await touch("touchMove", [
          [31, 740, 310],
          [32, 780, 340],
        ]);
        await waitGameTime(page, 0.3);
        const after = await look();
        await touch("touchEnd", []);
        assert.ok(
          after.yaw !== before.yaw || after.pitch !== before.pitch,
          `camera did not move: ${JSON.stringify({ before, after })}`,
        );
        return JSON.stringify({ before, after });
      },
    );
    await runCase(group, "touch Reversal guards without firing", async () => {
      await page.evaluate(() => window.__e2e.fixture());
      await page
        .locator("#abilities [data-power=reversal]")
        .tap({ timeout: 8000 });
      const result = await page.evaluate(() => {
        const { breaker, state } = window.__game;
        const { controller, shots } = window.__e2e;
        controller.hurtPlayer(15);
        return [state.hp, breaker.perfects + breaker.blocks, shots.length];
      });
      assert.deepEqual(result, [100, 1, 0]);
    });
  } finally {
    await context.close();
  }
};

// Startup asset failures. Each case boots a fresh page and aborts requests for the sand
// diffuse texture. The aborts are deliberate, so these pages report their own errors instead
// of through `watch`, which would count them as suite failures.
const startupGroup = async (browser) => {
  const group = "startup";
  const sand = "/assets/beach/coast_sand_01_diff.webp";
  const bootWithAborts = async (shouldAbort) => {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 700 },
    });
    try {
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      let requests = 0;
      await page.route(`**${sand}`, (route) => {
        requests++;
        return shouldAbort(requests) ? route.abort("failed") : route.continue();
      });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      return { context, page, pageErrors, requests: () => requests };
    } catch (error) {
      await context.close();
      throw error;
    }
  };
  const status = (page) =>
    page.evaluate(() => ({
      disabled: document.getElementById("playBtn").disabled,
      progress: document.getElementById("loadingProgress").textContent,
      err: document.getElementById("err").textContent,
    }));

  await runCase(
    group,
    "RS-11 one failed texture request is retried and Play enables",
    async () => {
      const boot = await bootWithAborts((n) => n === 1);
      try {
        await boot.page.waitForFunction(
          () => {
            const button = document.getElementById("playBtn");
            return button && !button.disabled && window.__game;
          },
          null,
          { timeout: 120000 },
        );
        const after = await status(boot.page);
        assert.equal(after.err, "", "#err shows text");
        assert.ok(!/couldn't load/.test(after.progress), after.progress);
        assert.deepEqual(boot.pageErrors, [], "page errors");
        assert.ok(
          boot.requests() >= 2,
          "the texture was never requested again",
        );
        return `${boot.requests()} requests`;
      } finally {
        await boot.context.close();
      }
    },
  );

  await runCase(
    group,
    "RS-11 a texture that never loads shows the error and keeps Play disabled",
    async () => {
      const boot = await bootWithAborts(() => true);
      try {
        await boot.page.waitForFunction(
          () =>
            /couldn't load/.test(
              document.getElementById("loadingProgress").textContent,
            ),
          null,
          { timeout: 60000 },
        );
        // Let any late load settle; the failure must not clear itself.
        await boot.page.waitForTimeout(2000);
        const after = await status(boot.page);
        assert.ok(after.disabled, "Play is enabled");
        assert.match(
          after.progress,
          /A game file couldn't load\. Reload the page to try again\./,
        );
        assert.equal(boot.requests() >= 3, true, `${boot.requests()} requests`);
        return `${boot.requests()} requests`;
      } finally {
        await boot.context.close();
      }
    },
  );
};

const printTable = () => {
  const width = Math.max(...report.cases.map((c) => c.name.length));
  console.log("\nResult  Case");
  for (const entry of report.cases) {
    console.log(
      `${entry.result.padEnd(6)}  ${entry.group.padEnd(7)} ${entry.name.padEnd(width)}  ${String(entry.ms).padStart(6)} ms  ${entry.detail}`,
    );
  }
};

// A controller and the Settings panel, through a stand-in for navigator.getGamepads.
const desktopControls = (browser) =>
  withDesktopPage(browser, async (page) => {
    const group = "desktop";
    await page.evaluate(() => {
      const pad = {
        connected: true,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({
          pressed: false,
          value: 0,
        })),
      };
      window.__pad = pad;
      navigator.getGamepads = () => [pad];
    });
    const tap = async (n) => {
      for (const down of [true, false]) {
        await page.evaluate(
          ([n, down]) =>
            (window.__pad.buttons[n] = { pressed: down, value: +down }),
          [n, down],
        );
        await page.evaluate(
          () =>
            new Promise((done) =>
              requestAnimationFrame(() => requestAnimationFrame(done)),
            ),
        );
      }
    };
    const axes = (...values) =>
      page.evaluate((values) => (window.__pad.axes = values), values);

    await runCase(group, "settings change play and are kept", async () => {
      await page.locator("#title .settingsBtn").click();
      await page.locator("#set-look").fill("200");
      await page.locator("#set-music").fill("0");
      await page.locator("#set-invert").check();
      await page.locator("#set-calm").check();
      await page.locator("#options-menu .primary").click();
      const result = await page.evaluate(async () => {
        const load = (path) => import(new URL(path, location.href).href);
        const { input, look } = await load("src/core/state.js");
        const { applyLookInput, LOOK_SENSITIVITY } =
          await load("src/core/input.js");
        const { reducedMotion } = await load("src/core/settings.js");
        const before = { ...look };
        input.lookX = input.lookY = 10;
        applyLookInput(0);
        const turned = [
          (before.yaw - look.yaw) / LOOK_SENSITIVITY,
          (look.pitch - before.pitch) / LOOK_SENSITIVITY,
        ].map((n) => Math.round(n * 1000) / 1000);
        Object.assign(look, before);
        return {
          turned,
          calm: reducedMotion.matches,
          saved: JSON.parse(localStorage.getItem("renae.settings")),
        };
      });
      assert.deepEqual(result, {
        turned: [20, 20],
        calm: true,
        saved: { look: 2, sound: 1, music: 0, invert: true, calm: true },
      });
      await page.evaluate(async () => {
        const { changeSettings } = await import(
          new URL("src/core/settings.js", location.href).href
        );
        changeSettings({ look: 1, music: 1, invert: false, calm: false });
      });
    });

    await runCase(group, "a controller starts, plays and pauses", async () => {
      await tap(0); // Lands on Play.
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "playBtn",
      );
      await tap(0);
      await page.waitForFunction(() => window.__game.state.mode === "scene");
      await tap(3); // Skip.
      await page.waitForFunction(
        () => window.__game.state.mode === "play",
        null,
        {
          timeout: 20000,
        },
      );
      await page.evaluate(() => window.__e2e.fixture());
      const read = () =>
        page.evaluate(() => {
          const { player, state } = window.__game;
          const { look } = window.__e2e.core;
          return {
            x: player.pos.x,
            z: player.pos.z,
            yaw: look.yaw,
            jumps: player.jumps,
            weapon: state.weapon,
            water: state.water,
            aiming: player.aiming,
          };
        });
      const start = await read();
      await axes(0, -1, 0, 0);
      await waitGameTime(page, 0.6);
      const walked = await read();
      assert.ok(
        Math.hypot(walked.x - start.x, walked.z - start.z) > 1.5,
        "the left stick did not move Renae",
      );
      await axes(0, 0, 0.1, 0);
      await waitGameTime(page, 0.2);
      assert.equal((await read()).yaw, walked.yaw, "the dead zone turned");
      await axes(0, 0, 1, 0);
      await waitGameTime(page, 0.3);
      assert.ok(
        (await read()).yaw < walked.yaw - 0.3,
        "the right stick did not turn",
      );
      await axes(0, 0, 0, 0);
      await tap(3);
      assert.equal((await read()).weapon, 2, "Y did not switch");
      await tap(3);
      await page.evaluate(() => {
        window.__game.state.water = 100;
        window.__pad.buttons[6] = window.__pad.buttons[7] = {
          pressed: true,
          value: 1,
        };
      });
      await waitGameTime(page, 0.4);
      const firing = await read();
      assert.ok(
        firing.aiming && firing.water < 100,
        "the triggers did nothing",
      );
      await page.evaluate(() => {
        window.__pad.buttons[6] = window.__pad.buttons[7] = {
          pressed: false,
          value: 0,
        };
      });
      await waitGameTime(page, 0.1);
      assert.equal((await read()).aiming, false, "aim stayed on");
      const labels = await page.evaluate(() =>
        [...document.querySelectorAll("#abilities kbd")].map(
          (k) => k.textContent,
        ),
      );
      assert.deepEqual(labels, ["RB", "←", "→", "LB"]);
      await tap(9);
      assert.equal(
        await page.evaluate(() => window.__game.state.mode),
        "pause",
      );
      await tap(1);
      assert.equal(await page.evaluate(() => window.__game.state.mode), "play");
    });
  });

const blocks = [
  { name: "desktop-loading", run: desktopLoading },
  { name: "desktop-effects-creatures-slam", run: desktopEffectsCreaturesSlam },
  { name: "desktop-weapons", run: desktopWeapons },
  { name: "desktop-restarts", run: desktopRestarts },
  { name: "desktop-audio", run: desktopAudio },
  { name: "desktop-controls", run: desktopControls },
  { name: "story", run: storyGroup },
  { name: "mobile", run: mobileGroup },
  { name: "startup", run: startupGroup },
];
const weights = JSON.parse(
  await readFile(new URL("./e2e-timings.json", import.meta.url), "utf8"),
);
const known = Object.values(weights)
  .filter((ms) => Number.isFinite(ms) && ms > 0)
  .sort((a, b) => a - b);
const middle = Math.floor(known.length / 2);
const median = known.length
  ? known.length % 2
    ? known[middle]
    : (known[middle - 1] + known[middle]) / 2
  : 18000;
const weight = (block) =>
  Number.isFinite(weights[block.name]) && weights[block.name] > 0
    ? weights[block.name]
    : median;
const shard = process.env.E2E_SHARD;
assert.ok(
  !shard || /^[1-9]\d*\/[1-9]\d*$/.test(shard),
  "E2E_SHARD must be i/n (1 <= i <= n)",
);
const [shardIndex, shardCount] = shard ? shard.split("/").map(Number) : [1, 1];
assert.ok(
  Number.isSafeInteger(shardIndex) &&
    Number.isSafeInteger(shardCount) &&
    shardIndex <= shardCount,
  "E2E_SHARD must be i/n (1 <= i <= n)",
);
const shards = Array.from({ length: shardCount }, () => ({
  blocks: [],
  ms: 0,
}));
// Stable sort preserves block order for equal weights; indexOf breaks shard ties.
for (const block of [...blocks].sort((a, b) => weight(b) - weight(a))) {
  const lightest = shards.reduce((a, b) => (b.ms < a.ms ? b : a));
  lightest.blocks.push(block);
  lightest.ms += weight(block);
}
for (const assigned of shards)
  assigned.blocks.sort((a, b) => blocks.indexOf(a) - blocks.indexOf(b));
if (process.argv.includes("--list")) {
  for (const [index, assigned] of shards.entries()) {
    console.log(`${index + 1}/${shardCount}: ${assigned.ms} ms`);
    for (const block of assigned.blocks)
      console.log(`  ${block.name}: ${weight(block)} ms`);
  }
} else {
  const selected = shard ? shards[shardIndex - 1].blocks : blocks;
  report.shard = shard || null;
  server = process.env.E2E_URL ? null : await startServer({ port: 0 });
  const baseUrl = process.env.E2E_URL || `${server.url}/index.html`;
  url = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}q=${quality}`;
  report.url = url;
  let browser;
  let deadline;
  await mkdir("test-results", { recursive: true });
  try {
    browser = await chromium.launch({
      channel: "chromium",
      headless: true,
      args: [...args, "--autoplay-policy=no-user-gesture-required"],
    });
    // Hard stop includes slow GPU startup; finally still closes the sole browser.
    await Promise.race([
      (async () => {
        for (const block of selected) {
          currentBlock = block.name;
          const blockStarted = performance.now();
          try {
            await block.run(browser);
          } finally {
            report.blocks.push({
              name: block.name,
              ms: Math.round(performance.now() - blockStarted),
            });
          }
        }
      })(),
      new Promise((_, reject) => {
        deadline = setTimeout(
          () => reject(new Error("E2E exceeded 600 seconds")),
          600000,
        );
      }),
    ]);
  } catch (error) {
    report.error = error.stack;
    process.exitCode = 1;
  } finally {
    clearTimeout(deadline);
    if (browser) await browser.close();
    await server?.close();
    const clean =
      report.pageErrors.length +
        report.consoleErrors.length +
        report.failedResponses.length +
        report.failedRequests.length ===
      0;
    const failed = report.cases.filter((entry) => entry.result === "fail");
    report.result =
      !report.error && clean && failed.length === 0 ? "pass" : "fail";
    if (report.result === "fail") process.exitCode = 1;
    report.totalMs = Math.round(performance.now() - started);
    printTable();
    if (!clean) {
      console.log(
        `\nPage errors: ${JSON.stringify(report.pageErrors)}\nConsole errors: ${JSON.stringify(report.consoleErrors)}\nFailed responses: ${JSON.stringify(report.failedResponses)}\nFailed requests: ${JSON.stringify(report.failedRequests)}`,
      );
    }
    if (report.error) console.log(`\n${report.error}`);
    console.log(
      `\n${report.result.toUpperCase()}: ${report.cases.length - failed.length}/${report.cases.length} cases in ${report.totalMs} ms (${backend}, q=${quality})`,
    );
    await writeFile(
      shard
        ? `test-results/e2e-shard-${shardIndex}.json`
        : "test-results/e2e.json",
      JSON.stringify(report, null, 2) + "\n",
    );
  }
}
