import { state as S, enemies, waveState } from "../core/state.js";
import { rand } from "../core/utils.js";
import { beep } from "../core/audio.js";
import { addEnemy, killEnemy } from "./monsters.js";
import { releaseMonster } from "./monsterModel.js";
import { showBanner } from "../ui/hud.js";
import { pickKind, waveCount } from "./waveComposition.js";
import { MAX_HP, MAX_CHARGE } from "../config/session.js";
import {
  FINAL_WAVE,
  STAGGER_MS,
  waveArena,
  waveTemplate,
  ARENAS,
  CLEAR_DELAY_S,
  NEXT_WAVE_DELAY_MS,
  WAVE_CLEAR_HP,
  WAVE_CLEAR_CHARGE,
  WAVE_SUBS,
} from "../config/waves.js";
import { REST_SECONDS } from "../story/config.js";

/**
 * The calm after a campaign wave. The next wave waits until the player lights
 * the brazier or the time runs out. Runs on game time, so pausing holds it.
 */
export const rest = { left: 0, lit: false };
/** Told when a wave starts and when it clears, by wave number. */
export const waveHooks = {
  /** @type {(wave: number) => void} */
  start() {},
  /** @type {(wave: number) => void} */
  clear() {},
};
/** Time between lighting the brazier and the next wave (s). */
const REST_TAIL = 1.8;
let restText = "";
export function startRest() {
  rest.left = REST_SECONDS;
  rest.lit = false;
}
export function endRest() {
  rest.lit = true;
  rest.left = Math.min(rest.left, REST_TAIL);
}
function updateRest(dt, travel) {
  rest.left -= dt;
  if (rest.left <= 0) {
    rest.left = 0;
    const next = S.wave + 1;
    if (waveArena(next) !== S.arena) travel(next);
    else spawnWave(next);
    return;
  }
  const text = "Next wave in " + Math.ceil(rest.left) + "s";
  if (text !== restText)
    document.getElementById("wavePill").textContent = restText = text;
}

// Wave timers run on the wall clock, so they are pausable: while the tab is
// hidden the frame loop stops, and they must stop with it.
const activeTimers = new Set();
let timersPaused = false;

function startTimer(timer) {
  timer.handle = setTimeout(() => {
    activeTimers.delete(timer);
    timer.fn();
  }, timer.remaining);
  timer.due = performance.now() + timer.remaining;
}
function scheduleTimer(fn, delay) {
  const timer = { fn, remaining: delay, due: 0, handle: null };
  activeTimers.add(timer);
  if (!timersPaused) startTimer(timer);
  return timer;
}
function cancelTimer(timer) {
  clearTimeout(timer.handle);
  activeTimers.delete(timer);
}
export function pauseWaveTimers() {
  if (timersPaused) return;
  timersPaused = true;
  const now = performance.now();
  for (const timer of activeTimers) {
    clearTimeout(timer.handle);
    timer.handle = null;
    timer.remaining = Math.max(0, timer.due - now);
  }
}
export function resumeWaveTimers() {
  if (!timersPaused) return;
  timersPaused = false;
  for (const timer of activeTimers) startTimer(timer);
}

export function cancelWaveSpawns() {
  for (const timer of waveState.spawnTimers) cancelTimer(timer);
  waveState.spawnTimers.clear();
  waveState.pending = 0;
}
export function resetWaves() {
  cancelWaveSpawns();
  timersPaused = false;
  if (waveState.nextTimer) cancelTimer(waveState.nextTimer);
  waveState.nextTimer = null;
  waveState.clearT = 0;
  rest.left = 0;
  rest.lit = false;
}
export function spawnWave(n) {
  S.wave = n;
  waveHooks.start(n);
  const template = waveTemplate(n);
  const endless = n > FINAL_WAVE;
  document.getElementById("wavePill").textContent =
    S.game === "duel"
      ? "Boss duel"
      : endless
        ? "ENDLESS " + n
        : "Wave " + n + " of " + FINAL_WAVE;
  const count = S.game === "duel" ? 1 : waveCount(n);
  waveState.pending = count;
  if (S.game !== "duel") showBanner("Wave " + n, WAVE_SUBS[template]);
  beep(180, 0.25, "sawtooth", 0.07, -80);
  setTimeout(() => beep(240, 0.2, "sawtooth", 0.06, -60), 200);
  for (let i = 0; i < count; i++) {
    const timer = scheduleTimer(
      () => {
        waveState.spawnTimers.delete(timer);
        waveState.pending--;
        if (S.mode !== "play") return;
        // Lead with an enemy in the sightline, then bring in flankers.
        const kind = pickKind(n, i);
        if (i === 0) {
          addEnemy(kind, 0, 9, template === FINAL_WAVE);
          return;
        }
        const side = Math.random();
        let x, z;
        if (i < 3 || side < 0.58) {
          x = (i % 2 ? 1 : -1) * rand(5, i < 3 ? 12 : 36);
          z = rand(8, 14);
        } else if (side < 0.78) {
          x = -46;
          z = rand(-24, 12);
        } else {
          x = 46;
          z = rand(-24, 12);
        }
        addEnemy(kind, x, z);
      },
      (i * STAGGER_MS[template]) / (endless ? 1.25 : 1),
    );
    waveState.spawnTimers.add(timer);
  }
}
export function killAll() {
  cancelWaveSpawns();
  // Iteration also visits any droplets spawned by a Puddler's death.
  for (const e of enemies) killEnemy(e);
}
export function updateWaves(dt, gameOver, travel) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    if (enemies[i].dead) {
      if (enemies[i].boss) cancelWaveSpawns();
      releaseMonster(enemies[i]);
      enemies.splice(i, 1);
    }
  }
  const alive = enemies.length;
  if (rest.left > 0) {
    if (S.mode === "play") updateRest(dt, travel);
    return alive;
  }
  if (alive || waveState.pending || waveState.nextTimer || S.mode !== "play") {
    waveState.clearT = 0;
    return alive;
  }
  waveState.clearT += dt;
  if (waveState.clearT > CLEAR_DELAY_S) {
    waveState.clearT = 0;
    if (S.wave === FINAL_WAVE) gameOver(true);
    else if (S.wave > FINAL_WAVE) {
      showBanner("Wave clear", "Next stop: " + ARENAS[waveArena(S.wave + 1)]);
      waveState.nextTimer = scheduleTimer(() => {
        waveState.nextTimer = null;
        if (S.mode === "play") travel(S.wave + 1);
      }, NEXT_WAVE_DELAY_MS);
    } else {
      S.hp = Math.min(MAX_HP, S.hp + WAVE_CLEAR_HP);
      S.water = Math.min(MAX_CHARGE, S.water + WAVE_CLEAR_CHARGE);
      showBanner("Wave clear", "Light the brazier when you're ready.");
      startRest();
      waveHooks.clear(S.wave);
    }
  }
  return alive;
}
