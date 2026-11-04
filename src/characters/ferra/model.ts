import * as THREE from 'three';
import { box, cyl, octa } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const FERRA_PALETTE: Palette = {
  skin: 0xc08a64,
  primary: 0x5a6878,
  secondary: 0x2c323c,
  accent: 0xe8503a,
  dark: 0x1c2026,
  boots: 0x2a2a30,
  glow: 0x9ad0ff,
  hair: 0x3a2418,
  eyes: 0x9ad0ff,
};

/** Ferra Calloway: a scrapyard grappler in riveted plate with a horseshoe-magnet gauntlet. */
export function buildFerraRig(alt: boolean): Rig {
  return makeRig(
    FERRA_PALETTE,
    alt,
    { scale: 1.02, torsoW: 0.7, torsoD: 0.44, armW: 0.24, handS: 0.31, legW: 0.27 },
    { hairStyle: 'crop', gloves: 0x2c323c, upperArmColor: 0x2c323c, foreArmColor: 0x5a6878, thighColor: 0x2c323c, shinColor: 0x3a404a, beltColor: 0x8a5a32, collar: 0x2c323c },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      const fz = b.torsoD / 2 + 0.008;
      const hy = b.headH / 2 + 0.08;
      // Riveted chest plate with a polarity stripe
      rig.box('spine', b.torsoW * 0.78, b.torsoH * 0.46, 0.05, 0x8a96a6, { y: b.torsoH * 0.68, z: fz + 0.01 });
      for (const sx of [-1, 1]) for (const yy of [0.5, 0.86]) rig.flat('spine', 0.035, 0.035, 0.03, 0xd8dee8, { x: sx * b.torsoW * 0.32, y: b.torsoH * yy, z: fz + 0.04 });
      rig.box('spine', b.torsoW * 0.8, 0.06, 0.055, p.accent, { y: b.torsoH * 0.55, z: fz + 0.012 });
      // Heavy pauldrons, magnetized bolts orbit the right one
      for (const s of ['shoulderL', 'shoulderR'] as const) {
        rig.box(s, b.armW * 1.7, 0.16, b.armW * 1.7, 0x7a8696, { y: 0.07 });
        rig.box(s, b.armW * 1.5, 0.05, b.armW * 1.5, p.accent, { y: 0.17 });
      }
      // Work apron tails and tool belt pouches
      rig.box('hips', b.pelvisW * 0.9, 0.42, 0.05, 0x6a4a2a, { y: -0.18, z: b.torsoD * 0.48, rx: -0.06 });
      for (const sx of [-1, 1]) rig.box('hips', 0.12, 0.14, 0.1, 0x8a5a32, { x: sx * (b.pelvisW / 2 + 0.03), y: 0.06, z: 0.06 });
      // Welding goggles pushed up on the forehead
      rig.box('neck', b.headW * 1.02, 0.07, b.headW * 0.98, 0x2c323c, { y: hy + b.headH * 0.26 });
      for (const sx of [-1, 1]) {
        rig.add('neck', cyl(0.07, 0.07, 0.06, 8, 0x5a6878, { x: sx * 0.11, y: hy + b.headH * 0.3, z: b.headW * 0.5, rx: Math.PI / 2 }));
        rig.addGlow('neck', cyl(0.05, 0.05, 0.02, 8, 0x9ad0ff, { x: sx * 0.11, y: hy + b.headH * 0.3, z: b.headW * 0.5 + 0.035, rx: Math.PI / 2 }));
      }
      // The magnet gauntlet: an oversized red/steel horseshoe on the right fist
      const g = b.handS;
      rig.box('handR', g * 1.25, g * 0.5, g * 1.25, 0x5a6878, { y: -g * 0.3 });
      for (const sx of [-1, 1]) {
        rig.box('handR', g * 0.34, g * 1.1, g * 0.4, sx < 0 ? p.accent : 0xd8dee8, { x: sx * g * 0.42, y: -g * 1.05 });
        rig.addGlow('handR', box(g * 0.3, 0.05, g * 0.36, 0x9ad0ff, { x: sx * g * 0.42, y: -g * 1.62 }));
      }
      rig.box('elbowR', b.armW * 1.3, 0.16, b.armW * 1.3, 0x8a96a6, { y: -b.foreArm + 0.08 });
      rig.box('elbowL', b.armW * 1.15, 0.1, b.armW * 1.15, p.accent, { y: -b.foreArm + 0.06 });
      // Steel toe caps and knee guards
      for (const k of ['kneeL', 'kneeR'] as const) rig.box(k, b.legW * 0.9, 0.16, 0.08, 0x8a96a6, { y: -0.05, z: b.legW * 0.5 });
      for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.08, 0.1, 0.12, 0x8a96a6, { y: -b.bootH * 0.4, z: b.bootW * 0.5 });
      // Orbiting scrap: bolts and nuts circling her (more while awakened)
      const ring = new THREE.Group();
      ring.position.y = b.torsoH * 0.6;
      rig.joints.spine.add(ring);
      const bits: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) bits.push(rig.dynamic(ring, [i % 2 ? octa(0.06, 0xc8d0dc) : cyl(0.06, 0.06, 0.04, 6, 0xa8b4c4)], false));
      const extra: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) extra.push(rig.dynamic(ring, [octa(0.08, 0x9ad0ff, { sy: 1.8 })], true));
      rig.awakenParts.push(...extra);
      rig.onUpdate((_dt, t) => {
        bits.forEach((m, i) => {
          const a = t * 1.8 + (i / bits.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.62, Math.sin(t * 2.4 + i) * 0.18, Math.sin(a) * 0.5);
          m.rotation.set(t * 3 + i, t * 2, 0);
        });
        extra.forEach((m, i) => {
          const a = -t * 2.6 + (i / extra.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.9, Math.sin(t * 3 + i) * 0.35 + 0.2, Math.sin(a) * 0.75);
          m.rotation.y = a;
        });
      });
    },
  );
}
