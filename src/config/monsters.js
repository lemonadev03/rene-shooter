// @ts-check
// Monster stats: one entry per kind, indexed by kind ID. Which monsters spawn in
// each wave lives in src/enemies/waveComposition.js (pickKind); the pool sizes and
// the light-slot count are derived from that plus the `glow` and `splitsInto` flags.
// Units: HP, m/s, score points, HP of damage to the player.

/**
 * @typedef {object} MonsterDef
 * @property {string} name Display name in the feed and HUD.
 * @property {number} s Body scale (unitless multiplier of the base mesh).
 * @property {number} body Body color (0xRRGGBB).
 * @property {number} belly Belly color (0xRRGGBB).
 * @property {number} hp Starting HP (HP).
 * @property {number} speed Walking speed (m/s).
 * @property {number} score Score for a kill (points).
 * @property {number} dmg Damage to the player on contact or jet hit (HP).
 * @property {number} [shield] Shield HP that must break before the body takes damage (HP).
 * @property {boolean} [glow] The monster carries a `makeGlow` light anchor in
 *   src/enemies/monsters.js; the light-slot count is derived from this flag.
 * @property {number[]} [splitsInto] Kind IDs spawned when it dies.
 */

// 0 Wisp · 1 Gloam Brute (slam) · 2 Spitter · 3 Darter · 4 Sweller · 5 Splitter · 6 Shell Warden · 7 Dusk Shaman
/** @type {MonsterDef[]} */
export const MON = [
  {
    name: "WISP",
    s: 1.0,
    body: 0x2196f3,
    belly: 0xbae6fd,
    hp: 36,
    speed: 3.8,
    score: 100,
    dmg: 10,
  },
  {
    name: "GLOAM BRUTE",
    s: 1.7,
    body: 0x0369a1,
    belly: 0x7dd3fc,
    hp: 175,
    speed: 2.3,
    score: 300,
    dmg: 18,
    glow: true,
  },
  {
    name: "SPITTER",
    s: 1.15,
    body: 0x06b6d4,
    belly: 0xcffafe,
    hp: 62,
    speed: 2.8,
    score: 175,
    dmg: 9,
  },
  {
    name: "DARTER",
    s: 0.92,
    body: 0x22d3ee,
    belly: 0xecfeff,
    hp: 34,
    speed: 4.7,
    score: 150,
    dmg: 11,
  },
  {
    name: "SWELLER",
    s: 1.12,
    body: 0x2563eb,
    belly: 0x93c5fd,
    hp: 34,
    speed: 4.3,
    score: 175,
    dmg: 8,
  },
  {
    name: "SPLITTER",
    s: 1.3,
    body: 0x7c3aed,
    belly: 0xddd6fe,
    hp: 95,
    speed: 2.9,
    score: 225,
    dmg: 12,
    splitsInto: [0, 0],
  },
  {
    name: "SHELL WARDEN",
    s: 1.25,
    body: 0x0e7490,
    belly: 0xa5f3fc,
    hp: 95,
    speed: 2.1,
    score: 275,
    dmg: 14,
    shield: 55,
  },
  {
    name: "DUSK SHAMAN",
    s: 1.05,
    body: 0x4f46e5,
    belly: 0xe0e7ff,
    hp: 58,
    speed: 2.8,
    score: 300,
    dmg: 8,
    glow: true,
  },
];

// The Hush, which code calls the Undertow. Uses the Gloam Brute slot and its existing light. These are final-wave values,
// before the selected difficulty multiplier, not the scaling curve for adds.
/** @type {MonsterDef} */
export const UNDERTOW = {
  ...MON[1],
  name: "THE HUSH",
  s: 3.15,
  hp: 2350,
  speed: 7.5,
  score: 2500,
  dmg: 18,
};

/** Distance from the Brute inside which a slam connects (m). */
export const SLAM_RADIUS = 3.8;
/** Distance from a bursting Sweller inside which it can hurt the player (m). */
export const BURST_RADIUS = 3.4;
/** Distance from a marked geyser's center the player must clear (m). */
export const GEYSER_RADIUS = 3.6;
/** Rising column damage (HP). */
export const GEYSER_DAMAGE = 21;
/** Horizontal distance each expanding breaker travels (m). */
export const BREAKER_RANGE = 38;
/** Initial radial wave speed (m/s). */
export const BREAKER_SPEED = 14;
/** Feet at or above this height clear the crest (m). */
export const BREAKER_HEIGHT = 0.65;
/** Damage from each expanding breaker (HP). */
export const BREAKER_DAMAGE = 17;
/** Delay between twin crests in phase three (s). */
export const BREAKER_GAP = 1.35;
/** Speed on leaving the ground to vault cover (m/s). */
export const VAULT_SPEED = 11.8;
/** Vertical acceleration while vaulting (m/s²). */
export const VAULT_GRAVITY = 21;
/** Time spent pressing into cover before leaping over it (s). */
export const VAULT_DELAY = 0.48;
/** Ordinary melee warning time before checking for contact (s). */
export const STRIKE_DELAY = 0.24;

/** Furthest distance at which the Hush commits to an attack (m). */
export const UNDERTOW_REACH = 30;
/** How close the Hush comes when advancing between attacks (m). */
export const UNDERTOW_STANDOFF = 9;
/** Time before the first attack by the Hush (s). */
export const UNDERTOW_RISE = 1.15;
/** Windup by attack ID: breaker, jets, geyser, twin arms (s). */
export const UNDERTOW_TELLS = [1.05, 0.88, 1.35, 1.2];
/** Attack sequence by ID, repeated for the duration of the fight. */
export const UNDERTOW_ATTACKS = [0, 3, 1, 2];
/** Time to get clear of the arms once they start to fall (s). */
export const SMASH_FALL = 0.2;
/** Time from the impact until the arms retract (s). */
export const SMASH_RECOVERY = 0.6;
/** Radius of the single marked impact zone for both arms (m). */
export const SMASH_RADIUS = 4;
/** Damage from a twin arm impact (HP). */
export const SMASH_DAMAGE = 20;
/** Radius of each secondary geyser, relative to the central one (fraction). */
export const SIDE_GEYSER_SCALE = 0.63;
/** Distance between the central and side geysers (m). */
export const SIDE_GEYSER_OFFSET = 6;
/** Damage multiplier while the Hush is armored (unitless). */
export const UNDERTOW_ARMOR = 0.48;
/** Damage multiplier while the Hush's core is open (unitless). */
export const UNDERTOW_OPEN = 1.7;
/** Direct damage high enough to pierce the shell, including Sunfall (HP). */
export const ARMOR_PIERCE = 300;
/** Time the Hush's core opens after an attack (s). */
export const CORE_WINDOW = 2;
/** Solar charge restored at each opening (% of full charge). */
export const CORE_CHARGE = 30;
/** Delay between recovering and winding up again by phase (s). */
export const UNDERTOW_CHASE = [0, 0.7, 0.5, 0.3];
/** Delay between jets during a volley (s). */
export const UNDERTOW_VOLLEY_GAP = 0.26;

/** Maximum horizontal range for the offscreen threat arrow, metres. */
export const FLANK_RANGE = 8;
