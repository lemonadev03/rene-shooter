import * as THREE from "three";
import { scene, player } from "../core/state.js";
import { GHOST_RATE, GHOST_SECONDS } from "../config/arcade.js";

// Store centimetres at a fixed rate. A three-minute run needs only 13 KB.
// In an embedded page without storage the current tab still owns its records.
const samples = new Int16Array(3 * (GHOST_SECONDS * GHOST_RATE + 1));
const tail = 16;
const point = new THREE.Object3D();
let last,
  cursor = 0,
  halo,
  trail;
export function initGhost() {
  const material = new THREE.MeshBasicMaterial({
    color: 0xfa83ff,
    transparent: true,
    opacity: 0.69,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  halo = new THREE.Mesh(new THREE.OctahedronGeometry(0.36), material);
  trail = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.18),
    new THREE.MeshBasicMaterial({
      color: 0xf456ff,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    }),
    tail,
  );
  halo.visible = trail.visible = false;
  trail.frustumCulled = false;
  trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  halo.name = "Best run";
  trail.name = "Ghost trail";
  scene.add(halo, trail);
}
export function resetGhost(replay) {
  last = replay;
  cursor = 0;
  if (halo) halo.visible = trail.visible = false;
}
export function finishGhost() {
  if (cursor < 2 || cursor > samples.length / 3) return "";
  const bytes = new Uint8Array(samples.buffer, 0, cursor * 6);
  return btoa(String.fromCharCode(...bytes));
}
export function readGhost(encoded) {
  if (!encoded || encoded.length > (samples.byteLength * 4) / 3) return;
  try {
    const data = atob(encoded);
    if (data.length % 6 === 0 && data.length >= 12)
      return new Int16Array(
        Uint8Array.from(data, (c) => c.charCodeAt(0)).buffer,
      );
  } catch {
    /* Ignore invalid or partial records. */
  }
}
function interpolate(t, p) {
  const a = Math.floor(t),
    i = a * 3,
    s = t - a;
  p.set(
    last[i] + s * (last[i + 3] - last[i]),
    last[i + 1] + s * (last[i + 4] - last[i + 1]),
    last[i + 2] + s * (last[i + 5] - last[i + 2]),
  ).multiplyScalar(0.01);
  p.y += 1.1;
}
export function updateGhost(seconds) {
  const index = seconds * GHOST_RATE;
  while (cursor <= index && cursor < samples.length / 3) {
    const p = player.pos;
    samples[cursor * 3] = Math.round(100 * p.x);
    samples[cursor * 3 + 1] = Math.round(100 * p.y);
    samples[cursor * 3 + 2] = Math.round(100 * p.z);
    cursor++;
  }
  if (index >= samples.length / 3) cursor = samples.length / 3 + 1;
  if (!last || index >= last.length / 3 - 1) {
    halo.visible = trail.visible = false;
    return;
  }
  interpolate(index, halo.position);
  halo.rotation.y = seconds * 4;
  halo.visible = trail.visible =
    halo.position.distanceToSquared(player.pos) > 4;
  if (!halo.visible) return;
  for (let k = 0; k < tail; k++) {
    interpolate(Math.max(0, index - k * 0.6), point.position);
    point.scale.setScalar(1 - k / tail);
    point.updateMatrix();
    trail.setMatrixAt(k, point.matrix);
  }
  trail.instanceMatrix.needsUpdate = true;
}
