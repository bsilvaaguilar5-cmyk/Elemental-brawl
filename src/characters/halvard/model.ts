import * as THREE from 'three';
import { box, octa, cone } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const HALVARD_PALETTE: Palette = {
  skin: 0xd8b49c,
  primary: 0x4a8ad0,
  secondary: 0xc8d0dc,
  accent: 0xeaf8ff,
  dark: 0x24344a,
  boots: 0x2a3444,
  glow: 0x9fe0ff,
  hair: 0xdfe8f0,
  eyes: 0xbff0ff,
};

export function buildHalvardRig(alt: boolean): Rig {
  return makeRig(
    HALVARD_PALETTE,
    alt,
    { scale: 1.03, torsoW: 0.72, torsoD: 0.46, armW: 0.23, handS: 0.29, legW: 0.27 },
    { hairStyle: 'swept', gloves: 0x24344a, upperArmColor: 0x4a8ad0, foreArmColor: 0x4a8ad0, thighColor: 0x24344a, shinColor: 0x24344a, beltColor: 0xc8d0dc },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: rivets on the plates, a frost pendant, fur boot cuffs and a braided beard.
        const hy = b.headH / 2 + 0.08;
        for (const s of ['shoulderL', 'shoulderR'] as const) for (const dx of [-0.08, 0.08]) rig.flat(s, 0.03, 0.03, 0.03, 0x8a9aac, { x: dx, y: 0.115, z: b.armW * 0.5 });
        rig.box('spine', 0.02, 0.18, 0.02, 0xc8d0dc, { y: b.torsoH * 0.82, z: b.torsoD / 2 + 0.01 });
        rig.add('spine', octa(0.06, 0x9fe0ff, { y: b.torsoH * 0.7, z: b.torsoD / 2 + 0.03, sy: 1.6 }));
        for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.16, 0.09, b.bootW * 1.12, 0xf4f8fc, { y: b.bootH * 0.5 });
        rig.box('neck', 0.06, 0.16, 0.06, p.hair, { y: hy - 0.32, z: b.headW * 0.45 });
        rig.flat('neck', 0.07, 0.03, 0.07, 0x9fe0ff, { y: hy - 0.38, z: b.headW * 0.45 });
      }
      const hy = b.headH / 2 + 0.08;
      // Short silver beard
      rig.box('neck', b.headW * 0.8, 0.16, 0.1, p.hair, { y: hy - 0.18, z: b.headW * 0.45 });
      // Heavy coat: long tails and silver trim
      rig.box('spine', 0.08, b.torsoH, 0.02, p.secondary, { y: b.torsoH * 0.5, z: b.torsoD / 2 + 0.006 });
      for (const sx of [-1, 1]) rig.box('spine', 0.05, b.torsoH * 0.6, 0.02, p.secondary, { x: sx * 0.14, y: b.torsoH * 0.55, z: b.torsoD / 2 + 0.006 });
      rig.box('hips', b.pelvisW + 0.1, 0.7, 0.08, p.primary, { y: -0.3, z: -b.torsoD * 0.5, rx: 0.1 });
      for (const sx of [-1, 1]) {
        rig.box('hips', 0.08, 0.66, b.torsoD * 0.9, p.primary, { x: sx * (b.pelvisW / 2 + 0.04), y: -0.28, rz: sx * 0.08 });
        rig.box('hips', 0.2, 0.6, 0.07, p.primary, { x: sx * 0.2, y: -0.27, z: b.torsoD * 0.48, rx: -0.08 });
      }
      // Fur collar
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * Math.PI - Math.PI / 2;
        rig.box('spine', 0.2, 0.18, 0.2, 0xf4f8fc, { x: Math.sin(a) * 0.3, y: b.torsoH + 0.02, z: Math.cos(a) * 0.12 - 0.05, ry: a });
      }
      // Silver shoulder plates and cuffs
      for (const s of ['shoulderL', 'shoulderR'] as const) rig.box(s, b.armW * 1.5, 0.12, b.armW * 1.5, p.secondary, { y: 0.05 });
      for (const el of ['elbowL', 'elbowR'] as const) rig.box(el, b.armW * 1.25, 0.14, b.armW * 1.25, 0xf4f8fc, { y: -b.foreArm + 0.08 });
      // Floating crystal shards orbiting the shoulders
      const shardGroup = new THREE.Group();
      shardGroup.position.y = b.torsoH * 0.95;
      rig.joints.spine.add(shardGroup);
      const shards: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const m = rig.dynamic(shardGroup, [octa(0.1, 0xbff0ff, { sy: 2.2 })], true);
        shards.push(m);
      }
      // Awakening: crown of ice and extra shards
      const top = hy + b.headH / 2;
      const crown = rig.dynamic(rig.joints.neck, [0, 1, 2, 3, 4, 5].map((i) => cone(0.06, 0.28 + (i % 2) * 0.12, 4, 0xdff6ff, { x: Math.cos((i / 6) * Math.PI * 2) * 0.2, y: top + 0.14, z: Math.sin((i / 6) * Math.PI * 2) * 0.2 })), true);
      const extra: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const m = rig.dynamic(shardGroup, [octa(0.13, 0x9fe0ff, { sy: 2.4 })], true);
        extra.push(m);
      }
      rig.awakenParts.push(crown, ...extra);
      rig.onUpdate((_dt, t) => {
        shards.forEach((m, i) => {
          const a = t * 1.6 + (i / shards.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.62, Math.sin(t * 2 + i) * 0.12 + 0.1, Math.sin(a) * 0.42);
          m.rotation.y = a;
        });
        extra.forEach((m, i) => {
          const a = -t * 2.2 + (i / extra.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.85, Math.sin(t * 3 + i) * 0.2 + 0.3, Math.sin(a) * 0.6);
          m.rotation.y = a;
        });
      });
    },
  );
}

