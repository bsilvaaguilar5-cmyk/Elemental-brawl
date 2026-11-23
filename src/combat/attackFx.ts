import * as THREE from 'three';
import type { AnimName } from '../render/anims';
import type { SlashKind } from '../render/fx2';
import { ELEMENT_COLORS } from '../render/vfx';
import type { Fighter } from './fighter';
import type { ActiveMove } from './types';

// ============================================================================
// Slash arcs: the swoosh each melee strike draws in the air, chosen from the
// strike's animation (direction of the swing), sized by how big the move is.
// ============================================================================

/** [kind, mirror (sweep the other way / chop down), tilt (radians), height offset (m)]. */
type SlashSpec = [SlashKind, boolean, number, number];

const SLASH: Partial<Record<AnimName, SlashSpec>> = {
  // Straight blows: a streak along the strike.
  jabL: ['thrust', false, 0, 0.1],
  jabR: ['thrust', false, 0, 0.1],
  dashPunch: ['thrust', false, 0, 0.1],
  palm: ['thrust', false, 0, 0.1],
  heavyPunch: ['thrust', false, 0, 0.1],
  corkscrew: ['thrust', false, 0, 0.1],
  kick: ['thrust', false, 0, -0.15],
  knee: ['thrust', false, 0, -0.1],
  dropKick: ['thrust', false, 0, -0.1],
  shoulder: ['thrust', false, 0, 0],
  divePunch: ['thrust', false, 0, 0],
  diveKick: ['thrust', false, 0, -0.2],
  drillKick: ['thrust', false, 0, -0.2],
  slideKick: ['thrust', false, 0, -0.7],
  // Horizontal swings.
  hook: ['h', false, 0.15, 0.15],
  backfist: ['h', true, -0.15, 0.15],
  clawSwipe: ['h', false, 0.35, 0.1],
  whip: ['h', true, 0.1, 0.1],
  raveL: ['h', false, 0.25, 0],
  raveR: ['h', true, -0.25, 0],
  sweep: ['h', false, 0, -0.75],
  // Full spins.
  spin: ['spin', false, 0, 0],
  spinKick: ['spin', false, 0.12, -0.05],
  tornadoKick: ['spin', false, -0.2, 0.1],
  butterflyKick: ['spin', true, 0.25, 0.05],
  helicopter: ['spin', false, 0, -0.65],
  cartwheelKick: ['v', true, 0.5, 0],
  // Rising arcs.
  uppercut: ['v', false, 0.12, 0],
  risingKnee: ['v', false, 0, -0.1],
  flipKick: ['v', false, 0, 0],
  moonsault: ['v', false, 0, 0.1],
  bicycleKick: ['v', false, 0, 0.2],
  scissorKick: ['v', false, 0, 0],
  vaultKick: ['v', false, 0, 0],
  handspring: ['v', false, 0, -0.2],
  // Chops down.
  axeKick: ['v', true, 0, 0.1],
  axeFlip: ['v', true, 0, 0.1],
  slam: ['v', true, 0, 0.2],
  slamDown: ['v', true, 0, 0.2],
  hammerFist: ['v', true, 0.1, 0.15],
  elbowDrop: ['v', true, 0, 0.1],
  stomp: ['v', true, 0, -0.3],
};

const NO_SLASH_TYPES = new Set(['BEAM', 'PROJECTILE', 'SHIELD', 'COUNTER', 'GRAB']);
const _c = new THREE.Vector3();
const _f = new THREE.Vector3();
const _a = new THREE.Vector3();

/** Draw the strike's slash as its active frames start. */
export function strikeSlash(f: Fighter, m: ActiveMove): void {
  const def = m.def;
  if (NO_SLASH_TYPES.has(def.type) || f.hidden) return;
  const anim = ((m.data.anim as AnimName | undefined) ?? def.anim) as AnimName;
  const spec = SLASH[anim];
  if (!spec) return;
  const [kind, mirror, tilt, dy] = spec;
  const ec = ELEMENT_COLORS[f.def.element];
  // Basic hits draw a quick, smaller, dimmer slash; finishers, heavies and abilities a big bright one.
  const light = def.isM1 && (def.m1Index ?? 0) < 3;
  const big = !light;
  const fwd = f.forward(_f);
  // Aim straight blows at an airborne or low target.
  const aim = _a.copy(fwd);
  const t = f.intent.target && f.intent.target.alive ? f.intent.target : null;
  if (kind === 'thrust' && t && t.pos.distanceTo(f.pos) < 4.5) aim.subVectors(t.chest(), f.chest(_c)).normalize();
  const center = f.chest(_c).addScaledVector(fwd, kind === 'thrust' ? 0.3 : 0.15);
  center.y += dy;
  const r = light ? 1.0 : def.isUltimate ? 1.8 : 1.35;
  f.match.vfx.slash(center, kind === 'thrust' ? aim : fwd, kind, r, light ? ec.main : ec.light, light ? ec.dark : ec.main, big ? 0.24 : 0.14, mirror, tilt);
}
