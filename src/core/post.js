import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { scene, camera, state } from "./state.js";
import { vmScene, vmCamera } from "../weapons/viewmodel.js";
import { quality } from "./quality.js";
import { ambience, air } from "../world/atmosphere.js";
import { sunDirection } from "../world/sky.js";

// Light pouring past whatever stands in front of the sun. The bright air near it
// is copied at quarter size, smeared away from the sun twice, and added back.
// Costs nothing while the sun is behind the player.
class SunShafts extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    const options = { type: THREE.HalfFloatType, depthBuffer: false };
    this.a = new THREE.WebGLRenderTarget(1, 1, options);
    this.b = new THREE.WebGLRenderTarget(1, 1, options);
    this.sun = new THREE.Vector4();
    this.point = new THREE.Vector3();
    const vertexShader =
      "varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
    const uniforms = {
      tDiffuse: { value: null },
      uSun: { value: this.sun },
      uReach: { value: 1 },
    };
    this.gather = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        depthTest: false,
        depthWrite: false,
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 uSun; varying vec2 vUv;
        void main(){
          vec2 p=(vUv-uSun.xy)*vec2(uSun.z,1.);
          vec3 c=min(texture2D(tDiffuse,vUv).rgb,vec3(2.6));
          float l=max(c.r,max(c.g,c.b));
          c*=smoothstep(.9,2.4,l)*exp(-dot(p,p)*7.);
          if(any(isnan(c)))c=vec3(0.);
          gl_FragColor=vec4(c,1.);
        }`,
      }),
    );
    this.smear = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        depthTest: false,
        depthWrite: false,
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 uSun; uniform float uReach; varying vec2 vUv;
        void main(){
          vec2 stride=(uSun.xy-vUv)*uReach/7.;
          vec3 c=vec3(0.); float w=1.,total=0.;
          for(int i=0;i<7;i++){c+=texture2D(tDiffuse,vUv+stride*float(i)).rgb*w;total+=w;w*=.9;}
          gl_FragColor=vec4(c/total,1.);
        }`,
      }),
    );
    this.add = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 uSun; varying vec2 vUv;
        void main(){gl_FragColor=vec4(min(texture2D(tDiffuse,vUv).rgb*uSun.w,vec3(8.)),1.);}`,
      }),
    );
    this.uniforms = uniforms;
  }
  setSize(width, height) {
    const w = Math.max(1, Math.round(width / 4)),
      h = Math.max(1, Math.round(height / 4));
    this.a.setSize(w, h);
    this.b.setSize(w, h);
    this.sun.z = width / height;
  }
  render(renderer, _writeBuffer, readBuffer) {
    const p = this.point
      .copy(sunDirection)
      .transformDirection(camera.matrixWorldInverse);
    const ahead = -p.z;
    const strength = Math.max(
      0,
      0.45 * ambience.shafts * THREE.MathUtils.smoothstep(ahead, 0.2, 0.62) -
        0.045,
    );
    // The warm-up frames always draw it, so its programs exist before play.
    if (strength === 0 && !quality.warmingUp) return;
    p.applyMatrix4(camera.projectionMatrix);
    this.sun.x = ahead > 0.05 ? p.x * 0.5 + 0.5 : 0.5;
    this.sun.y = ahead > 0.05 ? p.y * 0.5 + 0.5 : 0.5;
    this.sun.w = strength;
    const { uniforms } = this;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.a);
    uniforms.tDiffuse.value = readBuffer.texture;
    this.gather.render(renderer);
    renderer.setRenderTarget(this.b);
    uniforms.tDiffuse.value = this.a.texture;
    uniforms.uReach.value = 0.24;
    this.smear.render(renderer);
    renderer.setRenderTarget(this.a);
    uniforms.tDiffuse.value = this.b.texture;
    uniforms.uReach.value = 0.92;
    this.smear.render(renderer);
    renderer.setRenderTarget(readBuffer);
    uniforms.tDiffuse.value = this.a.texture;
    this.add.render(renderer);
    renderer.autoClear = autoClear;
  }
}
// The calibration frames draw the weapon so its programs compile and its cost is
// measured, but they also reach the canvas behind the title. A zero-size scissor
// keeps the draws and drops every pixel.
class ViewmodelPass extends RenderPass {
  hidden = false;
  render(renderer, writeBuffer, readBuffer, ...args) {
    if (!this.hidden) {
      super.render(renderer, writeBuffer, readBuffer, ...args);
      return;
    }
    readBuffer.scissorTest = true;
    readBuffer.scissor.set(0, 0, 0, 0);
    try {
      super.render(renderer, writeBuffer, readBuffer, ...args);
    } finally {
      readBuffer.scissorTest = false;
    }
  }
}
class ScaledAO extends GTAOPass {
  setSize(width, height) {
    const scale = quality.tier === "ultra" ? 0.67 : 0.5;
    super.setSize(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
  }
  render(renderer, ...args) {
    // The world's RenderPass already refreshed the single sun shadow map this frame.
    const autoUpdate = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    // The G-buffer override materials ignore alphaTest, so alpha-card foliage
    // would occlude as solid quads and smear dark halos over the sky. Meshes
    // that opt out keep their real shadows from the world's RenderPass.
    const excluded = [];
    scene.traverse((object) => {
      if (object.userData.excludeFromAO && object.visible) {
        object.visible = false;
        excluded.push(object);
      }
    });
    try {
      super.render(renderer, ...args);
    } finally {
      for (const object of excluded) object.visible = true;
      renderer.shadowMap.autoUpdate = autoUpdate;
    }
  }
}
class ScaledBloom extends UnrealBloomPass {
  setSize(width, height) {
    super.setSize(
      Math.max(1, Math.round(width * quality.bloomScale)),
      Math.max(1, Math.round(height * quality.bloomScale)),
    );
  }
}

export function createPost(renderer) {
  const target = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
    type: THREE.HalfFloatType,
  });
  target.texture.name = "World HDR";
  const composer = new EffectComposer(renderer, target);
  const world = new RenderPass(scene, camera);
  composer.addPass(world);
  const ao = new ScaledAO(scene, camera);
  ao.blendIntensity = 0.45;
  ao.updateGtaoMaterial({
    radius: 0.55,
    thickness: 0.8,
    distanceExponent: 2,
    distanceFallOff: 0.8,
    samples: 8,
  });
  ao.updatePdMaterial({ samples: 8, radius: 6 });
  composer.addPass(ao);
  const shafts = new SunShafts();
  composer.addPass(shafts);
  const viewmodel = new ViewmodelPass(vmScene, vmCamera);
  viewmodel.clear = false;
  viewmodel.clearDepth = true;
  composer.addPass(viewmodel);
  const bloom = new ScaledBloom(new THREE.Vector2(256, 256), 0.11, 0.5, 1.0);
  composer.addPass(bloom);
  // Tone curve, arena tint, contrast and vignette in one full-screen draw.
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uExposure: { value: 0.65 },
      uShadowTint: { value: ambience.shadowTint },
      uHighTint: { value: ambience.highTint },
      uSaturation: { value: 1 },
      uDay: air.uDay,
    },
    vertexShader:
      "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uExposure,uSaturation,uDay; uniform vec3 uShadowTint,uHighTint; varying vec2 vUv;
      vec3 film(vec3 c){
        // ACES as three.js fits it: exposure over .6, input, curve, output.
        c*=uExposure/.6;
        c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;
        c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);
      }
      void main(){
        vec4 source=texture2D(tDiffuse,vUv);
        vec3 c=film(max(source.rgb,0.));
        c=mix(c*12.92,pow(c,vec3(1./2.4))*1.055-.055,step(vec3(.0031308),c));
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(l),c,uSaturation);
        c*=mix(uShadowTint,uHighTint,smoothstep(.12,.72,l));
        // Soft S-curve about middle gray.
        c=clamp(c,0.,1.);
        c=mix(c,c*c*(3.-2.*c),.16);
        vec2 p=(vUv-.5)*2.;
        c*=1.-mix(.2,.12,uDay)*smoothstep(.3,1.9,dot(p,p));
        gl_FragColor=vec4(clamp(c,0.,1.),source.a);
      }`,
  });
  // ShaderPass clones its uniforms; hold the shared ones by reference again.
  Object.assign(grade.uniforms, {
    uShadowTint: { value: ambience.shadowTint },
    uHighTint: { value: ambience.highTint },
    uDay: air.uDay,
  });
  composer.addPass(grade);
  const smaa = new SMAAPass();
  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(smaa);
  composer.addPass(fxaa);
  // The weapon's own fill light follows the hour, so it never glows at night.
  const fills = [];
  vmScene.traverse((light) => {
    if (light.isHemisphereLight) fills.push([light, light.intensity]);
  });
  const environmentRotation = new THREE.Quaternion();
  const worldRotation = new THREE.Quaternion();
  function resize(width, height, scale) {
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    ao.enabled = quality.gtao;
    shafts.enabled = quality.tier !== "low";
    smaa.enabled = quality.tier !== "low";
    fxaa.enabled = quality.tier === "low";
    composer.setSize(w, h);
    fxaa.uniforms.resolution.value.set(1 / w, 1 / h);
  }
  function render(dt) {
    viewmodel.enabled =
      (state.mode === "play" && state.game !== "rush") || quality.warmingUp;
    viewmodel.hidden = state.mode !== "play";
    grade.uniforms.uExposure.value = renderer.toneMappingExposure;
    grade.uniforms.uSaturation.value = ambience.saturation;
    for (const [light, base] of fills)
      light.intensity = base * (0.16 + 0.7 * air.uDay.value);
    // The weapon lives in camera space; rotate its IBL back into that same space.
    environmentRotation.copy(camera.quaternion).invert();
    worldRotation.setFromEuler(scene.environmentRotation);
    vmScene.environmentRotation.setFromQuaternion(
      environmentRotation.multiply(worldRotation),
    );
    composer.render(dt);
  }
  async function warmVariants() {
    // Only the GTAO pass draws the normal G-buffer; low and medium never do.
    if (!ao.enabled) return;
    const target = renderer.getRenderTarget();
    const materials = [];
    // compileAsync does not honor scene.overrideMaterial. Give it the actual
    // G-buffer material for every mesh so geometry/order cannot hide a variant.
    scene.traverse((object) => {
      if (!object.isMesh) return;
      materials.push([object, object.material]);
      object.material = ao.normalMaterial;
    });
    try {
      renderer.setRenderTarget(ao.normalRenderTarget);
      await renderer.compileAsync(scene, camera);
    } finally {
      for (const [object, material] of materials) object.material = material;
      ao.normalMaterial.needsUpdate = true;
      renderer.setRenderTarget(target);
    }
  }
  return { composer, resize, render, warmVariants };
}
