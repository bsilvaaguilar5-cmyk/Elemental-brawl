import { JOINTS, type JointName, type Pose, type Rig, type Vec3T } from './rig';
import { clamp, damp } from '../core/math';

// ============================================================================
// Animation library.
//
// Attacks are three-key clips: ANTICIPATION (end of startup), STRIKE (active)
// and FOLLOW-THROUGH (start of endlag), then a blend back to locomotion.
// Whole-body acrobatics (flips, cartwheels, spins, hops) ride on top of the
// pose so a fighter can tumble through full rotations without blending
// artefacts. Movement (dashes, double jump, slide, landing roll, escape) uses
// short timed clips built the same way.
// ============================================================================

export type AnimName =
  | 'jabL'
  | 'jabR'
  | 'hook'
  | 'kick'
  | 'uppercut'
  | 'dashPunch'
  | 'castForward'
  | 'castTwo'
  | 'castUp'
  | 'castDown'
  | 'stomp'
  | 'spin'
  | 'slam'
  | 'whip'
  | 'throw'
  | 'counter'
  | 'summon'
  | 'blink'
  | 'awaken'
  | 'airDash'
  | 'knee'
  | 'spinKick'
  | 'tornadoKick'
  | 'axeKick'
  | 'flipKick'
  | 'moonsault'
  | 'dropKick'
  | 'cartwheelKick'
  | 'risingKnee'
  | 'elbowDrop'
  | 'shoulder'
  | 'grab'
  | 'slamDown'
  | 'suplex'
  | 'heavyPunch'
  | 'sweep'
  | 'palm'
  | 'clawSwipe'
  | 'backfist'
  | 'hammerFist'
  | 'slideKick'
  | 'divePunch'
  | 'corkscrew'
  | 'butterflyKick'
  | 'raveL'
  | 'raveR'
  | 'scissorKick'
  | 'handspring'
  | 'bicycleKick'
  | 'helicopter'
  | 'cannonball'
  | 'diveKick'
  | 'drillKick'
  | 'axeFlip'
  | 'vaultKick';

export type ClipName = 'dashF' | 'dashB' | 'dashL' | 'dashR' | 'airDash' | 'doubleJump' | 'doubleJumpB' | 'doubleJumpL' | 'doubleJumpR' | 'slide' | 'landRoll' | 'land' | 'escape' | 'kipUp' | 'wallKick' | 'flipJump' | 'pursuit' | EmoteClip;
/** Emote clips (cosmetic, played from the emote key and after wins). */
export type EmoteClip = 'emWave' | 'emBow' | 'emFlex' | 'emCheer' | 'emSpin' | 'emBeckon' | 'emLaugh' | 'emSalute' | 'emFlip' | 'emShrug';

type Ease = (k: number) => number;
const ease = {
  linear: (k: number) => k,
  outCubic: (k: number) => 1 - Math.pow(1 - k, 3),
  outExpo: (k: number) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)),
  inOut: (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
  outBack: (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2),
} satisfies Record<string, Ease>;

/** Whole-body acrobatics, spread over part of a clip. */
interface Acro {
  /** Radians around the side axis (+ = forward flip). */
  flip?: number;
  /** Cartwheel radians (+ = toward the fighter's left). */
  roll?: number;
  /** Spin radians around the vertical axis. */
  twist?: number;
  /** Peak hip lift in meters (sine-shaped over the span). */
  hop?: number;
  /** Which part of the attack the acrobatics play over. */
  span?: 'startup' | 'active' | 'strike' | 'all';
  /** 'full' rotates all the way; 'pingpong' goes out and comes back (arches, leans). */
  shape?: 'full' | 'pingpong';
}

interface AttackAnim extends Acro {
  antic: Pose;
  strike: Pose;
  follow?: Pose;
}

const sym = (l: Vec3T): Vec3T => [l[0], -l[1], -l[2]];

function both(pose: Pose, shoulder: Vec3T, elbow: Vec3T): Pose {
  pose.shoulderL = shoulder;
  pose.shoulderR = sym(shoulder);
  pose.elbowL = elbow;
  pose.elbowR = sym(elbow);
  return pose;
}

const crouchLegs: Pose = { hipL: [-0.9, 0, 0.1], kneeL: [1.3, 0, 0], hipR: [-0.4, 0, -0.1], kneeR: [1.1, 0, 0], hipsY: -0.3 };
const lungeLegs: Pose = { hipL: [-1.0, 0, 0.05], kneeL: [0.9, 0, 0], hipR: [0.55, 0, -0.05], kneeR: [0.35, 0, 0], hipsY: -0.16 };
const tuck: Pose = { ...both({ spine: [0.6, 0, 0], neck: [0.4, 0, 0] }, [-1.3, 0, 0.3], [-2.2, 0, 0]), hipL: [-2.1, 0, 0.15], kneeL: [2.4, 0, 0], hipR: [-2.1, 0, -0.15], kneeR: [2.4, 0, 0] };
const TAU = Math.PI * 2;

export const ATTACK_ANIMS: Record<AnimName, AttackAnim> = {
  // ---- Punches -------------------------------------------------------------
  jabL: {
    antic: { shoulderL: [-1.0, 0, 0.25], elbowL: [-2.3, 0, 0], spine: [0.12, 0.55, 0], ...lungeLegs, hipsY: -0.1 },
    strike: { shoulderL: [-1.65, 0, -0.08], elbowL: [-0.05, 0, 0], spine: [0.22, -0.4, 0], shoulderR: [-0.8, 0, -0.3], elbowR: [-2.0, 0, 0], ...lungeLegs },
    follow: { shoulderL: [-1.35, 0, 0.05], elbowL: [-0.7, 0, 0], spine: [0.18, -0.25, 0], shoulderR: [-0.8, 0, -0.3], elbowR: [-2.0, 0, 0], ...lungeLegs, hipsY: -0.12 },
  },
  jabR: {
    antic: { shoulderR: [-1.0, 0, -0.25], elbowR: [-2.3, 0, 0], spine: [0.12, -0.55, 0], ...lungeLegs, hipsY: -0.1 },
    strike: { shoulderR: [-1.65, 0, 0.08], elbowR: [-0.05, 0, 0], spine: [0.22, 0.45, 0], shoulderL: [-0.8, 0, 0.3], elbowL: [-2.0, 0, 0], ...lungeLegs },
    follow: { shoulderR: [-1.35, 0, -0.05], elbowR: [-0.7, 0, 0], spine: [0.18, 0.3, 0], shoulderL: [-0.8, 0, 0.3], elbowL: [-2.0, 0, 0], ...lungeLegs, hipsY: -0.12 },
  },
  hook: {
    antic: { shoulderL: [-1.1, 0, 1.15], elbowL: [-1.5, 0, 0], spine: [0.1, 0.9, 0], ...crouchLegs, hipsY: -0.2 },
    strike: { shoulderL: [-1.5, 0, -0.4], elbowL: [-1.25, 0, 0], spine: [0.18, -0.85, 0], shoulderR: [-0.7, 0, -0.3], elbowR: [-2.0, 0, 0], ...lungeLegs },
    follow: { shoulderL: [-1.3, 0, -0.7], elbowL: [-1.4, 0, 0], spine: [0.2, -1.1, 0], shoulderR: [-0.7, 0, -0.3], elbowR: [-2.0, 0, 0], ...lungeLegs },
  },
  uppercut: {
    antic: { ...crouchLegs, hipsY: -0.32, spine: [0.5, -0.35, 0], shoulderR: [0.5, 0, -0.2], elbowR: [-1.7, 0, 0], shoulderL: [-0.9, 0, 0.4], elbowL: [-1.8, 0, 0] },
    strike: { spine: [-0.4, 0.35, 0], neck: [-0.3, 0, 0], shoulderR: [-3.05, 0, 0.1], elbowR: [-0.35, 0, 0], shoulderL: [-0.4, 0, 0.5], elbowL: [-1.6, 0, 0], hipL: [-0.5, 0, 0], kneeL: [0.8, 0, 0], hipR: [0.35, 0, 0], kneeR: [0.4, 0, 0] },
    follow: { spine: [-0.3, 0.2, 0], shoulderR: [-2.8, 0, 0.2], elbowR: [-0.5, 0, 0], shoulderL: [-0.3, 0, 0.5], elbowL: [-1.4, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.6, 0, 0] },
    hop: 0.45,
    span: 'strike',
  },
  dashPunch: {
    antic: { spine: [0.35, 0.6, 0], shoulderR: [0.4, 0, -0.2], elbowR: [-1.9, 0, 0], shoulderL: [-1.0, 0, 0.3], elbowL: [-1.6, 0, 0], ...crouchLegs, hipsY: -0.25 },
    strike: { spine: [0.6, -0.25, 0], shoulderR: [-1.6, 0, 0.05], elbowR: [0, 0, 0], shoulderL: [0.6, 0, 0.3], elbowL: [-0.5, 0, 0], hipL: [-1.1, 0, 0], kneeL: [0.9, 0, 0], hipR: [0.75, 0, 0], kneeR: [0.3, 0, 0], hipsY: -0.14 },
    follow: { spine: [0.45, -0.1, 0], shoulderR: [-1.4, 0, 0.1], elbowR: [-0.5, 0, 0], shoulderL: [0.3, 0, 0.3], elbowL: [-0.8, 0, 0], ...lungeLegs },
  },
  divePunch: {
    antic: { ...tuck, shoulderR: [0.6, 0, -0.3], elbowR: [-2.0, 0, 0] },
    strike: { hips: [1.1, 0, 0], spine: [0.15, 0, 0], neck: [-0.8, 0, 0], shoulderR: [-3.0, 0, 0.1], elbowR: [-0.05, 0, 0], shoulderL: [0.6, 0, 0.3], elbowL: [-0.3, 0, 0], hipL: [0.2, 0, 0.1], hipR: [0.3, 0, -0.1], kneeL: [0.3, 0, 0], kneeR: [0.6, 0, 0] },
    follow: { hips: [0.6, 0, 0], spine: [0.2, 0, 0], shoulderR: [-2.0, 0, 0.1], elbowR: [-0.4, 0, 0], ...lungeLegs },
  },
  heavyPunch: {
    antic: { spine: [0.1, -1.0, 0], shoulderR: [0.95, 0, -0.45], elbowR: [-1.9, 0, 0], shoulderL: [-1.3, 0, 0.6], elbowL: [-0.6, 0, 0], ...crouchLegs, hipsY: -0.32 },
    strike: { spine: [0.42, 0.75, 0], neck: [0.1, -0.3, 0], shoulderR: [-1.62, 0, 0.1], elbowR: [0, 0, 0], shoulderL: [0.7, 0, 0.5], elbowL: [-1.2, 0, 0], hipL: [-1.2, 0, 0.05], kneeL: [0.9, 0, 0], hipR: [0.8, 0, -0.05], kneeR: [0.2, 0, 0], hipsY: -0.2 },
    follow: { spine: [0.5, 1.0, 0], shoulderR: [-1.3, 0, 0.5], elbowR: [-0.3, 0, 0], shoulderL: [0.6, 0, 0.5], elbowL: [-1.3, 0, 0], ...lungeLegs, hipsY: -0.22 },
  },
  backfist: {
    antic: { spine: [0.1, 0.9, 0], shoulderR: [-1.3, 0, 1.2], elbowR: [-2.3, 0, 0], shoulderL: [-0.8, 0, 0.4], elbowL: [-1.8, 0, 0], ...crouchLegs, hipsY: -0.2 },
    strike: { spine: [0.1, -0.5, 0], shoulderR: [-1.5, 0, -1.35], elbowR: [-0.15, 0, 0], shoulderL: [-0.7, 0, 0.4], elbowL: [-1.8, 0, 0], ...lungeLegs },
    twist: TAU,
    span: 'active',
  },
  palm: {
    antic: both({ spine: [-0.1, 0, 0], ...crouchLegs, hipsY: -0.28 }, [0.3, 0, 0.3], [-2.0, 0, 0]),
    strike: both({ spine: [0.35, 0, 0], ...lungeLegs }, [-1.55, 0, -0.18], [-0.05, 0, 0]),
    follow: both({ spine: [0.3, 0, 0], ...lungeLegs }, [-1.4, 0, -0.1], [-0.4, 0, 0]),
  },
  clawSwipe: {
    antic: { spine: [-0.1, 0.7, 0.15], shoulderR: [-2.7, 0, -0.9], elbowR: [-0.5, 0, 0], shoulderL: [-0.6, 0, 0.6], elbowL: [-1.4, 0, 0], ...crouchLegs, hipsY: -0.18 },
    strike: { spine: [0.45, -0.6, -0.2], shoulderR: [-0.7, 0, 0.7], elbowR: [-0.2, 0, 0], shoulderL: [-0.3, 0, 0.6], elbowL: [-1.6, 0, 0], ...lungeLegs },
    follow: { spine: [0.4, -0.8, -0.2], shoulderR: [-0.4, 0, 0.9], elbowR: [-0.4, 0, 0], ...lungeLegs },
  },
  hammerFist: {
    antic: both({ spine: [-0.45, 0, 0], neck: [-0.3, 0, 0], hipsY: 0.05 }, [-3.05, 0, 0.15], [-1.0, 0, 0]),
    strike: both({ ...crouchLegs, spine: [0.85, 0, 0], hipsY: -0.4 }, [-1.0, 0, -0.1], [-0.2, 0, 0]),
    follow: both({ ...crouchLegs, spine: [0.75, 0, 0], hipsY: -0.38 }, [-0.8, 0, 0], [-0.3, 0, 0]),
    hop: 0.35,
    span: 'startup',
  },
  // ---- Kicks ---------------------------------------------------------------
  kick: {
    antic: { hipR: [-1.4, 0, 0], kneeR: [2.0, 0, 0], spine: [-0.1, 0.3, 0], hipsY: -0.05, shoulderL: [-0.7, 0, 0.6], shoulderR: [-0.2, 0, -0.7] },
    strike: { hipR: [-1.8, 0, -0.1], kneeR: [0.05, 0, 0], footR: [-0.4, 0, 0], spine: [-0.45, 0.35, 0], shoulderL: [-0.6, 0, 0.8], shoulderR: [0.4, 0, -0.8], hipL: [0.15, 0, 0], kneeL: [0.25, 0, 0] },
    follow: { hipR: [-1.2, 0, -0.1], kneeR: [1.4, 0, 0], spine: [-0.2, 0.3, 0], shoulderL: [-0.6, 0, 0.6], shoulderR: [0.2, 0, -0.6] },
  },
  knee: {
    antic: { hipL: [-0.6, 0, 0], kneeL: [1.6, 0, 0], shoulderL: [-1.5, 0, 0.4], shoulderR: [-1.5, 0, -0.4], elbowL: [-1.5, 0, 0], elbowR: [-1.5, 0, 0], spine: [0.2, 0, 0] },
    strike: { hipL: [-2.0, 0, 0], kneeL: [2.3, 0, 0], spine: [0.4, 0, 0], shoulderL: [-1.0, 0, -0.2], shoulderR: [-1.0, 0, 0.2], elbowL: [-1.2, 0, 0], elbowR: [-1.2, 0, 0], hipsY: 0.1 },
    follow: { hipL: [-1.2, 0, 0], kneeL: [1.8, 0, 0], spine: [0.3, 0, 0], shoulderL: [-1.0, 0, 0], shoulderR: [-1.0, 0, 0], elbowL: [-1.3, 0, 0], elbowR: [-1.3, 0, 0] },
    hop: 0.25,
    span: 'strike',
  },
  spinKick: {
    antic: { spine: [0.15, 1.0, 0], hipR: [-0.5, 0, 0], kneeR: [1.4, 0, 0], ...both({}, [-1.0, 0, 0.4], [-1.9, 0, 0]), hipsY: -0.25, hipL: [-0.6, 0, 0], kneeL: [1.0, 0, 0] },
    strike: { spine: [-0.35, -0.2, 0.55], hipR: [-0.3, 0, -1.55], kneeR: [0.1, 0, 0], footR: [-0.3, 0, 0], hipL: [0.1, 0, 0.1], kneeL: [0.3, 0, 0], shoulderL: [-0.5, 0, 1.2], shoulderR: [-0.2, 0, -0.5], elbowL: [-0.6, 0, 0] },
    follow: { spine: [-0.2, 0, 0.3], hipR: [-0.4, 0, -0.8], kneeR: [0.9, 0, 0], shoulderL: [-0.5, 0, 0.9], shoulderR: [-0.3, 0, -0.5] },
    twist: TAU,
    hop: 0.3,
    span: 'active',
  },
  tornadoKick: {
    antic: { ...crouchLegs, spine: [0.3, 1.1, 0], ...both({}, [-0.5, 0, 0.8], [-1.6, 0, 0]), hipsY: -0.38 },
    strike: { spine: [-0.4, 0, 0.5], hipR: [-0.2, 0, -1.7], kneeR: [0.05, 0, 0], hipL: [-1.6, 0, 0.3], kneeL: [2.2, 0, 0], shoulderL: [-0.4, 0, 1.4], shoulderR: [-0.4, 0, -1.4], elbowL: [-0.3, 0, 0], elbowR: [-0.3, 0, 0] },
    follow: { spine: [0.2, 0, 0.2], ...lungeLegs, shoulderL: [-0.6, 0, 0.8], shoulderR: [-0.6, 0, -0.8] },
    twist: TAU,
    hop: 0.75,
    span: 'all',
  },
  axeKick: {
    antic: { hipR: [-2.75, 0, -0.1], kneeR: [0.1, 0, 0], hipL: [0.2, 0, 0], kneeL: [0.25, 0, 0], spine: [-0.35, 0, 0], neck: [0.2, 0, 0], ...both({}, [-0.6, 0, 1.2], [-0.4, 0, 0]) },
    strike: { hipR: [-0.35, 0, 0], kneeR: [0.2, 0, 0], hipL: [0.6, 0, 0], kneeL: [1.1, 0, 0], spine: [0.65, 0, 0], ...both({}, [0.3, 0, 0.6], [-0.4, 0, 0]), hipsY: -0.22 },
    follow: { hipR: [-0.6, 0, 0], kneeR: [0.6, 0, 0], hipL: [0.4, 0, 0], kneeL: [0.9, 0, 0], spine: [0.5, 0, 0], ...both({}, [0, 0, 0.5], [-0.6, 0, 0]), hipsY: -0.25 },
    hop: 0.55,
    span: 'startup',
  },
  flipKick: {
    antic: { ...crouchLegs, ...both({ spine: [0.4, 0, 0] }, [0.6, 0, 0.3], [-0.8, 0, 0]), hipsY: -0.4 },
    strike: { ...tuck, hipR: [-1.6, 0, -0.1], kneeR: [0.1, 0, 0] },
    follow: { spine: [0.5, 0, 0], ...both({}, [-0.5, 0, 0.7], [-0.8, 0, 0]), hipR: [-0.6, 0, 0], kneeR: [0.4, 0, 0], hipL: [0.3, 0, 0], kneeL: [0.9, 0, 0], hipsY: -0.2 },
    flip: TAU,
    hop: 0.95,
    span: 'strike',
  },
  moonsault: {
    antic: { ...crouchLegs, ...both({ spine: [0.35, 0, 0] }, [0.8, 0, 0.3], [-0.6, 0, 0]), hipsY: -0.42 },
    strike: { spine: [-0.5, 0, 0], neck: [-0.5, 0, 0], hipR: [-2.5, 0, -0.1], kneeR: [0.1, 0, 0], hipL: [0.2, 0, 0.1], kneeL: [0.6, 0, 0], ...both({}, [0.9, 0, 0.6], [-0.3, 0, 0]) },
    follow: { ...tuck },
    flip: -TAU,
    hop: 1.1,
    span: 'strike',
  },
  dropKick: {
    antic: { ...tuck, hipsY: -0.1 },
    strike: { hips: [-1.15, 0, 0], spine: [0.25, 0, 0], neck: [0.5, 0, 0], hipL: [-0.45, 0, 0.12], hipR: [-0.45, 0, -0.12], kneeL: [0.05, 0, 0], kneeR: [0.05, 0, 0], footL: [-0.5, 0, 0], footR: [-0.5, 0, 0], ...both({}, [0.9, 0, 0.5], [-0.3, 0, 0]) },
    follow: { hips: [-0.6, 0, 0], spine: [0.2, 0, 0], ...tuck },
    hop: 0.75,
    span: 'strike',
  },
  cartwheelKick: {
    antic: { ...crouchLegs, ...both({ spine: [0.2, 0, 0.3] }, [-2.6, 0, 0.6], [-0.2, 0, 0]), hipsY: -0.3 },
    strike: { ...both({ spine: [0, 0, 0] }, [-3.0, 0, 0.35], [-0.1, 0, 0]), hipL: [-0.1, 0, 1.15], hipR: [-0.1, 0, -1.15], kneeL: [0.05, 0, 0], kneeR: [0.05, 0, 0] },
    follow: { ...both({ spine: [0.2, 0, 0] }, [-0.8, 0, 0.8], [-0.5, 0, 0]), ...lungeLegs },
    roll: TAU,
    hop: 0.7,
    span: 'strike',
  },
  risingKnee: {
    antic: { ...crouchLegs, ...both({ spine: [0.3, 0, 0] }, [-1.5, 0, 0.3], [-1.6, 0, 0]), hipsY: -0.38 },
    strike: { hipR: [-2.15, 0, 0], kneeR: [2.4, 0, 0], hipL: [0.35, 0, 0], kneeL: [0.4, 0, 0], spine: [-0.15, 0, 0], neck: [-0.3, 0, 0], ...both({}, [0.6, 0, 0.3], [-1.0, 0, 0]) },
    follow: { hipR: [-1.4, 0, 0], kneeR: [1.9, 0, 0], spine: [0.1, 0, 0], ...both({}, [-0.6, 0, 0.5], [-1.2, 0, 0]) },
    hop: 0.95,
    span: 'strike',
  },
  sweep: {
    antic: { ...crouchLegs, hipsY: -0.5, spine: [0.5, 0.8, 0], ...both({}, [-0.9, 0, 0.3], [-0.6, 0, 0]) },
    strike: { hipsY: -0.62, spine: [0.55, 0, 0.2], hipR: [-0.25, 0, -1.45], kneeR: [0.05, 0, 0], hipL: [-1.4, 0, 0.2], kneeL: [2.2, 0, 0], ...both({}, [-0.9, 0, 0.5], [-0.2, 0, 0]) },
    follow: { ...crouchLegs, hipsY: -0.45, spine: [0.45, 0, 0], ...both({}, [-0.7, 0, 0.4], [-0.6, 0, 0]) },
    twist: TAU,
    span: 'active',
  },
  slideKick: {
    antic: { hips: [-0.6, 0, 0], hipL: [-1.3, 0, 0], kneeL: [0.1, 0, 0], hipR: [-0.5, 0, 0], kneeR: [1.7, 0, 0], ...both({ spine: [0.3, 0, 0] }, [0.4, 0, 0.6], [-0.4, 0, 0]), hipsY: -0.55 },
    strike: { hips: [-0.75, 0, 0], hipL: [-1.75, 0, 0], kneeL: [0.05, 0, 0], footL: [-0.4, 0, 0], hipR: [-0.5, 0, 0], kneeR: [1.8, 0, 0], ...both({ spine: [0.35, 0, 0] }, [0.6, 0, 0.8], [-0.3, 0, 0]), hipsY: -0.6 },
    follow: { ...crouchLegs, hipsY: -0.4, spine: [0.3, 0, 0] },
  },
  // ---- Bodies, grabs and slams --------------------------------------------
  elbowDrop: {
    antic: { ...tuck, shoulderR: [-2.8, 0, -0.6], elbowR: [-2.4, 0, 0], hipsY: 0 },
    strike: { ...crouchLegs, spine: [0.95, 0, 0.2], shoulderR: [-0.3, 0, -1.3], elbowR: [-2.5, 0, 0], shoulderL: [0.3, 0, 0.6], elbowL: [-0.6, 0, 0], hipsY: -0.48 },
    follow: { ...crouchLegs, spine: [0.7, 0, 0], hipsY: -0.4, shoulderR: [-0.6, 0, -0.9], elbowR: [-2.0, 0, 0] },
    hop: 0.7,
    span: 'startup',
  },
  shoulder: {
    antic: { spine: [0.35, 0.9, 0], shoulderL: [-0.4, 0, 0.2], elbowL: [-2.2, 0, 0], shoulderR: [0.5, 0, -0.4], elbowR: [-1.4, 0, 0], ...crouchLegs, hipsY: -0.28 },
    strike: { spine: [0.6, 1.15, 0], neck: [-0.4, -0.6, 0], shoulderL: [-0.2, 0, 0.1], elbowL: [-2.4, 0, 0], shoulderR: [0.7, 0, -0.5], elbowR: [-1.2, 0, 0], hipL: [-1.2, 0, 0], kneeL: [1.0, 0, 0], hipR: [0.8, 0, 0], kneeR: [0.4, 0, 0], hipsY: -0.2 },
    follow: { spine: [0.45, 0.8, 0], shoulderL: [-0.3, 0, 0.2], elbowL: [-2.2, 0, 0], ...lungeLegs },
  },
  grab: {
    antic: both({ spine: [0.25, 0, 0], ...lungeLegs }, [-1.35, 0, 0.75], [-0.4, 0, 0]),
    strike: both({ spine: [0.4, 0, 0], ...lungeLegs }, [-1.5, 0, -0.12], [-0.7, 0, 0]),
    follow: both({ spine: [0.2, 0, 0], ...crouchLegs, hipsY: -0.2 }, [-1.3, 0, -0.1], [-1.0, 0, 0]),
  },
  slamDown: {
    antic: both({ spine: [-0.55, 0, 0], neck: [-0.4, 0, 0], hipsY: 0.05 }, [-3.05, 0, 0.12], [-0.4, 0, 0]),
    strike: both({ ...crouchLegs, spine: [1.0, 0, 0], hipsY: -0.45 }, [-0.55, 0, -0.1], [-0.2, 0, 0]),
    follow: both({ ...crouchLegs, spine: [0.8, 0, 0], hipsY: -0.4 }, [-0.4, 0, 0.1], [-0.4, 0, 0]),
    hop: 0.6,
    span: 'startup',
  },
  suplex: {
    antic: both({ ...crouchLegs, spine: [0.4, 0, 0], hipsY: -0.3 }, [-1.3, 0, -0.2], [-1.2, 0, 0]),
    strike: both({ spine: [-0.9, 0, 0], neck: [-0.8, 0, 0], hipL: [0.2, 0, 0], hipR: [0.2, 0, 0], kneeL: [0.4, 0, 0], kneeR: [0.4, 0, 0] }, [-2.9, 0, 0.1], [-0.6, 0, 0]),
    follow: both({ ...crouchLegs, spine: [0.3, 0, 0], hipsY: -0.3 }, [-0.8, 0, 0.3], [-0.8, 0, 0]),
    flip: -2.1,
    hop: 0.4,
    span: 'active',
    shape: 'pingpong',
  },
  // ---- Kept from the original set ------------------------------------------
  castForward: {
    antic: { shoulderR: [-0.6, 0, -0.6], elbowR: [-2.0, 0, 0], spine: [0, -0.5, 0] },
    strike: { shoulderR: [-1.57, 0, 0.12], elbowR: [-0.05, 0, 0], spine: [0.1, 0.45, 0], shoulderL: [-0.5, 0, 0.4], elbowL: [-1.2, 0, 0], ...lungeLegs },
  },
  castTwo: {
    antic: both({ spine: [-0.15, 0, 0], hipsY: -0.08 }, [-0.6, 0, 0.2], [-2.2, 0, 0]),
    strike: both({ spine: [0.25, 0, 0], ...lungeLegs }, [-1.5, 0, -0.15], [-0.1, 0, 0]),
  },
  castUp: {
    antic: both({ ...crouchLegs, hipsY: -0.25 }, [-0.3, 0, 0.3], [-1.5, 0, 0]),
    strike: both({ spine: [-0.3, 0, 0], neck: [-0.45, 0, 0] }, [-3.0, 0, 0.35], [-0.2, 0, 0]),
    hop: 0.2,
    span: 'strike',
  },
  castDown: {
    antic: both({ spine: [-0.3, 0, 0] }, [-2.9, 0, 0.3], [-0.4, 0, 0]),
    strike: both({ ...crouchLegs, spine: [0.75, 0, 0], hipsY: -0.38 }, [-0.9, 0, 0.15], [-0.2, 0, 0]),
  },
  stomp: {
    antic: both({ hipL: [-1.7, 0, 0], kneeL: [1.6, 0, 0], spine: [-0.15, 0, 0], hipsY: 0.05 }, [-0.3, 0, 0.9], [-0.8, 0, 0]),
    strike: both({ hipL: [-0.3, 0, 0], kneeL: [0.5, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.6, 0, 0], hipsY: -0.28, spine: [0.35, 0, 0] }, [-0.5, 0, 1.0], [-1.0, 0, 0]),
  },
  spin: {
    antic: both({ spine: [0, 0.9, 0], ...crouchLegs, hipsY: -0.2 }, [-1.4, 0, 1.2], [-0.2, 0, 0]),
    strike: both({ spine: [0.1, 0, 0] }, [-1.5, 0, 1.35], [-0.1, 0, 0]),
    twist: TAU,
    hop: 0.15,
    span: 'active',
  },
  slam: {
    antic: both({ spine: [-0.4, 0, 0] }, [-3.05, 0, 0.2], [-1.2, 0, 0]),
    strike: both({ ...crouchLegs, spine: [0.7, 0, 0], hipsY: -0.32 }, [-1.2, 0, -0.1], [-0.2, 0, 0]),
    follow: both({ ...crouchLegs, spine: [0.6, 0, 0], hipsY: -0.3 }, [-1.0, 0, 0], [-0.3, 0, 0]),
  },
  whip: {
    antic: { shoulderR: [-1.4, 0, 0.95], elbowR: [-0.8, 0, 0], spine: [0, 0.8, 0], ...crouchLegs, hipsY: -0.15 },
    strike: { shoulderR: [-1.5, 0, -1.35], elbowR: [-0.1, 0, 0], spine: [0.15, -0.8, 0], shoulderL: [-0.6, 0, 0.5], elbowL: [-1.4, 0, 0], ...lungeLegs },
    follow: { shoulderR: [-1.2, 0, -1.6], elbowR: [-0.3, 0, 0], spine: [0.2, -1.0, 0], ...lungeLegs },
  },
  throw: {
    antic: both({ spine: [-0.45, 0, 0], hipsY: -0.05 }, [-2.9, 0, 0.3], [-1.4, 0, 0]),
    strike: both({ spine: [0.55, 0, 0], hipsY: -0.12, hipL: [-0.8, 0, 0], kneeL: [0.8, 0, 0], hipR: [0.5, 0, 0] }, [-1.3, 0, 0.1], [-0.2, 0, 0]),
  },
  counter: {
    antic: both({ spine: [0.05, 0, 0], hipsY: -0.2, hipL: [-0.5, 0, 0], kneeL: [0.8, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.6, 0, 0] }, [-1.2, 0, -0.5], [-1.6, 0, 0]),
    strike: both({ spine: [0.1, 0, 0], hipsY: -0.22, hipL: [-0.5, 0, 0], kneeL: [0.9, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.7, 0, 0] }, [-1.3, 0, -0.6], [-1.7, 0, 0]),
  },
  summon: {
    antic: both({ spine: [0.3, 0, 0], hipsY: -0.15 }, [-0.4, 0, 0.4], [-1.8, 0, 0]),
    strike: both({ spine: [-0.3, 0, 0], neck: [-0.5, 0, 0] }, [-1.0, 0, 1.3], [-0.3, 0, 0]),
  },
  blink: {
    antic: both({ spine: [0.5, 0, 0], hipsY: -0.14 }, [0.6, 0, 0.3], [-0.4, 0, 0]),
    strike: both({ spine: [0.3, 0, 0], hipsY: -0.06 }, [0.4, 0, 0.2], [-0.3, 0, 0]),
  },
  airDash: {
    antic: both({ spine: [0.6, 0, 0], hipL: [-0.9, 0, 0], kneeL: [1.2, 0, 0], hipR: [0.4, 0, 0], kneeR: [0.6, 0, 0] }, [0.9, 0, 0.3], [-0.3, 0, 0]),
    strike: both({ spine: [0.7, 0, 0], hipL: [-0.9, 0, 0], kneeL: [1.2, 0, 0], hipR: [0.4, 0, 0], kneeR: [0.6, 0, 0] }, [1.0, 0, 0.3], [-0.2, 0, 0]),
  },
  // ---- Acrobatics (v1.9) -----------------------------------------------------
  /** Flying punch in a full barrel roll. */
  corkscrew: {
    antic: { spine: [0.4, 0.7, 0], shoulderR: [0.5, 0, -0.2], elbowR: [-2.0, 0, 0], shoulderL: [-1.1, 0, 0.4], elbowL: [-1.5, 0, 0], ...crouchLegs, hipsY: -0.28 },
    strike: { hips: [0.9, 0, 0], spine: [0.2, 0, 0], neck: [-0.7, 0, 0], shoulderR: [-3.0, 0, 0.05], elbowR: [0, 0, 0], shoulderL: [0.5, 0, 0.35], elbowL: [-0.3, 0, 0], hipL: [0.25, 0, 0.12], kneeL: [0.4, 0, 0], hipR: [0.1, 0, -0.12], kneeR: [0.2, 0, 0] },
    follow: { spine: [0.5, -0.1, 0], shoulderR: [-1.5, 0, 0.1], elbowR: [-0.4, 0, 0], ...lungeLegs },
    roll: TAU,
    hop: 0.2,
    span: 'active',
  },
  /** Body flat to the floor, legs scissoring through a horizontal spin. */
  butterflyKick: {
    antic: { ...crouchLegs, spine: [0.55, 1.1, 0], ...both({}, [-0.4, 0, 1.3], [-0.3, 0, 0]), hipsY: -0.42 },
    strike: { hips: [1.3, 0, 0], spine: [0.1, 0, 0], neck: [-0.9, 0, 0], ...both({}, [-1.5, 0, 1.45], [-0.1, 0, 0]), hipL: [0.7, 0, 0.35], kneeL: [0.05, 0, 0], hipR: [-0.9, 0, -0.35], kneeR: [0.05, 0, 0] },
    follow: { ...crouchLegs, spine: [0.35, 0, 0], ...both({}, [-0.6, 0, 0.9], [-0.6, 0, 0]), hipsY: -0.3 },
    twist: TAU,
    hop: 0.85,
    span: 'active',
  },
  /** Mid-air spinning kick flurry (alternates with raveR; both share the spin). */
  raveL: {
    antic: { ...tuck, hipL: [-1.7, 0, 0.1], kneeL: [0.1, 0, 0] },
    strike: { spine: [-0.2, 0, 0.3], hipL: [-1.6, 0, 0.4], kneeL: [0.05, 0, 0], hipR: [-0.6, 0, -0.2], kneeR: [1.6, 0, 0], ...both({}, [-0.6, 0, 1.3], [-0.3, 0, 0]) },
    follow: { ...tuck },
    twist: TAU * 2,
    hop: 0.55,
    span: 'all',
  },
  raveR: {
    antic: { ...tuck, hipR: [-1.7, 0, -0.1], kneeR: [0.1, 0, 0] },
    strike: { spine: [-0.2, 0, -0.3], hipR: [-1.6, 0, -0.4], kneeR: [0.05, 0, 0], hipL: [-0.6, 0, 0.2], kneeL: [1.6, 0, 0], ...both({}, [-0.6, 0, 1.3], [-0.3, 0, 0]) },
    follow: { ...tuck },
    twist: TAU * 2,
    hop: 0.55,
    span: 'all',
  },
  /** Front flip with the legs split front and back like scissors. */
  scissorKick: {
    antic: { ...crouchLegs, ...both({ spine: [0.45, 0, 0] }, [0.7, 0, 0.4], [-0.6, 0, 0]), hipsY: -0.42 },
    strike: { spine: [0.1, 0, 0], hipL: [-1.75, 0, 0.1], kneeL: [0.05, 0, 0], hipR: [1.0, 0, -0.1], kneeR: [0.1, 0, 0], ...both({}, [-0.5, 0, 1.2], [-0.3, 0, 0]) },
    follow: { ...lungeLegs, spine: [0.4, 0, 0], ...both({}, [-0.6, 0, 0.7], [-0.8, 0, 0]), hipsY: -0.22 },
    flip: TAU,
    hop: 0.9,
    span: 'strike',
  },
  /** Back handspring (during startup), then both feet drive forward. */
  handspring: {
    antic: { spine: [-0.6, 0, 0], neck: [-0.6, 0, 0], ...both({}, [-3.0, 0, 0.3], [-0.1, 0, 0]), hipL: [0.3, 0, 0.1], hipR: [0.3, 0, -0.1], kneeL: [0.5, 0, 0], kneeR: [0.5, 0, 0] },
    strike: { hips: [-1.0, 0, 0], spine: [0.3, 0, 0], neck: [0.5, 0, 0], hipL: [-0.5, 0, 0.1], hipR: [-0.5, 0, -0.1], kneeL: [0.05, 0, 0], kneeR: [0.05, 0, 0], footL: [-0.5, 0, 0], footR: [-0.5, 0, 0], ...both({}, [0.9, 0, 0.6], [-0.3, 0, 0]) },
    follow: { ...crouchLegs, spine: [0.35, 0, 0], ...both({}, [-0.6, 0, 0.6], [-0.9, 0, 0]), hipsY: -0.3 },
    flip: -TAU,
    hop: 0.8,
    span: 'startup',
  },
  /** Fall back into an overhead bicycle kick and come back upright. */
  bicycleKick: {
    antic: { ...crouchLegs, ...both({ spine: [0.3, 0, 0] }, [0.6, 0, 0.5], [-0.6, 0, 0]), hipsY: -0.38 },
    strike: { spine: [-0.4, 0, 0], neck: [-0.6, 0, 0], hipR: [-2.9, 0, -0.1], kneeR: [0.05, 0, 0], hipL: [0.5, 0, 0.1], kneeL: [1.4, 0, 0], ...both({}, [0.8, 0, 1.1], [-0.2, 0, 0]) },
    follow: { hipR: [-1.2, 0, 0], kneeR: [1.2, 0, 0], ...crouchLegs, spine: [0.3, 0, 0], ...both({}, [-0.5, 0, 0.7], [-0.7, 0, 0]) },
    flip: -2.5,
    hop: 1.15,
    span: 'strike',
    shape: 'pingpong',
  },
  /** Breakdance windmill: low to the floor, legs spread and spinning. */
  helicopter: {
    antic: { ...crouchLegs, spine: [0.9, 0.8, 0], ...both({}, [-0.6, 0, 0.3], [-0.2, 0, 0]), hipsY: -0.6 },
    strike: { hips: [0.75, 0, 0.35], spine: [0.6, 0, 0], ...both({}, [-0.2, 0, 0.5], [-0.1, 0, 0]), hipL: [-0.4, 0, 1.35], kneeL: [0.05, 0, 0], hipR: [-0.4, 0, -1.35], kneeR: [0.05, 0, 0], hipsY: -0.62 },
    follow: { ...crouchLegs, spine: [0.5, 0, 0], hipsY: -0.45 },
    twist: TAU * 2,
    span: 'all',
  },
  /** Tucked into a ball, tumbling forward. */
  cannonball: {
    antic: { ...crouchLegs, ...both({ spine: [0.6, 0, 0] }, [-1.0, 0, 0.3], [-1.8, 0, 0]), hipsY: -0.4 },
    strike: { ...tuck },
    follow: { ...crouchLegs, ...both({ spine: [0.4, 0, 0] }, [-0.7, 0, 0.6], [-1.0, 0, 0]), hipsY: -0.3 },
    flip: TAU * 2,
    hop: 0.3,
    span: 'all',
  },
  /** Diagonal flying kick down at the target. */
  diveKick: {
    antic: { ...tuck, hipsY: 0 },
    strike: { hips: [0.65, 0, 0], spine: [-0.15, 0, 0], neck: [-0.4, 0, 0], hipR: [-0.55, 0, -0.08], kneeR: [0.05, 0, 0], footR: [-0.5, 0, 0], hipL: [-1.6, 0, 0.12], kneeL: [2.1, 0, 0], ...both({}, [0.7, 0, 0.6], [-0.4, 0, 0]) },
    follow: { ...crouchLegs, spine: [0.4, 0, 0], ...both({}, [-0.5, 0, 0.7], [-0.8, 0, 0]), hipsY: -0.35 },
  },
  /** Dive kick spinning like a drill. */
  drillKick: {
    antic: { ...tuck, hipsY: 0 },
    strike: { hips: [0.8, 0, 0], spine: [-0.1, 0, 0], neck: [-0.5, 0, 0], hipR: [-0.4, 0, -0.05], kneeR: [0.05, 0, 0], footR: [-0.5, 0, 0], hipL: [-0.35, 0, 0.05], kneeL: [0.1, 0, 0], ...both({}, [-3.0, 0, 0.15], [-0.1, 0, 0]) },
    follow: { ...crouchLegs, spine: [0.4, 0, 0], hipsY: -0.35 },
    twist: TAU * 3,
    span: 'active',
  },
  /** Front flip that comes out of the rotation heel-first. */
  axeFlip: {
    antic: { ...crouchLegs, ...both({ spine: [0.5, 0, 0] }, [0.7, 0, 0.3], [-0.6, 0, 0]), hipsY: -0.45 },
    strike: { hipR: [-0.3, 0, 0], kneeR: [0.15, 0, 0], hipL: [0.6, 0, 0], kneeL: [1.1, 0, 0], spine: [0.7, 0, 0], ...both({}, [0.3, 0, 0.7], [-0.4, 0, 0]), hipsY: -0.24 },
    follow: { hipR: [-0.5, 0, 0], kneeR: [0.6, 0, 0], ...crouchLegs, spine: [0.5, 0, 0], hipsY: -0.32 },
    flip: TAU,
    hop: 1.0,
    span: 'startup',
  },
  /** Plant both hands, vault over them and kick out forward. */
  vaultKick: {
    antic: both({ spine: [1.1, 0, 0], neck: [-0.5, 0, 0], ...crouchLegs, hipsY: -0.5 }, [-1.2, 0, 0.2], [-0.1, 0, 0]),
    strike: { spine: [-0.2, 0, 0], hipL: [-1.7, 0, 0.12], hipR: [-1.7, 0, -0.12], kneeL: [0.05, 0, 0], kneeR: [0.05, 0, 0], ...both({}, [0.6, 0, 0.5], [-0.3, 0, 0]) },
    follow: { ...lungeLegs, spine: [0.3, 0, 0], ...both({}, [-0.6, 0, 0.6], [-0.9, 0, 0]) },
    flip: TAU,
    hop: 1.05,
    span: 'startup',
  },
  awaken: {
    antic: both({ ...crouchLegs, spine: [0.5, 0, 0], hipsY: -0.35 }, [0.2, 0, 0.3], [-2.0, 0, 0]),
    strike: both({ spine: [-0.45, 0, 0], neck: [-0.5, 0, 0], hipsY: 0.05 }, [-0.6, 0, 1.5], [-0.2, 0, 0]),
    hop: 0.35,
    span: 'strike',
  },
};

// ---------------------------------------------------------------------------
// Movement clips
// ---------------------------------------------------------------------------
interface MoveClip extends Acro {
  pose: Pose;
  /** Optional second pose blended in over the clip (e.g. tuck -> extend). */
  to?: Pose;
}

const MOVE_CLIPS: Record<ClipName, MoveClip> = {
  dashF: {
    pose: { spine: [0.75, 0, 0], neck: [-0.55, 0, 0], ...both({}, [1.05, 0, 0.35], [-0.25, 0, 0]), hipL: [-1.15, 0, 0], kneeL: [1.0, 0, 0], hipR: [0.7, 0, 0], kneeR: [0.5, 0, 0], hipsY: -0.22 },
    hop: 0.08,
  },
  dashB: { pose: tuck, to: { ...both({ spine: [-0.2, 0, 0] }, [-0.8, 0, 0.6], [-0.6, 0, 0]), ...crouchLegs, hipsY: -0.2 }, flip: -TAU, hop: 0.95, span: 'all' },
  dashL: { pose: { ...both({}, [-3.0, 0, 0.35], [-0.1, 0, 0]), hipL: [-0.1, 0, 0.9], hipR: [-0.1, 0, -0.9], kneeL: [0.1, 0, 0], kneeR: [0.1, 0, 0] }, roll: TAU, hop: 0.75 },
  dashR: { pose: { ...both({}, [-3.0, 0, 0.35], [-0.1, 0, 0]), hipL: [-0.1, 0, 0.9], hipR: [-0.1, 0, -0.9], kneeL: [0.1, 0, 0], kneeR: [0.1, 0, 0] }, roll: -TAU, hop: 0.75 },
  airDash: { pose: { hips: [1.1, 0, 0], spine: [0.1, 0, 0], neck: [-0.8, 0, 0], ...both({}, [1.2, 0, 0.3], [-0.2, 0, 0]), hipL: [0.25, 0, 0.1], hipR: [0.1, 0, -0.1], kneeL: [0.6, 0, 0], kneeR: [0.2, 0, 0] } },
  doubleJump: { pose: tuck, to: { ...both({ spine: [0.1, 0, 0] }, [-0.5, 0, 1.0], [-0.4, 0, 0]), hipL: [-0.6, 0, 0.1], kneeL: [0.8, 0, 0], hipR: [0.1, 0, -0.1], kneeR: [0.4, 0, 0] }, flip: TAU },
  doubleJumpB: { pose: tuck, to: { ...both({ spine: [-0.1, 0, 0] }, [-0.6, 0, 1.1], [-0.3, 0, 0]), hipL: [-0.5, 0, 0.1], kneeL: [0.9, 0, 0], hipR: [-0.1, 0, -0.1], kneeR: [0.5, 0, 0] }, flip: -TAU },
  doubleJumpL: { pose: { ...both({}, [-2.9, 0, 0.45], [-0.1, 0, 0]), hipL: [-0.2, 0, 0.8], hipR: [-0.2, 0, -0.8], kneeL: [0.2, 0, 0], kneeR: [0.2, 0, 0] }, to: { ...both({}, [-0.6, 0, 1.0], [-0.4, 0, 0]), hipL: [-0.5, 0, 0.1], kneeL: [0.8, 0, 0] }, roll: TAU },
  doubleJumpR: { pose: { ...both({}, [-2.9, 0, 0.45], [-0.1, 0, 0]), hipL: [-0.2, 0, 0.8], hipR: [-0.2, 0, -0.8], kneeL: [0.2, 0, 0], kneeR: [0.2, 0, 0] }, to: { ...both({}, [-0.6, 0, 1.0], [-0.4, 0, 0]), hipL: [-0.5, 0, 0.1], kneeL: [0.8, 0, 0] }, roll: -TAU },
  wallKick: { pose: { ...tuck, hips: [-0.4, 0, 0] }, to: { ...both({ spine: [-0.2, 0, 0] }, [-0.5, 0, 1.2], [-0.3, 0, 0]), hipL: [-0.9, 0, 0.1], kneeL: [1.3, 0, 0], hipR: [0.1, 0, -0.1], kneeR: [0.3, 0, 0] }, flip: -TAU, hop: 0.2 },
  flipJump: { pose: tuck, to: { ...both({ spine: [0.05, 0, 0] }, [-0.6, 0, 1.0], [-0.4, 0, 0]), hipL: [-0.7, 0, 0.1], kneeL: [1.0, 0, 0], hipR: [0, 0, -0.1], kneeR: [0.4, 0, 0] }, flip: -TAU, hop: 0.15 },
  pursuit: { pose: { hips: [1.2, 0, 0], spine: [0.1, 0, 0], neck: [-0.85, 0, 0], ...both({}, [0.9, 0, 0.35], [-0.2, 0, 0]), hipL: [0.2, 0, 0.08], hipR: [0.05, 0, -0.08], kneeL: [0.5, 0, 0], kneeR: [0.25, 0, 0] }, roll: TAU },
  slide: { pose: { hips: [-0.65, 0, 0], spine: [0.35, 0, 0], neck: [0.2, 0, 0], hipL: [-1.35, 0, 0.05], kneeL: [0.1, 0, 0], hipR: [-0.45, 0, -0.1], kneeR: [1.7, 0, 0], ...both({}, [0.5, 0, 0.9], [-0.4, 0, 0]), hipsY: -0.58 } },
  landRoll: { pose: tuck, to: { ...crouchLegs, ...both({ spine: [0.4, 0, 0] }, [-0.6, 0, 0.5], [-1.0, 0, 0]), hipsY: -0.25 }, flip: TAU, hop: 0.2 },
  land: { pose: { ...crouchLegs, ...both({ spine: [0.45, 0, 0] }, [-0.3, 0, 0.7], [-0.9, 0, 0]), hipsY: -0.4 } },
  escape: { pose: both({ spine: [-0.3, 0, 0], neck: [-0.4, 0, 0], hipL: [-0.2, 0, 0.4], hipR: [-0.2, 0, -0.4] }, [-1.2, 0, 1.4], [-0.1, 0, 0]), twist: TAU, hop: 0.5 },
  kipUp: { pose: { hips: [-1.3, 0, 0], ...tuck }, to: { ...crouchLegs, ...both({ spine: [0.3, 0, 0] }, [-0.8, 0, 0.5], [-1.2, 0, 0]) }, flip: 1.3, hop: 0.55, shape: 'full' },
  // ---- Emotes ----
  emWave: { pose: { shoulderR: [-2.7, 0, -0.55], elbowR: [-0.5, 0, 0], neck: [0, 0, 0.12] }, to: { shoulderR: [-2.7, 0, -0.05], elbowR: [-1.3, 0, 0], neck: [0, 0, -0.1] } },
  emBow: { pose: { spine: [0.95, 0, 0], neck: [0.35, 0, 0], ...both({}, [0.15, 0, 0.12], [-0.3, 0, 0]), hipsY: -0.06 } },
  emFlex: { pose: both({ spine: [-0.15, 0, 0], neck: [-0.15, 0, 0] }, [-0.25, 0, 1.45], [-2.1, 0, 0]), to: both({ spine: [0.1, 0, 0], neck: [0.1, 0, 0] }, [-0.6, 0, 1.2], [-2.4, 0, 0]) },
  emCheer: { pose: both({ spine: [-0.2, 0, 0], neck: [-0.35, 0, 0] }, [-3.0, 0, 0.35], [-0.1, 0, 0]), to: both({ spine: [-0.1, 0, 0] }, [-2.7, 0, 0.7], [-0.3, 0, 0]), hop: 0.55 },
  emSpin: { pose: { ...both({}, [-0.4, 0, 1.35], [-0.3, 0, 0]), hipL: [-0.3, 0, 0.15], kneeL: [0.6, 0, 0] }, twist: TAU, hop: 0.25, shape: 'full' },
  emBeckon: { pose: { shoulderR: [-1.4, 0, -0.1], elbowR: [-1.6, 0, 0], spine: [-0.1, 0, 0], neck: [0, 0.2, 0] }, to: { shoulderR: [-1.4, 0, -0.1], elbowR: [-0.3, 0, 0], spine: [0.05, 0, 0] } },
  emLaugh: { pose: both({ spine: [-0.4, 0, 0], neck: [-0.5, 0, 0] }, [-0.35, 0, 0.25], [-1.7, 0, 0]), to: both({ spine: [0.35, 0, 0], neck: [0.2, 0, 0] }, [-0.45, 0, 0.2], [-1.8, 0, 0]) },
  emSalute: { pose: { shoulderR: [-1.95, 0, -0.95], elbowR: [-2.35, 0, 0], spine: [-0.08, 0, 0], neck: [-0.08, 0, 0] } },
  emFlip: { pose: tuck, to: { ...both({ spine: [-0.15, 0, 0] }, [-3.0, 0, 0.4], [-0.1, 0, 0]), hipsY: 0 }, flip: -TAU, hop: 1.2, span: 'all' },
  emShrug: { pose: both({ neck: [0, 0, 0.3] }, [-0.25, 0, 0.65], [-1.7, 0, 0]), to: both({ neck: [0, 0, -0.1] }, [-0.15, 0, 0.5], [-1.5, 0, 0]) },
};

/** Total duration of each movement clip (seconds). */
export const CLIP_DUR: Record<ClipName, number> = {
  dashF: 0.22,
  dashB: 0.34,
  dashL: 0.3,
  dashR: 0.3,
  airDash: 0.24,
  doubleJump: 0.42,
  doubleJumpB: 0.44,
  doubleJumpL: 0.42,
  doubleJumpR: 0.42,
  wallKick: 0.42,
  flipJump: 0.4,
  pursuit: 0.3,
  slide: 0.6,
  landRoll: 0.44,
  land: 0.16,
  escape: 0.34,
  kipUp: 0.4,
  emWave: 1.2,
  emBow: 1.1,
  emFlex: 1.2,
  emCheer: 1.0,
  emSpin: 0.9,
  emBeckon: 1.1,
  emLaugh: 1.3,
  emSalute: 1.0,
  emFlip: 0.9,
  emShrug: 1.1,
};

export interface AnimInput {
  state: 'free' | 'move' | 'dash' | 'stun' | 'ragdoll' | 'getup' | 'dead';
  stunKind: string;
  speed: number;
  sprinting: boolean;
  /** Superhero flight pose (body horizontal, fist forward). */
  flying?: boolean;
  grounded: boolean;
  vy: number;
  blocking: boolean;
  hovering: boolean;
  stateTime: number;
  /** Facing turn rate (rad/s), for leaning into turns. */
  turn?: number;
  /** Crouching (held down while grounded). */
  crouch?: boolean;
  move: { anim: AnimName; phase: 'startup' | 'active' | 'endlag'; progress: number; t?: number; startup?: number; active?: number; endlag?: number } | null;
  /** Movement clip in progress (dash, double jump, slide, roll...). */
  clip?: { name: ClipName; t: number } | null;
  victory: boolean;
}

const tmpPose: Record<JointName, Vec3T> = {} as Record<JointName, Vec3T>;
const basePose: Record<JointName, Vec3T> = {} as Record<JointName, Vec3T>;
for (const j of JOINTS) {
  tmpPose[j] = [0, 0, 0];
  basePose[j] = [0, 0, 0];
}

function sampleAcro(a: Acro, k: number): { flip: number; roll: number; twist: number; hop: number } {
  const kk = clamp(k, 0, 1);
  const s = a.shape === 'pingpong' ? Math.sin(Math.PI * kk) : ease.inOut(kk);
  return {
    flip: (a.flip ?? 0) * s,
    roll: (a.roll ?? 0) * s,
    twist: (a.twist ?? 0) * s,
    hop: (a.hop ?? 0) * Math.sin(Math.PI * kk),
  };
}

export class AnimController {
  private runPhase = 0;
  private hipsYT = 0;
  private hipsZT = 0;
  private hipsXT = 0;
  private lean = 0;
  constructor(private rig: Rig) {}

  update(dt: number, a: AnimInput): void {
    const rig = this.rig;
    const t = rig.time;
    let rate = 14;
    let hipsY = 0;
    let hipsZ = 0;
    let hipsX = 0;
    for (const j of JOINTS) {
      const p = tmpPose[j];
      p[0] = p[1] = p[2] = 0;
    }
    const set = (p: Pose) => {
      for (const j of JOINTS) {
        const v = p[j];
        if (v) {
          tmpPose[j][0] = v[0];
          tmpPose[j][1] = v[1];
          tmpPose[j][2] = v[2];
        }
      }
      if (p.hipsY !== undefined) hipsY = p.hipsY;
      if (p.hipsZ !== undefined) hipsZ = p.hipsZ;
      if (p.hipsX !== undefined) hipsX = p.hipsX;
    };
    /** Blend tmpPose toward a pose by weight k (used for clip keys). */
    const mixInto = (p: Pose, k: number) => {
      for (const j of JOINTS) {
        const v = p[j];
        const d = tmpPose[j];
        const tx = v ? v[0] : 0;
        const ty = v ? v[1] : 0;
        const tz = v ? v[2] : 0;
        d[0] += (tx - d[0]) * k;
        d[1] += (ty - d[1]) * k;
        d[2] += (tz - d[2]) * k;
      }
      hipsY += ((p.hipsY ?? 0) - hipsY) * k;
      hipsZ += ((p.hipsZ ?? 0) - hipsZ) * k;
      hipsX += ((p.hipsX ?? 0) - hipsX) * k;
    };

    // ---- Locomotion base -------------------------------------------------
    const turn = clamp(a.turn ?? 0, -8, 8);
    this.lean += (clamp(-turn * 0.05, -0.32, 0.32) * Math.min(1, a.speed / 6) - this.lean) * damp(8, dt);
    if (a.state === 'ragdoll' || a.state === 'dead') {
      const k = Math.max(0.25, 1 - a.stateTime * 0.45);
      set({
        spine: [Math.sin(t * 4.1) * 0.35 * k, Math.sin(t * 3.3) * 0.3 * k, 0],
        neck: [Math.sin(t * 5.7) * 0.5 * k, 0, Math.sin(t * 4.3) * 0.3 * k],
        shoulderL: [-1.2 + Math.sin(t * 7.3 + 1) * 1.1 * k, 0, 1.1 + Math.sin(t * 5.1) * 0.6 * k],
        shoulderR: [-1.0 + Math.sin(t * 6.1 + 2) * 1.1 * k, 0, -1.1 - Math.sin(t * 5.9) * 0.6 * k],
        elbowL: [-0.5 + Math.sin(t * 9.1) * 0.5 * k, 0, 0],
        elbowR: [-0.5 + Math.sin(t * 8.3 + 1) * 0.5 * k, 0, 0],
        hipL: [-0.5 + Math.sin(t * 6.3) * 0.8 * k, 0, 0.25],
        hipR: [-0.3 + Math.sin(t * 5.2 + 1.5) * 0.8 * k, 0, -0.25],
        kneeL: [0.7 + Math.sin(t * 8.1) * 0.5 * k, 0, 0],
        kneeR: [0.6 + Math.sin(t * 7.7 + 2) * 0.5 * k, 0, 0],
      });
      rate = 10;
    } else if (a.state === 'getup') {
      set({ ...both({ spine: [0.55, 0, 0] }, [-0.5, 0, 0.5], [-1.2, 0, 0]), hipL: [-1.3, 0, 0.1], kneeL: [1.6, 0, 0], hipR: [-0.7, 0, -0.1], kneeR: [1.5, 0, 0] });
      hipsY = -0.4;
      rate = 12;
    } else if (a.state === 'stun') {
      if (a.stunKind === 'frozen' || a.stunKind === 'counter' || a.stunKind === 'trapped') {
        rate = 0; // hold current pose
      } else if (a.stunKind === 'grabbed') {
        const w = Math.sin(t * 18) * 0.25;
        set({ ...both({ spine: [-0.3, 0, 0], neck: [-0.4, 0, 0] }, [-0.6 + w, 0, 1.0], [-0.8, 0, 0]), hipL: [-0.4 + w, 0, 0.2], hipR: [-0.2 - w, 0, -0.2], kneeL: [0.8, 0, 0], kneeR: [0.6, 0, 0] });
        rate = 16;
      } else if (a.stunKind === 'guardbreak') {
        set(both({ spine: [-0.5, 0, 0], neck: [-0.55, 0, 0], hipsY: -0.12, hipL: [0.3, 0, 0], kneeL: [0.6, 0, 0] }, [-0.1, 0, 1.4], [-0.4, 0, 0]));
      } else {
        const w = Math.sin(t * 22) * 0.06;
        const side = Math.sin(a.stateTime * 3 + 1) > 0 ? 1 : -1;
        set(both({ spine: [-0.4 + w, 0.25 * side, 0.15 * side], neck: [-0.4, 0, 0.2 * side], hipsY: -0.08, hipL: [0.15, 0, 0.1], kneeL: [0.4, 0, 0], hipR: [-0.3, 0, -0.1], kneeR: [0.5, 0, 0] }, [-0.3, 0, 0.75], [-0.6, 0, 0]));
        rate = 24;
      }
    } else if (a.victory) {
      set({
        spine: [-0.1, 0, 0],
        neck: [-0.25, 0, 0],
        shoulderR: [-2.9, 0, -0.25],
        elbowR: [-0.3, 0, 0],
        shoulderL: [-0.3, 0, 0.4],
        elbowL: [-1.8, 0, 0],
        hipL: [-0.2, 0, 0.1],
        hipR: [0.1, 0, -0.1],
      });
      hipsY = Math.abs(Math.sin(t * 5)) * 0.12;
    } else if (a.blocking) {
      const w = Math.sin(t * 3) * 0.02;
      set({
        ...both({ spine: [0.28, 0, 0] }, [-1.4, 0, -0.6], [-1.95, 0, 0]),
        neck: [0.2, 0, 0],
        hipL: [-0.55, 0, 0.12],
        kneeL: [0.9, 0, 0],
        hipR: [0.25, 0, -0.12],
        kneeR: [0.7, 0, 0],
      });
      hipsY = -0.18 + w;
      rate = 24;
    } else if (a.flying) {
      const s = Math.sin(t * 9) * 0.05;
      set({
        hips: [1.35, 0, this.lean * 1.5],
        spine: [0.1, 0, 0],
        neck: [-0.9, 0, 0],
        shoulderR: [-3.05, 0, 0.12],
        elbowR: [-0.1, 0, 0],
        shoulderL: [0.35, 0, 0.25],
        elbowL: [-0.4, 0, 0],
        hipL: [0.15 + s, 0, 0.05],
        hipR: [0.05 - s, 0, -0.05],
        kneeL: [0.25, 0, 0],
        kneeR: [0.15, 0, 0],
        footL: [0.6, 0, 0],
        footR: [0.6, 0, 0],
      });
      hipsY = 0.1;
      rate = 10;
    } else if (a.hovering) {
      const s = Math.sin(t * 3);
      set({
        ...both({ spine: [0.15, 0, 0] }, [-0.5, 0, 0.5], [-0.8, 0, 0]),
        hipL: [-0.5 + s * 0.1, 0, 0.1],
        kneeL: [0.9, 0, 0],
        hipR: [-0.2 - s * 0.1, 0, -0.1],
        kneeR: [0.7, 0, 0],
      });
    } else if (!a.grounded) {
      if (a.vy > 1) {
        set({
          ...both({ spine: [0.15, 0, 0] }, [-0.6, 0, 0.7], [-0.9, 0, 0]),
          hipL: [-1.1, 0, 0],
          kneeL: [1.6, 0, 0],
          hipR: [-0.1, 0, 0],
          kneeR: [0.7, 0, 0],
        });
      } else {
        const f = Math.sin(t * 9) * 0.08;
        set({
          ...both({ spine: [-0.05, 0, 0] }, [-1.2 + f, 0, 1.1], [-0.4, 0, 0]),
          hipL: [-0.5, 0, 0.12],
          kneeL: [0.6, 0, 0],
          hipR: [0.15, 0, -0.12],
          kneeR: [0.5, 0, 0],
        });
      }
      rate = 10;
    } else if (a.crouch && a.speed < 2) {
      set({ ...crouchLegs, ...both({ spine: [0.45, 0, 0] }, [-1.0, 0, 0.4], [-1.8, 0, 0]), hipL: [-1.4, 0, 0.2], kneeL: [2.0, 0, 0], hipR: [-0.9, 0, -0.2], kneeR: [1.9, 0, 0] });
      hipsY = -0.45;
      rate = 18;
    } else if (a.speed > 0.6) {
      const sprint = a.sprinting && a.speed > 7;
      this.runPhase += dt * (sprint ? 14 : 11.5) * Math.min(1.3, a.speed / 7);
      const s = Math.sin(this.runPhase);
      const c = Math.cos(this.runPhase);
      const amp = sprint ? 1.1 : 0.82;
      set({
        hips: [0, s * 0.12, this.lean],
        spine: [sprint ? 0.5 : 0.24, -s * 0.18, -this.lean * 0.6],
        neck: [sprint ? -0.3 : -0.12, s * 0.1, this.lean * 0.4],
        shoulderL: [s * amp * (sprint ? 1.15 : 0.9) - 0.2, 0, 0.15],
        shoulderR: [-s * amp * (sprint ? 1.15 : 0.9) - 0.2, 0, -0.15],
        elbowL: [sprint ? -1.5 : -1.2, 0, 0],
        elbowR: [sprint ? -1.5 : -1.2, 0, 0],
        hipL: [-s * amp, 0, 0.04],
        hipR: [s * amp, 0, -0.04],
        kneeL: [Math.max(0, c) * 1.4 + 0.15, 0, 0],
        kneeR: [Math.max(0, -c) * 1.4 + 0.15, 0, 0],
        footL: [0.2 * s, 0, 0],
        footR: [-0.2 * s, 0, 0],
      });
      hipsY = -0.05 + Math.abs(c) * 0.08;
      hipsX = this.lean * 0.15;
      rate = 18;
    } else {
      // Fighting stance with a slow weight shift from foot to foot.
      const br = Math.sin(t * 2.2);
      const ws = Math.sin(t * 1.15);
      set({
        hips: [0, 0.04 * ws, -ws * 0.06],
        spine: [0.13 + br * 0.025, 0.28, ws * 0.07],
        neck: [-0.05, -0.24, -ws * 0.04],
        shoulderL: [-0.95 + br * 0.05, 0, 0.25],
        elbowL: [-1.75, 0, 0],
        shoulderR: [-0.72 + br * 0.05, 0, -0.3],
        elbowR: [-1.95, 0, 0],
        hipL: [-0.38, 0.1, 0.08 + ws * 0.04],
        kneeL: [0.48 + Math.max(0, ws) * 0.15, 0, 0],
        hipR: [0.22, -0.2, -0.08 + ws * 0.04],
        kneeR: [0.36 + Math.max(0, -ws) * 0.15, 0, 0],
        footL: [-0.1, 0, 0],
      });
      hipsY = -0.08 + br * 0.012 - Math.abs(ws) * 0.02;
      hipsX = ws * 0.05;
    }

    // Remember the locomotion pose: clips blend from and back to it.
    for (const j of JOINTS) {
      basePose[j][0] = tmpPose[j][0];
      basePose[j][1] = tmpPose[j][1];
      basePose[j][2] = tmpPose[j][2];
    }
    const baseY = hipsY;
    const baseZ = hipsZ;
    const baseX = hipsX;
    const toBase = (k: number) => {
      for (const j of JOINTS) {
        const d = tmpPose[j];
        const b = basePose[j];
        d[0] += (b[0] - d[0]) * k;
        d[1] += (b[1] - d[1]) * k;
        d[2] += (b[2] - d[2]) * k;
      }
      hipsY += (baseY - hipsY) * k;
      hipsZ += (baseZ - hipsZ) * k;
      hipsX += (baseX - hipsX) * k;
    };

    // ---- Attack clip -------------------------------------------------------
    const acro = { flip: 0, roll: 0, twist: 0, hop: 0 };
    if (a.move && a.state === 'move') {
      const anim = ATTACK_ANIMS[a.move.anim];
      const m = a.move;
      const p = clamp(m.progress, 0, 1);
      if (m.phase === 'startup') {
        mixInto(anim.antic, ease.outCubic(p));
        rate = 30;
      } else if (m.phase === 'active') {
        set(anim.antic);
        mixInto(anim.strike, ease.outExpo(Math.min(1, p * 3.2 + 0.15)));
        rate = 60;
      } else {
        const follow = anim.follow ?? anim.strike;
        set(anim.strike);
        if (p < 0.35) mixInto(follow, ease.outCubic(p / 0.35));
        else {
          set(follow);
          toBase(ease.inOut((p - 0.35) / 0.65));
        }
        rate = 26;
      }
      // Acrobatics over the chosen span
      if (anim.flip || anim.roll || anim.twist || anim.hop) {
        const su = m.startup ?? 0.1;
        const ac = m.active ?? 0.1;
        const el = m.endlag ?? 0.2;
        const tt = m.t ?? (m.phase === 'startup' ? p * su : m.phase === 'active' ? su + p * ac : su + ac + p * el);
        let k = 0;
        switch (anim.span ?? 'active') {
          case 'startup':
            k = tt / Math.max(0.01, su + ac * 0.5);
            break;
          case 'active':
            k = (tt - su) / Math.max(0.01, ac + el * 0.45);
            break;
          case 'strike':
            k = (tt - su * 0.6) / Math.max(0.01, su * 0.4 + ac + el * 0.4);
            break;
          case 'all':
            k = tt / Math.max(0.01, su + ac + el * 0.6);
            break;
        }
        Object.assign(acro, sampleAcro(anim, k));
      }
    } else if (a.clip) {
      // ---- Movement clip ---------------------------------------------------
      const c = MOVE_CLIPS[a.clip.name];
      const k = clamp(a.clip.t / CLIP_DUR[a.clip.name], 0, 1);
      const inW = ease.outCubic(Math.min(1, k * 5));
      const outW = k > 0.75 ? ease.inOut((k - 0.75) / 0.25) : 0;
      mixInto(c.pose, inW);
      if (c.to) mixInto(c.to, ease.inOut(k));
      if (outW > 0) toBase(outW);
      Object.assign(acro, sampleAcro(c, k));
      rate = 40;
    }

    // ---- Blend -------------------------------------------------------------
    if (rate > 0) {
      const k = damp(rate, dt);
      for (const j of JOINTS) {
        const r = rig.rot[j];
        const tp = tmpPose[j];
        r.x += (tp[0] - r.x) * k;
        r.y += (tp[1] - r.y) * k;
        r.z += (tp[2] - r.z) * k;
      }
      this.hipsYT += (hipsY - this.hipsYT) * k;
      this.hipsZT += (hipsZ - this.hipsZT) * k;
      this.hipsXT += (hipsX - this.hipsXT) * k;
      rig.hipsY = this.hipsYT;
      rig.hipsZ = this.hipsZT;
      rig.hipsX = this.hipsXT;
    }
    rig.acro.flip = acro.flip;
    rig.acro.roll = acro.roll;
    rig.acro.hop = acro.hop;
    rig.root.rotation.y = acro.twist;
    rig.applyPose();
  }

  /** Snap straight to a pose (used by previews). */
  snap(p: Pose): void {
    for (const j of JOINTS) {
      const v = p[j] || [0, 0, 0];
      this.rig.rot[j].set(v[0], v[1], v[2]);
    }
    this.rig.hipsY = this.hipsYT = p.hipsY || 0;
    this.rig.hipsZ = this.hipsZT = p.hipsZ || 0;
    this.rig.hipsX = this.hipsXT = p.hipsX || 0;
    this.rig.acro.flip = this.rig.acro.roll = this.rig.acro.hop = 0;
    this.rig.root.rotation.y = 0;
    this.rig.applyPose();
  }
}
