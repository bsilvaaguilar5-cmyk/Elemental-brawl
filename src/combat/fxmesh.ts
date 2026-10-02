import * as THREE from 'three';
import { toonMaterial, outlineMaterial, addOutlineNormals } from '../render/toon';

// Cached geometry/material for projectiles. Meshes are flagged so that the
// projectile system never disposes the shared resources.
const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.Material>();

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

function mat<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

function shared(mesh: THREE.Mesh): THREE.Mesh {
  mesh.userData.sharedGeo = true;
  mesh.userData.sharedMat = true;
  return mesh;
}

export function glowMat(color: number, opacity = 1): THREE.MeshBasicMaterial {
  return mat(`glow-${color}-${opacity}`, () => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false, depthWrite: opacity >= 1 });
    m.color.multiplyScalar(2.2); // HDR: blooms
    return m;
  });
}

export function addMat(color: number, opacity = 0.6): THREE.MeshBasicMaterial {
  return mat(`add-${color}-${opacity}`, () => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    m.color.multiplyScalar(2); // HDR: blooms
    return m;
  });
}

/** Glowing orb with a bright core and an additive halo. */
export function orb(color: number, core: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const ico = geo('ico1', () => new THREE.IcosahedronGeometry(1, 1));
  const ico0 = geo('ico0', () => new THREE.IcosahedronGeometry(1, 0));
  const c = shared(new THREE.Mesh(ico0, glowMat(core)));
  c.scale.setScalar(r * 0.6);
  const h = shared(new THREE.Mesh(ico, addMat(color, 0.55)));
  h.scale.setScalar(r);
  g.add(c, h);
  return g;
}

export function spark(color: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const o = shared(new THREE.Mesh(geo('octa', () => new THREE.OctahedronGeometry(1)), glowMat(color)));
  o.scale.set(r, r, r * 2.2);
  const h = shared(new THREE.Mesh(geo('ico1', () => new THREE.IcosahedronGeometry(1, 1)), addMat(color, 0.4)));
  h.scale.setScalar(r * 1.8);
  g.add(o, h);
  return g;
}

export function boulder(r: number): THREE.Group {
  const g = new THREE.Group();
  const dg = geo('dodeca', () => addOutlineNormals(new THREE.DodecahedronGeometry(1, 0)));
  const m = shared(new THREE.Mesh(dg, mat('rock', () => toonMaterial(0x857a6c))));
  m.scale.setScalar(r);
  m.castShadow = true;
  const o = shared(new THREE.Mesh(dg, mat('rockOutline', () => outlineMaterial(0x140a10, 0.04))));
  m.add(o);
  const moss = shared(new THREE.Mesh(geo('ico0', () => new THREE.IcosahedronGeometry(1, 0)), mat('moss', () => toonMaterial(0x6a9a48))));
  moss.scale.set(0.55, 0.3, 0.55);
  moss.position.y = 0.8;
  m.add(moss);
  g.add(m);
  return g;
}

export function iceShard(len: number, w: number, color = 0xbfe8ff): THREE.Group {
  const g = new THREE.Group();
  const og = geo('octaOutline', () => addOutlineNormals(new THREE.OctahedronGeometry(1)));
  const m = shared(new THREE.Mesh(og, mat(`ice-${color}`, () => toonMaterial(color))));
  m.scale.set(w, w, len);
  const o = shared(new THREE.Mesh(og, mat('iceOutline', () => outlineMaterial(0x1a3050, 0.03))));
  m.add(o);
  const h = shared(new THREE.Mesh(geo('octa', () => new THREE.OctahedronGeometry(1)), addMat(0x9fd8ff, 0.35)));
  h.scale.set(w * 1.6, w * 1.6, len * 1.15);
  g.add(m, h);
  return g;
}

export function crescent(color: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const tg = geo('crescent', () => {
    const t = new THREE.TorusGeometry(1, 0.16, 4, 16, Math.PI * 0.9);
    t.rotateZ(Math.PI * 0.05);
    t.rotateX(Math.PI / 2);
    t.rotateY(Math.PI / 2 + Math.PI * 0.45);
    return t;
  });
  const m = shared(new THREE.Mesh(tg, glowMat(color)));
  m.scale.setScalar(r);
  const h = shared(new THREE.Mesh(tg, addMat(color, 0.4)));
  h.scale.set(r * 1.2, r * 2.2, r * 1.2);
  g.add(m, h);
  return g;
}

export function bubble(r: number): THREE.Group {
  const g = new THREE.Group();
  const sg = geo('sphere', () => new THREE.SphereGeometry(1, 16, 12));
  const m = shared(new THREE.Mesh(sg, mat('bubble', () => new THREE.MeshBasicMaterial({ color: 0x8fe8ff, transparent: true, opacity: 0.35, depthWrite: false }))));
  m.scale.setScalar(r);
  const rim = shared(new THREE.Mesh(sg, mat('bubbleRim', () => new THREE.MeshBasicMaterial({ color: 0xe0ffff, transparent: true, opacity: 0.5, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }))));
  rim.scale.setScalar(r * 1.05);
  const shine = shared(new THREE.Mesh(geo('ico0', () => new THREE.IcosahedronGeometry(1, 0)), glowMat(0xffffff)));
  shine.scale.setScalar(r * 0.15);
  shine.position.set(r * 0.45, r * 0.45, r * 0.5);
  g.add(m, rim, shine);
  return g;
}

/** Thin glowing beam segment of unit length along +Z (scale z to stretch). */
export function beam(color: number, w: number): THREE.Mesh {
  const bg = geo('beamBox', () => {
    const b = new THREE.BoxGeometry(1, 1, 1);
    b.translate(0, 0, 0.5);
    return b;
  });
  const m = shared(new THREE.Mesh(bg, addMat(color, 0.85)));
  m.scale.set(w, w, 1);
  return m;
}

export function sharedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return geo(key, make);
}
export function sharedMat<T extends THREE.Material>(key: string, make: () => T): T {
  return mat(key, make);
}
export function markShared(m: THREE.Mesh): THREE.Mesh {
  return shared(m);
}
