import * as THREE from 'three';
import { GLOBAL as G, type CharacterNumbers, type MoveNumbers } from '../config/characters';
import { ELEMENT_COLORS } from '../render/vfx';
import { clamp } from '../core/math';
import { meleeSweep, spec, radialHit } from './actions';
import type { Fighter } from './fighter';
import { COUNTERABLE, type ActiveMove, type ElementId, type HitSpec, type MoveDef } from './types';
import type { AnimName } from '../render/anims';

const _v = new THREE.Vector3();

/** Builds the 4-hit basic combo for a character from its config numbers. */
type Finisher = 'neutral' | 'uppercut' | 'downslam';
const FIN = G.m1Finisher;

export function makeM1Moves(n: CharacterNumbers, element: ElementId): MoveDef[] {
  const moves: MoveDef[] = [];
  for (let i = 0; i < 4; i++) {
    const last = i === 3;
    const anim = n.m1.anims[i];
    const arc = anim === 'spin' || anim === 'sweep' ? 360 : anim === 'spinKick' || anim === 'tornadoKick' || anim === 'backfist' || anim === 'cartwheelKick' ? 200 : G.m1.arc;
    moves.push({
      id: `m1_${i}`,
      name: 'Basic Combo',
      type: 'STRIKE',
      desc: 'Four-hit combo. The fourth hit knocks back; hold jump to uppercut, crouch to downslam.',
      anim,
      startup: n.m1.startup[i],
      active: n.m1.active[i],
      endlag: n.m1.endlag[i],
      cooldown: 0,
      damage: n.m1.damage[i],
      isM1: true,
      m1Index: i,
      moveMult: 0.12,
      onStart(f, m) {
        // Aerial basic hits home in, hang and (as the finisher) spike or launch.
        const air = !f.grounded && !f.hovering && !f.def.numbers.flight;
        m.data.air = air;
        if (last) {
          // Finisher: hold jump for an uppercut launcher, crouch (or attack from the air) for a downslam.
          const I = f.intent;
          const variant: Finisher = I.jumpHeld || I.press.jump > 0 ? 'uppercut' : I.descend || I.down || air ? 'downslam' : 'neutral';
          m.data.variant = variant;
          // In the air the finishers become Sky Launch (jump) and Meteor Spike (anything else).
          if (variant !== 'neutral') {
            m.data.anim = FIN[variant].anim;
            I.press.jump = 0;
          }
        }
        // Perfect Impact: this hit was pressed right on the beat of the last one.
        if (f.perfectReady) {
          m.data.perfect = true;
          f.perfectReady = false;
        }
        const time = (m.startup + m.active) || 0.1;
        // In the air: home in on an airborne target in 3D and hold altitude while striking.
        if (air) {
          const AH = G.air.homing;
          const at = f.match.combat.aimTarget(f, AH.range, 1.2);
          if (at && !at.grounded) {
            const to = at.chest().sub(f.chest());
            const d = to.length();
            const sp = clamp((d - 1.3) / time, 0, AH.speed);
            m.lunge = d > 1e-3 ? to.multiplyScalar(sp / d) : new THREE.Vector3();
            m.keepVy = false;
            f.match.audio.play(last ? 'swingHeavy' : 'swing', { pos: f.pos, pitch: 1.1 });
            return;
          }
        }
        // Lunge to close the gap, but don't run past a target already in reach.
        const t = f.match.combat.aimTarget(f, 5, 1.2);
        const maxLunge = n.m1.lunge ?? G.m1.lunge;
        let speed = maxLunge;
        if (t) {
          const d = Math.hypot(t.pos.x - f.pos.x, t.pos.z - f.pos.z);
          speed = clamp((d - 1.35) / time, 0, maxLunge * 2.2);
        }
        if (f.grounded || f.hovering) {
          m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(speed);
          m.keepVy = true;
        }
        f.match.audio.play(last ? 'swingHeavy' : 'swing', { pos: f.pos });
      },
      onActive(f, m) {
        const variant = (m.data.variant as Finisher | undefined) ?? 'neutral';
        const air = !!m.data.air;
        const SL = G.air.skyLaunch;
        const MS = G.air.meteorSpike;
        let s: HitSpec;
        if (!last) s = spec(f, { name: 'Basic Combo', type: 'STRIKE', damage: n.m1.damage[i], knockback: n.m1.hitKnockback ?? G.m1.hitKnockback, lift: n.m1.hitLift, hitstun: G.hitstun.m1, heavy: n.m1.heavy, hitstop: n.m1.hitstop, isM1: true, m1Index: i });
        else if (variant === 'uppercut' && air) s = spec(f, { name: 'Sky Launch', type: 'LAUNCHER', damage: n.m1.damage[i], knockback: SL.knockback, lift: SL.lift, hitstun: SL.hitstun, airLaunch: SL.hang, heavy: true, hitstop: n.m1.finisherHitstop, isM1: true, m1Index: i });
        else if (variant === 'uppercut') s = spec(f, { name: 'Uppercut', type: 'LAUNCHER', damage: n.m1.damage[i], knockback: FIN.uppercut.knockback, lift: FIN.uppercut.lift, hitstun: FIN.uppercut.hitstun, airLaunch: FIN.uppercut.hang, heavy: true, hitstop: n.m1.finisherHitstop, isM1: true, m1Index: i });
        else if (variant === 'downslam' && air) s = spec(f, { name: 'Meteor Spike', type: 'SLAM', damage: n.m1.damage[i] * MS.damageMult, knockback: MS.knockback, lift: MS.lift, ragdoll: true, ragdollTime: MS.ragdollTime, spike: true, heavy: true, hitstop: n.m1.finisherHitstop, isM1: true, m1Index: i });
        else if (variant === 'downslam') s = spec(f, { name: 'Downslam', type: 'SLAM', damage: n.m1.damage[i] * 1.1, knockback: FIN.downslam.knockback, lift: FIN.downslam.lift, ragdoll: true, ragdollTime: FIN.downslam.ragdollTime, spike: true, heavy: true, hitstop: n.m1.finisherHitstop, isM1: true, m1Index: i });
        else s = spec(f, { name: 'Basic Combo', type: 'STRIKE', damage: n.m1.damage[i], knockback: n.m1.launchKnockback, lift: n.m1.launchLift, ragdoll: true, heavy: true, hitstop: n.m1.finisherHitstop, isM1: true, m1Index: i });
        const perfect = !!m.data.perfect;
        if (perfect) {
          s.damage *= G.air.perfect.damageMult;
          s.hitstop = G.air.perfect.hitstop;
          s.heavy = true;
          s.name = 'Perfect Impact';
        }
        const hits = meleeSweep(f, m, { range: G.m1.range * ((f.kit.reachMult as number) ?? 1), arc, height: variant === 'downslam' || air ? 2.6 : undefined, spec: s });
        if (hits.length && m.data.hitAt === undefined) {
          m.data.hitAt = f.match.time;
          f.m1HitAt = f.match.time;
          if (perfect) f.match.onPerfectImpact(f, hits[0]);
          if (air) f.stats.airHits++;
        }
        // The uppercut (and Sky Launch) carries the attacker up after the target for an air combo.
        if (hits.length && variant === 'uppercut' && !m.data.rose) {
          m.data.rose = true;
          // On the ground the attacker rides up with the target; Sky Launch sends them higher (jump to chase).
          f.liftUp(air ? SL.selfLift : Math.max(FIN.uppercut.selfLift, (FIN.uppercut.lift / Math.sqrt(hits[0].weight)) * G.air.carry));
          m.lunge = null;
        } else if (hits.length && last && variant === 'downslam' && air && !m.data.rose) {
          // Meteor Spike: bounce off the target, air dash ready to dive after them.
          m.data.rose = true;
          m.lunge = null;
          f.reboundUp(6);
          f.stats.spikes++;
        } else if (hits.length && air) {
          // Aerial string: hang in the air next to the target.
          m.lunge = null;
          f.comboHang();
        }
        if (hits.length) {
          const ec = ELEMENT_COLORS[element];
          const hand = f.rig.worldPos(anim === 'jabL' || anim === 'hook' ? 'handL' : 'handR', _v);
          f.match.vfx.burst(hand, { count: last ? 14 : 6, color: ec.light, color2: ec.main, speed: [2, 6], life: [0.15, 0.3], size: [0.06, 0.12], shape: 'spark' });
        }
      },
      onEndlagStart(f, m) {
        m.lunge = null;
      },
    });
  }
  return moves;
}

/** Attack out of a slide: a low sweeping kick that trips the target. */
export function makeSlideKick(element: ElementId): MoveDef {
  const ec = ELEMENT_COLORS[element];
  return {
    id: 'slideKick',
    name: 'Slide Kick',
    type: 'STRIKE',
    desc: 'Attack out of a slide to sweep the legs.',
    anim: 'slideKick',
    startup: 2,
    active: 9,
    endlag: 14,
    cooldown: 0,
    damage: 5,
    moveMult: 0,
    onStart(f, m) {
      const v = f.vel.clone().setY(0);
      m.lunge = (v.lengthSq() > 1 ? v.normalize() : f.forward(new THREE.Vector3())).multiplyScalar(13);
      m.keepVy = true;
      f.match.audio.play('swingHeavy', { pos: f.pos });
    },
    onActive(f, m) {
      if (m.connected) return;
      const hits = meleeSweep(f, m, { range: 2.1, arc: 120, height: 1.4, max: 1, spec: spec(f, { name: 'Slide Kick', type: 'STRIKE', damage: 5, knockback: 5, lift: 9, ragdoll: true, ragdollTime: 0.7 }) });
      if (hits.length) f.match.vfx.burst(hits[0].pos, { count: 10, color: ec.light, color2: ec.main, speed: [3, 7], up: 2, life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark' });
    },
    onEndlagStart(_f, m) {
      m.lunge = null;
    },
  };
}

/**
 * Dive Kick: attack out of an air dash. A diagonal flying kick down at the
 * nearest target that spikes airborne enemies and knocks grounded ones down,
 * bouncing the kicker back up with their air jump and air dash restored.
 */
export function makeDiveKick(element: ElementId): MoveDef {
  const ec = ELEMENT_COLORS[element];
  const D = G.acro.diveKick;
  return {
    id: 'diveKick',
    name: 'Dive Kick',
    type: 'STRIKE',
    desc: 'Attack out of an air dash to dive heel-first at the target and bounce off them.',
    anim: 'diveKick',
    startup: 3,
    active: 28,
    endlag: 10,
    cooldown: 0,
    damage: D.damage,
    canAir: true,
    moveMult: 0,
    ai: { min: 0, max: 7, kind: 'melee' },
    onStart(f, m) {
      const t = f.match.combat.aimTarget(f, 10, 0.9);
      const dir = f.forward(new THREE.Vector3());
      dir.y = -0.75;
      // Aim at a target below (or level): never shallower than a 20° dive.
      if (t && t.pos.y < f.pos.y + 0.5) {
        dir.subVectors(t.chest(), f.chest());
        dir.y = Math.min(dir.y, -0.35 * Math.hypot(dir.x, dir.z));
      }
      dir.normalize();
      m.data.dir = dir;
      m.lunge = dir.clone().multiplyScalar(D.speed * 0.4);
      m.keepVy = false;
      f.match.audio.play('swingHeavy', { pos: f.pos, pitch: 1.15 });
    },
    onActiveStart(f, m) {
      m.lunge = (m.data.dir as THREE.Vector3).clone().multiplyScalar(D.speed);
      m.keepVy = false;
    },
    onActive(f, m) {
      const mt = f.match;
      mt.vfx.burst(f.rig.worldPos('footR', _v), { count: 2, color: ec.light, color2: ec.main, speed: [0.5, 2], life: [0.12, 0.25], size: [0.06, 0.12], shape: 'spark' });
      if (!m.connected) {
        const dir = m.data.dir as THREE.Vector3;
        const tgt = f.enemies().find((e) => !m.hitSet.has(e) && e.pos.distanceTo(f.pos) < 2.4 && e.chest().sub(f.chest()).dot(dir) > -0.4);
        if (tgt) {
          m.hitSet.add(tgt);
          const air = !tgt.grounded && tgt.state !== 'getup';
          const s = spec(f, { name: 'Dive Kick', type: 'STRIKE', damage: D.damage, knockback: D.knockback, lift: air ? -D.spike : D.lift, ragdoll: true, ragdollTime: 0.7, spike: air, heavy: true, dir: dir.clone() });
          const r = mt.combat.applyHit(f, tgt, s, f.pos);
          if (r === 'hit' || r === 'armored' || r === 'blocked') {
            m.connected = r !== 'blocked';
            mt.vfx.shockwave(tgt.chest(), ec.light, 2.2, 0.22, { normal: dir });
            m.t = Math.max(m.t, m.startup + m.active);
          }
          return;
        }
      }
      if (f.grounded && m.t > m.startup + 0.05) {
        // Hit the floor without a target: a puff of dust and a quick recovery.
        mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0xf0e6dc, 2, 0.25, { opacity: 0.6 });
        mt.audio.play('land', { pos: f.pos, vol: 0.5 });
        m.t = Math.max(m.t, m.startup + m.active);
      }
    },
    onEndlagStart(f, m) {
      m.lunge = null;
      if (m.connected) {
        // Bounce off the target, ready to keep the air combo going.
        const dir = m.data.dir as THREE.Vector3;
        f.vel.set(-dir.x * 3, D.bounce, -dir.z * 3);
        f.body.setLinvel({ x: f.vel.x, y: f.vel.y, z: f.vel.z }, true);
        f.airJumps = 0;
        f.airDashes = 0;
        m.endlag = 0.12;
      } else if (!f.grounded) m.endlag = 0.05;
    },
  };
}

/**
 * Rising Knee: heavy straight out of a ground dash. A flying knee that launches the target
 * and carries the attacker up with them, opening a Sky Chase or an air string.
 */
export function makeRisingKnee(element: ElementId): MoveDef {
  const ec = ELEMENT_COLORS[element];
  const R = G.air.risingKnee;
  return {
    id: 'risingKnee',
    name: R.name,
    type: 'LAUNCHER',
    desc: R.desc,
    anim: 'risingKnee',
    startup: R.startup,
    active: R.active,
    endlag: R.endlag,
    cooldown: G.heavy.cooldown,
    damage: R.damage,
    moveMult: 0,
    ai: { min: 0, max: 3, kind: 'melee', weight: 0 },
    onStart(f, m) {
      m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(9);
      m.lunge.y = 3;
      m.keepVy = false;
      f.match.audio.play('swingHeavy', { pos: f.pos, pitch: 0.95 });
    },
    onActive(f, m) {
      if (m.connected) return;
      const s = spec(f, { name: R.name, type: 'LAUNCHER', damage: R.damage * up(f), knockback: R.knockback, lift: R.lift, hitstun: R.hitstun, airLaunch: R.hang, heavy: true, hitstop: 0.09 });
      const hits = meleeSweep(f, m, { range: R.range, arc: 110, height: 2.4, spec: s, limb: 'kneeR' });
      if (!hits.length) return;
      const mt = f.match;
      const t = hits[0];
      m.lunge = null;
      f.liftUp(R.selfLift);
      mt.vfx.shockwave(t.chest(), ec.light, 2.6, 0.24, { normal: new THREE.Vector3(0, 1, 0) });
      mt.vfx.burst(t.chest(), { count: 16, color: ec.light, color2: 0xffffff, speed: [4, 10], dir: new THREE.Vector3(0, 1, 0), spread: 0.5, life: [0.15, 0.35], size: [0.05, 0.1], shape: 'spark', stretch: 3 });
    },
    onEndlagStart(_f, m) {
      m.lunge = null;
    },
  };
}

/**
 * Hammer Spike: heavy in the air. A short hang, then a dive with both fists that spikes the
 * target into the floor so they bounce back up for a follow-up.
 */
export function makeHammerSpike(element: ElementId): MoveDef {
  const ec = ELEMENT_COLORS[element];
  const H = G.air.hammerSpike;
  return {
    id: 'hammerSpike',
    name: H.name,
    type: 'SLAM',
    desc: H.desc,
    anim: 'slam',
    startup: H.startup,
    active: H.active,
    endlag: H.endlag,
    cooldown: G.heavy.cooldown,
    damage: H.damage,
    canAir: true,
    moveMult: 0,
    ai: { min: 0, max: 4, kind: 'melee', weight: 0 },
    onStart(f, m) {
      const t = f.match.combat.aimTarget(f, 8, 0.9);
      const dir = f.forward(new THREE.Vector3());
      dir.y = -0.6;
      if (t && t.pos.y < f.pos.y + 1.2) {
        dir.subVectors(t.chest(), f.chest());
        dir.y = Math.min(dir.y, -0.25 * Math.hypot(dir.x, dir.z));
      }
      dir.normalize();
      m.data.dir = dir;
      // Wind up hanging in the air.
      m.lunge = new THREE.Vector3(0, 1.5, 0);
      m.keepVy = false;
      f.match.vfx.flash(f.rig.worldPos('handR', new THREE.Vector3()), ec.light, 1.4, 0.18);
      f.match.audio.play('charge', { pos: f.pos, element, vol: 0.5 });
    },
    onActiveStart(f, m) {
      m.lunge = (m.data.dir as THREE.Vector3).clone().multiplyScalar(H.dive);
      m.keepVy = false;
      f.match.audio.play('swingHeavy', { pos: f.pos, pitch: 0.8 });
    },
    onActive(f, m) {
      const mt = f.match;
      if (m.connected) return;
      const s = spec(f, { name: H.name, type: 'SLAM', damage: H.damage * up(f), knockback: H.knockback, lift: H.lift, ragdoll: true, ragdollTime: H.ragdollTime, spike: true, heavy: true, hitstop: 0.11, dir: (m.data.dir as THREE.Vector3).clone().setY(0).normalize() });
      const hits = meleeSweep(f, m, { range: H.range, arc: 130, height: 3, spec: s, pitch: 80 });
      if (hits.length) {
        const t = hits[0];
        m.lunge = null;
        f.reboundUp(7);
        f.stats.spikes++;
        mt.vfx.shockwave(t.chest(), ec.light, 3, 0.28, { normal: m.data.dir as THREE.Vector3 });
        mt.vfx.burst(t.chest(), { count: 18, color: ec.light, color2: ec.main, speed: [4, 11], dir: new THREE.Vector3(0, -1, 0), spread: 0.6, life: [0.15, 0.35], size: [0.06, 0.12], shape: 'spark' });
        m.t = Math.max(m.t, m.startup + m.active);
        return;
      }
      if (f.grounded && m.t > m.startup + 0.04) {
        // Hit the floor: a small shock ring that knocks nearby feet out.
        const at = f.pos.clone().setY(f.groundY + 0.05);
        mt.vfx.shockwave(at, 0xf0e6dc, 2.6, 0.3, { opacity: 0.7 });
        mt.audio.play('land', { pos: f.pos, vol: 0.8 });
        radialHit(f, f.pos, 1.8, spec(f, { name: H.name, type: 'SLAM', damage: 3, knockback: 6, lift: 7, ragdoll: true, ragdollTime: 0.6 }), { hitSet: m.hitSet, height: 1.4 });
        m.t = Math.max(m.t, m.startup + m.active);
      }
    },
    onEndlagStart(_f, m) {
      m.lunge = null;
    },
  };
}

/** Damage multiplier from awakening for universal moves. */
function up(f: Fighter): number {
  return f.awakened ? 1.15 : 1;
}

/** Awakening activation: invulnerable transformation burst that pushes enemies away. */
export const AWAKEN_MOVE: MoveDef = {
  id: 'awaken',
  name: 'Awakening',
  type: 'STRIKE',
  desc: 'Unleash your element.',
  anim: 'awaken',
  startup: 22,
  active: 4,
  endlag: 16,
  cooldown: 0,
  invuln: true,
  moveMult: 0,
  canAir: true,
  onStart(f) {
    const ec = ELEMENT_COLORS[f.def.element];
    f.match.audio.play('awakenCharge', { pos: f.pos });
    f.match.vfx.burst(f.pos, { count: 40, color: ec.light, color2: ec.main, speed: [-6, -3], radius: 4, life: [0.3, 0.4], size: [0.08, 0.16], shape: 'spark' });
    f.match.vfx.marker(f.pos.clone().setY(f.groundY), 3, ec.light, 0.4);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  },
  onActiveStart(f) {
    const ec = ELEMENT_COLORS[f.def.element];
    const m = f.match;
    f.awaken();
    const c = f.chest();
    m.vfx.flash(c, 0xffffff, 8, 0.3);
    m.vfx.blastSphere(c, ec.light, G.awakening.burstRadius, 0.4);
    m.vfx.shockwave(f.pos.clone().setY(f.groundY), ec.light, G.awakening.burstRadius * 1.6, 0.6);
    m.vfx.shockwave(c, ec.main, G.awakening.burstRadius, 0.45, { normal: new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.facing) });
    m.vfx.burst(c, { count: 80, color: ec.light, color2: ec.main, speed: [6, 16], life: [0.4, 0.9], size: [0.1, 0.25], shape: 'spark' });
    m.vfx.burst(f.pos, { count: 40, color: ec.main, color2: ec.dark, speed: [1, 3], up: 10, life: [0.6, 1.2], size: [0.2, 0.4], shape: 'puff', radius: 1 });
    m.vfx.light(c, ec.main, 120, 0.6);
    m.audio.play('awaken', { pos: f.pos });
    if (f.isPlayer) {
      m.camRig.addTrauma(0.6);
      m.slowmo(0.35, 0.5);
    }
    radialHit(f, f.pos, G.awakening.burstRadius, spec(f, { name: 'Awakening', type: 'STRIKE', damage: 0, knockback: G.awakening.burstKnockback, lift: G.awakening.burstLift, ragdoll: true, noCounter: true, unblockable: true, noMeter: true, noReaction: true, silent: true }));
  },
};

/** Counter stance used by the characters whose kit includes a counter skill. */
export function makeCounter(n: MoveNumbers, element: ElementId, onCounter: (f: Fighter, att: Fighter, s: HitSpec) => void, anim: AnimName = 'counter'): MoveDef {
  const ec = ELEMENT_COLORS[element];
  return {
    id: 'counter',
    name: n.name,
    type: 'COUNTER',
    desc: n.desc,
    anim,
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    counter: { beats: COUNTERABLE },
    moveMult: 0,
    canAir: true,
    ai: { min: 0, max: 6, kind: 'self' },
    onStart(f) {
      f.match.audio.play('counterStance', { pos: f.pos });
      f.match.vfx.flash(f.chest(), ec.light, 2.5, 0.15);
    },
    onActive(f, m: ActiveMove) {
      const t = m.t - m.startup;
      if (Math.floor(t * 30) !== Math.floor((t - 1 / 60) * 30)) {
        f.match.vfx.burst(f.chest(), { count: 2, color: ec.light, speed: [1.5, 2.5], life: [0.2, 0.35], size: [0.06, 0.1], shape: 'spark', radius: 0.9 });
      }
      if (!m.data.ring) {
        m.data.ring = true;
        f.match.vfx.marker(f.pos.clone().setY(f.groundY), 1.6, ec.light, m.active);
      }
    },
    onEndlagStart(f) {
      // Whiffed counter: long, punishable recovery.
      f.match.vfx.burst(f.chest(), { count: 8, color: 0x888888, speed: [0.5, 1.5], life: [0.3, 0.5], size: [0.15, 0.25], shape: 'puff', additive: false });
      f.match.onCounterWhiff(f);
    },
    onCounter,
  };
}
