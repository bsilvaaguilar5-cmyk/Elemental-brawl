import * as THREE from 'three';

// ============================================================================
// Stages: every arena shares the same footprint (a 28 m disc under the energy
// dome) and differs in sky, light, floor, scenery, weather and hazards.
// ============================================================================

export type StageId = 'plaza' | 'caldera' | 'frostfall' | 'stormspire' | 'verdant' | 'throne';
export type WeatherKind = 'none' | 'embers' | 'snow' | 'rain' | 'fireflies' | 'motes';
export type SeaKind = 'clouds' | 'lava' | 'icefield' | 'storm' | 'canopy';

export interface StageDef {
  id: StageId;
  name: string;
  /** One line for menus. */
  tagline: string;
  /** What the stage's hazards do (menus); empty for none. */
  hazards: string;
  /** UI accent colour. */
  accent: number;
  sky: { top: number; mid: number; horizon: number; below: number; sun: number; sunDir: THREE.Vector3 };
  fog: { color: number; near: number; far: number };
  light: { sky: number; ground: number; hemi: number; sun: number; sunI: number; ambient: number };
  floor: { tones: number[]; edge: number; grout: number; emblem: number[]; emblemRing: number; emblemCore: number };
  under: { top: number; bottom: number; rocks: [number, number]; boulder: number; rim: number };
  dome: { color: number; line: number };
  sea: SeaKind;
  cloudTints: number[];
  weather: WeatherKind;
  /** Floor beyond this radius is slick ice (Frostfall). */
  iceFrom?: number;
  /** Hidden from the stage picker until unlocked (beat Arcade). */
  secret?: boolean;
}

const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

export const STAGES: StageDef[] = [
  {
    id: 'plaza',
    name: 'Sky Plaza',
    tagline: 'A floating market square above a sunset cloud sea.',
    hazards: '',
    accent: 0xffa860,
    sky: { top: 0x2b2766, mid: 0xc4567e, horizon: 0xffa860, below: 0xe98d73, sun: 0xfff0b0, sunDir: dir(-0.62, 0.22, -0.75) },
    fog: { color: 0xf2a77a, near: 70, far: 260 },
    light: { sky: 0xffd6b0, ground: 0x6a4a7a, hemi: 1.15, sun: 0xffe0b8, sunI: 2.4, ambient: 0.35 },
    floor: { tones: [0xcdbba2, 0xc2ae95, 0xd6c6ad, 0xb9a68e, 0xc9b49a], edge: 0xa8957e, grout: 0x5d4c48, emblem: [0xff5a1f, 0x1fb5c9, 0x8c7a5a, 0xffe02a, 0x8fe8b0, 0x7cc8ff], emblemRing: 0x3a2c30, emblemCore: 0xf4ead8 },
    under: { top: 0x8a6f63, bottom: 0x40304a, rocks: [0x6a5058, 0x58444e], boulder: 0x7d6460, rim: 0x9c8673 },
    dome: { color: 0x6fd8ff, line: 0xb4f2ff },
    sea: 'clouds',
    cloudTints: [0xfff1e6, 0xffd7c2, 0xffc1b0, 0xf6b0b8, 0xffe3c8],
    weather: 'none',
  },
  {
    id: 'caldera',
    name: 'Ember Caldera',
    tagline: 'A basalt platform over a sea of lava, beneath a burning night sky.',
    hazards: 'Lava vents mark the floor, then erupt: launch and Burn.',
    accent: 0xff5a1f,
    sky: { top: 0x12060c, mid: 0x4a1218, horizon: 0xff5a1c, below: 0xb8301a, sun: 0xff9a50, sunDir: dir(0.5, 0.28, -0.8) },
    fog: { color: 0x5a1a14, near: 60, far: 230 },
    light: { sky: 0xff9a6a, ground: 0x3a1010, hemi: 1.0, sun: 0xffb070, sunI: 2.2, ambient: 0.32 },
    floor: { tones: [0x4a4248, 0x3e383e, 0x544a4e, 0x463e42, 0x3a3236], edge: 0x2a2428, grout: 0xff5a1c, emblem: [0xff5a1f, 0xff8a2a, 0xffc040, 0xff5a1f, 0xff8a2a, 0xffc040], emblemRing: 0x1a1214, emblemCore: 0xffd080 },
    under: { top: 0x3a2e30, bottom: 0x140c10, rocks: [0x2a2226, 0x1e181c], boulder: 0x302628, rim: 0x524446 },
    dome: { color: 0xff7a3a, line: 0xffc08a },
    sea: 'lava',
    cloudTints: [0x3a2228, 0x4a2a2a, 0x2a1a1e],
    weather: 'embers',
  },
  {
    id: 'frostfall',
    name: 'Frostfall Lake',
    tagline: 'A frozen lake under the aurora. The outer ring is slick ice.',
    hazards: 'Icicles fall where shadows gather (Frostbite); the outer ring is slippery.',
    accent: 0x7cc8ff,
    sky: { top: 0x061230, mid: 0x1c4a7a, horizon: 0x9ad8ff, below: 0x6aa8d8, sun: 0xd8f4ff, sunDir: dir(-0.4, 0.3, 0.86) },
    fog: { color: 0x8ab8dc, near: 70, far: 260 },
    light: { sky: 0xd8ecff, ground: 0x3a4a7a, hemi: 1.2, sun: 0xe8f4ff, sunI: 2.1, ambient: 0.4 },
    floor: { tones: [0xdfeef8, 0xd2e6f4, 0xe8f4fb, 0xc8def0, 0xd8eaf6], edge: 0x9ac4e4, grout: 0x6a8aaa, emblem: [0x7cc8ff, 0xbfeaff, 0x5a9ad8, 0x7cc8ff, 0xbfeaff, 0x5a9ad8], emblemRing: 0x2a3a5a, emblemCore: 0xffffff },
    under: { top: 0x9ab8d8, bottom: 0x2a3a6a, rocks: [0xb8d8f0, 0x8aaad0], boulder: 0xcfe6f8, rim: 0xe0f0fa },
    dome: { color: 0x9ae8ff, line: 0xe0faff },
    sea: 'icefield',
    cloudTints: [0xf4fbff, 0xdcefff, 0xc8e4fa, 0xe8f6ff],
    weather: 'snow',
    iceFrom: 17,
  },
  {
    id: 'stormspire',
    name: 'Storm Spire',
    tagline: 'The roof of a tower lost in a thunderstorm.',
    hazards: 'Lightning strikes marked spots (Shocked); gusts of wind push everyone.',
    accent: 0xfff27a,
    sky: { top: 0x0c1018, mid: 0x263040, horizon: 0x5a6a7e, below: 0x2a323e, sun: 0xb8c8e0, sunDir: dir(0.3, 0.5, 0.8) },
    fog: { color: 0x3a4454, near: 55, far: 220 },
    light: { sky: 0xb8c8e8, ground: 0x2a3040, hemi: 1.15, sun: 0xd0dcf0, sunI: 1.8, ambient: 0.42 },
    floor: { tones: [0x6a7484, 0x5e6878, 0x747e8e, 0x626c7c, 0x6e7888], edge: 0x4a5262, grout: 0x2a3040, emblem: [0xfff27a, 0x7cc8ff, 0xfff27a, 0x7cc8ff, 0xfff27a, 0x7cc8ff], emblemRing: 0x1a1e28, emblemCore: 0xe8f0ff },
    under: { top: 0x5a6272, bottom: 0x1a1e2a, rocks: [0x4a5262, 0x3a4252], boulder: 0x525a6a, rim: 0x7a8494 },
    dome: { color: 0xfff27a, line: 0xffffff },
    sea: 'storm',
    cloudTints: [0x3a4250, 0x2e3644, 0x4a5262, 0x262c38],
    weather: 'rain',
  },
  {
    id: 'verdant',
    name: 'Verdant Ruins',
    tagline: 'An overgrown temple floating above a jungle canopy.',
    hazards: 'Bounce mushrooms fling you skyward; healing blossoms bloom now and then.',
    accent: 0x6cc24a,
    sky: { top: 0x2a7ad0, mid: 0x7ac0ee, horizon: 0xe8f4d8, below: 0xb8d8a8, sun: 0xfff8d8, sunDir: dir(-0.3, 0.7, -0.6) },
    fog: { color: 0xc8e4d0, near: 80, far: 280 },
    light: { sky: 0xfff8e8, ground: 0x4a6a3a, hemi: 1.25, sun: 0xfff4d8, sunI: 2.5, ambient: 0.36 },
    floor: { tones: [0x9aa88a, 0x8e9c7e, 0xa6b294, 0x88967a, 0x96a286], edge: 0x6a7a5a, grout: 0x3a4a2a, emblem: [0x6cc24a, 0xb8f29a, 0xffd04a, 0x6cc24a, 0xb8f29a, 0xffd04a], emblemRing: 0x2a3a22, emblemCore: 0xf4ead8 },
    under: { top: 0x7a6a52, bottom: 0x2a3a22, rocks: [0x5a6a4a, 0x4a5a3a], boulder: 0x6a7a5a, rim: 0x8a9a7a },
    dome: { color: 0x8fffb0, line: 0xe0ffe8 },
    sea: 'canopy',
    cloudTints: [0x3a8a3a, 0x4a9a3a, 0x2a7a3a, 0x5aa84a, 0x6ab84a],
    weather: 'fireflies',
  },
  {
    id: 'throne',
    name: 'Eclipse Throne',
    tagline: 'A shattered sky-temple beneath a black sun. Where the Arcade ends.',
    hazards: '',
    accent: 0xb06aff,
    sky: { top: 0x080414, mid: 0x2a1450, horizon: 0xd86aff, below: 0x3a1a5a, sun: 0xffd8ff, sunDir: dir(0.1, 0.42, -0.9) },
    fog: { color: 0x2a1840, near: 65, far: 250 },
    light: { sky: 0xd8b8ff, ground: 0x2a1438, hemi: 1.15, sun: 0xf0d8ff, sunI: 2.0, ambient: 0.4 },
    floor: { tones: [0x4a4258, 0x423a50, 0x52485e, 0x3e364a, 0x484054], edge: 0x2a2436, grout: 0xb06aff, emblem: [0xb06aff, 0x6a3aff, 0xffd8ff, 0xb06aff, 0x6a3aff, 0xffd8ff], emblemRing: 0x140e1e, emblemCore: 0xffe8ff },
    under: { top: 0x3a3048, bottom: 0x120a1e, rocks: [0x2a2236, 0x1e182a], boulder: 0x342a42, rim: 0x5a4a6e },
    dome: { color: 0xb06aff, line: 0xffd8ff },
    sea: 'clouds',
    cloudTints: [0x5a3a7a, 0x4a2a6a, 0x6a4a8a, 0x3a2258],
    weather: 'motes',
    secret: true,
  },
];

export function getStage(id: StageId | undefined): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}

/** A random stage from the open (non-secret) set, or every stage when `all`. */
export function randomStage(all = false): StageDef {
  const pool = STAGES.filter((s) => all || !s.secret);
  return pool[Math.floor(Math.random() * pool.length)];
}
