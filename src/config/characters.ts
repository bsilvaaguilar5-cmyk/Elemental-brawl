// ============================================================================
// ELEMENTAL BRAWL — BALANCE CONFIG
// Every gameplay number lives here so the game can be tuned in one place.
//
// Conventions:
//   * Frame values (startup / active / endlag) are 60 fps frames.
//   * Times are seconds, distances are meters, speeds are meters/second.
//   * knockback = horizontal launch speed, lift = vertical launch speed.
//   * Attack types: STRIKE, PROJECTILE, BLAST, SWARM, ZONE.
// ============================================================================
import type { AttackType, CharId } from '../combat/types';
import type { AnimName } from '../render/anims';

export const GLOBAL = {
  maxHealth: 100,
  capsule: { radius: 0.45, halfHeight: 0.55 },
  movement: {
    groundAccel: 75,
    airAccel: 24,
    iceAccel: 5,
    sprintMult: 1.5,
    blockSpeedMult: 0.3,
    turnRate: 16,
    coyoteTime: 0.1,
    moveSpeedDuringAttack: 0.15,
  },
  dash: { speed: 24, duration: 0.18, cooldown: 1.6, endMomentum: 0.35 },
  /** Directional dashes: forward lunge, side cartwheel, back flip, and one air dash per jump. */
  dashes: { fwd: { speed: 28, duration: 0.2 }, side: { speed: 24, duration: 0.24 }, back: { speed: 22, duration: 0.26 }, air: { speed: 25, duration: 0.2 }, endMomentum: 0.4, attackWindow: 0.25 },
  slide: { speed: 20, endSpeed: 8, duration: 0.55, cooldown: 1.0, minSpeed: 6 },
  doubleJump: 0.95,
  /** High-fall landing roll and squash thresholds (vertical speed at touchdown). */
  landing: { roll: -17, squash: -9 },
  /** Evasive: break out of a combo (hitstun or ragdoll) on a long cooldown. */
  recover: { cooldown: 14, speed: 22, duration: 0.24, minRagdollTime: 0.12, invuln: 0.4, pushRadius: 3.2, push: 9 },
  block: { guardMax: 40, guardRegen: 14, guardRegenDelay: 0.8, chip: 0.15, frontDot: 0.2, guardBreakStun: 1.1, blockstun: 0.14 },
  hitstun: { light: 0.36, m1: 0.42 },
  ragdoll: { min: 0.85, max: 2.6, juggleLimit: 5, juggleKnockbackDecay: 0.85, launchThreshold: 13 },
  getup: { time: 0.4, invuln: 0.55 },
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
    burn: { duration: 4, tick: 0.5, damage: 1 },
    soaked: { duration: 5, speedMult: 0.72 },
    cracked: { duration: 5, damageTakenMult: 1.15 },
    shocked: { duration: 5, stun: 0.5 },
    chilled: { duration: 4, cooldownRate: 0.6, dashMult: 0.65 },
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
  ko: { respawnTime: 3, spawnInvuln: 1.6, creditWindow: 8, ringOutY: -14 },
  m1: { range: 2.3, arc: 85, chainWindow: 0.5, resetCooldown: 0.7, lunge: 4.5, launchKnockback: 15, launchLift: 10, hitKnockback: 2.4 },
  propCrash: { minSpeed: 7.5, damage: 3, slowdown: 0.7 },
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

export interface CounterNumbers extends MoveNumbers {
  beats: AttackType[];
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
  flight?: { riseSpeed: number; airSpeedMult: number; flySpeed: number };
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
  special: CounterNumbers;
  awakening: { name: string; desc: string; [extra: string]: unknown };
  ultimate: MoveNumbers;
}

export const CHARACTERS = {
  // --------------------------------------------------------------------------
  vesta: {
    stats: { walkSpeed: 7.2, jump: 12, weight: 1.0, airControl: 1.0, dashCooldown: 1.5 },
    m1: {
      damage: [2.8, 2.8, 3.2, 5],
      startup: [5, 5, 6, 8],
      active: [3, 3, 3, 4],
      endlag: [9, 9, 10, 21],
      anims: ['jabL', 'jabR', 'hook', 'spinKick'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      flareJab: { name: 'Flare Jab', type: 'STRIKE', desc: 'Rocket forward on a jet of flame and drive a burning punch through the first enemy.', damage: 7, cooldown: 9.5, startup: 7, active: 12, endlag: 17, dashSpeed: 25, range: 1.7, knockback: 10, lift: 4, hitstun: 0.5 },
      cinderSpray: { name: 'Cinder Spray', type: 'BLAST', desc: 'A roaring cone of exploding cinders. Applies Burn.', damage: 6, cooldown: 11.5, startup: 12, active: 8, endlag: 18, range: 6.5, angle: 70, knockback: 8, lift: 3, burnTime: 4 },
      risingFlame: { name: 'Rising Flame', type: 'STRIKE', desc: 'A blazing uppercut that launches the target skyward and carries Vesta with it.', damage: 9, cooldown: 13, startup: 9, active: 7, endlag: 22, range: 2.5, knockback: 3, lift: 18, selfLift: 12 },
      emberSwarm: { name: 'Ember Swarm', type: 'SWARM', desc: 'Release a flurry of homing sparks that pepper enemies.', damage: 1.6, cooldown: 14, startup: 10, active: 28, endlag: 14, count: 6, speed: 20, homing: 5.5, life: 1.6 },
    },
    special: { name: 'Heat Guard', type: 'STRIKE', beats: ['STRIKE', 'SWARM'], desc: 'Counter stance. Beats STRIKE and SWARM: answers with a point-blank explosion.', damage: 10, cooldown: 15, startup: 3, active: 26, endlag: 36, radius: 3.8, knockback: 15, lift: 11 },
    awakening: { name: 'Wildfire', desc: 'Leaves a trail of fire and every hit applies Burn.', trailInterval: 0.1, trailLife: 2.4, trailRadius: 1.3 },
    ultimate: { name: 'Meteor Dive', type: 'BLAST', desc: 'Leap into the sky and crash down as a meteor.', damage: 24, cooldown: 0, startup: 34, active: 6, endlag: 26, radius: 6.5, range: 16, knockback: 18, lift: 16 },
  },
  // --------------------------------------------------------------------------
  nerissa: {
    stats: { walkSpeed: 7.3, jump: 11.5, weight: 1.0, airControl: 1.0, dashCooldown: 1.5 },
    m1: {
      damage: [3, 3, 3.5, 5.5],
      startup: [5, 5, 6, 9],
      active: [3, 3, 3, 4],
      endlag: [9, 9, 10, 20],
      anims: ['jabR', 'jabL', 'whip', 'cartwheelKick'],
      launchKnockback: 16,
      launchLift: 9,
    },
    skills: {
      riptide: { name: 'Riptide', type: 'PROJECTILE', desc: 'Fling a water tether that drags the first enemy hit straight to you.', damage: 6, cooldown: 10, startup: 11, active: 2, endlag: 13, speed: 36, range: 14, pullSpeed: 17, hitstun: 0.75 },
      tideLash: { name: 'Tide Lash', type: 'STRIKE', desc: 'A long whip of pressurized water that sweeps in front of you.', damage: 8, cooldown: 9, startup: 9, active: 5, endlag: 16, range: 5.8, arc: 55, knockback: 10, lift: 4 },
      bubblePrison: { name: 'Bubble Prison', type: 'PROJECTILE', desc: 'A drifting bubble that traps its victim, then pops. Applies Soaked.', damage: 4, cooldown: 12, startup: 11, active: 2, endlag: 15, speed: 16, trapTime: 1.2, popDamage: 5, soakTime: 5 },
      crashingWave: { name: 'Crashing Wave', type: 'ZONE', desc: 'Summon a ring of surf that crashes outward and shoves everyone away. Applies Soaked.', damage: 7, cooldown: 14, startup: 13, active: 20, endlag: 15, radius: 8, knockback: 17, lift: 6, soakTime: 3 },
    },
    special: { name: 'Still Water', type: 'PROJECTILE', beats: ['PROJECTILE', 'BLAST'], desc: 'Counter stance. Beats PROJECTILE and BLAST: absorbs the attack and reflects it back.', damage: 11, cooldown: 13, startup: 3, active: 28, endlag: 34, reflectMult: 1.5, speed: 36 },
    awakening: { name: 'Maelstrom', desc: 'A whirlpool surrounds her, dragging enemies inward.', radius: 7.5, pull: 7, tick: 0.5, tickDamage: 1.2 },
    ultimate: { name: 'Geyser Launch', type: 'ZONE', desc: 'Erupt a colossal geyser beneath the nearest enemy.', damage: 22, cooldown: 0, startup: 16, active: 4, endlag: 20, radius: 3.8, range: 15, delay: 0.55, lift: 25 },
  },
  // --------------------------------------------------------------------------
  gorran: {
    stats: { walkSpeed: 6.6, jump: 10.5, weight: 1.35, airControl: 0.85, dashCooldown: 1.8 },
    m1: {
      damage: [3.5, 3.5, 4, 6.5],
      startup: [6, 6, 7, 9],
      active: [3, 3, 4, 5],
      endlag: [10, 10, 11, 22],
      anims: ['jabR', 'hook', 'jabL', 'hammerFist'],
      launchKnockback: 17,
      launchLift: 9,
    },
    skills: {
      boulderToss: { name: 'Boulder Toss', type: 'PROJECTILE', desc: 'Heave a massive boulder in a slow arc. Smashes through props.', damage: 12, cooldown: 10, startup: 16, active: 2, endlag: 17, speed: 18, gravity: 7, knockback: 15, lift: 8 },
      quakeStomp: { name: 'Quake Stomp', type: 'ZONE', desc: 'A shockwave rolls out from a mighty stomp. Applies Cracked.', damage: 9, cooldown: 12, startup: 15, active: 6, endlag: 17, radius: 5.5, lift: 9, crackTime: 5 },
      stoneWall: { name: 'Stone Wall', type: 'ZONE', desc: 'Raise a wall of rock that blocks projectiles and pops up anyone standing on it.', damage: 4, cooldown: 15, startup: 10, active: 2, endlag: 12, distance: 3.2, width: 4.2, height: 3.2, life: 6, lift: 11 },
      landslideCharge: { name: 'Landslide Charge', type: 'STRIKE', desc: 'An armored shoulder rush that bulldozes the first enemy.', damage: 11, cooldown: 13, startup: 12, active: 36, endlag: 20, speed: 17, knockback: 17, lift: 9 },
    },
    special: { name: 'Bedrock', type: 'STRIKE', beats: ['STRIKE', 'BLAST'], desc: 'Counter stance. Beats STRIKE and BLAST: shrugs off the blow and slams back. Applies Cracked.', damage: 12, cooldown: 15, startup: 3, active: 28, endlag: 40, radius: 3.4, knockback: 15, lift: 12 },
    awakening: { name: 'Mountain Heart', desc: 'Super armor on every move and 20% damage reduction.', damageTakenMult: 0.8 },
    ultimate: { name: 'Pillar Fall', type: 'BLAST', desc: 'Call down a storm of stone pillars on every nearby enemy.', damage: 16, cooldown: 0, startup: 20, active: 4, endlag: 24, count: 7, radius: 2.6, range: 17, delay: 0.9 },
  },
  // --------------------------------------------------------------------------
  juno: {
    stats: { walkSpeed: 8.1, jump: 12, weight: 1.0, airControl: 1.15, dashCooldown: 1.3 },
    m1: {
      damage: [3, 3, 3.3, 5.5],
      startup: [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: [7, 7, 8, 18],
      anims: ['jabL', 'jabR', 'kick', 'tornadoKick'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      blinkStep: { name: 'Blink Step', type: 'BLAST', desc: 'Teleport a short distance in a flash, zapping anyone at the arrival point.', damage: 4, cooldown: 7.5, startup: 3, active: 1, endlag: 8, distance: 7.5, radius: 2 },
      arcBolt: { name: 'Arc Bolt', type: 'PROJECTILE', desc: 'A blisteringly fast bolt of lightning. Applies Shocked.', damage: 7, cooldown: 7, startup: 7, active: 2, endlag: 11, speed: 46, shockTime: 5 },
      chainStrike: { name: 'Chain Strike', type: 'STRIKE', desc: 'A lunging strike whose current leaps to a second nearby enemy.', damage: 9, cooldown: 10.5, startup: 8, active: 8, endlag: 14, dashSpeed: 22, range: 1.8, chainRange: 7, chainDamage: 5 },
      staticField: { name: 'Static Field', type: 'ZONE', desc: 'Electrify the ground. Anyone who dashes inside is blasted and stunned.', damage: 9, cooldown: 15, startup: 11, active: 2, endlag: 13, radius: 5.5, life: 6, stun: 0.7, tickDamage: 1.5, tick: 0.6 },
    },
    special: { name: 'Grounded', type: 'BLAST', beats: ['PROJECTILE', 'SWARM'], desc: 'Counter stance. Beats PROJECTILE and SWARM: grounds the energy and fires it back as a bolt.', damage: 12, cooldown: 12, startup: 3, active: 26, endlag: 34, stun: 0.6 },
    awakening: { name: 'Overcharge', desc: 'Doubled movement speed and M1 hits chain lightning.', speedMult: 2, chainDamage: 2, chainRange: 6 },
    ultimate: { name: 'Sky Strike', type: 'BLAST', desc: 'Call lightning down on every enemy in range.', damage: 18, cooldown: 0, startup: 18, active: 4, endlag: 22, range: 18, delay: 0.45, lift: 11 },
  },
  // --------------------------------------------------------------------------
  tamsin: {
    stats: { walkSpeed: 7.7, jump: 13, weight: 0.88, airControl: 1.4, dashCooldown: 1.5 },
    m1: {
      damage: [2.8, 2.8, 3, 5],
      startup: [5, 5, 5, 8],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 19],
      anims: ['kick', 'jabR', 'spinKick', 'dropKick'],
      launchKnockback: 14,
      launchLift: 12,
    },
    skills: {
      updraft: { name: 'Updraft', type: 'BLAST', desc: 'A burst of rising wind that launches Tamsin and a nearby enemy skyward.', damage: 6.5, cooldown: 11, startup: 8, active: 4, endlag: 14, radius: 3.3, lift: 17, selfLift: 15 },
      galeSlice: { name: 'Gale Slice', type: 'PROJECTILE', desc: 'A fast crescent of cutting wind. Usable in the air.', damage: 6, cooldown: 7.5, startup: 7, active: 2, endlag: 10, speed: 36, knockback: 7, lift: 2 },
      cyclone: { name: 'Cyclone', type: 'SWARM', desc: 'A slow spinning vortex that shreds anything inside. Applies Winded.', damage: 1.2, cooldown: 14, startup: 12, active: 2, endlag: 14, speed: 8, life: 2, hitInterval: 0.16, lift: 2.5, windTime: 4 },
      tailwind: { name: 'Tailwind', type: 'STRIKE', desc: 'An air dash usable twice before landing; clips enemies on the way.', damage: 3, cooldown: 3.35, startup: 2, active: 12, endlag: 6, speed: 24, charges: 2 },
    },
    special: { name: 'Slipstream', type: 'STRIKE', beats: ['STRIKE', 'ZONE'], desc: 'Counter stance. Beats STRIKE and ZONE: slips behind the attacker and cuts them down.', damage: 10, cooldown: 14, startup: 3, active: 26, endlag: 34, knockback: 12, lift: 13 },
    awakening: { name: 'Stormborne', desc: 'Hover and fight freely in the air.', riseSpeed: 7, hoverFall: 1.5 },
    ultimate: { name: 'Tornado', type: 'ZONE', desc: 'A towering tornado lifts every enemy around her, then flings them.', damage: 20, cooldown: 0, startup: 16, active: 4, endlag: 22, radius: 8.5, duration: 2, ticks: 8, finalLift: 20 },
  },
  // --------------------------------------------------------------------------
  halvard: {
    stats: { walkSpeed: 7.0, jump: 11, weight: 1.15, airControl: 0.95, dashCooldown: 1.7 },
    m1: {
      damage: [3, 3, 3.5, 5.5],
      startup: [5, 5, 6, 8],
      active: [3, 3, 3, 4],
      endlag: [9, 9, 10, 21],
      anims: ['jabL', 'jabR', 'palm', 'backfist'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      frostLance: { name: 'Frost Lance', type: 'PROJECTILE', desc: 'A piercing spear of ice that passes through every enemy. Applies Chilled.', damage: 7.5, cooldown: 8.5, startup: 11, active: 2, endlag: 13, speed: 34, chillTime: 4 },
      iceFloor: { name: 'Ice Floor', type: 'ZONE', desc: 'Glaze the ground ahead. Enemies on it slip and slide while Halvard skates.', damage: 0, cooldown: 17, startup: 14, active: 2, endlag: 14, radius: 6.5, distance: 5, life: 7, ownerSpeedMult: 1.25 },
      glacierSpike: { name: 'Glacier Spike', type: 'STRIKE', desc: 'A spike of glacier erupts from the ground ahead and launches.', damage: 11, cooldown: 11, startup: 12, active: 6, endlag: 15, distance: 4.5, radius: 2.3, delay: 0.22, lift: 18 },
      hailstorm: { name: 'Hailstorm', type: 'SWARM', desc: 'A barrage of falling ice pounds the area ahead.', damage: 1.7, cooldown: 15, startup: 13, active: 4, endlag: 14, count: 14, radius: 5, distance: 7, duration: 1.5 },
    },
    special: { name: 'Frozen Mirror', type: 'ZONE', beats: ['PROJECTILE', 'ZONE'], desc: 'Counter stance. Beats PROJECTILE and ZONE: encases himself, then shatters outward. Applies Chilled.', damage: 11, cooldown: 13, startup: 3, active: 28, endlag: 36, radius: 5, knockback: 14, lift: 11, encase: 0.35 },
    awakening: { name: 'Absolute Zero', desc: 'Enemies near him move 35% slower.', radius: 9, slow: 0.65 },
    ultimate: { name: 'Deep Freeze', type: 'ZONE', desc: 'Freeze every enemy in a wide radius solid for 2 seconds.', damage: 10, cooldown: 0, startup: 20, active: 4, endlag: 22, radius: 12, freeze: 2, shatterDamage: 6 },
  },
  // --------------------------------------------------------------------------
  vesper: {
    stats: { walkSpeed: 7.6, jump: 12.5, weight: 0.92, airControl: 1.2, dashCooldown: 1.4, maxHealth: 88 },
    m1: {
      damage: [2.7, 2.7, 3, 4.8],
      startup: [4, 4, 5, 8],
      active: [3, 3, 3, 4],
      endlag: [8, 8, 9, 19],
      anims: ['jabR', 'clawSwipe', 'spin', 'flipKick'],
      launchKnockback: 14,
      launchLift: 11,
    },
    skills: {
      shadeStep: { name: 'Shade Step', type: 'STRIKE', desc: 'Sink into the shadows and burst out behind the aimed enemy with a rending slash.', damage: 6, cooldown: 11.5, startup: 7, active: 6, endlag: 16, range: 14, fallback: 7, knockback: 9, lift: 5, hitstun: 0.45 },
      umbralVolley: { name: 'Umbral Volley', type: 'SWARM', desc: 'Loose three seeking orbs of night that curve into enemies. Applies Hexed.', damage: 2.2, cooldown: 10, startup: 9, active: 12, endlag: 12, count: 3, speed: 24, homing: 3, life: 1.4, hexTime: 3 },
      nightSnare: { name: 'Night Snare', type: 'ZONE', desc: 'Spill a pool of shadow at the target. Grasping hands seize everyone inside, then the pool slows and Hexes.', damage: 5, cooldown: 15, startup: 12, active: 2, endlag: 14, range: 14, radius: 3.4, life: 3.5, delay: 0.4, hold: 0.35, slow: 0.7, hexTime: 3 },
      veil: { name: 'Veil', type: 'BLAST', desc: 'Burst into smoke and vanish for 1.6 seconds. Enemies lose track of you, and your first hit out of the Veil deals 35% bonus damage.', damage: 4, cooldown: 17, startup: 4, active: 2, endlag: 8, radius: 3, knockback: 10, lift: 4, duration: 1.6, ambush: 0.35 },
    },
    special: { name: 'Fade', type: 'BLAST', beats: ['BLAST', 'ZONE'], desc: 'Counter stance. Beats BLAST and ZONE: melts into shadow beneath the attack and erupts behind the attacker. Applies Hexed.', damage: 10, cooldown: 14, startup: 3, active: 26, endlag: 36, knockback: 13, lift: 10, hexTime: 3 },
    awakening: { name: 'Total Eclipse', desc: 'Every hit Hexes and returns 15% of its damage as health. Shade Step recharges twice as fast.', lifesteal: 0.15, hexTime: 3 },
    ultimate: { name: 'Black Moon', type: 'ZONE', desc: 'Hang a black moon over the battlefield that drags enemies in, then collapses in a crushing implosion.', damage: 22, cooldown: 0, startup: 18, active: 4, endlag: 22, range: 16, radius: 10, pull: 11, duration: 1.6, burstRadius: 4.5, lift: 18, hexTime: 6 },
  },
  // --------------------------------------------------------------------------
  briar: {
    stats: { walkSpeed: 6.8, jump: 11, weight: 1.12, airControl: 0.9, dashCooldown: 1.8, maxHealth: 90 },
    m1: {
      damage: [3.2, 3.2, 3.6, 6],
      startup: [5, 5, 6, 9],
      active: [3, 3, 4, 5],
      endlag: [9, 9, 10, 21],
      anims: ['jabR', 'hook', 'whip', 'hammerFist'],
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {
      seedBomb: { name: 'Seed Bomb', type: 'PROJECTILE', desc: 'Lob a swollen seed pod that bursts into a patch of thorns. The thorns slow and prick anyone inside.', damage: 7, cooldown: 12, startup: 13, active: 2, endlag: 15, speed: 19, gravity: 16, radius: 2.6, knockback: 8, lift: 6, patchLife: 3.5, patchTick: 0.5, patchDamage: 0.8, slow: 0.7 },
      brambleLine: { name: 'Bramble Line', type: 'STRIKE', desc: 'Thorns rip out of the ground in a line ahead, tossing enemies up. Applies Rooted.', damage: 7, cooldown: 12, startup: 11, active: 18, endlag: 15, length: 10, width: 1.3, lift: 11, knockback: 4, rootTime: 0.6 },
      strangleRoots: { name: 'Strangle Roots', type: 'ZONE', desc: 'Roots erupt under the target after a moment, binding everyone caught. Applies Rooted.', damage: 6, cooldown: 15, startup: 12, active: 2, endlag: 14, range: 15, radius: 3.4, delay: 0.6, rootTime: 0.9, tickDamage: 0.8, tick: 0.4 },
      pollenBloom: { name: 'Pollen Bloom', type: 'SWARM', desc: 'Burst into a cloud of glittering pollen that heals Briar and stings enemies caught inside.', damage: 0.8, cooldown: 17, startup: 10, active: 2, endlag: 12, radius: 5, life: 4, tick: 0.5, heal: 1 },
    },
    special: { name: 'Thornskin', type: 'STRIKE', beats: ['STRIKE', 'PROJECTILE'], desc: 'Counter stance. Beats STRIKE and PROJECTILE: bark armor bristles with thorns that impale the attacker. Applies Rooted.', damage: 11, cooldown: 14, startup: 3, active: 28, endlag: 36, radius: 3.6, knockback: 12, lift: 9, rootTime: 0.7 },
    awakening: { name: 'Full Bloom', desc: 'Regenerate 1.5 health per second, flowers spring up in your footsteps, and every hit briefly Roots.', regen: 1.5, rootTime: 0.3 },
    ultimate: { name: 'Worldroot', type: 'ZONE', desc: 'A colossal tree tears up through the arena, hurling every nearby enemy skyward and healing Briar.', damage: 20, cooldown: 0, startup: 20, active: 4, endlag: 26, radius: 10, lift: 22, knockback: 9, heal: 25, rootTime: 1.2 },
  },
  // --------------------------------------------------------------------------
  // Orion Vance, "The Paragon": an intentionally overpowered flying brawler.
  paragon: {
    stats: { walkSpeed: 8.6, jump: 13.5, weight: 1.6, airControl: 1.6, dashCooldown: 1.0, maxHealth: 150 },
    flight: { riseSpeed: 9, airSpeedMult: 1.35, flySpeed: 26 },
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
      rocketPunch: { name: 'Rocket Punch', type: 'STRIKE', desc: 'Blast forward faster than sound and drive a fist through the first enemy. Flies along your aim in the air.', damage: 16, cooldown: 7, startup: 6, active: 16, endlag: 14, dashSpeed: 42, range: 2.2, knockback: 42, lift: 12 },
      searingGaze: { name: 'Searing Gaze', type: 'PROJECTILE', desc: 'Twin beams of white-hot light from the eyes that sweep with your aim. Applies Burn.', damage: 1.6, cooldown: 10, startup: 8, active: 156, endlag: 14, range: 32, tick: 0.08, burnTime: 3 },
      pistonBarrage: { name: 'Piston Barrage', type: 'STRIKE', desc: 'A storm of pile-driver punches that ends with a knockout blow.', damage: 1.5, cooldown: 11, startup: 5, active: 40, endlag: 16, range: 2.6, hitInterval: 0.055, finisherDamage: 11, knockback: 40, lift: 13 },
      planetBreaker: { name: 'Planet Breaker', type: 'BLAST', desc: 'Rocket skyward and dive fist-first into the ground, cratering everything around.', damage: 22, cooldown: 14, startup: 22, active: 8, endlag: 22, radius: 7.5, range: 18, knockback: 32, lift: 18 },
    },
    special: { name: 'Iron Will', type: 'STRIKE', beats: ['STRIKE', 'PROJECTILE', 'BLAST'], desc: 'Counter stance. Beats STRIKE, PROJECTILE and BLAST: shrugs it off, appears at the attacker and punches them across the arena.', damage: 16, cooldown: 12, startup: 2, active: 30, endlag: 30, knockback: 42, lift: 14 },
    awakening: { name: 'Unbound', desc: 'Super armor, 40% damage reduction, 50% more speed, and every punch sends out a shockwave.', speedMult: 1.5, damageTakenMult: 0.6, shockRadius: 4, shockDamage: 4 },
    ultimate: { name: 'Worldbreaker', type: 'BLAST', desc: 'Charge a single punch that splits the arena in a straight line, launching everything in its path.', damage: 38, cooldown: 0, startup: 42, active: 6, endlag: 30, length: 34, width: 4.5, knockback: 60, lift: 20 },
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
