// ============================================================================
// ELEMENTAL BRAWL — BALANCE CONFIG
// Every gameplay number lives here so the game can be tuned in one place.
//
// Conventions:
//   * Frame values (startup / active / endlag) are 60 fps frames.
//   * Times are seconds, distances are meters, speeds are meters/second.
//   * knockback = horizontal launch speed, lift = vertical launch speed.
//   * Attack types: STRIKE, RUSH, LAUNCHER, GRAB, FLURRY, SLAM, COUNTER, BEAM.
//     Everything is melee: hitboxes ride on the fighter and nothing lingers.
// ============================================================================
import type { AttackType, CharId } from '../combat/types';
import type { AnimName } from '../render/anims';

export const GLOBAL = {
  maxHealth: 100,
  capsule: { radius: 0.45, halfHeight: 0.55 },
  movement: {
    groundAccel: 92,
    airAccel: 24,
    sprintMult: 1.55,
    blockSpeedMult: 0.3,
    turnRate: 16,
    coyoteTime: 0.1,
    moveSpeedDuringAttack: 0.15,
  },
  dash: { speed: 24, duration: 0.18, cooldown: 1.2, endMomentum: 0.35 },
  /** Directional dashes: forward lunge, side cartwheel, back flip, and one air dash per jump. */
  dashes: { fwd: { speed: 28, duration: 0.2 }, side: { speed: 24, duration: 0.24 }, back: { speed: 22, duration: 0.26 }, air: { speed: 25, duration: 0.2 }, endMomentum: 0.4, attackWindow: 0.25 },
  slide: { speed: 20, endSpeed: 8, duration: 0.55, cooldown: 1.0, minSpeed: 6 },
  doubleJump: 0.95,
  /** High-fall landing roll and squash thresholds (vertical speed at touchdown). */
  landing: { roll: -17, squash: -9 },
  /**
   * Input buffer: a press stays alive for `buffer` seconds once the fighter
   * is (nearly) able to act, and is held through hitstop and recovery for up
   * to `maxHold` seconds so chained inputs are never dropped.
   */
  input: { buffer: 0.28, maxHold: 0.6 },
  /** Burst Cancel: block + dash during a move spends Ultimate meter to cancel its recovery. */
  burst: { cost: 25, invuln: 0.2 },
  /** Combo scaling on the defender: hitstun and damage shrink as a combo gets long. */
  combo: { window: 1.1, stunDecayFrom: 3, stunDecay: 0.06, stunMin: 0.55, dmgDecayFrom: 4, dmgDecay: 0.045, dmgMin: 0.5 },
  /** Physics impacts (Rapier contact forces) above this make noise and shake. */
  impact: { threshold: 260, ref: 2600, cooldown: 0.07 },
  /** Evasive: break out of a combo (hitstun or ragdoll) on a long cooldown. */
  recover: { cooldown: 14, speed: 22, duration: 0.24, minRagdollTime: 0.12, invuln: 0.4, pushRadius: 3.2, push: 9 },
  block: { guardMax: 40, guardRegen: 14, guardRegenDelay: 0.8, chip: 0.15, frontDot: 0.2, guardBreakStun: 1.1, blockstun: 0.14 },
  hitstun: { light: 0.36, m1: 0.42 },
  ragdoll: { min: 0.7, max: 2.2, juggleLimit: 5, juggleKnockbackDecay: 0.85, launchThreshold: 13 },
  getup: { time: 0.3, invuln: 0.5 },
  hitstop: { light: 0.045, heavy: 0.075, max: 0.14 },
  awakening: {
    duration: 20,
    dealtGain: 1.15,
    takenGain: 0.8,
    damageMult: 1.15,
    cooldownMult: 0.6,
    burstRadius: 5.5,
    burstKnockback: 13,
    burstLift: 7,
  },
  counter: { freeze: 0.7, invulnAfter: 0.3 },
  status: {
    /** Burn stacks (up to 3): each stack ticks its own damage. */
    burn: { duration: 4, tick: 0.5, damage: 1, maxStacks: 3 },
    soaked: { duration: 5, speedMult: 0.72 },
    cracked: { duration: 5, damageTakenMult: 1.15 },
    shocked: { duration: 5, stun: 0.5 },
    /** Frost slow: slower walking, dashing and cooldowns. */
    chilled: { duration: 4, cooldownRate: 0.6, dashMult: 0.65, speedMult: 0.72 },
    /** Frostbite stacks: the third freezes the target solid. */
    frostbite: { duration: 4, maxStacks: 3, freeze: 1.2 },
    /** No abilities or ultimate (basic attacks, heavy, grab and dash still work). */
    silenced: { duration: 2.5 },
    /** Heavy gravity: no jumping or dashing, slower, airborne targets slam down. */
    grounded: { duration: 2.5, speedMult: 0.75, gravity: 1.7, slam: 18 },
    /** Encased in crystal; the next hit shatters it for bonus damage. */
    crystallized: { duration: 0.9, shatterMult: 1.5 },
    /** The next hit taken deals bonus damage and discharges. */
    ionized: { duration: 5, bonus: 1.25 },
    winded: { duration: 4 },
    /** Awakening meter builds at half speed; shadow attacks deal bonus damage. */
    hexed: { duration: 4, meterGainMult: 0.5, shadowBonus: 1.1 },
    /** Cannot walk, jump or dash (attacks and blocking still work). Broken by launches. */
    rooted: { duration: 1.4 },
  },
  reactions: {
    conduct: { stun: 0.9, chainRadius: 6, chainStun: 0.6, bonus: 3 },
    thaw: { bonus: 8 },
    flare: { radius: 6, bonus: 3, burnTime: 4 },
    shatter: { knockbackMult: 1.8, bonus: 4 },
  },
  ko: { respawnTime: 2.2, spawnInvuln: 1.2, creditWindow: 8, ringOutY: -14 },
  /** Universal heavy attack: a slow launcher that shatters blocks. */
  heavy: { name: 'Heavy Strike', type: 'LAUNCHER', desc: 'A wound-up haymaker that breaks blocks and launches the target.', damage: 7, cooldown: 2.6, startup: 12, active: 5, endlag: 17, range: 2.4, knockback: 6, lift: 15 },
  /** Universal grab: unblockable, beats counters, throws the target. */
  grab: { name: 'Grab', type: 'GRAB', desc: 'Seize the enemy in front of you and hurl them away. Ignores blocks and counters.', damage: 2, cooldown: 4.5, startup: 5, active: 6, endlag: 14, range: 2.1, slamDamage: 6 },
  m1: { range: 2.3, arc: 85, chainWindow: 0.5, resetCooldown: 0.55, lunge: 4.5, launchKnockback: 15, launchLift: 10, hitKnockback: 2.4 },
  propCrash: { minSpeed: 7.5, damage: 3, slowdown: 0.7 },
  /** Launched fighters hitting the floor hard bounce off a crater. */
  groundImpact: { minSpeed: 15, restitution: 0.38, maxBounce: 9, damage: 2, damagePerSpeed: 0.12, damageMax: 6, popupSpeed: 24 },
  /** M1 finisher variants: hold jump for an uppercut, hold crouch (or be airborne) for a downslam. */
  m1Finisher: {
    uppercut: { lift: 19, knockback: 1.5, hitstun: 0.95, hang: 0.55, selfLift: 12, anim: 'uppercut' as const },
    downslam: { lift: -26, knockback: 3, ragdollTime: 0.9, anim: 'axeKick' as const, groundLift: 7 },
  },
  /** Reduced gravity on a juggled target so air combos can continue. */
  airCombo: { gravity: 0.35, maxHits: 9 },
  /** Energy dome over the arena (a sphere centered below the floor) that stops ring-outs. */
  dome: { radius: 29.4, centerY: -10, pad: 0.95, restitution: 0.42, rippleSpeed: 5, slamSpeed: 13, slamDamage: 3, slamDamagePerSpeed: 0.18, slamDamageMax: 8 },
};

export interface MoveNumbers {
  name: string;
  type: AttackType;
  desc: string;
  damage: number;
  cooldown: number;
  startup: number;
  active: number;
  endlag: number;
  [extra: string]: unknown;
}


export interface CharacterNumbers {
  stats: {
    walkSpeed: number;
    jump: number;
    weight: number;
    airControl: number;
    dashCooldown: number;
    /** Overrides GLOBAL.maxHealth. */
    maxHealth?: number;
  };
  /** Free flight (hold Space to rise, C/Ctrl to descend, sprint to fly along the camera). */
  flight?: {
    riseSpeed: number;
    airSpeedMult: number;
    flySpeed: number;
    /** How quickly hover drift and vertical speed ease toward the input (1/s). */
    hoverResponse: number;
    verticalResponse: number;
    /** How quickly cruising speed builds and fades (1/s), and the max turn rate (rad/s). */
    cruiseResponse: number;
    cruiseTurn: number;
  };
  m1: {
    damage: [number, number, number, number];
    startup: [number, number, number, number];
    active: [number, number, number, number];
    endlag: [number, number, number, number];
    anims: [AnimName, AnimName, AnimName, AnimName];
    launchKnockback: number;
    launchLift: number;
    /** Knockback of hits 1-3 (default GLOBAL.m1.hitKnockback). */
    hitKnockback?: number;
    hitLift?: number;
    /** Max lunge speed while punching (default GLOBAL.m1.lunge). */
    lunge?: number;
    /** Hit-stop for hits 1-3 and the finisher. */
    hitstop?: number;
    finisherHitstop?: number;
    /** Every M1 hit uses the heavy impact effects. */
    heavy?: boolean;
  };
  skills: Record<string, MoveNumbers>;
  awakening: { name: string; desc: string; [extra: string]: unknown };
  ultimate: MoveNumbers;
}

export const CHARACTERS = {
  // --------------------------------------------------------------------------
  vesta: {
    stats: { walkSpeed: 8.0, jump: 12.5, weight: 1.0, airControl: 1.05, dashCooldown: 1.3 },
    m1: {
      damage: [2.8, 2.8, 3.2, 5],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 18],
      anims: ['jabL', 'jabR', 'hook', 'spinKick'],
      launchKnockback: 16,
      launchLift: 10,
    },
    skills: {
      flareJab: { name: 'Flare Jab', type: 'RUSH', desc: 'Rocket forward on a jet of flame and drive a burning punch through the first enemy in your path.', damage: 8, cooldown: 9.5, startup: 7, active: 12, endlag: 15, speed: 27, range: 1.9, knockback: 12, lift: 4, hitstun: 0.5, burnTime: 3 },
      risingFlame: { name: 'Rising Flame', type: 'LAUNCHER', desc: 'A blazing uppercut that launches the target skyward and carries Vesta up after them for an air combo.', damage: 9, cooldown: 11, startup: 8, active: 7, endlag: 18, range: 2.5, knockback: 3, lift: 18, selfLift: 13, burnTime: 2 },
      blazeBarrage: { name: 'Blaze Barrage', type: 'FLURRY', desc: 'A storm of fiery punches that pins the target in place, ending in a burning hook.', damage: 1.2, cooldown: 13, startup: 6, active: 34, endlag: 16, range: 2.6, hitInterval: 0.06, finisherDamage: 8, knockback: 17, lift: 8, burnTime: 3 },
      phoenixDrop: { name: 'Phoenix Drop', type: 'SLAM', desc: 'Leap onto the target and crash down heel-first in an eruption of flame.', damage: 13, cooldown: 14, startup: 18, active: 8, endlag: 20, range: 12, radius: 3.2, knockback: 12, lift: 12, burnTime: 3 },
    },
    awakening: { name: 'Wildfire', desc: 'Every hit sets enemies ablaze and your abilities strike harder and recharge faster. Press again for Meteor Dive.' },
    ultimate: { name: 'Meteor Dive', type: 'SLAM', desc: 'Leap high and crash down on the nearest enemy as a living meteor.', damage: 24, cooldown: 0, startup: 30, active: 6, endlag: 24, radius: 5, range: 16, knockback: 18, lift: 16 },
  },
  // --------------------------------------------------------------------------
  nerissa: {
    stats: { walkSpeed: 7.9, jump: 12, weight: 1.0, airControl: 1.0, dashCooldown: 1.3 },
    m1: {
      damage: [3, 3, 3.5, 5.5],
      startup: [4, 4, 5, 8],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 18],
      anims: ['jabR', 'jabL', 'whip', 'cartwheelKick'],
      launchKnockback: 16,
      launchLift: 10,
    },
    skills: {
      riptide: { name: 'Riptide', type: 'GRAB', desc: 'Lash a water tether at a nearby enemy, reel them in and smash them into the ground. Applies Soaked.', damage: 3, cooldown: 10, startup: 8, active: 8, endlag: 16, range: 4.6, slamDamage: 9, soakTime: 4 },
      tideLash: { name: 'Tide Lash', type: 'STRIKE', desc: 'A long whip of pressurized water that cracks across everything in front of you. Applies Soaked.', damage: 8, cooldown: 9, startup: 9, active: 5, endlag: 15, range: 5.8, arc: 60, knockback: 11, lift: 4, soakTime: 3 },
      undertowKick: { name: 'Undertow Kick', type: 'LAUNCHER', desc: 'A backflipping kick wrapped in surf that launches the target and lifts Nerissa after them.', damage: 8, cooldown: 11, startup: 8, active: 8, endlag: 18, range: 2.6, knockback: 4, lift: 17, selfLift: 11, soakTime: 4 },
      stillWater: { name: 'Still Water', type: 'COUNTER', desc: 'Counter stance: absorb an incoming strike and answer with a crashing palm of water. Applies Soaked.', damage: 11, cooldown: 13, startup: 3, active: 28, endlag: 34, knockback: 15, lift: 10, soakTime: 4 },
    },
    awakening: { name: 'Maelstrom', desc: 'Every hit Soaks and drags enemies toward you, and your abilities strike harder and recharge faster. Press again for Tidal Crush.', pull: 3 },
    ultimate: { name: 'Tidal Crush', type: 'GRAB', desc: 'Surge forward, seize the target in a whirlpool and blast them skyward on a towering geyser.', damage: 22, cooldown: 0, startup: 12, active: 14, endlag: 30, range: 3.2, speed: 22, lift: 24 },
  },
  // --------------------------------------------------------------------------
  gorran: {
    stats: { walkSpeed: 7.2, jump: 11, weight: 1.35, airControl: 0.85, dashCooldown: 1.5 },
    m1: {
      damage: [3.5, 3.5, 4, 6.5],
      startup: [5, 5, 6, 9],
      active: [3, 3, 4, 5],
      endlag: [9, 9, 10, 20],
      anims: ['jabR', 'hook', 'jabL', 'hammerFist'],
      launchKnockback: 17,
      launchLift: 9,
    },
    skills: {
      landslideCharge: { name: 'Landslide Charge', type: 'RUSH', desc: 'An armored shoulder rush that bulldozes the first enemy in the way.', damage: 11, cooldown: 13, startup: 11, active: 32, endlag: 18, speed: 18, range: 1.9, knockback: 18, lift: 9 },
      quakeSlam: { name: 'Quake Slam', type: 'SLAM', desc: 'Bound onto the target and stomp the earth, launching everyone at your feet. Applies Cracked.', damage: 10, cooldown: 12, startup: 16, active: 6, endlag: 18, range: 9, radius: 4, knockback: 6, lift: 11, crackTime: 5 },
      rockBottom: { name: 'Rock Bottom', type: 'GRAB', desc: 'Seize the enemy in front of you, hoist them overhead and body-slam them into the stone. Applies Cracked.', damage: 3, cooldown: 12, startup: 7, active: 6, endlag: 14, range: 2.4, slamDamage: 13, crackTime: 5 },
      bedrock: { name: 'Bedrock', type: 'COUNTER', desc: 'Counter stance: shrug off an incoming strike and slam back with a fist of stone. Applies Cracked.', damage: 12, cooldown: 15, startup: 3, active: 28, endlag: 40, knockback: 16, lift: 12, crackTime: 5 },
    },
    awakening: { name: 'Mountain Heart', desc: 'Super armor on every move, 20% damage reduction, and harder-hitting abilities. Press again for Avalanche.', damageTakenMult: 0.8 },
    ultimate: { name: 'Avalanche', type: 'SLAM', desc: 'Leap onto the enemy with a fist the size of a boulder and bring the whole mountain down on them.', damage: 24, cooldown: 0, startup: 26, active: 6, endlag: 26, radius: 5.5, range: 14, knockback: 18, lift: 16 },
  },
  // --------------------------------------------------------------------------
  juno: {
    stats: { walkSpeed: 8.8, jump: 12.5, weight: 1.0, airControl: 1.15, dashCooldown: 1.15 },
    m1: {
      damage: [3, 3, 3.3, 5.5],
      startup: [4, 4, 4, 7],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 17],
      anims: ['jabL', 'jabR', 'kick', 'tornadoKick'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      blinkStrike: { name: 'Blink Strike', type: 'RUSH', desc: 'Flash forward in a streak of lightning and strike the first enemy in your path. Applies Shocked.', damage: 7, cooldown: 7.5, startup: 4, active: 6, endlag: 12, distance: 9, width: 1.4, knockback: 7, lift: 4, shockTime: 4 },
      chainStrike: { name: 'Chain Strike', type: 'RUSH', desc: 'A lunging strike whose current leaps to a second nearby enemy.', damage: 9, cooldown: 10.5, startup: 8, active: 8, endlag: 14, speed: 23, range: 1.9, chainRange: 7, chainDamage: 5 },
      thunderKnee: { name: 'Thunder Knee', type: 'LAUNCHER', desc: 'A crackling flying knee that launches the target and carries Juno up after them. Applies Shocked.', damage: 8, cooldown: 11, startup: 7, active: 7, endlag: 17, range: 2.4, knockback: 4, lift: 17, selfLift: 12, shockTime: 4 },
      voltFlurry: { name: 'Volt Flurry', type: 'FLURRY', desc: 'A blur of lightning-fast kicks that locks the target in place, finished with a thunderclap heel.', damage: 1, cooldown: 12, startup: 5, active: 32, endlag: 15, range: 2.6, hitInterval: 0.05, finisherDamage: 8, knockback: 15, lift: 9, shockTime: 4 },
    },
    awakening: { name: 'Overcharge', desc: 'Doubled movement speed, M1 hits chain lightning, and harder-hitting abilities. Press again for Thousand Volts.', speedMult: 2, chainDamage: 2, chainRange: 6 },
    ultimate: { name: 'Thousand Volts', type: 'RUSH', desc: 'Blink around the target striking from every angle, then drive them into the ground with a thunder kick.', damage: 4, cooldown: 0, startup: 10, active: 50, endlag: 22, range: 14, strikes: 6, finalDamage: 10, lift: 12 },
  },
  // --------------------------------------------------------------------------
  tamsin: {
    stats: { walkSpeed: 8.4, jump: 13.5, weight: 0.88, airControl: 1.4, dashCooldown: 1.25 },
    m1: {
      damage: [2.8, 2.8, 3, 5],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 18],
      anims: ['kick', 'jabR', 'spinKick', 'dropKick'],
      launchKnockback: 14,
      launchLift: 12,
    },
    skills: {
      tailwind: { name: 'Tailwind', type: 'RUSH', desc: 'An air dash usable twice before landing that clips enemies on the way.', damage: 3, cooldown: 3.35, startup: 2, active: 12, endlag: 6, speed: 24, charges: 2 },
      updraft: { name: 'Updraft', type: 'LAUNCHER', desc: 'A burst of rising wind that launches Tamsin and a nearby enemy skyward.', damage: 6.5, cooldown: 11, startup: 8, active: 4, endlag: 14, radius: 3.3, lift: 17, selfLift: 15 },
      cycloneKick: { name: 'Cyclone Kick', type: 'FLURRY', desc: 'Spin into a whirlwind of kicks that shreds everyone at arm\'s length, ending in a gale blast. Applies Winded.', damage: 1.3, cooldown: 13, startup: 6, active: 30, endlag: 15, radius: 2.8, hitInterval: 0.08, finisherDamage: 7, knockback: 15, lift: 10, windTime: 3 },
      skyfall: { name: 'Skyfall', type: 'SLAM', desc: 'Spring into the air and dive feet-first onto the target. Works from the air too.', damage: 11, cooldown: 12, startup: 13, active: 8, endlag: 17, range: 13, radius: 3, knockback: 10, lift: 13 },
    },
    awakening: { name: 'Stormborne', desc: 'Hover and fight freely in the air with harder-hitting abilities. Press again for Tempest Rush.', riseSpeed: 7, hoverFall: 1.5 },
    ultimate: { name: 'Tempest Rush', type: 'GRAB', desc: 'Catch the target in a cyclone, spin them high into the sky and spike them back down.', damage: 20, cooldown: 0, startup: 10, active: 12, endlag: 34, range: 3.4, speed: 20 },
  },
  // --------------------------------------------------------------------------
  halvard: {
    stats: { walkSpeed: 7.7, jump: 11.5, weight: 1.15, airControl: 0.95, dashCooldown: 1.45 },
    m1: {
      damage: [3, 3, 3.5, 5.5],
      startup: [5, 5, 6, 8],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 19],
      anims: ['jabL', 'jabR', 'palm', 'backfist'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      frostRush: { name: 'Frost Rush', type: 'RUSH', desc: 'Skate forward on a trail of frost and drive an ice-gauntlet punch into the first enemy. Applies Chilled.', damage: 8, cooldown: 9.5, startup: 8, active: 12, endlag: 15, speed: 25, range: 1.9, knockback: 11, lift: 4, chillTime: 4 },
      glacierUppercut: { name: 'Glacier Uppercut', type: 'LAUNCHER', desc: 'An ice-encased uppercut that launches the target and lifts Halvard after them. Applies Chilled.', damage: 10, cooldown: 12, startup: 9, active: 7, endlag: 18, range: 2.5, knockback: 3, lift: 18, selfLift: 10, chillTime: 3 },
      frostGrip: { name: 'Frost Grip', type: 'GRAB', desc: 'Grab the enemy, freeze them solid in your fist and shatter them across the arena. Applies Chilled.', damage: 3, cooldown: 13, startup: 7, active: 6, endlag: 14, range: 2.4, slamDamage: 11, chillTime: 4 },
      frozenMirror: { name: 'Frozen Mirror', type: 'COUNTER', desc: 'Counter stance: encase yourself in ice, then shatter outward into the attacker. Applies Chilled.', damage: 11, cooldown: 13, startup: 3, active: 28, endlag: 36, knockback: 15, lift: 11, chillTime: 4 },
    },
    awakening: { name: 'Absolute Zero', desc: 'Every hit Chills, you take 15% less damage, and your abilities strike harder. Press again for Glacial Execution.', damageTakenMult: 0.85 },
    ultimate: { name: 'Glacial Execution', type: 'GRAB', desc: 'Seize the target, freeze them in a block of glacier ice and shatter it with one colossal punch.', damage: 24, cooldown: 0, startup: 10, active: 10, endlag: 36, range: 3, speed: 18 },
  },
  // --------------------------------------------------------------------------
  vesper: {
    stats: { walkSpeed: 8.3, jump: 12.5, weight: 0.92, airControl: 1.2, dashCooldown: 1.2, maxHealth: 90 },
    m1: {
      damage: [2.7, 2.7, 3, 4.8],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 18],
      anims: ['jabR', 'clawSwipe', 'spin', 'flipKick'],
      launchKnockback: 14,
      launchLift: 11,
    },
    skills: {
      shadeStep: { name: 'Shade Step', type: 'RUSH', desc: 'Sink into the shadows and burst out behind the aimed enemy with a rending slash.', damage: 6, cooldown: 11, startup: 7, active: 6, endlag: 15, range: 14, fallback: 7, knockback: 9, lift: 5, hitstun: 0.45 },
      nightRend: { name: 'Night Rend', type: 'FLURRY', desc: 'A frenzy of shadow-claw slashes that holds the target in place, ending in a raking blow. Applies Hexed.', damage: 1.1, cooldown: 12, startup: 5, active: 30, endlag: 15, range: 2.6, hitInterval: 0.06, finisherDamage: 7, knockback: 14, lift: 8, hexTime: 3 },
      shadowGrasp: { name: 'Shadow Grasp', type: 'GRAB', desc: 'Shadow hands snatch an enemy within reach and drag them down into a crushing slam. Applies Hexed.', damage: 3, cooldown: 13, startup: 7, active: 8, endlag: 14, range: 3.4, slamDamage: 10, hexTime: 3 },
      fade: { name: 'Fade', type: 'COUNTER', desc: 'Counter stance: melt into shadow beneath an incoming strike and erupt behind the attacker. Applies Hexed.', damage: 10, cooldown: 14, startup: 3, active: 26, endlag: 36, knockback: 13, lift: 10, hexTime: 3 },
    },
    awakening: { name: 'Total Eclipse', desc: 'Every hit Hexes and returns 15% of its damage as health, Shade Step recharges twice as fast, and abilities hit harder. Press again for Eclipse Execution.', lifesteal: 0.15, hexTime: 3 },
    ultimate: { name: 'Eclipse Execution', type: 'RUSH', desc: 'Vanish, then tear into the target from five directions at once before a final crushing slash.', damage: 4, cooldown: 0, startup: 12, active: 46, endlag: 22, range: 14, strikes: 5, finalDamage: 10, lift: 14, hexTime: 5 },
  },
  // --------------------------------------------------------------------------
  briar: {
    stats: { walkSpeed: 7.5, jump: 11.5, weight: 1.12, airControl: 0.9, dashCooldown: 1.5, maxHealth: 95 },
    m1: {
      damage: [3.2, 3.2, 3.6, 6],
      startup: [5, 5, 6, 8],
      active: [3, 3, 4, 5],
      endlag: [8, 8, 9, 19],
      anims: ['jabR', 'hook', 'whip', 'hammerFist'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      briarRush: { name: 'Briar Rush', type: 'RUSH', desc: 'An armored shoulder charge bristling with thorns that tangles the first enemy hit. Applies Rooted.', damage: 8, cooldown: 10, startup: 9, active: 14, endlag: 16, speed: 21, range: 1.9, knockback: 12, lift: 5, rootTime: 0.6 },
      brambleUppercut: { name: 'Bramble Uppercut', type: 'LAUNCHER', desc: 'A vine-wrapped uppercut that hurls the target skyward and lifts Briar after them.', damage: 9, cooldown: 12, startup: 9, active: 7, endlag: 19, range: 2.5, knockback: 3, lift: 17, selfLift: 9 },
      strangleVine: { name: 'Strangle Vine', type: 'GRAB', desc: 'Lash a thorned vine at an enemy within reach, reel them in and slam them down. Applies Rooted.', damage: 3, cooldown: 13, startup: 9, active: 8, endlag: 14, range: 5, slamDamage: 10, rootTime: 0.8 },
      thornskin: { name: 'Thornskin', type: 'COUNTER', desc: 'Counter stance: bark armor bristles with thorns that impale the attacker. Applies Rooted.', damage: 11, cooldown: 14, startup: 3, active: 28, endlag: 36, knockback: 12, lift: 9, rootTime: 0.7 },
    },
    awakening: { name: 'Full Bloom', desc: 'Regenerate 1.5 health per second, every hit briefly Roots, and abilities hit harder. Press again for Worldroot Crush.', regen: 1.5, rootTime: 0.3 },
    ultimate: { name: 'Worldroot Crush', type: 'GRAB', desc: 'Giant roots burst up around the target, wrap them tight and slam them into the ground again and again.', damage: 7, cooldown: 0, startup: 14, active: 10, endlag: 44, range: 8, finalDamage: 12, heal: 20 },
  },
  // --------------------------------------------------------------------------
  // Orion Vance, "The Paragon": an intentionally overpowered flying brawler.
  paragon: {
    stats: { walkSpeed: 8.6, jump: 13.5, weight: 1.6, airControl: 1.6, dashCooldown: 1.0, maxHealth: 150 },
    flight: { riseSpeed: 9.5, airSpeedMult: 1.35, flySpeed: 26, hoverResponse: 4.5, verticalResponse: 5.5, cruiseResponse: 2.6, cruiseTurn: 3.4 },
    m1: {
      damage: [5, 5, 6, 10],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 15],
      anims: ['jabL', 'jabR', 'hook', 'dashPunch'],
      launchKnockback: 38,
      launchLift: 13,
      hitKnockback: 7,
      hitLift: 1.5,
      lunge: 9,
      hitstop: 0.07,
      finisherHitstop: 0.13,
      heavy: true,
    },
    skills: {
      rocketPunch: { name: 'Rocket Punch', type: 'RUSH', desc: 'Blast forward faster than sound and drive a fist through the first enemy. Flies along your aim in the air.', damage: 16, cooldown: 7, startup: 6, active: 16, endlag: 14, dashSpeed: 42, range: 2.2, knockback: 42, lift: 12 },
      searingGaze: { name: 'Searing Gaze', type: 'BEAM', desc: 'Twin beams of white-hot light from the eyes that sweep with your aim. Applies Burn.', damage: 1.6, cooldown: 10, startup: 8, active: 156, endlag: 14, range: 32, tick: 0.08, burnTime: 3 },
      pistonBarrage: { name: 'Piston Barrage', type: 'FLURRY', desc: 'A storm of pile-driver punches that ends with a knockout blow.', damage: 1.5, cooldown: 11, startup: 5, active: 40, endlag: 16, range: 2.6, hitInterval: 0.055, finisherDamage: 11, knockback: 40, lift: 13 },
      planetBreaker: { name: 'Planet Breaker', type: 'SLAM', desc: 'Rocket skyward and dive fist-first onto the target, cratering everything at the point of impact.', damage: 22, cooldown: 14, startup: 22, active: 8, endlag: 22, radius: 5.5, range: 18, knockback: 32, lift: 18 },
    },
    awakening: { name: 'Unbound', desc: 'Super armor, 40% damage reduction, 50% more speed, every punch sends out a shockwave, and abilities hit harder. Press again for Worldbreaker.', speedMult: 1.5, damageTakenMult: 0.6, shockRadius: 4, shockDamage: 4 },
    ultimate: { name: 'Worldbreaker', type: 'RUSH', desc: 'Charge a single punch, then rocket into the target and split the arena with the impact.', damage: 38, cooldown: 0, startup: 36, active: 14, endlag: 30, speed: 46, length: 34, width: 4.5, knockback: 60, lift: 20 },
  },
} satisfies Record<CharId, CharacterNumbers>;

/** Bot difficulty tuning. Lower difficulties react slower and make more mistakes. */
export const AI_DIFFICULTY = {
  easy: { reaction: 0.45, aggression: 0.45, blockChance: 0.15, counterChance: 0.05, recoverChance: 0.2, skillRate: 0.35, comboDrop: 0.35, aimError: 0.35, dodgeChance: 0.1, awakenUse: 0.5 },
  medium: { reaction: 0.28, aggression: 0.65, blockChance: 0.35, counterChance: 0.2, recoverChance: 0.55, skillRate: 0.6, comboDrop: 0.15, aimError: 0.18, dodgeChance: 0.25, awakenUse: 0.85 },
  hard: { reaction: 0.15, aggression: 0.85, blockChance: 0.55, counterChance: 0.4, recoverChance: 0.9, skillRate: 0.85, comboDrop: 0.03, aimError: 0.06, dodgeChance: 0.4, awakenUse: 1 },
} as const;

export type Difficulty = keyof typeof AI_DIFFICULTY;

export const MODES = {
  ffa: { koTarget: 10, maxBots: 7 },
  duel: { rounds: 3, winsNeeded: 2 },
};
