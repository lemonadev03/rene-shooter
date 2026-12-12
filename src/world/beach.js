import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, rand, V3, mat, box, cyl, sph } from "../core/utils.js";
import { scene, balls, player, PLAYER_R, colliders } from "../core/state.js";
import { buildArenas } from "./arenas.js";
import { resetPools } from "./pools.js";
import { setLighting } from "./sky.js";
import { seaZ, bedY, setOceanPalette } from "./ocean.js";
import {
  addCircle,
  addSeg,
  addBox,
  resolveCollision,
} from "../core/collision.js";
import { createBeachMaterials, updateSandQuality } from "./beach-materials.js";
import { initScatter, updateScatterQuality } from "./scatter.js";
import { mergeStaticChildren } from "./staticBatch.js";
import { createPalmBatch, updatePalms } from "./palms.js";
import { PIER } from "./pier.js";

export { PIER };
let bonfireFlames = [];
let arenas, activeArena;
const resortBalls = [];
export function setArena(index) {
  const next = arenas[index];
  if (activeArena !== next) {
    if (activeArena) {
      scene.remove(activeArena.group);
      // Scatter may asynchronously append or remove rock footprints. Only
      // unregister the exact solids owned by the outgoing map.
      for (const solid of activeArena.solids) {
        const i = colliders.indexOf(solid);
        if (i >= 0) colliders.splice(i, 1);
      }
    }
    activeArena = next;
    scene.add(next.group);
    colliders.push(...next.solids);
    balls.length = 0;
    if (index === 0) balls.push(...resortBalls);
  }
  for (const ball of balls) {
    ball.m.position.copy(ball.home);
    ball.m.rotation.set(0, 0, 0);
    ball.vx = ball.vz = 0;
  }
  resetPools(index);
  setLighting(index);
  setOceanPalette(index);
}

// Curved valances use the same pole and footprint as the old cone. Separate
// panels give the alternating fabric colours sharp boundaries in one draw.
function parasol(color) {
  const geometry = new THREE.BufferGeometry();
  const xyz = [],
    colors = [];
  const dye = new THREE.Color(color),
    canvas = new THREE.Color(0xfff5d8);
  function vertex(point, tint) {
    xyz.push(...point);
    colors.push(tint.r, tint.g, tint.b);
  }
  function rim(i, h) {
    const a = (i * Math.PI) / 10;
    return [1.9 * Math.sin(a), -0.325 - h, 1.9 * Math.cos(a)];
  }
  for (let j = 0; j < 20; j++) {
    const tint = j % 4 < 2 ? dye : canvas;
    const a = rim(j, 0),
      b = rim(j + 1, 0),
      c = rim(j, 0.07 + (j % 2) * 0.18),
      d = rim(j + 1, 0.07 + ((j + 1) % 2) * 0.18);
    for (const point of [[0, 0.325, 0], a, b, a, c, b, b, c, d])
      vertex(point, tint);
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function initBeach() {
  const surfaces = createBeachMaterials();
  initScatter();
  // shoreline: gently wobbly, and the seabed is a real slope that dips under the water. Mirrored in the water shader.
  // dry sand (flat) up to z=9, then the sloped shore/seabed mesh takes over
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 70, 170, 1),
    surfaces.sand,
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, 0, -26);
  sand.receiveShadow = true;
  scene.add(sand);
  {
    const bedMesh = (Z0, Z1, NX, NZ, material, tinted) => {
      const geo = new THREE.PlaneGeometry(340, Z1 - Z0, NX, NZ);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, (Z0 + Z1) / 2);
      const pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++)
        pa.setY(i, bedY(pa.getX(i), pa.getZ(i)));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, material);
      m.receiveShadow = tinted;
      scene.add(m);
      return m;
    };
    bedMesh(9, 26, 170, 34, surfaces.sand, true);
    bedMesh(
      26,
      122,
      40,
      22,
      new THREE.MeshBasicMaterial({ color: 0x8fae9c }),
      false,
    );
  } // Beyond z=26, nearly opaque deep water hides the bed's surface detail.
  // The same world-space sand covers low dunes; scanned plants live in scatter.js.
  for (let i = 0; i < 9; i++) {
    const d = sph(
      rand(4, 8),
      surfaces.sand,
      -55 + i * 13 + rand(-2, 2),
      -1.5,
      -46 + rand(-2, 2),
    );
    d.scale.y = 0.38;
    d.castShadow = false;
    d.receiveShadow = true;
    scene.add(d);
  }
  // geyser vents on the shore — where the water monsters bubble up from
  bonfireFlames = []; // animated geyser jets
  function bonfire(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    scene.add(g);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.28),
        mat(0x8d99ae, 0.9),
      );
      s.position.set(Math.cos(a) * 1.05, 0.14, Math.sin(a) * 1.05);
      s.castShadow = true;
      g.add(s);
    }
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 22),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.15,
        transparent: true,
        opacity: 0.92,
        emissive: 0x0369a1,
        emissiveIntensity: 0.4,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.06;
    g.add(pool);
    const fm = [
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        transparent: true,
        opacity: 0.75,
      }),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x7dd3fc,
        emissiveIntensity: 0.8,
        roughness: 0.2,
        transparent: true,
        opacity: 0.65,
      }),
    ];
    const flames = [];
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, rand(1.1, 1.6), 8),
        fm[i % 2],
      );
      f.position.set(rand(-0.25, 0.25), 0.8, rand(-0.25, 0.25));
      g.add(f);
      flames.push(f);
      bonfireFlames.push({ f, ph: rand(0, 6) });
    }
    addCircle(x, z, 1.25, 0.55); // ring of rocks around the vent
    mergeStaticChildren(g, [pool, ...flames]);
  }
  [-36, -18, -2, 18, 36].forEach((x) => bonfire(x, 11.5));
  // wooden pier reaching into the sea (east side): one continuous deck on stilts, so you can walk underneath it between the posts

  {
    const g = new THREE.Group();
    g.position.set(PIER.x, 0, PIER.z);
    const wm = surfaces.wood;
    const deck = box(PIER.w, 0.2, PIER.len, surfaces.deck, 0, 2.52, 0);
    g.add(deck); // planks (one textured slab: cheap to draw)
    // merged wood parts (few draw calls, same look)
    const merge = (parts) => {
      const ms = new THREE.Mesh(mergeGeometries(parts), wm);
      ms.castShadow = true;
      ms.receiveShadow = true;
      return ms;
    };
    const bx = (w, h, d, x, y, z) =>
      new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const under = [
      ...[-1.25, 1.25].map((px) => bx(0.2, 0.26, PIER.len, px, 2.3, 0)),
    ]; // stringers under the planks
    const rails = [];
    [-1.72, 1.72].forEach((px) => {
      rails.push(
        bx(0.1, 0.08, PIER.len, px, 3.58, 0),
        bx(0.06, 0.06, PIER.len, px, 3.1, 0),
      );
      for (let i = 0; i < 13; i++)
        rails.push(bx(0.09, 1.05, 0.09, px, 3.1, -12 + i * 2));
    });
    for (let i = 0; i < 9; i++)
      [-1.55, 1.55].forEach((px) => {
        under.push(
          new THREE.CylinderGeometry(0.15, 0.15, 4, 8).translate(
            px,
            0.4,
            -12 + i * 3,
          ),
        );
        addCircle(PIER.x + px, PIER.z - 12 + i * 3, 0.2, 2.4);
      }); // posts run down into the seabed
    const sub = merge(under);
    g.add(sub, merge(rails));
    addBox(
      PIER.x,
      PIER.z,
      PIER.w / 2,
      PIER.len / 2,
      0,
      2.62,
      PIER.bottom,
      true,
    );
    scene.add(g);
  }
  const resort = new THREE.Group();
  // Seed boats here to keep the palm and scatter footprints reproducible.
  const drift = [rand(0, 6), rand(0, 6), rand(0, 6)];
  // coconut palms (photoreal, merged into three meshes in palms.js)
  const palms = createPalmBatch();
  const anchors = [
    [-20, -28],
    [-32, -12],
    [-26, 8],
    [24, -30],
    [34, -14],
    [28, 6],
    [-8, -36],
    [12, -34],
    [-42, -22],
    [44, -24],
    [6, 10],
    [-14, 12],
  ].map(([x, z]) =>
    palms.add(
      x,
      z,
      rand(0.1, 0.45) * (Math.random() < 0.5 ? -1 : 1),
      rand(0.9, 1.25),
      rand(0, 6.28),
    ),
  );
  palms.build();
  const beachfront = anchors.filter((p) => p.z > 0).sort((a, b) => a.x - b.x);
  const shared = colliders.length;
  // umbrellas + towels + beach balls
  const umbCols = [0xff4d6d, 0xffb020, 0x00b4d8, 0x7c3aed, 0xff6b35];
  function umbrella(x, z, c) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const pole = cyl(0.05, 0.05, 2.6, mat(0xdddddd, 0.4, 0.6), 0, 1.3, 0);
    g.add(pole);
    const top = new THREE.Mesh(
      parasol(c),
      mat(0xffffff, 0.6, 0, { side: THREE.DoubleSide, vertexColors: true }),
    );
    top.position.y = 2.6;
    top.castShadow = true;
    g.add(top);
    g.rotation.z = 0.12;
    resort.add(g);
    g.updateMatrixWorld(true);
    const pt = g.localToWorld(V3(0, 2.1, 0));
    addSeg(x, z, pt.x, pt.z, 0.2, 2.6);

    const cloth = new THREE.PlaneGeometry(1.1, 2, 1, 24);
    const dye = new THREE.Color(c);
    const threads = [];
    for (let i = 0; i <= 24; i++) {
      const border = Math.min(i, 24 - i);
      const yarn =
        border === 1 || border === 3 || border === 4
          ? [1, 0.95, 0.78]
          : dye.toArray();
      threads.push(...yarn, ...yarn);
    }
    cloth.setAttribute("color", new THREE.Float32BufferAttribute(threads, 3));
    const tow = new THREE.Mesh(
      cloth,
      mat(0xffffff, 0.9, 0, { vertexColors: true }),
    );
    tow.rotation.x = -Math.PI / 2;
    tow.rotation.z = rand(0, 3);
    tow.position.set(x + 1.2, 0.03, z + 0.6);
    tow.receiveShadow = true;
    resort.add(tow);
  }
  [
    [-12, -6],
    [14, -2],
    [-4, 6],
    [20, 10],
    [-24, 2],
  ].forEach(([x, z], i) => umbrella(x, z, umbCols[i]));
  // Keep the rotating seams crisp. All five kickable balls share one shell.
  const shell = new THREE.SphereGeometry(0.42, 18, 14).toNonIndexed();
  const { uv } = shell.attributes;
  const bands = [
    0xfff8dc, 0xff292c, 0xfff8dc, 0x069bea, 0xfff8dc, 0xffb800,
  ].map((c) => new THREE.Color(c));
  const panels = new Uint8Array(uv.count * 3);
  for (let j = 0; j < uv.count; j += 3) {
    const center = (uv.getX(j) + uv.getX(j + 1) + uv.getX(j + 2)) / 3;
    const dye = bands[Math.floor(center * bands.length)];
    for (let k = j; k < j + 3; k++) {
      panels[k * 3] = Math.round(dye.r * 255);
      panels[k * 3 + 1] = Math.round(dye.g * 255);
      panels[k * 3 + 2] = Math.round(dye.b * 255);
    }
  }
  shell.setAttribute("color", new THREE.Uint8BufferAttribute(panels, 3, true));
  [
    [-18, -9],
    [22, -6],
    [-11, 9],
    [16, -24],
    [-28, -18],
  ].forEach(([x, z], i) => {
    const tint = new THREE.Color(umbCols[i]).lerp(
      new THREE.Color(0xffffff),
      0.74,
    );
    const b = new THREE.Mesh(shell, mat(tint, 0.25, 0, { vertexColors: true }));
    b.position.set(x, 0.42, z);
    b.castShadow = true;
    resort.add(b);
    resortBalls.push({ m: b, home: b.position.clone(), vx: 0, vz: 0 });
  });
  // volleyball net
  {
    const g = new THREE.Group();
    g.position.set(-16, 0, -16);
    g.rotation.y = 0.5;
    const pm = mat(0xffffff, 0.5, 0.4);
    g.add(
      cyl(0.06, 0.06, 2.4, pm, -3, 1.2, 0),
      cyl(0.06, 0.06, 2.4, pm, 3, 1.2, 0),
    );
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 0.9),
      mat(0xffffff, 0.8, 0, {
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    net.position.y = 1.85;
    g.add(net);
    mergeStaticChildren(g, [net]);
    resort.add(g);
    g.updateMatrixWorld(true);
    const pa = g.localToWorld(V3(-3, 0, 0)),
      pb = g.localToWorld(V3(3, 0, 0));
    addCircle(pa.x, pa.z, 0.2, 2.4);
    addCircle(pb.x, pb.z, 0.2, 2.4);
    addSeg(pa.x, pa.z, pb.x, pb.z, 0.1, 2.3, 1.4);
  }
  // lifeguard tower
  {
    const g = new THREE.Group();
    g.position.set(17, 0, -18);
    g.rotation.y = -0.4;
    const wm = surfaces.tower,
      rm = mat(0xe63946, 0.6);
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([x, z]) => {
      const l = box(0.18, 3, 0.18, wm, x, 1.5, z);
      l.rotation.z = x * 0.12;
      l.rotation.x = -z * 0.12;
      g.add(l);
    });
    g.add(box(2.8, 0.18, 2.8, wm, 0, 3, 0));
    g.add(box(2.4, 1.6, 2.2, wm, 0, 3.9, 0));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.8, 4), rm);
    roof.position.y = 5.1;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);
    g.add(box(2.45, 0.9, 0.08, mat(0x87ceeb, 0.2, 0.2), 0, 4.05, 1.12));
    resort.add(g);
    g.updateMatrixWorld(true);
    // four slanted legs are what touch the ground (you can walk under the cabin between them)
    for (let i = 0; i < 4; i++) {
      const bp = g.children[i].localToWorld(V3(0, -1.5, 0));
      addCircle(bp.x, bp.z, 0.28, 3);
    }
    mergeStaticChildren(g);
  }
  // crates (rock scans and their footprints are registered in scatter.js)
  const stack = [
    [4, -20],
    [5.2, -20],
    [-22, -26],
  ];
  const crates = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    mat(0xb08954, 0.85),
    stack.length,
  );
  crates.castShadow = crates.receiveShadow = true;
  const placement = new THREE.Matrix4();
  stack.forEach(([x, z], i) => {
    crates.setMatrixAt(i, placement.makeTranslation(x, 0.5, z));
    addBox(x, z, 0.5, 0.5, 0, 1, 0, true);
  });
  resort.add(crates);
  arenas = buildArenas(resort, colliders.splice(shared), drift, beachfront);
}
export function updateBeach(_dt, t) {
  updateSandQuality();
  updateScatterQuality();
  updatePalms(t);
  bonfireFlames.forEach((o) => {
    const sc = 1 + Math.sin(t * 11 + o.ph) * 0.22;
    o.f.scale.set(sc, sc * (1 + Math.sin(t * 13 + o.ph) * 0.18), sc);
  });
  if (activeArena?.wheel) activeArena.wheel.rotation.z = t * 0.086;
  activeArena?.animate(t);
}
const _bn = { x: 0, z: 0 };
function updateBalls(dt) {
  // beach balls: kick them by running into them; they roll, bounce off props and stay near the shore
  for (const b of balls) {
    const p = b.m.position,
      dx = p.x - player.pos.x,
      dz = p.z - player.pos.z,
      d = Math.hypot(dx, dz);
    if (d < 0.42 + PLAYER_R && d > 1e-4 && player.pos.y < 0.9) {
      const k = Math.max(3.2, player.speedNow * 1.25);
      b.vx = (dx / d) * k;
      b.vz = (dz / d) * k;
      p.x = player.pos.x + (dx / d) * (0.42 + PLAYER_R);
      p.z = player.pos.z + (dz / d) * (0.42 + PLAYER_R);
    }
    if (b.vx * b.vx + b.vz * b.vz < 0.0004) {
      b.vx = b.vz = 0;
    } else {
      p.x += b.vx * dt;
      p.z += b.vz * dt;
      const f = Math.exp(-1.7 * dt);
      b.vx *= f;
      b.vz *= f;
      if (resolveCollision(p, 0.42, _bn)) {
        const dot = b.vx * _bn.x + b.vz * _bn.z;
        if (dot < 0) {
          b.vx -= 1.6 * dot * _bn.x;
          b.vz -= 1.6 * dot * _bn.z;
        }
      }
      p.x = clamp(p.x, -52, 52);
      const lim = seaZ(p.x) + 0.4;
      if (p.z > lim) {
        p.z = lim;
        b.vz = -Math.abs(b.vz) * 0.5;
      }
      b.m.rotation.x += (b.vz * dt) / 0.42;
      b.m.rotation.z -= (b.vx * dt) / 0.42;
    }
  }
}

export { updateBalls };
