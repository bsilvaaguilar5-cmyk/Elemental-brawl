import type { Rig } from '../render/rig';
import type { Fighter } from '../combat/fighter';
import type { BaseCharId, CharId, ElementId, HitSpec, MoveDef } from '../combat/types';
import type { IconSlot } from '../ui/abilityIcons';
import type { CharacterNumbers } from '../config/characters';

export interface AwakeningDef {
  name: string;
  desc: string;
  /** Movement speed multiplier while awakened. */
  speedMult?: number;
  /** Super armor on every move while awakened. */
  armor?: boolean;
  damageTakenMult?: number;
  /** All hits apply Burn. */
  burnOnHit?: boolean;
  hover?: boolean;
  onStart?(f: Fighter): void;
  onUpdate?(f: Fighter, dt: number): void;
  onEnd?(f: Fighter): void;
}

/**
 * A fighter's unique resource meter (Heat, Tide, Grit...). Generic gain and
 * decay rules cover most of it; the optional hooks let a kit bend core
 * numbers (cooldown speed, damage, movement) from the current value.
 */
export interface ResourceDef {
  name: string;
  max: number;
  color: number;
  /** Show as discrete pips (charges) instead of a bar. */
  pips?: number;
  start?: number;
  /** Change per second once `delay` seconds pass without a gain (negative decays). */
  regen?: number;
  delay?: number;
  /** Gain per hit landed (any), extra per ability hit, per damage taken, per damage blocked. */
  onHit?: number;
  onAbilityHit?: number;
  onHurt?: number;
  onBlock?: number;
  /** Keep the meter between lives (default: reset on respawn). */
  persist?: boolean;
  cooldownRate?(f: Fighter): number;
  damageMult?(f: Fighter): number;
  damageTakenMult?(f: Fighter): number;
  speedMult?(f: Fighter): number;
  /** Burn tick speed for burns this fighter applied (Vesta's Overheat). */
  burnTickRate?(f: Fighter): number;
  /** HUD text instead of the plain value (stage names, current element...). */
  label?(f: Fighter): string;
  /** HUD bar color override (e.g. the current element). */
  barColor?(f: Fighter): number;
  update?(f: Fighter, dt: number): void;
  /** Called when the meter reaches max from below. */
  onFull?(f: Fighter): void;
  /** Clear kit state tied to the meter (called on respawn). */
  reset?(f: Fighter): void;
}

/**
 * Skill combination: using skill `from` and then skill `to` (during the first
 * one's recovery, or within a short window after it) unleashes `move`, a
 * special variant that takes the second skill's slot and cooldown.
 */
export interface ComboDef {
  from: string;
  to: string;
  move: MoveDef;
  /** Fighter (or the Forge) the combo belongs to; custom fighters inherit it with both moves. */
  owner: BaseCharId | 'forge';
}

export interface CharacterDef {
  id: CharId;
  name: string;
  title: string;
  element: ElementId;
  playstyle: string;
  blurb: string;
  /** Signature color used by UI, nameplates and VFX. */
  color: number;
  /** 1..5 ratings shown on character select. */
  ratings: { power: number; speed: number; range: number; defense: number; difficulty: number };
  numbers: CharacterNumbers;
  buildRig(alt: boolean): Rig;
  m1: MoveDef[];
  skills: MoveDef[];
  ultimate: MoveDef;
  /** Universal heavy attack and grab (built for everyone in the registry). */
  heavy?: MoveDef;
  grab?: MoveDef;
  /** Attack out of a slide (built for everyone in characters/shared). */
  slideKick?: MoveDef;
  /** Attack out of an air dash: a diving kick (built for everyone in the registry). */
  diveKick?: MoveDef;
  /** Heavy out of a ground dash (a launcher) and heavy in the air (a spike), built in the registry. */
  risingKnee?: MoveDef;
  hammerSpike?: MoveDef;
  /** Skill combinations (special variants unlocked by chaining two skills). */
  combos?: ComboDef[];
  awakening: AwakeningDef;
  /** Unique resource meter. */
  resource?: ResourceDef;
  /**
   * Barriers and soaks: called before damage. Return the damage left
   * (0 = fully absorbed, no knockback), 'dodge' to let the hit pass through,
   * or undefined to leave it alone.
   */
  absorbHit?(f: Fighter, attacker: Fighter, spec: HitSpec, dmg: number): number | 'dodge' | undefined;
  /** Called when this fighter is hit (before reactions), e.g. reflect or absorb logic. */
  onHurt?(f: Fighter, attacker: Fighter, spec: HitSpec, dmg: number): void;
  /** Called every tick for passive visuals/effects. */
  onUpdate?(f: Fighter, dt: number): void;
  /** Called after this fighter lands a hit. */
  onHitDealt?(f: Fighter, target: Fighter, spec: HitSpec): void;
  /** Called when this fighter blocks a hit. */
  onBlock?(f: Fighter, attacker: Fighter, spec: HitSpec): void;
  /** Dynamic damage multiplier (buffs, low-health passives). */
  dmgMult?(f: Fighter): number;
  /** Called when a fighter lands from the air. */
  onLand?(f: Fighter): void;
  ai: { preferredRange: number; style: 'rush' | 'control' | 'tank' | 'speed' | 'aerial' };
  /** Flat tuning from the Fighter Creator's stat points and passive. */
  mods?: { damageMult?: number; damageTakenMult?: number; meterGain?: number; airJumps?: number; statusTimeMult?: number };
  /** Extra run-speed multiplier (passives such as Momentum). */
  speedMult?(f: Fighter): number;
  /** Made in the Fighter Creator (player-only; never picked for bots). */
  custom?: boolean;
  /** Bumped when a custom fighter is edited, so cached portraits and icons refresh. */
  rev?: number;
  /** Custom fighters borrow each ability's icon from the fighter it came from (or the Forge, by move id). */
  iconFrom?: Partial<Record<IconSlot, { char: BaseCharId; slot: IconSlot } | { char: 'forge'; slot: string }>>;
  /** Deliberately overpowered: player-only, never picked for bots at random. */
  overpowered?: boolean;
}
