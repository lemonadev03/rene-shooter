import * as THREE from "three";
import {
  scene,
  camera,
  player,
  look,
  input,
  state as S,
} from "../core/state.js";
import { ScalarSpring, VectorSpring } from "../core/spring.js";
import { on } from "../core/events.js";
import { sun } from "../world/sky.js";
import { buildLantern } from "./lantern.js";

export const vmScene = new THREE.Scene();
export const vmCamera = new THREE.PerspectiveCamera(
  55,
  innerWidth / innerHeight,
  0.01,
  10,
);
export const mount = new THREE.Group();
vmScene.add(mount);
export let model, sight;
let muzzle;
// Where Ember's heart rests, in view space (m): low and to the right, clear of
// the crosshair and of the dialogue in the middle.
const HIP = new THREE.Vector3(0.335, -0.155, -0.62);
// Aiming brings the lamp up and in, still beside the crosshair.
const AIM = new THREE.Vector3(0.285, -0.135, -0.57);
// Portrait phones move it back, so it shrinks, and up, clear of the buttons.
const PORTRAIT_PUSH = 0.3;
const PORTRAIT_Y = -0.1;
// Portrait keeps the lamp inside this share of the visible half-width.
const EDGE = 0.68;
const hipPosition = HIP.clone();
const aimPosition = AIM.clone();
// The staff points its light at the crosshair ray this far ahead (m).
const CONVERGE = 18;
const hipRotation = new THREE.Quaternion();
const aimRotation = new THREE.Quaternion();
const direction = new THREE.Vector3();
const FORWARD = new THREE.Vector3(0, 0, -1);

export function mountLantern(nextModel) {
  mount.clear();
  model = nextModel;
  sight = model.sight;
  muzzle = model.muzzle;
  mount.add(model.group);
  vmScene.userData.viewmodel ??= {};
  Object.assign(vmScene.userData.viewmodel, { mount, sight, model });
  return model;
}
function face(rotation, position) {
  direction.set(0, 0, -CONVERGE).sub(position).normalize();
  rotation.setFromUnitVectors(FORWARD, direction);
}

// The viewmodel camera keeps a fixed vertical FOV, so a portrait phone sees
// far less to each side.
export function fitViewmodelToAspect(aspect) {
  const narrow = THREE.MathUtils.clamp((4 / 3 - aspect) / (4 / 3 - 0.46), 0, 1);
  for (const [rest, position, rotation] of [
    [HIP, hipPosition, hipRotation],
    [AIM, aimPosition, aimRotation],
  ]) {
    position.copy(rest);
    position.z -= PORTRAIT_PUSH * narrow;
    position.y += (PORTRAIT_Y - rest.y) * narrow;
    const halfWidth =
      -position.z *
      Math.tan(THREE.MathUtils.degToRad(vmCamera.fov * 0.5)) *
      aspect;
    position.x = Math.min(rest.x, halfWidth * EDGE);
    face(rotation, position);
  }
}

mountLantern(buildLantern());
fitViewmodelToAspect(innerWidth / innerHeight);
mount.position.copy(hipPosition);
mount.quaternion.copy(hipRotation);
const vmSun = new THREE.DirectionalLight();
vmScene.add(vmSun, vmSun.target);
vmScene.add(new THREE.HemisphereLight(0xb9c4ff, 0xd9a46a, 0.8));
const worldSun = new THREE.Vector3();
const aim = new ScalarSpring(0, { stiffness: 729, damping: 54 });
const sprintPose = new ScalarSpring(0, { stiffness: 1024, damping: 64 });
const slidePose = new ScalarSpring();
const sway = new VectorSpring(new THREE.Vector3(), {
  stiffness: 625,
  damping: 42,
});
const bob = new VectorSpring(new THREE.Vector3(), {
  stiffness: 1600,
  damping: 60,
});
const recoilPosition = new VectorSpring(new THREE.Vector3(), {
  stiffness: 2500,
  damping: 100,
});
const recoilRotation = new VectorSpring(new THREE.Vector3(), {
  stiffness: 2500,
  damping: 100,
});
const jumpLand = new ScalarSpring(0, { stiffness: 900, damping: 48 });
const open = new ScalarSpring(0, { stiffness: 25, damping: 10 });
const motionTarget = new THREE.Vector3();
const motionEuler = new THREE.Euler();
const motionRotation = new THREE.Quaternion();
const previousPosition = player.pos.clone();
const previousVelocity = new THREE.Vector3();
let previousYaw = look.yaw,
  previousPitch = look.pitch,
  bobPhase = 0;
const radians = THREE.MathUtils.degToRad;

on("shot", ({ weapon, aiming }) => {
  const scale = aiming ? 0.4 : 1;
  const burst = weapon === 2;
  recoilPosition.value.z = Math.min(
    0.075,
    recoilPosition.value.z + (burst ? 0.03 : 0.006) * scale,
  );
  // Keep the muzzle near the crosshair: sustained hip fire tops out at 2.5°.
  recoilRotation.value.x = Math.min(
    radians(2.5),
    recoilRotation.value.x + radians(burst ? 1.3 : 0.16) * scale,
  );
  recoilRotation.value.y +=
    radians((Math.random() * 2 - 1) * (burst ? 0.6 : 0.12)) * scale;
});
on("jump", ({ double }) => {
  model.swing(0, double ? 1.5 : 1);
  jumpLand.velocity += double ? 1.6 : 1.15;
});
on("land", ({ speed }) => {
  model.swing(0.3, -Math.min(2.6, speed * 0.2));
  jumpLand.velocity -= Math.min(4, speed * 0.28);
});

export function updateViewmodel(dt) {
  vmScene.environment = scene.environment;
  vmScene.environmentIntensity = scene.environmentIntensity;
  // Convert the world light into view space as the player's view turns.
  worldSun.copy(sun.position).sub(sun.target.position).normalize();
  worldSun.transformDirection(camera.matrixWorldInverse);
  vmSun.position.copy(worldSun);
  vmSun.color.copy(sun.color);
  vmSun.intensity = sun.intensity;
  if (dt >= 0.5) {
    // startGame supplies a one-second warmup; discard motion from the last life.
    aim.reset(player.aiming ? 1 : 0);
    sprintPose.reset();
    slidePose.reset();
    sway.reset();
    bob.reset();
    recoilPosition.reset();
    recoilRotation.reset();
    jumpLand.reset();
    open.reset();
    model.reset();
    previousVelocity.set(0, 0, 0);
    previousPosition.copy(player.pos);
    previousYaw = look.yaw;
    previousPitch = look.pitch;
    bobPhase = 0;
    dt = 0;
  }
  const aiming = aim.update(dt, player.aiming ? 1 : 0);
  const free = 1 - aiming;
  const sprinting =
    !player.aiming &&
    player.sliding <= 0 &&
    player.speedNow > 6 &&
    (input.keys.ShiftLeft || input.keys.ShiftRight);
  const sprint = sprintPose.update(dt, sprinting ? 1 : 0) * free;
  const slide = slidePose.update(dt, player.sliding > 0 ? 1 : 0) * free;
  const yawDelta = Math.atan2(
    Math.sin(look.yaw - previousYaw),
    Math.cos(look.yaw - previousYaw),
  );
  const pitchDelta = look.pitch - previousPitch;
  previousYaw = look.yaw;
  previousPitch = look.pitch;
  const limit = radians(2.5);
  motionTarget.set(
    THREE.MathUtils.clamp(
      (-pitchDelta / Math.max(dt, 0.001)) * 0.018,
      -limit,
      limit,
    ),
    THREE.MathUtils.clamp(
      (yawDelta / Math.max(dt, 0.001)) * 0.018,
      -limit,
      limit,
    ),
    0,
  );
  sway.update(dt, motionTarget);
  const distance = Math.min(
    Math.hypot(
      player.pos.x - previousPosition.x,
      player.pos.z - previousPosition.z,
    ),
    player.speedNow * dt * 1.2,
  );
  previousPosition.copy(player.pos);
  if (player.onGround)
    bobPhase =
      (bobPhase + (distance * Math.PI * 2) / (1.6 + sprint * 0.6)) %
      (Math.PI * 2);
  const amplitude =
    player.onGround && player.sliding <= 0
      ? Math.min(1.5, player.speedNow / 5.6) * 0.011
      : 0;
  motionTarget.set(
    Math.sin(bobPhase) * amplitude,
    Math.sin(bobPhase * 2) * amplitude * 0.6,
    0,
  );
  bob.update(dt, motionTarget);
  recoilPosition.update(dt);
  recoilRotation.update(dt);
  jumpLand.update(dt);
  mount.position.copy(hipPosition).lerp(aimPosition, aiming);
  mount.position.x += (bob.value.x + sprint * 0.025) * free;
  mount.position.y +=
    (bob.value.y + jumpLand.value - sprint * 0.13 - slide * 0.035) * free;
  mount.position.z += sprint * 0.045 + recoilPosition.value.z;
  mount.quaternion.copy(hipRotation).slerp(aimRotation, aiming);
  motionEuler.set(
    sway.value.x * free - sprint * 0.28 + recoilRotation.value.x,
    sway.value.y * free + sprint * 0.18 + recoilRotation.value.y,
    sprint * 0.25 + slide * radians(10) - bob.value.x * 0.7 * free,
  );
  motionRotation.setFromEuler(motionEuler);
  mount.quaternion.multiply(motionRotation);
  const calm = 1 - aiming * 0.6;
  const firing = (input.mouseDown || input.touchFire) && S.water > 0;
  open.stiffness = firing ? 90 : 26;
  open.damping = firing ? 19 : 10.2;
  // Aimed light is narrow, so the petals open only halfway.
  model.setOpen(open.update(dt, firing ? 1 - aiming * 0.45 : 0));
  model.setCharge(S.water / 100);
  // The lamp trails the hand: turning and changing pace both set it swinging.
  const cos = Math.cos(look.yaw),
    sin = Math.sin(look.yaw);
  const dvx = player.vel.x - previousVelocity.x,
    dvz = player.vel.z - previousVelocity.z;
  previousVelocity.copy(player.vel);
  model.swing(
    THREE.MathUtils.clamp(
      yawDelta * 2.2 - (dvx * cos - dvz * sin) * 0.16,
      -0.6,
      0.6,
    ) * calm,
    THREE.MathUtils.clamp(
      pitchDelta * 1.8 - (dvx * sin + dvz * cos) * 0.16,
      -0.6,
      0.6,
    ) * calm,
  );
  model.update(dt);
  vmScene.updateMatrixWorld(true);
}

export function getMuzzleWorldPosition(target) {
  // Match the two cameras' different projection FOVs so the bolt begins at
  // Ember's rendered pixel before converging on the world crosshair ray.
  muzzle.getWorldPosition(target);
  vmCamera.worldToLocal(target);
  const scale =
    Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) /
    Math.tan(THREE.MathUtils.degToRad(vmCamera.fov * 0.5));
  target.x *= scale;
  target.y *= scale;
  return camera.localToWorld(target);
}
