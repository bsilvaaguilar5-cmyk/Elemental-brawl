import * as THREE from 'three';
import type { BuffId } from '../game/items';
import { RAPIER, GROUP, groups, SOLID_QUERY } from '../world/physics';
import { GLOBAL as G } from '../config/characters';
import { BODY_HALF_HEIGHT, type JointName, type Rig } from '../render/rig';
import { AnimController, CLIP_DUR, type AnimInput, type AnimName, type ClipName } from '../render/anims';
import { Trail, ELEMENT_COLORS, elementTrailFx } from '../render/vfx';
import { ContactShadow } from '../render/contact';
import { clamp, forwardFromYaw, rand, turnToward, wrapAngle, yawOf, dampAngle } from '../core/math';
import type { CharacterDef, ComboDef } from '../characters/types';
import type { ActiveMove, MoveDef, StatusId } from './types';
import type { Match } from '../game/match';
import { AWAKEN_MOVE } from './common';
import { strikeSlash } from './attackFx';
import { domeDepth, domeNormal } from '../world/dome';

/** Item buff strengths (see game/items.ts). */
const ITEM_BUFF = { haste: 1.3, power: 1.3, aegis: 0.5 } as const;

export type FState = 'free' | 'move' | 'dash' | 'stun' | 'ragdoll' | 'getup' | 'dead';
export type StunKind = 'hit' | 'block' | 'guardbreak' | 'frozen' | 'trapped' | 'counter' | 'shock' | 'grabbed';
export type DashKind = 'fwd' | 'side' | 'back' | 'air' | 'slide' | 'recover' | 'pursuit' | 'chase';
export type PressAction = 'm1' | 'heavy' | 'grab' | 'jump' | 'dash' | 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'awaken' | 'lock';

export interface Intent {
  /** Desired world-space horizontal move direction (x, z), length <= 1. */
  move: THREE.Vector2;
  aimYaw: number;
  aimPitch: number;
  sprint: boolean;
  jumpHeld: boolean;
  m1Held: boolean;
  block: boolean;
  /** Fly downward (flight characters). */
  descend: boolean;
  /** "Down" input for the downslam finisher. */
  down: boolean;
  /** Buffered presses: seconds remaining in the buffer. */
  press: Record<PressAction, number>;
  /** Lock-on / AI target. */
  target: Fighter | null;
}

export function newIntent(): Intent {
  return {
    move: new THREE.Vector2(),
    aimYaw: 0,
    aimPitch: 0,
    sprint: false,
    jumpHeld: false,
    m1Held: false,
    block: false,
    descend: false,
    down: false,
    press: { m1: 0, heavy: 0, grab: 0, jump: 0, dash: 0, skill1: 0, skill2: 0, skill3: 0, skill4: 0, awaken: 0, lock: 0 },
    target: null,
  };
}

export interface Controller {
  update(f: Fighter, dt: number): void;
  /** Bots: their difficulty (Perfect Impact odds). */
  readonly difficulty?: keyof typeof G.air.perfect.botChance;
}

export interface StatusInst {
  time: number;
  tick: number;
  source: Fighter | null;
  stacks: number;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _dn = new THREE.Vector3();
const _qy = new THREE.Quaternion();
const _qf = new THREE.Quaternion();
const _ef = new THREE.Euler();
const Y = new THREE.Vector3(0, 1, 0);
/** Move types that snap fully onto a nearby target. */
const CLOSE_TYPES = new Set<string>(['STRIKE', 'LAUNCHER', 'FLURRY', 'GRAB', 'COUNTER']);
/** Animations whose trail follows the foot instead of the fists. */
const FOOT_ANIMS = new Set<AnimName>(['kick', 'knee', 'stomp', 'spinKick', 'tornadoKick', 'axeKick', 'flipKick', 'moonsault', 'dropKick', 'cartwheelKick', 'risingKnee', 'sweep', 'slideKick', 'butterflyKick', 'raveL', 'raveR', 'scissorKick', 'handspring', 'bicycleKick', 'helicopter', 'diveKick', 'drillKick', 'axeFlip', 'vaultKick']);

let NEXT_ID = 1;

export class Fighter {
  readonly id = NEXT_ID++;
  name: string;
  readonly def: CharacterDef;
  readonly match: Match;
  isPlayer = false;
  isDummy = false;
  controller: Controller | null = null;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly visual = new THREE.Group();
  /** Soft blot under the feet that grounds the fighter. */
  private contact = new ContactShadow(0.72, 0.5);
  readonly rig: Rig;
  readonly anim: AnimController;
  readonly trails: { handL: Trail; handR: Trail; footR: Trail; body: Trail };
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  facing = 0;
  intent: Intent = newIntent();

  health: number = G.maxHealth;
  maxHealth: number = G.maxHealth;
  meter = 0;
  awakenTime = 0;
  ultimateUsed = false;

  state: FState = 'free';
  stateTime = 0;
  stunTime = 0;
  stunKind: StunKind = 'hit';
  ragdollMin = 1;
  juggle = 0;
  move: ActiveMove | null = null;
  readonly cooldowns = new Map<string, number>();
  readonly cooldownMax = new Map<string, number>();
  m1Index = 0;
  m1ChainTimer = 0;
  m1Cooldown = 0;

  grounded = false;
  groundY = 0;
  lastGroundTime = 0;
  private wasGrounded = false;
  private airVy = 0;
  /** Remaining air-combo float time. */
  private hangT = 0;
  /** Hits taken since leaving the ground (caps air combos). */
  private airHits = 0;
  airCharges = 0;
  /** Double jumps and air dashes used since leaving the ground. */
  airJumps = 0;
  airDashes = 0;
  /** Dome wall kicks used since leaving the ground. */
  private wallKicks = 0;
  /** The last enemy this fighter launched: a dash soon after chases them (pursuit), a jump leaps after them (Sky Chase). */
  launched: { target: Fighter; at: number } | null = null;
  /** Seconds left floating after an aerial hit landed (the attacker's side of an air string). */
  comboHangT = 0;
  /** When the last basic hit landed and when M1 was last pressed (Perfect Impact timing). */
  m1HitAt = -9;
  private m1PressAt = -9;
  private prevM1Press = false;
  /** The next basic hit is a Perfect Impact. */
  perfectReady = false;
  /** Last frame spent in a ground dash or slide (heavy right after = Rising Knee). */
  private lastGroundDashT = -9;
  private pursuitTarget: Fighter | null = null;
  /** The hit being resolved landed while this fighter was frozen solid (shatter effects). */
  hitWhileFrozen = false;
  /** Skill combos: the last skill used, open for a follow-up until `until`. */
  private comboSrc: { id: string; until: number } | null = null;
  private prevDescend = false;
  /** Movement clip being played (dash flips, double jump, slide, rolls). */
  private clip: { name: ClipName; start: number } | null = null;
  private prevHeading = 0;
  /** Smoothed flight state: 0 = hovering, 1 = full-speed cruise. */
  private flyAmt = 0;
  private flyPitch = 0;
  private flyBank = 0;
  private flyLean = 0;
  private cruising = false;
  private turnRate = 0;
  dashKind: DashKind = 'fwd';
  /** Time of the last dash, so attacks right out of a dash can lunge further. */
  lastDashTime = -99;
  hovering = false;

  blocking = false;
  guard: number = G.block.guardMax;
  private guardDelay = 0;

  readonly statuses = new Map<StatusId, StatusInst>();
  hitstop = 0;
  private savedVel: THREE.Vector3 | null = null;
  private savedAng: THREE.Vector3 | null = null;
  private pendingVel: THREE.Vector3 | null = null;
  /** Set by freeze(): the next update checks whether a move set a velocity after the freeze. */
  private freezeFresh = false;
  invuln = 0;
  /** Vanished (Veil): invisible and ignored by auto-targeting. */
  cloak = 0;
  armorTimer = 0;
  /** While positive, this fighter cannot have super armor (Rock Bottom, Resonant Strike). */
  armorBreak = 0;
  sprinting = false;
  private dashTime = 0;
  private dashDur = 0;
  private dashVel = new THREE.Vector3();
  private frozenBody = false;

  lastAttacker: Fighter | null = null;
  /** Hard lock-on target (R3 / middle mouse); soft lock is used when null. */
  lockTarget: Fighter | null = null;
  lastAttackTime = -99;
  alive = true;
  respawnTimer = 0;
  victory = false;
  private deathTime = 0;
  private tiltFrom: THREE.Quaternion | null = null;
  private tiltT = 0;
  private ragdollYaw = 0;

  readonly stats = { kos: 0, deaths: 0, damage: 0, taken: 0, reactions: 0, counters: 0, maxCombo: 0, skillCombos: 0, blocks: 0, items: 0, ringOuts: 0, ultimates: 0, wallKicks: 0, pursuits: 0, hazardKOs: 0, skyChases: 0, perfects: 0, spikes: 0, airHits: 0 };
  readonly combo = { hits: 0, damage: 0, timer: 0 };
  /** Unique resource meter value (see CharacterDef.resource). */
  res = 0;
  private resIdle = 0;
  /** Seconds left on a reflect shell (projectiles bounce back at their owner). */
  reflecting = 0;
  /** Hits taken in the current combo (for hitstun / damage scaling). */
  readonly hurtCombo = { hits: 0, timer: 0 };
  /** Seconds since each buffered press arrived (caps how long a press is held). */
  private pressAge = {} as Record<PressAction, number>;
  private pressPrev = {} as Record<PressAction, number>;
  /** Free-form per-character state for kits. */
  kit: Record<string, unknown> = {};
  readonly color: number;

  constructor(match: Match, def: CharacterDef, name: string, spawn: THREE.Vector3, alt = false) {
    this.match = match;
    this.def = def;
    this.name = name;
    this.color = def.color;
    const world = match.physics.world;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(spawn.x, spawn.y, spawn.z).lockRotations().setCcdEnabled(true).setCanSleep(false),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(G.capsule.halfHeight, G.capsule.radius)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0)
        .setDensity(1)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(G.impact.threshold)
        .setCollisionGroups(groups(GROUP.FIGHTER, GROUP.ARENA | GROUP.PROP | GROUP.WALL | GROUP.FIGHTER)),
      this.body,
    );
    this.pos.copy(spawn);
    this.maxHealth = def.numbers.stats.maxHealth ?? G.maxHealth;
    this.health = this.maxHealth;
    this.res = def.resource?.start ?? 0;
    this.rig = def.buildRig(alt);
    this.rig.root.position.y = -BODY_HALF_HEIGHT;
    this.visual.add(this.rig.root);
    match.scene.add(this.visual);
    match.scene.add(this.contact.mesh);
    this.anim = new AnimController(this.rig);
    const ec = ELEMENT_COLORS[def.element];
    // Elemental trails: bright head fading to the element's deep color.
    this.trails = {
      handL: new Trail(ec.light, 0.16, 14, ec.main),
      handR: new Trail(ec.light, 0.16, 14, ec.main),
      footR: new Trail(ec.light, 0.18, 14, ec.main),
      body: new Trail(ec.light, 0.24, 16, ec.dark),
    };
    this.trails.body.intensity = 0.55;
    const tp = new THREE.Vector3();
    const hp = (j: 'handL' | 'handR' | 'footR') => () => this.rig.worldPos(j, tp);
    match.vfx.addTrail(this.trails.handL, hp('handL'));
    match.vfx.addTrail(this.trails.handR, hp('handR'));
    match.vfx.addTrail(this.trails.footR, hp('footR'));
    const bp = new THREE.Vector3();
    match.vfx.addTrail(this.trails.body, () => bp.copy(this.pos).setY(this.pos.y + 0.15));
    this.facing = yawOf(-spawn.x, -spawn.z);
  }

  // ------------------------------------------------------------------------
  // Queries
  // ------------------------------------------------------------------------
  get awakened(): boolean {
    return this.awakenTime > 0;
  }
  get hidden(): boolean {
    return this.cloak > 0;
  }
  get weight(): number {
    return this.def.numbers.stats.weight * this.match.mods.weight;
  }
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return forwardFromYaw(this.facing, out);
  }
  chest(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.pos).setY(this.pos.y + 0.35);
  }
  capsuleTop(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.pos).setY(this.pos.y + G.capsule.halfHeight);
  }
  capsuleBottom(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.pos).setY(this.pos.y - G.capsule.halfHeight);
  }
  /** The limb the current melee move strikes with (its capsule is part of the hitbox). */
  strikeLimb(): JointName {
    const a = this.move?.def.anim;
    if (a && FOOT_ANIMS.has(a)) return 'footR';
    return a === 'jabL' || a === 'hook' ? 'handL' : 'handR';
  }
  /**
   * The body's hurtbox as a capsule a–b, returning its radius. It stands upright, tips over with the
   * body while ragdolled (so a downed fighter is hit low and long), and grows with big bosses.
   */
  hurtbox(a: THREE.Vector3, b: THREE.Vector3): number {
    const s = Math.max(1, this.rig.sizeMult);
    const hh = G.capsule.halfHeight;
    if (this.state === 'ragdoll') {
      const r = this.body.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      _v.set(0, hh * s, 0).applyQuaternion(_q);
      a.copy(this.pos).sub(_v);
      b.copy(this.pos).add(_v);
    } else {
      a.copy(this.pos).setY(this.pos.y - hh);
      b.copy(this.pos).setY(this.pos.y - hh + 2 * hh * s);
    }
    return G.capsule.radius * s + G.hitbox.hurtPad;
  }
  hasStatus(id: StatusId): boolean {
    return this.statuses.has(id);
  }
  statusStacks(id: StatusId): number {
    return this.statuses.get(id)?.stacks ?? 0;
  }
  cooldown(slot: string): number {
    return this.cooldowns.get(slot) || 0;
  }
  isCountering(): boolean {
    return this.state === 'move' && !!this.move?.def.counter && this.move.phase === 'active';
  }
  hasArmor(): boolean {
    if (this.armorBreak > 0) return false;
    if (this.armorTimer > 0) return true;
    if (this.state === 'move' && this.move) {
      if (this.move.def.armor) return true;
      if (this.awakened && this.def.awakening.armor) return true;
    }
    return false;
  }
  canAct(): boolean {
    return this.alive && this.state === 'free';
  }
  damageMult(): number {
    return (
      (this.awakened ? G.awakening.damageMult : 1) *
      (this.def.resource?.damageMult?.(this) ?? 1) *
      (this.def.mods?.damageMult ?? 1) *
      (this.def.dmgMult?.(this) ?? 1) *
      (this.hasBuff('power') ? ITEM_BUFF.power : 1) *
      this.match.mods.damage
    );
  }

  /** Add to the resource meter (clamped). Fires onFull when it fills. */
  gainRes(amount: number): void {
    const R = this.def.resource;
    if (!R || amount === 0 || !this.alive) return;
    const before = this.res;
    this.res = clamp(this.res + amount, 0, R.max);
    if (amount > 0) this.resIdle = 0;
    if (before < R.max && this.res >= R.max) R.onFull?.(this);
  }

  /** Spend resource if there is enough. */
  spendRes(amount: number): boolean {
    if (this.res + 1e-6 < amount) return false;
    this.res -= amount;
    return true;
  }

  get resFrac(): number {
    const R = this.def.resource;
    return R ? this.res / R.max : 0;
  }

  private updateResource(dt: number): void {
    const R = this.def.resource;
    if (!R) return;
    this.resIdle += dt;
    if (R.regen && this.resIdle >= (R.delay ?? 0)) this.res = clamp(this.res + R.regen * dt, 0, R.max);
    R.update?.(this, dt);
  }
  enemies(): Fighter[] {
    return this.match.fighters.filter((e) => e !== this && e.alive && !this.isAlly(e));
  }

  // ------------------------------------------------------------------------
  // Teams and buffs
  // ------------------------------------------------------------------------
  /** Team index (-1 = every fighter for themselves). Allies cannot hurt each other. */
  team = -1;
  /** Team colour for rings and name plates (null outside team modes). */
  teamColor: number | null = null;
  /** Item buffs: remaining seconds. */
  readonly buffs = new Map<BuffId, number>();

  isAlly(o: Fighter): boolean {
    return o !== this && this.team >= 0 && o.team === this.team;
  }

  addBuff(id: BuffId, time: number): void {
    this.buffs.set(id, Math.max(this.buffs.get(id) ?? 0, time));
  }

  hasBuff(id: BuffId): boolean {
    return (this.buffs.get(id) ?? 0) > 0;
  }

  // ------------------------------------------------------------------------
  // Status effects
  // ------------------------------------------------------------------------
  addStatus(id: StatusId, duration: number, source: Fighter | null, stacks = 1): void {
    const S = G.status;
    const maxStacks = id === 'burn' ? S.burn.maxStacks : id === 'frostbite' ? S.frostbite.maxStacks : id === 'shocked' ? S.shocked.maxStacks : 1;
    duration *= this.def.mods?.statusTimeMult ?? 1;
    const cur = this.statuses.get(id);
    if (cur) {
      cur.time = Math.max(cur.time, duration);
      cur.source = source;
      cur.stacks = Math.min(maxStacks, cur.stacks + stacks);
    } else {
      this.statuses.set(id, { time: duration, tick: 0, source, stacks: Math.min(maxStacks, stacks) });
      this.match.hud.statusPopup(this, id);
    }
    const st = this.statuses.get(id)!;
    // Status side effects on application.
    if (id === 'frostbite' && st.stacks >= S.frostbite.maxStacks) {
      this.statuses.delete('frostbite');
      this.stun('frozen', S.frostbite.freeze);
      this.match.hud.popup('FROZEN', this.pos, 0xbfe8ff, 'big');
      this.match.vfx.burst(this.chest(), { count: 16, color: 0xeaf8ff, color2: 0x7cc8ff, speed: [2, 6], life: [0.4, 0.8], size: [0.1, 0.2], shape: 'tetra', additive: false });
      this.match.audio.play('ice', { pos: this.pos });
    } else if (id === 'crystallized') {
      this.stun('frozen', duration);
      this.match.audio.play('shatter', { pos: this.pos, vol: 0.5, pitch: 1.3 });
    } else if (id === 'grounded' && !this.grounded) {
      const lv = this.body.linvel();
      this.body.setLinvel({ x: lv.x * 0.4, y: Math.min(lv.y, -S.grounded.slam), z: lv.z * 0.4 }, true);
      this.hovering = false;
    }
  }
  removeStatus(id: StatusId): void {
    this.statuses.delete(id);
  }

  private tickStatuses(dt: number): void {
    for (const [id, s] of this.statuses) {
      s.time -= dt;
      if (id === 'burn') {
        // Overheat-style burns can tick faster (tickRate on the source's resource).
        s.tick += dt * (s.source?.def.resource?.burnTickRate?.(s.source) ?? 1);
        if (s.tick >= G.status.burn.tick) {
          s.tick -= G.status.burn.tick;
          this.match.combat.dot(this, G.status.burn.damage * s.stacks, s.source, 'Burn');
        }
      }
      if (s.time <= 0) this.statuses.delete(id);
    }
  }

  private statusFx(dt: number): void {
    const vfx = this.match.vfx;
    const r = Math.random;
    for (const id of this.statuses.keys()) {
      if (r() > dt * 22) continue;
      _v.copy(this.pos).add(_v2.set(rand(-0.4, 0.4), rand(-0.6, 0.9), rand(-0.4, 0.4)));
      switch (id) {
        case 'burn':
          vfx.burst(_v, { count: 2, color: 0xffc040, color2: 0xff3000, speed: [0.5, 1.5], up: 2.5, life: [0.3, 0.6], size: [0.15, 0.28], shape: 'puff' });
          break;
        case 'soaked':
          vfx.burst(_v, { count: 1, color: 0x7fe0ff, speed: [0, 0.5], gravity: 14, life: [0.3, 0.5], size: [0.07, 0.11], shape: 'puff', additive: false });
          break;
        case 'cracked':
          vfx.burst(_v, { count: 1, color: 0x8a7458, speed: [0.5, 1.5], gravity: 10, life: [0.4, 0.6], size: [0.08, 0.14], shape: 'tetra', additive: false });
          break;
        case 'shocked':
          if (r() < 0.4) vfx.bolt(_v, _v2.copy(_v).add(new THREE.Vector3(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6))), 0xfff27a, { width: 0.04, segments: 3, branches: 0, life: 0.08 });
          break;
        case 'chilled':
          vfx.burst(_v, { count: 1, color: 0xe8f8ff, speed: [0.2, 0.8], gravity: 2, life: [0.4, 0.8], size: [0.06, 0.1], shape: 'tetra' });
          break;
        case 'winded':
          vfx.burst(_v, { count: 1, color: 0xc8ffd8, speed: [1.5, 2.5], life: [0.3, 0.5], size: [0.05, 0.08], shape: 'spark', stretch: 3 });
          break;
        case 'frostbite':
          vfx.burst(_v, { count: 1, color: 0xbfe8ff, color2: 0x5aa8e8, speed: [0.2, 0.6], gravity: 1, life: [0.4, 0.7], size: [0.05 + this.statusStacks('frostbite') * 0.02, 0.1], shape: 'tetra', additive: false, spin: 8 });
          break;
        case 'silenced':
          if (r() < 0.35) vfx.shockwave(this.pos.clone().setY(this.pos.y + 1.15), 0x7affe0, 0.7, 0.3, { r0: 0.2, opacity: 0.7 });
          break;
        case 'grounded':
          vfx.burst(_v.setY(this.pos.y + 1.2), { count: 1, color: 0xc8b8ff, color2: 0x5a2aff, speed: [2, 4], dir: DOWN, spread: 0.1, life: [0.2, 0.35], size: [0.04, 0.07], shape: 'spark', stretch: 3 });
          break;
        case 'crystallized':
          vfx.burst(_v, { count: 1, color: 0xf0fbff, color2: 0x8ad8ff, speed: [0.1, 0.4], life: [0.3, 0.5], size: [0.1, 0.18], shape: 'tetra', spin: 2 });
          break;
        case 'ionized':
          if (r() < 0.5) vfx.burst(_v, { count: 2, color: 0xffffff, color2: 0xff3ad0, speed: [2, 5], life: [0.06, 0.12], size: [0.03, 0.05], shape: 'spark', stretch: 3 });
          break;
        case 'hexed':
          vfx.burst(_v, { count: 1, color: 0xb88cff, color2: 0x5a2aa0, speed: [0.3, 1], up: 1.5, life: [0.4, 0.7], size: [0.06, 0.11], shape: 'spark' });
          break;
        case 'rooted':
          vfx.burst(_v.set(this.pos.x + rand(-0.4, 0.4), this.groundY + 0.1, this.pos.z + rand(-0.4, 0.4)), { count: 1, color: 0x6cc24a, color2: 0x3a7a2a, speed: [0.5, 1.5], up: 2, gravity: 3, life: [0.4, 0.7], size: [0.08, 0.14], shape: 'tetra', additive: false });
          break;
      }
    }
    const chilled = this.hasStatus('chilled') || (this.state === 'stun' && this.stunKind === 'frozen');
    this.rig.toonMat.color.setHex(chilled ? 0xb8dcff : 0xffffff);
  }

  // ------------------------------------------------------------------------
  // Meter / awakening
  // ------------------------------------------------------------------------
  gainMeter(amount: number): void {
    if (this.awakened || this.isDummy) return;
    if (this.hasStatus('hexed')) amount *= G.status.hexed.meterGainMult;
    amount *= (this.def.mods?.meterGain ?? 1) * this.match.mods.meter;
    this.meter = clamp(this.meter + amount, 0, 100);
  }

  awaken(): void {
    this.awakenTime = G.awakening.duration;
    this.meter = 0;
    this.ultimateUsed = false;
    this.rig.setAwakened(true, ELEMENT_COLORS[this.def.element].light);
    this.rig.root.scale.setScalar(this.rig.build.scale * 1.08);
    this.def.awakening.onStart?.(this);
    this.match.onAwaken(this);
  }

  endAwakening(): void {
    this.awakenTime = 0;
    this.rig.setAwakened(false, 0);
    this.rig.root.scale.setScalar(this.rig.build.scale);
    this.hovering = false;
    this.body.setGravityScale(1, true);
    this.def.awakening.onEnd?.(this);
  }

  // ------------------------------------------------------------------------
  // Physics helpers
  // ------------------------------------------------------------------------
  setVel(v: THREE.Vector3): void {
    if (this.hitstop > 0) {
      this.pendingVel = v.clone();
      return;
    }
    this.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    this.vel.copy(v);
  }

  freeze(t: number): void {
    if (t <= 0) return;
    if (this.hitstop <= 0) {
      const lv = this.body.linvel();
      const av = this.body.angvel();
      this.savedVel = new THREE.Vector3(lv.x, lv.y, lv.z);
      this.savedAng = new THREE.Vector3(av.x, av.y, av.z);
    }
    this.hitstop = Math.min(G.hitstop.max, Math.max(this.hitstop, t));
    this.freezeFresh = true;
    this.body.setGravityScale(0, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  private unfreeze(): void {
    this.hitstop = 0;
    this.body.setGravityScale(this.gravityScale(), true);
    const v = this.pendingVel || this.savedVel;
    if (v) {
      this.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
      this.vel.copy(v);
    }
    if (this.savedAng && this.state === 'ragdoll') this.body.setAngvel({ x: this.savedAng.x, y: this.savedAng.y, z: this.savedAng.z }, true);
    this.pendingVel = this.savedVel = this.savedAng = null;
  }

  private gravityScale(): number {
    if (this.frozenBody) return 0;
    if (this.state === 'dash') return 0;
    if (this.hangT > 0 && this.state === 'stun') return G.airCombo.gravity;
    if (this.comboHangT > 0 && (this.state === 'move' || this.state === 'free') && !this.grounded) return G.air.hang.gravity;
    if (this.hasStatus('grounded')) return G.status.grounded.gravity;
    if (this.hovering) return this.def.numbers.flight ? 0.02 : 0.12;
    return this.match.mods.gravity;
  }

  /** Air combo: float for a moment after an aerial hit so the string can continue. */
  airHang(t: number): void {
    if (this.grounded) return;
    this.airHits++;
    if (this.airHits > G.airCombo.maxHits) return;
    this.hangT = Math.max(this.hangT, t);
    this.body.setGravityScale(this.gravityScale(), true);
  }

  /** Attacker side of an air string: float a moment after an aerial hit lands. */
  comboHang(t: number = G.air.hang.time, stop = true): void {
    if (this.grounded || this.hovering || this.def.numbers.flight) return;
    this.comboHangT = Math.max(this.comboHangT, t);
    // Stop beside the target: most of the lunge is shed, the fall is held. A soft hang
    // (skills, which steer themselves) only breaks the fall.
    const v = this.liveVel(_v);
    if (stop) this.setVel(v.set(v.x * 0.2, clamp(v.y, -1, G.air.hang.maxVy), v.z * 0.2));
    else if (v.y < -1) this.setVel(v.setY(-1));
    if (this.hitstop <= 0) this.body.setGravityScale(this.gravityScale(), true);
  }

  /** Bounce back up off a target after a spike, with the air dash ready again. */
  reboundUp(vy: number): void {
    const v = this.liveVel(_v);
    this.setVel(v.set(v.x * 0.3, vy, v.z * 0.3));
    this.airDashes = 0;
  }

  /** Launch straight up (uppercut follow-through), keeping a little drift. Survives hitstop. */
  liftUp(vy: number): void {
    const v = this.liveVel(_v);
    this.setVel(v.set(v.x * 0.3, vy, v.z * 0.3));
  }

  /** Current velocity, or the one hitstop will restore. */
  private liveVel(out: THREE.Vector3): THREE.Vector3 {
    if (this.hitstop > 0) {
      const v = this.pendingVel ?? this.savedVel;
      return v ? out.copy(v) : out.set(0, 0, 0);
    }
    const lv = this.body.linvel();
    return out.set(lv.x, lv.y, lv.z);
  }

  /** Displace the body directly (used by pulls and vortexes). */
  nudge(dx: number, dy: number, dz: number): void {
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, true);
    this.pos.set(t.x + dx, t.y + dy, t.z + dz);
  }

  teleport(p: THREE.Vector3): void {
    this.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    this.pos.copy(p);
  }

  // ------------------------------------------------------------------------
  // State transitions
  // ------------------------------------------------------------------------
  private setState(s: FState): void {
    this.state = s;
    this.stateTime = 0;
    if (s !== 'free') this.blocking = false;
    if (s === 'ragdoll') this.statuses.delete('rooted');
  }

  /** Stop the current move and return to neutral (used by shoves and escapes). */
  interruptMove(): void {
    if (this.state !== 'move') return;
    this.cancelMove();
    this.setState('free');
  }

  cancelMove(): void {
    if (!this.move) return;
    const m = this.move;
    this.move = null;
    this.closeComboWindow();
    m.def.onCancel?.(this, m);
    this.trailsOff();
  }

  stun(kind: StunKind, time: number): void {
    if (!this.alive) return;
    this.cancelMove();
    if (this.state === 'ragdoll' && kind === 'hit') return;
    if (this.state === 'ragdoll') this.exitRagdoll();
    const wasStun = this.state === 'stun';
    this.setState('stun');
    this.stunKind = kind;
    this.stunTime = wasStun ? Math.max(this.stunTime, time) : time;
    const freezeBody = kind === 'frozen' || kind === 'trapped' || kind === 'counter' || kind === 'grabbed';
    this.frozenBody = freezeBody;
    if (freezeBody) {
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.pendingVel = null;
    }
    this.body.setGravityScale(this.gravityScale(), true);
  }

  enterRagdoll(vel: THREE.Vector3, minTime: number = G.ragdoll.min): void {
    if (!this.alive && this.state === 'dead') return;
    this.cancelMove();
    if (this.state !== 'ragdoll') {
      this.ragdollYaw = this.facing;
      this.setState('ragdoll');
      this.juggle = 0;
      this.ragdollMin = minTime;
      this.body.setEnabledRotations(true, true, true, true);
      this.collider.setFriction(0.7);
    } else {
      this.ragdollMin = Math.max(this.ragdollMin, this.stateTime + minTime * 0.7);
    }
    this.juggle++;
    this.frozenBody = false;
    this.hovering = false;
    this.body.setGravityScale(1, true);
    const spin = 4 + vel.length() * 0.35;
    const axis = _v.set(vel.z, 0, -vel.x);
    if (axis.lengthSq() < 0.01) axis.set(1, 0, 0);
    axis.normalize().multiplyScalar(spin);
    axis.x += rand(-2, 2);
    axis.z += rand(-2, 2);
    if (this.hitstop > 0) {
      this.savedAng = axis.clone();
    } else {
      this.body.setAngvel({ x: axis.x, y: axis.y, z: axis.z }, true);
    }
    this.setVel(vel);
  }

  private exitRagdoll(): void {
    const r = this.body.rotation();
    this.tiltFrom = new THREE.Quaternion(r.x, r.y, r.z, r.w).multiply(_qy.setFromAxisAngle(Y, this.ragdollYaw));
    this.tiltT = 0;
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setEnabledRotations(false, false, false, true);
    this.collider.setFriction(0);
    const t = this.body.translation();
    const minY = this.groundY + BODY_HALF_HEIGHT + 0.03;
    if (this.grounded && t.y < minY) this.body.setTranslation({ x: t.x, y: minY, z: t.z }, true);
  }

  private getUp(): void {
    this.exitRagdoll();
    this.setState('getup');
    this.playClip('kipUp');
    this.invuln = Math.max(this.invuln, G.getup.invuln);
    const lv = this.body.linvel();
    this.body.setLinvel({ x: lv.x * 0.3, y: Math.min(lv.y, 0), z: lv.z * 0.3 }, true);
  }

  playClip(name: ClipName): void {
    this.clip = { name, start: this.match.time };
  }

  /** Evasive: break out of hitstun or a ragdoll and dash away (toward the enemy if M1 is held). */
  recover(): void {
    if (this.state === 'ragdoll') this.exitRagdoll();
    this.frozenBody = false;
    let dir: THREE.Vector3;
    const tgt = this.intent.target && this.intent.target.alive ? this.intent.target : this.match.combat.nearestEnemy(this, 30);
    if (this.intent.m1Held && tgt) {
      dir = _v.subVectors(tgt.pos, this.pos).setY(0);
      this.facing = yawOf(dir.x, dir.z);
    } else if (this.intent.move.lengthSq() > 0.01) {
      dir = _v.set(this.intent.move.x, 0, this.intent.move.y);
    } else {
      dir = this.forward(_v).multiplyScalar(-1);
    }
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    this.cooldowns.set('recover', G.recover.cooldown);
    this.cooldownMax.set('recover', G.recover.cooldown);
    this.invuln = Math.max(this.invuln, G.recover.invuln);
    this.startDash(dir, G.recover.speed, G.recover.duration, 'recover');
    this.playClip('escape');
    // Shove anyone comboing us out of range.
    for (const e of this.enemies()) {
      const d = _v2.subVectors(e.pos, this.pos).setY(0);
      const dist = d.length();
      if (dist > G.recover.pushRadius || dist < 1e-3) continue;
      d.multiplyScalar(G.recover.push / dist);
      if (e.state === 'move' && !e.hasArmor()) e.interruptMove();
      if (e.state !== 'ragdoll' && e.state !== 'dead') e.setVel(new THREE.Vector3(d.x, 4, d.z));
    }
    const ec = ELEMENT_COLORS[this.def.element];
    this.match.vfx.burst(this.pos, { count: 24, color: ec.light, color2: ec.main, speed: [4, 10], life: [0.2, 0.45], size: [0.1, 0.2], shape: 'spark' });
    this.match.vfx.shockwave(this.pos, ec.light, 2.5, 0.3, { normal: dir });
    this.match.vfx.shockwave(this.pos.clone().setY(this.pos.y - 0.4), ec.light, G.recover.pushRadius, 0.3, { opacity: 0.7 });
    this.match.hud.popup('EVASIVE', this.pos, ec.light, 'small');
    this.match.audio.play('recover', { pos: this.pos });
  }

  startDash(dir: THREE.Vector3, speed: number, duration: number, kind: DashKind = 'fwd'): void {
    this.cancelMove();
    this.setState('dash');
    this.dashKind = kind;
    this.lastDashTime = this.match.time;
    const chill = this.hasStatus('chilled') ? G.status.chilled.dashMult : 1;
    this.dashVel.copy(dir);
    if (kind !== 'pursuit' && kind !== 'chase') this.dashVel.setY(0);
    this.dashVel.normalize().multiplyScalar(speed * chill);
    this.dashTime = duration;
    this.dashDur = duration;
    this.body.setGravityScale(kind === 'slide' ? 1 : 0, true);
    if (kind === 'slide') {
      this.cooldowns.set('slide', G.slide.cooldown);
      this.playClip('slide');
      this.match.audio.play('dash', { pos: this.pos, pitch: 0.7 });
    } else if (kind === 'chase') {
      this.playClip('flipJump');
      this.match.audio.play('jump', { pos: this.pos, pitch: 0.85 });
      this.match.audio.play('dash', { pos: this.pos, pitch: 1.2, vol: 0.6 });
    } else if (kind !== 'recover') {
      const cd = this.def.numbers.stats.dashCooldown * G.acro.dashCooldownMult * this.match.mods.cooldown;
      this.cooldowns.set('dash', cd);
      this.cooldownMax.set('dash', cd);
      this.match.audio.play('dash', { pos: this.pos });
      if (kind === 'air') this.playClip('airDash');
      else if (kind === 'pursuit') this.playClip('pursuit');
      else if (kind === 'back') this.playClip('dashB');
      else if (kind === 'side') {
        // Cartwheel toward the dash side.
        const right = _v2.set(-Math.cos(this.facing), 0, Math.sin(this.facing));
        this.playClip(dir.dot(right) > 0 ? 'dashR' : 'dashL');
      } else this.playClip('dashF');
    }
    this.trails.handL.emitting = this.trails.handR.emitting = true;
    const ec = ELEMENT_COLORS[this.def.element];
    this.match.vfx.burst(this.pos.clone().setY(this.pos.y - 0.6), { count: 8, color: 0xf0e6dc, speed: [1, 3], life: [0.25, 0.45], size: [0.2, 0.35], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 3 });
    this.match.vfx.burst(this.pos, { count: 6, color: ec.light, speed: [1, 3], dir: this.dashVel.clone().negate(), spread: 0.4, life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark' });
    this.match.onDash(this);
  }

  startMove(def: MoveDef, slot: string | null, opts: { free?: boolean } = {}): void {
    this.cancelMove();
    if (slot && !opts.free && def.cooldown > 0) {
      const cd = def.cooldown * (this.awakened ? G.awakening.cooldownMult : 1) * this.match.mods.cooldown;
      this.cooldowns.set(slot, cd);
      this.cooldownMax.set(slot, cd);
    }
    this.blocking = false;
    if (!def.isM1) this.perfectReady = false;
    this.setState('move');
    // Skills open a combo window; combo moves themselves don't chain further.
    if (slot?.startsWith('skill')) this.comboSrc = def.combo ? null : { id: def.id, until: Infinity };
    this.move = {
      def,
      slot,
      t: 0,
      phase: 'startup',
      startup: def.startup / 60,
      active: def.active / 60,
      endlag: def.endlag / 60,
      hitSet: new Set(),
      data: {},
      lunge: null,
      keepVy: true,
      queuedM1: false,
      connected: false,
    };
    // Soft lock-on: close-range melee snaps to the nearest enemy in front,
    // gap closers reach further, beams only lean toward the target.
    const close = def.isM1 || CLOSE_TYPES.has(def.type);
    const reach = def.type === 'RUSH' || def.type === 'SLAM';
    const lock = this.lockTarget && this.lockTarget.alive ? this.lockTarget : null;
    const tgt = lock ?? this.match.combat.aimTarget(this, close ? 6.5 : reach ? 20 : 30, close ? 1.25 : reach ? 0.7 : 0.35);
    if (tgt) {
      _v.subVectors(tgt.pos, this.pos);
      const yaw = yawOf(_v.x, _v.z);
      this.facing = close || reach ? yaw : dampAngle(this.facing, yaw, 1, 0.6);
    } else {
      this.facing = this.intent.aimYaw;
    }
    if (def.invuln) this.invuln = Math.max(this.invuln, (def.startup + def.active) / 60);
    // Charge-up: energy streams into the striking hand (or foot) while an ability winds up.
    if ((slot?.startsWith('skill') || def.isUltimate) && def.startup >= 6 && !this.hidden) {
      const ec = ELEMENT_COLORS[this.def.element];
      const life = clamp(def.startup / 60, 0.12, 0.5);
      const at = this.rig.worldPos(this.strikeLimb(), _v3);
      this.match.vfx.gather(at, ec.light, ec.main, def.isUltimate ? 1.9 : 1.1, def.isUltimate ? 34 : 14, life);
      this.match.vfx.flash(at, ec.light, def.isUltimate ? 2.2 : 1.2, life);
    }
    def.onStart?.(this, this.move);
    this.match.onMoveStart(this, def);
    if (def.startup <= 0) this.enterActive();
  }

  private enterActive(): void {
    const m = this.move!;
    m.phase = 'active';
    if (m.def.type !== 'BEAM') {
      const foot = FOOT_ANIMS.has(m.def.anim);
      if (foot) this.trails.footR.emitting = true;
      else this.trails.handL.emitting = this.trails.handR.emitting = true;
    }
    strikeSlash(this, m);
    m.def.onActiveStart?.(this, m);
  }

  private trailsOff(): void {
    this.trails.handL.emitting = this.trails.handR.emitting = this.trails.footR.emitting = false;
  }

  /** Called by the combat system when this fighter's HP drops to zero. */
  die(launch: THREE.Vector3): void {
    if (!this.alive) return;
    this.alive = false;
    this.cancelMove();
    if (this.awakened) this.endAwakening();
    this.statuses.clear();
    this.frozenBody = false;
    this.ragdollYaw = this.facing;
    if (this.state === 'ragdoll') this.exitRagdoll();
    this.setState('ragdoll');
    this.state = 'dead';
    this.deathTime = 0;
    this.body.setEnabledRotations(true, true, true, true);
    this.collider.setFriction(0.7);
    this.body.setGravityScale(1, true);
    const v = launch.clone();
    if (v.length() < 10) v.setLength(10);
    v.y = Math.max(v.y, 9);
    this.hitstop = 0;
    this.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    this.body.setAngvel({ x: rand(-8, 8), y: rand(-4, 4), z: rand(-8, 8) }, true);
  }

  respawn(p: THREE.Vector3): void {
    const R = this.def.resource;
    if (R && !R.persist) this.res = R.start ?? 0;
    R?.reset?.(this);
    this.reflecting = 0;
    this.alive = true;
    this.body.setEnabled(true);
    this.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setEnabledRotations(false, false, false, true);
    this.body.setGravityScale(1, true);
    this.collider.setFriction(0);
    this.pos.copy(p);
    this.health = this.maxHealth;
    this.statuses.clear();
    this.setState('free');
    this.move = null;
    this.invuln = G.ko.spawnInvuln;
    this.guard = G.block.guardMax;
    this.visual.visible = true;
    this.tiltFrom = null;
    this.facing = yawOf(-p.x, -p.z);
    this.lastAttacker = null;
    this.juggle = 0;
    this.hitstop = 0;
    this.pendingVel = null;
    this.frozenBody = false;
    this.m1Index = 0;
    this.comboSrc = null;
    this.launched = null;
    this.wallKicks = 0;
    this.match.vfx.shockwave(p.clone().setY(0), ELEMENT_COLORS[this.def.element].light, 3, 0.5);
    this.match.vfx.burst(p, { count: 30, color: ELEMENT_COLORS[this.def.element].light, speed: [2, 6], up: 3, life: [0.4, 0.8], size: [0.08, 0.16], shape: 'cube', radius: 0.8 });
  }

  // ------------------------------------------------------------------------
  // Main update (before physics step)
  // ------------------------------------------------------------------------
  update(dt: number): void {
    const I = this.intent;
    // Perfect Impact timing: remember when M1 was pressed (even during hitstop).
    const m1Down = I.press.m1 > 0;
    if (m1Down && !this.prevM1Press) {
      this.m1PressAt = this.match.time;
      // Pressing again before the current basic hit has landed is mashing: no Perfect Impact off it.
      const mv = this.move;
      if (mv && mv.def.isM1 && mv.data.hitAt === undefined) mv.data.mashed = true;
    }
    this.prevM1Press = m1Down;
    if (this.comboHangT > 0) {
      this.comboHangT -= dt;
      if (this.comboHangT <= 0 || this.grounded) {
        this.comboHangT = 0;
        if (this.hitstop <= 0) this.body.setGravityScale(this.gravityScale(), true);
      }
    }
    if (this.state === 'dead') {
      this.deathTime += dt;
      if (this.deathTime > 2.2 && this.visual.visible) {
        this.visual.visible = false;
        this.match.vfx.burst(this.pos, { count: 20, color: ELEMENT_COLORS[this.def.element].light, speed: [1, 4], up: 2, life: [0.4, 0.8], size: [0.1, 0.2], shape: 'cube' });
        this.body.setEnabled(false);
      }
      this.decayPresses(dt);
      return;
    }
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      // A move that set this fighter's velocity right after its hit froze them (a self-lift,
      // a rebound) meant it for after the freeze: keep it instead of the pre-hit velocity.
      if (this.freezeFresh) {
        this.freezeFresh = false;
        const lv = this.body.linvel();
        if (lv.x * lv.x + lv.y * lv.y + lv.z * lv.z > 2.25) this.pendingVel = new THREE.Vector3(lv.x, lv.y, lv.z);
      }
      if (this.hitstop <= 0) this.unfreeze();
      else {
        this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        // Hitstop never eats inputs: presses are held until the freeze ends.
        this.decayPresses(dt, true);
        return;
      }
    }

    this.stateTime += dt;
    const cdRate = (this.hasStatus('chilled') ? G.status.chilled.cooldownRate : 1) * (this.def.resource?.cooldownRate?.(this) ?? 1);
    for (const [k, v] of this.cooldowns) if (v > 0) this.cooldowns.set(k, v - dt * cdRate);
    this.m1Cooldown -= dt * cdRate;
    this.m1ChainTimer -= dt;
    if (this.m1ChainTimer <= 0 && this.state !== 'move') {
      this.m1Index = 0;
      this.perfectReady = false;
    }
    if (this.invuln > 0) this.invuln -= dt;
    if (this.cloak > 0) this.cloak -= dt;
    if (this.armorTimer > 0) this.armorTimer -= dt;
    if (this.hurtCombo.timer > 0) {
      this.hurtCombo.timer -= dt;
      if (this.hurtCombo.timer <= 0) this.hurtCombo.hits = 0;
    }
    if (this.combo.timer > 0) {
      this.combo.timer -= dt;
      if (this.combo.timer <= 0) {
        this.combo.hits = 0;
        this.combo.damage = 0;
      }
    }
    this.tickStatuses(dt);
    if (!this.alive) return; // burn could have killed us
    for (const [k, v] of this.buffs) {
      if (v - dt <= 0) this.buffs.delete(k);
      else this.buffs.set(k, v - dt);
    }
    const M = this.match.mods;
    if (M.regen > 0 && this.health < this.maxHealth && this.match.time - this.lastAttackTime > M.regenDelay) this.health = Math.min(this.maxHealth, this.health + M.regen * dt);
    this.updateResource(dt);
    if (this.reflecting > 0) this.reflecting -= dt;
    if (this.armorBreak > 0) this.armorBreak -= dt;
    if (this.awakenTime > 0) {
      this.awakenTime -= dt;
      this.def.awakening.onUpdate?.(this, dt);
      if (this.awakenTime <= 0) this.endAwakening();
    }
    // Guard regen
    if (!this.blocking) {
      this.guardDelay -= dt;
      if (this.guardDelay <= 0) this.guard = Math.min(G.block.guardMax, this.guard + G.block.guardRegen * dt);
    }

    const lv = this.body.linvel();
    this.vel.set(lv.x, lv.y, lv.z);

    switch (this.state) {
      case 'free':
        this.updateFree(dt);
        break;
      case 'move':
        this.updateMove(dt);
        break;
      case 'dash':
        this.updateDash(dt);
        break;
      case 'stun':
        this.updateStun(dt);
        break;
      case 'ragdoll':
        this.updateRagdoll(dt);
        break;
      case 'getup':
        this.applyFriction(dt, 30);
        if (this.stateTime >= G.getup.time) this.setState('free');
        break;
    }
    this.def.onUpdate?.(this, dt);
    this.statusFx(dt);
    this.decayPresses(dt);
  }

  /**
   * Input buffer. A press only starts counting down once the fighter is about
   * to be able to act (lockout shorter than the press's remaining window), so
   * inputs made during recovery, dashes or hitstop fire on the first free
   * frame. Every press still expires after G.input.maxHold.
   */
  private decayPresses(dt: number, frozen = false): void {
    const p = this.intent.press;
    const lock = frozen ? Infinity : this.lockoutRemaining();
    for (const k in p) {
      const key = k as PressAction;
      const v = p[key];
      if (v <= 0) {
        this.pressPrev[key] = 0;
        continue;
      }
      if (v > (this.pressPrev[key] ?? 0) + 1e-4) this.pressAge[key] = 0;
      const age = (this.pressAge[key] = (this.pressAge[key] ?? 0) + dt);
      if (age > G.input.maxHold) p[key] = 0;
      else if (lock <= v) p[key] = Math.max(0, v - dt);
      this.pressPrev[key] = p[key];
    }
  }

  /** Seconds until this fighter can act freely again (0 = now). */
  lockoutRemaining(): number {
    switch (this.state) {
      case 'free':
        return 0;
      case 'move': {
        const m = this.move;
        if (!m) return 0;
        // Basic hits can already be cancelled once they connect.
        if (m.def.isM1 && m.phase !== 'startup') return 0;
        return Math.max(0, m.startup + m.active + m.endlag - m.t);
      }
      case 'dash':
        return Math.max(0, this.dashTime);
      case 'getup':
        return Math.max(0, G.getup.time - this.stateTime);
      case 'stun':
        return Math.max(0, this.stunTime);
      default:
        return Infinity;
    }
  }

  private consume(a: PressAction): boolean {
    if (this.intent.press[a] > 0) {
      this.intent.press[a] = 0;
      return true;
    }
    return false;
  }

  moveSpeed(): number {
    let s = this.def.numbers.stats.walkSpeed;
    if (this.sprinting) s *= G.movement.sprintMult;
    if (this.hasStatus('chilled')) s *= G.status.chilled.speedMult;
    if (this.hasStatus('grounded')) s *= G.status.grounded.speedMult;
    s *= this.def.resource?.speedMult?.(this) ?? 1;
    s *= this.def.speedMult?.(this) ?? 1;
    const FL = this.def.numbers.flight;
    if (FL && this.hovering) s *= FL.airSpeedMult;
    if (this.awakened && this.def.awakening.speedMult) s *= this.def.awakening.speedMult;
    if (this.hasBuff('haste')) s *= ITEM_BUFF.haste;
    return s * this.match.mods.speed;
  }

  private steer(dt: number, speedMult: number, accelOverride?: number): void {
    const I = this.intent;
    const speed = this.moveSpeed() * speedMult;
    const tx = I.move.x * speed;
    const tz = I.move.y * speed;
    let accel = this.grounded ? G.movement.groundAccel : G.movement.airAccel * this.def.numbers.stats.airControl;
    if (accelOverride !== undefined) accel = accelOverride;
    if (this.grounded) accel *= this.match.hazards?.accelMult(this) ?? 1;
    const dx = tx - this.vel.x;
    const dz = tz - this.vel.z;
    const len = Math.hypot(dx, dz);
    const maxD = accel * dt;
    if (len > maxD) {
      this.vel.x += (dx / len) * maxD;
      this.vel.z += (dz / len) * maxD;
    } else {
      this.vel.x = tx;
      this.vel.z = tz;
    }
  }

  private applyFriction(dt: number, decel: number): void {
    if (this.grounded) decel *= this.match.hazards?.accelMult(this) ?? 1;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp > 0) {
      const ns = Math.max(0, sp - decel * dt);
      this.vel.x *= ns / sp;
      this.vel.z *= ns / sp;
    }
    this.body.setLinvel({ x: this.vel.x, y: this.vel.y, z: this.vel.z }, true);
  }

  private updateFree(dt: number): void {
    const I = this.intent;
    const p = I.press;
    const moving = I.move.lengthSq() > 0.01;
    this.sprinting = I.sprint && moving && !I.block;
    this.blocking = I.block;
    if (this.blocking) this.guardDelay = G.block.guardRegenDelay;
    // Facing: always toward aim (shift-lock style), smooth turn.
    this.facing = turnToward(this.facing, I.aimYaw, G.movement.turnRate * dt);

    const FL = this.def.numbers.flight;
    if (!(FL && !this.grounded)) this.steer(dt, this.blocking ? G.movement.blockSpeedMult : 1);
    const rooted = this.hasStatus('rooted');
    if (rooted) {
      this.vel.x = 0;
      this.vel.z = 0;
      this.sprinting = false;
    }

    // Flight (Paragon) and hover (Stormborne)
    const flyer = !!FL || (this.awakened && !!this.def.awakening.hover);
    this.hovering = flyer && !this.grounded;
    if (FL) this.updateFlight(dt, FL);
    else if (flyer) {
      if (I.jumpHeld) {
        this.vel.y = Math.max(this.vel.y, 7);
        this.hovering = true;
      } else if (this.hovering) {
        this.vel.y = Math.max(this.vel.y, -1.5);
      }
      this.body.setGravityScale(this.gravityScale(), true);
    }

    // Sky Chase: jump right after a launch to leap after the target.
    if (p.jump > 0 && this.trySkyChase()) {
      this.consume('jump');
      return;
    }
    // Jump
    const canJump = (this.grounded || this.match.time - this.lastGroundTime < G.movement.coyoteTime) && !this.hasStatus('grounded');
    if (p.jump > 0 && this.hasStatus('grounded')) {
      this.consume('jump');
      this.match.hud.popup('GROUNDED', this.pos, 0xc8b8ff, 'small');
    }
    if (p.jump > 0 && canJump && rooted) {
      this.consume('jump');
      this.match.hud.popup('ROOTED', this.pos, 0x8fe070, 'small');
    } else if (p.jump > 0 && canJump && !this.hasStatus('winded')) {
      this.consume('jump');
      this.vel.y = this.def.numbers.stats.jump;
      this.rig.squash(3.2);
      this.grounded = false;
      this.lastGroundTime = -99;
      this.match.vfx.burst(this.pos.clone().setY(this.pos.y - 0.95), { count: 6, color: 0xf0e6dc, speed: [1, 2.5], life: [0.3, 0.5], size: [0.2, 0.3], sizeEnd: 0.1, shape: 'puff', additive: false, flat: true });
      this.match.audio.play('jump', { pos: this.pos });
    } else if (p.jump > 0 && this.hasStatus('winded') && canJump) {
      this.consume('jump');
      this.match.hud.popup('WINDED', this.pos, 0x8fe8b0, 'small');
    } else if (p.jump > 0 && !canJump && !flyer && !rooted && !this.hasStatus('winded') && this.nearWall()) {
      this.consume('jump');
      this.wallKick();
    } else if (p.jump > 0 && !canJump && !flyer && !rooted && this.airJumps < 1 + (this.def.mods?.airJumps ?? 0) && !this.hasStatus('winded')) {
      // Double jump: front flip, back flip or side flip toward the stick.
      this.consume('jump');
      this.airJumps++;
      this.vel.y = this.def.numbers.stats.jump * G.doubleJump;
      this.playClip(this.flipClip());
      const ec = ELEMENT_COLORS[this.def.element];
      this.match.vfx.shockwave(this.pos.clone().setY(this.pos.y - 0.9), ec.light, 1.6, 0.25, { opacity: 0.7 });
      this.match.vfx.burst(this.pos.clone().setY(this.pos.y - 0.8), { count: 8, color: ec.light, color2: 0xffffff, speed: [1.5, 3], life: [0.2, 0.35], size: [0.06, 0.1], shape: 'spark', flat: true });
      this.match.audio.play('jump', { pos: this.pos, pitch: 1.3 });
    }

    this.body.setLinvel({ x: this.vel.x, y: this.vel.y, z: this.vel.z }, true);

    // Slide: tap crouch while sprinting on the ground.
    const crouchPress = I.descend && !this.prevDescend;
    this.prevDescend = I.descend;
    if (crouchPress && this.grounded && !flyer && !rooted && this.cooldown('slide') <= 0 && Math.hypot(this.vel.x, this.vel.z) > G.slide.minSpeed) {
      const dir = _v.set(this.vel.x, 0, this.vel.z);
      this.startDash(dir, G.slide.speed, G.slide.duration, 'slide');
      return;
    }

    // Actions
    if (p.dash > 0 && rooted) {
      this.consume('dash');
      this.match.hud.popup('ROOTED', this.pos, 0x8fe070, 'small');
    } else if (p.dash > 0 && this.hasStatus('grounded')) {
      this.consume('dash');
      this.match.hud.popup('GROUNDED', this.pos, 0xc8b8ff, 'small');
    } else if (p.dash > 0 && this.cooldown('dash') <= 0 && !this.blocking) {
      this.consume('dash');
      this.dashToward(moving ? _v.set(I.move.x, 0, I.move.y) : this.forward(_v));
      return;
    } else if (p.dash > 0 && !this.grounded && this.airDashes >= 1) {
      this.consume('dash');
    }
    if (this.blocking) return;
    this.tryActions();
  }

  /**
   * Orion's flight. Every velocity change eases in, so take-off, drifting,
   * cruising and stopping all glide instead of snapping:
   *  - hover: drift toward the stick and rise / sink toward the target speed,
   *  - cruise (sprint + forward in the air): speed builds up along the camera
   *    aim, and the heading curves toward it at a limited turn rate.
   */
  private updateFlight(dt: number, FL: NonNullable<CharacterDef['numbers']['flight']>): void {
    const I = this.intent;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    // Holding jump right after leaving the ground keeps climbing (no second press needed).
    if (I.jumpHeld && !this.grounded) this.hovering = true;
    if (!this.hovering) {
      this.cruising = false;
      this.flyAmt += (0 - this.flyAmt) * ease(6);
      this.body.setGravityScale(this.gravityScale(), true);
      return;
    }
    const boost = this.awakened && this.def.awakening.speedMult ? 1.25 : 1;
    const fx = Math.sin(I.aimYaw);
    const fz = Math.cos(I.aimYaw);
    const forwardIn = I.move.x * fx + I.move.y * fz;
    // Hysteresis so brushing the stick doesn't flicker in and out of cruise.
    this.cruising = this.sprinting && forwardIn > (this.cruising ? 0.25 : 0.5);
    const rise = FL.riseSpeed;
    if (this.cruising) {
      const sp = FL.flySpeed * boost;
      const cp = Math.cos(I.aimPitch);
      const want = _v.set(fx * cp, Math.sin(I.aimPitch), fz * cp);
      if (I.jumpHeld) want.y += 0.45;
      else if (I.descend) want.y -= 0.45;
      want.normalize();
      // Glide along the dome instead of scraping into it: near the shell, bend
      // the outward part of the heading away so the path curves with the curvature.
      this.glideAlongDome(want);
      // Swoop instead of ploughing into the floor: start pulling up earlier the faster you dive.
      if (want.y < 0) {
        const hit = this.match.physics.castRay(this.pos, DOWN, 40, SOLID_QUERY, this.body);
        if (hit) {
          const h = hit.dist - BODY_HALF_HEIGHT;
          const reach = Math.max(2.5, -Math.min(this.vel.y, 0) * 0.7);
          want.y *= clamp((h - 2) / reach, 0, 1);
        }
      }
      // Turn the current heading toward the aim at a capped rate, then ease the speed.
      const cur = this.vel.length();
      const dir = cur > 1 ? _v2.copy(this.vel).divideScalar(cur) : _v2.copy(want);
      const ang = Math.acos(clamp(dir.dot(want), -1, 1));
      const maxTurn = FL.cruiseTurn * dt * (cur < 8 ? 3 : 1);
      if (ang > 1e-4) dir.lerp(want, Math.min(1, maxTurn / ang)).normalize();
      // Climb / dive angle follows the aim on its own channel, so a wide turn
      // never lets the heading sag.
      dir.y += (want.y - dir.y) * ease(5);
      dir.normalize();
      // The heading lags the aim while turning; keep it off the shell too.
      this.glideAlongDome(dir);
      const speed = cur + (sp - cur) * ease(FL.cruiseResponse);
      this.vel.copy(dir).multiplyScalar(speed);
    } else {
      // Hover drift: ease horizontal speed toward the stick, vertical toward rise / sink / float.
      const hs = this.moveSpeed();
      const tx = I.move.x * hs;
      const tz = I.move.y * hs;
      const k = ease(FL.hoverResponse * (I.move.lengthSq() > 0.01 ? 1 : 0.75));
      this.vel.x += (tx - this.vel.x) * k;
      this.vel.z += (tz - this.vel.z) * k;
      const idle = I.move.lengthSq() < 0.01 && !I.jumpHeld && !I.descend;
      const vy = I.jumpHeld ? rise : I.descend ? -rise : idle ? Math.sin(this.match.time * 2.2) * 0.35 : 0;
      this.vel.y += (vy - this.vel.y) * ease(FL.verticalResponse);
    }
    const sp = this.vel.length();
    const target = this.cruising ? clamp((sp - 6) / (FL.flySpeed * 0.6), 0, 1) : clamp((sp - 9) / 12, 0, 0.6);
    this.flyAmt += (target - this.flyAmt) * ease(this.cruising ? 5 : 3);
    // At speed he smashes straight through props instead of stopping dead on them.
    if (this.cruising && sp > 12) {
      const ahead = _v.copy(this.vel).multiplyScalar((0.9 + sp * dt * 2) / sp).add(this.pos);
      const prop = this.match.props.hitTest(ahead, 1.2);
      if (prop) {
        this.match.props.break(prop, this.pos, this.vel, sp * 0.8);
        this.match.onPropCrash(this, prop.worldCenter);
      }
    }
    if (this.cruising && Math.random() < dt * 20 * this.flyAmt) {
      const back = _v.copy(this.vel).normalize().multiplyScalar(-1);
      this.match.vfx.burst(this.chest().addScaledVector(back, 0.6), { count: 1, color: 0xffffff, color2: 0xfff4c8, speed: [2, 5], dir: back, spread: 0.15, life: [0.15, 0.3], size: [0.04, 0.07], shape: 'spark', stretch: 4 });
    }
    this.body.setGravityScale(this.gravityScale(), true);
  }

  /**
   * Cruise steering near the energy dome: bend a heading (unit vector, edited in
   * place) so the flight path curves along the shell instead of scraping into
   * it. Walls turn you sideways, never down; under the roof a climb flattens.
   */
  private glideAlongDome(d: THREE.Vector3): void {
    const gap = -domeDepth(this.pos, G.dome.pad);
    if (gap >= 7) return;
    const n = domeNormal(this.pos, _dn);
    const k = clamp((7 - gap) / 5.5, 0, 1);
    const nh = _v3.set(n.x, 0, n.z);
    const hLen = Math.hypot(d.x, d.z);
    if (nh.lengthSq() > 0.0025 && hLen > 1e-3) {
      nh.normalize();
      const out = d.x * nh.x + d.z * nh.z;
      if (out > 0) {
        const f = out * (0.4 + 0.6 * k) * k;
        d.x -= nh.x * f;
        d.z -= nh.z * f;
        let h = Math.hypot(d.x, d.z);
        if (h < 0.2 * hLen) {
          // Head-on: slide along the wall toward the side we're already drifting.
          const s = -nh.z * this.vel.x + nh.x * this.vel.z < 0 ? -1 : 1;
          d.x = -nh.z * s;
          d.z = nh.x * s;
          h = 1;
        }
        // Turn only: keep the horizontal length so the climb / dive angle is unchanged.
        d.x *= hLen / h;
        d.z *= hLen / h;
      }
    }
    if (d.y > 0 && n.y > 0) d.y *= 1 - k * n.y;
    d.normalize();
  }

  /** Directional dash: forward lunge, side cartwheel, back flip, or an air dash. */
  dashToward(dir: THREE.Vector3): void {
    if (this.tryPursuit(dir)) return;
    const D = G.dashes;
    if (!this.grounded && !this.hovering) {
      if (this.airDashes >= 1) return;
      this.airDashes++;
      this.startDash(dir, D.air.speed, D.air.duration, 'air');
      return;
    }
    const fwd = this.forward(_v2);
    const dot = dir.clone().setY(0).normalize().dot(fwd);
    if (dot > 0.55) this.startDash(dir, D.fwd.speed, D.fwd.duration, 'fwd');
    else if (dot < -0.55) this.startDash(dir, D.back.speed, D.back.duration, 'back');
    else this.startDash(dir, D.side.speed, D.side.duration, 'side');
  }

  /** Attack / ability inputs. Returns true when something started. */
  private tryActions(): boolean {
    const p = this.intent.press;
    if (p.awaken > 0 && !this.hasStatus('silenced')) {
      this.consume('awaken');
      if (!this.awakened && this.meter >= 100) {
        this.startMove(AWAKEN_MOVE, null);
        this.match.rumble(this, 0.7, 0.9, 380);
        this.match.onUltimate(this, 'awaken');
        return true;
      }
      if (this.awakened && !this.ultimateUsed) {
        this.ultimateUsed = true;
        this.startMove(this.def.ultimate, null);
        this.match.rumble(this, 1, 1, 600);
        this.match.onUltimate(this, 'ultimate');
        return true;
      }
    }
    // Heavy is the guard-breaking launcher, grab the unblockable throw.
    if (p.heavy > 0 && this.cooldown('heavy') <= 0 && this.def.heavy) {
      this.consume('heavy');
      this.startMove(this.heavyMove()!, 'heavy');
      return true;
    }
    if (p.grab > 0 && this.cooldown('grab') <= 0 && this.def.grab && this.grounded) {
      this.consume('grab');
      this.startMove(this.def.grab, 'grab');
      return true;
    }
    if (this.hasStatus('silenced') && (p.skill1 > 0 || p.skill2 > 0 || p.skill3 > 0 || p.skill4 > 0 || p.awaken > 0)) {
      this.consume('skill1');
      this.consume('skill2');
      this.consume('skill3');
      this.consume('skill4');
      this.consume('awaken');
      this.match.hud.popup('SILENCED', this.pos, 0x7affe0, 'small');
      return false;
    }
    for (let i = 0; i < 4; i++) {
      const key = `skill${i + 1}` as PressAction;
      if (p[key] > 0 && !this.hasStatus('silenced')) {
        const slot = `skill${i + 1}`;
        // A ready combo follow-up replaces the skill with its special variant.
        const combo = this.comboFor(i);
        if (combo && this.cooldown(slot) <= 0 && this.usable(combo.move)) {
          this.consume(key);
          this.startCombo(combo, slot);
          return true;
        }
        const def = this.def.skills[i];
        if (this.cooldown(slot) <= 0 && this.usable(def)) {
          this.consume(key);
          this.startMove(def, slot);
          return true;
        }
      }
    }
    if (p.m1 > 0 && this.m1Cooldown <= 0) {
      this.consume('m1');
      this.startM1();
      return true;
    }
    return false;
  }

  /** Can this move start right now (air, hover and kit checks)? */
  private usable(def: MoveDef): boolean {
    const airOk = this.grounded || def.canAir || (this.awakened && !!this.def.awakening.hover);
    return airOk && (!def.canUse || def.canUse(this));
  }

  /** The combo a press of skill slot i would unleash right now, if any. */
  comboFor(i: number): ComboDef | null {
    const src = this.comboSrc;
    const list = this.def.combos;
    if (!src || !list?.length || this.match.time > src.until) return null;
    const to = this.def.skills[i];
    if (!to) return null;
    return list.find((c) => c.from === src.id && c.to === to.id) ?? null;
  }

  /** The skill this fighter is chaining from (combo window open), if any. */
  get comboFrom(): string | null {
    return this.comboSrc && this.match.time <= this.comboSrc.until ? this.comboSrc.id : null;
  }

  private closeComboWindow(): void {
    if (this.comboSrc && this.comboSrc.until === Infinity) this.comboSrc.until = this.match.time + G.skillCombo.window;
  }

  private startCombo(c: ComboDef, slot: string): void {
    this.comboSrc = null;
    this.startMove(c.move, slot);
    this.stats.skillCombos++;
    this.match.onSkillCombo(this, c);
  }

  /** Cancel the current skill's recovery into a combo follow-up, if one was pressed. */
  private tryComboCancel(): boolean {
    if (this.hasStatus('silenced')) return false;
    const p = this.intent.press;
    for (let i = 0; i < 4; i++) {
      const key = `skill${i + 1}` as PressAction;
      if (p[key] <= 0) continue;
      const c = this.comboFor(i);
      if (!c || this.cooldown(key) > 0 || !this.usable(c.move)) continue;
      this.consume(key);
      this.endMoveEarly();
      this.startCombo(c, key);
      return true;
    }
    return false;
  }

  private canFlipJump(): boolean {
    if (this.def.numbers.flight || this.hasStatus('winded') || this.hasStatus('grounded') || this.hasStatus('rooted')) return false;
    return this.grounded || this.airJumps < 1 + (this.def.mods?.airJumps ?? 0);
  }

  /** Jump cancel: a backflip straight up out of a move. */
  private flipJump(): void {
    if (!this.grounded) this.airJumps++;
    this.vel.y = this.def.numbers.stats.jump * G.acro.jumpCancel.jumpMult;
    this.body.setLinvel({ x: this.vel.x * 0.5, y: this.vel.y, z: this.vel.z * 0.5 }, true);
    this.grounded = false;
    this.lastGroundTime = -99;
    this.playClip('flipJump');
    const ec = ELEMENT_COLORS[this.def.element];
    this.match.vfx.shockwave(this.pos.clone().setY(this.pos.y - 0.9), ec.light, 1.4, 0.22, { opacity: 0.6 });
    this.match.audio.play('jump', { pos: this.pos, pitch: 1.2 });
  }

  /** Flip toward the stick for the double jump. */
  private flipClip(): ClipName {
    const mv = this.intent.move;
    if (mv.lengthSq() < 0.04) return 'doubleJump';
    const fx = Math.sin(this.facing);
    const fz = Math.cos(this.facing);
    const along = mv.x * fx + mv.y * fz;
    const side = mv.x * -fz + mv.y * fx;
    if (along < -0.5) return 'doubleJumpB';
    if (Math.abs(side) > 0.6) return side > 0 ? 'doubleJumpR' : 'doubleJumpL';
    return 'doubleJump';
  }

  /** Close enough to the dome wall (and not under its roof) to kick off it. */
  private nearWall(): boolean {
    const A = G.acro.wallKick;
    if (this.grounded || this.wallKicks >= A.max) return false;
    if (domeDepth(this.pos, G.dome.pad) < -A.reach) return false;
    return domeNormal(this.pos, _dn).y < 0.75;
  }

  /** Kick off the dome: spring back into the arena with the air dash restored. */
  private wallKick(): void {
    const A = G.acro.wallKick;
    const n = domeNormal(this.pos, _dn);
    const away = _v.set(-n.x, 0, -n.z).normalize();
    this.wallKicks++;
    this.airDashes = 0;
    this.vel.set(away.x * A.push, A.up, away.z * A.push);
    this.body.setLinvel({ x: this.vel.x, y: this.vel.y, z: this.vel.z }, true);
    this.playClip('wallKick');
    this.match.onWallKick(this, n);
  }

  /** The heavy this fighter would throw right now: Hammer Spike in the air, Rising Knee out of a dash. */
  heavyMove(): MoveDef | undefined {
    const airborne = !this.grounded && !this.hovering && !this.def.numbers.flight;
    if (airborne && this.def.hammerSpike) return this.def.hammerSpike;
    const fromDash = this.state === 'dash' || this.match.time - this.lastGroundDashT < G.air.risingKnee.window;
    if (!airborne && fromDash && this.def.risingKnee) return this.def.risingKnee;
    return this.def.heavy;
  }

  /** Jump right after launching someone: leap up after them (homes in like a pursuit). */
  private trySkyChase(dryRun = false): boolean {
    const L = this.launched;
    const S = G.air.skyChase;
    if (!L || this.match.time - L.at > S.window || this.def.numbers.flight) return false;
    if (this.hasStatus('rooted') || this.hasStatus('grounded') || this.hasStatus('winded')) return false;
    const t = L.target;
    const airborne = !t.grounded && (t.state === 'ragdoll' || t.state === 'stun');
    if (!t.alive || !airborne || t.invuln > 0) return false;
    const to = _v3.subVectors(t.chest(), this.chest());
    const d = to.length();
    if (d > S.range || d < 1.4 || to.y < S.minRise) return false;
    if (dryRun) return true;
    this.launched = null;
    this.pursuitTarget = t;
    this.startDash(to, G.acro.pursuit.speed, S.maxTime, 'chase');
    this.facing = yawOf(to.x, to.z);
    this.match.onPursuit(this, t, true);
    return true;
  }

  /** Dash right after launching someone: chase them through the air. */
  private tryPursuit(dir: THREE.Vector3): boolean {
    const L = this.launched;
    const P = G.acro.pursuit;
    if (!L || this.match.time - L.at > P.window || this.cooldown('dash') > 0) return false;
    const t = L.target;
    const airborne = !t.grounded && (t.state === 'ragdoll' || t.state === 'stun');
    if (!t.alive || !airborne || t.invuln > 0) return false;
    const to = _v3.subVectors(t.chest(), this.chest());
    const d = to.length();
    if (d > P.range || d < 1.2) return false;
    // Only when dashing their way (or with the stick at rest).
    const hz = _v2.set(to.x, 0, to.z).normalize();
    if (this.intent.move.lengthSq() > 0.01 && dir.clone().setY(0).normalize().dot(hz) < P.cone) return false;
    this.launched = null;
    this.pursuitTarget = t;
    this.startDash(to, P.speed, P.maxTime, 'pursuit');
    this.facing = yawOf(to.x, to.z);
    this.match.onPursuit(this, t);
    return true;
  }

  /** Home in on the pursued target; stop just short of them, ready to strike. */
  private updatePursuit(): void {
    const t = this.pursuitTarget;
    const P = G.acro.pursuit;
    const to = t && t.alive ? _v3.subVectors(t.chest(), this.chest()) : null;
    if (to && to.length() > P.stopDist && this.dashTime > 0) {
      this.dashVel.copy(to).normalize().multiplyScalar(P.speed);
      this.facing = yawOf(to.x, to.z);
      this.body.setLinvel({ x: this.dashVel.x, y: this.dashVel.y, z: this.dashVel.z }, true);
      this.vel.copy(this.dashVel);
      if (Math.random() < 0.6) this.match.vfx.burst(this.chest(), { count: 1, color: ELEMENT_COLORS[this.def.element].light, speed: [0.2, 1], life: [0.15, 0.3], size: [0.08, 0.14], shape: 'spark' });
      // Attack on arrival straight out of the chase.
      const p = this.intent.press;
      if (to.length() < P.stopDist * 2 && (p.m1 > 0 || p.skill1 > 0 || p.skill2 > 0 || p.skill3 > 0 || p.skill4 > 0 || p.heavy > 0)) this.endPursuit();
      return;
    }
    this.endPursuit();
  }

  private endPursuit(): void {
    this.pursuitTarget = null;
    this.setState('free');
    this.trailsOff();
    this.body.setGravityScale(this.gravityScale(), true);
    const v = this.dashVel.clone().multiplyScalar(0.15);
    v.y = Math.max(2, v.y);
    this.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    this.vel.copy(v);
    this.airJumps = 0;
    this.airDashes = 0;
    this.tryActions();
  }

  private startM1(): void {
    const idx = this.m1Index % 4;
    this.startMove(this.def.m1[idx], null);
  }

  private updateMove(dt: number): void {
    const m = this.move!;
    const def = m.def;
    m.t += dt;
    if (m.phase === 'startup' && def.track) this.facing = turnToward(this.facing, this.intent.aimYaw, 8 * dt);
    if (m.phase === 'startup' && m.t >= m.startup) this.enterActive();
    if (!this.move) return;
    if (m.phase === 'active') {
      def.onActive?.(this, m, dt);
      if (!this.move) return;
      if (m.t >= m.startup + m.active) {
        m.phase = 'endlag';
        this.trailsOff();
        def.onEndlagStart?.(this, m);
        if (!this.move) return;
      }
    }
    def.onUpdate?.(this, m, dt);
    if (!this.move) return;
    // M1 chaining: queue the next hit while this one plays out.
    if (def.isM1 && this.intent.press.m1 > 0 && (m.def.m1Index ?? 0) < 3) {
      m.queuedM1 = true;
      this.intent.press.m1 = 0;
      // Perfect Impact: the press landed just as the last hit connected.
      const P = G.air.perfect;
      if (m.connected) {
        const dtp = this.m1PressAt - this.m1HitAt;
        const bot = !this.isPlayer && !this.isDummy;
        this.perfectReady = bot ? Math.random() < P.botChance[this.controller?.difficulty ?? this.match.cfg.difficulty] : !m.data.mashed && dtp >= P.from && dtp <= P.to;
      } else this.perfectReady = false;
    }
    // Burst Cancel: block + dash spends a quarter of the Ultimate meter to cut
    // any move's recovery short (not ultimates or grabs in progress).
    if (m.phase !== 'startup' && this.intent.block && this.intent.press.dash > 0 && !def.isUltimate && !m.data.held && !this.awakened && this.meter >= G.burst.cost) {
      this.burstCancel();
      return;
    }
    // Skill combos: the next skill of a combo cancels this one's recovery.
    if (m.slot?.startsWith('skill') && m.phase === 'endlag' && (!def.noCancel || !!m.data.finished) && this.tryComboCancel()) return;
    // Jump cancel: a landed hit's recovery flips straight into a jump, or leaps after a
    // launched target (Sky Chase). Basic hits only when the next hit isn't already queued.
    const jumpCancel = m.connected && m.phase === 'endlag' && !def.noCancel && !def.isUltimate && this.intent.press.jump > 0 && (!def.isM1 || (!m.queuedM1 && this.intent.press.m1 <= 0));
    if (jumpCancel && (this.trySkyChase(true) || this.canFlipJump())) {
      this.consume('jump');
      this.endMoveEarly();
      if (!this.trySkyChase()) this.flipJump();
      return;
    }
    // Cancel windows: basic hits can be dashed or blocked out of once they land,
    // abilities during their recovery.
    const cancelOk = !def.noCancel && (def.isM1 ? m.phase !== 'startup' : m.phase === 'endlag');
    if (cancelOk && (this.intent.press.dash > 0 || this.intent.block)) {
      const toDash = this.intent.press.dash > 0 && this.cooldown('dash') <= 0;
      if (toDash || this.intent.block) {
        this.endMoveEarly();
        if (toDash) {
          this.consume('dash');
          const I = this.intent;
          this.dashToward(I.move.lengthSq() > 0.01 ? _v.set(I.move.x, 0, I.move.y) : this.forward(_v));
        } else {
          this.blocking = true;
        }
        return;
      }
    }
    // Air string: a landed uppercut (or Sky Launch) cancels into an aerial basic hit once airborne.
    if (def.isM1 && m.connected && m.phase === 'endlag' && m.data.variant === 'uppercut' && !this.grounded && m.t > m.startup + m.active + 0.06 && this.intent.press.m1 > 0) {
      this.consume('m1');
      this.endMoveEarly();
      this.m1Cooldown = 0;
      this.startM1();
      return;
    }
    // Combo routes: a landed basic hit cancels straight into heavy, grab or a ready skill.
    if (def.isM1 && m.connected && m.phase !== 'startup' && this.comboRoutePressed()) {
      this.endMoveEarly();
      if (!this.tryActions()) this.setState('free');
      return;
    }
    // Movement during the move
    if (m.lunge) {
      this.vel.x = m.lunge.x;
      this.vel.z = m.lunge.z;
      if (!m.keepVy) this.vel.y = m.lunge.y;
    } else {
      this.steer(dt, def.moveMult ?? G.movement.moveSpeedDuringAttack, this.grounded ? 40 : 12);
    }
    if (this.hasStatus('rooted')) {
      this.vel.x = 0;
      this.vel.z = 0;
    }
    // A hit this frame froze us: hitstop holds the body still (and restores velocity after).
    if (this.hitstop <= 0) this.body.setLinvel({ x: this.vel.x, y: this.vel.y, z: this.vel.z }, true);

    if (m.t >= m.startup + m.active + m.endlag) {
      this.move = null;
      this.closeComboWindow();
      this.trailsOff();
      this.setState('free');
      def.onEnd?.(this, m);
      if (def.isM1) {
        const idx = def.m1Index ?? 0;
        if (idx >= 3) {
          this.m1Index = 0;
          this.m1Cooldown = m.connected && m.data.variant === 'uppercut' ? G.air.launchReset : G.m1.resetCooldown;
        } else {
          this.m1Index = idx + 1;
          this.m1ChainTimer = G.m1.chainWindow;
          if (m.queuedM1 && this.state === 'free') this.startM1();
        }
      }
    }
  }

  /** Spend meter to cancel the current move instantly (see updateMove). */
  private burstCancel(): void {
    this.consume('dash');
    this.meter -= G.burst.cost;
    this.endMoveEarly();
    this.setState('free');
    this.invuln = Math.max(this.invuln, G.burst.invuln);
    const ec = ELEMENT_COLORS[this.def.element];
    const mt = this.match;
    mt.vfx.shockwave(this.pos.clone().setY(this.pos.y - 0.5), 0xffffff, 3, 0.3);
    mt.vfx.shockwave(this.chest(), ec.light, 2.2, 0.25, { normal: this.forward(new THREE.Vector3()) });
    mt.vfx.flash(this.chest(), 0xffffff, 2.6, 0.12);
    mt.audio.play('recover', { pos: this.pos, pitch: 1.4, vol: 0.7 });
    mt.hud.popup('BURST CANCEL', this.pos, ec.light, 'small');
    this.rig.squash(-2.2);
    mt.onBurstCancel(this);
  }

  /** An ability press that is ready to fire right now (for M1 combo routes). */
  private comboRoutePressed(): boolean {
    const p = this.intent.press;
    if (this.hasStatus('silenced')) return false;
    if (p.heavy > 0 && this.def.heavy && this.cooldown('heavy') <= 0) return true;
    if (p.grab > 0 && this.def.grab && this.grounded && this.cooldown('grab') <= 0) return true;
    for (let i = 0; i < 4; i++) {
      if (p[`skill${i + 1}` as PressAction] > 0 && this.cooldown(`skill${i + 1}`) <= 0 && this.usable(this.comboFor(i)?.move ?? this.def.skills[i])) return true;
    }
    return p.awaken > 0 && ((this.awakened && !this.ultimateUsed) || (!this.awakened && this.meter >= 100));
  }

  /** Finish the current move right now (cancel windows), keeping M1 chain progress. */
  private endMoveEarly(): void {
    const m = this.move;
    if (!m) return;
    this.cancelMove();
    this.setState('free');
    if (m.def.isM1) {
      const idx = m.def.m1Index ?? 0;
      if (idx >= 3) {
        this.m1Index = 0;
        this.m1Cooldown = m.connected && m.data.variant === 'uppercut' ? G.air.launchReset : G.m1.resetCooldown;
      } else {
        this.m1Index = idx + 1;
        this.m1ChainTimer = G.m1.chainWindow;
      }
    }
  }

  private updateDash(dt: number): void {
    this.dashTime -= dt;
    if (this.dashKind === 'slide') {
      this.lastGroundDashT = this.match.time;
      // Slide: grounded, speed bleeds off; attack out of it for a slide kick.
      const k = 1 - this.dashTime / this.dashDur;
      const sp = G.slide.speed + (G.slide.endSpeed - G.slide.speed) * k;
      const dir = _v.copy(this.dashVel).normalize();
      const vy = this.body.linvel().y;
      this.body.setLinvel({ x: dir.x * sp, y: vy, z: dir.z * sp }, true);
      this.vel.set(dir.x * sp, vy, dir.z * sp);
      if (Math.random() < dt * 30) this.match.vfx.burst(this.pos.clone().setY(this.groundY + 0.1), { count: 1, color: 0xf0e6dc, speed: [0.5, 2], up: 1, life: [0.3, 0.5], size: [0.2, 0.32], sizeEnd: 0.1, shape: 'puff', additive: false });
      if (this.def.slideKick && this.intent.press.m1 > 0) {
        this.consume('m1');
        this.setState('free');
        this.startMove(this.def.slideKick, null);
        return;
      }
      if (this.dashTime <= 0 || !this.grounded) this.setState('free');
      return;
    }
    if (this.dashKind === 'pursuit' || this.dashKind === 'chase') {
      this.updatePursuit();
      return;
    }
    if (this.dashKind === 'fwd' || this.dashKind === 'side' || this.dashKind === 'back') this.lastGroundDashT = this.match.time;
    // Air dash + attack: a diving kick at the target.
    if (this.dashKind === 'air' && this.def.diveKick && this.intent.press.m1 > 0 && this.dashDur - this.dashTime > 0.03) {
      this.consume('m1');
      this.setState('free');
      this.trailsOff();
      this.body.setGravityScale(this.gravityScale(), true);
      this.startMove(this.def.diveKick, null);
      return;
    }
    // Dash-cancel into an attack (keeps some momentum for a lunging strike).
    if (this.dashKind !== 'recover' && this.dashDur - this.dashTime > 0.05) {
      const p = this.intent.press;
      if (p.m1 > 0 || p.heavy > 0 || p.grab > 0 || p.skill1 > 0 || p.skill2 > 0 || p.skill3 > 0 || p.skill4 > 0) {
        this.setState('free');
        this.trailsOff();
        this.body.setGravityScale(this.gravityScale(), true);
        const k = G.dashes.endMomentum * 1.4;
        this.body.setLinvel({ x: this.dashVel.x * k, y: 0, z: this.dashVel.z * k }, true);
        this.vel.set(this.dashVel.x * k, 0, this.dashVel.z * k);
        if (this.tryActions()) return;
      }
    }
    this.body.setLinvel({ x: this.dashVel.x, y: 0, z: this.dashVel.z }, true);
    this.vel.set(this.dashVel.x, 0, this.dashVel.z);
    if (Math.random() < dt * 40) {
      this.match.vfx.burst(this.pos, { count: 1, color: ELEMENT_COLORS[this.def.element].light, speed: [0.2, 1], life: [0.15, 0.3], size: [0.08, 0.14], shape: 'cube' });
    }
    if (this.dashTime <= 0) {
      this.setState('free');
      this.trailsOff();
      this.body.setGravityScale(this.gravityScale(), true);
      const k = G.dashes.endMomentum;
      this.body.setLinvel({ x: this.dashVel.x * k, y: 0, z: this.dashVel.z * k }, true);
    }
  }

  private updateStun(dt: number): void {
    this.stunTime -= dt;
    if (this.hangT > 0) {
      this.hangT -= dt;
      if (this.hangT <= 0 || this.grounded) {
        this.hangT = 0;
        this.body.setGravityScale(this.gravityScale(), true);
      }
    }
    const breakable = this.stunKind === 'hit' || this.stunKind === 'shock' || this.stunKind === 'grabbed';
    if (breakable && this.stateTime > 0.06 && this.intent.press.dash > 0 && this.cooldown('recover') <= 0) {
      this.consume('dash');
      this.recover();
      return;
    }
    if (this.frozenBody) {
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    } else {
      this.applyFriction(dt, this.grounded ? 22 : 3);
    }
    if (this.stunTime <= 0) {
      this.frozenBody = false;
      this.hangT = 0;
      this.body.setGravityScale(1, true);
      this.setState('free');
    }
  }

  private updateRagdoll(dt: number): void {
    const t = this.stateTime;
    if (t > G.recover.minRagdollTime && this.intent.press.dash > 0 && this.cooldown('recover') <= 0) {
      this.consume('dash');
      this.recover();
      return;
    }
    const sp = this.vel.length();
    if ((t >= this.ragdollMin && this.grounded && sp < 4) || t > Math.max(G.ragdoll.max, this.ragdollMin + 0.4)) {
      this.getUp();
    }
  }

  // ------------------------------------------------------------------------
  // After physics step
  // ------------------------------------------------------------------------
  postStep(dt: number): void {
    if (!this.body.isEnabled()) return;
    const t = this.body.translation();
    this.pos.set(t.x, t.y, t.z);
    const lv = this.body.linvel();
    this.vel.set(lv.x, lv.y, lv.z);
    // Ground probe
    const ragdolling = this.state === 'ragdoll' || this.state === 'dead';
    const probe = ragdolling ? 1.2 : BODY_HALF_HEIGHT + 0.14;
    const hit = this.match.physics.castRay(this.pos, DOWN, probe + 0.5, SOLID_QUERY, this.body);
    this.wasGrounded = this.grounded;
    this.grounded = !!hit && hit.dist <= probe && this.vel.y < 2.5;
    if (hit) this.groundY = hit.point.y;
    if (this.grounded) this.lastGroundTime = this.match.time;
    if (!this.grounded) this.airVy = Math.min(this.airVy, this.vel.y);
    if (this.grounded && !this.wasGrounded) {
      if (this.airVy < -9 && this.state !== 'dead') {
        this.match.vfx.burst(this.pos.clone().setY(this.groundY + 0.05), { count: 8, color: 0xf0e6dc, speed: [2, 4], life: [0.3, 0.5], size: [0.2, 0.32], sizeEnd: 0.1, shape: 'puff', additive: false, flat: true });
        this.match.audio.play('land', { pos: this.pos, vol: clamp(-this.airVy / 25, 0.2, 1) });
      }
      // Spiked into the floor: bounce back up off a cracked crater.
      if ((this.state === 'ragdoll' || this.state === 'dead') && this.airVy < -G.groundImpact.minSpeed) {
        const sp = -this.airVy;
        const up = Math.min(G.groundImpact.maxBounce, sp * G.groundImpact.restitution);
        this.body.setLinvel({ x: lv.x * 0.55, y: up, z: lv.z * 0.55 }, true);
        this.vel.set(lv.x * 0.55, up, lv.z * 0.55);
        this.match.onGroundSlam(this, sp);
      }
      if (this.airVy < -6 && this.alive) this.rig.squash(Math.max(-7, this.airVy * 0.22));
      if (this.state === 'free' && !this.blocking && this.alive) {
        if (this.airVy < G.landing.roll && !this.hovering) {
          this.playClip('landRoll');
          this.match.vfx.shockwave(this.pos.clone().setY(this.groundY + 0.05), 0xf0e6dc, 2.2, 0.3, { opacity: 0.6 });
        } else if (this.airVy < G.landing.squash) this.playClip('land');
      }
      this.airVy = 0;
      this.airHits = 0;
      this.airCharges = 0;
      this.airJumps = 0;
      this.airDashes = 0;
      this.wallKicks = 0;
      this.def.onLand?.(this);
    }
    // Energy dome: nobody leaves the arena.
    this.keepInsideDome();
    // Ring-out (only reachable if something slips under the dome)
    if (this.pos.y < G.ko.ringOutY && this.alive) {
      this.match.combat.ringOut(this);
      return;
    }
    // Crashing through props
    const speed = this.vel.length();
    const launched = this.state === 'ragdoll' || this.state === 'dead' || (this.state === 'stun' && this.stunKind === 'hit');
    const charging = this.state === 'move' && !!this.move?.data.bulldoze;
    if ((launched || charging) && speed > G.propCrash.minSpeed) {
      const prop = this.match.props.hitTest(this.pos, 0.85);
      if (prop) {
        this.match.props.break(prop, this.pos, this.vel, speed * 0.8);
        if (!charging) {
          const k = G.propCrash.slowdown;
          this.body.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
          if (this.alive) this.match.combat.dot(this, G.propCrash.damage, this.lastAttacker, 'Crash', true);
        }
        this.match.onPropCrash(this, prop.worldCenter);
      }
    }
  }

  private keepInsideDome(): void {
    const D = G.dome;
    const depth = domeDepth(this.pos, D.pad);
    if (depth <= 0) return;
    const n = domeNormal(this.pos, _dn);
    this.pos.addScaledVector(n, -depth);
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, true);
    const vn = this.vel.dot(n);
    if (vn <= 0) return;
    const launched = this.state === 'ragdoll' || this.state === 'dead' || (this.state === 'stun' && this.stunKind === 'hit');
    this.vel.addScaledVector(n, -vn * (1 + (launched ? D.restitution : 0)));
    this.body.setLinvel({ x: this.vel.x, y: this.vel.y, z: this.vel.z }, true);
    if (vn > D.rippleSpeed) this.match.onDomeHit(this, vn, launched);
  }

  // ------------------------------------------------------------------------
  // Visual sync (render frame)
  // ------------------------------------------------------------------------
  syncVisual(dt: number): void {
    this.visual.position.copy(this.pos);
    if (this.state === 'ragdoll' || this.state === 'dead') {
      const r = this.body.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      this.visual.quaternion.copy(_q).multiply(_qy.setFromAxisAngle(Y, this.ragdollYaw));
    } else {
      _qy.setFromAxisAngle(Y, this.facing);
      if (this.tiltFrom) {
        this.tiltT += dt * 4;
        if (this.tiltT >= 1) this.tiltFrom = null;
        else {
          this.visual.quaternion.copy(this.tiltFrom).slerp(_qy, this.tiltT);
        }
      }
      if (!this.tiltFrom) this.visual.quaternion.copy(_qy);
      this.flightTilt(dt);
    }
    this.contact.place(this.pos.x, this.groundY, this.pos.z, Math.max(0, this.pos.y - BODY_HALF_HEIGHT - this.groundY), this.alive && !this.hidden && this.visual.visible);
    // Invulnerability blink after respawn
    if (this.hidden) {
      this.rig.root.visible = false;
    } else if (this.alive && this.invuln > 0 && this.state === 'free' && this.match.time < (this.kit.spawnedAt as number ?? -1) + 2) {
      this.rig.root.visible = Math.floor(this.match.time * 16) % 2 === 0;
    } else {
      this.rig.root.visible = true;
    }
    this.rig.motion.vx = this.vel.x;
    this.rig.motion.vy = this.vel.y;
    this.rig.motion.vz = this.vel.z;
    this.rig.motion.facing = this.facing;
    // Turn rate of the travel direction, for leaning into turns.
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp > 2.5 && dt > 0) {
      const heading = Math.atan2(this.vel.x, this.vel.z);
      const rate = wrapAngle(heading - this.prevHeading) / dt;
      this.turnRate += (rate - this.turnRate) * Math.min(1, dt * 10);
      this.prevHeading = heading;
    } else this.turnRate *= Math.max(0, 1 - dt * 8);
    let clip: AnimInput['clip'] = null;
    if (this.clip) {
      const ct = this.match.time - this.clip.start;
      if (ct < CLIP_DUR[this.clip.name] && this.state !== 'move' && this.state !== 'ragdoll' && this.state !== 'dead' && this.state !== 'stun') clip = { name: this.clip.name, t: ct };
      else if (ct >= CLIP_DUR[this.clip.name]) this.clip = null;
    }
    const frozenAnim = this.hitstop > 0 && this.state !== 'dead';
    // Hit-freeze shudder: whoever got hit vibrates in place while time stands still.
    if (frozenAnim && (this.state === 'stun' || this.state === 'ragdoll')) {
      const a = Math.min(0.06, 0.025 + this.hitstop * 0.35);
      this.visual.position.x += (Math.random() - 0.5) * a;
      this.visual.position.z += (Math.random() - 0.5) * a;
    }
    // Elemental streak behind dashes, lunging attacks and hard launches.
    const spd = this.vel.length();
    const fast = (this.state === 'dash' && this.dashKind !== 'slide') || (this.state === 'move' && !!this.move?.lunge && spd > 12) || (this.state === 'ragdoll' && spd > 17);
    this.trails.body.emitting = fast && this.alive && !this.hidden && this.cloak <= 0;
    if (!frozenAnim && dt > 0) {
      for (const t of [this.trails.handL, this.trails.handR, this.trails.footR, this.trails.body]) {
        if (t.emitting && Math.random() < dt * (t === this.trails.body ? 26 : 14)) elementTrailFx(this.match.vfx, t.head, this.def.element, this.vel);
      }
    }
    if (!frozenAnim) {
      const m = this.move;
      const ai: AnimInput = {
        state: this.state,
        stunKind: this.stunKind,
        speed: Math.hypot(this.vel.x, this.vel.z),
        sprinting: this.sprinting,
        flying: this.hovering && !!this.def.numbers.flight && this.flyAmt > 0.35 && this.state === 'free',
        grounded: this.grounded,
        vy: this.vel.y,
        blocking: this.blocking && this.state === 'free',
        hovering: this.hovering,
        stateTime: this.stateTime,
        move: m ? this.animMove(m) : null,
        clip,
        turn: this.turnRate,
        look: this.lookInput(),
        crouch: this.intent.descend && this.grounded && !this.def.numbers.flight,
        victory: this.victory,
      };
      this.anim.update(dt, ai);
    }
    this.visual.updateMatrixWorld(true);
    this.rig.update(frozenAnim ? 0 : dt);
  }

  private lookAt: Fighter | null = null;
  private lookT = 0;
  private readonly lookOut = { yaw: 0, pitch: 0 };
  /** Head / chest look-at: lock-on or AI target, else the nearest enemy close by (refreshed a few times a second). */
  private lookInput(): AnimInput['look'] {
    if (this.state !== 'free' && this.state !== 'move' && this.state !== 'dash') return null;
    if (this.match.time >= this.lookT) {
      this.lookT = this.match.time + 0.25;
      this.lookAt = this.match.combat.nearestEnemy(this, 14);
    }
    const lock = this.lockTarget && this.lockTarget.alive ? this.lockTarget : null;
    const it = this.intent.target && this.intent.target.alive && this.intent.target !== this ? this.intent.target : null;
    const t = lock ?? it ?? this.lookAt;
    if (!t || !t.alive || t.hidden) return null;
    const dx = t.pos.x - this.pos.x;
    const dz = t.pos.z - this.pos.z;
    const hd = Math.hypot(dx, dz);
    if (hd > 16 || hd < 0.3) return null;
    this.lookOut.yaw = wrapAngle(Math.atan2(dx, dz) - this.facing);
    this.lookOut.pitch = Math.atan2(t.pos.y - this.pos.y, Math.max(hd, 0.8));
    return this.lookOut;
  }

  /** 0..1 cruise intensity for camera effects (flight characters only). */
  get flightFx(): number {
    return this.def.numbers.flight && this.hovering ? this.flyAmt : 0;
  }

  /** Pitch the body along the flight path, bank into turns and lean while drifting. */
  private flightTilt(dt: number): void {
    const FL = this.def.numbers.flight;
    if (!FL) return;
    const flying = this.hovering && (this.state === 'free' || this.state === 'move');
    let pitch = 0;
    let bank = 0;
    let lean = 0;
    if (flying) {
      const hs = Math.hypot(this.vel.x, this.vel.z);
      // Cruise: nose follows the climb / dive angle (the flight pose is already horizontal).
      pitch = -Math.atan2(this.vel.y, Math.max(hs, 0.001)) * this.flyAmt;
      bank = clamp(-this.turnRate * 0.18, -0.7, 0.7) * Math.max(this.flyAmt, 0.35);
      // Hover: tip toward the drift direction relative to facing.
      const fwd = Math.sin(this.facing) * this.vel.x + Math.cos(this.facing) * this.vel.z;
      const side = Math.cos(this.facing) * this.vel.x - Math.sin(this.facing) * this.vel.z;
      lean = clamp(fwd * 0.03, -0.25, 0.3) * (1 - this.flyAmt);
      // Drifting toward the left (+x local) dips the left side.
      bank -= clamp(side * 0.035, -0.3, 0.3) * (1 - this.flyAmt);
    }
    const k = 1 - Math.exp(-dt * 6);
    this.flyPitch += (pitch - this.flyPitch) * k;
    this.flyBank += (bank - this.flyBank) * k;
    this.flyLean += (lean - this.flyLean) * k;
    const px = this.flyPitch + this.flyLean;
    if (Math.abs(px) + Math.abs(this.flyBank) < 1e-3) return;
    _qf.setFromEuler(_ef.set(px, 0, this.flyBank, 'YXZ'));
    this.visual.quaternion.multiply(_qf);
  }

  /** Animation input for the current move; scripted moves (grabs, ultimates) can override the segment. */
  private animMove(m: ActiveMove): AnimInput['move'] {
    const anim = (m.data.anim as AnimName | undefined) ?? m.def.anim;
    const ph = m.data.animPhase as ActiveMove['phase'] | undefined;
    if (ph) return { anim, phase: ph, progress: (m.data.animProgress as number | undefined) ?? 0, startup: m.startup, active: m.active, endlag: m.endlag };
    return { anim, phase: m.phase, progress: this.phaseProgress(m), t: m.t, startup: m.startup, active: m.active, endlag: m.endlag };
  }

  private phaseProgress(m: ActiveMove): number {
    if (m.phase === 'startup') return m.startup > 0 ? m.t / m.startup : 1;
    if (m.phase === 'active') return m.active > 0 ? (m.t - m.startup) / m.active : 1;
    return m.endlag > 0 ? (m.t - m.startup - m.active) / m.endlag : 1;
  }

  dispose(): void {
    this.match.scene.remove(this.visual);
    this.match.scene.remove(this.contact.mesh);
    this.contact.dispose();
    this.rig.dispose();
    for (const t of Object.values(this.trails)) this.match.vfx.removeTrail(t);
  }

  /** Utility for kits: unit direction toward the aim (with optional pitch). */
  aimVector(out = new THREE.Vector3(), usePitch = true): THREE.Vector3 {
    const pitch = usePitch ? clamp(this.intent.aimPitch, -0.5, 0.5) : 0;
    const cp = Math.cos(pitch);
    return out.set(Math.sin(this.facing) * cp, Math.sin(pitch), Math.cos(this.facing) * cp).normalize();
  }

  /** Mark this fighter as just spawned (for blink effect). */
  markSpawned(): void {
    this.kit.spawnedAt = this.match.time;
  }

  wrapFacing(): void {
    this.facing = wrapAngle(this.facing);
  }
}
