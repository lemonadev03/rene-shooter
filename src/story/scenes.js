// @ts-check
// How each story scene is staged: who stands where, and what the camera does
// on every line. All positions are [x, y, z] in meters. Yaw zero faces the
// clouds (+Z), and screen right is -X. The words themselves live in script.js.

/**
 * @typedef {[number, number, number]} Point
 * @typedef {object} Shot
 * @property {number} line First line this shot covers.
 * @property {[Point, Point]} eye Camera position, from and to.
 * @property {[Point, Point]} at Point it looks at, from and to.
 * @property {number | [number, number]} fov Vertical field of view (degrees).
 * @property {number} seconds Length of the move.
 * @property {boolean} [pair] Keep both people in frame on a tall screen.
 * @property {Point} [lamp] Hold the lamp here instead of at Renae's lantern.
 * @property {number} [tall] Move the aim by this much in X on a tall screen (m).
 *
 * @typedef {"renae" | "sinag" | "basti" | "hush"} Actor
 * @typedef {object} Mark
 * @property {Point} at
 * @property {Point} face Point the body turns to.
 * @property {string} [pose]
 * @property {number} [scale]
 *
 * @typedef {object} Cue What changes when a line starts.
 * @property {Partial<Record<Actor, string>>} [pose]
 * @property {Partial<Record<Actor, Actor | "lantern" | "sun" | "sky" | "camera" | null>>} [look]
 * @property {"warm" | "letGo"} [hush]
 * @property {number} [light]
 *
 * @typedef {object} Staging
 * @property {number} arena
 * @property {number} [light] Daybreak while the scene plays.
 * @property {string} mood
 * @property {number} intensity
 * @property {"start" | "end"} [card] When the chapter card shows.
 * @property {boolean} [perch] Raise the sea stack.
 * @property {boolean} [keep] Continue from the scene before without a fade.
 * @property {Partial<Record<Actor, Mark>>} cast
 * @property {[number, number, number]} rim Edge light on the figures.
 * @property {Point} from Direction the edge light comes from.
 * @property {number} [body] How much of the figures' own color shows.
 * @property {Shot[]} shots
 * @property {Record<number, Cue>} [cues]
 */

/** The top of the sea stack: under the eclipse, seen from the title camera. */
export const PERCH = /** @type {Point} */ ([-3.7, 16.75, 6]);
/** Where the sun hangs over Sunbreak Isle, for people who look at it. */
export const SUN = /** @type {Point} */ ([-90, 105, 320]);

/** A point measured from the perch. @param {number} x @param {number} y @param {number} z @returns {Point} */
const p = (x, y, z) => [PERCH[0] + x, PERCH[1] + y, PERCH[2] + z];

/** The title: Renae above the clouds, with the sun at her shoulder. */
export const TITLE = {
  eye: /** @type {[Point, Point]} */ ([
    [0.7, 16.4, -5.6],
    [0, 16.7, -5.2],
  ]),
  at: /** @type {[Point, Point]} */ ([
    [-2.7, 18.2, 20],
    [-3.3, 18.3, 20],
  ]),
  fov: 40,
};

/** @type {Record<string, Staging>} */
export const SCENES = {
  prologue: {
    arena: 0,
    light: 0.14,
    mood: "scene",
    intensity: 0.4,
    card: "end",
    perch: true,
    cast: {
      renae: { at: p(-0.5, 0, 0.2), face: p(-1.5, 0, 8), pose: "rest" },
      sinag: { at: p(0.72, 0, -0.15), face: p(0.1, 0, 8), pose: "rest" },
    },
    rim: [1.05, 0.72, 0.5],
    from: [-0.25, 0.35, 1],
    shots: [
      {
        line: 0,
        eye: [
          [5.5, 13.2, -22],
          [2.6, 15.2, -14],
        ],
        at: [
          [-3.2, 17.4, 14],
          [-3.4, 18.3, 14],
        ],
        fov: 40,
        seconds: 15,
      },
      {
        line: 2,
        eye: [p(2.5, 1.62, 3.1), p(2.1, 1.6, 2.5)],
        at: [p(0.45, 1.36, 0), p(0.5, 1.38, 0)],
        fov: 32,
        seconds: 9,
      },
      {
        line: 3,
        eye: [p(-2.4, 1.35, 3.1), p(-2, 1.4, 2.5)],
        at: [p(-0.3, 1.32, 0.3), p(-0.32, 1.36, 0.35)],
        fov: 31,
        seconds: 10,
      },
      {
        line: 4,
        eye: [p(0.85, 1.42, 2.9), p(0.55, 1.45, 2.35)],
        at: [p(-0.4, 1.36, 0.35), p(-0.42, 1.4, 0.4)],
        fov: 29,
        seconds: 16,
      },
      {
        line: 8,
        eye: [p(1.9, 1.35, -4.6), p(1.6, 1.45, -4)],
        at: [p(-0.6, 2.2, 6), p(-0.6, 2.35, 6)],
        fov: 42,
        seconds: 9,
      },
      {
        line: 9,
        // They sink down the frame and leave the sky to the chapter card.
        eye: [p(-1.6, 1.15, 3.2), p(-3.9, 2.3, 8.8)],
        at: [p(-0.35, 1.4, 0.2), p(-0.1, 3.1, 0)],
        fov: 36,
        seconds: 7.5,
      },
    ],
    cues: {
      0: { look: { renae: "sun", sinag: "sun" } },
      2: { look: { sinag: "sun" } },
      3: { pose: { renae: "raise" }, look: { renae: "lantern" } },
      5: { look: { sinag: "lantern" } },
      7: { look: { renae: "sun" } },
      8: { look: { renae: "sun", sinag: "sun" } },
      9: {
        pose: { renae: "beacon", sinag: "warm" },
        look: { renae: "lantern", sinag: "renae" },
      },
    },
  },

  docks: {
    arena: 1,
    light: 0.12,
    mood: "scene",
    intensity: 0.45,
    card: "start",
    cast: {
      basti: { at: [1.35, 0, 7.4], face: [-0.6, 0, 3.6], pose: "rest" },
      renae: { at: [-0.75, 0, 4.7], face: [1.2, 0, 7.6], pose: "rest" },
    },
    rim: [1, 0.55, 0.72],
    from: [0.5, 0.4, 1],
    shots: [
      {
        line: 0,
        eye: [
          [-4.6, 5.2, -13],
          [-3.4, 2.4, -5.4],
        ],
        at: [
          [1.4, 5.2, 20],
          [0.7, 2, 9],
        ],
        fov: 44,
        seconds: 13,
      },
      {
        line: 1,
        eye: [
          [2.75, 1.72, 7.75],
          [2.55, 1.72, 7.5],
        ],
        at: [
          [-0.6, 1.36, 4.8],
          [-0.62, 1.4, 4.8],
        ],
        fov: 34,
        seconds: 8,
      },
      {
        line: 2,
        eye: [
          [-2.05, 1.6, 4.2],
          [-1.85, 1.6, 4.45],
        ],
        at: [
          [1.2, 1.5, 7.4],
          [1.22, 1.52, 7.4],
        ],
        fov: 33,
        seconds: 10,
        lamp: [0.55, 1.8, 6.45],
      },
      {
        line: 3,
        eye: [
          [3.4, 1.35, 4.1],
          [3.1, 1.4, 4.2],
        ],
        at: [
          [0.2, 1.25, 6.2],
          [0.2, 1.28, 6.2],
        ],
        fov: 40,
        seconds: 9,
        pair: true,
        lamp: [1.15, 1.95, 5.7],
      },
      {
        line: 5,
        eye: [
          [1, 1.35, 6.2],
          [1.7, 1.7, 7.0],
        ],
        at: [
          [-0.65, 1.42, 4.8],
          [-0.65, 1.3, 4.8],
        ],
        fov: 32,
        seconds: 8,
      },
    ],
    cues: {
      0: { pose: { basti: "hail" }, look: { basti: "renae", renae: "basti" } },
      1: { pose: { basti: "rest" } },
      2: { pose: { basti: "shrug" } },
      4: { look: { basti: "sky" } },
      5: {
        pose: { renae: "raise", basti: "rest" },
        look: { renae: "basti", basti: "renae" },
      },
    },
  },

  atoll: {
    arena: 2,
    light: 0.08,
    mood: "hush",
    intensity: 0.7,
    card: "start",
    cast: {
      renae: { at: [-0.3, 0, 5.6], face: [2, 0, 40], pose: "rest" },
      hush: { at: [6, -7, 62], face: [0, 0, 5], scale: 21 },
    },
    rim: [0.5, 0.62, 1.15],
    from: [0.2, 0.5, 1],
    shots: [
      {
        line: 0,
        eye: [
          [-1.6, 1.1, 1.2],
          [-1.2, 1.35, 2.6],
        ],
        at: [
          [2.2, 5.6, 30],
          [2.4, 6.6, 30],
        ],
        fov: [52, 46],
        seconds: 13,
      },
      {
        line: 1,
        eye: [
          [1, 7, 12],
          [2, 9, 22],
        ],
        at: [
          [5.6, 13, 62],
          [5.8, 13.4, 62],
        ],
        fov: 34,
        seconds: 12,
      },
      {
        line: 2,
        eye: [
          [1.5, 1.5, 8.6],
          [1.15, 1.5, 7.9],
        ],
        at: [
          [-0.25, 1.36, 5.6],
          [-0.27, 1.4, 5.6],
        ],
        fov: 32,
        seconds: 8,
      },
      {
        line: 3,
        eye: [
          [3.5, 12.6, 36],
          [4, 13.2, 40],
        ],
        at: [
          [6, 13.3, 62],
          [6, 13.5, 62],
        ],
        fov: 30,
        seconds: 11,
      },
      {
        line: 4,
        eye: [
          [-1.75, 1.25, 7.7],
          [-1.45, 1.3, 7.2],
        ],
        at: [
          [-0.2, 1.36, 5.7],
          [-0.22, 1.4, 5.7],
        ],
        fov: 31,
        seconds: 12,
      },
    ],
    cues: {
      0: { look: { renae: "hush", hush: "renae" } },
      2: { pose: { renae: "raise" } },
      4: { look: { renae: "lantern" } },
      5: { look: { renae: "hush" } },
    },
  },

  ending: {
    arena: 2,
    light: 0.42,
    mood: "hush",
    intensity: 0.35,
    cast: {
      renae: { at: [-1.05, 0, 5.1], face: [0.6, 0, 7.4], pose: "walk" },
      hush: { at: [0.75, 0, 7.5], face: [-0.9, 0, 4.9], scale: 1.12 },
    },
    rim: [0.62, 0.6, 1.05],
    from: [0.3, 0.45, 1],
    shots: [
      {
        line: 0,
        eye: [
          [3, 1.8, 0],
          [2.2, 1.5, 2.3],
        ],
        at: [
          [-0.2, 1.7, 9],
          [-0.1, 1.2, 7],
        ],
        fov: 42,
        seconds: 12,
        pair: true,
      },
      {
        line: 1,
        eye: [
          [-0.5, 1.3, 4.7],
          [-0.25, 1.25, 5.1],
        ],
        at: [
          [0.72, 0.92, 7.5],
          [0.72, 0.94, 7.5],
        ],
        fov: 34,
        seconds: 10,
      },
      // Both of them, for the choice.
      {
        line: 2,
        eye: [
          [-2.6, 1.05, 8.9],
          [-3, 1.1, 9.2],
        ],
        at: [
          [-0.1, 1.05, 6.2],
          [-0.1, 1.05, 6.2],
        ],
        fov: 40,
        seconds: 14,
        pair: true,
      },
    ],
    cues: {
      0: { look: { renae: "hush", hush: "renae" } },
      1: { pose: { renae: "rest" } },
    },
  },

  share: {
    arena: 2,
    light: 0.62,
    mood: "scene",
    intensity: 0.4,
    keep: true,
    cast: {
      renae: { at: [-0.62, 0, 5.75], face: [0.6, 0, 7.4], pose: "offer" },
      hush: { at: [0.75, 0, 7.5], face: [-0.9, 0, 4.9], scale: 1.12 },
    },
    rim: [1, 0.62, 0.4],
    from: [0.3, 0.45, 1],
    shots: [
      {
        line: 0,
        eye: [
          [2.9, 1.25, 5.1],
          [2.55, 1.2, 5.3],
        ],
        at: [
          [0.05, 0.95, 6.6],
          [0.05, 0.95, 6.6],
        ],
        fov: 38,
        seconds: 10,
        pair: true,
      },
      {
        line: 1,
        eye: [
          [-1.75, 1.28, 5.95],
          [-1.5, 1.22, 6.1],
        ],
        at: [
          [0.74, 0.86, 7.5],
          [0.74, 0.88, 7.5],
        ],
        fov: 33,
        seconds: 11,
      },
      {
        line: 2,
        eye: [
          [2.1, 1.5, 7.9],
          [1.9, 1.48, 7.65],
        ],
        at: [
          [-0.45, 1.26, 5.85],
          [-0.45, 1.28, 5.85],
        ],
        fov: 33,
        seconds: 9,
      },
      {
        line: 3,
        eye: [
          [-0.1, 1.14, 5.95],
          [0, 1.12, 6.1],
        ],
        at: [
          [0.74, 1.0, 7.5],
          [0.74, 1.02, 7.5],
        ],
        fov: 34,
        seconds: 9,
      },
      {
        line: 4,
        eye: [
          [2.3, 1.3, 3.6],
          [3.4, 2.5, 0],
        ],
        at: [
          [0, 1.1, 6.8],
          [-0.2, 2.4, 11],
        ],
        fov: 42,
        seconds: 12,
      },
    ],
    cues: {
      0: { hush: "warm", look: { renae: "hush", hush: "lantern" } },
      2: { pose: { renae: "raise" }, look: { hush: "renae" } },
      4: { pose: { renae: "rest" }, light: 0.8 },
    },
  },

  release: {
    arena: 2,
    light: 0.5,
    mood: "scene",
    intensity: 0.45,
    keep: true,
    cast: {
      renae: { at: [-1.05, 0, 5.9], face: [0.4, 0, 9], pose: "rest" },
      hush: { at: [0.75, 0, 7.2], face: [-0.6, 0, 4.4], scale: 1.12 },
    },
    rim: [0.72, 0.66, 1],
    from: [0.3, 0.45, 1],
    shots: [
      {
        line: 0,
        eye: [
          [2.9, 1.3, 4.9],
          [2.6, 1.25, 5.1],
        ],
        at: [
          [-0.1, 1.05, 6.6],
          [-0.1, 1.05, 6.6],
        ],
        fov: 39,
        seconds: 10,
        pair: true,
      },
      {
        line: 1,
        eye: [
          [-0.45, 1.2, 5.85],
          [-0.32, 1.18, 5.98],
        ],
        at: [
          [0.72, 0.98, 7.2],
          [0.72, 1.04, 7.2],
        ],
        fov: 42,
        seconds: 9,
      },
      {
        line: 2,
        eye: [
          [1.7, 1.1, 1.2],
          [1.6, 0.8, 0.4],
        ],
        at: [
          [-0.1, 2.2, 9],
          [-0.1, 5.2, 14],
        ],
        fov: [44, 56],
        seconds: 9,
      },
      {
        line: 3,
        eye: [
          [-0.5, 0.85, 5.9],
          [-0.42, 0.82, 5.98],
        ],
        at: [
          [0.66, 1.2, 7.2],
          [0.66, 1.36, 7.2],
        ],
        fov: 46,
        seconds: 9,
      },
      {
        line: 4,
        eye: [
          [1.8, 1.4, 1],
          [2.4, 4.4, -5],
        ],
        at: [
          [-0.1, 3.6, 12],
          [-0.1, 6.2, 16],
        ],
        fov: 52,
        seconds: 13,
      },
    ],
    cues: {
      0: { look: { renae: "hush", hush: "renae" } },
      1: { hush: "letGo" },
      2: { look: { renae: "sky", hush: "sky" }, light: 0.66 },
      4: { light: 0.82 },
    },
  },

  epilogue: {
    arena: 0,
    light: 1,
    mood: "dawn",
    intensity: 0.8,
    perch: true,
    cast: {
      renae: { at: p(-0.9, 0, 0.25), face: p(-1.9, 0, 8), pose: "rest" },
      sinag: { at: p(0.12, 0, 0.35), face: p(-0.6, 0, 8), pose: "rest" },
      basti: { at: p(0.98, 0, -0.25), face: p(0, 0, 8), pose: "rest" },
    },
    rim: [1.25, 0.92, 0.6],
    from: [-0.25, 0.35, 1],
    shots: [
      {
        line: 0,
        eye: [
          [3.6, 15.4, -9.5],
          [2.2, 16.6, -6],
        ],
        at: [
          [-3, 17.4, 14],
          [-3.2, 18.1, 14],
        ],
        fov: 42,
        seconds: 13,
      },
      {
        line: 1,
        eye: [p(2.9, 1.7, 2.5), p(2.6, 1.68, 2.2)],
        at: [p(0.8, 1.52, -0.1), p(0.8, 1.54, -0.1)],
        fov: 31,
        seconds: 7,
      },
      {
        line: 2,
        eye: [p(-2.5, 1.42, 2.8), p(-2.15, 1.42, 2.3)],
        at: [p(-0.75, 1.36, 0.3), p(-0.78, 1.38, 0.3)],
        fov: 31,
        seconds: 14,
      },
      // The rise over the isles, under the closing card.
      {
        line: 4,
        eye: [
          [0.6, 17.6, -2.4],
          [1.5, 35, -34],
        ],
        at: [
          [-0.4, 18.4, 20],
          [1, 13, 60],
        ],
        fov: [44, 52],
        seconds: 26,
        tall: -4.6,
      },
    ],
    cues: {
      0: { look: { renae: "sun", sinag: "sun", basti: "sun" } },
      1: { pose: { basti: "shrug" }, look: { basti: "sinag", sinag: "basti" } },
      2: { pose: { renae: "raise" }, look: { renae: "lantern" } },
      3: { look: { sinag: "renae", basti: "renae" } },
      4: {
        pose: { renae: "beacon", basti: "rest" },
        look: { renae: "sun", sinag: "sun", basti: "sun" },
      },
    },
  },
};
