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
import type { AttackType, BaseCharId } from '../combat/types';
import type { AnimName } from '../render/anims';

export const GLOBAL = {
  maxHealth: 100,
  capsule: { radius: 0.45, halfHeight: 0.55 },
  /**
   * Melee hitboxes. A strike is a capsule from the attacker's chest, aimed within the move's arc
   * and up or down by at most `maxPitch` degrees toward the target, tested against the target's
   * body capsule (hurtbox). The striking limb's own capsule and the attacker's path since the last
   * frame are tested too, so fast lunges and wide swings can't pass through a body.
   * `reachBonus` is added to a move's range (measured to the target's surface).
   * `limbMax` ignores a limb further than that from the chest (the pose lags a teleport).
   * `contact` is the gap between two bodies that always counts as a hit, whatever the facing.
   * `heightSlack` widens each move's old vertical window, now that the capsules decide.
   */
  hitbox: { radius: 0.38, hurtPad: 0.06, maxPitch: 62, reachBonus: 0, limbRadius: 0.3, limbMax: 1.6, contact: 0.12, heightSlack: 0.6 },
  movement: {
    groundAccel: 92,
    airAccel: 28,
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
    /** Waterlogged: takes extra knockback (and conducts lightning). */
    soaked: { duration: 5, knockbackMult: 1.25 },
    cracked: { duration: 5, damageTakenMult: 1.15 },
    /** The next hit stuns; two stacks (Overload) stun for much longer. */
    shocked: { duration: 5, stun: 0.5, maxStacks: 2, overloadStun: 1.1 },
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
    /** Knocked breathless: cannot jump or double jump. */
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
  /**
   * Aerial combat.
   *  - skyChase: jump within `window` s of launching someone to leap after them (homing, like a pursuit).
   *  - hang: an attacker whose aerial hit lands floats at `gravity` for `time` s so the string goes on.
   *  - homing: aerial basic hits lunge toward an airborne target within `range` at up to `speed`.
   *  - meteorSpike / skyLaunch: the fourth basic hit in the air (crouch or neutral = spike, jump = launch).
   *  - risingKnee: heavy straight out of a dash, a launcher that carries the attacker up with the target.
   *  - hammerSpike: heavy in the air, a two-fisted spike that bounces the target off the floor.
   *  - perfect: Perfect Impact — press the next basic hit `from`–`to` s after the last one lands.
   */
  air: {
    skyChase: { window: 1.0, speed: 27, maxTime: 0.5, stopDist: 1.6, range: 14, minRise: 0.8 },
    hang: { time: 0.36, gravity: 0.2, maxVy: 1.2 },
    /** Rise speed after an uppercut, as a share of the target's launch speed; M1 recharge after a landed launcher finisher. */
    carry: 0.93,
    launchReset: 0.1,
    homing: { range: 5.5, speed: 13 },
    meteorSpike: { lift: -31, knockback: 2.5, ragdollTime: 1.0, damageMult: 1.2 },
    skyLaunch: { lift: 13, knockback: 1.2, hitstun: 0.95, hang: 0.45, selfLift: 11 },
    risingKnee: { name: 'Rising Knee', desc: 'Heavy out of a dash: a flying knee that launches the target and carries you up after them.', damage: 7, startup: 6, active: 7, endlag: 16, range: 2.4, knockback: 2, lift: 19, hitstun: 1.0, hang: 0.6, selfLift: 13, window: 0.3 },
    hammerSpike: { name: 'Hammer Spike', desc: 'Heavy in the air: dive at the target and hammer them into the floor so they bounce.', damage: 8, startup: 8, active: 10, endlag: 16, range: 2.5, knockback: 3, lift: -33, dive: 15, ragdollTime: 1.1 },
    perfect: { from: 0.03, to: 0.16, damageMult: 1.6, hitstop: 0.17, meter: 8, botChance: { easy: 0, medium: 0.08, hard: 0.2 } },
  },
  /**
   * Acrobatic movement: kick off the dome wall in mid-air, chase a launched
   * enemy with a homing dash, jump out of a landed skill, and dive-kick out of
   * an air dash. Dashes also recharge a little faster than their listed cooldown.
   */
  acro: {
    wallKick: { reach: 1.7, push: 10.5, up: 11.5, max: 2 },
    pursuit: { window: 1.1, range: 15, speed: 31, maxTime: 0.42, stopDist: 1.8, cone: 0.35 },
    jumpCancel: { jumpMult: 0.85 },
    diveKick: { speed: 25, damage: 4.5, knockback: 8, lift: 8, spike: 20, bounce: 9.5 },
    dashCooldownMult: 0.85,
  },
  /** Skill combinations: how long after the first skill the follow-up still counts. */
  skillCombo: { window: 0.9 },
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
  /** Skill-combination variants (see CharacterDef.combos). */
  combos?: Record<string, MoveNumbers>;
  awakening: { name: string; desc: string; [extra: string]: unknown };
  ultimate: MoveNumbers;
}

export const CHARACTERS = {
  // --------------------------------------------------------------------------
  vesta: {
    stats: { walkSpeed: 7.7, jump: 12.5, weight: 1.0, airControl: 1.05, dashCooldown: 1.35 },
    m1: {
      damage: [2.6, 2.6, 3, 4.6],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 18],
      anims: ['jabL', 'jabR', 'hook', 'spinKick'],
      launchKnockback: 16,
      launchLift: 10,
    },
    skills: {
      meteorHeel: { name: 'Meteor Heel', type: 'SLAM', desc: 'Front-flip onto the target and crash down heel-first in a pillar of flame. Landing on a target that was already Burning refunds half the cooldown.', damage: 8, cooldown: 11, startup: 14, active: 8, endlag: 15, range: 12, radius: 2.6, knockback: 8, lift: 12, burnTime: 4, refund: 0.5 },
      risingFlame: { name: 'Rising Flame', type: 'LAUNCHER', desc: 'Reversal: an invulnerable blazing somersault kick that launches the target and carries Vesta up after them.', damage: 8, cooldown: 13.5, startup: 6, active: 8, endlag: 22, range: 2.5, knockback: 3, lift: 18, selfLift: 13, burnTime: 3 },
      blazeBarrage: { name: 'Blaze Barrage', type: 'FLURRY', desc: 'A storm of fiery punches. The finishing butterfly kick detonates every Burn stack on the target for a burst of bonus damage.', damage: 1.1, cooldown: 13, startup: 6, active: 32, endlag: 16, range: 2.6, hitInterval: 0.06, finisherDamage: 5, knockback: 17, lift: 8, detonate: 4 },
      flameWheel: { name: 'Flame Wheel', type: 'RUSH', desc: 'Cartwheel forward wrapped in fire, steering with your aim and scorching everyone you roll through, then burst outward.', damage: 1.4, cooldown: 14, startup: 7, active: 46, endlag: 16, speed: 12.5, radius: 1.9, hitInterval: 0.15, finisherDamage: 6, knockback: 14, lift: 8 },
    },
    combos: {
      phoenixDrop: { name: 'Phoenix Drop', type: 'SLAM', desc: 'Flip above the launched target and spike them back into the floor with a flaming heel, adding two Burn stacks.', damage: 9, cooldown: 10, startup: 7, active: 18, endlag: 14, range: 2.4, knockback: 4, spikeSpeed: 24, reach: 16 },
      infernoRave: { name: 'Inferno Rave', type: 'FLURRY', desc: 'Spring out of the wheel into a spinning storm of burning kicks around you. The last kick detonates every Burn stack.', damage: 1.1, cooldown: 13, startup: 5, active: 30, endlag: 16, radius: 2.8, finisherDamage: 6, knockback: 16, lift: 10, detonate: 4 },
      solarFlare: { name: 'Solar Flare', type: 'LAUNCHER', desc: 'Corkscrew up out of the crater in a column of fire, launching everyone around and rising after them.', damage: 8, cooldown: 13.5, startup: 4, active: 10, endlag: 20, radius: 3.2, knockback: 4, lift: 19, selfLift: 14, burnTime: 3 },
    },
    awakening: { name: 'Wildfire', desc: 'Every hit sets enemies ablaze and your abilities strike harder and recharge faster. Press again for Supernova.' },
    ultimate: { name: 'Supernova', type: 'STRIKE', desc: 'Become a star: gather heat, then explode in a nova that engulfs everything nearby in max-stack Burn and sends Vesta into Overheat.', damage: 24, cooldown: 0, startup: 30, active: 22, endlag: 26, radius: 9, knockback: 22, lift: 14 },
  },
  // --------------------------------------------------------------------------
  nerissa: {
    stats: { walkSpeed: 8.3, jump: 12.3, weight: 1.05, airControl: 1.05, dashCooldown: 1.25, maxHealth: 110 },
    m1: {
      damage: [3.3, 3.3, 3.8, 6],
      startup: [4, 4, 5, 8],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 18],
      anims: ['jabR', 'jabL', 'whip', 'cartwheelKick'],
      launchKnockback: 16,
      launchLift: 10,
    },
    skills: {
      riptide: { name: 'Riptide', type: 'GRAB', desc: 'Fire a water tether at the first enemy within 9 m and yank them right to your feet, Soaked and open for a follow-up.', damage: 5, cooldown: 7.5, startup: 8, active: 6, endlag: 13, range: 9, pullTime: 0.22, stun: 0.75, soakTime: 5 },
      tideLash: { name: 'Tide Lash', type: 'STRIKE', desc: 'A long whip of pressurized water. The tip is the sweet spot and hits twice as hard. With a full Tide meter it also unleashes a travelling Tidal Wave.', damage: 7, cooldown: 8, startup: 8, active: 5, endlag: 14, range: 6.2, arc: 60, tipFrom: 3.8, knockback: 10, lift: 4, soakTime: 4, waveDamage: 10, waveSpeed: 15 },
      breakerHandspring: { name: 'Breaker Handspring', type: 'STRIKE', desc: 'Back-handspring clear of danger (untouchable while flipping), then spring forward into a two-footed kick that Soaks and knocks the target down.', damage: 9, cooldown: 9, startup: 14, active: 12, endlag: 14, range: 2.3, knockback: 13, lift: 9, ragdoll: true, soakTime: 4 },
      stillWater: { name: 'Still Water', type: 'SHIELD', desc: 'Become still water for 1.2 s: every hit is absorbed into Tide, then the stored force bursts outward.', damage: 5, cooldown: 11, startup: 3, active: 72, endlag: 16, radius: 4.2, absorbScale: 0.6, maxDamage: 18, knockback: 14, lift: 8, soakTime: 5 },
    },
    combos: {
      maelstromLash: { name: 'Maelstrom Lash', type: 'STRIKE', desc: 'Whirl the water whip around you, lashing everyone close three times and flinging them out Soaked.', damage: 2.8, cooldown: 11, startup: 5, active: 28, endlag: 14, radius: 3.6, finisherDamage: 7, knockback: 14, lift: 7, soakTime: 5 },
      undertowSnap: { name: 'Undertow Snap', type: 'LAUNCHER', desc: 'Snap a tether onto the kicked enemy, reel them back in and meet them with a rising knee that launches them.', damage: 8, cooldown: 10, startup: 11, active: 8, endlag: 18, range: 2.6, reach: 11, knockback: 3, lift: 17, soakTime: 4 },
      geyserSpring: { name: 'Geyser Spring', type: 'LAUNCHER', desc: 'Release the stored water as a geyser that pops up everyone nearby, and ride it into an overhead bicycle kick.', damage: 9, cooldown: 9, startup: 9, active: 9, endlag: 18, range: 2.6, knockback: 5, lift: 18, geyserRadius: 3.2, geyserDamage: 4 },
    },
    awakening: { name: 'Maelstrom', desc: 'Every hit Soaks and drags enemies toward you, Tide builds twice as fast, and your abilities strike harder and recharge faster. Press again for Tidal Crush.', pull: 3 },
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
      landslideCharge: { name: 'Landslide Charge', type: 'RUSH', desc: 'A super-armored bulldozer charge that scoops up every enemy in the path, carries them along and dumps them all at the end.', damage: 3, cooldown: 13.5, startup: 11, active: 36, endlag: 18, speed: 17, radius: 1.7, finalDamage: 8, knockback: 20, lift: 9 },
      moonsaultPress: { name: 'Moonsault Press', type: 'SLAM', desc: 'Spring into a super-armored backflip and come crashing down body-first on the target. The impact cracks the floor in a wide ring and pops up everyone near it. Applies Cracked.', damage: 9, cooldown: 12, startup: 18, active: 8, endlag: 20, range: 11, radius: 3.4, knockback: 9, lift: 13, crackTime: 5 },
      rockBottom: { name: 'Rock Bottom', type: 'GRAB', desc: 'Seize the enemy, even through super armor, and suplex them into the stone. Their armor stays broken for 4 s. Applies Cracked.', damage: 3, cooldown: 12, startup: 7, active: 6, endlag: 14, range: 2.4, slamDamage: 13, crackTime: 5, armorBreak: 4 },
      bedrock: { name: 'Bedrock', type: 'SHIELD', desc: 'Root into the earth for 1.2 s with super armor, taking only a third of incoming damage. Everything you soaked comes back out as a shockwave.', damage: 5, cooldown: 15, startup: 4, active: 72, endlag: 22, takenMult: 0.5, storeScale: 0.8, maxDamage: 22, radius: 4.5, knockback: 12, lift: 10, crackTime: 5 },
    },
    combos: {
      summitSplash: { name: 'Summit Splash', type: 'SLAM', desc: 'Springboard off the suplex and land a body splash on the enemy you just planted, cracking the floor around them.', damage: 8, cooldown: 11, startup: 14, active: 7, endlag: 18, range: 8, radius: 2.8, knockback: 7, lift: 11, crackTime: 5 },
      boulderRoll: { name: 'Boulder Roll', type: 'RUSH', desc: 'Burst out of Bedrock curled into a super-armored boulder that rolls along your aim, battering everyone it runs over before it bursts.', damage: 1.6, cooldown: 13.5, startup: 6, active: 40, endlag: 16, radius: 2, finisherDamage: 8, knockback: 18, lift: 10 },
      mountainDriver: { name: 'Mountain Driver', type: 'GRAB', desc: 'Snatch an enemy out of the air, even mid-tumble, hoist them overhead and drive them head-first into the stone. Breaks armor and Cracks.', damage: 3, cooldown: 12, startup: 4, active: 9, endlag: 16, range: 3.4, slamDamage: 11, crackTime: 5, armorBreak: 4 },
    },
    awakening: { name: 'Mountain Heart', desc: 'Super armor on every move, 20% damage reduction, Grit builds faster, and harder-hitting abilities. Press again for Avalanche.', damageTakenMult: 0.8 },
    ultimate: { name: 'Avalanche', type: 'SLAM', desc: 'Pound the ground and call a mountain down from the sky: a colossal boulder tracks the target and crushes everything beneath it.', damage: 24, cooldown: 0, startup: 18, active: 40, endlag: 20, radius: 5.5, range: 24, height: 24, knockback: 18, lift: 16 },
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
      arcDash: { name: 'Arc Dash', type: 'RUSH', desc: 'Pinball through up to three nearby enemies in a chain of lightning hops, Shocking each one and ending behind the last.', damage: 5.5, cooldown: 9, startup: 4, active: 18, endlag: 12, range: 9, chainRange: 7, hops: 3, distance: 9, knockback: 4, lift: 3, shockTime: 4 },
      stormScissors: { name: 'Storm Scissors', type: 'STRIKE', desc: 'A front-flip scissor kick crackling with lightning that Overloads the target: the next hit they take from anyone stuns them for over a second.', damage: 6.5, cooldown: 7, startup: 8, active: 7, endlag: 14, range: 2.5, knockback: 6, lift: 3, hitstun: 0.45, overloadTime: 6 },
      thunderKnee: { name: 'Thunder Knee', type: 'LAUNCHER', desc: 'A flying knee that crosses 6 m in a flash and launches the target, carrying Juno up after them. Applies Shocked.', damage: 8.5, cooldown: 11, startup: 6, active: 16, endlag: 17, distance: 6, range: 1.9, knockback: 4, lift: 17, selfLift: 12, shockTime: 4 },
      voltFlurry: { name: 'Volt Flurry', type: 'FLURRY', desc: 'Dump every Static pip into a blur of spinning kicks: each pip makes it faster and the finisher heavier. At three pips the finisher calls down a thunderbolt.', damage: 1.1, cooldown: 12, startup: 5, active: 30, endlag: 15, range: 2.6, hitInterval: 0.06, finisherDamage: 6, pipDamage: 4, knockback: 15, lift: 9 },
    },
    combos: {
      skyfallRave: { name: 'Skyfall Rave', type: 'FLURRY', desc: 'Hang in the air beside the launched target and unload a storm of spinning kicks, then spike them back down with a thunder heel.', damage: 1, cooldown: 12, startup: 4, active: 26, endlag: 14, range: 2.6, finisherDamage: 8, knockback: 6, spikeSpeed: 24, hitstop: 0.11 },
      reboundKnee: { name: 'Rebound Knee', type: 'LAUNCHER', desc: 'Kick off the last enemy in the chain into a homing flying knee that launches its target and Overloads it.', damage: 8, cooldown: 11, startup: 5, active: 14, endlag: 16, range: 2, reach: 11, knockback: 4, lift: 17, overloadTime: 6 },
      chainOverload: { name: 'Chain Overload', type: 'RUSH', desc: 'An Arc Dash that Overloads everyone in the chain instead of merely Shocking them.', damage: 5, cooldown: 9, startup: 4, active: 18, endlag: 12, overloadTime: 6 },
    },
    awakening: { name: 'Overcharge', desc: 'Doubled movement speed, M1 hits chain lightning, Static never decays, and harder-hitting abilities. Press again for Thunderhead.', speedMult: 2, chainDamage: 2, chainRange: 6 },
    ultimate: { name: 'Thunderhead', type: 'BEAM', desc: 'Rise into the sky and summon a storm over the whole arena: every enemy, anywhere, is struck by lightning three times, the last bolt launching them.', damage: 6, cooldown: 0, startup: 20, active: 96, endlag: 18, strikes: 3, finalDamage: 9, lift: 15 },
  },
  // --------------------------------------------------------------------------
  tamsin: {
    stats: { walkSpeed: 8.7, jump: 13.5, weight: 0.92, airControl: 1.4, dashCooldown: 1.25 },
    m1: {
      damage: [3.4, 3.4, 3.6, 6],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 17],
      anims: ['kick', 'jabR', 'spinKick', 'dropKick'],
      launchKnockback: 14,
      launchLift: 12,
    },
    skills: {
      tailwind: { name: 'Tailwind', type: 'RUSH', desc: 'An air dash with two charges per jump (three with half a Gale meter) that clips enemies on the way.', damage: 6, cooldown: 3.35, startup: 2, active: 12, endlag: 6, speed: 24, charges: 2 },
      updraft: { name: 'Updraft', type: 'LAUNCHER', desc: 'A burst of rising wind that launches every enemy around Tamsin and lifts her up with them.', damage: 8.5, cooldown: 8.5, startup: 8, active: 4, endlag: 14, radius: 3.5, lift: 17, selfLift: 15 },
      cycloneKick: { name: 'Cyclone Kick', type: 'FLURRY', desc: 'Become a steerable whirlwind of kicks that sucks nearby enemies in and drags them along, ending in a gale blast. Applies Winded.', damage: 1.8, cooldown: 12, startup: 6, active: 34, endlag: 15, radius: 2.9, pullRadius: 5.5, pull: 9, hitInterval: 0.08, finisherDamage: 8, knockback: 15, lift: 10, windTime: 3 },
      downburst: { name: 'Downburst', type: 'SLAM', desc: 'From the air, blast a column of wind straight down that spikes everyone below into the floor, bouncing Tamsin back up with a Tailwind charge restored. Applies Winded.', damage: 13, cooldown: 8, startup: 9, active: 6, endlag: 13, radius: 2.9, depth: 16, bounce: 13, windTime: 3 },
    },
    combos: {
      skyCyclone: { name: 'Sky Cyclone', type: 'FLURRY', desc: 'Hover among the enemies you just launched and keep them juggled in a whirlwind of kicks, then scatter them with a gale blast. Applies Winded.', damage: 1.5, cooldown: 12, startup: 4, active: 30, endlag: 14, radius: 3.2, tickLift: 4, finisherDamage: 8, knockback: 15, lift: 12, windTime: 3 },
      falconDive: { name: 'Falcon Dive', type: 'SLAM', desc: 'Pull out of the air dash into a homing drill kick that spikes the target into the floor, bouncing Tamsin back up with a Tailwind charge restored.', damage: 11, cooldown: 8, startup: 5, active: 20, endlag: 12, range: 2.3, reach: 16, knockback: 3, spikeSpeed: 26, windTime: 3 },
      twisterLaunch: { name: 'Twister Launch', type: 'LAUNCHER', desc: 'The cyclone erupts into a twister that hurls everyone caught in it sky-high, with Tamsin riding it up after them.', damage: 9.5, cooldown: 9.5, startup: 4, active: 6, endlag: 14, radius: 4.2, knockback: 3, lift: 22, selfLift: 17, windTime: 3 },
    },
    awakening: { name: 'Stormborne', desc: 'Hover and fight freely in the air, Gale stays full, and abilities hit harder. Press again for Tempest Rush.', riseSpeed: 7, hoverFall: 1.5 },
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
      shieldBash: { name: 'Shield Bash', type: 'RUSH', desc: 'Slam forward behind a shield of ice, shoving everyone in front far away. Applies Chilled and a stack of Frostbite.', damage: 8.5, cooldown: 7.5, startup: 7, active: 10, endlag: 15, speed: 14, range: 2.5, arc: 140, knockback: 24, lift: 3, chillTime: 3 },
      pillarVault: { name: 'Pillar Vault', type: 'SLAM', desc: 'An ice pillar bursts up under Halvard, popping up anyone beside him and catapulting him into a front flip; he comes down heel-first on the target up to 11 m away and launches them. Adds Frostbite.', damage: 10, cooldown: 9.5, startup: 18, active: 8, endlag: 15, range: 11, radius: 2.4, knockback: 4, lift: 17, pillarRadius: 1.9, pillarDamage: 5, pillarLift: 14 },
      glacialLock: { name: 'Glacial Lock', type: 'GRAB', desc: 'Grab the enemy, freeze them into a block of ice and kick it across the floor, bowling over everyone in the way.', damage: 3, cooldown: 13, startup: 7, active: 6, endlag: 16, range: 2.4, slamDamage: 9, slideSpeed: 20, slideTime: 0.75, bowlDamage: 10 },
      frozenMirror: { name: 'Frozen Mirror', type: 'COUNTER', desc: 'A split-second parry. Catch any attack, even a projectile, and the attacker is frozen solid on the spot.', damage: 4, cooldown: 12, startup: 2, active: 12, endlag: 30, knockback: 2, lift: 0 },
    },
    combos: {
      mirrorSpire: { name: 'Mirror Spire', type: 'SLAM', desc: 'Vault off an ice pillar onto the attacker you just froze and shatter them for heavy bonus damage.', damage: 9, cooldown: 9.5, startup: 14, active: 7, endlag: 15, range: 11, radius: 2.4, knockback: 6, lift: 16, shatterDamage: 7 },
      icebergSuplex: { name: 'Iceberg Suplex', type: 'GRAB', desc: 'Pluck an enemy out of the air after the vault and suplex them into a crater of ice, adding two Frostbite stacks.', damage: 3, cooldown: 13, startup: 4, active: 9, endlag: 16, range: 3.4, slamDamage: 11 },
      glacierRam: { name: 'Glacier Ram', type: 'RUSH', desc: 'Charge after the sliding ice block behind your shield; ramming a frozen enemy shatters the ice for bonus damage.', damage: 8.5, cooldown: 7.5, startup: 5, active: 14, endlag: 15, shatterDamage: 6 },
    },
    awakening: { name: 'Absolute Zero', desc: 'Every hit Chills, you take 15% less damage, Glacier Armor regenerates twice as fast, and your abilities strike harder. Press again for Blizzard Prison.', damageTakenMult: 0.85 },
    ultimate: { name: 'Blizzard Prison', type: 'SLAM', desc: 'Raise a dome of glacier ice around yourself that freezes everyone inside, then shatter it outward.', damage: 20, cooldown: 0, startup: 16, active: 60, endlag: 24, radius: 7, freeze: 1.3, knockback: 16, lift: 15 },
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
      shadowSwap: { name: 'Shadow Swap', type: 'GRAB', desc: 'Trade places with an enemy up to 12 m away through the shadows. They come out disoriented, turned around and Hexed.', damage: 3, cooldown: 11, startup: 8, active: 4, endlag: 12, range: 12, fallback: 6, stun: 0.6, hexTime: 3 },
      nightRend: { name: 'Night Rend', type: 'FLURRY', desc: 'A frenzy of shadow-claw slashes that drinks the target: every hit heals Vesper for part of the damage. Applies Hexed.', damage: 1.1, cooldown: 12, startup: 5, active: 30, endlag: 15, range: 2.6, hitInterval: 0.06, finisherDamage: 7, knockback: 14, lift: 8, hexTime: 3, lifesteal: 0.35 },
      crescentFlip: { name: 'Crescent Flip', type: 'LAUNCHER', desc: 'Fall back into an overhead bicycle kick trailing a crescent of shadow. It launches the target, Hexes them and leaves Vesper hanging in the air right after them.', damage: 9, cooldown: 11, startup: 8, active: 8, endlag: 16, range: 2.6, knockback: 4, lift: 17, hexTime: 3 },
      fade: { name: 'Fade', type: 'COUNTER', desc: 'Phase out of reality and drift back. If any attack passes through you, reappear behind the attacker and strike. Applies Hexed.', damage: 10, cooldown: 14, startup: 2, active: 30, endlag: 30, drift: 7, knockback: 13, lift: 10, hexTime: 3 },
    },
    combos: {
      backstabFrenzy: { name: 'Backstab Frenzy', type: 'FLURRY', desc: 'Strike your swapped prey from behind with a claw frenzy that hits 30% harder and drinks twice as much health.', damage: 1.1, cooldown: 12, startup: 3, active: 30, endlag: 15, lifesteal: 0.35 },
      eclipseFlip: { name: 'Eclipse Flip', type: 'LAUNCHER', desc: 'Lunge at the attacker you just faded through and bicycle-kick them into the air. The kick cannot be blocked and Hexes.', damage: 10, cooldown: 11, startup: 4, active: 10, endlag: 16, range: 2.4, reach: 10, knockback: 4, lift: 18, unblockable: true, hexTime: 3 },
      moonfallSwap: { name: 'Moonfall Swap', type: 'SLAM', desc: 'Swap into the air right above the enemy you launched and drive them into the ground with a shadow axe kick.', damage: 9, cooldown: 11, startup: 6, active: 16, endlag: 14, range: 2.4, reach: 14, knockback: 3, spikeSpeed: 24, hexTime: 3 },
    },
    awakening: { name: 'Total Eclipse', desc: 'Every hit Hexes and returns 15% of its damage as health, Shadow Swap recharges twice as fast, and abilities hit harder. Press again for Eclipse Execution.', lifesteal: 0.15, hexTime: 3 },
    ultimate: { name: 'Eclipse Execution', type: 'RUSH', desc: 'Vanish and blink between every enemy within 14 m, cutting each of them down, then finish them all with one crushing slash.', damage: 4, cooldown: 0, startup: 12, active: 50, endlag: 22, range: 14, strikes: 6, maxTargets: 5, finalDamage: 10, lift: 14, hexTime: 5 },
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
      grappleVine: { name: 'Grapple Vine', type: 'RUSH', desc: 'Hook a vine onto an enemy up to 12 m away, or onto the floor ahead, and haul yourself there. Arriving on an enemy ends in a thorned kick.', damage: 8, cooldown: 8, startup: 6, active: 6, endlag: 12, range: 12, floorDist: 10, pullTime: 0.3, knockback: 9, lift: 6 },
      thornPinwheel: { name: 'Thorn Pinwheel', type: 'FLURRY', desc: 'Drop into a breakdance windmill of thorned kicks that batters everyone around Briar, then Roots them all. Roots last longer at higher Growth.', damage: 1.7, cooldown: 9.5, startup: 7, active: 30, endlag: 15, radius: 3.2, finisherDamage: 6, knockback: 6, lift: 3, hitstun: 0.45, rootTime: 1.2 },
      strangleVine: { name: 'Strangle Vine', type: 'GRAB', desc: 'Leash an enemy within 7 m for 3 s. If they stray more than 5 m away, the vine yanks them back with a lash.', damage: 3, cooldown: 13, startup: 8, active: 6, endlag: 12, range: 7, leash: 5, duration: 3, yankDamage: 3.5, tick: 1.5 },
      thornskin: { name: 'Thornskin', type: 'SHIELD', desc: 'Grow thorn armor for 4 s: take 20% less damage, and every melee attacker takes recoil damage and is Rooted.', damage: 3, cooldown: 15, startup: 10, active: 4, endlag: 10, duration: 4.5, recoil: 0.4, reduce: 0.7, rootTime: 0.7 },
    },
    combos: {
      vineCyclone: { name: 'Vine Cyclone', type: 'FLURRY', desc: 'Land from the grapple straight into a windmill with vines lashing out around you, dragging enemies in from 6 m and Rooting them at the end.', damage: 1.5, cooldown: 9.5, startup: 4, active: 32, endlag: 15, radius: 4, pullRadius: 6, pull: 8, finisherDamage: 6, knockback: 6, lift: 3, hitstun: 0.45, rootTime: 1.2 },
      slingKick: { name: 'Sling Kick', type: 'RUSH', desc: 'Reel yourself in along the leash and hit the leashed enemy feet-first with a flying drop kick that Roots them.', damage: 9, cooldown: 8, startup: 4, active: 16, endlag: 13, range: 2.2, reach: 12, knockback: 9, lift: 4, hitstun: 0.6, rootTime: 1 },
      brambleStorm: { name: 'Bramble Storm', type: 'STRIKE', desc: 'Shed the thorn armor in a whirling storm of thorns that tears into everyone within 6 m and Roots them.', damage: 8, cooldown: 9.5, startup: 8, active: 6, endlag: 16, radius: 6, knockback: 7, lift: 3, hitstun: 0.5, rootTime: 1 },
    },
    awakening: { name: 'Full Bloom', desc: 'Regenerate 1.5 health per second, every hit briefly Roots, Growth climbs faster, and abilities hit harder. Press again for Worldroot Crush.', regen: 1.5, rootTime: 0.3 },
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
      searingGaze: { name: 'Searing Gaze', type: 'BEAM', desc: 'Twin beams of white-hot light from the eyes that sweep with your aim, drawn slightly toward foes near your crosshair. Applies Burn.', damage: 1.6, cooldown: 10, startup: 8, active: 108, endlag: 14, range: 32, tick: 0.08, burnTime: 3, assistCone: 14, assistPull: 0.45, assistRate: 12 },
      pistonBarrage: { name: 'Piston Barrage', type: 'FLURRY', desc: 'A storm of pile-driver punches that ends with a knockout blow.', damage: 1.5, cooldown: 11, startup: 5, active: 40, endlag: 16, range: 2.6, hitInterval: 0.055, finisherDamage: 11, knockback: 40, lift: 13 },
      planetBreaker: { name: 'Planet Breaker', type: 'SLAM', desc: 'Rocket skyward and dive fist-first onto the target, cratering everything at the point of impact.', damage: 22, cooldown: 14, startup: 22, active: 8, endlag: 22, radius: 5.5, range: 18, knockback: 32, lift: 18 },
    },
    combos: {
      meteorBarrage: { name: 'Meteor Barrage', type: 'FLURRY', desc: 'Catch the target you just punched across the arena and hammer them in mid-air with piston punches, then spike them into the floor.', damage: 1.5, cooldown: 11, startup: 4, active: 34, endlag: 16, range: 2.6, reach: 26, finisherDamage: 12, knockback: 8, spikeSpeed: 30, hitstop: 0.14 },
      reboundRocket: { name: 'Rebound Rocket', type: 'LAUNCHER', desc: 'Bounce out of the crater into a corkscrewing rocket uppercut that blasts the target into the sky.', damage: 15, cooldown: 7, startup: 4, active: 14, endlag: 14, range: 2.4, reach: 20, knockback: 8, lift: 28 },
      pointBlankGaze: { name: 'Point-Blank Gaze', type: 'BEAM', desc: 'Lock eyes with the knocked-out target and fire one concentrated blast of heat vision that Burns and blows them away.', damage: 14, cooldown: 10, startup: 8, active: 6, endlag: 14, range: 9, knockback: 34, lift: 10, burnTime: 4 },
    },
    awakening: { name: 'Unbound', desc: 'Super armor, 40% damage reduction, 50% more speed, every punch sends out a shockwave, and abilities hit harder. Press again for Worldbreaker.', speedMult: 1.5, damageTakenMult: 0.6, shockRadius: 4, shockDamage: 4 },
    ultimate: { name: 'Worldbreaker', type: 'RUSH', desc: 'Charge a single punch, then rocket into the target and split the arena with the impact.', damage: 38, cooldown: 0, startup: 36, active: 14, endlag: 30, speed: 46, length: 34, width: 4.5, knockback: 60, lift: 20 },
  },
  // --------------------------------------------------------------------------
  kaelen: {
    stats: { walkSpeed: 9.0, jump: 13, weight: 0.88, airControl: 1.25, dashCooldown: 1.05, maxHealth: 92 },
    m1: {
      damage: [2.6, 2.6, 3, 4.8],
      startup: [3, 3, 4, 6],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 16],
      anims: ['jabL', 'jabR', 'kick', 'spinKick'],
      launchKnockback: 14,
      launchLift: 10,
    },
    skills: {
      phaseBlink: { name: 'Phase Blink', type: 'RUSH', desc: 'Teleport 6 m in the direction you are moving, Ionizing anyone you pass through. Spends one Flux charge (hits restore Flux).', damage: 0, cooldown: 0.4, startup: 2, active: 3, endlag: 8, distance: 6, ionTime: 5 },
      plasmaSnare: { name: 'Plasma Snare', type: 'PROJECTILE', desc: 'Drop a floating plasma node ahead (two at most). It pops on any enemy who comes close, and two nodes link with a burning fence beam. Nodes fizzle after 3.5 s.', damage: 6, cooldown: 3.5, startup: 6, active: 2, endlag: 10, place: 4, life: 3.5, trigger: 1.6, fenceDamage: 3, fenceTick: 0.35, ionTime: 5 },
      ionLance: { name: 'Ion Lance', type: 'RUSH', desc: 'Become a bolt of plasma and pierce straight through everyone on an 8 m line, ending up behind them.', damage: 8, cooldown: 9, startup: 6, active: 6, endlag: 14, length: 8, width: 1.2, knockback: 8, lift: 6 },
      fluxRupture: { name: 'Flux Rupture', type: 'SLAM', desc: 'Detonate every Plasma Snare node at once: each blast drags nearby enemies in and launches them. With no nodes out, Kaelen ruptures around himself.', damage: 9, cooldown: 10, startup: 5, active: 4, endlag: 16, radius: 4, pull: 8, selfRadius: 3, selfDamage: 6, lift: 14 },
    },
    combos: {
      phaseLance: { name: 'Phase Lance', type: 'RUSH', desc: 'Blink straight into a corkscrewing Ion Lance that hits 20% harder and leaves everyone it pierces Ionized again.', damage: 8, cooldown: 9, startup: 3, active: 6, endlag: 12, ionTime: 5 },
      fluxPinwheel: { name: 'Flux Pinwheel', type: 'SLAM', desc: 'Spin out of the lance into a butterfly kick that ruptures a ring of plasma, dragging enemies in from 6 m and launching them Ionized.', damage: 9, cooldown: 10, startup: 6, active: 6, endlag: 16, radius: 3.6, pullRadius: 6, knockback: 3, lift: 15, ionTime: 5 },
      quantumFlip: { name: 'Quantum Flip', type: 'LAUNCHER', desc: 'Blink in behind an enemy and somersault-kick them into the air, rising after them.', damage: 8, cooldown: 1.5, startup: 6, active: 8, endlag: 14, range: 2.4, reach: 10, knockback: 3, lift: 16, ionTime: 5 },
    },
    awakening: { name: 'Overclock', desc: 'Flux recharges three times faster, nodes last longer, and abilities hit harder. Press again for Supercollider.' },
    ultimate: { name: 'Supercollider', type: 'PROJECTILE', desc: 'Pin the target in a plasma field and fire two orbs at them from opposite sides; they collide in a blinding detonation.', damage: 26, cooldown: 0, startup: 14, active: 36, endlag: 22, range: 18, knockback: 14, lift: 18 },
  },
  // --------------------------------------------------------------------------
  sora: {
    stats: { walkSpeed: 8.0, jump: 12.4, weight: 0.96, airControl: 1.05, dashCooldown: 1.25 },
    m1: {
      damage: [2.8, 2.8, 3.1, 5],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 17],
      anims: ['palm', 'jabR', 'backfist', 'cartwheelKick'],
      launchKnockback: 17,
      launchLift: 8,
    },
    skills: {
      sonicSomersault: { name: 'Sonic Somersault', type: 'PROJECTILE', desc: 'Somersault forward and kick a crescent of sound off your heel. It widens as it flies and shoves everyone it hits far back.', damage: 6, cooldown: 7, startup: 9, active: 3, endlag: 12, speed: 19, life: 0.75, radius: 0.9, grow: 2.6, knockback: 24, lift: 4 },
      silenceShriek: { name: 'Silence Shriek', type: 'BEAM', desc: 'A piercing shriek that Silences everyone within 4.5 m: no abilities and no Awakening for a moment.', damage: 3, cooldown: 12, startup: 8, active: 4, endlag: 14, radius: 4.5, silenceTime: 2.5 },
      resonantStrike: { name: 'Resonant Strike', type: 'STRIKE', desc: 'A palm tuned to the target’s frequency: it shatters blocks outright and strips super armor.', damage: 9, cooldown: 9, startup: 9, active: 4, endlag: 16, range: 2.5, knockback: 12, lift: 6 },
      dopplerDash: { name: 'Doppler Dash', type: 'RUSH', desc: 'Break the sound barrier and dash through enemies. Half a second later a delayed boom detonates along the whole path.', damage: 8, cooldown: 10, startup: 4, active: 14, endlag: 10, speed: 30, delay: 0.5, width: 1.8, lift: 13 },
    },
    combos: {
      sonicRebound: { name: 'Sonic Rebound', type: 'STRIKE', desc: 'Handspring off the end of the dash into a double resonant kick that shatters blocks, strips super armor and launches.', damage: 9, cooldown: 9, startup: 12, active: 9, endlag: 16, range: 2.5, knockback: 6, lift: 15, guardBreak: true, breakArmor: true },
      feedbackShriek: { name: 'Feedback Shriek', type: 'BEAM', desc: 'Scream straight into the broken guard: hits 40% harder and staggers everyone it Silences.', damage: 3, cooldown: 12, startup: 5, active: 4, endlag: 14, stagger: 0.7 },
      machChase: { name: 'Mach Chase', type: 'RUSH', desc: 'Ride your own sound wave: a faster Doppler Dash that also bursts the sound barrier where it stops.', damage: 8, cooldown: 10, startup: 3, active: 12, endlag: 10, burstRadius: 3, burstDamage: 6, burstLift: 11 },
    },
    awakening: { name: 'Fortissimo', desc: 'Every action lands on the beat and abilities hit harder. Press again for Crescendo.' },
    ultimate: { name: 'Crescendo', type: 'BEAM', desc: 'Four ever-louder pulses of sound swell into a dome around Sora; each one Silences, the last launches everyone inside.', damage: 6, cooldown: 0, startup: 18, active: 48, endlag: 20, radius: 8, pulses: 4, finalDamage: 12, lift: 15 },
  },
  // --------------------------------------------------------------------------
  magnus: {
    stats: { walkSpeed: 6.2, jump: 10.6, weight: 1.6, airControl: 0.7, dashCooldown: 1.65, maxHealth: 112 },
    m1: {
      damage: [3.8, 3.8, 4.4, 7],
      startup: [6, 6, 7, 10],
      active: [3, 3, 4, 5],
      endlag: [10, 10, 11, 22],
      anims: ['hook', 'jabR', 'hammerFist', 'heavyPunch'],
      launchKnockback: 18,
      launchLift: 9,
      heavy: true,
    },
    skills: {
      prismAegis: { name: 'Prism Aegis', type: 'SHIELD', desc: 'Encase yourself in a crystal shell for 1 s: projectiles and beams are reflected back at their owner, and Integrity soaks every blow.', damage: 0, cooldown: 11, startup: 3, active: 60, endlag: 14 },
      geodeCannonball: { name: 'Geode Cannonball', type: 'SLAM', desc: 'Curl up into a crystal geode and cannonball onto the target up to 10 m away. The impact shatters into shards that launch everyone nearby.', damage: 8, cooldown: 11, startup: 18, active: 8, endlag: 18, range: 10, radius: 3, knockback: 6, lift: 13 },
      mirrorShards: { name: 'Mirror Shards', type: 'SLAM', desc: 'Blast your crystal armor outward. Damage and reach grow with the Integrity spent (needs 20).', damage: 4, cooldown: 12, startup: 8, active: 4, endlag: 18, radius: 3.4, perIntegrity: 0.14, minIntegrity: 20 },
      crystalLance: { name: 'Crystal Lance', type: 'STRIKE', desc: 'Thrust a crystal spear 4.5 m ahead. It pierces super armor and Crystallizes the target; the next hit shatters them.', damage: 8, cooldown: 10, startup: 11, active: 5, endlag: 18, length: 4.5, width: 0.7, knockback: 4 },
    },
    combos: {
      shatterLance: { name: 'Shatter Lance', type: 'SLAM', desc: 'Burst your crystal armor while the lanced target is still Crystallized. It needs no Integrity, always bursts as if 30 were spent, and hits 20% harder.', damage: 4, cooldown: 12, startup: 5, active: 4, endlag: 18, minSpent: 30 },
      prismComet: { name: 'Prism Comet', type: 'SLAM', desc: 'Launch out of the shell as a crystal comet, super-armored all the way down, for a wider and harder impact.', damage: 9.5, cooldown: 9, startup: 14, active: 8, endlag: 18, range: 11, radius: 3.8, knockback: 8, lift: 14 },
      vaultingLance: { name: 'Vaulting Lance', type: 'STRIKE', desc: 'Pole-vault off the crater on your lance and drive it down into the target from above. Pierces super armor and Crystallizes.', damage: 8, cooldown: 10, startup: 10, active: 16, endlag: 16, range: 2.4, reach: 14, knockback: 5, lift: 6, armorPierce: true },
    },
    awakening: { name: 'Geode Heart', desc: 'Integrity regenerates three times faster and abilities hit harder. Press again for Titanform.' },
    ultimate: { name: 'Titanform', type: 'SHIELD', desc: 'Grow to twice your size for 8 s: unstoppable, 40% damage reduction, and every punch sends out a crystal quake.', damage: 0, cooldown: 0, startup: 30, active: 6, endlag: 12, duration: 8, quakeRadius: 3, quakeDamage: 5 },
  },
  // --------------------------------------------------------------------------
  zephyrine: {
    stats: { walkSpeed: 8.2, jump: 14, weight: 0.9, airControl: 1.35, dashCooldown: 1.2 },
    m1: {
      damage: [2.7, 2.7, 3.1, 5],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 17],
      anims: ['clawSwipe', 'kick', 'spin', 'moonsault'],
      launchKnockback: 14,
      launchLift: 11,
    },
    skills: {
      gravityWell: { name: 'Gravity Well', type: 'BEAM', desc: 'Open a vortex at the aimed spot that drags every enemy around it inward for 1.4 s, then pops them into the air.', damage: 7, cooldown: 10, startup: 8, active: 3, endlag: 12, range: 11, radius: 5.5, pull: 7, life: 1.4, lift: 11 },
      voidDive: { name: 'Void Dive', type: 'SLAM', desc: 'Press once to launch high into the air; press again within 2.5 s to dive-bomb the aimed spot, Grounding everyone in the crater.', damage: 12, cooldown: 11, startup: 6, active: 12, endlag: 16, launch: 19, window: 2.5, radius: 3.2, range: 16 },
      orbitKick: { name: 'Orbit Kick', type: 'FLURRY', desc: 'Fall into orbit around the nearest enemy and kick them from every side as you circle, then spike them into the floor Grounded (no jumping, heavy gravity).', damage: 1, cooldown: 11, startup: 6, active: 30, endlag: 14, range: 2.2, reach: 7, orbitRadius: 1.5, orbitSpeed: 11, finisherDamage: 5, knockback: 4, spikeSpeed: 20, groundTime: 2.5 },
      riftRecall: { name: 'Rift Recall', type: 'RUSH', desc: 'Press once to tear a rift where you stand; press again within 6 s to snap back to it, bursting out with a shockwave.', damage: 5, cooldown: 12, startup: 3, active: 3, endlag: 8, window: 6, radius: 2.6 },
    },
    combos: {
      accretionDisc: { name: 'Accretion Disc', type: 'FLURRY', desc: 'Spin at the heart of your gravity like a disc of debris, dragging everyone within 6 m into a whirl of kicks that ends Grounding them.', damage: 1.2, cooldown: 10, startup: 4, active: 32, endlag: 14, radius: 3, pullRadius: 6, pull: 9, finisherDamage: 6, knockback: 8, lift: 4, groundTime: 2.5 },
      slingshotMeteor: { name: 'Slingshot Meteor', type: 'SLAM', desc: 'Slingshot out of orbit high into the sky and come straight back down on the same enemy as a meteor, Grounding everyone in the crater.', damage: 11, cooldown: 11, startup: 16, active: 22, endlag: 16, range: 2.4, reach: 18, knockback: 4, spikeSpeed: 24, craterRadius: 3.4, craterDamage: 5, groundTime: 2.5 },
      riftOrbit: { name: 'Rift Orbit', type: 'FLURRY', desc: 'Step through a rift onto the nearest enemy within 14 m and fall straight into an orbit of kicks that hits 15% harder.', damage: 1, cooldown: 10, startup: 4, active: 30, endlag: 14, reach: 14 },
    },
    awakening: { name: 'Event Horizon', desc: 'Void stays full, gravity wells reach further, and abilities hit harder. Press again for Collapse.' },
    ultimate: { name: 'Collapse', type: 'SLAM', desc: 'Drop a singularity near the target that swallows every enemy within 10 m, crushes them inside, then erupts.', damage: 24, cooldown: 0, startup: 16, active: 70, endlag: 20, range: 14, radius: 10, holdDamage: 1.2, lift: 18 },
  },
  // --------------------------------------------------------------------------
  // Super Mateo Potato: Orion's equal, every element in one. Player-only.
  ferra: {
    stats: { walkSpeed: 7.3, jump: 12, weight: 1.12, airControl: 0.95, dashCooldown: 1.4, maxHealth: 104 },
    m1: {
      damage: [2.8, 2.8, 3.2, 5],
      startup: [5, 5, 6, 8],
      active: [3, 3, 3, 4],
      endlag: [9, 9, 10, 19],
      anims: ['jabL', 'hook', 'backfist', 'hammerFist'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      lodestoneYank: { name: 'Lodestone Yank', type: 'BEAM', desc: 'Fire a magnetic tether at the target and reel them in to point-blank range, Cracked and stunned for a follow-up. A full Charge also drags in everyone near them.', damage: 4, cooldown: 10.5, startup: 10, active: 3, endlag: 15, range: 13, pull: 21, lift: 4, sweep: 5, hitstun: 0.52 },
      scrapCyclone: { name: 'Scrap Cyclone', type: 'FLURRY', desc: 'Whip a storm of steel scrap around yourself, shredding everyone close, then fling it outward.', damage: 1, cooldown: 12.5, startup: 6, active: 30, endlag: 15, radius: 2.8, hitInterval: 0.08, finisherDamage: 5, knockback: 17, lift: 9 },
      repulsorPulse: { name: 'Repulsor Pulse', type: 'SHIELD', desc: 'Reverse your polarity: an armored burst that blasts everyone away and sends projectiles back at their owners.', damage: 6, cooldown: 11, startup: 4, active: 4, endlag: 14, radius: 4.2, knockback: 22, lift: 7, reflect: 0.7 },
      railspike: { name: 'Railspike Drop', type: 'SLAM', desc: 'Leap onto the target riding a steel spike and drive it into the floor, Cracking everyone in the crater.', damage: 9, cooldown: 11, startup: 13, active: 8, endlag: 15, range: 11, radius: 2.7, knockback: 6, lift: 13 },
    },
    combos: {
      lodestarDrop: { name: 'Lodestar Drop', type: 'SLAM', desc: 'Ride the tether in after the reeled-in target, flip over them and spike them into the floor.', damage: 9, cooldown: 10, startup: 6, active: 18, endlag: 14, range: 2.4, knockback: 4, spikeSpeed: 25, reach: 16 },
      shrapnelNova: { name: 'Shrapnel Nova', type: 'LAUNCHER', desc: 'Detonate the cyclone outward: a ring of shrapnel that launches everyone around you while you rise after them.', damage: 8, cooldown: 11, startup: 4, active: 10, endlag: 18, radius: 3.6, knockback: 5, lift: 18, selfLift: 11 },
      recallStrike: { name: 'Recall Strike', type: 'RUSH', desc: 'Magnetize yourself to the nearest foe and rocket into them shoulder-first out of the crater.', damage: 8, cooldown: 9, startup: 5, active: 12, endlag: 14, speed: 31, range: 2.2, knockback: 15, lift: 7 },
    },
    awakening: { name: 'Iron Will', desc: 'Magnetic armor: super armor on every move, 30% less damage taken, and your hits drag nearby enemies closer. Press again for Magnetar Crush.', damageTakenMult: 0.7 },
    ultimate: { name: 'Magnetar Crush', type: 'BEAM', desc: 'Seize every enemy around you with a magnetic storm, crush them together in the air, then hammer them into the ground.', damage: 1.5, cooldown: 0, startup: 14, active: 48, endlag: 20, range: 14, finalDamage: 18, knockback: 6, spikeSpeed: 26 },
  },
  calla: {
    stats: { walkSpeed: 7.7, jump: 12.8, weight: 0.92, airControl: 1.1, dashCooldown: 1.3, maxHealth: 92 },
    m1: {
      damage: [2.4, 2.4, 2.8, 4.4],
      startup: [4, 4, 5, 7],
      active: [3, 3, 4, 4],
      endlag: [8, 8, 9, 18],
      anims: ['jabL', 'backfist', 'whip', 'spinKick'],
      launchKnockback: 16,
      launchLift: 10,
    },
    skills: {
      brushDash: { name: 'Brush Dash', type: 'RUSH', desc: 'Dash through the target with your brush. The stroke you paint along the way bursts a moment later, hitting everyone on it.', damage: 6, cooldown: 8, startup: 6, active: 12, endlag: 14, speed: 28, range: 2.0, knockback: 10, lift: 5, strokeDamage: 3.5, strokeDelay: 0.45 },
      inkSerpent: { name: 'Ink Serpent', type: 'PROJECTILE', desc: 'Paint a serpent that slithers through the air after the target and bites, Inking them (halved meter gain).', damage: 5, cooldown: 10.5, startup: 9, active: 3, endlag: 15, speed: 17, radius: 0.6, homing: 2, life: 1.6, knockback: 9, lift: 7 },
      splashCanvas: { name: 'Splash Canvas', type: 'BEAM', desc: 'Fling a wide pool of ink at the aimed spot. Enemies in it are slowed and take damage over time.', damage: 1, cooldown: 13, startup: 8, active: 3, endlag: 13, range: 12, radius: 3.2, life: 3, tick: 0.4 },
      grandStroke: { name: 'Grand Stroke', type: 'LAUNCHER', desc: 'Reversal: an invulnerable sweeping upward brushstroke that launches the target and lifts you after them.', damage: 8, cooldown: 14, startup: 6, active: 8, endlag: 20, range: 2.8, knockback: 4, lift: 18, selfLift: 12 },
    },
    combos: {
      upwardFlourish: { name: 'Upward Flourish', type: 'LAUNCHER', desc: 'Turn the dash into a spiralling rising stroke that launches everyone around you.', damage: 9, cooldown: 12, startup: 4, active: 10, endlag: 18, radius: 3, knockback: 4, lift: 19, selfLift: 13 },
      serpentPool: { name: 'Serpent Pool', type: 'BEAM', desc: 'The serpent bursts into a huge pool under its target that roots them for a moment, then slows and burns everyone inside.', damage: 1.6, cooldown: 13, startup: 5, active: 3, endlag: 12, range: 14, radius: 4.2, life: 3.2, tick: 0.35, root: 0.9 },
      dragThePaint: { name: 'Drag the Paint', type: 'RUSH', desc: 'Skate across your own ink in a long, fast slash that leaves a second stroke behind.', damage: 8, cooldown: 8, startup: 4, active: 14, endlag: 14, speed: 34, range: 2.3, knockback: 12, lift: 6, strokeDamage: 5, strokeDelay: 0.4 },
    },
    awakening: { name: 'Living Ink', desc: 'Your strokes burst twice, Ink Serpent splits in three and you move faster. Press again for Masterpiece.', speedMult: 1.12 },
    ultimate: { name: 'Masterpiece', type: 'BEAM', desc: 'Paint a giant seal on the floor around you, then stamp it: everyone inside is hit hard and launched.', damage: 22, cooldown: 0, startup: 18, active: 12, endlag: 18, radius: 8, knockback: 22, lift: 20 },
  },
  mateo: {
    stats: { walkSpeed: 8.8, jump: 13.5, weight: 1.4, airControl: 1.6, dashCooldown: 1.0, maxHealth: 150 },
    flight: { riseSpeed: 9.5, airSpeedMult: 1.35, flySpeed: 25, hoverResponse: 4.5, verticalResponse: 5.5, cruiseResponse: 2.6, cruiseTurn: 3.4 },
    m1: {
      damage: [4.6, 4.6, 5.4, 9],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 15],
      anims: ['jabL', 'jabR', 'spinKick', 'heavyPunch'],
      launchKnockback: 32,
      launchLift: 12,
      hitKnockback: 6,
      hitLift: 1.5,
      lunge: 9,
      hitstop: 0.065,
      finisherHitstop: 0.12,
      heavy: true,
    },
    skills: {
      rainbowDash: { name: 'Rainbow Dash', type: 'RUSH', desc: 'Streak forward on a rainbow and strike with the current element, inflicting its status (Burn, Soaked, Shocked, Frostbite, Rooted or Grounded).', damage: 13, cooldown: 6, startup: 5, active: 14, endlag: 12, dashSpeed: 36, range: 2.2, knockback: 26, lift: 9 },
      rainbowRave: { name: 'Rainbow Rave', type: 'FLURRY', desc: 'Leap into a spinning storm of kicks that flash through every colour of the rainbow. The last kick blasts the target with your current element and its status.', damage: 1.3, cooldown: 9, startup: 5, active: 30, endlag: 14, range: 2.6, finisherDamage: 9, knockback: 26, lift: 10, hitstop: 0.12 },
      elementShift: { name: 'Element Shift', type: 'SHIELD', desc: 'Rotate to the next element with a nova of it, and take on its stance passive: Fire burns, Water speeds you up, Lightning hastens skills, Frost bites, Nature heals, Void grounds.', damage: 6, cooldown: 4, startup: 4, active: 4, endlag: 8, radius: 3.6 },
      spudMeteor: { name: 'Spud Meteor', type: 'PROJECTILE', desc: 'Call down a giant golden potato that crashes onto the target and bounces onward three times, flattening everything it lands on.', damage: 12, cooldown: 12, startup: 12, active: 3, endlag: 14, range: 18, radius: 2.6, bounces: 3, lift: 14 },
    },
    combos: {
      doubleRainbow: { name: 'Double Rainbow', type: 'FLURRY', desc: 'Ride the rainbow straight into a rave that hits 40% harder and leaves both your current element and the next one on the target.', damage: 1.3, cooldown: 9, startup: 3, active: 30, endlag: 14 },
      prismShiftDash: { name: 'Prism Shift Dash', type: 'RUSH', desc: 'Dash out in the freshly shifted element: 25% harder, with its status lasting twice as long.', damage: 13, cooldown: 6, startup: 4, active: 14, endlag: 12 },
      spudSpike: { name: 'Spud Spike', type: 'SLAM', desc: 'Heel-drop the juggled target into the floor, then call the golden potato down right on top of them.', damage: 12, cooldown: 12, startup: 6, active: 18, endlag: 16, range: 2.4, reach: 14, knockback: 4, spikeSpeed: 26 },
    },
    awakening: { name: 'Full Spectrum', desc: 'Every element at once: all stance passives active, super armor, 40% damage reduction and harder hits. Press again for Infinite Spectrum.', speedMult: 1.4, damageTakenMult: 0.6 },
    ultimate: { name: 'Infinite Spectrum', type: 'BEAM', desc: 'Strike the target with every element in turn, then unite them into a prism beam that splits the sky.', damage: 6, cooldown: 0, startup: 16, active: 54, endlag: 20, range: 16, finalDamage: 16, knockback: 40, lift: 18 },
  },
} satisfies Record<BaseCharId, CharacterNumbers>;

/** Bot difficulty tuning. Lower difficulties react slower and make more mistakes. */
export const AI_DIFFICULTY = {
  easy: { reaction: 0.45, aggression: 0.45, blockChance: 0.15, counterChance: 0.05, recoverChance: 0.2, skillRate: 0.35, comboDrop: 0.35, aimError: 0.35, dodgeChance: 0.1, awakenUse: 0.5, comboRate: 0.25, techRate: 0.2, hazardSense: 0.35 },
  medium: { reaction: 0.28, aggression: 0.65, blockChance: 0.35, counterChance: 0.2, recoverChance: 0.55, skillRate: 0.6, comboDrop: 0.15, aimError: 0.18, dodgeChance: 0.25, awakenUse: 0.85, comboRate: 0.6, techRate: 0.5, hazardSense: 0.7 },
  hard: { reaction: 0.15, aggression: 0.85, blockChance: 0.55, counterChance: 0.4, recoverChance: 0.9, skillRate: 0.85, comboDrop: 0.03, aimError: 0.06, dodgeChance: 0.4, awakenUse: 1, comboRate: 0.9, techRate: 0.85, hazardSense: 0.95 },
} as const;

export type Difficulty = keyof typeof AI_DIFFICULTY;

export const MODES = {
  ffa: { koTarget: 10, maxBots: 7 },
  duel: { rounds: 3, winsNeeded: 2 },
};
