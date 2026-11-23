import * as THREE from 'three';
import { GLOBAL as G } from '../config/characters';
import { ELEMENT_COLORS, impactFx, elementDecal } from '../render/vfx';
import { clamp, forwardFromYaw, rand } from '../core/math';
import type { Fighter } from './fighter';
import type { HitResult, HitSpec, ReactionId, StatusId } from './types';
import type { Match } from '../game/match';

const _g = new THREE.Vector3();
const _d = new THREE.Vector3();
const _v = new THREE.Vector3();
const _f = new THREE.Vector3();

export const REACTION_INFO: Record<ReactionId, { label: string; color: number }> = {
  conduct: { label: 'CONDUCT!', color: 0xffe94a },
  thaw: { label: 'THAW!', color: 0xff9a5a },
  flare: { label: 'FLARE!', color: 0xff6a2a },
  shatter: { label: 'SHATTER!', color: 0xc8a070 },
};

export class CombatSystem {
  constructor(private match: Match) {}

  nearestEnemy(f: Fighter, maxDist: number): Fighter | null {
    let best: Fighter | null = null;
    let bd = maxDist;
    for (const e of this.match.fighters) {
      if (e === f || !e.alive || e.hidden || f.isAlly(e)) continue;
      const d = e.pos.distanceTo(f.pos);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  /** Enemy best lined up with the fighter's aim, for soft aim assist. */
  aimTarget(f: Fighter, range: number, maxAngle: number): Fighter | null {
    const lock = f.intent.target;
    if (lock && lock.alive && !lock.hidden && !f.isAlly(lock) && lock.pos.distanceTo(f.pos) <= range) return lock;
    forwardFromYaw(f.intent.aimYaw, _f);
    let best: Fighter | null = null;
    let bestScore = Infinity;
    for (const e of this.match.fighters) {
      if (e === f || !e.alive || e.hidden || f.isAlly(e)) continue;
      _d.subVectors(e.pos, f.pos);
      const dist = _d.length();
      if (dist > range) continue;
      _d.y = 0;
      const hd = _d.length();
      if (hd < 1e-3) return e;
      const ang = Math.acos(clamp(_d.dot(_f) / hd, -1, 1));
      if (ang > maxAngle) continue;
      const score = ang * 6 + dist * 0.15;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private canHit(tgt: Fighter): boolean {
    if (!tgt.alive) return false;
    if (tgt.invuln > 0 || tgt.state === 'getup') return false;
    if (tgt.state === 'ragdoll' && tgt.juggle >= G.ragdoll.juggleLimit) return false;
    return true;
  }

  /** Raw damage application. Returns true if it was lethal. */
  private damage(tgt: Fighter, amount: number, att: Fighter | null, color: number, heavy: boolean): boolean {
    if (tgt.hasBuff('aegis')) amount *= 0.5;
    amount = Math.round(amount * 10) / 10;
    if (amount <= 0) return false;
    tgt.health -= amount;
    tgt.stats.taken += amount;
    if (att && att !== tgt) {
      att.stats.damage += amount;
      att.combo.hits++;
      att.combo.damage += amount;
      att.combo.timer = 1.5;
      att.stats.maxCombo = Math.max(att.stats.maxCombo, att.combo.hits);
    }
    tgt.rig.flash(heavy ? 0.16 : 0.1);
    this.match.hud.damageNumber(tgt, amount, color, heavy);
    if (tgt.isDummy && tgt.health < 1) tgt.health = tgt.maxHealth;
    return tgt.health <= 0;
  }

  /** Damage over time / environmental damage (no knockback). */
  dot(tgt: Fighter, amount: number, source: Fighter | null, name: string, silent = false): void {
    if (!tgt.alive || tgt.invuln > 0) return;
    const color = name === 'Burn' ? 0xff8a3a : 0xdddddd;
    const lethal = this.damage(tgt, amount, source, color, false);
    if (source && source !== tgt) {
      source.gainMeter(amount * G.awakening.dealtGain * 0.5);
      tgt.gainMeter(amount * G.awakening.takenGain * 0.5);
    }
    if (!silent) tgt.rig.flash(0.05);
    if (lethal) {
      const credit = this.creditFor(tgt, source);
      this.kill(tgt, credit, name, _v.set(rand(-3, 3), 8, rand(-3, 3)));
    }
  }

  private creditFor(tgt: Fighter, source: Fighter | null): Fighter | null {
    if (source && source !== tgt) return source;
    if (tgt.lastAttacker && this.match.time - tgt.lastAttackTime <= G.ko.creditWindow) return tgt.lastAttacker;
    return null;
  }

  /**
   * A stage hazard hits a fighter: unblockable, no attacker (a KO is credited
   * to whoever hit them last). Returns false if they could not be hit.
   */
  hazardHit(tgt: Fighter, o: { name: string; damage: number; from: THREE.Vector3; knockback: number; lift: number; color: number; status?: StatusId; statusTime?: number; stacks?: number }): boolean {
    if (!this.canHit(tgt)) return false;
    const lethal = this.damage(tgt, o.damage, null, o.color, true);
    const d = _d.subVectors(tgt.pos, o.from).setY(0);
    if (d.lengthSq() < 1e-4) d.set(rand(-1, 1), 0, rand(-1, 1));
    d.normalize();
    const vel = new THREE.Vector3(d.x * o.knockback, o.lift, d.z * o.knockback);
    if (lethal) {
      this.kill(tgt, this.creditFor(tgt, null), o.name, vel.setY(Math.max(vel.y, 9)));
      return true;
    }
    if (o.status) tgt.addStatus(o.status, o.statusTime ?? G.status[o.status].duration, null, o.stacks ?? 1);
    if (o.lift >= 10 || tgt.state === 'ragdoll') tgt.enterRagdoll(vel, 0.8);
    else {
      tgt.stun('hit', 0.45);
      tgt.setVel(vel);
    }
    tgt.rig.flinch(0, 0.4, 0.8);
    tgt.rig.squash(-1.2);
    this.match.rumble(tgt, 0.7, 0.8, 200);
    return true;
  }

  ringOut(f: Fighter): void {
    if (!f.alive) return;
    const credit = this.creditFor(f, null);
    f.health = 0;
    f.alive = false;
    f.cancelMove();
    if (f.awakened) f.endAwakening();
    f.statuses.clear();
    f.visual.visible = false;
    f.body.setEnabled(false);
    f.state = 'dead';
    this.match.vfx.burst(f.pos.clone().setY(Math.max(f.pos.y, -10)), { count: 30, color: ELEMENT_COLORS[f.def.element].light, speed: [3, 8], up: 4, life: [0.5, 1], size: [0.1, 0.2], shape: 'spark' });
    this.match.onKO(f, credit, 'Ring Out', true);
  }

  private kill(victim: Fighter, killer: Fighter | null, moveName: string, launch: THREE.Vector3): void {
    if (!victim.alive) return;
    victim.die(launch);
    this.match.onKO(victim, killer, moveName, false);
  }

  /** Main hit resolution: counters, blocking, armor, reactions, knockback. */
  applyHit(att: Fighter, tgt: Fighter, spec: HitSpec, srcPos?: THREE.Vector3): HitResult {
    if (tgt === att || !this.canHit(tgt) || att.isAlly(tgt)) return 'ignored';
    const m = this.match;
    const src = srcPos ?? att.pos;
    _d.subVectors(tgt.pos, src).setY(0);
    if (_d.lengthSq() < 1e-4) att.forward(_d);
    _d.normalize();
    const dir = spec.dir ? spec.dir.clone().setY(0).normalize() : _d.clone();

    // ---- Counter ----------------------------------------------------------
    if (!spec.noCounter && tgt.isCountering() && tgt.move!.def.counter!.beats.includes(spec.type)) {
      this.doCounter(tgt, att, spec);
      return 'countered';
    }

    // ---- Block --------------------------------------------------------------
    if (tgt.blocking && tgt.state === 'free' && !spec.unblockable) {
      _v.subVectors(src, tgt.pos).setY(0).normalize();
      if (tgt.forward(_f).dot(_v) > G.block.frontDot) {
        const chip = spec.damage * G.block.chip;
        tgt.guard -= spec.damage * (spec.heavy ? 1.5 : 1);
        const lethal = this.damage(tgt, chip, att, 0xbbbbbb, false);
        const p = tgt.chest().addScaledVector(_v, 0.5);
        // Hex energy shell flashes where the blow lands, sparks skate off it.
        const guardLow = tgt.guard < G.block.guardMax * 0.35;
        m.vfx.shieldHit(tgt.chest(), _v, guardLow ? 0xffa060 : 0x9fd8ff, clamp(0.5 + spec.damage * 0.06, 0.5, 1.6));
        m.vfx.shockwave(p, 0xbfe0ff, 1.4, 0.2, { normal: _v, r0: 0.6 });
        tgt.rig.flinch(0, 0.4, 0.35);
        m.audio.play('block', { pos: tgt.pos });
        if (tgt.def.resource?.onBlock) tgt.gainRes(tgt.def.resource.onBlock * spec.damage);
        tgt.def.onBlock?.(tgt, att, spec);
        if (spec.type !== 'BEAM' && spec.type !== 'GRAB') att.freeze(G.hitstop.light * 0.8);
        if (spec.guardBreak) tgt.guard = 0;
        if (lethal) {
          this.kill(tgt, att, spec.name, dir.clone().multiplyScalar(8).setY(6));
          return 'hit';
        }
        if (tgt.guard <= 0) {
          tgt.guard = G.block.guardMax * 0.5;
          tgt.stun('guardbreak', G.block.guardBreakStun);
          m.hud.popup('GUARD BREAK!', tgt.pos, 0xffffff, 'big');
          m.audio.play('guardbreak', { pos: tgt.pos });
          m.vfx.burst(p, { count: 20, color: 0xffffff, speed: [4, 10], life: [0.2, 0.5], size: [0.1, 0.2], shape: 'tetra' });
          this.shake(tgt, att, 0.4);
        } else {
          tgt.stun('block', G.block.blockstun);
          tgt.setVel(_v.copy(dir).multiplyScalar(3.5 + (spec.knockback ?? 0) * 0.15));
        }
        tgt.stats.blocks++;
        return 'blocked';
      }
    }

    // ---- Damage --------------------------------------------------------------
    const tgtAir = !tgt.grounded && !tgt.hovering;
    const attAir = !att.grounded && !att.hovering;
    tgt.hitWhileFrozen = tgt.state === 'stun' && tgt.stunKind === 'frozen';
    let dmg = spec.damage * att.damageMult();
    // Variant moves (skill combos) hit harder or softer than their base move.
    const live = att.state === 'move' ? att.move : null;
    if (live?.def.power) dmg *= live.def.power;
    // Combo scaling: long combos deal less per hit and leave less hitstun.
    const C = G.combo;
    const chain = tgt.hurtCombo.timer > 0 ? tgt.hurtCombo.hits : 0;
    const dmgScale = clamp(1 - Math.max(0, chain - C.dmgDecayFrom) * C.dmgDecay, C.dmgMin, 1);
    const stunScale = clamp(1 - Math.max(0, chain - C.stunDecayFrom) * C.stunDecay, C.stunMin, 1);
    if (!spec.silent || spec.damage > 2) dmg *= dmgScale;
    if (tgt.hasStatus('cracked')) dmg *= G.status.cracked.damageTakenMult;
    if (tgt.hasStatus('hexed') && spec.element === 'shadow') dmg *= G.status.hexed.shadowBonus;
    if (tgt.awakened && tgt.def.awakening.damageTakenMult) dmg *= tgt.def.awakening.damageTakenMult;
    dmg *= tgt.def.resource?.damageTakenMult?.(tgt) ?? 1;
    dmg *= tgt.def.mods?.damageTakenMult ?? 1;
    // ---- Barriers / soaks / low profiles -----------------------------------
    if (tgt.def.absorbHit) {
      const left = tgt.def.absorbHit(tgt, att, spec, dmg);
      if (left === 'dodge') return 'ignored';
      if (left !== undefined) {
        if (left <= 0) {
          if (spec.type !== 'BEAM' && spec.type !== 'GRAB' && spec.type !== 'PROJECTILE') att.freeze(G.hitstop.light);
          tgt.rig.flinch(0, 0.25, 0.25);
          return 'armored';
        }
        dmg = left;
      }
    }
    // ---- Armor break ---------------------------------------------------------
    if (spec.breakArmor && tgt.hasArmor()) {
      tgt.armorTimer = 0;
      tgt.armorBreak = Math.max(tgt.armorBreak, 2);
      if (tgt.state === 'move') tgt.interruptMove();
      dmg *= 1.25;
      m.hud.popup('ARMOR BREAK!', tgt.pos, 0xffffff, 'big');
      m.vfx.burst(tgt.chest(), { count: 18, color: 0xffffff, color2: 0xd8c8a8, speed: [4, 10], life: [0.2, 0.5], size: [0.1, 0.2], shape: 'tetra', additive: false });
      m.audio.play('guardbreak', { pos: tgt.pos });
    }
    if (tgt.hasStatus('crystallized') && spec.damage > 0) {
      // Shatter the crystal shell for bonus damage.
      tgt.removeStatus('crystallized');
      dmg *= G.status.crystallized.shatterMult;
      if (tgt.state === 'stun' && tgt.stunKind === 'frozen') tgt.stunTime = Math.min(tgt.stunTime, 0.05);
      m.vfx.burst(tgt.chest(), { count: 18, color: 0xf0fbff, color2: 0x8ad8ff, speed: [4, 10], gravity: 14, life: [0.4, 0.8], size: [0.1, 0.22], shape: 'tetra', additive: false, spin: 12 });
      m.audio.play('shatter', { pos: tgt.pos });
      m.hud.popup('SHATTER', tgt.pos, 0xbfeaff, 'small');
    }
    if (tgt.hasStatus('ionized') && spec.damage > 0 && !spec.silent) {
      tgt.removeStatus('ionized');
      dmg *= G.status.ionized.bonus;
      m.vfx.burst(tgt.chest(), { count: 14, color: 0xffffff, color2: 0xff3ad0, speed: [5, 12], life: [0.08, 0.2], size: [0.03, 0.06], shape: 'spark', stretch: 4 });
      m.audio.play('zap', { pos: tgt.pos, pitch: 1.4 });
    }
    let kbMult = tgt.hasStatus('soaked') ? G.status.soaked.knockbackMult : 1;
    let forceRagdoll = !!spec.ragdoll;
    let extraStun = 0;
    let reaction: ReactionId | null = null;
    if (!spec.noReaction) reaction = this.reactionFor(tgt, spec);
    if (reaction) {
      const R = G.reactions;
      if (reaction === 'conduct') {
        tgt.removeStatus('soaked');
        dmg += R.conduct.bonus;
        extraStun = R.conduct.stun;
      } else if (reaction === 'thaw') {
        tgt.removeStatus('chilled');
        dmg += R.thaw.bonus;
      } else if (reaction === 'flare') {
        dmg += R.flare.bonus;
      } else if (reaction === 'shatter') {
        tgt.removeStatus('cracked');
        dmg += R.shatter.bonus;
        kbMult *= R.shatter.knockbackMult;
        forceRagdoll = true;
      }
    }
    if (tgt.hasStatus('shocked') && spec.damage > 0) {
      const overload = tgt.statusStacks('shocked') >= 2;
      tgt.removeStatus('shocked');
      extraStun = Math.max(extraStun, overload ? G.status.shocked.overloadStun : G.status.shocked.stun);
      m.hud.popup(overload ? 'OVERLOAD!' : 'SHOCK', tgt.pos, 0xfff27a, overload ? 'big' : 'small');
      if (overload) m.vfx.bolt(tgt.chest().setY(tgt.pos.y + 6), tgt.chest(), 0xfff27a, { width: 0.18, segments: 8, branches: 2, life: 0.25 });
    }

    tgt.hurtCombo.hits = chain + 1;
    tgt.hurtCombo.timer = C.window;
    const color = reaction ? REACTION_INFO[reaction].color : ELEMENT_COLORS[spec.element].light;
    const heavy = !!spec.heavy || dmg >= 9 || !!reaction;
    const lethal = this.damage(tgt, dmg, att, color, heavy);
    tgt.lastAttacker = att;
    tgt.lastAttackTime = m.time;

    // Status effects
    if (spec.status && !lethal) tgt.addStatus(spec.status, spec.statusTime ?? G.status[spec.status].duration, att, spec.stacks ?? 1);
    // Resource meters
    const AR = att.def.resource;
    if (AR && att !== tgt) att.gainRes((AR.onHit ?? 0) + (spec.isM1 ? 0 : AR.onAbilityHit ?? 0));
    const TR = tgt.def.resource;
    if (TR?.onHurt) tgt.gainRes(TR.onHurt * dmg);
    tgt.def.onHurt?.(tgt, att, spec, dmg);
    if (att.awakened && att.def.awakening.burnOnHit && !lethal) tgt.addStatus('burn', G.status.burn.duration, att);

    if (!spec.noMeter) {
      att.gainMeter(dmg * G.awakening.dealtGain);
      tgt.gainMeter(dmg * G.awakening.takenGain);
    }

    // ---- Knockback ----------------------------------------------------------
    const weight = tgt.weight;
    let kb = ((spec.knockback ?? 0) * kbMult) / weight;
    const shattered = reaction === 'shatter';
    let lift = ((spec.lift ?? 0) * (shattered ? 1.25 : 1)) / Math.sqrt(weight);
    if (tgt.state === 'ragdoll') {
      const decay = Math.pow(G.ragdoll.juggleKnockbackDecay, tgt.juggle);
      kb *= decay;
      lift *= decay;
    }
    if (shattered && kb < 10) kb = 10 * kbMult;
    const vel = new THREE.Vector3();
    if (spec.pull) vel.copy(dir).multiplyScalar(-kb);
    else vel.copy(dir).multiplyScalar(kb);
    vel.y = lift;

    const pos = tgt.chest().addScaledVector(_d, -0.35);
    const armored = tgt.hasArmor() && !spec.armorPierce && !lethal;
    const hs = spec.hitstop ?? (heavy ? G.hitstop.heavy : G.hitstop.light);

    if (lethal) {
      if (vel.length() < 12) vel.add(_v.copy(dir).multiplyScalar(10)).setY(Math.max(vel.y, 9));
      tgt.freeze(hs * 1.4);
      this.kill(tgt, att, spec.name, vel);
    } else if (armored) {
      tgt.freeze(hs * 0.6);
      m.vfx.flash(pos, 0xd8c8a8, 1.6, 0.1);
      m.hud.popup('ARMOR', tgt.pos, 0xd8c8a8, 'small');
    } else {
      const airborne = !tgt.grounded && !tgt.hovering && tgt.state !== 'ragdoll';
      const spikeGround = !!spec.spike && tgt.grounded;
      if (spikeGround) vel.y = G.m1Finisher.downslam.groundLift;
      const launch = !spec.airLaunch && (forceRagdoll || lift >= 12 || kb >= G.ragdoll.launchThreshold || tgt.state === 'ragdoll');
      // Launching someone opens a pursuit window for the attacker.
      if ((launch && vel.y > 6) || spec.airLaunch) att.launched = { target: tgt, at: m.time };
      if (launch) {
        tgt.enterRagdoll(vel, spec.ragdollTime ?? G.ragdoll.min);
        if (spikeGround) m.onGroundSlam(tgt, 20);
      } else {
        const stunKind = spec.stunKind ?? 'hit';
        const baseStun = spec.hitstun ?? G.hitstun.light;
        tgt.stun(stunKind, Math.max(stunKind === 'hit' ? Math.max(0.16, baseStun * stunScale) : baseStun, extraStun));
        // Aerial hits keep the target floating so air combos can continue.
        if (airborne && !spec.airLaunch && (spec.isM1 || spec.type === 'FLURRY')) vel.y = Math.max(vel.y, 3.2);
        tgt.setVel(vel);
        if (spec.airLaunch) tgt.airHang(spec.airLaunch);
        else if (airborne) tgt.airHang(0.32);
        extraStun = 0;
      }
      if (extraStun > 0 && tgt.state !== 'ragdoll') tgt.stun('shock', extraStun);
      tgt.freeze(hs);
    }
    if (spec.type !== 'BEAM' && spec.type !== 'GRAB') att.freeze(hs);
    // Slams and spikes mark the floor (scorch, cracks, frost, ink) where they land.
    if ((spec.type === 'SLAM' || spec.spike) && !armored && tgt.pos.y - tgt.groundY < 1.9) {
      const d = elementDecal(spec.element);
      m.vfx.decal(_g.set(tgt.pos.x, tgt.groundY, tgt.pos.z), heavy ? 1.9 : 1.3, d.kind, d.color);
    }

    // ---- Feedback -----------------------------------------------------------
    // Controller vibration: every hit taken, and heavy hits landed.
    m.rumble(tgt, clamp(0.25 + dmg * 0.05, 0.3, 1), clamp(0.4 + dmg * 0.04, 0.4, 1), heavy ? 220 : 120);
    if (heavy) m.rumble(att, clamp(0.3 + dmg * 0.04, 0.35, 0.9), 0.5, 160);
    // Procedural hit reaction: the body recoils away from the blow and jiggles.
    if (!armored) {
      const f = tgt.facing;
      const lx = Math.cos(f) * _d.x - Math.sin(f) * _d.z;
      const lz = Math.sin(f) * _d.x + Math.cos(f) * _d.z;
      const power = clamp(0.25 + dmg * 0.06 + vel.length() * 0.015, 0.25, 1.6);
      tgt.rig.flinch(-lx, lz, power);
      tgt.rig.squash(-power * 1.1);
    } else tgt.rig.flinch(0, 0.3, 0.3);
    if (!spec.silent) {
      impactFx(m.vfx, pos, spec.element, heavy, _d);
      // Impact force (impulse delivered to the body) drives the hit sound.
      const force = vel.length() * tgt.weight + dmg * 1.5;
      m.audio.play(heavy ? 'hitHeavy' : 'hit', { pos: tgt.pos, element: spec.element, vol: clamp(0.55 + force / 40, 0.55, 1.35), pitch: clamp(1.15 - force / 120, 0.75, 1.15) });
      // Camera recoil on heavy hits involving a player.
      if (heavy && (att.isPlayer || tgt.isPlayer)) m.camRig.recoil(_d, clamp(0.1 + dmg * 0.025, 0.12, 0.5) * (tgt.isPlayer ? 1.2 : 1));
      // Camera shake scales with the damage dealt.
      this.shake(tgt, att, clamp(0.12 + dmg * 0.045, 0.15, 0.8));
      if (att.isPlayer && heavy) m.camRig.kickFov(3 + Math.min(4, dmg * 0.25));
      if (tgt.isPlayer && heavy) m.hud.flash(0xffffff, Math.min(0.22, 0.06 + dmg * 0.01));
    }
    if (reaction) this.triggerReaction(reaction, att, tgt);
    if (live) live.def.onHitTarget?.(att, tgt, spec);
    att.def.onHitDealt?.(att, tgt, spec);
    m.onHitLanded(att, tgt, spec, tgtAir, attAir);
    return armored ? 'armored' : 'hit';
  }

  private reactionFor(tgt: Fighter, spec: HitSpec): ReactionId | null {
    switch (spec.element) {
      case 'lightning':
        return tgt.hasStatus('soaked') ? 'conduct' : null;
      case 'fire':
        return tgt.hasStatus('chilled') ? 'thaw' : null;
      case 'wind':
        return tgt.hasStatus('burn') ? 'flare' : null;
      case 'earth':
        return tgt.hasStatus('cracked') ? 'shatter' : null;
      default:
        return null;
    }
  }

  private triggerReaction(r: ReactionId, att: Fighter, tgt: Fighter): void {
    const m = this.match;
    const info = REACTION_INFO[r];
    const R = G.reactions;
    att.stats.reactions++;
    m.hud.reaction(info.label, tgt, info.color);
    m.audio.play('reaction', { pos: tgt.pos });
    const c = tgt.chest();
    m.vfx.flash(c, info.color, 4.5, 0.25);
    m.vfx.shockwave(tgt.pos.clone().setY(tgt.pos.y - 0.9), info.color, 4, 0.45);
    m.vfx.blastSphere(c, info.color, 2.2, 0.3);
    if (r === 'conduct') {
      for (const e of att.enemies()) {
        if (e === tgt || e.pos.distanceTo(tgt.pos) > R.conduct.chainRadius || !this.canHit(e)) continue;
        m.vfx.bolt(c, e.chest(), 0xfff27a, { width: 0.12, segments: 10, branches: 2, life: 0.3 });
        this.damage(e, 2, att, info.color, false);
        if (e.state !== 'ragdoll') e.stun('shock', R.conduct.chainStun);
      }
      for (let i = 0; i < 4; i++) m.vfx.bolt(c, c.clone().add(new THREE.Vector3(rand(-2, 2), rand(-1, 2), rand(-2, 2))), 0xfff27a, { width: 0.08, segments: 5 });
    } else if (r === 'thaw') {
      m.vfx.burst(c, { count: 30, color: 0xffffff, color2: 0xd0e8ff, speed: [2, 6], up: 3, life: [0.5, 1.1], size: [0.3, 0.6], sizeEnd: 0.2, shape: 'puff', additive: false, drag: 2 });
    } else if (r === 'flare') {
      for (const e of att.enemies()) {
        if (e === tgt || e.pos.distanceTo(tgt.pos) > R.flare.radius) continue;
        e.addStatus('burn', R.flare.burnTime, att);
        const dir = e.chest().sub(c);
        m.vfx.burst(c, { count: 16, color: 0xffc040, color2: 0xff3000, speed: [10, 16], dir, spread: 0.1, life: [0.25, 0.4], size: [0.2, 0.35], shape: 'puff' });
      }
      m.vfx.burst(c, { count: 40, color: 0xffd060, color2: 0xff3000, speed: [5, 12], life: [0.3, 0.7], size: [0.2, 0.4], shape: 'puff' });
    } else if (r === 'shatter') {
      m.vfx.burst(c, { count: 30, color: 0x9a8468, color2: 0x6a5a48, speed: [6, 14], up: 4, gravity: 22, life: [0.5, 1.0], size: [0.15, 0.35], shape: 'tetra', additive: false });
    }
  }

  private doCounter(def: Fighter, att: Fighter, spec: HitSpec): void {
    const m = this.match;
    const move = def.move!.def;
    def.cancelMove();
    def.state = 'free';
    def.stateTime = 0;
    def.invuln = Math.max(def.invuln, G.counter.invulnAfter);
    def.stats.counters++;
    if (att !== def && att.alive) att.stun('counter', G.counter.freeze);
    const c = def.chest();
    const ec = ELEMENT_COLORS[def.def.element];
    m.vfx.flash(c, 0xffffff, 5, 0.22);
    m.vfx.shockwave(def.pos.clone().setY(def.pos.y - 0.9), ec.light, 5, 0.45);
    m.vfx.blastSphere(c, ec.light, 2.5, 0.25);
    m.vfx.light(c, ec.main, 60, 0.3);
    m.hud.popup('COUNTER!', def.pos, 0xffe066, 'huge');
    m.audio.play('counter', { pos: def.pos });
    this.shake(def, att, 0.55);
    if (def.isPlayer || att.isPlayer) m.slowmo(0.3, 0.35);
    move.onCounter?.(def, att, spec);
  }

  private shake(a: Fighter, b: Fighter, amount: number): void {
    const m = this.match;
    if (a.isPlayer || b.isPlayer) m.camRig.addTrauma(amount);
    else {
      const focus = m.cameraFocus();
      const d = Math.min(a.pos.distanceTo(focus), b.pos.distanceTo(focus));
      if (d < 14) m.camRig.addTrauma(amount * 0.4 * (1 - d / 14));
    }
  }
}
