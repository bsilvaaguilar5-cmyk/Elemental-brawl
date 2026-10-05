import type { Rig } from '../render/rig';
import type { Fighter } from '../combat/fighter';
import type { CharId, ElementId, HitSpec, MoveDef } from '../combat/types';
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
  awakening: AwakeningDef;
  /** Called every tick for passive visuals/effects. */
  onUpdate?(f: Fighter, dt: number): void;
  /** Called after this fighter lands a hit. */
  onHitDealt?(f: Fighter, target: Fighter, spec: HitSpec): void;
  /** Called when a fighter lands from the air. */
  onLand?(f: Fighter): void;
  ai: { preferredRange: number; style: 'rush' | 'control' | 'tank' | 'speed' | 'aerial' };
  /** Deliberately overpowered: player-only, never picked for bots at random. */
  overpowered?: boolean;
}
