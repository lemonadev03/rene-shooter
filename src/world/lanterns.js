import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { scene } from "../core/state.js";
import { shoreZ } from "./ocean.js";
import { airGLSL, airUniforms } from "./atmosphere.js";

// Paper lanterns: a row on posts along the shore, and a slow drift of loose ones
// over the clouds. Shape, halo and the pool of light on the sand are three
// instanced draws that share one set of positions, animated on the GPU.
const POSTS = [-46, -31, -11, 11, 22.5, 31, 46];
const DRIFTING = 64;

const placement = `
attribute vec4 aHome; attribute vec2 aKind;
vec3 lanternPlace(){
  vec3 p=aHome.xyz;
  float s=aHome.w*6.283;
  // Loose lanterns wander. Hung ones only sway a little.
  float loose=aKind.x;
  p.x+=loose*(sin(uAirTime*.07+s)*5.+sin(uAirTime*.19+s*3.)*1.2)+(1.-loose)*sin(uAirTime*1.1+s)*.045;
  p.y+=loose*sin(uAirTime*.31+s*2.)*.9;
  p.z+=loose*cos(uAirTime*.09+s*1.7)*3.;
  return p;
}
float flame(){return .86+.09*sin(uAirTime*7.3+aHome.w*50.)+.05*sin(uAirTime*12.7+aHome.w*90.);}
`;

function instanced(source, homes, kinds) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = source.index;
  for (const name of Object.keys(source.attributes))
    geometry.setAttribute(name, source.attributes[name]);
  geometry.setAttribute("aHome", homes);
  geometry.setAttribute("aKind", kinds);
  geometry.instanceCount = homes.count;
  return geometry;
}

export function initLanterns() {
  const count = POSTS.length + DRIFTING;
  const home = new Float32Array(count * 4),
    kind = new Float32Array(count * 2);
  const fraction = (n) => n - Math.floor(n);
  const noise = (i, k) => fraction(Math.sin(i * 91.7 + k * 47.3) * 9341.71);
  const posts = [];
  for (let i = 0; i < count; i++) {
    if (i < POSTS.length) {
      const x = POSTS[i],
        z = shoreZ(x) - 1.1;
      const lean = i % 2 ? 1 : -1;
      home.set([x + lean * 0.62, 2.62, z, noise(i, 0)], i * 4);
      kind.set([0, 1], i * 2);
      posts.push(
        new THREE.CylinderGeometry(0.045, 0.075, 3.3, 7)
          .toNonIndexed()
          .translate(x, 1.55, z),
        new THREE.BoxGeometry(0.86, 0.055, 0.055)
          .toNonIndexed()
          .translate(x + lean * 0.32, 3.1, z),
      );
      continue;
    }
    // Fill the view over the clouds, thinning out with height and distance.
    const a = (noise(i, 1) - 0.5) * 3.5,
      far = 34 + 92 * noise(i, 2) ** 1.4;
    home.set(
      [
        Math.sin(a) * far,
        4.5 + 27 * noise(i, 3) ** 1.6 + far * 0.05,
        Math.cos(a) * far + 6,
        noise(i, 0),
      ],
      i * 4,
    );
    kind.set([1, 1.1 + noise(i, 4) * 1.2], i * 2);
  }
  const homes = new THREE.InstancedBufferAttribute(home, 4),
    kinds = new THREE.InstancedBufferAttribute(kind, 2);

  const wood = new THREE.Mesh(
    mergeGeometries(posts),
    new THREE.MeshStandardMaterial({ color: 0x4a3528, roughness: 0.85 }),
  );
  wood.castShadow = true;
  scene.add(wood);

  const profile = [
    [0.09, -0.3],
    [0.17, -0.27],
    [0.25, -0.12],
    [0.27, 0.04],
    [0.22, 0.2],
    [0.12, 0.3],
    [0.08, 0.31],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const paper = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
    ${airGLSL}
    ${placement}
    varying vec3 vLocal; varying float vFlame;
    void main(){
      vLocal=position;vFlame=flame();
      vec3 p=lanternPlace()+position*aKind.y;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    ${airGLSL}
    varying vec3 vLocal; varying float vFlame;
    void main(){
      float y=vLocal.y;
      float heart=exp(-pow((y+.09)*4.6,2.));
      float rib=smoothstep(.82,1.,abs(sin(y*31.)));
      float cap=smoothstep(.25,.27,abs(y+.005));
      vec3 col=mix(vec3(1.,.36,.09),vec3(1.,.72,.34),heart)*(.7+2.3*heart)*(.75+1.7*uLamp)*vFlame;
      col*=1.-rib*.3;
      col=mix(col,vec3(.09,.05,.035)*(.4+uDay),cap);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const halo = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
    ${airGLSL}
    ${placement}
    varying vec2 vUv; varying float vGlow;
    void main(){
      vUv=uv*2.-1.;
      vec3 p=lanternPlace();
      float size=aKind.y*(aKind.x>.5?2.3:2.9);
      vGlow=flame()*uLamp*(aKind.x>.5?.34:.42);
      vec4 v=viewMatrix*vec4(p,1.);
      v.xy+=position.xy*size;
      gl_Position=projectionMatrix*v;
    }`,
    fragmentShader: `
    varying vec2 vUv; varying float vGlow;
    void main(){
      float r=length(vUv);
      float a=pow(max(0.,1.-r),2.6);
      gl_FragColor=vec4(vec3(1.,.5,.17)*a*vGlow,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const pool = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
    ${airGLSL}
    ${placement}
    varying vec2 vUv; varying float vGlow;
    void main(){
      vUv=uv*2.-1.;
      vGlow=flame()*uLamp*uLamp*.34;
      vec3 p=lanternPlace();
      p=vec3(p.x+position.x*9.5,.035-.03*max(0.,position.y),p.z-position.y*9.5-1.2);
      gl_Position=aKind.x>.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec2 vUv; varying float vGlow;
    void main(){
      float r=length(vUv);
      float a=1./(1.+14.*r*r)-.066;
      gl_FragColor=vec4(vec3(1.,.47,.15)*max(a,0.)*vGlow,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const quad = new THREE.PlaneGeometry(1, 1);
  for (const [name, source, material, order] of [
    ["Lanterns", new THREE.LatheGeometry(profile, 10), paper, 0],
    ["Lantern pools", quad, pool, -1],
    ["Lantern halos", quad, halo, 2],
  ]) {
    Object.assign(material.uniforms, airUniforms);
    const mesh = new THREE.Mesh(instanced(source, homes, kinds), material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.userData.excludeFromAO = true;
    scene.add(mesh);
  }
  initMotes();
}

// Dust and fireflies in a box that follows the camera and wraps at its walls.
function initMotes() {
  const count = 240;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) {
    const n = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
    seeds[i] = n - Math.floor(n);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
    ${airGLSL}
    varying vec3 vTone;
    void main(){
      vec3 box=vec3(30.,9.,30.),s=position*6.283;
      vec3 drift=vec3(.3,.07,.12)*uAirTime+vec3(sin(uAirTime*.4+s.y),sin(uAirTime*.5+s.z)*.6,cos(uAirTime*.33+s.x))*.7;
      vec3 p=position*box+drift;
      vec3 origin=cameraPosition-box*.5;
      p=origin+mod(p-origin,box);
      p.y=mix(p.y,.25+fract(position.y*7.)*4.6,.7);
      float dist=distance(p,cameraPosition);
      float blink=pow(.5+.5*sin(uAirTime*(.7+position.x)+s.z*4.),3.);
      vec3 dir=normalize(p-cameraPosition);
      float sunward=pow(max(dot(dir,uSunDir),0.),4.);
      vTone=mix(vec3(1.,.66,.26)*blink*.95+vec3(.12,.2,.38)*.3,uGlow*(.05+.5*sunward),uDay);
      vTone*=smoothstep(1.2,3.5,dist)*smoothstep(15.,10.,dist);
      vec4 v=viewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*v;
      gl_PointSize=clamp(projectionMatrix[1][1]*26./max(-v.z,.5)*(.6+position.z),1.5,14.);
    }`,
    fragmentShader: `
    varying vec3 vTone;
    void main(){
      float r=length(gl_PointCoord*2.-1.);
      gl_FragColor=vec4(vTone*pow(max(0.,1.-r),2.),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  Object.assign(material.uniforms, airUniforms);
  const motes = new THREE.Points(geometry, material);
  motes.name = "Motes";
  motes.frustumCulled = false;
  motes.renderOrder = 3;
  motes.userData.excludeFromAO = true;
  scene.add(motes);
}
