import * as THREE from 'three';
import { box, cone, torus } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';
import { clamp } from '../../core/math';

export const PARAGON_PALETTE: Palette = {
  skin: 0xc8906a,
  primary: 0xf2f2f6,
  secondary: 0x1c2a5a,
  accent: 0xffc640,
  dark: 0x141c3a,
  boots: 0xe0a830,
  glow: 0xfff0b0,
  hair: 0x1a1410,
  eyes: 0xfff2a0,
};

export function buildParagonRig(alt: boolean): Rig {
  return makeRig(
    PARAGON_PALETTE,
    alt,
    { scale: 1.07, torsoW: 0.8, torsoH: 0.66, torsoD: 0.46, pelvisW: 0.52, armW: 0.25, upperArm: 0.37, foreArm: 0.33, handS: 0.37, legW: 0.27, bootW: 0.32, bootL: 0.47 },
    { hairStyle: 'swept', eyeGlow: true, gloves: 0xffc640, upperArmColor: 0xf2f2f6, foreArmColor: 0xffc640, thighColor: 0x1c2a5a, shinColor: 0x1c2a5a, torsoColor: 0xf2f2f6, beltColor: 0xffc640, collar: 0xffc640 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: star belt buckle, chest trim, arm bands and winged boot fins.
        rig.box('hips', 0.18, 0.14, 0.04, p.accent, { y: 0.14, z: b.torsoD * 0.5 + 0.02 });
        rig.addGlow('hips', box(0.06, 0.06, 0.02, 0xfff0b0, { y: 0.14, z: b.torsoD * 0.5 + 0.045, rz: Math.PI / 4 }));
        for (const sx of [-1, 1]) rig.flat('spine', 0.03, b.torsoH * 0.6, 0.02, p.accent, { x: sx * (b.torsoW / 2 - 0.14), y: b.torsoH * 0.48, z: b.torsoD / 2 + 0.01 });
        for (const s of ['shoulderL', 'shoulderR'] as const) rig.box(s, b.armW * 1.12, 0.07, b.armW * 1.12, p.secondary, { y: -b.upperArm * 0.55 });
        for (const ft of ['footL', 'footR'] as const) for (const sx of [-1, 1]) rig.add(ft, cone(0.05, 0.22, 3, p.accent, { x: sx * (b.bootW / 2 + 0.02), y: b.bootH * 0.4, z: -0.08, rx: -0.9, sz: 0.4 }));
      }
      // Heroic chest: navy side panels and a glowing 8-point star emblem.
      for (const sx of [-1, 1]) rig.box('spine', 0.14, b.torsoH * 0.62, b.torsoD + 0.01, p.secondary, { x: sx * (b.torsoW / 2 - 0.07), y: b.torsoH * 0.48 });
      const cy = b.torsoH * 0.66;
      const cz = b.torsoD / 2 + 0.012;
      rig.box('spine', 0.34, 0.34, 0.03, p.secondary, { y: cy, z: cz - 0.005, rz: Math.PI / 4 });
      rig.addGlow('spine', box(0.07, 0.36, 0.03, 0xffd860, { y: cy, z: cz + 0.01 }));
      rig.addGlow('spine', box(0.36, 0.07, 0.03, 0xffd860, { y: cy, z: cz + 0.01 }));
      rig.addGlow('spine', box(0.06, 0.24, 0.03, 0xffe890, { y: cy, z: cz + 0.012, rz: Math.PI / 4 }));
      rig.addGlow('spine', box(0.06, 0.24, 0.03, 0xffe890, { y: cy, z: cz + 0.012, rz: -Math.PI / 4 }));
      // Gold shoulder caps
      for (const s of ['shoulderL', 'shoulderR'] as const) rig.box(s, b.armW * 1.5, 0.16, b.armW * 1.5, p.accent, { y: 0.05 });
      // Oversized gauntlets with glowing knuckle plates (punch focus)
      for (const el of ['elbowL', 'elbowR'] as const) {
        rig.box(el, b.armW * 1.35, b.foreArm * 0.55, b.armW * 1.35, p.accent, { y: -b.foreArm * 0.7 });
        rig.box(el, b.armW * 1.45, 0.06, b.armW * 1.45, p.secondary, { y: -b.foreArm * 0.42 });
      }
      for (const h of ['handL', 'handR'] as const) {
        rig.box(h, b.handS * 1.12, b.handS * 1.0, b.handS * 1.12, p.accent, { y: -b.handS / 2 + 0.04 });
        rig.addGlow(h, box(b.handS * 1.0, 0.06, b.handS * 1.0, 0xfff0b0, { y: -b.handS + 0.02 }));
      }
      // Boots with navy cuffs
      for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.1, 0.08, b.bootW * 1.06, p.secondary, { y: b.bootH * 0.5 });
      // Long navy cape with a gold collar bar
      const capePivot = new THREE.Group();
      capePivot.position.set(0, b.torsoH - 0.02, -b.torsoD / 2 - 0.03);
      rig.joints.spine.add(capePivot);
      const capeParts = [box(0.86, 0.06, 0.07, p.accent, { y: 0 })];
      for (let i = 0; i < 3; i++) {
        const x = -0.28 + i * 0.28;
        const len = 1.15 - Math.abs(i - 1) * 0.08;
        capeParts.push(box(0.3, len, 0.04, i === 1 ? 0x22326a : p.secondary, { x, y: -len / 2, z: 0 }));
        capeParts.push(box(0.3, 0.05, 0.05, p.accent, { x, y: -len + 0.02 }));
      }
      const cape = rig.dynamic(capePivot, capeParts);
      // Awakened "Unbound": golden aura spikes, halo and glowing veins
      const halo = rig.dynamic(rig.joints.neck, [torus(0.42, 0.035, 4, 32, 0xffe890, { y: b.headH + 0.12, z: -0.32 })], true);
      const spikes = (['shoulderL', 'shoulderR'] as const).map((s, i) =>
        rig.dynamic(rig.joints[s], [cone(0.08, 0.42, 4, 0xffe890, { y: 0.3, rz: i ? 0.35 : -0.35 }), cone(0.06, 0.3, 4, 0xffffff, { y: 0.24, z: 0.1, rz: i ? 0.7 : -0.7 })], true),
      );
      const veins = (['shoulderL', 'shoulderR'] as const).map((s) => rig.dynamic(rig.joints[s], [box(0.04, b.upperArm * 0.8, b.armW + 0.02, 0xffe890, { y: -b.upperArm * 0.5 })], true));
      rig.awakenParts.push(halo, ...spikes, ...veins);
      let swing = 0;
      rig.onUpdate((dt, t) => {
        const speed = Math.hypot(rig.motion.vx, rig.motion.vz, rig.motion.vy * 0.6);
        const target = clamp(speed / 12, 0, 1) * 1.45 + clamp(-rig.motion.vy / 25, 0, 0.4);
        swing += (target - swing) * Math.min(1, dt * 5);
        cape.rotation.x = swing + Math.sin(t * (6 + speed * 0.4)) * (0.04 + clamp(speed / 30, 0, 1) * 0.08);
        halo.rotation.z = t * 1.5;
      });
    },
  );
}
