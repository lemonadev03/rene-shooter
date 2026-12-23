// @ts-check
// How much of the sun has come home, from 0 (the Hush holds it all) to 1 (full
// daylight for this arena). Story and waves set the goal; the sky, lights, fog
// and cloud sea read `daybreak.value` every frame.
export const daybreak = { value: 1, goal: 1 };

/**
 * @param {number} goal Light returned, 0 to 1.
 * @param {boolean} [snap] Jump there instead of easing.
 */
export function setDaybreak(goal, snap = false) {
  daybreak.goal = Math.min(1, Math.max(0, goal));
  if (snap) daybreak.value = daybreak.goal;
}

/** @param {number} dt Frame time (s). */
export function updateDaybreak(dt) {
  daybreak.value +=
    (daybreak.goal - daybreak.value) * (1 - Math.exp(-dt * 0.9));
}
