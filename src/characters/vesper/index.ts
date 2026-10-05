import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, spec, groundAhead } from '../../combat/actions';
import { flurry, grab, counter, counterHit, type Flavor } from '../../combat/melee';
import { merge, cone, SHARED } from '../../render/toon';
import { rand, TAU, yawOf } from '../../core/math';
import { emitFrom } from '../shared';
import { buildVesperRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { ActiveMove, HitSpec, MoveDef } from '../../combat/types';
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
function shadowHands(f: Fighter, p: THREE.Vector3, m: ActiveMove): void {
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
  mesh.position.copy(p);
  mesh.scale.set(1, 0.01, 1);
  f.match.scene.add(mesh);
  m.data.hands = mesh;
}

function disposeHands(m: ActiveMove): void {
  const mesh = m.data.hands as THREE.Mesh | undefined;
  if (!mesh) return;
  mesh.removeFromParent();
  mesh.geometry.dispose();
  m.data.hands = undefined;
}

// ---------------------------------------------------------------------------
const SS = S.shadeStep;
const shadeStep: MoveDef = {
  id: 'shadeStep',
  name: SS.name,
  type: 'RUSH',
  desc: SS.desc,
  anim: 'clawSwipe',
  startup: SS.startup,
  active: SS.active,
  endlag: SS.endlag,
  cooldown: SS.cooldown,
  damage: SS.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 3, max: 14, kind: 'melee', weight: 1.3 },
  onStart(f, m) {
    m.data.target = f.match.combat.aimTarget(f, SS.range, 0.8);
    f.match.audio.play('shade', { pos: f.pos });
    smoke(f.match.vfx, f.chest(), 0.6);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const from = f.pos.clone();
    const t = m.data.target as Fighter | null;
    let dest: THREE.Vector3;
    if (t && t.alive) {
      // Come out on the far side of the target, facing its back.
      const through = _v.subVectors(t.pos, f.pos).setY(0);
      if (through.lengthSq() < 1e-4) through.set(Math.sin(t.facing), 0, Math.cos(t.facing));
      through.normalize();
      dest = t.pos.clone().addScaledVector(through, 1.25);
      dest.y = Math.max(t.pos.y, 1);
      f.facing = yawOf(-through.x, -through.z);
    } else {
      dest = groundAhead(f, SS.fallback).setY(Math.max(1, f.pos.y));
    }
    f.teleport(dest);
    f.invuln = Math.max(f.invuln, 0.15);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    smoke(mt.vfx, from.setY(from.y + 0.3), 1.1);
    smoke(mt.vfx, f.chest(), 1.2);
    mt.audio.play('shade', { pos: dest, pitch: 1.3 });
    // Ultimate: she stays veiled for a moment after stepping.
    if (f.awakened) f.cloak = Math.max(f.cloak, 0.8);
  },
  onActive(f, m) {
    if (m.connected) return;
    const hits = meleeSweep(f, m, {
      range: 2.3,
      arc: 140,
      height: 2.4,
      max: 1,
      spec: spec(f, { name: SS.name, type: 'RUSH', damage: SS.damage * (f.awakened ? 1.25 : 1), knockback: SS.knockback, lift: SS.lift, hitstun: SS.hitstun, heavy: true }),
    });
    if (hits.length) {
      const c = hits[0].chest();
      f.match.vfx.shockwave(c, PALE, 2.4, 0.22, { normal: f.forward(new THREE.Vector3()), r0: 0.3 });
      f.match.vfx.burst(c, { count: 14, color: PALE, color2: VIOLET, speed: [6, 12], dir: f.forward(new THREE.Vector3()), spread: 0.5, life: [0.12, 0.3], size: [0.05, 0.1], shape: 'spark', stretch: 3 });
    }
  },
};

const nightRend = flurry('nightRend', S.nightRend, shadow(S.nightRend.hexTime), {
  anims: ['clawSwipe', 'backfist'],
  finisherAnim: 'clawSwipe',
  trail: (f) => {
    for (const h of ['handL', 'handR'] as const) f.match.vfx.burst(f.rig.worldPos(h, _v), { count: 1, color: PALE, color2: VIOLET, speed: [0.5, 2], life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark', stretch: 2 });
  },
});

const shadowGrasp = grab('shadowGrasp', S.shadowGrasp, shadow(S.shadowGrasp.hexTime), {
  finish: 'slam',
  reach: 8,
  hold: 0.4,
  anim: 'grab',
  finishAnim: 'slamDown',
  holding: (f, e, k, m) => {
    if (!m.data.hands) {
      shadowHands(f, e.pos.clone().setY(Math.max(0, e.groundY)), m);
      f.match.audio.play('shade', { pos: e.pos, pitch: 0.7 });
    }
    const hands = m.data.hands as THREE.Mesh;
    hands.position.set(e.pos.x, Math.max(0, f.groundY), e.pos.z);
    hands.scale.y = Math.min(1, k * 4);
    hands.rotation.y += 0.05;
    if (Math.random() < 0.5) smoke(f.match.vfx, e.pos, 0.2);
  },
  onFinish: (f, e) => smoke(f.match.vfx, e.pos, 1.4),
  onRelease: (_f, m) => disposeHands(m),
});

const fade = counter('fade', S.fade, shadow(S.fade.hexTime), (f, att) => {
  const mt = f.match;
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
  mt.combat.applyHit(f, att, counterHit(f, S.fade, shadow(S.fade.hexTime), toMe.clone()), spot);
});

// ---------------------------------------------------------------------------
// Eclipse Execution: vanish, strike from five directions, then a final crushing slash.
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
    m.data.tf = f.match.combat.aimTarget(f, U.range, 1.2) ?? f.match.combat.nearestEnemy(f, U.range);
    m.data.n = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    smoke(f.match.vfx, f.chest(), 2);
    f.cloak = (U.startup + U.active) / 60;
  },
  onActive(f, m) {
    const t = m.data.tf as Fighter | null;
    const mt = f.match;
    if (!t || !t.alive) return;
    const step = m.active / (U.strikes + 1);
    const n = m.data.n as number;
    if (m.t - m.startup < n * step || n >= U.strikes) return;
    m.data.n = n + 1;
    const a = (n / U.strikes) * TAU * 1.4 + rand(-0.3, 0.3);
    const p = t.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.4, 0.15, Math.sin(a) * 1.4));
    f.teleport(p);
    f.facing = yawOf(t.pos.x - p.x, t.pos.z - p.z);
    m.data.anim = n % 2 ? 'clawSwipe' : 'backfist';
    smoke(mt.vfx, p, 0.6);
    // Slash streak across the target
    mt.vfx.burst(t.chest(), { count: 14, color: PALE, color2: VIOLET, speed: [8, 14], dir: f.forward(new THREE.Vector3()), spread: 0.25, life: [0.12, 0.25], size: [0.05, 0.1], shape: 'spark', stretch: 4 });
    mt.audio.play('shade', { pos: t.pos, pitch: 1.4 + n * 0.1, vol: 0.7 });
    t.body.setLinvel({ x: 0, y: 1.2, z: 0 }, true);
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'RUSH', damage: U.damage, knockback: 1, hitstun: 0.5, unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.04, silent: true, status: 'hexed', statusTime: U.hexTime }), p);
  },
  onEndlagStart(f, m) {
    const t = m.data.tf as Fighter | null;
    const mt = f.match;
    f.cloak = 0;
    m.data.anim = 'clawSwipe';
    if (!t || !t.alive) return;
    const dir = f.forward(new THREE.Vector3());
    smoke(mt.vfx, t.chest(), 2.5);
    mt.vfx.flash(t.chest(), 0xffffff, 7, 0.25);
    mt.vfx.blastSphere(t.chest(), VIOLET, 3, 0.3);
    mt.vfx.shockwave(t.chest(), PALE, 5, 0.4, { normal: dir });
    mt.audio.play('bigExplosion', { pos: t.pos, vol: 0.7 });
    mt.camRig.addTrauma(f.isPlayer || t.isPlayer ? 0.75 : 0.3);
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'RUSH', damage: U.finalDamage, knockback: 20, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'hexed', statusTime: U.hexTime, dir }), f.pos);
  },
};

// ---------------------------------------------------------------------------
export const VESPER: CharacterDef = {
  id: 'vesper',
  name: 'Vesper Kade',
  title: 'The Eclipse',
  element: 'shadow',
  playstyle: 'Trickster',
  blurb: 'A hooded shadow-dancer who steps behind her prey and shreds them with claw flurries. Hexes slow enemy meter gain and make her blows cut deeper.',
  color: 0xa86cff,
  ratings: { power: 3, speed: 5, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildVesperRig,
  m1: makeM1Moves(C, 'shadow'),
  skills: [shadeStep, nightRend, shadowGrasp, fade],
  ultimate: eclipseExecution,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s: HitSpec) {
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
