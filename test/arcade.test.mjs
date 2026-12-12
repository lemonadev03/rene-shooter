import test from "node:test";
import assert from "node:assert/strict";
import { courses } from "../src/config/skyRush.js";
import {
  formatTime,
  medal,
  GHOST_SECONDS,
  GHOST_RATE,
  SUN_AIR,
  SUN_KILL,
  SUN_CAP,
  SUN_START,
} from "../src/config/arcade.js";
import { ARENAS } from "../src/config/waves.js";
test("every race has a finish, a matching arena and launches into reachable air gates", () => {
  assert.equal(courses.length, ARENAS.length);
  assert.deepEqual(
    courses.map((c) => c.gates.length),
    [15, 18, 23],
  );
  for (const { gates } of courses) {
    assert.equal(gates.at(-1).kind, "finish");
    for (const [i, g] of gates.entries()) {
      assert.equal(g.kind === "air", gates[i - 1]?.kind === "launch");
      assert.ok([g.x, g.y, g.z].every(Number.isFinite));
    }
  }
});
test("time trial medal boundaries and minute rollover", () => {
  assert.equal(formatTime(59.999), "0:59.99");
  assert.equal(formatTime(60.08), "1:00.08");
  for (const c of courses) {
    assert.ok(c.gold > 0 && c.gold < c.silver);
    assert.equal(medal(c.gold, c), "Gold");
    assert.equal(medal(c.silver, c), "Silver");
    assert.equal(medal(c.silver + 0.01, c), "Bronze");
  }
});
test("ghost buffer fits 13 KB and aerial kills unlock Sunfall earlier", () => {
  assert.ok(
    (GHOST_SECONDS * GHOST_RATE + 1) * 3 * Int16Array.BYTES_PER_ELEMENT <=
      13000,
  );
  const kills = (gain) => Math.ceil((SUN_CAP - SUN_START) / gain);
  assert.ok(kills(SUN_AIR) < kills(SUN_KILL));
});
