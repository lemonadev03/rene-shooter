import { MAX_HP } from "../config/session.js";
import { state } from "../core/state.js";
import { on } from "../core/events.js";
import { $ } from "../core/utils.js";
import { playCue } from "../core/audio.js";
import { courses } from "../config/skyRush.js";
import {
  DRIVE_INTERVAL,
  DRIVE_SECONDS,
  DUEL_TARGET,
  ENDLESS_TARGET,
} from "../config/arcade.js";
import { rush } from "../world/skyRush.js";
import { iconEl } from "./icons.js";

const badges = [
  ["air", "shooting-star", "Air show", "Free a creature in midair"],
  [
    "combo",
    "fire",
    "Overdrive",
    "Reach a " + DRIVE_INTERVAL + "× combo in Campaign",
  ],
  ["perfect", "shield-star", "Return to sender", "Land a perfect Reversal"],
  ["clear", "waves", "Sunrise", "Finish Campaign"],
  ["lanterns", "lighthouse", "Lamplighter", "Light all nine lanterns"],
  [
    "endless",
    "sun",
    "High tide",
    "Reach wave " + ENDLESS_TARGET + " in Endless",
  ],
  ["race", "flag-checkered", "First lap", "Finish a Sky Rush course"],
  ...courses.map((course, i) => [
    "gold" + i,
    "medal",
    course.name,
    "Win gold in " + course.gold + "s or less",
  ]),
  ["duel", "crown", "Dethroned", "Win a Boss duel"],
  [
    "speed",
    "timer",
    "Speed demon",
    "Win a duel in " + DUEL_TARGET + "s or less",
  ],
  ["flawless", "heart", "Untouchable", "Win a duel without taking damage"],
];
const key = "rene.trophies";
const unlocked = new Set();
const run = [];
let hit = false,
  toast = 0,
  shown = 0,
  wave = -1;

function refresh() {
  $("cabinet").lastElementChild.textContent =
    unlocked.size + " / " + badges.length;
  for (const [id] of badges)
    $("badge-" + id).classList.toggle("earned", unlocked.has(id));
}
export function award(id) {
  if (unlocked.has(id)) return;
  unlocked.add(id);
  run.push(badges.find((b) => b[0] === id));
  try {
    localStorage.setItem(key, JSON.stringify([...unlocked]));
  } catch {
    /* Embedded games keep a session record. */
  }
  refresh();
}
export function initTrophies() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {
    /* Ignore missing or corrupt records. */
  }
  for (const [id, icon, name, goal] of badges) {
    if (Array.isArray(saved) && saved.includes(id)) unlocked.add(id);
    const item = document.createElement("li"),
      title = document.createElement("b"),
      text = document.createElement("span");
    item.id = "badge-" + id;
    title.textContent = name;
    text.textContent = goal;
    item.append(iconEl(icon, "currentColor", 30), title, text);
    $("collection").append(item);
  }
  refresh();
  $("cabinet").onclick = () => {
    $("trophies").showModal();
    playCue("menu");
  };
  on("hurt", () => {
    hit = true;
  });
  on("kill", () => {
    if (state.mode !== "play" || state.game === "rush") return;
    if (state.aerial > 0) award("air");
    if (
      state.game === "campaign" &&
      state.combo > 0 &&
      state.combo % DRIVE_INTERVAL === 0
    ) {
      state.overdrive = DRIVE_SECONDS;
      $("overdrive").classList.remove("hidden");
      $("hud").classList.add("driving");
      playCue("overdrive");
      award("combo");
    }
  });
}
let counter = 0;
export function breakerCue(name) {
  playCue(name);
  if (name === "perfect" || name === "block") {
    if (name === "perfect") award("perfect");
    $("counter").textContent =
      name === "perfect" ? "Perfect Reversal" : "Blocked";
    $("counter").classList.remove("hidden");
    counter = 0.8;
  }
}
export function resetBonuses(newRun = false) {
  if (newRun) {
    hit = false;
    run.length = shown = 0;
  }
  wave = -1;
  state.overdrive = counter = toast = 0;
  $("hud").classList.remove("driving");
  for (const id of ["overdrive", "trophyToast", "counter"])
    $(id).classList.add("hidden");
}
export function updateBonuses(dt) {
  if (state.game === "duel" && state.hp < MAX_HP) hit = true;
  if (wave !== state.wave) {
    wave = state.wave;
    const route = $("route");
    route.classList.toggle(
      "hidden",
      state.game !== "campaign" || wave > route.children.length,
    );
    for (let i = 0; i < route.children.length; i++)
      route.children[i].className =
        i + 1 < wave ? "passed" : i + 1 === wave ? "current" : "";
    if (state.game === "campaign" && wave >= ENDLESS_TARGET) award("endless");
  }
  if (state.overdrive > 0) {
    state.overdrive = Math.max(0, state.overdrive - dt);
    $("overdrive").lastElementChild.style.transform =
      "scaleX(" + state.overdrive / DRIVE_SECONDS + ")";
    if (!state.overdrive) {
      $("overdrive").classList.add("hidden");
      $("hud").classList.remove("driving");
    }
  }
  if (counter > 0 && (counter -= dt) <= 0) $("counter").classList.add("hidden");
  if (toast > 0 && (toast -= dt) <= 0) $("trophyToast").classList.add("hidden");
  if (toast <= 0 && shown < run.length) {
    const name = run[shown++][2];
    $("trophyToast").replaceChildren(iconEl("trophy", "#ffdf36", 22), name);
    $("trophyToast").classList.remove("hidden");
    playCue("trophy");
    toast = 2.25;
  }
}
export function finishTrophies(won) {
  if (won) {
    if (state.game === "rush") {
      award("race");
      if (rush.elapsed <= courses[state.arena].gold)
        award("gold" + state.arena);
    } else if (state.game === "duel") {
      award("duel");
      if (state.runTime <= DUEL_TARGET) award("speed");
      if (!hit) award("flawless");
    } else award("clear");
  }
  const results = $("earned");
  results.replaceChildren();
  if (run.length) {
    results.append(
      iconEl("trophy", "#ffda42", 21),
      run.map((b) => b[2]).join(", "),
    );
    if (shown < run.length) playCue("trophy");
  }
  run.length = shown = 0;
}
