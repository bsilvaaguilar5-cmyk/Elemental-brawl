// Fighter Creator data: what a player-made fighter is made of, the menus of
// looks, gear, passives and moves to choose from, share codes, and
// sanitizing anything loaded from disk (older saves are upgraded).
// Plain data only (no kits), so settings can import it.
import type { BaseCharId, CustomCharId, ElementId } from '../../combat/types';

export const CUSTOM_IDS: CustomCharId[] = ['custom1', 'custom2', 'custom3', 'custom4', 'custom5', 'custom6', 'custom7', 'custom8'];
export const SLOT_COUNT = CUSTOM_IDS.length;

export type BuildId = 'lean' | 'standard' | 'heavy';
export type StyleId = 'boxer' | 'kicker' | 'brawler' | 'martial' | 'capoeira' | 'wrestler';
export type HairId = 'crop' | 'swept' | 'spiky' | 'long' | 'bald' | 'mohawk' | 'ponytail' | 'afro' | 'buns' | 'topknot' | 'sidepart';
export type FacialId = 'none' | 'stubble' | 'beard' | 'mustache' | 'goatee';
export type EyeId = 'normal' | 'glow' | 'narrow';
export type MarkingId = 'none' | 'stripes' | 'scar' | 'warpaint' | 'freckles';
export type HeadgearId = 'none' | 'glasses' | 'shades' | 'visor' | 'horns' | 'headband' | 'eyepatch';
export type HatId = 'none' | 'cap' | 'beanie' | 'crown' | 'hood' | 'halo' | 'helmet' | 'bandana';
export type MaskId = 'none' | 'half' | 'ninja' | 'oni' | 'respirator';
export type ShoulderId = 'plain' | 'pads' | 'spikes' | 'crystals' | 'fur';
export type BackId = 'none' | 'cape' | 'scarf' | 'wings' | 'jetpack' | 'banner' | 'halo-ring';
export type HandsId = 'gloves' | 'wraps' | 'claws' | 'gauntlets' | 'spiked';
export type EmblemId = 'diamond' | 'star' | 'circle' | 'bolt' | 'cross' | 'none';
export type AuraId = 'none' | 'embers' | 'sparks' | 'swirl' | 'petals' | 'bubbles' | 'pixels' | 'stars';
export type PassiveId = 'vampiric' | 'thorns' | 'secondWind' | 'momentum' | 'glassCannon' | 'ironSkin' | 'comboMaster' | 'elementalEdge' | 'quickCharge' | 'skywalker' | 'adrenaline' | 'executioner';
export type StatId = 'power' | 'speed' | 'defense' | 'vitality' | 'agility';

/** A move borrowed from a roster fighter: its skill index (0-3) or 'ult'. */
export interface MoveRef {
  char: BaseCharId;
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
  v: 2;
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
  aura: AuraId;
  auraColor: number;
  /** Stat points, 1..5 each, at most STAT_BUDGET in total. */
  stats: Record<StatId, number>;
  passive: PassiveId;
  skills: [MoveRef, MoveRef, MoveRef, MoveRef];
  ultimate: BaseCharId;
}

export const STAT_BUDGET = 17;
export const STAT_MIN = 1;
export const STAT_MAX = 6;
export const STATS: [StatId, string, string][] = [
  ['power', 'Power', 'Damage dealt (±6% per point)'],
  ['speed', 'Speed', 'Run speed (±5% per point)'],
  ['defense', 'Defense', 'Damage taken (∓5% per point)'],
  ['vitality', 'Vitality', 'Max health (±8 per point)'],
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
  ['crown', 'Crown'],
  ['halo', 'Halo'],
];
export const MASKS: [MaskId, string][] = [
  ['none', 'None'],
  ['half', 'Half mask'],
  ['ninja', 'Ninja wrap'],
  ['respirator', 'Respirator'],
  ['oni', 'Oni mask'],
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
];
export const HANDS: [HandsId, string][] = [
  ['gloves', 'Gloves'],
  ['wraps', 'Hand wraps'],
  ['gauntlets', 'Gauntlets'],
  ['claws', 'Claws'],
  ['spiked', 'Spiked knuckles'],
];
export const EMBLEMS: [EmblemId, string][] = [
  ['diamond', 'Diamond'],
  ['star', 'Star'],
  ['circle', 'Circle'],
  ['bolt', 'Bolt'],
  ['cross', 'Cross'],
  ['none', 'None'],
];
export const AURAS: [AuraId, string][] = [
  ['none', 'None'],
  ['embers', 'Embers'],
  ['sparks', 'Sparks'],
  ['swirl', 'Swirl'],
  ['petals', 'Petals'],
  ['bubbles', 'Bubbles'],
  ['pixels', 'Pixels'],
  ['stars', 'Stardust'],
];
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
export type RandomPart = 'all' | 'look' | 'body' | 'moves' | 'stats';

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
    r.aura = pickId(AURAS);
    r.auraColor = pick(SWATCHES);
  }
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
    v: 2,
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
    aura: 'none',
    auraColor: 0xffffff,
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
  const unit = (v: unknown) => (typeof v === 'number' && isFinite(v) ? Math.max(-1, Math.min(1, Math.round(v * 10) / 10)) : 0);
  const move = (v: unknown, fb: MoveRef): MoveRef => {
    const m = v as MoveRef | undefined;
    return m && SKILL_POOL.some((p) => sameMove(p, m)) ? { char: m.char, slot: m.slot } : fb;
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
    v: 2,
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
    aura: oneOf(r.aura, ids(AURAS), d.aura),
    auraColor: color(r.auraColor, d.auraColor),
    stats,
    passive: oneOf(r.passive, ids(PASSIVES), d.passive),
    skills,
    ultimate: oneOf(r.ultimate, ULT_POOL, d.ultimate),
  };
}

// ---------------------------------------------------------------------------
// Share codes: "EB2:" + base64 of the JSON (sanitized on import).
// ---------------------------------------------------------------------------
export function exportCode(d: CustomFighterData): string {
  const json = JSON.stringify(d);
  return 'EB2:' + btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code: string): CustomFighterData | null {
  const m = code.trim().match(/^EB2:([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  try {
    const json = decodeURIComponent(escape(atob(m[1])));
    return sanitizeFighter(JSON.parse(json), 0);
  } catch {
    return null;
  }
}
