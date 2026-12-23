import { $ } from "../core/utils.js";
import { state, enemies, waveState } from "../core/state.js";
import { resetInput } from "../core/input.js";
import { playCue, setHeatRayLoop, setMood } from "../core/audio.js";
import { setDaybreak } from "../world/daybreak.js";
import { FINAL_WAVE, WAVE_ARENA } from "../config/waves.js";
import { waveCount } from "../enemies/waveComposition.js";
import { rest, endRest, waveHooks } from "../enemies/waves.js";
import { award } from "../ui/trophies.js";
import { ARRIVALS, BEATS, PHASE_BEATS, TALKS, WAVE_BEATS } from "./script.js";
import {
  DAWN_END,
  DAWN_LANTERN,
  DAWN_START,
  PLACES,
  RADIO_DELAY,
} from "./config.js";
import { SCENES } from "./scenes.js";
import {
  beat,
  chapterCard,
  choose,
  closeHudStory,
  closeStoryScreen,
  closingCard,
  credits,
  fadeOut,
  hidePlate,
  lanternStory,
  openStoryScreen,
  press,
  radio,
  say,
  setCurtain,
  showRadio,
  showSkip,
  stepChoice,
  updateCurtain,
  wait,
} from "./dialogue.js";
import {
  allLanternsLit,
  finishStory,
  keepEnding,
  lanternsLit,
} from "./progress.js";
import {
  closeStage,
  closeTalk,
  cueLine,
  frameTalk,
  initStage,
  moveCamera,
  openStage,
  openTalk,
  releaseCamera,
  setSpeaking,
  warmStage,
} from "./stage.js";
import {
  initPlaces,
  nearby,
  openPlaces,
  setBrazier,
  showPlaces,
  updatePlaces,
  useLantern,
  warmPlaces,
} from "./places.js";

// The director. A scene owns the screen (`state.mode` is "scene") and is a
// generator stepped once per frame with game time, so a paused or hidden game
// stops it, and a restart drops it. Radio beats and lantern stories run the
// same way beside the action, and never block it.

/** What the calm between waves offers. */
export const calm = { brazier: false, talk: false };
let act = null;
let finish = null;
let skipped = false;
let air = null;
let lantern = null;
const queue = [];
const heard = new Set();
const arrived = new Set();
const talked = [0, 0, 0];
let phase = 1;
let light = 0;
/** The last shot of the story stays up behind the results. */
let held = false;

const telling = () => state.game === "campaign" && state.wave <= FINAL_WAVE;

export function initStory() {
  initStage();
  initPlaces();
  waveHooks.start = (wave) => {
    setBrazier(false);
    if (!telling()) return;
    phase = 1;
    setMood(wave === FINAL_WAVE ? "boss" : "battle", 0.45 + wave * 0.1);
    call(WAVE_BEATS.start[wave]);
  };
  waveHooks.clear = (wave) => {
    setMood("explore", 0.4);
    call(WAVE_BEATS.clear[wave]);
  };
  $("story").addEventListener("click", press);
  $("skip").addEventListener("click", (event) => {
    event.stopPropagation();
    skipped = true;
  });
  // Capture, so the press that ends a scene is not also a jump.
  addEventListener("keydown", onKey, true);
}
export function warmStory() {
  const undo = [warmStage(), warmPlaces()];
  return () => undo.forEach((fn) => fn());
}

function onKey(event) {
  if (state.mode !== "scene" || document.querySelector("dialog[open]")) return;
  const { code } = event;
  const stepping = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  if (stepping[code]) {
    if (stepChoice(stepping[code])) event.preventDefault();
    return;
  }
  if (!["Space", "Enter", "NumpadEnter", "KeyT"].includes(code)) return;
  event.stopImmediatePropagation();
  // A focused Skip button or choice takes the press itself.
  if (event.target.closest?.("#skip, #choice")) {
    if (event.repeat) event.preventDefault();
    return;
  }
  event.preventDefault();
  if (!event.repeat) press();
}

/** Drop every performance. A new run also forgets what was already said. */
export function resetStory(newRun = false) {
  act = finish = air = lantern = null;
  queue.length = 0;
  skipped = held = false;
  phase = 1;
  light = 0;
  calm.brazier = calm.talk = false;
  closeStoryScreen();
  closeHudStory();
  closeStage();
  openPlaces(-1);
  setCurtain(0, true);
  if (newRun) {
    heard.clear();
    arrived.clear();
    talked.fill(0);
  }
}

/* Scenes */

function begin(performance, done) {
  state.mode = "scene";
  resetInput();
  setHeatRayLoop(false);
  document.exitPointerLock?.();
  openStoryScreen();
  skipped = false;
  act = performance;
  finish = done;
}
/** Play a stretch of a scene that the Skip button can cut short. */
function* skippable(performance) {
  while (!performance.next().done) {
    yield;
    if (!skipped) continue;
    performance.return();
    closeStoryScreen();
    openStoryScreen();
    break;
  }
  skipped = false;
  setSpeaking(null, false);
}
const hideScreens = () => {
  for (const id of ["title", "upgrade", "end"]) $(id).classList.add("hidden");
};
/** Bring the lights up on a scene's set. */
function* raise(id) {
  const staging = SCENES[id];
  if (!staging.keep) {
    yield* fadeOut();
    hideScreens();
  }
  openStage(id);
  showPlaces(false);
  setMood(staging.mood, staging.intensity);
  cueLine(0);
  setCurtain(0);
}
function* perform(id) {
  const { card, arena, keep } = SCENES[id];
  yield* wait(keep ? 0.2 : 0.8);
  if (card === "start") yield* chapterCard(arena);
  const { lines } = BEATS[id];
  for (let i = 0; i < lines.length; i++) {
    cueLine(i);
    yield* say(lines[i], setSpeaking);
  }
  hidePlate();
  if (card === "end") yield* chapterCard(arena);
}
function* arrival(arena) {
  yield* raise(ARRIVALS[arena]);
  yield* skippable(perform(ARRIVALS[arena]));
  yield* fadeOut();
  arrived.add(arena);
}
/** Play an arena's opening once per run. Returns false when it was seen. */
export function arrive(arena, done) {
  if (arrived.has(arena)) return false;
  begin(arrival(arena), done);
  return true;
}

function* ending() {
  yield* raise("ending");
  yield* skippable(perform("ending"));
  const { choice, lines } = BEATS.ending;
  // The choice is the player's, so Skip stops here.
  const picked = yield* choose(choice, () => {
    showSkip(false);
    cueLine(lines.length);
  });
  showSkip(true);
  keepEnding(picked);
  finishStory();
  yield* raise(picked);
  yield* skippable(perform(picked));
  yield* raise("epilogue");
  yield* skippable(perform("epilogue"));
  cueLine(BEATS.epilogue.lines.length);
  yield* skippable(closingCard());
  yield* skippable(credits());
  held = true;
}
/** From the Hush to the last line of the credits. */
export function finale(done) {
  award("clear");
  begin(ending(), done);
}

function* conversation(arena) {
  const { speaker, talks } = TALKS[arena];
  const lines = talks[Math.min(talked[arena]++, talks.length - 1)];
  openTalk(speaker, PLACES[arena].person.beside);
  for (const line of lines) {
    frameTalk(line[0]);
    yield* say(line, setSpeaking);
  }
}

/* Play */

/** Set an arena up for play. */
export function openArena() {
  held = false;
  closeStage();
  closeStoryScreen();
  const campaign = telling();
  openPlaces(campaign ? state.arena : -1);
  light = 0;
  if (campaign) updateLight(true);
  else {
    setDaybreak(1, true);
    setMood(state.game === "rush" ? "explore" : "battle", 0.6);
  }
  setCurtain(0);
}
export function restHere() {
  setMood("explore", 0.35);
}

/** Queue a radio beat, once per run. */
function call(id) {
  if (!id || heard.has(id)) return;
  heard.add(id);
  queue.push(id);
}
/** The use key, or a tap on the prompt. */
export function interact(resumePlay) {
  const thing = nearby();
  if (state.mode !== "play" || !thing) return;
  if (thing.kind === "brazier") {
    setBrazier(true);
    endRest();
    playCue("lantern");
  } else if (thing.kind === "lantern") {
    const { fresh, text } = useLantern(thing.lamp);
    lantern = lanternStory(text);
    if (!fresh) return;
    playCue("lantern");
    if (allLanternsLit()) award("lanterns");
  } else if (thing.kind === "talk") {
    begin(skippable(conversation(state.arena)), () => {
      closeTalk();
      closeStoryScreen();
      releaseCamera();
      resumePlay();
    });
  }
}

/** Light comes back with every creature that goes home. */
function updateLight(snap = false) {
  const { arena } = state;
  const waves = WAVE_ARENA.flatMap((a, wave) => (a === arena ? [wave] : []));
  let freed = waves.filter((wave) => wave < state.wave).length;
  if (waves.includes(state.wave)) {
    const boss = enemies.find((e) => e.boss && !e.dead);
    if (rest.left > 0) freed++;
    else if (state.wave === FINAL_WAVE)
      freed += boss ? 1 - Math.max(0, boss.hp / boss.maxHp) : 0;
    else
      freed += Math.max(
        0,
        1 -
          (enemies.filter((e) => !e.dead).length + waveState.pending) /
            waveCount(state.wave),
      );
  }
  const share = Math.min(1, freed / waves.length);
  const goal =
    DAWN_START[arena] +
    (DAWN_END[arena] - DAWN_START[arena]) * share +
    DAWN_LANTERN * lanternsLit(arena);
  // It never gets darker, even when one creature splits into two.
  if (goal > light || snap) {
    light = goal;
    setDaybreak(goal, snap);
  }
}
function updateRadio() {
  if (lantern) {
    if (!lantern.next().done) return;
    lantern = null;
  }
  if (!air && queue.length) air = radio(BEATS[queue[0]].lines, RADIO_DELAY);
  if (air?.next().done) {
    air = null;
    queue.shift();
    showRadio(false);
  }
}
function updatePhase() {
  if (state.wave !== FINAL_WAVE) return;
  const boss = enemies.find((e) => e.boss && !e.dead);
  if (!boss || boss.phaseIndex <= phase) return;
  phase = boss.phaseIndex;
  setMood("boss", 0.6 + phase * 0.12);
  call(PHASE_BEATS[phase]);
}

/** One frame of the story, in every mode that draws. */
export function updateStory(dt) {
  beat.dt = dt;
  updateCurtain(dt);
  calm.brazier = calm.talk = false;
  if (state.mode === "scene") {
    if (act?.next().done) {
      const done = finish;
      act = finish = null;
      done();
    }
    if (state.mode === "scene") moveCamera(dt);
  } else if (state.mode === "play" && telling()) {
    calm.talk = rest.left > 0;
    calm.brazier = calm.talk && !rest.lit;
    updateLight();
    updatePhase();
    updateRadio();
  } else if (held) moveCamera(dt);
  updatePlaces(dt, state.time, calm);
}
export const holding = () => held;
