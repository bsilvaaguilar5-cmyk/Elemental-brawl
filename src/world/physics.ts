import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export { RAPIER };

export const GROUP = {
  ARENA: 1,
  FIGHTER: 2,
  CHUNK: 4,
  PROP: 8,
  WALL: 16,
  DOME: 32,
} as const;

export function groups(member: number, filter: number): number {
  return ((member & 0xffff) << 16) | (filter & 0xffff);
}

/** Interaction groups used for "what counts as solid ground / cover" queries. */
export const SOLID_QUERY = groups(0xffff, GROUP.ARENA | GROUP.PROP | GROUP.WALL);

let initPromise: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  if (!initPromise) initPromise = RAPIER.init();
  return initPromise;
}

export interface RayHit {
  dist: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  collider: RAPIER.Collider;
}

export const GRAVITY = -32;

export class Physics {
  readonly world: RAPIER.World;
  /** Contact-force events from the last step (impacts loud enough to hear). */
  private events = new RAPIER.EventQueue(true);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
  }

  step(dt: number): void {
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step(this.events);
  }

  /** Impacts from the last step: collider handles and the total contact force (N). */
  drainImpacts(fn: (h1: number, h2: number, force: number) => void): void {
    this.events.drainContactForceEvents((e) => fn(e.collider1(), e.collider2(), e.totalForceMagnitude()));
  }

  castRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    filterGroups = SOLID_QUERY,
    exclude?: RAPIER.RigidBody,
  ): RayHit | null {
    this.ray.origin = { x: origin.x, y: origin.y, z: origin.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = this.world.castRayAndGetNormal(this.ray, maxDist, true, undefined, filterGroups, undefined, exclude);
    if (!hit) return null;
    const d = hit.timeOfImpact;
    return {
      dist: d,
      point: new THREE.Vector3(origin.x + dir.x * d, origin.y + dir.y * d, origin.z + dir.z * d),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      collider: hit.collider,
    };
  }

  dispose(): void {
    this.events.free();
    this.world.free();
  }
}
