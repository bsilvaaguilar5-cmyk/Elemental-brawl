import * as THREE from 'three';
import type { Palette } from '../render/rig';

// ============================================================================
// Skins: colour schemes the player can wear on any fighter. Each one rewrites
// the rig palette (outfit, trim, glow); skin tone, hair and eyes stay the
// fighter's own. They unlock through play (see progress.ts).
// ============================================================================

export type SkinId = 'classic' | 'rival' | 'gold' | 'eclipse' | 'glacier' | 'magma' | 'wild' | 'storm' | 'prism';

export interface SkinDef {
  id: SkinId;
  name: string;
  /** How it unlocks (menus). */
  how: string;
  /** Swatch colours for menus. */
  swatch: [number, number, number];
  apply?(p: Palette): Palette;
}

const hsl = (hex: number) => {
  const o = { h: 0, s: 0, l: 0 };
  new THREE.Color(hex).getHSL(o);
  return o;
};
/** Keep each colour's lightness, move it onto a new hue/saturation. */
const tint = (hex: number, h: number, s: number, dl = 0) => {
  const c = hsl(hex);
  return new THREE.Color().setHSL(h, s, Math.min(0.92, Math.max(0.05, c.l + dl))).getHex();
};

export const SKINS: SkinDef[] = [
  { id: 'classic', name: 'Classic', how: 'Always available.', swatch: [0xd8402f, 0xf6e8cf, 0x2a2230] },
  { id: 'rival', name: 'Rival', how: 'Always available.', swatch: [0x3a6ab0, 0xe0e8f0, 0x2a2230] },
  {
    id: 'gold',
    name: 'Champion Gold',
    how: 'Clear Arcade mode.',
    swatch: [0xffc83a, 0xfff0b0, 0x6a4a10],
    apply: (p) => ({ ...p, primary: 0xf0b02a, secondary: 0xfff0b8, accent: 0xb87a10, dark: 0x4a3410, boots: 0x6a4a18, glow: 0xffe27a }),
  },
  {
    id: 'eclipse',
    name: 'Eclipse',
    how: 'Defeat the Eclipse boss without a continue.',
    swatch: [0x2a2236, 0xb06aff, 0x120e18],
    apply: (p) => ({ ...p, primary: 0x2e2440, secondary: 0x5a3a8a, accent: 0xb06aff, dark: 0x120e18, boots: 0x1e1828, glow: 0xc88aff }),
  },
  {
    id: 'glacier',
    name: 'Glacier',
    how: 'Reach wave 10 in Survival.',
    swatch: [0x9ad8ff, 0xf4fbff, 0x2a4a7a],
    apply: (p) => ({ ...p, primary: tint(p.primary, 0.56, 0.7, 0.12), secondary: 0xf0f8ff, accent: 0x5ab0ff, dark: 0x22385a, boots: 0x2a4a7a, glow: 0xbff0ff }),
  },
  {
    id: 'magma',
    name: 'Magma',
    how: 'Reach level 10.',
    swatch: [0x2a2226, 0xff5a1c, 0xffc040],
    apply: (p) => ({ ...p, primary: 0x2e2428, secondary: 0xff6a24, accent: 0xffb030, dark: 0x140c0e, boots: 0x3a2a26, glow: 0xff8a3a }),
  },
  {
    id: 'wild',
    name: 'Wildgrowth',
    how: 'Win 10 matches on Verdant Ruins.',
    swatch: [0x4a9a3a, 0xe8d8a0, 0x2a3a22],
    apply: (p) => ({ ...p, primary: tint(p.primary, 0.3, 0.5), secondary: 0xe8dca8, accent: 0xff8ac8, dark: 0x22301c, boots: 0x4a3a24, glow: 0xb8f29a }),
  },
  {
    id: 'storm',
    name: 'Stormcaller',
    how: 'Land 25 skill combinations.',
    swatch: [0x3a4458, 0xfff27a, 0xe8f0ff],
    apply: (p) => ({ ...p, primary: 0x3a4458, secondary: 0xe8f0ff, accent: 0xfff27a, dark: 0x1a1e28, boots: 0x262c38, glow: 0xfff27a }),
  },
  {
    id: 'prism',
    name: 'Prism',
    how: 'Reach level 25.',
    swatch: [0xff6ac8, 0x7cf0ff, 0xfff27a],
    apply: (p) => ({ ...p, primary: tint(p.primary, 0.88, 0.75, 0.08), secondary: 0x7cf0ff, accent: 0xfff27a, dark: 0x2a1a40, glow: 0xff9ae8 }),
  },
];

export function getSkin(id: SkinId | undefined): SkinDef {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}

let pending: SkinId | null = null;

/** Set the skin applied to the next rig built (Match.spawnFighter, menu previews). */
export function setRigSkin(id: SkinId | null): void {
  pending = id;
}

export function skinPalette(p: Palette): Palette {
  const s = pending ? getSkin(pending) : null;
  return s?.apply ? s.apply(p) : p;
}
