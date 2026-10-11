// Small helpers shared by several kits: tethers (water ropes, vines,
// plasma links), simple lines of travel and pulling a fighter somewhere.
import * as THREE from 'three';
import { beam } from '../combat/fxmesh';
import type { Fighter } from '../combat/fighter';
import type { Match } from '../game/match';

const _a = new THREE.Vector3();

/** A glowing rope between two points, rebuilt every frame by `set`. */
export class Tether {
  readonly mesh: THREE.Mesh;
  private removed = false;

  constructor(
    private match: Match,
    color: number,
    readonly width = 0.12,
  ) {
    this.mesh = beam(color, width);
    this.mesh.visible = false;
    match.scene.add(this.mesh);
  }

  set(from: THREE.Vector3, to: THREE.Vector3, wobble = 0): void {
    if (this.removed) return;
    const len = from.distanceTo(to);
    this.mesh.visible = len > 0.05;
    this.mesh.position.copy(from);
    this.mesh.lookAt(to);
    this.mesh.scale.set(this.width * (1 + wobble), this.width * (1 + wobble), len);
  }

  dispose(): void {
    if (this.removed) return;
    this.removed = true;
    this.match.scene.remove(this.mesh);
  }
}

/** Remove a tether stored in move data, if any. */
export function dropTether(data: Record<string, unknown>, key = 'tether'): void {
  (data[key] as Tether | undefined)?.dispose();
  data[key] = undefined;
}

/** Point on the floor `dist` ahead of a fighter along its facing. */
export function floorAhead(f: Fighter, dist: number, out = new THREE.Vector3()): THREE.Vector3 {
  return f.forward(out).multiplyScalar(dist).add(f.pos).setY(Math.max(0, f.groundY));
}

/** Move a held fighter toward a point over time (used by pulls and carries). */
export function dragToward(target: Fighter, to: THREE.Vector3, k: number): void {
  _a.copy(target.pos).lerp(to, k);
  target.teleport(_a);
  target.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
}
