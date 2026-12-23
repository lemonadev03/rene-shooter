import { emit } from "../core/events.js";
import { enemyScaleWave } from "../config/waves.js";
import * as THREE from "three";
import { clamp, rand, titleCase } from "../core/utils.js";
import {
  scene,
  state as S,
  player,
  enemies,
  sunPoolSpots,
} from "../core/state.js";
import { beep, noiseHit } from "../core/audio.js";
import { spawnP } from "../vfx/particles.js";
import { freeLight, unravel } from "../vfx/freed.js";
import { feed } from "../ui/hud.js";
import { hurtPlayer } from "../player/controller.js";
import { inSea, bedY } from "../world/ocean.js";
import { resolveCollision } from "../core/collision.js";
import {
  MON,
  UNDERTOW,
  UNDERTOW_RISE,
  UNDERTOW_STANDOFF,
  BURST_RADIUS,
  SLAM_RADIUS,
  VAULT_SPEED,
  VAULT_GRAVITY,
  VAULT_DELAY,
  STRIKE_DELAY,
} from "../config/monsters.js";
import {
  updateUndertow,
  poseUndertow,
  breakUndertow,
  undertowDamage,
} from "./undertow.js";
import {
  MONSTER_POOL_SIZE,
  acquireMonster,
  releaseMonster,
  prepareMonster,
  updateHealthBar,
} from "./monsterModel.js";
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _en = { x: 0, z: 0 };
const body = { feet: 0, height: 0, floor: 0, ceiling: Infinity };
function addEnemy(kind, x, z, boss = false) {
  const def = boss ? UNDERTOW : MON[kind];
  const m = acquireMonster(kind);
  m.g.position.set(x, 0, z);
  scene.add(m.g);
  const wv = enemyScaleWave(Math.max(1, S.wave), boss);
  const hp = def.hp * (1 + (wv - 1) * 0.18) * (S.difficulty?.hp ?? 1);
  const e = {
    ...m,
    kind,
    def,
    boss,
    s: def.s,
    phaseIndex: 1,
    warning: "",
    pattern: 0,
    foot: 0,
    vy: 0,
    blocked: 0,
    strikeT: 0,
    pose: { state: "idle", speed: 0, inSea: false },
    pos: m.g.position,
    hp,
    maxHp: hp,
    speed: def.speed * (1 + (wv - 1) * 0.05) * (S.difficulty?.speed ?? 1),
    side: Math.random() < 0.5 ? 1 : -1,
    atkCd: 0,
    shootCd: rand(1, 2.4),
    phase: rand(0, 6),
    wet: 0,
    state: boss ? "rise" : "chase",
    stateT: boss ? UNDERTOW_RISE : 0,
    windupProgress: 0,
    exposed: false,
    abCd:
      kind === 3 ? rand(0.4, 1) : kind === 1 ? rand(0.8, 1.6) : rand(1.4, 2.8),
    burstLeft: 0,
    burstT: 0,
    healCd: rand(2, 3.5),
    burstTimer: -1,
    boost: 1,
    dashX: 0,
    dashZ: 0,
    shieldHp: (def.shield || 0) * (1 + (wv - 1) * 0.15),
    maxShield: (def.shield || 0) * (1 + (wv - 1) * 0.15),
  };
  prepareMonster(e);
  if (e.boss) {
    // Prepare the first frame even if Stasis is active when this slot spawns.
    e.g.rotation.y = Math.atan2(player.pos.x - x, player.pos.z - z);
    e.g.position.y = -e.s * 0.85;
    poseUndertow(e);
  }
  enemies.push(e);
  _v3.set(x, 0.6, z);
  spawnP(_v3, 14, 0x8f7bff, 1.6, 0.9, 1, 2);
  return e;
}
function burstSweller(e) {
  _v3.copy(e.pos);
  _v3.y += 0.8;
  spawnP(_v3, 36, 0x8f7bff, 4.2, 0.9, -0.6, 2.8);
  spawnP(_v3, 20, 0xffd08a, 3, 0.8, 0.8, 2);
  spawnP(_v3, 14, 0xffffff, 2, 0.9, 1, 2);
  noiseHit(0.35, 0.2, 900);
  beep(500, 0.25, "sine", 0.08, -350);
  S.shake = Math.max(S.shake, 0.4);
  if (player.pos.distanceTo(e.pos) < BURST_RADIUS) hurtPlayer(20);
}
function killEnemy(e, scored = true) {
  if (e.dead) return;
  e.dead = true;
  if (e.kind === 4) burstSweller(e);
  if (scored) {
    S.kills++;
    S.combo++;
    S.comboT = 2.2;
    const pts = e.def.score * Math.max(1, S.combo);
    S.score += pts;
    feed(`${titleCase(e.def.name)} freed +${pts}`);
  } else feed("The Sweller burst");
  _v3.copy(e.pos);
  _v3.y += 0.8;
  // The light it held goes home, and the rest drifts apart.
  freeLight(_v3, e.def.body);
  spawnP(_v3, 14, 0xffd08a, 1.7, 1.2, 1.1, 1.6);
  if (!e.boss) unravel(e.kind, e.creature.body, e.def.body);
  beep(600, 0.18, "sine", 0.07, 500);
  noiseHit(0.3, 0.14, 1200);
  const sx = e.pos.x,
    sz = e.pos.z;
  if (e.boss) {
    breakUndertow(e);
    _v3.copy(e.pos);
    _v3.y += e.s;
    spawnP(_v3, 90, 0xffd15c, 4.5, 2.1, 0.7, 2);
    spawnP(_v3, 70, 0xb7a8ff, 3.6, 2.3, 0.9, 1.8);
    noiseHit(0.3, 0.18, 300);
    e.warning = "";
  }
  scene.remove(e.g);
  if (e.kind === 5) {
    // The Splitter comes apart into two Wisps
    feed("The Splitter became two Wisps");
    addEnemy(0, sx - 0.8, sz);
    addEnemy(0, sx + 0.8, sz);
  }
}
function damageEnemy(e, dmg, hitPos) {
  if (e.dead) return;
  if (e.boss) dmg = undertowDamage(e, dmg);
  e.creature.hit(hitPos);
  // 🛡️ WARDEN shield soaks damage first; break it and he enrages
  if (e.shieldHp > 0) {
    const absorbed = Math.min(e.shieldHp, dmg);
    e.shieldHp -= absorbed;
    dmg -= absorbed;
    e.wet = Math.max(e.wet, 0.4);
    spawnP(hitPos, 6, 0x9ca3af, 2.4, 0.35, -5, 2);
    noiseHit(0.07, 0.07, 900);
    e.creature.setShield(Math.max(0, e.shieldHp / e.maxShield));
    if (e.shieldHp <= 0) {
      feed("The Shell Warden’s shell broke");
      e.speed *= 1.4;
      _v3.copy(e.pos);
      _v3.y += 0.8;
      spawnP(_v3, 18, 0x9ca3af, 3, 0.6, -3, 2.5);
    }
    if (dmg <= 0) return;
  }
  e.hp -= dmg;
  e.wet = 1;
  spawnP(hitPos, 7, 0xffc266, 2.2, 0.5, -2, 1.7);
  spawnP(hitPos, 5, 0xc9b8ff, 1.2, 0.8, 1.5, 1.7); // sparks of light, wisps of night
  noiseHit(0.09, 0.05, 3000);
  if (e.hp <= 0) killEnemy(e, true);
}

// Stay on the same side of a prop until clear. If sliding fails or the
// target is above us, vault it using the same floor/ceiling test as the player.
function moveEnemy(e, mx, mz, speed, dt) {
  const rad = 0.55 * e.s;
  body.feet = e.foot;
  body.height = Math.min(1.75, 1.3 * e.s);
  const blocked = resolveCollision(e.pos, rad, _en, e.boss ? undefined : body);
  if (blocked && speed > 0) {
    if (e.blocked === 0) {
      const side = -_en.z * mx + _en.x * mz;
      if (Math.abs(side) > 0.1) e.side = Math.sign(side);
    }
    e.blocked += dt;
    if (e.boss || player.pos.y - e.foot < 1) {
      e.pos.x -= _en.z * e.side * speed * dt * 0.9;
      e.pos.z += _en.x * e.side * speed * dt * 0.9;
      resolveCollision(e.pos, rad, undefined, e.boss ? undefined : body);
    }
  } else e.blocked = Math.max(0, e.blocked - 2 * dt);
  if (e.boss) return;
  if (e.blocked > VAULT_DELAY && e.foot === body.floor && e.state === "chase") {
    e.vy = VAULT_SPEED;
    e.blocked = 0;
    spawnP(e.pos, 6, 0xb7a8ff, 1.4, 0.45, -1.5, 1.8);
  }
  e.vy -= VAULT_GRAVITY * dt;
  e.foot += e.vy * dt;
  if (e.foot <= body.floor) {
    e.foot = body.floor;
    e.vy = 0;
  } else if (e.foot + body.height > body.ceiling) {
    e.foot = body.ceiling - body.height;
    e.vy = 0;
  }
}

function telegraph(e) {
  const tell = e.tell;
  tell.visible = false;
  if (e.boss) {
    poseUndertow(e);
    return;
  }
  const slam = e.kind === 1 && e.state === "windup";
  const dash = e.kind === 3 && e.state === "windup";
  if (!slam && !dash && e.burstTimer < 0 && (e.strikeT <= 0 || e.kind === 3))
    return;
  tell.visible = true;
  const size = slam
    ? SLAM_RADIUS
    : dash
      ? 1
      : e.kind === 4
        ? BURST_RADIUS
        : 1.7 * e.s;
  tell.scale.setScalar(size / e.g.scale.x);
  tell.position.y = (e.foot + 0.05 - e.pos.y) / e.g.scale.y;
}

export function updateMonsters(dt, t, fireWaterJet) {
  let alive = 0;
  for (const e of enemies) {
    if (e.dead) continue;
    alive++;
    // Creatures of the night mend in the clouds. Standing in a sun pool shakes their light loose, so lure them into one.
    const inWater = inSea(e.pos.x, e.pos.z);
    let inSun = false;
    for (const spot of sunPoolSpots) {
      const sx = e.pos.x - spot.x,
        sz = e.pos.z - spot.z;
      if (sx * sx + sz * sz < spot.r * spot.r) {
        inSun = true;
        break;
      }
    }
    if (inWater && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 5 * dt);
    if (inSun) {
      e.hp -= 3.5 * dt;
      e.wet = 1;
      if (Math.random() < 0.16) {
        _v3.copy(e.pos);
        _v3.y += 1;
        spawnP(_v3, 2, 0xffffff, 1, 0.6, 1.5, 1.8);
      }
      if (e.hp <= 0) {
        killEnemy(e, true);
        // No projectile or power owns this kill. Notify the combo and VFX
        // listeners here so a sun pool can finish a chain, too.
        emit("kill", { pos: e.pos, enemy: e });
        continue;
      }
    }
    e.phase += dt * 6;
    e.wet = Math.max(0, e.wet - dt * (inWater ? 4 : 1.2));
    e.atkCd -= dt;
    e.shootCd -= dt;
    e.abCd -= dt;
    e.healCd -= dt;
    e.boost = 1;
    e.lift = 0;
    const deltaX = player.pos.x - e.pos.x,
      deltaZ = player.pos.z - e.pos.z;
    const dist = Math.hypot(deltaX, deltaZ);
    const dx = deltaX / (dist || 1),
      dz = deltaZ / (dist || 1);
    const ranged = e.kind === 2 || (e.kind === 7 && enemies.length > 1);
    const stopAt = e.boss ? UNDERTOW_STANDOFF : ranged ? 11.5 : 1.35 * e.s;
    let mx = dx,
      mz = dz,
      mv =
        e.speed *
        (dist > 25 ? 1.7 : 1) *
        (1 - e.wet * 0.35) *
        (S.pu.freeze > 0 ? 0.42 : 1) *
        (inWater ? 1.18 : 1);
    // ---- per-type abilities ----
    if (e.boss) {
      updateUndertow(e, dt, dist, fireWaterJet);
      if (e.state !== "chase") mv = 0;
    }
    if (e.kind === 0) {
      // Wisp: zigzag weave
      const w = Math.sin(e.phase * 1.6) * 0.55;
      mx = dx - dz * w;
      mz = dz + dx * w;
      const l = Math.hypot(mx, mz) || 1;
      mx /= l;
      mz /= l;
    }
    if (e.kind === 3) {
      // Darter: windup → lunge → tired (backsteps first if already in your face)
      if (e.state === "chase" && e.abCd <= 0 && dist < 7 && dist > 2.1) {
        e.state = "windup";
        e.stateT = 0.55;
        e.dashX = dx;
        e.dashZ = dz;
        mv = 0;
        beep(880, 0.08, "square", 0.03);
      } else if (e.state === "chase" && e.abCd <= 0 && dist <= 2.1) {
        e.state = "retreat";
        e.stateT = 0.42;
      } else if (e.state === "retreat") {
        mx = -dx;
        mz = -dz;
        mv = e.speed * 1.15;
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.state = "windup";
          e.stateT = 0.55;
          e.dashX = dx;
          e.dashZ = dz;
          mv = 0;
          beep(880, 0.08, "square", 0.03);
        }
      } else if (e.state === "windup") {
        mv = 0;
        e.boost = 0.8;
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.state = "dash";
          e.stateT = 0.34;
          beep(240, 0.12, "sawtooth", 0.05, 300);
        }
      } else if (e.state === "dash") {
        mx = e.dashX;
        mz = e.dashZ;
        mv = 13.5;
        e.boost = 1.08;
        _v3.copy(e.pos);
        _v3.y += 0.5;
        spawnP(_v3, 1, 0xc9b8ff, 0.5, 0.4, 0, 0.5);
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.state = "tired";
          e.stateT = 0.75;
        }
      } else if (e.state === "tired") {
        mv *= 0.35;
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.state = "chase";
          e.abCd = rand(1.6, 2.7);
        }
      }
    }
    if (e.kind === 4) {
      // Sweller: swells at close range, then bursts
      if (
        e.burstTimer < 0 &&
        dist < 2.5 &&
        Math.abs(player.pos.y - e.foot) < 2
      ) {
        e.burstTimer = 0.85;
        feed("The Sweller is about to burst. Move away.");
      }
      if (e.burstTimer >= 0) {
        e.burstTimer -= dt;
        mv = 0;
        e.boost = 1 + (0.85 - e.burstTimer) * 0.45 + Math.sin(t * 30) * 0.06;
        if (Math.random() < 0.25) beep(rand(950, 1250), 0.05, "square", 0.04);
        if (e.burstTimer <= 0) {
          killEnemy(e, false);
          continue;
        }
      }
    }
    if (e.kind === 1 && !e.boss) {
      // TIDE BRUTE: ground slam (jump to dodge)
      if (e.state === "chase" && e.abCd <= 0 && dist < 5 && e.vy === 0) {
        e.state = "windup";
        e.stateT = 0.55;
        beep(140, 0.2, "sawtooth", 0.06, 60);
      } else if (e.state === "windup") {
        mv = 0;
        e.lift = 0.55 * (1 - e.stateT / 0.55);
        e.boost = 1.1;
        e.stateT -= dt;
        if (e.stateT <= 0) {
          e.state = "tired";
          e.stateT = 0.85;
          // No melee while the slam recovers; the generic attack below resumes after.
          e.atkCd = Math.max(e.atkCd, e.stateT);
          e.abCd = rand(3, 4.2);
          S.shake = Math.max(S.shake, 0.5);
          noiseHit(0.3, 0.18, 300);
          for (let a = 0; a < 14; a++) {
            _v3.set(
              e.pos.x + Math.cos((a / 14) * 6.28) * 2.4,
              e.foot + 0.25,
              e.pos.z + Math.sin((a / 14) * 6.28) * 2.4,
            );
            spawnP(_v3, 2, 0xf0d488, 1.6, 0.5, -3, 2);
          }
          if (dist < SLAM_RADIUS && Math.abs(player.pos.y - e.foot) < 0.55)
            hurtPlayer(16);
        }
      } else if (e.state === "tired") {
        mv *= 0.3;
        e.stateT -= dt;
        if (e.stateT <= 0) e.state = "chase";
      }
    }
    if (e.kind === 7 && e.healCd <= 0) {
      // Dusk Shaman: heal the most-wounded ally nearby
      let best = null,
        bf = 1;
      for (const o of enemies) {
        if (o === e || o.dead) continue;
        const f = o.hp / o.maxHp;
        if (f < bf && o.pos.distanceTo(e.pos) < 11) {
          bf = f;
          best = o;
        }
      }
      if (best) {
        best.hp = Math.min(
          best.maxHp,
          best.hp + 14 + enemyScaleWave(S.wave, false) * 2,
        );
        e.healCd = 3.4;
        // Trace the source of the heal back to the Shaman.
        for (let i = 1; i < 16; i++) {
          _v3.lerpVectors(e.pos, best.pos, i / 16);
          _v3.y += 1 + Math.sin((i * Math.PI) / 16);
          spawnP(_v3, 2, 0x7dffb1, 0.24, 0.6, -0.5, 0.5);
        }
        _v3.copy(best.pos);
        _v3.y += 1;
        spawnP(_v3, 14, 0x4ade80, 1.6, 0.7, 1.5, 2.2);
        _v3.copy(e.pos);
        _v3.y += 1.4;
        spawnP(_v3, 8, 0x4ade80, 1.2, 0.5, 1, 1.8);
        beep(980, 0.12, "sine", 0.04, 220);
      } else e.healCd = 0.8;
    }
    if (ranged && dist < stopAt - 3.5) {
      mx = -dx;
      mz = -dz;
      mv *= 0.85;
    } else if (ranged && dist <= stopAt) {
      // Orbit instead of firing indefinitely into the same cover.
      mx = -dz * e.side;
      mz = dx * e.side;
      mv *= 0.68;
    }
    if (
      dist > stopAt ||
      (!e.boss && player.onGround && player.pos.y - e.foot > 1.15 * e.s) ||
      e.state === "dash" ||
      e.state === "retreat" ||
      ranged
    ) {
      e.pos.x += mx * mv * dt;
      e.pos.z += mz * mv * dt;
    }
    // Never move a telegraph after committing to it.
    if (!e.boss && e.state !== "windup" && e.burstTimer < 0)
      for (const o of enemies) {
        if (o === e || o.dead) continue;
        _v2.copy(e.pos).sub(o.pos);
        _v2.y = 0;
        const d2 = _v2.lengthSq();
        const gap = 0.64 * (e.s + o.s);
        if (d2 < gap * gap && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          e.pos.addScaledVector(_v2.normalize(), (gap - d) * dt * 2);
        }
      }
    e.pos.x = clamp(e.pos.x, -53, 53);
    e.pos.z = clamp(e.pos.z, -41, 20);
    moveEnemy(e, mx, mz, mv, dt);
    const locked = e.kind === 3 && (e.state === "dash" || e.state === "windup");
    e.g.rotation.y = Math.atan2(locked ? e.dashX : dx, locked ? e.dashZ : dz);
    e.g.position.y =
      Math.abs(Math.sin(e.phase)) * 0.14 +
      e.lift +
      e.foot +
      Math.max(-0.45, bedY(e.pos.x, e.pos.z) * 0.8);
    e.g.scale.setScalar(
      e.s *
        (1 + Math.sin(e.phase * 2) * 0.03) *
        (e.boss ? 1 : 0.78 + 0.22 * (e.hp / e.maxHp)) *
        e.boost,
    );
    updateHealthBar(e);
    if (Math.random() < 0.18) {
      _v3.set(
        e.pos.x + rand(-0.3, 0.3),
        e.pos.y + 1.3 * e.s,
        e.pos.z + rand(-0.3, 0.3),
      );
      spawnP(_v3, 1, e.kind === 7 ? 0x4ade80 : e.def.body, 0.5, 0.5, 2.5, 1.5);
    }
    // attacks
    let attacked = e.state === "attack";
    const inReach =
      dist < 1.7 * e.s &&
      player.pos.y - e.foot < 1.15 * e.s &&
      player.pos.y - e.foot > -1.2;
    if (
      e.boss ||
      e.state === "windup" ||
      e.state === "attack" ||
      e.state === "tired"
    ) {
      e.strikeT = 0;
    } else if (e.kind !== 4 && e.atkCd <= 0) {
      if (e.state === "dash" || e.strikeT > 0) {
        e.strikeT = Math.max(0, e.strikeT - dt);
        if (e.strikeT === 0 && inReach) {
          e.atkCd = 0.85;
          attacked = true;
          hurtPlayer(e.def.dmg);
          _v3.copy(player.pos);
          _v3.y += 1.1;
          spawnP(_v3, 12, 0x8f7bff, 2, 0.55, -1.5, 1.8);
        }
      } else if (inReach) e.strikeT = STRIKE_DELAY;
    }
    telegraph(e);
    if (e.kind === 2) {
      // Spitter: single shots, burst of 3 on wave 5
      if (e.burstLeft > 0) {
        e.burstT -= dt;
        if (e.burstT <= 0) {
          e.burstLeft--;
          e.burstT = 0.22;
          attacked = true;
          fireWaterJet(e);
        }
      } else if (dist < 27 && dist > 4 && e.shootCd <= 0) {
        e.shootCd = rand(1.7, 2.6);
        e.burstLeft = S.wave >= 5 ? 2 : S.wave >= 4 ? 1 : 0;
        attacked = true;
        fireWaterJet(e);
      }
    }
    // The creature animates itself from the same state the AI uses: windup
    // covers the Brute and Darter telegraphs and the Sweller's pre-burst swell.
    const aiming = e.kind === 2 && e.shootCd < 0.55 && dist < 27 && dist > 4;
    e.pose.state = attacked
      ? "attack"
      : e.state === "windup" || e.burstTimer >= 0 || e.strikeT > 0 || aiming
        ? "windup"
        : mv > 0.1
          ? "walk"
          : "idle";
    e.pose.speed = mv;
    e.pose.inSea = inWater;
    e.creature.update(dt, t, e.pose);
  }

  return alive;
}
export {
  MON,
  MONSTER_POOL_SIZE,
  acquireMonster,
  releaseMonster,
  addEnemy,
  killEnemy,
  damageEnemy,
};
