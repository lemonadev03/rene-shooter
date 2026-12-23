// @ts-check
// What the player chose in Settings, kept between visits. Modules read
// `settings` directly each frame; `onSettings` is for the ones that must act.

/**
 * @typedef {object} Settings
 * @property {number} look Look speed (multiplier).
 * @property {number} sound Volume of everything (0 to 1).
 * @property {number} music Volume of the score (0 to 1).
 * @property {boolean} invert Push up to look down.
 * @property {boolean} calm Hold the camera still: no shake, tilt or flashes.
 */
const KEY = "renae.settings";
/** @type {Settings} */
export const settings = {
  look: 1,
  sound: 1,
  music: 1,
  invert: false,
  calm: false,
};
/** @param {string} key */
const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // Storage is optional in embedded browsers.
  }
};
try {
  const saved = JSON.parse(read(KEY) || "{}");
  /** @param {unknown} value @param {number} low @param {number} high */
  const within = (value, low, high) =>
    typeof value === "number" && value >= low && value <= high;
  if (within(saved.look, 0.2, 3)) settings.look = saved.look;
  // Earlier versions had on and off switches.
  settings.sound = within(saved.sound, 0, 1)
    ? saved.sound
    : read("rene.sound") === "off"
      ? 0
      : 1;
  settings.music = within(saved.music, 0, 1)
    ? saved.music
    : read("rene.music") === "off"
      ? 0
      : 1;
  settings.invert = saved.invert === true;
  settings.calm = saved.calm === true;
} catch {
  /* Ignore a corrupt record. */
}

/** @type {(() => void)[]} */
const listeners = [];
/** Run now and after every change. @param {() => void} listener */
export function onSettings(listener) {
  listeners.push(listener);
  listener();
}
/** @param {Partial<Settings>} change */
export function changeSettings(change) {
  Object.assign(settings, change);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* Session only. */
  }
  for (const listener of listeners) listener();
}

const media = matchMedia("(prefers-reduced-motion: reduce)");
/** Less movement, asked for here or in the device's own settings. */
export const reducedMotion = {
  get matches() {
    return settings.calm || media.matches;
  },
};
