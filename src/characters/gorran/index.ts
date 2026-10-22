import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec } from '../../combat/actions';
import { acrobat, grab, slam, animSeg, type Flavor } from '../../combat/melee';
import { boulder } from '../../combat/fxmesh';
import { TAU, rand, dampAngle } from '../../core/math';
import { linkCombos } from '../shared';
import { buildGorranRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.gorran;
const S = C.skills;
const X = C.combos;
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
// Grit: builds from punishment taken (and a little from hits landed). The
// more Grit, the less damage he takes and the harder he hits.
// ---------------------------------------------------------------------------
const GRIT: ResourceDef = {
  name: 'Grit',
  max: 100,
  color: 0xc8a060,
  onHurt: 1.3,
  onHit: 3,
  regen: -3,
  delay: 5,
  damageTakenMult: (f) => 1 - 0.15 * f.resFrac,
  damageMult: (f) => 1 + 0.08 * f.resFrac,
  label: (f) => `Grit ${Math.floor(f.res)}%`,
};

// ---------------------------------------------------------------------------
/** Armored bulldozer: scoops up every enemy in the path and carries them. */
const L = S.landslideCharge;
const landslideCharge: MoveDef = {
  id: 'landslideCharge',
  name: L.name,
  type: 'RUSH',
  desc: L.desc,
  anim: 'shoulder',
  startup: L.startup,
  active: L.active,
  endlag: L.endlag,
  cooldown: L.cooldown,
  damage: L.damage,
  armor: true,
  canAir: false,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: 12, kind: 'melee', weight: 1.2, needsGround: true },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: 'earth', vol: 0.7 });
  },
  onActiveStart(f, m) {
    const dir = f.forward(new THREE.Vector3());
    m.data.dir = dir;
    m.data.carried = [] as Fighter[];
    m.data.smash = 0;
    m.lunge = dir.clone().multiplyScalar(L.speed * (f.awakened ? 1.2 : 1));
    m.keepVy = true;
    f.match.audio.play('dash', { pos: f.pos, pitch: 0.7 });
  },
  onActive(f, m, dt) {
    const mt = f.match;
    const dir = m.data.dir as THREE.Vector3;
    const carried = m.data.carried as Fighter[];
    mt.vfx.burst(f.pos.clone().setY(f.groundY + 0.2), { count: 2, color: 0xd8ccbc, speed: [1, 3], up: 1.5, life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.2, shape: 'puff', additive: false });
    m.data.smash = (m.data.smash as number) - dt;
    if ((m.data.smash as number) <= 0) {
      m.data.smash = 0.1;
      mt.props.breakInRadius(f.pos.clone().addScaledVector(dir, 1.4).setY(1), 1.6, 12);
    }
    // Scoop up anyone in front of the shoulder.
    for (const e of f.enemies()) {
      if (carried.includes(e) || m.hitSet.has(e)) continue;
      _v.subVectors(e.pos, f.pos);
      if (Math.abs(_v.y) > 2) continue;
      _v.y = 0;
      const d = _v.length();
      if (d > L.radius + 0.5 || (d > 0.5 && _v.dot(dir) / d < 0.2)) continue;
      m.hitSet.add(e);
      const r = mt.combat.applyHit(f, e, spec(f, { name: L.name, type: 'RUSH', damage: L.damage, hitstun: 0.8, stunKind: 'grabbed', hitstop: 0.03, dir }), f.pos);
      if (r === 'hit') {
        carried.push(e);
        rockBurst(mt.vfx, e.chest(), 0.4);
      }
    }
    // Pile the carried enemies up in front.
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    carried.forEach((e, i) => {
      if (!e.alive || e.state !== 'stun') return;
      const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.9;
      const want = f.pos.clone().addScaledVector(dir, 1.45 + Math.floor(i / 3) * 0.6).addScaledVector(right, side);
      want.y = f.pos.y + 0.15;
      e.teleport(want);
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      e.stunTime = Math.max(e.stunTime, 0.3);
    });
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const dir = (m.data.dir as THREE.Vector3) ?? f.forward(_v);
    m.lunge = null;
    f.body.setLinvel({ x: dir.x * 3, y: 0, z: dir.z * 3 }, true);
    const carried = (m.data.carried as Fighter[]) ?? [];
    if (!carried.length) return;
    mt.vfx.shockwave(f.pos.clone().addScaledVector(dir, 1.4).setY(f.groundY + 0.05), 0xc8b090, 4.5, 0.35);
    rockBurst(mt.vfx, f.chest().addScaledVector(dir, 1.3), 1.3);
    mt.audio.play('rock', { pos: f.pos, vol: 1.3 });
    for (const e of carried) {
      if (!e.alive) continue;
      mt.combat.applyHit(f, e, spec(f, { name: L.name, type: 'RUSH', damage: L.finalDamage * (f.awakened ? 1.25 : 1), knockback: L.knockback, lift: L.lift, ragdoll: true, heavy: true, dir }), f.pos);
    }
    m.data.carried = [];
  },
  onCancel(_f, m) {
    for (const e of (m.data.carried as Fighter[]) ?? []) if (e.state === 'stun' && e.stunKind === 'grabbed') e.stunTime = Math.min(e.stunTime, 0.1);
  },
};

/** Armored backflip body splash: cracks the floor in a ring around the landing. */
const MP = S.moonsaultPress;
const moonsaultPress = slam('moonsaultPress', MP, earth(MP.crackTime), {
  anim: 'moonsault',
  leapHeight: 3.6,
  armor: true,
  onImpact: (f, at) => {
    groundCracks(f.match.vfx, at, MP.radius);
    rockBurst(f.match.vfx, at.clone().setY(at.y + 0.3), 1.2);
  },
});

/** Armor-crushing suplex: works through super armor and keeps it broken. */
const rockBottom = grab('rockBottom', S.rockBottom, earth(S.rockBottom.crackTime), {
  finish: 'suplex',
  hold: 0.32,
  finishAnim: 'suplex',
  onFinish: (f, e) => {
    groundCracks(f.match.vfx, e.pos.clone().setY(Math.max(0, e.groundY)), 3);
    e.armorTimer = 0;
    e.armorBreak = Math.max(e.armorBreak, S.rockBottom.armorBreak);
    f.match.hud.popup('ARMOR CRUSHED', e.pos, 0xe8d8b8, 'small');
  },
});

/** Absorb and release: armored stance that stores damage and returns it. */
const B = S.bedrock;
const bedrock: MoveDef = {
  id: 'bedrock',
  name: B.name,
  type: 'SHIELD',
  desc: B.desc,
  anim: 'counter',
  startup: B.startup,
  active: B.active,
  endlag: B.endlag,
  cooldown: B.cooldown,
  damage: B.damage,
  armor: true,
  canAir: false,
  moveMult: 0,
  ai: { min: 0, max: 4, kind: 'self', weight: 0.9, needsGround: true },
  onStart(f, m) {
    m.data.stored = 0;
    f.match.audio.play('rock', { pos: f.pos, pitch: 0.7 });
    f.match.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0xc8b090, 2.4, 0.3);
  },
  onActive(f, m) {
    m.lunge = new THREE.Vector3(0, 0, 0);
    if (Math.random() < 0.4) {
      const a = Math.random() * TAU;
      f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, rand(-0.8, 0.6), Math.sin(a) * 0.9)), { count: 1, color: 0x8a8074, color2: 0x6a6058, speed: [0.2, 0.6], life: [0.3, 0.5], size: [0.15, 0.28], shape: 'tetra', additive: false, spin: 4 });
    }
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const stored = m.data.stored as number;
    const g = f.pos.clone().setY(f.groundY + 0.06);
    const r = B.radius + Math.min(2, stored * 0.06);
    rockBurst(mt.vfx, f.chest(), 1 + Math.min(2, stored / 10));
    groundCracks(mt.vfx, g, r);
    mt.vfx.shockwave(g, 0xc8e07a, r * 2, 0.45);
    mt.audio.play('stomp', { pos: g, vol: 1 + Math.min(0.5, stored / 30) });
    mt.camRig.addTrauma(f.isPlayer ? 0.3 + Math.min(0.4, stored / 40) : 0.1);
    const dmg = Math.min(B.maxDamage, B.damage + stored * B.storeScale);
    radialHit(f, f.pos, r, spec(f, { name: B.name, type: 'SHIELD', damage: dmg * (f.awakened ? 1.25 : 1), knockback: B.knockback + Math.min(12, stored * 0.4), lift: B.lift, ragdoll: stored > 0, heavy: stored > 6, guardBreak: stored > 10, status: 'cracked', statusTime: B.crackTime }));
    if (stored > 0) mt.hud.popup(`RELEASE ${Math.round(stored)}`, f.pos, 0xe8d8b8, 'small');
  },
};

// ---------------------------------------------------------------------------
// Avalanche: pound the ground and drop a mountain from the sky onto the target.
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
  ai: { min: 0, max: 22, kind: 'ranged' },
  onStart(f, m) {
    const t = f.match.combat.aimTarget(f, U.range, 0.9) ?? f.match.combat.nearestEnemy(f, U.range);
    m.data.tf = t;
    m.data.target = t ? t.pos.clone().setY(Math.max(0, t.groundY)) : f.forward(new THREE.Vector3()).multiplyScalar(8).add(f.pos).setY(Math.max(0, f.groundY));
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onUpdate(f, m) {
    if (m.phase === 'startup') {
      animSeg(m, 'hammerFist', 'startup', m.t / m.startup);
      if (Math.random() < 0.6) rockBurst(f.match.vfx, f.rig.worldPos('handR', _v), 0.15);
    }
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const g = f.pos.clone().setY(f.groundY + 0.06);
    groundCracks(mt.vfx, g, 3);
    mt.vfx.shockwave(g, 0xc8b090, 4, 0.35);
    mt.audio.play('stomp', { pos: g, vol: 1.3 });
    mt.camRig.addTrauma(f.isPlayer ? 0.35 : 0.1);
    const target = m.data.target as THREE.Vector3;
    const rock = boulder(2.6);
    rock.position.copy(target).setY(target.y + U.height);
    mt.scene.add(rock);
    m.data.rock = rock;
    mt.vfx.marker(target.clone().setY(target.y + 0.05), U.radius, 0xffd27a, m.active);
  },
  onActive(f, m, dt) {
    const mt = f.match;
    const rock = m.data.rock as THREE.Object3D | undefined;
    if (!rock) return;
    const target = m.data.target as THREE.Vector3;
    const tf = m.data.tf as Fighter | null;
    const k = Math.min(1, (m.t - m.startup) / m.active);
    // It tracks the target for the first half of the fall.
    if (tf && tf.alive && k < 0.5) {
      target.x += (tf.pos.x - target.x) * Math.min(1, dt * 5);
      target.z += (tf.pos.z - target.z) * Math.min(1, dt * 5);
      target.y = Math.max(0, tf.groundY);
    }
    rock.position.set(target.x, target.y + 1.5 + (U.height - 1.5) * (1 - k * k), target.z);
    rock.rotation.x += dt * 2.5;
    rock.rotation.z += dt * 1.7;
    mt.vfx.burst(rock.position, { count: 3, color: 0xd8ccbc, color2: 0x8a8074, speed: [0.5, 2], up: 3, life: [0.4, 0.8], size: [0.5, 0.9], sizeEnd: 0.3, shape: 'puff', additive: false, radius: 1.8 });
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const target = m.data.target as THREE.Vector3;
    removeRock(f, m.data);
    const g = target.clone().setY(target.y + 0.1);
    rockBurst(mt.vfx, g.clone().setY(g.y + 0.8), 3.5);
    groundCracks(mt.vfx, g, U.radius);
    mt.vfx.burst(g.clone().setY(g.y + 1), { count: 40, color: 0x857a6c, color2: 0x6a9a48, speed: [5, 14], up: 8, gravity: 24, life: [0.6, 1.2], size: [0.25, 0.6], shape: 'tetra', additive: false, radius: 1.5 });
    mt.vfx.flash(g.clone().setY(g.y + 1), 0xffffff, 9, 0.3);
    mt.vfx.shockwave(g, 0xc8e07a, U.radius * 1.8, 0.55);
    mt.vfx.shockwave(g, 0xe8dcc8, U.radius * 2.4, 0.7, { opacity: 0.6 });
    mt.vfx.light(g.clone().setY(g.y + 2), 0xa8e07a, 140, 0.5);
    mt.vfx.ripple(g.clone().setY(g.y + 1), 0.9, 0.6);
    mt.audio.play('bigExplosion', { pos: g });
    mt.audio.play('stomp', { pos: g, vol: 1.4 });
    mt.camRig.addTrauma(f.isPlayer || g.distanceTo(mt.cameraFocus()) < 12 ? 0.95 : 0.4);
    mt.props.breakInRadius(g.clone().setY(1), U.radius * 0.9, 16);
    radialHit(f, target, U.radius, spec(f, { name: U.name, type: 'SLAM', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, armorPierce: true, noCounter: true, unblockable: true, status: 'cracked', statusTime: 6 }), { height: 3.5 });
  },
  onEnd(f, m) {
    removeRock(f, m.data);
  },
  onCancel(f, m) {
    removeRock(f, m.data);
  },
};

function removeRock(f: Fighter, data: Record<string, unknown>): void {
  const rock = data.rock as THREE.Object3D | undefined;
  if (rock) f.match.scene.remove(rock);
  data.rock = undefined;
}

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Rock Bottom -> Moonsault Press: a springboard splash onto the planted enemy. */
const summitSplash = slam('summitSplash', X.summitSplash, earth(X.summitSplash.crackTime), {
  anim: 'cannonball',
  leapHeight: 2.6,
  armor: true,
  ai: { min: 0, max: 8, kind: 'melee', weight: 1.3 },
  onImpact: (f, at) => {
    groundCracks(f.match.vfx, at, X.summitSplash.radius);
    rockBurst(f.match.vfx, at.clone().setY(at.y + 0.3), 1);
  },
});

/** Bedrock -> Landslide Charge: a steerable armored boulder roll. */
const rollBase = acrobat('boulderRoll', X.boulderRoll, earth(), {
  anim: 'cannonball',
  every: 0.12,
  radial: true,
  armor: true,
  canAir: false,
  ai: { min: 0, max: 9, kind: 'melee', weight: 1.2, needsGround: true },
  trail: (f) => {
    if (Math.random() < 0.5) rockBurst(f.match.vfx, f.pos.clone().setY(f.groundY + 0.1), 0.25);
  },
});
const boulderRoll: MoveDef = {
  ...rollBase,
  onActive(f, m, dt) {
    // Roll along the aim at charge speed.
    f.facing = dampAngle(f.facing, f.intent.aimYaw, 3, dt);
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(f.awakened ? 15 : 13);
    m.keepVy = true;
    m.data.bulldoze = true;
    rollBase.onActive!(f, m, dt);
  },
};

/** Moonsault Press -> Rock Bottom: catch a tumbling enemy and piledrive them. */
const mountainDriver = grab('mountainDriver', X.mountainDriver, earth(X.mountainDriver.crackTime), {
  finish: 'slam',
  hold: 0.28,
  finishAnim: 'slamDown',
  catchDowned: 3.5,
  ai: { min: 0, max: 3.4, kind: 'melee', weight: 1.4 },
  onFinish: (f, e) => {
    groundCracks(f.match.vfx, e.pos.clone().setY(Math.max(0, e.groundY)), 3.4);
    e.armorTimer = 0;
    e.armorBreak = Math.max(e.armorBreak, X.mountainDriver.armorBreak);
    f.match.camRig.addTrauma(f.isPlayer ? 0.45 : 0.15);
  },
});

const COMBOS = linkCombos('gorran', [
  [rockBottom, moonsaultPress, summitSplash],
  [bedrock, landslideCharge, boulderRoll],
  [moonsaultPress, rockBottom, mountainDriver],
]);

// ---------------------------------------------------------------------------
export const GORRAN: CharacterDef = {
  id: 'gorran',
  name: 'Gorran Flint',
  title: 'The Bulwark',
  element: 'earth',
  playstyle: 'Tank',
  blurb: 'An unstoppable wall of stone who gets tougher the more he is hit. He bulldozes crowds, crushes armor and gives back everything he absorbs.',
  color: 0x8c7a5a,
  ratings: { power: 5, speed: 2, range: 3, defense: 5, difficulty: 2 },
  numbers: C,
  buildRig: buildGorranRig,
  m1: makeM1Moves(C, 'earth'),
  skills: [landslideCharge, moonsaultPress, rockBottom, bedrock],
  combos: COMBOS,
  ultimate: avalanche,
  resource: GRIT,
  absorbHit(f, _att, _s, dmg) {
    const m = f.move;
    if (!m || f.state !== 'move' || m.def.id !== 'bedrock' || m.phase !== 'active') return undefined;
    m.data.stored = (m.data.stored as number) + dmg;
    rockBurst(f.match.vfx, f.chest(), 0.35);
    f.match.audio.play('rock', { pos: f.pos, vol: 0.6, pitch: 1.2 });
    return dmg * S.bedrock.takenMult;
  },
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    armor: true,
    damageTakenMult: C.awakening.damageTakenMult,
  },
  onUpdate(f, dt) {
    if (f.awakened && Math.random() < dt * 8) f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.9), { count: 1, color: 0x8a8074, speed: [0.5, 1.5], up: 1, gravity: 10, life: [0.4, 0.7], size: [0.08, 0.16], shape: 'tetra', additive: false, radius: 0.6 });
  },
  onHitDealt(f, _t, s) {
    if (f.awakened && !s.silent) f.gainRes(3);
  },
  onLand(f) {
    if (f.vel.y < -14) rockBurst(f.match.vfx, f.pos.clone().setY(f.groundY + 0.1), 0.5);
  },
  ai: { preferredRange: 2.5, style: 'tank' },
};
