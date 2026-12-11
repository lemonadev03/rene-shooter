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
} from "../config/monsters.js";

// A single gold fan of reef spines and pearls around a moving, luminous eye.
// Geometry and immutable materials are shared by the prewarmed Brute slots.
const jewel = new THREE.SphereGeometry(1, 18, 12);
const crownMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.38,
  roughness: 0.28,
  emissive: 0x421324,
  emissiveIntensity: 0.36,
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
  const field = new THREE.Group();
  rig.add(crown, iris, pupil, glint, field);
  parent.add(rig);
  const waves = [];
  for (let i = 0; i < 2; i++) {
    const wave = new THREE.Group();
    const foam = new THREE.Mesh(crest, rim);
    foam.position.y = 0.5;
    wave.add(new THREE.Mesh(wall, surf), foam);
    field.add(wave);
    waves.push(wave);
  }
  return { rig, iris, pupil, field, waves };
}

// Called every frame including windup. Lock the geyser to the target's initial
// position, and the waves to the boss's feet. Parenting the field to its owner
// also cancels every hazard on death or restart, with no timers to tear down.
export function updateUndertow(e, dt, dist, fireWaterJet) {
  const rig = e.undertow;
  const phase = e.hp <= e.maxHp / 3 ? 3 : e.hp <= (2 * e.maxHp) / 3 ? 2 : 1;
  if (phase > e.phaseIndex) {
    e.phaseIndex = phase;
    point.copy(e.pos);
    point.y += e.s;
    spawnP(point, 60, phaseColors[phase], 6, 1.1, -4, 5);
    beep(140, 0.2, "sawtooth", 0.06, 60);
  }
  const index = e.phaseIndex;
  e.glow.userData.glow.color = phaseColors[index];
  e.warning = "";
  e.stateT -= dt;
  if (e.state === "chase" && e.stateT <= 0 && dist < 30) {
    e.state = "windup";
    e.attackPhase = index;
    if (e.pattern === 2) {
      e.targetX = player.pos.x;
      e.targetZ = player.pos.z;
      // Project an airborne target onto the sand or platform underneath it.
      targetBody.feet = player.pos.y;
      resolveCollision(point.copy(player.pos), 0.1, undefined, targetBody);
      e.targetY = targetBody.floor;
    }
    e.stateT = e.pattern === 2 ? 1.3 : 0.95;
    beep(140, 0.2, "sawtooth", 0.06, 60);
  }
  if (e.state === "windup") {
    e.lift = 0.75 * (1 - Math.min(e.stateT, 1));
    if (e.pattern === 0)
      e.warning = e.attackPhase === 3 ? "Jump both waves" : "Jump the wave";
    if (e.pattern === 1) e.warning = "Strafe to dodge";
    if (e.pattern === 2) e.warning = "Dash out of the circle";
    if (e.stateT <= 0) {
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
  }
  if (e.state !== "attack") return;
  let done;
  if (e.pattern === 0) {
    const count = e.attackPhase === 3 ? 2 : 1;
    const speed = BREAKER_SPEED + (e.attackPhase - 1) * 2;
    for (let i = 0; i < count; i++) {
      const age = -e.stateT - i * BREAKER_GAP;
      const r = age * speed;
      const wave = rig.waves[i];
      wave.visible = r > 0 && r <= BREAKER_RANGE;
      if (wave.visible) wave.scale.set(r, BREAKER_HEIGHT, r);
      if (dist > BREAKER_RANGE || e.hits & (1 << i)) continue;
      if (dist <= r + 0.25 && age >= 0) {
        // Resolve once, including a successful jump or dash. A player landing
        // behind the passing crest must never get hit by its trailing edge.
        e.hits |= 1 << i;
        if (player.pos.y < BREAKER_HEIGHT) hurtPlayer(BREAKER_DAMAGE);
      } else if (dist - r < speed * 0.48) e.warning = "Jump!";
      else if (!e.warning)
        e.warning = i === 0 ? "Jump the wave" : "One more wave";
    }
    done = -e.stateT > BREAKER_RANGE / speed + (count - 1) * BREAKER_GAP;
  } else if (e.pattern === 1) {
    e.warning = "Strafe to dodge";
    e.burstT -= dt;
    if (e.burstT <= 0) {
      fireWaterJet(e);
      e.burstLeft--;
      e.burstT = 0.26;
    }
    done = e.burstLeft === 0;
  } else {
    const dx = player.pos.x - e.targetX,
      dz = player.pos.z - e.targetZ;
    if (dx * dx + dz * dz < GEYSER_RADIUS ** 2) hurtPlayer(GEYSER_DAMAGE);
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9;
      point.set(
        e.targetX + Math.cos(a) * 2.5,
        e.targetY + 0.2,
        e.targetZ + Math.sin(a) * 2.5,
      );
      spawnP(point, 5, 0x53f4ff, 1.5, 0.85, -5, 8);
    }
    noiseHit(0.35, 0.2, 900);
    done = true;
  }
  if (done) {
    e.state = "chase";
    e.stateT = 1.6 - index * 0.19;
    e.pattern = (e.pattern + 1) % (index === 1 ? 2 : 3);
    e.warning = "";
  }
}

export function poseUndertow(e) {
  const { iris, pupil, field } = e.undertow;
  const winding = e.state === "windup";
  iris.material.color
    .setHex(phaseColors[e.phaseIndex])
    .multiplyScalar(winding ? 3.8 : 1.65);
  pupil.scale.x = winding ? 0.05 : 0.11 + 0.025 * Math.sin(e.phase);
  // Remove the Brute's scale and facing from the ground effects.
  field.scale.setScalar(1 / e.g.scale.x);
  field.rotation.y = -e.g.rotation.y;
  field.position.y = (BREAKER_HEIGHT / 2 - e.pos.y) / e.g.scale.x;
  if (winding && e.pattern === 2) {
    e.tell.visible = true;
    e.tell.position.set(e.targetX, e.targetY + 0.04, e.targetZ);
    e.g.worldToLocal(e.tell.position);
    e.tell.scale.setScalar(GEYSER_RADIUS / e.g.scale.x);
  }
}
