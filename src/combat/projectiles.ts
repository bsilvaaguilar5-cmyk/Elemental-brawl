import * as THREE from 'three';
import { distPointSegment, rand } from '../core/math';
import { ARENA_RADIUS } from '../world/arena';
import { ELEMENT_COLORS } from '../render/vfx';
import { domeDepth } from '../world/dome';
import type { Fighter } from './fighter';
import type { HitResult, HitSpec } from './types';
import type { Match } from '../game/match';

export interface ProjectileOpts {
  owner: Fighter;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  life: number;
  spec: HitSpec;
  mesh: THREE.Object3D;
  pierce?: boolean;
  homing?: number;
  target?: Fighter | null;
  gravity?: number;
  spin?: number;
  /** Re-hit the same fighter after this interval (multi-hit swarms). */
  hitInterval?: number;
  breaksProps?: boolean;
  /** Particles emitted per second along the path. */
  emit?: (p: Projectile, dt: number) => void;
  onHit?: (p: Projectile, target: Fighter, result: HitResult) => void;
  onExpire?: (p: Projectile, reason: 'life' | 'ground' | 'wall' | 'prop' | 'hit') => void;
  onUpdate?: (p: Projectile, dt: number) => void;
  orient?: boolean;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();

export class Projectile {
  owner: Fighter;
  readonly pos: THREE.Vector3;
  readonly vel: THREE.Vector3;
  radius: number;
  life: number;
  age = 0;
  spec: HitSpec;
  mesh: THREE.Object3D;
  alive = true;
  reflected = false;
  private hitTimes = new Map<Fighter, number>();
  constructor(
    private match: Match,
    readonly o: ProjectileOpts,
  ) {
    this.owner = o.owner;
    this.pos = o.pos.clone();
    this.vel = o.vel.clone();
    this.radius = o.radius;
    this.life = o.life;
    this.spec = { ...o.spec };
    this.mesh = o.mesh;
    this.mesh.position.copy(this.pos);
    match.scene.add(this.mesh);
  }

  /** Still Water: send it back at its owner, stronger. */
  reflect(newOwner: Fighter, mult: number, speed?: number): void {
    const back = this.owner;
    this.owner = newOwner;
    this.reflected = true;
    this.age = 0;
    this.life = Math.max(this.life, 1.6);
    this.spec = { ...this.spec, damage: this.spec.damage * mult, element: 'water', noCounter: true };
    const s = speed ?? this.vel.length();
    if (back.alive) this.vel.subVectors(back.chest(), this.pos).normalize().multiplyScalar(s);
    else this.vel.multiplyScalar(-1);
    this.o.target = back.alive ? back : null;
    this.o.homing = Math.max(this.o.homing ?? 0, 4);
    this.hitTimes.clear();
  }

  expire(reason: 'life' | 'ground' | 'wall' | 'prop' | 'hit'): void {
    if (!this.alive) return;
    this.alive = false;
    this.o.onExpire?.(this, reason);
    if (reason !== 'hit' && reason !== 'life') {
      const c = ELEMENT_COLORS[this.spec.element];
      this.match.vfx.burst(this.pos, { count: 8, color: c.light, color2: c.main, speed: [2, 6], life: [0.15, 0.35], size: [0.08, 0.16], shape: 'cube' });
    }
  }

  update(dt: number): void {
    const o = this.o;
    this.age += dt;
    if (this.age >= this.life) {
      this.expire('life');
      return;
    }
    if (o.homing && o.target && o.target.alive) {
      const speed = this.vel.length();
      _t.subVectors(o.target.chest(), this.pos).normalize().multiplyScalar(speed);
      this.vel.lerp(_t, Math.min(1, o.homing * dt)).setLength(speed);
    }
    if (o.gravity) this.vel.y -= o.gravity * dt;
    const steps = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.45));
    const sdt = dt / steps;
    for (let s = 0; s < steps && this.alive; s++) {
      _p.copy(this.pos);
      this.pos.addScaledVector(this.vel, sdt);
      this.collide(_p);
    }
    o.onUpdate?.(this, dt);
    o.emit?.(this, dt);
    this.mesh.position.copy(this.pos);
    if (o.orient !== false && this.vel.lengthSq() > 0.01) {
      _t.copy(this.pos).add(this.vel);
      this.mesh.lookAt(_t);
    }
    if (o.spin) this.mesh.rotateZ(o.spin * dt);
  }

  private collide(prev: THREE.Vector3): void {
    const m = this.match;
    // Fighters
    for (const e of m.fighters) {
      if (e === this.owner || !e.alive) continue;
      const last = this.hitTimes.get(e);
      if (last !== undefined && (!this.o.hitInterval || this.age - last < this.o.hitInterval)) continue;
      e.capsuleTop(_a);
      e.capsuleBottom(_b);
      if (distPointSegment(this.pos, _a, _b) > this.radius + 0.45) continue;
      this.hitTimes.set(e, this.age);
      const ownerBefore = this.owner;
      const res = m.combat.applyHit(this.owner, e, { ...this.spec, projectile: this }, prev);
      if (res === 'ignored') {
        this.hitTimes.delete(e);
        continue;
      }
      this.o.onHit?.(this, e, res);
      if (res === 'countered' && this.owner !== ownerBefore) return; // reflected
      if (!this.o.pierce && !this.o.hitInterval) {
        this.expire('hit');
        return;
      }
    }
    // Stone walls
    for (const w of m.walls) {
      if (w.blocks(this.pos, this.radius)) {
        w.chip(this.pos);
        this.expire('wall');
        return;
      }
    }
    // Props
    const prop = m.props.hitTest(this.pos, this.radius);
    if (prop) {
      if (this.o.breaksProps) {
        m.props.break(prop, this.pos, this.vel, this.vel.length() * 0.5);
        this.vel.multiplyScalar(0.8);
      } else {
        this.expire('prop');
        return;
      }
    }
    // Energy dome
    if (domeDepth(this.pos, this.radius) > 0) {
      m.dome.ripple(this.pos, ELEMENT_COLORS[this.spec.element].light, 0.7);
      this.expire('wall');
      return;
    }
    // Ground
    if (Math.hypot(this.pos.x, this.pos.z) <= ARENA_RADIUS && this.pos.y < this.radius * 0.6 && prev.y >= -0.5) {
      this.pos.y = this.radius * 0.6;
      this.expire('ground');
      return;
    }
    if (this.pos.y < -30) this.expire('life');
  }
}

export class ProjectileSystem {
  readonly list: Projectile[] = [];
  constructor(private match: Match) {}

  spawn(o: ProjectileOpts): Projectile {
    const p = new Projectile(this.match, o);
    this.list.push(p);
    return p;
  }

  update(dt: number): void {
    for (const p of this.list) if (p.alive) p.update(dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p.alive) {
        this.match.scene.remove(p.mesh);
        disposeMesh(p.mesh);
        this.list.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const p of this.list) {
      this.match.scene.remove(p.mesh);
      disposeMesh(p.mesh);
    }
    this.list.length = 0;
  }
}

function disposeMesh(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !m.userData.sharedGeo) m.geometry.dispose();
    const mat = m.material as THREE.Material | undefined;
    if (mat && !Array.isArray(mat) && !m.userData.sharedMat) mat.dispose();
  });
}

/** Simple standard projectile emitter: element-colored trail particles. */
export function trailEmitter(color: number, color2: number, rate = 60, size: [number, number] = [0.1, 0.2], shape: 'cube' | 'puff' | 'spark' | 'tetra' = 'cube') {
  let acc = 0;
  return (p: Projectile, dt: number) => {
    acc += dt * rate;
    const n = Math.floor(acc);
    acc -= n;
    if (n > 0) {
      p.owner.match.vfx.burst(p.pos, { count: n, color, color2, speed: [0.2, 1.2], life: [0.2, 0.45], size, shape, radius: p.radius * 0.6, spin: rand(4, 10) });
    }
  };
}
