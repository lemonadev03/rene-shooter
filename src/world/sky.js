import * as THREE from "three";
import { scene, player } from "../core/state.js";
import { loadHDR, trackAssetTask } from "../core/assets.js";
import { quality } from "../core/quality.js";

export const sun = new THREE.DirectionalLight(0xfff4e4, 3.4);
export const sunDirection = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3();
const lightUp = new THREE.Vector3();
const center = new THREE.Vector3();
const shadowSpan = 70;

// Both the horizon and its reflection use the same cloud radiance, sun
// position and grade. Keep the original HDR for daylight and IBL throughout.
export const skyGrade = `
vec3 gradeSky(vec3 radiance, vec3 direction, vec3 sunDir, int arena, float time) {
  if (arena == 0) {
    float cloud = smoothstep(.43,1.35,dot(radiance,vec3(.25,.6,.15)));
    return mix(radiance*vec3(.58,.94,1.32),radiance*.96,cloud);
  }
  bool night = arena == 2;
  float height = max(0., direction.y);
  vec3 horizon = night ? vec3(.94,.048,.45) : vec3(2.9,.57,.14);
  vec3 upper = night ? vec3(.009,.012,.11) : vec3(.075,.13,.49);
  float clouds = smoothstep(.21,.94,dot(radiance,vec3(.25,.6,.15)));
  vec3 tint = mix(upper,horizon,exp(-height*5.7));
  tint += clouds*(night ? vec3(.049,.014,.08) : vec3(.95,.27,.19));
  float angle = distance(direction,sunDir);
  if (!night) {
    tint += vec3(1.,.16,.13)*exp(-abs(.26-height)*7.);
    tint += vec3(3.,1.45,.35)*(exp(-angle*7.)+3.*(1.-smoothstep(.069,.072,angle)));
    return tint;
  }

  // Folded ribbons follow a continuous path around the dome, with a sharp
  // lower edge, fine vertical pleats and a soft plume above each fold.
  float phase=direction.x*5.1+direction.z*3.6;
  float drift=time*.22;
  float fold=phase+sin(drift+phase*1.39)*.4;
  float edge=height-(.39+.095*sin(fold+drift)+.046*sin(fold*2.4-drift));
  float ribbon=smoothstep(-.024,.015,edge)*exp(-max(0.,edge)*10.);
  float rays=.74+.15*sin(phase*54.+drift)+.11*sin(phase*111.-drift*3.);
  tint += mix(vec3(.19,.045,.73),vec3(.015,.94,.83),.5+.5*sin(fold*1.7))
    *ribbon*rays*(.8+.2*sin(fold*4.));
  tint += vec3(.18,.47,1.12)*exp(-angle*11.);
  // A distant, ringed moon. Coordinates are in the moon's tangent plane.
  // Draw the rear half of the rings behind the disc and the near half over it.
  if (angle < .20) {
    vec3 right=vec3(.93478,0.,-.35522);
    vec3 up=cross(sunDir,right);
    vec2 p=vec2(dot(direction,right),dot(direction,up))/.076;
    vec2 q=mat2(.951,.309,-.309,.951)*p;
    float d=length(p);
    float z=sqrt(max(0.,1.-d*d));
    float light=clamp(-p.x*.48+p.y*.72+z*.38,0.,1.);
    vec3 surface=mix(vec3(.038,.11,.44),vec3(.46,1.44,2.52),light);
    surface+=vec3(.26,.48,.57)*smoothstep(.75,1.,d);
    tint=mix(tint,surface,1.-smoothstep(.968,1.,d));
    float band=length(q*vec2(1.,4.7));
    float rings=smoothstep(1.26,1.33,band)*(1.-smoothstep(1.79,1.86,band))
       +smoothstep(1.94,1.98,band)*(1.-smoothstep(2.04,2.1,band));
    if (d>.99||q.y<0.) tint+=rings*vec3(1.6,.89,2.1);
  }
  return tint;
}
`;

const daylight = new THREE.Vector3();
const daylightHorizon = new THREE.Color();
const arena = { value: 0 };
const skyTime = { value: 0 };

function initPanorama(texture) {
  // Sample the panorama directly instead of allocating another 6-face
  // half-float cube map. The PMREM is only needed for surface reflections.
  const rotation = new THREE.Matrix4()
    .makeRotationFromEuler(scene.backgroundRotation)
    .invert();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      panorama: { value: texture },
      rotation: { value: new THREE.Matrix3().setFromMatrix4(rotation) },
      sunDir: { value: sunDirection },
      arena,
      skyTime,
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform mat3 rotation;
      uniform vec3 sunDir;
      uniform int arena;
      uniform float skyTime;
      varying vec3 vDir;
      ${skyGrade}
      void main() {
        vec3 dir=vDir*inversesqrt(max(dot(vDir,vDir),1.e-8));
        vec3 p=rotation*dir;
        float longitude=dot(p.xz,p.xz)>1.e-12 ? atan(p.z,p.x) : 0.;
        vec2 uv=vec2(longitude*.15915494,asin(clamp(p.y,-1.,1.))*.31830989)+.5;
        vec3 col=gradeSky(texture2D(panorama,uv).rgb,dir,sunDir,arena,skyTime);
        if(arena==2 && dir.y>.05) {
          vec2 cell=uv*vec2(265.,136.);
          float star=fract(sin(dot(floor(cell),vec2(13.1,71.77)))*4937.37);
          float point=1.-smoothstep(.04,.13,length(fract(cell)-.5));
          col+=vec3(.74,.9,1.)*point*step(.94,star)*smoothstep(.05,.3,dir.y);
        }
        if(any(isnan(col)) || any(isinf(col))) col=vec3(0.);
        gl_FragColor=vec4(clamp(col,0.,64.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  sky.userData.excludeFromAO = true;
  scene.add(sky);
}

export function setLighting(index) {
  arena.value = index;
  if (!scene.fog) return;
  if (index === 0) sunDirection.copy(daylight);
  else if (index === 1) sunDirection.set(0.19, 0.205, 1).normalize();
  else sunDirection.set(0.38, 0.32, 1).normalize();
  right.crossVectors(up, sunDirection).normalize();
  lightUp.crossVectors(sunDirection, right).normalize();
  sun.color.set([0xfff4e4, 0xffaa68, 0xa292ff][index]);
  sun.intensity = [3.4, 5.2, 2.4][index];
  scene.environmentIntensity = [0.3, 0.23, 0.14][index];
  if (index === 0) scene.fog.color.copy(daylightHorizon);
  else scene.fog.color.set(index === 1 ? 0xffb87e : 0xa649c8);
  scene.fog.density = [0.0018, 0.006, 0.005][index];
  Object.assign(scene.userData.lighting, {
    sunDirection: sunDirection.toArray(),
    sunElevation: THREE.MathUtils.radToDeg(Math.asin(sunDirection.y)),
    sunAzimuth: THREE.MathUtils.radToDeg(
      Math.atan2(sunDirection.x, sunDirection.z),
    ),
  });
  updateSky();
}

function analyzeSky(texture) {
  const { data, width, height } = texture.image;
  const read =
    texture.type === THREE.HalfFloatType
      ? THREE.DataUtils.fromHalfFloat
      : (v) => v;
  const luminance = (i) =>
    0.2126 * read(data[i]) +
    0.7152 * read(data[i + 1]) +
    0.0722 * read(data[i + 2]);
  let peak = 0;
  for (let i = 0; i < width * Math.floor(height / 2) * 4; i += 4)
    peak = Math.max(peak, luminance(i));
  const direction = new THREE.Vector3();
  let weight = 0;
  const horizon = new THREE.Color(0, 0, 0);
  let horizonSamples = 0;
  for (let y = 0; y < height / 2; y++) {
    const elevation = (0.5 - (y + 0.5) / height) * Math.PI;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const l = luminance(i);
      if (l > peak * 0.35) {
        const azimuth = ((x + 0.5) / width - 0.5) * Math.PI * 2;
        direction.x += Math.cos(elevation) * Math.cos(azimuth) * l;
        direction.y += Math.sin(elevation) * l;
        direction.z += Math.cos(elevation) * Math.sin(azimuth) * l;
        weight += l;
      }
      if (y >= height * 0.48 && l < 2) {
        horizon.r += read(data[i]);
        horizon.g += read(data[i + 1]);
        horizon.b += read(data[i + 2]);
        horizonSamples++;
      }
    }
  }
  direction.divideScalar(weight).normalize();
  horizon.multiplyScalar(1 / horizonSamples);
  return { direction, horizon, peak };
}

export function configureShadows() {
  const size = quality.shadowSize;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.needsUpdate = true;
  }
  // Maintain a ~6 cm soft penumbra across shadow resolutions.
  sun.shadow.radius = (size * 0.06) / shadowSpan;
}

export function initSky(renderer) {
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -35,
    right: 35,
    top: 35,
    bottom: -35,
    near: 0.5,
    far: 180,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.000035;
  sun.shadow.normalBias = 0.018;
  scene.add(sun, sun.target);
  configureShadows();
  return trackAssetTask(
    "sky-lighting",
    (async () => {
      const [background, environment] = await Promise.all([
        loadHDR(
          new URL(
            "../../assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr",
            import.meta.url,
          ).href,
        ),
        loadHDR(
          new URL(
            "../../assets/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr",
            import.meta.url,
          ).href,
        ),
      ]);
      const { direction, horizon, peak } = analyzeSky(environment);
      // Facing +Z, screen-right is -X. Preserve the photograph's level horizon and 47.91° sun.
      const rotation = -Math.PI / 4 - Math.atan2(direction.x, direction.z);
      scene.backgroundRotation.set(0, rotation, 0);
      scene.environmentRotation.copy(scene.backgroundRotation);
      daylight.copy(direction).applyEuler(scene.backgroundRotation);
      initPanorama(background);
      environment.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const lighting = pmrem.fromEquirectangular(environment);
      scene.environment = lighting.texture;
      environment.dispose();
      pmrem.dispose();
      daylightHorizon.copy(horizon).multiplyScalar(0.9);
      scene.fog = new THREE.FogExp2();
      scene.userData.lighting = { hdriPeak: peak };
      setLighting(arena.value);
    })(),
  );
}

export function updateSky(dt = 0) {
  skyTime.value += dt;
  if (!sunDirection.lengthSq()) return;
  center.set(player.pos.x, 0, player.pos.z);
  const texel = shadowSpan / sun.shadow.mapSize.x;
  const x = center.dot(right),
    y = center.dot(lightUp);
  center.addScaledVector(right, Math.round(x / texel) * texel - x);
  center.addScaledVector(lightUp, Math.round(y / texel) * texel - y);
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(sunDirection, 90);
  sun.target.updateMatrixWorld();
}
