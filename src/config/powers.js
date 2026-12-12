// @ts-check
/** Independent recharge times (game seconds). */
export const COOLDOWNS = { nova: 10, stasis: 18, surge: 12 };
/** Frozen time for monsters and water jets (s). */
export const STASIS_DURATION = 4;
/** Maximum shockwave radius from cast location (m). */
export const NOVA_RADIUS = 15;
/** Time until the solar crest reaches its outer edge (s). */
export const NOVA_DURATION = 0.75;
/** Solar damage at point-blank range (HP). */
export const NOVA_DAMAGE = 145;
/** Outer-edge damage as a fraction of point-blank damage. */
export const NOVA_FALLOFF = 0.55;
/** Maximum number of targets in one chain, including the first (count). */
export const SURGE_TARGETS = 6;
/** Range of the initial lightning strike (m). */
export const SURGE_RANGE = 48;
/** Maximum distance between successive targets (m). */
export const SURGE_REACH = 16;
/** Initial lightning damage (HP). */
export const SURGE_DAMAGE = 136;
/** Fraction of strike damage retained on each jump. */
export const SURGE_RETENTION = 0.88;
