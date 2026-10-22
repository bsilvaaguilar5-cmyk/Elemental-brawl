import * as THREE from 'three';

// Soft contact shadow: a dark radial blot on the ground under a character.
// Real shadow maps miss the occlusion right where feet meet the floor (and
// are off on low quality), so this grounds every fighter and preview figure.

let tex: THREE.CanvasTexture | null = null;
let geo: THREE.PlaneGeometry | null = null;

function texture(): THREE.CanvasTexture {
  if (tex) return tex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.45, 'rgba(0,0,0,0.5)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  tex = new THREE.CanvasTexture(c);
  return tex;
}

export class ContactShadow {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;

  constructor(
    readonly radius = 0.75,
    readonly strength = 0.55,
  ) {
    geo ||= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({ map: texture(), color: 0x1a0c18, transparent: true, opacity: strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 1;
    this.mesh.scale.setScalar(radius * 2);
  }

  /** Place on the ground under a body; it fades and spreads with height. */
  place(x: number, groundY: number, z: number, height: number, visible = true): void {
    const k = Math.max(0, 1 - height / 5);
    this.mesh.visible = visible && k > 0.02;
    if (!this.mesh.visible) return;
    this.mesh.position.set(x, groundY + 0.015, z);
    this.mesh.scale.setScalar(this.radius * 2 * (1 + (1 - k) * 0.6));
    this.mat.opacity = this.strength * k;
  }

  dispose(): void {
    this.mat.dispose();
  }
}
