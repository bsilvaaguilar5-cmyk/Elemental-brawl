import * as THREE from 'three';
import { box, cone, cyl, dodeca, ico, octa, torus } from '../../render/toon';
import { ELEMENT_COLORS } from '../../render/vfx';
import { clamp } from '../../core/math';
import { makeRig } from '../shared';
import { DEFAULT_BUILD, type Build, type FigureOptions, type Palette, type Rig } from '../../render/rig';
import { attachAura } from '../../render/aura';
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
/** Hats that cover the top of the head. */
const HAT_COVERS = new Set(['cap', 'beanie', 'bandana', 'hood', 'helmet', 'wizard', 'tophat', 'straw']);

/** Builds a player-designed fighter from the creator's choices. */
export function buildCustomRig(d: CustomFighterData, alt: boolean): Rig {
  const ec = ELEMENT_COLORS[d.element];
  const palette: Palette = {
    skin: d.skin,
    primary: d.primary,
    secondary: d.secondary,
    accent: d.accent,
    dark: new THREE.Color(d.secondary).multiplyScalar(0.55).getHex(),
    boots: d.boots === 'combat' ? 0x3a2a20 : d.boots === 'armored' ? d.accent : d.boots === 'rocket' ? 0x5a5a68 : new THREE.Color(d.secondary).multiplyScalar(0.8).getHex(),
    glow: ec.light,
    hair: d.hair,
    eyes: d.eyeColor,
  };
  // Hats that sit on the crown flatten tall hair so it never pokes through.
  const capped = HAT_COVERS.has(d.hat);
  let hairStyle = (BASE_HAIR.has(d.hairStyle) ? d.hairStyle : d.hairStyle === 'afro' && !capped ? 'none' : 'crop') as FigureOptions['hairStyle'];
  if (capped && (hairStyle === 'swept' || hairStyle === 'spiky')) hairStyle = 'crop';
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
      faceCover: d.mask !== 'none',
    },
    (rig) => {
      decorate(rig, d, ec.light);
      extras(rig, d, ec.light);
      attachAura(rig, { style: d.aura, color: d.auraColor, color2: d.auraColor2, density: d.auraDensity, size: d.auraSize, speed: d.auraSpeed, source: d.auraSource, ground: d.auraGround });
    },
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
  const capped = HAT_COVERS.has(d.hat);

  // ---- Eyes ---------------------------------------------------------------
  if (d.eyes === 'narrow') {
    for (const sx of [-1, 1]) rig.box('neck', 0.1, 0.055, 0.02, d.skin, { x: sx * 0.11, y: ey + 0.035, z: ez + 0.012 });
  } else if (d.eyes === 'big') {
    for (const sx of [-1, 1]) {
      rig.box('neck', 0.12, 0.14, 0.014, INK, { x: sx * 0.115, y: ey - 0.005, z: ez + 0.008 });
      rig.box('neck', 0.075, 0.085, 0.012, d.eyeColor, { x: sx * 0.115, y: ey - 0.025, z: ez + 0.016 });
      rig.addGlow('neck', box(0.04, 0.04, 0.01, 0xffffff, { x: sx * 0.115 + 0.025, y: ey + 0.03, z: ez + 0.024 }));
    }
  } else if (d.eyes === 'angry') {
    for (const sx of [-1, 1]) {
      rig.flat('neck', 0.11, 0.035, 0.016, d.skin, { x: sx * 0.11, y: ey + 0.045, z: ez + 0.02, rz: sx * 0.38 });
      rig.box('neck', 0.15, 0.04, 0.03, new THREE.Color(d.hair).multiplyScalar(0.8).getHex(), { x: sx * 0.11, y: ey + 0.07, z: ez + 0.022, rz: sx * 0.38 });
    }
  }

  // ---- Hair (styles the base figure does not draw) --------------------------
  // Styles built on top of the head only show without a covering hat
  // (a ponytail still hangs out the back).
  if (!hidden && (!capped || d.hairStyle === 'ponytail')) {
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
    case 'goggles':
      rig.box('neck', hw + 0.05, 0.06, hw + 0.03, p.dark, { y: top - 0.07 });
      for (const sx of [-1, 1]) {
        rig.add('neck', cyl(0.085, 0.085, 0.07, 10, d.accent, { x: sx * 0.11, y: top - 0.07, z: ez + 0.02, rx: Math.PI / 2 }));
        rig.addGlow('neck', cyl(0.06, 0.06, 0.02, 10, glow, { x: sx * 0.11, y: top - 0.07, z: ez + 0.06, rx: Math.PI / 2 }));
      }
      break;
    case 'monocle':
      rig.add('neck', torus(0.075, 0.018, 6, 16, GOLD, { x: -0.11, y: ey, z: ez + 0.03 }));
      rig.addGlow('neck', cyl(0.06, 0.06, 0.01, 12, 0xd8f0ff, { x: -0.11, y: ey, z: ez + 0.03, rx: Math.PI / 2 }));
      rig.box('neck', 0.012, 0.24, 0.012, GOLD, { x: -0.17, y: ey - 0.15, z: ez + 0.02, rz: 0.3 });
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
    case 'skull':
      rig.box('neck', hw * 0.96, b.headH * 0.94, 0.05, 0xf2efe6, { y: hy - 0.01, z: ez + 0.01 });
      for (const sx of [-1, 1]) rig.box('neck', 0.12, 0.11, 0.02, INK, { x: sx * 0.11, y: ey, z: ez + 0.04 });
      rig.box('neck', 0.06, 0.07, 0.02, INK, { y: ey - 0.11, z: ez + 0.04, rz: Math.PI / 4 });
      for (let i = 0; i < 5; i++) rig.box('neck', 0.035, 0.06, 0.02, i % 2 ? 0xd8d4c8 : INK, { x: -0.1 + i * 0.05, y: hy - 0.17, z: ez + 0.04 });
      break;
    case 'kitsune':
      rig.box('neck', hw * 0.92, b.headH * 0.7, 0.05, 0xf6f6f8, { y: hy + 0.04, z: ez + 0.01 });
      rig.box('neck', 0.16, 0.12, 0.14, 0xf6f6f8, { y: hy - 0.1, z: ez + 0.06 });
      rig.box('neck', 0.05, 0.04, 0.02, INK, { y: hy - 0.07, z: ez + 0.14 });
      for (const sx of [-1, 1]) {
        rig.box('neck', 0.12, 0.03, 0.02, 0xc8322a, { x: sx * 0.11, y: ey + 0.01, z: ez + 0.04, rz: sx * -0.3 });
        rig.box('neck', 0.03, 0.12, 0.02, 0xc8322a, { x: sx * 0.07, y: ey + 0.1, z: ez + 0.04 });
        rig.add('neck', cone(0.07, 0.16, 4, 0xf6f6f8, { x: sx * hw * 0.34, y: top + 0.02, z: ez - 0.02, rz: sx * -0.3 }));
      }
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
    case 'wizard':
      rig.add('neck', cyl(hw * 0.95, hw * 0.95, 0.04, 14, d.accent, { y: top + 0.03 }));
      rig.add('neck', cone(hw * 0.5, 0.72, 10, d.accent, { y: top + 0.4, z: -0.04, rx: -0.18 }));
      rig.add('neck', cyl(hw * 0.5, hw * 0.52, 0.06, 12, p.secondary, { y: top + 0.07 }));
      rig.addGlow('neck', octa(0.05, glow, { y: top + 0.24, z: hw * 0.36 }));
      break;
    case 'tophat':
      rig.add('neck', cyl(hw * 0.78, hw * 0.78, 0.04, 14, INK, { y: top + 0.02 }));
      rig.add('neck', cyl(hw * 0.46, hw * 0.46, 0.44, 14, INK, { y: top + 0.25 }));
      rig.add('neck', cyl(hw * 0.47, hw * 0.47, 0.07, 14, d.accent, { y: top + 0.08 }));
      break;
    case 'straw':
      rig.add('neck', cone(hw * 1.35, 0.26, 14, 0xd8b45a, { y: top + 0.12 }));
      rig.add('neck', cyl(hw * 0.5, hw * 0.52, 0.06, 12, 0xc8322a, { y: top + 0.03 }));
      break;
    case 'headphones':
      rig.box('neck', hw + 0.14, 0.05, 0.09, INK, { y: top + 0.05 });
      for (const sx of [-1, 1]) {
        rig.box('neck', 0.05, 0.26, 0.09, INK, { x: sx * (hw / 2 + 0.07), y: top - 0.1 });
        rig.add('neck', cyl(0.12, 0.12, 0.09, 12, d.accent, { x: sx * (hw / 2 + 0.06), y: hy, rz: Math.PI / 2 }));
        rig.addGlow('neck', cyl(0.07, 0.07, 0.02, 12, glow, { x: sx * (hw / 2 + 0.11), y: hy, rz: Math.PI / 2 }));
      }
      break;
    case 'flowers':
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const fx = Math.cos(a) * hw * 0.55;
        const fz = Math.sin(a) * hw * 0.55;
        rig.add('neck', dodeca(0.065, [0xff9ad0, 0xfff07a, 0xf6f6f8][i % 3], { x: fx, y: top + 0.04, z: fz }));
        rig.add('neck', dodeca(0.025, 0xffd23a, { x: fx * 1.12, y: top + 0.05, z: fz * 1.12 }));
        rig.box('neck', 0.06, 0.02, 0.1, 0x3ab04a, { x: Math.cos(a + 0.45) * hw * 0.55, y: top + 0.01, z: Math.sin(a + 0.45) * hw * 0.55, ry: -a });
      }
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
    case 'heart':
      for (const sx of [-1, 1]) rig.addGlow('spine', cyl(0.075, 0.075, 0.02, 12, glow, { x: sx * 0.065, y: cy + 0.04, z: cz, rx: Math.PI / 2 }));
      rig.addGlow('spine', box(0.15, 0.15, 0.02, glow, { y: cy - 0.03, z: cz, rz: Math.PI / 4 }));
      break;
    case 'moon':
      rig.addGlow('spine', torus(0.11, 0.04, 6, 16, glow, { y: cy, z: cz, rz: 0.6 }, Math.PI * 1.25));
      rig.addGlow('spine', octa(0.035, glow, { x: 0.08, y: cy + 0.08, z: cz }));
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
        // Blades come out of the knuckles and point away from the fist.
        for (const dx of [-0.075, 0, 0.075]) rig.add(hnd, cone(0.028, 0.26, 4, 0xe8e8f0, { x: dx, y: -b.handS - 0.1, z: b.handS * 0.25, rx: Math.PI - 0.25 }));
        break;
      case 'spiked':
        for (const dx of [-0.07, 0, 0.07]) rig.add(hnd, cone(0.03, 0.09, 4, 0xc8c8d0, { x: dx, y: -b.handS + 0.02, z: b.handS * 0.5 + 0.03, rx: Math.PI / 2 }));
        break;
      case 'rings':
        for (const dx of [-0.08, 0, 0.08]) rig.box(hnd, 0.055, 0.04, 0.05, GOLD, { x: dx, y: -b.handS * 0.62, z: b.handS * 0.5 + 0.01 });
        rig.addGlow(hnd, box(0.035, 0.03, 0.02, 0xff5a6a, { y: -b.handS * 0.62, z: b.handS * 0.5 + 0.04 }));
        break;
      case 'mitts':
        rig.box(hnd, b.handS * 1.5, b.handS * 1.35, b.handS * 1.5, d.accent, { y: -b.handS / 2 - 0.02 });
        rig.box(hnd, b.handS * 1.25, 0.08, b.handS * 1.25, 0xf6f6f8, { y: 0.06 });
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
    case 'sword':
      rig.box('spine', 0.1, 1.05, 0.07, p.dark, { x: 0.05, y: b.torsoH * 0.45, z: backZ - 0.05, rz: 0.75 });
      rig.box('spine', 0.11, 0.05, 0.08, GOLD, { x: 0.05 + Math.sin(0.75) * -0.53, y: b.torsoH * 0.45 + Math.cos(0.75) * 0.53, z: backZ - 0.05, rz: 0.75 });
      rig.box('spine', 0.22, 0.04, 0.07, GOLD, { x: 0.05 + Math.sin(0.75) * -0.56, y: b.torsoH * 0.45 + Math.cos(0.75) * 0.56, z: backZ - 0.05, rz: 0.75 });
      rig.box('spine', 0.06, 0.26, 0.06, d.accent, { x: 0.05 + Math.sin(0.75) * -0.72, y: b.torsoH * 0.45 + Math.cos(0.75) * 0.72, z: backZ - 0.05, rz: 0.75 });
      rig.box('spine', b.torsoW * 1.05, 0.05, 0.03, p.dark, { y: b.torsoH * 0.62, z: backZ + 0.01, rz: -0.6 });
      break;
    case 'shield':
      rig.add('spine', cyl(0.4, 0.4, 0.07, 16, d.accent, { y: b.torsoH * 0.55, z: backZ - 0.06, rx: Math.PI / 2 }));
      rig.add('spine', torus(0.4, 0.03, 6, 20, GOLD, { y: b.torsoH * 0.55, z: backZ - 0.1 }));
      rig.add('spine', cyl(0.11, 0.13, 0.06, 10, p.secondary, { y: b.torsoH * 0.55, z: backZ - 0.12, rx: Math.PI / 2 }));
      break;
    case 'feathers':
    case 'batwings': {
      const bat = d.back === 'batwings';
      const fc = bat ? new THREE.Color(d.secondary).multiplyScalar(0.6).getHex() : 0xf6f6f8;
      const wings = [-1, 1].map((sx) => {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 0.12, b.torsoH * 0.78, backZ);
        rig.joints.spine.add(pivot);
        const parts = bat
          ? [box(0.06, 0.06, 0.05, INK, { x: sx * 0.42, y: 0.1, rz: sx * 0.45, sx: 14 }), box(0.04, 0.5, 0.03, INK, { x: sx * 0.78, y: -0.12 }), box(0.7, 0.42, 0.02, fc, { x: sx * 0.42, y: -0.12 }), box(0.04, 0.42, 0.03, INK, { x: sx * 0.42, y: -0.16 })]
          : [0, 1, 2, 3].map((i) => box(0.68 - i * 0.12, 0.1, 0.04, i % 2 ? 0xe8e4dc : fc, { x: sx * (0.36 - i * 0.04), y: 0.16 - i * 0.13, rz: sx * (0.4 - i * 0.18) }));
        return { sx, w: rig.dynamic(pivot, parts) };
      });
      rig.onUpdate((_dt, t) => {
        for (const { sx, w } of wings) w.rotation.y = sx * (0.3 + Math.sin(t * (bat ? 4 : 2.4)) * 0.22);
      });
      break;
    }
    case 'gear': {
      const teeth = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return box(0.1, 0.12, 0.06, 0xd8b45a, { x: Math.cos(a) * 0.42, y: Math.sin(a) * 0.42, rz: a });
      });
      const cog = rig.dynamic(rig.joints.spine, [torus(0.34, 0.07, 6, 20, 0xd8b45a, {}), cyl(0.1, 0.1, 0.08, 10, 0x8a5a32, { rx: Math.PI / 2 }), ...teeth]);
      cog.position.set(0, b.torsoH * 0.6, backZ - 0.1);
      rig.addGlow('spine', cyl(0.05, 0.05, 0.03, 8, glow, { y: b.torsoH * 0.6, z: backZ - 0.16, rx: Math.PI / 2 }));
      rig.onUpdate((dt) => (cog.rotation.z += dt * 0.9));
      break;
    }
    default:
      break;
  }
}

/** Ears, tail, boots, belt and outfit pattern. */
function extras(rig: Rig, d: CustomFighterData, glow: number): void {
  const p = rig.palette;
  const b = rig.build;
  const hy = b.headH / 2 + 0.08;
  const top = hy + b.headH / 2;
  const hw = b.headW;
  const ez = hw * 0.475;
  const inner = 0xff9ab0;

  // ---- Ears -----------------------------------------------------------------
  if (d.hat !== 'helmet') {
    for (const sx of [-1, 1]) {
      switch (d.ears) {
        case 'cat':
          rig.add('neck', cone(0.1, 0.2, 4, d.hair, { x: sx * hw * 0.33, y: top + 0.08, rz: sx * -0.25, ry: Math.PI / 4 }));
          rig.add('neck', cone(0.05, 0.12, 4, inner, { x: sx * hw * 0.33, y: top + 0.06, z: 0.04, rz: sx * -0.25, ry: Math.PI / 4 }));
          break;
        case 'fox':
          rig.add('neck', cone(0.1, 0.3, 4, d.hair, { x: sx * hw * 0.34, y: top + 0.12, rz: sx * -0.3, ry: Math.PI / 4 }));
          rig.add('neck', cone(0.035, 0.08, 4, 0xf6f6f8, { x: sx * hw * 0.34 + sx * 0.08, y: top + 0.25, rz: sx * -0.3, ry: Math.PI / 4 }));
          break;
        case 'bear':
          rig.add('neck', dodeca(0.1, d.hair, { x: sx * hw * 0.42, y: top + 0.02 }));
          rig.add('neck', dodeca(0.05, inner, { x: sx * hw * 0.42, y: top + 0.02, z: 0.06 }));
          break;
        case 'bunny':
          rig.box('neck', 0.1, 0.44, 0.06, d.hair, { x: sx * 0.11, y: top + 0.24, rz: sx * -0.14 });
          rig.box('neck', 0.05, 0.32, 0.02, inner, { x: sx * 0.11, y: top + 0.24, z: 0.035, rz: sx * -0.14 });
          break;
        case 'elf':
          rig.add('neck', cone(0.055, 0.24, 4, d.skin, { x: sx * (hw / 2 + 0.07), y: hy + 0.06, rz: sx * -(Math.PI / 2 - 0.55) }));
          break;
        default:
          break;
      }
    }
  }

  // ---- Boots ----------------------------------------------------------------
  for (const side of ['L', 'R'] as const) {
    const kn = `knee${side}` as const;
    const ft = `foot${side}` as const;
    const ankle = b.bootH * 0.55;
    switch (d.boots) {
      case 'combat':
        rig.box(kn, b.legW * 1.12, b.shin * 0.5, b.legW * 1.14, p.boots, { y: -b.shin + b.shin * 0.25 });
        for (const yy of [0.12, 0.22, 0.32]) rig.box(kn, b.legW * 0.5, 0.025, 0.02, 0xc8c8d0, { y: -b.shin + b.shin * yy, z: b.legW * 0.58 });
        break;
      case 'armored':
        rig.box(kn, b.legW * 1.15, b.shin * 0.7, b.legW * 0.4, d.accent, { y: -b.shin * 0.55, z: b.legW * 0.42 });
        rig.box(kn, b.legW * 1.1, 0.12, b.legW * 1.15, d.accent, { y: -0.02 });
        rig.addGlow(kn, box(0.04, b.shin * 0.5, 0.02, glow, { y: -b.shin * 0.55, z: b.legW * 0.64 }));
        break;
      case 'rocket':
        rig.addGlow(ft, box(b.bootW * 0.9, 0.03, b.bootL * 0.9, glow, { y: -ankle - 0.005, z: b.bootL * 0.16 }));
        rig.addGlow(ft, cone(0.06, 0.16, 6, glow, { y: -ankle + 0.05, z: -b.bootL * 0.3, rx: -Math.PI / 2 - 0.4 }));
        rig.box(ft, b.bootW * 1.08, 0.07, b.bootL * 0.5, d.accent, { y: -ankle + b.bootH * 0.6, z: -b.bootL * 0.05 });
        break;
      default:
        rig.box(ft, b.bootW * 1.05, 0.04, b.bootL * 1.03, 0xf6f6f8, { y: -ankle + 0.07, z: b.bootL * 0.16 });
        break;
    }
  }

  // ---- Belt -----------------------------------------------------------------
  const bz = b.torsoD * 0.5;
  switch (d.belt) {
    case 'belt':
      rig.box('hips', b.pelvisW + 0.07, 0.09, b.torsoD + 0.03, 0x5a3a24, { y: 0.14 });
      rig.box('hips', 0.14, 0.11, 0.03, GOLD, { y: 0.14, z: bz + 0.02 });
      break;
    case 'sash': {
      // Wide cloth wrap knotted on the left hip, ends hanging down the side.
      const kx = b.pelvisW / 2 - 0.02;
      const ac = new THREE.Color(d.accent).multiplyScalar(0.8).getHex();
      rig.box('hips', b.pelvisW + 0.08, 0.13, b.torsoD + 0.04, d.accent, { y: 0.15 });
      rig.box('hips', 0.12, 0.11, 0.1, ac, { x: kx, y: 0.15, z: bz * 0.55 });
      rig.box('hips', 0.08, 0.34, 0.035, d.accent, { x: kx + 0.03, y: -0.07, z: bz * 0.62, rz: 0.1 });
      rig.box('hips', 0.07, 0.26, 0.035, ac, { x: kx - 0.04, y: -0.03, z: bz * 0.7, rz: -0.12 });
      break;
    }
    case 'champion':
      rig.box('hips', b.pelvisW + 0.09, 0.15, b.torsoD + 0.05, 0x2a2a34, { y: 0.15 });
      rig.box('hips', 0.34, 0.24, 0.04, GOLD, { y: 0.15, z: bz + 0.03 });
      rig.box('hips', 0.24, 0.15, 0.02, 0xfff07a, { y: 0.15, z: bz + 0.055 });
      rig.addGlow('hips', octa(0.045, 0xff5a6a, { y: 0.15, z: bz + 0.07 }));
      for (const sx of [-1, 1]) rig.box('hips', 0.1, 0.16, 0.03, GOLD, { x: sx * (b.pelvisW / 2 - 0.02), y: 0.15, z: bz * 0.7, ry: sx * 0.5 });
      break;
    case 'utility':
      rig.box('hips', b.pelvisW + 0.07, 0.09, b.torsoD + 0.03, 0x4a4038, { y: 0.14 });
      for (const [x, z] of [[-0.2, 1], [0.2, 1], [0, -1]] as const) rig.box('hips', 0.13, 0.15, 0.08, 0x6a5a48, { x, y: 0.1, z: z * (bz + 0.04) });
      rig.box('hips', 0.1, 0.07, 0.03, 0xc8c8d0, { y: 0.14, z: bz + 0.02 });
      break;
    default:
      break;
  }

  // ---- Outfit pattern ----------------------------------------------------------
  const fz = b.torsoD / 2 + 0.006;
  switch (d.pattern) {
    case 'stripes':
      for (const y of [0.5, 0.72, 0.92]) rig.box('spine', b.torsoW + 0.012, 0.055, b.torsoD + 0.012, d.secondary, { y: b.torsoH * y });
      for (const s of ['shoulderL', 'shoulderR'] as const) rig.box(s, b.armW * 1.3, 0.05, b.armW * 1.3, d.secondary, { y: -0.1 });
      break;
    case 'split':
      rig.box('spine', b.torsoW / 2 + 0.008, b.torsoH * 0.58 + 0.008, b.torsoD + 0.012, d.accent, { x: -b.torsoW / 4, y: b.torsoH * 0.7 });
      rig.box('spine', b.torsoW * 0.43 + 0.008, b.torsoH * 0.45 + 0.008, b.torsoD * 0.9 + 0.012, d.accent, { x: -b.torsoW * 0.215, y: b.torsoH * 0.22 });
      rig.box('shoulderR', b.armW * 1.27, 0.21, b.armW * 1.27, d.accent, { y: -0.04 });
      break;
    case 'vest':
      for (const sx of [-1, 1]) {
        rig.box('spine', b.torsoW * 0.32, b.torsoH * 0.98, 0.025, d.secondary, { x: sx * b.torsoW * 0.34, y: b.torsoH * 0.5, z: fz });
        rig.box('spine', 0.05, b.torsoH * 0.9, 0.03, d.accent, { x: sx * b.torsoW * 0.18, y: b.torsoH * 0.5, z: fz + 0.006 });
      }
      rig.box('spine', b.torsoW + 0.014, b.torsoH * 0.95, b.torsoD * 0.5, d.secondary, { y: b.torsoH * 0.5, z: -b.torsoD * 0.26 });
      break;
    case 'chevron':
      for (const sx of [-1, 1]) {
        rig.box('spine', b.torsoW * 0.62, 0.08, 0.02, d.accent, { x: sx * b.torsoW * 0.22, y: b.torsoH * 0.62, z: fz, rz: sx * 0.55 });
        rig.box('spine', b.torsoW * 0.5, 0.06, 0.02, d.secondary, { x: sx * b.torsoW * 0.18, y: b.torsoH * 0.42, z: fz, rz: sx * 0.55 });
      }
      break;
    default:
      break;
  }

  // ---- Tail -------------------------------------------------------------------
  if (d.tail !== 'none') buildTail(rig, d, glow);
}

function buildTail(rig: Rig, d: CustomFighterData, glow: number): void {
  const b = rig.build;
  type Seg = { len: number; w: number; color: number; spike?: number; tip?: 'spade' | 'glow' | 'tuft' };
  let segs: Seg[];
  let curl = 0.2;
  switch (d.tail) {
    case 'cat':
      segs = [0.08, 0.075, 0.07, 0.065, 0.06, 0.06].map((w) => ({ len: 0.13, w, color: d.hair }));
      curl = 0.34;
      break;
    case 'fox':
      segs = [0.12, 0.18, 0.22, 0.2, 0.14].map((w, i) => ({ len: 0.15, w, color: i === 4 ? 0xf6f6f8 : d.hair }));
      curl = 0.3;
      break;
    case 'dragon':
      segs = [0.17, 0.15, 0.13, 0.11, 0.09, 0.07, 0.05].map((w) => ({ len: 0.15, w, color: d.primary, spike: d.accent }));
      curl = 0.1;
      break;
    case 'devil':
      segs = Array.from({ length: 7 }, (_, i) => ({ len: 0.12, w: 0.045, color: 0x8a1a1a, tip: i === 6 ? ('spade' as const) : undefined }));
      curl = 0.3;
      break;
    default:
      segs = Array.from({ length: 6 }, (_, i) => ({ len: 0.13, w: 0.05, color: i % 2 ? 0x2a2a34 : 0x5a5a68, tip: i === 5 ? ('glow' as const) : undefined }));
      curl = 0.2;
      break;
  }
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.05, -b.torsoD * 0.46);
  pivot.rotation.x = -1.72;
  rig.joints.hips.add(pivot);
  let parent: THREE.Object3D = pivot;
  const joints: THREE.Group[] = [];
  for (const sg of segs) {
    const j = new THREE.Group();
    parent.add(j);
    const parts = [box(sg.w, sg.len + 0.02, sg.w, sg.color, { y: sg.len / 2 })];
    if (sg.spike !== undefined) parts.push(cone(sg.w * 0.35, sg.w * 1.2, 4, sg.spike, { y: sg.len / 2, z: -sg.w * 0.6, rx: -Math.PI / 2 }));
    rig.dynamic(j, parts);
    if (sg.tip === 'spade') rig.dynamic(j, [octa(0.1, 0x8a1a1a, { y: sg.len + 0.06, sz: 0.4 })]);
    if (sg.tip === 'glow') rig.dynamic(j, [ico(0.06, glow, { y: sg.len + 0.04 })], true);
    joints.push(j);
    const next = new THREE.Group();
    next.position.y = sg.len;
    j.add(next);
    parent = next;
  }
  rig.onUpdate((_dt, t) => {
    const speed = Math.min(1, Math.hypot(rig.motion.vx, rig.motion.vz) / 10);
    joints.forEach((j, i) => {
      j.rotation.x = curl * (1 - speed * 0.7) + (i === 0 ? speed * 0.5 : 0);
      j.rotation.z = Math.sin(t * (2.2 + speed * 3) - i * 0.55) * (0.2 - speed * 0.08);
    });
  });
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
