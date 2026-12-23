// @ts-check
/** Campaign order, indexed by arena. */
export const ARENAS = ["Sunbreak Isle", "Driftwood Docks", "Aurora Atoll"];
/** Arena index by wave. Index zero is unused. */
export const WAVE_ARENA = [-1, 0, 0, 1, 1, 2];
/** Enemy kinds in spawn order. The first Brute in the finale is the Hush. */
export const LINEUPS = [
  [],
  [0, 0, 3, 0, 0, 3, 0, 0],
  [0, 3, 4, 0, 1, 0, 3, 0, 4, 0, 3],
  [0, 2, 3, 5, 0, 4, 1, 2, 0, 3, 5, 2, 0],
  [6, 0, 7, 3, 2, 5, 1, 4, 0, 6, 3, 2, 0, 4, 5],
  [1, 0, 3, 2, 0, 4, 3],
];
/** Last wave of the campaign (number). */
export const FINAL_WAVE = LINEUPS.length - 1;
/** Spawn interval (ms) by wave. Index zero is unused. */
export const STAGGER_MS = [0, 940, 840, 790, 740, 3000];
/** Game time that the field must stay empty before a clear (s). */
export const CLEAR_DELAY_S = 1.6;
/** Pause between the clear banner and the next wave (ms). */
export const NEXT_WAVE_DELAY_MS = 1400;
/** Health restored between waves in one arena (HP). */
export const WAVE_CLEAR_HP = 25;
/** Solar energy restored between waves in one arena (% charge). */
export const WAVE_CLEAR_CHARGE = 50;
/** Timed encounter hints, indexed by wave. */
export const WAVE_SUBS = [
  "",
  "Hold fire to shake the light loose from each Wisp.",
  "Jump when the Gloam Brute slams, and give Swellers room.",
  "Keep cover between you and a Spitter.",
  "Free the Dusk Shaman first, before it mends the others.",
  "Jump over the Hush’s rings and dash past its jets.",
];
/** Enemy health and movement multipliers, by difficulty. */
export const DIFFICULTIES = [
  { name: "Easy", hp: 0.75, speed: 0.85 },
  { name: "Normal", hp: 1, speed: 1 },
  { name: "Hard", hp: 1.25, speed: 1.12 },
];

/** Endless mode reuses campaign packs, preserving the same geometry and light budgets. */
const ENCORE = [3, 4, 5];
/** @param {number} n Run wave, starting at one. */
export function waveTemplate(n) {
  return n <= FINAL_WAVE ? n : ENCORE[(n - FINAL_WAVE - 1) % ENCORE.length];
}
/** @param {number} n Run wave, starting at one. */
export function waveArena(n) {
  return n <= FINAL_WAVE ? WAVE_ARENA[n] : (n - FINAL_WAVE - 1) % ARENAS.length;
}
/** @param {number} n Run wave, starting at one. @param {boolean} boss Is this the Hush? */
export function enemyScaleWave(n, boss) {
  // The boss has its own base health. Cap scaling before chase speed defeats sprint.
  return Math.min(12, boss ? 1 + Math.max(0, n - FINAL_WAVE) / 3 : n);
}
