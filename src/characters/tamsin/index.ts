import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, spec } from '../../combat/actions';
import { acrobat, launcher, flurry, animSeg, type Flavor } from '../../combat/melee';
import { linkCombos } from '../shared';
import { beam } from '../../combat/fxmesh';
import { rand, TAU, yawOf } from '../../core/math';
import { buildTamsinRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.tamsin;
const S = C.skills;
const X = C.combos;
const WIND = 0xd8ffe8;
const WIND2 = 0x8fe8b0;
const _v = new THREE.Vector3();

function gust(vfx: VFX, p: THREE.Vector3, scale = 1, dir?: THREE.Vector3): void {
  vfx.burst(p, { count: Math.round(16 * scale), color: 0xffffff, color2: WIND2, speed: [5, 12 * scale], dir, spread: dir ? 0.5 : 1, life: [0.15, 0.35], size: [0.05, 0.09], shape: 'spark', stretch: 3 });
  vfx.burst(p, { count: Math.round(8 * scale), color: 0xf0fff4, speed: [1, 4 * scale], life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 3 });
  vfx.shockwave(p, WIND, 2 * scale, 0.3, { normal: dir });
}

const wind = (windTime?: number): Flavor => ({ element: 'wind', status: windTime ? 'winded' : undefined, statusTime: windTime, fx: (f, at, power) => gust(f.match.vfx, at, 0.4 + power * 0.5) });

/** Wind spiraling around her during spinning moves. */
function spiral(f: Fighter, r = 1.1): void {
  const a = Math.random() * TAU;
  const p = f.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, rand(-0.8, 0.8), Math.sin(a) * r));
  f.match.vfx.burst(p, { count: 1, color: 0xffffff, color2: WIND2, speed: [3, 5], dir: new THREE.Vector3(-Math.sin(a), 0.3, Math.cos(a)), spread: 0.1, life: [0.2, 0.35], size: [0.05, 0.08], shape: 'spark', stretch: 3 });
}

// ---------------------------------------------------------------------------
// Gale: fills while she is airborne and drains on the ground. It speeds her
// up and, past half, grants a third Tailwind charge.
// ---------------------------------------------------------------------------
const GALE: ResourceDef = {
  name: 'Gale',
  max: 100,
  color: 0x8fe8b0,
  onHit: 4,
  speedMult: (f) => 1 + 0.2 * f.resFrac,
  label: (f) => `Gale ${Math.floor(f.res)}${f.res >= 50 ? ' · 3 dashes' : ''}`,
  update(f, dt) {
    if (f.awakened) f.res = 100;
    else if (!f.grounded) f.gainRes(16 * dt);
    else f.res = Math.max(0, f.res - 12 * dt);
  },
};

const tailwindCharges = (f: Fighter) => S.tailwind.charges + (f.res >= 50 ? 1 : 0);

// ---------------------------------------------------------------------------
/** Air mobility with several charges per jump. */
const TW = S.tailwind;
const tailwind: MoveDef = {
  id: 'tailwind',
  name: TW.name,
  type: 'RUSH',
  desc: TW.desc,
  anim: 'butterflyKick',
  startup: TW.startup,
  active: TW.active,
  endlag: TW.endlag,
  cooldown: TW.cooldown,
  damage: TW.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 3, max: 20, kind: 'mobility' },
  canUse: (f) => f.airCharges < tailwindCharges(f),
  onStart(f, m) {
    f.airCharges++;
    const I = f.intent;
    const dir = I.move.lengthSq() > 0.01 ? new THREE.Vector3(I.move.x, 0, I.move.y).normalize() : f.forward(new THREE.Vector3());
    m.data.dir = dir;
    f.facing = yawOf(dir.x, dir.z);
    if (f.grounded) f.teleport(f.pos.clone().setY(f.pos.y + 0.6));
    f.match.audio.play('dash', { pos: f.pos });
  },
  onActiveStart(f, m) {
    const dir = m.data.dir as THREE.Vector3;
    m.lunge = dir.clone().multiplyScalar(TW.speed * (f.awakened ? 1.2 : 1));
    m.lunge.y = 0.6;
    m.keepVy = false;
    f.trails.footR.emitting = true;
    gust(f.match.vfx, f.chest(), 0.7, dir.clone().negate());
  },
  onActive(f, m) {
    f.match.vfx.burst(f.chest(), { count: 2, color: 0xffffff, color2: WIND2, speed: [0.5, 1.5], life: [0.2, 0.35], size: [0.05, 0.08], shape: 'spark', stretch: 3 });
    meleeSweep(f, m, { range: 1.4, arc: 360, spec: spec(f, { name: TW.name, type: 'RUSH', damage: TW.damage * (f.awakened ? 1.25 : 1), knockback: 6, lift: 5, hitstun: 0.4 }) });
  },
  onEndlagStart(f, m) {
    const l = m.lunge;
    m.lunge = null;
    if (l) f.body.setLinvel({ x: l.x * 0.35, y: 2, z: l.z * 0.35 }, true);
  },
};

/** Area launcher: everyone around her goes up, and so does she. */
const updraft = launcher('updraft', S.updraft, wind(), {
  anim: 'cartwheelKick',
  radial: true,
  trail: (f) => spiral(f, 1.4),
  ai: { min: 0, max: 3.2, kind: 'melee' },
});

/** Dragnet: a steerable whirlwind that sucks enemies in and carries them. */
const CK = S.cycloneKick;
const baseCyclone = flurry('cycloneKick', CK, wind(CK.windTime), {
  anims: ['spinKick', 'tornadoKick'],
  finisherAnim: 'cartwheelKick',
  radial: true,
  trail: (f, _m, dt) => {
    spiral(f, CK.radius * 0.7);
    spiral(f, CK.radius);
    // Suck in everyone nearby.
    for (const e of f.enemies()) {
      _v.subVectors(f.pos, e.pos);
      const dy = _v.y;
      _v.y = 0;
      const d = _v.length();
      if (d < 0.9 || d > CK.pullRadius || Math.abs(dy) > 3 || e.invuln > 0 || e.state === 'ragdoll') continue;
      const k = (CK.pull * dt) / d;
      e.nudge(_v.x * k, 0, _v.z * k);
    }
  },
});
const cycloneKick: MoveDef = {
  ...baseCyclone,
  moveMult: 0.55,
  ai: { min: 0, max: CK.pullRadius, kind: 'melee', weight: 1.2 },
  onActiveStart(f, m) {
    baseCyclone.onActiveStart?.(f, m);
    f.match.vfx.vortex(f.pos.clone().setY(f.groundY), CK.radius, 2.6, WIND, m.active, 1.6, WIND2);
    m.lunge = null;
  },
  onActive(f, m, dt) {
    baseCyclone.onActive?.(f, m, dt);
    m.lunge = null;
  },
};

/** Vertical spike: a column of wind straight down, and a bounce back up. */
const DB = S.downburst;
const downburst: MoveDef = {
  id: 'downburst',
  name: DB.name,
  type: 'SLAM',
  desc: DB.desc,
  anim: 'axeFlip',
  startup: DB.startup,
  active: DB.active,
  endlag: DB.endlag,
  cooldown: DB.cooldown,
  damage: DB.damage,
  canAir: true,
  moveMult: 0.2,
  ai: { min: 0, max: 3, kind: 'area', weight: 1 },
  onStart(f, m) {
    // From the ground she springs up first.
    if (f.grounded) {
      m.data.hop = true;
      f.body.setLinvel({ x: f.vel.x * 0.4, y: 15, z: f.vel.z * 0.4 }, true);
    } else {
      f.body.setLinvel({ x: f.vel.x * 0.4, y: Math.max(f.vel.y, 2), z: f.vel.z * 0.4 }, true);
    }
    f.match.audio.play('wind', { pos: f.pos, vol: 0.6 });
  },
  onActiveStart(f) {
    const mt = f.match;
    const top = f.pos.clone();
    const floorY = Math.max(0, f.groundY);
    const g = top.clone().setY(floorY + 0.06);
    const col = beam(WIND, 1.6);
    col.position.copy(top);
    col.lookAt(g);
    col.scale.z = Math.max(0.5, top.y - floorY);
    mt.scene.add(col);
    let t = 0;
    mt.addEffect({
      update(dt) {
        t += dt;
        (col.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - t / 0.3));
        col.scale.x = col.scale.y = 1.6 * (1 + t * 3);
        return t < 0.3;
      },
      dispose() {
        mt.scene.remove(col);
      },
    });
    gust(mt.vfx, top, 1.2, new THREE.Vector3(0, -1, 0));
    mt.vfx.shockwave(g, WIND, DB.radius * 2.2, 0.4);
    mt.vfx.burst(g, { count: 24, color: 0xf0fff4, speed: [4, 10], life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 3, flat: true });
    mt.audio.play('bigExplosion', { pos: g, vol: 0.5, pitch: 1.4 });
    mt.camRig.addTrauma(f.isPlayer ? 0.3 : 0.1);
    for (const e of f.enemies()) {
      const dx = e.pos.x - top.x;
      const dz = e.pos.z - top.z;
      if (dx * dx + dz * dz > (DB.radius + 0.45) ** 2) continue;
      if (e.pos.y > top.y + 1 || e.pos.y < floorY - 1 || top.y - e.pos.y > DB.depth) continue;
      mt.combat.applyHit(f, e, spec(f, { name: DB.name, type: 'SLAM', damage: DB.damage * (f.awakened ? 1.25 : 1), knockback: 2, lift: -30, ragdoll: true, ragdollTime: 1, spike: true, heavy: true, guardBreak: true, status: 'winded', statusTime: DB.windTime }), top);
    }
    // Bounce up and get a Tailwind charge back.
    f.body.setLinvel({ x: f.vel.x * 0.3, y: DB.bounce, z: f.vel.z * 0.3 }, true);
    f.airCharges = Math.max(0, f.airCharges - 1);
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Updraft -> Cyclone Kick: juggle the launched crowd in a mid-air whirlwind. */
const SKY = X.skyCyclone;
const skyCyclone = acrobat('skyCyclone', SKY, wind(SKY.windTime), {
  anim: 'raveL',
  anims: ['raveL', 'raveR'],
  dive: [0, 0.5],
  every: 0.08,
  radial: true,
  ai: { min: 0, max: 3.2, kind: 'melee', weight: 1.3 },
  trail: (f) => {
    spiral(f, SKY.radius * 0.6);
    spiral(f, SKY.radius);
  },
});

/** Tailwind -> Downburst: a homing drill kick that spikes and bounces. */
const FD = X.falconDive;
const falconDive = acrobat('falconDive', FD, wind(FD.windTime), {
  anim: 'drillKick',
  dive: [28, 0],
  home: true,
  spike: true,
  bounce: 12,
  landStop: true,
  ai: { min: 0, max: 12, kind: 'melee', weight: 1.3 },
  trail: (f, m) => {
    spiral(f, 0.7);
    f.match.vfx.burst(f.chest(), { count: 2, color: 0xffffff, color2: WIND2, speed: [0.5, 1.5], dir: (m.data.dir as THREE.Vector3 | undefined)?.clone().negate(), spread: 0.3, life: [0.2, 0.35], size: [0.05, 0.08], shape: 'spark', stretch: 3 });
  },
  onHit: (f, t) => {
    gust(f.match.vfx, t.chest(), 1.1, new THREE.Vector3(0, -1, 0));
    f.airCharges = Math.max(0, f.airCharges - 1);
  },
});

/** Cyclone Kick -> Updraft: the whirlwind becomes a launching twister. */
const twisterLaunch = launcher('twisterLaunch', X.twisterLaunch, wind(X.twisterLaunch.windTime), {
  anim: 'tornadoKick',
  radial: true,
  ai: { min: 0, max: 4, kind: 'melee', weight: 1.3 },
  trail: (f) => {
    spiral(f, 1.6);
    spiral(f, 2.6);
  },
});

const COMBOS = linkCombos('tamsin', [
  [updraft, cycloneKick, skyCyclone],
  [tailwind, downburst, falconDive],
  [cycloneKick, updraft, twisterLaunch],
]);

// ---------------------------------------------------------------------------
// Tempest Rush: catch the target in a cyclone, spin them into the sky and spike them down.
const U = C.ultimate;
const tempestRush: MoveDef = {
  id: 'tempestRush',
  name: U.name,
  type: 'GRAB',
  desc: U.desc,
  anim: 'grab',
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
  ai: { min: 0, max: 6, kind: 'melee' },
  onStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(U.speed);
    m.keepVy = true;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActive(f, m) {
    if (m.data.held) return;
    const e = f.match.combat.aimTarget(f, U.range + 0.5, 1.0);
    if (!e || e.pos.distanceTo(f.pos) > U.range + 0.6) return;
    const r = f.match.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: 2, hitstun: 1.6, stunKind: 'grabbed', unblockable: true, noCounter: true, armorPierce: true }), f.pos);
    if (r !== 'hit') return;
    m.data.held = e;
    m.data.base = f.pos.clone();
    m.t = m.startup + m.active;
    m.lunge = null;
    gust(f.match.vfx, e.chest(), 1.2);
  },
  onUpdate(f, m) {
    const e = m.data.held as Fighter | undefined;
    if (!e || m.phase !== 'endlag') return;
    const mt = f.match;
    const base = m.data.base as THREE.Vector3;
    const ht = m.t - m.startup - m.active;
    const rise = 0.9;
    if (ht < rise) {
      // Spiral up together
      const k = ht / rise;
      const a = ht * 16;
      animSeg(m, 'tornadoKick', 'active', 0.6);
      const center = base.clone().setY(base.y + k * 9);
      f.teleport(center.clone().add(new THREE.Vector3(Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1)));
      e.teleport(center.clone().add(new THREE.Vector3(-Math.cos(a) * 1.1, 0.4, -Math.sin(a) * 1.1)));
      f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      f.facing = yawOf(e.pos.x - f.pos.x, e.pos.z - f.pos.z);
      for (let i = 0; i < 3; i++) spiral(f, 1.6);
      if (Math.random() < 0.3) mt.audio.play('wind', { pos: f.pos, vol: 0.5 });
    } else if (!m.data.spiked) {
      m.data.spiked = true;
      animSeg(m, 'axeKick', 'active', 0.6);
      gust(mt.vfx, e.chest(), 2, new THREE.Vector3(0, -1, 0));
      mt.vfx.flash(e.chest(), 0xffffff, 6, 0.2);
      mt.audio.play('bigExplosion', { pos: e.pos, vol: 0.6 });
      mt.camRig.addTrauma(f.isPlayer || e.isPlayer ? 0.7 : 0.3);
      // Spike them straight down; the ground impact does the rest.
      mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: U.damage, knockback: 0, lift: -34, ragdoll: true, ragdollTime: 1.3, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'winded', statusTime: 4 }), f.pos);
      f.body.setLinvel({ x: 0, y: 4, z: 0 }, true);
    } else {
      animSeg(m, 'axeKick', 'endlag', (ht - rise) / Math.max(0.05, m.endlag - rise));
    }
  },
  onCancel(_f, m) {
    const e = m.data.held as Fighter | undefined;
    if (e && e.state === 'stun' && e.stunKind === 'grabbed') e.stunTime = Math.min(e.stunTime, 0.1);
  },
};

// ---------------------------------------------------------------------------
export const TAMSIN: CharacterDef = {
  id: 'tamsin',
  name: 'Tamsin Reed',
  title: 'The Crosswind',
  element: 'wind',
  playstyle: 'Aerial',
  blurb: 'An acrobat who lives above the fight: the longer she stays airborne the faster she gets, juggling with updrafts and spiking enemies with Downburst.',
  color: 0x8fe8b0,
  ratings: { power: 3, speed: 4, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildTamsinRig,
  m1: makeM1Moves(C, 'wind'),
  skills: [tailwind, updraft, cycloneKick, downburst],
  combos: COMBOS,
  ultimate: tempestRush,
  resource: GALE,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    hover: true,
  },
  onUpdate(f, dt) {
    const rate = f.awakened ? 25 : 4;
    if (Math.random() < dt * rate) spiral(f, 0.7);
  },
  ai: { preferredRange: 3, style: 'aerial' },
};
