import * as THREE from "three";
import { on } from "../core/events.js";
import {
  part,
  turned,
  limb,
  ball,
  drum,
  hoop,
  blend,
} from "../story/sculpt.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The lamplighter's crook: a worn staff with a brass lantern swinging from it,
// and Ember, the last piece of the sun, alive inside the glass.
// Metres. The origin is Ember's heart, -Z is where the light goes, +Y is up.

const PI = Math.PI;
const HOOK_Y = 0.15;
const GLASS_R = 0.062;
const PETALS = 7;
const SPARKS = 26;

/** Shared by every material that shows Ember's state. */
const ember = {
  uTime: { value: 0 },
  uCharge: { value: 1 },
  uOpen: { value: 0 },
  uPulse: { value: 0 },
};
let pulse = 0;

/** Make Ember flicker brighter for a moment: 1 is a delighted flare. */
export function emberPulse(amount) {
  pulse = Math.min(1.4, Math.max(pulse, amount));
}

const NOISE = `
  float hash3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise3(vec3 x){
    vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
  }`;

/** Hand-worked surface: `grain` stretches the noise, `depth` dents the normal. */
function handmade(material, key, grain, depth, glow = "") {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ember);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMade;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvMade=position;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vMade; uniform float uCharge,uOpen,uPulse;${NOISE}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float made=noise3(vMade*vec3(${grain}));
        float worn=noise3(vMade*38.);
        diffuseColor.rgb*=.62+.5*made+.22*worn;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        vec3 dent=vec3(dFdx(made),dFdy(made),0.);
        normal=normalize(normal-clamp(dent*${depth},-.45,.45));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${glow}`,
      );
  };
  material.customProgramCacheKey = () => "lantern-" + key;
  return material;
}

const brass = handmade(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.92,
    roughness: 0.34,
    side: THREE.DoubleSide,
  }),
  "brass",
  "120.,120.,120.",
  "1.1",
);
// Petals are beaten thin enough for Ember to show through, most at the tips.
const petalBrass = handmade(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.7,
    roughness: 0.42,
    side: THREE.DoubleSide,
  }),
  "petal",
  "90.,150.,90.",
  "1.1",
  `float tip=smoothstep(-.058,.022,vMade.y);
  float vein=1.-.55*exp(-pow(vMade.x*260.,2.));
  totalEmissiveRadiance+=vec3(1.,.4,.1)*(.05+.5*tip*tip)*vein*(.6+.5*made)
    *(.08+.92*smoothstep(0.,.7,uCharge))*(1.+.5*uOpen+uPulse);`,
);
const wood = handmade(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
  "wood",
  "260.,16.,260.",
  "1.5",
);

const sunMaterial = new THREE.ShaderMaterial({
  uniforms: ember,
  vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV; uniform float uTime,uOpen;
    ${NOISE}
    void main(){
      vP=normalize(position);
      float swell=noise3(vP*2.6+vec3(0.,-uTime*.7,uTime*.3))-.5;
      vec3 p=position*(1.+swell*(.2+.16*uOpen));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      vN=normalMatrix*vP; vV=-mv.xyz; gl_Position=projectionMatrix*mv;
    }`,
  fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
    uniform float uTime,uCharge,uOpen,uPulse;
    ${NOISE}
    void main(){
      float t=uTime;
      vec3 q=vP*3.2+vec3(t*.12,-t*.34,t*.09);
      float cells=noise3(q+2.2*noise3(q*1.7+t*.2));
      float fine=noise3(vP*11.+vec3(0.,-t*.9,t*.2));
      float hot=smoothstep(.28,.86,cells*.74+fine*.34);
      float facing=clamp(dot(normalize(vN),normalize(vV)),0.,1.);
      float life=smoothstep(0.,.5,uCharge);
      // Spent, she is a coal: dark crust with a slow red breath in the cracks.
      float breath=.65+.35*sin(t*1.6);
      vec3 coal=mix(vec3(.05,.018,.02),vec3(1.5,.28,.05)*breath,pow(hot,2.4));
      vec3 fire=mix(vec3(1.7,.42,.05),vec3(2.7,1.3,.3),hot);
      fire=mix(fire,vec3(3.1,2.1,.95),pow(facing,2.6)*.5);
      vec3 c=mix(coal,fire,life)*(1.+.7*uOpen*life+.8*uPulse);
      gl_FragColor=vec4(min(c,vec3(9.)),1.);
    }`,
  toneMapped: false,
});

// Ember's light in the air: a soft bloom, slow uneven rays and a warm rim.
const auraMaterial = new THREE.ShaderMaterial({
  uniforms: ember,
  vertexShader: `varying vec2 vUv; uniform float uCharge,uOpen,uPulse;
    void main(){
      vUv=uv*2.-1.;
      float size=.17+.1*uCharge+.05*uOpen+.07*uPulse;
      vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
      mv.xy+=position.xy*size; gl_Position=projectionMatrix*mv;
    }`,
  fragmentShader: `varying vec2 vUv; uniform float uTime,uCharge,uOpen,uPulse;
    ${NOISE}
    void main(){
      float r=length(vUv); if(r>=1.) discard;
      vec2 d=vUv/max(r,.0001);
      float rays=noise3(vec3(d*2.6,uTime*.24))*noise3(vec3(d*6.,uTime*.4+4.));
      float edge=1.-smoothstep(.55,1.,r);
      float body=exp(-r*5.6)*.5+rays*exp(-r*3.)*.8;
      float life=.1+.9*smoothstep(0.,.75,uCharge);
      vec3 tint=mix(vec3(1.,.34,.08),vec3(1.,.66,.26),life);
      gl_FragColor=vec4(min(tint*body*edge*life*(1.+.6*uOpen+uPulse),vec3(4.)),1.);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});

// Blown glass: clear when you look through it, bright where it curves away.
const glassMaterial = new THREE.ShaderMaterial({
  uniforms: ember,
  vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.);
      vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
    uniform float uCharge,uPulse;
    ${NOISE}
    void main(){
      vec3 n=normalize(vN), v=normalize(vV);
      float rim=pow(1.-clamp(abs(dot(n,v)),0.,1.),2.6);
      float ripple=noise3(vP*vec3(46.,20.,46.));
      vec3 h=reflect(-v,n);
      // A tall window of sky caught on the shoulder, and a small one opposite.
      float pane=smoothstep(.1,.2,h.x+ripple*.07)*(1.-smoothstep(.42,.5,h.x+ripple*.07))
        *smoothstep(.3,.45,h.y)*(1.-smoothstep(.8,.9,h.y));
      float glint=pow(clamp(dot(h,normalize(vec3(-.55,.5,.67))),0.,1.),60.);
      vec3 c=mix(vec3(.5,.56,1.),vec3(1.4,.72,.24),.25+.75*uCharge)*rim*(.55+.4*ripple)
        +vec3(.72,.78,1.)*(pane*.22+glint*.9);
      gl_FragColor=vec4(min(c*(1.+.3*uPulse),vec3(3.)),1.);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const sparkMaterial = new THREE.ShaderMaterial({
  uniforms: ember,
  vertexShader: `attribute vec3 seed; varying float vA;
    uniform float uTime,uCharge,uOpen;
    void main(){
      float life=fract(uTime*(.16+.2*seed.x+.3*uOpen)+seed.y);
      float a=seed.z*6.283+uTime*(.5+seed.x)+life*2.4;
      float r=mix(.012,.05,seed.x)*(.6+.6*sin(life*3.14));
      vec3 p=vec3(cos(a)*r,mix(-.03,.075+.05*seed.x,life),sin(a)*r);
      vA=sin(life*3.14159)*step(seed.y*.92,uCharge+.06);
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((1.4+2.4*seed.x)/max(-mv.z,.1),1.5,9.);
    }`,
  fragmentShader: `varying float vA;
    void main(){ float d=length(gl_PointCoord-.5)*2.; float k=max(0.,1.-d);
      gl_FragColor=vec4(vec3(3.4,1.9,.55)*k*k*vA,1.); }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
});

const bright = 0xe0a24c,
  mid = 0xb87a35,
  aged = 0x6e4a2a;
/** Aged brass: darker low and in the seams, rubbed bright along the top. */
const patina = (low, high) => (_x, y) =>
  blend(aged, bright, THREE.MathUtils.clamp((y - low) / (high - low), 0, 1));

const mesh = (parts, material) => {
  const out = new THREE.Mesh(mergeGeometries(parts), material);
  for (const piece of parts) piece.dispose();
  return out;
};

/** One brass petal, hinged at the origin and curving up around the glass. */
function petalGeometry() {
  const across = 10,
    up = 16,
    xyz = [],
    index = [];
  for (let j = 0; j <= up; j++) {
    const t = j / up;
    // From under the globe up past its waist, ending in a soft point.
    const lat = -1.12 + t * 1.42;
    const width =
      0.5 * Math.pow(Math.sin(PI * Math.pow(0.1 + t * 0.9, 0.8)), 0.62);
    const radius = GLASS_R + 0.005 + 0.007 * Math.pow(t, 5);
    for (let i = 0; i <= across; i++) {
      const s = (i / across) * 2 - 1;
      const lon = s * width;
      // A raised vein down the middle, and edges that lift a little.
      const r = radius + 0.0022 * Math.exp(-s * s * 60) + 0.0016 * s * s;
      xyz.push(
        Math.sin(lon) * Math.cos(lat) * r,
        Math.sin(lat) * r,
        Math.cos(lon) * Math.cos(lat) * r,
      );
      if (j < up && i < across) {
        const a = j * (across + 1) + i,
          b = a + across + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return part(geometry, (_x, y) =>
    blend(aged, bright, THREE.MathUtils.smoothstep(y, -0.06, 0.02)),
  );
}

function buildStaff() {
  const staff = new THREE.Group();
  staff.add(
    mesh(
      [
        part(
          limb(
            [
              [0.19, -0.95, 0.2],
              [0.152, -0.5, 0.1],
              [0.13, -0.15, 0.035],
              [0.128, 0.06, 0.004],
            ],
            [0.0135, 0.0128, 0.0118, 0.0108],
            14,
            40,
          ),
          (x, y, z) =>
            blend(
              0x3a2419,
              0x8a5a36,
              0.5 + 0.5 * Math.sin(y * 31 + x * 90 + z * 60),
            ),
        ),
      ],
      wood,
    ),
  );
  const crook = [
    part(
      limb(
        [
          [0.128, 0.05, 0.004],
          [0.128, 0.13, 0.001],
          [0.104, 0.195, 0],
          [0.05, 0.216, 0],
          [0.008, 0.196, 0],
          [0, 0.166, 0],
          [0.012, 0.152, 0],
        ],
        [0.0096, 0.0086, 0.0076, 0.0066, 0.0056, 0.0045, 0.003],
        14,
        46,
      ),
      patina(0.05, 0.21),
    ),
    part(ball(0.0058, 12, 8), bright, { p: [0.014, 0.151, 0] }),
    // Collar where the wood meets the brass.
    part(drum(0.0142, 0.0152, 0.026, 20), mid, { p: [0.128, 0.052, 0.005] }),
    part(hoop(0.0148, 0.0024, 24), bright, {
      p: [0.128, 0.066, 0.004],
      r: [PI / 2, 0, 0],
    }),
    part(hoop(0.0156, 0.0026, 24), bright, {
      p: [0.128, 0.039, 0.006],
      r: [PI / 2, 0, 0],
    }),
  ];
  // A little sun worked into the bend, for every round that was walked.
  crook.push(part(ball(0.0085, 14, 10), bright, { p: [0.113, 0.176, 0.006] }));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    crook.push(
      part(new THREE.ConeGeometry(0.0022, 0.0085, 6), bright, {
        p: [0.113 + Math.cos(a) * 0.0135, 0.176 + Math.sin(a) * 0.0135, 0.006],
        r: [0, 0, a - PI / 2],
      }),
    );
  }
  staff.add(mesh(crook, brass));
  // Cord bound round the grip, in the lamplighters' orange.
  const cord = [];
  for (let i = 0; i < 15; i++)
    cord.push(
      part(hoop(0.0132, 0.0028, 18), i % 5 === 4 ? 0xf0b26a : 0xb2541f, {
        p: [0.1285 + i * 0.0003, 0.026 - i * 0.0054, 0.009 + i * 0.00095],
        r: [PI / 2 + 0.16, 0.06, 0],
      }),
    );
  cord.push(
    part(
      limb(
        [
          [0.14, -0.045, 0.026],
          [0.151, -0.075, 0.034],
          [0.147, -0.112, 0.032],
        ],
        [0.0026, 0.0024, 0.0042],
        8,
        12,
      ),
      0xb2541f,
    ),
  );
  staff.add(mesh(cord, wood));
  return staff;
}

function buildLamp() {
  const lamp = new THREE.Group();
  const y = -HOOK_Y;
  const cage = [
    part(hoop(0.0155, 0.0026, 24), bright, { p: [0, y + 0.147, 0] }),
    part(drum(0.0044, 0.0058, 0.014, 12), mid, { p: [0, y + 0.129, 0] }),
    // Roof: a bell of beaten brass with a rolled brim.
    part(
      turned(
        [
          [0.0055, 0.124],
          [0.0125, 0.117],
          [0.0165, 0.104],
          [0.0235, 0.092],
          [0.039, 0.081],
          [0.0535, 0.07],
        ].map(([r, h]) => [r, h + y]),
        40,
        30,
      ),
      patina(y + 0.066, y + 0.12),
    ),
    part(hoop(0.0535, 0.0026, 44), bright, {
      p: [0, y + 0.07, 0],
      r: [PI / 2, 0, 0],
    }),
    part(hoop(0.0178, 0.0019, 28), bright, {
      p: [0, y + 0.103, 0],
      r: [PI / 2, 0, 0],
    }),
    part(hoop(0.044, 0.0024, 40), mid, {
      p: [0, y + 0.058, 0],
      r: [PI / 2, 0, 0],
    }),
    // Foot: the pan Ember rests over, and a turned finial.
    part(
      turned(
        [
          [0.001, -0.098],
          [0.0052, -0.093],
          [0.0032, -0.087],
          [0.0105, -0.08],
          [0.0215, -0.074],
          [0.0325, -0.062],
          [0.034, -0.0545],
        ].map(([r, h]) => [r, h + y]),
        36,
        30,
      ),
      patina(y - 0.098, y - 0.05),
    ),
    part(hoop(0.034, 0.0023, 36), bright, {
      p: [0, y - 0.0545, 0],
      r: [PI / 2, 0, 0],
    }),
  ];
  // Small vents cut round the roof, read as studs at this size.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2;
    cage.push(
      part(ball(0.0021, 8, 6), bright, {
        p: [Math.sin(a) * 0.0425, y + 0.0805, Math.cos(a) * 0.0425],
      }),
    );
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + PI / 4;
    const at = (r, h) => [Math.sin(a) * r, h + y, Math.cos(a) * r];
    cage.push(
      part(
        limb(
          [
            at(0.034, -0.055),
            at(0.062, -0.034),
            at(0.0705, 0.004),
            at(0.062, 0.042),
            at(0.045, 0.063),
          ],
          [0.0019, 0.0017, 0.0016, 0.0017, 0.0019],
          8,
          20,
        ),
        mid,
      ),
    );
  }
  lamp.add(mesh(cage, brass));

  const heart = new THREE.Group();
  heart.position.y = y;
  const sun = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.0255, 5),
    sunMaterial,
  );
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), auraMaterial);
  const seeds = new Float32Array(SPARKS * 3);
  for (let i = 0; i < seeds.length; i++)
    seeds[i] = (Math.sin((i + 1) * 78.233) * 43758.5453) % 1;
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.abs(seeds[i]);
  const dust = new THREE.BufferGeometry();
  dust.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3),
  );
  dust.setAttribute("seed", new THREE.BufferAttribute(seeds, 3));
  const sparks = new THREE.Points(dust, sparkMaterial);
  const glass = new THREE.Mesh(
    turned(
      [
        [0.03, -0.054],
        [0.053, -0.034],
        [GLASS_R, 0],
        [0.055, 0.032],
        [0.041, 0.057],
      ],
      44,
      28,
    ),
    glassMaterial,
  );
  for (const piece of [aura, sparks]) piece.frustumCulled = false;
  sun.renderOrder = 1;
  glass.renderOrder = 2;
  sparks.renderOrder = 3;
  aura.renderOrder = 4;
  // Always lit, only ever dimmed: a changing light count would recompile.
  const light = new THREE.PointLight(0xffa04a, 0.1, 1.6, 2);
  heart.add(sun, glass, sparks, aura, light);

  const petals = [];
  const shape = petalGeometry();
  for (let i = 0; i < PETALS; i++) {
    const turn = new THREE.Group();
    turn.rotation.y = (i / PETALS) * PI * 2;
    const petal = new THREE.Mesh(shape, petalBrass);
    const hinge = new THREE.Group();
    hinge.position.set(0, -0.054, 0.031);
    petal.position.copy(hinge.position).negate();
    hinge.add(petal);
    turn.add(hinge);
    heart.add(turn);
    petals.push(hinge);
  }
  lamp.add(heart);
  return { lamp, heart, sun, light, petals };
}

/** Build the held lantern. `setOpen` and `setCharge` both run from 0 to 1. */
export function buildLantern() {
  const group = new THREE.Group();
  group.name = "Ember's lantern";
  const staff = buildStaff();
  const { lamp, heart, sun, light, petals } = buildLamp();
  lamp.position.y = HOOK_Y;
  group.add(staff, lamp);
  const muzzle = new THREE.Object3D();
  muzzle.position.z = -0.03;
  heart.add(muzzle);
  // The line the light is poured along; it stays with the staff, not the swing.
  const sight = new THREE.Object3D();
  group.add(sight);

  let charge = 1,
    shown = 1,
    open = 0;
  // The lamp hangs, so it lags the hand: two damped pendulums.
  const tilt = { x: 0, z: 0, vx: 0, vz: 0 };

  function reset() {
    tilt.x = tilt.z = tilt.vx = tilt.vz = 0;
    pulse = 0;
    shown = charge;
  }
  function pendulum(dt) {
    // Small fixed steps keep the swing the same at any frame rate.
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      tilt.vx += (-62 * tilt.x - 3.4 * tilt.vx) * h;
      tilt.vz += (-62 * tilt.z - 3.4 * tilt.vz) * h;
      tilt.x += tilt.vx * h;
      tilt.z += tilt.vz * h;
    }
    tilt.x = THREE.MathUtils.clamp(tilt.x, -0.42, 0.42);
    tilt.z = THREE.MathUtils.clamp(tilt.z, -0.42, 0.42);
  }
  return {
    group,
    muzzle,
    sight,
    reset,
    setOpen(value) {
      open = value;
    },
    setCharge(value) {
      charge = THREE.MathUtils.clamp(value, 0, 1);
    },
    /** Push the hanging lamp: sideways and fore-and-aft speed (rad/s). */
    swing(side, fore) {
      tilt.vz += side;
      tilt.vx += fore;
    },
    update(dt) {
      dt = Math.min(dt, 0.1);
      pendulum(dt);
      const time = (ember.uTime.value = (ember.uTime.value + dt) % 3600);
      lamp.rotation.set(
        tilt.x + Math.sin(time * 1.1) * 0.012,
        0,
        tilt.z + Math.sin(time * 1.45) * 0.018,
      );
      shown += (charge - shown) * (1 - Math.exp(-dt * 9));
      pulse *= Math.exp(-dt * 4.2);
      if (pulse < 0.002) pulse = 0;
      ember.uCharge.value = shown;
      ember.uOpen.value = open;
      ember.uPulse.value = pulse;
      const life = 0.14 + 0.86 * THREE.MathUtils.smoothstep(shown, 0, 0.7);
      const flicker =
        1 + 0.05 * Math.sin(time * 9.7) + 0.04 * Math.sin(time * 23.1);
      sun.scale.setScalar(
        (0.6 + 0.42 * shown) * (1 + 0.12 * open + 0.22 * pulse),
      );
      sun.rotation.y = time * 0.25;
      light.intensity = 0.052 * life * flicker * (1 + 0.8 * open + 1.3 * pulse);
      petals.forEach((petal, i) => {
        petal.rotation.x =
          0.1 +
          0.1 * shown +
          0.62 * open +
          0.2 * pulse +
          Math.sin(time * 1.3 + i * 0.9) * 0.012;
      });
    },
  };
}
on("kill", () => emberPulse(1));
