import type * as THREE from 'three';
import type { ElementId } from '../render/vfx';
import type { AnimName } from '../render/anims';
import type { Fighter } from './fighter';

export type { ElementId };
/** Melee attack families. Counters catch everything except grabs; grabs ignore blocks. */
export type AttackType = 'STRIKE' | 'RUSH' | 'LAUNCHER' | 'GRAB' | 'FLURRY' | 'SLAM' | 'COUNTER' | 'BEAM' | 'PROJECTILE' | 'SHIELD';
export type StatusId = 'burn' | 'soaked' | 'cracked' | 'shocked' | 'chilled' | 'winded' | 'hexed' | 'rooted' | 'frostbite' | 'silenced' | 'grounded' | 'crystallized' | 'ionized';
/** The built-in roster. */
export type BaseCharId = 'vesta' | 'nerissa' | 'gorran' | 'juno' | 'tamsin' | 'halvard' | 'vesper' | 'briar' | 'paragon' | 'kaelen' | 'sora' | 'magnus' | 'zephyrine' | 'ferra' | 'calla' | 'mateo';
/** Player-made fighters from the Fighter Creator (three save slots). */
export type CustomCharId = 'custom1' | 'custom2' | 'custom3' | 'custom4' | 'custom5' | 'custom6' | 'custom7' | 'custom8';
export type CharId = BaseCharId | CustomCharId;
export type ReactionId = 'conduct' | 'thaw' | 'flare' | 'shatter';

export const ATTACK_TYPES: AttackType[] = ['STRIKE', 'RUSH', 'LAUNCHER', 'GRAB', 'FLURRY', 'SLAM', 'COUNTER', 'BEAM', 'PROJECTILE', 'SHIELD'];
/** What a counter stance catches: every attack except a grab. */
export const COUNTERABLE: AttackType[] = ['STRIKE', 'RUSH', 'LAUNCHER', 'FLURRY', 'SLAM', 'COUNTER', 'BEAM', 'PROJECTILE', 'SHIELD'];

export interface HitSpec {
  name: string;
  type: AttackType;
  element: ElementId | 'none';
  damage: number;
  knockback?: number;
  lift?: number;
  ragdoll?: boolean;
  ragdollTime?: number;
  hitstun?: number;
  hitstop?: number;
  status?: StatusId;
  statusTime?: number;
  /** Stacks added for stacking statuses (Burn, Frostbite). */
  stacks?: number;
  /** Knock the target toward the source instead of away. */
  pull?: boolean;
  /** Explicit knockback direction (horizontal). */
  dir?: THREE.Vector3;
  unblockable?: boolean;
  /** Shatters a block outright (heavy attacks, slams). */
  guardBreak?: boolean;
  noCounter?: boolean;
  armorPierce?: boolean;
  /** Strips super armor and interrupts an armored move (Resonant Strike, Rock Bottom). */
  breakArmor?: boolean;
  /** Sweeps low: low-profile moves cannot duck it. */
  low?: boolean;
  heavy?: boolean;
  isM1?: boolean;
  m1Index?: number;
  /** Extra stun applied on top of normal hitstun (e.g. Conduct, Bubble). */
  stunKind?: 'hit' | 'frozen' | 'trapped' | 'shock' | 'grabbed';
  noReaction?: boolean;
  /** Pop the target up but keep them in hitstun, floating this long (uppercut finisher). */
  airLaunch?: number;
  /** Drive the target into the floor: grounded targets bounce off a crater. */
  spike?: boolean;
  noMeter?: boolean;
  silent?: boolean;
}

export type HitResult = 'hit' | 'blocked' | 'countered' | 'ignored' | 'armored';

export type MovePhase = 'startup' | 'active' | 'endlag';

export interface ActiveMove {
  def: MoveDef;
  slot: string | null;
  t: number;
  phase: MovePhase;
  startup: number;
  active: number;
  endlag: number;
  hitSet: Set<Fighter>;
  data: Record<string, unknown>;
  /** Horizontal velocity imposed by the move (lunges, charges). */
  lunge: THREE.Vector3 | null;
  /** Keep vertical velocity from physics while lunging. */
  keepVy: boolean;
  queuedM1: boolean;
  connected: boolean;
}

export interface CounterInfo {
  beats: AttackType[];
}

export interface AiHint {
  min: number;
  max: number;
  /** How the bot should think about this move. */
  kind: 'melee' | 'ranged' | 'area' | 'mobility' | 'self';
  weight?: number;
  needsGround?: boolean;
}

export interface MoveDef {
  id: string;
  name: string;
  type: AttackType;
  desc: string;
  anim: AnimName;
  /** Frames at 60 fps. */
  startup: number;
  active: number;
  endlag: number;
  cooldown: number;
  damage?: number;
  moveMult?: number;
  canAir?: boolean;
  armor?: boolean;
  invuln?: boolean;
  /** Keep turning toward the aim direction during startup. */
  track?: boolean;
  counter?: CounterInfo;
  ai?: AiHint;
  isM1?: boolean;
  m1Index?: number;
  isUltimate?: boolean;
  /** Cannot be cancelled into dash/block (grabs, ultimates). */
  noCancel?: boolean;
  /** Extra availability check (e.g. limited air charges). */
  canUse?(f: Fighter): boolean;
  onStart?(f: Fighter, m: ActiveMove): void;
  onActiveStart?(f: Fighter, m: ActiveMove): void;
  onActive?(f: Fighter, m: ActiveMove, dt: number): void;
  onEndlagStart?(f: Fighter, m: ActiveMove): void;
  onUpdate?(f: Fighter, m: ActiveMove, dt: number): void;
  onEnd?(f: Fighter, m: ActiveMove): void;
  onCancel?(f: Fighter, m: ActiveMove): void;
  /** Called when this move (a counter) successfully catches an attack. */
  onCounter?(f: Fighter, attacker: Fighter, spec: HitSpec): void;
  /** Called after any hit of this move lands (variants add effects on top of a base move). */
  onHitTarget?(f: Fighter, target: Fighter, spec: HitSpec): void;
  /** Damage multiplier for every hit while this move runs (variants of a base move). */
  power?: number;
  /** Set on combo moves: the two skills that chain into it. */
  combo?: { from: string; to: string };
}
