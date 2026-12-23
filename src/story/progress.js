// @ts-check
// What the player keeps between visits: the last chapter reached, the state it
// started in, the lanterns they lit and the choice they made. Everything is
// optional, so private browsing plays the same story from the start.
import { CHAPTERS, LANTERNS } from "./script.js";

const KEY = "rene.story";
const PER_ARENA = LANTERNS[0].length;

/**
 * @typedef {{ perks: Record<string, boolean>, score: number, kills: number }} Checkpoint
 * @typedef {object} Progress
 * @property {boolean} started A campaign has been started.
 * @property {number} chapter Chapter that Continue opens, from zero.
 * @property {number} reached Furthest chapter unlocked, from zero.
 * @property {Checkpoint[]} checkpoints State at the start of each chapter.
 * @property {boolean[]} lanterns Lit lanterns, three to an arena.
 * @property {string} ending The last choice made, or an empty string.
 * @property {boolean} finished The story has been seen to the end.
 */

/** @returns {Checkpoint} */
const fresh = () => ({ perks: {}, score: 0, kills: 0 });
/** @returns {Progress} */
const blank = () => ({
  started: false,
  chapter: 0,
  reached: 0,
  checkpoints: [fresh()],
  lanterns: LANTERNS.flat().map(() => false),
  ending: "",
  finished: false,
});

/** @param {unknown} value @param {number} most */
const whole = (value, most) =>
  Math.min(most, Math.max(0, Math.floor(Number(value)) || 0));

/**
 * Read a save, keeping only what still makes sense.
 * @param {string | null} text
 * @returns {Progress}
 */
export function parseProgress(text) {
  const next = blank();
  /** @type {any} */
  let saved;
  try {
    saved = JSON.parse(text || "null");
  } catch {
    return next;
  }
  if (!saved || typeof saved !== "object") return next;
  const last = CHAPTERS.length - 1;
  next.started = saved.started === true;
  next.finished = saved.finished === true;
  next.reached = next.finished ? last : whole(saved.reached, last);
  next.chapter = Math.min(next.reached, whole(saved.chapter, last));
  if (["share", "release"].includes(saved.ending)) next.ending = saved.ending;
  if (Array.isArray(saved.lanterns))
    next.lanterns = next.lanterns.map((_, i) => saved.lanterns[i] === true);
  if (Array.isArray(saved.checkpoints))
    for (let i = 1; i <= last; i++) {
      const point = saved.checkpoints[i];
      if (!point || typeof point !== "object") continue;
      next.checkpoints[i] = {
        perks: Object.fromEntries(
          Object.entries(point.perks || {}).filter(([, on]) => on === true),
        ),
        score: whole(point.score, 1e9),
        kills: whole(point.kills, 1e6),
      };
    }
  return next;
}

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export const progress = parseProgress(
  typeof localStorage === "undefined" ? null : read(),
);
export function saveProgress() {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    /* Session only. */
  }
}

/** @param {number} arena @param {number} index */
export const lanternLit = (arena, index) =>
  progress.lanterns[arena * PER_ARENA + index];
/** @param {number} arena */
export const lanternsLit = (arena) =>
  progress.lanterns
    .slice(arena * PER_ARENA, (arena + 1) * PER_ARENA)
    .filter(Boolean).length;
/** @param {number} arena @param {number} index */
export function keepLantern(arena, index) {
  progress.lanterns[arena * PER_ARENA + index] = true;
  saveProgress();
}
export const allLanternsLit = () => progress.lanterns.every(Boolean);

/** @param {number} chapter @param {Checkpoint} point */
export function reachChapter(chapter, point) {
  progress.started = true;
  progress.chapter = chapter;
  progress.reached = Math.max(progress.reached, chapter);
  progress.checkpoints[chapter] = {
    perks: { ...point.perks },
    score: point.score,
    kills: point.kills,
  };
  saveProgress();
}
/** @param {number} chapter @returns {Checkpoint} */
export function checkpointFor(chapter) {
  const point = progress.checkpoints[chapter] || fresh();
  return { ...point, perks: { ...point.perks } };
}
/** @param {string} ending */
export function keepEnding(ending) {
  progress.ending = ending;
  saveProgress();
}
/** The next campaign starts from the first page, with every chapter open. */
export function finishStory() {
  progress.finished = true;
  progress.reached = CHAPTERS.length - 1;
  progress.chapter = 0;
  saveProgress();
}
