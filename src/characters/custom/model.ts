import * as THREE from 'three';
import { box, cone } from '../../render/toon';
import { ELEMENT_COLORS } from '../../render/vfx';
import { clamp } from '../../core/math';
import { makeRig } from '../shared';
import type { Build, Palette, Rig } from '../../render/rig';
import type { CustomFighterData } from './data';

const BUILD_SHAPES: Record<CustomFighterData['build'], Partial<Build>> = {
  lean: { scale: 0.97, torsoW: 0.56, torsoH: 0.66, torsoD: 0.34, pelvisW: 0.48, armW: 0.18, handS: 0.24, legW: 0.2, thigh: 0.46, shin: 0.44 },
  standard: {},
  heavy: { scale: 1.1, torsoW: 0.86, torsoH: 0.7, torsoD: 0.48, pelvisW: 0.62, armW: 0.28, handS: 0.33, legW: 0.29, bootW: 0.34, bootL: 0.48 },
};

/** Builds a player-designed fighter from the creator's choices. */
export function buildCustomRig(d: CustomFighterData, alt: boolean): Rig {
  const ec = ELEMENT_COLORS[d.element];
  const palette: Palette = {
    skin: d.skin,
    primary: d.primary,
    secondary: d.secondary,
    accent: d.accent,
    dark: new THREE.Color(d.secondary).multiplyScalar(0.55).getHex(),
    boots: new THREE.Color(d.secondary).multiplyScalar(0.8).getHex(),
    glow: ec.light,
    hair: d.hair,
    eyes: ec.light,
  };
  return makeRig(
    palette,
    alt,
    BUILD_SHAPES[d.build],
    { hairStyle: d.hairStyle, gloves: d.accent, foreArmColor: d.primary, thighColor: d.secondary, shinColor: palette.dark, collar: d.accent, eyeGlow: d.headgear === 'visor' },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      const hy = b.headH / 2 + 0.08;
      const top = hy + b.headH / 2;
      const ez = b.headW * 0.475 + 0.005;
      // Element emblem on the chest.
      rig.addGlow('spine', box(0.16, 0.16, 0.03, ec.light, { y: b.torsoH * 0.66, z: b.torsoD / 2 + 0.01, rz: Math.PI / 4 }));
      rig.box('spine', 0.24, 0.24, 0.02, p.accent, { y: b.torsoH * 0.66, z: b.torsoD / 2 + 0.002, rz: Math.PI / 4 });
      switch (d.headgear) {
        case 'glasses':
          for (const sx of [-1, 1]) {
            const x = sx * 0.11;
            const y = hy + 0.02;
            rig.box('neck', 0.15, 0.025, 0.02, 0x14101a, { x, y: y + 0.065, z: ez + 0.02 });
            rig.box('neck', 0.15, 0.025, 0.02, 0x14101a, { x, y: y - 0.065, z: ez + 0.02 });
            rig.box('neck', 0.025, 0.13, 0.02, 0x14101a, { x: x - 0.065, y, z: ez + 0.02 });
            rig.box('neck', 0.025, 0.13, 0.02, 0x14101a, { x: x + 0.065, y, z: ez + 0.02 });
          }
          rig.box('neck', 0.08, 0.02, 0.02, 0x14101a, { y: hy + 0.06, z: ez + 0.02 });
          break;
        case 'visor':
          rig.addGlow('neck', box(b.headW * 0.86, 0.09, 0.05, ec.light, { y: hy + 0.03, z: ez + 0.02 }));
          rig.box('neck', b.headW + 0.04, 0.05, 0.08, p.dark, { y: hy + 0.03, z: ez - 0.02 });
          break;
        case 'horns':
          for (const sx of [-1, 1]) rig.add('neck', cone(0.06, 0.3, 5, p.accent, { x: sx * 0.17, y: top + 0.12, z: -0.02, rz: sx * -0.5 }));
          break;
        case 'headband':
          rig.box('neck', b.headW + 0.05, 0.07, b.headW + 0.03, p.accent, { y: top - 0.06 });
          rig.box('neck', 0.06, 0.3, 0.04, p.accent, { x: 0.08, y: top - 0.2, z: -b.headW * 0.52, rz: 0.3 });
          break;
        default:
          break;
      }
      if (d.shoulders !== 'plain') {
        for (const s of ['shoulderL', 'shoulderR'] as const) {
          const side = s === 'shoulderL' ? -1 : 1;
          if (d.shoulders === 'pads') rig.box(s, b.armW * 1.6, 0.14, b.armW * 1.6, p.accent, { y: 0.06 });
          else rig.add(s, cone(0.08, 0.36, 4, p.accent, { y: 0.24, rz: side * -0.35 }));
        }
      }
      if (d.cape) {
        const pivot = new THREE.Group();
        pivot.position.set(0, b.torsoH - 0.02, -b.torsoD / 2 - 0.03);
        rig.joints.spine.add(pivot);
        const cape = rig.dynamic(pivot, [box(b.torsoW + 0.16, 0.06, 0.07, p.accent, {}), box(b.torsoW + 0.1, 1.05, 0.04, p.primary, { y: -0.52 }), box(b.torsoW + 0.1, 0.06, 0.05, p.accent, { y: -1.04 })]);
        let swing = 0;
        rig.onUpdate((dt, t) => {
          const speed = Math.hypot(rig.motion.vx, rig.motion.vz);
          swing += (clamp(speed / 12, 0, 1) * 1.2 - swing) * Math.min(1, dt * 5);
          cape.rotation.x = swing + Math.sin(t * (5 + speed * 0.4)) * 0.05;
        });
      }
    },
  );
}
