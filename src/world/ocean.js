import * as THREE from "three";
import { scene } from "../core/state.js";
import { airGLSL, airUniforms } from "./atmosphere.js";

// The isles float on an endless sea of clouds. The module keeps its old name and
// exports because the player, the creatures and the scenery all ask it where the
// ground ends.
export const shoreZ = (x) =>
  15.1 +
  Math.sin(x * 0.11) * 0.7 +
  Math.sin(x * 0.037 + 1.7) * 1.1 +
  Math.sin(x * 0.27 + 0.5) * 0.25;
export const seaZ = (x) => shoreZ(x) + 0.4; // gameplay boundary for standing in the clouds
export const inSea = (x, z) => z > seaZ(x);
const _q = (u) => (u <= 0 ? 0 : u < 1 ? u * u * 0.5 : u - 0.5);
export const bedY = (x, z) => Math.max(-1.45, -0.09 * _q(z - shoreZ(x) + 1.2));

/** Half the isle's width and the Z of its back edge (m). The ground stops here. */
export const ISLE_HALF_WIDTH = 66;
export const ISLE_BACK = -64;

const uTime = { value: 0 };
const uSwell = { value: 1 };

const cloudGLSL = `
${airGLSL}
uniform float uTime,uSwell;
float shoreZ(float x){return 15.1+sin(x*.11)*.7+sin(x*.037+1.7)*1.1+sin(x*.27+.5)*.25;}
float qr(float u){return u<=0.?0.:(u<1.?u*u*.5:u-.5);}
// x: distance out from the isle's edge. y: distance past the front shore.
vec2 shore(vec2 p){
  float front=p.y-shoreZ(p.x);
  float side=abs(p.x)-${(ISLE_HALF_WIDTH - 4.5).toFixed(1)}+sin(p.y*.13)*1.6+sin(p.y*.31+1.)*.7;
  float back=${(ISLE_BACK + 4.5).toFixed(1)}-p.y+sin(p.x*.12)*1.7+sin(p.x*.29)*.6;
  float m=max(side,back),k=clamp(.5+.5*(front-m)/7.,0.,1.);
  return vec2(mix(m,front,k)+7.*k*(1.-k),front);
}
// Rounded banks. Low, slow laps at the shore grow into towers far out.
float bank(vec2 p,float d){
  vec2 drift=vec2(.42,.16)*uTime;
  float a=texture2D(uNoise,(p+drift)*(1./236.)).r;
  float b=texture2D(uNoise,(mat2(.8,-.6,.6,.8)*p-drift*.7)*(1./83.)).r;
  float near=smoothstep(-1.,10.,d),mid=smoothstep(6.,52.,d),far=smoothstep(52.,190.,d);
  float h=-.17+.07*sin(uTime*.55+p.x*.09+p.y*.05);
  h+=near*(b-.42)*.9+mid*((b-.5)*1.5+(a-.55)*6.)*uSwell;
  h+=far*(a-.5)*9.*uSwell-mid*.35;
  return h;
}
`;

function cloudSea() {
  // Rings run from the horizon to the shore, so the index order paints the
  // farthest banks first and soft edges blend without sorting or depth.
  const rings = 84,
    spokes = 232,
    inner = 31,
    outer = 345;
  const position = new Float32Array((rings + 1) * spokes * 3),
    index = [];
  for (let i = 0; i <= rings; i++) {
    const r = inner * Math.pow(outer / inner, 1 - i / rings);
    for (let j = 0; j < spokes; j++) {
      const a = ((j + (i % 2) * 0.5) / spokes) * Math.PI * 2,
        k = (i * spokes + j) * 3;
      position[k] = Math.sin(a) * r * 1.28;
      position[k + 2] = -21 + Math.cos(a) * r;
      if (i === rings) continue;
      const p = i * spokes + j,
        q = i * spokes + ((j + 1) % spokes),
        s = p + spokes,
        t = q + spokes;
      if (i % 2) index.push(p, s, t, p, t, q);
      else index.push(p, s, q, q, s, t);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
    varying vec3 vWorld; varying vec2 vShore;
    ${cloudGLSL}
    void main(){
      vec3 p=position;
      vShore=shore(p.xz);
      p.y=bank(p.xz,vShore.x);
      vWorld=p;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec3 vWorld; varying vec2 vShore;
    ${cloudGLSL}
    void main(){
      float d=vShore.x;
      if(d<-2.6)discard;
      vec2 p=vWorld.xz;
      vec3 toEye=cameraPosition-vWorld;
      float dist=length(toEye);
      vec3 V=toEye/max(dist,1.e-3);
      // Finite differences widen with distance, which also calms the horizon.
      float e=.35+dist*.012;
      float h0=bank(p,d),hx=bank(p+vec2(e,0.),d),hz=bank(p+vec2(0.,e),d);
      vec2 slope=vec2(hx-h0,hz-h0)/e;
      vec2 drift=vec2(.62,.21)*uTime;
      float grain=smoothstep(75.,12.,dist);
      vec2 q=(p+drift)*(1./31.);
      float puff=mix(.5,texture2D(uNoise,q).b,.25+.75*grain);
      float size=mix(.55,1.9,smoothstep(3.,40.,d));
      if(uFine>.5){
        float px=texture2D(uNoise,q+vec2(.012,0.)).b,pz=texture2D(uNoise,q+vec2(0.,.012)).b;
        slope+=vec2(px-puff,pz-puff)*size*2.2*grain;
      }
      vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
      float ndv=clamp(dot(N,V),0.,1.);
      // Light reaches the crowns first. Hollows keep the color of the sky.
      float crown=clamp((h0+1.2)/(2.6+smoothstep(10.,150.,d)*13.),0.,1.);
      float wrap=clamp(dot(N,uSunDir)*.56+.44,0.,1.);
      float ahead=bank(p+uSunDir.xz*(2.+dist*.03),d)-h0;
      float open=1.-.55*smoothstep(.0,3.2+dist*.02,ahead);
      float light=wrap*wrap*(.38+.62*crown)*open*(.72+.5*puff);
      vec3 col=mix(uCloudShade,uCloudLit,clamp(light*1.35,0.,1.));
      col+=uCloudShade*.35*(N.y*.5+.5);
      // Looking toward the sun, light leaks through the thin rims.
      float toSun=max(dot(-V,uSunDir),0.);
      float thin=pow(1.-ndv,2.2)*(.35+.65*crown)+.12*puff;
      float s4=toSun*toSun*toSun*toSun;
      col+=uGlow*thin*(s4*s4*.62+pow(toSun,48.)*.8)*(.4+.6*uDay);
      col+=mix(vec3(.05,.42,.3),vec3(.18,.14,.42),puff)*uAurora*.09*N.y;
      // Far banks melt into the air behind them.
      vec3 away=normalize(vec3(-V.x,.012,-V.z));
      col=mix(col,openAir(away),1.-exp(-pow(dist*.0052,1.55)));
      // The hem thins to nothing over the sand and frays along every crest.
      float ground=-.09*qr(vShore.y+1.2)-max(0.,d-vShore.y>.5?(d-3.2)*3.:0.);
      float depth=vWorld.y-ground;
      float alpha=smoothstep(-.06,.62,depth+(puff-.5)*.42)*smoothstep(-2.6,.9,d+(puff-.5)*2.6);
      float fray=smoothstep(.0,.1,ndv+(puff-.42)*.12);
      alpha*=mix(1.,fray,smoothstep(1.,9.,d)*smoothstep(300.,120.,dist));
      if(any(isnan(col))||any(isinf(col)))col=uCloudShade;
      gl_FragColor=vec4(clamp(col,0.,24.),alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  Object.assign(material.uniforms, airUniforms, { uTime, uSwell });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Sea of clouds";
  mesh.frustumCulled = false;
  mesh.renderOrder = -4;
  mesh.userData.excludeFromAO = true;
  return mesh;
}

// Four cumulus heaps, sculpted once from nested spheres. RG: normal. B: how
// thick the cloud is toward the viewer. A: coverage. The shader lights them.
const HEAP_W = 256,
  HEAP_H = 144;
function bakeHeaps() {
  const width = HEAP_W * 2,
    height = HEAP_H * 2;
  const data = new Uint8Array(width * height * 4);
  let seed = 4411;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const unit = HEAP_W / 2;
  for (let cell = 0; cell < 4; cell++) {
    const depth = new Float32Array(HEAP_W * HEAP_H).fill(-9);
    const nx = new Float32Array(depth.length),
      ny = new Float32Array(depth.length),
      cover = new Float32Array(depth.length);
    // Units: half the cell's width. x runs -1..1, y starts at the flat base.
    function ball(cx, cy, cz, r, px, py) {
      const x0 = Math.max(0, Math.floor((cx - r + 1) * unit)),
        x1 = Math.min(HEAP_W - 1, Math.ceil((cx + r + 1) * unit));
      const y0 = Math.max(0, Math.floor((cy - r) * unit)),
        y1 = Math.min(HEAP_H - 1, Math.ceil((cy + r) * unit));
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const x = (i + 0.5) / unit - 1 - cx,
            y = (j + 0.5) / unit - cy;
          const rest = r * r - x * x - y * y;
          if (rest <= 0) continue;
          const k = j * HEAP_W + i;
          const edge = rest / (r * r);
          cover[k] = Math.max(cover[k], Math.min(1, edge * 3.2));
          const z = cz + Math.sqrt(rest);
          if (z < depth[k]) continue;
          depth[k] = z;
          // Lean each small bump toward the shape it sits on.
          nx[k] = 0.5 * (x / r) + 0.5 * px;
          ny[k] = 0.5 * (y / r) + 0.5 * py;
        }
    }
    const lobes = 6 + cell;
    for (let i = 0; i < lobes; i++) {
      const u = lobes > 1 ? i / (lobes - 1) : 0.5;
      const x = (u * 2 - 1) * 0.66 + (random() - 0.5) * 0.12;
      const swell = Math.cos((x - (cell - 1.5) * 0.13) * 1.75);
      const r = 0.13 + 0.17 * Math.max(0, swell) * (0.8 + 0.4 * random());
      const y = 0.06 + Math.max(0, swell) ** 2 * (0.22 + 0.24 * random());
      ball(x, y, 0, r, x * 0.7, 0.2);
      for (let c = 0; c < 26; c++) {
        const a = random() * Math.PI * 1.3 - 0.47,
          lift = random();
        const out = r * (0.62 + 0.4 * lift);
        const kr = r * (0.26 + 0.24 * random());
        const kx = x + Math.cos(a) * out,
          ky = y + Math.sin(a) * out;
        const kz = r * Math.sqrt(1 - Math.min(0.98, (out / r) ** 2 * 0.9));
        const dx = Math.cos(a) * 0.85,
          dy = Math.sin(a) * 0.85;
        if (ky - kr < -0.1 || Math.abs(kx) + kr > 0.97) continue;
        ball(kx, ky, kz * 0.7, kr, dx, dy);
        for (let g = 0; g < 6; g++) {
          const b = random() * 6.283,
            go = kr * (0.55 + 0.5 * random());
          const gx = kx + Math.cos(b) * go,
            gy = ky + Math.sin(b) * go,
            gr = kr * (0.24 + 0.26 * random());
          if (Math.abs(gx) + gr > 0.98) continue;
          ball(gx, gy, kz * 0.7 + kr * 0.55, gr, dx * 0.9, dy * 0.9);
        }
      }
    }
    const ox = (cell % 2) * HEAP_W,
      oy = (cell >> 1) * HEAP_H;
    for (let k = 0; k < depth.length; k++) {
      const i = ((oy + Math.floor(k / HEAP_W)) * width + ox + (k % HEAP_W)) * 4;
      const c = cover[k];
      data[i] = 127.5 + 127.5 * nx[k];
      data[i + 1] = 127.5 + 127.5 * ny[k];
      data[i + 2] = 255 * Math.min(1, Math.max(0, depth[k] * 2.2) * c);
      data[i + 3] = 255 * c;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function banks() {
  let seed = 7717;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const list = [];
  function put(x, z, w, sink, shape) {
    list.push({ x, z, w, sink, shape, far: Math.hypot(x, z + 10) });
  }
  // Three depths: low puffs near the shore, swelling banks, and far towers.
  for (let i = 0; i < 58; i++) {
    const x = (i / 57 - 0.5) * 172 + (random() - 0.5) * 5;
    put(
      x,
      shoreZ(x) + 9 + 22 * random() ** 1.3,
      6 + 7 * random(),
      0.3,
      random(),
    );
  }
  for (let i = 0; i < 88; i++) {
    const a = i * 2.39996,
      r = 66 + 92 * random();
    const x = Math.sin(a) * r * 1.1,
      z = Math.cos(a) * r - 12;
    if (Math.abs(x) < 74 && z > -70 && z < 34) continue;
    put(x, z, 15 + r * 0.1 + 12 * random(), 0.24, random());
  }
  for (let i = 0; i < 38; i++) {
    const a = i * 2.39996 + 0.7,
      r = 180 + 90 * random();
    // Keep the horizon low under the sun.
    const open = Math.cos(a) > 0.86 ? 0.55 : 1;
    put(
      Math.sin(a) * r,
      Math.cos(a) * r,
      (52 + 62 * random()) * open,
      0.2,
      random(),
    );
  }
  // Painted back to front from the isle, so no per-frame sort is needed.
  list.sort((p, q) => q.far - p.far);
  const place = new Float32Array(list.length * 4),
    kind = new Float32Array(list.length * 2);
  list.forEach((b, i) => {
    place.set([b.x, b.z, b.w, b.sink], i * 4);
    kind.set([Math.floor(b.shape * 4), b.shape * 97], i * 2);
  });
  // A heap never fills the top corners of its cell, so the card leaves them out.
  const quad = new THREE.ShapeGeometry(
    new THREE.Shape(
      [
        [0, 0],
        [1, 0],
        [1, 0.5],
        [0.78, 1],
        [0.22, 1],
        [0, 0.5],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    ),
  ).translate(-0.5, 0, 0);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  geometry.setAttribute("aPlace", new THREE.InstancedBufferAttribute(place, 4));
  geometry.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 2));
  geometry.instanceCount = list.length;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
    attribute vec4 aPlace; attribute vec2 aKind;
    varying vec2 vUv; varying vec2 vHeap; varying vec3 vWorld; varying vec3 vRight; varying float vSeed; varying float vNear; varying float vSize;
    ${cloudGLSL}
    void main(){
      float s=aKind.y;
      vec2 at=aPlace.xy+vec2(sin(uTime*.021+s)*5.,cos(uTime*.017+s*1.3)*2.2)*(.4+aPlace.z*.03);
      vec2 toEye=cameraPosition.xz-at;
      float dist=length(toEye);
      toEye/=max(dist,.001);
      vRight=vec3(toEye.y,0.,-toEye.x);
      float breath=1.+.05*sin(uTime*.11+s*2.);
      float w=aPlace.z,h=w*.5625*breath*uSwell;
      float flip=fract(s*3.7)>.5?-1.:1.;
      float base=bank(at,shore(at).x)-h*aPlace.w;
      vec3 p=vec3(at.x,base+position.y*h,at.y)+vRight*position.x*w;
      vWorld=p;vSize=w;vSeed=s;vUv=uv;
      vHeap=(vec2(flip>0.?uv.x:1.-uv.x,uv.y)*vec2(.984,.972)+vec2(.008,.014)+vec2(mod(aKind.x,2.),floor(aKind.x*.5)))*.5;
      vRight*=flip;
      vNear=smoothstep(4.,13.,dist);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    uniform sampler2D uHeaps;
    varying vec2 vUv; varying vec2 vHeap; varying vec3 vWorld; varying vec3 vRight; varying float vSeed; varying float vNear; varying float vSize;
    ${cloudGLSL}
    void main(){
      vec2 warp=vec2(0.);
      float n=.5;
      if(uFine>.5){
        vec2 q=vUv*vec2(.55,.31)*(.7+vSize*.012)+vSeed;
        vec2 puff=texture2D(uNoise,q+uTime*.0016).br;
        n=puff.x;
        warp=(puff-.5)*.016;
      }
      vec4 heap=texture2D(uHeaps,vHeap+warp);
      float floorFade=smoothstep(.03,.3,vUv.y+(n-.5)*.2);
      float alpha=smoothstep(.12,.82,heap.a+(n-.5)*.42)*floorFade*vNear;
      if(alpha<.006)discard;
      vec3 V=normalize(cameraPosition-vWorld);
      vec3 out3=normalize(vec3(V.x,0.,V.z));
      vec2 nn=(heap.rg*2.-1.)*(1.+(n-.5)*.7);
      vec3 N=normalize(vRight*nn.x+vec3(0.,nn.y,0.)+out3*sqrt(max(.04,1.-dot(nn,nn))));
      float thick=heap.b;
      float height=vUv.y;
      // Sun behind the bank: shade the face, light the crowns and thin rims.
      float wrap=clamp(dot(N,uSunDir)*.6+.42,0.,1.);
      float top=smoothstep(.02,.72,height);
      float light=wrap*(.42+.58*top)+.2*top*N.y;
      vec3 col=mix(uCloudShade,uCloudLit,clamp(light*light*1.5,0.,1.));
      col+=uMid*.24*max(N.y,0.)*(1.-.4*uDay);
      float toSun=max(dot(-V,uSunDir),0.);
      float s2=toSun*toSun,s8=s2*s2*s2*s2;
      float thin=pow(1.-thick,2.)*(.4+.6*top);
      col+=uGlow*thin*(s2*s2*.16+s8*s8*.95)*(.35+.65*uDay);
      col+=mix(vec3(.05,.42,.3),vec3(.18,.14,.42),height)*uAurora*.11*max(N.y,0.);
      float dist=distance(cameraPosition,vWorld);
      vec3 away=normalize(vec3(-V.x,.03+height*.05,-V.z));
      col=mix(col,openAir(away),(1.-exp(-pow(dist*.0041,1.7)))*.9);
      if(any(isnan(col))||any(isinf(col)))col=uCloudShade;
      gl_FragColor=vec4(clamp(col,0.,24.),alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  Object.assign(material.uniforms, airUniforms, {
    uTime,
    uSwell,
    uHeaps: { value: bakeHeaps() },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Cloud banks";
  mesh.frustumCulled = false;
  mesh.renderOrder = -3.5;
  mesh.userData.excludeFromAO = true;
  return mesh;
}

// Loose wisps curl over the shoreline and slide along it.
function wisps() {
  const count = 74;
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) {
    const n = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    seeds[i] = n - Math.floor(n);
  }
  geometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
    attribute vec4 aSeed; varying vec2 vUv; varying vec4 vSeed; varying vec3 vWorld; varying float vFade;
    ${cloudGLSL}
    void main(){
      float x=mod(aSeed.x*140.+uTime*(.3+aSeed.y*.45),140.)-70.;
      float z=shoreZ(x)-1.1+aSeed.z*aSeed.z*26.;
      float breath=sin(uTime*(.16+.12*aSeed.w)+aSeed.y*40.);
      z-=breath*.8;
      vec2 size=vec2(5.+8.*aSeed.w,1.+1.7*aSeed.y)*(1.+aSeed.z*.9);
      vec3 c=vec3(x,-.05+size.y*.3-.03*max(0.,z-14.),z);
      vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
      vWorld=c+right*position.x*size.x+vec3(0.,position.y*size.y,0.);
      vUv=uv;vSeed=aSeed;
      float dist=distance(cameraPosition,c);
      vFade=smoothstep(2.5,8.,dist)*smoothstep(0.,7.,70.-abs(x))*(.6+.4*breath);
      gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
    }`,
    fragmentShader: `
    varying vec2 vUv; varying vec4 vSeed; varying vec3 vWorld; varying float vFade;
    ${cloudGLSL}
    void main(){
      vec2 q=vUv*2.-1.;
      float n=texture2D(uNoise,vUv*vec2(.42,.16)+vSeed.xy+vec2(uTime*.006,-uTime*.004)).r;
      float m=texture2D(uNoise,vUv*vec2(.9,.3)+vSeed.zw-vec2(uTime*.011,0.)).b;
      float body=1.-dot(q*vec2(1.,.92),q*vec2(1.,.92));
      float a=smoothstep(.1,.9,body*.95+(n*.7+m*.4-.66)*1.25)*smoothstep(0.,.35,body);
      a*=smoothstep(-.02,.34,vWorld.y+.1*vSeed.x)*vFade*.52;
      if(a<.004)discard;
      vec3 V=normalize(cameraPosition-vWorld);
      float toSun=max(dot(-V,uSunDir),0.);
      vec3 col=mix(uCloudShade,uCloudLit,.3+.5*vUv.y+.25*n);
      col+=uGlow*pow(toSun,9.)*(1.-a)*.5*(.4+.6*uDay);
      gl_FragColor=vec4(min(col,vec3(24.)),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  Object.assign(material.uniforms, airUniforms, { uTime, uSwell });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Shore wisps";
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  mesh.userData.excludeFromAO = true;
  return mesh;
}

export function setOceanPalette(index) {
  uSwell.value = [1, 0.82, 1.12][index];
}
export function initOcean() {
  scene.add(cloudSea(), banks(), wisps());
}
export function updateOcean(t) {
  uTime.value = t;
}
