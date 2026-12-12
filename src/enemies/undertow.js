import * as THREE from "three";
import { player, state } from "../core/state.js";
import { resolveCollision } from "../core/collision.js";
import { beep, noiseHit } from "../core/audio.js";
import { spawnP } from "../vfx/particles.js";
import { hurtPlayer } from "../player/controller.js";
import { mergeParts } from "./waterCreature.js";
import {
  GEYSER_RADIUS,
  GEYSER_DAMAGE,
  BREAKER_RANGE,
  BREAKER_SPEED,
  BREAKER_HEIGHT,
  BREAKER_DAMAGE,
  BREAKER_GAP,
  UNDERTOW_ATTACKS,
  UNDERTOW_CHASE,
  UNDERTOW_RISE,
  UNDERTOW_REACH,
  UNDERTOW_TELLS,
  UNDERTOW_ARMOR,
  UNDERTOW_OPEN,
  UNDERTOW_VOLLEY_GAP,
  ARMOR_PIERCE,
  CORE_WINDOW,
  CORE_CHARGE,
  SMASH_DAMAGE,
  SMASH_FALL,
  SMASH_RECOVERY,
  SMASH_RADIUS,
  SIDE_GEYSER_SCALE,
  SIDE_GEYSER_OFFSET,
} from "../config/monsters.js";

import { MAX_CHARGE } from "../config/session.js";

// A single gold fan of reef spines and pearls around a moving, luminous eye.
// Geometry and immutable materials are shared by the prewarmed Brute slots.
const jewel = new THREE.SphereGeometry(1, 18, 12);
const crownMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.38,
  roughness: 0.28,
  emissive: 0xc74516,
  emissiveIntensity: 0.55,
});
const dark = new THREE.MeshBasicMaterial({ color: 0x12042b });
const phaseColors = [0, 0x3cfff4, 0xffac25, 0xff296e];
const rim = new THREE.MeshBasicMaterial({ color: 0xffeeb5 });
const wall = new THREE.CylinderGeometry(1, 1, 1, 96, 1, true);
const crest = new THREE.RingGeometry(0.975, 1.006, 96).rotateX(-Math.PI / 2);
const surf = new THREE.MeshBasicMaterial({
  color: 0xff3265,
  transparent: true,
  opacity: 0.72,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const point = new THREE.Vector3();
const targetBody = { feet: 0, height: 0, floor: 0, ceiling: Infinity };
let crownGeo;
function buildCrown() {
  const parts = [];
  for (let i = -5; i <= 5; i++) {
    const a = i * 0.245,
      x = Math.sin(a),
      y = Math.cos(a);
    const h = i % 2 === 0 ? 1.04 : 0.71;
    parts.push(
      {
        g: new THREE.ConeGeometry(0.19, h, 5)
          .rotateZ(-a)
          .translate(x * 1.32, 1.02 + y * 1.32, -0.14),
        color: i % 2 === 0 ? 0xffad37 : 0xef544c,
      },
      {
        g: new THREE.SphereGeometry(0.076, 10, 6).translate(
          x * (1.32 + h / 2),
          1.02 + y * (1.32 + h / 2),
          -0.14,
        ),
        color: 0xffecaa,
      },
    );
  }
  parts.push(
    {
      g: new THREE.TorusGeometry(0.52, 0.085, 8, 36).translate(0, 1, 0.4),
      color: 0xffc24b,
    },
    {
      g: new THREE.TorusGeometry(0.6, 0.045, 8, 36).translate(0, 1, 0.38),
      color: 0x751438,
    },
  );
  return mergeParts(parts);
}

// All six arms deform in one indexed mesh. The illuminated suction cups share
// an instanced draw. Both buffers are written in place, including on reuse.
const steps = 28,
  sides = 12,
  arms = 6;
const armStride = (steps + 1) * sides;
const suckerGeo = new THREE.TorusGeometry(1, 0.27, 5, 10);
const flesh = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.24,
  metalness: 0.24,
  emissive: 0x130b36,
});
const colors = [
  0x70fff6, 0x2174ad, 0x563799, 0x1d275e, 0x151946, 0x191b4d, 0x232164,
];
const sockets = [4, 7, 10, 13, 16, 19, 22, 25];
const sine = new Float32Array(sides),
  cosine = new Float32Array(sides);
for (let j = 0; j < sides; j++) {
  const angle = (j * Math.PI * 2) / sides;
  sine[j] = Math.sin(angle);
  cosine[j] = Math.cos(angle);
}
function makeArms(parent) {
  const geo = new THREE.BufferGeometry(),
    idx = [];
  const count = armStride * arms;
  const position = new THREE.BufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.BufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const j = i % sides;
    const step = Math.floor((i % armStride) / sides);
    const band = step === 9 || step === 21;
    c.setHex(colors[Math.min(j, sides - j)]).multiplyScalar(band ? 1.65 : 1);
    color.setXYZ(i, c.r, c.g, c.b);
    if (step === steps) continue;
    const next = j === sides - 1 ? i - j : i + 1;
    idx.push(i, next, i + sides, next, next + sides, i + sides);
  }
  geo.setIndex(idx);
  geo.setAttribute("position", position);
  geo.setAttribute("normal", normal);
  geo.setAttribute("color", color);
  const skin = new THREE.Mesh(geo, flesh);
  const cups = new THREE.InstancedMesh(
    suckerGeo,
    new THREE.MeshBasicMaterial(),
    sockets.length * arms,
  );
  cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  skin.frustumCulled = cups.frustumCulled = false;
  // Keep the unlit loops out of AO's override pass.
  cups.userData.excludeFromAO = true;
  parent.add(skin, cups);
  return { position, normal, cups };
}

const knots = Array.from({ length: 7 }, () => new THREE.Vector3());
const spine = new THREE.CatmullRomCurve3(knots);
const samples = Array.from({ length: steps + 1 }, () => new THREE.Vector3());
const tangent = new THREE.Vector3(),
  side = new THREE.Vector3(),
  front = new THREE.Vector3();
const mat = new THREE.Matrix4(),
  tip = new THREE.Vector3();
const smooth = THREE.MathUtils.smoothstep;

function curl(e, arm) {
  const { position, normal, cups } = e.undertow.arms;
  const hand = arm % 2 === 0 ? 1 : -1;
  const pair = arm >> 1;
  const t = e.phase * 0.41 + pair * 1.6 + hand * 0.48;
  const swish = Math.sin(t) * 0.26;
  const wave = Math.cos(t * 1.37) * 0.18;
  const lift =
    e.state === "windup" || (e.state === "attack" && e.pattern === 3)
      ? e.windupProgress
      : 0;
  const rise =
    e.state === "rise" ? smooth(1 - e.stateT / UNDERTOW_RISE, 0, 1) : 1;
  const [root, a, b, c, d, f, g] = knots;
  root.set(0.38, 0.78, -0.16);
  if (pair === 0) {
    // Paired hooked arms above the crown.
    a.set(0.98, 0.6, -0.1);
    b.set(1.51 + swish, 1.08, -0.32);
    c.set(1.62 + wave, 2.05 + swish, -0.74);
    d.set(1.34 + swish, 2.71 + lift * 0.29, -0.5);
    f.set(0.82 + swish, 2.8 + wave + lift * 0.35, -0.19);
    g.set(0.65 + swish, 2.46 + wave + lift * 0.5, 0.07);
  } else if (pair === 1) {
    // The heavy pair winds up, lands at the marked point, then pulls back.
    const raised = e.pattern === 3 ? lift : lift * 0.35;
    a.set(1.08, 0.45, 0);
    b.set(1.61, 0.83 + raised * 0.62, 0.2);
    c.set(2.15 + swish, 1.19 + wave + raised, 0.67);
    d.set(2.42 + swish, 1.69 + wave + raised, 0.69);
    f.set(2.27 + swish, 2.04 + raised, 0.26);
    g.set(1.97 + wave, 1.89 + swish + raised, -0.06);
  } else {
    // Ground-skimming outriggers.
    a.set(0.82, 0.49, -0.12);
    b.set(1.24 + wave, 0.19, 0.32);
    c.set(1.72 + wave, 0.22, 1.11);
    d.set(2.32 + swish, 0.27, 1.29);
    f.set(2.83 + swish, 0.58 + wave, 0.98);
    g.set(2.87 + swish, 0.98 + wave + lift * 0.46, 0.61);
  }
  for (const v of knots) {
    v.x *= hand;
    v.y *= 0.4 + 0.6 * rise;
  }
  if (pair === 1 && e.pattern === 3 && e.state === "attack") {
    // The body can turn while the player evades. Convert the fixed world
    // destination back to its new local frame before deforming each arm.
    const age = -e.stateT;
    const impact =
      smooth(age, 0, SMASH_FALL) *
      (1 - smooth(age, SMASH_FALL + 0.09, SMASH_FALL + SMASH_RECOVERY));
    tip.set(
      e.targetX + hand * e.rightX * 1.6,
      e.targetY + 0.05,
      e.targetZ + hand * e.rightZ * 1.6,
    );
    e.g.worldToLocal(tip);
    for (let k = 2; k < knots.length; k++) {
      const u = (k - 1) / 5;
      point.lerpVectors(a, tip, u);
      point.y += Math.sin(Math.PI * u) * 1.55;
      knots[k].lerp(point, impact);
    }
  }
  for (let i = 0; i <= steps; i++) spine.getPoint(i / steps, samples[i]);
  let socket = 0;
  for (let i = 0; i <= steps; i++) {
    const p = samples[i];
    // Transport the previous ring's frame along the spine. This avoids
    // reversing the row of cups when a tentacle points toward the camera.
    tangent
      .subVectors(samples[Math.min(steps, i + 1)], samples[Math.max(0, i - 1)])
      .normalize();
    if (i === 0) front.set(0, 0, 1);
    side.crossVectors(tangent, front);
    if (side.lengthSq() < 1e-8) side.set(0, 1, 0).cross(tangent);
    side.normalize();
    front.crossVectors(side, tangent).normalize();
    const u = i / steps;
    const radius =
      (pair === 1 ? 0.34 : 0.265) *
        (1 - u ** 1.65) *
        (1 + 0.045 * Math.cos(u * 18 + t)) +
      0.008;
    const offset = arm * armStride + i * sides;
    for (let j = 0; j < sides; j++) {
      const nx = front.x * cosine[j] + side.x * sine[j];
      const ny = front.y * cosine[j] + side.y * sine[j];
      const nz = front.z * cosine[j] + side.z * sine[j];
      position.setXYZ(
        offset + j,
        p.x + nx * radius,
        p.y + ny * radius,
        p.z + nz * radius,
      );
      normal.setXYZ(offset + j, nx, ny, nz);
    }
    if (i === sockets[socket]) {
      const r = radius * 0.37;
      mat.makeBasis(side, tangent, front);
      mat.scale(point.set(r, r * 1.13, r));
      mat.setPosition(point.copy(p).addScaledVector(front, radius));
      cups.setMatrixAt(arm * sockets.length + socket++, mat);
    }
  }
}

const poolGeo = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
const poolMat = new THREE.MeshBasicMaterial({
  color: 0xff2364,
  transparent: true,
  opacity: 0.27,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const dangerMat = new THREE.MeshBasicMaterial({
  color: 0xff416e,
  side: THREE.DoubleSide,
});
const bands = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);

// Bake the luminous edge of a rising plume. The center remains open so
// someone standing in the eruption can still see and react to the fight.
function makePlume() {
  const pieces = [];
  for (let i = 0; i < 18; i++) {
    const a = (i * Math.PI) / 9;
    const h = 0.7 + 0.3 * Math.cos(i * 2.1);
    const g = new THREE.CylinderGeometry(0.019, 0.15, h, 6);
    g.translate(0, h / 2, 0)
      .rotateZ(-0.21)
      .translate(0.66, 0, 0)
      .rotateY(a);
    pieces.push({
      g,
      color: i % 3 === 0 ? 0xeeffff : i % 3 === 1 ? 0x1da3ff : 0x27e8ff,
    });
  }
  return mergeParts(pieces);
}
const plumeGeo = makePlume();
const plumeMat = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
});

function makeMark(parent) {
  const mark = new THREE.Group();
  const fill = new THREE.Mesh(poolGeo, poolMat);
  const edge = new THREE.Mesh(bands, dangerMat);
  const timer = new THREE.Mesh(crest, rim);
  timer.position.y = 0.016;
  mark.add(fill, edge, timer);
  const plume = new THREE.Mesh(plumeGeo, plumeMat);
  parent.add(mark, plume);
  return { mark, timer, plume };
}

function makeHalo() {
  const pieces = [];
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const gem = new THREE.OctahedronGeometry(1).scale(
      0.04,
      i % 4 === 0 ? 0.19 : 0.09,
      0.06,
    );
    gem.translate(0, 0.73, 0).rotateZ(a);
    // OctahedronGeometry is non-indexed. mergeParts consumes indices.
    gem.setIndex(
      Array.from({ length: gem.attributes.position.count }, (_, i) => i),
    );
    pieces.push({ g: gem });
  }
  return mergeParts(pieces);
}
const haloGeo = makeHalo();

export function makeUndertowRig(parent) {
  const rig = new THREE.Group();
  const crown = new THREE.Mesh((crownGeo ??= buildCrown()), crownMat);
  const iris = new THREE.Mesh(jewel, new THREE.MeshBasicMaterial());
  iris.position.set(0, 1, 0.41);
  iris.scale.set(0.5, 0.5, 0.29);
  const pupil = new THREE.Mesh(jewel, dark);
  pupil.position.set(0, 1, 0.67);
  pupil.scale.set(0.105, 0.38, 0.065);
  const glint = new THREE.Mesh(jewel, rim);
  glint.position.set(-0.11, 1.14, 0.69);
  glint.scale.setScalar(0.074);
  const halo = new THREE.Mesh(haloGeo, iris.material);
  halo.position.set(0, 1, 0.51);
  const field = new THREE.Group();
  rig.add(crown, iris, pupil, glint, halo, field);
  parent.add(rig);
  const arms = makeArms(rig);
  const waves = [];
  for (let i = 0; i < 2; i++) {
    const wave = new THREE.Group();
    const foam = new THREE.Mesh(crest, rim);
    foam.position.y = 0.5;
    wave.add(new THREE.Mesh(wall, surf), foam);
    field.add(wave);
    waves.push(wave);
  }
  const marks = Array.from({ length: 3 }, () => makeMark(field));
  field.traverse((node) => {
    if (node.isMesh) node.userData.excludeFromAO = true;
  });
  return { rig, iris, pupil, halo, arms, field, waves, marks };
}

export function undertowDamage(e, dmg) {
  // A closed eye still takes damage. Players can always finish the fight,
  // even if they miss the vulnerable window or only cast powers.
  if (dmg >= ARMOR_PIERCE) return dmg;
  return dmg * (e.exposed ? UNDERTOW_OPEN : UNDERTOW_ARMOR);
}

function sprayRing(x, y, z, r, n, color, size, speed) {
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n;
    point.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    spawnP(point, size, color, 2.2, 0.8, -7, speed);
  }
}

export function breakUndertow(e) {
  const { position } = e.undertow.arms;
  e.g.updateWorldMatrix(true, false);
  // Unravel along the actual curves instead of bursting only at the eye.
  for (let arm = 0; arm < arms; arm++) {
    for (let step = 6; step <= steps; step += 4) {
      point
        .fromBufferAttribute(position, arm * armStride + step * sides)
        .applyMatrix4(e.g.matrixWorld);
      spawnP(
        point,
        6,
        step % 8 === 2 ? 0xffcf35 : 0x59efff,
        4.1,
        1.25,
        -9,
        4.7,
      );
    }
  }
  sprayRing(e.pos.x, 0.32, e.pos.z, 3, 28, 0xa7fbff, 3, 11);
  state.shake = Math.max(state.shake, 0.58);
}

const offsets = [0, -SIDE_GEYSER_OFFSET, SIDE_GEYSER_OFFSET];
function markAttack(e) {
  const count = e.pattern === 2 && e.attackPhase > 1 ? 3 : 1;
  e.targetX = player.pos.x;
  e.targetZ = player.pos.z;
  const yaw = Math.atan2(e.targetX - e.pos.x, e.targetZ - e.pos.z);
  e.rightX = Math.cos(yaw);
  e.rightZ = -Math.sin(yaw);
  for (let i = 0; i < count; i++) {
    const m = e.undertow.marks[i];
    m.x = e.targetX + offsets[i] * e.rightX;
    m.z = e.targetZ + offsets[i] * e.rightZ;
    // Project each marker onto its own platform or the sand beneath it.
    targetBody.feet = player.pos.y;
    resolveCollision(
      point.set(m.x, player.pos.y, m.z),
      0.1,
      undefined,
      targetBody,
    );
    m.y = targetBody.floor;
    m.radius =
      e.pattern === 3
        ? SMASH_RADIUS
        : GEYSER_RADIUS * (i === 0 ? 1 : SIDE_GEYSER_SCALE);
    m.mark.visible = true;
  }
  e.targetY = e.undertow.marks[0].y;
}
function detonate(e) {
  for (const m of e.undertow.marks) {
    if (!m.mark.visible) continue;
    const dx = player.pos.x - m.x,
      dz = player.pos.z - m.z;
    if (dx * dx + dz * dz < m.radius * m.radius)
      hurtPlayer(e.pattern === 3 ? SMASH_DAMAGE : GEYSER_DAMAGE);
    sprayRing(
      m.x,
      m.y + 0.25,
      m.z,
      m.radius * 0.7,
      18,
      0x6be7ff,
      4,
      e.pattern === 3 ? 6 : 11,
    );
    m.mark.visible = false;
    m.plume.visible = e.pattern === 2;
  }
  state.shake = Math.max(state.shake, e.pattern === 3 ? 0.48 : 0.22);
  noiseHit(0.35, 0.2, 900);
}

function breakers(e, dist) {
  const count = e.attackPhase === 3 ? 2 : 1;
  const speed = BREAKER_SPEED + (e.attackPhase - 1) * 2;
  for (let i = 0; i < count; i++) {
    const age = -e.stateT - i * BREAKER_GAP;
    const r = age * speed;
    const wave = e.undertow.waves[i];
    wave.visible = r > 0 && r <= BREAKER_RANGE;
    if (wave.visible) wave.scale.set(r, BREAKER_HEIGHT, r);
    if (dist > BREAKER_RANGE || e.hits & (1 << i)) continue;
    // Resolve once even on a successful dodge. Never hit someone landing
    // behind the crest, or check the delayed second wave before it exists.
    if (dist <= r + 0.25 && age >= 0) {
      e.hits |= 1 << i;
      if (player.pos.y < BREAKER_HEIGHT) hurtPlayer(BREAKER_DAMAGE);
    } else if (dist - r < speed * 0.48) e.warning = "Jump!";
    else if (!e.warning)
      e.warning = i === 0 ? "Jump the wave" : "One more wave";
  }
  return -e.stateT > BREAKER_RANGE / speed + (count - 1) * BREAKER_GAP;
}

function expose(e) {
  e.state = "tired";
  e.stateT = CORE_WINDOW;
  e.exposed = true;
  e.windupProgress = 1;
  e.warning = "Eye open! Fire!";
  state.water = Math.min(MAX_CHARGE, state.water + CORE_CHARGE);
  point.copy(e.pos);
  point.y += e.s;
  spawnP(point, 38, 0xffdf3b, 6, 0.72, -5, 4);
  beep(980, 0.12, "sine", 0.06, 310);
}

// One active attack at a time. Windups commit the target and phase. Damage
// never advances or cuts off an attack once its warning has been shown.
export function updateUndertow(e, dt, dist, fireWaterJet) {
  const phase = e.hp <= e.maxHp / 3 ? 3 : e.hp <= (2 * e.maxHp) / 3 ? 2 : 1;
  if (phase > e.phaseIndex) {
    e.phaseIndex = phase;
    point.copy(e.pos);
    point.y += e.s;
    spawnP(point, 60, phaseColors[phase], 6, 1.1, -4, 5);
    beep(140, 0.2, "sawtooth", 0.06, 60);
  }
  e.stateT -= dt;
  e.warning = "";
  if (e.state === "rise") {
    const u = 1 - e.stateT / UNDERTOW_RISE;
    e.lift =
      -e.s * 0.85 * (1 - smooth(u, 0, 0.64)) + Math.sin(u * Math.PI) * 1.18;
    if (u >= 0.4 && u - dt / UNDERTOW_RISE < 0.4) {
      sprayRing(e.pos.x, 0.26, e.pos.z, 3.5, 36, 0x55ecff, 4, 9);
      state.shake = Math.max(state.shake, 0.35);
      noiseHit(0.3, 0.18, 300);
    }
    if (e.stateT > 0) return;
    e.state = "chase";
  }
  if (e.state === "tired") {
    e.windupProgress = Math.max(0, e.stateT / CORE_WINDOW);
    e.warning = "Eye open! Fire!";
    if (e.stateT > 0) return;
    e.exposed = false;
    e.state = "chase";
    e.stateT = UNDERTOW_CHASE[e.phaseIndex];
    const next = UNDERTOW_ATTACKS.indexOf(e.pattern) + 1;
    e.pattern = UNDERTOW_ATTACKS[next % UNDERTOW_ATTACKS.length];
    e.warning = "";
  }
  if (e.state === "chase" && e.stateT <= 0 && dist < UNDERTOW_REACH) {
    e.state = "windup";
    e.attackPhase = e.phaseIndex;
    if (e.pattern >= 2) markAttack(e);
    e.stateT = UNDERTOW_TELLS[e.pattern];
    beep(140, 0.2, "sawtooth", 0.06, 60);
  }
  if (e.state === "windup") {
    e.windupProgress = 1 - Math.max(e.stateT, 0) / UNDERTOW_TELLS[e.pattern];
    e.lift = 0.75 * e.windupProgress;
    if (e.pattern === 0)
      e.warning = e.attackPhase === 3 ? "Jump both waves" : "Jump the wave";
    if (e.pattern === 1) e.warning = "Strafe to dodge";
    if (e.pattern === 2) e.warning = "Dodge the geysers";
    if (e.pattern === 3) e.warning = "Smash! Dash out!";
    if (e.stateT > 0) return;
    e.state = "attack";
    e.stateT = 0;
    e.hits = 0;
    e.burstLeft = e.attackPhase + 2;
    e.burstT = 0;
    if (e.pattern === 0) {
      state.shake = Math.max(state.shake, 0.28);
      noiseHit(0.3, 0.18, 300);
    }
  }
  if (e.state !== "attack") return;
  let done;
  if (e.pattern === 0) {
    done = breakers(e, dist);
  } else if (e.pattern === 1) {
    e.warning = "Strafe to dodge";
    e.burstT -= dt;
    if (e.burstT <= 0) {
      fireWaterJet(e);
      e.burstLeft--;
      e.burstT = UNDERTOW_VOLLEY_GAP;
    }
    done = e.burstLeft === 0;
  } else if (e.pattern === 2) {
    detonate(e);
    done = true;
  } else {
    if (-e.stateT >= SMASH_FALL && e.hits === 0) {
      detonate(e);
      e.hits = 1;
    }
    if (!e.hits) e.warning = "Dash!";
    done = -e.stateT >= SMASH_FALL + SMASH_RECOVERY;
  }
  if (done) expose(e);
}

export function poseUndertow(e) {
  const { iris, pupil, halo, field, marks, arms: limbs } = e.undertow;
  const winding = e.state === "windup";
  const color = e.exposed ? 0xffc022 : phaseColors[e.phaseIndex];
  e.glow.userData.glow.color = color;
  iris.material.color
    .setHex(color)
    .multiplyScalar(e.exposed ? 3 : winding ? 2.6 : 1.55);
  pupil.scale.x = e.exposed
    ? 0.25
    : winding
      ? 0.055
      : 0.11 + 0.025 * Math.sin(e.phase);
  halo.rotation.z = e.phase * 0.17;
  halo.scale.setScalar(e.exposed ? 1.37 : 1 + 0.03 * Math.cos(e.phase));
  limbs.cups.material.color.setHex(color).multiplyScalar(winding ? 2.6 : 1.35);
  for (let i = 0; i < arms; i++) curl(e, i);
  limbs.cups.instanceMatrix.needsUpdate = true;
  limbs.position.needsUpdate = limbs.normal.needsUpdate = true;
  // Remove the Brute's scale and facing from the ground effects.
  field.scale.setScalar(1 / e.g.scale.x);
  field.rotation.y = -e.g.rotation.y;
  field.position.y = (BREAKER_HEIGHT / 2 - e.pos.y) / e.g.scale.x;
  for (const m of marks) {
    if (m.plume.visible) {
      const u = (CORE_WINDOW - e.stateT) / 0.58;
      if (u >= 1) m.plume.visible = false;
      else {
        const height = Math.max(
          0.02,
          smooth(u, 0, 0.23) * (1 - smooth(u, 0.24, 1)),
        );
        const radius = m.radius * (0.8 + 0.4 * u);
        m.plume.position.copy(m.mark.position);
        m.plume.scale.set(radius, 2 * m.radius * height, radius);
        m.plume.rotation.y = u;
      }
    }
    if (!m.mark.visible) continue;
    m.mark.position.set(
      m.x - e.pos.x,
      m.y + 0.05 - BREAKER_HEIGHT / 2,
      m.z - e.pos.z,
    );
    m.mark.scale.setScalar(m.radius);
    m.timer.scale.setScalar(Math.max(0.035, 1 - e.windupProgress));
  }
}
