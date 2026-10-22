import * as THREE from 'three';
import { box, cone } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';
import { clamp } from '../../core/math';

export const JUNO_PALETTE: Palette = {
  skin: 0xf0c8a0,
  primary: 0xffd21a,
  secondary: 0x1a1a22,
  accent: 0xfff6a0,
  dark: 0x111116,
  boots: 0x1a1a22,
  glow: 0xffe02a,
  hair: 0x16161c,
  eyes: 0xfff27a,
};

export function buildJunoRig(alt: boolean): Rig {
  return makeRig(
    JUNO_PALETTE,
    alt,
    { scale: 0.98, torsoW: 0.6, armW: 0.19, handS: 0.26, legW: 0.24, bootW: 0.29 },
    { hairStyle: 'spiky', gloves: 0x1a1a22, upperArmColor: 0x1a1a22, foreArmColor: 0xffd21a, thighColor: 0x1a1a22, shinColor: 0xffd21a, torsoColor: 0xffd21a, beltColor: 0x111116 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: zigzag sleeve stripes, popped collar, knee pads, wrist bands and a bolt earring.
        const hy = b.headH / 2 + 0.08;
        for (const s of ['shoulderL', 'shoulderR'] as const) for (let i = 0; i < 3; i++) rig.flat(s, b.armW * 1.02, 0.03, b.armW * 1.02, p.primary, { y: -b.upperArm * (0.35 + i * 0.18), rz: i % 2 ? 0.3 : -0.3 });
        rig.box('spine', b.torsoW * 0.8, 0.14, 0.05, p.secondary, { y: b.torsoH + 0.05, z: -b.torsoD * 0.3, rx: -0.3 });
        for (const k of ['kneeL', 'kneeR'] as const) rig.box(k, b.legW * 0.82, 0.14, 0.07, p.secondary, { y: -0.05, z: b.legW * 0.5 });
        for (const el of ['elbowL', 'elbowR'] as const) rig.box(el, b.armW * 1.15, 0.08, b.armW * 1.15, p.secondary, { y: -b.foreArm + 0.05 });
        rig.addGlow('neck', box(0.03, 0.1, 0.03, 0xfff27a, { x: b.headW / 2 + 0.03, y: hy - 0.11, rz: 0.4 }));
      }
      const hy = b.headH / 2 + 0.08;
      // Black jacket panels with a lightning bolt emblem
      rig.box('spine', b.torsoW * 0.36, b.torsoH * 0.9, b.torsoD + 0.01, p.secondary, { x: -b.torsoW * 0.32, y: b.torsoH * 0.5 });
      rig.addGlow('spine', box(0.06, 0.24, 0.02, 0xfff27a, { x: 0.1, y: b.torsoH * 0.72, z: b.torsoD / 2 + 0.01, rz: 0.5 }));
      rig.addGlow('spine', box(0.06, 0.22, 0.02, 0xfff27a, { x: 0.13, y: b.torsoH * 0.5, z: b.torsoD / 2 + 0.01, rz: 0.5 }));
      rig.addGlow('spine', box(0.12, 0.05, 0.02, 0xfff27a, { x: 0.12, y: b.torsoH * 0.61, z: b.torsoD / 2 + 0.01 }));
      // Goggles on the forehead
      rig.box('neck', b.headW + 0.04, 0.08, b.headW + 0.02, p.dark, { y: hy + 0.12 });
      for (const sx of [-1, 1]) {
        rig.box('neck', 0.15, 0.12, 0.06, p.dark, { x: sx * 0.12, y: hy + 0.13, z: b.headW * 0.48 });
        rig.addGlow('neck', box(0.1, 0.08, 0.02, 0x7af0ff, { x: sx * 0.12, y: hy + 0.13, z: b.headW * 0.5 + 0.02 }));
      }
      // Yellow stripes on boots & gloves (sparky trim)
      for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.08, 0.05, b.bootL * 0.6, p.primary, { y: 0.02, z: b.bootL * 0.2 });
      // Short jagged cape hanging from the shoulders
      const capeParts = [];
      for (let i = 0; i < 4; i++) {
        const x = -0.24 + i * 0.16;
        const len = 0.55 + (i % 2) * 0.18;
        capeParts.push(box(0.17, len, 0.04, i % 2 ? 0x1a1a22 : 0x26262e, { x, y: -len / 2, z: 0 }));
        capeParts.push(cone(0.085, 0.18, 3, i % 2 ? 0x1a1a22 : 0x26262e, { x, y: -len - 0.07, rx: Math.PI, sz: 0.3 }));
      }
      capeParts.push(box(0.68, 0.05, 0.06, p.primary, { y: 0.0 }));
      const capePivot = new THREE.Group();
      capePivot.position.set(0, b.torsoH - 0.02, -b.torsoD / 2 - 0.03);
      rig.joints.spine.add(capePivot);
      const cape = rig.dynamic(capePivot, capeParts);
      // Awakening: crackling spikes on shoulders, glowing hair tips
      const spikes = (['shoulderL', 'shoulderR'] as const).map((s, i) =>
        rig.dynamic(rig.joints[s], [cone(0.07, 0.35, 4, 0xfff27a, { y: 0.25, rz: i ? 0.5 : -0.5 }), cone(0.05, 0.25, 4, 0xffffff, { y: 0.18, z: 0.1, rz: i ? 0.8 : -0.8 })], true),
      );
      const top = hy + b.headH / 2;
      const crown = rig.dynamic(rig.joints.neck, [0, 1, 2, 3, 4].map((i) => cone(0.05, 0.22, 4, 0xfff27a, { x: -0.18 + i * 0.09, y: top + 0.28, z: -0.08, rx: -0.5 })), true);
      rig.awakenParts.push(...spikes, crown);
      let swing = 0;
      rig.onUpdate((dt, t) => {
        const fx = Math.sin(rig.motion.facing);
        const fz = Math.cos(rig.motion.facing);
        const fwdSpeed = rig.motion.vx * fx + rig.motion.vz * fz;
        const target = clamp(Math.abs(fwdSpeed) / 9, 0, 1) * 1.1 + clamp(-rig.motion.vy / 25, 0, 0.5);
        swing += (target - swing) * Math.min(1, dt * 6);
        cape.rotation.x = swing + Math.sin(t * 9) * 0.05;
        if (crown.visible) crown.scale.y = 1 + Math.sin(t * 30) * 0.15;
      });
    },
  );
}
