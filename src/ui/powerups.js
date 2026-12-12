import { resolveCollision } from "../core/collision.js";
import * as THREE from "three";
import { rand, titleCase } from "../core/utils.js";
import { scene, state as S, player, powerups } from "../core/state.js";
import { beep } from "../core/audio.js";
import { spawnP } from "../vfx/particles.js";
import { makeLabel } from "../vfx/labels.js";
import { feed } from "./hud.js";
import { MAX_HP } from "../config/session.js";
import {
  PU_TYPES,
  POWERUP_PICKUP_RADIUS,
  POWERUP_LIFETIME,
  POWERUP_SPAWN_MIN,
  POWERUP_SPAWN_MAX,
  POWERUP_MAX_ALIVE,
  HEAL_AMOUNT,
  POWERUP_SCORE,
} from "../config/powerups.js";

function buildPowerup(t) {
  const g = new THREE.Group();
  const orb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({
      color: t.col,
      emissive: t.col,
      emissiveIntensity: 1.1,
      roughness: 0.25,
    }),
  );
  orb.position.y = 1.05;
  orb.castShadow = true;
  g.add(orb);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.06, 8, 24),
    new THREE.MeshBasicMaterial({
      color: t.col,
      transparent: true,
      opacity: 0.85,
    }),
  );
  ring.position.y = 1.05;
  ring.rotation.x = Math.PI / 2.4;
  g.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 4.5, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: t.col,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  beam.position.y = 2.25;
  g.add(beam);
  const label = makeLabel(t.name, "", 0.62, {
    name: t.icon,
    color: t.iconColor,
  });
  label.position.y = 2.05;
  g.add(label);
  const blob2 = new THREE.Mesh(
    new THREE.CircleGeometry(0.8, 20),
    new THREE.MeshBasicMaterial({
      color: t.col,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  blob2.rotation.x = -Math.PI / 2;
  blob2.position.y = 0.04;
  g.add(blob2);
  return { g, orb, ring, t };
}
// Whole groups are reused, label sprite and texture included, so each pooled
// powerup draws its label canvas once. Nothing is disposed: that would release
// compiled programs.
// spawnPowerup keeps at most two alive, so two of a type is the most that is used at once.
const POWERUP_POOL_SIZE = POWERUP_MAX_ALIVE;
const powerupPools = new Map(PU_TYPES.map((t) => [t, []]));
const pooledGroups = new WeakSet();
function acquirePowerup(t) {
  const pooled = powerupPools.get(t).pop();
  if (!pooled) return buildPowerup(t);
  pooledGroups.delete(pooled.g);
  pooled.g.visible = true;
  pooled.orb.rotation.set(0, 0, 0);
  pooled.orb.position.y = 1.05;
  pooled.ring.rotation.set(Math.PI / 2.4, 0, 0);
  return pooled;
}
function releasePowerup(p) {
  if (pooledGroups.has(p.g)) return;
  pooledGroups.add(p.g);
  scene.remove(p.g);
  powerupPools.get(p.t).push({ g: p.g, orb: p.orb, ring: p.ring, t: p.t });
}
function spawnPowerup() {
  const t = PU_TYPES[Math.floor(Math.random() * PU_TYPES.length)];
  let x,
    z,
    tries = 0;
  do {
    x = rand(-38, 38);
    z = rand(-32, 10);
    tries++;
  } while (Math.hypot(x - player.pos.x, z - player.pos.z) < 7 && tries < 8);
  const { g, orb, ring } = acquirePowerup(t);
  g.position.set(x, 0, z);
  resolveCollision(g.position, 0.65);
  scene.add(g);
  powerups.push({ g, orb, ring, t, life: POWERUP_LIFETIME, phase: rand(0, 6) });
  spawnP(g.position.clone().setY(1), 16, t.col, 2, 0.6, 0, 2.2);
}
function applyPowerup(p) {
  const t = p.t;
  if (t.k === "heal") {
    S.hp = Math.min(MAX_HP, S.hp + HEAL_AMOUNT);
    feed("+40 HP", { name: t.icon, color: t.iconColor });
  } else {
    S.pu[t.k] = t.dur;
    feed(`${titleCase(t.name)} ${t.dur} s`, {
      name: t.icon,
      color: t.iconColor,
    });
  }
  S.score += POWERUP_SCORE;
  spawnP(p.g.position.clone().setY(1.1), 26, t.col, 3, 0.7, -1, 3);
  beep(660, 0.09, "square", 0.06);
  setTimeout(() => beep(880, 0.09, "square", 0.06), 80);
  setTimeout(() => beep(1180, 0.12, "square", 0.06), 160);
}
function updatePowerups(dt) {
  for (const k in S.pu) if (S.pu[k] > 0) S.pu[k] = Math.max(0, S.pu[k] - dt);
  if (S.mode === "play") {
    S.puSpawnT -= dt;
    if (S.puSpawnT <= 0) {
      S.puSpawnT = rand(POWERUP_SPAWN_MIN, POWERUP_SPAWN_MAX);
      if (powerups.length < POWERUP_MAX_ALIVE) spawnPowerup();
    }
  }
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i];
    p.life -= dt;
    p.phase += dt;
    p.orb.rotation.y += dt * 2.2;
    p.orb.rotation.x += dt * 0.7;
    p.orb.position.y = 1.05 + Math.sin(p.phase * 2.6) * 0.16;
    p.ring.rotation.z += dt * 1.6;
    p.g.visible = !(p.life < 5 && Math.sin(p.phase * 10) > 0); // blink before despawn
    if (p.life <= 0) {
      releasePowerup(p);
      powerups.splice(i, 1);
      continue;
    }
    if (S.mode === "play") {
      const d = Math.hypot(
        player.pos.x - p.g.position.x,
        player.pos.z - p.g.position.z,
      );
      if (d < POWERUP_PICKUP_RADIUS) {
        applyPowerup(p);
        releasePowerup(p);
        powerups.splice(i, 1);
      }
    }
  }
}

export {
  PU_TYPES,
  POWERUP_POOL_SIZE,
  acquirePowerup,
  releasePowerup,
  updatePowerups,
};
