import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec, targetPoint } from '../../combat/actions';
import { TAU, rand, yawOf } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { acrobat, variant, type Flavor } from '../../combat/melee';
import { buildZephyrineRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { ActiveMove, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.zephyrine;
const S = C.skills;
const X = C.combos;
const VIOLET = 0x9c67d9;
const LILAC = 0xe4c0ff;
const _v = new THREE.Vector3();

function voidBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(14 * scale), color: LILAC, color2: 0x3a1a6a, speed: [-7 * scale, -3], radius: 1.4 * scale, life: [0.25, 0.4], size: [0.06, 0.12], shape: 'spark', stretch: 2 });
  vfx.burst(p, { count: Math.round(8 * scale), color: 0x241434, color2: 0x0c0614, speed: [1, 3 * scale], life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 2 });
  vfx.flash(p, VIOLET, 1.8 * scale, 0.12);
}

/** Drag every enemy within `radius` of `c` toward it this frame. */
function pull(f: Fighter, c: THREE.Vector3, radius: number, strength: number, dt: number): void {
  for (const e of f.enemies()) {
    const d = _v.subVectors(c, e.pos);
    d.y *= 0.3;
    const len = d.length();
    if (len > radius || len < 0.4 || e.invuln > 0) continue;
    const k = Math.min(len, strength * dt * (1.4 - len / radius)) / len;
    e.nudge(d.x * k, d.y * k, d.z * k);
  }
}

// ---------------------------------------------------------------------------
// Void: builds as she lands hits and widens her gravity: wells reach further
// and pull harder the fuller it is.
// ---------------------------------------------------------------------------
const wellMult = (f: Fighter) => 1 + 0.5 * f.resFrac;
const VOID: ResourceDef = {
  name: 'Void',
  max: 100,
  color: VIOLET,
  onHit: 6,
  onAbilityHit: 6,
  regen: -2,
  delay: 3,
  label: (f) => `Void · gravity ×${wellMult(f).toFixed(2)}`,
  update(f) {
    if (f.awakened) f.res = 100;
    // Two-stage skills: if the second press never came, the cooldown starts now.
    for (const [key, slot, cd] of [['diveReady', 'skill2', S.voidDive.cooldown], ['riftUntil', 'skill4', S.riftRecall.cooldown]] as const) {
      const until = f.kit[key] as number | undefined;
      if (until && until < f.match.time) {
        f.kit[key] = 0;
        f.cooldowns.set(slot, cd);
        f.cooldownMax.set(slot, cd);
        if (key === 'riftUntil') (f.kit.rift as { done: boolean } | undefined) && ((f.kit.rift as { done: boolean }).done = true);
      }
    }
  },
  reset(f) {
    f.kit.diveReady = 0;
    f.kit.riftUntil = 0;
  },
};

// ---------------------------------------------------------------------------
/** Area pull: a vortex at the aimed spot, then it pops. */
const GW = S.gravityWell;
const gravityWell: MoveDef = {
  id: 'gravityWell',
  name: GW.name,
  type: 'BEAM',
  desc: GW.desc,
  anim: 'castForward',
  startup: GW.startup,
  active: GW.active,
  endlag: GW.endlag,
  cooldown: GW.cooldown,
  damage: GW.damage,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 2, max: GW.range, kind: 'ranged', weight: 1.2 },
  onActiveStart(f) {
    const mt = f.match;
    const at = targetPoint(f, GW.range, 7).pos.setY(Math.max(0, f.groundY));
    const radius = GW.radius * wellMult(f) * (f.awakened ? 1.15 : 1);
    const strength = GW.pull * wellMult(f);
    mt.vfx.vortex(at, radius * 0.55, 2.8, VIOLET, GW.life, -1.8, LILAC);
    mt.vfx.marker(at.clone().setY(at.y + 0.05), radius, LILAC, GW.life);
    mt.audio.play('shade', { pos: at, pitch: 0.6 });
    let t = 0;
    mt.addEffect({
      update(dt) {
        t += dt;
        pull(f, at.clone().setY(at.y + 1), radius, strength, dt);
        if (Math.random() < 0.7) mt.vfx.burst(at.clone().setY(at.y + 1), { count: 2, color: LILAC, color2: VIOLET, speed: [-6, -3], radius: radius * 0.8, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'spark', stretch: 2 });
        if (t < GW.life) return true;
        const c = at.clone().setY(at.y + 0.8);
        voidBurst(mt.vfx, c, 1.4);
        mt.vfx.blastSphere(c, VIOLET, 2.6, 0.3);
        mt.vfx.ripple(c, 0.5, 0.4);
        mt.audio.play('explosion', { pos: c, pitch: 0.8, vol: 0.8 });
        radialHit(f, at, 2.8, spec(f, { name: GW.name, type: 'BEAM', damage: GW.damage * (f.awakened ? 1.25 : 1), knockback: 2, lift: GW.lift, ragdoll: true, heavy: true }), { height: 3 });
        return false;
      },
    });
  },
};

/** Two-stage dive bomb: launch, then press again to crash onto the aimed spot. */
const VD = S.voidDive;
const voidDive: MoveDef = {
  id: 'voidDive',
  name: VD.name,
  type: 'SLAM',
  desc: VD.desc,
  anim: 'flipKick',
  startup: VD.startup,
  active: VD.active,
  endlag: VD.endlag,
  cooldown: VD.cooldown,
  damage: VD.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 0, max: 12, kind: 'melee', weight: 1.1 },
  onStart(f, m) {
    const ready = ((f.kit.diveReady as number) ?? 0) > f.match.time;
    m.data.dive = ready;
    if (!ready) {
      // Stage one: spring into the sky.
      f.kit.diveReady = f.match.time + VD.window;
      f.cooldowns.set('skill2', 0.3);
      f.cooldownMax.set('skill2', 0.3);
      f.body.setLinvel({ x: f.vel.x * 0.3, y: VD.launch, z: f.vel.z * 0.3 }, true);
      m.active = 0.05;
      m.endlag = 0.12;
      voidBurst(f.match.vfx, f.pos, 0.8);
      f.match.audio.play('jump', { pos: f.pos, pitch: 0.7 });
      return;
    }
    f.kit.diveReady = 0;
    const tp = targetPoint(f, VD.range, 6);
    m.data.at = tp.pos;
    m.data.tf = tp.target;
    f.match.vfx.marker(tp.pos.clone().setY(tp.pos.y + 0.05), VD.radius, LILAC, m.startup + m.active);
    f.match.audio.play('shade', { pos: f.pos, pitch: 0.5 });
  },
  onActiveStart(f, m) {
    if (!m.data.dive) return;
    const at = m.data.at as THREE.Vector3;
    const tf = m.data.tf as Fighter | null;
    if (tf && tf.alive && tf.grounded) at.set(tf.pos.x, Math.max(0, tf.groundY), tf.pos.z);
    const d = _v.set(at.x, at.y + 1, at.z).sub(f.pos);
    m.lunge = d.multiplyScalar(1 / Math.max(0.05, m.active));
    m.keepVy = false;
  },
  onActive(f, m) {
    if (!m.data.dive) return;
    f.match.vfx.burst(f.pos, { count: 3, color: LILAC, color2: VIOLET, speed: [1, 3], life: [0.2, 0.4], size: [0.1, 0.2], shape: 'spark', stretch: 3 });
  },
  onEndlagStart(f, m) {
    if (!m.data.dive) return;
    const mt = f.match;
    const at = m.data.at as THREE.Vector3;
    m.lunge = null;
    f.teleport(new THREE.Vector3(at.x, at.y + 1.02, at.z));
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const g = at.clone().setY(at.y + 0.06);
    voidBurst(mt.vfx, g.clone().setY(g.y + 0.6), 2);
    mt.vfx.shockwave(g, VIOLET, VD.radius * 2.2, 0.45);
    mt.vfx.burst(g, { count: 20, color: 0x6a5a78, color2: 0x2a1a3a, speed: [4, 10], up: 6, gravity: 22, life: [0.4, 0.8], size: [0.12, 0.26], shape: 'tetra', additive: false });
    mt.audio.play('stomp', { pos: g, vol: 1.3 });
    mt.camRig.addTrauma(f.isPlayer ? 0.5 : 0.15);
    radialHit(f, at, VD.radius, spec(f, { name: VD.name, type: 'SLAM', damage: VD.damage * (f.awakened ? 1.25 : 1), knockback: 6, lift: 6, heavy: true, guardBreak: true, status: 'grounded', statusTime: 2.5 }), { height: 3 });
  },
};

const voidFl = (groundTime: number): Flavor => ({ element: 'void', status: 'grounded', statusTime: groundTime, fx: (f, at, power) => voidBurst(f.match.vfx, at, 0.4 + power * 0.5) });

/** Circle the locked target at a fixed radius, always facing in. */
function orbitTarget(f: Fighter, m: ActiveMove, dt: number, radius: number, speed: number, reach: number): void {
  const t = (m.data.locked ?? m.data.target) as Fighter | null;
  if (!t || !t.alive || t.pos.distanceTo(f.pos) > reach + 1) return;
  const a = ((m.data.orbit as number | undefined) ?? yawOf(f.pos.x - t.pos.x, f.pos.z - t.pos.z)) + speed * dt;
  m.data.orbit = a;
  const p = new THREE.Vector3(t.pos.x + Math.sin(a) * radius, Math.max(t.pos.y, t.groundY + 1), t.pos.z + Math.cos(a) * radius);
  f.teleport(p);
  f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  m.lunge = new THREE.Vector3(0, 0, 0);
  m.keepVy = false;
  f.facing = yawOf(t.pos.x - p.x, t.pos.z - p.z);
  if (Math.random() < 0.6) f.match.vfx.burst(p, { count: 2, color: LILAC, color2: VIOLET, speed: [0.3, 1], life: [0.25, 0.45], size: [0.06, 0.12], shape: 'spark', stretch: 2 });
}

/** Close-range pressure: orbit the target, kicking from every side, then spike them Grounded. */
const OK = S.orbitKick;
const orbitBase = acrobat('orbitKick', OK, voidFl(OK.groundTime), {
  anim: 'raveL',
  anims: ['raveL', 'raveR'],
  dive: [0, 0],
  every: 0.07,
  spike: true,
  ai: { min: 0, max: OK.reach, kind: 'melee', weight: 1.2 },
});
const orbitKick: MoveDef = {
  ...orbitBase,
  onActive(f, m, dt) {
    orbitTarget(f, m, dt, OK.orbitRadius, OK.orbitSpeed, OK.reach);
    orbitBase.onActive!(f, m, dt);
  },
};

/** Recall: tear a rift, then snap back to it. */
const RR = S.riftRecall;
const riftRecall: MoveDef = {
  id: 'riftRecall',
  name: RR.name,
  type: 'RUSH',
  desc: RR.desc,
  anim: 'blink',
  startup: RR.startup,
  active: RR.active,
  endlag: RR.endlag,
  cooldown: RR.cooldown,
  damage: RR.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 6, max: 30, kind: 'mobility' },
  onStart(f, m) {
    const mt = f.match;
    const open = ((f.kit.riftUntil as number) ?? 0) > mt.time;
    m.data.recall = open;
    if (!open) {
      const at = f.pos.clone();
      f.kit.riftUntil = mt.time + RR.window;
      f.cooldowns.set('skill4', 0.3);
      f.cooldownMax.set('skill4', 0.3);
      const rift = { at, done: false };
      f.kit.rift = rift;
      voidBurst(mt.vfx, at, 0.8);
      mt.audio.play('shade', { pos: at, pitch: 1.4 });
      let t = 0;
      mt.addEffect({
        update(dt) {
          t += dt;
          if (rift.done || !f.alive) return false;
          if (Math.random() < dt * 30) mt.vfx.burst(at.clone().add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.8, 0.8), rand(-0.3, 0.3))), { count: 1, color: LILAC, color2: VIOLET, speed: [0.2, 0.6], life: [0.3, 0.5], size: [0.05, 0.1], shape: 'spark' });
          if (Math.floor(t * 3) !== Math.floor((t - dt) * 3)) mt.vfx.shockwave(at.clone().setY(Math.max(0, at.y - 0.95)), VIOLET, 1.6, 0.3, { opacity: 0.6 });
          return true;
        },
      });
      return;
    }
    m.data.rift = f.kit.rift;
    f.kit.riftUntil = 0;
  },
  onActiveStart(f, m) {
    if (!m.data.recall) return;
    const mt = f.match;
    const rift = m.data.rift as { at: THREE.Vector3; done: boolean };
    rift.done = true;
    const from = f.pos.clone();
    f.teleport(rift.at.clone());
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    f.invuln = Math.max(f.invuln, 0.2);
    mt.vfx.bolt(from, rift.at, VIOLET, { width: 0.12, segments: 8, branches: 0, life: 0.2, jag: 0.5 });
    voidBurst(mt.vfx, from, 1);
    voidBurst(mt.vfx, f.chest(), 1.4);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), LILAC, RR.radius * 2, 0.3);
    mt.audio.play('teleport', { pos: rift.at, pitch: 0.7 });
    radialHit(f, f.pos, RR.radius, spec(f, { name: RR.name, type: 'RUSH', damage: RR.damage * (f.awakened ? 1.25 : 1), knockback: 12, lift: 6, hitstun: 0.5 }));
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Gravity Well -> Orbit Kick: a spinning disc of kicks that drags everyone in. */
const AD = X.accretionDisc;
const accretionDisc = acrobat('accretionDisc', AD, voidFl(AD.groundTime), {
  anim: 'raveL',
  anims: ['raveL', 'raveR'],
  every: 0.07,
  radial: true,
  ai: { min: 0, max: 5, kind: 'melee', weight: 1.3 },
  trail: (f, _m, dt) => {
    pull(f, f.pos, AD.pullRadius * wellMult(f), AD.pull * wellMult(f), dt);
    if (Math.random() < 0.6) f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.4), { count: 2, color: LILAC, color2: VIOLET, speed: [-5, -2], radius: AD.radius, life: [0.3, 0.45], size: [0.05, 0.09], shape: 'spark', stretch: 2 });
  },
});

/** Orbit Kick -> Void Dive: slingshot up and meteor straight back down on the target. */
const SM = X.slingshotMeteor;
const slingshotMeteor = acrobat('slingshotMeteor', SM, voidFl(SM.groundTime), {
  anim: 'moonsault',
  leap: [-2, 22],
  dive: [34, 0],
  home: true,
  spike: true,
  single: true,
  landStop: true,
  ai: { min: 0, max: 14, kind: 'melee', weight: 1.3 },
  trail: (f) => f.match.vfx.burst(f.pos, { count: 3, color: LILAC, color2: VIOLET, speed: [1, 3], life: [0.2, 0.4], size: [0.1, 0.2], shape: 'spark', stretch: 3 }),
  onLand: (f) => {
    const mt = f.match;
    const g = f.pos.clone().setY(f.groundY + 0.06);
    voidBurst(mt.vfx, g.clone().setY(g.y + 0.6), 1.8);
    mt.vfx.shockwave(g, VIOLET, SM.craterRadius * 2.2, 0.45);
    mt.camRig.addTrauma(f.isPlayer ? 0.45 : 0.15);
    radialHit(f, f.pos, SM.craterRadius, spec(f, { name: SM.name, type: 'SLAM', damage: SM.craterDamage * (f.awakened ? 1.25 : 1), knockback: 6, lift: 6, heavy: true, status: 'grounded', statusTime: SM.groundTime }), { height: 3 });
  },
});

/** Rift Recall -> Orbit Kick: step through a rift onto the target and orbit them. */
const riftOrbit = variant(orbitKick, {
  id: 'riftOrbit',
  name: X.riftOrbit.name,
  desc: X.riftOrbit.desc,
  power: 1.15,
  startup: X.riftOrbit.startup,
  onStart: (f, m) => {
    const t = (m.data.target as Fighter | null) ?? f.match.combat.nearestEnemy(f, X.riftOrbit.reach);
    if (!t || !t.alive || t.pos.distanceTo(f.pos) > X.riftOrbit.reach) return;
    m.data.target = t;
    const from = f.pos.clone();
    const d = _v.subVectors(f.pos, t.pos).setY(0);
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    d.normalize().multiplyScalar(OK.orbitRadius);
    f.teleport(t.pos.clone().add(d).setY(Math.max(t.pos.y, t.groundY + 1)));
    f.invuln = Math.max(f.invuln, 0.15);
    f.match.vfx.bolt(from, f.pos.clone(), VIOLET, { width: 0.12, segments: 8, branches: 0, life: 0.2, jag: 0.5 });
    voidBurst(f.match.vfx, from, 0.8);
    voidBurst(f.match.vfx, f.chest(), 1);
    f.match.audio.play('teleport', { pos: f.pos, pitch: 0.7 });
  },
});

const COMBOS = linkCombos('zephyrine', [
  [gravityWell, orbitKick, accretionDisc],
  [orbitKick, voidDive, slingshotMeteor],
  [riftRecall, orbitKick, riftOrbit],
]);

// ---------------------------------------------------------------------------
// Collapse: a singularity swallows everyone nearby, crushes them, then erupts.
const U = C.ultimate;
const collapse: MoveDef = {
  id: 'collapse',
  name: U.name,
  type: 'SLAM',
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
  ai: { min: 0, max: U.range, kind: 'area' },
  onStart(f, m) {
    const t = f.match.combat.aimTarget(f, U.range, 1) ?? f.match.combat.nearestEnemy(f, U.range);
    m.data.at = (t ? t.pos.clone() : f.forward(new THREE.Vector3()).multiplyScalar(7).add(f.pos)).setY(Math.max(0, f.groundY) + 2.2);
    m.data.held = new Set<Fighter>();
    m.data.tick = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActiveStart(f, m) {
    const at = m.data.at as THREE.Vector3;
    f.match.vfx.vortex(at.clone().setY(at.y - 2.2), U.radius * 0.45, 4.5, VIOLET, m.active, -2.4, LILAC);
    f.match.vfx.blastSphere(at, 0x0c0614, 1.4, m.active);
  },
  onActive(f, m, dt) {
    const mt = f.match;
    const at = m.data.at as THREE.Vector3;
    const held = m.data.held as Set<Fighter>;
    pull(f, at, U.radius, 16, dt);
    mt.vfx.burst(at, { count: 4, color: LILAC, color2: VIOLET, speed: [-10, -6], radius: U.radius * 0.7, life: [0.4, 0.6], size: [0.05, 0.1], shape: 'spark', stretch: 3 });
    // Anything that reaches the core is swallowed and held.
    for (const e of f.enemies()) {
      if (held.has(e) || e.pos.distanceTo(at) > 2) continue;
      const r = mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'SLAM', damage: 2, hitstun: m.active + 0.2, stunKind: 'trapped', unblockable: true, noCounter: true, armorPierce: true, silent: true }), at);
      if (r === 'hit') held.add(e);
    }
    const t = m.t - m.startup;
    let i = 0;
    for (const e of held) {
      if (!e.alive) continue;
      const a = t * 5 + (i++ * TAU) / Math.max(1, held.size);
      e.teleport(at.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, Math.sin(t * 7) * 0.3 - 1, Math.sin(a) * 0.9)));
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    m.data.tick = (m.data.tick as number) + dt;
    if ((m.data.tick as number) > 0.2) {
      m.data.tick = 0;
      for (const e of held) mt.combat.dot(e, U.holdDamage, f, U.name, true);
    }
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const at = m.data.at as THREE.Vector3;
    for (const e of m.data.held as Set<Fighter>) if (e.state === 'stun' && e.stunKind === 'trapped') e.stunTime = 0.01;
    voidBurst(mt.vfx, at, 3);
    mt.vfx.flash(at, 0xffffff, 12, 0.3);
    mt.vfx.blastSphere(at, VIOLET, 5, 0.45);
    mt.vfx.shockwave(at.clone().setY(at.y - 2.15), LILAC, 12, 0.6);
    mt.vfx.light(at, VIOLET, 170, 0.6);
    mt.vfx.ripple(at, 1.3, 0.8);
    mt.audio.play('bigExplosion', { pos: at });
    mt.camRig.addTrauma(at.distanceTo(mt.cameraFocus()) < 14 ? 0.85 : 0.3);
    radialHit(f, at, 4.5, spec(f, { name: U.name, type: 'SLAM', damage: U.damage, knockback: 12, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'grounded', statusTime: 2 }), { height: 5 });
  },
  onCancel(_f, m) {
    for (const e of (m.data.held as Set<Fighter>) ?? []) if (e.state === 'stun' && e.stunKind === 'trapped') e.stunTime = 0.01;
  },
};

// ---------------------------------------------------------------------------
export const ZEPHYRINE: CharacterDef = {
  id: 'zephyrine',
  name: 'Zephyrine Nightshade',
  title: 'The Gravity Weaver',
  element: 'void',
  playstyle: 'Technical',
  blurb: 'A technical aerial fighter who bends the battlefield: gravity wells drag crowds together, Void Dive crashes down from the sky and Rift Recall lets her vanish back to safety.',
  color: 0xd49aff,
  ratings: { power: 4, speed: 4, range: 4, defense: 2, difficulty: 5 },
  numbers: C,
  buildRig: buildZephyrineRig,
  m1: makeM1Moves(C, 'void'),
  skills: [gravityWell, voidDive, orbitKick, riftRecall],
  combos: COMBOS,
  ultimate: collapse,
  resource: VOID,
  awakening: { name: C.awakening.name, desc: C.awakening.desc, hover: true },
  onUpdate(f, dt) {
    emitFrom(f, 'handL', dt, f.awakened ? 14 : 4, { count: 1, color: LILAC, color2: VIOLET, speed: [-1.2, -0.4], radius: 0.4, life: [0.3, 0.5], size: [0.04, 0.07], shape: 'spark' });
    emitFrom(f, 'handR', dt, f.awakened ? 14 : 4, { count: 1, color: LILAC, color2: VIOLET, speed: [-1.2, -0.4], radius: 0.4, life: [0.3, 0.5], size: [0.04, 0.07], shape: 'spark' });
  },
  ai: { preferredRange: 4, style: 'aerial' },
};
