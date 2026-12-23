// @ts-check
// Weapon tuning: IDs, fire cadence, charge costs, damage, spread and projectile
// numbers for both player weapons and the monsters' water jets.
// Units: m, m/s, s, HP, % charge. Charge is stored as `state.water`.

/** Weapon ID of the sunbeam, the hitscan weapon bound to key 1. */
export const WEAPON_SUNBEAM = 1;
/** Weapon ID of the spark burst, the projectile weapon bound to key 2. */
export const WEAPON_SPARKS_BURST = 2;

/** Cooldown after a trigger pull with no charge left (s). */
export const EMPTY_CHARGE_COOLDOWN = 0.25;

/** How far the sunbeam reaches (m). */
export const SUNBEAM_RANGE = 70;
/** Radius of the ray when it tests for solid props (m). */
export const SUNBEAM_THICKNESS = 0.025;
/** Random aim spread per axis while aiming down the sights (unit direction offset). */
export const SUNBEAM_SPREAD_AIMED = 0.012;
/** Random aim spread per axis from the hip (unit direction offset). */
export const SUNBEAM_SPREAD_HIP = 0.019;
/** Time between sunbeam damage ticks (s). */
export const SUNBEAM_COOLDOWN = 0.055;
/** Time between sunbeam damage ticks with Quick Light active (s). */
export const SUNBEAM_COOLDOWN_RAPID = 0.028;
/** Charge spent per sunbeam tick (% charge). */
export const SUNBEAM_COST = 1.1;
/** Charge spent per sunbeam tick with Quick Light active (% charge). */
export const SUNBEAM_COST_RAPID = 0.55;
/** Damage per sunbeam tick (HP). */
export const SUNBEAM_DAMAGE = 9;
/** Damage per sunbeam tick with High Noon active (HP). */
export const SUNBEAM_DAMAGE_MEGA = 18;

/** Distance ahead of the camera where the spark burst converges (m). */
export const SPARK_AIM_DISTANCE = 42;
/** Time between spark bursts (s). */
export const SPARK_COOLDOWN = 0.42;
/** Time between spark bursts with Quick Light active (s). */
export const SPARK_COOLDOWN_RAPID = 0.22;
/** Charge spent per spark burst (% charge). */
export const SPARK_COST = 7;
/** Charge spent per spark burst with Quick Light active (% charge). */
export const SPARK_COST_RAPID = 3.5;
/** Camera shake added by a spark burst (shake units). */
export const SPARK_SHAKE = 0.12;
/** Spark per burst. */
export const SPARK_COUNT = 5;
/** Spark scale (unitless multiplier of the base mesh). */
export const SPARK_SCALE = 1.15;
/** Spark scale with High Noon active (unitless multiplier). */
export const SPARK_SCALE_MEGA = 1.7;
/** Random sideways spread per spark, on both x and z (unit direction offset). */
export const SPARK_SPREAD_SIDE = 0.07;
/** Random downward spread per spark (unit direction offset). */
export const SPARK_SPREAD_DOWN = 0.05;
/** Random upward spread per spark (unit direction offset). */
export const SPARK_SPREAD_UP = 0.07;
/** Spark launch speed (m/s). */
export const SPARK_SPEED = 30;
/** Spark lifetime (s). */
export const SPARK_LIFE = 1.1;
/** Spark damage on contact (HP). */
export const SPARK_DAMAGE = 16;
/** Spark damage on contact with High Noon active (HP). */
export const SPARK_DAMAGE_MEGA = 32;
/** Spark hit radius (m). */
export const SPARK_RADIUS = 0.3;
/** Spark hit radius with High Noon active (m). */
export const SPARK_RADIUS_MEGA = 0.42;
/** Downward acceleration on sparks (m/s²). */
export const SPARK_GRAVITY = 3.5;

/** Speed of a monster's water jet (m/s). */
export const WATER_JET_SPEED = 13.5;
/** How far ahead of the player's velocity the jet aims (s of travel). */
export const WATER_JET_LEAD = 0.12;
/** Water jet lifetime (s). */
export const WATER_JET_LIFE = 3;
/** Damage to the player when a water jet hits (HP). */
export const WATER_JET_DAMAGE = 11;
/** Height above the player's feet that a water jet aims at and hits (m). */
export const WATER_JET_TARGET_HEIGHT = 1.1;
/** Squared distance from the target point that counts as a hit (m²). */
export const WATER_JET_HIT_RADIUS_SQ = 0.56;

/** Solar charge restored for a direct kill (%). */
export const CHARGE_PER_KILL = 9;
/** Lifeline healing for a direct kill (HP). */
export const VAMP_HEAL = 8;
/** Solar Flare damage multiplier (unitless). */
export const FLARE_MULT = 1.35;
