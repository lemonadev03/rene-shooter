// @ts-check
// Player tuning: size, speeds, jumping, gravity, the cloud sea, and
// charge and HP regeneration. Units: m, m/s, m/s², s, HP, % charge.
// Charge is stored as `state.water`.

// Yaw zero faces the ocean (+Z). Position is the capsule's feet.
/** Capsule radius (m). */
export const PLAYER_R = 0.45;
/** Height of the capsule, used for the head bump under the pier (m). */
export const PLAYER_HEIGHT = 1.85;

// The sea is made of clouds. It holds the player up, heals, and never hurts.
/** Free time in the clouds before an updraft carries the player home (s). */
export const OCEAN_GRACE = 4;
/** HP healed per second in the clouds inside the grace window (HP/s). */
export const OCEAN_HEAL_RATE = 6;
/** Time in the clouds before the healing countdown appears (s). */
export const OCEAN_WARNING_TIME = 0.3;
/** How much faster cloud time falls back to zero on the isle than it builds (unitless multiplier). */
export const OCEAN_RECOVERY_RATE = 2;
/** Upward speed of a jump off the clouds, against JUMP_VELOCITY on land (m/s). */
export const CLOUD_JUMP_VELOCITY = 11.6;
/** Downward acceleration while falling over the clouds, against GRAVITY (m/s²). */
export const CLOUD_FALL_GRAVITY = 8;
/** Fastest fall over the clouds (m/s). */
export const CLOUD_FALL_SPEED = 3.6;
/** How quickly the clouds slow a fall that is already faster than that (1/s). */
export const CLOUD_CATCH_RATE = 7;
/** Height of the updraft's arc above where it starts (m). */
export const UPDRAFT_HEIGHT = 5.2;
/** Fastest an updraft can rise, so clearing the edge of a deck is not a jolt (m/s). */
export const UPDRAFT_RISE = 9;
/** Shortest time an updraft takes (s). */
export const UPDRAFT_MIN_TIME = 1.7;
/** Extra time for each metre it carries the player (s/m). */
export const UPDRAFT_TIME_PER_M = 0.06;
/** How far inland of the cloud line an updraft sets the player down (m). */
export const UPDRAFT_INLAND = 3.2;

/** West walking limit (m). */
export const BOUNDS_MIN_X = -52;
/** East walking limit (m). */
export const BOUNDS_MAX_X = 52;
/** South walking limit (m). */
export const BOUNDS_MIN_Z = -40;
/** North walking limit, toward the ocean (m). */
export const BOUNDS_MAX_Z = 26;

/** Walking speed (m/s). */
export const WALK_SPEED = 5.6;
/** Sprint speed while holding Shift and moving forward (m/s). */
export const SPRINT_SPEED = 10;
/** Speed while aiming down the sights (m/s). */
export const AIM_SPEED = 3.4;
/** Speed while crouching (m/s). */
export const CROUCH_SPEED = 2.6;
/** Speed multiplier while Speed Soda is active (unitless). */
export const SPEED_POWERUP_MULT = 1.4;

/** Time to reach full speed from the ground when input is held (s). */
export const GROUND_ACCEL_TIME = 0.12;
/** Speed that the stopping deceleration is scaled to when input is released (m/s). */
export const GROUND_STOP_SPEED = 5.6;
/** Time to stop from that speed when input is released (s). */
export const GROUND_STOP_TIME = 0.1;
/** How quickly a new direction takes effect in mid-air (1/s). */
export const AIR_CONTROL_RATE = 6;
/** Speed decay with no movement input in mid-air (1/s). */
export const AIR_DRAG = 1.6;

/** Minimum ground speed to start a slide (m/s). */
export const SLIDE_MIN_SPEED = 6;
/** Slide length (s). */
export const SLIDE_DURATION = 0.65;
/** Exponential speed decay rate during a slide (1/s). */
export const SLIDE_DECAY_RATE = 0.65;
/** Additional launch speed when jumping out of a slide (m/s). */
export const SLIDE_JUMP_BOOST = 2.6;

/** Distance traveled by one unobstructed dash (m). */
export const DASH_DISTANCE = 5.4;
/** Dash movement and evasion window (s). */
export const DASH_DURATION = 0.18;
/** Minimum interval between dashes (s). */
export const DASH_COOLDOWN = 2.4;

/** Upward speed of the first jump (m/s). */
export const JUMP_VELOCITY = 9.5;
/** Upward speed of the double jump (m/s). */
export const DOUBLE_JUMP_VELOCITY = 8.6;
/** Downward acceleration (m/s²). */
export const GRAVITY = 24;
/** Time after leaving the ground that a jump still works (s). */
export const COYOTE_TIME = 0.12;
/** Time a jump press is remembered before landing (s). */
export const JUMP_BUFFER_TIME = 0.14;
/** Downward landing speed that kicks up sand (m/s, negative is falling). */
export const HARD_LANDING_VY = -6;

/** Invulnerability window after the player is hurt (s). */
export const HURT_COOLDOWN = 0.45;
/** Camera shake set when the player is hurt (shake units). */
export const HURT_SHAKE = 0.45;

/** Charge gained per second inside a sun pool (% charge/s). */
export const CHARGE_RATE_SUN_POOL = 58;
/** Extra charge per second inside a sun pool while holding R (% charge/s). */
export const CHARGE_RATE_SUN_POOL_BOOST = 22;
/** Charge gained per second on plain beach (% charge/s). */
export const CHARGE_RATE_BEACH = 2.2;
/** Extra passive charge when the trigger is released on dry land (% charge/s). */
export const CHARGE_RATE_REST = 6;
/** Delay before the resting charge bonus takes effect (s). */
export const CHARGE_REST_DELAY = 0.65;
/** Multiplier for passive charge with the Solar perk (unitless). */
export const SOLAR_MULT = 2;
/** Charge below which the low charge hint shows (% charge). */
export const LOW_CHARGE_HINT = 28;

/** Time without damage past the hurt cooldown before HP regenerates (s). */
export const HP_REGEN_DELAY = 4;
/** HP regenerated per second (HP/s). */
export const HP_REGEN_RATE = 4;
