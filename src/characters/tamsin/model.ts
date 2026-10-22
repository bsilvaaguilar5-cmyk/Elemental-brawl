import * as THREE from 'three';
import { box, torus, cone } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const TAMSIN_PALETTE: Palette = {
  skin: 0xe2b08a,
  primary: 0xa8e0b0,
  secondary: 0xf4ead0,
  accent: 0x4aa878,
  dark: 0x2a4a3a,
  boots: 0x6a5240,
  glow: 0xd8ffe8,
  hair: 0x8a4a2a,
  eyes: 0xd8ffe8,
};

/** Verlet-simulated scarf ribbon that trails behind the neck. */
function addScarf(rig: Rig): void {
  const N = 11;
  const SEG = 0.14;
  const W = 0.11;
  const pts = Array.from({ length: N }, () => new THREE.Vector3());
  const prev = Array.from({ length: N }, () => new THREE.Vector3());
  const pos = new Float32Array(N * 2 * 3);
  const col = new Float32Array(N * 2 * 3);
  const a = new THREE.Color(rig.palette.secondary);
  const b = new THREE.Color(rig.palette.accent);
  for (let i = 0; i < N; i++) {
    const c = Math.floor(i / 2) % 2 ? b : a;
    for (let s = 0; s < 2; s++) col.set([c.r, c.g, c.b], (i * 2 + s) * 3);
  }
  const idx: number[] = [];
  for (let i = 0; i < N - 1; i++) {
    const k = i * 2;
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mat = rig.toonMat.clone();
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  rig.root.add(mesh);
  const anchorLocal = new THREE.Vector3(0, 0.03, -rig.build.headW * 0.5);
  const anchor = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  const tmp = new THREE.Vector3();
  const right = new THREE.Vector3();
  let init = false;
  rig.onUpdate((dt, t) => {
    if (dt <= 0) return;
    anchor.copy(anchorLocal);
    rig.joints.neck.localToWorld(anchor);
    const f = rig.motion.facing;
    right.set(-Math.cos(f), 0, Math.sin(f));
    const back = tmp.set(-Math.sin(f), 0, -Math.cos(f));
    if (!init) {
      for (let i = 0; i < N; i++) {
        pts[i].copy(anchor).addScaledVector(back, i * SEG * 0.6).y -= i * SEG * 0.8;
        prev[i].copy(pts[i]);
      }
      init = true;
    }
    pts[0].copy(anchor);
    prev[0].copy(anchor);
    const k = Math.min(dt, 1 / 30);
    for (let i = 1; i < N; i++) {
      const p = pts[i];
      const vx = (p.x - prev[i].x) * 0.94;
      const vy = (p.y - prev[i].y) * 0.94;
      const vz = (p.z - prev[i].z) * 0.94;
      prev[i].copy(p);
      const flutter = Math.sin(t * 11 + i * 0.9) * 0.35;
      p.x += vx + (back.x * 0.6 + right.x * flutter) * k * k * 40;
      p.y += vy - 9 * k * k + Math.sin(t * 7 + i) * 0.0015;
      p.z += vz + (back.z * 0.6 + right.z * flutter) * k * k * 40;
    }
    for (let it = 0; it < 4; it++) {
      for (let i = 1; i < N; i++) {
        const d = tmp.subVectors(pts[i], pts[i - 1]);
        const len = d.length() || 1e-4;
        pts[i].copy(pts[i - 1]).addScaledVector(d, SEG / len);
      }
    }
    inv.copy(rig.root.matrixWorld).invert();
    for (let i = 0; i < N; i++) {
      const w = W * (1 - (i / N) * 0.3);
      for (let s = 0; s < 2; s++) {
        tmp.copy(pts[i]).addScaledVector(right, s ? -w : w).applyMatrix4(inv);
        pos.set([tmp.x, tmp.y, tmp.z], (i * 2 + s) * 3);
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  });
}

export function buildTamsinRig(alt: boolean): Rig {
  return makeRig(
    TAMSIN_PALETTE,
    alt,
    { scale: 0.96, torsoW: 0.58, torsoD: 0.36, armW: 0.18, handS: 0.25, legW: 0.23, bootW: 0.28, bootL: 0.44 },
    { hairStyle: 'swept', gloves: 0x6a5240, upperArmColor: 0xa8e0b0, foreArmColor: 0xe2b08a, thighColor: 0xf4ead0, shinColor: 0x6a5240, beltColor: 0x6a5240 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: feather in the hair, leg wraps, a satchel strap and stitched tunic seams.
        const hy = b.headH / 2 + 0.08;
        const top = hy + b.headH / 2;
        rig.add('neck', cone(0.05, 0.3, 4, 0xf4ead0, { x: -0.22, y: top + 0.02, z: -0.08, rz: 0.6, sz: 0.3 }));
        rig.add('neck', cone(0.03, 0.12, 4, p.accent, { x: -0.3, y: top + 0.11, z: -0.08, rz: 0.6, sz: 0.3 }));
        for (const k of ['kneeL', 'kneeR'] as const) for (let i = 0; i < 3; i++) rig.flat(k, b.legW * 1.04, 0.035, b.legW * 1.08, 0xf4ead0, { y: -b.shin * (0.25 + i * 0.22), rz: i % 2 ? 0.12 : -0.12 });
        rig.box('spine', 0.06, b.torsoH * 1.1, b.torsoD + 0.03, 0x6a5240, { y: b.torsoH * 0.5, rz: 0.55 });
        rig.box('hips', 0.2, 0.18, 0.1, 0x6a5240, { x: -b.pelvisW / 2 - 0.04, y: -0.04, z: 0.02 });
        rig.flat('hips', 0.12, 0.04, 0.02, p.accent, { x: -b.pelvisW / 2 - 0.04, y: 0.02, z: 0.075 });
        for (let i = 0; i < 4; i++) rig.flat('spine', 0.015, 0.04, 0.012, p.accent, { x: 0.1 - b.torsoW * 0.25 - 0.004, y: b.torsoH * (0.3 + i * 0.15), z: b.torsoD / 2 + 0.012 });
      }
      // Cream tunic overlay and a wrapped scarf collar
      rig.box('spine', b.torsoW * 0.5, b.torsoH * 0.95, b.torsoD + 0.01, p.secondary, { x: 0.1, y: b.torsoH * 0.5 });
      rig.box('spine', b.torsoW * 0.62, 0.16, b.torsoD * 0.95, p.secondary, { y: b.torsoH + 0.03 });
      rig.box('spine', b.torsoW * 0.66, 0.06, b.torsoD + 0.02, p.accent, { y: b.torsoH - 0.04 });
      // Wrist wraps & feather charm
      for (const el of ['elbowL', 'elbowR'] as const) rig.box(el, b.armW * 1.1, 0.12, b.armW * 1.1, p.secondary, { y: -b.foreArm + 0.08 });
      rig.add('neck', cone(0.04, 0.18, 4, p.accent, { x: 0.27, y: 0.2, z: 0.02, rx: Math.PI, sz: 0.3 }));
      // Light shoulder pads
      for (const s of ['shoulderL', 'shoulderR'] as const) rig.box(s, b.armW * 1.4, 0.08, b.armW * 1.4, p.accent, { y: 0.04 });
      addScarf(rig);
      // Stormborne: orbiting wind rings
      const ring1 = rig.dynamic(rig.joints.hips, [torus(0.75, 0.03, 4, 36, 0xd8ffe8, {})], true);
      const ring2 = rig.dynamic(rig.joints.spine, [torus(0.6, 0.025, 4, 32, 0xa8ffc8, {})], true);
      const wisps = rig.dynamic(rig.joints.footL, [box(0.04, 0.3, 0.04, 0xd8ffe8, { y: -0.3 })], true);
      rig.awakenParts.push(ring1, ring2, wisps);
      rig.onUpdate((_dt, t) => {
        ring1.rotation.set(Math.PI / 2 + Math.sin(t * 2) * 0.3, t * 3, 0);
        ring2.rotation.set(Math.PI / 2 + Math.cos(t * 2.5) * 0.4, -t * 4, 0.3);
        ring2.position.y = 0.4;
      });
    },
  );
}
