import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  state,
  player,
  camera,
  scene,
  enemies,
  waterJets,
} from "../core/state.js";
import { projectileHitsSolid } from "../core/collision.js";
import { emit } from "../core/events.js";
import { updateHealthBar } from "../enemies/monsterModel.js";
import { damageEnemy } from "../enemies/monsters.js";
import { FLARE_MULT } from "../config/weapons.js";
import { spawnP } from "../vfx/particles.js";
import {
  COOLDOWNS,
  STASIS_DURATION,
  NOVA_RADIUS,
  NOVA_DURATION,
  NOVA_DAMAGE,
  NOVA_FALLOFF,
  SURGE_TARGETS,
  SURGE_RANGE,
  SURGE_REACH,
  SURGE_DAMAGE,
  SURGE_RETENTION,
} from "../config/powers.js";

const keys = Object.keys(COOLDOWNS);
const tau = Math.PI * 2;
const origin = new THREE.Vector3();
const point = new THREE.Vector3();
const projected = new THREE.Vector3();
let nova, ice, lightning;
let novaTime = 0,
  novaCast = 0,
  arcTime = 0,
  strikePending = false;
const arcDuration = 0.48;

// Bake each effect's color gradient into one mesh. Values over one illuminate
// the bloom pass without adding lights or changing the scene's shader variants.
function tint(geometry, red, green, blue) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < colors.length; i += 3) {
    colors[i] = red;
    colors[i + 1] = green;
    colors[i + 2] = blue;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function material() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
}

function solarCrest() {
  const parts = [];
  for (const [r, h, w] of [
    [1, 0.14, 0.024],
    [0.93, 0.26, 0.008],
    [0.73, 0.08, 0.012],
  ]) {
    const ring = new THREE.RingGeometry(r - w, r, 96)
      .rotateX(-Math.PI / 2)
      .translate(0, h, 0);
    parts.push(tint(ring, 5, 1.65, 0.12));
  }
  for (let i = 0; i < 64; i++) {
    const a = (i * tau) / 64;
    const h = i % 4 === 0 ? 1.6 : 0.38 + 0.3 * Math.cos(7 * a);
    const ray = new THREE.ConeGeometry(1, h, 4)
      .scale(0.012, 1, 0.016)
      .translate(0, h / 2, 0.984)
      .rotateY(a);
    parts.push(tint(ray, 4.2, i % 4 === 0 ? 1.7 : 0.42, 0.06));
  }
  return new THREE.Mesh(mergeGeometries(parts), material());
}

// One instanced draw covers the whole pack and any incoming jets. The visual
// cap never limits who is frozen; gameplay is gated by state.stasis.
const iceCapacity = 64;
const transform = new THREE.Object3D();
function crystalCages() {
  const parts = [];
  for (const side of [-1, 1]) {
    const orbit = new THREE.TorusGeometry(1, 0.018, 4, 36)
      .rotateX(Math.PI / 2)
      .rotateZ(side * 0.48);
    parts.push(tint(orbit, 0.12, 2.3, 4.5));
  }
  for (let i = 0; i < 8; i++) {
    const crystal = new THREE.SphereGeometry(1, 4, 2)
      .scale(0.095, 0.28, 0.095)
      .translate(0, i % 2 ? 0.46 : -0.46, 0.94)
      .rotateY((i * tau) / 8);
    parts.push(tint(crystal, 0.52, 2.8, 4.2));
  }
  const mesh = new THREE.InstancedMesh(
    mergeGeometries(parts),
    material(),
    iceCapacity,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 1; // A single instance suffices during warmup.
  return mesh;
}
function cage(pos, height, size) {
  if (ice.count >= iceCapacity) return;
  transform.position.copy(pos);
  transform.position.y += height;
  transform.rotation.y = state.stasis * 1.3 + ice.count;
  transform.scale.setScalar(size);
  transform.updateMatrix();
  ice.setMatrixAt(ice.count++, transform.matrix);
}
function freeze() {
  ice.count = 0;
  for (const e of enemies) {
    if (e.dead) continue;
    // Normal monster updates pause, but incoming damage still affects the bar.
    updateHealthBar(e);
    cage(e.pos, (e.boss ? 1 : 0.72) * e.s, e.s * (e.boss ? 1.52 : 1.05));
  }
  for (const jet of waterJets) cage(jet.m.position, 0, 0.36);
  ice.instanceMatrix.needsUpdate = true;
  ice.material.opacity =
    Math.min(1, state.stasis * 4) * (0.73 + 0.16 * Math.sin(state.stasis * 8));
  ice.visible = ice.count > 0;
}

function center(e) {
  point.copy(e.pos);
  point.y += (e.boss ? 1 : 0.7) * e.s;
  return point;
}
function strike(enemy, dmg, color) {
  if (state.perks.flare) dmg = Math.round(dmg * FLARE_MULT);
  center(enemy);
  damageEnemy(enemy, dmg, point);
  emit("hit", { enemy, pos: point, dmg, killed: !!enemy.dead });
  if (enemy.dead) emit("kill", { enemy, pos: point });
  spawnP(point, 15, color, 3.6, 0.5, -2, 2.8);
}
function expand(dt) {
  const oldRadius = (1 - novaTime / NOVA_DURATION) * NOVA_RADIUS;
  novaTime = Math.max(0, novaTime - dt);
  const radius = (1 - novaTime / NOVA_DURATION) * NOVA_RADIUS;
  nova.scale.set(radius, 0.7 + 0.3 * Math.sin(radius), radius);
  nova.rotation.y = radius * 0.07;
  nova.material.opacity = Math.min(1, novaTime * 8);
  nova.visible = novaTime > 0;
  // Take the length once so children from a split cannot take the same hit.
  const count = enemies.length;
  for (let i = 0; i < count; i++) {
    const e = enemies[i];
    if (e.dead || e.novaCast === novaCast) continue;
    const d = origin.distanceTo(e.pos);
    if (d > radius || d < oldRadius - 1.2) continue;
    e.novaCast = novaCast;
    const damage = NOVA_DAMAGE * (1 - ((1 - NOVA_FALLOFF) * d) / NOVA_RADIUS);
    strike(e, Math.round(damage), 0xffb724);
    if (state.mode !== "play") return;
  }
}

// A bolt is a camera-facing ribbon with a white core and violet outer edge.
// Only its positions are rewritten during a flash, even for six targets.
const steps = 18;
const links = [];
const anchors = Array.from(
  { length: SURGE_TARGETS + 1 },
  () => new THREE.Vector3(),
);
const along = new THREE.Vector3(),
  side = new THREE.Vector3(),
  eye = new THREE.Vector3();
const stroke = [-1, -0.26, 0.26, 1];
function arcs() {
  const count = SURGE_TARGETS * (steps + 1) * stroke.length;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(
      THREE.DynamicDrawUsage,
    ),
  );
  const colors = [],
    index = [];
  for (let i = 0; i < count; i += 4) {
    colors.push(0.55, 0.04, 2.1, 2.4, 3.6, 5, 2.4, 3.6, 5, 0.55, 0.04, 2.1);
    if ((i / 4) % (steps + 1) === steps) continue;
    for (let j = i; j < i + 3; j++)
      index.push(j, j + 1, j + 4, j + 4, j + 1, j + 5);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  return new THREE.Mesh(geometry, material());
}
function blocked(a, b) {
  return projectileHitsSolid(a.x, a.y, a.z, b.x, b.y, b.z, 0.02);
}
function findChain() {
  camera.updateMatrixWorld();
  anchors[0].set(-0.44, -0.32, -0.8).applyMatrix4(camera.matrixWorld);
  for (let i = 0; i < SURGE_TARGETS; i++) {
    let chosen = null,
      best = Infinity;
    for (const e of enemies) {
      if (e.dead || links.includes(e)) continue;
      center(e);
      projected.copy(point).project(camera);
      if (
        Math.abs(projected.x) > 1 ||
        Math.abs(projected.y) > 1 ||
        Math.abs(projected.z) > 1
      )
        continue;
      const distance = point.distanceToSquared(
        i ? anchors[i] : camera.position,
      );
      if (distance > (i ? SURGE_REACH : SURGE_RANGE) ** 2) continue;
      // Aim controls the initial target. Then hop to the nearest clear target.
      const rank = i
        ? distance
        : (projected.x * camera.aspect) ** 2 + projected.y ** 2;
      if (
        rank >= best ||
        blocked(camera.position, point) ||
        (i && blocked(anchors[i], point))
      )
        continue;
      best = rank;
      chosen = e;
    }
    if (!chosen) break;
    links.push(chosen);
    anchors[i + 1].copy(center(chosen));
  }
  return links.length > 0;
}
function flash() {
  const geometry = lightning.geometry;
  const positions = geometry.attributes.position;
  const phase = Math.floor(arcTime * 23);
  let cursor = 0;
  for (let i = 0; i < links.length; i++) {
    const a = anchors[i],
      b = anchors[i + 1];
    along.subVectors(b, a);
    eye.subVectors(camera.position, a);
    side.crossVectors(along, eye);
    if (side.lengthSq() < 1e-7)
      side.set(1, 0, 0).applyQuaternion(camera.quaternion);
    side.normalize();
    const amplitude = Math.min(0.62, along.length() * 0.04);
    for (let j = 0; j <= steps; j++) {
      const u = j / steps,
        seed = phase * 15.3 + j * 35.7 + i * 27;
      const jitter = amplitude * Math.sin(u * Math.PI);
      point.lerpVectors(a, b, u);
      point.x += Math.cos(seed * 1.7) * jitter;
      point.y += Math.sin(seed) * jitter;
      point.z += Math.sin(seed * 1.3) * jitter;
      const width = Math.min(0.18, point.distanceTo(camera.position) * 0.012);
      for (const edge of stroke) {
        const offset = width * edge;
        positions.setXYZ(
          cursor++,
          point.x + side.x * offset,
          point.y + side.y * offset,
          point.z + side.z * offset,
        );
      }
    }
  }
  positions.needsUpdate = true;
  geometry.setDrawRange(0, links.length * steps * 18);
  lightning.material.opacity =
    Math.min(1, arcTime * 6) * (0.84 + 0.15 * Math.sin(arcTime * 62));
  lightning.visible = true;
}

export function initPowers() {
  nova = solarCrest();
  ice = crystalCages();
  lightning = arcs();
  nova.name = "Solar Nova";
  ice.name = "Stasis";
  lightning.name = "Chain Surge";
  for (const mesh of [nova, ice, lightning]) {
    // Keep the draws below the sand until the first run to prewarm shaders.
    mesh.position.y = -100;
    mesh.frustumCulled = false;
    mesh.userData.excludeFromAO = true;
    scene.add(mesh);
  }
}
export function resetPowers() {
  for (const key of keys) state.powers[key] = 0;
  state.stasis = novaTime = arcTime = 0;
  strikePending = false;
  links.length = 0;
  for (const mesh of [nova, ice, lightning]) {
    mesh.visible = false;
    mesh.position.set(0, 0, 0);
  }
}
export function usePower(key) {
  if (state.mode !== "play" || state.powers[key] !== 0) return false;
  if (key === "surge") {
    if (!findChain()) return false;
    arcTime = arcDuration;
    strikePending = true;
  } else if (key === "nova") {
    origin.copy(player.pos);
    nova.position.copy(origin);
    novaCast++;
    novaTime = NOVA_DURATION;
    spawnP(origin, 38, 0xffbd32, 5, 0.55, -3, 4);
  } else if (key === "stasis") {
    state.stasis = STASIS_DURATION;
  } else return false;
  state.powers[key] = COOLDOWNS[key];
  return true;
}
export function updatePowers(dt) {
  if (state.mode !== "play") return;
  for (const key of keys)
    state.powers[key] = Math.max(0, state.powers[key] - dt);
  if (novaTime > 0) expand(dt);
  if (state.mode !== "play") return;
  if (arcTime > 0) {
    // Resolve damage on the game frame, including any lethal Sweller chain.
    if (strikePending) {
      strikePending = false;
      for (let i = 0; i < links.length; i++) {
        const e = links[i];
        if (!e.dead)
          strike(e, Math.round(SURGE_DAMAGE * SURGE_RETENTION ** i), 0xb696ff);
        if (state.mode !== "play") return;
      }
    }
    arcTime = Math.max(0, arcTime - dt);
    if (arcTime > 0) flash();
    else {
      lightning.visible = false;
      links.length = 0;
    }
  }
  state.stasis = Math.max(0, state.stasis - dt);
  if (state.stasis > 0) freeze();
  else ice.visible = false;
}
