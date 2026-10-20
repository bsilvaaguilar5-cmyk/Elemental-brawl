// Fighter Creator data: what a player-made fighter is made of, the menus of
// looks, gear, passives and moves to choose from, share codes, and
// sanitizing anything loaded from disk (older saves are upgraded).
// Plain data only (no kits), so settings can import it.
import type { BaseCharId, CustomCharId, ElementId } from '../../combat/types';
import { AURA_GROUNDS, AURA_SOURCES, AURA_STYLES, type AuraGround, type AuraSource, type AuraStyle } from '../../render/aura';

export { AURA_GROUNDS, AURA_SOURCES, AURA_STYLES };
export type { AuraGround, AuraSource, AuraStyle };

export const CUSTOM_IDS: CustomCharId[] = ['custom1', 'custom2', 'custom3', 'custom4', 'custom5', 'custom6', 'custom7', 'custom8'];
export const SLOT_COUNT = CUSTOM_IDS.length;

export type BuildId = 'lean' | 'standard' | 'heavy';
export type StyleId = 'boxer' | 'kicker' | 'brawler' | 'martial' | 'capoeira' | 'wrestler';
export type HairId = 'crop' | 'swept' | 'spiky' | 'long' | 'bald' | 'mohawk' | 'ponytail' | 'afro' | 'buns' | 'topknot' | 'sidepart';
export type FacialId = 'none' | 'stubble' | 'beard' | 'mustache' | 'goatee';
export type EyeId = 'normal' | 'glow' | 'narrow' | 'big' | 'angry';
export type MarkingId = 'none' | 'stripes' | 'scar' | 'warpaint' | 'freckles';
export type HeadgearId = 'none' | 'glasses' | 'shades' | 'visor' | 'horns' | 'headband' | 'eyepatch' | 'goggles' | 'monocle';
export type HatId = 'none' | 'cap' | 'beanie' | 'crown' | 'hood' | 'halo' | 'helmet' | 'bandana' | 'wizard' | 'tophat' | 'straw' | 'headphones' | 'flowers';
export type MaskId = 'none' | 'half' | 'ninja' | 'oni' | 'respirator' | 'skull' | 'kitsune';
export type ShoulderId = 'plain' | 'pads' | 'spikes' | 'crystals' | 'fur';
export type BackId = 'none' | 'cape' | 'scarf' | 'wings' | 'jetpack' | 'banner' | 'halo-ring' | 'sword' | 'feathers' | 'batwings' | 'gear' | 'shield';
export type HandsId = 'gloves' | 'wraps' | 'claws' | 'gauntlets' | 'spiked' | 'rings' | 'mitts';
export type EmblemId = 'diamond' | 'star' | 'circle' | 'bolt' | 'cross' | 'heart' | 'moon' | 'none';
export type EarsId = 'none' | 'cat' | 'fox' | 'elf' | 'bear' | 'bunny';
export type TailId = 'none' | 'cat' | 'fox' | 'dragon' | 'devil' | 'robot';
export type BootsId = 'sneakers' | 'combat' | 'armored' | 'rocket';
export type BeltId = 'none' | 'belt' | 'sash' | 'champion' | 'utility';
export type PatternId = 'plain' | 'stripes' | 'split' | 'vest' | 'chevron';
export type AuraId = AuraStyle;
export type PassiveId =
  | 'vampiric'
  | 'thorns'
  | 'secondWind'
  | 'momentum'
  | 'glassCannon'
  | 'ironSkin'
  | 'comboMaster'
  | 'elementalEdge'
  | 'quickCharge'
  | 'skywalker'
  | 'adrenaline'
  | 'executioner'
  | 'berserker'
  | 'regeneration'
  | 'counterpunch'
  | 'overcharge'
  | 'ward'
  | 'opener';
export type StatId = 'power' | 'speed' | 'defense' | 'vitality' | 'agility';

/**
 * Forge abilities: creator-only moves that take on the fighter's own element.
 * Saves store their index, so this list is append-only.
 */
export const FORGE_SKILL_IDS = ['bolt', 'volley', 'wave', 'orbit', 'surge', 'flash', 'comet', 'nova', 'pillar', 'spiral', 'chain', 'suplex', 'barrage', 'breaker', 'mirror', 'vortex', 'barrier', 'cry', 'bloom', 'afterimage', 'beam'] as const;
export type ForgeSkillId = (typeof FORGE_SKILL_IDS)[number];
export const FORGE_ULT_IDS = ['cataclysm', 'tempest', 'thousand', 'finalBeam'] as const;
export type ForgeUltId = (typeof FORGE_ULT_IDS)[number];
/** An ultimate: a roster fighter's (by id) or a Forge ultimate. */
export type UltId = BaseCharId | ForgeUltId;

/** A move borrowed from a roster fighter (skill index 0-3), or a Forge ability (index into FORGE_SKILL_IDS). */
export interface MoveRef {
  char: BaseCharId | 'forge';
  slot: number | 'ult';
}

export interface BodyShape {
  /** All -1..1 around the build preset. */
  height: number;
  bulk: number;
  head: number;
  arms: number;
  legs: number;
}

export interface CustomFighterData {
  v: 3;
  name: string;
  title: string;
  element: ElementId;
  build: BuildId;
  body: BodyShape;
  style: StyleId;
  skin: number;
  hairStyle: HairId;
  hair: number;
  facial: FacialId;
  eyes: EyeId;
  eyeColor: number;
  marking: MarkingId;
  markColor: number;
  primary: number;
  secondary: number;
  accent: number;
  glowTrim: boolean;
  headgear: HeadgearId;
  hat: HatId;
  mask: MaskId;
  shoulders: ShoulderId;
  back: BackId;
  hands: HandsId;
  emblem: EmblemId;
  ears: EarsId;
  tail: TailId;
  boots: BootsId;
  belt: BeltId;
  pattern: PatternId;
  aura: AuraId;
  auraColor: number;
  auraColor2: number;
  /** 0..1 */
  auraDensity: number;
  /** -1..1 */
  auraSize: number;
  /** -1..1 */
  auraSpeed: number;
  auraSource: AuraSource;
  auraGround: AuraGround;
  /** Stat points, 1..5 each, at most STAT_BUDGET in total. */
  stats: Record<StatId, number>;
  passive: PassiveId;
  skills: [MoveRef, MoveRef, MoveRef, MoveRef];
  ultimate: UltId;
}

export const STAT_BUDGET = 17;
export const STAT_MIN = 1;
export const STAT_MAX = 6;
export const STATS: [StatId, string, string][] = [
  ['power', 'Power', 'Damage dealt (±6% per point)'],
  ['speed', 'Speed', 'Run speed (±5% per point)'],
  ['defense', 'Defense', 'Damage taken (∓4% per point)'],
  ['vitality', 'Vitality', 'Max health (±6 per point)'],
  ['agility', 'Agility', 'Jump height, air control and dash recharge'],
];

export const ELEMENT_CHOICES: ElementId[] = ['fire', 'water', 'earth', 'lightning', 'wind', 'frost', 'shadow', 'nature', 'force', 'plasma', 'sound', 'crystal', 'void'];
export const BUILDS: [BuildId, string, string][] = [
  ['lean', 'Lean', 'Fast and floaty'],
  ['standard', 'Standard', 'All-rounder'],
  ['heavy', 'Heavy', 'Slow and sturdy'],
];
export const STYLES: [StyleId, string, string][] = [
  ['boxer', 'Boxer', 'Jab, jab, hook, haymaker'],
  ['kicker', 'Kicker', 'Kick, kick, spin kick, tornado kick'],
  ['brawler', 'Brawler', 'Jab, hook, backfist, hammer fist'],
  ['martial', 'Martial artist', 'Palm, knee, cartwheel kick, drop kick'],
  ['capoeira', 'Capoeira', 'Sweep, spin, cartwheel, moonsault'],
  ['wrestler', 'Wrestler', 'Shoulder, elbow, hook, elbow drop'],
];
export const HAIR_STYLES: [HairId, string][] = [
  ['crop', 'Crop'],
  ['swept', 'Swept'],
  ['sidepart', 'Side part'],
  ['spiky', 'Spiky'],
  ['mohawk', 'Mohawk'],
  ['long', 'Long'],
  ['ponytail', 'Ponytail'],
  ['afro', 'Afro'],
  ['buns', 'Space buns'],
  ['topknot', 'Topknot'],
  ['bald', 'Bald'],
];
export const FACIAL: [FacialId, string][] = [
  ['none', 'Clean'],
  ['stubble', 'Stubble'],
  ['mustache', 'Mustache'],
  ['goatee', 'Goatee'],
  ['beard', 'Full beard'],
];
export const EYES: [EyeId, string][] = [
  ['normal', 'Normal'],
  ['narrow', 'Narrow'],
  ['big', 'Big'],
  ['angry', 'Fierce'],
  ['glow', 'Glowing'],
];
export const MARKINGS: [MarkingId, string][] = [
  ['none', 'None'],
  ['stripes', 'Cheek stripes'],
  ['warpaint', 'War paint'],
  ['scar', 'Scar'],
  ['freckles', 'Freckles'],
];
export const HEADGEAR: [HeadgearId, string][] = [
  ['none', 'None'],
  ['glasses', 'Glasses'],
  ['shades', 'Shades'],
  ['visor', 'Visor'],
  ['eyepatch', 'Eyepatch'],
  ['goggles', 'Goggles'],
  ['monocle', 'Monocle'],
  ['horns', 'Horns'],
  ['headband', 'Headband'],
];
export const HATS: [HatId, string][] = [
  ['none', 'None'],
  ['cap', 'Cap'],
  ['beanie', 'Beanie'],
  ['bandana', 'Bandana'],
  ['hood', 'Hood'],
  ['helmet', 'Helmet'],
  ['wizard', 'Wizard hat'],
  ['tophat', 'Top hat'],
  ['straw', 'Straw hat'],
  ['headphones', 'Headphones'],
  ['flowers', 'Flower crown'],
  ['crown', 'Crown'],
  ['halo', 'Halo'],
];
export const MASKS: [MaskId, string][] = [
  ['none', 'None'],
  ['half', 'Half mask'],
  ['ninja', 'Ninja wrap'],
  ['respirator', 'Respirator'],
  ['oni', 'Oni mask'],
  ['kitsune', 'Fox mask'],
  ['skull', 'Skull'],
];
export const SHOULDERS: [ShoulderId, string][] = [
  ['plain', 'Plain'],
  ['pads', 'Armor pads'],
  ['spikes', 'Spikes'],
  ['crystals', 'Crystals'],
  ['fur', 'Fur mantle'],
];
export const BACKS: [BackId, string][] = [
  ['none', 'None'],
  ['cape', 'Cape'],
  ['scarf', 'Long scarf'],
  ['wings', 'Energy wings'],
  ['jetpack', 'Jetpack'],
  ['banner', 'Banner'],
  ['halo-ring', 'Halo ring'],
  ['sword', 'Sheathed sword'],
  ['shield', 'Round shield'],
  ['feathers', 'Feather wings'],
  ['batwings', 'Bat wings'],
  ['gear', 'Clockwork gear'],
];
export const HANDS: [HandsId, string][] = [
  ['gloves', 'Gloves'],
  ['wraps', 'Hand wraps'],
  ['gauntlets', 'Gauntlets'],
  ['claws', 'Claws'],
  ['spiked', 'Spiked knuckles'],
  ['rings', 'Gold rings'],
  ['mitts', 'Boxing mitts'],
];
export const EMBLEMS: [EmblemId, string][] = [
  ['diamond', 'Diamond'],
  ['star', 'Star'],
  ['circle', 'Circle'],
  ['bolt', 'Bolt'],
  ['cross', 'Cross'],
  ['heart', 'Heart'],
  ['moon', 'Moon'],
  ['none', 'None'],
];
export const EARS: [EarsId, string][] = [
  ['none', 'None'],
  ['cat', 'Cat'],
  ['fox', 'Fox'],
  ['bear', 'Bear'],
  ['bunny', 'Bunny'],
  ['elf', 'Pointed'],
];
export const TAILS: [TailId, string][] = [
  ['none', 'None'],
  ['cat', 'Cat'],
  ['fox', 'Fox'],
  ['dragon', 'Dragon'],
  ['devil', 'Devil'],
  ['robot', 'Robot cable'],
];
export const BOOTS: [BootsId, string][] = [
  ['sneakers', 'Sneakers'],
  ['combat', 'Combat boots'],
  ['armored', 'Armored'],
  ['rocket', 'Rocket boots'],
];
export const BELTS: [BeltId, string][] = [
  ['none', 'None'],
  ['belt', 'Belt'],
  ['sash', 'Martial sash'],
  ['champion', 'Title belt'],
  ['utility', 'Utility belt'],
];
export const PATTERNS: [PatternId, string][] = [
  ['plain', 'Plain'],
  ['stripes', 'Stripes'],
  ['split', 'Two-tone'],
  ['vest', 'Open vest'],
  ['chevron', 'Chevron'],
];
export const AURAS: [AuraId, string, string][] = AURA_STYLES;
export const PASSIVES: [PassiveId, string, string][] = [
  ['vampiric', 'Vampiric', 'Heal for 6% of all damage you deal.'],
  ['thorns', 'Thorns', 'Melee attackers take 20% of the damage back.'],
  ['secondWind', 'Second Wind', 'Below 30% health, regenerate 2.5 health per second.'],
  ['momentum', 'Momentum', 'Each hit you land gives +4% speed for 3 s, stacking to +20%.'],
  ['glassCannon', 'Glass Cannon', '+14% damage, but 12% less max health.'],
  ['ironSkin', 'Iron Skin', 'Take 10% less damage, but run 6% slower.'],
  ['comboMaster', 'Combo Master', 'Every 5th hit in a combo knocks 1 s off all your cooldowns.'],
  ['elementalEdge', 'Elemental Edge', 'Your combo finisher inflicts your element’s status.'],
  ['quickCharge', 'Quick Charge', 'The Awakening meter fills 30% faster.'],
  ['skywalker', 'Skywalker', 'One extra mid-air jump.'],
  ['adrenaline', 'Adrenaline', 'Dash recharges 35% faster.'],
  ['executioner', 'Executioner', '+25% damage to enemies below 30% health.'],
  ['berserker', 'Berserker', 'Up to +22% damage the lower your health gets.'],
  ['regeneration', 'Regeneration', 'After 4 s without taking damage, heal 1.5 health per second.'],
  ['counterpunch', 'Counterpunch', 'Blocking a hit makes your next hit within 2 s deal +30% damage.'],
  ['overcharge', 'Overcharge', 'Start every life with 35% of your Awakening meter.'],
  ['ward', 'Warded', 'Statuses on you wear off 40% faster.'],
  ['opener', 'Opener', 'Your first hit after 3 s without landing one deals +60% damage.'],
];

/** Hand-picked palette for the colour pickers (any colour can be dialled in too). */
export const SWATCHES = [
  0xf6f6f8, 0xc8c8d0, 0x8a8a98, 0x5a5a68, 0x2a2a34, 0x14101a,
  0xffd6d0, 0xff7a6a, 0xc8322a, 0x8a1a1a, 0xff7a1a, 0xffb030,
  0xffd23a, 0xfff07a, 0xb8f29a, 0x5ae05a, 0x3ab04a, 0x1e6a2a,
  0x3affd2, 0x1fb5c9, 0x9fe0ff, 0x4a8aff, 0x2a5ac8, 0x1c2a5a,
  0xd49aff, 0x8a5aff, 0x5a2aa0, 0xff7ab0, 0xff5eff, 0xc8327a,
  0xe8c8a0, 0xc8a070, 0x8a5a32, 0x5a3a24, 0x6a9a48, 0xd8b45a,
];
export const SKIN_TONES = [0xfbe2cf, 0xf6d3b8, 0xf2c9a8, 0xe8b894, 0xd8a47e, 0xc8906a, 0xa86c4a, 0x8a5a3c, 0x6a4028, 0x4a2c1c, 0x9fd8c8, 0xb8a8e8];
export const HAIR_COLORS = [0x1a1410, 0x3a2418, 0x6a4020, 0xa86a30, 0xd89a48, 0xf0d27a, 0xe8e4dc, 0x8a8a98, 0xc83a2a, 0xff7ab0, 0x4a8aff, 0x5ae05a, 0x8a5aff, 0x3affd2];

/** Forge abilities first, then everything borrowable from the roster that works on its own. */
export const FORGE_POOL: MoveRef[] = FORGE_SKILL_IDS.map((_, slot) => ({ char: 'forge' as const, slot }));
export const SKILL_POOL: MoveRef[] = [
  ...FORGE_POOL,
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
export const ROSTER_ULTS: BaseCharId[] = ['vesta', 'nerissa', 'gorran', 'juno', 'tamsin', 'halvard', 'vesper', 'briar', 'kaelen', 'sora', 'zephyrine'];
export const ULT_POOL: UltId[] = [...FORGE_ULT_IDS, ...ROSTER_ULTS];
export const isForgeUlt = (u: UltId): u is ForgeUltId => (FORGE_ULT_IDS as readonly string[]).includes(u);

const NAMES_A = ['Rook', 'Nova', 'Jett', 'Mara', 'Kai', 'Wren', 'Dax', 'Lyra', 'Orin', 'Sable', 'Tess', 'Bram', 'Ivo', 'Cleo', 'Rhea', 'Finn', 'Zara', 'Quinn', 'Cass', 'Talon'];
const NAMES_B = ['Ashfall', 'Stormridge', 'Quill', 'Halloway', 'Blackthorn', 'Vale', 'Ember', 'Frostwick', 'Steele', 'Marlow', 'Crane', 'Holt', 'Ironsong', 'Duskwood'];
const TITLES = ['The Wildcard', 'The Upstart', 'The Challenger', 'The Drifter', 'The Rookie', 'The Maverick', 'The Contender', 'The Wanderer', 'The Unbroken', 'The Comet'];

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const pickId = <T>(a: readonly (readonly [T, ...unknown[]])[]): T => pick(a)[0];

export function randomName(): string {
  return `${pick(NAMES_A)} ${pick(NAMES_B)}`;
}
export function randomTitle(): string {
  return pick(TITLES);
}

export function sameMove(a: MoveRef, b: MoveRef): boolean {
  return a.char === b.char && a.slot === b.slot;
}

export function statTotal(s: Record<StatId, number>): number {
  return STATS.reduce((n, [id]) => n + s[id], 0);
}

function randomStats(): Record<StatId, number> {
  const s: Record<StatId, number> = { power: 1, speed: 1, defense: 1, vitality: 1, agility: 1 };
  let left = STAT_BUDGET - 5;
  while (left > 0) {
    const id = pickId(STATS);
    if (s[id] < STAT_MAX) {
      s[id]++;
      left--;
    }
  }
  return s;
}

function randomSkills(): CustomFighterData['skills'] {
  const skills: MoveRef[] = [];
  while (skills.length < 4) {
    const m = pick(SKILL_POOL);
    if (!skills.some((s) => sameMove(s, m))) skills.push(m);
  }
  return skills as CustomFighterData['skills'];
}

/** Which parts of a fighter a randomize touches. */
export type RandomPart = 'all' | 'look' | 'aura' | 'body' | 'moves' | 'stats';

function randomAura(r: CustomFighterData): void {
  r.aura = Math.random() < 0.12 ? 'none' : pickId(AURA_STYLES.slice(1));
  r.auraColor = pick(SWATCHES);
  r.auraColor2 = pick(SWATCHES);
  r.auraDensity = Math.round((0.35 + Math.random() * 0.5) * 10) / 10;
  r.auraSize = Math.round((Math.random() * 1.2 - 0.5) * 10) / 10;
  r.auraSpeed = Math.round((Math.random() * 1.2 - 0.6) * 10) / 10;
  r.auraSource = Math.random() < 0.55 ? 'body' : pickId(AURA_SOURCES);
  r.auraGround = Math.random() < 0.55 ? 'none' : pickId(AURA_GROUNDS);
}

export function randomize(d: CustomFighterData, part: RandomPart): CustomFighterData {
  const r = structuredClone(d);
  const rb = () => Math.round((Math.random() * 2 - 1) * 10) / 10;
  if (part === 'all' || part === 'body') {
    r.build = pickId(BUILDS);
    r.body = { height: rb() * 0.6, bulk: rb() * 0.7, head: rb() * 0.5, arms: rb() * 0.5, legs: rb() * 0.5 };
    r.style = pickId(STYLES);
  }
  if (part === 'all' || part === 'look') {
    r.skin = pick(SKIN_TONES.slice(0, 10));
    r.hairStyle = pickId(HAIR_STYLES);
    r.hair = pick(HAIR_COLORS);
    r.facial = Math.random() < 0.6 ? 'none' : pickId(FACIAL);
    r.eyes = pickId(EYES);
    r.eyeColor = pick(SWATCHES);
    r.marking = Math.random() < 0.6 ? 'none' : pickId(MARKINGS);
    r.markColor = pick(SWATCHES);
    r.primary = pick(SWATCHES);
    r.secondary = pick(SWATCHES);
    r.accent = pick(SWATCHES);
    r.glowTrim = Math.random() < 0.4;
    r.headgear = Math.random() < 0.5 ? 'none' : pickId(HEADGEAR);
    r.hat = Math.random() < 0.6 ? 'none' : pickId(HATS);
    r.mask = Math.random() < 0.75 ? 'none' : pickId(MASKS);
    r.shoulders = pickId(SHOULDERS);
    r.back = Math.random() < 0.5 ? 'none' : pickId(BACKS);
    r.hands = pickId(HANDS);
    r.emblem = pickId(EMBLEMS);
    r.ears = Math.random() < 0.75 ? 'none' : pickId(EARS);
    r.tail = Math.random() < 0.75 ? 'none' : pickId(TAILS);
    r.boots = pickId(BOOTS);
    r.belt = Math.random() < 0.4 ? 'none' : pickId(BELTS);
    r.pattern = Math.random() < 0.4 ? 'plain' : pickId(PATTERNS);
  }
  if (part === 'all' || part === 'look' || part === 'aura') randomAura(r);
  if (part === 'all' || part === 'moves') {
    r.skills = randomSkills();
    r.ultimate = pick(ULT_POOL);
  }
  if (part === 'all' || part === 'stats') {
    r.stats = randomStats();
    r.passive = pickId(PASSIVES);
  }
  if (part === 'all') {
    r.name = randomName();
    r.title = randomTitle();
    r.element = pick(ELEMENT_CHOICES);
  }
  return r;
}

export function defaultFighter(i: number): CustomFighterData {
  const els: ElementId[] = ['fire', 'lightning', 'void', 'water', 'nature', 'frost', 'plasma', 'earth'];
  return {
    v: 3,
    name: ['Rook Ashfall', 'Nova Quill', 'Jett Marlow', 'Mara Vale', 'Kai Duskwood', 'Wren Frostwick', 'Dax Steele', 'Lyra Crane'][i] ?? 'Rook Ashfall',
    title: 'The Challenger',
    element: els[i % els.length],
    build: 'standard',
    body: { height: 0, bulk: 0, head: 0, arms: 0, legs: 0 },
    style: 'boxer',
    skin: SKIN_TONES[3],
    hairStyle: 'swept',
    hair: HAIR_COLORS[1],
    facial: 'none',
    eyes: 'normal',
    eyeColor: 0x4a8aff,
    marking: 'none',
    markColor: 0xc8322a,
    primary: SWATCHES[(8 + i * 5) % SWATCHES.length],
    secondary: SWATCHES[4],
    accent: SWATCHES[12],
    glowTrim: false,
    headgear: 'none',
    hat: 'none',
    mask: 'none',
    shoulders: 'plain',
    back: 'none',
    hands: 'gloves',
    emblem: 'diamond',
    ears: 'none',
    tail: 'none',
    boots: 'sneakers',
    belt: 'none',
    pattern: 'plain',
    aura: 'none',
    auraColor: 0xffb030,
    auraColor2: 0xff3000,
    auraDensity: 0.6,
    auraSize: 0,
    auraSpeed: 0,
    auraSource: 'body',
    auraGround: 'none',
    stats: { power: 4, speed: 3, defense: 3, vitality: 4, agility: 3 },
    passive: 'momentum',
    skills: [
      { char: 'vesta', slot: 0 },
      { char: 'juno', slot: 2 },
      { char: 'nerissa', slot: 0 },
      { char: 'gorran', slot: 3 },
    ],
    ultimate: 'vesta',
  };
}

/** Archetype starting points. */
export const TEMPLATES: { id: string; name: string; desc: string; make: (base: CustomFighterData) => CustomFighterData }[] = [
  {
    id: 'speedster',
    name: 'Speedster',
    desc: 'Lean and fast, gap-closers and a flurry.',
    make: (b) => ({ ...b, build: 'lean', style: 'kicker', stats: { power: 3, speed: 5, defense: 2, vitality: 2, agility: 5 }, passive: 'momentum', skills: [{ char: 'juno', slot: 0 }, { char: 'tamsin', slot: 0 }, { char: 'juno', slot: 2 }, { char: 'vesta', slot: 2 }], ultimate: 'vesper' }),
  },
  {
    id: 'tank',
    name: 'Juggernaut',
    desc: 'Heavy, armored, absorbs punishment.',
    make: (b) => ({ ...b, build: 'heavy', style: 'wrestler', body: { ...b.body, bulk: 0.6, height: 0.3 }, stats: { power: 4, speed: 2, defense: 5, vitality: 5, agility: 1 }, passive: 'ironSkin', skills: [{ char: 'gorran', slot: 0 }, { char: 'halvard', slot: 0 }, { char: 'gorran', slot: 2 }, { char: 'gorran', slot: 3 }], ultimate: 'gorran' }),
  },
  {
    id: 'zoner',
    name: 'Zoner',
    desc: 'Keeps enemies at range with projectiles and pulls.',
    make: (b) => ({ ...b, build: 'standard', style: 'martial', stats: { power: 4, speed: 3, defense: 3, vitality: 3, agility: 4 }, passive: 'elementalEdge', skills: [{ char: 'sora', slot: 0 }, { char: 'magnus', slot: 1 }, { char: 'kaelen', slot: 1 }, { char: 'nerissa', slot: 0 }], ultimate: 'juno' }),
  },
  {
    id: 'grappler',
    name: 'Grappler',
    desc: 'Grabs, throws and slams.',
    make: (b) => ({ ...b, build: 'heavy', style: 'wrestler', stats: { power: 5, speed: 3, defense: 4, vitality: 4, agility: 1 }, passive: 'executioner', skills: [{ char: 'gorran', slot: 2 }, { char: 'halvard', slot: 2 }, { char: 'vesper', slot: 2 }, { char: 'nerissa', slot: 0 }], ultimate: 'nerissa' }),
  },
  {
    id: 'trickster',
    name: 'Trickster',
    desc: 'Teleports, swaps and counters.',
    make: (b) => ({ ...b, build: 'lean', style: 'capoeira', stats: { power: 3, speed: 4, defense: 2, vitality: 3, agility: 5 }, passive: 'vampiric', skills: [{ char: 'vesper', slot: 0 }, { char: 'kaelen', slot: 2 }, { char: 'vesper', slot: 3 }, { char: 'vesper', slot: 1 }], ultimate: 'vesper' }),
  },
  {
    id: 'controller',
    name: 'Controller',
    desc: 'Roots, silences and gravity wells.',
    make: (b) => ({ ...b, build: 'standard', style: 'brawler', stats: { power: 3, speed: 3, defense: 4, vitality: 4, agility: 3 }, passive: 'comboMaster', skills: [{ char: 'briar', slot: 1 }, { char: 'sora', slot: 1 }, { char: 'zephyrine', slot: 0 }, { char: 'briar', slot: 2 }], ultimate: 'zephyrine' }),
  },
  {
    id: 'elementalist',
    name: 'Elementalist',
    desc: 'Forge magic: bolts, pillars, a beam and a storm, all in your element.',
    make: (b) => ({ ...b, build: 'standard', style: 'martial', stats: { power: 4, speed: 3, defense: 3, vitality: 3, agility: 4 }, passive: 'elementalEdge', skills: [forge('bolt'), forge('pillar'), forge('nova'), forge('beam')], ultimate: 'tempest' }),
  },
  {
    id: 'warrior',
    name: 'Forge Warrior',
    desc: 'Forge melee: surge, spiral, barrage and a guard-breaking fist.',
    make: (b) => ({ ...b, build: 'standard', style: 'boxer', stats: { power: 5, speed: 4, defense: 3, vitality: 3, agility: 2 }, passive: 'berserker', skills: [forge('surge'), forge('spiral'), forge('barrage'), forge('breaker')], ultimate: 'thousand' }),
  },
  {
    id: 'guardian',
    name: 'Guardian',
    desc: 'Barrier, counter, healing and a meteor finisher.',
    make: (b) => ({ ...b, build: 'heavy', style: 'brawler', stats: { power: 3, speed: 2, defense: 5, vitality: 5, agility: 2 }, passive: 'counterpunch', skills: [forge('barrier'), forge('mirror'), forge('bloom'), forge('comet')], ultimate: 'cataclysm' }),
  },
];

/** A Forge ability ref by id. */
export function forge(id: ForgeSkillId): MoveRef {
  return { char: 'forge', slot: FORGE_SKILL_IDS.indexOf(id) };
}

/** Full-look presets: cosmetics, colours and aura (keeps moves, stats and body). */
export const LOOKS: { id: string; name: string; make: (b: CustomFighterData) => CustomFighterData }[] = [
  { id: 'ninja', name: 'Shadow Ninja', make: (b) => ({ ...b, hairStyle: 'crop', facial: 'none', eyes: 'narrow', marking: 'none', primary: 0x2a2a34, secondary: 0x14101a, accent: 0xc8322a, glowTrim: false, headgear: 'none', hat: 'none', mask: 'ninja', shoulders: 'plain', back: 'scarf', hands: 'wraps', emblem: 'none', ears: 'none', tail: 'none', boots: 'sneakers', belt: 'sash', pattern: 'plain', aura: 'smoke', auraColor: 0x5a5a68, auraColor2: 0x14101a, auraSource: 'feet', auraGround: 'none', auraDensity: 0.5 }) },
  { id: 'knight', name: 'Holy Knight', make: (b) => ({ ...b, hairStyle: 'swept', mask: 'none', primary: 0xc8c8d0, secondary: 0x2a5ac8, accent: 0xffd23a, glowTrim: true, headgear: 'none', hat: 'helmet', shoulders: 'pads', back: 'cape', hands: 'gauntlets', emblem: 'cross', ears: 'none', tail: 'none', boots: 'armored', belt: 'belt', pattern: 'plain', aura: 'stars', auraColor: 0xfff07a, auraColor2: 0xffffff, auraSource: 'body', auraGround: 'ring', auraDensity: 0.5 }) },
  { id: 'wizard', name: 'Arch Wizard', make: (b) => ({ ...b, hairStyle: 'long', facial: 'beard', hair: 0xe8e4dc, mask: 'none', primary: 0x5a2aa0, secondary: 0x1c2a5a, accent: 0xffd23a, glowTrim: false, headgear: 'none', hat: 'wizard', shoulders: 'plain', back: 'cape', hands: 'rings', emblem: 'moon', ears: 'none', tail: 'none', boots: 'sneakers', belt: 'sash', pattern: 'plain', aura: 'runes', auraColor: 0xd49aff, auraColor2: 0x9fe0ff, auraSource: 'body', auraGround: 'circle', auraDensity: 0.6 }) },
  { id: 'rockstar', name: 'Rockstar', make: (b) => ({ ...b, hairStyle: 'mohawk', hair: 0xff5eff, mask: 'none', primary: 0x14101a, secondary: 0x2a2a34, accent: 0xff5eff, glowTrim: true, headgear: 'shades', hat: 'none', shoulders: 'spikes', back: 'none', hands: 'spiked', emblem: 'star', ears: 'none', tail: 'none', boots: 'combat', belt: 'belt', pattern: 'vest', aura: 'notes', auraColor: 0xff5eff, auraColor2: 0x3affd2, auraSource: 'body', auraGround: 'none', auraDensity: 0.6 }) },
  { id: 'champion', name: 'Champion', make: (b) => ({ ...b, hairStyle: 'crop', mask: 'none', primary: 0xc8322a, secondary: 0xf6f6f8, accent: 0xffd23a, glowTrim: false, headgear: 'none', hat: 'none', shoulders: 'plain', back: 'none', hands: 'mitts', emblem: 'none', ears: 'none', tail: 'none', boots: 'sneakers', belt: 'champion', pattern: 'stripes', aura: 'sparks', auraColor: 0xffd23a, auraColor2: 0xffffff, auraSource: 'hands', auraGround: 'burst', auraDensity: 0.5 }) },
  { id: 'demon', name: 'Demon Lord', make: (b) => ({ ...b, hairStyle: 'long', hair: 0x14101a, eyes: 'glow', eyeColor: 0xff3000, mask: 'none', primary: 0x8a1a1a, secondary: 0x14101a, accent: 0x14101a, glowTrim: true, headgear: 'horns', hat: 'none', shoulders: 'spikes', back: 'batwings', hands: 'claws', emblem: 'diamond', ears: 'elf', tail: 'devil', boots: 'armored', belt: 'none', pattern: 'chevron', aura: 'flames', auraColor: 0xff7a1a, auraColor2: 0x8a1a1a, auraSource: 'feet', auraGround: 'cracks', auraDensity: 0.6 }) },
  { id: 'angel', name: 'Seraph', make: (b) => ({ ...b, hairStyle: 'long', hair: 0xf0d27a, mask: 'none', primary: 0xf6f6f8, secondary: 0xe8c8a0, accent: 0xffd23a, glowTrim: true, headgear: 'none', hat: 'halo', shoulders: 'plain', back: 'feathers', hands: 'wraps', emblem: 'star', ears: 'none', tail: 'none', boots: 'sneakers', belt: 'sash', pattern: 'plain', aura: 'wisps', auraColor: 0xfff07a, auraColor2: 0xffffff, auraSource: 'body', auraGround: 'pool', auraDensity: 0.5 }) },
  { id: 'beast', name: 'Fox Spirit', make: (b) => ({ ...b, hairStyle: 'spiky', hair: 0xff7a1a, mask: 'kitsune', primary: 0xf6f6f8, secondary: 0xc8322a, accent: 0xff7a1a, glowTrim: false, headgear: 'none', hat: 'none', shoulders: 'fur', back: 'none', hands: 'claws', emblem: 'none', ears: 'fox', tail: 'fox', boots: 'sneakers', belt: 'sash', pattern: 'split', aura: 'leaves', auraColor: 0xff7a1a, auraColor2: 0xffd23a, auraSource: 'body', auraGround: 'none', auraDensity: 0.5 }) },
  { id: 'cyborg', name: 'Cyborg', make: (b) => ({ ...b, hairStyle: 'bald', mask: 'respirator', eyes: 'glow', eyeColor: 0x3affd2, primary: 0x5a5a68, secondary: 0x2a2a34, accent: 0x3affd2, glowTrim: true, headgear: 'visor', hat: 'none', shoulders: 'pads', back: 'jetpack', hands: 'gauntlets', emblem: 'circle', ears: 'none', tail: 'robot', boots: 'rocket', belt: 'utility', pattern: 'plain', aura: 'pixels', auraColor: 0x3affd2, auraColor2: 0x4a8aff, auraSource: 'body', auraGround: 'hex', auraDensity: 0.6 }) },
  { id: 'samurai', name: 'Wandering Samurai', make: (b) => ({ ...b, hairStyle: 'topknot', facial: 'stubble', mask: 'none', primary: 0x1c2a5a, secondary: 0x2a2a34, accent: 0xe8c8a0, glowTrim: false, headgear: 'none', hat: 'straw', shoulders: 'plain', back: 'sword', hands: 'wraps', emblem: 'none', ears: 'none', tail: 'none', boots: 'sneakers', belt: 'sash', pattern: 'vest', aura: 'petals', auraColor: 0xff9ad0, auraColor2: 0xffffff, auraSource: 'head', auraGround: 'none', auraDensity: 0.5 }) },
  { id: 'reaper', name: 'Grim Reaper', make: (b) => ({ ...b, hairStyle: 'bald', mask: 'skull', eyes: 'glow', eyeColor: 0x8a5aff, primary: 0x14101a, secondary: 0x14101a, accent: 0x5a2aa0, glowTrim: false, headgear: 'none', hat: 'hood', shoulders: 'plain', back: 'cape', hands: 'claws', emblem: 'none', ears: 'none', tail: 'none', boots: 'sneakers', belt: 'none', pattern: 'plain', aura: 'void', auraColor: 0x8a5aff, auraColor2: 0x14101a, auraSource: 'body', auraGround: 'pool', auraDensity: 0.6 }) },
  { id: 'clockwork', name: 'Clockwork Mage', make: (b) => ({ ...b, hairStyle: 'sidepart', hair: 0x6a4020, facial: 'mustache', mask: 'none', primary: 0x8a5a32, secondary: 0x5a3a24, accent: 0xd8b45a, glowTrim: false, headgear: 'monocle', hat: 'tophat', shoulders: 'pads', back: 'gear', hands: 'gloves', emblem: 'circle', ears: 'none', tail: 'none', boots: 'combat', belt: 'utility', pattern: 'vest', aura: 'orbs', auraColor: 0xffb030, auraColor2: 0xfff07a, auraSource: 'body', auraGround: 'ring', auraDensity: 0.4 }) },
];

// ---------------------------------------------------------------------------
// Sanitizing (also upgrades version-1 saves)
// ---------------------------------------------------------------------------
export function sanitizeFighter(raw: unknown, i: number): CustomFighterData {
  const d = defaultFighter(i);
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<CustomFighterData> & Record<string, unknown>;
  const oneOf = <T>(v: unknown, list: readonly T[], fb: T): T => (list.includes(v as T) ? (v as T) : fb);
  const ids = <T>(list: readonly (readonly [T, ...unknown[]])[]): T[] => list.map((x) => x[0]);
  const color = (v: unknown, fb: number) => (typeof v === 'number' && v >= 0 && v <= 0xffffff ? Math.floor(v) : fb);
  const text = (v: unknown, fb: string, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/[<>&"]/g, '').trim().slice(0, max) : fb);
  const unit = (v: unknown, lo = -1, fb = 0) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(1, Math.round(v * 10) / 10)) : fb);
  const move = (v: unknown, fb: MoveRef): MoveRef => {
    const m = v as MoveRef | undefined;
    return m && typeof m === 'object' && SKILL_POOL.some((p) => sameMove(p, m)) ? { char: m.char, slot: m.slot } : fb;
  };
  const skills = d.skills.map((fb, k) => move(r.skills?.[k], fb)) as CustomFighterData['skills'];
  for (let k = 1; k < 4; k++) {
    if (skills.slice(0, k).some((s) => sameMove(s, skills[k]))) skills[k] = SKILL_POOL.find((p) => !skills.some((s) => sameMove(s, p)))!;
  }
  // Stats: clamp each, then trim from the top until the budget holds.
  const rs = (r.stats ?? {}) as Partial<Record<StatId, unknown>>;
  const stats = Object.fromEntries(STATS.map(([id]) => [id, typeof rs[id] === 'number' ? Math.max(STAT_MIN, Math.min(STAT_MAX, Math.round(rs[id] as number))) : d.stats[id]])) as Record<StatId, number>;
  while (statTotal(stats) > STAT_BUDGET) {
    const top = STATS.map(([id]) => id).sort((a, b) => stats[b] - stats[a])[0];
    stats[top]--;
  }
  const rb = (r.body ?? {}) as Partial<BodyShape>;
  // Version 1 had a cape toggle instead of the back slot.
  const back = r.back ?? ((r as { cape?: boolean }).cape ? 'cape' : undefined);
  return {
    v: 3,
    name: text(r.name, d.name, 18),
    title: text(r.title, d.title, 22),
    element: oneOf(r.element, ELEMENT_CHOICES, d.element),
    build: oneOf(r.build, ids(BUILDS), d.build),
    body: { height: unit(rb.height), bulk: unit(rb.bulk), head: unit(rb.head), arms: unit(rb.arms), legs: unit(rb.legs) },
    style: oneOf(r.style, ids(STYLES), d.style),
    skin: color(r.skin, d.skin),
    hairStyle: oneOf(r.hairStyle, ids(HAIR_STYLES), d.hairStyle),
    hair: color(r.hair, d.hair),
    facial: oneOf(r.facial, ids(FACIAL), d.facial),
    eyes: oneOf(r.eyes, ids(EYES), d.eyes),
    eyeColor: color(r.eyeColor, d.eyeColor),
    marking: oneOf(r.marking, ids(MARKINGS), d.marking),
    markColor: color(r.markColor, d.markColor),
    primary: color(r.primary, d.primary),
    secondary: color(r.secondary, d.secondary),
    accent: color(r.accent, d.accent),
    glowTrim: !!r.glowTrim,
    headgear: oneOf(r.headgear, ids(HEADGEAR), d.headgear),
    hat: oneOf(r.hat, ids(HATS), d.hat),
    mask: oneOf(r.mask, ids(MASKS), d.mask),
    shoulders: oneOf(r.shoulders, ids(SHOULDERS), d.shoulders),
    back: oneOf(back, ids(BACKS), d.back),
    hands: oneOf(r.hands, ids(HANDS), d.hands),
    emblem: oneOf(r.emblem, ids(EMBLEMS), d.emblem),
    ears: oneOf(r.ears, ids(EARS), d.ears),
    tail: oneOf(r.tail, ids(TAILS), d.tail),
    boots: oneOf(r.boots, ids(BOOTS), d.boots),
    belt: oneOf(r.belt, ids(BELTS), d.belt),
    pattern: oneOf(r.pattern, ids(PATTERNS), d.pattern),
    aura: oneOf(r.aura, ids(AURAS), d.aura),
    auraColor: color(r.auraColor, d.auraColor),
    // Version 2 had one aura colour: keep it for both.
    auraColor2: color(r.auraColor2, color(r.auraColor, d.auraColor2)),
    auraDensity: unit(r.auraDensity, 0, d.auraDensity),
    auraSize: unit(r.auraSize),
    auraSpeed: unit(r.auraSpeed),
    auraSource: oneOf(r.auraSource, ids(AURA_SOURCES), d.auraSource),
    auraGround: oneOf(r.auraGround, ids(AURA_GROUNDS), d.auraGround),
    stats,
    passive: oneOf(r.passive, ids(PASSIVES), d.passive),
    skills,
    ultimate: oneOf(r.ultimate, ULT_POOL, d.ultimate),
  };
}

// ---------------------------------------------------------------------------
// Share codes: "EB3:" + base64 of the JSON (sanitized on import; older
// EB2 codes still load).
// ---------------------------------------------------------------------------
export function exportCode(d: CustomFighterData): string {
  const json = JSON.stringify(d);
  return 'EB3:' + btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code: string): CustomFighterData | null {
  const m = code.trim().match(/^EB[23]:([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  try {
    const json = decodeURIComponent(escape(atob(m[1])));
    return sanitizeFighter(JSON.parse(json), 0);
  } catch {
    return null;
  }
}
