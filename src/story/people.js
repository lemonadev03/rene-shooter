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
  ribbon,
  skirt,
  blend,
  glow,
  flame,
  metal,
  cloth,
} from "./sculpt.js";

// The people of the isles, modelled from scratch. Everyone here is invented.
// A figure faces +Z with its feet at the origin. Its left hand is on +X.

const PI = Math.PI;
const target = new THREE.Vector3();
const eyeInk = new THREE.MeshBasicMaterial({ color: 0x120b0c });
const catchlight = new THREE.MeshBasicMaterial({ color: 0xffffff });

const damp = (from, to, rate, dt) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));

/** Skull, face and ears. `jaw` is how much the chin narrows. */
function face({ skin, brow, jaw = 0.36, lip = 0x7a352c, age = 0 }) {
  const cheek = blend(skin, 0xc4553a, 0.22);
  const parts = [
    part(
      blob((v) => {
        const low = Math.max(0, -v.y);
        v.x *= 1 - jaw * low ** 1.5;
        v.z *= v.z > 0 ? 1 - 0.1 * low : 1;
        v.z += v.z > 0 ? 0.1 * low * low : 0;
        v.set(v.x * 0.1, v.y * 0.128, v.z * 0.112);
      }),
      (x, y, z) =>
        blend(
          skin,
          cheek,
          Math.max(0, 1 - Math.hypot(Math.abs(x) - 0.058, y + 0.028) / 0.034) *
            (z > 0 ? 1 : 0),
        ),
    ),
    part(
      limb(
        [
          [0, 0.026, 0.104],
          [0, -0.004, 0.115],
          [0, -0.02, 0.121],
        ],
        [0.0065, 0.0095, 0.0125],
        8,
        5,
      ),
      skin,
    ),
    part(
      limb(
        [
          [-0.023, -0.057, 0.1],
          [0, -0.0625, 0.1085],
          [0.023, -0.056, 0.1],
        ],
        [0.003, 0.0052, 0.003],
        6,
        8,
      ),
      lip,
    ),
    part(
      limb(
        [
          [0, -0.09, -0.012],
          [0, -0.17, -0.02],
        ],
        [0.047, 0.055],
        12,
        4,
      ),
      blend(skin, 0x2a1510, 0.22),
    ),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      part(ball(0.022), skin, {
        p: [s * 0.099, -0.004, -0.006],
        s: [0.5, 1.15, 0.8],
      }),
      part(
        limb(
          [
            [s * 0.019, 0.0585, 0.1045],
            [s * 0.041, 0.061, 0.0965],
            [s * 0.064, 0.05 - age * 0.006, 0.082],
          ],
          [0.0042, 0.0052, 0.0026],
          6,
          6,
        ),
        brow,
      ),
    );
    if (age)
      parts.push(
        part(
          limb(
            [
              [s * 0.034, -0.03, 0.1015],
              [s * 0.04, -0.05, 0.0965],
              [s * 0.036, -0.068, 0.088],
            ],
            [0.0022, 0.0028, 0.0015],
            5,
            5,
          ),
          blend(skin, 0x3b1a10, 0.4),
        ),
      );
  }
  return parts;
}
function eyes(wide = 1) {
  const group = new THREE.Group();
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(ball(1, 14, 10), eyeInk);
    eye.scale.set(0.0118 * wide, 0.0175 * wide, 0.007);
    eye.position.set(s * 0.0385, 0.008, 0.1035);
    eye.rotation.y = s * 0.32;
    const shine = new THREE.Mesh(ball(1, 8, 6), catchlight);
    shine.scale.set(0.26, 0.2, 0.3);
    shine.position.set(-0.25, 0.42, 0.86);
    eye.add(shine);
    group.add(eye);
  }
  return group;
}
/** Hair that hugs the skull and leaves the face open. */
function scalp(tint, { line = 0.42, volume = 1 } = {}) {
  return part(
    blob(
      (v) => {
        const open = v.z > 0.12 && v.y < line - 0.16 * Math.abs(v.x);
        const k = open || v.y < -0.72 ? 0.78 : volume;
        v.set(
          v.x * 0.111 * k,
          v.y * 0.139 * k + 0.007,
          v.z * 0.123 * k - 0.007,
        );
      },
      32,
      24,
    ),
    (_x, y) => blend(tint, 0xffffff, Math.max(0, y - 0.06) * 0.9),
  );
}

/** An arm with a shoulder and an elbow. `side` is 1 for the left arm. */
function arm({ side, at, sleeve, cuff, skin, thick = 1, bare = false }) {
  const shoulder = new THREE.Group();
  shoulder.position.set(side * at[0], at[1], at[2]);
  shoulder.add(
    sculpt([
      part(
        limb(
          [
            [0, 0.015, 0],
            [side * 0.012, -0.12, 0],
            [0, -0.255, 0],
          ],
          [0.066 * thick, 0.057 * thick, 0.05 * thick],
        ),
        sleeve,
      ),
    ]),
  );
  const elbow = new THREE.Group();
  elbow.position.y = -0.255;
  const parts = [
    part(
      limb(
        [
          [0, 0.01, 0],
          [0, -0.1, 0.004],
          [0, -0.2, 0],
        ],
        bare
          ? [0.045 * thick, 0.044 * thick, 0.031 * thick]
          : [0.05 * thick, 0.053 * thick, 0.05 * thick],
      ),
      bare ? skin : sleeve,
    ),
    part(
      limb(
        [
          [0, -0.215, 0],
          [0, -0.262, 0.008],
          [0, -0.3, 0.012],
        ],
        [0.026, 0.035, 0.022],
        10,
        6,
      ),
      skin,
      { s: [0.82, 1, 1] },
    ),
    part(
      limb(
        [
          [-side * 0.02, -0.235, 0.012],
          [-side * 0.036, -0.268, 0.03],
        ],
        [0.012, 0.0095],
        8,
        4,
      ),
      skin,
    ),
  ];
  if (!bare)
    parts.push(
      part(hoop(0.05 * thick, 0.0125), cuff, {
        p: [0, -0.196, 0],
        r: [PI / 2, 0, 0],
      }),
    );
  else
    parts.push(
      part(hoop(0.05 * thick, 0.0135), cuff, {
        p: [0, -0.012, 0],
        r: [PI / 2, 0, 0],
      }),
    );
  elbow.add(sculpt(parts));
  const hand = new THREE.Group();
  hand.position.set(0, -0.272, 0.012);
  elbow.add(hand);
  shoulder.add(elbow);
  return { shoulder, elbow, hand };
}
function boots(tint, spread, height = 0.3, thick = 1) {
  const parts = [];
  for (const s of [-1, 1]) {
    const x = s * spread;
    parts.push(
      part(
        turned([
          [0.052 * thick, 0.05],
          [0.056 * thick, height * 0.55],
          [0.072 * thick, height],
        ]),
        tint,
        { p: [x, 0, 0] },
      ),
      part(hoop(0.069 * thick, 0.012), blend(tint, 0xffffff, 0.18), {
        p: [x, height, 0],
        r: [PI / 2, 0, 0],
      }),
      part(
        blob((v) => {
          v.y = Math.max(-0.45, v.y);
          v.set(v.x * 0.055, v.y * 0.05, v.z * 0.13);
        }),
        blend(tint, 0x1c1513, 0.16),
        { p: [x + s * 0.008, 0.045, 0.05], r: [0, s * 0.18, 0] },
      ),
      part(block(0.108, 0.026, 0.25), 0x1c1513, {
        p: [x + s * 0.008, 0.013, 0.05],
        r: [0, s * 0.18, 0],
      }),
    );
  }
  return parts;
}
function legs(tint, spread, top, thick = 1) {
  return [-1, 1].map((s) =>
    part(
      limb(
        [
          [s * spread * 0.8, top, 0],
          [s * spread, top * 0.55, 0.012],
          [s * spread, 0.16, 0],
        ],
        [0.09 * thick, 0.066 * thick, 0.056 * thick],
      ),
      tint,
    ),
  );
}

/** The hand lantern Ember lives in. Its light is on `flame`. */
function lantern() {
  const group = new THREE.Group();
  const brass = 0xc98a35;
  const parts = [
    part(drum(0.062, 0.07, 0.022), brass, { p: [0, -0.262, 0] }),
    part(drum(0.05, 0.058, 0.016), brass, { p: [0, -0.244, 0] }),
    part(drum(0.03, 0.066, 0.045), brass, { p: [0, -0.084, 0] }),
    part(ball(0.02), brass, { p: [0, -0.055, 0] }),
    part(hoop(0.038, 0.0055), brass, { p: [0, -0.02, 0] }),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    parts.push(
      part(drum(0.004, 0.004, 0.135, 6), brass, {
        p: [Math.sin(a) * 0.055, -0.172, Math.cos(a) * 0.055],
      }),
    );
  }
  group.add(sculpt(parts, metal));
  const fire = flame(0.105);
  fire.position.y = -0.232;
  const halo = glow(0xff9a3a, 0.95, 0.8);
  halo.position.y = -0.18;
  group.add(fire, halo);
  return { group, halo, fire };
}
/** The lamplighter's crook, held at the grip. The lantern hangs here on rounds. */
function crook() {
  const group = new THREE.Group();
  const brass = 0xc98a35;
  group.add(
    sculpt([
      part(
        limb(
          [
            [0.012, -0.84, 0],
            [-0.006, -0.3, 0.006],
            [0.004, 0.2, 0],
            [0, 0.56, 0],
          ],
          [0.017, 0.0165, 0.0155, 0.014],
          9,
          16,
        ),
        0x6b4429,
      ),
      part(drum(0.0205, 0.0205, 0.15, 10), 0xb2541f),
    ]),
    sculpt(
      [
        part(
          limb(
            [
              [0, 0.54, 0],
              [0.002, 0.68, 0],
              [0.05, 0.79, 0],
              [0.13, 0.8, 0],
              [0.178, 0.735, 0],
              [0.158, 0.675, 0],
            ],
            [0.015, 0.0135, 0.012, 0.0105, 0.009, 0.006],
            9,
            26,
          ),
          brass,
        ),
        part(drum(0.0195, 0.021, 0.04, 12), brass, { p: [0, 0.55, 0] }),
      ],
      metal,
    ),
  );
  return group;
}

/**
 * Shared behavior: poses, breathing, blinking and looking at things. A pose is
 * [shoulder x, y, z, elbow] per arm, plus a lean and a turn for the chest.
 */
function actor({ root, chest, head, lids, arms, poses, cloths, voice, seed }) {
  const now = {};
  let goal = poses.rest;
  let blink = 1;
  let speaking = 0;
  let gaze = null;
  const copy = (pose) => ({
    left: [...pose.left],
    right: [...pose.right],
    chest: [...(pose.chest || [0, 0])],
  });
  Object.assign(now, copy(goal));
  const yaw = { head: 0, tilt: 0 };
  function apply() {
    for (const [side, joint] of [
      ["left", arms.left],
      ["right", arms.right],
    ]) {
      const [x, y, z, bend] = now[side];
      joint.shoulder.rotation.set(x, y, z);
      joint.elbow.rotation.x = bend;
    }
  }
  apply();
  const figure = {
    root,
    chest,
    head,
    arms,
    voice,
    /** Share of the wind this figure feels. */
    breeze: 0.75,
    pose(name, snap = false) {
      goal = poses[name] || poses.rest;
      if (snap) {
        Object.assign(now, copy(goal));
        apply();
      }
    },
    lookAt(point) {
      gaze = point;
    },
    say(on) {
      speaking = on ? 1 : 0;
    },
    place([x, y, z], facing) {
      root.position.set(x, y, z);
      if (facing)
        root.rotation.y = Math.atan2(facing[0] - x, facing.at(-1) - z);
      yaw.head = yaw.tilt = 0;
    },
    show(on) {
      root.visible = on;
    },
    update(dt, t) {
      if (!root.visible) return;
      const time = t + seed;
      for (const side of ["left", "right"])
        for (let i = 0; i < 4; i++)
          now[side][i] = damp(now[side][i], goal[side][i], 4.5, dt);
      const lean = goal.chest || [0, 0];
      for (let i = 0; i < 2; i++)
        now.chest[i] = damp(now.chest[i], lean[i], 3.5, dt);
      apply();
      const breath = Math.sin(time * 1.7);
      chest.scale.set(
        1 + breath * 0.006,
        1 + breath * 0.004,
        1 + breath * 0.012,
      );
      chest.rotation.set(
        now.chest[0] + breath * 0.006,
        now.chest[1] + Math.sin(time * 0.43) * 0.018,
        Math.sin(time * 0.37) * 0.012,
      );
      for (const side of ["left", "right"]) {
        const s = side === "left" ? 1 : -1;
        arms[side].shoulder.rotation.z += s * breath * 0.012;
        arms[side].elbow.rotation.x -=
          speaking * 0.06 * (1 + Math.sin(time * 5.2 + s));
      }
      let turn = Math.sin(time * 0.31) * 0.07;
      let tilt = Math.sin(time * 0.53) * 0.02;
      if (gaze) {
        head.getWorldPosition(target);
        const dx = gaze.x - target.x;
        const dz = gaze.z - target.z;
        const bearing = Math.atan2(dx, dz) - root.rotation.y - chest.rotation.y;
        turn = THREE.MathUtils.clamp(
          Math.atan2(Math.sin(bearing), Math.cos(bearing)),
          -1.05,
          1.05,
        );
        tilt = THREE.MathUtils.clamp(
          -Math.atan2(gaze.y - target.y, Math.hypot(dx, dz)) - chest.rotation.x,
          -0.55,
          0.5,
        );
      }
      yaw.head = damp(yaw.head, turn, 3.6, dt);
      yaw.tilt = damp(yaw.tilt, tilt, 3.6, dt);
      head.rotation.set(
        yaw.tilt + speaking * Math.sin(time * 6.1) * 0.025,
        yaw.head,
        Math.sin(time * 0.6) * 0.02 + speaking * Math.sin(time * 3.7) * 0.02,
      );
      // A blink every few seconds, on an uneven beat.
      const beat = (time * 0.29 + 0.35 * Math.sin(time * 0.13)) % 1;
      blink = damp(blink, beat > 0.965 ? 0.08 : 1, 34, dt);
      if (lids) lids.scale.y = blink;
      for (const [piece, share] of cloths)
        piece.userData.wave(time, share * figure.breeze);
    },
  };
  return figure;
}

/** Renae: 24, a lamplighter. Indigo work coat, long amber scarf, a braid. */
export function sculptRenae() {
  const skin = 0xa2653f;
  const hair = 0x23130f;
  const coat = 0x2b3a6e;
  const dusk = 0x141b3d;
  const amber = 0xf0912f;
  const root = new THREE.Group();
  root.name = "Renae";
  root.add(
    sculpt([
      ...legs(0x54423a, 0.088, 0.9),
      ...boots(0x74452a, 0.09, 0.34),
      part(hoop(0.075, 0.009), 0x2b1a12, {
        p: [-0.09, 0.2, 0],
        r: [PI / 2, 0, 0],
        s: [0.86, 0.86, 1],
      }),
    ]),
  );
  const chest = new THREE.Group();
  chest.position.y = 0.92;
  root.add(chest);
  const torso = [
    part(
      turned([
        [0.13, -0.03],
        [0.127, 0.06],
        [0.118, 0.14],
        [0.137, 0.26],
        [0.15, 0.36],
        [0.137, 0.44],
        [0.075, 0.485],
        [0.05, 0.5],
      ]),
      (_x, y) => blend(coat, 0x3a4c86, (y - 0.2) * 1.6),
      { s: [1.13, 1, 0.76] },
    ),
    // Belt, buckle and pouches.
    part(hoop(0.124, 0.017), 0x5b3520, {
      p: [0, 0.095, 0],
      r: [PI / 2, 0, 0],
      s: [1.13, 0.78, 1.25],
    }),
    part(block(0.038, 0.034, 0.012), 0xe0ab4c, { p: [0, 0.095, 0.112] }),
    part(block(0.07, 0.085, 0.045), 0x6d4227, {
      p: [0.115, 0.055, 0.052],
      r: [0, 0.75, 0],
    }),
    part(block(0.075, 0.026, 0.05), 0x835232, {
      p: [0.115, 0.095, 0.054],
      r: [0, 0.75, 0],
    }),
    // Turned collar and the cream shirt under it.
    part(
      limb(
        [
          [0, 0.33, 0.112],
          [0, 0.41, 0.103],
          [0, 0.47, 0.066],
        ],
        [0.012, 0.028, 0.032],
        10,
        6,
      ),
      0xf3e3c3,
      { s: [1.1, 1, 1] },
    ),
  ];
  for (const s of [-1, 1])
    torso.push(
      part(
        limb(
          [
            [s * 0.018, 0.3, 0.121],
            [s * 0.05, 0.38, 0.116],
            [s * 0.075, 0.455, 0.055],
          ],
          [0.008, 0.021, 0.02],
          8,
          8,
        ),
        blend(coat, 0xffffff, 0.12),
      ),
    );
  for (let i = 0; i < 4; i++)
    torso.push(
      part(ball(0.0085, 8, 6), 0xf0bd5c, {
        p: [0.027, 0.14 + i * 0.048, 0.105 + i * 0.0055],
      }),
    );
  // Strap across the chest, and the scarf's folds.
  torso.push(
    part(
      limb(
        [
          [-0.125, 0.43, 0.02],
          [-0.05, 0.31, 0.123],
          [0.09, 0.14, 0.098],
          [0.13, 0.08, 0.01],
        ],
        [0.0125, 0.0125],
        8,
        16,
      ),
      0x6b4128,
    ),
    part(hoop(0.082, 0.036, 28), amber, {
      p: [0, 0.482, 0.006],
      r: [PI / 2 - 0.13, 0, 0],
      s: [1.08, 0.92, 1],
    }),
    part(hoop(0.075, 0.03, 28), blend(amber, 0xffffff, 0.16), {
      p: [0.004, 0.522, 0.004],
      r: [PI / 2 + 0.1, 0.06, 0],
      s: [1.06, 0.95, 1],
    }),
    part(ball(0.036), blend(amber, 0x8c2f10, 0.2), {
      p: [0.062, 0.462, -0.068],
      s: [1.1, 1.2, 0.8],
    }),
  );
  chest.add(sculpt(torso));

  const tails = skirt({
    profile: [
      [0.142, 0.05],
      [0.152, -0.04],
      [0.172, -0.14],
      [0.196, -0.25],
      [0.222, -0.36],
      [0.247, -0.46],
    ],
    gap: 0.5,
    tint: (s) => (s > 0.94 ? 0xd79a45 : blend(coat, dusk, s * 1.15)),
    depth: 0.84,
  });
  chest.add(tails);
  const knot = [0.066, 0.462, -0.078];
  const stripes = (a) => (s) =>
    s > 0.93
      ? 0xfbe6bd
      : (s > 0.7 && s < 0.76) || (s > 0.82 && s < 0.88)
        ? 0xfbe0ae
        : blend(a, 0xc2461c, s * 0.75);
  const long = ribbon({
    length: 1.25,
    width: 0.17,
    tint: stripes(amber),
    steps: 26,
    lift: 1.18,
    phase: 0.4,
  });
  const short = ribbon({
    length: 0.86,
    width: 0.15,
    tint: stripes(0xe27d24),
    steps: 20,
    lift: 0.98,
    phase: 2.6,
  });
  long.position.set(...knot);
  short.position.set(knot[0] - 0.02, knot[1] - 0.018, knot[2] + 0.006);
  chest.add(long, short);

  const head = new THREE.Group();
  head.position.set(0, 0.665, 0.012);
  head.scale.setScalar(1.1);
  const hairParts = [
    scalp(hair),
    // Fringe swept from the parting.
    ...[
      [0.012, 0.118, 0.085, 0.066, 0.092, 0.098, 0.106, 0.018, 0.05],
      [0.004, 0.122, 0.08, 0.05, 0.088, 0.112, 0.09, 0.045, 0.082],
      [-0.002, 0.12, 0.084, -0.05, 0.095, 0.1, -0.103, 0.028, 0.052],
    ].map((v) =>
      part(
        limb(
          [v.slice(0, 3), v.slice(3, 6), v.slice(6, 9)],
          [0.017, 0.021, 0.006],
          9,
          10,
        ),
        blend(hair, 0x7a4a33, 0.2),
      ),
    ),
    ...[-1, 1].map((s) =>
      part(
        limb(
          [
            [s * 0.098, 0.03, 0.045],
            [s * 0.107, -0.03, 0.04],
            [s * 0.094, -0.085, 0.046],
          ],
          [0.013, 0.01, 0.0025],
          7,
          8,
        ),
        hair,
      ),
    ),
  ];
  head.add(sculpt([...face({ skin, brow: hair }), ...hairParts]));
  const lids = eyes(1.06);
  head.add(lids);
  const braid = new THREE.Group();
  braid.position.set(0, -0.035, -0.112);
  const plait = [];
  for (let i = 0; i < 9; i++) {
    const s = i / 8;
    plait.push(
      part(
        ball(0.036 - s * 0.014, 10, 8),
        blend(hair, 0x6d4030, (i % 2) * 0.2),
        {
          p: [
            (i % 2 ? 1 : -1) * 0.008,
            -i * 0.044,
            -0.012 - Math.sin(s * 2.4) * 0.03,
          ],
          s: [1, 1.05, 0.86],
          r: [0, 0, (i % 2 ? 1 : -1) * 0.45],
        },
      ),
    );
  }
  plait.push(
    part(hoop(0.017, 0.009), amber, {
      p: [0, -0.385, -0.032],
      r: [PI / 2, 0, 0],
    }),
    part(
      limb(
        [
          [0, -0.39, -0.03],
          [0.006, -0.43, -0.03],
          [0, -0.475, -0.022],
        ],
        [0.016, 0.02, 0.002],
        8,
        6,
      ),
      hair,
    ),
  );
  braid.add(sculpt(plait));
  braid.userData.wave = (t, strength) => {
    braid.rotation.x = 0.16 + Math.sin(t * 1.9) * 0.06 * strength;
    braid.rotation.z = 0.16 * strength + Math.sin(t * 2.6) * 0.07 * strength;
  };
  head.add(braid);
  chest.add(head);

  const sleeve = (_x, y) => blend(coat, 0x35467e, 0.4 + y * 2);
  const arms = {
    left: arm({ side: 1, at: [0.166, 0.408, 0], sleeve, cuff: 0xd79a45, skin }),
    right: arm({
      side: -1,
      at: [0.166, 0.408, 0],
      sleeve,
      cuff: 0xd79a45,
      skin,
    }),
  };
  chest.add(arms.left.shoulder, arms.right.shoulder);
  const staff = crook();
  arms.right.hand.add(staff);
  const lamp = lantern();
  const figure = actor({
    root,
    chest,
    head,
    lids,
    arms,
    seed: 0,
    voice: "renae",
    cloths: [
      [long, 1],
      [short, 1],
      [tails, 1],
      [braid, 1],
    ],
    poses: {
      rest: {
        left: [-0.62, 0, 0.1, -1.02],
        right: [0.22, 0, -0.16, -0.62],
      },
      // The lantern up in front of her, to talk to Ember.
      raise: {
        left: [-1.3, -0.28, 0.16, -1.02],
        right: [0.24, 0, -0.18, -0.5],
        chest: [0.02, -0.06],
      },
      // The lantern held out and high, for the skyline.
      beacon: {
        left: [-1.98, 0, 0.62, -0.32],
        right: [0.3, 0, -0.2, -0.42],
        chest: [-0.05, 0.1],
      },
      offer: {
        left: [-1.12, -0.1, 0.06, -0.52],
        right: [0.24, 0, -0.18, -0.5],
        chest: [0.14, -0.05],
      },
      walk: {
        left: [-0.36, 0, 0.16, -0.6],
        right: [0.1, 0, -0.16, -0.95],
        chest: [0.07, 0],
      },
    },
  });
  // The lantern always hangs straight down from her hand.
  arms.left.hand.add(lamp.group);
  const upright = new THREE.Quaternion();
  const swing = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 0, 1);
  const move = figure.update;
  figure.lamp = lamp;
  figure.update = (dt, t) => {
    move(dt, t);
    if (!root.visible) return;
    arms.left.hand.updateWorldMatrix(true, false);
    arms.left.hand.getWorldQuaternion(upright).invert();
    swing.setFromAxisAngle(axis, Math.sin(t * 2.1) * 0.07 * figure.breeze);
    lamp.group.quaternion.copy(upright).multiply(swing);
    // The crook stands straight whatever her arm is doing.
    arms.right.hand.updateWorldMatrix(true, false);
    staff.quaternion
      .copy(arms.right.hand.getWorldQuaternion(upright).invert())
      .multiply(root.quaternion);
  };
  figure.height = 1.7;
  return figure;
}

/** Keeper Sinag: forty years on the rounds. A long cloak, a shawl, a lamp pole. */
export function sculptSinag() {
  const skin = 0x94603f;
  const silver = 0xd9d5cc;
  const moss = 0x2f6656;
  const deep = 0x173b3a;
  const cream = 0xf0dfb8;
  const root = new THREE.Group();
  root.name = "Keeper Sinag";
  root.add(sculpt([...boots(0x86583a, 0.085, 0.24, 1.08)]));
  const chest = new THREE.Group();
  chest.position.y = 0.84;
  root.add(chest);
  const torso = [
    part(
      turned([
        [0.158, -0.04],
        [0.156, 0.08],
        [0.155, 0.2],
        [0.16, 0.32],
        [0.14, 0.41],
        [0.07, 0.462],
        [0.05, 0.48],
      ]),
      moss,
      { s: [1.1, 1, 0.84] },
    ),
    // Shawl: a wide fall of cloth over the shoulders, with a knotted fringe.
    part(
      turned(
        [
          [0.066, 0.478],
          [0.122, 0.45],
          [0.196, 0.37],
          [0.232, 0.26],
          [0.238, 0.2],
        ],
        40,
        18,
      ),
      (_x, y) =>
        y < 0.215
          ? 0xe9a23f
          : y < 0.245
            ? 0x9d3f2c
            : y < 0.262
              ? cream
              : blend(0xc55a37, 0xe88a4a, (y - 0.25) * 4),
      { s: [1.08, 1, 0.9] },
    ),
    part(hoop(0.072, 0.024), 0xe88a4a, {
      p: [0, 0.478, 0.004],
      r: [PI / 2 - 0.1, 0, 0],
      s: [1.05, 0.95, 1],
    }),
    part(ball(0.021), 0xe9b451, { p: [0, 0.428, 0.128], s: [1, 1, 0.5] }),
  ];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * PI * 2;
    torso.push(
      part(drum(0.0042, 0.002, 0.045, 5), 0xe9a23f, {
        p: [Math.sin(a) * 0.257, 0.182, Math.cos(a) * 0.213],
      }),
    );
  }
  chest.add(sculpt(torso));
  const robe = skirt({
    profile: [
      [0.164, 0.02],
      [0.176, -0.1],
      [0.196, -0.24],
      [0.222, -0.38],
      [0.25, -0.52],
      [0.282, -0.66],
      [0.29, -0.69],
    ],
    tint: (s, a) =>
      s > 0.97
        ? 0xe9b451
        : s > 0.8 && s < 0.86
          ? Math.round((a / PI) * 14) % 2
            ? cream
            : 0xe9b451
          : blend(moss, deep, s * 1.1),
    depth: 0.92,
    sides: 42,
  });
  chest.add(robe);
  const head = new THREE.Group();
  head.position.set(0, 0.622, 0.022);
  head.scale.setScalar(1.12);
  const spectacles = [-1, 1].map((s) =>
    part(hoop(0.0275, 0.0026, 20), 0xd9a441, {
      p: [s * 0.0385, 0.004, 0.117],
      r: [0, s * 0.2, 0],
    }),
  );
  head.add(
    sculpt([
      ...face({ skin, brow: 0xbdb7ab, jaw: 0.26, age: 1, lip: 0x82402f }),
      scalp(silver, { line: 0.5, volume: 1.03 }),
      // A high bun, held with a brass match.
      part(ball(0.058, 18, 14), silver, {
        p: [0, 0.142, -0.066],
        s: [1, 0.86, 1],
      }),
      part(hoop(0.036, 0.012), blend(silver, 0x777064, 0.3), {
        p: [0, 0.112, -0.052],
        r: [PI / 2 + 0.5, 0, 0],
      }),
      part(drum(0.0042, 0.0042, 0.2, 6), 0xd99a3c, {
        p: [0.01, 0.148, -0.066],
        r: [0.3, 0, 1.15],
      }),
      ...spectacles,
      part(drum(0.0022, 0.0022, 0.024, 6), 0xd9a441, {
        p: [0, 0.007, 0.121],
        r: [0, 0, PI / 2],
      }),
      ...[-1, 1].map((s) =>
        part(
          limb(
            [
              [s * 0.09, 0.055, 0.05],
              [s * 0.108, 0.0, 0.03],
              [s * 0.1, -0.05, 0.028],
            ],
            [0.015, 0.012, 0.003],
            7,
            7,
          ),
          silver,
        ),
      ),
    ]),
  );
  const lids = eyes(0.92);
  head.add(lids);
  chest.add(head);
  const arms = {
    left: arm({
      side: 1,
      at: [0.172, 0.385, 0.01],
      sleeve: moss,
      cuff: 0xe9b451,
      skin,
      thick: 1.06,
    }),
    right: arm({
      side: -1,
      at: [0.172, 0.385, 0.01],
      sleeve: moss,
      cuff: 0xe9b451,
      skin,
      thick: 1.06,
    }),
  };
  chest.add(arms.left.shoulder, arms.right.shoulder);
  // The lighting pole: taller than she is, with a hook and a small lamp.
  const pole = new THREE.Group();
  pole.position.set(-0.43, 0, 0.2);
  pole.add(
    sculpt([
      part(
        limb(
          [
            [0, 0.01, 0],
            [0.008, 1.05, 0],
            [0, 2.12, 0],
          ],
          [0.017, 0.015, 0.012],
          8,
          12,
        ),
        0x6f4728,
      ),
      part(hoop(0.019, 0.007), 0xd99a3c, {
        p: [0, 1.12, 0],
        r: [PI / 2, 0, 0],
      }),
      part(hoop(0.018, 0.007), 0xd99a3c, { p: [0, 0.9, 0], r: [PI / 2, 0, 0] }),
    ]),
    sculpt(
      [
        part(hoop(0.105, 0.0095, 20, PI * 1.12), 0xc98a35, {
          p: [0.105, 2.1, 0],
        }),
        part(drum(0.02, 0.046, 0.032), 0xc98a35, { p: [0.206, 1.99, 0] }),
        part(drum(0.046, 0.04, 0.014), 0xc98a35, { p: [0.206, 1.87, 0] }),
        ...[0, 1, 2, 3].map((i) =>
          part(drum(0.003, 0.003, 0.1, 5), 0xc98a35, {
            p: [
              0.206 + Math.sin(i * 1.57) * 0.037,
              1.925,
              Math.cos(i * 1.57) * 0.037,
            ],
          }),
        ),
      ],
      metal,
    ),
  );
  const pilot = flame(0.07);
  pilot.position.set(0.206, 1.885, 0);
  pole.add(pilot);
  root.add(pole);
  const figure = actor({
    root,
    chest,
    head,
    lids,
    arms,
    seed: 3.7,
    voice: "sinag",
    cloths: [[robe, 0.8]],
    poses: {
      rest: {
        left: [-0.5, 0, 0.12, -1.0],
        right: [-0.62, 0, -0.52, -0.72],
      },
      warm: {
        left: [-0.95, 0, 0.12, -0.35],
        right: [-0.62, 0, -0.52, -0.72],
        chest: [0.09, 0],
      },
      point: {
        left: [-1.5, 0.2, 0.32, -0.12],
        right: [-0.62, 0, -0.52, -0.72],
      },
    },
  });
  figure.pilot = pilot;
  figure.height = 1.56;
  return figure;
}

/** Basti: runs the dock's one crane. Beanie, oilskin vest, a coil of cord. */
export function sculptBasti() {
  const skin = 0x7d4c31;
  const root = new THREE.Group();
  root.name = "Basti";
  const denim = 0x34598a;
  root.add(
    sculpt([
      ...legs(denim, 0.112, 0.96, 1.16),
      ...boots(0xc98533, 0.115, 0.27, 1.16),
      part(
        turned([
          [0.13, 0.84],
          [0.165, 0.92],
          [0.16, 1.02],
        ]),
        denim,
        { s: [1.12, 1, 0.84] },
      ),
      part(block(0.09, 0.1, 0.02), blend(denim, 0xffffff, 0.16), {
        p: [0.148, 0.72, 0.03],
        r: [0, 1.35, 0],
      }),
    ]),
  );
  const chest = new THREE.Group();
  chest.position.y = 0.98;
  root.add(chest);
  const stripe = (_x, y) =>
    Math.floor((y + 0.4) / 0.034) % 2 ? 0xf0e6d0 : 0x3c78a8;
  const torso = [
    part(
      turned(
        [
          [0.158, -0.03],
          [0.158, 0.08],
          [0.166, 0.2],
          [0.186, 0.33],
          [0.176, 0.43],
          [0.09, 0.496],
          [0.056, 0.51],
        ],
        26,
        40,
      ),
      stripe,
      { s: [1.15, 1, 0.8] },
    ),
    // Bib and braces.
    part(
      limb(
        [
          [0, 0.02, 0.118],
          [0, 0.15, 0.123],
          [0, 0.26, 0.126],
        ],
        [0.1, 0.098, 0.086],
        14,
        8,
      ),
      denim,
      { s: [1.05, 1, 0.34], p: [0, 0, 0.09] },
    ),
    part(block(0.075, 0.05, 0.012), blend(denim, 0xffffff, 0.14), {
      p: [0, 0.17, 0.167],
    }),
  ];
  for (const s of [-1, 1])
    torso.push(
      part(
        limb(
          [
            [s * 0.075, 0.27, 0.15],
            [s * 0.1, 0.42, 0.115],
            [s * 0.1, 0.48, 0.0],
            [s * 0.08, 0.36, -0.14],
            [s * 0.05, 0.1, -0.138],
          ],
          [0.0165, 0.0165],
          8,
          22,
        ),
        denim,
      ),
      part(ball(0.0125, 8, 6), 0xe7b455, { p: [s * 0.076, 0.268, 0.166] }),
    );
  // Forty meters of extension cord, worn over one shoulder.
  for (let i = 0; i < 5; i++) {
    const o = (i - 2) * 0.027;
    const d = (i % 2) * 0.012;
    torso.push(
      part(
        limb(
          [
            [0.125 + o * 0.7, 0.482 - Math.abs(o) * 0.3, 0.0],
            [0.075 + o, 0.36, 0.15 + d],
            [-0.05 + o * 0.9, 0.2 + o * 0.5, 0.178 + d],
            [-0.17, 0.05 + o * 1.1, 0.09 + d],
            [-0.205 - d, 0.01 + o * 1.2, 0.0],
            [-0.14, 0.08 + o, -0.125 - d],
            [0.01 + o, 0.28, -0.165 - d],
            [0.1 + o * 0.8, 0.43, -0.115],
            [0.125 + o * 0.7, 0.482 - Math.abs(o) * 0.3, 0.0],
          ],
          [0.0125, 0.0125],
          7,
          44,
        ),
        i % 2 ? 0xffb020 : 0xf08a10,
      ),
    );
  }
  torso.push(
    part(hoop(0.082, 0.026), 0xe4573d, {
      p: [0, 0.5, 0.01],
      r: [PI / 2 - 0.2, 0, 0],
      s: [1.05, 0.95, 1],
    }),
  );
  chest.add(sculpt(torso));
  const kerchief = ribbon({
    length: 0.3,
    width: 0.12,
    tint: (s) => blend(0xe4573d, 0x9e2c26, s),
    steps: 10,
    lift: 0.8,
    taper: 0.25,
    phase: 1.3,
  });
  kerchief.position.set(0.05, 0.482, -0.085);
  chest.add(kerchief);
  const head = new THREE.Group();
  head.position.set(0, 0.684, 0.018);
  head.scale.setScalar(1.14);
  const wool = 0xe8743a;
  const curls = [];
  for (let i = 0; i < 15; i++) {
    const a = -2.25 + (i / 14) * 4.5;
    curls.push(
      part(ball(0.021 + (i % 3) * 0.003, 8, 6), 0x1c1210, {
        p: [
          Math.sin(a + PI) * 0.101,
          0.004 + (i % 2) * 0.026 - Math.cos(a) * 0.02,
          Math.cos(a + PI) * 0.108,
        ],
      }),
    );
  }
  head.add(
    sculpt([
      ...face({ skin, brow: 0x1c1210, jaw: 0.2, lip: 0x5e2a20 }),
      // Short beard along the jaw.
      part(
        blob((v) => {
          const keep = v.y < -0.18 && v.z > -0.35;
          const k = keep ? 1.045 : 0.8;
          const low = Math.max(0, -v.y);
          v.x *= 1 - 0.19 * low ** 1.5;
          const mouth =
            v.z > 0.55 && Math.abs(v.x) < 0.3 && v.y > -0.62 ? 0.9 : 1;
          v.set(
            v.x * 0.1 * k * mouth,
            v.y * 0.13 * k,
            (v.z + (v.z > 0 ? 0.1 * low * low : 0)) * 0.112 * k * mouth,
          );
        }),
        0x21140f,
      ),
      ...curls,
      part(
        turned([
          [0.121, 0.018],
          [0.126, 0.055],
          [0.112, 0.106],
          [0.07, 0.15],
          [0.001, 0.168],
        ]),
        (x, _y, z) =>
          Math.round(Math.atan2(x, z) * 9) % 2
            ? wool
            : blend(wool, 0x8f3417, 0.25),
        { s: [0.97, 1, 1.02], r: [-0.16, 0, 0], p: [0, 0.012, 0] },
      ),
      part(hoop(0.119, 0.021), blend(wool, 0xffffff, 0.12), {
        p: [0, 0.046, 0.0],
        r: [PI / 2 - 0.16, 0, 0],
        s: [0.97, 1.02, 1.25],
      }),
    ]),
  );
  const lids = eyes(1);
  head.add(lids);
  chest.add(head);
  const make = (side) =>
    arm({
      side,
      at: [0.2, 0.41, 0],
      sleeve: stripe,
      cuff: 0xf0e6d0,
      skin,
      thick: 1.2,
      bare: true,
    });
  const arms = { left: make(1), right: make(-1) };
  chest.add(arms.left.shoulder, arms.right.shoulder);
  // His one lamp, in a wire cage.
  const work = new THREE.Group();
  const wires = [
    part(drum(0.026, 0.03, 0.11), 0x2b2f3d, { p: [0, 0.0, 0] }),
    part(drum(0.048, 0.03, 0.03), 0xf59412, { p: [0, -0.07, 0] }),
    part(hoop(0.05, 0.004), 0xc6ccd6, { p: [0, -0.15, 0], r: [PI / 2, 0, 0] }),
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    wires.push(
      part(
        limb(
          [
            [Math.sin(a) * 0.046, -0.08, Math.cos(a) * 0.046],
            [Math.sin(a) * 0.055, -0.15, Math.cos(a) * 0.055],
            [0, -0.215, 0],
          ],
          [0.0032, 0.0032],
          5,
          8,
        ),
        0xc6ccd6,
      ),
    );
  }
  work.add(sculpt(wires, metal));
  const bulb = new THREE.Mesh(
    ball(0.032, 14, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.9, 1.9) }),
  );
  bulb.position.y = -0.135;
  const beam = glow(0xffdf9e, 0.85, 0.85);
  beam.position.y = -0.14;
  work.add(bulb, beam);
  arms.right.hand.add(work);
  const figure = actor({
    root,
    chest,
    head,
    lids,
    arms,
    seed: 8.1,
    voice: "basti",
    cloths: [[kerchief, 1]],
    poses: {
      rest: {
        left: [0.1, 0, 0.24, -0.35],
        right: [-0.35, 0, -0.18, -1.25],
      },
      hail: {
        left: [0.2, 0, 0.5, -1.25],
        right: [-1.75, 0, -0.42, -0.5],
        chest: [-0.03, -0.12],
      },
      shrug: {
        left: [-0.42, 0, 0.42, -1.2],
        right: [-0.45, 0, -0.4, -1.15],
        chest: [-0.05, 0],
      },
    },
  });
  figure.lamp = beam;
  figure.height = 1.84;
  return figure;
}

/** Lamps the Hush keeps: little lights that circle, rise or settle. */
const LAMPS = 26;
const lampAt = new THREE.Vector3();

/**
 * The Hush: a hooded hollow of evening, hunched over every lamp it kept. The
 * same figure stands over the island at first and is small by the end.
 */
export function sculptHush() {
  const root = new THREE.Group();
  root.name = "The Hush";
  const night = 0x231a4c;
  const ink = 0x0b0820;
  const body = new THREE.Group();
  root.add(body);
  const mantle = skirt({
    profile: [
      [0.02, 1.2],
      [0.13, 1.165],
      [0.215, 1.07],
      [0.25, 0.93],
      [0.3, 0.76],
      [0.38, 0.56],
      [0.47, 0.34],
      [0.56, 0.12],
      [0.62, 0.0],
    ],
    tint: (s) => blend(blend(0x54419b, night, s * 2.4), ink, (s - 0.45) * 1.6),
    depth: 0.92,
    sides: 44,
  });
  body.add(mantle);
  // The bent tip of the hood, the dark inside it, and two folded hands.
  body.add(
    sculpt([
      part(
        limb(
          [
            [0, 1.1, 0.0],
            [0, 1.25, -0.04],
            [0, 1.31, -0.15],
            [0, 1.25, -0.24],
          ],
          [0.13, 0.082, 0.04, 0.006],
          14,
          14,
        ),
        (_x, y) => blend(0x54419b, 0x7a63cf, (y - 1.1) * 2.5),
      ),
      part(hoop(0.165, 0.032, 30), 0x6a55bd, {
        p: [0, 0.965, 0.165],
        r: [-0.12, 0, 0],
        s: [0.95, 1.12, 1],
      }),
    ]),
    sculpt(
      [
        part(
          blob((v) => v.set(v.x * 0.155, v.y * 0.185, v.z * 0.07)),
          0x05030f,
          {
            p: [0, 0.965, 0.165],
            r: [-0.12, 0, 0],
          },
        ),
      ],
      cloth,
      false,
    ),
  );
  const hands = [-1, 1].map((s) => {
    const hand = sculpt([
      part(
        limb(
          [
            [s * 0.26, 0.7, 0.13],
            [s * 0.25, 0.57, 0.33],
            [s * 0.1, 0.5, 0.42],
          ],
          [0.085, 0.076, 0.045],
          12,
          12,
        ),
        (_x, _y, z) => blend(night, 0x5f4bb0, z * 1.8),
      ),
    ]);
    body.add(hand);
    return hand;
  });
  const gazeMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pale = new THREE.Color(1.5, 1.25, 2.9);
  const warm = new THREE.Color(3.1, 1.75, 0.72);
  const lids = new THREE.Group();
  lids.position.set(0, 0.975, 0.236);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(ball(1, 14, 10), gazeMaterial);
    eye.scale.set(0.021, 0.033, 0.008);
    eye.position.x = s * 0.056;
    const halo = glow(0xb9a6ff, 0.19, 0.42);
    halo.position.set(s * 0.056, 0, 0.012);
    lids.add(eye, halo);
  }
  body.add(lids);
  const lamps = Array.from({ length: LAMPS }, (_, i) => {
    const light = glow(
      i % 4 ? 0xffb55c : 0xffe0a4,
      0.11 + (i % 3) * 0.035,
      1.5,
    );
    root.add(light);
    return light;
  });
  const gift = glow(0xff9d45, 0.55, 1.35);
  gift.visible = false;
  root.add(gift);
  const state = {
    warmth: 0,
    open: 0,
    warmGoal: 0,
    release: -1,
    alert: 1,
    slump: 0.12,
    slumpGoal: 0.12,
  };
  let speaking = 0;
  let blink = 1;
  let gaze = null;
  let turn = 0;
  const figure = {
    root,
    head: lids,
    voice: "hush",
    breeze: 0.6,
    height: 1.25,
    gift,
    pose(name) {
      state.slumpGoal = name === "rise" ? -0.06 : 0.12;
    },
    lookAt(point) {
      gaze = point;
    },
    say(on) {
      speaking = on ? 1 : 0;
    },
    /** Put it back the way it was: dark, holding on. */
    reset() {
      Object.assign(state, {
        warmth: 0,
        warmGoal: 0,
        open: 0,
        release: -1,
        slump: 0.12,
        slumpGoal: 0.12,
      });
      gift.visible = false;
      turn = 0;
    },
    /** It holds a piece of the ember. */
    warm(snap = false) {
      state.warmGoal = 1;
      if (snap) state.warmth = 1;
      gift.visible = true;
    },
    /** It opens its hands, and the lamps go up to the sky. */
    letGo(snap = false) {
      if (state.release < 0) state.release = snap ? 30 : 0;
    },
    place([x, y, z], facing) {
      root.position.set(x, y, z);
      if (facing)
        root.rotation.y = Math.atan2(facing[0] - x, facing.at(-1) - z);
    },
    show(on) {
      root.visible = on;
    },
    update(dt, t) {
      if (!root.visible) return;
      state.warmth = damp(state.warmth, state.warmGoal, 1.1, dt);
      state.slump = damp(state.slump, state.slumpGoal, 1.4, dt);
      if (state.release >= 0) {
        state.release += dt;
        state.open = damp(state.open, 1, 1.7, dt);
      }
      const breath = Math.sin(t * 1.05);
      body.scale.set(
        1 - breath * 0.008,
        1 + breath * 0.012,
        1 - breath * 0.008,
      );
      let bearing = Math.sin(t * 0.3) * 0.06;
      if (gaze) {
        const angle =
          Math.atan2(gaze.x - root.position.x, gaze.z - root.position.z) -
          root.rotation.y;
        bearing = THREE.MathUtils.clamp(
          Math.atan2(Math.sin(angle), Math.cos(angle)),
          -0.6,
          0.6,
        );
      }
      turn = damp(turn, bearing, 1.8, dt);
      body.rotation.set(
        state.slump + speaking * Math.sin(t * 2.4) * 0.012,
        turn,
        Math.sin(t * 0.5) * 0.02,
      );
      mantle.userData.wave(t * 0.7, figure.breeze);
      hands.forEach((hand, i) => {
        const s = i ? 1 : -1;
        hand.position.set(
          s * state.open * 0.1,
          state.open * 0.05 + breath * 0.006,
          -state.open * 0.05,
        );
        hand.rotation.y = s * state.open * 0.35;
      });
      const beat = (t * 0.17 + 0.2 * Math.sin(t * 0.21)) % 1;
      blink = damp(blink, beat > 0.965 ? 0.08 : 1, 20, dt);
      lids.scale.y = blink * (1 - 0.12 * speaking * Math.abs(Math.sin(t * 5)));
      gazeMaterial.color.lerpColors(pale, warm, state.warmth);
      gift.position.set(0, 0.56 + Math.sin(t * 1.6) * 0.012, 0.42);
      gift.material.opacity = 0.85 + 0.15 * Math.sin(t * 5.3);
      lamps.forEach((light, i) => {
        const seed = i * 2.399;
        const orbit = seed + t * (0.1 + (i % 5) * 0.022);
        const r = 0.3 + (i % 7) * 0.052;
        lampAt.set(
          Math.sin(orbit) * r,
          0.3 + ((i * 0.618) % 1) * 0.62 + Math.sin(t * 0.8 + seed) * 0.035,
          Math.cos(orbit) * r * 0.95 + 0.08,
        );
        let size = 0.11 + (i % 3) * 0.035;
        if (state.release >= 0) {
          // Each lamp leaves in turn, climbs, and settles where it can be seen.
          const u = THREE.MathUtils.smootherstep(
            state.release - i * 0.11,
            0,
            5.5,
          );
          const far = 7 + ((i * 0.37) % 1) * 9;
          lampAt.lerp(
            target.set(
              Math.sin(seed) * far,
              6.5 + ((i * 0.754) % 1) * 8,
              Math.cos(seed) * far * 0.8 + 7,
            ),
            u,
          );
          size *= 1 + u * 2.6;
        }
        light.position.copy(lampAt);
        light.scale.setScalar(size * (1 + 0.14 * Math.sin(t * 3 + seed)));
      });
    },
  };
  return figure;
}
