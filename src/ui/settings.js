import { $ } from "../core/utils.js";
import { settings, changeSettings, onSettings } from "../core/settings.js";
import { setMasterVolume, setMusicVolume } from "../core/audio.js";
import { iconEl } from "./icons.js";

const SLIDERS = ["look", "sound", "music"];
const SWITCHES = ["invert", "calm"];

export function initSettings() {
  const field = (name) => $("set-" + name);
  for (const name of SLIDERS)
    field(name).addEventListener("input", (event) =>
      changeSettings({ [name]: Number(event.target.value) / 100 }),
    );
  for (const name of SWITCHES)
    field(name).addEventListener("change", (event) =>
      changeSettings({ [name]: event.target.checked }),
    );
  onSettings(() => {
    setMasterVolume(settings.sound);
    setMusicVolume(settings.music);
    for (const name of SLIDERS) {
      const percent = Math.round(settings[name] * 100);
      const slider = field(name);
      slider.value = percent;
      slider.style.setProperty(
        "--at",
        ((percent - slider.min) / (slider.max - slider.min)) * 100 + "%",
      );
      $("say-" + name).textContent = percent + "%";
    }
    for (const name of SWITCHES) field(name).checked = settings[name];
  });
  document
    .querySelector("#title .settingsBtn")
    .append(iconEl("gear-six", "white"));
  for (const button of document.querySelectorAll(".settingsBtn"))
    button.onclick = () => $("options-menu").showModal();
}
