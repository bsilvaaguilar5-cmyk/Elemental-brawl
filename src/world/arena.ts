import * as THREE from 'three';
import { Physics, RAPIER, GROUP, groups } from './physics';
import { toonMaterial, merge, box, cone, cyl, dodeca, SHARED, part } from '../render/toon';
import { rand, TAU } from '../core/math';
import { ELEMENT_COLORS } from '../render/vfx';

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

export function buildArena(scene: THREE.Scene, physics: Physics): THREE.Group {
  const group = new THREE.Group();
  scene.add(group);

  // ---- Tiled floor (instanced) ---------------------------------------------
  const tileGeo = new THREE.BoxGeometry(1, 1, 1);
  const tileMat = toonMaterial(0xffffff);
  const tiles: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const tones = [0xcdbba2, 0xc2ae95, 0xd6c6ad, 0xb9a68e, 0xc9b49a];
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
      const c = new THREE.Color(edge ? 0xa8957e : tones[Math.floor(Math.random() * tones.length)]);
      c.offsetHSL(0, 0, rand(-0.03, 0.03));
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
  group.add(floor);

  // Grout base below the tiles
  const base = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 0.15, ARENA_RADIUS + 0.15, 1.2, 64), toonMaterial(0x5d4c48));
  base.position.y = -0.62;
  base.receiveShadow = true;
  group.add(base);

  // ---- Center emblem: six element wedges --------------------------------
  const emblem: THREE.BufferGeometry[] = [];
  const elems = ['fire', 'water', 'earth', 'lightning', 'wind', 'frost'] as const;
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * TAU + 0.03;
    const len = TAU / 6 - 0.06;
    const g = new THREE.CylinderGeometry(3.45, 3.45, 0.4, 16, 1, false, a0, len);
    emblem.push(part(g, ELEMENT_COLORS[elems[i]].main, { y: -0.2 }));
  }
  emblem.push(cyl(3.6, 3.6, 0.38, 36, 0x3a2c30, { y: -0.21 }));
  emblem.push(cyl(1.1, 1.1, 0.42, 6, 0xf4ead8, { y: -0.19 }));
  emblem.push(cyl(0.55, 0.55, 0.44, 6, 0x3a2c30, { y: -0.18 }));
  const emblemMesh = new THREE.Mesh(merge(emblem, false), SHARED.toonVC);
  emblemMesh.receiveShadow = true;
  group.add(emblemMesh);

  // ---- Rocky underside ---------------------------------------------------
  const under = new THREE.CylinderGeometry(ARENA_RADIUS + 0.4, 3, 26, 22, 6, true);
  const pos = under.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 12.9) continue; // keep the rim clean
    const jitter = (13 - y) / 26;
    pos.setX(i, pos.getX(i) * (1 + rand(-0.12, 0.12) * jitter));
    pos.setZ(i, pos.getZ(i) * (1 + rand(-0.12, 0.12) * jitter));
    pos.setY(i, y + rand(-0.8, 0.8) * jitter);
  }
  const underParts = [part(under, 0x7a5f5a, { y: -14.2 })];
  // Color the cone with a vertical gradient
  const cols = underParts[0].getAttribute('color') as THREE.BufferAttribute;
  const up = underParts[0].getAttribute('position') as THREE.BufferAttribute;
  const top = new THREE.Color(0x8a6f63);
  const bot = new THREE.Color(0x40304a);
  const tmp = new THREE.Color();
  for (let i = 0; i < up.count; i++) {
    const k = THREE.MathUtils.clamp((-up.getY(i) - 1) / 26, 0, 1);
    tmp.copy(top).lerp(bot, k);
    cols.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  for (let i = 0; i < 26; i++) {
    const a = rand(0, TAU);
    const r = rand(8, ARENA_RADIUS - 1);
    underParts.push(cone(rand(1, 2.4), rand(3, 8), 6, i % 3 ? 0x6a5058 : 0x58444e, { x: Math.cos(a) * r, y: -rand(3, 9) - r * 0.25, z: Math.sin(a) * r, rx: Math.PI }));
  }
  for (let i = 0; i < 14; i++) {
    const a = rand(0, TAU);
    underParts.push(dodeca(rand(0.8, 2), 0x7d6460, { x: Math.cos(a) * (ARENA_RADIUS - 0.6), y: rand(-2.5, -1.2), z: Math.sin(a) * (ARENA_RADIUS - 0.6) }));
  }
  // Rim stones
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * TAU;
    underParts.push(box(1.0, 0.5, (TAU * (ARENA_RADIUS + 0.2)) / 56 - 0.05, 0x9c8673, { x: Math.cos(a) * (ARENA_RADIUS + 0.35), y: -0.45, z: Math.sin(a) * (ARENA_RADIUS + 0.35), ry: -a }));
  }
  const underMesh = new THREE.Mesh(merge(underParts, true), SHARED.toonVC);
  const underOutline = new THREE.Mesh(underMesh.geometry, SHARED.outline);
  underMesh.add(underOutline);
  group.add(underMesh);

  // ---- Physics -------------------------------------------------------------
  const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const groundDesc = RAPIER.ColliderDesc.cylinder(2, ARENA_RADIUS)
    .setTranslation(0, -2, 0)
    .setFriction(0.8)
    .setCollisionGroups(groups(GROUP.ARENA, GROUP.FIGHTER | GROUP.CHUNK));
  physics.world.createCollider(groundDesc, body);

  return group;
}
