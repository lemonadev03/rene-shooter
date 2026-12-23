// Capture the share image from the title itself, so it always matches what
// players see. Writes assets/og-renae.jpg. Needs a Mac GPU.
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

const server = await startServer();
const browser = await chromium.launch({
  channel: "chromium",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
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
    content:
      ".deck,.utility,#tip,#loadingProgress{visibility:hidden!important}#title h1{top:50%!important}",
  });
  await page.screenshot({
    path: "assets/og-renae.jpg",
    type: "jpeg",
    quality: 88,
  });
  if (errors.length) throw new Error(errors.join("\n"));
  console.log("Wrote assets/og-renae.jpg");
} finally {
  await browser.close();
  await server.close();
}
