import { box, dodeca, cone, ico } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const GORRAN_PALETTE: Palette = {
  skin: 0x9a8a80,
  primary: 0x5a6068,
  secondary: 0x5a8a3a,
  accent: 0xc8a060,
  dark: 0x3a3e44,
  boots: 0x3a3430,
  glow: 0xffb040,
  hair: 0x4a3a2a,
  eyes: 0xffc860,
};

export function buildGorranRig(alt: boolean): Rig {
  return makeRig(
    GORRAN_PALETTE,
    alt,
    { scale: 1.08, torsoW: 0.82, torsoH: 0.66, torsoD: 0.5, pelvisW: 0.64, headW: 0.46, headH: 0.44, armW: 0.27, upperArm: 0.38, foreArm: 0.34, handS: 0.37, legW: 0.31, thigh: 0.34, shin: 0.3, bootW: 0.37, bootH: 0.26, bootL: 0.52 },
    { hairStyle: 'bald', gloves: 0x5a6068, upperArmColor: 0x9a8a80, foreArmColor: 0x9a8a80, thighColor: 0x5a8a3a, shinColor: 0x3a3e44, beltColor: 0x4a3a2a },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: rock chunks on the forearms, rope belt knots, toe plates and boulders on the back.
        for (const e of ['elbowL', 'elbowR'] as const) {
          rig.add(e, dodeca(0.07, 0x8a8478, { x: 0.1, y: -b.foreArm * 0.3, z: 0.08 }));
          rig.add(e, dodeca(0.05, 0x7a746a, { x: -0.08, y: -b.foreArm * 0.6, z: 0.1 }));
        }
        for (const sx of [-1, 1]) rig.add('hips', dodeca(0.06, 0x6a5a40, { x: sx * 0.12, y: 0.12, z: b.torsoD * 0.5 + 0.03 }));
        rig.box('hips', 0.06, 0.24, 0.04, 0x6a5a40, { x: 0.12, y: -0.02, z: b.torsoD * 0.5 + 0.03, rz: 0.2 });
        for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.04, b.bootH * 0.45, 0.12, 0x7a746a, { y: -b.bootH * 0.28, z: b.bootL * 0.62 });
        rig.add('spine', ico(0.17, 0x8a8478, { x: 0.16, y: b.torsoH * 0.78, z: -b.torsoD / 2 - 0.06 }, 0));
        rig.add('spine', ico(0.12, 0x7a746a, { x: -0.14, y: b.torsoH * 0.55, z: -b.torsoD / 2 - 0.04 }, 0));
        rig.add('spine', ico(0.08, 0x6a9a48, { x: 0.18, y: b.torsoH * 0.95, z: -b.torsoD / 2 - 0.05 }, 0));
      }
      const hy = b.headH / 2 + 0.08;
      // Beard and heavy brow
      rig.box('neck', b.headW * 0.9, 0.2, 0.12, p.hair, { y: hy - 0.18, z: b.headW * 0.44 });
      rig.box('neck', b.headW * 0.5, 0.14, 0.1, p.hair, { y: hy - 0.3, z: b.headW * 0.4 });
      rig.box('neck', b.headW + 0.04, 0.08, 0.1, p.dark, { y: hy + 0.11, z: b.headW * 0.44 });
      // Cracked-rock skin: dark seams along the arms
      for (const s of ['shoulderL', 'shoulderR'] as const) {
        rig.box(s, 0.03, b.upperArm * 0.7, b.armW + 0.01, 0x4a403a, { y: -b.upperArm * 0.5, rz: 0.3 });
        rig.box(s, b.armW + 0.01, 0.03, b.armW * 0.6, 0x4a403a, { y: -b.upperArm * 0.65, rx: 0.4 });
      }
      for (const e of ['elbowL', 'elbowR'] as const) rig.box(e, b.armW + 0.01, 0.03, 0.03, 0x4a403a, { y: -b.foreArm * 0.4, rz: 0.5 });
      // Chest plate and moss sash
      rig.box('spine', b.torsoW * 0.7, b.torsoH * 0.4, 0.05, 0x7a7e84, { y: b.torsoH * 0.68, z: b.torsoD / 2 + 0.02 });
      rig.box('spine', 0.18, b.torsoH * 0.95, 0.04, p.secondary, { x: -0.18, y: b.torsoH * 0.5, z: b.torsoD / 2 + 0.03, rz: 0.55 });
      // THE PAULDRON: huge stone shoulder guard with moss on top
      rig.add('shoulderL', dodeca(0.36, 0x8a8478, { x: 0.08, y: 0.08, sy: 0.8 }));
      rig.add('shoulderL', box(0.5, 0.18, 0.56, 0x7a746a, { x: 0.1, y: -0.1, rz: 0.25 }));
      rig.add('shoulderL', ico(0.18, 0x6a9a48, { x: 0.02, y: 0.34, sy: 0.6 }));
      rig.add('shoulderL', cone(0.12, 0.3, 4, 0x8a8478, { x: 0.25, y: 0.3, rz: -0.6 }));
      rig.add('shoulderR', box(0.36, 0.14, 0.38, 0x5a6068, { y: 0.02, rz: -0.2 }));
      // Stone knuckles
      for (const h of ['handL', 'handR'] as const) rig.box(h, b.handS * 1.02, 0.1, b.handS * 1.02, 0x8a8478, { y: -b.handS + 0.04 });
      // Awakening: rock plating, second pauldron and glowing magma seams
      const plates = [
        rig.dynamic(rig.joints.shoulderR, [dodeca(0.34, 0x8a8478, { x: -0.08, y: 0.1, sy: 0.8 }), cone(0.12, 0.34, 4, 0x8a8478, { x: -0.25, y: 0.32, rz: 0.6 })]),
        rig.dynamic(rig.joints.elbowL, [box(b.armW * 1.35, b.foreArm * 0.8, b.armW * 1.35, 0x7a746a, { y: -b.foreArm * 0.5 })]),
        rig.dynamic(rig.joints.elbowR, [box(b.armW * 1.35, b.foreArm * 0.8, b.armW * 1.35, 0x7a746a, { y: -b.foreArm * 0.5 })]),
        rig.dynamic(rig.joints.spine, [box(b.torsoW * 1.05, b.torsoH * 0.5, 0.08, 0x7a746a, { y: b.torsoH * 0.65, z: b.torsoD / 2 + 0.05 })]),
        rig.dynamic(rig.joints.spine, [box(0.05, b.torsoH * 0.45, 0.02, 0xffa030, { y: b.torsoH * 0.65, z: b.torsoD / 2 + 0.1, rz: 0.4 }), box(0.3, 0.04, 0.02, 0xffa030, { y: b.torsoH * 0.55, z: b.torsoD / 2 + 0.1 })], true),
      ];
      rig.awakenParts.push(...plates);
    },
  );
}
