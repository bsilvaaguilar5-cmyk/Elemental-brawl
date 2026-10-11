import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec, groundAhead } from '../../combat/actions';
import { flurry, counter, counterHit, type Flavor } from '../../combat/melee';
import { merge, cone, SHARED } from '../../render/toon';
import { rand, TAU, yawOf } from '../../core/math';
import { emitFrom } from '../shared';
import { buildVesperRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.vesper;
const S = C.skills;
const VIOLET = 0x9a5cff;
const PALE = 0xd9c2ff;
const _v = new THREE.Vector3();

/** Inky smoke puff with violet sparks: Vesper's signature "here, then gone" effect. */
function smoke(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(14 * scale), color: 0x2a1650, color2: 0x0e0818, speed: [1, 3.5 * scale], up: 1, life: [0.4, 0.8], size: [0.35, 0.6], sizeEnd: 0.15, shape: 'puff', additive: false, drag: 2.5, radius: 0.5 * scale });
  vfx.burst(p, { count: Math.round(10 * scale), color: PALE, color2: VIOLET, speed: [2, 6 * scale], life: [0.2, 0.45], size: [0.05, 0.1], shape: 'spark', drag: 3 });
  vfx.flash(p, VIOLET, 1.6 * scale, 0.12);
}

const shadow = (hexTime?: number): Flavor => ({ element: 'shadow', status: hexTime ? 'hexed' : undefined, statusTime: hexTime, fx: (f, at, power) => smoke(f.match.vfx, at, 0.4 + power * 0.5) });

/** Claw-like shadow hands that rise around a point; they belong to the grab and vanish with it. */
function shadowHandsMesh(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.2, 0.2);
    const r = rand(0.6, 0.9);
    const h = rand(1.3, 1.9);
    parts.push(cone(0.2, h, 5, i % 2 ? 0x1a0d30 : 0x2e1a52, { x: Math.cos(a) * r, y: h / 2, z: Math.sin(a) * r, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5 }));
    parts.push(cone(0.07, h * 0.45, 4, 0x9a5cff, { x: Math.cos(a) * r * 0.86, y: h * 0.9, z: Math.sin(a) * r * 0.86, rx: Math.sin(a) * 0.8, rz: -Math.cos(a) * 0.8 }));
  }
  const geo = merge(parts, true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  return mesh;
}

// ---------------------------------------------------------------------------
// Umbra: builds while she goes untouched and pays out on her next ability
// hit (up to +30% damage). Taking damage bleeds it away.
// ---------------------------------------------------------------------------
const UMBRA: ResourceDef = {
  name: 'Umbra',
  max: 100,
  color: 0xa86cff,
  onHit: 3,
  onHurt: -2.5,
  damageMult: (f) => 1 + 0.3 * f.resFrac,
  label: (f) => `Umbra ×${(1 + 0.3 * f.resFrac).toFixed(2)}`,
  update(f, dt) {
    if (f.match.time - f.lastAttackTime > 2) f.res = Math.min(100, f.res + 7 * dt);
  },
};

// ---------------------------------------------------------------------------
/** Position swap: trade places with an enemy and leave them disoriented. */
const SW = S.shadowSwap;
const shadowSwap: MoveDef = {
  id: 'shadowSwap',
  name: SW.name,
  type: 'GRAB',
  desc: SW.desc,
  anim: 'blink',
  startup: SW.startup,
  active: SW.active,
  endlag: SW.endlag,
  cooldown: SW.cooldown,
  damage: SW.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 3, max: SW.range, kind: 'ranged', weight: 1.1 },
  onStart(f, m) {
    m.data.target = f.match.combat.aimTarget(f, SW.range, 0.8);
    f.match.audio.play('shade', { pos: f.pos });
    smoke(f.match.vfx, f.chest(), 0.6);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const t = m.data.target as Fighter | null;
    const mine = f.pos.clone();
    if (!t || !t.alive || t.invuln > 0) {
      const dest = groundAhead(f, SW.fallback).setY(Math.max(1, f.pos.y));
      f.teleport(dest);
      smoke(mt.vfx, mine, 1);
      smoke(mt.vfx, f.chest(), 1);
      return;
    }
    const theirs = t.pos.clone();
    const r = mt.combat.applyHit(f, t, spec(f, { name: SW.name, type: 'GRAB', damage: SW.damage, hitstun: SW.stun, unblockable: true, noCounter: true, status: 'hexed', statusTime: SW.hexTime, silent: true }), f.pos);
    if (r !== 'hit' && r !== 'armored') return;
    f.teleport(theirs);
    t.teleport(mine);
    t.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    // Face each other's old spot: they come out turned around.
    f.facing = yawOf(mine.x - theirs.x, mine.z - theirs.z);
    t.facing = yawOf(mine.x - theirs.x, mine.z - theirs.z);
    f.invuln = Math.max(f.invuln, 0.15);
    for (const p of [mine, theirs]) smoke(mt.vfx, p.clone().setY(p.y + 0.3), 1.2);
    mt.vfx.bolt(mine, theirs, VIOLET, { width: 0.1, segments: 8, branches: 0, life: 0.2, jag: 0.4 });
    mt.audio.play('shade', { pos: theirs, pitch: 1.3 });
    mt.hud.popup('SWAPPED', t.pos, PALE, 'small');
    m.connected = true;
  },
};

/** Sustain flurry: heals her for part of every hit (see onHitDealt). */
const nightRend = flurry('nightRend', S.nightRend, shadow(S.nightRend.hexTime), {
  anims: ['clawSwipe', 'backfist'],
  finisherAnim: 'clawSwipe',
  trail: (f) => {
    for (const h of ['handL', 'handR'] as const) f.match.vfx.burst(f.rig.worldPos(h, _v), { count: 1, color: PALE, color2: VIOLET, speed: [0.5, 2], life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark', stretch: 2 });
  },
});

/** Ranged grab: a hand crawls along the floor and drags its catch under. */
const SG = S.shadowGrasp;
const shadowGrasp: MoveDef = {
  id: 'shadowGrasp',
  name: SG.name,
  type: 'GRAB',
  desc: SG.desc,
  anim: 'castDown',
  startup: SG.startup,
  active: SG.active,
  endlag: SG.endlag,
  cooldown: SG.cooldown,
  damage: SG.damage,
  canAir: false,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: SG.range, kind: 'ranged', weight: 1.1, needsGround: true },
  onActiveStart(f) {
    const mt = f.match;
    const fwd = f.forward(new THREE.Vector3());
    const floor = Math.max(0, f.groundY);
    mt.audio.play('shade', { pos: f.pos, pitch: 0.7 });
    mt.projectiles.spawn({
      owner: f,
      element: 'shadow',
      pos: f.pos.clone().addScaledVector(fwd, 0.8).setY(floor + 0.3),
      vel: fwd.multiplyScalar(SG.speed),
      radius: 0.8,
      life: SG.range / SG.speed,
      reflectable: false,
      filter: (_p, t) => t.grounded,
      spec: () => spec(f, { name: SG.name, type: 'GRAB', damage: SG.damage, hitstun: 1.2, stunKind: 'grabbed', unblockable: true, noCounter: true, armorPierce: true, silent: true }),
      onUpdate: (p) => {
        mt.vfx.burst(p.pos.clone().setY(floor + 0.05), { count: 2, color: 0x2a1650, color2: 0x0e0818, speed: [0.3, 1], up: 0.5, life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff', additive: false, flat: true });
        mt.vfx.burst(p.pos.clone().setY(floor + 0.1), { count: 1, color: PALE, color2: VIOLET, speed: [0.5, 1.5], up: 2, life: [0.2, 0.4], size: [0.05, 0.08], shape: 'spark' });
      },
      onHit: (_p, t, r) => {
        if (r !== 'hit') return;
        dragUnder(f, t);
      },
    });
  },
};

/** The grasped target sinks into shadow hands, then is hurled back out. */
function dragUnder(f: Fighter, t: Fighter): void {
  const mt = f.match;
  const base = t.pos.clone();
  const floor = Math.max(0, t.groundY);
  const hands = shadowHandsMesh();
  hands.position.set(base.x, floor, base.z);
  hands.scale.set(1, 0.01, 1);
  mt.scene.add(hands);
  smoke(mt.vfx, base, 1);
  let time = 0;
  let thrown = false;
  mt.addEffect({
    update(dt) {
      time += dt;
      hands.scale.y = Math.min(1, time * 5);
      hands.rotation.y += dt * 3;
      const holding = t.alive && t.state === 'stun' && t.stunKind === 'grabbed';
      if (time < 0.55 && holding) {
        t.teleport(base.clone().setY(base.y - time * 1.1));
        t.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        if (Math.random() < 0.5) smoke(mt.vfx, base, 0.25);
        return true;
      }
      if (!thrown) {
        thrown = true;
        if (holding) {
          t.teleport(base);
          smoke(mt.vfx, base.clone().setY(base.y + 0.4), 1.6);
          mt.vfx.shockwave(base.clone().setY(floor + 0.05), PALE, 3.2, 0.3);
          mt.audio.play('bigExplosion', { pos: base, vol: 0.5, pitch: 1.3 });
          mt.combat.applyHit(f, t, spec(f, { name: SG.name, type: 'GRAB', damage: SG.slamDamage * (f.awakened ? 1.25 : 1), knockback: 4, lift: 16, ragdoll: true, ragdollTime: 1, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'hexed', statusTime: SG.hexTime }), base);
        }
      }
      hands.scale.y = Math.max(0.01, 1 - (time - 0.55) * 5);
      return time < 0.8;
    },
    dispose() {
      hands.removeFromParent();
      hands.geometry.dispose();
    },
  });
}

/** Evasion counter: phase out and drift back; anything that passes through gets punished. */
const FD = S.fade;
const baseFade = counter('fade', FD, shadow(FD.hexTime), (f, att) => {
  const mt = f.match;
  f.visual.visible = true;
  smoke(mt.vfx, f.chest(), 1.4);
  mt.audio.play('shade', { pos: f.pos, vol: 1.2 });
  if (!att.alive) return;
  const toMe = _v.subVectors(f.pos, att.pos).setY(0);
  if (toMe.lengthSq() < 1e-4) toMe.set(0, 0, 1);
  toMe.normalize();
  const spot = att.pos.clone().addScaledVector(toMe, -1.3);
  spot.y = Math.max(spot.y, att.pos.y);
  f.teleport(spot);
  f.facing = yawOf(toMe.x, toMe.z);
  smoke(mt.vfx, f.chest(), 1.2);
  mt.vfx.shockwave(att.chest(), PALE, 3, 0.3, { normal: toMe.clone() });
  mt.combat.applyHit(f, att, counterHit(f, FD, shadow(FD.hexTime), toMe.clone()), spot);
});
const fade: MoveDef = {
  ...baseFade,
  anim: 'blink',
  onStart(f, m) {
    baseFade.onStart?.(f, m);
    smoke(f.match.vfx, f.chest(), 0.8);
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(-FD.drift);
    m.keepVy = true;
  },
  onActive(f, m, dt) {
    baseFade.onActive?.(f, m, dt);
    f.visual.visible = Math.floor(m.t * 30) % 3 !== 0;
  },
  onEndlagStart(f, m) {
    m.lunge = null;
    f.visual.visible = true;
    baseFade.onEndlagStart?.(f, m);
  },
  onEnd(f) {
    f.visual.visible = true;
  },
  onCancel(f) {
    f.visual.visible = true;
  },
};

// ---------------------------------------------------------------------------
// Eclipse Execution: blink between every enemy nearby, then one final slash for all.
const U = C.ultimate;
const eclipseExecution: MoveDef = {
  id: 'eclipseExecution',
  name: U.name,
  type: 'RUSH',
  desc: U.desc,
  anim: 'clawSwipe',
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
    const list = f.enemies().filter((e) => e.pos.distanceTo(f.pos) <= U.range && !e.hidden);
    list.sort((a, b) => a.pos.distanceTo(f.pos) - b.pos.distanceTo(f.pos));
    m.data.targets = list.slice(0, U.maxTargets);
    m.data.n = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    smoke(f.match.vfx, f.chest(), 2);
    f.cloak = (U.startup + U.active) / 60;
  },
  onActive(f, m) {
    const targets = (m.data.targets as Fighter[]).filter((e) => e.alive);
    const mt = f.match;
    if (!targets.length) return;
    const strikes = Math.max(U.strikes, targets.length * 2);
    const step = m.active / (strikes + 1);
    const n = m.data.n as number;
    if (m.t - m.startup < n * step || n >= strikes) return;
    m.data.n = n + 1;
    const t = targets[n % targets.length];
    const a = (n / strikes) * TAU * 1.4 + rand(-0.3, 0.3);
    const p = t.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.4, 0.15, Math.sin(a) * 1.4));
    const from = f.pos.clone();
    f.teleport(p);
    f.facing = yawOf(t.pos.x - p.x, t.pos.z - p.z);
    m.data.anim = n % 2 ? 'clawSwipe' : 'backfist';
    smoke(mt.vfx, p, 0.6);
    mt.vfx.bolt(from, p, VIOLET, { width: 0.08, segments: 6, branches: 0, life: 0.15, jag: 0.3 });
    mt.vfx.burst(t.chest(), { count: 14, color: PALE, color2: VIOLET, speed: [8, 14], dir: f.forward(new THREE.Vector3()), spread: 0.25, life: [0.12, 0.25], size: [0.05, 0.1], shape: 'spark', stretch: 4 });
    mt.audio.play('shade', { pos: t.pos, pitch: 1.4 + (n % 5) * 0.1, vol: 0.7 });
    t.body.setLinvel({ x: 0, y: 1.2, z: 0 }, true);
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'RUSH', damage: U.damage, knockback: 1, hitstun: 0.6, unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.04, silent: true, status: 'hexed', statusTime: U.hexTime }), p);
  },
  onEndlagStart(f, m) {
    const targets = ((m.data.targets as Fighter[]) ?? []).filter((e) => e.alive);
    const mt = f.match;
    f.cloak = 0;
    m.data.anim = 'clawSwipe';
    if (!targets.length) return;
    const dir = f.forward(new THREE.Vector3());
    for (const t of targets) {
      smoke(mt.vfx, t.chest(), 2);
      mt.vfx.flash(t.chest(), 0xffffff, 6, 0.25);
      mt.vfx.shockwave(t.chest(), PALE, 4, 0.4, { normal: dir });
      mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'RUSH', damage: U.finalDamage, knockback: 20, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'hexed', statusTime: U.hexTime }), f.pos);
    }
    mt.vfx.blastSphere(f.chest(), VIOLET, 3, 0.3);
    mt.audio.play('bigExplosion', { pos: f.pos, vol: 0.7 });
    mt.camRig.addTrauma(f.isPlayer || targets.some((t) => t.isPlayer) ? 0.75 : 0.3);
  },
};

// ---------------------------------------------------------------------------
export const VESPER: CharacterDef = {
  id: 'vesper',
  name: 'Vesper Kade',
  title: 'The Eclipse',
  element: 'shadow',
  playstyle: 'Trickster',
  blurb: 'A hooded shadow-dancer who builds Umbra while unseen, swaps places with her prey, drinks their health with Night Rend and fades through attacks to strike from behind.',
  color: 0xa86cff,
  ratings: { power: 3, speed: 5, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildVesperRig,
  m1: makeM1Moves(C, 'shadow'),
  skills: [shadowSwap, nightRend, shadowGrasp, fade],
  ultimate: eclipseExecution,
  resource: UMBRA,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s: HitSpec) {
    // Night Rend drinks the target.
    if (s.name === S.nightRend.name && s.damage > 0) f.health = Math.min(f.maxHealth, f.health + s.damage * f.damageMult() * S.nightRend.lifesteal);
    // An ability hit cashes in the Umbra.
    if (!s.isM1 && !s.silent && f.res > 0) f.res = 0;
    if (f.awakened && s.damage > 0) {
      target.addStatus('hexed', C.awakening.hexTime, f);
      f.health = Math.min(f.maxHealth, f.health + s.damage * C.awakening.lifesteal);
    }
  },
  onUpdate(f, dt) {
    const mt = f.match;
    if (f.awakened) {
      const cd = f.cooldown('skill1');
      if (cd > 0) f.cooldowns.set('skill1', cd - dt);
    }
    if (f.hidden && Math.hypot(f.vel.x, f.vel.z) > 1 && Math.random() < dt * 12) {
      mt.vfx.burst(f.pos.clone().setY(f.groundY + 0.15), { count: 1, color: 0x2a1650, speed: [0.1, 0.4], up: 0.6, life: [0.4, 0.7], size: [0.25, 0.4], sizeEnd: 0.05, shape: 'puff', additive: false });
    }
    const rate = f.awakened ? 14 : 4;
    const o = { count: 1, color: PALE, color2: VIOLET, speed: [0.2, 0.6] as [number, number], up: 0.6, life: [0.25, 0.45] as [number, number], size: [0.04, 0.08] as [number, number], shape: 'spark' as const };
    if (!f.hidden) {
      emitFrom(f, 'handL', dt, rate, o);
      emitFrom(f, 'handR', dt, rate, o);
    }
    if (f.awakened && !f.hidden && Math.random() < dt * 18) {
      mt.vfx.burst(f.pos.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.9, 0.6), rand(-0.5, 0.5))), { count: 1, color: 0x2a1650, color2: 0x0e0818, speed: [0.2, 0.8], up: 1.6, life: [0.4, 0.8], size: [0.2, 0.35], sizeEnd: 0.05, shape: 'puff', additive: false });
    }
  },
  ai: { preferredRange: 2.4, style: 'speed' },
};
