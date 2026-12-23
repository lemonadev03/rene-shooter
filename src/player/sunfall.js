import * as THREE from "three";
import { on, emit } from "../core/events.js";
import { $ } from "../core/utils.js";
import { player, state, scene, enemies, camera, look } from "../core/state.js";
import {
  SUN_CAP,
  SUN_KILL,
  SUN_AIR,
  SUN_RADIUS,
  SUN_DAMAGE,
  SHATTER_RADIUS,
} from "../config/arcade.js";
import { damageEnemy } from "../enemies/monsters.js";
import { updateHealthBar } from "../enemies/monsterModel.js";
import { playCue } from "../core/audio.js";
import { spawnP } from "../vfx/particles.js";
import { screenFX } from "../vfx/screen.js";
import { reducedMotion as reduce } from "../core/settings.js";

const stage = new THREE.Group();
const sun = new THREE.Group();
const rings = new THREE.Group();
const point = new THREE.Vector3(),
  axis = new THREE.Vector3(),
  impact = new THREE.Vector3();
const tau = 2 * Math.PI;
const label = $("combatText"),
  meter = $("sunfall");
let age = -1,
  tracked,
  fade = 0,
  shown = -1,
  igniting = false;
const windup = 1.1,
  duration = 2.25;
function ring(radius, width, material) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius - width, radius, 72),
    material,
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
const gold = new THREE.MeshBasicMaterial({
  color: new THREE.Color(4, 1.6, 0.14),
  side: THREE.DoubleSide,
  transparent: true,
  depthWrite: false,
});
const fire = new THREE.MeshBasicMaterial({
  color: new THREE.Color(3, 0.4, 0.02),
  side: THREE.DoubleSide,
  transparent: true,
  depthWrite: false,
});
const halo = ring(1, 0.072, gold),
  pulse = ring(1, 0.035, fire);
const column = new THREE.Mesh(
  new THREE.CylinderGeometry(0.8, 0.23, 42, 20, 1, true),
  gold,
);
const rays = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), gold, 32);
const spark = new THREE.Object3D();
const core = new THREE.Mesh(
  new THREE.SphereGeometry(1, 36, 24),
  new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: `varying vec3 p;varying vec3 n;
 void main(){p=position;n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 p;varying vec3 n;uniform float t;
 void main(){
 vec3 q=p*5.;
 float v=sin(q.y+1.2*sin(q.z*2.+t)+sin(q.x*2.4-t))+.53*sin(q.x*3.4+q.z+sin(q.y*3.5-t)+t);
 float rim=pow(clamp(1.-abs(n.z),0.,1.),2.);
 vec3 color=mix(vec3(2.8,.14,.006),vec3(5.,2.8,.52),smoothstep(-.95,1.15,v))+rim*vec3(3.,3.,2.);
 gl_FragColor=vec4(clamp(color,vec3(0.),vec3(10.)),1.);
 }`,
  }),
);
export function initSunfall() {
  stage.name = "Sunfall";
  sun.add(core);
  for (let i = 0; i < 3; i++) {
    const band = ring(
      1.18 + i * 0.19,
      0.028 + i * 0.015,
      i === 1 ? fire : gold,
    );
    band.rotation.set(1 + i * 1.1, i, 0.6 * i);
    sun.add(band);
  }
  rings.add(halo, pulse);
  stage.add(sun, rings, column, rays);
  rays.frustumCulled = false;
  rays.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(stage);
  resetSunfall();
  on("kill", () => {
    if (state.mode !== "play") return;
    state.peak = Math.max(state.peak, state.combo);
    if (igniting) return;
    const air = !player.onGround;
    if (air) state.aerial++;
    const before = state.sun;
    state.sun = Math.min(SUN_CAP, state.sun + (air ? SUN_AIR : SUN_KILL));
    if (before < SUN_CAP && state.sun === SUN_CAP) {
      playCue("full");
      notice(
        matchMedia("(pointer: coarse)").matches
          ? "Sunfall ready"
          : "V   /   Sunfall ready",
      );
    } else if (air) notice("Freed in midair  +" + SUN_AIR + "%");
  });
  addEventListener("keydown", (e) => {
    if (e.code === "KeyV" && !e.repeat && !e.metaKey && !e.altKey && !e.ctrlKey)
      cast();
  });
  meter.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    cast();
  });
  meter.addEventListener("click", (e) => {
    if (!e.detail) cast();
  });
}
function notice(message) {
  label.textContent = message;
  fade = 1.18;
}
function paint() {
  const amount = Math.floor(state.sun);
  if (amount === shown) return;
  shown = amount;
  meter.style.setProperty("--fill", amount + "%");
  meter.querySelector("b").textContent =
    amount === SUN_CAP ? "Ready" : amount + "%";
  meter.classList.toggle("charged", amount === SUN_CAP);
}
export function resetSunfall() {
  age = -1;
  stage.visible = igniting = false;
  tracked = null;
  fade = 0;
  label.textContent = "";
  shown = -1;
  paint();
}
function cast() {
  if (state.mode !== "play" || state.game === "rush" || age >= 0) return;
  if (state.sun < SUN_CAP) {
    notice("Free creatures in midair to charge Sunfall faster");
    return;
  }
  let best = -Infinity;
  camera.getWorldDirection(axis);
  for (const e of enemies) {
    if (e.dead) continue;
    point.copy(e.pos);
    point.y += e.s;
    point.sub(camera.position);
    const dist = point.length();
    const value = point.dot(axis) / Math.max(0.01, dist) - dist * 0.002;
    if (value > best) {
      tracked = e;
      best = value;
    }
  }
  if (!tracked || best < 0.12) {
    tracked = null;
    notice("Face a target for Sunfall");
    return;
  }
  state.sun = 0;
  stage.visible = true;
  column.visible = rays.visible = false;
  sun.visible = true;
  age = 0;
  player.vy = 16;
  player.onGround = false;
  player.jumps = 1;
  player.hurtCd = Math.max(player.hurtCd, windup + 0.24);
  stage.position.copy(tracked.pos);
  playCue("sunrise");
  screenFX("jump");
  notice("Sunfall");
  animate(0);
  paint();
}
function hit(e, damage, color) {
  impact.copy(e.pos);
  impact.y += e.s;
  damageEnemy(e, damage, impact);
  updateHealthBar(e);
  emit("hit", { pos: impact, dmg: damage, enemy: e, killed: !!e.dead });
  if (e.dead) emit("kill", { pos: impact, enemy: e });
  spawnP(impact, 30, color, 5, 0.7, -6, 4);
}
function detonate() {
  tracked = null;
  playCue("sunfall");
  screenFX("nova");
  state.shake = Math.max(state.shake, 0.68);
  spawnP(stage.position, 110, 0xffce4f, 13, 1.1, -10, 10);
  spawnP(stage.position, 65, 0xff6525, 9, 0.9, -6, 8);
  igniting = true;
  const kills = state.kills;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (
      e.dead ||
      Math.hypot(e.pos.x - stage.position.x, e.pos.z - stage.position.z) >
        SUN_RADIUS
    )
      continue;
    hit(e, SUN_DAMAGE, 0xffb626);
    if (state.mode !== "play") break;
  }
  igniting = false;
  if (state.kills > kills) notice("Sunfall  ×" + (state.kills - kills));
}
function animate(dt) {
  const prev = age;
  age += dt;
  if (age >= duration) {
    stage.visible = false;
    age = -1;
    return;
  }
  if (tracked && !tracked.dead) stage.position.copy(tracked.pos);
  if (prev < windup && age >= windup) detonate();
  if (age < 0) return;
  const travel = Math.min(1, age / windup);
  const t = Math.max(0, (age - windup) / (duration - windup));
  if (!reduce.matches && tracked && dt > 0) {
    const horizontal = Math.hypot(
      stage.position.x - player.pos.x,
      stage.position.z - player.pos.z,
    );
    const pitch = Math.atan2(
      stage.position.y + tracked.s - camera.position.y,
      horizontal,
    );
    look.pitch += (pitch - look.pitch) * Math.min(1, dt * 6);
  }
  sun.position.y = 1.3 + 9 * (1 - travel ** 4);
  sun.rotation.y = age * 2.3;
  sun.rotation.z = age * 1.8;
  sun.scale.setScalar((0.36 + travel * 2.2) * (1 - t));
  core.material.uniforms.t.value = age * 4;
  gold.opacity = Math.min(1, (1 - t) * 2);
  fire.opacity = 1 - t;
  rings.position.y = 0.16;
  const r = t > 0 ? 2 + SUN_RADIUS * (1 - (1 - t) ** 3) : 5 - travel * 2;
  halo.scale.setScalar(r);
  pulse.scale.setScalar(r * (0.74 + 0.05 * Math.sin(age * 12)));
  column.visible = rays.visible = t > 0;
  if (!t) return;
  column.position.y = 20;
  column.scale.setScalar(1);
  column.scale.x = column.scale.z = 3.8 * (1 - t) ** 3;
  for (let i = 0; i < rays.count; i++) {
    const a = (i * tau) / rays.count;
    const u = 3 + (i % 5) * 1.5;
    const length = (1 - (1 - t) ** 2) * u;
    spark.position.set(
      Math.cos(a) * length,
      1 + Math.sin(t * Math.PI) * (1 + (i % 7)),
      Math.sin(a) * length,
    );
    spark.scale.set(0.085 * (1 - t), 0.7 * (1 - t), 0.085 * (1 - t));
    spark.rotation.set(t * 3, a, t * 2 + i);
    spark.updateMatrix();
    rays.setMatrixAt(i, spark.matrix);
  }
  rays.instanceMatrix.needsUpdate = true;
}
export function updateSunfall(dt) {
  if (state.mode !== "play") return;
  if (fade > 0 && (fade -= dt) <= 0) label.textContent = "";
  if (state.stasis > 0 && player.dashTime > 0) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (
        e.dead ||
        e.shattered ||
        e.pos.distanceTo(player.pos) > SHATTER_RADIUS + e.s * 0.5
      )
        continue;
      e.shattered = true;
      hit(e, e.boss ? 95 : 240, 0x7fffff);
      playCue("shatter");
      notice("Shatter");
      if (state.mode !== "play") return;
    }
  }
  if (state.stasis === 0)
    for (const e of enemies) if (e.shattered) e.shattered = false;
  if (age >= 0) animate(dt);
  paint();
}
