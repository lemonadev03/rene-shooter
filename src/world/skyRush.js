import * as THREE from "three";
import { player, scene } from "../core/state.js";
import { GRAVITY } from "../config/player.js";
import {
  courses,
  RUSH_HEIGHT,
  RUSH_RADIUS,
  LIFT_ASSIST,
  LIFT_SPEED,
} from "../config/skyRush.js";
import { spawnP } from "../vfx/particles.js";
import { mergeStaticChildren } from "./staticBatch.js";

export const rush = {
  index: 0,
  total: 0,
  elapsed: 0,
  finished: false,
  launches: 0,
  airborne: false,
  kind: "run",
  target: new THREE.Vector3(),
  splits: [],
};

const root = new THREE.Group();
const from = new THREE.Vector3();
const offset = new THREE.Vector3();
const point = new THREE.Vector3();
const rimColor = new THREE.Color();
const tau = Math.PI * 2;
const ink = 0x081633,
  blue = 0x244774,
  white = 0xf9faff;
let gates, hoop, preview, crown, spinner, pad, finish, chase, flash, chevrons;
let flight = 0;
let burst = 0;

// Build small opaque props in one draw per finish. The frame and glowing
// inserts use separate materials so only the inserts change with gate type.
function prop(build) {
  const group = new THREE.Group();
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true });
  const piece = (geometry, color, x = 0, y = 0, z = 0) => {
    geometry.deleteAttribute("uv");
    const rgb = new Float32Array(geometry.attributes.position.count * 3);
    rimColor.setHex(color);
    for (let i = 0; i < rgb.length; i += 3) rimColor.toArray(rgb, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const box = (color, w, h, d, x, y, z, angle = 0) => {
    piece(new THREE.BoxGeometry(w, h, d), color, x, y, z).rotation.z = angle;
  };
  const ring = (color, r, tube, arc = tau, angle = 0) => {
    piece(
      new THREE.TorusGeometry(r, tube, 6, Math.ceil((64 * arc) / tau), arc),
      color,
    ).rotateZ(angle);
  };
  build(box, ring, piece);
  mergeStaticChildren(group);
  return group;
}

function buildGate() {
  hoop = prop((box, ring) => {
    ring(ink, 2.53, 0.19);
    ring(blue, 2.72, 0.045);
    // Swept wings silhouetted against the sky, with an inward-facing notch.
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        box(
          ink,
          1.2 - i * 0.21,
          0.23,
          0.19,
          sign * (3.05 - i * 0.11),
          0.28 - i * 0.28,
          0,
          sign * 0.24,
        );
        box(
          i === 0 ? white : blue,
          0.68 - i * 0.17,
          0.13,
          0.215,
          sign * (3.12 - i * 0.115),
          0.3 - i * 0.28,
          0,
          sign * 0.24,
        );
      }
      for (const side of [-1, 1]) {
        box(
          white,
          0.11,
          0.42,
          0.12,
          sign * 2.29,
          side * 0.15,
          0,
          side * sign * 0.57,
        );
      }
    }
    // Contrasting safety markings on both sides of the pylons.
    for (let i = 0; i < 24; i++) {
      const a = (tau * i) / 24;
      box(
        i % 3 === 0 ? white : blue,
        0.22,
        0.095,
        0.34,
        2.59 * Math.cos(a),
        2.59 * Math.sin(a),
        0,
        a,
      );
    }
  });
  preview = hoop.clone();
  preview.traverse((child) => {
    if (!child.isMesh) return;
    child.material = child.material.clone();
    child.material.color.setRGB(0.65, 0.8, 1);
  });
  crown = prop((box, ring) => {
    ring(white, 2.35, 0.072);
    for (const sign of [-1, 1]) {
      box(white, 0.84, 0.1, 0.22, sign * 3.09, 0.29, 0, sign * 0.24);
      box(white, 0.6, 0.1, 0.22, sign * 2.98, 0, 0, sign * 0.24);
    }
    box(white, 0.52, 0.52, 0.24, 0, 2.73, 0, Math.PI / 4);
  });
  spinner = prop((box, ring) => {
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6;
      ring(white, 2.84, 0.045, 0.57, a);
      box(
        white,
        0.16,
        0.16,
        0.15,
        2.84 * Math.cos(a),
        2.84 * Math.sin(a),
        0,
        a + Math.PI / 4,
      );
    }
  });
  finish = prop((box) => {
    for (let i = -6; i <= 6; i++)
      for (let j = 0; j < 3; j++)
        box(
          (i + j) % 2 ? white : ink,
          0.32,
          0.32,
          0.18,
          i * 0.32,
          2.76 + j * 0.32,
          0,
        );
  });
  hoop.add(crown, spinner, finish);
  root.add(hoop, preview);
  pad = prop((box, ring, piece) => {
    piece(new THREE.CylinderGeometry(2.06, 2.18, 0.12, 32), ink).rotateX(
      Math.PI / 2,
    );
    ring(0xff7400, 2, 0.095);
    ring(0xffe94d, 1.82, 0.08);
    for (let row = -1; row <= 1; row++)
      for (const sign of [-1, 1])
        box(
          row === 1 ? white : 0xffbd08,
          1.05,
          0.25,
          0.04,
          0.43 * sign,
          -0.62 * row,
          0.1,
          sign * 0.49,
        );
  });
  // Lay the pad flat; its three V marks point down the outgoing line.
  pad.rotation.x = -Math.PI / 2;
  root.add(pad);
  const fleck = prop((box) => {
    for (const sign of [-1, 1]) {
      box(ink, 0.64, 0.2, 0.06, sign * 0.21, 0, 0, -sign * 0.53);
      box(white, 0.56, 0.11, 0.08, sign * 0.21, 0.012, 0, -sign * 0.53);
    }
  }).children[0];
  // A short animated racing line. The same pool is repositioned after a split.
  chevrons = new THREE.InstancedMesh(fleck.geometry, fleck.material, 9);
  chevrons.frustumCulled = false;
  chevrons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(chevrons);
  chase = new THREE.Object3D();
  flash = new THREE.Mesh(
    new THREE.TorusGeometry(2.25, 0.07, 5, 56),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
  );
  root.add(flash);
}

export function initRush() {
  root.name = "Sky Rush";
  root.visible = false;
  root.userData.excludeFromAO = true;
  buildGate();
  scene.add(root);
}

function placeGate(object, g, origin) {
  object.position.copy(g);
  object.rotation.y = Math.atan2(g.x - origin.x, g.z - origin.z);
}

function chooseGate() {
  const current = gates[rush.index];
  const next = gates[rush.index + 1];
  rush.target.copy(current);
  rush.kind = current.kind;
  placeGate(hoop, current, from);
  preview.visible = !!next;
  if (next) placeGate(preview, next, current);
  finish.visible = current.kind === "finish";
  const launch = current.kind === "launch";
  rimColor
    .setHex(launch ? 0xff9100 : finish.visible ? 0xff26a2 : 0x00efff)
    .multiplyScalar(4);
  crown.children[0].material.color.copy(rimColor);
  spinner.children[0].material.color.copy(rimColor);
  chevrons.material.color.copy(rimColor);
  pad.visible = launch;
  if (launch) {
    pad.position.set(current.x, current.y - RUSH_HEIGHT + 0.08, current.z);
    pad.rotation.set(
      -Math.PI / 2,
      Math.atan2(next.x - current.x, next.z - current.z),
      0,
      "YXZ",
    );
  }
}

function guide(t) {
  const dx = rush.target.x - from.x,
    dz = rush.target.z - from.z;
  const length = Math.hypot(dx, dz);
  const count = Math.min(
    chevrons.instanceMatrix.count,
    Math.ceil(length / 2.2),
  );
  const y0 = from.y - RUSH_HEIGHT,
    y1 = rush.target.y - RUSH_HEIGHT;
  const rising = rush.kind === "air",
    falling = gates[rush.index - 1]?.kind === "air";
  chase.rotation.set(0.94, Math.atan2(dx, dz), 0, "YXZ");
  for (let i = 0; i < count; i++) {
    const f = (i + ((t * 1.9) % 1)) / count;
    const h = rising ? 1 - (1 - f) ** 2 : falling ? f * f : f;
    chase.position.set(
      from.x + dx * f,
      0.38 + y0 + (y1 - y0) * h,
      from.z + dz * f,
    );
    chase.scale.setScalar(Math.min(1, 6 * f, 6 * (1 - f)));
    chase.updateMatrix();
    chevrons.setMatrixAt(i, chase.matrix);
  }
  chevrons.count = count;
  chevrons.instanceMatrix.needsUpdate = true;
}

export function startRush(arena) {
  gates = courses[arena].gates;
  Object.assign(rush, {
    index: 0,
    total: gates.length,
    finished: false,
    elapsed: 0,
    launches: 0,
    airborne: false,
  });
  rush.splits.length = 0;
  from.copy(player.pos);
  from.y += RUSH_HEIGHT;
  flight = burst = 0;
  root.visible = true;
  flash.visible = false;
  spinner.rotation.z = 0;
  chooseGate();
  guide(0);
}

export function stopRush() {
  root.visible = false;
  rush.airborne = false;
  flight = burst = 0;
}

function launch() {
  // Solve the real gravity arc so the player reaches the ring at its apex.
  // Aim assist applies to velocity only; dash and double jump still work.
  const height = Math.max(1, rush.target.y - RUSH_HEIGHT - player.pos.y);
  player.vy = Math.sqrt(2 * GRAVITY * height);
  flight = player.vy / GRAVITY;
  player.onGround = false;
  player.jumps = 1;
  player.sliding = player.dashTime = 0;
  player.vel.subVectors(rush.target, player.pos);
  player.vel.y = 0;
  player.vel.multiplyScalar(1 / flight).clampLength(0, LIFT_SPEED);
  rush.launches++;
  rush.airborne = true;
  spawnP(player.pos, 28, 0xffb82d, 4, 0.58, -5, 9);
}

function clearGate() {
  const lift = rush.kind === "launch";
  flash.position.copy(rush.target);
  flash.rotation.copy(hoop.rotation);
  flash.material.color.copy(rimColor);
  burst = 0.32;
  // Radial spray at the outer edge leaves the centre of the view clear.
  for (let i = 0; i < 18; i++) {
    const a = (tau * i) / 18;
    point.set(2.38 * Math.cos(a), 2.38 * Math.sin(a), 0);
    point.applyQuaternion(hoop.quaternion).add(rush.target);
    spawnP(point, 3, i % 2 ? 0xffffff : rimColor, 2, 0.55, -4, 2.5);
  }
  player.dashCd = 0;
  rush.splits.push(rush.elapsed);
  rush.index++;
  if (rush.index === gates.length) {
    rush.finished = true;
    stopRush();
    return;
  }
  from.copy(rush.target);
  chooseGate();
  if (lift) launch();
}

export function updateRush(dt) {
  if (!root.visible || rush.finished) return;
  rush.elapsed += dt;
  const pos = player.pos;
  if (rush.airborne) {
    flight -= dt;
    if (player.onGround) rush.airborne = false;
    else if (rush.kind === "air" && flight > 0.04) {
      offset.subVectors(rush.target, pos);
      offset.y = 0;
      offset.multiplyScalar(1 / flight).clampLength(0, LIFT_SPEED);
      player.vel.lerp(offset, 1 - Math.exp(-LIFT_ASSIST * dt));
    }
  }
  offset.subVectors(rush.target, pos);
  const distance = Math.hypot(offset.x, offset.z);
  const delta = offset.y - RUSH_HEIGHT;
  if (
    distance <= RUSH_RADIUS &&
    delta <= RUSH_HEIGHT - 0.1 &&
    delta >= -RUSH_HEIGHT - 0.3
  )
    clearGate();
  else if (rush.kind === "air" && !rush.airborne) {
    // A miss is recoverable without resetting a good run. A rescue pad
    // under the airborne gate springs a grounded player back through it.
    pad.visible = true;
    pad.position.set(rush.target.x, 0.1, rush.target.z);
    if (player.onGround && distance < 3) {
      pad.visible = false;
      launch();
    }
  }
  if (rush.finished) return;
  spinner.rotation.z = rush.elapsed * 1.6;
  guide(rush.elapsed);
  burst = Math.max(0, burst - dt);
  flash.visible = burst > 0;
  if (flash.visible) {
    flash.scale.setScalar(1 + (0.32 - burst) * 3);
    flash.material.opacity = burst / 0.32;
  }
}
