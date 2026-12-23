import * as THREE from "three";
import { camera, player, scene, state } from "../core/state.js";
import { on } from "../core/events.js";
import { clamp } from "../core/utils.js";
import { COOLDOWNS, NOVA_DURATION } from "../config/powers.js";
import { SUN_DAMAGE } from "../config/arcade.js";
import { HARD_LANDING_VY } from "../config/player.js";

// Petals of light, streaks and sparks all share a single draw. The geometry always
// uses quads so the index buffer never changes. Only send the live prefix.
// Maximum 7 × 204 crown quads, 9 × 19 contacts and 2 × 36 ripples.
const capacity = 2048;
const data = new Float32Array(capacity * 4 * 7);
const buffer = new THREE.InterleavedBuffer(data, 7).setUsage(
  THREE.DynamicDrawUsage,
);
const geometry = new THREE.BufferGeometry();
geometry.setAttribute(
  "position",
  new THREE.InterleavedBufferAttribute(buffer, 3, 0),
);
geometry.setAttribute(
  "color",
  new THREE.InterleavedBufferAttribute(buffer, 4, 3),
);
const indices = new Uint16Array(capacity * 6);
for (let i = 0, j = 0; i < indices.length; i += 6, j += 4) {
  indices[i] = j;
  indices[i + 1] = indices[i + 3] = j + 1;
  indices[i + 2] = indices[i + 5] = j + 2;
  indices[i + 4] = j + 3;
}
geometry.setIndex(new THREE.BufferAttribute(indices, 1));
const mesh = new THREE.Mesh(
  geometry,
  new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  }),
);
mesh.name = "Breaker light";
mesh.frustumCulled = false;
mesh.userData.excludeFromAO = true;
mesh.renderOrder = 3;

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const tau = Math.PI * 2;
const white = [4.6, 3.8, 2.6];
// Rich shadow, translucent midtone, illuminated lip in linear HDR.
const dusk = [
  [0.05, 0.025, 0.32],
  [0.42, 0.4, 1.75],
  [2.7, 2.1, 1.7],
];
const solar = [
  [0.98, 0.035, 0.012],
  [2.5, 0.31, 0.025],
  [5, 2.35, 0.15],
];
const storm = [
  [0.11, 0.006, 0.71],
  [0.8, 0.16, 2.7],
  [2.2, 1.45, 5],
];
const frost = [
  [0.024, 0.27, 1.3],
  [0.21, 1.7, 3],
  [1.9, 4.1, 5.6],
];
const sand = [
  [0.69, 0.31, 0.07],
  [1.25, 0.74, 0.24],
  [2.2, 1.83, 0.95],
];

function pool(n) {
  return Array.from({ length: n }, () => ({
    pos: new THREE.Vector3(),
    seed: 0,
    size: 1,
    tint: dusk,
    life: 0,
    age: 0,
  }));
}
// Keep low-cost contact sparks separate so rapid hits never evict a finish.
const crowns = pool(7);
const impacts = pool(9);
const ripples = pool(2);
let cursor = 0,
  serial = 0,
  live = false,
  lastContact = -Infinity;
const right = new THREE.Vector3(),
  up = new THREE.Vector3();
const origin = new THREE.Vector3();

function emitInto(slots, pos, size, tint, life) {
  live = true;
  let slot = slots[0];
  for (const s of slots) {
    if (s.age >= s.life) {
      slot = s;
      break;
    }
    if (s.age > slot.age) slot = s;
  }
  slot.pos.copy(pos);
  slot.seed = (++serial * 2.399963) % tau;
  slot.age = 0;
  slot.life = life;
  slot.size = size;
  slot.tint = tint;
}

function hitColor(dmg) {
  if (dmg >= SUN_DAMAGE) return solar;
  if (state.powers.surge > COOLDOWNS.surge - 0.06) return storm;
  if (state.powers.nova > COOLDOWNS.nova - NOVA_DURATION - 0.01) return solar;
  return state.stasis > 0 ? frost : dusk;
}

export function initBreakers() {
  // Prewarm the vertex-alpha material with a degenerate quad under the beach.
  mesh.position.y = -100;
  geometry.setDrawRange(0, 6);
  mesh.visible = true;
  scene.add(mesh);
  on("hit", ({ pos, enemy, dmg, killed }) => {
    if (state.mode !== "play" || reduce.matches) return;
    const tint = hitColor(dmg);
    if (killed) {
      const size = enemy.boss ? 3.5 : clamp(enemy.s ?? 1, 0.93, 1.5);
      emitInto(crowns, enemy.pos ?? pos, size, tint, enemy.boss ? 1.12 : 0.78);
    } else if (state.time - lastContact >= 0.075 || tint !== dusk) {
      lastContact = state.time;
      // Keep a point-blank hit from clipping through the player's face.
      const distance = camera.position.distanceTo(pos);
      if (distance > 0.65)
        emitInto(impacts, pos, Math.min(1.15, distance * 0.15), tint, 0.29);
    }
  });
  on("land", ({ speed }) => {
    if (state.mode !== "play" || reduce.matches || speed > HARD_LANDING_VY)
      return;
    const tint = state.game === "rush" || player.oceanTime > 0 ? dusk : sand;
    emitInto(ripples, player.pos, clamp(-speed * 0.25, 2.55, 4.9), tint, 0.38);
  });
  on("jump", ({ double }) => {
    if (double && state.mode === "play" && !reduce.matches)
      emitInto(ripples, player.pos, 3.7, player.jumps > 2 ? solar : dusk, 0.47);
  });
}

export function resetBreakers() {
  for (const slots of [crowns, impacts, ripples])
    for (const s of slots) s.life = 0;
  lastContact = -Infinity;
  live = false;
  serial = 0;
  mesh.position.y = 0;
  mesh.visible = false;
  geometry.setDrawRange(0, 0);
}

function vertex(x, y, z, color, alpha) {
  data[cursor++] = x;
  data[cursor++] = y;
  data[cursor++] = z;
  data[cursor++] = color[0];
  data[cursor++] = color[1];
  data[cursor++] = color[2];
  // Fade near the lens, particularly when dashing through a frozen enemy.
  const dx = x - camera.position.x;
  const dy = y - camera.position.y;
  const dz = z - camera.position.z;
  data[cursor++] = alpha * Math.min(1, dx * dx + dy * dy + dz * dz);
}

// A three-level radial sheet. Each plume curls away from the impact and
// collapses under gravity, with a bright edge surviving past the thin wall.
function crown(s, t) {
  const { size, seed, pos, tint } = s;
  const baseY = Math.max(0.05, pos.y + 0.055);
  const reach = 1 - (1 - t) ** 3;
  const height = size * Math.max(0, 4 * t * (1 - t * 1.31));
  const radius = size * (0.42 + reach * 1.03);
  const opacity = Math.min(1, 4 * (1 - t));

  const slices = 48;
  let x, z, h, wingX, wingZ;
  for (let j = 0; j <= slices; j++) {
    const a = (j * tau) / slices;
    const angle = a + seed + 0.23 * reach;
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    const plume = (0.5 + 0.5 * Math.sin(8 * a)) ** 2;
    const tip = height * (0.22 + plume * (1 + 0.5 * Math.sin(3 * a + seed)));
    const r = radius + tip * (0.16 + 0.24 * t);
    const xx = dx * radius,
      zz = dz * radius;
    const wx = dx * r,
      wz = dz * r;
    if (j) {
      vertex(pos.x + x, baseY, pos.z + z, tint[0], 0.18 * opacity);
      vertex(pos.x + xx, baseY, pos.z + zz, tint[0], 0.18 * opacity);
      vertex(pos.x + wingX, baseY + h, pos.z + wingZ, tint[1], 0.82 * opacity);
      vertex(pos.x + wx, baseY + tip, pos.z + wz, tint[1], 0.82 * opacity);
      const lip = size * (0.08 - 0.05 * t);
      vertex(pos.x + wingX, baseY + h, pos.z + wingZ, tint[2], opacity);
      vertex(pos.x + wx, baseY + tip, pos.z + wz, tint[2], opacity);
      vertex(
        pos.x + wingX * 1.03,
        baseY + h + lip,
        pos.z + wingZ * 1.03,
        white,
        0.87 * opacity,
      );
      vertex(
        pos.x + wx * 1.03,
        baseY + tip + lip,
        pos.z + wz * 1.03,
        white,
        0.87 * opacity,
      );
    }
    x = xx;
    z = zz;
    h = tip;
    wingX = wx;
    wingZ = wz;
  }
  arc(s, t, baseY, 0.97 + reach * 1.46, 0.12 * size);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.25) * tau) / 8;
    const speed = 0.95 + 0.44 * Math.sin(3 * a + seed);
    const phase = a + seed + 0.23 * reach;
    const dx = Math.cos(phase),
      dz = Math.sin(phase);
    // Each stream breaks into a falling spark at its ballistic apex.
    const reachX = dx * size * (1.65 + 0.4 * speed);
    const reachZ = dz * size * (1.65 + 0.4 * speed);
    const life = Math.min(1, t * (1.02 + 0.16 * Math.cos(a + seed)));
    const lift = size * speed * 7.8;
    const glow = tint[2];
    let px, pz, py, thickness;
    for (let k = 0; k <= 5; k++) {
      const u = Math.max(0, life - (5 - k) * 0.053 * (1 - life));
      const q = 0.52 * size + radius * 0.3;
      const x = pos.x + dx * q + reachX * u;
      const y = baseY + lift * u * (1 - u);
      const z = pos.z + dz * q + reachZ * u;
      const width = size * (0.012 + 0.011 * k) * opacity;
      if (k) {
        vertex(
          px - dz * thickness,
          py,
          pz + dx * thickness,
          tint[1],
          opacity * (k - 1) * 0.16,
        );
        vertex(
          px + dz * thickness,
          py,
          pz - dx * thickness,
          glow,
          opacity * (k - 1) * 0.17,
        );
        vertex(x - dz * width, y, z + dx * width, tint[1], opacity * k * 0.16);
        vertex(x + dz * width, y, z - dx * width, glow, opacity * k * 0.17);
      }
      px = x;
      py = y;
      pz = z;
      thickness = width;
    }
    drop(px, py, pz, size * 0.106, opacity, tint);
    drop(
      px + size * 0.31 * dx,
      py * 0.91 + 0.24 * size + baseY * 0.09,
      pz + size * 0.31 * dz,
      size * 0.064,
      opacity,
      tint,
    );
  }
}

function billboard(x, y, z, dx, dy, color, alpha) {
  vertex(
    x + dx * right.x + dy * up.x,
    y + dx * right.y + dy * up.y,
    z + dx * right.z + dy * up.z,
    color,
    alpha,
  );
}
function drop(x, y, z, r, alpha, tint) {
  billboard(x, y, z, 0, r * 1.94, tint[2], alpha);
  billboard(x, y, z, -r, 0, tint[1], alpha);
  billboard(x, y, z, r, 0, tint[1], alpha);
  billboard(x, y, z, 0, -r, tint[0], alpha);
  billboard(x, y, z, -0.36 * r, 0.97 * r, white, alpha);
  billboard(x, y, z, -0.64 * r, 0.44 * r, white, alpha);
  billboard(x, y, z, -0.11 * r, 0.46 * r, white, alpha);
  billboard(x, y, z, -0.36 * r, 0.18 * r, white, alpha);
}

// Three broken rings with fine, tapering tails.
function arc(s, t, y, reach, width) {
  const r = s.size * reach;
  const alpha = Math.min(1, (1 - t) * 2);
  const { pos, tint } = s;
  for (let k = 0; k < 3; k++) {
    const a = s.seed + (k * tau) / 3 + t * 1.22;
    let dx = Math.cos(a),
      dz = Math.sin(a),
      w = 0;
    for (let i = 1; i <= 12; i++) {
      const b = a + i * 0.15;
      const nx = Math.cos(b),
        nz = Math.sin(b);
      const u = i / 12;
      const size = width * Math.sin(u * Math.PI);
      vertex(pos.x + dx * r, y, pos.z + dz * r, tint[2], alpha);
      vertex(
        pos.x + dx * (r - w),
        y + w * 0.2,
        pos.z + dz * (r - w),
        tint[1],
        alpha * 0.27,
      );
      vertex(pos.x + nx * r, y, pos.z + nz * r, tint[2], alpha);
      vertex(
        pos.x + nx * (r - size),
        y + size * 0.2,
        pos.z + nz * (r - size),
        tint[1],
        alpha * 0.27,
      );
      dx = nx;
      dz = nz;
      w = size;
    }
  }
}

function hit(s, t) {
  const { pos, tint, size } = s;
  const opacity = 1 - t * t;
  for (let i = 0; i < 9; i++) {
    const a = s.seed + (i * tau) / 9;
    const dx = Math.cos(a),
      dy = Math.sin(a);
    const length = (0.6 + 0.35 * Math.sin(3 * a + s.seed)) * size;
    const r = length * (0.09 + 1.1 * (1 - (1 - t) ** 2));
    const width = (0.018 + 0.043 * (1 - t)) * size;
    const inner = r * (0.35 + t * 0.6);
    const color = i % 2 ? white : tint[2];
    const x = pos.x,
      y = pos.y - size * t * t * 0.34,
      z = pos.z;
    billboard(x, y, z, dx * inner, dy * inner, tint[0], 0);
    billboard(
      x,
      y,
      z,
      dx * r - dy * width,
      dy * r + dx * width,
      color,
      opacity,
    );
    billboard(
      x,
      y,
      z,
      dx * r + dy * width,
      dy * r - dx * width,
      color,
      opacity,
    );
    billboard(x, y, z, dx * (r + width), dy * (r + width), white, opacity);
    if (i % 2) continue;
    origin
      .copy(pos)
      .addScaledVector(right, dx * r * 1.3)
      .addScaledVector(up, dy * r * 1.3 - size * t * t * 0.36);
    drop(origin.x, origin.y, origin.z, width * 1.35, opacity, tint);
  }
}

export function updateBreakers(dt) {
  if (!live && !mesh.visible) return;
  if (state.mode !== "play" || reduce.matches) {
    resetBreakers();
    return;
  }
  cursor = 0;
  right.setFromMatrixColumn(camera.matrixWorld, 0);
  up.setFromMatrixColumn(camera.matrixWorld, 1);
  for (const slot of crowns)
    if ((slot.age += dt) < slot.life) crown(slot, slot.age / slot.life);
  for (const slot of impacts)
    if ((slot.age += dt) < slot.life) hit(slot, slot.age / slot.life);
  for (const slot of ripples)
    if ((slot.age += dt) < slot.life) {
      const t = slot.age / slot.life;
      arc(
        slot,
        t,
        slot.pos.y + 0.08,
        0.16 + 0.84 * (1 - (1 - t) ** 2),
        slot.size * 0.1,
      );
    }
  mesh.visible = live = cursor > 0;
  if (!mesh.visible) return;
  geometry.setDrawRange(0, (cursor / 28) * 6);
  buffer.clearUpdateRanges();
  buffer.addUpdateRange(0, cursor);
  buffer.needsUpdate = true;
}
