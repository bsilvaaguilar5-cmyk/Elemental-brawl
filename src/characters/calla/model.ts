import * as THREE from 'three';
import { box, cone, cyl, ico } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const CALLA_PALETTE: Palette = {
  skin: 0xf0d0b4,
  primary: 0x2a2436,
  secondary: 0xf2ead8,
  accent: 0xd83a4a,
  dark: 0x16121e,
  boots: 0x1e1a24,
  glow: 0xff6a7a,
  hair: 0x141018,
  eyes: 0xff8a8a,
};

/** Calla Inkwright: a calligrapher in a wrap coat with a sash, a hairpin and a giant brush. */
export function buildCallaRig(alt: boolean): Rig {
  return makeRig(
    CALLA_PALETTE,
    alt,
    { scale: 0.98, torsoW: 0.6, torsoD: 0.4, armW: 0.2, handS: 0.27, legW: 0.24 },
    { hairStyle: 'long', gloves: 0x2a2436, upperArmColor: 0x2a2436, foreArmColor: 0xf2ead8, thighColor: 0x2a2436, shinColor: 0x1e1a24, beltColor: 0xd83a4a, collar: 0xf2ead8 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      const fz = b.torsoD / 2 + 0.008;
      const hy = b.headH / 2 + 0.08;
      // Wrap coat: crossed lapels and a wide crimson sash with trailing ends
      for (const sx of [-1, 1]) rig.box('spine', 0.1, b.torsoH * 0.62, 0.03, p.secondary, { x: sx * 0.08, y: b.torsoH * 0.66, z: fz, rz: sx * 0.42 });
      rig.box('spine', b.torsoW + 0.03, 0.14, b.torsoD + 0.03, p.accent, { y: b.torsoH * 0.18 });
      rig.box('hips', 0.12, 0.55, 0.04, p.accent, { x: 0.18, y: -0.18, z: b.torsoD * 0.5, rz: -0.12 });
      rig.box('hips', 0.1, 0.42, 0.04, p.accent, { x: 0.3, y: -0.12, z: b.torsoD * 0.46, rz: -0.3 });
      // Long coat skirt
      rig.box('hips', b.pelvisW + 0.08, 0.6, 0.06, p.primary, { y: -0.28, z: -b.torsoD * 0.5, rx: 0.08 });
      for (const sx of [-1, 1]) rig.box('hips', 0.07, 0.56, b.torsoD * 0.85, p.primary, { x: sx * (b.pelvisW / 2 + 0.03), y: -0.26, rz: sx * 0.07 });
      // Ink-stained sleeves: wide cuffs dripping ink
      for (const el of ['elbowL', 'elbowR'] as const) {
        rig.box(el, b.armW * 1.6, 0.18, b.armW * 1.6, p.primary, { y: -b.foreArm + 0.12 });
        rig.box(el, b.armW * 1.62, 0.04, b.armW * 1.62, p.accent, { y: -b.foreArm + 0.03 });
      }
      // Hair bun with a lacquered hairpin and a red seal charm
      rig.add('neck', ico(0.14, p.hair, { y: hy + b.headH * 0.5, z: -b.headW * 0.25 }));
      rig.box('neck', 0.36, 0.03, 0.03, 0xd83a4a, { y: hy + b.headH * 0.52, z: -b.headW * 0.25, rz: 0.5 });
      rig.addGlow('neck', ico(0.035, 0xff6a7a, { x: 0.17, y: hy + b.headH * 0.62, z: -b.headW * 0.25 }));
      // The brush: long lacquered handle with an ink-soaked tip, held in the right hand
      const brush = [
        cyl(0.035, 0.04, 1.25, 6, 0x6a2a24, { y: -0.2 }),
        cyl(0.05, 0.05, 0.08, 6, 0xd8b04a, { y: -0.86 }),
        cone(0.085, 0.3, 7, 0x141018, { y: -1.06, rx: Math.PI }),
        box(0.012, 0.18, 0.012, 0xd8b04a, { y: 0.44 }),
      ];
      const brushMesh = rig.dynamic(rig.joints.handR, brush, false);
      brushMesh.position.set(0, -b.handS * 0.5, 0.02);
      brushMesh.rotation.x = -0.25;
      const tip = rig.dynamic(rig.joints.handR, [cone(0.06, 0.2, 7, 0xff6a7a, { y: -1.0, rx: Math.PI })], true);
      tip.position.copy(brushMesh.position);
      tip.rotation.copy(brushMesh.rotation);
      rig.awakenParts.push(tip);
      // Scroll case on the back
      rig.add('spine', cyl(0.08, 0.08, 0.6, 8, 0x6a2a24, { x: -0.12, y: b.torsoH * 0.62, z: -fz - 0.06, rz: 0.6 }));
      // Awakening: floating ink glyphs circling her
      const glyphs = new THREE.Group();
      glyphs.position.y = b.torsoH * 0.7;
      rig.joints.spine.add(glyphs);
      const marks: THREE.Mesh[] = [];
      for (let i = 0; i < 5; i++) marks.push(rig.dynamic(glyphs, [box(0.16, 0.04, 0.02, 0xff6a7a, { rz: 0.4 }), box(0.04, 0.18, 0.02, 0xff6a7a, { x: 0.02 })], true));
      rig.awakenParts.push(...marks);
      rig.onUpdate((_dt, t) => {
        marks.forEach((m, i) => {
          const a = t * 1.2 + (i / marks.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.8, Math.sin(t * 2 + i) * 0.25, Math.sin(a) * 0.65);
          m.rotation.y = -a;
        });
        brushMesh.rotation.z = Math.sin(t * 2) * 0.05;
      });
    },
  );
}
