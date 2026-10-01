import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { coneHit, lunge, meleeSweep, radialHit, spec, targetPoint } from '../../combat/actions';
import { orb, spark } from '../../combat/fxmesh';
import { trailEmitter } from '../../combat/projectiles';
import { rand } from '../../core/math';
import { emitFrom } from '../shared';
import { buildVestaRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.vesta;
const S = C.skills;
const _v = new THREE.Vector3();

function fireBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(18 * scale), color: 0xffd04a, color2: 0xff3000, speed: [3 * scale, 9 * scale], up: 2, life: [0.3, 0.6], size: [0.25 * scale, 0.45 * scale], sizeEnd: 0.2, shape: 'puff', drag: 3 });
  vfx.burst(p, { count: Math.round(14 * scale), color: 0xfff0a0, color2: 0xff5a1f, speed: [6, 14 * scale], life: [0.2, 0.4], size: [0.06, 0.12], shape: 'spark' });
  vfx.burst(p, { count: Math.round(8 * scale), color: 0x3a3030, color2: 0x1a1414, speed: [1, 3], up: 3, life: [0.6, 1.0], size: [0.25, 0.4], sizeEnd: 0.4, shape: 'puff', additive: false, drag: 2 });
}

function fireball(f: Fighter, from: THREE.Vector3, target: Fighter, damage: number, name: string): void {
  const dir = target.chest().sub(from).normalize();
  f.match.projectiles.spawn({
    owner: f,
    pos: from,
    vel: dir.multiplyScalar(30),
    radius: 0.45,
    life: 1.4,
    homing: 8,
    target,
    mesh: orb(0xff5a1f, 0xfff0a0, 0.45),
    spec: spec(f, { name, type: 'BLAST', damage, knockback: 12, lift: 9, ragdoll: true, heavy: true, noCounter: true, unblockable: true }),
    emit: trailEmitter(0xffc040, 0xff3000, 80, [0.18, 0.32], 'puff'),
    onExpire: (p) => fireBurst(f.match.vfx, p.pos, 0.8),
  });
}

// ---------------------------------------------------------------------------
const flareJab: MoveDef = {
  id: 'flareJab',
  name: S.flareJab.name,
  type: 'STRIKE',
  desc: S.flareJab.desc,
  anim: 'dashPunch',
  startup: S.flareJab.startup,
  active: S.flareJab.active,
  endlag: S.flareJab.endlag,
  cooldown: S.flareJab.cooldown,
  damage: S.flareJab.damage,
  track: true,
  ai: { min: 2, max: 9, kind: 'melee' },
  onStart(f) {
    f.match.audio.play('fireWhoosh', { pos: f.pos });
  },
  onActiveStart(f, m) {
    lunge(f, m, S.flareJab.dashSpeed * (f.awakened ? 1.2 : 1));
  },
  onActive(f, m) {
    f.match.vfx.burst(f.pos, { count: 3, color: 0xffc040, color2: 0xff3000, speed: [0.5, 2], life: [0.2, 0.4], size: [0.2, 0.35], shape: 'puff', dir: f.forward(_v).negate(), spread: 0.5 });
    if (m.connected) return;
    const hits = meleeSweep(f, m, {
      range: S.flareJab.range,
      arc: 70,
      max: 1,
      spec: spec(f, { name: S.flareJab.name, type: 'STRIKE', damage: S.flareJab.damage, knockback: S.flareJab.knockback, lift: S.flareJab.lift, hitstun: S.flareJab.hitstun, heavy: true }),
    });
    if (hits.length) {
      m.lunge?.multiplyScalar(0.15);
      const p = hits[0].chest();
      fireBurst(f.match.vfx, p, 1);
      if (f.awakened) radialHit(f, p, 2.5, spec(f, { name: 'Flare Burst', type: 'BLAST', damage: 4, knockback: 8, lift: 6 }), { exclude: hits });
    }
  },
  onEndlagStart(f, m) {
    m.lunge = null;
  },
};

const cinderSpray: MoveDef = {
  id: 'cinderSpray',
  name: S.cinderSpray.name,
  type: 'BLAST',
  desc: S.cinderSpray.desc,
  anim: 'castTwo',
  startup: S.cinderSpray.startup,
  active: S.cinderSpray.active,
  endlag: S.cinderSpray.endlag,
  cooldown: S.cinderSpray.cooldown,
  damage: S.cinderSpray.damage,
  track: true,
  ai: { min: 0, max: 6, kind: 'area' },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: 'fire' });
  },
  onActiveStart(f, m) {
    f.match.audio.play('explosion', { pos: f.pos });
    coneHit(f, m, S.cinderSpray.range, S.cinderSpray.angle, spec(f, { name: S.cinderSpray.name, type: 'BLAST', damage: S.cinderSpray.damage, knockback: S.cinderSpray.knockback, lift: S.cinderSpray.lift, status: 'burn', statusTime: S.cinderSpray.burnTime, heavy: true }));
    const fwd = f.forward(new THREE.Vector3());
    for (let i = 1; i <= 3; i++) {
      const p = f.chest().addScaledVector(fwd, i * 1.9);
      f.match.vfx.blastSphere(p, i % 2 ? 0xff7a1a : 0xffc040, 0.9 + i * 0.35, 0.25);
    }
    f.match.vfx.light(f.chest().addScaledVector(fwd, 2), 0xff6a1a, 50, 0.3);
    f.match.props.breakInRadius(f.chest().addScaledVector(fwd, 3), 1.6);
  },
  onActive(f) {
    const fwd = f.forward(new THREE.Vector3());
    const hand = f.chest().addScaledVector(fwd, 0.7);
    f.match.vfx.burst(hand, { count: 10, color: 0xffd04a, color2: 0xff3000, speed: [10, 18], dir: fwd, spread: 0.32, life: [0.25, 0.4], size: [0.25, 0.45], sizeEnd: 0.6, shape: 'puff', drag: 2 });
    f.match.vfx.burst(hand, { count: 6, color: 0xfff0a0, speed: [12, 20], dir: fwd, spread: 0.3, life: [0.2, 0.35], size: [0.05, 0.1], shape: 'spark' });
  },
};

const risingFlame: MoveDef = {
  id: 'risingFlame',
  name: S.risingFlame.name,
  type: 'STRIKE',
  desc: S.risingFlame.desc,
  anim: 'uppercut',
  startup: S.risingFlame.startup,
  active: S.risingFlame.active,
  endlag: S.risingFlame.endlag,
  cooldown: S.risingFlame.cooldown,
  damage: S.risingFlame.damage,
  track: true,
  ai: { min: 0, max: 2.6, kind: 'melee' },
  onStart(f, m) {
    lunge(f, m, 3);
  },
  onActiveStart(f, m) {
    m.lunge = null;
    f.body.setLinvel({ x: 0, y: S.risingFlame.selfLift, z: 0 }, true);
    f.vel.y = S.risingFlame.selfLift;
    f.match.audio.play('fireWhoosh', { pos: f.pos });
    const hits = meleeSweep(f, m, {
      range: S.risingFlame.range,
      arc: 100,
      spec: spec(f, { name: S.risingFlame.name, type: 'STRIKE', damage: S.risingFlame.damage, knockback: S.risingFlame.knockback, lift: S.risingFlame.lift, ragdoll: true, heavy: true }),
    });
    for (const h of hits) fireBurst(f.match.vfx, h.chest(), 0.8);
    const base = f.pos.clone().setY(f.groundY);
    f.match.vfx.burst(base, { count: 30, color: 0xffd04a, color2: 0xff3000, speed: [1, 3], up: 14, life: [0.3, 0.6], size: [0.3, 0.5], sizeEnd: 0.3, shape: 'puff', radius: 0.8, drag: 1 });
    f.match.vfx.shockwave(base, 0xff7a1a, 3, 0.3);
  },
};

const emberSwarm: MoveDef = {
  id: 'emberSwarm',
  name: S.emberSwarm.name,
  type: 'SWARM',
  desc: S.emberSwarm.desc,
  anim: 'castForward',
  startup: S.emberSwarm.startup,
  active: S.emberSwarm.active,
  endlag: S.emberSwarm.endlag,
  cooldown: S.emberSwarm.cooldown,
  damage: S.emberSwarm.damage,
  canAir: true,
  track: true,
  ai: { min: 3, max: 16, kind: 'ranged' },
  onStart(f, m) {
    m.data.fired = 0;
    m.data.target = f.match.combat.aimTarget(f, 24, 0.9);
  },
  onActive(f, m) {
    const count = S.emberSwarm.count + (f.awakened ? 4 : 0);
    const t = (m.t - m.startup) / m.active;
    const want = Math.min(count, Math.floor(t * count) + 1);
    const target = (m.data.target as Fighter | null) ?? f.match.combat.aimTarget(f, 24, 1.2);
    while ((m.data.fired as number) < want) {
      const i = m.data.fired as number;
      m.data.fired = i + 1;
      const hand = f.rig.worldPos(i % 2 ? 'handL' : 'handR', new THREE.Vector3());
      const dir = f.aimVector(new THREE.Vector3());
      dir.x += rand(-0.5, 0.5);
      dir.z += rand(-0.5, 0.5);
      dir.y += rand(0.2, 0.7);
      dir.normalize();
      f.match.projectiles.spawn({
        owner: f,
        pos: hand,
        vel: dir.multiplyScalar(S.emberSwarm.speed),
        radius: 0.28,
        life: S.emberSwarm.life,
        homing: target ? S.emberSwarm.homing : 0,
        target,
        mesh: spark(0xffa030, 0.14),
        spec: spec(f, { name: S.emberSwarm.name, type: 'SWARM', damage: S.emberSwarm.damage, knockback: 1.5, hitstun: 0.22, hitstop: 0.02 }),
        emit: trailEmitter(0xffc040, 0xff3000, 40, [0.06, 0.12], 'cube'),
        onExpire: (p) => f.match.vfx.burst(p.pos, { count: 6, color: 0xffd04a, color2: 0xff3000, speed: [2, 5], life: [0.15, 0.3], size: [0.06, 0.12], shape: 'spark' }),
      });
      f.match.audio.play('ember', { pos: f.pos, vol: 0.5 });
    }
  },
};

const heatGuard = makeCounter(C.special, 'fire', (f, att) => {
  const m = f.match;
  const c = f.chest();
  fireBurst(m.vfx, c, 1.8);
  m.vfx.blastSphere(c, 0xff7a1a, C.special.radius, 0.35);
  m.vfx.shockwave(f.pos.clone().setY(f.groundY), 0xffc040, C.special.radius * 1.3, 0.4);
  m.audio.play('explosion', { pos: f.pos });
  const s = spec(f, { name: C.special.name, type: 'BLAST', damage: C.special.damage, knockback: C.special.knockback, lift: C.special.lift, ragdoll: true, heavy: true, noCounter: true, unblockable: true });
  const hits = radialHit(f, f.pos, C.special.radius, s);
  m.props.breakInRadius(f.pos, C.special.radius * 0.7);
  if (!hits.includes(att) && att.alive) fireball(f, c, att, C.special.damage, C.special.name);
});

const U = C.ultimate;
const meteorDive: MoveDef = {
  id: 'meteorDive',
  name: U.name,
  type: 'BLAST',
  desc: U.desc,
  anim: 'slam',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  moveMult: 0,
  isUltimate: true,
  ai: { min: 0, max: 14, kind: 'area' },
  onStart(f, m) {
    const tp = targetPoint(f, U.range, 7);
    m.data.target = tp.pos;
    m.data.tf = tp.target;
    f.match.vfx.marker(tp.pos, U.radius, 0xff5a1f, (U.startup + U.active) / 60 + 0.1);
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onUpdate(f, m) {
    const target = m.data.target as THREE.Vector3;
    if (m.phase === 'startup') {
      const tf = m.data.tf as Fighter | null;
      if (tf && tf.alive && tf.grounded) target.set(tf.pos.x, 0, tf.pos.z);
      const rising = m.t < 0.3;
      const to = _v.subVectors(target, f.pos).setY(0);
      m.lunge = new THREE.Vector3(to.x * 1.6, rising ? 18 : 0.6, to.z * 1.6);
      m.keepVy = false;
      f.match.vfx.burst(f.pos, { count: 3, color: 0xffd04a, color2: 0xff3000, speed: [1, 3], life: [0.3, 0.5], size: [0.3, 0.5], shape: 'puff' });
    }
  },
  onActiveStart(f, m) {
    const target = m.data.target as THREE.Vector3;
    const d = _v.set(target.x, target.y + 1.0, target.z).sub(f.pos);
    m.lunge = d.multiplyScalar(1 / Math.max(0.05, m.active));
    m.keepVy = false;
    f.match.audio.play('fireWhoosh', { pos: f.pos });
  },
  onActive(f) {
    f.match.vfx.burst(f.pos, { count: 8, color: 0xfff0a0, color2: 0xff3000, speed: [2, 6], life: [0.3, 0.5], size: [0.35, 0.6], shape: 'puff' });
  },
  onEndlagStart(f, m) {
    const target = m.data.target as THREE.Vector3;
    m.lunge = null;
    f.teleport(new THREE.Vector3(target.x, target.y + 1.02, target.z));
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const mt = f.match;
    const c = target.clone().setY(target.y + 0.5);
    fireBurst(mt.vfx, c, 3);
    mt.vfx.blastSphere(c, 0xff6a1a, U.radius, 0.45);
    mt.vfx.shockwave(target, 0xffd04a, U.radius * 1.8, 0.6);
    mt.vfx.shockwave(target, 0xff3000, U.radius * 1.2, 0.45);
    mt.vfx.flash(c, 0xffffff, 10, 0.3);
    mt.vfx.light(c, 0xff6a1a, 150, 0.6);
    mt.audio.play('bigExplosion', { pos: target });
    mt.camRig.addTrauma(f.isPlayer ? 0.9 : 0.4);
    mt.props.breakInRadius(c, U.radius * 0.8, 14);
    radialHit(f, target, U.radius, spec(f, { name: U.name, type: 'BLAST', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, armorPierce: true, noCounter: true, unblockable: true, status: 'burn' }), { height: 3 });
  },
};

// ---------------------------------------------------------------------------
export const VESTA: CharacterDef = {
  id: 'vesta',
  name: 'Vesta Ashgrove',
  title: 'The Kindler',
  element: 'fire',
  playstyle: 'Rushdown',
  blurb: 'A relentless brawler who fights from point-blank range, stacking Burn and never giving ground.',
  color: 0xff5a1f,
  ratings: { power: 4, speed: 4, range: 2, defense: 2, difficulty: 2 },
  numbers: C,
  buildRig: buildVestaRig,
  m1: makeM1Moves(C, 'fire'),
  skills: [flareJab, cinderSpray, risingFlame, emberSwarm],
  special: heatGuard,
  ultimate: meteorDive,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    burnOnHit: true,
    onStart(f) {
      const pts: { p: THREE.Vector3; t: number }[] = [];
      let acc = 0;
      let tick = 0;
      const A = C.awakening;
      f.match.addEffect({
        update(dt) {
          acc += dt;
          tick += dt;
          const moving = Math.hypot(f.vel.x, f.vel.z) > 1.5;
          if (f.awakened && f.alive && f.grounded && moving && acc >= A.trailInterval) {
            acc = 0;
            pts.push({ p: f.pos.clone().setY(f.groundY + 0.05), t: 0 });
          }
          for (const pt of pts) {
            pt.t += dt;
            if (Math.random() < dt * 9) f.match.vfx.burst(pt.p, { count: 1, color: 0xffd04a, color2: 0xff3000, speed: [0.2, 1], up: 2.5, life: [0.3, 0.6], size: [0.25, 0.4], shape: 'puff', radius: 0.4 });
          }
          while (pts.length && pts[0].t > A.trailLife) pts.shift();
          if (tick >= 0.25) {
            tick = 0;
            for (const e of f.enemies()) {
              for (const pt of pts) {
                if (Math.hypot(e.pos.x - pt.p.x, e.pos.z - pt.p.z) < A.trailRadius && Math.abs(e.pos.y - pt.p.y) < 1.8) {
                  e.addStatus('burn', 2, f);
                  break;
                }
              }
            }
          }
          return (f.awakened && f.alive) || pts.length > 0;
        },
      });
    },
  },
  onUpdate(f, dt) {
    const rate = f.awakened ? 14 : 5;
    const o = { count: 1, color: 0xffa040, color2: 0xff3000, speed: [0.2, 0.6] as [number, number], up: 1.5, life: [0.3, 0.55] as [number, number], size: [0.05, 0.1] as [number, number], shape: 'cube' as const };
    emitFrom(f, 'handL', dt, rate, o);
    emitFrom(f, 'handR', dt, rate, o);
    emitFrom(f, 'neck', dt, f.awakened ? 10 : 3, { ...o, up: 2.5 });
  },
  ai: { preferredRange: 2.2, style: 'rush' },
};

