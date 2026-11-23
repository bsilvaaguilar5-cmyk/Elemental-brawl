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
  /** Where the opponent is, relative to the facing (radians): the head and chest turn toward it. */
  look?: { yaw: number; pitch: number } | null;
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

/**
 * Joint dynamics: [stiffness multiplier, damping ratio]. Every joint follows
 * its target pose through a damped spring, so the torso leads, elbows and
 * hands trail a beat behind and overshoot a touch (overlap and follow-through),
 * and the head settles last.
 */
const JOINT_DYN: Record<JointName, [number, number]> = {
  hips: [1.15, 0.92],
  spine: [1.0, 0.84],
  neck: [0.78, 0.7],
  shoulderL: [1.0, 0.72],
  shoulderR: [1.0, 0.72],
  elbowL: [0.86, 0.62],
  elbowR: [0.86, 0.62],
  handL: [0.7, 0.55],
  handR: [0.7, 0.55],
  hipL: [1.05, 0.82],
  hipR: [1.05, 0.82],
  kneeL: [0.95, 0.74],
  kneeR: [0.95, 0.74],
  footL: [0.82, 0.68],
  footR: [0.82, 0.68],
};
/** Spring frequency per unit of blend "rate" (rate 14 idle -> ~20 rad/s, rate 60 strike -> ~87 rad/s). */
const OMEGA_PER_RATE = 1.45;

/** Closed-form damped spring step toward a fixed target (stable at any dt). Writes [posPos, posVel, velPos, velVel]. */
function springCoefs(omega: number, zeta: number, dt: number, out: number[]): void {
  if (omega < 1e-4 || dt <= 0) {
    out[0] = 1;
    out[1] = 0;
    out[2] = 0;
    out[3] = 1;
    return;
  }
  if (zeta < 1) {
    const oz = omega * zeta;
    const alpha = omega * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-oz * dt);
    const c = Math.cos(alpha * dt);
    const s = Math.sin(alpha * dt);
    const eOZS = (e * oz * s) / alpha;
    out[0] = e * c + eOZS;
    out[1] = (e * s) / alpha;
    out[2] = -e * s * alpha - oz * eOZS;
    out[3] = e * c - eOZS;
  } else {
    const e = Math.exp(-omega * dt);
    const te = dt * e;
    const tef = te * omega;
    out[0] = tef + e;
    out[1] = te;
    out[2] = -omega * tef;
    out[3] = -tef + e;
  }
}

const _co = [0, 0, 0, 0];

export class AnimController {
  private runPhase = 0;
  private hipsYT = 0;
  private hipsZT = 0;
  private hipsXT = 0;
  private hipsYV = 0;
  private hipsZV = 0;
  private hipsXV = 0;
  private lean = 0;
  /** Joint angular velocities (springs). */
  private vel = {} as Record<JointName, [number, number, number]>;
  /** Smoothed look-at offsets (radians). */
  private lookYaw = 0;
  private lookPitch = 0;
  /** Last attack phase seen (to fire anticipation squash and strike stretch once). */
  private phaseKey = '';
  /** Per-fighter phase offset so idles and breathing never sync up across the arena. */
  private seed = Math.random() * 20;
  constructor(private rig: Rig) {
    for (const j of JOINTS) this.vel[j] = [0, 0, 0];
  }

  update(dt: number, a: AnimInput): void {
    const rig = this.rig;
    const t = rig.time;
    const ts = t + this.seed;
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
      // Tumbling: limbs flail, splayed wide at speed (starfish), curling up as the body slows.
      const k = Math.max(0.25, 1 - a.stateTime * 0.45);
      const fast = clamp((a.speed + Math.abs(a.vy)) / 22, 0, 1);
      const curl = (1 - fast) * clamp(a.stateTime * 1.5, 0, 1);
      set({
        spine: [Math.sin(t * 4.1) * 0.35 * k + curl * 0.45, Math.sin(t * 3.3) * 0.3 * k, 0],
        neck: [Math.sin(t * 5.7) * 0.5 * k + curl * 0.3, 0, Math.sin(t * 4.3) * 0.3 * k],
        shoulderL: [-1.2 + Math.sin(t * 7.3 + 1) * 1.1 * k - curl * 0.4, 0, 0.9 + fast * 0.7 + Math.sin(t * 5.1) * 0.6 * k],
        shoulderR: [-1.0 + Math.sin(t * 6.1 + 2) * 1.1 * k - curl * 0.4, 0, -0.9 - fast * 0.7 - Math.sin(t * 5.9) * 0.6 * k],
        elbowL: [-0.5 + Math.sin(t * 9.1) * 0.5 * k - curl * 0.9, 0, 0],
        elbowR: [-0.5 + Math.sin(t * 8.3 + 1) * 0.5 * k - curl * 0.9, 0, 0],
        hipL: [-0.5 + Math.sin(t * 6.3) * 0.8 * k - curl * 0.7, 0, 0.2 + fast * 0.35],
        hipR: [-0.3 + Math.sin(t * 5.2 + 1.5) * 0.8 * k - curl * 0.7, 0, -0.2 - fast * 0.35],
        kneeL: [0.7 + Math.sin(t * 8.1) * 0.5 * k + curl * 0.8, 0, 0],
        kneeR: [0.6 + Math.sin(t * 7.7 + 2) * 0.5 * k + curl * 0.8, 0, 0],
        footL: [Math.sin(t * 6.7) * 0.4 * k, 0, 0],
        footR: [Math.sin(t * 7.1 + 1) * 0.4 * k, 0, 0],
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
        // Guard knocked wide open: arms thrown back, wobbling on the heels.
        const wob = Math.sin(t * 9) * 0.12;
        set(both({ spine: [-0.5 + wob * 0.3, 0, wob], neck: [-0.55, 0, -wob], hipsY: -0.12, hipL: [0.3, 0, 0.1], kneeL: [0.6, 0, 0], hipR: [-0.2, 0, -0.1], kneeR: [0.4, 0, 0] }, [0.1 + wob, 0, 1.45], [-0.3, 0, 0]));
      } else {
        // Hit reaction, shaped by where the blow came from and how hard it was.
        const h = rig.lastHit;
        const len = Math.hypot(h.x, h.z) || 1;
        const back = h.z / len; // + pushed backward (hit from the front)
        const side = h.x / len; // + pushed toward the fighter's right
        const k = clamp(h.power, 0.2, 1.6);
        const settle = clamp(a.stateTime * 3, 0, 1);
        const w = Math.sin(t * 22) * 0.05 * (1 - settle);
        set({
          spine: [-0.45 * back * (0.6 + k * 0.5) + w, 0.35 * side, 0.28 * side],
          neck: [-0.5 * back - 0.1 + w, -0.25 * side, 0.32 * side],
          shoulderL: [-0.55 - 0.45 * back * k, 0, 0.75 + 0.35 * k + 0.2 * side],
          shoulderR: [-0.55 - 0.45 * back * k, 0, -0.75 - 0.35 * k + 0.2 * side],
          elbowL: [-0.55 - 0.3 * settle, 0, 0],
          elbowR: [-0.55 - 0.3 * settle, 0, 0],
          hipL: [0.25 * back, 0, 0.12 + 0.1 * side],
          kneeL: [0.45 + 0.3 * k, 0, 0],
          hipR: [-0.35 * back, 0, -0.12 + 0.1 * side],
          kneeR: [0.6 + 0.2 * k, 0, 0],
          footL: [-0.2 * back, 0, 0],
        });
        hipsY = -0.06 - 0.12 * k;
        hipsZ = -0.08 * back * k;
        hipsX = -0.06 * side * k;
        rate = 26;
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
      // Tight guard, forearms up, rocking on bent knees.
      const w = Math.sin(ts * 3) * 0.02;
      const rock = Math.sin(ts * 5.5);
      set({
        ...both({ spine: [0.3 + rock * 0.02, 0, 0] }, [-1.42, 0, -0.62], [-1.98, 0, 0]),
        neck: [0.24, 0, 0],
        handL: [0.25, 0, 0.15],
        handR: [0.25, 0, -0.15],
        hipL: [-0.58, 0, 0.14],
        kneeL: [0.95 + rock * 0.04, 0, 0],
        hipR: [0.25, 0, -0.14],
        kneeR: [0.74 - rock * 0.04, 0, 0],
      });
      hipsY = -0.2 + w;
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
      // One continuous jump arc: tucked on the rise, opening at the apex, reaching for the floor on the way down.
      const up = clamp(a.vy / 9, -1, 1);
      const rise = Math.max(0, up);
      const fall = Math.max(0, -up);
      const apex = 1 - Math.abs(up);
      const f = Math.sin(t * 9) * 0.07 * fall;
      const armZ = 0.7 * rise + 0.95 * apex + 1.2 * fall;
      set({
        spine: [0.18 * rise + 0.1 * apex - 0.08 * fall, 0, 0],
        neck: [-0.12 * rise + 0.12 * fall, 0, 0],
        shoulderL: [-0.6 * rise - 1.0 * apex - 1.45 * fall + f, 0, armZ],
        shoulderR: [-0.6 * rise - 1.0 * apex - 1.45 * fall - f, 0, -armZ],
        elbowL: [-0.95 * rise - 0.6 * apex - 0.35 * fall, 0, 0],
        elbowR: [-0.95 * rise - 0.6 * apex - 0.35 * fall, 0, 0],
        hipL: [-1.15 * rise - 0.7 * apex - 0.45 * fall, 0, 0.1],
        kneeL: [1.65 * rise + 1.1 * apex + 0.5 * fall, 0, 0],
        hipR: [-0.15 * rise - 0.3 * apex + 0.12 * fall, 0, -0.1],
        kneeR: [0.75 * rise + 0.9 * apex + 0.4 * fall, 0, 0],
        footL: [0.15 * rise + 0.25 * fall, 0, 0],
        footR: [0.1 * rise + 0.3 * fall, 0, 0],
      });
      rate = 11;
    } else if (a.crouch && a.speed < 2) {
      set({ ...crouchLegs, ...both({ spine: [0.45, 0, 0] }, [-1.0, 0, 0.4], [-1.8, 0, 0]), hipL: [-1.4, 0, 0.2], kneeL: [2.0, 0, 0], hipR: [-0.9, 0, -0.2], kneeR: [1.9, 0, 0] });
      hipsY = -0.45;
      rate = 18;
    } else if (a.speed > 0.6) {
      // Walk / run / sprint: stride, bounce and lean scale with speed; the torso counter-rotates
      // against the hips, the head stays level and the arms pump harder on the forward swing.
      const sprint = a.sprinting && a.speed > 7;
      const walk = !sprint && a.speed < 4.5;
      const freq = sprint ? 14 : walk ? 8.5 : 11.5;
      this.runPhase += dt * freq * clamp(a.speed / (sprint ? 10 : walk ? 3.5 : 7), 0.6, 1.35);
      const s = Math.sin(this.runPhase);
      const c = Math.cos(this.runPhase);
      const amp = sprint ? 1.15 : walk ? 0.55 : 0.85;
      const lift = sprint ? 1.65 : walk ? 0.85 : 1.35;
      const lean = sprint ? 0.55 : walk ? 0.1 : 0.27;
      const elb = sprint ? 1.7 : walk ? 0.55 : 1.25;
      set({
        hips: [0, s * 0.17 * amp, this.lean],
        spine: [lean + Math.abs(c) * 0.04 * amp, -s * 0.24 * amp, -this.lean * 0.6],
        neck: [-lean * 0.55, s * 0.16 * amp, this.lean * 0.4],
        shoulderL: [s * amp * 1.05 - 0.22, 0, 0.16 + Math.max(0, s) * 0.08],
        shoulderR: [-s * amp * 1.05 - 0.22, 0, -0.16 - Math.max(0, -s) * 0.08],
        elbowL: [-elb - Math.max(0, s) * 0.35 * amp, 0, 0],
        elbowR: [-elb - Math.max(0, -s) * 0.35 * amp, 0, 0],
        handL: [0.1, 0, 0],
        handR: [0.1, 0, 0],
        hipL: [-s * amp, 0, 0.04],
        hipR: [s * amp, 0, -0.04],
        kneeL: [Math.max(0, c) * lift + 0.15, 0, 0],
        kneeR: [Math.max(0, -c) * lift + 0.15, 0, 0],
        footL: [0.25 * s - Math.max(0, c) * 0.3, 0, 0],
        footR: [-0.25 * s - Math.max(0, -c) * 0.3, 0, 0],
      });
      hipsY = -0.05 - (sprint ? 0.06 : 0) + Math.abs(c) * 0.09 * amp;
      hipsX = this.lean * 0.15 + s * 0.03 * amp;
      rate = 18;
    } else {
      // Fighting stance: breathing, a slow weight shift and a light bounce on the toes,
      // fists cocked and the head drifting a little.
      const br = Math.sin(ts * 2.2);
      const ws = Math.sin(ts * 1.15);
      const bounce = Math.abs(Math.sin(ts * 3.3));
      set({
        hips: [0, 0.04 * ws, -ws * 0.06],
        spine: [0.13 + br * 0.03, 0.28 + Math.sin(ts * 0.7) * 0.05, ws * 0.07],
        neck: [-0.05 - br * 0.02, -0.24 + Math.sin(ts * 0.9 + 1) * 0.06, -ws * 0.04],
        shoulderL: [-0.95 + br * 0.05 + bounce * 0.05, 0, 0.25],
        elbowL: [-1.75 - bounce * 0.06, 0, 0],
        shoulderR: [-0.72 + br * 0.05 + bounce * 0.05, 0, -0.3],
        elbowR: [-1.95 - bounce * 0.06, 0, 0],
        handL: [0.18, 0, 0.12],
        handR: [0.12, 0, -0.12],
        hipL: [-0.38 - bounce * 0.05, 0.1, 0.08 + ws * 0.04],
        kneeL: [0.48 + Math.max(0, ws) * 0.15 + bounce * 0.1, 0, 0],
        hipR: [0.22 - bounce * 0.05, -0.2, -0.08 + ws * 0.04],
        kneeR: [0.36 + Math.max(0, -ws) * 0.15 + bounce * 0.1, 0, 0],
        footL: [-0.1, 0, 0],
      });
      hipsY = -0.08 + br * 0.012 - Math.abs(ws) * 0.02 - bounce * 0.045;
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
    let lookW = a.state === 'free' || a.state === 'dash' ? 1 : 0;
    if (a.move && a.state === 'move') {
      const anim = ATTACK_ANIMS[a.move.anim];
      const m = a.move;
      const p = clamp(m.progress, 0, 1);
      const acrobatic = !!(anim.flip || anim.roll || anim.twist);
      // Anticipation squash as the move starts, stretch and a hip drive as the strike lands.
      const key = `${m.anim}:${m.phase}`;
      if (key !== this.phaseKey) {
        if (m.phase === 'startup') rig.squash(-1.3);
        else if (m.phase === 'active') {
          rig.squash(2.2);
          if (!acrobatic) this.hipsZV += 1.7;
        }
        this.phaseKey = key;
      }
      lookW = acrobatic ? 0.15 : 0.55;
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
    } else {
      this.phaseKey = '';
      if (a.clip) {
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
        lookW = c.flip || c.roll || c.twist ? 0.1 : 0.6;
      }
    }

    // ---- Look at the opponent: head first, then the chest a little ----------
    const lk = a.look;
    const wantYaw = lk ? clamp(lk.yaw, -1.25, 1.25) * lookW : 0;
    const wantPitch = lk ? clamp(lk.pitch, -0.8, 0.8) * lookW : 0;
    this.lookYaw += (wantYaw - this.lookYaw) * damp(7, dt);
    this.lookPitch += (wantPitch - this.lookPitch) * damp(7, dt);
    tmpPose.neck[1] += this.lookYaw * 0.55;
    tmpPose.spine[1] += this.lookYaw * 0.25;
    tmpPose.neck[0] -= this.lookPitch * 0.5;
    tmpPose.spine[0] -= this.lookPitch * 0.22;

    // ---- Springs toward the target pose ------------------------------------
    if (rate > 0) {
      for (const j of JOINTS) {
        const [km, zeta] = JOINT_DYN[j];
        springCoefs(rate * OMEGA_PER_RATE * km, zeta, dt, _co);
        const r = rig.rot[j];
        const tp = tmpPose[j];
        const v = this.vel[j];
        const x0 = r.x - tp[0];
        const y0 = r.y - tp[1];
        const z0 = r.z - tp[2];
        r.x = x0 * _co[0] + v[0] * _co[1] + tp[0];
        r.y = y0 * _co[0] + v[1] * _co[1] + tp[1];
        r.z = z0 * _co[0] + v[2] * _co[1] + tp[2];
        v[0] = x0 * _co[2] + v[0] * _co[3];
        v[1] = y0 * _co[2] + v[1] * _co[3];
        v[2] = z0 * _co[2] + v[2] * _co[3];
      }
      // Elbows and knees overshoot their targets, but never bend backward.
      for (const j of ['elbowL', 'elbowR'] as const) {
        if (rig.rot[j].x > 0.04) {
          rig.rot[j].x = 0.04;
          this.vel[j][0] = Math.min(0, this.vel[j][0]);
        }
      }
      for (const j of ['kneeL', 'kneeR'] as const) {
        if (rig.rot[j].x < -0.04) {
          rig.rot[j].x = -0.04;
          this.vel[j][0] = Math.max(0, this.vel[j][0]);
        }
      }
      springCoefs(rate * OMEGA_PER_RATE * 1.1, 0.78, dt, _co);
      const hy = this.hipsYT - hipsY;
      const hz = this.hipsZT - hipsZ;
      const hx = this.hipsXT - hipsX;
      this.hipsYT = hy * _co[0] + this.hipsYV * _co[1] + hipsY;
      this.hipsZT = hz * _co[0] + this.hipsZV * _co[1] + hipsZ;
      this.hipsXT = hx * _co[0] + this.hipsXV * _co[1] + hipsX;
      this.hipsYV = hy * _co[2] + this.hipsYV * _co[3];
      this.hipsZV = hz * _co[2] + this.hipsZV * _co[3];
      this.hipsXV = hx * _co[2] + this.hipsXV * _co[3];
      rig.hipsY = this.hipsYT;
      rig.hipsZ = this.hipsZT;
      rig.hipsX = this.hipsXT;
    } else {
      for (const j of JOINTS) this.vel[j][0] = this.vel[j][1] = this.vel[j][2] = 0;
      this.hipsYV = this.hipsZV = this.hipsXV = 0;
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
      this.vel[j][0] = this.vel[j][1] = this.vel[j][2] = 0;
    }
    this.rig.hipsY = this.hipsYT = p.hipsY || 0;
    this.rig.hipsZ = this.hipsZT = p.hipsZ || 0;
    this.rig.hipsX = this.hipsXT = p.hipsX || 0;
    this.hipsYV = this.hipsZV = this.hipsXV = 0;
    this.rig.acro.flip = this.rig.acro.roll = this.rig.acro.hop = 0;
    this.rig.root.rotation.y = 0;
    this.rig.applyPose();
  }
}
