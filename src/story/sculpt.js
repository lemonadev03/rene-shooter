import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Small modelling kit for the story's figures and props. Every piece is plain
// geometry with its paint baked into the vertices, so a whole limb is one draw.

const tau = Math.PI * 2;
const color = new THREE.Color();
const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

/** Light on the edge of every figure, set by the scene that stages it. */
export const edge = {
  /** Color and strength of the rim (linear). */
  rim: { value: new THREE.Color(0.55, 0.42, 0.3) },
  /** World direction the edge light comes from. */
  from: { value: new THREE.Vector3(0.2, 0.5, 1).normalize() },
  /** 1 is fully lit, 0 is a silhouette. */
  body: { value: 1 },
};

function edgeLit(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = edge.rim;
    shader.uniforms.uRimFrom = edge.from;
    shader.uniforms.uBody = edge.body;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uRim; uniform vec3 uRimFrom; uniform float uBody;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        vec3 rimFrom=normalize((viewMatrix*vec4(uRimFrom,0.)).xyz);
        float edgeLight=pow(1.-facing,2.6)*smoothstep(-.35,.75,dot(normal,rimFrom));
        diffuseColor.rgb*=uBody;
        totalEmissiveRadiance+=uRim*edgeLight;`,
      );
  };
  material.customProgramCacheKey = () => "story-edge";
  return material;
}

/** Painted, edge-lit material shared by every solid piece of a figure. */
export const paint = edgeLit(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
);
/** The same paint for cloth, seen from both sides. */
export const cloth = edgeLit(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    side: THREE.DoubleSide,
  }),
);
/** Brass and iron. */
export const metal = edgeLit(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.72,
  }),
);

/**
 * Bake paint and a transform into a geometry. The paint is a color or a
 * function of the local position, for hems and gradients.
 */
export function part(geometry, tint, { p, r, s } = {}) {
  const geo = geometry.index ? geometry : withIndex(geometry);
  for (const name of Object.keys(geo.attributes))
    if (name !== "position" && name !== "normal") geo.deleteAttribute(name);
  const position = geo.attributes.position;
  const rgb = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    color.set(
      typeof tint === "function"
        ? tint(position.getX(i), position.getY(i), position.getZ(i))
        : tint,
    );
    color.toArray(rgb, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  if (p || r || s) {
    quaternion.setFromEuler(euler.set(...(r || [0, 0, 0])));
    const scale = typeof s === "number" ? [s, s, s] : s || [1, 1, 1];
    matrix.compose(
      new THREE.Vector3(...(p || [0, 0, 0])),
      quaternion,
      new THREE.Vector3(...scale),
    );
    geo.applyMatrix4(matrix);
  }
  return geo;
}
function withIndex(geometry) {
  geometry.setIndex(
    Array.from({ length: geometry.attributes.position.count }, (_, i) => i),
  );
  return geometry;
}
/** Merge painted parts into one mesh. */
export function sculpt(parts, material = paint, shadow = true) {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  for (const piece of parts) piece.dispose();
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  return mesh;
}
/** Blend two paints by a 0 to 1 amount. */
export function blend(a, b, t) {
  return new THREE.Color(a).lerp(
    new THREE.Color(b),
    Math.min(1, Math.max(0, t)),
  );
}

/** A turned shape from [radius, height] pairs, smoothed between them. */
export function turned(profile, segments = 24, rings = 22) {
  const curve = new THREE.SplineCurve(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const points = curve.getPoints(rings);
  for (const point of points) point.x = Math.max(0.0005, point.x);
  // Lathe faces point outward only when the profile runs upward.
  if (points.at(-1).y < points[0].y) points.reverse();
  return new THREE.LatheGeometry(points, segments);
}

/** A tapering tube through points, rounded at both ends. */
export function limb(points, radii, sides = 12, rings = 14) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((point) => new THREE.Vector3(...point)),
  );
  const { normals, binormals } = curve.computeFrenetFrames(rings, false);
  const radius = (t) => {
    const f = t * (radii.length - 1);
    const i = Math.min(radii.length - 2, Math.floor(f));
    return radii[i] + (radii[i + 1] - radii[i]) * (f - i);
  };
  const rows = [];
  const cap = 4;
  for (let i = cap; i > 0; i--) {
    const a = (i / cap) * (Math.PI / 2);
    rows.push([0, Math.cos(a), -Math.sin(a) * radii[0]]);
  }
  for (let i = 0; i <= rings; i++) rows.push([i / rings, 1, 0]);
  for (let i = 1; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    rows.push([1, Math.cos(a), Math.sin(a) * radii.at(-1)]);
  }
  const xyz = [];
  const index = [];
  const point = new THREE.Vector3();
  rows.forEach(([t, k, along], row) => {
    const frame = Math.round(t * rings);
    const center = curve
      .getPointAt(t)
      .addScaledVector(curve.getTangentAt(t), along);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * tau;
      const r = Math.max(0.0004, radius(t) * k);
      point
        .copy(center)
        .addScaledVector(normals[frame], Math.cos(a) * r)
        .addScaledVector(binormals[frame], Math.sin(a) * r);
      xyz.push(point.x, point.y, point.z);
      if (row === rows.length - 1) continue;
      const here = row * sides + j;
      const next = row * sides + ((j + 1) % sides);
      index.push(here, next, here + sides, next, next + sides, here + sides);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A sphere pushed into shape by a function that edits each unit vertex. */
export function blob(shape, width = 26, height = 20) {
  const geometry = new THREE.SphereGeometry(1, width, height);
  const position = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    shape(vertex);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}
export const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
export const block = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const drum = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
export const hoop = (r, tube, n = 24, arc = tau) =>
  new THREE.TorusGeometry(r, tube, 8, n, arc);

const bend = new THREE.Vector3();
const across = new THREE.Vector3();
const inverse = new THREE.Quaternion();
/** World wind (m/s-like strength): a steady onshore breeze from screen right. */
export const wind = new THREE.Vector3(1, 0.08, -0.35);

/**
 * A strip of cloth pinned at one end. It hangs, then streams with the wind.
 * Positions are rewritten in place each frame.
 */
export function ribbon({
  length,
  width,
  tint,
  steps = 20,
  lift = 0.8,
  phase = 0,
  taper = 0.85,
  flutter = 1,
}) {
  const geometry = new THREE.BufferGeometry();
  const count = (steps + 1) * 3;
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const rgb = new Float32Array(count * 3);
  const index = [];
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j < 3; j++) {
      color.set(typeof tint === "function" ? tint(i / steps) : tint);
      color.toArray(rgb, (i * 3 + j) * 3);
      if (i === steps || j === 2) continue;
      const a = i * 3 + j;
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  geometry.setIndex(index);
  geometry.setAttribute(
    "normal",
    new THREE.BufferAttribute(new Float32Array(count * 3), 3),
  );
  const mesh = new THREE.Mesh(geometry, cloth);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const at = new THREE.Vector3();
  mesh.userData.wave = (t, strength = 1) => {
    mesh.getWorldQuaternion(inverse).invert();
    bend.copy(wind).multiplyScalar(strength * lift);
    bend.y -= 1 - Math.min(0.85, strength * 0.62 * lift);
    bend.applyQuaternion(inverse).normalize();
    across.set(0, 1, 0).applyQuaternion(inverse).cross(bend).normalize();
    at.set(0, 0, 0);
    const step = length / steps;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const wave =
        Math.sin(s * 7.5 - t * 4.1 + phase) * 0.5 +
        Math.sin(s * 13 - t * 6.3 + phase * 2.1) * 0.22;
      const heave = Math.sin(s * 5 - t * 2.7 + phase) * 0.3;
      if (i) {
        at.addScaledVector(bend, step);
        at.addScaledVector(across, wave * step * s * 1.7 * strength * flutter);
        at.y += heave * step * s * strength * flutter;
      }
      const half = (width / 2) * (1 - (1 - taper) * s);
      const twist = Math.sin(s * 4 - t * 2.2 + phase) * 0.55 * s * flutter;
      for (let j = 0; j < 3; j++) {
        const k = (j - 1) * half;
        position.setXYZ(
          i * 3 + j,
          at.x + across.x * k * Math.sin(twist),
          at.y + k * Math.cos(twist),
          at.z + across.z * k * Math.sin(twist) + (j === 1 ? 0.012 : 0),
        );
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  mesh.userData.wave(phase);
  return mesh;
}

/**
 * A coat skirt or cloak hem: rings of cloth that swing with the wind, more
 * toward the bottom. `profile` is [radius, height] from top to bottom, and
 * `gap` leaves the front open by that many radians.
 */
export function skirt({
  profile: outline,
  tint,
  gap = 0,
  depth = 0.8,
  sides = 30,
  rows = 18,
}) {
  const profile = new THREE.SplineCurve(
    outline.map(([x, y]) => new THREE.Vector2(x, y)),
  )
    .getPoints(rows - 1)
    .map((point) => [point.x, point.y]);
  const geometry = new THREE.BufferGeometry();
  const count = rows * (sides + 1);
  const base = new Float32Array(count * 3);
  const rgb = new Float32Array(count * 3);
  const index = [];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j;
      const a = gap / 2 + (j / sides) * (tau - gap);
      const [r, y] = profile[i];
      const s = i / (rows - 1);
      const fold = 1 + Math.sin(a * 7) * 0.055 * s;
      base[n * 3] = Math.sin(a) * r * fold;
      base[n * 3 + 1] = y;
      base[n * 3 + 2] = Math.cos(a) * r * depth * fold;
      color.set(typeof tint === "function" ? tint(s, a) : tint);
      color.toArray(rgb, n * 3);
      if (i === rows - 1 || j === sides) continue;
      const down = n + sides + 1;
      index.push(n, down, n + 1, n + 1, down, down + 1);
    }
  const position = new THREE.BufferAttribute(base.slice(), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, cloth);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.wave = (t, strength = 1) => {
    mesh.getWorldQuaternion(inverse).invert();
    bend.copy(wind).applyQuaternion(inverse);
    for (let i = 0; i < rows; i++) {
      const s = i / (rows - 1);
      const k = s * s * strength;
      for (let j = 0; j <= sides; j++) {
        const n = i * (sides + 1) + j;
        const a = gap / 2 + (j / sides) * (tau - gap);
        const wave =
          Math.sin(t * 3.4 + a * 2 - s * 2.6) * 0.035 +
          Math.sin(t * 5.1 - a * 3) * 0.018;
        const push = (0.1 + wave) * k;
        position.setXYZ(
          n,
          base[n * 3] + bend.x * push,
          base[n * 3 + 1] + Math.abs(push) * 0.12,
          base[n * 3 + 2] + bend.z * push + wave * k * 0.4,
        );
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  return mesh;
}

/** Soft round light, for flames, eyes and drifting lamps. */
export const glowTexture = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const fade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.18, "rgba(255,255,255,.62)");
  fade.addColorStop(0.45, "rgba(255,255,255,.17)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();
export function glow(tint, size, strength = 1) {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: new THREE.Color(tint).multiplyScalar(strength),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  sprite.scale.setScalar(size);
  sprite.userData.excludeFromAO = true;
  return sprite;
}

const flameTime = { value: 0 };
export function updateFlames(t) {
  flameTime.value = t;
}
const flameMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime: flameTime },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `
    uniform float uTime; varying float vH; varying float vEdge;
    void main(){
      vec3 p=position; float h=clamp(p.y,0.,1.); vH=h;
      float seed=modelMatrix[3].x*1.7+modelMatrix[3].z*2.3;
      p.x+=h*h*(sin(uTime*7.1+h*5.+seed)*.13+sin(uTime*3.3+seed)*.1);
      p.z+=h*h*cos(uTime*6.2+h*4.+seed)*.11;
      p.y*=1.+.13*sin(uTime*9.+seed)+.06*sin(uTime*15.+seed);
      vec4 view=modelViewMatrix*vec4(p,1.);
      vec3 n=normalize(normalMatrix*normal);
      vEdge=abs(dot(n,normalize(-view.xyz)));
      gl_Position=projectionMatrix*view;
    }`,
  fragmentShader: `
    varying float vH; varying float vEdge;
    void main(){
      vec3 hot=mix(vec3(3.4,2.1,.75),vec3(2.4,.72,.1),smoothstep(.08,.75,vH));
      float a=smoothstep(0.,.75,vEdge)*(1.-smoothstep(.55,1.,vH))*smoothstep(-.02,.1,vH);
      gl_FragColor=vec4(clamp(hot*a,0.,8.),clamp(a,0.,1.));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const flameShape = turned(
  [
    [0.02, 0],
    [0.3, 0.13],
    [0.34, 0.32],
    [0.2, 0.62],
    [0.001, 1],
  ],
  16,
  18,
);
/** A flame about `size` meters tall, with its own soft light. */
export function flame(size) {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(flameShape, flameMaterial);
  const inner = new THREE.Mesh(flameShape, flameMaterial);
  outer.scale.set(size * 0.8, size, size * 0.8);
  inner.scale.set(size * 0.42, size * 0.6, size * 0.42);
  outer.userData.excludeFromAO = inner.userData.excludeFromAO = true;
  const light = glow(0xff9a3d, size * 3.4, 0.9);
  light.position.y = size * 0.36;
  group.add(outer, inner, light);
  return group;
}
