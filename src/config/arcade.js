// @ts-check
/** Maximum stored solar power (percent). */
export const SUN_CAP = 100;
/** Solar power at the beginning of a campaign (percent). */
export const SUN_START = 40;
/** Solar power earned per grounded kill (percent). */
export const SUN_KILL = 10;
/** Solar power earned per airborne kill (percent). */
export const SUN_AIR = 17;
/** Damage of the solar strike (HP). */
export const SUN_DAMAGE = 330;
/** Blast radius in the ground plane (m). */
export const SUN_RADIUS = 15;
/** Radius of an ice shatter from a dashing player (m). */
export const SHATTER_RADIUS = 2.3;
/** Maximum movement recorded for one ghost, in seconds. */
export const GHOST_SECONDS = 180;
/** Samples recorded per second. */
export const GHOST_RATE = 12;
/** @param {number} seconds Total time recorded by the race clock. */
export function formatTime(seconds) {
  const cs = Math.floor(seconds * 100 + 1e-6);
  return (
    Math.floor(cs / 6000) +
    ":" +
    String(Math.floor(cs / 100) % 60).padStart(2, "0") +
    "." +
    String(cs % 100).padStart(2, "0")
  );
}
/** @param {number} seconds Finish time (s). @param {{gold:number,silver:number}} course Medal cutoffs (s). */
export function medal(seconds, course) {
  return seconds <= course.gold
    ? "Gold"
    : seconds <= course.silver
      ? "Silver"
      : "Bronze";
}

/** Scored kills per free rapid-fire burst in a combo. */
export const DRIVE_INTERVAL = 5;
/** Duration of a burst, game seconds. */
export const DRIVE_SECONDS = 5;
/** Upper limit on the time for the Boss duel speed trophy, seconds. */
export const DUEL_TARGET = 30;
/** Wave number needed for the Endless trophy. */
export const ENDLESS_TARGET = 8;
