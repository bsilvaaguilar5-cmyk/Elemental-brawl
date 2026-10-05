import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec } from '../../combat/actions';
import { rush, launcher, flurry, type Flavor } from '../../combat/melee';
import { ARENA_RADIUS } from '../../world/arena';
import { distPointSegment, rand, randomUnit, TAU, yawOf } from '../../core/math';
import { buildJunoRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';
import type { JointName } from '../../render/rig';

const C = CHARACTERS.juno;
const S = C.skills;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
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

const volt = (shockTime?: number): Flavor => ({ element: 'lightning', status: shockTime ? 'shocked' : undefined, statusTime: shockTime, fx: (f, at, power) => zapBurst(f.match.vfx, at, 0.4 + power * 0.5) });

function limbSparks(f: Fighter, j: JointName): void {
  const p = f.rig.worldPos(j, _v).clone();
  f.match.vfx.bolt(p, p.clone().add(randomUnit().multiplyScalar(rand(0.3, 0.6))), YELLOW, { width: 0.04, segments: 3, branches: 0, life: 0.08, jag: 0.15 });
}

// ---------------------------------------------------------------------------
// Blink Strike: flash along a line and stop on the first enemy in it.
const BS = S.blinkStrike;
const blinkStrike: MoveDef = {
  id: 'blinkStrike',
  name: BS.name,
  type: 'RUSH',
  desc: BS.desc,
  anim: 'dashPunch',
  startup: BS.startup,
  active: BS.active,
  endlag: BS.endlag,
  cooldown: BS.cooldown,
  damage: BS.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: 9, kind: 'melee', weight: 1.3 },
  onStart(f, m) {
    m.data.target = f.match.combat.aimTarget(f, BS.distance + 2, 0.7);
  },
  onActiveStart(f) {
    const mt = f.match;
    const t = f.match.combat.aimTarget(f, BS.distance + 2, 0.7);
    const dir = t ? _v.subVectors(t.pos, f.pos).setY(0).normalize() : f.forward(_v);
    f.facing = yawOf(dir.x, dir.z);
    let dist = BS.distance * (f.awakened ? 1.25 : 1);
    const wall = mt.physics.castRay(f.pos, dir, dist + 0.6, undefined, f.body);
    if (wall) dist = Math.max(0, wall.dist - 0.7);
    const from = f.pos.clone();
    let end = from.clone().addScaledVector(dir, dist);
    // First enemy along the path
    let hit: Fighter | null = null;
    let best = Infinity;
    for (const e of f.enemies()) {
      if (distPointSegment(_a.copy(e.pos).setY(from.y), from, end) > BS.width + 0.45) continue;
      const along = _a.subVectors(e.pos, from).dot(dir);
      if (along > 0 && along < best) {
        best = along;
        hit = e;
      }
    }
    if (hit) end = from.clone().addScaledVector(dir, Math.max(0, best - 1.1));
    const r = Math.hypot(end.x, end.z);
    if (r > ARENA_RADIUS - 1) end.multiplyScalar((ARENA_RADIUS - 1) / r).setY(from.y);
    f.teleport(end);
    f.invuln = Math.max(f.invuln, 0.12);
    mt.audio.play('teleport', { pos: end });
    mt.vfx.bolt(from, end, YELLOW, { width: 0.18, segments: 9, branches: 2, life: 0.25 });
    mt.vfx.bolt(from, end, 0xffffff, { width: 0.07, segments: 6, branches: 0, life: 0.2 });
    zapBurst(mt.vfx, from, 0.7);
    zapBurst(mt.vfx, end, 1);
    if (hit) {
      mt.combat.applyHit(f, hit, spec(f, { name: BS.name, type: 'RUSH', damage: BS.damage * (f.awakened ? 1.25 : 1), knockback: BS.knockback, lift: BS.lift, hitstun: 0.5, heavy: true, status: 'shocked', statusTime: BS.shockTime, dir: dir.clone() }), end);
      zapBurst(mt.vfx, hit.chest(), 1.2);
    }
  },
};

const chainStrike = rush('chainStrike', S.chainStrike, volt(), {
  anim: 'dashPunch',
  trail: (f) => f.match.vfx.burst(f.chest(), { count: 2, color: YELLOW, speed: [0.5, 2], life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark' }),
  onHit: (f, target) => {
    const s = spec(f, { name: S.chainStrike.name, type: 'RUSH', damage: S.chainStrike.chainDamage, knockback: 3, hitstun: 0.45, stunKind: 'shock' });
    const chain: Fighter[] = [target];
    let from = target;
    const jumps = f.awakened ? 3 : 1;
    for (let i = 0; i < jumps; i++) {
      const next = chainTo(f, from, chain, S.chainStrike.chainRange, s);
      if (!next) break;
      chain.push(next);
      from = next;
    }
  },
});

const thunderKnee = launcher('thunderKnee', S.thunderKnee, volt(S.thunderKnee.shockTime), {
  anim: 'risingKnee',
  trail: (f) => limbSparks(f, 'kneeR'),
});

const voltFlurry = flurry('voltFlurry', S.voltFlurry, volt(S.voltFlurry.shockTime), {
  anims: ['kick', 'knee'],
  finisherAnim: 'axeKick',
  trail: (f) => {
    limbSparks(f, 'footR');
    limbSparks(f, 'footL');
  },
});

// ---------------------------------------------------------------------------
// Thousand Volts: blink around the target striking from every side, then a thunder kick.
const U = C.ultimate;
const thousandVolts: MoveDef = {
  id: 'thousandVolts',
  name: U.name,
  type: 'RUSH',
  desc: U.desc,
  anim: 'kick',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  moveMult: 0,
  isUltimate: true,
  noCancel: true,
  ai: { min: 0, max: 12, kind: 'melee' },
  onStart(f, m) {
    m.data.tf = f.match.combat.aimTarget(f, U.range, 1.2) ?? f.match.combat.nearestEnemy(f, U.range);
    m.data.n = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    f.match.vfx.bolt(f.chest(), f.chest().setY(f.pos.y + 20), YELLOW, { width: 0.25, segments: 12, branches: 2, life: 0.4 });
  },
  onActive(f, m) {
    const t = m.data.tf as Fighter | null;
    const mt = f.match;
    if (!t || !t.alive) return;
    const step = m.active / (U.strikes + 1);
    const n = m.data.n as number;
    if (m.t - m.startup < n * step || n >= U.strikes) return;
    m.data.n = n + 1;
    // Appear on a different side of the target each time.
    const a = (n / U.strikes) * TAU + rand(-0.3, 0.3);
    const p = t.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.3, 0.2 * (n % 2), Math.sin(a) * 1.3));
    const from = f.pos.clone();
    f.teleport(p);
    f.facing = yawOf(t.pos.x - p.x, t.pos.z - p.z);
    m.data.anim = n % 2 ? 'spinKick' : 'jabR';
    mt.vfx.bolt(from, p, YELLOW, { width: 0.12, segments: 6, branches: 1, life: 0.15 });
    zapBurst(mt.vfx, t.chest(), 0.9);
    mt.audio.play('zap', { pos: t.pos });
    t.body.setLinvel({ x: 0, y: 1.5, z: 0 }, true);
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'RUSH', damage: U.damage, knockback: 1, hitstun: 0.5, stunKind: 'shock', unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.04, silent: true }), p);
  },
  onEndlagStart(f, m) {
    const t = m.data.tf as Fighter | null;
    const mt = f.match;
    m.data.anim = 'axeKick';
    if (!t || !t.alive) return;
    const top = t.pos.clone().setY(t.pos.y + 2.2);
    f.teleport(top.clone().addScaledVector(f.forward(_v), -0.8));
    mt.vfx.bolt(top.clone().setY(top.y + 25), t.pos.clone().setY(Math.max(0, t.groundY)), YELLOW, { width: 0.45, segments: 16, branches: 4, life: 0.4, jag: 1.2 });
    mt.vfx.bolt(top.clone().setY(top.y + 25), t.pos.clone().setY(Math.max(0, t.groundY)), 0xffffff, { width: 0.16, segments: 12, branches: 0, life: 0.35, jag: 0.8 });
    mt.vfx.flash(t.chest(), 0xffffff, 8, 0.25);
    mt.vfx.shockwave(t.pos.clone().setY(Math.max(0, t.groundY) + 0.05), YELLOW, 5, 0.45);
    mt.vfx.light(t.chest(), 0xffe02a, 150, 0.4);
    zapBurst(mt.vfx, t.chest(), 2);
    mt.audio.play('thunder', { pos: t.pos, vol: 1.4 });
    mt.camRig.addTrauma(f.isPlayer || t.isPlayer ? 0.8 : 0.3);
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'RUSH', damage: U.finalDamage, knockback: 6, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'shocked' }), top);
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
  blurb: 'A blur of crackling energy who blinks in, strings lightning-fast kicks together and is gone before the thunder lands.',
  color: 0xffd21a,
  ratings: { power: 3, speed: 5, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildJunoRig,
  m1: makeM1Moves(C, 'lightning'),
  skills: [blinkStrike, chainStrike, thunderKnee, voltFlurry],
  ultimate: thousandVolts,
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
    if (Math.random() < dt * rate) limbSparks(f, LIMBS[Math.floor(Math.random() * LIMBS.length)]);
    if (f.awakened && f.state === 'free' && Math.hypot(f.vel.x, f.vel.z) > 6 && Math.random() < dt * 30) {
      f.match.vfx.burst(f.pos, { count: 1, color: YELLOW, speed: [0.2, 0.8], life: [0.2, 0.4], size: [0.1, 0.18], shape: 'cube', radius: 0.4 });
    }
  },
  ai: { preferredRange: 2.4, style: 'speed' },
};

