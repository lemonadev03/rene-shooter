import * as THREE from "three";
import { camera, enemies, player, scene, state } from "../core/state.js";
import { emit } from "../core/events.js";
import { damageEnemy } from "../enemies/monsters.js";
import { updateHealthBar } from "../enemies/monsterModel.js";
import { setDamageGuard } from "./controller.js";
import { MAX_CHARGE } from "../config/session.js";
import { FLARE_MULT } from "../config/weapons.js";
import {
  GUARD_TIME,
  PERFECT_TIME,
  RECOVERY,
  PERFECT_RECOVERY,
  COUNTER_CHARGE,
  COUNTER_DAMAGE,
  COUNTER_RADIUS,
  COUNTER_TRAVEL,
} from "../config/breaker.js";

export const breaker = {
  active: 0,
  cooldown: 0,
  duration: RECOVERY,
  perfects: 0,
  blocks: 0,
};

const tau = 2 * Math.PI;
const guardSegments = 144;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const targets = [];
const origin = new THREE.Vector3();
const impact = new THREE.Vector3();
const drop = new THREE.Object3D();
const flashDuration = 0.24;
const washDuration = COUNTER_TRAVEL + 0.32;
let guard, wave, spray, cue;
let flash = 0,
  wash = 0;
let reflected = false;

// Indexed strips around a ring. Four-component vertex colors feather the
// edges without a texture, a second draw or a custom shader.
function surface(count, profile, place) {
  const xyz = [],
    rgba = [],
    indices = [];
  for (let i = 0; i <= count; i++) {
    const a = (tau * i) / count;
    for (let j = 0; j < profile.length; j++) {
      const [r, h, ...color] = profile[j];
      place(xyz, a, r, h);
      rgba.push(...color);
      if (i && j) {
        const v = i * profile.length + j,
          u = v - profile.length;
        indices.push(u - 1, u, v, u - 1, v, v - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(rgba, 4));
  g.setIndex(indices);
  return new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    }),
  );
}

function shield() {
  // Fluted, hollow, camera-facing shell. The illuminated arc counts down
  // clockwise. The center stays transparent throughout the cast.
  const mesh = surface(
    guardSegments,
    [
      [0.68, 0, 0.03, 0.34, 0.88, 0],
      [0.79, 0.03, 0.02, 0.57, 1, 0.23],
      [0.8, 0.03, 0.5, 1.8, 2, 0.9],
      [0.81, 0.03, 0.1, 1, 1.5, 0.35],
      [0.96, 0.09, 0.03, 0.58, 1, 0.08],
      [1, 0.12, 0.16, 1.1, 1.6, 0.62],
      [1.025, 0.12, 0.86, 2.1, 2.5, 0.94],
      [1.13, 0.14, 0.17, 0.75, 1, 0],
    ],
    (vertices, a, r, h) => {
      const scallop = Math.max(0, Math.cos(12 * a)) ** 4;
      const radius = r + h * scallop;
      vertices.push(-Math.sin(a) * radius, Math.cos(a) * radius, h);
    },
  );
  mesh.material.depthTest = false;
  mesh.renderOrder = 20;
  return mesh;
}

function tide() {
  // A rolling lip over a translucent trough, then two strands of foam.
  return surface(
    192,
    [
      [0.57, 0.025, 0.07, 0.35, 0.91, 0],
      [0.74, 0.06, 0.08, 0.9, 1.2, 0.29],
      [0.78, 0.08, 0.75, 1.8, 2.1, 0.78],
      [0.79, 0.09, 0.12, 0.69, 1, 0.22],
      [0.91, 0.32, 0.01, 0.23, 0.92, 0.46],
      [0.945, 0.82, 0.03, 0.9, 1.45, 0.59],
      [0.965, 1, 0.59, 1.7, 1.9, 0.89],
      [0.987, 1.05, 2.6, 2.75, 2.8, 0.95],
      [1, 0.96, 0.77, 1.7, 2.15, 0.3],
      [1.012, 0.79, 0.16, 0.86, 1.6, 0],
    ],
    (vertices, a, r, h) => {
      const crest =
        1 +
        0.21 * Math.sin(13 * a) +
        0.35 * Math.cos(29 * a) +
        0.23 * Math.sin(41 * a);
      const radius = r + 0.009 * Math.sin(18 * a) + 0.006 * Math.cos(51 * a);
      vertices.push(Math.sin(a) * radius, h * crest, Math.cos(a) * radius);
    },
  );
}

function droplets() {
  const mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    120,
  );
  const tint = new THREE.Color();
  for (let i = 0; i < mesh.count; i++) {
    mesh.setColorAt(
      i,
      tint
        .setHex([0xaaffff, 0xffffff, 0x3ed1ff, 0xffda52][i % 4])
        .multiplyScalar(2),
    );
  }
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

export function initBreaker(onCue) {
  cue = onCue;
  if (guard) return;
  guard = shield();
  wave = tide();
  spray = droplets();
  guard.name = "Reversal guard";
  wave.name = "Reversal tide";
  spray.name = "Reversal foam";
  for (const mesh of [guard, wave, spray]) {
    // Prewarm the same three meshes once, well below the sand.
    mesh.position.y = -100;
    mesh.userData.excludeFromAO = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  setDamageGuard(absorb);
}

export function resetBreaker() {
  breaker.active = breaker.cooldown = breaker.blocks = breaker.perfects = 0;
  breaker.duration = RECOVERY;
  flash = wash = 0;
  reflected = false;
  targets.length = 0;
  guard.visible = wave.visible = spray.visible = false;
}

export function tryBreaker() {
  if (state.mode !== "play" || state.game === "rush" || breaker.cooldown > 0)
    return false;
  breaker.active = GUARD_TIME;
  breaker.duration = breaker.cooldown = RECOVERY;
  guard.visible = true;
  drawGuard();
  cue?.("guard");
  return true;
}

function perfectWindow() {
  return breaker.active >= GUARD_TIME - PERFECT_TIME - 1e-8;
}

function absorb() {
  if (!breaker.active || state.game === "rush") return false;
  reflected = perfectWindow();
  breaker.active = 0;
  flash = flashDuration;
  if (reflected) {
    breaker.perfects++;
    breaker.duration = breaker.cooldown = PERFECT_RECOVERY;
    state.water = Math.min(MAX_CHARGE, state.water + COUNTER_CHARGE);
    if (!reduced.matches) state.shake = Math.max(state.shake, 0.34);
    // Defer hits until the next simulation tick. The intercept may be in
    // the middle of updating monsters, resolving a jet, or killing a Sweller.
    origin.copy(player.pos);
    wave.position.copy(origin);
    spray.position.copy(origin);
    for (const enemy of enemies) if (!enemy.dead) targets.push(enemy);
    wash = washDuration;
  } else breaker.blocks++;
  drawGuard();
  cue?.(reflected ? "perfect" : "block");
  return true;
}

function drawGuard() {
  const t = flash / flashDuration;
  const gold = flash ? reflected : perfectWindow();
  const slice = flash ? 1 : breaker.active / GUARD_TIME;
  const fade = flash ? t : Math.min(1, breaker.active * 12);
  const expansion = flash ? 0.78 * (1 - t) : 0.48 * (1 - slice);
  const scale = reduced.matches ? 1 : 1 + expansion;
  guard.position
    .set(0, 0, -0.72)
    .applyQuaternion(camera.quaternion)
    .add(camera.position);
  guard.quaternion.copy(camera.quaternion);
  const radius =
    0.36 *
    Math.tan((camera.fov * Math.PI) / 360) *
    Math.min(1, camera.aspect) *
    scale;
  guard.scale.set(radius, radius, 0.43);
  guard.geometry.setDrawRange(
    0,
    Math.ceil(guardSegments * slice) *
      (guard.geometry.index.count / guardSegments),
  );
  if (gold) guard.material.color.setRGB(3, 0.73, 0.09);
  else guard.material.color.setRGB(1, 1, 1);
  guard.material.opacity = fade * (reduced.matches ? 0.53 : 0.84);
}

function counterHits(radius) {
  const dmg = state.perks.flare
    ? Math.round(COUNTER_DAMAGE * FLARE_MULT)
    : COUNTER_DAMAGE;
  // Only creatures present on impact can be swept up. A dasher crossing
  // the front between ticks still gets hit. Splitter offspring are spared.
  for (let i = targets.length - 1; i >= 0; i--) {
    const e = targets[i];
    if (!e || e.dead) continue;
    if (Math.hypot(e.pos.x - origin.x, e.pos.z - origin.z) > radius) continue;
    targets[i] = null;
    impact.copy(e.pos);
    impact.y += e.s * (e.boss ? 1 : 0.7);
    damageEnemy(e, dmg, impact);
    updateHealthBar(e);
    emit("hit", { enemy: e, pos: impact, dmg, killed: !!e.dead });
    if (e.dead) emit("kill", { enemy: e, pos: impact });
    if (state.mode !== "play") return;
  }
}

function drawWave(radius) {
  const age = washDuration - wash;
  const fade = Math.min(1, wash / (washDuration - COUNTER_TRAVEL));
  const rise = Math.min(1, age * 6);
  wave.visible = true;
  wave.scale.set(radius, (0.32 + rise * 0.85) * fade, radius);
  wave.material.opacity = fade * (reduced.matches ? 0.44 : 0.9);
  spray.visible = !reduced.matches;
  if (reduced.matches) return;
  wave.rotation.y = 0.26 * age;
  spray.material.opacity = fade;
  for (let i = 0; i < spray.count; i++) {
    const a = i * 2.399963;
    const t = age * (1 + 0.28 * Math.sin(13 * i));
    const r = radius * (0.915 + 0.12 * Math.cos(5 * i)) + 0.9 * t;
    const h = 0.17 + t * (6.9 + 3.7 * Math.sin(7 * i) - 10 * t);
    const size =
      (0.048 + 0.025 * Math.cos(3 * i)) *
      Math.min(1, Math.max(0, h * 4)) *
      fade;
    drop.position.set(Math.sin(a) * r, h, Math.cos(a) * r);
    drop.rotation.set(0, a, 0);
    drop.rotateX(3.8 * t + 0.27);
    drop.scale.set(size, size * (i % 3 === 0 ? 3.2 : 1.4), size);
    drop.updateMatrix();
    spray.setMatrixAt(i, drop.matrix);
  }
  spray.instanceMatrix.needsUpdate = true;
}

function reach(timeLeft) {
  const t = Math.min(1, (washDuration - timeLeft) / COUNTER_TRAVEL);
  return COUNTER_RADIUS * t * (2 - t);
}

export function updateBreaker(dt) {
  if (state.mode !== "play" || state.game === "rush" || !breaker.cooldown)
    return;
  breaker.cooldown = Math.max(0, breaker.cooldown - dt);
  if (breaker.cooldown < 1e-8) {
    breaker.cooldown = 0;
    cue?.("ready");
  }
  if (breaker.active || flash) {
    breaker.active = Math.max(0, breaker.active - dt);
    if (breaker.active < 1e-8) breaker.active = 0;
    flash = Math.max(0, flash - dt);
    guard.visible = breaker.active > 0 || flash > 0;
    if (guard.visible) drawGuard();
  }
  if (wash) {
    const old = reach(wash);
    wash = Math.max(0, wash - dt);
    const radius = reach(wash);
    if (radius > old) counterHits(radius);
    if (state.mode !== "play") return;
    if (wash > 0) drawWave(radius);
    else {
      wave.visible = spray.visible = false;
      targets.length = 0;
    }
  }
}
