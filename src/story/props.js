import * as THREE from "three";
import {
  part,
  sculpt,
  turned,
  limb,
  blob,
  ball,
  block,
  drum,
  hoop,
  blend,
  glow,
  flame,
  metal,
} from "./sculpt.js";

// Things that stand in the world for the story: wayside lanterns, the
// braziers, Sinag's kettle, and the sea stack Renae looks out from.

const PI = Math.PI;
const stone = 0x8d8579;
const brass = 0xc48a3a;

/** A wayside lantern on a leaning post. `light(amount)` runs from 0 to 1. */
export function createWaysideLantern(seed) {
  const group = new THREE.Group();
  const lean = Math.sin(seed * 5.1) * 0.05;
  const wood = 0x65452f;
  group.add(
    sculpt([
      part(
        blob((v) => {
          const k = 1 + 0.16 * Math.sin(v.x * 5 + seed) * Math.cos(v.z * 4);
          v.set(v.x * 0.3 * k, Math.max(-0.2, v.y) * 0.19, v.z * 0.27 * k);
        }),
        (_x, y) => blend(0x6d665d, stone, y * 5),
        { p: [0, 0.02, 0] },
      ),
      part(
        limb(
          [
            [0, 0, 0],
            [lean * 0.5, 0.95, 0.012],
            [lean, 1.92, 0],
          ],
          [0.05, 0.042, 0.034],
          9,
          10,
        ),
        wood,
      ),
      part(
        limb(
          [
            [lean, 1.8, 0],
            [lean + 0.13, 1.93, 0],
            [lean + 0.3, 1.94, 0],
          ],
          [0.026, 0.024, 0.018],
          8,
          8,
        ),
        wood,
      ),
      part(hoop(0.048, 0.013), 0xe07b2c, {
        p: [lean * 0.8, 1.62, 0],
        r: [PI / 2, 0, 0],
      }),
    ]),
  );
  const lamp = new THREE.Group();
  lamp.position.set(lean + 0.28, 1.9, 0);
  const cage = [
    part(hoop(0.032, 0.006), brass, { p: [0, -0.02, 0] }),
    part(drum(0.02, 0.1, 0.075, 6), brass, { p: [0, -0.08, 0] }),
    part(drum(0.105, 0.105, 0.016, 6), brass, { p: [0, -0.122, 0] }),
    part(drum(0.085, 0.1, 0.032, 6), brass, { p: [0, -0.335, 0] }),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3 + PI / 6;
    cage.push(
      part(drum(0.0055, 0.0055, 0.2, 5), brass, {
        p: [Math.sin(a) * 0.09, -0.225, Math.cos(a) * 0.09],
      }),
    );
  }
  lamp.add(sculpt(cage, metal));
  const fire = flame(0.13);
  fire.position.y = -0.315;
  const halo = glow(0xffa24a, 1.5, 0.75);
  halo.position.y = -0.22;
  // A cold glint so an unlit lantern can still be found.
  const glint = glow(0xa9c6ff, 0.42, 0.5);
  glint.position.y = -0.22;
  lamp.add(fire, halo, glint);
  group.add(lamp);
  let lit = 0;
  return {
    group,
    lamp,
    light(amount) {
      lit = amount;
      fire.visible = halo.visible = lit > 0.01;
      glint.visible = lit < 0.5;
      fire.scale.setScalar(Math.max(0.01, lit));
    },
    update(t) {
      lamp.rotation.z = Math.sin(t * 1.5 + seed) * 0.05;
      halo.scale.setScalar(1.5 * lit * (1 + 0.07 * Math.sin(t * 8 + seed)));
      glint.material.opacity = 0.4 + 0.35 * Math.sin(t * 1.9 + seed);
    },
  };
}

/** The arena's fire: a bronze bowl on a carved plinth. */
export function createBrazier() {
  const group = new THREE.Group();
  const parts = [
    part(drum(0.62, 0.7, 0.14, 8), blend(stone, 0x3c3a42, 0.35), {
      p: [0, 0.07, 0],
    }),
    part(drum(0.46, 0.54, 0.14, 8), stone, { p: [0, 0.21, 0] }),
    part(
      turned([
        [0.4, 0.27],
        [0.27, 0.36],
        [0.23, 0.55],
        [0.3, 0.74],
      ]),
      (_x, y) => blend(0x7b7468, 0xa79d8d, (y - 0.27) * 2),
    ),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4;
    parts.push(
      part(block(0.05, 0.2, 0.04), blend(stone, 0x3c3a42, 0.5), {
        p: [Math.sin(a) * 0.245, 0.52, Math.cos(a) * 0.245],
        r: [0, a, 0],
      }),
    );
  }
  group.add(sculpt(parts));
  const bowl = [
    part(
      turned([
        [0.1, 0.7],
        [0.34, 0.76],
        [0.5, 0.92],
        [0.55, 1.04],
      ]),
      0xa66b33,
    ),
    part(hoop(0.545, 0.034, 40), 0xd69a48, {
      p: [0, 1.04, 0],
      r: [PI / 2, 0, 0],
    }),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    bowl.push(
      part(hoop(0.075, 0.016, 16), 0xd69a48, {
        p: [Math.sin(a) * 0.58, 0.92, Math.cos(a) * 0.58],
        r: [0, a + PI / 2, 0],
      }),
    );
  }
  group.add(sculpt(bowl, metal));
  const logs = [
    part(drum(0.49, 0.42, 0.05, 20), 0x1a1414, { p: [0, 0.97, 0] }),
  ];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    logs.push(
      part(drum(0.045, 0.055, 0.62, 8), i % 2 ? 0x4a3122 : 0x5d402c, {
        p: [Math.sin(a) * 0.13, 1.1, Math.cos(a) * 0.13],
        r: [0.78 * Math.cos(a), 0, -0.78 * Math.sin(a)],
      }),
    );
  }
  group.add(sculpt(logs));
  const fires = [
    [0, 0.92, 0, 1],
    [0.17, 0.95, 0.06, 0.62],
    [-0.15, 0.95, 0.1, 0.56],
    [0.02, 0.95, -0.17, 0.6],
  ].map(([x, y, z, size]) => {
    const fire = flame(size);
    fire.position.set(x, y, z);
    group.add(fire);
    return fire;
  });
  const halo = glow(0xff9236, 3, 0.36);
  halo.position.y = 1.35;
  group.add(halo);
  let lit = 0;
  return {
    group,
    get lit() {
      return lit;
    },
    light(amount) {
      lit = amount;
      const s = Math.max(0.01, amount);
      for (const fire of fires) {
        fire.visible = amount > 0.01;
        fire.scale.setScalar(s);
      }
      halo.visible = amount > 0.01;
    },
    update(t) {
      halo.scale.setScalar(3 * lit * (1 + 0.05 * Math.sin(t * 7.3)));
    },
  };
}

/** Sinag's stove and kettle, with a stool that has seen some mornings. */
export function createKettle() {
  const group = new THREE.Group();
  const parts = [
    part(drum(0.2, 0.17, 0.035, 14), 0x7a5234, { p: [0.62, 0.36, 0.05] }),
    part(drum(0.17, 0.2, 0.03, 18), 0x2c2f3c, { p: [0, 0.015, 0] }),
  ];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.09;
    parts.push(
      part(drum(0.017, 0.02, 0.36, 6), 0x5f3f28, {
        p: [0.62 + Math.sin(a) * 0.12, 0.18, 0.05 + Math.cos(a) * 0.12],
        r: [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14],
      }),
      part(drum(0.01, 0.01, 0.2, 6), 0x2c2f3c, {
        p: [Math.sin(a) * 0.13, 0.12, Math.cos(a) * 0.13],
      }),
    );
  }
  group.add(sculpt(parts));
  group.add(
    sculpt(
      [
        part(
          turned([
            [0.001, 0.215],
            [0.15, 0.22],
            [0.165, 0.3],
            [0.12, 0.4],
            [0.05, 0.432],
            [0.001, 0.436],
          ]),
          0x3f7f86,
        ),
        part(ball(0.02), 0xe0a34a, { p: [0, 0.452, 0] }),
        part(
          limb(
            [
              [0.13, 0.28, 0],
              [0.215, 0.34, 0],
              [0.245, 0.41, 0],
            ],
            [0.034, 0.022, 0.016],
            8,
            8,
          ),
          0x3f7f86,
        ),
        part(hoop(0.125, 0.0095, 20, PI), 0xe0a34a, { p: [0, 0.42, 0] }),
      ],
      metal,
    ),
  );
  const fire = flame(0.17);
  fire.position.y = 0.04;
  group.add(fire);
  return group;
}

/**
 * A weathered sea stack with a flat, grassy top at the origin. Everything
 * below it drops away into the sea.
 */
export function createPerch() {
  const rows = 26;
  const sides = 34;
  const depth = 21;
  const xyz = [];
  const index = [];
  const edgeOf = (a, y) =>
    1 +
    0.16 * Math.sin(a * 3 + y * 0.31) +
    0.1 * Math.sin(a * 7 - y * 0.9 + 1.4) +
    0.07 * Math.sin(a * 2 + y * 1.7);
  for (let i = 0; i <= rows; i++) {
    const s = i / rows;
    const y = -(s ** 1.35) * depth;
    // Strata: each ledge steps out, then undercuts.
    const ledge = 0.12 * Math.sin(y * 2.7) + 0.07 * Math.sin(y * 6.1 + 1);
    const r =
      1.5 + s * 1.25 + 0.5 * Math.sin(s * 5.2) * s + ledge * Math.min(1, s * 7);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * PI * 2;
      const k = edgeOf(a, y) * r;
      xyz.push(Math.sin(a) * k, y - (i ? 0 : 0.05), Math.cos(a) * k * 0.82);
      if (i === rows) continue;
      const here = i * sides + j;
      const next = i * sides + ((j + 1) % sides);
      index.push(here, here + sides, next, next, here + sides, next + sides);
    }
  }
  const top = xyz.length / 3;
  xyz.push(0, 0.03, 0);
  for (let j = 0; j < sides; j++) index.push(top, j, (j + 1) % sides);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const parts = [
    part(geometry, (x, y, z) => {
      if (y > -0.2)
        return blend(0x5d7a3e, 0x86944f, 0.5 + 0.5 * Math.sin(x * 5 + z * 7));
      const band = 0.5 + 0.5 * Math.sin(y * 4.3 + Math.sin(x * 2) * 0.6);
      return blend(blend(0x7a6555, 0xb39474, band), 0x3f3b4d, -y / 15);
    }),
  ];
  // Grass that leans with the wind, and a few stones.
  for (let i = 0; i < 46; i++) {
    const a = i * 2.399;
    const r = 0.95 + ((i * 0.618) % 1) * 0.62;
    const h = 0.12 + ((i * 0.37) % 1) * 0.2;
    parts.push(
      part(
        limb(
          [
            [0, -0.03, 0],
            [0.03, h * 0.6, 0],
            [0.1, h, -0.02],
          ],
          [0.012, 0.009, 0.001],
          4,
          4,
        ),
        blend(0x4f6d35, 0xb9b566, (i * 0.29) % 1),
        { p: [Math.sin(a) * r, 0, Math.cos(a) * r * 0.8], r: [0, a * 0.2, 0] },
      ),
    );
  }
  const group = new THREE.Group();
  group.add(sculpt(parts));
  return group;
}
