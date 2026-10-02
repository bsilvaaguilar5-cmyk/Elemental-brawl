import * as THREE from 'three';
import { RAPIER, GROUP, groups } from '../world/physics';
import { box, merge, SHARED, dodeca } from '../render/toon';
import { rand } from '../core/math';
import type { Fighter } from './fighter';
import type { Match } from '../game/match';

export interface Effect {
  /** Return false when finished. */
  update(dt: number): boolean;
  dispose?(): void;
}

export interface ZoneOpts {
  owner: Fighter;
  pos: THREE.Vector3;
  radius: number;
  life: number;
  color: number;
  follow?: boolean;
  tick?: number;
  height?: number;
  includeOwner?: boolean;
  fill?: number;
  onTick?(z: Zone, inside: Fighter[]): void;
  onInside?(z: Zone, e: Fighter, dt: number): void;
  onUpdate?(z: Zone, dt: number): void;
  onEnd?(z: Zone): void;
}

const _d = new THREE.Vector3();

function zoneVisual(radius: number, color: number, fill: number): THREE.Group {
  const g = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), fillMat);
  disc.rotation.x = -Math.PI / 2;
  g.add(disc);
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  ringMat.color.multiplyScalar(1.8);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.58, 6), ringMat);
  inner.rotation.x = -Math.PI / 2;
  inner.name = 'spin';
  g.add(inner);
  g.scale.setScalar(radius);
  g.renderOrder = 1;
  return g;
}

export class Zone {
  readonly pos: THREE.Vector3;
  radius: number;
  life: number;
  age = 0;
  alive = true;
  readonly visual: THREE.Group;
  private tickAcc = 0;
  data: Record<string, unknown> = {};
  constructor(
    private match: Match,
    readonly o: ZoneOpts,
  ) {
    this.pos = o.pos.clone();
    this.pos.y = Math.max(0, this.pos.y);
    this.radius = o.radius;
    this.life = o.life;
    this.visual = zoneVisual(o.radius, o.color, o.fill ?? 0.16);
    this.visual.position.copy(this.pos).setY(0.05);
    match.scene.add(this.visual);
  }

  get owner(): Fighter {
    return this.o.owner;
  }

  inside(): Fighter[] {
    const out: Fighter[] = [];
    for (const e of this.match.fighters) {
      if (!e.alive) continue;
      if (e === this.o.owner && !this.o.includeOwner) continue;
      _d.subVectors(e.pos, this.pos);
      if (Math.abs(_d.y) > (this.o.height ?? 3)) continue;
      _d.y = 0;
      if (_d.length() <= this.radius + 0.3) out.push(e);
    }
    return out;
  }

  update(dt: number): void {
    this.age += dt;
    if (this.o.follow && this.o.owner.alive) {
      this.pos.copy(this.o.owner.pos);
      this.pos.y = Math.max(0, this.o.owner.groundY);
    }
    const ins = this.inside();
    if (this.o.onInside) for (const e of ins) this.o.onInside(this, e, dt);
    if (this.o.tick && this.o.onTick) {
      this.tickAcc += dt;
      while (this.tickAcc >= this.o.tick) {
        this.tickAcc -= this.o.tick;
        this.o.onTick(this, this.inside());
      }
    }
    this.o.onUpdate?.(this, dt);
    const fadeIn = Math.min(1, this.age * 6);
    const fadeOut = Math.min(1, (this.life - this.age) * 3);
    this.visual.position.copy(this.pos).setY(this.pos.y + 0.05);
    this.visual.scale.setScalar(this.radius * (0.6 + 0.4 * fadeIn));
    const k = Math.max(0, Math.min(fadeIn, fadeOut));
    this.visual.children.forEach((c, i) => {
      const mat = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = (i === 0 ? this.o.fill ?? 0.16 : 0.85) * k * (0.85 + 0.15 * Math.sin(this.age * 8));
    });
    const spin = this.visual.getObjectByName('spin');
    if (spin) spin.rotation.z += dt * 1.5;
    if (this.age >= this.life || (this.o.follow && !this.o.owner.alive)) {
      this.alive = false;
      this.o.onEnd?.(this);
    }
  }

  dispose(): void {
    this.match.scene.remove(this.visual);
    this.visual.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
  }
}

export class ZoneSystem {
  readonly list: Zone[] = [];
  constructor(private match: Match) {}
  spawn(o: ZoneOpts): Zone {
    const z = new Zone(this.match, o);
    this.list.push(z);
    return z;
  }
  update(dt: number): void {
    for (const z of this.list) if (z.alive) z.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (!this.list[i].alive) {
        this.list[i].dispose();
        this.list.splice(i, 1);
      }
    }
  }
  clear(): void {
    for (const z of this.list) z.dispose();
    this.list.length = 0;
  }
}

// ---------------------------------------------------------------------------
// Stone Wall (Gorran): a physical barrier that blocks bodies and projectiles.
// ---------------------------------------------------------------------------
export class StoneWall {
  alive = true;
  owner: Fighter | null = null;
  readonly mesh: THREE.Mesh;
  private body: RAPIER.RigidBody | null;
  private age = 0;
  private inv: THREE.Quaternion;
  constructor(
    private match: Match,
    readonly center: THREE.Vector3,
    readonly rotY: number,
    readonly half: THREE.Vector3,
    private life: number,
  ) {
    const parts: THREE.BufferGeometry[] = [];
    const w = half.x * 2;
    const h = half.y * 2;
    const d = half.z * 2;
    parts.push(box(w, h, d, 0x7d7368, { y: h / 2 }));
    for (let i = 0; i < 5; i++) parts.push(box(w / 5 - 0.05, rand(0.3, 0.6), d + 0.12, i % 2 ? 0x6a8a4a : 0x8a8074, { x: -w / 2 + w / 10 + (i * w) / 5, y: h - rand(0.1, 0.3) }));
    for (let i = 0; i < 4; i++) parts.push(dodeca(rand(0.3, 0.5), 0x8e8478, { x: rand(-w / 2, w / 2), y: rand(0.3, h - 0.3), z: (i % 2 ? 1 : -1) * (d / 2) }));
    const geo = merge(parts, true);
    this.mesh = new THREE.Mesh(geo, SHARED.toonVC);
    this.mesh.castShadow = true;
    this.mesh.add(new THREE.Mesh(geo, SHARED.outline));
    this.mesh.position.copy(center).setY(0);
    this.mesh.rotation.y = rotY;
    this.mesh.scale.y = 0.01;
    match.scene.add(this.mesh);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this.inv = q.clone().invert();
    this.body = match.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, half.y, center.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    match.physics.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(0).setCollisionGroups(groups(GROUP.WALL, GROUP.FIGHTER)),
      this.body,
    );
  }

  blocks(p: THREE.Vector3, r: number): boolean {
    if (!this.alive || this.age < 0.08) return false;
    const l = _d.set(p.x - this.center.x, p.y - this.half.y, p.z - this.center.z).applyQuaternion(this.inv);
    return Math.abs(l.x) <= this.half.x + r && Math.abs(l.y) <= this.half.y + r && Math.abs(l.z) <= this.half.z + r;
  }

  chip(p: THREE.Vector3): void {
    this.match.vfx.burst(p, { count: 8, color: 0x8a8074, speed: [2, 6], gravity: 18, life: [0.4, 0.7], size: [0.1, 0.2], shape: 'tetra', additive: false });
  }

  update(dt: number): void {
    this.age += dt;
    this.mesh.scale.y = Math.min(1, this.age / 0.14);
    if (this.age >= this.life) this.crumble();
  }

  crumble(): void {
    if (!this.alive) return;
    this.alive = false;
    const c = this.center.clone().setY(this.half.y);
    this.match.vfx.burst(c, { count: 26, color: 0x8a8074, color2: 0x6a8a4a, speed: [2, 7], up: 3, gravity: 20, life: [0.5, 1.0], size: [0.2, 0.4], shape: 'tetra', additive: false, radius: this.half.x });
    this.match.vfx.burst(c, { count: 12, color: 0xd8ccbc, speed: [1, 3], life: [0.6, 1.0], size: [0.4, 0.7], sizeEnd: 0.2, shape: 'puff', additive: false, radius: this.half.x });
    this.dispose();
  }

  dispose(): void {
    this.match.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    if (this.body) {
      this.match.physics.world.removeRigidBody(this.body);
      this.body = null;
    }
  }
}
