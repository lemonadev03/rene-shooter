// @ts-check

/** Vertical offset of the hoop centre from the running surface (m). */
export const RUSH_HEIGHT = 2.2;
/** Checkpoint capture radius in the horizontal plane (m). */
export const RUSH_RADIUS = 2.4;
/** Minimum ground clearance of an aerial checkpoint (m). */
export const AIR_GATE = 5;
/** Sideways steering correction applied on a launch (per second). */
export const LIFT_ASSIST = 16;
/** Horizontal launch velocity hard cap (m/s). */
export const LIFT_SPEED = 28;

/**
 * Route survey points are [x, z, floor height] in metres. A high point
 * makes the preceding hoop a spring and gives it a matching launch pad.
 * @param {string} name
 * @param {number} gold Gold medal cutoff, game seconds.
 * @param {number} silver Silver medal cutoff, game seconds.
 * @param {number[][]} waypoints
 */
function course(name, gold, silver, waypoints) {
  const gates = waypoints.map(([x, z, floor = 0], i) => ({
    x,
    y: floor + RUSH_HEIGHT,
    z,
    kind:
      i === waypoints.length - 1
        ? "finish"
        : floor >= AIR_GATE
          ? "air"
          : waypoints[i + 1][2] >= AIR_GATE
            ? "launch"
            : "run",
  }));
  return { name, gold, silver, gates };
}

/** One course per arena, in campaign order. */
export const courses = [
  // Sweep out past the shore, cut inland and land on the pier.
  course("Breakwater", 13, 27, [
    [0, -3],
    [-2, 6],
    [-15, 16, 7],
    [-29, 22],
    [-38, 16],
    [-40, 1, 8],
    [-38, -15],
    [-29, -24],
    [-15, -27],
    [1, -27, 8],
    [17, -28],
    [31, -20],
    [34, -6],
    [37, 9, 8],
    [38, 23, 2.62],
  ]),
  // Alternate rooftop jumps and the crane flyover. The folded return
  // leg crosses the opening straight, with a final climb over the cargo.
  course("Crane Dive", 18, 32, [
    [0, -3],
    [1, 9, 6.5],
    [10, 21],
    [24, 18],
    [31, 8],
    [27, -7, 2.75],
    [18, -24, 9],
    [4, -31],
    [-12, -24, 2.75],
    [-22, -19, 1.3],
    [-29, -12],
    [-27, 1, 8],
    [-22, 16],
    [-12, 20],
    [-4, 12],
    [-6, 5, 1.3],
    [-10, -2, 2.75],
    [-16, -11, 2.75],
  ]),
  // A luminous figure eight. Both sides cross the open central floor,
  // first on foot and later in the air above the stage.
  course("Prism Circuit", 24, 36, [
    [0, -3],
    [10, 3],
    [17, 17, 9],
    [32, 12],
    [36, -2],
    [30, -12],
    [23, -10, 1.32],
    [20, -1, 2.62],
    [13, 3, 1.32],
    [2, 1],
    [-11, -8, 8],
    [-23, -17],
    [-34, -12],
    [-38, 1],
    [-32, 15],
    [-19, 20],
    [-7, 10, 8],
    [0, -3],
    [-4, -15],
    [-5, -30, 1.32],
    [5, -30, 1.32],
    [11, -22, 1.32],
    [17, -17, 2.62],
  ]),
];
