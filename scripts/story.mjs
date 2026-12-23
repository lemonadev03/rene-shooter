// Moves a Playwright page through the campaign's story, the way a player would.

const mode = (page) => page.evaluate(() => window.__game.state.mode);

/** Skip whatever scene is on. Returns once the game is playing or has ended. */
export const skipScene = async (page, timeout = 60000) => {
  const deadline = Date.now() + timeout;
  while ((await mode(page)) === "scene") {
    if (Date.now() > deadline) throw new Error("The scene never ended");
    // The button goes away with the scene, so a missed press is not an error.
    await page
      .locator("#skip:visible")
      .click({ timeout: 1000 })
      .catch(() => {});
    await page
      .waitForFunction(() => window.__game.state.mode !== "scene", null, {
        timeout: 700,
      })
      .catch(() => {});
  }
};

/** Walk up to the brazier in the calm after a wave, and light it. */
export const lightBrazier = async (page) => {
  await page.waitForFunction(() => window.__game.rest.left > 0, null, {
    timeout: 30000,
  });
  await page.evaluate(() => window.__game.player.pos.set(0, 0, 1.2));
  await page
    .locator("#interact:visible", { hasText: "Light the brazier" })
    .waitFor({ timeout: 10000 });
  await page.keyboard.press("t");
  await page.waitForFunction(() => window.__game.rest.lit);
};

/** From the last wave to the results, making a choice on the way. */
export const seeEnding = async (page, pick) => {
  await page.waitForFunction(() => window.__game.state.mode === "scene", null, {
    timeout: 30000,
  });
  const option = page.locator(`#options [data-next=${pick}]`);
  while (!(await option.isVisible())) {
    await page
      .locator("#skip:visible")
      .click({ timeout: 1000 })
      .catch(() => {});
    await page.waitForTimeout(150);
  }
  await option.click();
  await skipScene(page, 90000);
};
