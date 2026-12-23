// @ts-check
// Story tuning. Distances are in meters, times in seconds unless noted. Yaw
// zero faces the sea (+Z), and screen right is -X.

/** Characters typed per second. */
export const TYPE_RATE = 46;
/** Letters between two voice syllables. */
export const SYLLABLE = 3;
/** Extra hold on punctuation while typing (s), by character. */
export const TYPE_PAUSE = { ".": 0.22, "?": 0.22, "!": 0.22, ",": 0.09 };
/** Radio lines stay up this long after typing (s), plus time per character. */
export const RADIO_HOLD = 1.5;
export const RADIO_HOLD_PER_CHAR = 0.026;
/** Quiet time before a radio beat starts, so it clears the wave banner (s). */
export const RADIO_DELAY = 2.4;
/** Lantern stories stay up for this long (s), plus time per character. */
export const LANTERN_HOLD = 3;
export const LANTERN_HOLD_PER_CHAR = 0.055;

/** Chapter card: fade in, hold and fade out (s). */
export const CARD_TIMES = [0.9, 2.1, 0.9];
/** Closing card: fade in, hold and fade out (s). */
export const CLOSING_TIMES = [1.6, 3.4, 1.4];
/** Fade through black between staging and play (s). */
export const FADE = 0.55;
/** Length of the credits roll (s). */
export const CREDITS_SECONDS = 19;

/** Calm between waves before the next one starts on its own (s). */
export const REST_SECONDS = 45;
/** How close the player must stand to use something (m). */
export const REACH = 2.7;
/** Solar energy restored by lighting a lantern (% charge). */
export const LANTERN_CHARGE = 100;
/** Unlit lanterns show on the radar inside this distance (m). */
export const LANTERN_SENSE = 17;

/** Light in an arena on arrival (0 to 1), by arena. */
export const DAWN_START = [0.14, 0.12, 0.08];
/** Light in an arena once its last wave is freed (0 to 1), by arena. */
export const DAWN_END = [0.86, 0.84, 0.66];
/** Light added by each lantern in the arena. */
export const DAWN_LANTERN = 0.045;
/** Light behind the title before and after the story is finished. */
export const DAWN_TITLE = [0.3, 1];

/**
 * Where things stand. `at` is [x, z]; the height comes from whatever platform
 * is there, so a prop on a container follows the container. `beside` is where
 * Renae stands to talk to someone.
 * @type {{ brazier: [number, number], lanterns: [number, number][],
 *   person?: { who: "sinag" | "basti", at: [number, number],
 *     beside: [number, number], face: [number, number] } }[]}
 */
export const PLACES = [
  {
    brazier: [0, 3.2],
    // On the pier over the sea, on the high stand, and behind the watchtower.
    lanterns: [
      [38, 24.6],
      [-8.6, -3.4],
      [21.5, -27.5],
    ],
    person: {
      who: "sinag",
      at: [7.4, 0.7],
      beside: [5.85, 0.5],
      face: [0, -6],
    },
  },
  {
    brazier: [0, 3.2],
    // On two of the tall containers, and at the far end of the pier.
    lanterns: [
      [-27.6, 1.2],
      [38, 24.6],
      [18.4, -24],
    ],
    person: {
      who: "basti",
      at: [-6.75, 5.2],
      beside: [-5.25, 4.75],
      face: [0, -4],
    },
  },
  {
    brazier: [0, 3.2],
    // On two high stages, and past the last stage at the back wall.
    lanterns: [
      [-20.4, -1],
      [17, -17.4],
      [0, -37.5],
    ],
  },
];

/** Title rendering: frames per second, and idle time before it holds still (s). */
export const TITLE_FPS = 30;
export const TITLE_IDLE = 40;
