import { box, dodeca } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const MATEO_PALETTE: Palette = {
  skin: 0xf2c9a8,
  primary: 0xf6f6f8,
  secondary: 0x3a5a8c,
  accent: 0xffd23a,
  dark: 0x2a2a34,
  boots: 0xf0f0f0,
  glow: 0xffffff,
  hair: 0xf0d27a,
  eyes: 0x3a6ab0,
};

const RAINBOW = [0xff4a4a, 0xff9a2a, 0xffe14a, 0x5ae05a, 0x4ab0ff, 0x8a5aff];

/**
 * A regular guy who happens to hold every element: white tee with a rainbow
 * stripe and a golden potato badge, jeans, sneakers, black-framed glasses and
 * a neat blonde side part.
 */
export function buildMateoRig(alt: boolean): Rig {
  return makeRig(
    MATEO_PALETTE,
    alt,
    { scale: 1.02, torsoW: 0.68, torsoH: 0.64, torsoD: 0.4, armW: 0.21, handS: 0.27, legW: 0.24 },
    { hairStyle: 'none', gloves: 0xf2c9a8, upperArmColor: 0xf6f6f8, foreArmColor: 0xf2c9a8, thighColor: 0x3a5a8c, shinColor: 0x3a5a8c, torsoColor: 0xf6f6f8, beltColor: 0x5a3a24 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: a wristwatch, shoelaces, jean pockets and a rolled cuff.
        rig.box('elbowL', b.armW * 1.08, 0.06, b.armW * 1.08, 0x2a2a34, { y: -b.foreArm + 0.06 });
        rig.flat('elbowL', 0.06, 0.06, 0.02, 0xd8e4f0, { y: -b.foreArm + 0.06, z: b.armW * 0.56 });
        for (const ft of ['footL', 'footR'] as const) for (const lz of [0.06, 0.14, 0.22]) rig.flat(ft, b.bootW * 0.6, 0.02, 0.03, 0xf6f6f8, { y: -b.bootH * 0.55 + b.bootH + 0.004, z: lz });
        for (const h of ['hipL', 'hipR'] as const) rig.flat(h, b.legW * 0.6, 0.12, 0.02, 0x2a4a7c, { y: -0.08, z: -b.legW * 0.53 });
        for (const k of ['kneeL', 'kneeR'] as const) rig.box(k, b.legW * 1.08, 0.07, b.legW * 1.1, 0x5a7aac, { y: -b.shin + 0.08 });
      }
      const hy = b.headH / 2 + 0.08;
      const top = hy + b.headH / 2;
      const ez = b.headW * 0.475 + 0.005;
      // Blonde side part: short back and sides, a fuller top swept to the right,
      // and a visible part line on the left.
      rig.box('neck', b.headW + 0.04, 0.1, b.headW + 0.02, p.hair, { y: top + 0.02 });
      rig.box('neck', b.headW + 0.04, b.headH * 0.45, 0.08, p.hair, { y: top - b.headH * 0.2, z: -b.headW * 0.47 });
      for (const sx of [-1, 1]) rig.box('neck', 0.05, b.headH * 0.35, b.headW * 0.7, p.hair, { x: sx * (b.headW / 2 + 0.02), y: top - b.headH * 0.15, z: -0.05 });
      rig.box('neck', b.headW * 0.66, 0.14, b.headW * 0.9, p.hair, { x: 0.08, y: top + 0.1, z: 0.02, rz: -0.12 });
      rig.box('neck', b.headW * 0.5, 0.1, 0.12, p.hair, { x: 0.1, y: top + 0.05, z: b.headW * 0.44, rz: -0.18 });
      rig.box('neck', 0.03, 0.03, b.headW * 0.85, 0xd8b45a, { x: -0.15, y: top + 0.075, z: 0.02 });
      // Glasses: black frames, clear lenses, bridge and arms.
      for (const sx of [-1, 1]) {
        const x = sx * 0.11;
        const y = hy + 0.02;
        rig.box('neck', 0.15, 0.025, 0.02, 0x14101a, { x, y: y + 0.065, z: ez + 0.02 });
        rig.box('neck', 0.15, 0.025, 0.02, 0x14101a, { x, y: y - 0.065, z: ez + 0.02 });
        rig.box('neck', 0.025, 0.13, 0.02, 0x14101a, { x: x - 0.065, y, z: ez + 0.02 });
        rig.box('neck', 0.025, 0.13, 0.02, 0x14101a, { x: x + 0.065, y, z: ez + 0.02 });
        rig.box('neck', 0.02, 0.02, b.headW * 0.5, 0x14101a, { x: sx * (b.headW / 2 + 0.01), y: y + 0.05, z: ez - b.headW * 0.25 });
      }
      rig.box('neck', 0.08, 0.02, 0.02, 0x14101a, { y: hy + 0.06, z: ez + 0.02 });
      // Rainbow stripe across the tee and the golden potato badge.
      RAINBOW.forEach((c, i) => rig.box('spine', b.torsoW + 0.01, 0.035, b.torsoD + 0.01, c, { y: b.torsoH * 0.42 + i * 0.035 }));
      rig.add('spine', dodeca(0.1, p.accent, { x: 0.15, y: b.torsoH * 0.78, z: b.torsoD / 2 + 0.03 }));
      // Rolled sleeves and sneakers with a gold stripe.
      for (const s of ['shoulderL', 'shoulderR'] as const) rig.box(s, b.armW * 1.15, 0.06, b.armW * 1.15, 0xe0e0e6, { y: -b.upperArm + 0.02 });
      for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.08, 0.05, b.bootL * 0.6, p.accent, { y: -b.bootH * 0.2, z: b.bootL * 0.16 });
      // Awakened: a rainbow halo of the six elements.
      const ring = rig.dynamic(rig.joints.neck, RAINBOW.map((c, i) => dodeca(0.06, c, { x: Math.cos((i / 6) * Math.PI * 2) * 0.42, z: Math.sin((i / 6) * Math.PI * 2) * 0.42 })), true);
      ring.position.y = top + 0.22;
      rig.awakenParts.push(ring);
      rig.onUpdate((_dt, t) => {
        ring.rotation.y = t * 2;
      });
      void box;
    },
  );
}
