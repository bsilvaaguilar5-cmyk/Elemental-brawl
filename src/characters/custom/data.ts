// Fighter Creator data: what a player-made fighter is made of, the menus of
// looks and moves to choose from, and sanitizing anything loaded from disk.
// This file holds plain data only (no kits), so settings can import it.
import type { BaseCharId, CustomCharId, ElementId } from '../../combat/types';

export const CUSTOM_IDS: CustomCharId[] = ['custom1', 'custom2', 'custom3'];

export type BuildId = 'lean' | 'standard' | 'heavy';
export type StyleId = 'boxer' | 'kicker' | 'brawler' | 'martial';
export type HairId = 'crop' | 'swept' | 'spiky' | 'long' | 'bald';
export type HeadgearId = 'none' | 'glasses' | 'visor' | 'horns' | 'headband';
export type ShoulderId = 'plain' | 'pads' | 'spikes';

/** A move borrowed from a roster fighter: its skill index (0-3) or 'ult'. */
export interface MoveRef {
  char: BaseCharId;
  slot: number | 'ult';
}

export interface CustomFighterData {
  name: string;
  title: string;
  element: ElementId;
  build: BuildId;
  style: StyleId;
  skin: number;
  hairStyle: HairId;
  hair: number;
  primary: number;
  secondary: number;
  accent: number;
  headgear: HeadgearId;
  shoulders: ShoulderId;
  cape: boolean;
  skills: [MoveRef, MoveRef, MoveRef, MoveRef];
  ultimate: BaseCharId;
}

export const ELEMENT_CHOICES: ElementId[] = ['fire', 'water', 'earth', 'lightning', 'wind', 'frost', 'shadow', 'nature', 'force', 'plasma', 'sound', 'crystal', 'void'];
export const BUILDS: [BuildId, string, string][] = [
  ['lean', 'Lean', 'Fast and floaty, 92 health'],
  ['standard', 'Standard', 'All-rounder, 100 health'],
  ['heavy', 'Heavy', 'Slow and sturdy, 115 health'],
];
export const STYLES: [StyleId, string, string][] = [
  ['boxer', 'Boxer', 'Jab, jab, hook, haymaker'],
  ['kicker', 'Kicker', 'Kick, kick, spin kick, tornado kick'],
  ['brawler', 'Brawler', 'Jab, hook, backfist, hammer fist'],
  ['martial', 'Martial artist', 'Palm, knee, cartwheel kick, drop kick'],
];
export const HAIR_STYLES: [HairId, string][] = [
  ['crop', 'Crop'],
  ['swept', 'Swept'],
  ['spiky', 'Spiky'],
  ['long', 'Long'],
  ['bald', 'Bald'],
];
export const HEADGEAR: [HeadgearId, string][] = [
  ['none', 'None'],
  ['glasses', 'Glasses'],
  ['visor', 'Visor'],
  ['horns', 'Horns'],
  ['headband', 'Headband'],
];
export const SHOULDERS: [ShoulderId, string][] = [
  ['plain', 'Plain'],
  ['pads', 'Armor pads'],
  ['spikes', 'Spikes'],
];
export const SKIN_TONES = [0xf6d3b8, 0xf2c9a8, 0xd8a47e, 0xc8906a, 0xa86c4a, 0x8a5a3c, 0x6a4028, 0x4a2c1c];
export const HAIR_COLORS = [0x1a1410, 0x3a2418, 0x6a4020, 0xa86a30, 0xf0d27a, 0xe8e4dc, 0xc83a2a, 0xff7ab0, 0x4a8aff, 0x5ae05a, 0x8a5aff, 0x3affd2];
export const OUTFIT_COLORS = [
  0xf6f6f8, 0x2a2a34, 0x5a5a68, 0xc8322a, 0xff7a1a, 0xffd23a, 0x3ab04a, 0x1fb5c9, 0x2a5ac8, 0x1c2a5a, 0x7a3ac8, 0xff5eff, 0x8a5a32, 0x6a9a48, 0xe8c8a0,
];

/** Abilities the creator can borrow: everything that works on its own. */
export const SKILL_POOL: MoveRef[] = [
  ...([0, 1, 2, 3] as const).flatMap((slot) => (['vesta', 'nerissa', 'gorran', 'juno', 'tamsin', 'halvard', 'vesper', 'briar', 'sora'] as BaseCharId[]).map((char) => ({ char, slot }))),
  { char: 'kaelen', slot: 1 },
  { char: 'kaelen', slot: 2 },
  { char: 'kaelen', slot: 3 },
  { char: 'magnus', slot: 0 },
  { char: 'magnus', slot: 1 },
  { char: 'magnus', slot: 3 },
  { char: 'zephyrine', slot: 0 },
  { char: 'zephyrine', slot: 2 },
];
export const ULT_POOL: BaseCharId[] = ['vesta', 'nerissa', 'gorran', 'juno', 'tamsin', 'halvard', 'vesper', 'briar', 'kaelen', 'sora', 'zephyrine'];

const NAMES_A = ['Rook', 'Nova', 'Jett', 'Mara', 'Kai', 'Wren', 'Dax', 'Lyra', 'Orin', 'Sable', 'Tess', 'Bram', 'Ivo', 'Cleo', 'Rhea', 'Finn'];
const NAMES_B = ['Ashfall', 'Stormridge', 'Quill', 'Halloway', 'Blackthorn', 'Vale', 'Ember', 'Frostwick', 'Steele', 'Marlow', 'Crane', 'Holt'];
const TITLES = ['The Wildcard', 'The Upstart', 'The Challenger', 'The Drifter', 'The Rookie', 'The Maverick', 'The Contender', 'The Wanderer'];

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

export function randomName(): string {
  return `${pick(NAMES_A)} ${pick(NAMES_B)}`;
}

export function sameMove(a: MoveRef, b: MoveRef): boolean {
  return a.char === b.char && a.slot === b.slot;
}

/** A complete random fighter (four different abilities). */
export function randomFighter(): CustomFighterData {
  const skills: MoveRef[] = [];
  while (skills.length < 4) {
    const m = pick(SKILL_POOL);
    if (!skills.some((s) => sameMove(s, m))) skills.push(m);
  }
  return {
    name: randomName(),
    title: pick(TITLES),
    element: pick(ELEMENT_CHOICES),
    build: pick(BUILDS)[0],
    style: pick(STYLES)[0],
    skin: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES)[0],
    hair: pick(HAIR_COLORS),
    primary: pick(OUTFIT_COLORS),
    secondary: pick(OUTFIT_COLORS),
    accent: pick(OUTFIT_COLORS),
    headgear: pick(HEADGEAR)[0],
    shoulders: pick(SHOULDERS)[0],
    cape: Math.random() < 0.35,
    skills: skills as CustomFighterData['skills'],
    ultimate: pick(ULT_POOL),
  };
}

export function defaultFighter(i: number): CustomFighterData {
  return {
    name: ['Rook Ashfall', 'Nova Quill', 'Jett Marlow'][i] ?? 'Rook Ashfall',
    title: 'The Challenger',
    element: (['fire', 'lightning', 'void'] as ElementId[])[i] ?? 'fire',
    build: 'standard',
    style: 'boxer',
    skin: SKIN_TONES[2],
    hairStyle: 'swept',
    hair: HAIR_COLORS[1],
    primary: OUTFIT_COLORS[3 + i * 3],
    secondary: OUTFIT_COLORS[1],
    accent: OUTFIT_COLORS[5],
    headgear: 'none',
    shoulders: 'plain',
    cape: false,
    skills: [
      { char: 'vesta', slot: 0 },
      { char: 'juno', slot: 2 },
      { char: 'nerissa', slot: 0 },
      { char: 'gorran', slot: 3 },
    ],
    ultimate: 'vesta',
  };
}

/** Clean anything loaded from disk into a valid fighter (or a default). */
export function sanitizeFighter(raw: unknown, i: number): CustomFighterData {
  const d = defaultFighter(i);
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<CustomFighterData>;
  const oneOf = <T>(v: unknown, list: readonly T[], fb: T): T => (list.includes(v as T) ? (v as T) : fb);
  const color = (v: unknown, fb: number) => (typeof v === 'number' && v >= 0 && v <= 0xffffff ? Math.floor(v) : fb);
  const text = (v: unknown, fb: string, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/[<>&"]/g, '').trim().slice(0, max) : fb);
  const move = (v: unknown, fb: MoveRef): MoveRef => {
    const m = v as MoveRef | undefined;
    return m && SKILL_POOL.some((p) => sameMove(p, m)) ? { char: m.char, slot: m.slot } : fb;
  };
  const skills = d.skills.map((fb, k) => move(r.skills?.[k], fb)) as CustomFighterData['skills'];
  // No duplicates: replace repeats with the first unused pool move.
  for (let k = 1; k < 4; k++) {
    if (skills.slice(0, k).some((s) => sameMove(s, skills[k]))) skills[k] = SKILL_POOL.find((p) => !skills.some((s) => sameMove(s, p)))!;
  }
  return {
    name: text(r.name, d.name, 18),
    title: text(r.title, d.title, 22),
    element: oneOf(r.element, ELEMENT_CHOICES, d.element),
    build: oneOf(r.build, BUILDS.map((b) => b[0]), d.build),
    style: oneOf(r.style, STYLES.map((b) => b[0]), d.style),
    skin: color(r.skin, d.skin),
    hairStyle: oneOf(r.hairStyle, HAIR_STYLES.map((b) => b[0]), d.hairStyle),
    hair: color(r.hair, d.hair),
    primary: color(r.primary, d.primary),
    secondary: color(r.secondary, d.secondary),
    accent: color(r.accent, d.accent),
    headgear: oneOf(r.headgear, HEADGEAR.map((b) => b[0]), d.headgear),
    shoulders: oneOf(r.shoulders, SHOULDERS.map((b) => b[0]), d.shoulders),
    cape: !!r.cape,
    skills,
    ultimate: oneOf(r.ultimate, ULT_POOL, d.ultimate),
  };
}
