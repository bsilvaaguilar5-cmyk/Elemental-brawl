import * as THREE from 'three';
import { GLOBAL as G } from '../config/characters';
import type { Fighter } from '../combat/fighter';

// ============================================================================
// Hitbox view (Settings → Show Hitboxes, or H in the Training Room): strike
// capsules flash for a moment when they are tested, and every fighter's body
// capsule (the hurtbox) is drawn as a wireframe.
// ============================================================================

const SEG = 14;
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Wireframe capsule from a to b (radius r) as line-segment vertex pairs. */
function capsulePoints(a: THREE.Vector3, b: THREE.Vector3, r: number): number[] {
  const axis = _w.subVectors(b, a);
  const len = axis.length();
  if (len < 1e-4) axis.set(0, 1, 0);
  else axis.divideScalar(len);
  // Two vectors perpendicular to the axis.
  _u.set(Math.abs(axis.y) < 0.9 ? 0 : 1, Math.abs(axis.y) < 0.9 ? 1 : 0, 0).cross(axis).normalize();
  _v.crossVectors(axis, _u).normalize();
  const pts: number[] = [];
  const ring = (c: THREE.Vector3) => {
    for (let i = 0; i < SEG; i++) {
      const a0 = (i / SEG) * Math.PI * 2;
      const a1 = ((i + 1) / SEG) * Math.PI * 2;
      pts.push(c.x + (_u.x * Math.cos(a0) + _v.x * Math.sin(a0)) * r, c.y + (_u.y * Math.cos(a0) + _v.y * Math.sin(a0)) * r, c.z + (_u.z * Math.cos(a0) + _v.z * Math.sin(a0)) * r);
      pts.push(c.x + (_u.x * Math.cos(a1) + _v.x * Math.sin(a1)) * r, c.y + (_u.y * Math.cos(a1) + _v.y * Math.sin(a1)) * r, c.z + (_u.z * Math.cos(a1) + _v.z * Math.sin(a1)) * r);
    }
  };
  ring(a);
  ring(b);
  for (let k = 0; k < 4; k++) {
    const ang = (k / 4) * Math.PI * 2;
    const ox = (_u.x * Math.cos(ang) + _v.x * Math.sin(ang)) * r;
    const oy = (_u.y * Math.cos(ang) + _v.y * Math.sin(ang)) * r;
    const oz = (_u.z * Math.cos(ang) + _v.z * Math.sin(ang)) * r;
    pts.push(a.x + ox, a.y + oy, a.z + oz, b.x + ox, b.y + oy, b.z + oz);
    // End caps (half arcs along the axis).
    pts.push(a.x + ox, a.y + oy, a.z + oz, a.x - axis.x * r, a.y - axis.y * r, a.z - axis.z * r);
    pts.push(b.x + ox, b.y + oy, b.z + oz, b.x + axis.x * r, b.y + axis.y * r, b.z + axis.z * r);
  }
  return pts;
}

function lines(pts: number[], color: number): THREE.LineSegments {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false });
  const l = new THREE.LineSegments(geo, mat);
  l.renderOrder = 20;
  l.frustumCulled = false;
  return l;
}

export class DebugDraw {
  enabled = false;
  private flashes: { obj: THREE.LineSegments; life: number }[] = [];
  private hurt = new Map<Fighter, THREE.LineSegments>();

  constructor(private scene: THREE.Scene) {}

  /** Flash a strike capsule (green when it connected, yellow when it whiffed). */
  capsule(a: THREE.Vector3, b: THREE.Vector3, r: number, hit: boolean, life = 0.14): void {
    if (!this.enabled) return;
    const obj = lines(capsulePoints(a, b, r), hit ? 0x5aff7a : 0xffd04a);
    this.scene.add(obj);
    this.flashes.push({ obj, life });
  }

  update(dt: number, fighters: Fighter[]): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      (f.obj.material as THREE.LineBasicMaterial).opacity = Math.max(0, Math.min(0.9, f.life * 8));
      if (f.life <= 0) {
        this.scene.remove(f.obj);
        f.obj.geometry.dispose();
        (f.obj.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
      }
    }
    if (!this.enabled) {
      if (this.hurt.size) this.clearHurt();
      return;
    }
    const h = G.capsule.halfHeight;
    for (const f of fighters) {
      let l = this.hurt.get(f);
      if (!l) {
        l = lines(capsulePoints(new THREE.Vector3(0, -h, 0), new THREE.Vector3(0, h, 0), G.capsule.radius), 0x7ac8ff);
        this.scene.add(l);
        this.hurt.set(f, l);
      }
      l.visible = f.alive && f.visual.visible;
      l.position.copy(f.pos);
      (l.material as THREE.LineBasicMaterial).color.setHex(f.invuln > 0 ? 0x8a8a8a : f.state === 'stun' || f.state === 'ragdoll' ? 0xff8a6a : 0x7ac8ff);
    }
  }

  private clearHurt(): void {
    for (const l of this.hurt.values()) {
      this.scene.remove(l);
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    this.hurt.clear();
  }

  dispose(): void {
    this.enabled = false;
    this.update(1, []);
    this.clearHurt();
  }
}
