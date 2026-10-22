import * as THREE from 'three';
import { box, cone, torus, octa } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';
import { addMat, markShared } from '../../combat/fxmesh';

export const NERISSA_PALETTE: Palette = {
  skin: 0x8a5a44,
  primary: 0x0f6a78,
  secondary: 0xf2f6f8,
  accent: 0x5ee8ff,
  dark: 0x0a3040,
  boots: 0x0e3a48,
  glow: 0x5ee8ff,
  hair: 0x14203a,
  eyes: 0x9ff6ff,
};

/** Helical water ribbon wrapped around a limb, as a thin tube. */
function ribbon(radius: number, length: number, turns: number, color: number, opacity: number): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * Math.PI * 2;
    const r = radius * (0.7 + 0.3 * Math.sin(t * Math.PI));
    pts.push(new THREE.Vector3(Math.cos(a) * r, -t * length, Math.sin(a) * r));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.032, 5, false);
  const mesh = new THREE.Mesh(geo, addMat(color, opacity));
  markShared(mesh);
  mesh.userData.sharedGeo = false;
  return mesh;
}

export function buildNerissaRig(alt: boolean): Rig {
  return makeRig(
    NERISSA_PALETTE,
    alt,
    { torsoW: 0.6, armW: 0.19, handS: 0.26, legW: 0.24 },
    { hairStyle: 'long', gloves: 0xf2f6f8, upperArmColor: 0x0f6a78, foreArmColor: 0x8a5a44, thighColor: 0xf2f6f8, shinColor: 0x0f6a78, collar: 0xf2f6f8 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: scale-pattern tunic, pearl necklace, wave-trimmed boots and a shell earring.
        const hy = b.headH / 2 + 0.08;
        const fz = b.torsoD / 2 + 0.008;
        for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) rig.flat('spine', 0.07, 0.04, 0.012, r % 2 ? p.accent : 0x0a5060, { x: -0.16 + i * 0.1 + (r % 2) * 0.05, y: b.torsoH * (0.5 - r * 0.12), z: fz, rz: Math.PI / 4 });
        for (let i = 0; i < 7; i++) {
          const a = -0.9 + i * 0.3;
          rig.add('spine', octa(0.025, 0xf6f6f8, { x: Math.sin(a) * 0.16, y: b.torsoH + 0.02 - Math.cos(a) * 0.05, z: Math.cos(a) * 0.17 }));
        }
        for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.08, 0.06, b.bootL * 0.7, p.accent, { y: -b.bootH * 0.1, z: b.bootL * 0.14 });
        for (const el of ['elbowL', 'elbowR'] as const) rig.box(el, b.armW * 1.12, 0.07, b.armW * 1.12, p.secondary, { y: -b.foreArm + 0.05 });
        rig.add('neck', cone(0.04, 0.08, 6, 0xffd6e0, { x: -(b.headW / 2 + 0.035), y: hy - 0.1, rx: Math.PI }));
      }
      // Wave-crest sash and tunic panels
      rig.box('spine', 0.1, b.torsoH * 0.9, 0.02, p.secondary, { x: 0.12, y: b.torsoH * 0.5, z: b.torsoD / 2 + 0.006, rz: -0.5 });
      rig.box('spine', b.torsoW + 0.03, 0.07, b.torsoD + 0.03, p.accent, { y: b.torsoH * 0.36 });
      // Long coat tails (silhouette)
      rig.box('hips', b.pelvisW * 0.9, 0.62, 0.06, p.primary, { y: -0.25, z: -b.torsoD * 0.48, rx: 0.12 });
      rig.box('hips', 0.2, 0.5, 0.05, p.primary, { x: 0.2, y: -0.2, z: b.torsoD * 0.47, rx: -0.08 });
      rig.box('hips', 0.2, 0.5, 0.05, p.primary, { x: -0.2, y: -0.2, z: b.torsoD * 0.47, rx: -0.08 });
      // Shell shoulder caps
      for (const s of ['shoulderL', 'shoulderR'] as const) rig.add(s, cone(0.2, 0.18, 6, p.secondary, { y: 0.1, sz: 1.2 }));
      // Wave hair clip
      const top = b.headH / 2 + 0.08 + b.headH / 2;
      rig.addGlow('neck', octa(0.07, 0x9ff6ff, { x: 0.22, y: top - 0.08, z: 0.05 }));
      rig.box('neck', 0.3, 0.06, 0.05, p.accent, { x: 0.1, y: top - 0.02, z: 0.2, rz: -0.2 });
      // Flowing water ribbons around the forearms
      const ribbons: THREE.Mesh[] = [];
      for (const el of ['elbowL', 'elbowR'] as const) {
        const r = ribbon(0.2, 0.42, 1.6, 0x5ee8ff, 0.7);
        rig.joints[el].add(r);
        ribbons.push(r);
      }
      // Awakening: big ribbons and a halo of water around the waist
      const bigRibbons = (['elbowL', 'elbowR'] as const).map((el) => {
        const r = ribbon(0.32, 0.55, 2.4, 0x9ff6ff, 0.55);
        rig.joints[el].add(r);
        return r;
      });
      const halo = rig.dynamic(rig.joints.hips, [torus(0.7, 0.05, 5, 32, 0x5ee8ff, { rx: Math.PI / 2, y: 0.1 })], true);
      rig.awakenParts.push(...bigRibbons, halo);
      rig.onUpdate((dt, t) => {
        ribbons.forEach((r, i) => (r.rotation.y += dt * (i ? 5 : -5)));
        bigRibbons.forEach((r, i) => (r.rotation.y += dt * (i ? -7 : 7)));
        halo.rotation.y = t * 2;
        halo.position.y = Math.sin(t * 3) * 0.06;
      });
    },
  );
}

