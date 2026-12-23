import * as THREE from "three";
import { scene, player } from "../core/state.js";
import { loadHDR, trackAssetTask } from "../core/assets.js";
import { quality } from "../core/quality.js";
import {
  air,
  airGLSL,
  airUniforms,
  ambience,
  setAir,
  updateAir,
} from "./atmosphere.js";

export const sun = new THREE.DirectionalLight(0xfff4e4, 3.4);
export const sunDirection = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3();
const lightUp = new THREE.Vector3();
const center = new THREE.Vector3();
const shadowSpan = 70;

// The stolen sun is an eclipse: a dark disc inside a pale crown of light. As the
// light comes home the disc slides away, through a crescent, to a full sun.
const SUN_RADIUS = 0.066;
const skyShader = `
uniform sampler2D panorama;
uniform mat3 rotation;
varying vec3 vDir;
${airGLSL}
float starfield(vec3 d,float scale,float keep){
  vec3 p=d*scale,cell=floor(p);
  vec3 h=fract(sin(vec3(dot(cell,vec3(12.99,78.23,37.72)),dot(cell,vec3(39.35,11.14,83.16)),dot(cell,vec3(73.16,52.24,9.15))))*4375.85);
  float r=length(fract(p)-.25-.5*h);
  float twinkle=.72+.28*sin(uAirTime*(1.2+h.y*2.6)+h.z*40.);
  return smoothstep(.17,.02,r)*step(keep,h.x)*twinkle*(.35+h.z*h.z*1.4);
}
vec3 aurora(vec3 d){
  // Curtains hang from folds that wander along the dome.
  float h=d.y;
  float phase=d.x*3.1+d.z*1.7;
  vec3 sum=vec3(0.);
  for(int i=0;i<2;i++){
    float k=float(i);
    float drift=uAirTime*(.05+.02*k);
    float n=textureLod(uNoise,vec2(phase*.045+drift*.12+k*.37,.21+k*.4),0.).g;
    float hem=.2+.2*k+.34*(n-.5)+.05*sin(phase*2.3+drift*5.+k*2.);
    float edge=h-hem;
    float curtain=smoothstep(-.012,.05,edge)*exp(-max(edge,0.)*(5.6-k*1.5));
    // Most of the dome has no curtain. Leave before the finer lookups there.
    if(curtain<.004)continue;
    float pleat=textureLod(uNoise,vec2(phase*.42+drift*.4+n*.5,h*.05+k*.3),0.).g;
    float rays=smoothstep(.22,.74,pleat);
    float glow=smoothstep(.28,.66,textureLod(uNoise,vec2(phase*.11-drift*.2,k*.23),0.).g);
    vec3 tone=mix(vec3(.05,1.,.55),vec3(.34,.3,1.05),smoothstep(.02,.3,edge));
    tone=mix(tone,vec3(.95,.24,.62),.55*smoothstep(.2,.46,edge));
    sum+=tone*curtain*(.25+.95*rays)*(.25+glow)*(1.-.35*k);
  }
  return sum;
}
void main(){
  vec3 d=vDir*inversesqrt(max(dot(vDir,vDir),1.e-8));
  vec3 col=openAir(d);
  float up=smoothstep(-.02,.22,d.y);
  float dark=1.-smoothstep(.1,uArena==2?1.35:.72,uDay);
  if(dark>.004&&d.y>-.03){
    // A river of light crosses the sky, thick with small stars.
    vec3 pole=normalize(vec3(.62,.5,-.36));
    float across=dot(d,pole);
    vec2 flow=vec2(atan(d.z,d.x)*.62,across);
    float dust=texture2D(uNoise,flow*vec2(.33,.8)).g;
    float vein=texture2D(uNoise,flow*vec2(.9,2.1)+.3).g;
    float river=exp(-across*across*17.)*smoothstep(.2,.78,dust);
    col+=dark*up*river*mix(vec3(.05,.085,.2),vec3(.2,.13,.25),vein)*(.5+vein);
    col-=col*dark*up*.5*exp(-across*across*90.)*smoothstep(.5,.7,vein);
    float s=starfield(d,68.,.86)+starfield(d,128.,.8-.35*river)*.6;
    col+=vec3(.8,.9,1.12)*s*dark*up*1.5;
  }
  if(uAurora>0.&&d.y>.02)col+=aurora(d)*uAurora*smoothstep(.02,.16,d.y);
  // Photographed cumulus, lit again for this arena and hour.
  vec3 p=rotation*d;
  float longitude=dot(p.xz,p.xz)>1.e-12?atan(p.z,p.x):0.;
  vec2 uv=vec2(longitude*.15915494,asin(clamp(p.y,-1.,1.))*.31830989)+.5;
  vec3 photo=min(texture2D(panorama,uv).rgb,vec3(3.));
  float mass=smoothstep(.3,1.05,dot(photo,vec3(.25,.6,.15)))*smoothstep(.02,.2,d.y);
  float bright=smoothstep(.5,1.7,dot(photo,vec3(.3,.5,.2)));
  float toSun=max(dot(d,uSunDir),0.);
  vec3 lit=mix(mix(uCloudShade,uMid,.6),uCloudLit*.82,bright);
  lit+=uGlow*pow(toSun,14.)*.5*(1.-mass*.55);
  col=mix(col,lit,mass*(uArena==2?.4:.78));
  // Sun, eclipse and crown, in the tangent plane of the sun.
  if(toSun>.78){
    vec3 sx=normalize(cross(vec3(0.,1.,0.),uSunDir)),sy=cross(uSunDir,sx);
    vec2 q=vec2(dot(d,sx),dot(d,sy))/${SUN_RADIUS};
    float r=length(q);
    float disc=1.-smoothstep(.975,1.012,r);
    vec2 away=vec2(-.72,.7)*2.25*smoothstep(.06,1.,uDay);
    float shade=1.-smoothstep(1.,1.05,length(q-away));
    float a=atan(q.y,q.x);
    float streak=texture2D(uNoise,vec2(a*.4775,uAirTime*.004)).g*.6+texture2D(uNoise,vec2(a*1.2732,.4-uAirTime*.006)).g*.4;
    float out1=max(r-1.,0.);
    float crown=exp(-out1*2.6)*.95+exp(-out1*.62)*(.03+.5*pow(streak,3.2));
    // Once part of the sun is free, only that side keeps its crown.
    float freed=smoothstep(.04,.34,uDay);
    crown*=mix(1.,smoothstep(-.2,1.1,dot(q,-normalize(away+vec2(1.e-4)))),freed);
    float night=1.-.88*smoothstep(.15,.9,uDay);
    vec3 open=col;
    vec3 behind=col+uGlow*crown*night*1.25;
    col=mix(col,behind,step(.98,r));
    vec3 face=uGlow*4.2+vec3(2.6)*uDay;
    face*=.86+.14*sqrt(max(0.,1.-r*r));
    // The bite in a half-freed sun shows the sky behind it.
    vec3 hollow=mix(uZenith*.35+uGlow*.012,open,smoothstep(.24,.56,uDay));
    col=mix(col,mix(face,max(hollow,vec3(0.)),shade),disc);
  }
  // Break up banding in the darkest gradients.
  col*=1.+(texture2D(uNoise,gl_FragCoord.xy*(1./256.)).a-.5)*.035;
  if(any(isnan(col))||any(isinf(col)))col=vec3(0.);
  gl_FragColor=vec4(clamp(col,0.,64.),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function initPanorama(texture) {
  // Sample the panorama directly instead of allocating another 6-face
  // half-float cube map. The PMREM is only needed for surface reflections.
  const rotation = new THREE.Matrix4()
    .makeRotationFromEuler(scene.backgroundRotation)
    .invert();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader: skyShader,
  });
  Object.assign(material.uniforms, airUniforms, {
    panorama: { value: texture },
    rotation: { value: new THREE.Matrix3().setFromMatrix4(rotation) },
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  sky.userData.excludeFromAO = true;
  scene.add(sky);
}

export function setLighting(index) {
  setAir(index);
  if (!scene.fog) return;
  sunDirection.copy(air.uSunDir.value);
  right.crossVectors(up, sunDirection).normalize();
  lightUp.crossVectors(sunDirection, right).normalize();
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
    }
  }
  direction.divideScalar(weight).normalize();
  return { direction, peak };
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
      const { direction, peak } = analyzeSky(environment);
      // Facing +Z, screen-right is -X. The photograph only supplies cloud shapes
      // and reflections. Its own sun is clipped and stays out of the way.
      const rotation = -Math.PI / 4 - Math.atan2(direction.x, direction.z);
      scene.backgroundRotation.set(0, rotation, 0);
      scene.environmentRotation.copy(scene.backgroundRotation);
      initPanorama(background);
      environment.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const lighting = pmrem.fromEquirectangular(environment);
      scene.environment = lighting.texture;
      environment.dispose();
      pmrem.dispose();
      scene.fog = new THREE.FogExp2();
      scene.userData.lighting = { hdriPeak: peak };
      setLighting(air.uArena.value);
    })(),
  );
}

export function updateSky(dt = 0) {
  updateAir(dt);
  air.uFine.value = quality.tier === "low" ? 0 : 1;
  if (!sunDirection.lengthSq()) return;
  sun.color.copy(air.uSunLight.value);
  sun.intensity = ambience.sun;
  scene.environmentIntensity = ambience.environment;
  scene.fog.color.copy(ambience.fog);
  scene.fog.density = ambience.density;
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
