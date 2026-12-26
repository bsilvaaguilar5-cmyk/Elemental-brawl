import * as THREE from 'three';
import { Physics, RAPIER, GROUP, groups } from './physics';
import { toonMaterial, merge, box, cone, cyl, dodeca, SHARED, part, glowMaterial } from '../render/toon';
import { rand, TAU } from '../core/math';
import type { StageDef } from './stages';

export const ARENA_RADIUS = 28;
export const RING_OUT_Y = -14;

export function spawnPoints(n = 8, r = 11): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.PI / 8;
    out.push(new THREE.Vector3(Math.cos(a) * r, 1.2, Math.sin(a) * r));
  }
  return out;
}

export function buildArena(scene: THREE.Scene, physics: Physics, stage: StageDef): THREE.Group {
  const F = stage.floor;
  const U = stage.under;
  const group = new THREE.Group();
  scene.add(group);

  // ---- Tiled floor (instanced) ---------------------------------------------
  const tileGeo = new THREE.BoxGeometry(1, 1, 1);
  const tileMat = toonMaterial(0xffffff);
  const tiles: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const tones = F.tones;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const ringW = 1.6;
  for (let r = 3.6 + ringW / 2; r < ARENA_RADIUS; r += ringW) {
    const count = Math.max(8, Math.round((TAU * r) / 1.75));
    const off = Math.random() * TAU;
    const edge = r + ringW / 2 >= ARENA_RADIUS - 0.01;
    for (let k = 0; k < count; k++) {
      const a = off + (k / count) * TAU;
      const arc = (TAU * r) / count;
      const h = 0.4;
      const p = new THREE.Vector3(Math.cos(a) * r, -h / 2 + rand(-0.008, 0.008), Math.sin(a) * r);
      e.set(0, -a, 0);
      q.setFromEuler(e);
      const s = new THREE.Vector3(ringW - 0.07, h, arc - 0.07);
      const c = new THREE.Color(edge ? F.edge : tones[Math.floor(Math.random() * tones.length)]);
      c.offsetHSL(0, 0, rand(-0.03, 0.03));
      // Frostfall: the outer ring is glassy ice.
      if (stage.iceFrom && r > stage.iceFrom) c.setHex(0xbfe6ff).offsetHSL(0, 0, rand(-0.04, 0.05));
      tiles.push({ m: new THREE.Matrix4().compose(p, q, s), c });
    }
  }
  const floor = new THREE.InstancedMesh(tileGeo, tileMat, tiles.length);
  floor.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(tiles.length * 3), 3);
  tiles.forEach((t, i) => {
    floor.setMatrixAt(i, t.m);
    floor.setColorAt(i, t.c);
  });
  floor.receiveShadow = true;
  floor.name = 'arena-floor'; // names let the Ultra renderer find these
  group.add(floor);

  // Grout base below the tiles
  // Ember Caldera: the grout is molten and glows through the gaps.
  const groutMat = stage.id === 'caldera' ? new THREE.MeshBasicMaterial({ color: new THREE.Color(F.grout).multiplyScalar(1.6) }) : toonMaterial(F.grout);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 0.15, ARENA_RADIUS + 0.15, 1.2, 64), groutMat);
  base.position.y = -0.62;
  base.receiveShadow = true;
  base.name = 'arena-base';
  group.add(base);

  // ---- Center emblem: six element wedges --------------------------------
  const emblem: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU + 0.03;
    const len = TAU / 6 - 0.06;
    const g = new THREE.CylinderGeometry(3.45, 3.45, 0.4, 16, 1, false, a0, len);
    emblem.push(part(g, F.emblem[i], { y: -0.2 }));
  }
  emblem.push(cyl(3.6, 3.6, 0.38, 36, F.emblemRing, { y: -0.21 }));
  emblem.push(cyl(1.1, 1.1, 0.42, 6, F.emblemCore, { y: -0.19 }));
  emblem.push(cyl(0.55, 0.55, 0.44, 6, F.emblemRing, { y: -0.18 }));
  const emblemMesh = new THREE.Mesh(merge(emblem, false), SHARED.toonVC);
  emblemMesh.receiveShadow = true;
  emblemMesh.name = 'arena-emblem';
  group.add(emblemMesh);

  // ---- Stage floor details ---------------------------------------------------
  const decor: THREE.BufferGeometry[] = [];
  if (stage.iceFrom) {
    // A frosted line marks where the ice begins.
    const ring = new THREE.TorusGeometry(stage.iceFrom, 0.07, 4, 96);
    decor.push(part(ring, 0xffffff, { y: 0.02, rx: Math.PI / 2 }));
  }
  if (stage.id === 'verdant') {
    // Moss and grass tufts creeping in from the rim.
    for (let i = 0; i < 90; i++) {
      const a = rand(0, TAU);
      const r = rand(20, ARENA_RADIUS - 0.8);
      decor.push(cone(rand(0.12, 0.22), rand(0.25, 0.5), 4, i % 3 ? 0x5a9a3a : 0x7ab84a, { x: Math.cos(a) * r, y: 0.12, z: Math.sin(a) * r, ry: rand(0, 3) }));
    }
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU);
      const r = rand(6, ARENA_RADIUS - 1);
      decor.push(cyl(rand(0.5, 1.2), rand(0.6, 1.3), 0.06, 7, 0x6a9a4a, { x: Math.cos(a) * r, y: 0.01, z: Math.sin(a) * r }));
    }
  }
  if (stage.id === 'stormspire') {
    // Riveted metal bands across the roof.
    for (const r of [8, 16, 24]) decor.push(part(new THREE.TorusGeometry(r, 0.09, 4, 96), 0x8a94a6, { y: 0.02, rx: Math.PI / 2 }));
  }
  if (decor.length) {
    const d = new THREE.Mesh(merge(decor, false), SHARED.toonVC);
    d.receiveShadow = true;
    d.name = 'arena-decor';
    group.add(d);
  }

  // ---- Underside: rock (or the tower body on Storm Spire) ---------------------
  const tower = stage.id === 'stormspire';
  const under = tower ? new THREE.CylinderGeometry(ARENA_RADIUS + 0.4, ARENA_RADIUS - 3, 26, 22, 6, true) : new THREE.CylinderGeometry(ARENA_RADIUS + 0.4, 3, 26, 22, 6, true);
  const pos = under.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 12.9) continue; // keep the rim clean
    const jitter = (13 - y) / 26;
    pos.setX(i, pos.getX(i) * (1 + rand(-0.12, 0.12) * jitter));
    pos.setZ(i, pos.getZ(i) * (1 + rand(-0.12, 0.12) * jitter));
    pos.setY(i, y + rand(-0.8, 0.8) * jitter);
  }
  const underParts = [part(under, U.top, { y: -14.2 })];
  // Color the cone with a vertical gradient
  const cols = underParts[0].getAttribute('color') as THREE.BufferAttribute;
  const up = underParts[0].getAttribute('position') as THREE.BufferAttribute;
  const top = new THREE.Color(U.top);
  const bot = new THREE.Color(U.bottom);
  const tmp = new THREE.Color();
  for (let i = 0; i < up.count; i++) {
    const k = THREE.MathUtils.clamp((-up.getY(i) - 1) / 26, 0, 1);
    tmp.copy(top).lerp(bot, k);
    cols.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  if (!tower) {
    for (let i = 0; i < 26; i++) {
      const a = rand(0, TAU);
      const r = rand(8, ARENA_RADIUS - 1);
      underParts.push(cone(rand(1, 2.4), rand(3, 8), 6, i % 3 ? U.rocks[0] : U.rocks[1], { x: Math.cos(a) * r, y: -rand(3, 9) - r * 0.25, z: Math.sin(a) * r, rx: Math.PI }));
    }
  }
  for (let i = 0; i < 14; i++) {
    const a = rand(0, TAU);
    underParts.push(dodeca(rand(0.8, 2), U.boulder, { x: Math.cos(a) * (ARENA_RADIUS - 0.6), y: rand(-2.5, -1.2), z: Math.sin(a) * (ARENA_RADIUS - 0.6) }));
  }
  // Rim stones
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * TAU;
    underParts.push(box(1.0, 0.5, (TAU * (ARENA_RADIUS + 0.2)) / 56 - 0.05, U.rim, { x: Math.cos(a) * (ARENA_RADIUS + 0.35), y: -0.45, z: Math.sin(a) * (ARENA_RADIUS + 0.35), ry: -a }));
  }
  const underMesh = new THREE.Mesh(merge(underParts, true), SHARED.toonVC);
  const underOutline = new THREE.Mesh(underMesh.geometry, SHARED.outline);
  underMesh.add(underOutline);
  underMesh.name = 'arena-under';
  group.add(underMesh);
  if (tower) {
    // The tower keeps going down into the storm, windows lit.
    const shaft: THREE.BufferGeometry[] = [cyl(ARENA_RADIUS - 3, ARENA_RADIUS - 5, 140, 22, U.bottom, { y: -97 })];
    for (let i = 0; i < 22; i++) shaft.push(box(1.2, 14, 1.6, U.rocks[0], { x: Math.cos((i / 22) * TAU) * (ARENA_RADIUS - 3.2), y: -60, z: Math.sin((i / 22) * TAU) * (ARENA_RADIUS - 3.2), ry: -(i / 22) * TAU }));
    const shaftMesh = new THREE.Mesh(merge(shaft, true), SHARED.toonVC);
    group.add(shaftMesh);
    const wins: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 70; k++) {
      const a = rand(0, TAU);
      const y = rand(-110, -32);
      const rr = ARENA_RADIUS - 3.2 - ((y + 30) / -140) * 2;
      wins.push(box(0.9, 1.4, 0.2, 0xffe8a0, { x: Math.cos(a) * rr, y, z: Math.sin(a) * rr, ry: -a + Math.PI / 2 }));
    }
    const glow = glowMaterial(true);
    glow.color.setScalar(1.4);
    group.add(new THREE.Mesh(merge(wins, true), glow));
  }

  // ---- Physics -------------------------------------------------------------
  const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const groundDesc = RAPIER.ColliderDesc.cylinder(2, ARENA_RADIUS)
    .setTranslation(0, -2, 0)
    .setFriction(0.8)
    .setCollisionGroups(groups(GROUP.ARENA, GROUP.FIGHTER | GROUP.CHUNK));
  physics.world.createCollider(groundDesc, body);

  return group;
}
