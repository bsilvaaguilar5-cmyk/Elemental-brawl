import * as THREE from 'three';
import { box, cone, torus } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';
import { clamp } from '../../core/math';

export const VESPER_PALETTE: Palette = {
  skin: 0xc89878,
  primary: 0x2e2244,
  secondary: 0x151022,
  accent: 0x9a5cff,
  dark: 0x0c0a14,
  boots: 0x1c1628,
  glow: 0xd9c2ff,
  hair: 0xe8e4f0,
  eyes: 0xe2ccff,
};

export function buildVesperRig(alt: boolean): Rig {
  return makeRig(
    VESPER_PALETTE,
    alt,
    { scale: 0.97, torsoW: 0.58, torsoH: 0.6, torsoD: 0.36, pelvisW: 0.5, armW: 0.18, handS: 0.24, legW: 0.23, bootW: 0.27, bootL: 0.44 },
    { hairStyle: 'none', eyeGlow: true, faceCover: true, gloves: 0x151022, upperArmColor: 0x2e2244, foreArmColor: 0x151022, thighColor: 0x2e2244, shinColor: 0x151022, beltColor: 0x9a5cff },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: sash buckles, thigh straps with a throwing knife, and a trimmed hood edge.
        const hy = b.headH / 2 + 0.08;
        rig.box('spine', 0.1, 0.1, 0.04, 0xc8c8d0, { x: 0.02, y: b.torsoH * 0.5, z: b.torsoD / 2 + 0.03, rz: 0.62 });
        for (const h of ['hipL', 'hipR'] as const) rig.flat(h, b.legW * 1.08, 0.04, b.legW * 1.12, 0x5a3a9a, { y: -b.thigh * 0.45 });
        rig.box('hipR', 0.04, 0.2, 0.06, 0xc8c8d0, { x: -b.legW * 0.55, y: -b.thigh * 0.45, z: 0.02 });
        rig.box('neck', b.headW * 1.18, 0.03, 0.03, p.accent, { y: hy + b.headH / 2 - 0.06, z: b.headW * 0.57 });
        for (const ft of ['footL', 'footR'] as const) rig.flat(ft, b.bootW * 1.08, 0.03, b.bootW * 1.06, p.accent, { y: b.bootH * 0.45 });
      }
      const hy = b.headH / 2 + 0.08;
      const top = hy + b.headH / 2;
      // Deep hood with a forward brim, a face mask and a silver fringe.
      rig.box('neck', b.headW * 1.16, 0.1, b.headW * 1.12, p.secondary, { y: top + 0.04, z: -0.01 });
      rig.box('neck', b.headW * 1.16, b.headH * 1.02, 0.08, p.secondary, { y: hy + 0.02, z: -b.headW * 0.53 });
      for (const sx of [-1, 1]) rig.box('neck', 0.07, b.headH * 0.98, b.headW * 1.08, p.secondary, { x: sx * b.headW * 0.57, y: hy + 0.01, z: -0.01 });
      rig.box('neck', b.headW * 1.2, 0.08, 0.12, p.secondary, { y: top - 0.02, z: b.headW * 0.5 });
      rig.add('neck', cone(0.12, 0.34, 4, p.secondary, { y: top - 0.04, z: -b.headW * 0.62, rx: -2.3 }));
      rig.box('neck', b.headW * 1.03, 0.17, 0.06, 0x1e1630, { y: hy - 0.13, z: b.headW * 0.49 });
      rig.box('neck', b.headW * 0.62, 0.07, 0.05, p.hair, { x: -0.06, y: top - 0.09, z: b.headW * 0.49 });
      rig.box('neck', 0.09, 0.2, 0.05, p.hair, { x: -0.24, y: top - 0.18, z: b.headW * 0.47 });
      // Crossed violet sash and dagger sheaths
      rig.box('spine', 0.1, b.torsoH * 1.15, b.torsoD + 0.02, p.accent, { y: b.torsoH * 0.5, rz: 0.62 });
      rig.box('spine', 0.06, b.torsoH * 1.1, b.torsoD + 0.03, 0x5a3a9a, { y: b.torsoH * 0.5, rz: -0.62 });
      for (const sx of [-1, 1]) rig.box('hips', 0.08, 0.3, 0.1, p.dark, { x: sx * (b.pelvisW / 2 + 0.03), y: -0.08, z: 0.04, rz: sx * 0.25 });
      // Asymmetric shoulder guard
      rig.box('shoulderL', b.armW * 1.6, 0.1, b.armW * 1.6, p.accent, { y: 0.06 });
      rig.add('shoulderL', cone(0.06, 0.22, 4, p.accent, { x: -0.08, y: 0.16, rz: 0.5 }));
      // Glowing shadow claws on both hands
      for (const h of ['handL', 'handR'] as const) {
        for (const dx of [-0.07, 0, 0.07]) {
          rig.addGlow(h, cone(0.026, 0.3, 4, 0xd9c2ff, { x: dx, y: -b.handS - 0.1, z: 0.04, rx: Math.PI }));
        }
        rig.box(h, b.handS * 1.08, 0.06, b.handS * 1.08, p.accent, { y: -0.02 });
      }
      // Tattered cloak tails
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.12, -b.torsoD / 2 - 0.02);
      rig.joints.hips.add(pivot);
      const tails = rig.dynamic(pivot, [
        box(0.18, 0.7, 0.03, p.secondary, { x: -0.13, y: -0.35 }),
        box(0.16, 0.56, 0.03, 0x2e2244, { x: 0.12, y: -0.28 }),
        box(0.16, 0.05, 0.04, p.accent, { x: -0.13, y: -0.68 }),
      ]);
      // Total Eclipse: black crescent halo, shadow spikes and violet veins
      const halo = rig.dynamic(rig.joints.spine, [torus(0.55, 0.05, 4, 32, 0xd9c2ff, { y: b.torsoH + 0.25, z: -0.42 }, Math.PI * 1.35)], true);
      const spikes = (['shoulderL', 'shoulderR'] as const).map((s, i) =>
        rig.dynamic(rig.joints[s], [cone(0.07, 0.4, 4, 0xb88cff, { y: 0.28, z: -0.05, rz: i ? 0.45 : -0.45 }), cone(0.05, 0.28, 4, 0xe8dcff, { y: 0.2, z: 0.08, rz: i ? 0.9 : -0.9 })], true),
      );
      const veins = (['elbowL', 'elbowR'] as const).map((e) => rig.dynamic(rig.joints[e], [box(0.03, b.foreArm * 0.8, b.armW + 0.02, 0xc9a8ff, { y: -b.foreArm * 0.5 })], true));
      rig.awakenParts.push(halo, ...spikes, ...veins);
      let swing = 0;
      rig.onUpdate((dt, t) => {
        const speed = Math.hypot(rig.motion.vx, rig.motion.vz);
        const target = clamp(speed / 10, 0, 1) * 1.2;
        swing += (target - swing) * Math.min(1, dt * 6);
        tails.rotation.x = swing + Math.sin(t * 8) * 0.06;
        halo.rotation.z = Math.sin(t * 1.2) * 0.25 + 0.6;
      });
    },
  );
}
