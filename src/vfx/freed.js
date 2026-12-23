import * as THREE from "three";
import { scene } from "../core/state.js";
import { quality } from "../core/quality.js";
import { air } from "../world/atmosphere.js";
import { bodyShape, nightMaterial } from "../enemies/waterCreature.js";

// Light leaving a creature that has been set free. Its body opens and drifts into
// motes, and the light it held climbs in a ribbon to a place around the sun, where
// it stays for the rest of the arena. Everything is pooled at load and animated on
// the GPU, so freeing a crowd allocates nothing and compiles nothing.
const LIGHTS = 128,
  SEGMENTS = 44,
  MOTES = 1600,
  SHAPES = 10;
/** How long a light takes to reach the sky (s). */
const FLIGHT = 4.6;
/** How long a body takes to unravel (s). */
const UNRAVEL = 1.15;
/** Distance of the freed stars from the isle's center (m). */
const SKY = 250;

const clock = { value: 0 };
const color = new THREE.Color(),
  point = new THREE.Vector3(),
  right = new THREE.Vector3(),
  up = new THREE.Vector3();
let light = 0,
  mote = 0,
  shape = 0;
/** @type {THREE.InstancedBufferAttribute} */
let from;
/** @type {THREE.InstancedBufferAttribute} */
let to;
/** @type {THREE.InstancedBufferAttribute} */
let tone;
/** @type {THREE.InstancedBufferGeometry} */
let ribbons;
/** @type {THREE.BufferAttribute[]} */
let moteData;
const shapes = [];
let warmed = false;

const path = `
uniform float uClock;
attribute vec4 aFrom; attribute vec4 aTo; attribute vec4 aTone;
// Where the light is, u from 0 (leaving) to 1 (home). It lifts straight up,
// winds around its own way for a while, then lets the sky draw it in.
vec3 way(float u){
  u=clamp(u,0.,1.);
  float s=aTo.w*6.283;
  vec3 lift=aFrom.xyz+vec3(0.,7.5*(1.-exp(-u*5.)),0.);
  float pull=u*u*u*(u*(u*6.-15.)+10.);
  pull=mix(pull,u*u*u,.5);
  vec3 p=mix(lift,aTo.xyz,pull);
  float swirl=smoothstep(0.,.12,u)*(1.-smoothstep(.55,.97,u));
  float r=(.5+9.*pull)*swirl;
  float turn=s+u*13.;
  p+=vec3(cos(turn)*r,sin(turn*.7)*r*.45,sin(turn)*r);
  return p;
}`;

function makeRibbons() {
  // A strip for the trail, then one quad for the light itself.
  const strip = [],
    index = [];
  for (let i = 0; i <= SEGMENTS; i++)
    for (const side of [-1, 1]) strip.push(i / SEGMENTS, side, 0);
  for (let i = 0; i < SEGMENTS; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const base = strip.length / 3;
  strip.push(-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1);
  index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  ribbons = new THREE.InstancedBufferGeometry();
  ribbons.setIndex(index);
  ribbons.setAttribute("position", new THREE.Float32BufferAttribute(strip, 3));
  const slot = () =>
    new THREE.InstancedBufferAttribute(
      new Float32Array(LIGHTS * 4),
      4,
    ).setUsage(THREE.DynamicDrawUsage);
  ribbons.setAttribute("aFrom", (from = slot()));
  ribbons.setAttribute("aTo", (to = slot()));
  ribbons.setAttribute("aTone", (tone = slot()));
  ribbons.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    uniforms: { uClock: clock, uDay: air.uDay },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `${path}
    varying vec2 vUv; varying vec3 vTone; varying float vPart; varying float vFade; varying float vHome;
    void main(){
      float age=uClock-aFrom.w;
      float head=age/${FLIGHT.toFixed(1)};
      vPart=position.z;vTone=aTone.rgb;vHome=smoothstep(.93,1.,head);
      vec4 v;
      if(vPart<.5){
        // The trail is where the light was a moment ago.
        float s=position.x;
        float at=head-s*.4;
        vec3 p=way(at),q=way(at+.006);
        vec4 a=viewMatrix*vec4(p,1.),b=viewMatrix*vec4(q,1.);
        vec2 along=b.xy/max(.1,-b.z)-a.xy/max(.1,-a.z);
        along=length(along)>1e-6?normalize(along):vec2(0.,1.);
        float width=(.09+max(0.,-a.z)*.0075)*pow(1.-s,1.4)*(.75+.35*sin(s*16.-uClock*5.+aTo.w*20.));
        a.xy+=vec2(-along.y,along.x)*width*position.y;
        v=a;vUv=vec2(s,position.y);
        vFade=step(0.,at)*smoothstep(1.4,.96,head)*step(0.,age);
      }else{
        v=viewMatrix*vec4(way(head),1.);
        float flare=1.+1.6*exp(-pow((head-1.)*9.,2.));
        float far=max(0.,-v.z);
        float size=(.42+far*mix(.034,.031,vHome))*flare*aTone.w;
        size*=smoothstep(0.,.05,head)*(1.+.12*sin(uClock*(1.6+aTo.w*1.7)+aTo.w*70.)*vHome);
        v.xy+=position.xy*size;
        vUv=position.xy;vFade=step(0.,age);
      }
      gl_Position=vFade<=0.?vec4(2.,2.,2.,1.):projectionMatrix*v;
    }`,
    fragmentShader: `
    uniform float uDay;
    varying vec2 vUv; varying vec3 vTone; varying float vPart; varying float vFade; varying float vHome;
    void main(){
      vec3 gold=vec3(1.,.5,.13);
      vec3 c;
      if(vPart<.5){
        float across=1.-vUv.y*vUv.y;
        float a=across*across*pow(1.-vUv.x,1.2);
        c=mix(gold,vTone,smoothstep(.05,.7,vUv.x))*a*1.35+vec3(1.,.6,.24)*pow(across,10.)*pow(1.-vUv.x,2.)*1.5;
      }else{
        float r=length(vUv);
        // Four fine rays once it is a star.
        vec2 k=abs(vUv);
        float rays=(exp(-k.x*24.)*exp(-k.y*3.2)+exp(-k.y*24.)*exp(-k.x*3.2))*(.35+.65*vHome);
        float glow=exp(-r*r*150.)*6.+exp(-r*r*16.)*.75+rays*.9;
        c=mix(gold,vTone,.22)*glow*max(0.,1.-r)*(1.-.25*vHome+.5*uDay);
      }
      gl_FragColor=vec4(min(c*vFade,vec3(12.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new THREE.Mesh(ribbons, material);
  mesh.name = "Freed lights";
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.userData.excludeFromAO = true;
  scene.add(mesh);
}

function makeMotes() {
  const geometry = new THREE.BufferGeometry();
  const slot = (size) =>
    new THREE.BufferAttribute(new Float32Array(MOTES * size), size).setUsage(
      THREE.DynamicDrawUsage,
    );
  moteData = [slot(4), slot(4), slot(4)];
  moteData[1].array.fill(-100);
  for (const attribute of moteData) attribute.needsUpdate = true;
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3),
  );
  geometry.setAttribute("aStart", moteData[0]);
  geometry.setAttribute("aMotion", moteData[1]);
  geometry.setAttribute("aTone", moteData[2]);
  const material = new THREE.ShaderMaterial({
    uniforms: { uClock: clock, uDay: air.uDay },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
    uniform float uClock;
    attribute vec4 aStart; attribute vec4 aMotion; attribute vec4 aTone;
    varying vec3 vTone;
    void main(){
      float age=uClock-aMotion.w,life=aTone.w,n=age/life;
      float s=aStart.w;
      // Slow at first, then gathered up into the air, each on its own curl.
      vec3 p=aStart.xyz+aMotion.xyz*(1.-exp(-age*1.7))*.75;
      p.y+=.35*age+.42*age*age;
      float r=.12+age*.3;
      p.x+=sin(age*2.3+s)*r;p.z+=cos(age*1.9+s*1.7)*r;
      vec4 v=viewMatrix*vec4(p,1.);
      gl_Position=age<0.||n>1.?vec4(2.,2.,2.,1.):projectionMatrix*v;
      vTone=aTone.rgb*smoothstep(0.,.06,n)*pow(max(0.,1.-n),1.3)*(.65+.35*sin(uClock*9.+s*5.));
      gl_PointSize=clamp(projectionMatrix[1][1]*42.*(.45+fract(s*3.7)*.9)*(1.-.45*n)/max(-v.z,.4),2.,26.);
    }`,
    fragmentShader: `
    uniform float uDay; varying vec3 vTone;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float r=dot(p,p);
      float a=exp(-r*22.)*2.6+exp(-r*4.5)*.42;
      gl_FragColor=vec4(vTone*a*max(0.,1.-r)*(1.+.5*uDay),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = "Unravelled motes";
  points.frustumCulled = false;
  points.renderOrder = 5;
  points.userData.excludeFromAO = true;
  scene.add(points);
}

export function initFreed() {
  makeRibbons();
  makeMotes();
  // The first eight show each kind once, far below the sand, during warm-up.
  for (let i = 0; i < SHAPES; i++) {
    const dissolve = { value: 0.5 };
    const mesh = new THREE.Mesh(
      bodyShape(i % 9).geo,
      nightMaterial(dissolve, true),
    );
    mesh.position.y = -100;
    mesh.frustumCulled = false;
    mesh.userData.excludeFromAO = true;
    scene.add(mesh);
    shapes.push({ mesh, dissolve, age: 0, life: UNRAVEL });
  }
}

/**
 * Send one light from `pos` to its place in the sky.
 * @param {THREE.Vector3} pos
 * @param {THREE.ColorRepresentation} tint
 * @param {number} [delay] Wait before it leaves (s).
 */
export function freeLight(pos, tint, delay = 0) {
  if (!ribbons) return;
  const n = light % LIGHTS;
  // Fill a sunflower spiral around the sun, so the freed lights slowly draw a
  // larger sun around the dark one. Nothing sinks below the clouds.
  const turn = light * 2.39996,
    reach = 0.115 + 0.036 * Math.sqrt(light % LIGHTS);
  const sun = air.uSunDir.value;
  right.set(sun.z, 0, -sun.x).normalize();
  up.crossVectors(sun, right).normalize();
  if (up.y < 0) up.negate();
  const rise = Math.sin(turn) * reach;
  point
    .copy(sun)
    .addScaledVector(right, Math.cos(turn) * reach * 1.25)
    .addScaledVector(up, rise < -0.13 ? -rise : rise)
    .normalize()
    .multiplyScalar(SKY);
  const spark = (Math.sin(light * 12.9898) * 43758.5453) % 1;
  from.setXYZW(n, pos.x, pos.y, pos.z, clock.value + delay);
  to.setXYZW(n, point.x, point.y, point.z, Math.abs(spark));
  color.set(tint);
  tone.setXYZW(n, color.r, color.g, color.b, 0.8 + 0.45 * Math.abs(spark));
  for (const attribute of [from, to, tone]) attribute.needsUpdate = true;
  light++;
  ribbons.instanceCount = Math.min(light, LIGHTS);
}

/**
 * Scatter motes from points on a body's own surface.
 * @param {THREE.BufferGeometry} geometry @param {THREE.Matrix4} matrix
 * @param {THREE.ColorRepresentation} tint @param {number} count
 */
function scatter(geometry, matrix, tint, count) {
  const position = geometry.attributes.position;
  const [start, motion, tones] = moteData;
  color.set(tint);
  const n = quality.tier === "low" ? count >> 1 : count;
  for (let i = 0; i < n; i++) {
    const at = mote++ % MOTES;
    point
      .fromBufferAttribute(position, (Math.random() * position.count) | 0)
      .applyMatrix4(matrix);
    start.setXYZW(at, point.x, point.y, point.z, Math.random() * 60);
    point.set(
      Math.random() - 0.5,
      Math.random() * 0.7 - 0.1,
      Math.random() - 0.5,
    );
    // Leaves as the opening line passes, not all at once.
    const wait = Math.random() * UNRAVEL * 0.75;
    motion.setXYZW(
      at,
      point.x * 2.6,
      point.y * 2.6,
      point.z * 2.6,
      clock.value + wait,
    );
    const gold = Math.random() < 0.45;
    tones.setXYZW(
      at,
      gold ? 1.5 : 0.35 + color.r * 0.9,
      gold ? 0.95 : 0.35 + color.g * 0.9,
      gold ? 0.42 : 0.45 + color.b * 0.9,
      1.3 + Math.random() * 1.5,
    );
  }
  for (const attribute of moteData) attribute.needsUpdate = true;
}

/**
 * Leave a creature's shape behind for a moment as it opens and drifts apart.
 * @param {number} kind @param {THREE.Object3D} body Posed body to copy.
 * @param {THREE.ColorRepresentation} tint
 * @param {{ life?: number, motes?: number }} [options]
 */
export function unravel(
  kind,
  body,
  tint,
  { life = UNRAVEL, motes = 110 } = {},
) {
  if (!shapes.length) return;
  const slot = shapes[shape++ % SHAPES];
  body.updateWorldMatrix(true, false);
  slot.mesh.geometry = bodyShape(kind).geo;
  body.matrixWorld.decompose(
    slot.mesh.position,
    slot.mesh.quaternion,
    slot.mesh.scale,
  );
  slot.mesh.morphTargetInfluences[0] = body.morphTargetInfluences?.[0] ?? 0;
  slot.mesh.visible = true;
  slot.dissolve.value = 0.001;
  slot.age = 0;
  slot.life = life;
  scatter(slot.mesh.geometry, body.matrixWorld, tint, motes);
}

/** @param {number} dt Frame time (s). */
export function updateFreed(dt) {
  clock.value += dt;
  if (!warmed) {
    warmed = true;
    for (const { mesh } of shapes) mesh.visible = false;
  }
  for (const slot of shapes) {
    if (!slot.mesh.visible) continue;
    slot.age += dt;
    const u = slot.age / slot.life;
    slot.dissolve.value = Math.max(0.001, u);
    if (u >= 1) slot.mesh.visible = false;
  }
}

/** Clear the sky for a new run or a new arena. */
export function resetFreed() {
  light = 0;
  if (!ribbons) return;
  ribbons.instanceCount = 0;
  moteData[1].array.fill(-100);
  moteData[1].needsUpdate = true;
  if (warmed) for (const { mesh } of shapes) mesh.visible = false;
}
