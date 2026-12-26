import * as THREE from 'three';
import { Physics, RAPIER, GROUP, groups } from './physics';
import { box, cyl, ico, cone, merge, SHARED, glowMaterial, toonMaterial } from '../render/toon';
import { rand, TAU, clamp } from '../core/math';
import { ARENA_RADIUS } from './arena';
import type { VFX } from '../render/vfx';
import type { StageId } from './stages';

export type PropKind = 'crate' | 'barrel' | 'pillar' | 'wall' | 'stall' | 'planter' | 'lantern';

interface PropModel {
  parts: THREE.BufferGeometry[];
  glow?: THREE.BufferGeometry[];
  /** Leaves, as their own mesh: Ultra swaps them for alpha-cut foliage. */
  crown?: THREE.BufferGeometry[];
  half: THREE.Vector3; // collider half extents
  center: THREE.Vector3; // collider center (local)
  colors: number[];
  extra?: { half: THREE.Vector3; center: THREE.Vector3 }[];
}

/** Per-stage prop palette and dressing. */
interface PropTheme {
  wood: number;
  woodD: number;
  stone: number;
  stoneD: number;
  cap: number;
  metal: number;
  metalD: number;
  glow: number;
  /** Planter foliage: two tones, or pines. */
  leaves: [number, number][];
  pine?: boolean;
  flowers?: boolean;
  banners: number[];
  dust: [number, number];
  /** Pillars that stand broken. */
  broken: number[];
}

const THEMES: Record<StageId, PropTheme> = {
  plaza: {
    wood: 0xa8733f, woodD: 0x6b4423, stone: 0xd9c9b0, stoneD: 0xa8957e, cap: 0x8f7d68, metal: 0x3a3030, metalD: 0x2a2224, glow: 0xffcf6a,
    leaves: [[0xe8862e, 0xd8582a], [0x8cc04a, 0x5a9a3a]],
    banners: [0xff5a1f, 0x1fb5c9, 0x8c7a5a, 0xffe02a, 0x8fe8b0, 0x7cc8ff, 0xc04a8a, 0xe0a020],
    dust: [0xd8c8b0, 0xa89880],
    broken: [2, 6],
  },
  caldera: {
    wood: 0x6a4630, woodD: 0x2e1c14, stone: 0x5e5458, stoneD: 0x3a3236, cap: 0x2a2226, metal: 0x2a2224, metalD: 0x1a1416, glow: 0xff7a2a,
    leaves: [[0xff6a1a, 0x9a2a10], [0xffa030, 0xc8401a]],
    banners: [0xff5a1f, 0x8a1a10, 0xffa030, 0x2a1a14],
    dust: [0x6a5a5a, 0x3a2e30],
    broken: [1, 2, 5, 6],
  },
  frostfall: {
    wood: 0x8a6a50, woodD: 0x5a4030, stone: 0xd4e6f2, stoneD: 0x9ab8d4, cap: 0xb8d0e4, metal: 0x3a4458, metalD: 0x262e40, glow: 0x9ad8ff,
    leaves: [[0x2a6a5a, 0x3a7a6a]],
    pine: true,
    banners: [0x7cc8ff, 0xffffff, 0x3a6ab0, 0xbfeaff],
    dust: [0xeef8ff, 0xb8d8f0],
    broken: [3, 7],
  },
  stormspire: {
    wood: 0x6a5a4a, woodD: 0x3a3028, stone: 0x8a94a4, stoneD: 0x5a6474, cap: 0x4a5262, metal: 0x2a303a, metalD: 0x1a1e26, glow: 0xd8ecff,
    leaves: [[0x4a6a5a, 0x3a5a4a]],
    banners: [0xfff27a, 0x3a4a6a, 0x7cc8ff, 0x2a3040],
    dust: [0x9aa4b4, 0x5a6474],
    broken: [2, 5],
  },
  verdant: {
    wood: 0x8a6a40, woodD: 0x5a4024, stone: 0xb0b89e, stoneD: 0x7a866a, cap: 0x5a8a4a, metal: 0x4a4030, metalD: 0x2a2418, glow: 0xd8ff8a,
    leaves: [[0x6cc24a, 0x3a8a3a], [0x8cd05a, 0x4a9a3a]],
    flowers: true,
    banners: [0x6cc24a, 0xffd04a, 0x3a8a3a, 0xff8ac8],
    dust: [0xb8c8a0, 0x7a8a62],
    broken: [0, 2, 5, 7],
  },
  throne: {
    wood: 0x5a4a6a, woodD: 0x2a2236, stone: 0x6a5e7a, stoneD: 0x463e54, cap: 0x2a2236, metal: 0x2a2236, metalD: 0x140e1e, glow: 0xd8a8ff,
    leaves: [[0x8a4ac8, 0x5a2a8a], [0xb06aff, 0x6a3aa8]],
    banners: [0xb06aff, 0x2a1450, 0xffd8ff, 0x6a3aff],
    dust: [0x8a7a9a, 0x463e54],
    broken: [1, 3, 4, 6],
  },
};

/** Wood tones used by a stage's props (Ultra gives these faces wood grain). */
export const stageWoods = (stage: StageId): number[] => [THEMES[stage].wood, THEMES[stage].woodD, 0x9a5f30, 0x6b4a30];

let T: PropTheme = THEMES.plaza;
const CLOTHS = [
  [0xd8402f, 0xf6e8cf],
  [0x2f8fb0, 0xf6e8cf],
  [0xe0a020, 0x7a3a8a],
  [0x3a9a5a, 0xf6e8cf],
];

function crateModel(s = 1.1): PropModel {
  const parts = [box(s, s, s, T.wood, { y: s / 2 })];
  const b = 0.1;
  for (const x of [-1, 1])
    for (const z of [-1, 1]) parts.push(box(b, s + 0.02, b, T.woodD, { x: (x * (s - b)) / 2 + x * 0.01, y: s / 2, z: (z * (s - b)) / 2 + z * 0.01 }));
  for (const y of [0.05, s - 0.05]) {
    parts.push(box(s + 0.03, b, b, T.woodD, { y, z: s / 2 }));
    parts.push(box(s + 0.03, b, b, T.woodD, { y, z: -s / 2 }));
    parts.push(box(b, b, s + 0.03, T.woodD, { y, x: s / 2 }));
    parts.push(box(b, b, s + 0.03, T.woodD, { y, x: -s / 2 }));
  }
  parts.push(box(s * 1.2, 0.08, 0.04, T.woodD, { y: s / 2, z: s / 2 + 0.02, rz: 0.78 }));
  parts.push(box(s * 1.2, 0.08, 0.04, T.woodD, { y: s / 2, z: -s / 2 - 0.02, rz: -0.78 }));
  return { parts, half: new THREE.Vector3(s / 2, s / 2, s / 2), center: new THREE.Vector3(0, s / 2, 0), colors: [T.wood, T.woodD, T.wood] };
}

function doubleCrate(): PropModel {
  const a = crateModel(1.1);
  const b = crateModel(0.85);
  for (const p of b.parts) p.translate(0.1, 1.1, 0.05);
  for (const p of b.parts) p.rotateY(0.3);
  return { parts: [...a.parts, ...b.parts], half: new THREE.Vector3(0.6, 0.98, 0.6), center: new THREE.Vector3(0, 0.98, 0), colors: a.colors };
}

function barrelModel(): PropModel {
  const parts = [cyl(0.42, 0.42, 1.05, 10, 0x9a5f30, { y: 0.525 }), cyl(0.47, 0.47, 0.24, 10, 0x9a5f30, { y: 0.525 })];
  for (const y of [0.16, 0.89]) parts.push(cyl(0.45, 0.45, 0.07, 10, 0x4a4040, { y }));
  parts.push(cyl(0.36, 0.36, 0.02, 10, 0x7a4a24, { y: 1.06 }));
  return { parts, half: new THREE.Vector3(0.44, 0.53, 0.44), center: new THREE.Vector3(0, 0.53, 0), colors: [0x9a5f30, 0x4a4040] };
}

function pillarModel(broken: boolean, banner: number): PropModel {
  const h = broken ? 2.3 : 4.4;
  const parts = [box(1.5, 0.45, 1.5, T.stoneD, { y: 0.225 }), box(1.25, 0.2, 1.25, T.stone, { y: 0.55 }), cyl(0.56, 0.6, h, 10, T.stone, { y: 0.65 + h / 2 })];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    parts.push(box(0.08, h - 0.2, 0.08, T.stoneD, { x: Math.cos(a) * 0.56, y: 0.65 + h / 2, z: Math.sin(a) * 0.56, ry: -a }));
  }
  if (!broken) {
    parts.push(box(1.4, 0.35, 1.4, T.stoneD, { y: 0.65 + h + 0.17 }));
    parts.push(box(1.2, 0.15, 1.2, T.stone, { y: 0.65 + h + 0.42 }));
    parts.push(box(0.9, 1.6, 0.04, banner, { y: 0.65 + h - 1.1, z: 0.62 }));
    parts.push(cone(0.45, 0.4, 3, banner, { y: 0.65 + h - 2.08, z: 0.62, rx: Math.PI, ry: Math.PI / 6, sz: 0.1 }));
  } else {
    for (let i = 0; i < 4; i++) parts.push(cone(0.25, rand(0.3, 0.6), 4, T.stone, { x: rand(-0.3, 0.3), y: 0.65 + h + 0.15, z: rand(-0.3, 0.3), ry: rand(0, 3) }));
  }
  const total = 0.65 + h + (broken ? 0.3 : 0.5);
  return { parts, half: new THREE.Vector3(0.62, total / 2, 0.62), center: new THREE.Vector3(0, total / 2, 0), colors: [T.stone, T.stoneD, T.stone] };
}

function wallModel(len = 2.9): PropModel {
  const parts = [box(len, 0.85, 0.6, T.stoneD, { y: 0.425 }), box(len + 0.12, 0.16, 0.74, T.cap, { y: 0.92 })];
  for (let i = 0; i < 3; i++) parts.push(box(len / 3 - 0.06, 0.32, 0.64, T.stone, { x: -len / 3 + (i * len) / 3, y: 0.55 + (i % 2) * 0.05 }));
  return { parts, half: new THREE.Vector3(len / 2 + 0.06, 0.5, 0.37), center: new THREE.Vector3(0, 0.5, 0), colors: [T.stone, T.stoneD, T.cap] };
}

function stallModel(cloth: number[]): PropModel {
  const parts: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  // Counter
  parts.push(box(3.0, 1.0, 1.1, T.wood, { y: 0.5 }));
  parts.push(box(3.1, 0.1, 1.2, T.woodD, { y: 1.02 }));
  for (let i = 0; i < 4; i++) parts.push(box(0.06, 0.9, 0.04, T.woodD, { x: -1.2 + i * 0.8, y: 0.5, z: 0.56 }));
  // Posts (back)
  for (const x of [-1.45, 1.45]) parts.push(box(0.16, 2.9, 0.16, T.woodD, { x, y: 1.45, z: -0.5 }));
  for (const x of [-1.45, 1.45]) parts.push(box(0.14, 2.4, 0.14, T.woodD, { x, y: 1.2, z: 0.9 }));
  // Striped canopy
  for (let i = 0; i < 6; i++) parts.push(box(0.54, 0.08, 2.1, cloth[i % 2], { x: -1.35 + i * 0.54, y: 2.65, z: 0.25, rx: 0.22 }));
  for (let i = 0; i < 6; i++) parts.push(cone(0.27, 0.3, 3, cloth[i % 2], { x: -1.35 + i * 0.54, y: 2.33, z: 1.32, rx: Math.PI, sz: 0.3 }));
  // Goods: fruit, pots, cloth rolls
  const fruit = [0xe85030, 0xf0b030, 0x8cc040, 0xa040a0];
  for (let i = 0; i < 9; i++) parts.push(ico(0.13, fruit[i % 4], { x: -1.2 + (i % 5) * 0.28, y: 1.17, z: -0.25 + Math.floor(i / 5) * 0.28 }));
  parts.push(cyl(0.18, 0.14, 0.35, 7, 0xc06a40, { x: 0.8, y: 1.25, z: -0.1 }));
  parts.push(cyl(0.15, 0.12, 0.28, 7, 0x4a8ab0, { x: 1.15, y: 1.21, z: 0.15 }));
  parts.push(cyl(0.1, 0.1, 0.8, 6, cloth[0], { x: 0.4, y: 1.17, z: 0.2, rz: Math.PI / 2 }));
  // Hanging lantern
  parts.push(box(0.03, 0.4, 0.03, 0x2a2020, { x: 1.2, y: 2.25, z: 1.0 }));
  parts.push(box(0.26, 0.32, 0.26, 0x3a2a24, { x: 1.2, y: 1.95, z: 1.0 }));
  glow.push(box(0.2, 0.26, 0.28, 0xffc060, { x: 1.2, y: 1.95, z: 1.0 }));
  return {
    parts,
    glow,
    half: new THREE.Vector3(1.55, 0.6, 0.62),
    center: new THREE.Vector3(0, 0.6, 0),
    colors: [T.wood, T.woodD, cloth[0], cloth[1]],
    extra: [{ half: new THREE.Vector3(1.55, 0.2, 1.1), center: new THREE.Vector3(0, 2.6, 0.25) }],
  };
}

function planterModel(): PropModel {
  const parts = [box(1.5, 0.65, 1.5, T.stoneD, { y: 0.325 }), box(1.62, 0.12, 1.62, T.stone, { y: 0.7 }), box(1.3, 0.1, 1.3, 0x5a3a2a, { y: 0.66 })];
  parts.push(cyl(0.16, 0.24, 2.0, 6, 0x6b4a30, { y: 1.6 }));
  const leaf = T.leaves[Math.floor(Math.random() * T.leaves.length)];
  const crown: THREE.BufferGeometry[] = [];
  if (T.pine) {
    // Snow-dusted pine: stacked cones with white caps.
    for (let i = 0; i < 3; i++) {
      const r = 1.15 - i * 0.3;
      crown.push(cone(r, 1.1, 8, leaf[i % 2], { y: 1.7 + i * 0.75 }));
      crown.push(cone(r * 0.62, 0.42, 8, 0xf4fbff, { y: 2.05 + i * 0.75 }));
    }
  } else {
    crown.push(ico(1.0, leaf[0], { y: 2.9, sx: 1.1, sz: 1.1 }));
    crown.push(ico(0.7, leaf[1], { x: 0.5, y: 2.4, z: 0.3 }));
    crown.push(ico(0.6, leaf[0], { x: -0.5, y: 3.4, z: -0.2 }));
  }
  if (T.flowers) for (let i = 0; i < 6; i++) crown.push(ico(0.14, i % 2 ? 0xff8ac8 : 0xffe27a, { x: Math.cos(i * 1.1) * 0.95, y: 2.6 + (i % 3) * 0.35, z: Math.sin(i * 1.1) * 0.95 }));
  return {
    parts,
    crown,
    half: new THREE.Vector3(0.8, 0.4, 0.8),
    center: new THREE.Vector3(0, 0.4, 0),
    colors: [T.stone, T.stoneD, leaf[0], leaf[1]],
    extra: [{ half: new THREE.Vector3(0.25, 1.3, 0.25), center: new THREE.Vector3(0, 2.0, 0) }],
  };
}

function lanternModel(): PropModel {
  const parts = [box(0.5, 0.25, 0.5, T.metal, { y: 0.12 }), box(0.14, 2.6, 0.14, T.metal, { y: 1.4 }), box(0.5, 0.06, 0.06, T.metal, { y: 2.6, x: 0.2 })];
  parts.push(box(0.42, 0.5, 0.42, T.metalD, { x: 0.42, y: 2.25 }));
  parts.push(cone(0.36, 0.25, 4, T.metalD, { x: 0.42, y: 2.62, ry: Math.PI / 4 }));
  const glow = [box(0.32, 0.4, 0.44, T.glow, { x: 0.42, y: 2.25 }), box(0.44, 0.4, 0.32, T.glow, { x: 0.42, y: 2.25 })];
  return { parts, glow, half: new THREE.Vector3(0.3, 1.4, 0.3), center: new THREE.Vector3(0, 1.4, 0), colors: [T.metal, T.glow] };
}

export class Prop {
  broken = false;
  respawnT = 0;
  spawnAnim = 1;
  readonly invRot: THREE.Quaternion;
  readonly worldCenter = new THREE.Vector3();
  body: RAPIER.RigidBody | null = null;
  constructor(
    readonly kind: PropKind,
    readonly mesh: THREE.Group,
    readonly model: PropModel,
    readonly pos: THREE.Vector3,
    readonly rotY: number,
  ) {
    this.invRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -rotY);
    this.worldCenter.copy(model.center).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(pos);
  }

  /** Sphere vs oriented box test (also checks extra boxes). */
  intersectsSphere(p: THREE.Vector3, r: number): boolean {
    const local = _v.subVectors(p, this.pos).applyQuaternion(this.invRot);
    const boxes = [{ half: this.model.half, center: this.model.center }, ...(this.model.extra || [])];
    for (const b of boxes) {
      const dx = Math.max(0, Math.abs(local.x - b.center.x) - b.half.x);
      const dy = Math.max(0, Math.abs(local.y - b.center.y) - b.half.y);
      const dz = Math.max(0, Math.abs(local.z - b.center.z) - b.half.z);
      if (dx * dx + dy * dy + dz * dz <= r * r) return true;
    }
    return false;
  }
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

interface Chunk {
  body: RAPIER.RigidBody;
  size: THREE.Vector3;
  color: THREE.Color;
  life: number;
  max: number;
}

export class PropManager {
  readonly props: Prop[] = [];
  private byCollider = new Map<number, Prop>();
  private chunks: Chunk[] = [];
  /** Debris collider handle → volume (for impact sounds). */
  readonly chunkHandles = new Map<number, number>();
  private chunkMesh: THREE.InstancedMesh;
  private readonly maxChunks = 320;
  private glowMat = (() => {
    const m = glowMaterial(true);
    m.color.setScalar(1.5); // lanterns softly bloom
    return m;
  })();
  onBreak: ((p: Prop, at: THREE.Vector3) => void) | null = null;
  private dust: [number, number];

  constructor(
    private scene: THREE.Scene,
    private physics: Physics,
    private vfx: VFX,
    private chunksPerProp: number,
    stage: StageId = 'plaza',
  ) {
    T = THEMES[stage];
    this.dust = T.dust;
    this.chunkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toonMaterial(0xffffff), this.maxChunks);
    this.chunkMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.maxChunks * 3), 3);
    this.chunkMesh.count = 0;
    this.chunkMesh.castShadow = true;
    this.chunkMesh.frustumCulled = false;
    scene.add(this.chunkMesh);
    this.layout(stage);
  }

  private layout(stage: StageId): void {
    const add = (kind: PropKind, model: PropModel, a: number, r: number, face = true, rotOff = 0) => {
      const pos = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      const rotY = face ? Math.atan2(-pos.x, -pos.z) + rotOff : rotOff;
      this.spawn(kind, model, pos, rotY);
    };
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      if (stage === 'plaza') {
        // Market stalls facing the center
        add('stall', stallModel(CLOTHS[i]), a, 14.5);
        add('crate', crateModel(1.1), a + 0.16, 15.6, false, rand(0, 1));
        add('crate', doubleCrate(), a - 0.17, 15.2, false, rand(0, 1));
      } else {
        // Supply caches; Verdant keeps this ring clear for its mushrooms.
        const r = stage === 'verdant' ? 17 : 15;
        add('crate', doubleCrate(), a + 0.1, r, false, rand(0, 1));
        add('crate', crateModel(1.1), a - 0.06, r + 0.6, false, rand(0, 1));
        add('barrel', barrelModel(), a + 0.24, r - 0.5, false, rand(0, TAU));
      }
    }
    // Pillar ring
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * TAU) / 8;
      add('pillar', pillarModel(T.broken.includes(i), T.banners[i % T.banners.length]), a, 21);
    }
    // Barrels near pillars
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 8 + (i * TAU) / 6 + 0.25;
      add('barrel', barrelModel(), a, 19.4, false, rand(0, TAU));
    }
    // Inner planters (Verdant grows a second, outer ring)
    for (let i = 0; i < 4; i++) add('planter', planterModel(), (i * Math.PI) / 2, 9);
    if (stage === 'verdant') for (let i = 0; i < 4; i++) add('planter', planterModel(), (i * Math.PI) / 2 + Math.PI / 4 + 0.42, 16.5);
    // Low walls near the edge, tucked inside the dome
    for (let g = 0; g < 4; g++) {
      const base = (g * Math.PI) / 2;
      for (let k = -1; k <= 1; k++) add('wall', wallModel(), base + k * 0.125, ARENA_RADIUS - 2.8);
    }
    // Lanterns
    for (let i = 0; i < 8; i++) add('lantern', lanternModel(), (i * TAU) / 8 + Math.PI / 4 + 0.32, 24.5);
  }

  private spawn(kind: PropKind, model: PropModel, pos: THREE.Vector3, rotY: number): void {
    const group = new THREE.Group();
    const solid = (parts: THREE.BufferGeometry[]) => {
      const geo = merge(parts.map((p) => p.clone()), true);
      const mesh = new THREE.Mesh(geo, SHARED.toonVC);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.add(new THREE.Mesh(geo, SHARED.outline));
      group.add(mesh);
      return mesh;
    };
    solid(model.parts);
    if (model.crown?.length) solid(model.crown).name = 'crown';
    if (model.glow?.length) {
      const g = new THREE.Mesh(merge(model.glow.map((p) => p.clone()), false), this.glowMat);
      group.add(g);
    }
    group.position.copy(pos);
    group.rotation.y = rotY;
    this.scene.add(group);
    const prop = new Prop(kind, group, model, pos, rotY);
    this.props.push(prop);
    this.createBody(prop);
  }

  private createBody(prop: Prop): void {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), prop.rotY);
    const body = this.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(prop.pos.x, prop.pos.y, prop.pos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    const boxes = [{ half: prop.model.half, center: prop.model.center }, ...(prop.model.extra || [])];
    for (const b of boxes) {
      const c = this.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z)
          .setTranslation(b.center.x, b.center.y, b.center.z)
          .setFriction(0)
          .setCollisionGroups(groups(GROUP.PROP, GROUP.FIGHTER)),
        body,
      );
      this.byCollider.set(c.handle, prop);
    }
    prop.body = body;
  }

  propForCollider(c: RAPIER.Collider): Prop | undefined {
    return this.byCollider.get(c.handle);
  }

  /** Shatter a prop into physics chunks flying along `dir`. */
  break(prop: Prop, at: THREE.Vector3, dir: THREE.Vector3, power = 8): void {
    if (prop.broken) return;
    prop.broken = true;
    prop.respawnT = 28 + rand(0, 8);
    prop.mesh.visible = false;
    if (prop.body) {
      for (let i = 0; i < prop.body.numColliders(); i++) this.byCollider.delete(prop.body.collider(i).handle);
      this.physics.world.removeRigidBody(prop.body);
      prop.body = null;
    }
    const n = this.chunksPerProp + (prop.kind === 'stall' || prop.kind === 'pillar' ? 4 : 0);
    const half = prop.model.half;
    const d = dir.clone().setY(0);
    if (d.lengthSq() < 1e-4) d.set(rand(-1, 1), 0, rand(-1, 1));
    d.normalize();
    for (let i = 0; i < n; i++) {
      if (this.chunks.length >= this.maxChunks) this.removeChunk(0);
      const local = new THREE.Vector3(rand(-half.x, half.x) * 0.8, rand(-half.y, half.y) * 0.8, rand(-half.z, half.z) * 0.8).add(prop.model.center);
      local.applyAxisAngle(new THREE.Vector3(0, 1, 0), prop.rotY).add(prop.pos);
      const sz = new THREE.Vector3(rand(0.2, 0.55), rand(0.2, 0.5), rand(0.2, 0.55)).multiplyScalar(prop.kind === 'pillar' ? 1.4 : 1);
      const body = this.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(local.x, local.y, local.z)
          .setLinvel(d.x * power * rand(0.4, 1.1) + rand(-3, 3), rand(3, 8), d.z * power * rand(0.4, 1.1) + rand(-3, 3))
          .setAngvel({ x: rand(-8, 8), y: rand(-8, 8), z: rand(-8, 8) })
          .setLinearDamping(0.2)
          .setAngularDamping(0.4),
      );
      this.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(sz.x / 2, sz.y / 2, sz.z / 2)
          .setDensity(1.5)
          .setFriction(0.8)
          .setRestitution(0.2)
          .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(18)
          .setCollisionGroups(groups(GROUP.CHUNK, GROUP.ARENA | GROUP.CHUNK | GROUP.DOME)),
        body,
      );
      this.chunkHandles.set(body.collider(0).handle, sz.x * sz.y * sz.z);
      const color = new THREE.Color(prop.model.colors[i % prop.model.colors.length]);
      const life = rand(4, 6.5);
      this.chunks.push({ body, size: sz, color, life, max: life });
    }
    const c = prop.worldCenter;
    this.vfx.burst(c, { count: 18, color: this.dust[0], color2: this.dust[1], speed: [2, 7], up: 2, life: [0.5, 1.1], size: [0.35, 0.7], sizeEnd: 0.2, shape: 'puff', additive: false, drag: 2.5, radius: 0.6 });
    this.vfx.burst(c, { count: 10, color: prop.model.colors[0], speed: [4, 10], up: 4, gravity: 22, life: [0.6, 1.0], size: [0.1, 0.22], shape: 'tetra', additive: false });
    this.onBreak?.(prop, at);
  }

  /** Breaks every prop overlapping a sphere (blasts, slams). Returns count. */
  breakInRadius(center: THREE.Vector3, radius: number, power = 9): number {
    let n = 0;
    for (const p of this.props) {
      if (p.broken) continue;
      if (p.intersectsSphere(center, radius)) {
        this.break(p, center, _p.subVectors(p.worldCenter, center), power);
        n++;
      }
    }
    return n;
  }

  /** First unbroken prop that overlaps the sphere. */
  hitTest(center: THREE.Vector3, radius: number): Prop | null {
    for (const p of this.props) if (!p.broken && p.intersectsSphere(center, radius)) return p;
    return null;
  }

  private removeChunk(i: number): void {
    const ch = this.chunks[i];
    if (ch.body.numColliders()) this.chunkHandles.delete(ch.body.collider(0).handle);
    this.physics.world.removeRigidBody(ch.body);
    this.chunks.splice(i, 1);
  }

  update(dt: number, occupied: (p: THREE.Vector3, r: number) => boolean): void {
    let n = 0;
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const ch = this.chunks[i];
      ch.life -= dt;
      const t = ch.body.translation();
      if (ch.life <= 0 || t.y < -40) this.removeChunk(i);
    }
    for (const ch of this.chunks) {
      const t = ch.body.translation();
      const r = ch.body.rotation();
      const k = clamp(ch.life / 0.8, 0, 1);
      _p.set(t.x, t.y, t.z);
      _q.set(r.x, r.y, r.z, r.w);
      _s.copy(ch.size).multiplyScalar(k);
      _m.compose(_p, _q, _s);
      this.chunkMesh.setMatrixAt(n, _m);
      this.chunkMesh.setColorAt(n, _c.copy(ch.color));
      n++;
    }
    this.chunkMesh.count = n;
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;

    for (const p of this.props) {
      if (p.broken) {
        p.respawnT -= dt;
        if (p.respawnT <= 0 && !occupied(p.worldCenter, Math.max(p.model.half.x, p.model.half.z) + 1.2)) {
          p.broken = false;
          p.spawnAnim = 0;
          p.mesh.visible = true;
          this.createBody(p);
          this.vfx.burst(p.worldCenter, { count: 10, color: 0xfff0c0, speed: [1, 3], life: [0.4, 0.8], size: [0.1, 0.2], shape: 'cube', radius: 1 });
        }
      } else if (p.spawnAnim < 1) {
        p.spawnAnim = Math.min(1, p.spawnAnim + dt * 3);
        const e = 1 - Math.pow(1 - p.spawnAnim, 3);
        p.mesh.scale.set(1, e, 1);
      }
    }
  }

  dispose(): void {
    for (const p of this.props) this.scene.remove(p.mesh);
    this.scene.remove(this.chunkMesh);
    this.chunkMesh.geometry.dispose();
    (this.chunkMesh.material as THREE.Material).dispose();
    this.glowMat.dispose();
  }
}
