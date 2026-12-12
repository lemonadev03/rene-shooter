import * as THREE from "three";
import { buildFestival } from "./festival.js";

// The offshore scenery is painted with baked face colours. Build directly into
// one indexed buffer per independently moving part, with no lights, shadows,
// texture requests or depth prepass. All three worlds share the same shader.
const paint = new THREE.MeshBasicMaterial({
  vertexColors: true,
  color: new THREE.Color(4, 4, 4),
  side: THREE.DoubleSide,
});
const tau = 2 * Math.PI;
const { sin, cos } = Math;

function mural(parent, name) {
  const xyz = [],
    colors = [],
    indices = [];
  const color = new THREE.Color();
  function face(hex, a, b, c, d, light = 1) {
    const n = xyz.length / 3;
    color.setHex(hex).multiplyScalar(Math.min(4, light) * 16383);
    for (const p of d ? [a, b, c, d] : [a, b, c]) {
      xyz.push(...p);
      colors.push(color.r, color.g, color.b);
    }
    indices.push(n, n + 1, n + 2);
    if (d) indices.push(n, n + 2, n + 3);
    return n;
  }
  // A box with a lit top, shaded sides and a bottom when seen from below.
  function box(hex, x, y, z, w, h, d, light = 1) {
    const l = x - w / 2,
      r = x + w / 2,
      f = z - d / 2,
      b = z + d / 2,
      t = y + h;
    const a = [l, y, f],
      c = [r, y, f],
      e = [r, y, b],
      g = [l, y, b];
    const u = [l, t, f],
      v = [r, t, f],
      s = [r, t, b],
      q = [l, t, b];
    face(hex, a, c, v, u, light);
    face(hex, c, e, s, v, light * 0.52);
    face(hex, e, g, q, s, light * 0.74);
    face(hex, g, a, u, q, light * 0.65);
    face(hex, u, v, s, q, light * 1.25);
    if (y > 0) face(hex, a, c, e, g, light * 0.4);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute(
      "color",
      new THREE.Uint16BufferAttribute(colors, 3, true),
    );
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.name = name;
    mesh.userData.excludeFromAO = true;
    parent.add(mesh);
    return mesh;
  }
  return { face, box, finish };
}

// Folded ridgelines close the dry side of the island, even from a jump.
// The low seaward skyline leaves a clean silhouette behind the monsters.
function ridge(art, arena) {
  const shades = [
    [0x86bed0, 0x478897, 0x2c7375],
    [0xc4787a, 0x884966, 0x513a58],
    [0x6b4282, 0x33276d, 0x181640],
  ][arena];
  for (let layer = 0; layer < 2; layer++) {
    const radius = layer ? 115 : 175;
    let last, foot;
    for (let i = 0; i <= 160; i++) {
      const a = (i * tau) / 160,
        x = sin(a),
        z = cos(a);
      const h =
        0.48 +
        0.18 * sin(9 * a + layer * 2) +
        0.16 * cos(15 * a) +
        0.11 * sin(43 * a + layer) +
        0.05 * sin(72 * a);
      const depth = radius * (1 + 0.04 * sin(a * 18));
      const height =
        radius *
        (0.025 +
          (0.35 - 0.23 * THREE.MathUtils.smoothstep(z, 0.41, 0.68)) * h) *
        (layer ? 0.64 : 1);
      const top = [x * depth, height, z * depth],
        base = [x * (depth - 15), -6, z * (depth - 15)];
      if (last) {
        art.face(
          shades[layer],
          foot,
          last,
          top,
          null,
          0.8 + 0.22 * sin(i * 23),
        );
        art.face(
          shades[layer + 1],
          foot,
          top,
          base,
          null,
          0.89 + 0.14 * sin(i * 7),
        );
      }
      last = top;
      foot = base;
    }
  }
}

// Swept tropical columns, with overhanging ridges and leafy crowns. Rings
// vary in radius and axis, so the silhouettes change with the player's view.
function karst(art, x, z, r, h, seed) {
  const count = 13;
  let last;
  for (const [e, width, tint] of [
    [-2, 1.22, 0x224d60],
    [0.2 * h, 0.92, 0x416e79],
    [0.64 * h, 0.8, 0x407886],
    [0.8 * h, 0.78, 0x137957],
    [0.91 * h, 0.6, 0x38ad54],
    [h, 0.3, 0x75bf47],
    [h * 1.04, 0, 0xa1d855],
  ]) {
    const next = [];
    for (let j = 0; j < count; j++) {
      const a = (tau * j) / count,
        s =
          r * width * (1 + 0.13 * sin(a * 4 + seed) + 0.09 * sin(a * 6 + seed));
      next.push([
        x + s * cos(a) + e * 0.13 * sin(seed),
        e + width * h * 0.086 * sin(3 * a + seed + e * 0.13),
        z + s * sin(a),
      ]);
    }
    if (last)
      for (let j = 0; j < count; j++) {
        const k = (j + 1) % count;
        art.face(
          tint,
          last[j],
          last[k],
          next[k],
          next[j],
          0.96 +
            0.27 * cos((tau * j) / count) +
            0.24 * sin(seed + j * 29 + e * 0.1),
        );
      }
    last = next;
  }
}
// Tiny wind-bent palms on the ridges break up the rock silhouette.
function palm(art, x, y, z, h, seed) {
  const tip = [x + h * 0.21 * sin(seed), y + h, z];
  art.face(
    0x3d4235,
    [x - 0.14, y, z],
    [x + 0.14, y, z],
    [tip[0] + 0.09, tip[1], z],
    [tip[0] - 0.09, tip[1], z],
  );
  for (let i = 0; i < 9; i++) {
    const a = seed + (tau * i) / 9,
      r = h * (0.44 + 0.12 * sin(9 * i));
    const height = tip[1] + 0.21 * r + 0.11 * h * cos(i * 5);
    const mid = [tip[0] + 0.54 * r * cos(a), height, z + 0.54 * r * sin(a)];
    const base = [mid[0], height - 0.2 * r, mid[2]];
    const end = [tip[0] + r * cos(a), height - r * 0.4, z + r * sin(a)];
    art.face(i % 2 ? 0x096848 : 0x20a443, tip, mid, end, base);
  }
}
function falls(art, parent) {
  for (const [x, z, r, h] of [
    [59, 80, 19, 31],
    [36, 88, 18, 25],
    [23, 87, 11, 12],
    [79, 71, 15, 18],
    [68, 62, 7, 9],
    [46, 76, 9, 20],
    [-80, 73, 23, 26],
    [-55, 84, 18, 15],
    [-77, 58, 8, 10],
    [104, 5, 20, 19],
    [-107, -28, 23, 22],
    [21, -88, 24, 26],
    [49, -99, 18, 38],
    [-44, -87, 18, 19],
  ]) {
    const seed = x * 0.3;
    karst(art, x, z, r, h, seed);
    for (let k = -1; k <= 1; k++)
      palm(
        art,
        x + h * 0.13 * sin(seed) + k * r * 0.31,
        h * 0.88,
        z,
        h * 0.32 + sin(k + seed) * 1.3,
        seed + k * 8,
      );
  }
  for (let i = 0; i < 25; i++) {
    const x = 18 + i * 2.6,
      z = 68 + sin(i) * 5;
    if (x < 37 || x > 50)
      karst(art, x, z, 3 + sin(i * 56), 6 + 3 * cos(i * 32), i);
  }
  // The lip bends out from the cliff, then drops into spray at sea level.
  for (let i = 0; i < 16; i++) {
    const x = 39 + i * 0.57,
      front = 66 + sin(i * 7) * 0.18;
    const h = 18.5 + 0.45 * sin(i * 0.2);
    art.face(
      i % 4 === 1 ? 0xb3fbff : 0x45c9ea,
      [x, h, 76],
      [x + 0.59, h, 76],
      [x + 0.59, h - 0.96, front],
      [x, h - 0.96, front],
      1.2,
    );
    art.face(
      [0x5debff, 0xb6fbff, 0x4ccae7, 0x94f9fe][i % 4],
      [x, h - 0.96, front],
      [x + 0.59, h - 0.96, front],
      [x + 0.59, 0, front - 1],
      [x, 0, front - 1],
      1.25,
    );
    const height = 0.65 + 1.3 * Math.abs(sin(i * 4));
    art.face(
      0xe5ffff,
      [x - 1.5, 0, 63],
      [x + 1.5, 0, 63],
      [x + 0.5, height, 64],
      [x - 0.2, height, 64],
      1.4,
    );
  }
  const ribbons = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.7, 2.6, 3),
      side: THREE.DoubleSide,
    }),
    54,
  );
  ribbons.name = "Waterfall foam";
  ribbons.frustumCulled = false;
  ribbons.userData.excludeFromAO = true;
  ribbons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(ribbons);
  const matrix = new THREE.Matrix4();
  return (t) => {
    for (let j = 0; j < ribbons.count; j++) {
      const age = (j * 0.618 + t * 0.79) % 1;
      const x = 39.1 + ((j * 31) % 89) * 0.1,
        y = 17.6 - age * age * 17;
      matrix
        .makeScale(0.08 + 0.06 * sin(j), 0.2 + age * 1.8, 1)
        .setPosition(x, y, 65.6 - age * age);
      ribbons.setMatrixAt(j, matrix);
    }
    ribbons.instanceMatrix.needsUpdate = true;
  };
}

function balloon(parent, x, y, z, scale, tints) {
  const art = mural(parent, "Striped balloon");
  let previous;
  for (const [r, h] of [
    [0.8, 2],
    [1.1, 3.1],
    [3.5, 6.4],
    [4.5, 9.4],
    [4.3, 11.5],
    [3.6, 13.1],
    [2.2, 14.3],
    [0, 14.8],
  ]) {
    const next = [];
    for (let j = 0; j < 24; j++) {
      const a = (j * tau) / 24;
      const width = j % 2 ? r : r * 0.965;
      next.push([width * cos(a), h, width * sin(a)]);
    }
    if (previous)
      for (let j = 0; j < 24; j++) {
        const k = (j + 1) % 24;
        const tint =
          h === 3.1 ? 0x652943 : tints[Math.floor(j / 2) % tints.length];
        art.face(
          tint,
          previous[j],
          previous[k],
          next[k],
          next[j],
          (0.92 + 0.28 * cos((j * tau) / 24)) * (j % 2 ? 0.86 : 1.1),
        );
      }
    previous = next;
  }
  art.box(0xab633a, 0, 0, 0, 1.45, 0.96, 1.45);
  art.box(0x3b2941, 0, 0.9, 0, 1.6, 0.19, 1.6);
  for (const side of [-1, 1])
    art.box(0x241829, side * 0.61, 0.9, 0, 0.09, 1.25, 0.09);
  const mesh = art.finish();
  mesh.scale.setScalar(scale);
  return (t) => {
    mesh.position.set(
      x + sin(t * 0.088 + z) * 5,
      y + sin(t * 0.43 + x) * 1.4,
      z,
    );
    mesh.rotation.z = 0.04 * sin(t * 0.5 + z);
  };
}

// One flock, one draw. Reuse the two wing transforms across frames.
function gulls(parent, day) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        0, 0, -0.18, 0.57, 0.31, -0.12, 1.31, 0.04, 0.15, 0.55, 0.12, 0.18, 0,
        0, 0.14,
      ],
      3,
    ),
  );
  geo.setIndex([0, 1, 3, 1, 2, 3, 0, 3, 4]);
  const wings = new THREE.InstancedMesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: day ? 0x224257 : 0x3c1b39,
      side: THREE.DoubleSide,
    }),
    26,
  );
  wings.name = "Seabirds";
  wings.userData.excludeFromAO = true;
  wings.frustumCulled = false;
  wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(wings);
  const transform = new THREE.Matrix4();
  const rotation = new THREE.Matrix4();
  return (t) => {
    for (let i = 0; i < 13; i++) {
      const phase = t * 0.114 + i * 0.076;
      const x = sin(phase - 0.64) * 65;
      const z = cos(phase - 0.64) * 17 + 42 + sin(i * 5) * 8;
      const y = 14 + 5 * sin(i * 2.3) + sin(i * 0.73 + t * 0.9);
      const flap = sin(i * 3 + t * 6) * 0.45;
      for (let j = 0; j < 2; j++) {
        transform.makeRotationY(0.4 + 0.66 * sin(phase));
        rotation.makeRotationZ(j ? -flap : flap);
        transform.multiply(rotation);
        if (j) transform.multiply(rotation.makeRotationY(Math.PI));
        transform.setPosition(x, y, z);
        wings.setMatrixAt(i * 2 + j, transform);
      }
    }
    wings.instanceMatrix.needsUpdate = true;
  };
}

function yacht(parent, x, z, scale, accent, trim, phase) {
  const art = mural(parent, "Catamaran");
  const linen = 0xfff6de;
  for (const side of [-1, 1]) {
    const dz = side * 1.1;
    art.box(0x14416a, 0, -0.5, dz, 6.3, 0.94, 0.65);
    art.box(linen, 0, 0.4, dz, 6.5, 0.39, 0.68);
    art.face(linen, [3, 0.7, dz], [4.5, 0.96, dz], [3, 0, dz]);
  }
  art.box(0xffba45, 0.2, 0.51, 0, 4.5, 0.23, 2.4);
  art.box(0x2e304a, 0.94, 0.67, 0, 0.11, 9.8, 0.11);
  for (let j = 0; j < 6; j++) {
    const sail = (n) => [
      0.84 - (6 - n) * 0.72,
      1 + n * 1.52,
      -0.55 * sin((Math.PI * n) / 6),
    ];
    art.face(
      [trim, accent, linen, accent, accent, trim][j],
      [0.85, 1 + j * 1.52, 0],
      sail(j),
      sail(j + 1),
      [0.85, 1 + (j + 1) * 1.52, 0],
      1.4,
    );
  }
  art.face(trim, [1.12, 1.4, 0], [3.94, 1, 0], [1.12, 8.4, 0], null, 1.5);
  art.face(accent, [1, 10.5, 0], [-0.62, 10, 0], [1, 9.7, 0], null, 1.35);
  const mesh = art.finish();
  mesh.scale.setScalar(scale);
  return (t) => {
    mesh.position.set(
      x + sin(t * 0.055 + z) * 12,
      0.13 * sin(t * 1.45 + phase),
      z,
    );
    mesh.rotation.y = sin(t * 0.115 + z) * 0.34;
    mesh.rotation.z = sin(t * 1.4 + phase) * 0.045;
  };
}

// Rows of windows and trim are flat faces, all part of the skyline buffer.
function skyline(art, night) {
  const dark = night ? 0x121336 : 0x432f52;
  const trim = night
    ? [0xff369d, 0x00eeff, 0xffb039, 0x8255ff]
    : [0xff7d32, 0xffbe66];
  for (let i = 0; i < 62; i++) {
    const a = (tau * i) / 62,
      dx = Math.abs(cos(a)) >= Math.abs(sin(a)) ? Math.sign(cos(a)) : 0,
      dz = dx ? 0 : -Math.sign(sin(a));
    const radius = 95 + 9 * sin(i * 2.5);
    const x = radius * sin(a),
      z = radius * cos(a);
    const h =
      (20 + 10 * sin(i * 5.6) + 9 * cos(i * 2.4)) * (cos(a) > 0.57 ? 0.44 : 1);
    const r = 3.8 + sin(i * 6.14);
    const accent = trim[i % trim.length];
    art.box(dark, x, -4, z, 2 * r, h + 4, 2 * r);
    art.box(dark, x, h - 0.3, z, 1.6 * r, 1.6, 1.6 * r);
    if (i % 3 === 1) art.box(accent, x, h + 1.3, z, 0.19, 4, 0.19, 2);
    if (night || i % 3 === 0)
      art.box(accent, x, h - 0.74, z, 2 * r + 0.12, 0.44, 2 * r + 0.12, 3.6);
    if (night && i % 2 === 1)
      art.box(accent, x + r * 0.8, -0.1, z, 0.2, h, 2 * r + 0.22, 2.2);
    // Paint windows on the face nearest the lagoon.
    const front = r + 0.035;
    const px = x + front * dz,
      pz = z - front * dx;
    for (let row = 0; row < Math.floor(h / 2.5); row++) {
      const y = 1 + row * 2.4;
      for (let col = -2; col <= 2; col++) {
        if (sin(i + col * 14 + row * 6.8) < -0.3) continue;
        const xx = px + col * dx,
          zz = pz + col * dz;
        art.face(
          accent,
          [xx, y, zz],
          [xx + dx * 0.66, y, zz + dz * 0.66],
          [xx + dx * 0.66, y + 0.73, zz + dz * 0.66],
          [xx, y + 0.73, zz],
          1.9,
        );
      }
    }
  }
}

function freighter(parent) {
  const art = mural(parent, "Freighter");
  const navy = 0x142341,
    red = 0xf34b3b,
    white = 0xffeacc;
  const stripes = [red, 0xffae28, 0x0b8899, 0x5265c4, white];
  const bow = [
    [-39, 8],
    [-31, 6],
    [-26, 5],
    [32, 5],
    [35, 5.8],
  ];
  for (let i = 1; i < bow.length; i++) {
    const [x1, y1] = bow[i - 1],
      [x2, y2] = bow[i];
    for (const s of [-1, 1]) {
      const za = s * (i === 1 ? 0 : 6),
        zb = s * 6;
      art.face(
        navy,
        [x1, y1, za],
        [x2, y2, zb],
        [x2, 1.4, zb],
        [i === 1 ? x1 + 3 : x1, 1.4, za],
      );
      art.face(
        red,
        [i === 1 ? x1 + 3 : x1, 1.4, za],
        [x2, 1.4, zb],
        [x2, -2, zb],
        [i === 1 ? x1 + 5 : x1, -2, za],
      );
      art.face(
        white,
        [x1, y1, za + s * 0.05],
        [x2, y2, zb + s * 0.05],
        [x2, y2 - 0.2, zb + s * 0.05],
        [x1, y1 - 0.2, za + s * 0.05],
      );
      art.face(navy, [x1, y1, za], [x2, y2, zb], [x2, y2, 0], [x1, y1, 0]);
    }
  }
  art.box(navy, 34, 0, 0, 2, 5.65, 11.98);
  for (let i = 0; i < 9; i++) {
    const count = [2, 3, 4, 4, 3, 2, 4, 3, 2][i];
    for (let j = 0; j < count; j++) {
      const tint = stripes[(i * 3 + j) % 5],
        x = -26 + i * 5.18,
        y = 5.15 + j * 2.55;
      art.box(tint, x, y, 0, 5.02, 2.42, 10.8, 0.84);
      // Shaded ribs break up the long, sun-facing stacks.
      for (let k = -3; k <= 3; k++) {
        const edge = x + k * 0.69;
        art.face(
          tint,
          [edge, y + 0.1, -5.45],
          [edge + 0.14, y + 0.1, -5.45],
          [edge + 0.14, y + 2.33, -5.45],
          [edge, y + 2.33, -5.45],
          0.39,
        );
      }
      art.box(white, x, y + 2.36, -5.4, 5.02, 0.08, 0.1);
    }
  }
  // Bridge wings, panoramic bridge windows, twin stacks and radar mast.
  art.box(white, 22, 5, 0, 8, 12, 10);
  art.box(red, 29.6, 5, 0, 4, 14, 4);
  art.box(navy, 29.6, 18, 0, 4.1, 1.5, 4.1);
  art.box(white, 22, 16.5, 0, 12, 3.6, 13);
  for (let i = 0; i < 8; i++)
    art.box(
      i % 3 === 1 ? 0xffc253 : navy,
      17.08 + i * 1.4,
      17.7,
      -6.58,
      1.1,
      1.4,
      0.24,
      1.8,
    );
  art.box(navy, 22, 19.72, 0, 12.6, 0.42, 13.6);
  art.box(white, 21, 20, 0, 0.27, 7, 0.27);
  art.box(white, 21, 24, 0, 5, 0.22, 0.34);
  art.box(red, 21, 26.7, 0, 0.63, 0.63, 0.63, 4);
  for (let i = 0; i < 6; i++)
    art.box(navy, 19 + i * 1.15, 12.65, -5.1, 0.66, 1, 0.3);
  for (let i = 0; i < 19; i++)
    art.box(0xffbd59, -30 + i * 3.5, 4.15, -6.04, 0.53, 0.3, 0.12, 3);
  const ship = art.finish();
  return (t) => {
    ship.position.set(-31 + sin(t * 0.043) * 4, sin(t * 0.75) * 0.19, 78);
    ship.rotation.y = 0.25;
    ship.rotation.z = sin(t * 0.45) * 0.008;
  };
}

function hoist(parent, x, z, yaw) {
  const art = mural(parent, "Dock hoist");
  art.box(0xf14324, 0, -2.7, 0, 6, 2.6, 2.4);
  art.box(0xffc33a, 0, -0.1, 0, 6.4, 0.35, 2.56);
  for (let i = -3; i <= 3; i++)
    art.box(0xa8272c, i * 0.78, -2.44, -1.2, 0.18, 2, 0.26);
  const load = art.finish();
  const cable = mural(parent, "Hoist cables");
  for (const side of [-1, 1])
    cable.box(0x18253f, side * 2.4, 0, 0, 0.1, 1, 0.1);
  const lines = cable.finish();
  lines.rotation.y = yaw;
  load.rotation.y = yaw;
  return (t) => {
    const u = t * 0.42 + x;
    const travel = 13 + 4 * sin(u);
    const h = 10 + 5 * cos(2 * u);
    load.position.set(x + cos(yaw) * travel, h, z - sin(yaw) * travel);
    lines.position.copy(load.position);
    lines.scale.y = 20 - h;
  };
}

function boardwalk(art) {
  // The two piers flank the boss lane. Chasing bulbs follow a rollercoaster.
  for (const side of [-1, 1]) {
    const block = side > 0 ? 0x00cbee : 0xf32493;
    const z = side > 0 ? 68 : 78;
    let previous;
    for (let i = 0; i < 74; i++) {
      const x = side * (16 + i * 1.24),
        y = 8 + 4.4 * cos(i * 0.21) + 1.6 * sin(i * 0.57);
      const p = [x, y, z];
      if (previous) {
        const [ox, oy] = previous;
        art.face(block, previous, p, [x, y + 0.53, z], [ox, oy + 0.53, z], 4);
        art.face(
          0xffca4c,
          [ox, oy - 1, z],
          [x, y - 1, z],
          [x, y - 0.78, z],
          [ox, oy - 0.78, z],
          3,
        );
      }
      if (i % 4 === 0) art.box(0x2f1a57, x, -2, z, 0.5, y + 2, 0.6);
      previous = p;
    }
    art.box(0x271a4b, side * 62, -1, z, 94, 2.6, 6);
    art.box(block, side * 62, 0.9, z, 94, 0.38, 6.4, 3);
  }
}

// A festival of floating, expanding starbursts. Each spark is a short line
// with a ballistic arc. A single persistent dynamic buffer holds all trails.
function festival(parent) {
  const sparks = 48,
    count = sparks * 5;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(
    new Float32Array(6 * count),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(6 * count), 3);
  const launches = [
    [56, 26, 69, 0xff5e91],
    [-63, 24, 57, 0x55ffff],
    [7, 18, 92, 0xffbd40],
    [-19, 26, -64, 0xe952ff],
    [37, 30, -74, 0xff9a2c],
  ];
  for (let j = 0; j < launches.length; j++) {
    const c = new THREE.Color(launches[j][3]);
    for (let i = 0; i < sparks; i++) {
      const k = 2 * (j * sparks + i);
      colors.setXYZ(k, c.r * 0.36, c.g * 0.36, c.b * 0.36);
      colors.setXYZ(k + 1, 4 * c.r, 4 * c.g, 4 * c.b);
    }
  }
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", colors);
  const light = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  light.name = "Festival lights";
  light.frustumCulled = false;
  light.userData.excludeFromAO = true;
  parent.add(light);
  return (t) => {
    for (let j = 0; j < launches.length; j++) {
      const [x, y, z] = launches[j];
      const age = (t + j * 2.76) % 4.7;
      for (let i = 0; i < sparks; i++) {
        const pulse = age / (1.78 + 0.43 * sin(i * 37));
        const a = i * 2.4,
          speed = 8.2 + 2.2 * sin(73 * i);
        const r = speed * (2 * pulse - pulse * pulse);
        const dx = cos(a),
          dy = sin(a);
        const length = pulse >= 1 ? 0 : 1.9 * (1 - pulse * pulse);
        const k = 2 * (j * sparks + i);
        const px = x + r * dx,
          py = y + r * dy - 5 * pulse * pulse;
        position.setXYZ(k, px - length * dx, py - length * (dy - pulse), z);
        position.setXYZ(k + 1, px, py, z);
      }
    }
    position.needsUpdate = true;
  };
}

export function buildHorizon(
  group,
  index,
  drift = [0, 0, 0],
  solids = [],
  beachfront = [],
) {
  const art = mural(group, "Distant coastline");
  const actors = [];
  ridge(art, index);
  if (index === 0) {
    actors.push(
      falls(art, group),
      balloon(
        group,
        -52,
        25,
        66,
        1.17,
        [0xff4a34, 0xffd953, 0xf62664, 0xfff2cd],
      ),
      balloon(group, -40, 18, 95, 0.76, [0xff524b, 0xffffff, 0x0ac5d8]),
      balloon(group, -12, 29, -78, 1.3, [0x3684ff, 0xffefad, 0xf44e53]),
      yacht(group, -46, 43, 1.1, 0xff355a, 0xffda24, drift[0]),
      yacht(group, 18, 55, 0.93, 0x188cff, 0xff6b25, drift[1]),
      yacht(group, 66, 42, 1.19, 0xf02460, 0x06cae8, drift[2]),
      gulls(group, true),
    );
  } else if (index === 1) {
    skyline(art, false);
    actors.push(
      freighter(group),
      hoist(group, 27, 45, 0.05),
      hoist(group, -54, 49, -0.56),
      gulls(group, false),
    );
  } else {
    skyline(art, true);
    boardwalk(art);
    actors.push(festival(group));
  }
  const animateFestival = buildFestival(group, art, index, solids, beachfront);
  const position = art.finish().geometry.attributes.position;
  position.setUsage(THREE.DynamicDrawUsage);
  actors.push((t) => animateFestival(position, t));
  const animate = (t) => {
    for (const update of actors) update(t);
  };
  animate(0);
  return animate;
}
