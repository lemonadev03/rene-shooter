import * as THREE from "three";
import {
  scene,
  camera,
  colliders,
  player,
  look,
  state,
} from "../core/state.js";
import { $, clamp } from "../core/utils.js";
import { MAX_CHARGE } from "../config/session.js";
import { CAST, LANTERNS } from "./script.js";
import { LANTERN_CHARGE, LANTERN_SENSE, PLACES, REACH } from "./config.js";
import { createWaysideLantern, createBrazier } from "./props.js";
import { groundAt, lightLamp, standBy, updateStage } from "./stage.js";
import { keepLantern, lanternLit } from "./progress.js";

// What the player can walk up to and use: lanterns, the brazier and people.

const lanterns = LANTERNS.map((stories, arena) =>
  stories.map((_, index) => ({
    arena,
    index,
    pos: new THREE.Vector3(),
    prop: createWaysideLantern(arena * 3 + index),
    amount: 0,
  })),
);
const brazier = { prop: createBrazier(), pos: new THREE.Vector3(), goal: 0 };
const solid = { t: 0, x: 0, z: 0, x2: 0, z2: 0, r: 0.62, y0: 0, y1: 1.1 };
const flame = new THREE.Vector3();
const marker = new THREE.Vector3();
let arena = -1;
let nearest = null;

export function initPlaces() {
  for (const { prop } of lanterns.flat()) {
    prop.group.visible = false;
    prop.light(0);
    scene.add(prop.group);
  }
  brazier.prop.group.visible = false;
  brazier.prop.light(0);
  scene.add(brazier.prop.group);
}
export function warmPlaces() {
  const props = [lanterns[0][0].prop, brazier.prop];
  for (const prop of props) {
    prop.group.visible = true;
    prop.group.position.y = -100;
    prop.light(1);
  }
  return () => {
    for (const prop of props) {
      prop.group.visible = false;
      prop.light(0);
    }
  };
}

/** Put an arena's story props out, or clear them all away with -1. */
export function openPlaces(index) {
  arena = index;
  nearest = null;
  $("interact").classList.add("hidden");
  $("beacon").hidden = true;
  const at = colliders.indexOf(solid);
  if (at >= 0) colliders.splice(at, 1);
  for (const lamp of lanterns.flat()) lamp.prop.group.visible = false;
  brazier.prop.group.visible = false;
  brazier.goal = 0;
  brazier.prop.light(0);
  lightLamp(null);
  if (index < 0) return;
  const place = PLACES[index];
  lanterns[index].forEach((lamp, i) => {
    const [x, z] = place.lanterns[i];
    lamp.pos.set(x, groundAt(x, z), z);
    lamp.prop.group.position.copy(lamp.pos);
    lamp.prop.group.rotation.y = x > 0 ? 0.5 : 2.6;
    lamp.prop.group.visible = true;
    lamp.amount = lanternLit(index, i) ? 1 : 0;
    lamp.prop.light(lamp.amount);
  });
  const [x, z] = place.brazier;
  brazier.pos.set(x, 0, z);
  brazier.prop.group.position.copy(brazier.pos);
  brazier.prop.group.visible = true;
  Object.assign(solid, { x, z, x2: x, z2: z });
  colliders.push(solid);
  if (place.person) {
    const { who, at: spot, face } = place.person;
    standBy(who, spot[0], spot[1], face);
  }
}
/** Hide the props while a scene owns the set. */
export function showPlaces(on) {
  if (arena < 0) return;
  for (const lamp of lanterns[arena]) lamp.prop.group.visible = on;
  brazier.prop.group.visible = on;
}
export const setBrazier = (on) => (brazier.goal = on ? 1 : 0);

const reachable = (pos) =>
  Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) < REACH &&
  Math.abs(pos.y - player.pos.y) < 1.6;
const spot = new THREE.Vector3();
function personSpot() {
  const person = PLACES[arena].person;
  if (!person) return null;
  return spot.set(person.at[0], groundAt(...person.at), person.at[1]);
}
/** The closest thing in reach that has something to offer right now. */
function findNearest(calm) {
  if (arena < 0 || state.mode !== "play") return null;
  if (calm.brazier && reachable(brazier.pos))
    return { kind: "brazier", label: "Light the brazier" };
  if (calm.talk && PLACES[arena].person && reachable(personSpot())) {
    const { who } = PLACES[arena].person;
    return { kind: "talk", who, label: "Talk to " + CAST[who].name };
  }
  for (const lamp of lanterns[arena])
    if (reachable(lamp.pos))
      return {
        kind: "lantern",
        lamp,
        label: lanternLit(arena, lamp.index)
          ? "Read the lantern"
          : "Light the lantern",
      };
  return null;
}
export const nearby = () => nearest;

/** Light a lantern, or read one again. Returns its story. */
export function useLantern(lamp) {
  const fresh = !lanternLit(lamp.arena, lamp.index);
  if (fresh) {
    keepLantern(lamp.arena, lamp.index);
    state.water = Math.min(MAX_CHARGE, state.water + LANTERN_CHARGE);
  }
  return { fresh, text: LANTERNS[lamp.arena][lamp.index] };
}

/** Things for the radar to draw, in world space. */
export function* blips(calm) {
  if (arena < 0) return;
  if (calm.brazier) yield { pos: brazier.pos, color: "#ffb04a", size: 9 };
  if (calm.talk && PLACES[arena].person)
    yield {
      pos: personSpot(),
      color: CAST[PLACES[arena].person.who].color,
      size: 6,
    };
  for (const lamp of lanterns[arena])
    if (
      !lanternLit(arena, lamp.index) &&
      Math.hypot(lamp.pos.x - player.pos.x, lamp.pos.z - player.pos.z) <
        LANTERN_SENSE
    )
      yield { pos: lamp.pos, color: "#ffe9b8", size: 6, ring: true };
}

function drawBeacon(on) {
  const el = $("beacon");
  if (!on) {
    if (!el.hidden) el.hidden = true;
    return;
  }
  const distance = Math.hypot(
    brazier.pos.x - player.pos.x,
    brazier.pos.z - player.pos.z,
  );
  if (distance < REACH) {
    el.hidden = true;
    return;
  }
  marker.set(brazier.pos.x, 1.9, brazier.pos.z).project(camera);
  let { x } = marker;
  let y = -marker.y;
  if (marker.z > 1) {
    const angle =
      Math.atan2(brazier.pos.x - player.pos.x, brazier.pos.z - player.pos.z) -
      look.yaw;
    x = Math.sin(angle) > 0 ? -2 : 2;
    y = 0;
  }
  el.hidden = false;
  el.style.left = 50 + clamp(x, -0.84, 0.84) * 50 + "%";
  el.style.top = 50 + clamp(y, -0.5, 0.5) * 50 + "%";
  const text = Math.ceil(distance) + " m";
  if (el.lastElementChild.textContent !== text)
    el.lastElementChild.textContent = text;
}

/** Keep the props alive. `calm` says what is on offer between waves. */
export function updatePlaces(dt, t, calm) {
  if (arena >= 0) {
    for (const lamp of lanterns[arena]) {
      const goal = lanternLit(arena, lamp.index) ? 1 : 0;
      if (lamp.amount !== goal) {
        lamp.amount = Math.min(goal, lamp.amount + dt / 0.9);
        lamp.prop.light(lamp.amount);
      }
      lamp.prop.update(t);
    }
    const now = brazier.prop.lit;
    if (now !== brazier.goal)
      brazier.prop.light(
        brazier.goal > now
          ? Math.min(1, now + dt / 0.7)
          : Math.max(0, now - dt / 2.4),
      );
    brazier.prop.update(t);
    // The one story lamp goes to whichever flame is closest.
    let best = Infinity;
    let power = 0;
    if (brazier.prop.lit > 0.05) {
      best = brazier.pos.distanceToSquared(player.pos);
      flame.copy(brazier.pos).setY(1.7);
      power = 16 * brazier.prop.lit;
    }
    for (const lamp of lanterns[arena]) {
      if (lamp.amount < 0.05) continue;
      const d = lamp.pos.distanceToSquared(player.pos);
      if (d >= best) continue;
      best = d;
      lamp.prop.lamp.getWorldPosition(flame);
      power = 5 * lamp.amount;
    }
    lightLamp(power ? flame : null, power);
  }
  updateStage(dt, t);
  if (state.mode !== "play") return;
  const next = findNearest(calm);
  if (next?.label !== nearest?.label) {
    $("interact").classList.toggle("hidden", !next);
    if (next) $("interact").lastElementChild.textContent = next.label;
  }
  nearest = next;
  drawBeacon(calm.brazier);
}
