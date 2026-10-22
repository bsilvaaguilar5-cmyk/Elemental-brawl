import { box, cone, torus } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const SORA_PALETTE: Palette = { skin: 0x9a705e, primary: 0x214d63, secondary: 0xd4e8ed, accent: 0x68f6ff, dark: 0x102b3c, boots: 0x152d3c, glow: 0x9bffff, hair: 0xe8f4ff, eyes: 0x1a2a3a };

/** Resonator collar, headphone fins, a chest speaker and a long split coat. */
export function buildSoraRig(alt: boolean): Rig {
  return makeRig(
    SORA_PALETTE,
    alt,
    { torsoW: 0.62, torsoH: 0.68, torsoD: 0.34, armW: 0.19, handS: 0.25, legW: 0.22 },
    { hairStyle: 'long', gloves: 0xd4e8ed, collar: 0x68f6ff, foreArmColor: 0x214d63, thighColor: 0x102b3c, shinColor: 0xd4e8ed },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: coat buttons, sound-wave sleeve stripes, a belt speaker and toe caps.
        for (let i = 0; i < 4; i++) rig.flat('spine', 0.04, 0.04, 0.015, p.glow, { x: -0.12, y: b.torsoH * (0.25 + i * 0.15), z: b.torsoD / 2 + 0.012 });
        for (const s of ['shoulderL', 'shoulderR'] as const) for (let i = 0; i < 3; i++) rig.flat(s, b.armW * 1.02, 0.025, b.armW * 1.02, p.glow, { y: -b.upperArm * (0.3 + i * 0.12), sx: 1 - i * 0.12 });
        rig.box('hips', 0.16, 0.12, 0.08, p.dark, { x: 0.14, y: 0.04, z: b.torsoD * 0.45 });
        rig.addGlow('hips', torus(0.04, 0.012, 4, 10, p.glow, { x: 0.14, y: 0.04, z: b.torsoD * 0.45 + 0.045 }));
        for (const ft of ['footL', 'footR'] as const) rig.box(ft, b.bootW * 1.03, b.bootH * 0.5, 0.1, p.accent, { y: -b.bootH * 0.3, z: b.bootL * 0.6 });
      }
      rig.add('neck', torus(0.34, 0.055, 6, 24, p.glow, { y: 0.04, rx: Math.PI / 2 }));
      // Headphones
      for (const sx of [-1, 1]) {
        rig.box('neck', 0.1, 0.22, 0.22, p.dark, { x: sx * (b.headW / 2 + 0.05), y: b.headH / 2 + 0.08 });
        rig.addGlow('neck', torus(0.08, 0.025, 4, 12, p.glow, { x: sx * (b.headW / 2 + 0.11), y: b.headH / 2 + 0.08, ry: Math.PI / 2 }));
      }
      rig.box('neck', b.headW + 0.16, 0.06, 0.08, p.dark, { y: b.headH + 0.16 });
      rig.add('shoulderL', cone(0.12, 0.34, 4, p.accent, { x: -0.18, y: 0.13, rz: 0.65 }));
      rig.add('shoulderR', cone(0.12, 0.34, 4, p.accent, { x: 0.18, y: 0.13, rz: -0.65 }));
      rig.addGlow('spine', torus(0.16, 0.045, 6, 20, p.glow, { y: b.torsoH * 0.6, z: b.torsoD / 2 + 0.02 }));
      rig.box('spine', 0.12, 0.12, 0.04, p.dark, { y: b.torsoH * 0.6, z: b.torsoD / 2 + 0.02 });
      // Split coat tails
      for (const sx of [-1, 1]) rig.box('hips', 0.24, 0.6, 0.06, p.primary, { x: sx * 0.14, y: -0.32, z: -0.2, rx: 0.15 });
    },
  );
}
