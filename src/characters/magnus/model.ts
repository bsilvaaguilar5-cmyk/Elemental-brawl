import { box, octa } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const MAGNUS_PALETTE: Palette = { skin: 0x7a8aa0, primary: 0x475c82, secondary: 0x9bb8d8, accent: 0x77fff0, dark: 0x253047, boots: 0x303c56, glow: 0xb4fff7, hair: 0x253047, eyes: 0xe2ffff };

/** A walking geode: oversized crystal pauldrons, faceted forearms and a crown. */
export function buildMagnusRig(alt: boolean): Rig {
  return makeRig(
    MAGNUS_PALETTE,
    alt,
    { scale: 1.16, torsoW: 0.94, torsoH: 0.72, torsoD: 0.5, pelvisW: 0.66, armW: 0.31, upperArm: 0.36, foreArm: 0.34, handS: 0.36, legW: 0.31, thigh: 0.4, shin: 0.4, bootW: 0.36, bootL: 0.5 },
    { hairStyle: 'bald', eyeGlow: true, gloves: 0x9bb8d8, collar: 0x77fff0, foreArmColor: 0x9bb8d8, thighColor: 0x253047, shinColor: 0x475c82 },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: crystal seams across the chest, crystal growths on forearms and knees, and rivets.
        rig.addGlow('spine', box(0.03, b.torsoH * 0.4, 0.02, p.glow, { x: -0.2, y: b.torsoH * 0.62, z: b.torsoD / 2 + 0.01, rz: 0.4 }));
        rig.addGlow('spine', box(0.03, b.torsoH * 0.3, 0.02, p.glow, { x: 0.22, y: b.torsoH * 0.7, z: b.torsoD / 2 + 0.01, rz: -0.5 }));
        for (const e of ['elbowL', 'elbowR'] as const) rig.add(e, octa(0.1, p.accent, { x: 0.12, y: -b.foreArm * 0.55, z: 0.06, sy: 1.6 }));
        for (const k of ['kneeL', 'kneeR'] as const) rig.add(k, octa(0.11, p.accent, { y: -0.02, z: b.legW * 0.5, sy: 1.4 }));
        for (const sx of [-1, 1]) for (const yy of [0.25, 0.5]) rig.flat('spine', 0.04, 0.04, 0.02, 0xd8e4f0, { x: sx * (b.torsoW / 2 - 0.08), y: b.torsoH * yy, z: b.torsoD / 2 + 0.01 });
      }
      rig.add('shoulderL', octa(0.34, p.accent, { x: -0.1, y: 0.14, z: -0.03 }));
      rig.add('shoulderR', octa(0.34, p.accent, { x: 0.1, y: 0.14, z: -0.03 }));
      rig.add('elbowL', octa(0.24, p.glow, { y: -0.2 }));
      rig.add('elbowR', octa(0.24, p.glow, { y: -0.2 }));
      rig.addGlow('neck', octa(0.16, p.glow, { y: b.headH + 0.2 }));
      for (const sx of [-1, 1]) rig.add('neck', octa(0.1, p.accent, { x: sx * 0.16, y: b.headH + 0.14 }));
      rig.box('spine', b.torsoW + 0.1, 0.12, b.torsoD + 0.1, p.accent, { y: b.torsoH * 0.36 });
      // Crystal growths on the back
      for (let i = 0; i < 4; i++) rig.addGlow('spine', octa(0.12 + (i % 2) * 0.05, p.glow, { x: -0.25 + i * 0.17, y: b.torsoH * (0.6 + (i % 2) * 0.2), z: -b.torsoD / 2 - 0.05 }));
      for (const h of ['handL', 'handR'] as const) rig.box(h, b.handS * 1.15, b.handS * 0.9, b.handS * 1.15, p.secondary, { y: -b.handS / 2 + 0.04 });
      rig.addGlow('spine', box(0.2, 0.2, 0.03, p.glow, { y: b.torsoH * 0.62, z: b.torsoD / 2 + 0.01, rz: Math.PI / 4 }));
    },
  );
}
