import { $ } from "../core/utils.js";
import { state } from "../core/state.js";
import { playCue } from "../core/audio.js";
import { COOLDOWNS, STASIS_DURATION } from "../config/powers.js";
import { usePower } from "../player/powers.js";
import { screenFX } from "../vfx/screen.js";
import { iconEl } from "./icons.js";
import { breaker, tryBreaker } from "../player/breaker.js";

const slots = [
  {
    key: "nova",
    code: "KeyQ",
    icon: "sun",
    color: "#ffce38",
    label: "Nova",
    effect: "Blast nearby enemies",
  },
  {
    key: "stasis",
    code: "KeyF",
    icon: "snowflake",
    color: "#58edff",
    label: "Stasis",
    effect: "Freeze enemies and jets",
  },
  {
    key: "surge",
    code: "KeyX",
    icon: "lightning",
    color: "#d7a2ff",
    label: "Surge",
    effect: "Chain lightning between targets",
  },
  {
    key: "reversal",
    code: "KeyG",
    icon: "shield-star",
    color: "#47ffbd",
    label: "Reversal",
    effect: "Block just before impact to counter",
  },
];
let hintTime = 0;
function activate(slot) {
  const { key } = slot;
  if (state.game === "rush" || state.mode !== "play" || state.powers[key] > 0)
    return;
  if (key === "reversal") {
    if (!tryBreaker()) return;
    hintTime = 0;
  } else if (usePower(key)) {
    playCue(key);
    screenFX(key);
    slot.button.animate(
      [{ filter: "brightness(2)" }, { filter: "brightness(1)" }],
      { duration: 280 },
    );
    hintTime = 0;
  } else if (key === "surge") {
    hintTime = 1;
    $("powerHint").textContent = "Face an enemy to chain lightning";
  }
  updateAbilities(0);
}
export function initAbilities() {
  for (const slot of slots) {
    const button = document.createElement("button");
    button.style.setProperty("--power", slot.color);
    button.dataset.power = slot.key;
    button.title = slot.effect;
    const name = document.createElement("strong");
    name.textContent = slot.label;
    const hotkey = document.createElement("kbd");
    hotkey.textContent = slot.code.at(-1);
    const timer = document.createElement("b");
    const fill = document.createElement("i");
    button.append(fill, iconEl(slot.icon, slot.color, 25), hotkey, name, timer);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      activate(slot);
    });
    button.addEventListener("click", (event) => {
      if (event.detail === 0) activate(slot);
    });
    $("abilities").append(button);
    if (slot.key !== "reversal") {
      const item = document.createElement("div");
      item.append(
        iconEl(slot.icon, slot.color, 20),
        hotkey.cloneNode(true),
        slot.label + " · " + slot.effect,
      );
      $("powerGuide").append(item);
    }
    Object.assign(slot, { button, timer, fill });
  }
  addEventListener("keydown", (event) => {
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      state.mode !== "play"
    )
      return;
    const slot = slots.find((s) => s.code === event.code);
    if (slot) activate(slot);
  });
}
export function updateAbilities(dt, reset = false) {
  hintTime = reset ? 0 : Math.max(0, hintTime - dt);
  const hint = $("powerHint");
  if (!hintTime && hint.textContent) hint.textContent = "";
  for (const slot of slots) {
    const { key, button, fill, timer } = slot;
    const guard = key === "reversal";
    const left = guard ? breaker.cooldown : state.powers[key];
    const frozen = key === "stasis" && state.stasis > 0;
    const number = Math.ceil(frozen ? state.stasis : left);
    if (slot.number !== number || slot.frozen !== frozen) {
      if (!guard && slot.number > 0 && !number && dt > 0) playCue("ready");
      timer.textContent = number ? number + "s" : "";
      button.classList.toggle("used", left > 0);
      button.classList.toggle("frozen", frozen);
      slot.number = number;
      slot.frozen = frozen;
    }
    if (left > 0 || slot.last !== left) {
      fill.style.transform =
        "scaleX(" +
        (frozen
          ? state.stasis / STASIS_DURATION
          : 1 - left / (guard ? breaker.duration : COOLDOWNS[key])) +
        ")";
      slot.last = left;
    }
  }
}
