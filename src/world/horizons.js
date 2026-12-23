import * as THREE from "three";
import { buildFestival } from "./festival.js";
import { airGLSL, airUniforms } from "./atmosphere.js";

// The distant scenery is painted with baked face colours. Build directly into
// one indexed buffer per independently moving part, with no shadows, texture
// requests or depth prepass. All three worlds share one shader. It takes the sun,
// the sky and the haze from the shared air, and lets lamps and windows burn.
const paint = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `
  attribute vec4 color; varying vec4 vPaint; varying vec3 vWorld;
  void main(){
    vPaint=color;
    vec4 world=modelMatrix*vec4(position,1.);
    vWorld=world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }`,
  fragmentShader: `
  varying vec4 vPaint; varying vec3 vWorld;
  ${airGLSL}
  void main(){
    vec3 toEye=cameraPosition-vWorld;
    float dist=length(toEye);
    vec3 V=toEye/max(dist,1.e-3);
    vec3 N=cross(dFdx(vWorld),dFdy(vWorld));
    float len=dot(N,N);
    N=len>1.e-16?N*inversesqrt(len):vec3(0.,1.,0.);
    if(dot(N,V)<0.)N=-N;
    float facing=dot(N,uSunDir);
    vec3 ambient=mix(uCloudShade,uMid,.5+.5*N.y)*(1.15-.25*uDay);
    vec3 light=ambient+uSunLight*(max(facing,0.)*(.5+2.9*uDay)+.12*uDay*(.5+.5*facing));
    vec3 col=vPaint.rgb*light;
    // Rims catch the low sun.
    float toSun=max(dot(-V,uSunDir),0.);
    float edge=1.-abs(dot(N,V));
    col+=uGlow*edge*edge*pow(toSun,5.)*.16;
    col=mix(col,vPaint.rgb*(1.1+2.9*uLamp),vPaint.a);
    vec3 away=normalize(vec3(-V.x,max(-V.y,.01),-V.z));
    float haze=(1.-exp(-pow(dist*.0046,1.8)))*.92;
    // Everything stands in the clouds up to its ankles.
    haze=max(haze,(1.-smoothstep(-3.,6.5,vWorld.y))*smoothstep(26.,70.,dist)*.8);
    col=mix(col,mix(openAir(away),uCloudLit*.5+uCloudShade*.4,.25),haze*(1.-.72*vPaint.a));
    gl_FragColor=vec4(clamp(col,0.,24.),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});
Object.assign(paint.uniforms, airUniforms);
const tau = 2 * Math.PI;
const { sin, cos } = Math;

function mural(parent, name) {
  const xyz = [],
    colors = [],
    indices = [];
  const color = new THREE.Color();
  function face(hex, a, b, c, d, light = 1) {
    const n = xyz.length / 3;
    // Anything painted brighter than 1.5 is a lamp and keeps its own light.
    const lamp = light > 1.5 ? 1 : 0;
    color.setHex(hex).multiplyScalar(lamp ? 1 : light);
    for (const p of d ? [a, b, c, d] : [a, b, c]) {
      xyz.push(...p);
      colors.push(
        ...[color.r, color.g, color.b, lamp].map((v) =>
          Math.round(Math.min(1, v) * 65535),
        ),
      );
    }
    indices.push(n, n + 1, n + 2);
    if (d) indices.push(n, n + 2, n + 3);
    return n;
  }
  // A box with a lit top, shaded sides and a bottom when seen from below.
  function box(hex, x, y, z, w, h, d, light = 1) {
    const l = x - w / 2,
      r = x + w / 2,
      f = z - d / 2,
      b = z + d / 2,
      t = y + h;
    const a = [l, y, f],
      c = [r, y, f],
      e = [r, y, b],
      g = [l, y, b];
    const u = [l, t, f],
      v = [r, t, f],
      s = [r, t, b],
      q = [l, t, b];
    face(hex, a, c, v, u, light);
    face(hex, c, e, s, v, light * 0.52);
    face(hex, e, g, q, s, light * 0.74);
    face(hex, g, a, u, q, light * 0.65);
    face(hex, u, v, s, q, light * 1.25);
    if (y > 0) face(hex, a, c, e, g, light * 0.4);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute(
      "color",
      new THREE.Uint16BufferAttribute(colors, 4, true),
    );
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.name = name;
    mesh.userData.excludeFromAO = true;
    parent.add(mesh);
    return mesh;
  }
  return { face, box, finish };
}

// A floating isle: a grassy crown on a deep keel of hanging rock. Rings vary in
// radius and axis, so the silhouette changes as the player moves.
const soils = [
  { rock: 0x8a7f7c, deep: 0x5b5668, turf: 0x4f9a4e, crown: 0x9fc65a },
  { rock: 0x8d6a62, deep: 0x573c52, turf: 0x7c7a48, crown: 0xc4a052 },
  { rock: 0x5b6b8c, deep: 0x373f69, turf: 0x2f8c80, crown: 0x79c9a2 },
];
function isle(art, arena, x, y, z, r, h, seed, trees = 0) {
  const { rock, deep, turf, crown } = soils[arena];
  const count = 17;
  const keel = r * (1.05 + 0.3 * sin(seed * 3));
  let last;
  for (const [e, width, tint, rough] of [
    [-keel, 0.02, deep, 0],
    [-keel * 0.78, 0.13, deep, 0.5],
    [-keel * 0.5, 0.36, deep, 0.45],
    [-keel * 0.27, 0.66, rock, 0.3],
    [-keel * 0.1, 0.9, rock, 0.16],
    [0, 1.02, rock, 0.1],
    [h * 0.12 + 0.3, 1.04, turf, 0.09],
    [h * 0.45, 0.72, turf, 0.12],
    [h * 0.82, 0.38, crown, 0.14],
    [h, 0, crown, 0],
  ]) {
    const next = [];
    for (let j = 0; j < count; j++) {
      const a = (tau * j) / count;
      const wobble =
        1 +
        rough * (sin(a * 3 + seed) + 0.7 * sin(a * 7 + seed * 2.3 + e * 0.4));
      const s = r * width * wobble;
      next.push([
        x + s * cos(a) + (e < 0 ? e * 0.12 * sin(seed) : 0),
        y + e + (e < 0 ? rough * r * 0.22 * sin(a * 5 + seed + e) : 0),
        z + s * sin(a) * 0.86,
      ]);
    }
    if (last)
      for (let j = 0; j < count; j++) {
        const k = (j + 1) % count;
        art.face(
          tint,
          last[j],
          last[k],
          next[k],
          next[j],
          0.86 + 0.2 * sin(seed + j * 29 + e * 0.7),
        );
      }
    last = next;
  }
  for (let i = 0; i < trees; i++) {
    const a = seed + i * 2.4,
      d = r * (0.16 + 0.5 * ((i * 0.618) % 1));
    const top = y + h * (1 - (d / r) ** 1.4 * 0.92);
    palm(
      art,
      x + d * cos(a),
      top - 0.3,
      z + d * sin(a) * 0.86,
      Math.min(6.5, 1.8 + r * 0.24) * (0.85 + 0.3 * sin(i * 9 + seed)),
      a,
    );
  }
}

// Isles scattered to the horizon. The near ones are placed by hand below. These
// fade into the air behind them and give the sky its depth.
function archipelago(art, arena) {
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399 + arena,
      far = 135 + 110 * ((i * 0.618) % 1);
    const r = 6 + 15 * ((i * 0.377 + arena * 0.21) % 1);
    const y = 9 + 34 * ((i * 0.271 + 0.13) % 1) * (0.4 + far / 300);
    // Leave the space around the sun open.
    if (cos(a) > 0.9 && y < 40) continue;
    isle(
      art,
      arena,
      sin(a) * far,
      y,
      cos(a) * far,
      r,
      r * 0.42,
      i * 1.7,
      r > 11 ? 3 : 1,
    );
  }
}

// Soft streams that slide off a rim and turn to mist in the clouds.
const streamMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader: `
  varying vec2 vUv; varying vec3 vWorld;
  void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `
  varying vec2 vUv; varying vec3 vWorld;
  ${airGLSL}
  void main(){
    float fall=1.-vUv.y;
    float speed=uAirTime*.16;
    float a=texture2D(uNoise,vec2(vUv.x*.34,vUv.y*.22+speed)).r;
    float b=texture2D(uNoise,vec2(vUv.x*.9+.3,vUv.y*.35+speed*1.7)).b;
    float strand=smoothstep(.34,.84,a*.6+b*.55);
    float side=1.-pow(abs(vUv.x*2.-1.),3.);
    float alpha=side*(.35+.65*strand)*mix(.95,.5,fall)*smoothstep(0.,.3,vUv.y);
    vec3 col=mix(uCloudShade*1.4+uMid*.3,uCloudLit*.95,.3+.6*strand);
    float dist=distance(cameraPosition,vWorld);
    vec3 d=normalize(vWorld-cameraPosition);
    col+=uGlow*pow(max(dot(d,uSunDir),0.),6.)*.3;
    col=mix(col,openAir(normalize(vec3(d.x,max(d.y,.01),d.z))),1.-exp(-pow(dist*.0056,1.6)));
    gl_FragColor=vec4(min(col,vec3(24.)),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});
Object.assign(streamMaterial.uniforms, airUniforms);
function streams(parent, list) {
  const xyz = [],
    uv = [],
    index = [];
  for (const [x, top, z, width, bottom] of list) {
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const v = i / steps;
      for (const s of [-1, 1]) {
        xyz.push(
          x + s * width * (0.5 + 0.28 * v),
          top + (bottom - top) * v * v * 0.35 + (bottom - top) * v * 0.65,
          z - 2.4 * Math.sqrt(v),
        );
        uv.push((s + 1) / 2, 1 - v);
      }
      if (i === steps) continue;
      const n = xyz.length / 3 - 2;
      index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, streamMaterial);
  mesh.name = "Cloudfalls";
  mesh.renderOrder = -5;
  mesh.userData.excludeFromAO = true;
  parent.add(mesh);
}

// Tiny wind-bent palms on the ridges break up the rock silhouette.
function palm(art, x, y, z, h, seed) {
  const tip = [x + h * 0.21 * sin(seed), y + h, z];
  art.face(
    0x3d4235,
    [x - 0.14, y, z],
    [x + 0.14, y, z],
    [tip[0] + 0.09, tip[1], z],
    [tip[0] - 0.09, tip[1], z],
  );
  for (let i = 0; i < 9; i++) {
    const a = seed + (tau * i) / 9,
      r = h * (0.44 + 0.12 * sin(9 * i));
    const height = tip[1] + 0.21 * r + 0.11 * h * cos(i * 5);
    const mid = [tip[0] + 0.54 * r * cos(a), height, z + 0.54 * r * sin(a)];
    const base = [mid[0], height - 0.2 * r, mid[2]];
    const end = [tip[0] + r * cos(a), height - r * 0.4, z + r * sin(a)];
    art.face(i % 2 ? 0x096848 : 0x20a443, tip, mid, end, base);
  }
}
function sunbreakIsles(art, parent) {
  for (const [x, y, z, r, h, trees] of [
    [58, 15, 82, 19, 12, 5],
    [33, 23, 104, 12, 7, 3],
    [84, 8, 66, 12, 7, 3],
    [22, 9, 84, 6, 3, 2],
    [43, 5, 58, 5, 2.6, 2],
    [-74, 17, 78, 19, 10, 5],
    [-50, 29, 118, 12, 7, 3],
    [-61, 6, 52, 7, 4, 2],
    [102, 14, 4, 17, 9, 4],
    [-106, 17, -20, 19, 10, 4],
    [27, 16, -98, 20, 12, 5],
    [-42, 12, -92, 16, 8, 4],
  ])
    isle(art, 0, x, y, z, r, h, x * 0.3, trees);
  streams(parent, [
    [53, 16.2, 66.6, 5.4, -2],
    [66, 16, 68, 2.2, -1],
    [-70, 18, 62.5, 4.6, -2],
    [-57, 6.6, 46.4, 1.6, -1],
    [22, 9.6, 79, 1.3, -1],
    [102, 14.6, -9, 4, -2],
  ]);
}

function balloon(parent, x, y, z, scale, tints) {
  const art = mural(parent, "Striped balloon");
  let previous;
  for (const [r, h] of [
    [0.8, 2],
    [1.1, 3.1],
    [3.5, 6.4],
    [4.5, 9.4],
    [4.3, 11.5],
    [3.6, 13.1],
    [2.2, 14.3],
    [0, 14.8],
  ]) {
    const next = [];
    for (let j = 0; j < 24; j++) {
      const a = (j * tau) / 24;
      const width = j % 2 ? r : r * 0.965;
      next.push([width * cos(a), h, width * sin(a)]);
    }
    if (previous)
      for (let j = 0; j < 24; j++) {
        const k = (j + 1) % 24;
        const tint =
          h === 3.1 ? 0x652943 : tints[Math.floor(j / 2) % tints.length];
        art.face(
          tint,
          previous[j],
          previous[k],
          next[k],
          next[j],
          (0.92 + 0.28 * cos((j * tau) / 24)) * (j % 2 ? 0.86 : 1.1),
        );
      }
    previous = next;
  }
  art.box(0xab633a, 0, 0, 0, 1.45, 0.96, 1.45);
  art.box(0xffc56b, 0, 1.75, 0, 0.62, 0.7, 0.62, 3);
  art.box(0x3b2941, 0, 0.9, 0, 1.6, 0.19, 1.6);
  for (const side of [-1, 1])
    art.box(0x241829, side * 0.61, 0.9, 0, 0.09, 1.25, 0.09);
  const mesh = art.finish();
  mesh.scale.setScalar(scale);
  return (t) => {
    mesh.position.set(
      x + sin(t * 0.088 + z) * 5,
      y + sin(t * 0.43 + x) * 1.4,
      z,
    );
    mesh.rotation.z = 0.04 * sin(t * 0.5 + z);
  };
}

// One flock, one draw. Reuse the two wing transforms across frames.
function gulls(parent, day) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        0, 0, -0.18, 0.57, 0.31, -0.12, 1.31, 0.04, 0.15, 0.55, 0.12, 0.18, 0,
        0, 0.14,
      ],
      3,
    ),
  );
  geo.setIndex([0, 1, 3, 1, 2, 3, 0, 3, 4]);
  const wings = new THREE.InstancedMesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: day ? 0x1b2c44 : 0x2c1630,
      side: THREE.DoubleSide,
    }),
    26,
  );
  wings.name = "Seabirds";
  wings.userData.excludeFromAO = true;
  wings.frustumCulled = false;
  wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  parent.add(wings);
  const transform = new THREE.Matrix4();
  const rotation = new THREE.Matrix4();
  return (t) => {
    for (let i = 0; i < 13; i++) {
      const phase = t * 0.114 + i * 0.076;
      const x = sin(phase - 0.64) * 65;
      const z = cos(phase - 0.64) * 17 + 42 + sin(i * 5) * 8;
      const y = 14 + 5 * sin(i * 2.3) + sin(i * 0.73 + t * 0.9);
      const flap = sin(i * 3 + t * 6) * 0.45;
      for (let j = 0; j < 2; j++) {
        transform.makeRotationY(0.4 + 0.66 * sin(phase));
        rotation.makeRotationZ(j ? -flap : flap);
        transform.multiply(rotation);
        if (j) transform.multiply(rotation.makeRotationY(Math.PI));
        transform.setPosition(x, y, z);
        wings.setMatrixAt(i * 2 + j, transform);
      }
    }
    wings.instanceMatrix.needsUpdate = true;
  };
}

// A twin-hulled skyboat. Lanterns slung under the hulls hold it above the clouds.
function skyboat(parent, x, y, z, scale, accent, trim, phase) {
  const art = mural(parent, "Skyboat");
  const linen = 0xfff6de;
  for (const side of [-1, 1]) {
    const dz = side * 1.1;
    art.box(0x14416a, 0, -0.5, dz, 6.3, 0.94, 0.65);
    art.box(linen, 0, 0.4, dz, 6.5, 0.39, 0.68);
    art.face(linen, [3, 0.7, dz], [4.5, 0.96, dz], [3, 0, dz]);
    for (let i = -1; i <= 1; i++) {
      art.box(0x2e304a, i * 2, -0.86, dz, 0.07, 0.4, 0.07);
      art.box(0xffc25e, i * 2, -1.34, dz, 0.36, 0.5, 0.36, 3);
      art.box(0x8a5b32, i * 2, -1.42, dz, 0.46, 0.1, 0.46);
    }
  }
  art.box(0xffd488, 3.1, 1.02, 0, 0.3, 0.42, 0.3, 3);
  art.box(0xffba45, 0.2, 0.51, 0, 4.5, 0.23, 2.4);
  art.box(0x2e304a, 0.94, 0.67, 0, 0.11, 9.8, 0.11);
  for (let j = 0; j < 6; j++) {
    const sail = (n) => [
      0.84 - (6 - n) * 0.72,
      1 + n * 1.52,
      -0.55 * sin((Math.PI * n) / 6),
    ];
    art.face(
      [trim, accent, linen, accent, accent, trim][j],
      [0.85, 1 + j * 1.52, 0],
      sail(j),
      sail(j + 1),
      [0.85, 1 + (j + 1) * 1.52, 0],
      1.4,
    );
  }
  art.face(trim, [1.12, 1.4, 0], [3.94, 1, 0], [1.12, 8.4, 0], null, 1.5);
  art.face(accent, [1, 10.5, 0], [-0.62, 10, 0], [1, 9.7, 0], null, 1.35);
  const mesh = art.finish();
  mesh.scale.setScalar(scale);
  return (t) => {
    mesh.position.set(
      x + sin(t * 0.055 + z) * 12,
      y + 0.42 * sin(t * 0.52 + phase),
      z,
    );
    mesh.rotation.y = sin(t * 0.115 + z) * 0.34;
    mesh.rotation.z = sin(t * 0.47 + phase) * 0.05;
  };
}

// The old port town stands on pillars of rock, with its feet in the clouds. Rows
// of windows are flat faces, all part of the skyline buffer.
function skyline(art) {
  const dark = 0x5a4664;
  const trim = [0xff9440, 0xffc877];
  for (let i = 0; i < 62; i++) {
    // Break the ring into quarters with open sky between them.
    if (sin(i * 0.61 + 0.6) < -0.35) continue;
    const a = (tau * i) / 62,
      dx = Math.abs(cos(a)) >= Math.abs(sin(a)) ? Math.sign(cos(a)) : 0,
      dz = dx ? 0 : -Math.sign(sin(a));
    const radius = 95 + 9 * sin(i * 2.5);
    const x = radius * sin(a),
      z = radius * cos(a);
    const h =
      (20 + 10 * sin(i * 5.6) + 9 * cos(i * 2.4)) * (cos(a) > 0.57 ? 0.44 : 1);
    const r = 3.8 + sin(i * 6.14);
    const accent = trim[i % trim.length];
    art.box(dark, x, -4, z, 2 * r, h + 4, 2 * r);
    art.box(dark, x, h - 0.3, z, 1.6 * r, 1.6, 1.6 * r);
    if (i % 3 === 1) art.box(accent, x, h + 1.3, z, 0.19, 4, 0.19, 2);
    if (i % 3 === 0)
      art.box(accent, x, h - 0.74, z, 2 * r + 0.12, 0.44, 2 * r + 0.12, 3.6);
    // Paint windows on the face nearest the lagoon.
    const front = r + 0.035;
    const px = x + front * dz,
      pz = z - front * dx;
    for (let row = 0; row < Math.floor(h / 2.5); row++) {
      const y = 1 + row * 2.4;
      for (let col = -2; col <= 2; col++) {
        if (sin(i + col * 14 + row * 6.8) < 0.1) continue;
        const xx = px + col * dx,
          zz = pz + col * dz;
        art.face(
          accent,
          [xx, y, zz],
          [xx + dx * 0.66, y, zz + dz * 0.66],
          [xx + dx * 0.66, y + 0.73, zz + dz * 0.66],
          [xx, y + 0.73, zz],
          1.9,
        );
      }
    }
  }
}

// A cargo skyship. Its keel narrows to a fin and a row of lift lanterns.
function freighter(parent) {
  const art = mural(parent, "Cargo skyship");
  const navy = 0x142341,
    red = 0xf34b3b,
    white = 0xffeacc;
  const stripes = [red, 0xffae28, 0x0b8899, 0x5265c4, white];
  const bow = [
    [-39, 8],
    [-31, 6],
    [-26, 5],
    [32, 5],
    [35, 5.8],
  ];
  for (let i = 1; i < bow.length; i++) {
    const [x1, y1] = bow[i - 1],
      [x2, y2] = bow[i];
    for (const s of [-1, 1]) {
      const za = s * (i === 1 ? 0 : 6),
        zb = s * 6;
      art.face(
        navy,
        [x1, y1, za],
        [x2, y2, zb],
        [x2, 1.4, zb],
        [i === 1 ? x1 + 3 : x1, 1.4, za],
      );
      art.face(
        red,
        [i === 1 ? x1 + 3 : x1, 1.4, za],
        [x2, 1.4, zb],
        [x2, -2, zb],
        [i === 1 ? x1 + 5 : x1, -2, za],
      );
      art.face(
        white,
        [x1, y1, za + s * 0.05],
        [x2, y2, zb + s * 0.05],
        [x2, y2 - 0.2, zb + s * 0.05],
        [x1, y1 - 0.2, za + s * 0.05],
      );
      art.face(navy, [x1, y1, za], [x2, y2, zb], [x2, y2, 0], [x1, y1, 0]);
    }
  }
  art.box(navy, 34, 0, 0, 2, 5.65, 11.98);
  for (const s of [-1, 1])
    art.face(
      red,
      [-34, -2, s * 6],
      [34, -2, s * 6],
      [24, -5.4, 0],
      [-22, -5.4, 0],
      0.72,
    );
  art.face(navy, [-22, -5.4, 0], [24, -5.4, 0], [18, -7.6, 0], [2, -7.6, 0]);
  for (let i = 0; i < 9; i++)
    for (const s of [-1, 1]) {
      art.box(navy, -26 + i * 6.4, -4.1, s * 5, 0.16, 1.4, 0.16);
      art.box(0xffbe62, -26 + i * 6.4, -5.5, s * 5, 1, 1.4, 1, 3);
      art.box(0x7d4b2c, -26 + i * 6.4, -5.7, s * 5, 1.25, 0.24, 1.25);
    }
  for (let i = 0; i < 9; i++) {
    const count = [2, 3, 4, 4, 3, 2, 4, 3, 2][i];
    for (let j = 0; j < count; j++) {
      const tint = stripes[(i * 3 + j) % 5],
        x = -26 + i * 5.18,
        y = 5.15 + j * 2.55;
      art.box(tint, x, y, 0, 5.02, 2.42, 10.8, 0.84);
      // Shaded ribs break up the long, sun-facing stacks.
      for (let k = -3; k <= 3; k++) {
        const edge = x + k * 0.69;
        art.face(
          tint,
          [edge, y + 0.1, -5.45],
          [edge + 0.14, y + 0.1, -5.45],
          [edge + 0.14, y + 2.33, -5.45],
          [edge, y + 2.33, -5.45],
          0.39,
        );
      }
      art.box(white, x, y + 2.36, -5.4, 5.02, 0.08, 0.1);
    }
  }
  // Bridge wings, panoramic bridge windows, twin stacks and radar mast.
  art.box(white, 22, 5, 0, 8, 12, 10);
  art.box(red, 29.6, 5, 0, 4, 14, 4);
  art.box(navy, 29.6, 18, 0, 4.1, 1.5, 4.1);
  art.box(white, 22, 16.5, 0, 12, 3.6, 13);
  for (let i = 0; i < 8; i++)
    art.box(
      i % 3 === 1 ? 0xffc253 : navy,
      17.08 + i * 1.4,
      17.7,
      -6.58,
      1.1,
      1.4,
      0.24,
      1.8,
    );
  art.box(navy, 22, 19.72, 0, 12.6, 0.42, 13.6);
  art.box(white, 21, 20, 0, 0.27, 7, 0.27);
  art.box(white, 21, 24, 0, 5, 0.22, 0.34);
  art.box(red, 21, 26.7, 0, 0.63, 0.63, 0.63, 4);
  for (let i = 0; i < 6; i++)
    art.box(navy, 19 + i * 1.15, 12.65, -5.1, 0.66, 1, 0.3);
  for (let i = 0; i < 19; i++)
    art.box(0xffbd59, -30 + i * 3.5, 4.15, -6.04, 0.53, 0.3, 0.12, 3);
  const ship = art.finish();
  return (t) => {
    ship.position.set(-33 + sin(t * 0.043) * 4, 13.5 + sin(t * 0.36) * 0.7, 84);
    ship.rotation.y = 0.25;
    ship.rotation.z = sin(t * 0.45) * 0.008;
  };
}

function hoist(parent, x, z, yaw) {
  const art = mural(parent, "Dock hoist");
  art.box(0xf14324, 0, -2.7, 0, 6, 2.6, 2.4);
  art.box(0xffc33a, 0, -0.1, 0, 6.4, 0.35, 2.56);
  for (let i = -3; i <= 3; i++)
    art.box(0xa8272c, i * 0.78, -2.44, -1.2, 0.18, 2, 0.26);
  const load = art.finish();
  const cable = mural(parent, "Hoist cables");
  for (const side of [-1, 1])
    cable.box(0x18253f, side * 2.4, 0, 0, 0.1, 1, 0.1);
  const lines = cable.finish();
  lines.rotation.y = yaw;
  load.rotation.y = yaw;
  return (t) => {
    const u = t * 0.42 + x;
    const travel = 13 + 4 * sin(u);
    const h = 10 + 5 * cos(2 * u);
    load.position.set(x + cos(yaw) * travel, h, z - sin(yaw) * travel);
    lines.position.copy(load.position);
    lines.scale.y = 20 - h;
  };
}

// Tall crystals grow from the Atoll's isles and hold a little of the aurora.
function crystals(art, x, y, z, r, seed) {
  for (let i = 0; i < 7; i++) {
    const a = seed + i * 2.4,
      d = r * (0.12 + 0.5 * ((i * 0.618) % 1));
    const h = r * (0.35 + 0.5 * ((i * 0.417 + seed) % 1)),
      w = h * 0.13;
    const cx = x + d * cos(a),
      cz = z + d * sin(a) * 0.86;
    const tip = [cx + h * 0.24 * cos(a), y + h, cz + h * 0.24 * sin(a)];
    const base = [];
    for (let j = 0; j < 5; j++) {
      const b = (tau * j) / 5;
      base.push([cx + w * cos(b), y, cz + w * sin(b)]);
    }
    const waist = base.map(([bx, , bz]) => [
      cx + (bx - cx) * 1.35 + (tip[0] - cx) * 0.6,
      y + h * 0.6,
      cz + (bz - cz) * 1.35 + (tip[2] - cz) * 0.6,
    ]);
    for (let j = 0; j < 5; j++) {
      const k = (j + 1) % 5;
      const tint = i % 3 ? 0x5fd6c4 : 0x9b8cf0;
      art.face(tint, base[j], base[k], waist[k], waist[j], 0.72 + 0.09 * j);
      art.face(tint, waist[j], waist[k], tip, null, j === 1 ? 1.6 : 1.1);
    }
  }
}
function atollIsles(art, parent) {
  for (const [x, y, z, r, h, gems] of [
    [52, 13, 82, 17, 6, 1],
    [30, 25, 112, 12, 5, 1],
    [82, 9, 52, 13, 5, 1],
    [31, 6, 58, 5, 2, 0],
    [-66, 10, 70, 13, 5, 1],
    [-58, 28, 116, 15, 6, 1],
    [-88, 16, 30, 14, 6, 1],
    [98, 19, -14, 18, 7, 1],
    [-102, 13, -34, 17, 7, 1],
    [34, 17, -96, 19, 8, 1],
    [-34, 12, -88, 14, 6, 1],
  ]) {
    isle(art, 2, x, y, z, r, h, x * 0.3 + 1, 2);
    if (gems) crystals(art, x, y + h * 0.4, z, r, Math.abs(x) * 0.1);
  }
  streams(parent, [
    [48, 13.6, 68, 4.4, -2],
    [-63, 10.4, 59.5, 3, -2],
    [80, 9.4, 41, 3, -2],
  ]);
}

export function buildHorizon(
  group,
  index,
  drift = [0, 0, 0],
  solids = [],
  beachfront = [],
) {
  const art = mural(group, "Distant coastline");
  const actors = [];
  archipelago(art, index);
  if (index === 0) {
    sunbreakIsles(art, group);
    actors.push(
      balloon(
        group,
        -46,
        25,
        72,
        1.05,
        [0xe85a3c, 0xffd069, 0xc93f5c, 0xfff2cd],
      ),
      balloon(group, 8, 33, 118, 0.76, [0xe86a4e, 0xfff4e0, 0x3aa9ae]),
      balloon(group, -12, 29, -78, 1.3, [0x4a7fd6, 0xffefad, 0xe0615a]),
      skyboat(group, -40, 8, 47, 1.1, 0xe85a52, 0xffd069, drift[0]),
      skyboat(group, 13, 11, 60, 0.93, 0x3f8fd0, 0xff9a52, drift[1]),
      skyboat(group, 70, 7, 40, 1.19, 0xd6486a, 0x46bcb8, drift[2]),
      gulls(group, true),
    );
  } else if (index === 1) {
    skyline(art);
    actors.push(
      freighter(group),
      hoist(group, 27, 45, 0.05),
      hoist(group, -54, 49, -0.56),
      skyboat(group, 58, 14, 70, 1.3, 0xc95a4a, 0xffc46a, drift[1]),
      gulls(group, false),
    );
  } else {
    atollIsles(art, group);
    actors.push(
      skyboat(group, 22, 9, 66, 1.15, 0x7f8df0, 0x8fe3cf, drift[1]),
      skyboat(group, -72, 13, 46, 1.2, 0x55c9b8, 0xd8c8ff, drift[2]),
    );
  }
  const animateFestival = buildFestival(group, art, index, solids, beachfront);
  const position = art.finish().geometry.attributes.position;
  position.setUsage(THREE.DynamicDrawUsage);
  actors.push((t) => animateFestival(position, t));
  const animate = (t) => {
    for (const update of actors) update(t);
  };
  animate(0);
  return animate;
}
