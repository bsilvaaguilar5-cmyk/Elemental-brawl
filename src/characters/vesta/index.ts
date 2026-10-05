import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec, targetPoint } from '../../combat/actions';
import { rush, launcher, flurry, slam, type Flavor } from '../../combat/melee';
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

const fire = (status?: Flavor['status'], statusTime?: number): Flavor => ({
  element: 'fire',
  status,
  statusTime,
  fx: (f, at, power) => fireBurst(f.match.vfx, at, 0.4 + power * 0.6),
});

/** Flames streaming off the fists while an ability is out. */
function fistFlames(f: Fighter): void {
  const o = { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 2] as [number, number], up: 1.5, life: [0.2, 0.4] as [number, number], size: [0.18, 0.3] as [number, number], sizeEnd: 0.1, shape: 'puff' as const };
  f.match.vfx.burst(f.rig.worldPos('handR', _v), o);
  f.match.vfx.burst(f.rig.worldPos('handL', _v), o);
}

// ---------------------------------------------------------------------------
const flareJab = rush('flareJab', S.flareJab, fire('burn', S.flareJab.burnTime), {
  anim: 'dashPunch',
  trail: (f) => {
    fistFlames(f);
    f.match.vfx.burst(f.pos, { count: 2, color: 0xffb030, color2: 0xff3000, speed: [1, 3], dir: f.forward(_v).negate(), spread: 0.3, life: [0.2, 0.4], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff' });
  },
});

const risingFlame = launcher('risingFlame', S.risingFlame, fire('burn', S.risingFlame.burnTime), {
  anim: 'uppercut',
  trail: (f) => {
    fistFlames(f);
    f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.5), { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [1, 3], up: 6, life: [0.2, 0.4], size: [0.25, 0.4], shape: 'puff' });
  },
});

const blazeBarrage = flurry('blazeBarrage', S.blazeBarrage, fire('burn', S.blazeBarrage.burnTime), {
  anims: ['jabL', 'jabR'],
  finisherAnim: 'hook',
  trail: (f) => fistFlames(f),
});

const phoenixDrop = slam('phoenixDrop', S.phoenixDrop, fire('burn', S.phoenixDrop.burnTime), {
  anim: 'axeKick',
  leapHeight: 4,
  trail: (f) => {
    f.match.vfx.burst(f.pos, { count: 4, color: 0xfff0a0, color2: 0xff3000, speed: [1, 4], life: [0.25, 0.45], size: [0.3, 0.5], shape: 'puff' });
    // Flame "wings" streaming behind the dive
    const right = _v.set(-Math.cos(f.facing), 0, Math.sin(f.facing));
    for (const s of [-1, 1]) f.match.vfx.burst(f.chest().addScaledVector(right, s * 0.9), { count: 2, color: 0xffd04a, color2: 0xff5a1f, speed: [0.5, 1.5], up: 2, life: [0.25, 0.45], size: [0.2, 0.35], shape: 'puff' });
  },
});

const U = C.ultimate;
const meteorDive: MoveDef = {
  id: 'meteorDive',
  name: U.name,
  type: 'SLAM',
  desc: U.desc,
  anim: 'flipKick',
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
  ai: { min: 0, max: 14, kind: 'melee' },
  onStart(f, m) {
    const tp = targetPoint(f, U.range, 7);
    m.data.target = tp.pos;
    m.data.tf = tp.target;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onUpdate(f, m) {
    const target = m.data.target as THREE.Vector3;
    if (m.phase === 'startup') {
      const tf = m.data.tf as Fighter | null;
      if (tf && tf.alive && tf.grounded) target.set(tf.pos.x, Math.max(0, tf.groundY), tf.pos.z);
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
    radialHit(f, target, U.radius, spec(f, { name: U.name, type: 'SLAM', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, armorPierce: true, noCounter: true, unblockable: true, status: 'burn' }), { height: 3 });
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
  skills: [flareJab, risingFlame, blazeBarrage, phoenixDrop],
  ultimate: meteorDive,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    burnOnHit: true,
  },
  onUpdate(f, dt) {
    const rate = f.awakened ? 14 : 5;
    const o = { count: 1, color: 0xffa040, color2: 0xff3000, speed: [0.2, 0.6] as [number, number], up: 1.5, life: [0.3, 0.55] as [number, number], size: [0.05, 0.1] as [number, number], shape: 'cube' as const };
    emitFrom(f, 'handL', dt, rate, o);
    emitFrom(f, 'handR', dt, rate, o);
    emitFrom(f, 'neck', dt, f.awakened ? 10 : 3, { ...o, up: 2.5 });
    if (f.awakened && Math.random() < dt * 20) fireBurst(f.match.vfx, f.pos.clone().setY(f.pos.y - 0.6), 0.15);
  },
  ai: { preferredRange: 2.2, style: 'rush' },
};
