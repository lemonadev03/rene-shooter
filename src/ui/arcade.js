import * as THREE from "three";
import { state, player, camera, input, look } from "../core/state.js";
import { $, clamp } from "../core/utils.js";
import { playCue } from "../core/audio.js";
import { screenFX } from "../vfx/screen.js";
import { courses, RUSH_HEIGHT } from "../config/skyRush.js";
import { formatTime, medal } from "../config/arcade.js";
import { CHAPTERS } from "../story/script.js";
import { rush, startRush, stopRush, updateRush } from "../world/skyRush.js";
import {
  initGhost,
  resetGhost,
  readGhost,
  finishGhost,
  updateGhost,
} from "../world/ghost.js";

const records = new Map();
const projected = new THREE.Vector3();
const buttons = document.querySelectorAll("[data-mode]");
const coarse = matchMedia("(pointer: coarse)");
let course = 0,
  started = false,
  splitTime = 0,
  previous;
const routeKeys = ["x", "y", "z"];
function courseKey() {
  const route = courses[course];
  return (
    "rene.rush." +
    route.name +
    "." +
    route.gates.map((g) => routeKeys.map((k) => g[k]).join(",")).join("/")
  );
}
function recordKey() {
  return state.game === "rush"
    ? courseKey()
    : "rene.duel." + state.difficulty.name;
}
function getRecord() {
  const key = recordKey();
  if (!records.has(key)) {
    let record;
    try {
      const parsed = JSON.parse(localStorage.getItem(key));
      if (
        Number.isFinite(parsed?.time) &&
        parsed.time > 0 &&
        Array.isArray(parsed.splits)
      )
        record = parsed;
    } catch {
      /* Session-only when embedded. */
    }
    records.set(key, record);
  }
  return records.get(key);
}

export function selectCourse(direction) {
  course = (course + courses.length + direction) % courses.length;
  refreshSelection();
}
export function refreshSelection() {
  const racing = state.game === "rush";
  $("title").dataset.game = state.game;
  for (const b of buttons)
    b.setAttribute("aria-pressed", String(b.dataset.mode === state.game));
  $("easier").ariaLabel = racing ? "Previous course" : "Previous difficulty";
  $("harder").ariaLabel = racing ? "Next course" : "Next difficulty";
  $("level").textContent = racing
    ? courses[course].name
    : state.difficulty.name;
  if (state.game !== "campaign") {
    const record = getRecord();
    $("best").textContent = record
      ? "Best " + formatTime(record.time)
      : racing
        ? "Gold " + formatTime(courses[course].gold)
        : "The Hush";
  }
}
export function initArcade(refresh) {
  initGhost();
  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      state.game = button.dataset.mode;
      playCue("menu");
      refresh();
    }),
  );
}
export function selectedArena() {
  return state.game === "rush" ? course : state.game === "duel" ? 2 : 0;
}
export function clearArcade() {
  stopRush();
  resetGhost();
  $("hud").classList.remove("rush", "duel");
  $("racePrompt").textContent =
    $("pace").textContent =
    $("duelTime").textContent =
      "";
  $("waypoint").hidden = true;
}
export function startArcade() {
  const racing = state.game === "rush";
  $("hud").classList.toggle("rush", racing);
  $("hud").classList.toggle("duel", state.game === "duel");
  if (!racing) return;
  started = false;
  $("pace").classList.remove("slower");
  splitTime = 0;
  previous = getRecord();
  startRush(state.arena);
  resetGhost(readGhost(previous?.ghost));
  $("location").textContent = courses[course].name;
  $("racePrompt").textContent = coarse.matches
    ? "Push the stick to start"
    : "Move to start. Hold Shift to sprint.";
  $("pace").textContent = "Gold " + formatTime(courses[course].gold);
  $("raceProgress").firstElementChild.style.transform = "scaleX(0)";
  $("raceTime").textContent = formatTime(0);
  $("gateCount").textContent = "0 / " + rush.total;
}
export function steerRace(dt) {
  // Gently follow corners while sprinting, leaving strafing and aim to the player.
  const k = input.keys;
  if (input.lookX || input.lookY || input.dragging || k.KeyJ || k.KeyL) return;
  const sprint =
    ((k.KeyW || k.ArrowUp) && (k.ShiftLeft || k.ShiftRight)) ||
    -input.joyVec.y > 0.75;
  if (!sprint) return;
  const t = rush.target;
  const turn = Math.atan2(t.x - player.pos.x, t.z - player.pos.z) - look.yaw;
  const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
  const speed = coarse.matches || window.origin === "null" ? 4.4 : 3;
  look.yaw += clamp(angle, -speed * dt, speed * dt);
  const height = t.y - RUSH_HEIGHT - player.pos.y;
  const angleY = Math.atan2(
    height,
    Math.max(6, Math.hypot(t.x - player.pos.x, t.z - player.pos.z)),
  );
  look.pitch +=
    (clamp(angleY, -0.38, 0.23) - 0.06 - look.pitch) * Math.min(1, dt * 5);
}
export function stepRace(dt) {
  if (!started) {
    if (player.speedNow < 0.01 && player.onGround && player.dashTime === 0)
      return false;
    started = true;
    $("racePrompt").textContent = "";
    playCue("launch");
  }
  const last = rush.index;
  const launches = rush.launches;
  updateRush(dt);
  updateGhost(rush.elapsed);
  if (rush.index !== last) {
    playCue(launches !== rush.launches ? "launch" : "gate", rush.index);
    screenFX(launches !== rush.launches ? "dash" : "jump");
    $("raceProgress").firstElementChild.style.transform =
      "scaleX(" + rush.index / rush.total + ")";
    $("gateCount").textContent = rush.index + " / " + rush.total;
    const delta = previous?.splits[last];
    splitTime = 1.45;
    if (Number.isFinite(delta)) {
      const diff = rush.elapsed - delta;
      $("pace").textContent =
        (diff >= 0 ? "+" : "−") + Math.abs(diff).toFixed(2) + "s";
      $("pace").classList.toggle("slower", diff > 0);
    } else
      $("pace").textContent =
        launches !== rush.launches ? "Airborne" : "Dash ready";
  }
  if (splitTime > 0 && (splitTime -= dt) <= 0) {
    $("pace").classList.remove("slower");
    $("pace").textContent = previous
      ? "Ghost " + formatTime(previous.time)
      : "Gold " + formatTime(courses[course].gold);
  }
  return rush.finished;
}
export function drawRace() {
  const p = rush.target;
  const marker = $("waypoint");
  const distance = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
  if (started) {
    const needsJump =
      !rush.airborne &&
      player.onGround &&
      p.y - player.pos.y > RUSH_HEIGHT + 0.2 &&
      distance < 8;
    const prompt = needsJump
      ? rush.kind === "air"
        ? "Reach the launch pad"
        : coarse.matches
          ? "Tap Jump"
          : "Space to jump"
      : "";
    if ($("racePrompt").textContent !== prompt)
      $("racePrompt").textContent = prompt;
  }
  projected.copy(p).project(camera);
  const behind = projected.z > 1;
  let x = projected.x,
    y = -projected.y;
  if (behind || !Number.isFinite(x + y)) {
    const angle = Math.atan2(p.x - player.pos.x, p.z - player.pos.z) - look.yaw;
    x = Math.sin(angle) > 0 ? -2 : 2;
    y = 0;
  }
  const edge = behind || Math.abs(x) > 0.78 || Math.abs(y) > 0.55;
  marker.hidden = false;
  marker.style.left = 50 + clamp(x, -0.78, 0.78) * 50 + "%";
  marker.style.top = 50 + clamp(y - 0.16, -0.55, 0.55) * 50 + "%";
  marker.classList.toggle("side", edge);
  marker.firstElementChild.style.transform =
    "rotate(" + (edge ? Math.atan2(y, x) - Math.PI / 2 : 0) + "rad)";
  marker.lastElementChild.textContent =
    (rush.kind === "launch"
      ? "Lift "
      : rush.kind === "finish"
        ? "Finish "
        : "") +
    Math.ceil(distance) +
    "m";
  $("raceTime").textContent = formatTime(rush.elapsed);
  $("speed").firstElementChild.textContent = Math.round(player.speedNow * 3.6);
}
export function showResult(won) {
  const racing = state.game === "rush";
  const duel = state.game === "duel";
  const timed = duel || racing;
  $("totals").hidden = racing;
  $("endless").classList.toggle("hidden", !won || timed);
  $("nextCourse").classList.toggle("hidden", !racing);
  $("end").dataset.game = state.game;
  $("runStats").textContent =
    !duel && state.peak
      ? "Best combo ×" +
        state.peak +
        ", " +
        state.aerial +
        (state.aerial === 1
          ? " creature freed in midair"
          : " creatures freed in midair")
      : "";
  if (!timed) return;
  const time = racing ? rush.elapsed : state.runTime;
  const old = getRecord();
  const pb = won && (!old || time < old.time);
  if (pb) {
    const record = {
      time,
      splits: racing ? Array.from(rush.splits) : [],
      ghost: racing ? finishGhost() : "",
    };
    const key = recordKey();
    records.set(key, record);
    try {
      localStorage.setItem(key, JSON.stringify(record));
    } catch {
      /* Tab record stays available. */
    }
  }
  if (racing) {
    $("endTitle").textContent = medal(time, courses[course]);
    $("endSub").textContent =
      courses[course].name + ", " + CHAPTERS[course].title;
    $("runStats").textContent =
      "Gold " +
      formatTime(courses[course].gold) +
      ", silver " +
      formatTime(courses[course].silver);
  } else if (won) {
    $("endTitle").textContent = "The Hush let go";
    $("endSub").textContent = state.difficulty.name + " duel";
  }
  const record = getRecord();
  $("endBest").textContent =
    formatTime(time) +
    (pb ? ", a new best" : record ? ", best " + formatTime(record.time) : "");
  refreshSelection();
}
