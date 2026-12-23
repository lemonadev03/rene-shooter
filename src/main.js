import { $ } from "./core/utils.js";
import { iconEl } from "./ui/icons.js";

import {
  state,
  player,
  look,
  scene,
  camera,
  enemies,
  powerups,
  lifecycle,
} from "./core/state.js";
import { renderer, renderFrame, initializeRendering } from "./core/renderer.js";
import {
  assetsReady,
  finishAssetRegistration,
  markRenderingReady,
  loadingStage,
} from "./core/assets.js";
import { quality } from "./core/quality.js";
import {
  initInput,
  applyLookInput,
  resetInput,
  requestPointerLock,
} from "./core/input.js";
import {
  ac,
  initAudio,
  setHeatRayLoop,
  setMood,
  updateAudio,
  playCue,
} from "./core/audio.js";
import { initSky, updateSky } from "./world/sky.js";
import { initBeach, updateBeach, setArena } from "./world/beach.js";
import { initOcean, updateOcean } from "./world/ocean.js";
import { initPools, updatePoolsAndBeacons } from "./world/pools.js";
import {
  updatePlayer,
  updateSurvival,
  tryJump,
  tryDash,
  resetController,
} from "./player/controller.js";
import { updateCamera, updateShoreCamera, aimAt } from "./player/fpcamera.js";
import { vmScene, vmCamera, updateViewmodel } from "./weapons/viewmodel.js";
import {
  shoot,
  fireWaterJet,
  updateProjectiles,
  resetProjectiles,
} from "./weapons/projectiles.js";
import { updateMonsters } from "./enemies/monsters.js";
import { releaseMonster } from "./enemies/monsterModel.js";
import {
  initMonsterLights,
  updateMonsterLights,
} from "./enemies/monsterLights.js";
import {
  spawnWave,
  resetWaves,
  updateWaves,
  killAll,
  pauseWaveTimers,
  resumeWaveTimers,
  startRest,
  rest,
} from "./enemies/waves.js";
import { initParticles, updateParts, resetParts } from "./vfx/particles.js";
import { initBeam, updateBeam } from "./vfx/beam.js";
import { initImpacts, updateImpacts } from "./vfx/impacts.js";
import { initFreed, updateFreed, resetFreed } from "./vfx/freed.js";
import { updateDaybreak } from "./world/daybreak.js";
import { initHitmarker, updateHitmarker } from "./vfx/hitmarker.js";
import { PU_TYPES, updatePowerups, releasePowerup } from "./ui/powerups.js";
import {
  updateHud,
  updateFlank,
  setWeapon,
  initShares,
  initWeaponSlots,
  hideBanner,
} from "./ui/hud.js";
import { WAVE_ARENA, waveArena, FINAL_WAVE } from "./config/waves.js";
import {
  initCampaign,
  showLoadout,
  showUpgrades,
  missingUpgrade,
  updateRecord,
} from "./ui/campaign.js";
import { initPowers, resetPowers, updatePowers } from "./player/powers.js";
import {
  breaker,
  initBreaker,
  updateBreaker,
  resetBreaker,
} from "./player/breaker.js";
import {
  initTrophies,
  resetBonuses,
  finishTrophies,
  updateBonuses,
  breakerCue,
} from "./ui/trophies.js";
import { initAbilities, updateAbilities } from "./ui/abilities.js";
import {
  initScreenFX,
  resetScreenFX,
  updateScreenFX,
  screenFX,
} from "./vfx/screen.js";
import { updateRadar } from "./ui/radar.js";
import { stageWarmup, warmDom } from "./warmup.js";
import {
  arrive,
  finale,
  holding,
  initStory,
  interact,
  openArena,
  resetStory,
  restHere,
  updateStory,
} from "./story/story.js";
import {
  chosenChapter,
  initTitle,
  leaveTitle,
  refreshTitle,
  showTitle,
  titleStep,
} from "./story/title.js";
import { checkpointFor, progress, reachChapter } from "./story/progress.js";
import { closeStoryScreen } from "./story/dialogue.js";
import { CHAPTERS } from "./story/script.js";
import {
  MAX_HP,
  MAX_CHARGE,
  START_WEAPON,
  DEFAULT_FOV,
  START_PITCH,
  NEW_RUN_PLAYER_Z,
  NEW_RUN_POWERUP_TIMER,
} from "./config/session.js";

import { initRush, rush } from "./world/skyRush.js";
import { SUN_CAP, SUN_START, formatTime } from "./config/arcade.js";
import { initSunfall, updateSunfall, resetSunfall } from "./player/sunfall.js";
import {
  clearArcade,
  startArcade,
  steerRace,
  stepRace,
  drawRace,
  showResult,
  selectedArena,
  selectCourse,
} from "./ui/arcade.js";

// Also called at the end of the frame that ended the run, so kills scored
// after the death (a Gusher blast, other monsters in the same update) count.
function renderEndStats() {
  updateRecord();
  $("stScore").textContent = state.score;
  $("stWave").textContent = state.wave;
  $("stKills").textContent = state.kills;
}

const inStory = () => state.game === "campaign" && state.wave <= FINAL_WAVE;

function gameOver(won) {
  // Freeing the Hush ends the fighting. The story ends the campaign.
  if (won && inStory()) {
    clearArena();
    finale(() => endRun(true));
    return;
  }
  endRun(won);
}
function endRun(won) {
  const story = inStory();
  state.mode = "end";
  resetPowers();
  if (!won || !story) playCue(won ? "win" : "loss");
  if (won && !story) screenFX("win");
  if (!won) setMood("title", 0.3);
  setHeatRayLoop(false);
  resetWaves();
  resetInput();
  document.exitPointerLock?.();
  $("endless").classList.toggle("hidden", !won);
  $("endTitle").textContent = won ? "The sun is up" : "Not yet";
  $("endSub").textContent = won
    ? "Endless is open. Your upgrades and score come with you."
    : "The light is still yours.";
  $("againBtn").lastElementChild.textContent =
    !won && story ? "Try again" : "Play again";
  renderEndStats();
  showResult(won);
  finishTrophies(won);
  resetBreaker();
  resetBonuses();
  resetSunfall();
  clearArcade();
  if (!holding()) resetStory();
  closeStoryScreen();
  $("end").classList.remove("hidden");
  $("hud").classList.add("hidden");
}

let pausedFrom = "play";
function pause() {
  if (state.mode !== "play" && state.mode !== "scene") return;
  pausedFrom = state.mode;
  state.mode = "pause";
  updateAudio(0);
  pauseWaveTimers();
  resetInput();
  setHeatRayLoop(false);
  document.exitPointerLock?.();
  showLoadout();
  $("hud").classList.add("hidden");
  $("pause").classList.remove("hidden");
}
function resume() {
  if (state.mode !== "pause") return;
  state.mode = pausedFrom;
  resetInput();
  resumeWaveTimers();
  $("pause").classList.add("hidden");
  if (pausedFrom === "scene") return;
  $("hud").classList.remove("hidden");
  requestPointerLock();
}
function clearArena(newRun = false) {
  resetBreaker();
  resetBonuses(newRun);
  updateFlank(true);
  setHeatRayLoop(false);
  resetWaves();
  resetInput();
  resetController();
  clearArcade();
  resetSunfall();
  resetPowers();
  resetScreenFX();
  resetParts();
  resetFreed();
  hideBanner();
  enemies.forEach((e) => releaseMonster(e));
  enemies.length = 0;
  resetProjectiles();
  powerups.forEach((p) => releasePowerup(p));
  powerups.length = 0;
  $("killFeed").replaceChildren();
}

function home() {
  clearArena();
  resetStory(true);
  state.mode = "title";
  updateAudio(0);
  for (const id of ["pause", "end", "upgrade"]) $(id).classList.add("hidden");
  $("title").classList.remove("hidden");
  showTitle();
}
function travel(wave) {
  clearArena();
  resetStory();
  state.arena = waveArena(wave);
  setArena(state.arena);
  if (wave > FINAL_WAVE) {
    enterArena(wave);
    return;
  }
  chooseUpgrade(state.arena - 1, () => enterArena(wave));
}
function chooseUpgrade(row, done) {
  state.mode = "upgrade";
  document.exitPointerLock?.();
  for (const id of ["hud", "title", "end"]) $(id).classList.add("hidden");
  playCue("upgrade");
  showUpgrades(row, done);
}
/** First wave of a chapter. The atoll opens on the calm before its only wave. */
const firstWave = (chapter) => WAVE_ARENA.indexOf(chapter);

/**
 * Start a run. A campaign can start at any chapter reached, with the score and
 * upgrades it was first reached with.
 */
function startRun(chapter = 0, newRun = true) {
  const campaign = state.game === "campaign";
  leaveTitle();
  clearArena(newRun);
  resetStory(newRun);
  const saved = checkpointFor(campaign ? chapter : 0);
  Object.assign(state, {
    arena: campaign ? chapter : selectedArena(),
    runTime: 0,
    peak: 0,
    aerial: 0,
    sun: state.game === "duel" ? SUN_CAP : SUN_START,
    score: saved.score,
    kills: saved.kills,
    perks: saved.perks,
    weapon: START_WEAPON,
  });
  $("pause").classList.add("hidden");
  setArena(state.arena);
  if (campaign) equip(chapter);
  else enterArena(state.game === "duel" ? FINAL_WAVE : 1);
}
/** A chapter opened out of order asks for the upgrades it skipped. */
function equip(chapter) {
  const row = missingUpgrade(chapter);
  if (row < 0) enterArena(firstWave(chapter));
  else chooseUpgrade(row, () => equip(chapter));
}
const startGame = () => startRun(chosenChapter());
/** Restart the chapter in the story, or the whole run anywhere else. */
function retry() {
  if (inStory()) startRun(state.arena, false);
  else startRun();
}
/** Give the view back after a conversation. */
function resumePlay() {
  state.mode = "play";
  resetInput();
  updateCamera(0);
  $("hud").classList.remove("hidden");
  requestPointerLock();
}
function enterArena(wave) {
  if (state.game === "campaign" && wave <= FINAL_WAVE) {
    state.wave = wave;
    if (wave === firstWave(state.arena)) reachChapter(state.arena, state);
    if (arrive(state.arena, () => beginArena(wave))) return;
  }
  beginArena(wave);
}
function beginArena(wave) {
  resetInput();
  Object.assign(state, {
    mode: "play",
    hp: MAX_HP,
    water: MAX_CHARGE,
    combo: 0,
    comboT: 0,
    shake: 0,
    pu: { rapid: 0, power: 0, speed: 0, freeze: 0 },
    puSpawnT: NEW_RUN_POWERUP_TIMER,
  });
  player.pos.set(0, 0, NEW_RUN_PLAYER_Z);
  player.vel.set(0, 0, 0);
  Object.assign(player, {
    vy: 0,
    onGround: true,
    jumps: 0,
    speedNow: 0,
    sliding: 0,
    aiming: false,
    firing: false,
    fireCd: 0,
    hurtCd: 0,
    oceanTime: 0,
  });
  look.yaw = 0;
  look.pitch = START_PITCH;
  camera.fov = DEFAULT_FOV;
  camera.updateProjectionMatrix();
  updateCamera(0);
  updateViewmodel(1);
  setWeapon(state.weapon);
  $("location").textContent = CHAPTERS[state.arena].title;
  $("upgrade").classList.add("hidden");
  $("title").classList.add("hidden");
  $("end").classList.add("hidden");
  $("hud").classList.remove("hidden");
  if (wave <= FINAL_WAVE + 1) requestPointerLock();
  ac();
  resetSunfall();
  startArcade();
  if (state.game === "rush") state.wave = 0;
  else if (state.game === "campaign" && wave === FINAL_WAVE) {
    state.wave = wave - 1;
    startRest();
    restHere();
  } else spawnWave(wave);
  openArena();
  updateRadar();
  updateAbilities(0, true);
  updateHud(frame, PU_TYPES, true);
}

const skyReady = initSky(renderer);
initBeach();
initOcean();
initPools();
setArena(0);
initParticles();
initRush();
initSunfall();
initPowers();
initBreaker(breakerCue);
initTrophies();
initAbilities();
initScreenFX();
initBeam();
initMonsterLights();
initImpacts();
initFreed();
initHitmarker();
initStory();
initTitle();
lifecycle.gameOver = gameOver;
initInput({
  tryJump,
  tryDash: () => {
    if (state.mode !== "play" || player.dashCd > 0) return;
    tryDash();
    screenFX("dash");
    playCue("dash");
  },
  setWeapon,
  interact: () => interact(resumePlay),
});
$("interact").addEventListener("click", () => interact(resumePlay));
initCampaign({ pause, resume, home, onSelect: refreshTitle });
initShares();
initWeaponSlots(setWeapon);
$("playBtn").addEventListener("click", startGame);
$("endless").addEventListener("click", () => travel(FINAL_WAVE + 1));
$("retry").onclick = retry;
$("nextCourse").onclick = () => {
  selectCourse(1);
  startGame();
};
$("againBtn").addEventListener("click", () =>
  state.game === "campaign" && $("endless").classList.contains("hidden")
    ? retry()
    : startRun(),
);
// The frame loop stops while the tab is hidden, so wave timers stop with it.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (state.mode === "play") {
      pauseWaveTimers();
      setHeatRayLoop(false);
      resetInput();
    }
  } else if (state.mode === "play") {
    resumeWaveTimers();
  }
});
window.__game = {
  breaker,
  renderer,
  quality,
  scene,
  camera,
  vmScene,
  vmCamera,
  state,
  player,
  enemies,
  killAll,
  rush,
  aimAt,
  progress,
  rest,
};
// Retain the existing harness's renderer lookup alongside the complete debug API.
window.__game.viewmodel = vmScene.userData.viewmodel;
window.__renderer = renderer;

finishAssetRegistration();
await Promise.all([skyReady, assetsReady]);
updateViewmodel(0);
initAudio();
camera.position.set(0, 3.8, 0);
await initializeRendering({ stage: stageWarmup });
loadingStage(97);
await warmDom();
// Play stays disabled until the HUD/title faces are in, so text never
// reflows from the fallback font mid-load.
await Promise.all([
  document.fonts.load('400 40px "Marcellus"'),
  document.fonts.load('500 16px "Barlow"'),
  document.fonts.load('600 16px "Barlow"'),
  document.fonts.load('700 16px "Barlow"'),
  document.fonts.load('600 15px "Barlow Condensed"'),
  document.fonts.load('700 15px "Barlow Condensed"'),
  document.fonts.load('800 40px "Barlow Condensed"'),
  document.fonts.load('italic 800 72px "Barlow Condensed"'),
]);
showTitle();
drawTitle(1);
$("title").classList.add("live");
loadingStage(100);
markRenderingReady();
// Loading writes its own label. A returning player gets Continue.
refreshTitle();

let frame = 0;
let previousTime = performance.now();
function updateWorld(dt) {
  state.time += dt;
  const t = state.time;
  updateOcean(t);
  updateBeach(dt, t);
  updateDaybreak(dt);
  updateSky(dt);
  updatePoolsAndBeacons(dt, t);
}
/** The live picture behind the menu, at its own low frame rate. */
function drawTitle(dt) {
  updateAudio(dt);
  const step = titleStep(dt);
  if (!step) return;
  updateWorld(step);
  updateStory(step);
  updateMonsterLights();
  renderFrame(step);
}
function animate(now) {
  requestAnimationFrame(animate);
  try {
    const dt = Math.min((now - previousTime) / 1000, 0.05);
    previousTime = now;
    // Preserve the exact paused frame behind the menu.
    if (state.mode === "pause" || document.hidden) return;
    if (state.mode === "title") {
      drawTitle(dt);
      return;
    }
    updateWorld(dt);
    const t = state.time;
    updateParts(dt);
    updateBeam(dt);
    updateImpacts(dt);
    updateFreed(dt);
    updateHitmarker(dt);
    updateAudio(dt);
    updateScreenFX(dt);
    if (state.mode !== "play") {
      if (state.mode !== "scene" && !holding()) updateShoreCamera(t);
      updateStory(dt);
      updateMonsterLights();
      renderFrame(dt);
      return;
    }
    updateBonuses(dt);
    const racing = state.game === "rush";
    if (racing) steerRace(dt);
    applyLookInput(dt);
    const sprint = updatePlayer(dt);
    if (racing) {
      const done = stepRace(dt);
      updateCamera(dt, sprint);
      updateStory(dt);
      if (done) gameOver(true);
      else {
        drawRace();
        if (++frame % 2 === 0) updateRadar();
      }
      updateMonsterLights();
      renderFrame(dt);
      return;
    }
    if (state.game === "duel" && !state.kills) state.runTime += dt;
    if (state.game === "duel")
      $("duelTime").textContent = formatTime(state.runTime);
    updateSurvival(dt);
    updateCamera(dt, sprint);
    updateViewmodel(dt);
    shoot(dt);
    updatePowerups(dt);
    updatePowers(dt);
    updateSunfall(dt);
    updateAbilities(dt);
    updateBreaker(dt);
    updateProjectiles(dt, ++frame);
    if (state.stasis <= 0) updateMonsters(dt, t, fireWaterJet);
    updateFlank();
    updateWaves(dt, gameOver, travel);
    updateStory(dt);
    if (state.comboT > 0) {
      state.comboT -= dt;
      if (state.comboT <= 0) state.combo = 0;
    }
    if (state.mode === "end") renderEndStats();
    updateHud(frame, PU_TYPES);
    if (frame % 2 === 0) updateRadar();
    updateMonsterLights();
    renderFrame(dt);
  } catch (error) {
    const errEl = $("err");
    const errLabel = document.createElement("span");
    errLabel.textContent = error.message;
    errEl.replaceChildren(iconEl("warning", "#e5484d", 14), errLabel);
    console.error(error);
  }
}
requestAnimationFrame(animate);
