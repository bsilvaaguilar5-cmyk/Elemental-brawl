import * as THREE from 'three';
import { box, cone, cyl, dodeca, ico, octa, torus } from '../../render/toon';
import { ELEMENT_COLORS } from '../../render/vfx';
import { clamp } from '../../core/math';
import { makeRig } from '../shared';
import { DEFAULT_BUILD, type Build, type FigureOptions, type Palette, type Rig } from '../../render/rig';
import type { CustomFighterData } from './data';

const BUILD_SHAPES: Record<CustomFighterData['build'], Partial<Build>> = {
  lean: { scale: 0.97, torsoW: 0.56, torsoH: 0.66, torsoD: 0.34, pelvisW: 0.48, armW: 0.18, handS: 0.24, legW: 0.2, thigh: 0.46, shin: 0.44 },
  standard: {},
  heavy: { scale: 1.1, torsoW: 0.86, torsoH: 0.7, torsoD: 0.48, pelvisW: 0.62, armW: 0.28, handS: 0.33, legW: 0.29, bootW: 0.34, bootL: 0.48 },
};

const INK = 0x14101a;
const GOLD = 0xffd23a;

/** Build preset, then the body sliders. */
export function bodyBuild(d: CustomFighterData): Build {
  const b: Build = { ...DEFAULT_BUILD, ...BUILD_SHAPES[d.build] };
  const s = d.body;
  const k = (v: number, amt: number) => 1 + v * amt;
  b.scale *= k(s.height, 0.12);
  for (const key of ['torsoW', 'pelvisW', 'armW', 'legW', 'handS', 'bootW'] as const) b[key] *= k(s.bulk, 0.22);
  b.torsoD *= k(s.bulk, 0.16);
  b.headW *= k(s.head, 0.16);
  b.headH *= k(s.head, 0.16);
  b.upperArm *= k(s.arms, 0.16);
  b.foreArm *= k(s.arms, 0.16);
  b.thigh *= k(s.legs, 0.16);
  b.shin *= k(s.legs, 0.16);
  b.torsoH *= k(s.height, 0.06);
  return b;
}

const BASE_HAIR = new Set(['crop', 'swept', 'spiky', 'long', 'bald']);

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
    eyes: d.eyes === 'glow' ? d.eyeColor : ec.light,
  };
  const hairStyle = (BASE_HAIR.has(d.hairStyle) ? d.hairStyle : d.hairStyle === 'afro' ? 'none' : 'crop') as FigureOptions['hairStyle'];
  const handColor = d.hands === 'wraps' ? d.skin : d.accent;
  return makeRig(
    palette,
    alt,
    bodyBuild(d),
    {
      hairStyle: d.hat === 'helmet' || d.mask === 'ninja' ? 'none' : hairStyle,
      gloves: handColor,
      foreArmColor: d.hands === 'gauntlets' ? d.accent : d.primary,
      thighColor: d.secondary,
      shinColor: palette.dark,
      collar: d.accent,
      eyeGlow: d.eyes === 'glow' || d.headgear === 'visor',
    },
    (rig) => decorate(rig, d, ec.light),
  );
}

function decorate(rig: Rig, d: CustomFighterData, glow: number): void {
  const p = rig.palette;
  const b = rig.build;
  const hy = b.headH / 2 + 0.08;
  const top = hy + b.headH / 2;
  const ez = b.headW * 0.475 + 0.005;
  const hw = b.headW;
  const ey = hy + 0.02;
  const hidden = d.hat === 'helmet' || d.mask === 'ninja';

  // ---- Eyes ---------------------------------------------------------------
  if (d.eyes === 'normal') {
    for (const sx of [-1, 1]) rig.box('neck', 0.045, 0.055, 0.012, d.eyeColor, { x: sx * 0.11 - 0.01, y: ey - 0.015, z: ez + 0.012 });
  } else if (d.eyes === 'narrow') {
    for (const sx of [-1, 1]) rig.box('neck', 0.1, 0.055, 0.02, d.skin, { x: sx * 0.11, y: ey + 0.035, z: ez + 0.012 });
  }

  // ---- Hair (styles the base figure does not draw) --------------------------
  if (!hidden) {
    const hc = d.hair;
    switch (d.hairStyle) {
      case 'mohawk':
        for (let i = 0; i < 5; i++) rig.box('neck', 0.09, 0.2 - Math.abs(i - 2) * 0.02, 0.1, hc, { y: top + 0.1, z: 0.18 - i * 0.1, rx: -0.2 });
        break;
      case 'ponytail':
        rig.box('neck', 0.12, 0.12, 0.12, hc, { y: top - 0.06, z: -hw * 0.56 });
        rig.box('neck', 0.11, 0.42, 0.11, hc, { y: top - 0.3, z: -hw * 0.64, rx: 0.35 });
        break;
      case 'afro':
        rig.add('neck', ico(hw * 0.68, hc, { y: top - 0.02, z: -0.04 }, 1));
        break;
      case 'buns':
        for (const sx of [-1, 1]) rig.add('neck', dodeca(0.12, hc, { x: sx * hw * 0.38, y: top + 0.08, z: -0.02 }));
        break;
      case 'topknot':
        rig.add('neck', dodeca(0.11, hc, { y: top + 0.12, z: -0.08 }));
        rig.box('neck', 0.06, 0.08, 0.06, d.accent, { y: top + 0.04, z: -0.08 });
        break;
      case 'sidepart':
        rig.box('neck', hw * 0.66, 0.14, hw * 0.9, hc, { x: 0.08, y: top + 0.1, z: 0.02, rz: -0.12 });
        rig.box('neck', hw * 0.5, 0.1, 0.12, hc, { x: 0.1, y: top + 0.05, z: hw * 0.44, rz: -0.18 });
        break;
      default:
        break;
    }
  }

  // ---- Facial hair ------------------------------------------------------------
  const fy = hy - 0.12;
  switch (d.facial) {
    case 'stubble':
      rig.box('neck', hw * 0.82, 0.14, 0.012, new THREE.Color(d.skin).lerp(new THREE.Color(d.hair), 0.35).getHex(), { y: fy - 0.04, z: ez + 0.004 });
      break;
    case 'mustache':
      rig.box('neck', 0.2, 0.045, 0.03, d.hair, { y: fy + 0.04, z: ez + 0.015 });
      break;
    case 'goatee':
      rig.box('neck', 0.18, 0.04, 0.03, d.hair, { y: fy + 0.04, z: ez + 0.015 });
      rig.box('neck', 0.1, 0.12, 0.04, d.hair, { y: fy - 0.07, z: ez + 0.01 });
      break;
    case 'beard':
      rig.box('neck', hw + 0.02, 0.18, 0.05, d.hair, { y: fy - 0.05, z: ez - 0.005 });
      for (const sx of [-1, 1]) rig.box('neck', 0.05, 0.22, hw * 0.6, d.hair, { x: sx * (hw / 2 + 0.01), y: fy, z: 0.04 });
      rig.box('neck', 0.18, 0.05, 0.03, new THREE.Color(d.hair).multiplyScalar(0.8).getHex(), { y: fy + 0.06, z: ez + 0.03 });
      break;
    default:
      break;
  }

  // ---- Face markings ---------------------------------------------------------
  const mc = d.markColor;
  switch (d.marking) {
    case 'stripes':
      for (const sx of [-1, 1]) for (const dy of [0, -0.045]) rig.box('neck', 0.11, 0.022, 0.012, mc, { x: sx * 0.15, y: ey - 0.09 + dy, z: ez + 0.01, rz: sx * 0.15 });
      break;
    case 'warpaint':
      rig.box('neck', hw * 0.96, 0.05, 0.012, mc, { y: ey - 0.075, z: ez + 0.008 });
      break;
    case 'scar':
      rig.box('neck', 0.025, 0.2, 0.014, mc, { x: -0.11, y: ey, z: ez + 0.016, rz: 0.4 });
      break;
    case 'freckles':
      for (const [x, y] of [[-0.15, -0.07], [-0.11, -0.09], [-0.18, -0.1], [0.15, -0.07], [0.11, -0.09], [0.18, -0.1]]) rig.box('neck', 0.018, 0.018, 0.01, mc, { x, y: ey + y, z: ez + 0.008 });
      break;
    default:
      break;
  }

  // ---- Headgear -------------------------------------------------------------
  switch (d.headgear) {
    case 'glasses':
    case 'shades':
      for (const sx of [-1, 1]) {
        const x = sx * 0.11;
        if (d.headgear === 'shades') rig.box('neck', 0.15, 0.1, 0.02, INK, { x, y: ey, z: ez + 0.02 });
        else {
          rig.box('neck', 0.15, 0.025, 0.02, INK, { x, y: ey + 0.065, z: ez + 0.02 });
          rig.box('neck', 0.15, 0.025, 0.02, INK, { x, y: ey - 0.065, z: ez + 0.02 });
          rig.box('neck', 0.025, 0.13, 0.02, INK, { x: x - 0.065, y: ey, z: ez + 0.02 });
          rig.box('neck', 0.025, 0.13, 0.02, INK, { x: x + 0.065, y: ey, z: ez + 0.02 });
        }
      }
      rig.box('neck', 0.08, 0.02, 0.02, INK, { y: ey + 0.04, z: ez + 0.02 });
      break;
    case 'visor':
      rig.addGlow('neck', box(hw * 0.86, 0.09, 0.05, glow, { y: ey + 0.01, z: ez + 0.02 }));
      rig.box('neck', hw + 0.04, 0.05, 0.08, p.dark, { y: ey + 0.01, z: ez - 0.02 });
      break;
    case 'eyepatch':
      rig.box('neck', 0.13, 0.12, 0.025, INK, { x: 0.11, y: ey, z: ez + 0.02 });
      rig.box('neck', hw + 0.03, 0.025, hw + 0.01, INK, { y: ey + 0.06, rz: 0.25 });
      break;
    case 'horns':
      for (const sx of [-1, 1]) rig.add('neck', cone(0.06, 0.3, 5, d.accent, { x: sx * 0.17, y: top + 0.12, z: -0.02, rz: sx * -0.5 }));
      break;
    case 'headband':
      rig.box('neck', hw + 0.05, 0.07, hw + 0.03, d.accent, { y: top - 0.06 });
      rig.box('neck', 0.06, 0.3, 0.04, d.accent, { x: 0.08, y: top - 0.2, z: -hw * 0.52, rz: 0.3 });
      break;
    default:
      break;
  }

  // ---- Masks ----------------------------------------------------------------
  switch (d.mask) {
    case 'half':
      rig.box('neck', hw + 0.03, b.headH * 0.42, hw * 0.97, p.secondary, { y: hy - b.headH * 0.3 });
      break;
    case 'ninja':
      rig.box('neck', hw + 0.04, b.headH * 0.38, hw + 0.02, p.secondary, { y: hy - b.headH * 0.3 });
      rig.box('neck', hw + 0.04, b.headH * 0.36, hw + 0.02, p.secondary, { y: top - b.headH * 0.12 });
      rig.box('neck', 0.08, 0.34, 0.04, p.secondary, { x: 0.1, y: top - 0.32, z: -hw * 0.54, rz: 0.4 });
      break;
    case 'respirator':
      rig.box('neck', hw * 0.7, b.headH * 0.32, 0.08, p.dark, { y: hy - b.headH * 0.3, z: ez - 0.01 });
      for (const sx of [-1, 1]) rig.add('neck', cyl(0.06, 0.06, 0.08, 8, d.accent, { x: sx * 0.13, y: hy - b.headH * 0.32, z: ez + 0.05, rx: Math.PI / 2 }));
      break;
    case 'oni':
      rig.box('neck', hw * 0.94, b.headH * 0.92, 0.06, 0xc8322a, { y: hy - 0.01, z: ez + 0.01 });
      for (const sx of [-1, 1]) {
        rig.addGlow('neck', box(0.09, 0.05, 0.02, glow, { x: sx * 0.11, y: ey, z: ez + 0.045 }));
        rig.add('neck', cone(0.05, 0.22, 5, 0xf6f6f8, { x: sx * 0.15, y: top + 0.06, z: 0.05, rz: sx * -0.4 }));
      }
      rig.box('neck', 0.24, 0.05, 0.02, 0xf6f6f8, { y: hy - 0.15, z: ez + 0.045 });
      break;
    default:
      break;
  }

  // ---- Hats -----------------------------------------------------------------
  switch (d.hat) {
    case 'cap':
      rig.box('neck', hw + 0.06, 0.14, hw + 0.05, d.accent, { y: top + 0.03 });
      rig.box('neck', hw * 0.86, 0.04, 0.24, d.accent, { y: top - 0.03, z: hw * 0.56 });
      break;
    case 'beanie':
      rig.box('neck', hw + 0.06, 0.2, hw + 0.05, d.accent, { y: top + 0.04 });
      rig.box('neck', hw + 0.08, 0.07, hw + 0.07, p.secondary, { y: top - 0.06 });
      rig.add('neck', dodeca(0.07, 0xf6f6f8, { y: top + 0.17 }));
      break;
    case 'bandana':
      rig.box('neck', hw + 0.05, 0.12, hw + 0.04, d.accent, { y: top + 0.0 });
      rig.box('neck', 0.1, 0.22, 0.04, d.accent, { x: -0.06, y: top - 0.12, z: -hw * 0.55, rz: -0.4 });
      break;
    case 'hood': {
      const hc = d.primary;
      rig.box('neck', hw + 0.12, 0.1, hw + 0.08, hc, { y: top + 0.05 });
      for (const sx of [-1, 1]) rig.box('neck', 0.06, b.headH + 0.12, hw + 0.06, hc, { x: sx * (hw / 2 + 0.05), y: hy, z: -0.02 });
      rig.box('neck', hw + 0.12, b.headH + 0.16, 0.06, hc, { y: hy, z: -hw * 0.52 });
      break;
    }
    case 'helmet':
      rig.box('neck', hw + 0.1, b.headH + 0.1, hw + 0.08, d.accent, { y: hy + 0.02 });
      rig.addGlow('neck', box(hw * 0.8, 0.07, 0.03, glow, { y: ey, z: hw * 0.5 + 0.05 }));
      rig.box('neck', 0.06, 0.18, hw + 0.1, p.secondary, { y: top + 0.08 });
      break;
    case 'crown':
      rig.add('neck', cyl(hw * 0.5, hw * 0.52, 0.1, 8, GOLD, { y: top + 0.06 }));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        rig.add('neck', cone(0.05, 0.14, 4, GOLD, { x: Math.cos(a) * hw * 0.45, y: top + 0.17, z: Math.sin(a) * hw * 0.45 }));
      }
      rig.addGlow('neck', octa(0.05, 0xff5a6a, { y: top + 0.08, z: hw * 0.52 }));
      break;
    case 'halo': {
      const halo = rig.dynamic(rig.joints.neck, [torus(0.3, 0.03, 6, 24, 0xfff2b0, { rx: Math.PI / 2 })], true);
      halo.position.y = top + 0.22;
      rig.onUpdate((_dt, t) => (halo.position.y = top + 0.22 + Math.sin(t * 2) * 0.03));
      break;
    }
    default:
      break;
  }

  // ---- Chest emblem and glowing trim ----------------------------------------
  const cy = b.torsoH * 0.66;
  const cz = b.torsoD / 2 + 0.012;
  switch (d.emblem) {
    case 'diamond':
      rig.box('spine', 0.24, 0.24, 0.02, d.accent, { y: cy, z: cz - 0.01, rz: Math.PI / 4 });
      rig.addGlow('spine', box(0.14, 0.14, 0.02, glow, { y: cy, z: cz + 0.004, rz: Math.PI / 4 }));
      break;
    case 'star':
      rig.addGlow('spine', box(0.06, 0.28, 0.02, glow, { y: cy, z: cz }));
      rig.addGlow('spine', box(0.28, 0.06, 0.02, glow, { y: cy, z: cz }));
      rig.box('spine', 0.05, 0.2, 0.02, d.accent, { y: cy, z: cz - 0.004, rz: Math.PI / 4 });
      rig.box('spine', 0.05, 0.2, 0.02, d.accent, { y: cy, z: cz - 0.004, rz: -Math.PI / 4 });
      break;
    case 'circle':
      rig.add('spine', cyl(0.14, 0.14, 0.03, 16, d.accent, { y: cy, z: cz, rx: Math.PI / 2 }));
      rig.addGlow('spine', cyl(0.08, 0.08, 0.03, 16, glow, { y: cy, z: cz + 0.01, rx: Math.PI / 2 }));
      break;
    case 'bolt':
      rig.addGlow('spine', box(0.06, 0.18, 0.02, glow, { x: 0.03, y: cy + 0.06, z: cz, rz: -0.4 }));
      rig.addGlow('spine', box(0.06, 0.18, 0.02, glow, { x: -0.03, y: cy - 0.06, z: cz, rz: -0.4 }));
      break;
    case 'cross':
      rig.box('spine', 0.08, 0.3, 0.02, d.accent, { y: cy, z: cz });
      rig.box('spine', 0.24, 0.08, 0.02, d.accent, { y: cy + 0.04, z: cz });
      break;
    default:
      break;
  }
  if (d.glowTrim) {
    for (const sx of [-1, 1]) {
      rig.addGlow('spine', box(0.03, b.torsoH * 0.8, 0.03, glow, { x: sx * (b.torsoW / 2 - 0.02), y: b.torsoH * 0.5, z: b.torsoD / 2 }));
      for (const leg of ['hipL', 'hipR'] as const) rig.addGlow(leg, box(0.03, b.thigh * 0.8, 0.03, glow, { x: sx * b.legW * 0.5, y: -b.thigh / 2 }));
    }
    rig.addGlow('hips', box(b.pelvisW + 0.05, 0.03, b.torsoD + 0.02, glow, { y: 0.2 }));
  }

  // ---- Shoulders --------------------------------------------------------------
  for (const s of ['shoulderL', 'shoulderR'] as const) {
    const side = s === 'shoulderL' ? -1 : 1;
    switch (d.shoulders) {
      case 'pads':
        rig.box(s, b.armW * 1.6, 0.14, b.armW * 1.6, d.accent, { y: 0.06 });
        break;
      case 'spikes':
        rig.add(s, cone(0.08, 0.36, 4, d.accent, { y: 0.24, rz: side * -0.35 }));
        rig.add(s, cone(0.06, 0.24, 4, d.accent, { y: 0.16, z: -0.1, rz: side * -0.7 }));
        break;
      case 'crystals':
        rig.addGlow(s, octa(0.13, glow, { y: 0.16 }));
        rig.addGlow(s, octa(0.08, glow, { y: 0.1, z: -0.12, x: side * 0.06 }));
        break;
      case 'fur':
        rig.add(s, dodeca(b.armW * 1.05, new THREE.Color(d.secondary).lerp(new THREE.Color(0xffffff), 0.35).getHex(), { y: 0.06 }));
        break;
      default:
        break;
    }
  }

  // ---- Hands --------------------------------------------------------------------
  for (const hnd of ['handL', 'handR'] as const) {
    switch (d.hands) {
      case 'wraps':
        for (const dy of [-0.06, -0.14]) rig.box(hnd, b.handS * 1.05, 0.035, b.handS * 1.05, d.accent, { y: dy });
        break;
      case 'gauntlets':
        rig.box(hnd, b.handS * 1.2, b.handS * 1.05, b.handS * 1.2, d.accent, { y: -b.handS / 2 + 0.04 });
        rig.addGlow(hnd, box(b.handS * 1.1, 0.04, b.handS * 1.1, glow, { y: -b.handS + 0.02 }));
        break;
      case 'claws':
        for (const dx of [-0.07, 0, 0.07]) rig.add(hnd, cone(0.025, 0.2, 4, 0xe8e8f0, { x: dx, y: -b.handS - 0.08, z: 0.04 }));
        break;
      case 'spiked':
        for (const dx of [-0.07, 0, 0.07]) rig.add(hnd, cone(0.03, 0.09, 4, 0xc8c8d0, { x: dx, y: -b.handS + 0.02, z: b.handS * 0.5 + 0.03, rx: Math.PI / 2 }));
        break;
      default:
        break;
    }
  }

  // ---- Back ---------------------------------------------------------------------
  const backZ = -b.torsoD / 2 - 0.03;
  switch (d.back) {
    case 'cape': {
      const pivot = new THREE.Group();
      pivot.position.set(0, b.torsoH - 0.02, backZ);
      rig.joints.spine.add(pivot);
      const cape = rig.dynamic(pivot, [box(b.torsoW + 0.16, 0.06, 0.07, d.accent, {}), box(b.torsoW + 0.1, 1.05, 0.04, d.primary, { y: -0.52 }), box(b.torsoW + 0.1, 0.06, 0.05, d.accent, { y: -1.04 })]);
      swingWith(rig, cape, 1.2, 0);
      break;
    }
    case 'scarf': {
      rig.box('spine', b.torsoW * 0.75, 0.12, b.torsoD + 0.06, d.accent, { y: b.torsoH + 0.02 });
      const pivot = new THREE.Group();
      pivot.position.set(0.12, b.torsoH, backZ);
      rig.joints.spine.add(pivot);
      const tails = rig.dynamic(pivot, [box(0.14, 0.9, 0.03, d.accent, { y: -0.45 }), box(0.12, 0.75, 0.03, d.accent, { x: -0.16, y: -0.38 })]);
      swingWith(rig, tails, 1.5, 0.15);
      break;
    }
    case 'wings': {
      const wings = [-1, 1].map((sx) => {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 0.12, b.torsoH * 0.75, backZ);
        rig.joints.spine.add(pivot);
        return { sx, w: rig.dynamic(pivot, [box(0.8, 0.08, 0.03, glow, { x: sx * 0.4, y: 0.1, rz: sx * 0.35 }), box(0.65, 0.07, 0.03, glow, { x: sx * 0.34, y: -0.08, rz: sx * 0.15 }), box(0.5, 0.06, 0.03, glow, { x: sx * 0.26, y: -0.24, rz: sx * -0.1 })], true) };
      });
      rig.onUpdate((_dt, t) => {
        for (const { sx, w } of wings) w.rotation.y = sx * (0.35 + Math.sin(t * 3) * 0.18);
      });
      break;
    }
    case 'jetpack':
      rig.box('spine', b.torsoW * 0.7, b.torsoH * 0.6, 0.18, p.dark, { y: b.torsoH * 0.55, z: backZ - 0.07 });
      for (const sx of [-1, 1]) {
        rig.add('spine', cyl(0.08, 0.1, 0.42, 8, d.accent, { x: sx * 0.16, y: b.torsoH * 0.45, z: backZ - 0.16 }));
        rig.addGlow('spine', cone(0.07, 0.2, 6, glow, { x: sx * 0.16, y: b.torsoH * 0.12, z: backZ - 0.16, rx: Math.PI }));
      }
      break;
    case 'banner':
      rig.add('spine', cyl(0.025, 0.025, 1.5, 6, 0x8a5a32, { x: -0.18, y: b.torsoH * 0.9, z: backZ - 0.06, rz: 0.15 }));
      rig.box('spine', 0.42, 0.55, 0.02, d.accent, { x: -0.42, y: b.torsoH * 1.3, z: backZ - 0.06, rz: 0.15 });
      rig.addGlow('spine', box(0.14, 0.14, 0.025, glow, { x: -0.42, y: b.torsoH * 1.3, z: backZ - 0.07, rz: 0.15 + Math.PI / 4 }));
      break;
    case 'halo-ring': {
      const ring = rig.dynamic(rig.joints.spine, [torus(0.62, 0.035, 6, 36, glow, {})], true);
      ring.position.set(0, b.torsoH * 0.85, backZ - 0.2);
      rig.onUpdate((_dt, t) => (ring.rotation.z = t * 0.8));
      break;
    }
    default:
      break;
  }
}

/** Swing a back piece with the fighter's speed (capes, scarves). */
function swingWith(rig: Rig, part: THREE.Object3D, amount: number, flutter: number): void {
  let swing = 0;
  rig.onUpdate((dt, t) => {
    const speed = Math.hypot(rig.motion.vx, rig.motion.vz);
    swing += (clamp(speed / 12, 0, 1) * amount - swing) * Math.min(1, dt * 5);
    part.rotation.x = swing + Math.sin(t * (5 + speed * 0.4)) * (0.05 + flutter);
  });
}
