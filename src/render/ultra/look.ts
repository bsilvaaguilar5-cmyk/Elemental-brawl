import type { StageId } from '../../world/stages';
import type { TileKind } from './textures';

// ============================================================================
// Art direction for Ultra: one entry per stage. Everything the Ultra renderer
// varies by stage (surfaces, terrain, foliage, water, fog, bloom) is set here.
// ============================================================================

export type TerrainStyle = 'alpine' | 'karst' | 'volcanic' | 'crags' | 'mesas';
export type LeafKind = 'broadleaf' | 'needle';

export interface UltraLook {
  floor: {
    base: TileKind;
    /** Surface used beyond the ice line (Frostfall) or in patches. */
    patch: TileKind;
    /** Metres per texture repeat. */
    scale: number;
    bump: number;
    /** Specular strength and sharpness of the polished floor. */
    spec: number;
    gloss: number;
    /** Planar reflection: everywhere, and in wet patches (puddles, ice). */
    reflect: number;
    wetReflect: number;
    /** Share of the floor covered by puddles, 0..1. */
    wet: number;
    /** Falling rain draws expanding ripples in the puddles. */
    rain: boolean;
    /** Glow inside cracks (HDR). */
    vein: [number, number];
    /** Moss, snow or ash settling in the low parts of the stone. */
    dust: number;
    dustAmount: number;
  };
  terrain: {
    style: TerrainStyle;
    /** Valley floor and height of the peaks above it (metres; the arena floor is 0). */
    base: number;
    amp: number;
    inner: number;
    rockA: number;
    rockB: number;
    cover: number;
    coverB: number;
    /** Height where cover starts, and the steepest slope (normal.y) it clings to. */
    coverFrom: number;
    coverSlope: number;
    /** Emissive veins, lava runs (HDR multiplier in the second value). */
    glow: [number, number];
    /** Light bleeding through the cover (snow, moss). */
    sss: number;
    haze: number;
  };
  foliage: {
    /** Tree crowns in planters and distant trees. */
    leaf: LeafKind;
    crown: [number, number];
    crownTip: number;
    /** Light coming through the leaves. */
    through: number;
    grass: [number, number];
    grassTip: number;
    grassCount: number;
    grassHeight: number;
    /** Extra glow at blade tips (Ember Caldera, Eclipse Throne). */
    tipGlow: number;
    /** Trees standing on the terrain. */
    forest: number;
    forestScale: number;
  };
  clouds: { lit: number; shade: number; rim: number };
  fog: {
    color: number;
    /** Density at floor level and how fast it thins out upward (metres). */
    density: number;
    height: number;
    /** Density of the haze far below the arena. */
    deep: number;
    /** Strength of the sun's light shafts. */
    shafts: number;
    /** Upward glow from below (lava, crystals). */
    under: [number, number];
  };
  bloom: { strength: number; radius: number; threshold: number };
}

export const ULTRA_LOOK: Record<StageId, UltraLook> = {
  plaza: {
    floor: { base: 'stone', patch: 'stone', scale: 3.4, bump: 0.8, spec: 0.3, gloss: 40, reflect: 0.16, wetReflect: 0.3, wet: 0, rain: false, vein: [0, 0], dust: 0xb89a78, dustAmount: 0.3 },
    terrain: { style: 'karst', base: -78, amp: 108, inner: 105, rockA: 0x9a6a62, rockB: 0x5e3f56, cover: 0x7c8a3e, coverB: 0xc08a3a, coverFrom: -50, coverSlope: 0.62, glow: [0, 0], sss: 0.25, haze: 640 },
    foliage: { leaf: 'broadleaf', crown: [0xe0782a, 0x7fae3e], crownTip: 0xffc25a, through: 0.9, grass: [0x6f8a35, 0xb09a45], grassTip: 0xf0c868, grassCount: 1500, grassHeight: 0.42, tipGlow: 0, forest: 900, forestScale: 7 },
    clouds: { lit: 0xf0b69a, shade: 0x9a5a86, rim: 0xffb070 },
    fog: { color: 0xf0a884, density: 0.0042, height: 7, deep: 0.011, shafts: 1.0, under: [0, 0] },
    bloom: { strength: 0.62, radius: 0.62, threshold: 1.12 },
  },
  caldera: {
    floor: { base: 'rock', patch: 'rock', scale: 3.0, bump: 1.1, spec: 0.14, gloss: 40, reflect: 0.14, wetReflect: 0, wet: 0, rain: false, vein: [0xff4a10, 2.6], dust: 0x6a5a58, dustAmount: 0.35 },
    terrain: { style: 'volcanic', base: -52, amp: 40, inner: 62, rockA: 0x7a6260, rockB: 0x2a1e22, cover: 0x5a4a48, coverB: 0x30262a, coverFrom: -20, coverSlope: 0.7, glow: [0xff4a0c, 3.4], sss: 0, haze: 620 },
    foliage: { leaf: 'broadleaf', crown: [0xc8401a, 0x6a1c10], crownTip: 0xffa030, through: 1.1, grass: [0x3a2a26, 0x5a3020], grassTip: 0xff7a2a, grassCount: 700, grassHeight: 0.38, tipGlow: 1.8, forest: 0, forestScale: 0 },
    clouds: { lit: 0x5a3a3a, shade: 0x1a0e12, rim: 0xff6a2a },
    fog: { color: 0x6a2418, density: 0.0048, height: 6, deep: 0.004, shafts: 0.7, under: [0xff5a1c, 0.3] },
    bloom: { strength: 0.68, radius: 0.66, threshold: 1.1 },
  },
  frostfall: {
    floor: { base: 'snow', patch: 'ice', scale: 3.6, bump: 0.7, spec: 0.35, gloss: 60, reflect: 0.06, wetReflect: 0.62, wet: 0, rain: false, vein: [0, 0], dust: 0xffffff, dustAmount: 0.4 },
    terrain: { style: 'alpine', base: -48, amp: 132, inner: 84, rockA: 0x6c84a4, rockB: 0x33486c, cover: 0xeef6ff, coverB: 0xbcd6f0, coverFrom: -44, coverSlope: 0.5, glow: [0, 0], sss: 0.55, haze: 820 },
    foliage: { leaf: 'needle', crown: [0x1f5a4a, 0x2f7060], crownTip: 0xe8f6ff, through: 0.5, grass: [0x9ab8cc, 0xc8dcea], grassTip: 0xffffff, grassCount: 0, grassHeight: 0.3, tipGlow: 0, forest: 1500, forestScale: 6.5 },
    clouds: { lit: 0xf4fbff, shade: 0x7aa8d4, rim: 0xffffff },
    fog: { color: 0x9cc4e4, density: 0.0034, height: 6, deep: 0.004, shafts: 0.6, under: [0, 0] },
    bloom: { strength: 0.5, radius: 0.6, threshold: 1.3 },
  },
  stormspire: {
    floor: { base: 'metal', patch: 'stone', scale: 3.2, bump: 0.8, spec: 0.4, gloss: 90, reflect: 0.16, wetReflect: 0.62, wet: 0.5, rain: true, vein: [0, 0], dust: 0x3a4456, dustAmount: 0.35 },
    terrain: { style: 'crags', base: -92, amp: 128, inner: 82, rockA: 0x4e5a6c, rockB: 0x1e2632, cover: 0x3e4c50, coverB: 0x5a6a74, coverFrom: -60, coverSlope: 0.7, glow: [0, 0], sss: 0, haze: 560 },
    foliage: { leaf: 'broadleaf', crown: [0x3f6a52, 0x2c4c40], crownTip: 0x8ab09a, through: 0.5, grass: [0x3e5044, 0x55665a], grassTip: 0x9ab4a8, grassCount: 700, grassHeight: 0.34, tipGlow: 0, forest: 0, forestScale: 0 },
    clouds: { lit: 0x66748a, shade: 0x1c222e, rim: 0xb8c8e0 },
    fog: { color: 0x56657c, density: 0.005, height: 9, deep: 0.009, shafts: 0.45, under: [0, 0] },
    bloom: { strength: 0.62, radius: 0.6, threshold: 1.1 },
  },
  verdant: {
    floor: { base: 'stone', patch: 'snow', scale: 3.2, bump: 1.0, spec: 0.3, gloss: 45, reflect: 0.05, wetReflect: 0.5, wet: 0.22, rain: false, vein: [0, 0], dust: 0x5c8a38, dustAmount: 0.75 },
    terrain: { style: 'karst', base: -62, amp: 116, inner: 88, rockA: 0x8a8468, rockB: 0x4c4c3a, cover: 0x3f7a2c, coverB: 0x7aa63e, coverFrom: -70, coverSlope: 0.5, glow: [0, 0], sss: 0.3, haze: 720 },
    foliage: { leaf: 'broadleaf', crown: [0x4a9a30, 0x76b83e], crownTip: 0xd0ee7a, through: 1.1, grass: [0x3f7a2a, 0x74a83a], grassTip: 0xc8e870, grassCount: 3600, grassHeight: 0.5, tipGlow: 0, forest: 2200, forestScale: 9 },
    clouds: { lit: 0x5f9e3c, shade: 0x1f4c24, rim: 0xc8e87a },
    fog: { color: 0xcfe6c4, density: 0.0042, height: 6, deep: 0.005, shafts: 1.1, under: [0, 0] },
    bloom: { strength: 0.52, radius: 0.6, threshold: 1.15 },
  },
  throne: {
    floor: { base: 'stone', patch: 'ice', scale: 3.4, bump: 0.8, spec: 0.26, gloss: 80, reflect: 0.34, wetReflect: 0.4, wet: 0, rain: false, vein: [0x9a4aff, 2.2], dust: 0x2c2440, dustAmount: 0.3 },
    terrain: { style: 'mesas', base: -76, amp: 118, inner: 92, rockA: 0x5a4878, rockB: 0x1e1630, cover: 0x463a62, coverB: 0x6a5490, coverFrom: -30, coverSlope: 0.75, glow: [0xa050ff, 2.6], sss: 0, haze: 640 },
    foliage: { leaf: 'broadleaf', crown: [0x7a3ac0, 0x4a2488], crownTip: 0xe0a0ff, through: 1.0, grass: [0x3a2860, 0x5a3a90], grassTip: 0xc070ff, grassCount: 1100, grassHeight: 0.46, tipGlow: 1.5, forest: 0, forestScale: 0 },
    clouds: { lit: 0x9a6ac8, shade: 0x2a1648, rim: 0xe8a8ff },
    fog: { color: 0x5a3488, density: 0.0045, height: 7, deep: 0.009, shafts: 0.9, under: [0x9a4aff, 0.3] },
    bloom: { strength: 0.66, radius: 0.66, threshold: 1.1 },
  },
};
