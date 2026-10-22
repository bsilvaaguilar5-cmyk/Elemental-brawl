import { cone, octa, torus } from '../../render/toon';
import type { Palette, Rig } from '../../render/rig';
import { makeRig } from '../shared';

export const ZEPHYRINE_PALETTE: Palette = { skin: 0x785c6f, primary: 0x281c3d, secondary: 0x59406f, accent: 0xd49aff, dark: 0x120d20, boots: 0x20152c, glow: 0xe0a6ff, hair: 0x9a7ac8, eyes: 0xf6d7ff };

/** Long void mantle, orbiting shards and a gravity halo over the head. */
export function buildZephyrineRig(alt: boolean): Rig {
  return makeRig(
    ZEPHYRINE_PALETTE,
    alt,
    { torsoW: 0.58, torsoH: 0.76, torsoD: 0.36, armW: 0.17, handS: 0.24, legW: 0.2, thigh: 0.48, shin: 0.46 },
    { hairStyle: 'long', eyeGlow: true, gloves: 0x59406f, collar: 0xd49aff, foreArmColor: 0x281c3d, thighColor: 0x120d20, shinColor: 0x59406f },
    (rig) => {
      const p = rig.palette;
      const b = rig.build;
      {
        // Detail pass: star-flecked robe front, a sash, a flowing back cape and a hair ornament.
        const top = b.headH + 0.18;
        for (const [x, y] of [[-0.12, 0.7], [0.1, 0.55], [-0.05, 0.35], [0.14, 0.82]] as const) rig.addGlow('spine', octa(0.025, p.glow, { x, y: b.torsoH * y, z: b.torsoD / 2 + 0.015 }));
        rig.box('spine', b.torsoW + 0.04, 0.09, b.torsoD + 0.04, p.accent, { y: 0.1 });
        rig.box('hips', 0.1, 0.4, 0.04, p.accent, { x: 0.16, y: -0.12, z: b.torsoD * 0.48, rz: -0.1 });
        rig.add('spine', cone(0.4, 1.0, 4, p.dark, { y: b.torsoH * 0.3, z: -b.torsoD / 2 - 0.05, rx: Math.PI, ry: Math.PI / 4, sz: 0.15 }));
        rig.addGlow('neck', octa(0.05, p.glow, { x: 0.2, y: top, z: 0.05 }));
      }
      const top = b.headH + 0.36;
      rig.box('hips', 0.56, 0.72, 0.07, p.dark, { y: -0.3, z: -0.24, rx: 0.12 });
      rig.add('shoulderL', cone(0.16, 0.5, 5, p.accent, { x: -0.12, y: 0.18, rz: 0.4 }));
      rig.add('shoulderR', cone(0.16, 0.5, 5, p.accent, { x: 0.12, y: 0.18, rz: -0.4 }));
      const halo = rig.dynamic(rig.joints.neck, [torus(0.32, 0.035, 6, 24, p.glow, { rx: Math.PI / 2 })], true);
      halo.position.y = top - 0.18;
      const shards = rig.dynamic(rig.joints.spine, [octa(0.09, p.glow, { x: 0.62, y: 0 }), octa(0.07, p.accent, { x: -0.55, y: 0.15 }), octa(0.06, p.glow, { z: 0.6, y: -0.1 })], true);
      shards.position.y = b.torsoH * 0.6;
      rig.addGlow('handL', octa(0.12, p.glow, { y: -0.1 }));
      rig.addGlow('handR', octa(0.12, p.glow, { y: -0.1 }));
      rig.onUpdate((_dt, t) => {
        halo.rotation.y = t * 1.2;
        halo.position.y = top - 0.18 + Math.sin(t * 2) * 0.03;
        shards.rotation.y = t * 1.8;
      });
    },
  );
}
