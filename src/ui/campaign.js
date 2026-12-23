import { $ } from "../core/utils.js";
import { state } from "../core/state.js";
import { DIFFICULTIES } from "../config/waves.js";
import { CHAPTERS } from "../story/script.js";
import { setMuted, setMusicEnabled } from "../core/audio.js";
import { initArcade, refreshSelection, selectCourse } from "./arcade.js";
import { iconEl } from "./icons.js";

const upgrades = [
  [
    ["spring", "Cloud step", "Jump a third time in midair", "sneaker-move"],
    ["turbine", "Slipstream", "Dash twice as often", "lightning"],
    ["solar", "Daybreak", "Double passive charge on land", "sun"],
  ],
  [
    ["flare", "Solar flare", "Deal 35% more damage", "fire"],
    ["vamp", "Lifeline", "Recover 8 HP per creature freed", "heart"],
    ["reserve", "Deep cell", "Spend half the charge per shot", "circles-three"],
  ],
];

function toggleAudio(type, label, icon, apply) {
  const buttons = document.querySelectorAll("." + type + "Btn");
  const key = "rene." + type;
  let enabled = true;
  try {
    enabled = localStorage.getItem(key) !== "off";
  } catch {
    /* Private browsing. */
  }
  function render() {
    apply(enabled);
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(enabled));
      button.title = label + (enabled ? " on" : " off");
      if (button.closest("#pause")) button.textContent = button.title;
    }
  }
  for (const button of buttons) {
    if (button.closest("#title")) button.append(iconEl(icon, "white"));
    button.onclick = () => {
      enabled = !enabled;
      render();
      try {
        localStorage.setItem(key, enabled ? "on" : "off");
      } catch {
        /* Session only. */
      }
    };
  }
  render();
}
let level = 1;
const records = new Map();
function recordKey() {
  return "rene.best." + state.difficulty.name;
}
function best() {
  const key = recordKey();
  if (!records.has(key)) {
    let previous = 0;
    try {
      previous = Number(localStorage.getItem(key)) || 0;
    } catch {
      /* Storage is optional in embedded browsers. */
    }
    records.set(key, previous);
  }
  return records.get(key);
}
function showLevel() {
  state.difficulty = DIFFICULTIES[level];
  $("level").textContent = state.difficulty.name;
  $("best").textContent = "Best " + best().toLocaleString();
  refreshSelection();
}
export function updateRecord() {
  if (state.game !== "campaign") return;
  if (state.score > best()) {
    records.set(recordKey(), state.score);
    try {
      localStorage.setItem(recordKey(), String(state.score));
    } catch {
      /* Keep the in-memory record. */
    }
  }
  showLevel();
  $("endBest").textContent =
    $("best").textContent + " on " + state.difficulty.name;
}
/** The first upgrade row a chapter needs that has no pick yet, or -1. */
export const missingUpgrade = (chapter) =>
  upgrades
    .slice(0, chapter)
    .findIndex((row) => !row.some(([key]) => state.perks[key]));
export function showUpgrades(row, onChoose) {
  $("arrival").textContent = CHAPTERS[state.arena].title;
  const choices = $("choices");
  choices.replaceChildren();
  for (const [key, name, effect, icon] of upgrades[row]) {
    const btn = document.createElement("button");
    const effectText = document.createElement("span");
    effectText.textContent = effect;
    btn.dataset.perk = key;
    btn.append(iconEl(icon, "#ffd23a", 42), name, effectText);
    btn.addEventListener("click", () => {
      if (state.mode !== "upgrade") return;
      state.perks[key] = true;
      onChoose();
    });
    choices.append(btn);
  }
  $("upgrade").classList.remove("hidden");
}
export function showLoadout() {
  const active = upgrades.flat().filter(([key]) => state.perks[key]);
  $("loadout").textContent = [
    CHAPTERS[state.arena].title,
    state.game === "rush" ? "Sky Rush" : state.difficulty.name,
    ...active.map(([, name]) => name),
  ].join(", ");
}
export function initCampaign({ pause, resume, home, onSelect }) {
  initArcade(() => {
    showLevel();
    onSelect();
  });
  showLevel();
  const changeLevel = (direction) => {
    if (state.game === "rush") return selectCourse(direction);
    level = (level + direction + DIFFICULTIES.length) % DIFFICULTIES.length;
    showLevel();
  };
  $("easier").onclick = () => changeLevel(-1);
  $("harder").onclick = () => changeLevel(1);
  toggleAudio("sound", "Sound", "speaker-high", (enabled) =>
    setMuted(!enabled),
  );
  toggleAudio("music", "Music", "music-notes", setMusicEnabled);
  $("cabinet").prepend(iconEl("trophy", "#ffdd48"));
  document.querySelector("#title .helpBtn").append(iconEl("question", "white"));
  const modes = [...document.querySelectorAll("[data-mode]")];
  addEventListener("keydown", (e) => {
    if (
      state.mode !== "title" ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      document.querySelector("dialog[open]")
    )
      return;
    if (
      e.code === "Enter" &&
      (!e.target.closest?.("button") || e.target.dataset?.mode === state.game)
    ) {
      e.preventDefault();
      $("playBtn").click();
    } else if (["ArrowLeft", "ArrowRight"].includes(e.code)) {
      const index = modes.findIndex((b) => b.dataset.mode === state.game);
      const next =
        modes[
          (index + (e.code === "ArrowRight" ? 1 : -1) + modes.length) %
            modes.length
        ];
      next.click();
      next.focus();
    }
  });
  for (const button of document.querySelectorAll(".helpBtn"))
    button.onclick = () => $("guide").showModal();
  for (const button of document.querySelectorAll(".home"))
    button.onclick = home;
  $("pauseBtn").onclick = pause;
  $("resume").onclick = resume;
  addEventListener("keydown", (event) => {
    if (event.repeat || $("guide").open) return;
    if (event.code === "KeyP" || event.code === "Escape") {
      if (state.mode === "play" || state.mode === "scene") pause();
      else if (state.mode === "pause") resume();
    }
  });
}
