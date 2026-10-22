import { box, cone, dodeca, torus } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const BRIAR_PALETTE: Palette = {
  skin: 0x9a6a48,
  primary: 0x6a4a2e,
  secondary: 0x4a8a3a,
  accent: 0xff8ac8,
  dark: 0x2e1e12,
  boots: 0x3a2a1a,
  glow: 0xd6ffb0,
  hair: 0x3f7a2e,
  eyes: 0xd6ffb0,
};

export function buildBriarRig(alt: boolean): Rig {
  return makeRig(
    BRIAR_PALETTE,
    alt,
    { scale: 1.04, torsoW: 0.72, torsoH: 0.64, torsoD: 0.44, pelvisW: 0.58, armW: 0.24, handS: 0.3, legW: 0.28, bootW: 0.33, bootL: 0.47 },
    { hairStyle: 'long', eyeGlow: true, gloves: 0x6a4a2e, upperArmColor: 0x9a6a48, foreArmColor: 0x6a4a2e, thighColor: 0x4a6a2a, shinColor: 0x6a4a2e, torsoColor: 0x6a4a2e, beltColor: 0x4a8a3a, collar: 0x4a8a3a },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: bark ridges on the legs, a mushroom on the shoulder and a vine across the chest.
        for (const h of ['hipL', 'hipR'] as const) for (let i = 0; i < 3; i++) rig.flat(h, 0.03, b.thigh * 0.3, 0.03, 0x3a2a18, { x: (i - 1) * 0.07, y: -b.thigh * (0.3 + (i % 2) * 0.25), z: b.legW * 0.53 });
        rig.add('shoulderR', dodeca(0.07, 0xc8322a, { x: 0.08, y: 0.22, z: -0.05, sy: 0.5 }));
        rig.box('shoulderR', 0.04, 0.08, 0.04, 0xf4ead0, { x: 0.08, y: 0.17, z: -0.05 });
        for (let i = 0; i < 5; i++) rig.add('spine', dodeca(0.035, 0x4a9a36, { x: -0.2 + i * 0.1, y: b.torsoH * (0.9 - i * 0.12), z: b.torsoD / 2 + 0.05 }));
        for (const ft of ['footL', 'footR'] as const) rig.add(ft, dodeca(0.06, 0x4a9a36, { x: 0.08, y: b.bootH * 0.2, z: b.bootL * 0.4 }));
      }
      const hy = b.headH / 2 + 0.08;
      const top = hy + b.headH / 2;
      // Layered bark plates over the chest and a mossy sash
      rig.box('spine', b.torsoW * 0.42, b.torsoH * 0.36, 0.06, 0x543a22, { x: -0.15, y: b.torsoH * 0.72, z: b.torsoD / 2 + 0.02, rz: 0.08 });
      rig.box('spine', b.torsoW * 0.42, b.torsoH * 0.32, 0.06, 0x7a5636, { x: 0.15, y: b.torsoH * 0.7, z: b.torsoD / 2 + 0.02, rz: -0.1 });
      rig.box('spine', b.torsoW * 0.6, b.torsoH * 0.26, 0.06, 0x5e4228, { y: b.torsoH * 0.36, z: b.torsoD / 2 + 0.015 });
      rig.box('spine', 0.13, b.torsoH * 1.15, b.torsoD + 0.03, p.secondary, { y: b.torsoH * 0.52, rz: -0.6 });
      // Leaf pauldrons
      for (const [s, sx] of [['shoulderL', 1], ['shoulderR', -1]] as const) {
        rig.add(s, cone(0.17, 0.44, 4, 0x5aa83f, { x: sx * 0.05, y: 0.12, rz: sx * 1.2, sz: 0.35 }));
        rig.add(s, cone(0.14, 0.36, 4, 0x3f8a2e, { x: sx * 0.02, y: 0.14, z: 0.1, rz: sx * 0.8, rx: 0.4, sz: 0.35 }));
        rig.add(s, cone(0.14, 0.36, 4, 0x6ac24a, { x: sx * 0.02, y: 0.14, z: -0.1, rz: sx * 0.8, rx: -0.4, sz: 0.35 }));
      }
      // Branching antlers and a flower crown
      for (const sx of [-1, 1]) {
        rig.add('neck', cone(0.05, 0.42, 4, 0x5a3e24, { x: sx * 0.2, y: top + 0.16, z: -0.03, rz: -sx * 0.5 }));
        rig.add('neck', cone(0.035, 0.22, 4, 0x5a3e24, { x: sx * 0.33, y: top + 0.22, z: -0.03, rz: -sx * 1.2 }));
        rig.add('neck', dodeca(0.08, 0x6ac24a, { x: sx * 0.36, y: top + 0.36, z: -0.03 }));
        rig.add('neck', dodeca(0.06, 0x4a9a36, { x: sx * 0.44, y: top + 0.25, z: -0.02 }));
      }
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45;
        const x = Math.sin(a) * b.headW * 0.5;
        const z = Math.cos(a) * b.headW * 0.5;
        rig.add('neck', dodeca(0.055, i % 2 ? 0xffb0d8 : 0xff8ac8, { x, y: top + 0.01, z }));
        rig.add('neck', dodeca(0.025, 0xffe27a, { x: x * 1.08, y: top + 0.03, z: z * 1.08 }));
      }
      // Vine wraps on the forearms and knees
      for (const el of ['elbowL', 'elbowR'] as const) {
        rig.add(el, torus(b.armW * 0.62, 0.025, 4, 12, 0x4a9a36, { y: -b.foreArm * 0.35, rx: Math.PI / 2 + 0.3 }));
        rig.add(el, torus(b.armW * 0.62, 0.025, 4, 12, 0x4a9a36, { y: -b.foreArm * 0.65, rx: Math.PI / 2 - 0.3 }));
      }
      for (const k of ['kneeL', 'kneeR'] as const) rig.add(k, torus(b.legW * 0.6, 0.025, 4, 12, 0x4a9a36, { y: -0.05, rx: Math.PI / 2 }));
      // Full Bloom: glowing blossoms, a ring of drifting leaves and green veins
      const blossom = (x: number, y: number, z: number, s: number) => [
        ...[0, 1, 2, 3, 4].map((i) => {
          const a = (i / 5) * Math.PI * 2;
          return dodeca(0.09 * s, 0xffa8d8, { x: x + Math.cos(a) * 0.09 * s, y: y + Math.sin(a) * 0.09 * s, z });
        }),
        dodeca(0.05 * s, 0xfff0a0, { x, y, z: z + 0.03 }),
      ];
      const bloomL = rig.dynamic(rig.joints.shoulderL, blossom(0.05, 0.22, 0.06, 1.3), true);
      const bloomR = rig.dynamic(rig.joints.shoulderR, blossom(-0.05, 0.22, 0.06, 1.3), true);
      const bloomBack = rig.dynamic(rig.joints.spine, [...blossom(0.15, b.torsoH * 0.8, -b.torsoD / 2 - 0.05, 1.6), ...blossom(-0.18, b.torsoH * 0.45, -b.torsoD / 2 - 0.05, 1.2)], true);
      const leafRing = rig.dynamic(rig.joints.hips, [0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return cone(0.07, 0.22, 4, 0xb8f29a, { x: Math.cos(a) * 0.8, z: Math.sin(a) * 0.8, rz: Math.PI / 2, ry: -a, sz: 0.4 });
      }), true);
      const veins = (['shoulderL', 'shoulderR'] as const).map((s) => rig.dynamic(rig.joints[s], [box(0.03, b.upperArm * 0.8, b.armW + 0.02, 0xc8ff9a, { y: -b.upperArm * 0.5 })], true));
      rig.awakenParts.push(bloomL, bloomR, bloomBack, leafRing, ...veins);
      rig.onUpdate((_dt, t) => {
        leafRing.rotation.y = t * 1.6;
        leafRing.position.y = 0.3 + Math.sin(t * 2) * 0.1;
        const s = 1 + Math.sin(t * 3) * 0.06;
        bloomL.scale.setScalar(s);
        bloomR.scale.setScalar(s);
      });
    },
  );
}
