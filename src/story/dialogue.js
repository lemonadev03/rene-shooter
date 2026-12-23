import { $ } from "../core/utils.js";
import { speak, playCue } from "../core/audio.js";
import { emberPulse } from "../weapons/lantern.js";
import { CAST, CHAPTERS, CLOSING } from "./script.js";
import {
  CARD_TIMES,
  CLOSING_TIMES,
  CREDITS_SECONDS,
  FADE,
  LANTERN_HOLD,
  LANTERN_HOLD_PER_CHAR,
  RADIO_HOLD,
  RADIO_HOLD_PER_CHAR,
  SYLLABLE,
  TYPE_PAUSE,
  TYPE_RATE,
} from "./config.js";
import { reducedMotion as reduced } from "../core/settings.js";

// Everything the story writes on screen. Each performance is a generator that
// yields once per frame, so pausing, hiding the tab or restarting needs no
// timers: the director simply stops stepping it.

/** Frame time of the current step (s). */
export const beat = { dt: 0 };
let tapped = false;
/** The player pressed on: finish the line, or go to the next one. */
export const press = () => (tapped = true);
function takeTap() {
  const was = tapped;
  tapped = false;
  return was;
}

const show = (id, on) => $(id).classList.toggle("hidden", !on);
export function* wait(seconds) {
  for (let t = 0; t < seconds; t += beat.dt) yield;
}
const smooth = (t) => t * t * (3 - 2 * t);

// The curtain is the one overlay shared by scenes and play.
const curtain = { value: 0, goal: 0 };
export function setCurtain(goal, snap = false) {
  curtain.goal = goal;
  if (snap) {
    curtain.value = goal;
    drawCurtain();
  }
}
function drawCurtain() {
  const el = $("curtain");
  el.style.opacity = String(smooth(curtain.value));
  el.style.visibility = curtain.value > 0 ? "visible" : "hidden";
}
export function updateCurtain(dt) {
  if (curtain.value === curtain.goal) return;
  const step = dt / FADE;
  curtain.value =
    curtain.goal > curtain.value
      ? Math.min(curtain.goal, curtain.value + step)
      : Math.max(curtain.goal, curtain.value - step);
  drawCurtain();
}
export function* fadeOut() {
  setCurtain(1);
  while (curtain.value < 1) yield;
}

/**
 * Type a line into an element. The rest of the line is there but unseen, so
 * words never jump to the next row as they appear.
 */
// Ember flickers in the lantern as she talks.
function voice(who) {
  speak(who);
  if (who === "ember") emberPulse(0.32);
}
function typewriter(el) {
  const typed = el.firstElementChild;
  const rest = el.lastElementChild;
  let text = "";
  let speaker;
  let budget = 0;
  let count = 0;
  let letters = 0;
  function draw() {
    typed.textContent = text.slice(0, count);
    rest.textContent = text.slice(count);
  }
  return {
    start(who, line) {
      text = line;
      speaker = who;
      budget = count = letters = 0;
      if (reduced.matches) {
        count = line.length;
        if (who) voice(who);
      }
      draw();
    },
    get done() {
      return count >= text.length;
    },
    finish() {
      count = text.length;
      draw();
    },
    step(dt) {
      if (count >= text.length) return;
      budget += dt * TYPE_RATE;
      const from = count;
      while (budget >= 1 && count < text.length) {
        budget--;
        const char = text[count++];
        if (/[\p{L}\p{N}]/u.test(char) && speaker && letters++ % SYLLABLE === 0)
          voice(speaker);
        const next = text[count];
        if (TYPE_PAUSE[char] && (next === " " || next === undefined))
          budget -= TYPE_PAUSE[char] * TYPE_RATE;
      }
      if (count !== from) draw();
    },
  };
}
const lineType = typewriter($("line"));
const radioType = typewriter($("radioLine"));
const lanternType = typewriter($("lanternLine"));
function name(el, who) {
  el.textContent = CAST[who].name;
  el.style.color = CAST[who].color;
}

/** One line of a scene. Waits for the player. */
export function* say([who, line], speaking) {
  name($("speaker"), who);
  $("said").textContent = CAST[who].name + ": " + line;
  show("plate", true);
  $("plate").classList.remove("ready");
  takeTap();
  lineType.start(who, line);
  speaking(who, true);
  yield;
  while (!lineType.done) {
    if (takeTap()) lineType.finish();
    else lineType.step(beat.dt);
    if (!lineType.done) yield;
  }
  speaking(who, false);
  $("plate").classList.add("ready");
  do yield;
  while (!takeTap());
}
export const hidePlate = () => show("plate", false);

/** A decision. Resolves with the beat to play next. */
export function* choose({ prompt, options }, onShow) {
  let picked = null;
  $("choicePrompt").textContent = prompt;
  const buttons = $("options");
  buttons.replaceChildren(
    ...options.map((option) => {
      const button = document.createElement("button");
      button.textContent = option.label;
      button.dataset.next = option.next;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        picked ??= option.next;
      });
      return button;
    }),
  );
  hidePlate();
  show("choice", true);
  onShow?.();
  buttons.firstElementChild.focus({ preventScroll: true });
  playCue("choice");
  while (!picked) yield;
  show("choice", false);
  return picked;
}
/** Move between the options with the arrow keys. */
export function stepChoice(direction) {
  if ($("choice").classList.contains("hidden")) return false;
  const buttons = [...$("options").children];
  const from = buttons.indexOf(document.activeElement);
  buttons[(from + direction + buttons.length) % buttons.length].focus();
  return true;
}

function* reveal(el, [fadeIn, hold, fadeAway]) {
  let t = 0;
  const total = fadeIn + hold + fadeAway;
  takeTap();
  while (t < total) {
    t += beat.dt;
    // A press during the hold goes straight to the fade.
    if (takeTap() && t < fadeIn + hold) t = Math.max(t, fadeIn + hold);
    const opacity =
      t < fadeIn
        ? t / fadeIn
        : t < fadeIn + hold
          ? 1
          : Math.max(0, 1 - (t - fadeIn - hold) / fadeAway);
    el.style.opacity = String(smooth(Math.max(0, Math.min(1, opacity))));
    if (!reduced.matches)
      el.style.letterSpacing = 0.02 + 0.02 * (t / total) + "em";
    yield;
  }
}
/** The chapter's name, over the opening or closing shot. */
export function* chapterCard(index) {
  hidePlate();
  const { number, title } = CHAPTERS[index];
  $("cardNumber").textContent = "Chapter " + number;
  $("cardTitle").textContent = title;
  $("said").textContent = "Chapter " + number + ": " + title;
  $("card").style.opacity = "0";
  show("card", true);
  playCue("chapter");
  yield* reveal($("card"), CARD_TIMES);
  show("card", false);
}
export function* closingCard() {
  hidePlate();
  $("closing").textContent = $("said").textContent = CLOSING;
  $("closing").style.opacity = "0";
  show("closing", true);
  playCue("dawn");
  yield* reveal($("closing"), CLOSING_TIMES);
  show("closing", false);
}
export function* credits() {
  hidePlate();
  const roll = $("roll");
  show("credits", true);
  const travel = innerHeight + roll.offsetHeight;
  if (reduced.matches) {
    // No scrolling: a page the reader can move through themselves.
    $("credits").classList.add("still");
    roll.style.transform = "none";
    takeTap();
    do yield;
    while (!takeTap());
  } else
    for (let t = 0; t < CREDITS_SECONDS; t += beat.dt) {
      const y = innerHeight - (travel * t) / CREDITS_SECONDS;
      roll.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      yield;
    }
  show("credits", false);
}

/** A few lines over the radio, while the player gets on with it. */
export function* radio(lines, delay) {
  yield* wait(delay);
  show("radio", true);
  for (const [who, line] of lines) {
    name($("radioName"), who);
    $("said").textContent = CAST[who].name + ": " + line;
    radioType.start(who, line);
    while (!radioType.done) {
      radioType.step(beat.dt);
      yield;
    }
    yield* wait(RADIO_HOLD + line.length * RADIO_HOLD_PER_CHAR);
  }
  show("radio", false);
}
/** The story behind a lantern. */
export function* lanternStory(text) {
  show("radio", false);
  $("said").textContent = text;
  lanternType.start(null, text);
  show("lantern", true);
  while (!lanternType.done) {
    lanternType.step(beat.dt * 1.3);
    yield;
  }
  yield* wait(LANTERN_HOLD + text.length * LANTERN_HOLD_PER_CHAR);
  show("lantern", false);
}
export const showRadio = (on) => show("radio", on);

/** Put the letterbox and the Skip button up, or take everything down. */
export function openStoryScreen({ skip = true } = {}) {
  tapped = false;
  show("story", true);
  show("skip", skip);
  $("hud").classList.add("hidden");
}
export const showSkip = (on) => show("skip", on);
export function closeStoryScreen() {
  for (const id of ["story", "plate", "choice", "card", "closing", "credits"])
    show(id, false);
  $("credits").classList.remove("still");
  $("said").textContent = "";
}
export function closeHudStory() {
  show("radio", false);
  show("lantern", false);
}
