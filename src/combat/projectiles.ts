// Short-lived moving hitboxes: sound waves, thrown boulders, homing shards,
// bouncing potatoes. They never linger: each has a hard lifetime and expires
// on contact, on the floor or against the dome. A fighter with an active
// reflect shell (Magnus's Prism Aegis) sends them back at their owner.
import * as THREE from 'three';
import { domeDepth } from '../world/dome';
import { ELEMENT_COLORS, impactFx } from '../render/vfx';
import { GLOBAL as G } from '../config/characters';
import type { Fighter } from './fighter';
import type { ElementId, HitResult, HitSpec } from './types';
import type { Match } from '../game/match';

export type ExpireReason = 'life' | 'hit' | 'ground' | 'dome';

export interface ProjectileOpts {
  owner: Fighter;
  element: ElementId;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  life: number;
  /** Hit spec for a target (damage is scaled by reflections). */
  spec(p: Projectile, target: Fighter): HitSpec;
  gravity?: number;
  /** Pass through and hit several fighters. */
  pierce?: boolean;
  /** Turn rate (rad/s) toward the nearest enemy of the owner. */
  homing?: number;
  /** Floor bounces before it expires on the ground. */
  bounces?: number;
  /** Radius growth per second (expanding wave fronts). */
  grow?: number;
  reflectable?: boolean;
  /** Skip targets this returns false for (e.g. ground waves miss airborne fighters). */
  filter?(p: Projectile, target: Fighter): boolean;
  /** Visual; positioned and oriented every frame, removed on expiry. */
  mesh?: THREE.Object3D;
  onUpdate?(p: Projectile, dt: number): void;
  onHit?(p: Projectile, target: Fighter, result: HitResult): void;
  onBounce?(p: Projectile): void;
  onExpire?(p: Projectile, reason: ExpireReason): void;
}

export class Projectile {
  owner: Fighter;
  readonly pos: THREE.Vector3;
  readonly vel: THREE.Vector3;
  radius: number;
  t = 0;
  alive = true;
  damageMult = 1;
  reflected = false;
  bounces: number;
  readonly hitSet = new Set<Fighter>();
  readonly data: Record<string, unknown> = {};

  constructor(readonly o: ProjectileOpts) {
    this.owner = o.owner;
    this.pos = o.pos.clone();
    this.vel = o.vel.clone();
    this.radius = o.radius;
    this.bounces = o.bounces ?? 0;
  }
}

const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

export class ProjectileSystem {
  readonly list: Projectile[] = [];

  constructor(private match: Match) {}

  spawn(o: ProjectileOpts): Projectile {
    const p = new Projectile(o);
    if (o.mesh) {
      o.mesh.position.copy(p.pos);
      this.match.scene.add(o.mesh);
    }
    this.list.push(p);
    return p;
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.alive) this.step(p, dt);
      if (!p.alive) {
        this.list.splice(i, 1);
        if (p.o.mesh) {
          this.match.scene.remove(p.o.mesh);
          disposeObject(p.o.mesh);
        }
      }
    }
  }

  private expire(p: Projectile, reason: ExpireReason): void {
    if (!p.alive) return;
    p.alive = false;
    p.o.onExpire?.(p, reason);
  }

  private step(p: Projectile, dt: number): void {
    const o = p.o;
    p.t += dt;
    if (p.t >= o.life) return this.expire(p, 'life');
    // Homing toward the owner's nearest enemy.
    if (o.homing) {
      let best: Fighter | null = null;
      let bd = 26;
      for (const e of this.match.fighters) {
        if (e === p.owner || !e.alive || e.hidden || p.owner.isAlly(e)) continue;
        const d = e.pos.distanceTo(p.pos);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best) {
        const sp = p.vel.length();
        _d.subVectors(best.chest(), p.pos).normalize().multiplyScalar(sp);
        p.vel.lerp(_d, Math.min(1, o.homing * dt)).setLength(sp);
      }
    }
    if (o.gravity) p.vel.y -= o.gravity * dt;
    p.pos.addScaledVector(p.vel, dt);
    if (o.grow) p.radius += o.grow * dt;
    // Floor and dome.
    const floor = 0;
    if (p.pos.y - p.radius * 0.5 < floor && p.vel.y < 0) {
      if (p.bounces > 0) {
        p.bounces--;
        p.pos.y = floor + p.radius * 0.5;
        p.vel.y = Math.abs(p.vel.y) * 0.62 + 4;
        p.vel.x *= 0.9;
        p.vel.z *= 0.9;
        o.onBounce?.(p);
      } else if (o.gravity) {
        return this.expire(p, 'ground');
      }
    }
    if (domeDepth(p.pos, G.dome.pad) > 0) return this.expire(p, 'dome');
    // Hits
    for (const f of this.match.fighters) {
      if (!f.alive || f === p.owner || p.hitSet.has(f) || f.invuln > 0 || p.owner.isAlly(f)) continue;
      const dy = Math.max(Math.abs(p.pos.y - f.pos.y) - G.capsule.halfHeight, 0);
      const dx = p.pos.x - f.pos.x;
      const dz = p.pos.z - f.pos.z;
      if (dx * dx + dz * dz + dy * dy > (p.radius + G.capsule.radius) ** 2) continue;
      if (o.filter && !o.filter(p, f)) continue;
      p.hitSet.add(f);
      if (f.reflecting > 0 && o.reflectable !== false) {
        this.reflect(p, f);
        return;
      }
      const s = o.spec(p, f);
      s.damage *= p.damageMult;
      const r = this.match.combat.applyHit(p.owner, f, s, p.pos);
      o.onHit?.(p, f, r);
      if (!o.pierce) return this.expire(p, 'hit');
    }
    o.onUpdate?.(p, dt);
    if (o.mesh) {
      o.mesh.position.copy(p.pos);
      const sp = p.vel.length();
      if (sp > 0.1) o.mesh.quaternion.slerp(_q.setFromUnitVectors(Z, _d.copy(p.vel).divideScalar(sp)), Math.min(1, dt * 20));
    }
  }

  /** Bounce a projectile back at its owner from a reflecting fighter. */
  private reflect(p: Projectile, by: Fighter): void {
    const mt = this.match;
    const back = p.owner.alive ? _d.subVectors(p.owner.chest(), p.pos).normalize() : p.vel.clone().negate().normalize();
    const sp = Math.max(18, p.vel.length() * 1.25);
    p.vel.copy(back).multiplyScalar(sp);
    p.owner = by;
    p.reflected = true;
    p.damageMult *= 1.5;
    p.hitSet.clear();
    p.hitSet.add(by);
    p.t = Math.min(p.t, p.o.life * 0.3);
    const ec = ELEMENT_COLORS[by.def.element];
    mt.vfx.shieldHit(by.chest(), back, ec.light, 1.4);
    impactFx(mt.vfx, p.pos, by.def.element, true, back);
    mt.audio.play('shatter', { pos: by.pos, pitch: 1.6, vol: 0.7 });
    mt.hud.popup('REFLECT!', by.pos, ec.light, 'big');
  }

  clear(): void {
    for (const p of this.list) {
      if (p.o.mesh) {
        this.match.scene.remove(p.o.mesh);
        disposeObject(p.o.mesh);
      }
    }
    this.list.length = 0;
  }
}

function disposeObject(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    // fxmesh flags cached geometry/materials on the mesh; never dispose those.
    if (m.geometry && !m.userData.sharedGeo) m.geometry.dispose();
    const mat = m.material as THREE.Material | undefined;
    if (mat && !Array.isArray(mat) && !m.userData.sharedMat) mat.dispose();
  });
}
