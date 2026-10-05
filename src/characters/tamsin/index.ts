import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, spec } from '../../combat/actions';
import { launcher, flurry, slam, animSeg, type Flavor } from '../../combat/melee';
import { rand, TAU, yawOf } from '../../core/math';
import { buildTamsinRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.tamsin;
const S = C.skills;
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
const TW = S.tailwind;
const tailwind: MoveDef = {
  id: 'tailwind',
  name: TW.name,
  type: 'RUSH',
  desc: TW.desc,
  anim: 'airDash',
  startup: TW.startup,
  active: TW.active,
  endlag: TW.endlag,
  cooldown: TW.cooldown,
  damage: TW.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 3, max: 20, kind: 'mobility' },
  canUse: (f) => f.airCharges < TW.charges,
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

const updraft = launcher('updraft', S.updraft, wind(), {
  anim: 'cartwheelKick',
  radial: true,
  trail: (f) => spiral(f, 1.4),
  ai: { min: 0, max: 3.2, kind: 'melee' },
});

const cycloneKick = flurry('cycloneKick', S.cycloneKick, wind(S.cycloneKick.windTime), {
  anims: ['spinKick', 'tornadoKick'],
  finisherAnim: 'cartwheelKick',
  radial: true,
  trail: (f) => {
    spiral(f, S.cycloneKick.radius * 0.7);
    spiral(f, S.cycloneKick.radius);
  },
});

const skyfall = slam('skyfall', S.skyfall, wind(), {
  anim: 'dropKick',
  leapHeight: 5,
  trail: (f) => gust(f.match.vfx, f.chest(), 0.15, f.forward(_v).negate()),
});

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
  blurb: 'An acrobat who lives above the fight, juggling enemies with updrafts, cartwheel kicks and dives from the sky.',
  color: 0x8fe8b0,
  ratings: { power: 3, speed: 4, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildTamsinRig,
  m1: makeM1Moves(C, 'wind'),
  skills: [tailwind, updraft, cycloneKick, skyfall],
  ultimate: tempestRush,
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
