import { box, cone, octa } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const KAELEN_PALETTE: Palette = { skin: 0x9c6b55, primary: 0x25243e, secondary: 0x343453, accent: 0xff5eff, dark: 0x111225, boots: 0x1a1a2b, glow: 0xff8cff, hair: 0x21172c, eyes: 0x9dfcff };

/** Lean speedster: swept-back plasma fins, a narrow waist and a charged right fist. */
export function buildKaelenRig(alt: boolean): Rig {
  return makeRig(
    KAELEN_PALETTE,
    alt,
    { scale: 0.98, torsoW: 0.54, torsoH: 0.7, torsoD: 0.34, pelvisW: 0.46, armW: 0.17, handS: 0.24, legW: 0.2, thigh: 0.46, shin: 0.44 },
    { hairStyle: 'spiky', gloves: 0x343453, collar: 0xff5eff, foreArmColor: 0x25243e, thighColor: 0x111225, shinColor: 0x343453 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: plasma-striped sleeves, jacket collar and zip, utility pouches and an earpiece.
        const hy = b.headH / 2 + 0.08;
        for (const s of ['shoulderL', 'shoulderR'] as const) rig.addGlow(s, box(0.02, b.upperArm * 0.7, 0.02, p.glow, { x: b.armW * 0.52, y: -b.upperArm * 0.5 }));
        rig.box('spine', b.torsoW * 0.75, 0.12, 0.05, 0x25243e, { y: b.torsoH + 0.04, z: -b.torsoD * 0.3, rx: -0.25 });
        for (let i = 0; i < 5; i++) rig.flat('spine', 0.03, 0.016, 0.012, 0xc8c8d0, { x: 0.05, y: b.torsoH * (0.3 + i * 0.12), z: b.torsoD / 2 + 0.012 });
        for (const sx of [-1, 1]) rig.box('hips', 0.12, 0.12, 0.08, 0x25243e, { x: sx * (b.pelvisW / 2 - 0.02), y: 0.06, z: b.torsoD * 0.42 });
        rig.box('neck', 0.05, 0.1, 0.06, 0x343453, { x: b.headW / 2 + 0.05, y: hy - 0.01 });
        rig.addGlow('neck', box(0.02, 0.04, 0.02, p.glow, { x: b.headW / 2 + 0.08, y: hy + 0.02 }));
      }
      rig.add('shoulderR', cone(0.13, 0.66, 5, p.glow, { y: 0.16, z: -0.16, rx: -0.75 }));
      rig.add('shoulderL', cone(0.1, 0.44, 5, p.accent, { y: 0.12, z: -0.12, rx: -0.65 }));
      rig.addGlow('hips', box(0.1, 0.5, 0.1, p.glow, { x: -0.2, y: -0.22, rz: -0.3 }));
      rig.addGlow('hips', box(0.1, 0.42, 0.1, p.accent, { x: 0.2, y: -0.22, rz: 0.3 }));
      rig.addGlow('handR', octa(0.16, p.glow, { y: -0.12 }));
      // Plasma visor and a glowing spine line down the jacket.
      rig.addGlow('neck', box(0.42, 0.06, 0.04, p.eyes, { y: b.headH / 2 + 0.11, z: b.headW * 0.5 }));
      rig.addGlow('spine', box(0.05, b.torsoH * 0.8, 0.03, p.glow, { y: b.torsoH * 0.5, z: b.torsoD / 2 + 0.01 }));
      for (const ft of ['footL', 'footR'] as const) rig.addGlow(ft, box(b.bootW * 1.05, 0.04, b.bootL * 0.9, p.glow, { y: -b.bootH * 0.5 + 0.05, z: b.bootL * 0.16 }));
    },
  );
}
