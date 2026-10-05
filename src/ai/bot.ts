import * as THREE from 'three';
import { AI_DIFFICULTY, type Difficulty } from '../config/characters';
import { ARENA_RADIUS } from '../world/arena';
import { chance, clamp, rand, yawOf, wrapAngle } from '../core/math';
import type { Controller, Fighter } from '../combat/fighter';
import type { ActiveMove, MoveDef } from '../combat/types';
import type { Projectile } from '../combat/projectiles';

type Params = (typeof AI_DIFFICULTY)[Difficulty];

interface Planned {
  at: number;
  act: 'block' | 'counter' | 'dodge';
  dur: number;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
/** Bots can still sense a vanished (Veil) enemy this close. */
const SENSE_HIDDEN = 4.5;

/** AI opponent. Thinks in neutral (spacing), offense (M1 + skills) and defense (block/counter/dodge). */
export class BotController implements Controller {
  readonly p: Params;
  private target: Fighter | null = null;
  private retargetT = 0;
  private decideT = 0;
  private strafe = 1;
  private strafeT = 0;
  private blockT = 0;
  private plans: Planned[] = [];
  private seenMoves = new WeakSet<ActiveMove>();
  private seenProj = new WeakSet<Projectile>();
  private recoverAt: number | null = null;
  private comboing = false;
  private comboDropped = false;
  private m1T = 0;
  private aimNoise = 0;
  private aimNoiseT = 0;
  private time = 0;
  private jumpT = rand(2, 6);
  /** Optional cap on aggression (training dummy). */
  passive = false;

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
      else if (pl.act === 'counter' && f.cooldown('special') <= 0) I.press.special = 0.15;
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

    // M1 pressure when in range
    if (dist < 2.7 && Math.abs(_v.y) < 1.8 && t.state !== 'getup' && t.invuln <= 0) {
      if (!this.comboing) {
        this.comboing = chance(this.p.aggression + 0.2);
        this.comboDropped = false;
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
    this.edgeGuard(f);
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
      if (ai.kind === 'self') return;
      let w = ai.weight ?? 1;
      if (ai.kind === 'mobility') {
        if (dist > 9) w *= 1.5;
        else if (f.health < 35 && dist < 4) w *= 1.2;
        else return;
      } else if (dist < ai.min || dist > ai.max) return;
      if (t.state === 'ragdoll' && ai.kind === 'trap') w *= 0.3;
      if (t.state === 'ragdoll' && ai.kind === 'melee') w *= 1.5;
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
    const counterBeats = f.def.special.counter?.beats ?? [];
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
      if (fwd.dot(_w) < 0.5 && m.def.type !== 'ZONE' && m.def.type !== 'BLAST') continue;
      this.seenMoves.add(m);
      this.respond(f, m.def.type, m.startup - m.t);
      void counterBeats;
    }
    for (const pr of f.match.projectiles.list) {
      if (pr.owner === f || !pr.alive || this.seenProj.has(pr)) continue;
      _w.subVectors(f.pos, pr.pos);
      const d = _w.length();
      if (d > 14) continue;
      if (pr.vel.dot(_w) <= 0) continue;
      this.seenProj.add(pr);
      this.respond(f, pr.spec.type, d / Math.max(1, pr.vel.length()));
    }
  }

  private respond(f: Fighter, type: MoveDef['type'], timeToHit: number): void {
    const reaction = this.p.reaction * rand(0.8, 1.3);
    const at = this.time + reaction;
    const beats = f.def.special.counter?.beats ?? [];
    if (beats.includes(type) && f.cooldown('special') <= 0 && chance(this.p.counterChance)) {
      // Time the stance so its active window covers the hit.
      const ideal = this.time + Math.max(0, timeToHit - 0.12);
      this.plans.push({ at: Math.max(at, ideal), act: 'counter', dur: 0 });
      return;
    }
    if (type !== 'ZONE' && chance(this.p.blockChance)) {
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
