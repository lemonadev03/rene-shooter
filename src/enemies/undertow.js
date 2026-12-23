import * as THREE from "three";
import { player, state } from "../core/state.js";
import { resolveCollision } from "../core/collision.js";
import { beep, noiseHit } from "../core/audio.js";
import { spawnP } from "../vfx/particles.js";
import { hurtPlayer } from "../player/controller.js";
import { bodyShape, mergeParts, nightMaterial, soft } from "./waterCreature.js";
import { air } from "../world/atmosphere.js";
import { freeLight, unravel } from "../vfx/freed.js";
import {
  GEYSER_RADIUS,
  GEYSER_DAMAGE,
  BREAKER_RANGE,
  BREAKER_SPEED,
  BREAKER_HEIGHT,
  BREAKER_DAMAGE,
  BREAKER_GAP,
  UNDERTOW_ATTACKS,
  UNDERTOW_CHASE,
  UNDERTOW_RISE,
  UNDERTOW_REACH,
  UNDERTOW_TELLS,
  UNDERTOW_ARMOR,
  UNDERTOW_OPEN,
  UNDERTOW_VOLLEY_GAP,
  ARMOR_PIERCE,
  CORE_WINDOW,
  CORE_CHARGE,
  SMASH_DAMAGE,
  SMASH_FALL,
  SMASH_RECOVERY,
  SMASH_RADIUS,
  SIDE_GEYSER_SCALE,
  SIDE_GEYSER_OFFSET,
} from "../config/monsters.js";

import { MAX_CHARGE } from "../config/session.js";

// The Hush: a vast, grieving shape of night that gathered every light it could
// find because it was afraid of the dark. A hooded veil, six long arms trailing
// cloth, one lamp-lit eye, and dozens of stolen lanterns glowing inside. It grows
// gentler as it loses them. Geometry and immutable materials are shared by the
// prewarmed Brute slots.
const jewel = new THREE.SphereGeometry(1, 32, 20);
// A broken halo behind the hood: the corona of the sun it took.
const crownMat = new THREE.MeshBasicMaterial({ vertexColors: true });
// Cold moonlight, then lilac, then the warmth it was hiding.
const phaseColors = [0, 0x8fc2ff, 0xd8a0ff, 0xffa88a];
const rim = new THREE.MeshBasicMaterial({ color: 0xffeeb5 });
const wall = new THREE.CylinderGeometry(1, 1, 1, 96, 1, true);
const crest = new THREE.RingGeometry(0.975, 1.006, 96).rotateX(-Math.PI / 2);
// The sweeping wave is a curtain of dusk: a hot edge to jump, fading downward.
const surf = new THREE.ShaderMaterial({
  uniforms: { uAirTime: air.uAirTime },
  transparent: true,
  side: THREE.DoubleSide,
  depthWrite: false,
  vertexShader:
    "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform float uAirTime;varying vec2 vUv;
  void main(){
    float h=vUv.y;
    float fold=.5+.5*sin(vUv.x*150.+sin(vUv.x*37.+uAirTime*2.)*2.+h*3.);
    vec3 c=mix(vec3(.34,.08,.5),vec3(1.5,.3,.42),pow(h,2.2))+vec3(1.6,.75,.5)*pow(h,14.);
    float a=mix(.42,.9,h)*(.72+.28*fold)*smoothstep(0.,.08,h);
    gl_FragColor=vec4(c*(.75+.35*fold),a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});
const point = new THREE.Vector3();
const targetBody = { feet: 0, height: 0, floor: 0, ceiling: Infinity };
let crownGeo;
function buildCrown() {
  const parts = [];
  // Slender rays in a ring behind the hood, some long, some broken off.
  const lengths = [0.95, 0.34, 0.62, 0.26, 0.78, 0.18, 0.55];
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    // The lower arc is hidden by the shoulders.
    if (Math.cos(a) < -0.45) continue;
    const h = lengths[(i + 3) % 7];
    const g = new THREE.ConeGeometry(0.024, h, 5)
      .translate(0, 1.16 + h / 2, 0)
      .rotateZ(-a)
      .translate(0, 1.62, -0.52);
    parts.push({ g, color: i % 7 === 4 ? 0xfff0c4 : 0xffb84f });
  }
  for (const [radius, tube, tint] of [
    [1.1, 0.024, 0xffd98a],
    [1.02, 0.009, 0xff9a3c],
  ]) {
    const g = new THREE.TorusGeometry(radius, tube, 6, 90, Math.PI * 1.36)
      .rotateZ(-Math.PI * 0.18)
      .translate(0, 1.62, -0.52);
    parts.push({ g, color: tint });
  }
  return mergeParts(parts);
}

// The eye: a lamp behind glass. Lids and pupil move by uniform, so its mood can
// change without touching geometry.
function makeEye() {
  const uniforms = {
    uTint: { value: new THREE.Color() },
    uPupil: { value: 0.2 },
    uLid: { value: 0.3 },
    uSoft: soft,
    uAirTime: air.uAirTime,
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader:
      "varying vec3 vAt;void main(){vAt=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform vec3 uTint;uniform float uPupil,uLid,uSoft,uAirTime;varying vec3 vAt;
    void main(){
      vec2 p=vAt.xy;
      float r=length(p),a=atan(p.y,p.x);
      float fibers=.5+.5*sin(a*34.+sin(a*9.)*2.+sin(r*9.-uAirTime*.6));
      // The pupil opens from a wary slit to something round and trusting.
      vec2 slit=p/vec2(max(.06,uPupil),mix(.62,max(.06,uPupil)*1.15,uSoft));
      float hole=1.-smoothstep(.78,1.12,length(slit));
      float glow=exp(-r*r*3.4);
      vec3 c=uTint*(.42+.5*fibers*smoothstep(.95,.3,r)+1.15*glow);
      c+=vec3(1.,.62,.24)*exp(-pow((r-.42)*5.,2.))*.42*(.4+uSoft);
      c*=1.-.86*smoothstep(.72,.97,r);
      c=mix(c,vec3(.012,.008,.035),hole);
      // One steady reflection and one that trembles, as if about to cry.
      c+=vec3(1.,.96,.9)*(1.-smoothstep(.09,.13,length(p-vec2(-.27,.34))))*2.2;
      c+=vec3(.8,.88,1.)*(1.-smoothstep(.04,.075,length(p-vec2(.25,-.31+.012*sin(uAirTime*3.)))))*1.2;
      // Heavy lids, slanted down at the outside: sorrow, not anger.
      float upper=1.-uLid*1.35-.24*p.x*p.x+.05*sin(p.x*3.);
      float lower=-1.04+.22*uLid+.12*p.x*p.x;
      float shut=max(smoothstep(upper-.025,upper+.025,p.y),1.-smoothstep(lower-.025,lower+.025,p.y));
      vec3 lid=vec3(.028,.026,.095)+uTint*.12*exp(-pow((p.y-upper)*9.,2.));
      c=mix(c,lid,shut);
      gl_FragColor=vec4(clamp(c,0.,12.),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  return { material, uniforms };
}

// Stolen lanterns, drifting in slow circles inside the veil. Drawn after it and
// against the world's depth only, so they glow through the cloth.
const HELD = 38;
/** Lanterns still inside at each phase. */
const HELD_BY_PHASE = [0, 38, 27, 15];
let heldGeo;
function heldLanterns() {
  if (heldGeo) return heldGeo;
  const seeds = new Float32Array(HELD * 4);
  for (let i = 0; i < HELD; i++) {
    const n = (k) =>
      Math.abs((Math.sin(i * 78.233 + k * 37.7) * 43758.5453) % 1);
    seeds.set([n(1), n(2), n(3), i / HELD], i * 4);
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  heldGeo = new THREE.InstancedBufferGeometry();
  heldGeo.index = quad.index;
  heldGeo.setAttribute("position", quad.attributes.position);
  heldGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  heldGeo.instanceCount = HELD;
  return heldGeo;
}
function makeHeld() {
  const uniforms = {
    uAirTime: air.uAirTime,
    uHeld: { value: 1 },
    uSoft: soft,
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uAirTime,uHeld;attribute vec4 aSeed;varying vec2 vAt;varying float vGlow;
    vec3 place(){
      float turn=aSeed.x*6.283+uAirTime*(.1+.12*aSeed.z)*(aSeed.y>.5?1.:-1.);
      float y=.32+1.75*aSeed.y+sin(uAirTime*.5+aSeed.z*20.)*.07;
      float wide=mix(.98,.34,smoothstep(.3,2.1,y))*sqrt(aSeed.z)*.92;
      return vec3(sin(turn)*wide,y,cos(turn)*wide*.8-.12);
    }
    void main(){
      vec3 at=place();
      vec4 v=modelViewMatrix*vec4(at,1.);
      float scale=length(modelMatrix[0].xyz);
      // They keep clear of the eye, which must always be easy to read.
      float here=smoothstep(0.,.03,uHeld-aSeed.w)*smoothstep(.46,.64,length(at.xy-vec2(0.,1.08)));
      v.xy+=position.xy*scale*(.3+.2*aSeed.x)*here;
      // Pull toward the eye so the veil itself never covers a lantern.
      vAt=position.xy*2.;
      vGlow=here*(.82+.18*sin(uAirTime*(3.+aSeed.x*4.)+aSeed.z*50.));
      gl_Position=projectionMatrix*v;
      vec4 near=projectionMatrix*(v+vec4(0.,0.,min(1.35*scale,-v.z*.5),0.));
      gl_Position.z=near.z/near.w*gl_Position.w;
      if(here<=0.)gl_Position=vec4(2.,2.,2.,1.);
    }`,
    fragmentShader: `uniform float uSoft;varying vec2 vAt;varying float vGlow;
    void main(){
      vec2 p=vAt;
      float r=length(p);
      // A small paper lantern: rounded, ribbed, capped, in its own haze.
      vec2 q=abs(p*vec2(1.,.8));
      float body=1.-smoothstep(.17,.23,length(max(q-vec2(.07,.13),0.)));
      float ribs=.75+.25*sin(p.y*58.);
      vec3 c=mix(vec3(1.,.26,.05),vec3(1.,.58,.2),exp(-dot(p,p)*16.))*body*ribs*2.;
      c+=vec3(1.,.46,.15)*exp(-r*r*6.)*.42*max(0.,1.-r);
      gl_FragColor=vec4(c*vGlow*(.62+.5*uSoft),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(heldLanterns(), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4.5;
  mesh.userData.excludeFromAO = true;
  return { mesh, uniforms };
}

// All six arms deform in one indexed mesh, and the cloth hanging from them in a
// second. Beads of held light along each arm share an instanced draw. Both buffers are written in place, including on reuse.
const steps = 28,
  sides = 12,
  arms = 6;
const armStride = (steps + 1) * sides;
const beadGeo = new THREE.SphereGeometry(0.42, 8, 6);
const drapeRows = 5;
const drapeStride = (steps + 1) * drapeRows;
const sockets = [4, 7, 10, 13, 16, 19, 22, 25];
const sine = new Float32Array(sides),
  cosine = new Float32Array(sides);
for (let j = 0; j < sides; j++) {
  const angle = (j * Math.PI * 2) / sides;
  sine[j] = Math.sin(angle);
  cosine[j] = Math.cos(angle);
}
// The arms are solid and the veil is sheer. A still morph target lets the arms
// share the creatures' program.
const dusk = nightMaterial();
const sheerDusk = nightMaterial(undefined, true);
const still = (count) =>
  new THREE.BufferAttribute(new Float32Array(count * 3), 3);
function makeDrape() {
  const geo = new THREE.BufferGeometry(),
    idx = [];
  const count = drapeStride * arms;
  const position = new THREE.BufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const across = new Float32Array(count * 2);
  for (let arm = 0; arm < arms; arm++)
    for (let i = 0; i <= steps; i++)
      for (let k = 0; k < drapeRows; k++) {
        const at = arm * drapeStride + i * drapeRows + k;
        across.set([i / steps, k / (drapeRows - 1)], at * 2);
        if (i === steps || k === drapeRows - 1) continue;
        idx.push(at, at + 1, at + drapeRows);
        idx.push(at + 1, at + drapeRows + 1, at + drapeRows);
      }
  geo.setIndex(idx);
  geo.setAttribute("position", position);
  geo.setAttribute("uv", new THREE.BufferAttribute(across, 2));
  const mesh = new THREE.Mesh(geo, cloth);
  mesh.renderOrder = 1;
  mesh.userData.excludeFromAO = true;
  return { mesh, position };
}
// Sheer cloth: stars caught in the weave, brightest along the torn edge.
const cloth = new THREE.ShaderMaterial({
  uniforms: { uAirTime: air.uAirTime, uDay: air.uDay, uSoft: soft },
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader:
    "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform float uAirTime,uDay,uSoft;varying vec2 vUv;
  float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
    float u=vUv.x,v=vUv.y;
    float fold=.5+.5*sin(u*46.+v*3.+sin(uAirTime*.9+u*9.)*.8);
    float torn=.72+.2*sin(u*31.)+.08*sin(u*83.);
    float a=(1.-smoothstep(torn-.22,torn,v))*smoothstep(.02,.16,u)*smoothstep(1.,.86,u);
    if(a<.01)discard;
    vec2 q=vUv*vec2(54.,9.);vec2 id=floor(q);float h=h1(id);
    float star=step(.82,h)*(1.-smoothstep(.05,.3,length(fract(q)-.5)))*(.5+.5*sin(uAirTime*(1.+h*3.)+h*50.));
    vec3 c=mix(vec3(.02,.022,.09),vec3(.17,.14,.46),fold*.75)+vec3(.35,.4,1.)*smoothstep(torn-.3,torn,v)*.5;
    c+=mix(vec3(.7,.8,1.),vec3(1.,.75,.4),step(.92,h))*star*1.6;
    gl_FragColor=vec4(c,a*(.42+.4*fold));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});

function makeArms(parent) {
  const geo = new THREE.BufferGeometry(),
    idx = [];
  const count = armStride * arms;
  const position = new THREE.BufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.BufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  // The night material reads crest light, thickness and kind from here.
  const veil = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  for (let i = 0; i < count; i++) {
    const j = i % sides;
    const step = Math.floor((i % armStride) / sides);
    const u = step / steps;
    veil.setXYZ(i, 0.2 + 0.4 * u * u + (j % 4 === 0 ? 0.12 : 0), 0.2, 8);
    if (step === steps) continue;
    const next = j === sides - 1 ? i - j : i + 1;
    idx.push(i, next, i + sides, next, next + sides, i + sides);
  }
  geo.setIndex(idx);
  geo.setAttribute("position", position);
  geo.setAttribute("normal", normal);
  geo.setAttribute("aWater", veil);
  geo.morphAttributes.position = [still(count)];
  geo.morphTargetsRelative = true;
  const skin = new THREE.Mesh(geo, dusk);
  const drape = makeDrape();
  const cups = new THREE.InstancedMesh(
    beadGeo,
    new THREE.MeshBasicMaterial(),
    sockets.length * arms,
  );
  cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  skin.frustumCulled = cups.frustumCulled = drape.mesh.frustumCulled = false;
  skin.castShadow = true;
  // Keep the unlit loops out of AO's override pass.
  cups.userData.excludeFromAO = true;
  parent.add(skin, drape.mesh, cups);
  return { position, normal, cups, drape };
}

const knots = Array.from({ length: 7 }, () => new THREE.Vector3());
const spine = new THREE.CatmullRomCurve3(knots);
const samples = Array.from({ length: steps + 1 }, () => new THREE.Vector3());
const tangent = new THREE.Vector3(),
  side = new THREE.Vector3(),
  front = new THREE.Vector3();
const mat = new THREE.Matrix4(),
  tip = new THREE.Vector3();
const smooth = THREE.MathUtils.smoothstep;

function curl(e, arm) {
  const { position, normal, cups, drape } = e.undertow.arms;
  const hand = arm % 2 === 0 ? 1 : -1;
  const pair = arm >> 1;
  const t = e.phase * 0.41 + pair * 1.6 + hand * 0.48;
  const swish = Math.sin(t) * 0.26;
  const wave = Math.cos(t * 1.37) * 0.18;
  const lift =
    e.state === "windup" || (e.state === "attack" && e.pattern === 3)
      ? e.windupProgress
      : 0;
  const rise =
    e.state === "rise" ? smooth(1 - e.stateT / UNDERTOW_RISE, 0, 1) : 1;
  const [root, a, b, c, d, f, g] = knots;
  root.set(0.38, 0.78, -0.16);
  if (pair === 0) {
    // Paired hooked arms above the crown.
    a.set(0.98, 0.6, -0.1);
    b.set(1.51 + swish, 1.08, -0.32);
    c.set(1.62 + wave, 2.05 + swish, -0.74);
    d.set(1.34 + swish, 2.71 + lift * 0.29, -0.5);
    f.set(0.82 + swish, 2.8 + wave + lift * 0.35, -0.19);
    g.set(0.65 + swish, 2.46 + wave + lift * 0.5, 0.07);
  } else if (pair === 1) {
    // The heavy pair winds up, lands at the marked point, then pulls back.
    const raised = e.pattern === 3 ? lift : lift * 0.35;
    a.set(1.08, 0.45, 0);
    b.set(1.61, 0.83 + raised * 0.62, 0.2);
    c.set(2.15 + swish, 1.19 + wave + raised, 0.67);
    d.set(2.42 + swish, 1.69 + wave + raised, 0.69);
    f.set(2.27 + swish, 2.04 + raised, 0.26);
    g.set(1.97 + wave, 1.89 + swish + raised, -0.06);
  } else {
    // Ground-skimming outriggers.
    a.set(0.82, 0.49, -0.12);
    b.set(1.24 + wave, 0.19, 0.32);
    c.set(1.72 + wave, 0.22, 1.11);
    d.set(2.32 + swish, 0.27, 1.29);
    f.set(2.83 + swish, 0.58 + wave, 0.98);
    g.set(2.87 + swish, 0.98 + wave + lift * 0.46, 0.61);
  }
  for (const v of knots) {
    v.x *= hand;
    v.y *= 0.4 + 0.6 * rise;
  }
  if (pair === 1 && e.pattern === 3 && e.state === "attack") {
    // The body can turn while the player evades. Convert the fixed world
    // destination back to its new local frame before deforming each arm.
    const age = -e.stateT;
    const impact =
      smooth(age, 0, SMASH_FALL) *
      (1 - smooth(age, SMASH_FALL + 0.09, SMASH_FALL + SMASH_RECOVERY));
    tip.set(
      e.targetX + hand * e.rightX * 1.6,
      e.targetY + 0.05,
      e.targetZ + hand * e.rightZ * 1.6,
    );
    e.g.worldToLocal(tip);
    for (let k = 2; k < knots.length; k++) {
      const u = (k - 1) / 5;
      point.lerpVectors(a, tip, u);
      point.y += Math.sin(Math.PI * u) * 1.55;
      knots[k].lerp(point, impact);
    }
  }
  for (let i = 0; i <= steps; i++) spine.getPoint(i / steps, samples[i]);
  let socket = 0;
  for (let i = 0; i <= steps; i++) {
    const p = samples[i];
    // Transport the previous ring's frame along the spine. This avoids
    // reversing the row of cups when a tentacle points toward the camera.
    tangent
      .subVectors(samples[Math.min(steps, i + 1)], samples[Math.max(0, i - 1)])
      .normalize();
    if (i === 0) front.set(0, 0, 1);
    side.crossVectors(tangent, front);
    if (side.lengthSq() < 1e-8) side.set(0, 1, 0).cross(tangent);
    side.normalize();
    front.crossVectors(side, tangent).normalize();
    const u = i / steps;
    const radius =
      (pair === 1 ? 0.34 : 0.265) *
        (1 - u ** 1.65) *
        (1 + 0.045 * Math.cos(u * 18 + t)) +
      0.008;
    const offset = arm * armStride + i * sides;
    for (let j = 0; j < sides; j++) {
      const nx = front.x * cosine[j] + side.x * sine[j];
      const ny = front.y * cosine[j] + side.y * sine[j];
      const nz = front.z * cosine[j] + side.z * sine[j];
      position.setXYZ(
        offset + j,
        p.x + nx * radius,
        p.y + ny * radius,
        p.z + nz * radius,
      );
      normal.setXYZ(offset + j, nx, ny, nz);
    }
    // Cloth hangs from the underside and lags a little behind each sway.
    const length =
      (pair === 2 ? 0.3 : 0.92) *
      Math.sin(Math.PI * Math.min(1, u * 1.08)) ** 0.7;
    for (let k = 0; k < drapeRows; k++) {
      const v = k / (drapeRows - 1);
      const drift = Math.sin(t * 1.3 + u * 5 - v * 2.2) * 0.11 * v;
      drape.position.setXYZ(
        arm * drapeStride + i * drapeRows + k,
        p.x + drift * 0.8,
        Math.max(0.02, p.y - radius * 0.7 - length * v),
        p.z - 0.05 - drift - v * 0.12,
      );
    }
    if (i === sockets[socket]) {
      const r = radius * 0.37;
      mat.makeBasis(side, tangent, front);
      mat.scale(point.set(r, r * 1.13, r));
      mat.setPosition(point.copy(p).addScaledVector(front, radius));
      cups.setMatrixAt(arm * sockets.length + socket++, mat);
    }
  }
}

const poolGeo = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
const poolMat = new THREE.MeshBasicMaterial({
  color: 0xf0407a,
  transparent: true,
  opacity: 0.27,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const dangerMat = new THREE.MeshBasicMaterial({
  color: 0xff5a7c,
  side: THREE.DoubleSide,
});
const bands = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);

// Bake the luminous edge of a rising column of starlight. The center remains open so
// someone standing in the eruption can still see and react to the fight.
function makePlume() {
  const pieces = [];
  for (let i = 0; i < 18; i++) {
    const a = (i * Math.PI) / 9;
    const h = 0.7 + 0.3 * Math.cos(i * 2.1);
    const g = new THREE.CylinderGeometry(0.019, 0.15, h, 6);
    g.translate(0, h / 2, 0)
      .rotateZ(-0.21)
      .translate(0.66, 0, 0)
      .rotateY(a);
    pieces.push({
      g,
      color: i % 3 === 0 ? 0xfff1cf : i % 3 === 1 ? 0x7a6bff : 0xffb35c,
    });
  }
  return mergeParts(pieces);
}
const plumeGeo = makePlume();
const plumeMat = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.7,
  depthWrite: false,
});

function makeMark(parent) {
  const mark = new THREE.Group();
  const fill = new THREE.Mesh(poolGeo, poolMat);
  const edge = new THREE.Mesh(bands, dangerMat);
  const timer = new THREE.Mesh(crest, rim);
  timer.position.y = 0.016;
  mark.add(fill, edge, timer);
  const plume = new THREE.Mesh(plumeGeo, plumeMat);
  parent.add(mark, plume);
  return { mark, timer, plume };
}

export function makeUndertowRig(parent) {
  const rig = new THREE.Group();
  const crown = new THREE.Mesh((crownGeo ??= buildCrown()), crownMat);
  crown.userData.excludeFromAO = true;
  const veil = new THREE.Mesh(bodyShape(8).geo, sheerDusk);
  veil.castShadow = true;
  const eye = makeEye();
  const iris = new THREE.Mesh(jewel, eye.material);
  iris.position.set(0, 1.08, 0.24);
  iris.scale.set(0.46, 0.46, 0.24);
  const held = makeHeld();
  const field = new THREE.Group();
  rig.add(crown, veil, iris, held.mesh, field);
  parent.add(rig);
  const arms = makeArms(rig);
  const waves = [];
  for (let i = 0; i < 2; i++) {
    const wave = new THREE.Group();
    const foam = new THREE.Mesh(crest, rim);
    foam.position.y = 0.5;
    wave.add(new THREE.Mesh(wall, surf), foam);
    field.add(wave);
    waves.push(wave);
  }
  const marks = Array.from({ length: 3 }, () => makeMark(field));
  field.traverse((node) => {
    if (node.isMesh) node.userData.excludeFromAO = true;
  });
  return {
    rig,
    crown,
    veil,
    iris,
    eye: eye.uniforms,
    held: held.uniforms,
    arms,
    field,
    waves,
    marks,
  };
}

export function undertowDamage(e, dmg) {
  // A closed eye still takes damage. Players can always finish the fight,
  // even if they miss the vulnerable window or only cast powers.
  if (dmg >= ARMOR_PIERCE) return dmg;
  return dmg * (e.exposed ? UNDERTOW_OPEN : UNDERTOW_ARMOR);
}

function sprayRing(x, y, z, r, n, color, size, speed) {
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n;
    point.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    spawnP(point, size, color, 2.2, 0.8, -7, speed);
  }
}

// It lets go. The veil opens, every lantern it kept goes home, and the arms
// drift apart along their own curves.
export function breakUndertow(e) {
  const { position } = e.undertow.arms;
  e.g.updateWorldMatrix(true, false);
  unravel(8, e.undertow.veil, 0x9a8cff, { life: 3.4, motes: 520 });
  for (let arm = 0; arm < arms; arm++) {
    for (let step = 4; step <= steps; step += 4) {
      point
        .fromBufferAttribute(position, arm * armStride + step * sides)
        .applyMatrix4(e.g.matrixWorld);
      spawnP(
        point,
        6,
        step % 8 === 0 ? 0xffcf7a : 0x9a9cff,
        1.7,
        1.9,
        0.9,
        1.1,
      );
    }
  }
  release(e, 42, 2.8);
}
/** Send `count` of its lanterns home over `span` seconds. */
function release(e, count, span) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996,
      r = 0.75 * Math.sqrt((i + 0.5) / count);
    point
      .set(Math.sin(a) * r, 0.4 + 1.8 * ((i * 0.618) % 1), Math.cos(a) * r)
      .multiplyScalar(e.s)
      .add(e.pos);
    freeLight(point, i % 3 ? 0xffb45e : 0xb9a6ff, (i / count) * span);
  }
}

const offsets = [0, -SIDE_GEYSER_OFFSET, SIDE_GEYSER_OFFSET];
function markAttack(e) {
  const count = e.pattern === 2 && e.attackPhase > 1 ? 3 : 1;
  e.targetX = player.pos.x;
  e.targetZ = player.pos.z;
  const yaw = Math.atan2(e.targetX - e.pos.x, e.targetZ - e.pos.z);
  e.rightX = Math.cos(yaw);
  e.rightZ = -Math.sin(yaw);
  for (let i = 0; i < count; i++) {
    const m = e.undertow.marks[i];
    m.x = e.targetX + offsets[i] * e.rightX;
    m.z = e.targetZ + offsets[i] * e.rightZ;
    // Project each marker onto its own platform or the sand beneath it.
    targetBody.feet = player.pos.y;
    resolveCollision(
      point.set(m.x, player.pos.y, m.z),
      0.1,
      undefined,
      targetBody,
    );
    m.y = targetBody.floor;
    m.radius =
      e.pattern === 3
        ? SMASH_RADIUS
        : GEYSER_RADIUS * (i === 0 ? 1 : SIDE_GEYSER_SCALE);
    m.mark.visible = true;
  }
  e.targetY = e.undertow.marks[0].y;
}
function detonate(e) {
  for (const m of e.undertow.marks) {
    if (!m.mark.visible) continue;
    const dx = player.pos.x - m.x,
      dz = player.pos.z - m.z;
    if (dx * dx + dz * dz < m.radius * m.radius)
      hurtPlayer(e.pattern === 3 ? SMASH_DAMAGE : GEYSER_DAMAGE);
    sprayRing(
      m.x,
      m.y + 0.25,
      m.z,
      m.radius * 0.7,
      18,
      0xffb870,
      4,
      e.pattern === 3 ? 6 : 11,
    );
    m.mark.visible = false;
    m.plume.visible = e.pattern === 2;
  }
  state.shake = Math.max(state.shake, e.pattern === 3 ? 0.48 : 0.22);
  noiseHit(0.35, 0.2, 900);
}

function breakers(e, dist) {
  const count = e.attackPhase === 3 ? 2 : 1;
  const speed = BREAKER_SPEED + (e.attackPhase - 1) * 2;
  for (let i = 0; i < count; i++) {
    const age = -e.stateT - i * BREAKER_GAP;
    const r = age * speed;
    const wave = e.undertow.waves[i];
    wave.visible = r > 0 && r <= BREAKER_RANGE;
    if (wave.visible) wave.scale.set(r, BREAKER_HEIGHT, r);
    if (dist > BREAKER_RANGE || e.hits & (1 << i)) continue;
    // Resolve once even on a successful dodge. Never hit someone landing
    // behind the crest, or check the delayed second wave before it exists.
    if (dist <= r + 0.25 && age >= 0) {
      e.hits |= 1 << i;
      if (player.pos.y < BREAKER_HEIGHT) hurtPlayer(BREAKER_DAMAGE);
    } else if (dist - r < speed * 0.48) e.warning = "Jump!";
    else if (!e.warning)
      e.warning = i === 0 ? "Jump the wave" : "One more wave";
  }
  return -e.stateT > BREAKER_RANGE / speed + (count - 1) * BREAKER_GAP;
}

function expose(e) {
  e.state = "tired";
  e.stateT = CORE_WINDOW;
  e.exposed = true;
  e.windupProgress = 1;
  e.warning = "Eye open! Fire!";
  state.water = Math.min(MAX_CHARGE, state.water + CORE_CHARGE);
  point.copy(e.pos);
  point.y += e.s;
  spawnP(point, 38, 0xffdf3b, 6, 0.72, -5, 4);
  beep(980, 0.12, "sine", 0.06, 310);
}

// One active attack at a time. Windups commit the target and phase. Damage
// never advances or cuts off an attack once its warning has been shown.
export function updateUndertow(e, dt, dist, fireWaterJet) {
  const phase = e.hp <= e.maxHp / 3 ? 3 : e.hp <= (2 * e.maxHp) / 3 ? 2 : 1;
  if (phase > e.phaseIndex) {
    e.phaseIndex = phase;
    point.copy(e.pos);
    point.y += e.s;
    spawnP(point, 60, phaseColors[phase], 4.2, 1.5, 0.8, 1.6);
    // Every turn of the fight, some of what it took goes back to the sky.
    release(e, HELD_BY_PHASE[phase - 1] - HELD_BY_PHASE[phase], 1.6);
    beep(140, 0.2, "sawtooth", 0.06, 60);
  }
  e.stateT -= dt;
  e.warning = "";
  if (e.state === "rise") {
    const u = 1 - e.stateT / UNDERTOW_RISE;
    e.lift =
      -e.s * 0.85 * (1 - smooth(u, 0, 0.64)) + Math.sin(u * Math.PI) * 1.18;
    if (u >= 0.4 && u - dt / UNDERTOW_RISE < 0.4) {
      sprayRing(e.pos.x, 0.26, e.pos.z, 3.5, 36, 0x9a9cff, 4, 9);
      state.shake = Math.max(state.shake, 0.35);
      noiseHit(0.3, 0.18, 300);
    }
    if (e.stateT > 0) return;
    e.state = "chase";
  }
  if (e.state === "tired") {
    e.windupProgress = Math.max(0, e.stateT / CORE_WINDOW);
    e.warning = "Eye open! Fire!";
    if (e.stateT > 0) return;
    e.exposed = false;
    e.state = "chase";
    e.stateT = UNDERTOW_CHASE[e.phaseIndex];
    const next = UNDERTOW_ATTACKS.indexOf(e.pattern) + 1;
    e.pattern = UNDERTOW_ATTACKS[next % UNDERTOW_ATTACKS.length];
    e.warning = "";
  }
  if (e.state === "chase" && e.stateT <= 0 && dist < UNDERTOW_REACH) {
    e.state = "windup";
    e.attackPhase = e.phaseIndex;
    if (e.pattern >= 2) markAttack(e);
    e.stateT = UNDERTOW_TELLS[e.pattern];
    beep(140, 0.2, "sawtooth", 0.06, 60);
  }
  if (e.state === "windup") {
    e.windupProgress = 1 - Math.max(e.stateT, 0) / UNDERTOW_TELLS[e.pattern];
    e.lift = 0.75 * e.windupProgress;
    if (e.pattern === 0)
      e.warning = e.attackPhase === 3 ? "Jump both waves" : "Jump the wave";
    if (e.pattern === 1) e.warning = "Strafe to dodge";
    if (e.pattern === 2) e.warning = "Dodge the geysers";
    if (e.pattern === 3) e.warning = "Smash! Dash out!";
    if (e.stateT > 0) return;
    e.state = "attack";
    e.stateT = 0;
    e.hits = 0;
    e.burstLeft = e.attackPhase + 2;
    e.burstT = 0;
    if (e.pattern === 0) {
      state.shake = Math.max(state.shake, 0.28);
      noiseHit(0.3, 0.18, 300);
    }
  }
  if (e.state !== "attack") return;
  let done;
  if (e.pattern === 0) {
    done = breakers(e, dist);
  } else if (e.pattern === 1) {
    e.warning = "Strafe to dodge";
    e.burstT -= dt;
    if (e.burstT <= 0) {
      fireWaterJet(e);
      e.burstLeft--;
      e.burstT = UNDERTOW_VOLLEY_GAP;
    }
    done = e.burstLeft === 0;
  } else if (e.pattern === 2) {
    detonate(e);
    done = true;
  } else {
    if (-e.stateT >= SMASH_FALL && e.hits === 0) {
      detonate(e);
      e.hits = 1;
    }
    if (!e.hits) e.warning = "Dash!";
    done = -e.stateT >= SMASH_FALL + SMASH_RECOVERY;
  }
  if (done) expose(e);
}

export function poseUndertow(e) {
  const { crown, eye, held, field, marks, arms: limbs } = e.undertow;
  const winding = e.state === "windup";
  const color = e.exposed ? 0xffc022 : phaseColors[e.phaseIndex];
  e.glow.userData.glow.color = color;
  // Its sorrow loosens with every light it loses. Ease, so the change is seen.
  soft.value += ((e.phaseIndex - 1) / 2 - soft.value) * 0.02;
  if (e.state === "rise" && e.phaseIndex === 1) soft.value = 0;
  eye.uTint.value
    .setHex(color)
    .multiplyScalar(e.exposed ? 2.7 : winding ? 2.2 : 1.35);
  eye.uPupil.value = e.exposed
    ? 0.42
    : winding
      ? 0.1
      : 0.24 + 0.16 * soft.value + 0.02 * Math.sin(e.phase);
  // Wide open when it can be reached, narrowed in warning, otherwise weary. A
  // hit makes it flinch.
  const lid = e.exposed ? 0.02 : winding ? 0.42 : 0.47 - 0.2 * soft.value;
  const blink = Math.max(0, 1 - Math.abs(((e.phase * 0.16) % 5) - 0.12) * 9);
  eye.uLid.value = Math.min(
    1.3,
    lid + (e.exposed || winding ? 0 : blink) + 0.18 * e.wet,
  );
  held.uHeld.value +=
    (HELD_BY_PHASE[e.phaseIndex] / HELD - held.uHeld.value) * 0.05;
  crown.rotation.z = Math.sin(e.phase * 0.05) * 0.05;
  crownMat.color.setScalar(
    (e.exposed ? 1.9 : winding ? 1.5 : 0.95) * (0.9 + 0.1 * Math.sin(e.phase)),
  );
  limbs.cups.material.color.setHex(color).multiplyScalar(winding ? 2.6 : 1.35);
  for (let i = 0; i < arms; i++) curl(e, i);
  limbs.cups.instanceMatrix.needsUpdate = true;
  limbs.position.needsUpdate = limbs.normal.needsUpdate = true;
  limbs.drape.position.needsUpdate = true;
  // Remove the Brute's scale and facing from the ground effects.
  field.scale.setScalar(1 / e.g.scale.x);
  field.rotation.y = -e.g.rotation.y;
  field.position.y = (BREAKER_HEIGHT / 2 - e.pos.y) / e.g.scale.x;
  for (const m of marks) {
    if (m.plume.visible) {
      const u = (CORE_WINDOW - e.stateT) / 0.58;
      if (u >= 1) m.plume.visible = false;
      else {
        const height = Math.max(
          0.02,
          smooth(u, 0, 0.23) * (1 - smooth(u, 0.24, 1)),
        );
        const radius = m.radius * (0.8 + 0.4 * u);
        m.plume.position.copy(m.mark.position);
        m.plume.scale.set(radius, 2 * m.radius * height, radius);
        m.plume.rotation.y = u;
      }
    }
    if (!m.mark.visible) continue;
    m.mark.position.set(
      m.x - e.pos.x,
      m.y + 0.05 - BREAKER_HEIGHT / 2,
      m.z - e.pos.z,
    );
    m.mark.scale.setScalar(m.radius);
    m.timer.scale.setScalar(Math.max(0.035, 1 - e.windupProgress));
  }
}
