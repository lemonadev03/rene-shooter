import * as THREE from "three";
import { ARENAS } from "../config/waves.js";
import { addBox } from "../core/collision.js";
import { colliders } from "../core/state.js";
import { mergeStaticChildren } from "./staticBatch.js";

// Bake the paint into the vertices. Trim, planks, doors, etc. can then draw
// together, independently of how many different colours an arena uses.
const paint = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.76,
});
const neon = new THREE.MeshBasicMaterial({
  vertexColors: true,
  color: new THREE.Color(3.6, 3.6, 3.6),
});
const cube = new THREE.BoxGeometry();
const drum = new THREE.CylinderGeometry(1, 1, 1, 12);
const taper = new THREE.CylinderGeometry(0.82, 1, 1, 16);
const ring = new THREE.TorusGeometry(1, 0.012, 5, 64);
const red = 0xf34134,
  cream = 0xfff1cd,
  ink = 0x172b43,
  teal = 0x039fba;
const cyan = 0x23f8ff,
  pink = 0xff2586,
  gold = 0xffb22b;

// Geometry is immutable until mergeStaticChildren bakes its own copy.
const templates = new Map();
function paintedShape(shape, color) {
  const key = shape.id + "/" + color;
  if (templates.has(key)) return templates.get(key);
  const geo = shape.clone();
  geo.deleteAttribute("uv");
  const count = geo.attributes.position.count;
  const rgb = new Uint8Array(count * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    rgb[3 * i] = Math.round(c.r * 255);
    rgb[3 * i + 1] = Math.round(c.g * 255);
    rgb[3 * i + 2] = Math.round(c.b * 255);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(rgb, 3, true));
  templates.set(key, geo);
  return geo;
}

// Coordinates in a frame are local to one structure. Only the baked meshes
// survive startup. Distant silhouettes skip the shadow pass.
function frame(group, x, y, z, yaw = 0, shadow = false) {
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  function piece(shape, color, px, py, pz, w, h, d, lit = false) {
    const geo = paintedShape(shape, color);
    const mesh = new THREE.Mesh(geo, lit ? neon : paint);
    mesh.scale.set(w, h, d);
    mesh.position.set(x + px * cs + pz * sn, y + py, z + pz * cs - px * sn);
    mesh.rotation.y = yaw;
    mesh.castShadow = mesh.receiveShadow = shadow && !lit;
    group.add(mesh);
    return mesh;
  }
  const block = (...args) => piece(cube, ...args);
  const barrel = (color, px, py, pz, radius, height, lit) =>
    piece(drum, color, px, py, pz, radius, height, radius, lit);
  return { piece, block, barrel };
}

function resort(group) {
  // Striped beacon on a rocky islet, visible even from the waterline.
  const island = frame(group, -20, 0, 67);
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.4;
    const r = 3 + Math.sin(i) * 1.3;
    island
      .piece(
        taper,
        i % 2 ? 0x526071 : 0x687984,
        Math.cos(angle) * i,
        0,
        Math.sin(angle) * i * 0.55,
        r,
        r * 1.5,
        r,
      )
      .rotateZ(Math.cos(angle) * 0.4);
  }
  island.barrel(ink, 0, 3, 0, 3.8, 1.2);
  for (let i = 0; i < 4; i++) {
    const r = 3.1 * 0.82 ** i;
    island.piece(taper, i % 2 ? red : cream, 0, 5 + i * 3, 0, r, 3, r);
  }
  island.barrel(ink, 0, 15.6, 0, 2.4, 0.5);
  island.barrel(0xffdf7c, 0, 16.8, 0, 1.32, 2, true);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    island.barrel(ink, Math.sin(a) * 1.36, 16.8, Math.cos(a) * 1.36, 0.085, 2);
    island.barrel(
      cream,
      Math.sin(a) * 2.18,
      16.31,
      Math.cos(a) * 2.18,
      0.05,
      1,
    );
  }
  island.piece(ring, cream, 0, 16.8, 0, 2.2, 2.2, 4).rotateX(Math.PI / 2);
  island.barrel(red, 0, 17.95, 0, 1.8, 0.4);
  island.barrel(red, 0, 18.45, 0, 1, 0.6);
  island.barrel(ink, 0, 19.5, 0, 0.07, 2);

  // Staggered lifeguard stands. A single jump reaches either end of a
  // route, then a running jump reaches the high central observation deck.
  function stand(x, z, h, color, yaw) {
    const { block } = frame(group, x, 0, z, yaw, true);
    const w = 4,
      d = 3;
    addBox(x, z, w / 2, d / 2, yaw, h, 0, true);
    block(color, 0, h / 2, 0, w - 0.12, h - 0.1, d - 0.12);
    block(ink, 0, 0.12, 0, w, 0.24, d);
    block(cream, 0, h - 0.1, 0, w, 0.2, d);
    for (let i = -3; i <= 3; i++)
      block(0xefbc7b, i * 0.545, h - 0.02, 0, 0.52, 0.05, d - 0.12);
    for (const s of [-1, 1]) {
      for (const i of [-1, 1])
        block(cream, i * 1.8, h / 2, s * 1.45, 0.095, h - 0.14, 0.13);
      // Rescue crosses on both faces.
      block(cream, 0, h / 2, s * 1.465, 0.72, 0.22, 0.12);
      block(cream, 0, h / 2, s * 1.465, 0.22, 0.72, 0.12);
      block(cream, s * 1.95, h / 2, 0, 0.08, 0.14, d - 0.08);
    }
  }
  stand(-8, -11, 1.2, red, 0.18);
  stand(-8, -3, 2.4, red, -0.18);
  stand(-13, 4, 1.2, red, -0.45);
  stand(9, -17, 1.25, teal, 0.52);
  stand(12, -10, 2.45, teal, 0.1);
  stand(7, 1, 1.2, teal, -0.4);
  stand(-27, -17, 1.25, red, -0.5);
  stand(26, -7, 1.25, teal, 0.55);
}

function docks(group) {
  // Container freighter and two lattice gantries across the bay.
  const ship = frame(group, -21, 0, 61, 0.2);
  ship.block(red, 0, 0, 0, 42, 3, 9);
  ship.block(ink, 0, 2.65, 0, 42, 2.5, 9);
  ship.block(cream, 12, 6.4, 0, 6, 5, 8);
  ship.block(cream, 12, 9.2, 0, 8, 0.8, 9);
  ship.block(ink, 12, 8.4, 0, 6.1, 0.9, 8.1);
  ship.barrel(red, 15, 10.8, 0, 1, 3);
  ship.barrel(ink, 15, 12.5, 0, 1, 0.5);
  ship.barrel(cream, 11, 11.9, 0, 0.12, 5);
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < (i % 2 ? 2 : 3); j++)
      ship.block(
        [red, teal, gold, 0x384979][(i + j) % 4],
        -17 + 5.3 * i,
        5 + j * 2.3,
        -2,
        5.15,
        2.2,
        3,
      );
  function crane(x, z, yaw) {
    const { block } = frame(group, x, 0, z, yaw);
    for (const sign of [-1, 1]) {
      block(ink, sign * 5, 0, 0, 3, 4, 3);
      block(gold, sign * 4.6, 9, 0, 1.4, 17, 2).rotateZ(sign * 0.07);
      block(gold, sign * 2.1, 22, 0, 0.55, 12, 1).rotateZ(sign * 0.33);
    }
    block(gold, 0, 16, 0, 13, 2, 4);
    block(ink, 0, 17, 0, 14, 0.5, 4.2);
    block(gold, 6, 20, 0, 28, 1, 1.8);
    block(ink, 7.4, 24, 0, 0.16, 17.1, 0.16).rotateZ(1.08);
    block(ink, 0, 28, 0, 1.8, 0.7, 2);
    block(cream, -6, 21.7, 0, 3, 2.6, 3);
    block(ink, -6, 22, 0, 3.1, 0.85, 3.1);
    for (const s of [-1, 1]) block(ink, 15 + s * 2.5, 16, 0, 0.09, 8, 0.09);
    block(red, 15, 10.7, 0, 6, 2.6, 2.4);
  }
  crane(27, 45, 0.05);
  crane(-54, 49, -0.56);
  // Offset rows give two routes over the boxes and an open central lane.
  function cargo(x, z, yaw, h, color) {
    const { block } = frame(group, x, 0, z, yaw, true);
    const w = h > 2 ? 6.6 : 3.2;
    addBox(x, z, w / 2, 1.42, yaw, h, 0, true);
    block(color, 0, h / 2, 0, w - 0.1, h - 0.06, 2.7);
    for (const s of [-1, 1]) {
      block(ink, 0, 0.08, s * 1.35, w, 0.16, 0.14);
      block(cream, 0, h - 0.08, s * 1.35, w, 0.16, 0.14);
      for (let i = 0; i < Math.round(w * 2); i++)
        block(
          color,
          -w / 2 + 0.25 + i * 0.5,
          h / 2,
          s * 1.35,
          0.13,
          h - 0.18,
          0.11,
        );
      for (const dz of [-1.26, -0.38, 0.38, 1.26])
        block(ink, s * (w / 2 - 0.05), h / 2, dz, 0.1, h, 0.095);
      block(cream, s * (w / 2 - 0.05), h - 0.12, 0, 0.1, 0.24, 2.74);
      block(gold, s * (w / 2 - 0.05), 0.14, 0, 0.1, 0.25, 2.74);
    }
  }
  cargo(-6, -8, 0.25, 1.3, gold);
  cargo(-10, -2, 1.35, 2.75, red);
  cargo(-6, 5, 0.26, 1.3, teal);
  cargo(-16, -11, 1.35, 2.75, teal);
  cargo(-21, -5, 0.45, 1.3, red);
  cargo(-27, 1, 0.45, 2.75, gold);
  cargo(-22, -19, 0.25, 1.3, teal);
  cargo(-12, -24, -0.45, 2.75, red);
  cargo(7, -17, -0.12, 1.3, gold);
  cargo(13, -12, -0.12, 2.75, teal);
  cargo(15, -5, -0.15, 1.3, red);
  cargo(10, 2, -0.12, 2.75, red);
  cargo(23, 3, 1.28, 1.3, gold);
  cargo(27, -7, 1.28, 2.75, teal);
  cargo(18, -24, 0.42, 2.75, gold);
}

function atoll(group) {
  // An offshore wheel rotates as one batched object. Round capsules have no
  // privileged up direction and need no individual transforms or draw calls.
  const wheel = new THREE.Group();
  wheel.position.set(-27, 17, 61);
  const rim = frame(wheel, 0, 0, 0);
  for (const [r, color] of [
    [14, pink],
    [13, cyan],
    [3, cream],
  ])
    rim.piece(ring, color, 0, 0, 0, r, r, 13, true);
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * i) / 8;
    const color = i % 2 ? pink : cyan;
    rim
      .block(color, 7 * Math.cos(a), 7 * Math.sin(a), 0, 14, 0.085, 0.2, true)
      .rotateZ(a);
    rim
      .barrel(color, 14 * Math.cos(a), 14 * Math.sin(a), 0, 1, 0.9, true)
      .rotateX(Math.PI / 2);
    rim
      .barrel(ink, 14 * Math.cos(a), 14 * Math.sin(a), 0, 0.7, 1)
      .rotateX(Math.PI / 2);
  }
  mergeStaticChildren(wheel);
  group.add(wheel);
  const base = frame(group, -27, 0, 61);
  base.block(ink, 0, 0.2, 0, 24, 2.6, 6);
  base.block(pink, 0, 1, 0, 24, 0.23, 6.1, true);
  for (const sign of [-1, 1]) {
    base.block(ink, sign * 4, 8.8, -1, 1.2, 18.5, 1.3).rotateZ(sign * 0.45);
    base
      .block(cyan, sign * 4, 8.8, -1.7, 0.16, 18.5, 0.15, true)
      .rotateZ(sign * 0.45);
  }
  base.barrel(gold, 0, 17, 0, 2.1, 4, true).rotateX(Math.PI / 2);
  // A low ring of islands around a wide, open boss floor.
  function stage(x, z, h, color, yaw) {
    const { block } = frame(group, x, 0, z, yaw, true);
    addBox(x, z, 2, 2, yaw, h, 0, true);
    block(ink, 0, h / 2, 0, 3.94, h, 3.94);
    block(color, 0, h - 0.12, 0, 4, 0.16, 4, true);
    block(color, 0, 0.15, 0, 4, 0.07, 4, true);
    for (const s of [-1, 1]) {
      block(color, s * 1.79, h, 0, 0.055, 0.03, 3.6, true);
      block(color, 0, h, s * 1.79, 3.6, 0.03, 0.055, true);
      for (const dx of [-1, 1]) {
        block(
          color,
          dx * 0.34,
          h / 2,
          s * 1.975,
          0.95,
          0.09,
          0.035,
          true,
        ).rotateZ(-dx * 0.61);
        block(
          color,
          s * 1.975,
          h / 2,
          dx * 0.34,
          0.035,
          0.09,
          0.95,
          true,
        ).rotateX(dx * 0.61);
      }
    }
  }
  for (const s of [-1, 1]) {
    const color = s < 0 ? cyan : pink;
    stage(s * 13, 3, 1.32, color, s * 0.2);
    stage(s * 20, -1, 2.62, color, -s * 0.3);
    stage(s * 23, -10, 1.32, color, -s * 0.3);
    stage(s * 17, -17, 2.62, color, -s * 0.75);
    stage(s * 11, -22, 1.32, color, -s * 0.57);
    stage(s * 5, -30, 1.32, color, -s * 0.3);

    // Festival light strings over the far edges. The posts stay outside
    // the walking bounds, with an unobstructed view of the boss.
    for (let i = -1; i <= 1; i++) {
      const { block, barrel } = frame(group, s * (i + 1.5) * 20, 0, -43);
      barrel(ink, 0, 5, 0, 0.2, 10);
      if (i === 1) continue;
      for (let j = 0; j < 16; j++) {
        const a = (j + 0.5) / 16;
        const y = 9.8 - 8 * a * (1 - a);
        block(ink, s * 20 * a, y, 0, 1.34, 0.055, 0.055).rotateZ(
          s * Math.atan((16 * a - 8) / 20),
        );
        barrel(j % 2 ? color : gold, s * 20 * a, y - 0.28, 0, 0.19, 0.42, true);
      }
    }
  }
  return wheel;
}

export function buildArenas(resortProps, resortColliders) {
  const arenas = [resort, docks, atoll].map((build, i) => {
    const group = new THREE.Group();
    if (i === 0) group.add(resortProps);
    group.name = ARENAS[i];
    const first = colliders.length;
    const wheel = build(group);
    const solids = colliders.splice(first);
    if (i === 0) solids.push(...resortColliders);
    mergeStaticChildren(group, wheel ? [wheel] : []);
    return { group, solids, wheel };
  });
  templates.clear();
  return arenas;
}
