// @ts-check

/** Time the guard can intercept one attack (s). */
export const GUARD_TIME = 0.65;
/** Opening portion of a guard that triggers a counter (s). */
export const PERFECT_TIME = 0.25;
/** Cooldown measured from casting the guard (s). */
export const RECOVERY = 4;
/** Shortened cooldown measured from a perfect counter (s). */
export const PERFECT_RECOVERY = 1.6;
/** Solar charge recovered on a perfect counter (percentage points). */
export const COUNTER_CHARGE = 30;
/** Maximum horizontal distance reached by the returning tide (m). */
export const COUNTER_RADIUS = 24;
/** Time to reach maximum radius (s). */
export const COUNTER_TRAVEL = 0.5;
/** Counter damage per creature before armor and perk adjustments (HP). */
export const COUNTER_DAMAGE = 122;
