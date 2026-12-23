import { $ } from "../core/utils.js";
import { state } from "../core/state.js";
import { quality } from "../core/quality.js";
import { setMood } from "../core/audio.js";
import { setArena } from "../world/beach.js";
import { CHAPTERS } from "./script.js";
import { DAWN_TITLE, TITLE_FPS, TITLE_IDLE } from "./config.js";
import { progress } from "./progress.js";
import { moveTitle, openTitle, reduced } from "./stage.js";

// The title is the live world, held to a low frame rate. It settles and stops
// drawing when nobody is there, so an open tab costs almost nothing.

let chapter = 0;
let playFrameMs = 0;
let owed = 0;
let idle = 0;

/** The chapter Play opens. Only Campaign has chapters. */
export const chosenChapter = () => (state.game === "campaign" ? chapter : 0);

export function refreshTitle() {
  const campaign = state.game === "campaign";
  $("chapters").classList.toggle("hidden", !campaign || progress.reached === 0);
  $("chapterName").textContent =
    "Chapter " + CHAPTERS[chapter].number + ": " + CHAPTERS[chapter].title;
  $("chapterBack").disabled = chapter === 0;
  $("chapterNext").disabled = chapter >= progress.reached;
  const resume = campaign && chapter > 0 && chapter === progress.chapter;
  const label = resume ? "Continue" : "Play";
  const button = $("playBtn");
  button.dataset.readyLabel = label;
  const text = button.querySelector("span");
  if (text) text.textContent = label;
}
export function initTitle() {
  chapter = progress.chapter;
  const turn = (direction) => {
    chapter = Math.min(progress.reached, Math.max(0, chapter + direction));
    refreshTitle();
  };
  $("chapterBack").onclick = () => turn(-1);
  $("chapterNext").onclick = () => turn(1);
  const wake = () => (idle = 0);
  for (const type of ["pointermove", "pointerdown", "keydown", "focus"])
    addEventListener(type, wake, { passive: true });
  addEventListener("resize", () => {
    idle = 0;
    owed = 1;
  });
}
/** Put Renae above the clouds. */
export function showTitle() {
  chapter = progress.chapter;
  state.arena = 0;
  setArena(0);
  openTitle(DAWN_TITLE[progress.finished ? 1 : 0], progress.finished);
  moveTitle(0);
  setMood("title", 0.4);
  refreshTitle();
  if (!playFrameMs) playFrameMs = quality.targetFrameMs;
  // Judge the picture against its own pace, or it would lose resolution.
  quality.targetFrameMs = 1000 / TITLE_FPS;
  idle = 0;
  owed = 1;
}
export function leaveTitle() {
  if (playFrameMs) quality.targetFrameMs = playFrameMs;
  playFrameMs = 0;
}
/**
 * Decide whether the title draws this frame. Returns the time to advance by,
 * or zero to leave the last picture up.
 */
export function titleStep(dt) {
  idle += dt;
  owed += dt;
  const still = reduced.matches && idle > 1;
  if (still || idle > TITLE_IDLE + 4 || owed < 1 / TITLE_FPS - 0.004) return 0;
  const step = Math.min(owed, 0.05);
  owed = 0;
  // Ease to a stop instead of freezing mid-sway.
  const pace = Math.max(0, Math.min(1, (TITLE_IDLE + 4 - idle) / 4));
  moveTitle(step * pace);
  return step * Math.max(0.02, pace);
}
