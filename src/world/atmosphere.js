import * as THREE from "three";
import { daybreak } from "./daybreak.js";

// One description of the air, shared by the sky, the cloud sea, the far isles,
// the foliage and the film grade. Every entry is a uniform object that several
// shaders hold by reference, so a change here reaches all of them without a
// recompile.
const color = () => ({ value: new THREE.Color() });
export const air = {
  /** Light returned, 0 to 1. */
  uDay: { value: 1 },
  uArena: { value: 0 },
  uAirTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 0.3, 1).normalize() },
  uZenith: color(),
  uMid: color(),
  uHorizon: color(),
  /** Light close to the sun, or the eclipse's corona at night. */
  uGlow: color(),
  uSunLight: color(),
  uCloudLit: color(),
  uCloudShade: color(),
  uAurora: { value: 0 },
  /** Lamps burn brightest in the dark. */
  uLamp: { value: 1 },
  uNoise: { value: /** @type {THREE.Texture | null} */ (null) },
  /** Zero on the low tier, which skips the finest noise. */
  uFine: { value: 1 },
};
/** Values for lights and the grade, which are not shader uniforms of the air. */
export const ambience = {
  sun: 1,
  environment: 0.2,
  density: 0.004,
  fog: new THREE.Color(),
  shadowTint: new THREE.Color(),
  highTint: new THREE.Color(),
  saturation: 1,
  shafts: 0,
};

// Linear radiance at daybreak 0, 0.5 and 1.
const looks = [
  {
    // Sunbreak Isle: moonlit blue, rose, golden morning.
    direction: [-0.27, 0.27, 1],
    uZenith: [0.0065, 0.014, 0.052, 0.045, 0.1, 0.3, 0.085, 0.25, 0.62],
    uMid: [0.018, 0.045, 0.13, 0.27, 0.27, 0.48, 0.36, 0.52, 0.74],
    uHorizon: [0.06, 0.12, 0.25, 1.05, 0.52, 0.42, 1.32, 0.76, 0.38],
    uGlow: [0.42, 0.6, 1, 2.3, 1.05, 0.5, 2.3, 1.12, 0.36],
    uSunLight: [0.36, 0.54, 1, 1, 0.6, 0.4, 1, 0.76, 0.47],
    uCloudLit: [0.2, 0.3, 0.52, 1.25, 0.76, 0.62, 1.8, 1.4, 1.02],
    uCloudShade: [0.02, 0.036, 0.095, 0.17, 0.17, 0.34, 0.27, 0.29, 0.5],
    shadowTint: [0.8, 0.95, 1.2, 0.99, 0.98, 1.05, 0.98, 1, 1.04],
    highTint: [0.93, 0.99, 1.07, 1.03, 1, 0.97, 1.03, 1.005, 0.95],
    fog: [0.045, 0.09, 0.19, 0.6, 0.4, 0.42, 0.86, 0.66, 0.5],
    sun: [1.55, 2.7, 5.2],
    environment: [0.13, 0.22, 0.42],
    density: [0.0045, 0.0045, 0.0032],
    uAurora: [0, 0, 0],
    shafts: [0.1, 0.4, 0.3],
  },
  {
    // Driftwood Docks: indigo, wine, blazing dusk.
    direction: [0.19, 0.2, 1],
    uZenith: [0.009, 0.01, 0.046, 0.032, 0.036, 0.17, 0.06, 0.08, 0.34],
    uMid: [0.028, 0.034, 0.115, 0.24, 0.12, 0.29, 0.78, 0.24, 0.36],
    uHorizon: [0.11, 0.1, 0.21, 1.25, 0.36, 0.22, 2.7, 0.7, 0.18],
    uGlow: [0.6, 0.62, 1, 2.6, 0.8, 0.3, 3.8, 1.45, 0.34],
    uSunLight: [0.44, 0.53, 1, 1, 0.47, 0.27, 1, 0.42, 0.15],
    uCloudLit: [0.24, 0.27, 0.47, 1.3, 0.5, 0.4, 2.6, 0.98, 0.45],
    uCloudShade: [0.026, 0.03, 0.09, 0.15, 0.08, 0.22, 0.36, 0.14, 0.3],
    shadowTint: [0.85, 0.92, 1.2, 1.01, 0.96, 1.07, 1.01, 0.96, 1.08],
    highTint: [0.98, 0.99, 1.05, 1.04, 0.99, 0.97, 1.05, 0.99, 0.94],
    fog: [0.06, 0.065, 0.16, 0.55, 0.24, 0.28, 1.25, 0.5, 0.3],
    sun: [1.5, 2.9, 5.4],
    environment: [0.13, 0.17, 0.24],
    density: [0.005, 0.0055, 0.0055],
    uAurora: [0, 0, 0],
    shafts: [0.1, 0.45, 0.42],
  },
  {
    // Aurora Atoll: deep teal night, aurora, then the first dawn under it.
    direction: [0.1, 0.15, 1],
    uZenith: [0.004, 0.012, 0.04, 0.01, 0.028, 0.095, 0.03, 0.085, 0.24],
    uMid: [0.01, 0.036, 0.085, 0.045, 0.09, 0.2, 0.2, 0.25, 0.46],
    uHorizon: [0.03, 0.1, 0.17, 0.4, 0.29, 0.38, 1.75, 0.78, 0.52],
    uGlow: [0.45, 0.8, 1, 1.5, 0.75, 0.62, 3.4, 1.5, 0.72],
    uSunLight: [0.32, 0.62, 1, 0.72, 0.6, 0.85, 1, 0.61, 0.43],
    uCloudLit: [0.13, 0.27, 0.4, 0.6, 0.5, 0.66, 1.75, 1.08, 0.94],
    uCloudShade: [0.014, 0.034, 0.075, 0.065, 0.085, 0.19, 0.2, 0.22, 0.42],
    shadowTint: [0.78, 0.98, 1.17, 0.97, 0.99, 1.07, 1, 0.98, 1.06],
    highTint: [0.92, 1.01, 1.05, 1, 1, 1.02, 1.04, 1, 0.98],
    fog: [0.022, 0.065, 0.12, 0.17, 0.17, 0.28, 0.75, 0.48, 0.48],
    sun: [1.45, 1.9, 3.7],
    environment: [0.13, 0.16, 0.26],
    density: [0.0045, 0.0045, 0.004],
    uAurora: [0.55, 1, 0.8],
    shafts: [0.1, 0.35, 0.45],
  },
];
const colors = Object.keys(looks[0]).filter(
  (key) => looks[0][key].length === 9,
);
const numbers = ["sun", "environment", "density", "shafts"];

/** Set the arena without moving time. @param {number} index */
export function setAir(index) {
  air.uArena.value = index;
  air.uSunDir.value.fromArray(looks[index].direction).normalize();
  updateAir(0);
}

/** @param {number} dt Frame time (s). */
export function updateAir(dt) {
  const look = looks[air.uArena.value];
  const day = daybreak.value;
  air.uDay.value = day;
  air.uAirTime.value += dt;
  air.uLamp.value = 1 - 0.62 * day;
  const half = day < 0.5 ? 0 : 1;
  const mix = day * 2 - half;
  for (const key of colors) {
    const from = look[key],
      i = half * 3,
      target = air[key]?.value ?? ambience[key];
    target.setRGB(
      from[i] + (from[i + 3] - from[i]) * mix,
      from[i + 1] + (from[i + 4] - from[i + 1]) * mix,
      from[i + 2] + (from[i + 5] - from[i + 2]) * mix,
    );
  }
  for (const key of numbers)
    ambience[key] =
      look[key][half] + (look[key][half + 1] - look[key][half]) * mix;
  air.uAurora.value =
    look.uAurora[half] + (look.uAurora[half + 1] - look.uAurora[half]) * mix;
  ambience.saturation = 0.94 + 0.28 * day;
}

// Tileable noise, baked once. R: rounded cloud billows. G: smooth drift.
// B: fine billows. A: white noise for dithering and stars.
function bakeNoise() {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  let seed = 90127;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const lattice = (cells) => {
    const p = new Float32Array(cells * cells * 3);
    for (let i = 0; i < p.length; i++) p[i] = random();
    return p;
  };
  // Inverted distance to the nearest scattered point: a dome per point.
  function domes(grid, cells, u, v) {
    const x = u * cells,
      y = v * cells,
      cx = Math.floor(x),
      cy = Math.floor(y);
    let best = 9;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const k =
          (((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)) * 3;
        const dx = cx + i + grid[k] - x,
          dy = cy + j + grid[k + 1] - y;
        best = Math.min(best, dx * dx + dy * dy);
      }
    return Math.max(0, 1 - best);
  }
  function smooth(grid, cells, u, v) {
    const x = u * cells,
      y = v * cells,
      cx = Math.floor(x),
      cy = Math.floor(y);
    const fx = x - cx,
      fy = y - cy;
    const a = fx * fx * (3 - 2 * fx),
      b = fy * fy * (3 - 2 * fy);
    const at = (i, j) =>
      grid[(((cy + j) % cells) * cells + ((cx + i) % cells)) * 3 + 2];
    return (
      (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) +
      (at(0, 1) * (1 - a) + at(1, 1) * a) * b
    );
  }
  const grids = [5, 11, 23, 47].map((cells) => [lattice(cells), cells]);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n,
        v = y / n,
        i = (y * n + x) * 4;
      const d = grids.map(([g, c]) => domes(g, c, u, v));
      const s = grids.map(([g, c]) => smooth(g, c, u, v));
      data[i] = 255 * (0.58 * d[0] + 0.28 * d[1] + 0.14 * d[2]);
      data[i + 1] =
        255 * (0.5 * s[0] + 0.28 * s[1] + 0.14 * s[2] + 0.08 * s[3]);
      data[i + 2] = 255 * (0.5 * d[1] + 0.32 * d[2] + 0.18 * d[3]);
      data[i + 3] = 255 * random();
    }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  return texture;
}
air.uNoise.value = bakeNoise();

/** GLSL for anything that has to melt into the sky behind it. */
export const airGLSL = `
uniform vec3 uZenith,uMid,uHorizon,uGlow,uSunLight,uCloudLit,uCloudShade,uSunDir;
uniform float uDay,uAirTime,uLamp,uAurora,uFine;
uniform int uArena;
uniform sampler2D uNoise;
// Clear air without clouds, stars or the sun itself.
vec3 openAir(vec3 d){
  float h=max(d.y,0.);
  float toSun=max(dot(d,uSunDir),0.);
  float side=.5+.5*dot(normalize(d.xz+vec2(1.e-5)),normalize(uSunDir.xz));
  vec3 low=mix(mix(uMid,uHorizon,.42),uHorizon,side*side);
  vec3 c=mix(low,uMid,1.-exp(-h*6.5));
  c=mix(c,uZenith,1.-exp(-h*h*4.2-h*.7));
  float s2=toSun*toSun,s8=s2*s2*s2*s2;
  return c+uGlow*(.1*s8+.42*pow(s8,14.))*(.35+.65*uDay);
}
`;
/** Uniforms for `airGLSL`. Merge into a ShaderMaterial after construction. */
export const airUniforms = air;

setAir(0);
