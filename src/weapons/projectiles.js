import { $, rand } from "../core/utils.js";
import * as THREE from "three";
import {
  scene,
  camera,
  state as S,
  player,
  input,
  enemies,
  bullets,
  waterJets,
} from "../core/state.js";
import { projectileHitsSolid, _hitP } from "../core/collision.js";
import { beep, noiseHit, setSunbeamLoop } from "../core/audio.js";
import { spawnP } from "../vfx/particles.js";
import { damageEnemy } from "../enemies/monsters.js";
import { hurtPlayer } from "../player/controller.js";
import { getMuzzleWorldPosition } from "./viewmodel.js";
import { on, emit } from "../core/events.js";
import { MAX_HP, MAX_CHARGE } from "../config/session.js";
import { setSunbeamTarget } from "../vfx/beam.js";
import { spawnImpact } from "../vfx/impacts.js";
import {
  WEAPON_SUNBEAM,
  CHARGE_PER_KILL,
  FLARE_MULT,
  VAMP_HEAL,
  EMPTY_CHARGE_COOLDOWN,
  SUNBEAM_RANGE,
  SUNBEAM_THICKNESS,
  SUNBEAM_SPREAD_AIMED,
  SUNBEAM_SPREAD_HIP,
  SUNBEAM_COOLDOWN,
  SUNBEAM_COOLDOWN_RAPID,
  SUNBEAM_COST,
  SUNBEAM_COST_RAPID,
  SUNBEAM_DAMAGE,
  SUNBEAM_DAMAGE_MEGA,
  SPARK_AIM_DISTANCE,
  SPARK_COOLDOWN,
  SPARK_COOLDOWN_RAPID,
  SPARK_COST,
  SPARK_COST_RAPID,
  SPARK_SHAKE,
  SPARK_COUNT,
  SPARK_SCALE,
  SPARK_SCALE_MEGA,
  SPARK_SPREAD_SIDE,
  SPARK_SPREAD_DOWN,
  SPARK_SPREAD_UP,
  SPARK_SPEED,
  SPARK_LIFE,
  SPARK_DAMAGE,
  SPARK_DAMAGE_MEGA,
  SPARK_RADIUS,
  SPARK_RADIUS_MEGA,
  SPARK_GRAVITY,
  WATER_JET_SPEED,
  WATER_JET_LEAD,
  WATER_JET_LIFE,
  WATER_JET_DAMAGE,
  WATER_JET_TARGET_HEIGHT,
  WATER_JET_HIT_RADIUS_SQ,
} from "../config/weapons.js";
const _tip = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _target = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _spread = new THREE.Vector3();
const _impact = new THREE.Vector3();
let wasFiring = false;
on("kill", () => {
  if (S.mode !== "play") return;
  S.water = Math.min(MAX_CHARGE, S.water + CHARGE_PER_KILL);
  if (S.perks.vamp) S.hp = Math.min(MAX_HP, S.hp + VAMP_HEAL);
});

// Resolve the camera ray before drawing from the muzzle, so the crosshair owns the hit.
const trace = { enemy: null, type: null };
function traceSunbeam() {
  const origin = camera.position;
  let distance = SUNBEAM_RANGE,
    enemy = null,
    type = null;
  if (_dir.y < -1e-6) {
    const ground = -origin.y / _dir.y;
    if (ground >= 0 && ground <= distance) {
      distance = ground;
      type = "sand";
    }
  }
  for (const e of enemies) {
    if (e.dead) continue;
    const x = origin.x - e.pos.x,
      y = origin.y - (e.pos.y + (e.boss ? 1 : 0.7) * e.s),
      z = origin.z - e.pos.z,
      projection = x * _dir.x + y * _dir.y + z * _dir.z,
      c = x * x + y * y + z * z - ((e.boss ? 1.15 : 0.8) * e.s) ** 2,
      discriminant = projection * projection - c;
    if (discriminant < 0) continue;
    const t = c <= 0 ? 0 : -projection - Math.sqrt(discriminant);
    if (t >= 0 && t < distance) {
      distance = t;
      enemy = e;
      type = "monster";
    }
  }
  _impact.copy(origin).addScaledVector(_dir, distance);
  if (
    projectileHitsSolid(
      origin.x,
      origin.y,
      origin.z,
      _impact.x,
      _impact.y,
      _impact.z,
      SUNBEAM_THICKNESS,
    )
  ) {
    _impact.copy(_hitP);
    enemy = null;
    type = "prop";
  }
  trace.enemy = enemy;
  trace.type = type;
  return trace;
}
// Seeds of light: a white-hot heart that the bloom softens.
const sparkGeo = new THREE.IcosahedronGeometry(0.13, 2),
  sparkMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(5.2, 3.3, 1.1),
  });
// What the creatures throw back: a clot of night.
const fireGeo = new THREE.SphereGeometry(0.18, 10, 10),
  fireMat = new THREE.MeshStandardMaterial({
    color: 0x7a66ff,
    emissive: 0x5b3dff,
    emissiveIntensity: 1.6,
    roughness: 0.15,
    transparent: true,
    opacity: 0.92,
  });
// mesh pools: avoid alloc/GC churn at ~18 shots/sec
const _jetPool = [],
  _sparkPool = [];
function takeShot(pool, geo, mat) {
  const shot = pool.pop() || {
    m: new THREE.Mesh(geo, mat),
    v: new THREE.Vector3(),
    owner: null,
  };
  scene.add(shot.m);
  return shot;
}
function releaseShot(pool, shot) {
  scene.remove(shot.m);
  shot.owner = null;
  pool.push(shot);
}
function shoot(dt) {
  player.fireCd -= dt;
  const firing = (input.mouseDown || input.touchFire) && S.mode === "play";
  player.firing = firing;
  if (firing && !wasFiring) player.fireCd = 0;
  wasFiring = firing;
  if (!firing) {
    setSunbeamLoop(false);
    return;
  }
  const rapid = S.overdrive > 0 || S.pu.rapid > 0,
    mega = S.pu.power > 0;
  const cost =
    S.overdrive > 0
      ? 0
      : (S.perks.reserve ? 0.5 : 1) *
        (S.weapon === WEAPON_SUNBEAM
          ? rapid
            ? SUNBEAM_COST_RAPID
            : SUNBEAM_COST
          : rapid
            ? SPARK_COST_RAPID
            : SPARK_COST);
  const power = S.perks.flare ? FLARE_MULT : 1;
  // Keep the ribbon attached to the current aim between damage ticks.
  if (S.weapon === WEAPON_SUNBEAM && player.fireCd > 0 && S.water >= cost) {
    camera.getWorldDirection(_dir).add(_spread).normalize();
    traceSunbeam();
    setSunbeamTarget(_impact);
  }
  const rayHum = setSunbeamLoop(S.weapon === WEAPON_SUNBEAM && S.water >= cost);
  if (player.fireCd > 0) return;
  if (S.water < cost) {
    player.fireCd = EMPTY_CHARGE_COOLDOWN;
    beep(900, 0.06, "square", 0.04);
    $("hint").classList.add("show");
    return;
  }
  camera.getWorldDirection(_dir);
  getMuzzleWorldPosition(_tip);
  if (S.weapon === WEAPON_SUNBEAM) {
    const spread = player.aiming ? SUNBEAM_SPREAD_AIMED : SUNBEAM_SPREAD_HIP;
    _spread.set(
      rand(-spread, spread),
      rand(-spread, spread),
      rand(-spread, spread),
    );
    _dir.add(_spread).normalize();
  } else {
    _target.copy(camera.position).addScaledVector(_dir, SPARK_AIM_DISTANCE);
    _dir.copy(_target).sub(_tip).normalize();
  }
  emit("shot", {
    weapon: S.weapon,
    aiming: player.aiming,
    mega,
    origin: _tip,
    dir: _dir,
  });
  if (S.weapon === WEAPON_SUNBEAM) {
    player.fireCd = rapid ? SUNBEAM_COOLDOWN_RAPID : SUNBEAM_COOLDOWN;
    S.water = Math.max(0, S.water - cost);
    const { enemy, type } = traceSunbeam();
    setSunbeamTarget(_impact);
    if (type) spawnImpact(type, _impact);
    if (enemy) {
      const dmg = power * (mega ? SUNBEAM_DAMAGE_MEGA : SUNBEAM_DAMAGE);
      damageEnemy(enemy, dmg, _impact);
      emit("hit", { pos: _impact, enemy, dmg, killed: enemy.dead });
      if (enemy.dead) emit("kill", { pos: _impact, enemy });
    }
    // Clips still loading: fall back to the per-shot synth crackle.
    if (!rayHum) noiseHit(0.035, 0.025, 1500);
  } else {
    // A handful of sparks, tossed in an arc
    player.fireCd = rapid ? SPARK_COOLDOWN_RAPID : SPARK_COOLDOWN;
    S.water = Math.max(0, S.water - cost);
    S.shake = Math.max(S.shake, SPARK_SHAKE);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const shot = takeShot(_sparkPool, sparkGeo, sparkMat);
      const { m, v } = shot;
      m.scale.setScalar(mega ? SPARK_SCALE_MEGA : SPARK_SCALE);
      m.rotation.set(rand(0, 3), rand(0, 3), 0);
      m.position.copy(_tip);
      v.copy(_dir);
      v.x += rand(-SPARK_SPREAD_SIDE, SPARK_SPREAD_SIDE);
      v.y += rand(-SPARK_SPREAD_DOWN, SPARK_SPREAD_UP);
      v.z += rand(-SPARK_SPREAD_SIDE, SPARK_SPREAD_SIDE);
      v.normalize().multiplyScalar(SPARK_SPEED);
      shot.life = SPARK_LIFE;
      shot.dmg = power * (mega ? SPARK_DAMAGE_MEGA : SPARK_DAMAGE);
      shot.r = mega ? SPARK_RADIUS_MEGA : SPARK_RADIUS;
      bullets.push(shot);
    }
    noiseHit(0.16, 0.08, 700);
    beep(220, 0.1, "sine", 0.05, -100);
  }
}

function fireWaterJet(e) {
  const shot = takeShot(_jetPool, fireGeo, fireMat);
  const { m, v } = shot;
  _v3.copy(e.pos);
  _v3.y += 1.0 * e.s;
  m.position.copy(_v3);
  v.copy(player.pos);
  v.y += WATER_JET_TARGET_HEIGHT;
  v.sub(_v3).normalize().multiplyScalar(WATER_JET_SPEED);
  // slight lead so strafing matters but shots threaten
  v.x += player.vel.x * WATER_JET_LEAD;
  v.z += player.vel.z * WATER_JET_LEAD;
  v.normalize().multiplyScalar(WATER_JET_SPEED);
  shot.life = WATER_JET_LIFE;
  shot.owner = e.boss ? e : null;
  waterJets.push(shot);
  beep(320, 0.14, "sawtooth", 0.035, -160);
}

export function updateProjectiles(dt, _frame) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    b.v.y -= SPARK_GRAVITY * dt;
    const bx0 = b.m.position.x,
      by0 = b.m.position.y,
      bz0 = b.m.position.z;
    b.m.position.addScaledVector(b.v, dt);
    let dead = b.life <= 0 || b.m.position.y < 0;
    if (
      !dead &&
      projectileHitsSolid(
        bx0,
        by0,
        bz0,
        b.m.position.x,
        b.m.position.y,
        b.m.position.z,
        b.r * 0.5,
      )
    ) {
      b.m.position.copy(_hitP);
      spawnP(b.m.position, 4, 0xffd27a, 1.4, 0.35, -4, 1.4);
      dead = true;
    } // solid prop: bolt stops
    if (b.m.position.y < 0.05 && !dead) {
      spawnP(b.m.position, 4, 0xffd27a, 1.4, 0.35, -4, 1.4);
      dead = true;
    }
    {
      b.m.rotation.x += dt * 9;
      b.m.rotation.y += dt * 7;
    }
    if ((_frame + i) % 3 === 0)
      spawnP(b.m.position, 1, 0xffc65c, 0.25, 0.22, 1, 0.4); // a trail at 1/3 rate
    if (!dead)
      for (const e of enemies) {
        if (e.dead) continue;
        const dx = b.m.position.x - e.pos.x,
          dy = b.m.position.y - (e.pos.y + (e.boss ? 1 : 0.7) * e.s),
          dz = b.m.position.z - e.pos.z,
          rr = (e.boss ? 1.15 : 0.8) * e.s + b.r;
        if (dx * dx + dy * dy + dz * dz < rr * rr) {
          damageEnemy(e, b.dmg, b.m.position);
          emit("hit", {
            pos: b.m.position,
            enemy: e,
            dmg: b.dmg,
            killed: e.dead,
          });
          if (e.dead) emit("kill", { pos: b.m.position, enemy: e });
          dead = true;
          break;
        }
      }
    if (dead) {
      releaseShot(_sparkPool, b);
      bullets.splice(i, 1);
    }
  }
  // Stasis stops hostile jets in flight, including their lifespan.
  if (S.stasis > 0) return;
  for (let i = waterJets.length - 1; i >= 0; i--) {
    const b = waterJets[i];
    if (b.owner?.dead) {
      releaseShot(_jetPool, b);
      waterJets.splice(i, 1);
      continue;
    }
    b.life -= dt;
    const fx0 = b.m.position.x,
      fy0 = b.m.position.y,
      fz0 = b.m.position.z;
    b.m.position.addScaledVector(b.v, dt);
    if ((_frame + i) % 2 === 0)
      spawnP(b.m.position, 1, 0x9b86ff, 0.4, 0.3, -2, 0.6);
    let dead = b.life <= 0 || b.m.position.y < 0;
    if (
      !dead &&
      projectileHitsSolid(
        fx0,
        fy0,
        fz0,
        b.m.position.x,
        b.m.position.y,
        b.m.position.z,
        0.1,
      )
    ) {
      b.m.position.copy(_hitP);
      spawnP(b.m.position, 10, 0x9b86ff, 2, 0.4, -3, 2);
      dead = true;
    } // solid prop: spit splashes
    _v1.copy(player.pos);
    _v1.y += WATER_JET_TARGET_HEIGHT;
    if (
      !dead &&
      b.m.position.distanceToSquared(_v1) < WATER_JET_HIT_RADIUS_SQ
    ) {
      hurtPlayer(WATER_JET_DAMAGE);
      spawnP(b.m.position, 10, 0x9b86ff, 2, 0.4, -3, 2);
      dead = true;
    }
    if (dead) {
      releaseShot(_jetPool, b);
      waterJets.splice(i, 1);
    }
  }
}
export function resetProjectiles() {
  wasFiring = false;
  bullets.forEach((b) => releaseShot(_sparkPool, b));
  bullets.length = 0;
  waterJets.forEach((b) => releaseShot(_jetPool, b));
  waterJets.length = 0;
}
// Hands the loading step one pooled mesh of each kind so their materials compile
// before the first shot; returnWarmupMeshes puts them back in the pools.
let warmupShots;
function takeWarmupMeshes() {
  warmupShots = [
    takeShot(_jetPool, fireGeo, fireMat),
    takeShot(_sparkPool, sparkGeo, sparkMat),
  ];
  return warmupShots.map((shot) => shot.m);
}
function returnWarmupMeshes() {
  const [fire, spark] = warmupShots;
  warmupShots = null;
  releaseShot(_jetPool, fire);
  releaseShot(_sparkPool, spark);
}
export { shoot, fireWaterJet, takeWarmupMeshes, returnWarmupMeshes };
