import * as THREE from "three";

const { cos, sin, PI } = Math;
const tau = PI * 2;
const cream = 0xfff3ce,
  blue = 0x0099ae,
  coral = 0xff462f,
  gold = 0xffb21f,
  ink = 0x111834,
  cyan = 0x13efff,
  pink = 0xff207f;

// Painted sand, with soft baked contact shadows. A single translucent pass
// drawn before the effects keeps sandgrain visible, even in the low tier.
function court(parent) {
  const xyz = [],
    rgba = [],
    indices = [];
  const rgb = new THREE.Color();
  function quad(color, alpha, a, b, c, d, fade = alpha) {
    const n = xyz.length / 3;
    rgb.setHex(color);
    for (const [x, z] of [a, b, c, d]) {
      xyz.push(x, 0.012, z);
      rgba.push(
        Math.round(rgb.r * 255),
        Math.round(rgb.g * 255),
        Math.round(rgb.b * 255),
        Math.round(255 * (xyz.length / 3 - n <= 2 ? alpha : fade)),
      );
    }
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  function finish() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute("color", new THREE.Uint8BufferAttribute(rgba, 4, true));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    );
    mesh.name = "Court paint";
    mesh.renderOrder = -2;
    mesh.userData.excludeFromAO = true;
    parent.add(mesh);
  }
  return { quad, finish };
}

function markings(quad, arena) {
  // A sunset cut through by three waves, stencilled in the running lane.
  // The same silhouette comes back as a neon disc on the night stage.
  const z = -5.25;
  const night = arena === 2;
  const left = night ? cyan : blue,
    right = night ? 0x9949ff : coral;
  function arc(color, alpha, radius, width, start, end, steps) {
    function p(a, r) {
      return [cos(a) * r, z + sin(a) * r];
    }
    for (let i = 0; i < steps; i++) {
      const a = start + (end - start) * (i / steps),
        b = start + (end - start) * ((i + 1) / steps);
      quad(
        color,
        alpha,
        p(a, radius),
        p(b, radius),
        p(b, radius + width),
        p(a, radius + width),
      );
    }
  }
  if (arena === 1) {
    // Painted loading lanes and broken crosswalks between container rows.
    for (const side of [-1, 1]) {
      for (const lane of [2.35, 8.8, 19.4]) {
        const x = lane * side;
        quad(
          ink,
          0.42,
          [x - 0.23, -32],
          [x + 0.23, -32],
          [x + 0.23, 8],
          [x - 0.23, 8],
        );
        quad(
          gold,
          0.88,
          [x - 0.1, -32],
          [x + 0.1, -32],
          [x + 0.1, 8],
          [x - 0.1, 8],
        );
        for (let j = -31; j <= 6; j += 2) {
          const u = x + side * 0.34,
            v = u + side * 0.5;
          quad(
            cream,
            0.66,
            [u, j],
            [v, j - 0.34],
            [v, j + 0.14],
            [u, j + 0.48],
          );
        }
      }
      for (const y of [-26, -14, -9, -7.9, 3, 4.1]) {
        const x = side * 1.24;
        quad(ink, 0.58, [0, y + 0.66], [x, y], [x, y + 0.6], [0, y + 1.26]);
        quad(
          gold,
          0.97,
          [0, y + 0.72],
          [x, y + 0.06],
          [x, y + 0.39],
          [0, y + 1.05],
        );
      }
    }
    return;
  }
  if (night) {
    // Wide rays leave clear sand for enemy tells, pickups and race pads.
    for (let i = 0; i < 24; i++) {
      const a = (tau * i) / 24;
      const ray = (r, d) => [
        cos(a) * r - sin(a) * d,
        z + sin(a) * r + cos(a) * d,
      ];
      const color = cos(a) > 0 ? right : left;
      quad(
        0x291763,
        0.45,
        ray(4, -0.23),
        ray(4, 0.23),
        ray(14, 0.94),
        ray(14, -0.94),
        0.1,
      );
      quad(
        color,
        0.48,
        ray(4, -0.045),
        ray(4, 0.045),
        ray(14, 0.12),
        ray(14, -0.12),
        0.02,
      );
      arc(color, 0.52, 8.5, 0.09, a, a + 0.21, 4);
      arc(color, 0.44, 8.7, 0.26, a, a + 0.07, 2);
    }
  }
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8;
    arc(
      night ? (cos(a + 0.4) > 0 ? right : left) : cream,
      0.84,
      3.24,
      0.12,
      a + 0.04,
      a + 0.74,
      9,
    );
    arc(j % 2 ? right : left, 0.7, 3.45, 0.23, a + 0.04, a + 0.21, 3);
  }
  for (let i = 0; i < 11; i++) {
    const a = (PI * (i + 0.5)) / 11;
    arc(
      i % 2 ? right : night ? left : gold,
      0.8,
      1.9,
      i % 2 ? 0.62 : 0.98,
      a - 0.048,
      a + 0.048,
      2,
    );
  }
  for (let j = 0; j < 28; j++) {
    const a = (PI * j) / 28,
      b = (PI * (j + 1)) / 28;
    quad(
      right,
      0.86,
      [1.56 * cos(a), z],
      [1.56 * cos(b), z],
      [1.56 * cos(b), z + 1.56 * sin(b)],
      [1.56 * cos(a), z + 1.56 * sin(a)],
    );
  }
  for (let j = 0; j < 3; j++) {
    const span = 2.54 - j * 0.41;
    const wave = (x, h) => [x, z - 0.46 - j * 0.66 + 0.21 * sin(x * 2.3) + h];
    for (let k = 0; k < 30; k++) {
      const a = span * ((2 * k) / 30 - 1),
        b = span * ((2 * (k + 1)) / 30 - 1);
      quad(
        j === 1 ? cream : left,
        0.85,
        wave(a, 0),
        wave(b, 0),
        wave(b, -0.32),
        wave(a, -0.32),
      );
    }
  }
  if (!night) {
    for (const side of [-1, 1]) {
      for (const width of [5.2, 15.5]) {
        const x = side * width;
        quad(cream, 0.7, [x, -25], [x + 0.13, -25], [x + 0.13, 7], [x, 7]);
        for (const j of [-25, 6.84]) {
          quad(
            cream,
            0.7,
            [x, j],
            [x + side * 4, j],
            [x + side * 4, j + 0.16],
            [x, j + 0.16],
          );
        }
      }
      for (let i = 0; i < 12; i++) {
        const x = side * (4.1 + i * 0.75);
        quad(
          i % 2 ? blue : coral,
          0.73,
          [x, z - 0.3],
          [x + 0.22, z - 0.3],
          [x + 0.52, z + 0.3],
          [x + 0.3, z + 0.3],
        );
      }
    }
  }
}

// Work in the same local coordinates as each walkable platform. No separate
// prop positions, route data, shadow casters or collision primitives.
function trim(art, quad, arena, solid, meters) {
  const { x, z, hx, hz, y1: h, cs, sn } = solid;
  const color = arena === 2 ? (x > 0 ? pink : cyan) : x > 0 ? blue : coral;
  function point(a, b, y) {
    return [x + a * cs + b * sn, y, z + b * cs - a * sn];
  }
  for (let side = 0; side < 4; side++) {
    const end = side % 2 === 1,
      sign = side < 2 ? 1 : -1;
    const width = end ? hz : hx;
    const p = (u, v, d = 0) =>
      end
        ? point(sign * (hx + d), -sign * u, v)
        : point(sign * u, sign * (hz + d), v);
    const foot = (a, d) => {
      const [px, , pz] = p(a, 0, d);
      return [px, pz];
    };
    const wash = (tint, alpha, distance) =>
      quad(
        tint,
        alpha,
        foot(-width, -0.08),
        foot(width, -0.08),
        foot(width + distance, distance),
        foot(-width - distance, distance),
        0,
      );
    wash(0x0f192b, 0.68, 0.61);

    function stripe(tint, u, v, w, height, slant = 0, light = 1, d = 0.009) {
      return art.face(
        tint,
        p(u, v, d),
        p(u + w, v, d),
        p(u + w + slant, v + height, d),
        p(u + slant, v + height, d),
        light,
      );
    }
    if (hx < 1) {
      // Timber braces and straps on the small beach crates.
      for (const s of [-1, 1]) {
        stripe(ink, s * 0.39 - 0.035, 0, 0.07, 1, 0, 0.75, 0.003);
        stripe(0xecbd84, -0.31, 0.46 + s * 0.33, 0.1, 0.09, 0.51, 0.84, 0.004);
      }
      stripe(0xecbd84, -0.32, 0.12, 0.1, 0.76, 0.54, 0.84, 0.004);
    } else if (arena === 0) {
      // Diagonal racing livery on both sides of the rescue cross.
      const size = h - 0.48;
      for (const s of [-1, 1]) {
        const edge = (width - 0.31) * s;
        stripe(cream, edge, 0.25, s * 0.14, size, -0.48 * s, 0.92);
        stripe(gold, edge - 0.23 * s, 0.25, s * 0.12, size, -0.48 * s, 0.95);
      }
      if (end) {
        stripe(color, -0.45, h * 0.5 - 0.29, 0.9, 0.58);
        stripe(cream, -0.1, h * 0.5 - 0.26, 0.2, 0.52, 0, 1.1, 0.017);
        stripe(cream, -0.27, h * 0.5 - 0.1, 0.54, 0.2, 0, 1.1, 0.017);
      } else {
        stripe(cream, -0.36, h * 0.5 - 0.104, 0.72, 0.208, 0, 1.06, 0.029);
        stripe(cream, -0.104, h * 0.5 - 0.36, 0.208, 0.72, 0, 1.06, 0.029);
      }
      stripe(cream, -width, h - 0.17, 2 * width, 0.12, 0, 0.79);
      stripe(color, -width, 0.1, 2 * width, 0.07);
    } else if (arena === 1) {
      if (end) {
        for (let j = 0; j < 7; j++) {
          stripe(ink, -1.37 + j * 0.36, 0.02, 0.18, 0.235, 0.14);
          stripe(gold, -1.37 + j * 0.36, h - 0.225, 0.18, 0.2, 0.14);
        }
        for (const s of [-1, 1]) {
          stripe(0xabac9e, s * 0.38 - 0.025, 0.33, 0.05, h - 0.68, 0, 0.7);
          stripe(cream, s * 0.38 - 0.1, h * 0.41, 0.2, 0.065);
        }
      } else {
        // Shipping mark, manifest tabs and hazard corners.
        const scale = h > 2 ? 1 : 0.55;
        stripe(ink, -scale * 1.15, h * 0.28, scale * 2.3, h * 0.44);
        for (let j = 0; j < 3; j++) {
          const u = (j * 0.59 - 0.77) * scale;
          stripe(
            j === 2 ? gold : cream,
            u,
            h * 0.34,
            0.31 * scale,
            0.16 * h,
            0.28 * scale,
            0.75,
            0.017,
          );
          stripe(
            j === 2 ? gold : cream,
            u + 0.28 * scale,
            h * 0.5,
            0.31 * scale,
            0.16 * h,
            -0.28 * scale,
            0.75,
            0.017,
          );
        }
        for (const s of [-1, 1]) {
          stripe(gold, width * s, h - 0.145, -s * 0.59, 0.12);
          for (let j = 0; j < 3; j++)
            stripe(
              cream,
              (width - 0.25) * s,
              0.3 + j * 0.1,
              -s * (j === 2 ? 0.23 : 0.4),
              0.05,
              0,
              0.6,
            );
        }
      }
    } else {
      wash(color, 0.29, 1.6);
      for (const s of [-1, 1]) {
        for (let j = 0; j < 7; j++) {
          const phase = j * 0.72 + x * 0.46 + z;
          const base = 0.29;
          const first = stripe(
            color,
            (0.89 + j * 0.137) * s,
            base,
            s * 0.093,
            h - 0.61,
            0,
            1.75,
          );
          meters.push({ first, phase, base, range: h - 0.61 });
        }
      }
    }
  }
  if (hx < 1) return;
  // Rooftop takeoff chevrons point down the long edge of the deck.
  for (const direction of [-1, 1]) {
    for (const s of [-1, 1]) {
      const at = (u, v) => point(direction * u, s * v, h + 0.018);
      art.face(
        arena === 2 ? color : cream,
        at(0.35, 0),
        at(0.8, 0),
        at(1.27, 0.78),
        at(0.82, 0.78),
        arena === 2 ? 1.6 : 0.85,
      );
    }
  }
}

// Suspension cables hug the outer edges of the course. Only the cloth
// tips move, leaving the skyline and central flight path open.
function pennants(art, arena, flags, anchors) {
  const colors =
    arena === 0 ? [coral, cream, gold, blue] : [gold, ink, cream, coral];
  for (let i = 0; i + 1 < anchors.length; i += 2) {
    const start = anchors[i],
      end = anchors[i + 1];
    const edge = (a, y = 0) => [
      start.x + (end.x - start.x) * a,
      start.y + (end.y - start.y) * a - 4.4 * a * (1 - a) + y,
      start.z + (end.z - start.z) * a,
    ];
    for (let j = 0; j < 18; j++) {
      const a = j / 18,
        b = (j + 1) / 18,
        c = (a + b) * 0.5;
      art.face(ink, edge(a), edge(b), edge(b, 0.043), edge(a, 0.043));
      const [x, y, z] = edge(c, -0.82);
      const first = art.face(
        colors[j % 4],
        edge(a + 0.006),
        edge(b - 0.006),
        [x, y, z],
        null,
        0.89,
      );
      flags.push({ first, x, y, z });
    }
  }
}

export function buildFestival(parent, art, arena, solids, beachfront) {
  const { quad, finish } = court(parent);
  const meters = [],
    flags = [];
  markings(quad, arena);
  for (const solid of solids) {
    if (solid.platform) trim(art, quad, arena, solid, meters);
  }
  if (arena !== 2) pennants(art, arena, flags, beachfront);
  finish();
  // All moving vertices are at the end of the coast mesh. Upload only this
  // segment and reuse its range descriptor, including on skipped renders.
  const animated = flags.length ? flags : meters;
  if (!animated.length) return () => {};
  const start = animated[0].first * 3;
  const end = (animated.at(-1).first + (flags.length ? 3 : 4)) * 3;
  const update = { start, count: end - start };
  return (position, t) => {
    for (const { first, x, y, z } of flags) {
      const gust = sin(t * 3 + x * 0.82);
      position.setXYZ(
        first + 2,
        x + 0.21 + 0.17 * gust,
        y + 0.08 * gust,
        z + 0.17 + 0.16 * sin(t * 4 + x),
      );
    }
    for (const { first, base, phase, range } of meters) {
      const height =
        base +
        range *
          (0.52 + 0.28 * sin(t * 4 + phase) + 0.17 * sin(t * 8 - phase * 2));
      position.setY(first + 2, height);
      position.setY(first + 3, height);
    }
    position.updateRanges[0] = update;
    position.needsUpdate = true;
  };
}
