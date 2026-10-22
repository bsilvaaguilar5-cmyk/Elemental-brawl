import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec, groundAhead } from '../../combat/actions';
import { acrobat, flurry, counter, counterHit, variant, type Flavor } from '../../combat/melee';
import { rand, TAU, yawOf } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { buildVesperRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.vesper;
const S = C.skills;
const X = C.combos;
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

/** A shadow crescent swept in an arc in front of her. */
function crescentTrail(f: Fighter): void {
  f.match.vfx.burst(f.rig.worldPos('footR', _v), { count: 3, color: PALE, color2: VIOLET, speed: [0.3, 1.2], life: [0.25, 0.45], size: [0.12, 0.22], shape: 'spark' });
  f.match.vfx.burst(f.rig.worldPos('footR', _v), { count: 1, color: 0x2a1650, color2: 0x0e0818, speed: [0.1, 0.5], life: [0.4, 0.6], size: [0.25, 0.4], sizeEnd: 0.05, shape: 'puff', additive: false });
}

/** Launcher: an overhead bicycle kick that leaves her hanging after the target. */
const CF = S.crescentFlip;
const crescentFlip = acrobat('crescentFlip', CF, shadow(CF.hexTime), {
  anim: 'bicycleKick',
  leap: [3, 6],
  single: true,
  selfLift: 10,
  ai: { min: 0, max: 3, kind: 'melee', weight: 1.2 },
  trail: (f) => crescentTrail(f),
  onHit: (f, t) => {
    f.match.vfx.shockwave(t.chest(), PALE, 2.6, 0.25, { normal: new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.facing) });
    smoke(f.match.vfx, t.chest(), 0.8);
  },
});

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
// Skill combinations
// ---------------------------------------------------------------------------
/** Shadow Swap -> Night Rend: a harder, hungrier frenzy from behind. */
const backstabFrenzy = variant(nightRend, {
  id: 'backstabFrenzy',
  name: X.backstabFrenzy.name,
  desc: X.backstabFrenzy.desc,
  power: 1.3,
  startup: X.backstabFrenzy.startup,
  onHitTarget: (f, _t, s) => {
    // Night Rend already heals; drink as much again.
    if (s.damage > 0) f.health = Math.min(f.maxHealth, f.health + s.damage * f.damageMult() * X.backstabFrenzy.lifesteal);
  },
});

/** Fade -> Crescent Flip: an unblockable bicycle kick on the attacker. */
const eclipseFlip = acrobat('eclipseFlip', X.eclipseFlip, shadow(X.eclipseFlip.hexTime), {
  anim: 'bicycleKick',
  dive: [16, 4],
  home: true,
  single: true,
  selfLift: 10,
  ai: { min: 0, max: 8, kind: 'melee', weight: 1.4 },
  trail: (f) => crescentTrail(f),
});

/** Crescent Flip -> Shadow Swap: blink above the launched target and spike them down. */
const moonBase = acrobat('moonfallSwap', X.moonfallSwap, shadow(X.moonfallSwap.hexTime), {
  anim: 'axeFlip',
  dive: [26, 0],
  home: true,
  spike: true,
  single: true,
  landStop: true,
  ai: { min: 0, max: 12, kind: 'melee', weight: 1.4 },
  trail: (f) => crescentTrail(f),
});
const moonfallSwap: MoveDef = {
  ...moonBase,
  onStart(f, m) {
    moonBase.onStart!(f, m);
    const t = m.data.target as Fighter | null;
    if (!t || !t.alive || t.pos.distanceTo(f.pos) > X.moonfallSwap.reach) return;
    const from = f.pos.clone();
    f.teleport(t.pos.clone().setY(t.pos.y + 1.8));
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    m.lunge = new THREE.Vector3(0, 0, 0);
    m.keepVy = false;
    f.invuln = Math.max(f.invuln, 0.15);
    smoke(f.match.vfx, from, 1);
    smoke(f.match.vfx, f.chest(), 1);
    f.match.vfx.bolt(from, f.pos.clone(), VIOLET, { width: 0.1, segments: 8, branches: 0, life: 0.2, jag: 0.4 });
    f.match.audio.play('shade', { pos: f.pos, pitch: 1.3 });
  },
};

const COMBOS = linkCombos('vesper', [
  [shadowSwap, nightRend, backstabFrenzy],
  [fade, crescentFlip, eclipseFlip],
  [crescentFlip, shadowSwap, moonfallSwap],
]);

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
  skills: [shadowSwap, nightRend, crescentFlip, fade],
  combos: COMBOS,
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
