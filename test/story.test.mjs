import test from "node:test";
import assert from "node:assert/strict";
import {
  ARRIVALS,
  BEATS,
  CAST,
  CHAPTERS,
  LANTERNS,
  PHASE_BEATS,
  TALKS,
  WAVE_BEATS,
} from "../src/story/script.js";
import { SCENES } from "../src/story/scenes.js";
import { DAWN_END, DAWN_START, PLACES } from "../src/story/config.js";
import { parseProgress } from "../src/story/progress.js";
import { ARENAS } from "../src/config/waves.js";

test("every scene is staged, and every beat it calls for exists", () => {
  for (const [id, beat] of Object.entries(BEATS)) {
    for (const [who, line] of beat.lines) {
      assert.ok(CAST[who], `${id}: ${who} is not in the cast`);
      assert.ok(line.trim(), `${id} has an empty line`);
    }
    if (beat.type !== "scene") continue;
    const staging = SCENES[id];
    assert.ok(staging, `${id} has no staging`);
    assert.equal(staging.shots[0].line, 0, `${id} opens without a shot`);
    const lines = staging.shots.map((shot) => shot.line);
    assert.deepEqual(
      lines,
      [...new Set(lines)].sort((a, b) => a - b),
      `${id} shots are out of order`,
    );
    for (const { next } of beat.choice?.options || [])
      assert.equal(BEATS[next]?.type, "scene", `${id} leads to ${next}`);
  }
  const called = [
    ...Object.values(ARRIVALS),
    ...Object.values(WAVE_BEATS.start),
    ...Object.values(WAVE_BEATS.clear),
    ...Object.values(PHASE_BEATS),
  ].filter(Boolean);
  for (const id of called) assert.ok(BEATS[id], `${id} was never written`);
});

test("every arena has a chapter, three lanterns and a light of its own", () => {
  assert.equal(CHAPTERS.length, ARENAS.length);
  assert.equal(PLACES.length, ARENAS.length);
  PLACES.forEach((place, arena) => {
    assert.equal(place.lanterns.length, LANTERNS[arena].length);
    assert.equal(LANTERNS[arena].length, 3);
    assert.ok(DAWN_START[arena] < DAWN_END[arena]);
    assert.equal(place.person?.who, TALKS[arena]?.speaker);
  });
});

test("a save keeps what makes sense and drops the rest", () => {
  const blank = parseProgress(null);
  assert.equal(blank.reached, 0);
  assert.deepEqual(blank.lanterns, Array(9).fill(false));
  for (const broken of ["", "{", "7", "[]", '{"lanterns":7}'])
    assert.deepEqual(parseProgress(broken), blank, broken);
  const saved = parseProgress(
    JSON.stringify({
      chapter: 9,
      reached: 1,
      lanterns: [true, "yes", 1],
      ending: "neither",
      checkpoints: [null, { perks: { spring: true, odd: 3 }, score: -5 }],
    }),
  );
  assert.equal(saved.chapter, 1);
  assert.deepEqual(saved.lanterns.slice(0, 3), [true, false, false]);
  assert.equal(saved.ending, "");
  assert.deepEqual(saved.checkpoints[1], {
    perks: { spring: true },
    score: 0,
    kills: 0,
  });
  assert.equal(parseProgress('{"finished":true}').reached, 2);
});
