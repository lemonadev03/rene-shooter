import { $, clamp, rand } from "../core/utils.js";
import * as THREE from "three";
import {
  state as S,
  player,
  input,
  look,
  sunPoolSpots,
  lifecycle,
} from "../core/state.js";
import { MAX_HP, MAX_CHARGE } from "../config/session.js";
import {
  PLAYER_R,
  PLAYER_HEIGHT,
  OCEAN_GRACE,
  OCEAN_HEAL_RATE,
  OCEAN_WARNING_TIME,
  OCEAN_RECOVERY_RATE,
  OCEAN_DRAIN_BASE,
  OCEAN_DRAIN_RAMP,
  OCEAN_DRAIN_MAX,
  OCEAN_SHAKE,
  BOUNDS_MIN_X,
  BOUNDS_MAX_X,
  BOUNDS_MIN_Z,
  BOUNDS_MAX_Z,
  WALK_SPEED,
  SPRINT_SPEED,
  AIM_SPEED,
  CROUCH_SPEED,
  SPEED_POWERUP_MULT,
  GROUND_ACCEL_TIME,
  GROUND_STOP_SPEED,
  GROUND_STOP_TIME,
  AIR_CONTROL_RATE,
  AIR_DRAG,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_DISTANCE,
  SLIDE_MIN_SPEED,
  SLIDE_DURATION,
  SLIDE_DECAY_RATE,
  SLIDE_JUMP_BOOST,
  JUMP_VELOCITY,
  DOUBLE_JUMP_VELOCITY,
  GRAVITY,
  COYOTE_TIME,
  JUMP_BUFFER_TIME,
  HARD_LANDING_VY,
  HURT_COOLDOWN,
  HURT_SHAKE,
  CHARGE_RATE_SUN_POOL,
  CHARGE_RATE_SUN_POOL_BOOST,
  CHARGE_RATE_BEACH,
  CHARGE_RATE_REST,
  CHARGE_REST_DELAY,
  SOLAR_MULT,
  CHARGE_RATE_OCEAN,
  LOW_CHARGE_HINT,
  HP_REGEN_DELAY,
  HP_REGEN_RATE,
} from "../config/player.js";
import { resolveCollision } from "../core/collision.js";
import { updateBalls } from "../world/beach.js";
import { inSea } from "../world/ocean.js";
import { spawnP } from "../vfx/particles.js";
import { beep, stepSound } from "../core/audio.js";
import { EL, feed } from "../ui/hud.js";
import { emit } from "../core/events.js";
const _v3 = new THREE.Vector3();
const wish = new THREE.Vector3();
const dashVelocity = new THREE.Vector3();
const body = { feet: 0, height: PLAYER_HEIGHT, floor: 0, ceiling: Infinity };
let coyoteTime = 0;
let jumpBuffer = 0;
let slideHeld = false;
let strideLeft = 0;
let restTime = 0;
export function resetController() {
  coyoteTime = 0;
  jumpBuffer = 0;
  slideHeld = false;
  strideLeft = 0;
  restTime = 0;
  body.floor = 0;
  player.dashTime = 0;
  player.dashCd = 0;
}

// Convert keyboard or stick input to a world-space vector. The stick's
// magnitude matters for walking, but dashes always travel the full distance.
function readMovement() {
  let ix = input.joyVec.x,
    iz = -input.joyVec.y;
  if (input.keys.KeyW || input.keys.ArrowUp) iz += 1;
  if (input.keys.KeyS || input.keys.ArrowDown) iz -= 1;
  if (input.keys.KeyA || input.keys.ArrowLeft) ix -= 1;
  if (input.keys.KeyD || input.keys.ArrowRight) ix += 1;
  const sn = Math.sin(look.yaw),
    cs = Math.cos(look.yaw);
  wish.set(sn * iz - cs * ix, 0, cs * iz + sn * ix).clampLength(0, 1);
  return iz;
}

function footBurst(n, color, speed) {
  _v3.copy(player.pos);
  _v3.y += 0.15;
  spawnP(_v3, n, color, speed, 0.4, -3, 1.2);
}

export function tryDash() {
  if (S.mode !== "play" || player.dashCd > 0) return;
  readMovement();
  if (wish.lengthSq() < 0.01)
    wish.set(Math.sin(look.yaw), 0, Math.cos(look.yaw));
  dashVelocity.copy(wish).setLength(DASH_DISTANCE / DASH_DURATION);
  player.dashTime = DASH_DURATION;
  player.dashCd = S.perks?.turbine ? DASH_COOLDOWN / 2 : DASH_COOLDOWN;
  player.sliding = 0;
  footBurst(14, 0x7deaff, 3);
}

function consumeJump() {
  if (jumpBuffer <= 0) return;
  const airJump = !player.onGround && coyoteTime <= 0;
  if (airJump && player.jumps >= (S.perks?.spring ? 3 : 2)) return;
  if (!airJump) {
    if (player.sliding > 0) {
      player.vel.setLength(player.vel.length() + SLIDE_JUMP_BOOST);
      footBurst(12, 0xffdb9c, 2.5);
    }
    player.vy = JUMP_VELOCITY;
    player.jumps = 1;
    beep(300, 0.1, "sine", 0.05, 200);
  } else {
    player.vy = DOUBLE_JUMP_VELOCITY;
    player.jumps++;
    footBurst(12, player.jumps === 3 ? 0xffd23a : 0x94f7ff, 2.5);
    beep(420, 0.1, "sine", 0.05, 200);
  }
  player.onGround = false;
  player.sliding = 0;
  coyoteTime = 0;
  jumpBuffer = 0;
  emit("jump", { double: airJump });
}
function tryJump() {
  if (S.mode !== "play") return;
  jumpBuffer = JUMP_BUFFER_TIME;
  consumeJump();
}
// A successful guard consumes the hit before HP and combo are changed.
// Registration keeps the controller independent of the monster damage code.
let damageGuard;
export function setDamageGuard(guard) {
  damageGuard = guard;
}
function hurtPlayer(dmg) {
  if (player.hurtCd > 0 || player.dashTime > 0 || S.mode !== "play") return;
  player.hurtCd = HURT_COOLDOWN;
  if (damageGuard?.()) return;
  S.hp -= dmg;
  S.shake = HURT_SHAKE;
  S.combo = 0;
  emit("hurt", { dmg });
  $("dmgVig").style.boxShadow = "inset 0 0 120px 45px rgba(255,40,0,.55)";
  setTimeout(
    () =>
      ($("dmgVig").style.boxShadow = "inset 0 0 120px 40px rgba(255,40,0,0)"),
    180,
  );
  beep(140, 0.2, "sawtooth", 0.09, -60);
  if (S.hp <= 0) {
    S.hp = 0;
    lifecycle.gameOver(false);
  }
}

// Limit the horizontal step to one radius so a dash can't skip a thin
// collider. Use the exact constant-gravity arc even when frame times vary.
function movePlayer(dt, dx, dz) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / PLAYER_R));
  const h = dt / steps;
  const pos = player.pos;
  for (let i = 0; i < steps; i++) {
    pos.x = clamp(pos.x + dx / steps, BOUNDS_MIN_X, BOUNDS_MAX_X);
    pos.z = clamp(pos.z + dz / steps, BOUNDS_MIN_Z, BOUNDS_MAX_Z);
    body.feet = pos.y;
    resolveCollision(pos, PLAYER_R, undefined, body);
    pos.y += (player.vy - 0.5 * GRAVITY * h) * h;
    player.vy -= GRAVITY * h;
    if (pos.y + PLAYER_HEIGHT > body.ceiling) {
      pos.y = body.ceiling - PLAYER_HEIGHT;
      player.vy = Math.min(0, player.vy);
    }
    if (pos.y <= body.floor) {
      pos.y = body.floor;
      if (!player.onGround) {
        emit("land", { speed: -player.vy });
        if (player.vy < HARD_LANDING_VY) footBurst(8, 0xf0d488, 1.6);
      }
      player.vy = 0;
      player.onGround = true;
      player.jumps = 0;
      consumeJump();
    } else if (player.onGround) {
      // Walking off a ledge spends the ground jump only after grace expires.
      player.onGround = false;
      player.sliding = 0;
      player.jumps = 1;
      coyoteTime = COYOTE_TIME;
    }
    coyoteTime = Math.max(0, coyoteTime - h);
    jumpBuffer = Math.max(0, jumpBuffer - h);
  }
}

export function updatePlayer(dt) {
  const iz = readMovement();
  const sprint =
    (input.keys.ShiftLeft || input.keys.ShiftRight || -input.joyVec.y > 0.88) &&
    iz > 0.1;
  const crouch =
    input.keys.ControlLeft || input.keys.ControlRight || input.keys.KeyC;
  player.aiming = S.game !== "rush" && (input.rmb || input.touchAim);
  // slide: crouch while sprinting & grounded
  if (
    crouch &&
    !slideHeld &&
    player.dashTime <= 0 &&
    sprint &&
    player.onGround &&
    player.sliding <= 0 &&
    player.speedNow > SLIDE_MIN_SPEED
  ) {
    player.sliding = SLIDE_DURATION;
    footBurst(12, 0xf0d488, 2);
    beep(200, 0.15, "sine", 0.04, -80);
  }
  slideHeld = !!crouch;
  if (player.sliding > 0) player.sliding = Math.max(0, player.sliding - dt);
  const maxSpeed =
    (player.aiming
      ? AIM_SPEED
      : crouch && player.onGround && player.sliding <= 0
        ? CROUCH_SPEED
        : sprint
          ? SPRINT_SPEED
          : WALK_SPEED) * (S.pu.speed > 0 ? SPEED_POWERUP_MULT : 1);
  if (player.sliding > 0 && player.onGround) {
    // Retain entry direction and momentum, even when the view turns or W lifts.
    player.vel.multiplyScalar(Math.exp(-SLIDE_DECAY_RATE * dt));
  } else if (player.onGround) {
    const dx = wish.x * maxSpeed - player.vel.x;
    const dz = wish.z * maxSpeed - player.vel.z;
    const delta = Math.hypot(dx, dz);
    const accel =
      wish.lengthSq() > 0
        ? maxSpeed / GROUND_ACCEL_TIME
        : GROUND_STOP_SPEED / GROUND_STOP_TIME;
    const blend = delta > 0 ? Math.min(1, (accel * dt) / delta) : 0;
    player.vel.x += dx * blend;
    player.vel.z += dz * blend;
  } else {
    // Steering changes direction without discarding speed earned on takeoff.
    // Releasing movement brakes more gently so short hops keep some momentum.
    const amount = wish.length();
    if (amount > 0) {
      wish.divideScalar(amount);
      const speed = Math.max(amount * maxSpeed, player.vel.dot(wish));
      player.vel.lerp(
        wish.multiplyScalar(speed),
        1 - Math.exp(-AIR_CONTROL_RATE * dt),
      );
    } else player.vel.multiplyScalar(Math.exp(-AIR_DRAG * dt));
  }

  const dashDt = Math.min(dt, player.dashTime);
  player.dashTime -= dashDt;
  player.dashCd = Math.max(0, player.dashCd - dt);
  movePlayer(
    dt,
    dashVelocity.x * dashDt + player.vel.x * (dt - dashDt),
    dashVelocity.z * dashDt + player.vel.z * (dt - dashDt),
  );
  updateBalls(dt);
  player.speedNow = Math.hypot(player.vel.x, player.vel.z);
  // Footsteps: one per stride while grounded and moving, wet in the sea.
  if (player.onGround && player.speedNow > 0.8 && S.mode === "play") {
    strideLeft -= player.speedNow * dt;
    if (strideLeft <= 0) {
      strideLeft = 2.1;
      stepSound(player.pos.y === 0 && inSea(player.pos.x, player.pos.z));
    }
  } else strideLeft = 0;

  player.yaw = look.yaw;
  return sprint;
}
export function updateSurvival(dt) {
  // solar charge (S.water = charge %): sun pools charge fast, plain beach sun trickles, saltwater shorts the gun out
  // Keep the rip current while hopping over open water, but not atop a deck.
  const inOcean = body.floor === 0 && inSea(player.pos.x, player.pos.z);
  let spot;
  for (const s of sunPoolSpots) {
    const dx = player.pos.x - s.x,
      dz = player.pos.z - s.z;
    if (dx * dx + dz * dz < s.r * s.r) {
      spot = s;
      break;
    }
  }
  restTime = input.mouseDown || input.touchFire ? 0 : restTime + dt;
  const passive =
    CHARGE_RATE_BEACH + (restTime >= CHARGE_REST_DELAY ? CHARGE_RATE_REST : 0);
  const chargeRate = spot
    ? CHARGE_RATE_SUN_POOL + (input.keys.KeyR ? CHARGE_RATE_SUN_POOL_BOOST : 0)
    : inOcean
      ? CHARGE_RATE_OCEAN
      : passive * (S.perks?.solar ? SOLAR_MULT : 1);
  const beforeCharge = S.water;
  S.water = clamp(S.water + chargeRate * dt, 0, MAX_CHARGE);
  if (spot && beforeCharge < MAX_CHARGE && Math.random() < 0.4) {
    _v3.set(
      player.pos.x + rand(-0.6, 0.6),
      0.25,
      player.pos.z + rand(-0.6, 0.6),
    );
    spawnP(_v3, 2, 0xffd23a, 1.1, 0.55, 1.5, 2.2);
  }
  if (inOcean && Math.random() < 0.22) {
    _v3.set(
      player.pos.x + rand(-0.5, 0.5),
      0.5,
      player.pos.z + rand(-0.5, 0.5),
    );
    spawnP(_v3, 1, 0xbae6fd, 1.4, 0.35, -2, 1.4);
  }
  if (spot && input.keys.KeyR && Math.random() < 0.3)
    beep(rand(700, 1100), 0.05, "sine", 0.02);
  EL.hint.classList.toggle("show", !S.overdrive && S.water < LOW_CHARGE_HINT);
  // 🌊 the sea heals for a short dip, then a rip current drains HP harder the longer you stay
  if (inOcean) player.oceanTime += dt;
  else
    player.oceanTime = Math.max(0, player.oceanTime - dt * OCEAN_RECOVERY_RATE);
  const over = player.oceanTime - OCEAN_GRACE;
  if (player.oceanTime > OCEAN_WARNING_TIME) {
    EL.ocean.classList.remove("hidden");
    EL.ocean.classList.toggle("draining", over > 0);
    EL.ocean.textContent = !inOcean
      ? "Back on shore. The current is easing."
      : over > 0
        ? "Rip current. Get back to shore."
        : `Healing. Rip current in ${Math.max(0, -over).toFixed(1)} s`;
  } else {
    EL.ocean.classList.add("hidden");
    EL.ocean.classList.remove("draining");
  }
  EL.cold.style.boxShadow = `inset 0 0 130px 45px rgba(14,116,233,${clamp((player.oceanTime - 1.5) / 5, 0, 0.55)})`;
  if (inOcean && over <= 0 && S.mode === "play" && S.hp < MAX_HP)
    S.hp = Math.min(MAX_HP, S.hp + OCEAN_HEAL_RATE * dt);
  if (inOcean && over > 0 && S.mode === "play") {
    const drain = Math.min(
      OCEAN_DRAIN_MAX,
      OCEAN_DRAIN_BASE + over * OCEAN_DRAIN_RAMP,
    );
    S.hp -= drain * dt;
    player.hurtCd = Math.max(player.hurtCd, 0);
    S.shake = Math.max(S.shake, OCEAN_SHAKE);
    if (Math.random() < 0.3) {
      _v3.set(
        player.pos.x + rand(-0.6, 0.6),
        0.35,
        player.pos.z + rand(-0.6, 0.6),
      );
      spawnP(_v3, 2, 0xbae6fd, 1.6, 0.5, -3, 2.2);
    }
    if (Math.random() < 0.04) beep(rand(180, 260), 0.12, "sine", 0.035, -60);
    if (S.hp <= 0) {
      S.hp = 0;
      feed("Rene was pulled under by the rip current");
      lifecycle.gameOver(false);
      $("endSub").textContent =
        "The rip current pulled Rene under. Fight from the sand and recharge in the sun pools.";
    }
  }
  // slow hp regen after no hurt
  player.hurtCd -= dt;
  if (player.hurtCd < -HP_REGEN_DELAY && S.hp < MAX_HP)
    S.hp = Math.min(MAX_HP, S.hp + HP_REGEN_RATE * dt);
}
export { tryJump, hurtPlayer };
