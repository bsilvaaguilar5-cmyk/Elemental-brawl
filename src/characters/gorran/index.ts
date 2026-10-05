import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec, targetPoint } from '../../combat/actions';
import { rush, slam, grab, counter, counterHit, type Flavor } from '../../combat/melee';
import { box, merge, SHARED } from '../../render/toon';
import { TAU, rand } from '../../core/math';
import { buildGorranRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.gorran;
const S = C.skills;
const _v = new THREE.Vector3();

function rockBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(16 * scale), color: 0x8a8074, color2: 0x6a8a4a, speed: [3 * scale, 9 * scale], up: 5, gravity: 24, life: [0.5, 1.0], size: [0.14, 0.32], shape: 'tetra', additive: false });
  vfx.burst(p, { count: Math.round(10 * scale), color: 0xd8ccbc, speed: [1, 4 * scale], up: 1, life: [0.6, 1.1], size: [0.4, 0.7], sizeEnd: 0.3, shape: 'puff', additive: false, drag: 2.5 });
}

function groundCracks(vfx: VFX, c: THREE.Vector3, radius: number): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + rand(-0.2, 0.2);
    for (let k = 1; k <= 4; k++) {
      const r = (k / 4) * radius;
      const p = new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 0.1, c.z + Math.sin(a) * r);
      vfx.burst(p, { count: 2, color: 0x6a6058, speed: [1, 3], up: 4 + (4 - k), gravity: 22, life: [0.4, 0.8], size: [0.15, 0.3], shape: 'tetra', additive: false });
    }
  }
}

const earth = (crackTime?: number): Flavor => ({ element: 'earth', status: crackTime ? 'cracked' : undefined, statusTime: crackTime, fx: (f, at, power) => rockBurst(f.match.vfx, at, 0.4 + power * 0.6) });

// ---------------------------------------------------------------------------
const baseCharge = rush('landslideCharge', S.landslideCharge, earth(), {
  anim: 'shoulder',
  armor: true,
  canAir: false,
  trail: (f) => {
    if (Math.random() < 0.7) f.match.vfx.burst(f.pos.clone().setY(f.groundY + 0.2), { count: 2, color: 0xd8ccbc, speed: [1, 3], up: 1.5, life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.2, shape: 'puff', additive: false });
  },
});
const landslideCharge: MoveDef = {
  ...baseCharge,
  onActiveStart(f, m) {
    baseCharge.onActiveStart?.(f, m);
    // Plow through props on the way.
    m.data.bulldoze = true;
  },
  onEndlagStart(f, m) {
    baseCharge.onEndlagStart?.(f, m);
    m.data.bulldoze = false;
  },
};

const quakeSlam = slam('quakeSlam', S.quakeSlam, earth(S.quakeSlam.crackTime), {
  anim: 'stomp',
  leapHeight: 3,
  onImpact: (f, at) => groundCracks(f.match.vfx, at, S.quakeSlam.radius),
});

const rockBottom = grab('rockBottom', S.rockBottom, earth(S.rockBottom.crackTime), {
  finish: 'slam',
  hold: 0.36,
  finishAnim: 'slamDown',
  onFinish: (f, e) => groundCracks(f.match.vfx, e.pos.clone().setY(Math.max(0, e.groundY)), 3),
});

const bedrock = counter('bedrock', S.bedrock, earth(S.bedrock.crackTime), (f, att) => {
  const mt = f.match;
  rockBurst(mt.vfx, f.chest(), 1.4);
  mt.audio.play('rock', { pos: f.pos, vol: 1.3 });
  if (!att.alive) return;
  const dir = att.pos.clone().sub(f.pos).setY(0).normalize();
  mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0xc8b090, 4, 0.35);
  mt.combat.applyHit(f, att, counterHit(f, S.bedrock, earth(S.bedrock.crackTime), dir), f.pos);
});

// ---------------------------------------------------------------------------
// Avalanche: leap onto the target with a giant stone fist (built on the fighter, gone after the hit).
const U = C.ultimate;
const avalanche: MoveDef = {
  id: 'avalanche',
  name: U.name,
  type: 'SLAM',
  desc: U.desc,
  anim: 'hammerFist',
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
  ai: { min: 0, max: 13, kind: 'melee' },
  onStart(f, m) {
    const tp = targetPoint(f, U.range, 6);
    m.data.target = tp.pos;
    m.data.tf = tp.target;
    m.data.startY = f.pos.y;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    // Stone gauntlet that grows over both fists.
    const geo = merge([box(0.9, 0.9, 0.9, 0x8a7a64, {}), box(1.05, 0.25, 1.05, 0x6a5a48, { y: 0.4 }), box(0.3, 0.3, 0.3, 0xa8e07a, { x: 0.35, y: -0.35, z: 0.35 })], true);
    const fist = new THREE.Mesh(geo, SHARED.toonVC);
    fist.add(new THREE.Mesh(geo, SHARED.outline));
    fist.scale.setScalar(0.01);
    f.rig.joints.handR.add(fist);
    m.data.fist = fist;
  },
  onUpdate(f, m) {
    const fist = m.data.fist as THREE.Mesh;
    if (fist) fist.scale.setScalar(Math.min(1.6, 0.2 + m.t * 2.2));
    if (m.phase !== 'startup') return;
    const target = m.data.target as THREE.Vector3;
    const tf = m.data.tf as Fighter | null;
    if (tf && tf.alive && tf.grounded) target.set(tf.pos.x, Math.max(0, tf.groundY), tf.pos.z);
    const wantY = Math.max(m.data.startY as number, target.y + 1) + 6;
    const to = _v.subVectors(target, f.pos).setY(0);
    m.lunge = new THREE.Vector3(to.x * 2, f.pos.y < wantY ? 20 : 0.5, to.z * 2);
    m.keepVy = false;
    if (Math.random() < 0.5) rockBurst(f.match.vfx, f.rig.worldPos('handR', _v), 0.15);
  },
  onActiveStart(f, m) {
    const target = m.data.target as THREE.Vector3;
    const d = _v.set(target.x, target.y + 1.0, target.z).sub(f.pos);
    m.lunge = d.multiplyScalar(1 / Math.max(0.05, m.active));
    m.keepVy = false;
  },
  onEndlagStart(f, m) {
    const target = m.data.target as THREE.Vector3;
    m.lunge = null;
    f.teleport(new THREE.Vector3(target.x, target.y + 1.02, target.z));
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const mt = f.match;
    const g = target.clone().setY(target.y + 0.1);
    rockBurst(mt.vfx, g.clone().setY(g.y + 0.5), 3);
    groundCracks(mt.vfx, g, U.radius);
    mt.vfx.flash(g.clone().setY(g.y + 1), 0xffffff, 9, 0.3);
    mt.vfx.shockwave(g, 0xc8e07a, U.radius * 1.8, 0.55);
    mt.vfx.shockwave(g, 0xe8dcc8, U.radius * 2.4, 0.7, { opacity: 0.6 });
    mt.vfx.light(g.clone().setY(g.y + 2), 0xa8e07a, 140, 0.5);
    mt.audio.play('bigExplosion', { pos: g });
    mt.audio.play('stomp', { pos: g, vol: 1.4 });
    mt.camRig.addTrauma(f.isPlayer ? 0.95 : 0.4);
    mt.props.breakInRadius(g.clone().setY(1), U.radius * 0.9, 16);
    radialHit(f, target, U.radius, spec(f, { name: U.name, type: 'SLAM', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, armorPierce: true, noCounter: true, unblockable: true, status: 'cracked', statusTime: 6 }), { height: 3.5 });
  },
  onEnd(_f, m) {
    const fist = m.data.fist as THREE.Mesh | undefined;
    fist?.removeFromParent();
    fist?.geometry.dispose();
  },
  onCancel(_f, m) {
    const fist = m.data.fist as THREE.Mesh | undefined;
    fist?.removeFromParent();
    fist?.geometry.dispose();
  },
};

// ---------------------------------------------------------------------------
export const GORRAN: CharacterDef = {
  id: 'gorran',
  name: 'Gorran Flint',
  title: 'The Bulwark',
  element: 'earth',
  playstyle: 'Tank',
  blurb: 'An unstoppable wall of stone. Slow, but every blow lands like a landslide, and he shrugs off what would floor anyone else.',
  color: 0x8c7a5a,
  ratings: { power: 5, speed: 2, range: 3, defense: 5, difficulty: 2 },
  numbers: C,
  buildRig: buildGorranRig,
  m1: makeM1Moves(C, 'earth'),
  skills: [landslideCharge, quakeSlam, rockBottom, bedrock],
  ultimate: avalanche,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    armor: true,
    damageTakenMult: C.awakening.damageTakenMult,
  },
  onUpdate(f, dt) {
    if (f.awakened && Math.random() < dt * 8) f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.9), { count: 1, color: 0x8a8074, speed: [0.5, 1.5], up: 1, gravity: 10, life: [0.4, 0.7], size: [0.08, 0.16], shape: 'tetra', additive: false, radius: 0.6 });
  },
  onLand(f) {
    if (f.vel.y < -14) rockBurst(f.match.vfx, f.pos.clone().setY(f.groundY + 0.1), 0.5);
  },
  ai: { preferredRange: 2.5, style: 'tank' },
};
