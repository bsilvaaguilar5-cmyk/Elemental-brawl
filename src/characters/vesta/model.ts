import { cone, box } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const VESTA_PALETTE: Palette = {
  skin: 0xd99a72,
  primary: 0xc8321e,
  secondary: 0x2e2a2e,
  accent: 0xffa23a,
  dark: 0x1e1a1e,
  boots: 0x3a2620,
  glow: 0xff7a1a,
  hair: 0x2a1810,
  eyes: 0xffd04a,
};

export function buildVestaRig(alt: boolean): Rig {
  return makeRig(
    VESTA_PALETTE,
    alt,
    { torsoW: 0.64, handS: 0.3 },
    { gloves: 0x2a2224, hairStyle: 'crop', foreArmColor: 0x2e2a2e, thighColor: 0x2e2a2e, shinColor: 0x3a3236, collar: 0x2e2a2e },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: zipper and lapels, flame-trimmed hems, knee pads, boot straps, ember earring.
        const hy = b.headH / 2 + 0.08;
        const fz = b.torsoD / 2 + 0.008;
        for (let i = 0; i < 6; i++) rig.flat('spine', 0.035, 0.018, 0.012, 0xc8c8d0, { x: -0.06, y: b.torsoH * (0.3 + i * 0.1), z: fz + 0.006 });
        for (const sx of [-1, 1]) rig.box('spine', 0.09, b.torsoH * 0.32, 0.03, 0x2e2a2e, { x: sx * b.torsoW * 0.28, y: b.torsoH * 0.82, z: fz, rz: sx * 0.35 });
        for (let i = 0; i < 4; i++) rig.flat('spine', 0.07, 0.05, 0.02, i % 2 ? 0xffd04a : p.accent, { x: -b.torsoW * 0.36 + i * b.torsoW * 0.24, y: 0.06, z: fz, rz: Math.PI / 4 });
        for (const k of ['kneeL', 'kneeR'] as const) rig.box(k, b.legW * 0.8, 0.15, 0.07, p.accent, { y: -0.05, z: b.legW * 0.5 });
        for (const ft of ['footL', 'footR'] as const) for (const yy of [0.62, 0.92]) rig.flat(ft, b.bootW * 1.1, 0.03, b.bootW * 1.08, 0x5a3a2a, { y: -b.bootH * 0.55 + b.bootH * yy });
        rig.addGlow('neck', box(0.035, 0.07, 0.035, 0xffb040, { x: b.headW / 2 + 0.03, y: hy - 0.1 }));
      }
      // Jacket details
      rig.box('spine', 0.12, b.torsoH * 0.55, 0.02, 0x2e2a2e, { y: b.torsoH * 0.68, z: b.torsoD / 2 + 0.006 });
      rig.box('spine', b.torsoW + 0.02, 0.08, b.torsoD + 0.02, p.accent, { y: b.torsoH * 0.42 });
      rig.box('spine', b.torsoW * 0.3, 0.16, 0.03, p.accent, { x: 0.16, y: b.torsoH * 0.78, z: b.torsoD / 2 + 0.006 });
      // Asymmetric charcoal shoulder guard
      rig.box('shoulderL', 0.36, 0.16, 0.36, 0x2e2a2e, { y: 0.06, x: 0.04, rz: 0.22 });
      rig.box('shoulderL', 0.3, 0.06, 0.3, p.accent, { y: 0.15, x: 0.06, rz: 0.22 });
      // Wrist wraps
      for (const el of ['elbowL', 'elbowR'] as const) rig.box(el, b.armW * 1.08, 0.1, b.armW * 1.08, p.accent, { y: -b.foreArm + 0.06 });
      // Glowing knuckle plates (smoldering fists)
      for (const h of ['handL', 'handR'] as const) rig.addGlow(h, box(b.handS * 0.92, 0.05, b.handS * 0.92, 0xffb040, { y: -b.handS + 0.035 }));
      // Ember crest on the head (flickers)
      const top = b.headH / 2 + 0.08 + b.headH / 2;
      const crest = [];
      for (let i = 0; i < 5; i++) {
        const h = 0.34 - Math.abs(i - 1.5) * 0.06;
        crest.push(cone(0.085, h, 4, i % 2 ? 0xffd04a : 0xff6a1a, { y: top + h / 2 - 0.03, z: 0.18 - i * 0.1, rx: -0.4 }));
      }
      const crestMesh = rig.dynamic(rig.joints.neck, crest, true);
      // Awakening: towering flame crest and forearm flames
      const big = rig.dynamic(
        rig.joints.neck,
        [
          cone(0.17, 0.7, 5, 0xff4a10, { y: top + 0.28, z: -0.06, rx: -0.45 }),
          cone(0.12, 0.5, 5, 0xffd04a, { y: top + 0.22, z: 0.12, rx: -0.3 }),
          cone(0.1, 0.4, 5, 0xffa020, { y: top + 0.16, z: -0.3, rx: -0.7 }),
        ],
        true,
      );
      rig.awakenParts.push(big);
      const arms = ['elbowL', 'elbowR'] as const;
      const armFlames = arms.map((j) =>
        rig.dynamic(rig.joints[j], [cone(0.13, 0.42, 5, 0xff6a1a, { y: -0.14, z: -0.13, rx: 2.5 }), cone(0.08, 0.3, 5, 0xffd04a, { y: -0.08, z: -0.12, rx: 2.4 })], true),
      );
      rig.awakenParts.push(...armFlames);
      rig.onUpdate((_dt, t) => {
        crestMesh.scale.set(1 + Math.sin(t * 11 + 1) * 0.06, 1 + Math.sin(t * 14) * 0.14, 1);
        big.scale.set(1, 1 + Math.sin(t * 17) * 0.2, 1);
        armFlames.forEach((m, i) => m.scale.set(1, 1 + Math.sin(t * 19 + i) * 0.25, 1));
      });
    },
  );
}
