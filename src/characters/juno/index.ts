import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { lunge, meleeSweep, radialHit, spec } from '../../combat/actions';
import { spark } from '../../combat/fxmesh';
import { ARENA_RADIUS } from '../../world/arena';
import { rand, randomUnit, TAU } from '../../core/math';
import { buildJunoRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';
import type { JointName } from '../../render/rig';

const C = CHARACTERS.juno;
const S = C.skills;
const _v = new THREE.Vector3();
const YELLOW = 0xfff27a;

function zapBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.flash(p, 0xfffbd0, 2.5 * scale, 0.12);
  vfx.burst(p, { count: Math.round(16 * scale), color: 0xffffff, color2: 0xffe02a, speed: [6, 14 * scale], life: [0.1, 0.3], size: [0.05, 0.1], shape: 'spark', drag: 3 });
  for (let i = 0; i < Math.round(3 * scale); i++) vfx.bolt(p, p.clone().add(randomUnit().multiplyScalar(rand(0.8, 1.8) * scale)), YELLOW, { width: 0.06, segments: 4, branches: 0 });
}

function chainTo(f: Fighter, from: Fighter, exclude: Fighter[], range: number, s: HitSpec): Fighter | null {
  let best: Fighter | null = null;
  let bd = range;
  for (const e of f.enemies()) {
    if (exclude.includes(e)) continue;
    const d = e.pos.distanceTo(from.pos);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  if (!best) return null;
  f.match.vfx.bolt(from.chest(), best.chest(), YELLOW, { width: 0.1, segments: 10, branches: 2, life: 0.25 });
  f.match.audio.play('zap', { pos: best.pos });
  f.match.combat.applyHit(f, best, s, from.pos);
  return best;
}

// ---------------------------------------------------------------------------
const blinkStep: MoveDef = {
  id: 'blinkStep',
  name: S.blinkStep.name,
  type: 'BLAST',
  desc: S.blinkStep.desc,
  anim: 'blink',
  startup: S.blinkStep.startup,
  active: S.blinkStep.active,
  endlag: S.blinkStep.endlag,
  cooldown: S.blinkStep.cooldown,
  damage: S.blinkStep.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 20, kind: 'mobility' },
  onActiveStart(f) {
    const mt = f.match;
    const I = f.intent;
    const dir = I.move.lengthSq() > 0.01 ? new THREE.Vector3(I.move.x, 0, I.move.y).normalize() : f.forward(new THREE.Vector3());
    let dist = S.blinkStep.distance;
    const hit = mt.physics.castRay(f.pos, dir, dist + 0.6, undefined, f.body);
    if (hit) dist = Math.max(0, hit.dist - 0.7);
    const from = f.pos.clone();
    const to = from.clone().addScaledVector(dir, dist);
    const r = Math.hypot(to.x, to.z);
    if (r > ARENA_RADIUS - 1 && Math.hypot(from.x, from.z) <= ARENA_RADIUS - 1) to.multiplyScalar((ARENA_RADIUS - 1) / r).setY(from.y);
    f.teleport(to);
    f.invuln = Math.max(f.invuln, 0.15);
    mt.audio.play('teleport', { pos: to });
    mt.vfx.bolt(from, to, YELLOW, { width: 0.16, segments: 8, branches: 2, life: 0.25 });
    zapBurst(mt.vfx, from, 0.8);
    zapBurst(mt.vfx, to, 1.2);
    mt.vfx.burst(from, { count: 14, color: 0xffe02a, speed: [0.5, 2], life: [0.3, 0.5], size: [0.12, 0.2], shape: 'cube', radius: 0.5 });
    radialHit(f, to, S.blinkStep.radius, spec(f, { name: S.blinkStep.name, type: 'BLAST', damage: S.blinkStep.damage, knockback: 4, lift: 3, hitstun: 0.35 }));
  },
};

const arcBolt: MoveDef = {
  id: 'arcBolt',
  name: S.arcBolt.name,
  type: 'PROJECTILE',
  desc: S.arcBolt.desc,
  anim: 'castForward',
  startup: S.arcBolt.startup,
  active: S.arcBolt.active,
  endlag: S.arcBolt.endlag,
  cooldown: S.arcBolt.cooldown,
  damage: S.arcBolt.damage,
  canAir: true,
  track: true,
  ai: { min: 3, max: 22, kind: 'ranged' },
  onActiveStart(f) {
    const mt = f.match;
    mt.audio.play('zap', { pos: f.pos });
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    const target = mt.combat.aimTarget(f, 30, 0.25);
    let last = hand.clone();
    mt.projectiles.spawn({
      owner: f,
      pos: hand,
      vel: f.aimVector(new THREE.Vector3()).multiplyScalar(S.arcBolt.speed),
      radius: 0.35,
      life: 0.9,
      homing: target ? 3 : 0,
      target,
      mesh: spark(YELLOW, 0.2),
      spec: spec(f, { name: S.arcBolt.name, type: 'PROJECTILE', damage: S.arcBolt.damage, knockback: 4, hitstun: 0.38, status: 'shocked', statusTime: S.arcBolt.shockTime }),
      emit: (p) => {
        mt.vfx.bolt(last, p.pos, YELLOW, { width: 0.06, segments: 3, branches: 0, life: 0.12, jag: 0.25 });
        last = p.pos.clone();
      },
      onExpire: (p) => zapBurst(mt.vfx, p.pos, 0.8),
    });
  },
};

const chainStrike: MoveDef = {
  id: 'chainStrike',
  name: S.chainStrike.name,
  type: 'STRIKE',
  desc: S.chainStrike.desc,
  anim: 'dashPunch',
  startup: S.chainStrike.startup,
  active: S.chainStrike.active,
  endlag: S.chainStrike.endlag,
  cooldown: S.chainStrike.cooldown,
  damage: S.chainStrike.damage,
  track: true,
  ai: { min: 1.5, max: 7, kind: 'melee' },
  onActiveStart(f, m) {
    lunge(f, m, S.chainStrike.dashSpeed);
    f.match.audio.play('zap', { pos: f.pos });
  },
  onActive(f, m) {
    f.match.vfx.burst(f.chest(), { count: 2, color: YELLOW, speed: [0.5, 2], life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark' });
    if (m.connected) return;
    const hits = meleeSweep(f, m, {
      range: S.chainStrike.range,
      arc: 80,
      max: 1,
      spec: spec(f, { name: S.chainStrike.name, type: 'STRIKE', damage: S.chainStrike.damage, knockback: 7, lift: 3, hitstun: 0.5, heavy: true }),
    });
    if (hits.length) {
      m.lunge?.multiplyScalar(0.1);
      zapBurst(f.match.vfx, hits[0].chest(), 1);
      const s = spec(f, { name: S.chainStrike.name, type: 'STRIKE', damage: S.chainStrike.chainDamage, knockback: 3, hitstun: 0.45, stunKind: 'shock' });
      const chain: Fighter[] = [hits[0]];
      let from = hits[0];
      const jumps = f.awakened ? 3 : 1;
      for (let i = 0; i < jumps; i++) {
        const next = chainTo(f, from, chain, S.chainStrike.chainRange, s);
        if (!next) break;
        chain.push(next);
        from = next;
      }
    }
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
};

const staticField: MoveDef = {
  id: 'staticField',
  name: S.staticField.name,
  type: 'ZONE',
  desc: S.staticField.desc,
  anim: 'castDown',
  startup: S.staticField.startup,
  active: S.staticField.active,
  endlag: S.staticField.endlag,
  cooldown: S.staticField.cooldown,
  damage: S.staticField.damage,
  ai: { min: 0, max: 5, kind: 'area', weight: 0.7 },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.pos.clone().setY(f.groundY);
    mt.audio.play('thunder', { pos: c, vol: 0.6 });
    zapBurst(mt.vfx, c.clone().setY(c.y + 0.3), 1.4);
    const zapped = new Map<Fighter, number>();
    mt.zones.spawn({
      owner: f,
      pos: c,
      radius: S.staticField.radius,
      life: S.staticField.life,
      color: 0xffe02a,
      fill: 0.2,
      tick: S.staticField.tick,
      onTick: (_z, inside) => {
        for (const e of inside) mt.combat.dot(e, S.staticField.tickDamage, f, S.staticField.name, true);
      },
      onInside: (z, e) => {
        if (e.state !== 'dash') return;
        const last = zapped.get(e) ?? -10;
        if (z.age - last < 1) return;
        zapped.set(e, z.age);
        mt.vfx.bolt(z.pos.clone().setY(z.pos.y + 0.2), e.chest(), YELLOW, { width: 0.12, segments: 8, branches: 2, life: 0.25 });
        zapBurst(mt.vfx, e.chest(), 1.2);
        mt.audio.play('zap', { pos: e.pos });
        mt.combat.applyHit(f, e, spec(f, { name: S.staticField.name, type: 'ZONE', damage: S.staticField.damage, knockback: 2, hitstun: S.staticField.stun, stunKind: 'shock', status: 'shocked', heavy: true }), e.pos);
      },
      onUpdate: (z, dt) => {
        if (Math.random() < dt * 10) {
          const a = Math.random() * TAU;
          const r1 = rand(0.5, z.radius);
          const r2 = rand(0.5, z.radius);
          const a2 = a + rand(-0.8, 0.8);
          mt.vfx.bolt(
            new THREE.Vector3(z.pos.x + Math.cos(a) * r1, z.pos.y + 0.15, z.pos.z + Math.sin(a) * r1),
            new THREE.Vector3(z.pos.x + Math.cos(a2) * r2, z.pos.y + 0.15, z.pos.z + Math.sin(a2) * r2),
            YELLOW,
            { width: 0.05, segments: 5, branches: 0, life: 0.12, jag: 0.3 },
          );
        }
      },
    });
  },
};

const grounded = makeCounter(C.special, 'lightning', (f, att) => {
  const mt = f.match;
  const c = f.chest();
  zapBurst(mt.vfx, c, 1.8);
  mt.vfx.shockwave(f.pos.clone().setY(f.groundY), YELLOW, 4, 0.4);
  mt.audio.play('thunder', { pos: f.pos });
  if (!att.alive) return;
  mt.vfx.bolt(c, att.chest(), YELLOW, { width: 0.2, segments: 14, branches: 3, life: 0.35 });
  mt.vfx.bolt(c, att.chest(), 0xffffff, { width: 0.08, segments: 10, branches: 0, life: 0.3 });
  mt.combat.applyHit(f, att, spec(f, { name: C.special.name, type: 'BLAST', damage: C.special.damage, knockback: 6, lift: 4, hitstun: C.special.stun, stunKind: 'shock', status: 'shocked', heavy: true, noCounter: true, unblockable: true }), c);
});

const U = C.ultimate;
const skyStrike: MoveDef = {
  id: 'skyStrike',
  name: U.name,
  type: 'BLAST',
  desc: U.desc,
  anim: 'castUp',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  isUltimate: true,
  ai: { min: 0, max: 18, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    f.match.vfx.bolt(f.chest(), f.chest().setY(f.pos.y + 25), YELLOW, { width: 0.25, segments: 12, branches: 2, life: 0.4 });
  },
  onActiveStart(f) {
    const mt = f.match;
    const targets = f.enemies().filter((e) => e.pos.distanceTo(f.pos) <= U.range);
    for (const t of targets) {
      const p = t.pos.clone().setY(Math.max(0, t.groundY));
      mt.vfx.marker(p, 1.8, YELLOW, U.delay);
      let el = 0;
      mt.addEffect({
        update(dt) {
          el += dt;
          if (el < U.delay - 0.15 && t.alive) p.set(t.pos.x, Math.max(0, t.groundY), t.pos.z);
          if (Math.random() < dt * 20) mt.vfx.burst(p.clone().setY(p.y + rand(0, 2)), { count: 1, color: YELLOW, speed: [1, 3], life: [0.1, 0.2], size: [0.04, 0.08], shape: 'spark' });
          if (el >= U.delay) {
            const top = p.clone().setY(p.y + 28);
            mt.vfx.bolt(top, p, YELLOW, { width: 0.4, segments: 16, branches: 4, life: 0.4, jag: 1.2 });
            mt.vfx.bolt(top, p, 0xffffff, { width: 0.15, segments: 12, branches: 0, life: 0.35, jag: 0.8 });
            mt.vfx.flash(p.clone().setY(p.y + 1), 0xffffff, 7, 0.25);
            mt.vfx.shockwave(p, YELLOW, 4, 0.4);
            mt.vfx.light(p.clone().setY(p.y + 2), 0xffe02a, 140, 0.4);
            zapBurst(mt.vfx, p.clone().setY(p.y + 0.5), 1.6);
            mt.audio.play('thunder', { pos: p, vol: 1.3 });
            mt.camRig.addTrauma(f.isPlayer || t.isPlayer ? 0.6 : 0.2);
            radialHit(f, p, 2.2, spec(f, { name: U.name, type: 'BLAST', damage: U.damage, knockback: 4, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'shocked' }), { height: 3.5 });
            return false;
          }
          return true;
        },
      });
    }
    if (!targets.length) mt.hud.popup('NO TARGETS', f.pos, 0xaaaaaa, 'small');
  },
};

// ---------------------------------------------------------------------------
const LIMBS: JointName[] = ['handL', 'handR', 'elbowL', 'elbowR', 'footL', 'footR', 'kneeL', 'kneeR'];

export const JUNO: CharacterDef = {
  id: 'juno',
  name: 'Juno Voss',
  title: 'The Livewire',
  element: 'lightning',
  playstyle: 'Speed',
  blurb: 'A blur of crackling energy who blinks in, strikes, and is gone before the thunder lands.',
  color: 0xffd21a,
  ratings: { power: 3, speed: 5, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildJunoRig,
  m1: makeM1Moves(C, 'lightning'),
  skills: [blinkStep, arcBolt, chainStrike, staticField],
  special: grounded,
  ultimate: skyStrike,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    speedMult: C.awakening.speedMult,
  },
  onHitDealt(f, target, s) {
    if (!f.awakened || !s.isM1) return;
    chainTo(f, target, [target], C.awakening.chainRange, spec(f, { name: C.awakening.name, type: 'STRIKE', damage: C.awakening.chainDamage, knockback: 2, hitstun: 0.25, silent: true }));
  },
  onUpdate(f, dt) {
    // Crackling sparks along the limbs
    const rate = f.awakened ? 18 : 5;
    if (Math.random() < dt * rate) {
      const j = LIMBS[Math.floor(Math.random() * LIMBS.length)];
      const p = f.rig.worldPos(j, _v).clone();
      f.match.vfx.bolt(p, p.clone().add(randomUnit().multiplyScalar(rand(0.25, 0.5))), YELLOW, { width: 0.035, segments: 3, branches: 0, life: 0.08, jag: 0.15 });
    }
    if (f.awakened && f.state === 'free' && Math.hypot(f.vel.x, f.vel.z) > 6 && Math.random() < dt * 30) {
      f.match.vfx.burst(f.pos, { count: 1, color: YELLOW, speed: [0.2, 0.8], life: [0.2, 0.4], size: [0.1, 0.18], shape: 'cube', radius: 0.4 });
    }
  },
  ai: { preferredRange: 2.4, style: 'speed' },
};
