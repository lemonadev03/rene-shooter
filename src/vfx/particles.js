// @ts-check
import * as THREE from "three";
import { rand, canvasTex } from "../core/utils.js";
import { scene } from "../core/state.js";
import { initBreakers, resetBreakers, updateBreakers } from "./breakers.js";
const PMAX = 900;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PMAX * 3),
  pCol = new Float32Array(PMAX * 3);
pGeo.setAttribute(
  "position",
  new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage),
);
pGeo.setAttribute(
  "color",
  new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage),
);
const pTex = canvasTex(64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.12, "rgba(255,255,255,0.9)");
  gr.addColorStop(0.3, "rgba(255,255,255,0.24)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
});
const points = new THREE.Points(
  pGeo,
  new THREE.PointsMaterial({
    size: 0.32,
    map: pTex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // Every spark is a mote of light, never spray or steam.
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  }),
);
points.frustumCulled = false;
// Dense live prefix. Each particle uses 5 floats of motion data, and the GPU
// draws only that prefix. On expiry the last live slot fills the gap.
const lifeLeft = new Float32Array(PMAX);
const acceleration = new Float32Array(PMAX);
const velocity = new Float32Array(PMAX * 3);
let count = 0,
  overwrite = 0;
let colorDirty = false;
export function resetParts() {
  resetBreakers();
  count = overwrite = 0;
  pGeo.setDrawRange(0, 0);
}
const _pCol = new THREE.Color();
/**
 * @param {THREE.Vector3} pos
 * @param {number} n
 * @param {THREE.ColorRepresentation} color
 * @param {number} [spd]
 * @param {number} [life]
 * @param {number} [grav]
 * @param {number} [up]
 */
function spawnP(pos, n, color, spd = 2.5, life = 0.6, grav = -4, up = 1.8) {
  const c = _pCol.set(color);
  for (let k = 0; k < n; k++) {
    const idx = count < PMAX ? count++ : overwrite;
    if (count === PMAX) overwrite = (overwrite + 1) % PMAX;
    const i = idx * 3;
    lifeLeft[idx] = life * rand(0.6, 1.2);
    acceleration[idx] = grav;
    pos.toArray(pPos, i);
    velocity[i] = rand(-spd, spd);
    velocity[i + 1] = rand(0, up);
    velocity[i + 2] = rand(-spd, spd);
    c.toArray(pCol, i);
  }
  colorDirty = true;
}
/** @param {number} dt */
function updateParts(dt) {
  updateBreakers(dt);
  if (!count) return;
  for (let idx = count - 1; idx >= 0; idx--) {
    const i = idx * 3;
    lifeLeft[idx] -= dt;
    if (lifeLeft[idx] <= 0) {
      const last = --count;
      if (last === idx) continue;
      lifeLeft[idx] = lifeLeft[last];
      acceleration[idx] = acceleration[last];
      const j = 3 * last;
      velocity.copyWithin(i, j, j + 3);
      pPos.copyWithin(i, j, j + 3);
      pCol.copyWithin(i, j, j + 3);
      colorDirty = true;
      continue;
    }
    velocity[i + 1] += acceleration[idx] * dt;
    for (let k = i; k < i + 3; k++) pPos[k] += velocity[k] * dt;
    if (pPos[i + 1] < 0.03) {
      pPos[i + 1] = 0.03;
      velocity[i + 1] *= -0.3;
    }
  }
  pGeo.setDrawRange(0, count);
  pGeo.attributes.position.needsUpdate = true;
  if (colorDirty) {
    pGeo.attributes.color.needsUpdate = true;
    colorDirty = false;
  }
}
export function initParticles() {
  resetParts();
  scene.add(points);
  initBreakers();
}
export { spawnP, updateParts };
