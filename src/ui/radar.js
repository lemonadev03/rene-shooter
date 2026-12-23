import {
  enemies,
  look,
  player,
  powerups,
  state,
  sunPoolSpots,
  waveState,
} from "../core/state.js";
import { $ } from "../core/utils.js";
import { DASH_COOLDOWN } from "../config/player.js";
import { rest } from "../enemies/waves.js";
import { calm } from "../story/story.js";
import { blips } from "../story/places.js";

const ctx = $("radar").getContext("2d");
ctx.translate(120, 120);
const tau = Math.PI * 2;
const radius = 104;
const jumps = ["–", "◆", "◆ ◆", "◆ ◆ ◆"];

function ring(r) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, tau);
  ctx.stroke();
}
function dot(pos, color, size, shape) {
  // Pin distant blips to the rim instead of dropping the last enemy off-screen.
  const x = player.pos.x - pos.x,
    y = player.pos.z - pos.z;
  const scale = Math.min(3, radius / Math.max(1, Math.hypot(x, y)));
  ctx.fillStyle = ctx.strokeStyle = color;
  if (shape === "pickup")
    ctx.fillRect(x * scale - size, y * scale - size, size * 2, size * 2);
  else {
    ctx.beginPath();
    ctx.arc(x * scale, y * scale, size, 0, tau);
    if (shape === "pool") ctx.stroke();
    else ctx.fill();
  }
}
function write(id, text) {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}
function updateMobility() {
  const cooldown = DASH_COOLDOWN * (state.perks.turbine ? 0.5 : 1);
  $("dashBar").style.transform =
    "scaleX(" + Math.max(0, 1 - player.dashCd / cooldown) + ")";
  $("btnDash").classList.toggle("charging", player.dashCd > 0);
  write(
    "jumps",
    jumps[Math.max(0, (state.perks.spring ? 3 : 2) - player.jumps)],
  );
}

export function updateRadar() {
  updateMobility();
  if (state.game === "rush") {
    $("boss").classList.add("hidden");
    return;
  }
  ctx.clearRect(-120, -120, 240, 240);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#d3f2ff80";
  ring(116);
  ctx.strokeStyle = "#d3f2ff40";
  ring(60);
  ctx.fillStyle = "#8bdfff3d";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 115, -2.33, -0.81);
  ctx.fill();
  ctx.save();
  ctx.rotate(look.yaw);
  ctx.lineWidth = 4;
  for (const spot of sunPoolSpots) dot(spot, "#ffdc45", 9, "pool");
  for (const powerup of powerups)
    dot(powerup.g.position, "#56ffd1", 6, "pickup");
  for (const { pos, color, size, ring: hollow } of blips(calm))
    dot(pos, color, size, hollow ? "pool" : "person");
  let boss;
  let count = waveState.pending;
  for (const e of enemies) {
    if (e.dead) continue;
    count++;
    if (e.boss) boss = e;
    dot(e.pos, e.boss ? "#ff97ec" : "#ff5667", e.boss ? 11 : 6);
  }
  ctx.restore();
  ctx.fillStyle = "white";
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(10, 10);
  ctx.lineTo(0, 6);
  ctx.lineTo(-10, 10);
  ctx.fill();
  write("enemiesLeft", count + " left");
  $("enemiesLeft").classList.toggle("hidden", rest.left > 0);
  $("boss").classList.toggle("hidden", !boss);
  if (boss) {
    $("boss").classList.toggle("exposed", !!boss.exposed);
    $("windup").style.transform = "scaleX(" + (boss.windupProgress || 0) + ")";
    write("phase", boss.exposed ? "Exposed" : "Phase " + boss.phaseIndex);
    write(
      "warning",
      state.stasis > 0
        ? "Frozen for " + Math.ceil(state.stasis) + "s"
        : boss.warning || "",
    );
    $("bossHp").style.transform =
      "scaleX(" + Math.max(0, boss.hp / boss.maxHp) + ")";
  }
}
