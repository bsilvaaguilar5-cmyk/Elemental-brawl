import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, spec } from '../../combat/actions';
import { acrobat, flurry, variant, type Flavor } from '../../combat/melee';
import { linkCombos } from '../shared';
import { ARENA_RADIUS } from '../../world/arena';
import { rand, randomUnit, TAU, yawOf } from '../../core/math';
import { buildJunoRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';
import type { JointName } from '../../render/rig';

const C = CHARACTERS.juno;
const S = C.skills;
const X = C.combos;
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

const volt = (shockTime?: number): Flavor => ({ element: 'lightning', status: shockTime ? 'shocked' : undefined, statusTime: shockTime, fx: (f, at, power) => zapBurst(f.match.vfx, at, 0.4 + power * 0.5) });

function limbSparks(f: Fighter, j: JointName): void {
  const p = f.rig.worldPos(j, _v).clone();
  f.match.vfx.bolt(p, p.clone().add(randomUnit().multiplyScalar(rand(0.3, 0.6))), YELLOW, { width: 0.04, segments: 3, branches: 0, life: 0.08, jag: 0.15 });
}

// ---------------------------------------------------------------------------
// Static: three charge pips built by landing hits. Volt Flurry dumps them all.
// Each pip also makes her a little faster.
// ---------------------------------------------------------------------------
const STATIC: ResourceDef = {
  name: 'Static',
  max: 3,
  pips: 3,
  color: 0xffe02a,
  onHit: 0.2,
  onAbilityHit: 0.4,
  regen: -0.15,
  delay: 4,
  speedMult: (f) => 1 + 0.05 * Math.floor(f.res),
  label: (f) => `Static ${Math.floor(f.res)}/3`,
  update(f, dt) {
    if (f.awakened) f.res = Math.min(3, f.res + 0.15 * dt);
    if (f.res >= 1 && Math.random() < dt * f.res * 4) limbSparks(f, LIMBS[Math.floor(Math.random() * LIMBS.length)]);
  },
};

// ---------------------------------------------------------------------------
/** Pinball mobility: hop through up to three enemies in sequence. */
const AD = S.arcDash;
const arcDash: MoveDef = {
  id: 'arcDash',
  name: AD.name,
  type: 'RUSH',
  desc: AD.desc,
  anim: 'dashPunch',
  startup: AD.startup,
  active: AD.active,
  endlag: AD.endlag,
  cooldown: AD.cooldown,
  damage: AD.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: AD.range, kind: 'melee', weight: 1.3 },
  onStart(f, m) {
    // Plan the chain: aim target first, then the closest unvisited enemy each hop.
    const path: Fighter[] = [];
    const first = f.match.combat.aimTarget(f, AD.range, 0.8);
    if (first) {
      path.push(first);
      while (path.length < AD.hops + (f.awakened ? 1 : 0)) {
        const from = path[path.length - 1];
        let best: Fighter | null = null;
        let bd = AD.chainRange;
        for (const e of f.enemies()) {
          if (path.includes(e) || e.hidden) continue;
          const d = e.pos.distanceTo(from.pos);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (!best) break;
        path.push(best);
      }
    }
    m.data.path = path;
    m.data.hop = 0;
    m.data.next = 0;
  },
  onActive(f, m) {
    const mt = f.match;
    const path = m.data.path as Fighter[];
    const t = m.t - m.startup;
    if (t < (m.data.next as number)) return;
    const hop = m.data.hop as number;
    if (!path.length) {
      if (hop > 0) return;
      // Nothing to chain: a straight lightning blink.
      m.data.hop = 1;
      const dir = f.forward(new THREE.Vector3());
      let dist = AD.distance;
      const wall = mt.physics.castRay(f.pos, dir, dist + 0.6, undefined, f.body);
      if (wall) dist = Math.max(0, wall.dist - 0.7);
      blinkTo(f, clampArena(f.pos.clone().addScaledVector(dir, dist)));
      return;
    }
    if (hop >= path.length) return;
    m.data.hop = hop + 1;
    m.data.next = t + (m.active / (path.length + 1));
    const e = path[hop];
    if (!e.alive) return;
    // Land just behind the target, facing the next one.
    const dir = _v.subVectors(e.pos, f.pos).setY(0);
    if (dir.lengthSq() < 0.01) f.forward(dir);
    dir.normalize();
    const end = clampArena(e.pos.clone().addScaledVector(dir, 1.2).setY(Math.max(e.pos.y, f.pos.y)));
    blinkTo(f, end);
    f.facing = yawOf(dir.x, dir.z);
    mt.combat.applyHit(f, e, spec(f, { name: AD.name, type: 'RUSH', damage: AD.damage * (f.awakened ? 1.25 : 1), knockback: AD.knockback, lift: AD.lift, hitstun: 0.45, status: 'shocked', statusTime: AD.shockTime, dir: dir.clone(), hitstop: 0.03 }), end);
    zapBurst(mt.vfx, e.chest(), 1);
  },
};

function clampArena(p: THREE.Vector3): THREE.Vector3 {
  const r = Math.hypot(p.x, p.z);
  if (r > ARENA_RADIUS - 1) {
    p.x *= (ARENA_RADIUS - 1) / r;
    p.z *= (ARENA_RADIUS - 1) / r;
  }
  return p;
}

function blinkTo(f: Fighter, end: THREE.Vector3): void {
  const mt = f.match;
  const from = f.pos.clone();
  f.teleport(end);
  f.invuln = Math.max(f.invuln, 0.1);
  mt.audio.play('teleport', { pos: end });
  mt.vfx.bolt(from, end, YELLOW, { width: 0.18, segments: 9, branches: 2, life: 0.25 });
  mt.vfx.bolt(from, end, 0xffffff, { width: 0.07, segments: 6, branches: 0, life: 0.2 });
  zapBurst(mt.vfx, from, 0.6);
}

/** Two stacks of Shocked = Overload (consumed by the next hit, which stuns for over a second). */
function overload(f: Fighter, t: Fighter, time: number): void {
  t.removeStatus('shocked');
  t.addStatus('shocked', time, f, 2);
  zapBurst(f.match.vfx, t.chest(), 1.2);
  f.match.vfx.shockwave(t.chest(), YELLOW, 2.2, 0.25, { normal: f.forward(new THREE.Vector3()) });
  f.match.hud.popup('OVERLOADED', t.pos, YELLOW, 'small');
}

/** Setup flip: a scissor kick that Overloads the target. */
const SC = S.stormScissors;
const stormScissors = acrobat('stormScissors', SC, volt(), {
  anim: 'scissorKick',
  leap: [7, 4],
  single: true,
  ai: { min: 0, max: 2.8, kind: 'melee', weight: 1.1 },
  trail: (f) => {
    limbSparks(f, 'footR');
    limbSparks(f, 'footL');
  },
  onHit: (f, t) => overload(f, t, SC.overloadTime),
});

/** Long launcher: a flying knee that covers 6 m before it connects. */
const TK = S.thunderKnee;
const thunderKnee: MoveDef = {
  id: 'thunderKnee',
  name: TK.name,
  type: 'LAUNCHER',
  desc: TK.desc,
  anim: 'risingKnee',
  startup: TK.startup,
  active: TK.active,
  endlag: TK.endlag,
  cooldown: TK.cooldown,
  damage: TK.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 1.5, max: TK.distance + 1, kind: 'melee', weight: 1.2 },
  onActiveStart(f, m) {
    const t = f.match.combat.aimTarget(f, TK.distance + 2, 0.7);
    const dir = f.forward(new THREE.Vector3());
    if (t) dir.subVectors(t.chest(), f.chest()).normalize();
    if (f.grounded) dir.y = Math.max(0, dir.y);
    f.facing = yawOf(dir.x, dir.z);
    m.data.dir = dir;
    m.lunge = dir.clone().multiplyScalar(TK.distance / m.active);
    m.keepVy = false;
    f.match.audio.play('dash', { pos: f.pos, pitch: 1.2 });
  },
  onActive(f, m) {
    limbSparks(f, 'kneeR');
    f.match.vfx.burst(f.chest(), { count: 2, color: YELLOW, color2: 0xffffff, speed: [1, 3], dir: (m.data.dir as THREE.Vector3).clone().negate(), spread: 0.3, life: [0.15, 0.3], size: [0.06, 0.12], shape: 'spark', stretch: 3 });
    if (m.connected) return;
    const hits = meleeSweep(f, m, { range: TK.range, arc: 110, height: 2.4, max: 1, spec: spec(f, { name: TK.name, type: 'LAUNCHER', damage: TK.damage * (f.awakened ? 1.25 : 1), knockback: TK.knockback, lift: TK.lift, ragdoll: true, ragdollTime: 1, heavy: true, status: 'shocked', statusTime: TK.shockTime }) });
    if (hits.length) {
      m.connected = true;
      zapBurst(f.match.vfx, hits[0].chest(), 1.2);
      m.lunge = null;
      f.body.setLinvel({ x: f.vel.x * 0.3, y: TK.selfLift, z: f.vel.z * 0.3 }, true);
      f.airJumps = 0;
      f.airDashes = 0;
      m.t = Math.max(m.t, m.startup + m.active);
    }
  },
  onEndlagStart(f, m) {
    if (!m.connected) {
      const dir = m.data.dir as THREE.Vector3;
      f.body.setLinvel({ x: dir.x * 4, y: Math.min(2, f.vel.y), z: dir.z * 4 }, true);
    }
    m.lunge = null;
  },
};

/** Resource dump: Static pips speed the flurry up and power the finisher. */
const VF = S.voltFlurry;
const baseFlurry = flurry('voltFlurry', VF, volt(), {
  anims: ['raveL', 'raveR'],
  finisherAnim: 'axeKick',
  trail: (f) => {
    limbSparks(f, 'footR');
    limbSparks(f, 'footL');
  },
  onHit: (f, t, m) => {
    const pips = (m.data.pips as number) ?? 0;
    if (pips <= 0) return;
    const mt = f.match;
    mt.combat.dot(t, VF.pipDamage * pips * f.damageMult(), f, VF.name);
    zapBurst(mt.vfx, t.chest(), 0.8 + pips * 0.4);
    if (pips >= 3) {
      const g = t.pos.clone().setY(Math.max(0, t.groundY));
      mt.vfx.bolt(g.clone().setY(g.y + 22), g, YELLOW, { width: 0.4, segments: 14, branches: 3, life: 0.35, jag: 1 });
      mt.vfx.shockwave(g.clone().setY(g.y + 0.05), YELLOW, 4, 0.35);
      mt.audio.play('thunder', { pos: t.pos });
      t.addStatus('shocked', 4, f);
      mt.hud.popup('FULL DISCHARGE', t.pos, YELLOW, 'big');
    }
  },
});
const voltFlurry: MoveDef = {
  ...baseFlurry,
  onStart(f, m) {
    m.data.pips = Math.floor(f.res);
    f.res = 0;
    baseFlurry.onStart?.(f, m);
  },
  onActive(f, m, dt) {
    const before = m.data.next as number;
    baseFlurry.onActive?.(f, m, dt);
    const pips = m.data.pips as number;
    // Faster strikes per pip spent.
    if (pips > 0 && m.data.next !== before) m.data.next = (m.data.next as number) - VF.hitInterval * 0.18 * pips;
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Thunder Knee -> Volt Flurry: an aerial kick storm that spikes the target down. */
const skyfallRave = acrobat('skyfallRave', X.skyfallRave, volt(4), {
  anim: 'raveL',
  anims: ['raveL', 'raveR'],
  dive: [3, 0],
  every: 0.06,
  spike: true,
  ai: { min: 0, max: 3, kind: 'melee', weight: 1.3 },
  trail: (f) => {
    limbSparks(f, 'footR');
    limbSparks(f, 'footL');
  },
  onHit: (f, t) => {
    const g = t.pos.clone().setY(Math.max(0, t.groundY));
    f.match.vfx.bolt(t.chest().setY(t.pos.y + 8), g, YELLOW, { width: 0.3, segments: 10, branches: 2, life: 0.25 });
    f.match.audio.play('thunder', { pos: t.pos, vol: 0.7 });
  },
});

/** Arc Dash -> Thunder Knee: a homing knee off the last target. */
const reboundKnee = acrobat('reboundKnee', X.reboundKnee, volt(4), {
  anim: 'risingKnee',
  dive: [30, 0],
  home: true,
  single: true,
  selfLift: 12,
  ai: { min: 0, max: 10, kind: 'melee', weight: 1.3 },
  trail: (f) => limbSparks(f, 'kneeR'),
  onHit: (f, t) => overload(f, t, X.reboundKnee.overloadTime),
});

/** Storm Scissors -> Arc Dash: every hop Overloads. */
const chainOverload = variant(arcDash, {
  id: 'chainOverload',
  name: X.chainOverload.name,
  desc: X.chainOverload.desc,
  anim: 'corkscrew',
  onHitTarget: (f, t) => overload(f, t, X.chainOverload.overloadTime),
});

const COMBOS = linkCombos('juno', [
  [thunderKnee, voltFlurry, skyfallRave],
  [arcDash, thunderKnee, reboundKnee],
  [stormScissors, arcDash, chainOverload],
]);

// ---------------------------------------------------------------------------
// Thunderhead: a storm over the whole arena strikes every enemy three times.
const U = C.ultimate;
const thunderhead: MoveDef = {
  id: 'thunderhead',
  name: U.name,
  type: 'BEAM',
  desc: U.desc,
  anim: 'castUp',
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
  ai: { min: 0, max: 60, kind: 'area' },
  onStart(f, m) {
    m.data.n = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    f.match.vfx.bolt(f.chest(), f.chest().setY(f.pos.y + 24), YELLOW, { width: 0.3, segments: 12, branches: 2, life: 0.45 });
  },
  onUpdate(f, m) {
    const mt = f.match;
    if (m.phase === 'startup') {
      m.lunge = new THREE.Vector3(0, 4, 0);
      m.keepVy = false;
      return;
    }
    if (m.phase !== 'active') return;
    m.lunge = new THREE.Vector3(0, 0, 0);
    // Storm clouds rolling over the arena.
    for (let i = 0; i < 2; i++) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * ARENA_RADIUS;
      mt.vfx.burst(new THREE.Vector3(Math.cos(a) * r, 15 + rand(-1, 1), Math.sin(a) * r), { count: 1, color: 0x3a3450, color2: 0x1a1828, speed: [0.2, 0.8], life: [0.8, 1.4], size: [2.2, 3.4], sizeEnd: 1.4, shape: 'puff', additive: false, drag: 1 });
    }
    if (Math.random() < 0.15) {
      const a = Math.random() * TAU;
      const p = new THREE.Vector3(Math.cos(a) * 12, 15, Math.sin(a) * 12);
      mt.vfx.bolt(p, p.clone().add(new THREE.Vector3(rand(-6, 6), rand(-2, 1), rand(-6, 6))), 0xfffbd0, { width: 0.1, segments: 6, branches: 1, life: 0.15 });
    }
    const k = (m.t - m.startup) / m.active;
    const n = m.data.n as number;
    if (n >= U.strikes || k < (n + 0.6) / (U.strikes + 0.4)) return;
    m.data.n = n + 1;
    const last = n + 1 === U.strikes;
    for (const e of f.enemies()) {
      const g = e.pos.clone().setY(Math.max(0, e.groundY));
      mt.vfx.bolt(g.clone().setY(16), e.chest(), YELLOW, { width: last ? 0.42 : 0.28, segments: 14, branches: 3, life: 0.35, jag: 1.1 });
      mt.vfx.bolt(g.clone().setY(16), e.chest(), 0xffffff, { width: 0.1, segments: 10, branches: 0, life: 0.3 });
      mt.vfx.shockwave(g.clone().setY(g.y + 0.05), YELLOW, last ? 4 : 2.6, 0.35);
      zapBurst(mt.vfx, e.chest(), last ? 1.6 : 1);
      mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'BEAM', damage: last ? U.finalDamage : U.damage, knockback: last ? 6 : 1, lift: last ? U.lift : 2, ragdoll: last, hitstun: 0.7, stunKind: 'shock', unblockable: true, noCounter: true, armorPierce: true, heavy: last, status: 'shocked' }), g.clone().setY(g.y + 3));
    }
    mt.audio.play('thunder', { pos: mt.cameraFocus(), vol: last ? 1.4 : 1 });
    mt.camRig.addTrauma(last ? 0.5 : 0.25);
    mt.hud.flash(0xfffbd0, last ? 0.18 : 0.08);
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
  blurb: 'A blur of crackling energy who pinballs through crowds, marks targets with Overload and banks Static to dump into one devastating flurry.',
  color: 0xffd21a,
  ratings: { power: 3, speed: 5, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildJunoRig,
  m1: makeM1Moves(C, 'lightning'),
  skills: [arcDash, stormScissors, thunderKnee, voltFlurry],
  combos: COMBOS,
  ultimate: thunderhead,
  resource: STATIC,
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

