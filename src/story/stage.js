import * as THREE from "three";
import {
  scene,
  camera,
  colliders,
  look as gaze,
  sunPoolSpots,
} from "../core/state.js";
import { setDaybreak } from "../world/daybreak.js";
import { setArena } from "../world/beach.js";
import { DEFAULT_FOV } from "../config/session.js";
import { sculptRenae, sculptSinag, sculptBasti, sculptHush } from "./people.js";
import { createPerch, createKettle } from "./props.js";
import { edge, updateFlames } from "./sculpt.js";
import { PERCH, SCENES, SUN, TITLE } from "./scenes.js";
import { reducedMotion as reduced } from "../core/settings.js";

// The cast, the camera and the one lamp that moves with the story. Nothing
// here is added or removed after loading, so no shader recompiles in play.

/** @type {Record<string, any>} */
export const cast = {};
export { reduced };
const perch = createPerch();
const kettle = createKettle();
const lamp = new THREE.PointLight(0xffa552, 0, 16, 1.7);
const lampGoal = new THREE.Vector3();
const eye = new THREE.Vector3();
const at = new THREE.Vector3();
const point = new THREE.Vector3();
const world = { sun: new THREE.Vector3(...SUN), sky: new THREE.Vector3() };
const looks = new Map();
let lampPower = 0;
/** The sun pools, which are play equipment and leave the set for a scene. */
let pools = [];
let staging, shot, clock;
let time = 0;

export function initStage() {
  Object.assign(cast, {
    renae: sculptRenae(),
    sinag: sculptSinag(),
    basti: sculptBasti(),
    hush: sculptHush(),
  });
  for (const figure of Object.values(cast)) {
    figure.show(false);
    scene.add(figure.root);
  }
  pools = scene.children.filter(
    (child) =>
      child.isGroup &&
      sunPoolSpots.some(
        ({ x, z }) => child.position.x === x && child.position.z === z,
      ),
  );
  perch.position.set(...PERCH);
  perch.visible = kettle.visible = false;
  scene.add(perch, kettle, lamp);
}
/** Show everything for the loading screen's warm-up renders. */
export function warmStage() {
  const objects = [perch, kettle, ...Object.values(cast).map((f) => f.root)];
  const places = objects.map((object) => object.position.clone());
  for (const object of objects) {
    object.visible = true;
    object.position.y = -100;
  }
  return () =>
    objects.forEach((object, i) => {
      object.visible = false;
      object.position.copy(places[i]);
    });
}

/** The highest thing to stand on at a point. */
export function groundAt(x, z) {
  let top = 0;
  for (const c of colliders) {
    if (!c.platform || c.y1 <= top) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    if (
      Math.abs(dx * c.cs - dz * c.sn) <= c.hx &&
      Math.abs(dx * c.sn + dz * c.cs) <= c.hz
    )
      top = c.y1;
  }
  return top;
}
function blocked(x, y, z) {
  for (const c of colliders) {
    if (c.bo || y < c.y0 - 0.2 || y > c.y1 + 0.2) continue;
    if (c.t === 2) {
      const dx = x - c.x;
      const dz = z - c.z;
      if (
        Math.abs(dx * c.cs - dz * c.sn) < c.hx + 0.25 &&
        Math.abs(dx * c.sn + dz * c.cs) < c.hz + 0.25
      )
        return true;
    } else if (Math.hypot(x - c.x, z - c.z) < c.r + 0.25) return true;
  }
  return false;
}

function place(figure, mark) {
  figure.show(true);
  figure.root.scale.setScalar(mark.scale || 1);
  figure.place(mark.at, mark.face);
  figure.pose(mark.pose || "rest", true);
  figure.lookAt(null);
}
/** Clear the stage and hand the camera back. */
export function closeStage() {
  staging = shot = undefined;
  for (const figure of Object.values(cast)) {
    figure.show(false);
    figure.say(false);
    figure.breeze = figure.voice === "hush" ? 0.6 : 0.75;
  }
  cast.hush.reset();
  looks.clear();
  perch.visible = kettle.visible = false;
  edge.body.value = 1;
  for (const pool of pools) pool.visible = true;
}
/** Dress the set for a scene. */
export function openStage(id) {
  const next = SCENES[id];
  const kept = next.keep && staging;
  if (!kept) closeStage();
  staging = next;
  if (!kept) setArena(next.arena);
  if (next.light !== undefined) setDaybreak(next.light, !kept);
  for (const [who, mark] of Object.entries(next.cast)) place(cast[who], mark);
  perch.visible = !!next.perch;
  for (const pool of pools) pool.visible = false;
  edge.rim.value.setRGB(...next.rim);
  edge.from.value.set(...next.from).normalize();
  edge.body.value = next.body ?? 1;
  shot = undefined;
  return next;
}
/** Start whatever the camera and cast do on a line. */
export function cueLine(line) {
  const next = staging.shots.findLast((s) => s.line <= line);
  if (next !== shot) {
    shot = next;
    clock = 0;
  }
  const cue = staging.cues?.[line];
  if (!cue) return;
  for (const [who, name] of Object.entries(cue.pose || {}))
    cast[who].pose(name);
  for (const [who, what] of Object.entries(cue.look || {}))
    looks.set(who, what);
  if (cue.hush) cast.hush[cue.hush]();
  if (cue.light !== undefined) setDaybreak(cue.light);
}
/** Whoever is talking moves with it. The ember talks through the lantern. */
export function setSpeaking(who, on) {
  for (const [name, figure] of Object.entries(cast))
    figure.say(on && name === who);
}

/** Where a figure's eyes are, for others to look at. */
function headOf(figure, out) {
  return out.setFromMatrixPosition(figure.head.matrixWorld);
}
function focus(what) {
  if (world[what]) return world[what];
  if (what === "camera") return camera.position;
  if (what === "lantern")
    return point.setFromMatrixPosition(cast.renae.lamp.fire.matrixWorld);
  if (cast[what]) return headOf(cast[what], point);
  return null;
}
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Frame a shot, widening on tall screens so the people still fit. */
function frame({ eye: eyePair, at: atPair, fov: fovPair, pair, tall }, t) {
  const k = reduced.matches ? 1 : ease(Math.min(1, Math.max(0, t)));
  eye.set(...eyePair[0]).lerp(point.set(...eyePair[1]), k);
  at.set(...atPair[0]).lerp(point.set(...atPair[1]), k);
  const [a, b] = Array.isArray(fovPair) ? fovPair : [fovPair, fovPair];
  let fov = a + (b - a) * k;
  const wider = Math.min(1.75, Math.max(1, 1.2 / camera.aspect));
  fov = (Math.atan(Math.tan((fov * Math.PI) / 360) * wider) * 360) / Math.PI;
  if (wider > 1 && tall) at.x += tall;
  // Two people need more room than the lens alone can give.
  if (pair) {
    const back = Math.max(1, 1.35 / 1.75 / camera.aspect);
    eye.sub(at).multiplyScalar(back).add(at);
  }
  if (!reduced.matches) {
    // A breath of movement, so a held shot is never a still.
    eye.x += Math.sin(time * 0.37) * 0.012;
    eye.y += Math.sin(time * 0.51) * 0.01;
  }
  camera.position.copy(eye);
  camera.lookAt(at);
  if (Math.abs(camera.fov - fov) > 1e-4) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);
}
/** Ease through the current shot. */
export function moveCamera(dt) {
  if (!shot) return;
  clock += dt;
  frame(shot, clock / shot.seconds);
}

/** The title shot: Renae's silhouette over the clouds. */
export function openTitle(light) {
  closeStage();
  setDaybreak(light, true);
  place(cast.renae, {
    at: [PERCH[0] - 0.15, PERCH[1], PERCH[2] + 0.1],
    face: [PERCH[0] - 2.4, 0, PERCH[2] + 9],
    pose: "beacon",
  });
  looks.set("renae", "sun");
  cast.renae.breeze = 1.05;
  perch.visible = true;
  edge.rim.value.setRGB(1.5, 0.92, 0.5);
  edge.from.value.set(-0.2, 0.4, 1).normalize();
  edge.body.value = 0.4;
}
export function moveTitle(dt) {
  clock = (clock || 0) + dt;
  const sway = reduced.matches ? 1 : 0.5 - 0.5 * Math.cos(clock * 0.09);
  // On tall screens she stands above the menu, in the middle.
  const tall = camera.aspect < 1.2;
  const shift = tall ? -3.4 : 0;
  const lift = tall ? -0.3 : 0;
  frame(
    {
      eye: TITLE.eye,
      at: TITLE.at.map(([x, y, z]) => [x + shift, y + lift, z]),
      fov: TITLE.fov,
    },
    reduced.matches ? 1 : 0.5 + (sway - 0.5) * 0.9,
  );
}

/** Two people talking where they stand, over the shoulder. */
const seat = { person: null };
/** Renae steps up beside them, wherever the player pressed the key. */
export function openTalk(who, [x, z]) {
  const person = cast[who];
  const there = person.root.position.toArray();
  const here = [x, groundAt(x, z), z];
  place(cast.renae, { at: here, face: there, pose: "rest" });
  person.place(there, here);
  for (const pool of pools) pool.visible = false;
  looks.set("renae", who).set(who, "renae");
  seat.person = person;
  edge.rim.value.setRGB(0.85, 0.6, 0.45);
  edge.from.value.set(-0.2, 0.5, 1).normalize();
  shot = undefined;
}
export function frameTalk(speaker) {
  const them = seat.person;
  const renae = speaker === "renae" || speaker === "ember";
  const [near, far] = renae ? [them, cast.renae] : [cast.renae, them];
  const a = near.root.position;
  const b = far.root.position;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const length = Math.hypot(dx, dz) || 1;
  // Pull in until the camera is clear of walls and crates.
  let eyeAt;
  for (const back of [1.15, 0.8, 0.45, 0.1]) {
    for (const s of renae ? [-1, 1] : [1, -1]) {
      const x = a.x + (dx / length) * back + (dz / length) * 0.62 * s;
      const z = a.z + (dz / length) * back - (dx / length) * 0.62 * s;
      const y = a.y + near.height * 0.94;
      if (!eyeAt || (eyeAt.bad && !blocked(x, y, z)))
        eyeAt = { p: [x, y, z], bad: blocked(x, y, z) };
    }
  }
  const [x, y, z] = eyeAt.p;
  const aim = [b.x, b.y + far.height * 0.82, b.z];
  shot = {
    eye: [
      [x, y, z],
      [x + (b.x - x) * 0.08, y, z + (b.z - z) * 0.08],
    ],
    at: [aim, aim],
    fov: 36,
    seconds: 7,
  };
  clock = 0;
}
/** Renae leaves the frame; the person stays where they are. */
export function closeTalk() {
  cast.renae.show(false);
  cast.renae.say(false);
  seat.person?.say(false);
  for (const pool of pools) pool.visible = true;
  looks.delete("renae");
  shot = undefined;
}

/** A person at their usual spot during play. */
export function standBy(who, x, z, face) {
  const figure = cast[who];
  const y = groundAt(x, z);
  place(figure, { at: [x, y, z], face: [face[0], 0, face[1]] });
  looks.set(who, "camera");
  if (who === "sinag") {
    kettle.position.set(x + 0.75, y, z + 0.35);
    kettle.visible = true;
  }
  edge.rim.value.setRGB(0.7, 0.52, 0.4);
  edge.from.value.set(-0.2, 0.5, 1).normalize();
}

/** Move the story's lamp. A null position lets it die down. */
export function lightLamp(position, power = 0) {
  if (position) lampGoal.copy(position);
  lampPower = position ? power : 0;
}
export function updateStage(dt, t) {
  time = t;
  updateFlames(t);
  world.sky.copy(camera.position);
  world.sky.set(world.sky.x * 0.2, 60, 60);
  for (const [who, figure] of Object.entries(cast)) {
    if (!figure.root.visible) continue;
    const goal = looks.get(who);
    figure.lookAt(goal ? focus(goal) : null);
    figure.update(dt, t);
  }
  if (cast.renae.root.visible) {
    lampGoal.setFromMatrixPosition(cast.renae.lamp.fire.matrixWorld);
    lampGoal.y += 0.12;
    if (shot?.lamp) lampGoal.set(...shot.lamp);
    lampPower = 5;
  }
  if (lamp.intensity < 0.05) lamp.position.copy(lampGoal);
  else lamp.position.lerp(lampGoal, 1 - Math.exp(-9 * dt));
  const flicker = 1 + 0.06 * Math.sin(t * 9.1) + 0.04 * Math.sin(t * 14.7);
  lamp.intensity +=
    (lampPower * flicker - lamp.intensity) * (1 - Math.exp(-5 * dt));
}
export function releaseCamera() {
  camera.fov = DEFAULT_FOV;
  camera.updateProjectionMatrix();
  gaze.pitch = Math.max(-0.4, Math.min(0.4, gaze.pitch));
}
