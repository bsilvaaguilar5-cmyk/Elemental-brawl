import * as THREE from 'three';
import { AI_DIFFICULTY, type Difficulty } from '../config/characters';
import { ARENA_RADIUS } from '../world/arena';
import { chance, clamp, rand, yawOf, wrapAngle } from '../core/math';
import type { Controller, Fighter } from '../combat/fighter';
import type { ActiveMove, MoveDef } from '../combat/types';

type Params = (typeof AI_DIFFICULTY)[Difficulty];

interface Planned {
  at: number;
  act: 'block' | 'counter' | 'dodge' | 'shield';
  dur: number;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _u = new THREE.Vector3();
/** Bots can still sense a vanished (Veil) enemy this close. */
const SENSE_HIDDEN = 4.5;

/** AI opponent. Thinks in neutral (spacing), offense (M1 + skills) and defense (block/counter/dodge). */
export class BotController implements Controller {
  readonly p: Params;
  private target: Fighter | null = null;
  private retargetT = 0;
  private hazardT = 0;
  private fleeT = 0;
  private fleeDir = new THREE.Vector3();
  private decideT = 0;
  private strafe = 1;
  private strafeT = 0;
  private blockT = 0;
  private plans: Planned[] = [];
  private seenMoves = new WeakSet<ActiveMove>();
  private stunEscapeAt: number | null = null;
  private recoverAt: number | null = null;
  private comboing = false;
  /** How this bot plans to end its current M1 string. */
  private finisher: 'neutral' | 'uppercut' | 'downslam' | 'heavy' = 'neutral';
  private comboDropped = false;
  private m1T = 0;
  private aimNoise = 0;
  private aimNoiseT = 0;
  private time = 0;
  private jumpT = rand(2, 6);
  /** Optional cap on aggression (training dummy). */
  passive = false;
  /** Combo window being considered, whether to take it, and when. */
  private comboFrom: string | null = null;
  private comboGo = false;
  private comboAt = 0;
  private launchSeen = -1;
  private diveAt = -1;
  /** Air routes: when to Sky Chase (jump), when to throw the Rising Knee heavy out of a dash, how to end an air string. */
  private chaseAt = -1;
  private kneeAt = -1;
  private airFinisher: 'spike' | 'launch' = 'spike';
  private airStringSeen = false;

  constructor(readonly difficulty: Difficulty) {
    this.p = AI_DIFFICULTY[difficulty];
  }

  update(f: Fighter, dt: number): void {
    this.time += dt;
    const I = f.intent;
    I.move.set(0, 0);
    I.block = false;
    I.sprint = false;
    I.jumpHeld = false;
    I.m1Held = false;
    I.descend = false;

    // ---- Ragdolled: decide whether and when to Recover -------------------
    if (f.state === 'ragdoll') {
      if (this.recoverAt === null) {
        this.recoverAt = chance(this.p.recoverChance) ? this.time + this.p.reaction * rand(0.9, 1.6) + 0.15 : -1;
      }
      if (this.recoverAt > 0 && this.time >= this.recoverAt && f.cooldown('recover') <= 0) {
        I.m1Held = chance(0.7);
        I.press.dash = 0.2;
        I.target = this.target;
        this.recoverAt = -1;
      }
      return;
    }
    this.recoverAt = null;
    if (!f.alive) return;

    // ---- Caught in a combo or grab: maybe burn the Evasive ----------------
    if (f.state === 'stun' && (f.stunKind === 'hit' || f.stunKind === 'grabbed' || f.stunKind === 'shock')) {
      if (this.stunEscapeAt === null) {
        const pressure = f.stunKind === 'grabbed' ? 1.4 : f.juggle >= 2 ? 1 : 0.25;
        this.stunEscapeAt = chance(this.p.recoverChance * pressure * 0.6) ? this.time + this.p.reaction * rand(0.6, 1.2) : -1;
      }
      if (this.stunEscapeAt > 0 && this.time >= this.stunEscapeAt && f.cooldown('recover') <= 0) {
        I.press.dash = 0.2;
        this.stunEscapeAt = -1;
      }
      return;
    }
    this.stunEscapeAt = null;

    // ---- Target selection -------------------------------------------------
    this.retargetT -= dt;
    if (this.retargetT <= 0 || !this.target || !this.target.alive || (this.target.hidden && this.target.pos.distanceTo(f.pos) > SENSE_HIDDEN)) {
      this.retargetT = rand(1, 2);
      this.target = this.pickTarget(f);
    }
    const t = this.target;
    I.target = t;
    if (!t) {
      this.moveToward(f, _v.set(0, 0, 0), 0.5);
      return;
    }
    _v.subVectors(t.pos, f.pos);
    const dist = Math.hypot(_v.x, _v.z);
    // Imperfect aim on lower difficulties.
    this.aimNoiseT -= dt;
    if (this.aimNoiseT <= 0) {
      this.aimNoiseT = rand(0.3, 0.8);
      this.aimNoise = rand(-1, 1) * this.p.aimError * (dist > 4 ? 1 : 0.3);
    }
    I.aimYaw = wrapAngle(yawOf(_v.x, _v.z) + this.aimNoise);
    I.aimPitch = clamp(Math.atan2(t.pos.y - f.pos.y, dist), -0.5, 0.5);

    // ---- Defense -----------------------------------------------------------
    this.scanThreats(f);
    for (let i = this.plans.length - 1; i >= 0; i--) {
      const pl = this.plans[i];
      if (this.time < pl.at) continue;
      this.plans.splice(i, 1);
      if (f.state !== 'free') continue;
      if (pl.act === 'block') this.blockT = pl.dur;
      else if (pl.act === 'counter') {
        const slot = counterSlot(f);
        if (slot >= 0 && f.cooldown(`skill${slot + 1}`) <= 0) I.press[`skill${slot + 1}` as 'skill1'] = 0.15;
      } else if (pl.act === 'shield') {
        const slot = shieldSlot(f);
        if (slot >= 0 && f.cooldown(`skill${slot + 1}`) <= 0) I.press[`skill${slot + 1}` as 'skill1'] = 0.15;
      }
      else if (pl.act === 'dodge' && f.cooldown('dash') <= 0) {
        const side = chance(0.5) ? 1 : -1;
        const dir = _w.set(_v.z * side, 0, -_v.x * side).normalize();
        if (!this.safeDir(f, dir, 6)) dir.negate();
        I.move.set(dir.x, dir.z);
        I.press.dash = 0.15;
      }
    }
    if (this.blockT > 0) {
      this.blockT -= dt;
      I.block = true;
      this.edgeGuard(f);
      return;
    }

    if (this.passive) return;

    // ---- Offense & neutral -------------------------------------------------
    const pref = f.def.ai.preferredRange;
    this.decideT -= dt;
    const canAct = f.state === 'free';
    if (canAct && this.decideT <= 0) {
      this.decideT = rand(0.18, 0.45) / (0.5 + this.p.aggression);
      this.decide(f, t, dist);
    }

    // Blockers get grabbed or guard-broken.
    if (canAct && dist < 2.4 && Math.abs(_v.y) < 1.5 && t.invuln <= 0 && t.blocking) {
      if (f.grounded && f.cooldown('grab') <= 0 && chance(dt * 6 * this.p.aggression)) I.press.grab = 0.15;
      else if (f.cooldown('heavy') <= 0 && chance(dt * 4 * this.p.aggression)) I.press.heavy = 0.15;
    }
    // Neutral mix-up: the odd raw grab or heavy at close range.
    if (canAct && dist < 2.2 && t.state === 'free' && t.invuln <= 0 && chance(dt * 0.9 * this.p.aggression)) {
      if (f.grounded && f.cooldown('grab') <= 0 && chance(0.6)) I.press.grab = 0.15;
      else if (f.cooldown('heavy') <= 0) I.press.heavy = 0.15;
    }
    // Air combo: chase a launched target with a (double) jump.
    if (t.state === 'stun' && !t.grounded && t.pos.y > f.pos.y + 1.2 && dist < 3.5 && f.airJumps < 1 && (f.state === 'free' || f.state === 'move')) {
      if (f.state === 'free') I.press.jump = 0.15;
      I.m1Held = true;
    }

    // Air string: both airborne with the target juggled — mash basic hits (they home in),
    // end with a Meteor Spike or (sometimes) a Sky Launch, or hammer them down from above.
    const juggled = !t.grounded && (t.state === 'stun' || t.state === 'ragdoll') && t.invuln <= 0;
    const airString = !f.grounded && !f.def.numbers.flight && juggled && dist < 5 && (f.state === 'free' || f.state === 'move');
    if (airString) {
      if (!this.airStringSeen) {
        this.airStringSeen = true;
        this.airFinisher = chance(0.25 * this.p.techRate) ? 'launch' : 'spike';
      }
      const third = f.move?.def.isM1 && f.move.def.m1Index === 2;
      if ((third || f.m1Index === 3) && this.airFinisher === 'launch') I.jumpHeld = true;
      this.m1T -= dt;
      if (this.m1T <= 0) {
        this.m1T = rand(0.08, 0.15);
        I.press.m1 = 0.15;
      }
      if (f.pos.y > t.pos.y + 0.8 && f.cooldown('heavy') <= 0 && f.m1Index === 0 && chance(dt * 1.5 * this.p.techRate)) I.press.heavy = 0.15;
    } else if (f.grounded) this.airStringSeen = false;
    // Dash-in Rising Knee: dash at a standing target and launch out of it.
    if (canAct && f.grounded && dist > 3.5 && dist < 7 && t.state === 'free' && t.grounded && !t.blocking && f.cooldown('dash') <= 0 && f.cooldown('heavy') <= 0 && chance(dt * 0.35 * this.p.techRate) && this.safeDir(f, _w.set(_v.x, 0, _v.z).normalize(), 6)) {
      I.move.set(_w.x, _w.z);
      I.press.dash = 0.15;
      this.kneeAt = this.time + rand(0.08, 0.14);
    }
    if (this.kneeAt > 0 && this.time >= this.kneeAt) {
      I.press.heavy = 0.15;
      this.kneeAt = -1;
    }

    // M1 pressure when in range
    if (!airString && dist < 2.7 && Math.abs(_v.y) < 1.8 && t.state !== 'getup' && t.invuln <= 0) {
      if (!this.comboing) {
        this.comboing = chance(this.p.aggression + 0.2);
        this.comboDropped = false;
        const r = Math.random();
        const aerial = f.def.ai.style === 'aerial' || f.def.ai.style === 'speed';
        this.finisher = r < (aerial ? 0.4 : 0.22) ? 'uppercut' : r < 0.45 ? 'downslam' : r < 0.6 ? 'heavy' : 'neutral';
      }
      // Steer the finisher: hold jump for the uppercut, crouch for the downslam,
      // or cancel the third hit into a heavy.
      const third = f.move?.def.isM1 && f.move.def.m1Index === 2;
      if (third || f.m1Index === 3) {
        if (this.finisher === 'uppercut') I.jumpHeld = true;
        else if (this.finisher === 'downslam' && f.grounded) I.descend = true;
        else if (this.finisher === 'heavy' && third && f.move!.connected && f.cooldown('heavy') <= 0) I.press.heavy = 0.15;
      }
      if (this.comboing && !this.comboDropped) {
        this.m1T -= dt;
        if (this.m1T <= 0) {
          this.m1T = rand(0.1, 0.18);
          I.press.m1 = 0.15;
          if (chance(this.p.comboDrop * 0.4)) this.comboDropped = true;
        }
      }
    } else {
      this.comboing = false;
    }

    // Movement: approach / keep spacing / strafe
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeT = rand(0.8, 2.2);
      this.strafe = chance(0.5) ? 1 : -1;
    }
    const dirTo = _w.set(_v.x, 0, _v.z).normalize();
    const side = new THREE.Vector3(dirTo.z * this.strafe, 0, -dirTo.x * this.strafe);
    const move = new THREE.Vector3();
    if (dist > pref + 1.2) {
      move.copy(dirTo);
      if (dist > 10) I.sprint = true;
      move.addScaledVector(side, 0.25);
    } else if (dist < pref - 1.5 && pref > 4) {
      move.copy(dirTo).negate().addScaledVector(side, 0.5);
    } else {
      move.copy(side).addScaledVector(dirTo, dist > 2 ? 0.4 : 0);
    }
    move.normalize();
    I.move.set(move.x, move.z);

    // Objectives: stand on the hill (unless brawling right now), and grab items close by.
    const obj = f.match.mode.objective?.(f);
    let goal: THREE.Vector3 | null = null;
    if (obj && Math.hypot(f.pos.x - obj.pos.x, f.pos.z - obj.pos.z) > obj.radius * 0.6 && dist > 2.6) goal = obj.pos;
    else if (f.match.items.enabled && dist > 4) goal = f.match.items.nearestFor(f, 9);
    if (goal) {
      const g = _u.set(goal.x - f.pos.x, 0, goal.z - f.pos.z);
      const gd = g.length();
      if (gd > 0.4) {
        g.divideScalar(gd);
        I.move.set(g.x, g.z);
        if (gd > 6) I.sprint = true;
      }
    }

    // Step out of telegraphed stage hazards (vents, icicles, lightning).
    this.hazardT -= dt;
    if (this.hazardT <= 0) {
      this.hazardT = this.p.reaction;
      if (f.match.hazards.danger(f.pos, this.fleeDir) && chance(this.p.hazardSense)) this.fleeT = 0.6;
    }
    if (this.fleeT > 0) {
      this.fleeT -= dt;
      I.move.set(this.fleeDir.x, this.fleeDir.z);
      I.sprint = true;
    }

    // Close the gap with a dash sometimes
    if (canAct && dist > 6 && dist < 13 && f.cooldown('dash') <= 0 && chance(dt * this.p.aggression * 0.8) && this.safeDir(f, dirTo, 6)) {
      I.press.dash = 0.15;
    }
    // Occasional hops
    this.jumpT -= dt;
    if (this.jumpT <= 0) {
      this.jumpT = rand(3, 8);
      if (dist < 6) I.press.jump = 0.15;
    }
    // Hover characters hold jump while awakened
    const flyer = !!f.def.numbers.flight || (f.awakened && !!f.def.awakening.hover);
    if (flyer && t.pos.y > f.pos.y + 0.5) I.jumpHeld = true;
    if (f.def.numbers.flight && f.hovering && t.pos.y < f.pos.y - 1.5) I.descend = true;
    this.combosAndTech(f, t, dist, dt);
    this.edgeGuard(f);
  }

  /** Skill combinations, pursuit dashes and dive kicks. */
  private combosAndTech(f: Fighter, t: Fighter, dist: number, dt: number): void {
    const I = f.intent;
    // Chain a skill into its combo partner while the window is open.
    const from = f.comboFrom;
    if (from !== this.comboFrom) {
      this.comboFrom = from;
      this.comboGo = !!from && chance(this.p.comboRate);
      this.comboAt = this.time + rand(0.04, 0.22);
    }
    if (from && this.comboGo && this.time >= this.comboAt && (f.state === 'free' || f.state === 'move')) {
      for (let i = 0; i < 4; i++) {
        const c = f.comboFor(i);
        if (!c || f.cooldown(`skill${i + 1}`) > 0) continue;
        const ai = c.move.ai;
        if (ai && ai.kind !== 'self' && ai.kind !== 'mobility' && (dist < ai.min - 0.5 || dist > ai.max + 2)) continue;
        I.press[`skill${i + 1}` as 'skill1'] = 0.2;
        this.comboGo = false;
        break;
      }
    }
    // After a launch: leap after them (Sky Chase) when they're above, else pursuit-dash.
    const L = f.launched;
    if (L && L.at !== this.launchSeen && f.match.time - L.at > 0.12) {
      this.launchSeen = L.at;
      const up = L.target.pos.y - f.pos.y;
      if (L.target.alive && chance(this.p.techRate)) {
        if (up > 1 && !f.def.numbers.flight && chance(0.65)) this.chaseAt = this.time + rand(0.04, 0.16);
        else if (f.cooldown('dash') <= 0) {
          const d = _w.subVectors(L.target.pos, f.pos).setY(0).normalize();
          I.move.set(d.x, d.z);
          I.press.dash = 0.15;
        }
      }
    }
    if (this.chaseAt > 0 && this.time >= this.chaseAt) {
      I.press.jump = 0.15;
      this.chaseAt = -1;
    }
    // Dive kick: from above, air dash at the target and kick out of it.
    if (this.diveAt > 0 && this.time >= this.diveAt) {
      I.press.m1 = 0.15;
      this.diveAt = -1;
    }
    if (!f.grounded && f.state === 'free' && f.airDashes === 0 && !f.def.numbers.flight && f.pos.y - t.pos.y > 1.2 && dist > 2 && dist < 8 && chance(dt * 1.5 * this.p.techRate)) {
      const d = _w.subVectors(t.pos, f.pos).setY(0).normalize();
      I.move.set(d.x, d.z);
      I.press.dash = 0.15;
      this.diveAt = this.time + 0.08;
    }
  }

  private pickTarget(f: Fighter): Fighter | null {
    let best: Fighter | null = null;
    let bestScore = Infinity;
    for (const e of f.enemies()) {
      if (e.hidden && e.pos.distanceTo(f.pos) > SENSE_HIDDEN) continue;
      const d = e.pos.distanceTo(f.pos);
      let score = d + e.health * 0.06;
      if (e === this.target) score -= 3;
      if (e.invuln > 0.5) score += 6;
      score += rand(0, 2);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private decide(f: Fighter, t: Fighter, dist: number): void {
    const I = f.intent;
    // Awakening & ultimate
    if (!f.awakened && f.meter >= 100 && dist < 9 && chance(this.p.awakenUse)) {
      I.press.awaken = 0.2;
      return;
    }
    if (f.awakened && !f.ultimateUsed) {
      const u = f.def.ultimate.ai;
      if (u && dist >= u.min && dist <= u.max && chance(0.35 * this.p.awakenUse)) {
        I.press.awaken = 0.2;
        return;
      }
    }
    if (!chance(this.p.skillRate)) return;
    // Weighted pick among usable skills
    const options: { i: number; w: number }[] = [];
    f.def.skills.forEach((s: MoveDef, i) => {
      const ai = s.ai;
      if (!ai || f.cooldown(`skill${i + 1}`) > 0) return;
      if (!f.grounded && !s.canAir) return;
      // Self buffs and barriers: mostly reactive (see respond), sometimes proactive up close.
      if (ai.kind === 'self' && (dist > ai.max || !chance(0.25))) return;
      let w = ai.weight ?? 1;
      if (ai.kind === 'mobility') {
        if (dist > 9) w *= 1.5;
        else if (f.health < 35 && dist < 4) w *= 1.2;
        else return;
      } else if (ai.kind !== 'self' && (dist < ai.min || dist > ai.max)) return;
      if (s.counter) return;
      if (ai.needsGround && !f.grounded) return;
      if (t.state === 'ragdoll' && ai.kind === 'melee') w *= 1.5;
      if (t.blocking && s.type === 'GRAB') w *= 2.5;
      if (t.state === 'stun' && (s.type === 'LAUNCHER' || s.type === 'FLURRY')) w *= 1.8;
      if (t.invuln > 0) return;
      options.push({ i, w });
    });
    if (!options.length) return;
    const total = options.reduce((a, o) => a + o.w, 0);
    let r = Math.random() * total;
    for (const o of options) {
      r -= o.w;
      if (r <= 0) {
        const key = `skill${o.i + 1}` as 'skill1';
        I.press[key] = 0.2;
        if (f.def.skills[o.i].ai?.kind === 'mobility') {
          const d = _w.subVectors(t.pos, f.pos).setY(0).normalize();
          if (f.health < 35 && dist < 4) d.negate();
          I.move.set(d.x, d.z);
        }
        return;
      }
    }
  }

  /** Look for incoming attacks and plan a reaction after a human-like delay. */
  private scanThreats(f: Fighter): void {
    if (f.state !== 'free' && f.state !== 'move') return;
    for (const e of f.enemies()) {
      const m = e.move;
      if (!m || m.phase === 'endlag' || this.seenMoves.has(m)) continue;
      const d = e.pos.distanceTo(f.pos);
      const ai = m.def.ai;
      const reach = m.def.isM1 ? 3.2 : ai ? ai.max + 1 : 6;
      if (d > reach) continue;
      // Is it aimed at us?
      _w.subVectors(f.pos, e.pos).setY(0).normalize();
      const fwd = e.forward(new THREE.Vector3());
      if (fwd.dot(_w) < 0.5) continue;
      this.seenMoves.add(m);
      this.respond(f, m.def.type, m.startup - m.t);
    }
  }

  private respond(f: Fighter, type: MoveDef['type'], timeToHit: number): void {
    const reaction = this.p.reaction * rand(0.8, 1.3);
    const at = this.time + reaction;
    const slot = counterSlot(f);
    const beats = slot >= 0 ? f.def.skills[slot].counter!.beats : [];
    if (beats.includes(type) && f.cooldown(`skill${slot + 1}`) <= 0 && chance(this.p.counterChance)) {
      // Time the stance so its active window covers the hit.
      const ideal = this.time + Math.max(0, timeToHit - 0.12);
      this.plans.push({ at: Math.max(at, ideal), act: 'counter', dur: 0 });
      return;
    }
    // Barriers (absorb, armor, reflect) soak the hit instead of blocking it.
    const sh = shieldSlot(f);
    if (sh >= 0 && type !== 'GRAB' && f.cooldown(`skill${sh + 1}`) <= 0 && chance(this.p.counterChance * 1.3)) {
      this.plans.push({ at: Math.max(at, this.time + Math.max(0, timeToHit - 0.2)), act: 'shield', dur: 0 });
      return;
    }
    // Grabs go through blocks, so step out of them instead.
    if (type !== 'GRAB' && chance(this.p.blockChance)) {
      this.plans.push({ at, act: 'block', dur: rand(0.35, 0.7) });
      return;
    }
    if (chance(this.p.dodgeChance)) this.plans.push({ at, act: 'dodge', dur: 0 });
  }

  private safeDir(f: Fighter, dir: THREE.Vector3, dist: number): boolean {
    const x = f.pos.x + dir.x * dist;
    const z = f.pos.z + dir.z * dist;
    return Math.hypot(x, z) < ARENA_RADIUS - 2.5;
  }

  /** Steer away from the edge so bots don't walk off the arena. */
  private edgeGuard(f: Fighter): void {
    const I = f.intent;
    const r = Math.hypot(f.pos.x, f.pos.z);
    const danger = ARENA_RADIUS - 4;
    if (r > danger) {
      const k = clamp((r - danger) / 3, 0, 1);
      const inx = -f.pos.x / r;
      const inz = -f.pos.z / r;
      const outward = I.move.x * -inx + I.move.y * -inz;
      if (outward > 0) {
        I.move.x += inx * (outward + k);
        I.move.y += inz * (outward + k);
      } else {
        I.move.x += inx * k;
        I.move.y += inz * k;
      }
      const l = Math.hypot(I.move.x, I.move.y);
      if (l > 1) I.move.multiplyScalar(1 / l);
      // Never dash outward near the edge
      if (I.press.dash > 0 && I.move.x * inx + I.move.y * inz < 0) I.press.dash = 0;
    }
  }

  private moveToward(f: Fighter, p: THREE.Vector3, speed: number): void {
    const d = _w.subVectors(p, f.pos).setY(0);
    if (d.length() < 1) return;
    d.normalize().multiplyScalar(speed);
    f.intent.move.set(d.x, d.z);
    f.intent.aimYaw = yawOf(d.x, d.z);
  }
}

/** Index of the character's barrier skill (absorb, armor, reflect), or -1. */
function shieldSlot(f: Fighter): number {
  return f.def.skills.findIndex((s) => s.type === 'SHIELD' && s.ai?.kind === 'self');
}

/** Index of the character's counter skill, or -1. */
function counterSlot(f: Fighter): number {
  return f.def.skills.findIndex((s) => !!s.counter);
}

export type DummyMode = 'idle' | 'block' | 'attack';

/** Training dummy: stands still, blocks, or fights back like a medium bot. */
export class DummyController implements Controller {
  private bot = new BotController('medium');
  constructor(public mode: DummyMode) {}
  update(f: Fighter, dt: number): void {
    const I = f.intent;
    const player = f.match.player;
    if (this.mode === 'attack') {
      this.bot.update(f, dt);
      return;
    }
    I.move.set(0, 0);
    I.sprint = false;
    I.m1Held = false;
    I.jumpHeld = false;
    for (const k in I.press) I.press[k as keyof typeof I.press] = 0;
    if (player) {
      I.aimYaw = yawOf(player.pos.x - f.pos.x, player.pos.z - f.pos.z);
      I.target = player;
    }
    I.block = this.mode === 'block';
  }
}
