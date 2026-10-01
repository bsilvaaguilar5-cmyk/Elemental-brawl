import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { radialHit, spec, groundAhead, targetPoint } from '../../combat/actions';
import { iceShard } from '../../combat/fxmesh';
import { trailEmitter } from '../../combat/projectiles';
import { cone, box, merge, SHARED } from '../../render/toon';
import { rand, TAU } from '../../core/math';
import { emitFrom } from '../shared';
import { buildHalvardRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.halvard;
const S = C.skills;
const ICE = 0xbff0ff;
const ICE2 = 0x7cc8ff;

function frostBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(16 * scale), color: 0xffffff, color2: ICE2, speed: [4, 11 * scale], gravity: 14, life: [0.4, 0.8], size: [0.1, 0.24], shape: 'tetra', additive: false });
  vfx.burst(p, { count: Math.round(12 * scale), color: 0xeaf8ff, color2: ICE2, speed: [3, 9 * scale], life: [0.2, 0.45], size: [0.05, 0.1], shape: 'spark' });
  vfx.burst(p, { count: Math.round(6 * scale), color: 0xf4fbff, speed: [1, 3], life: [0.5, 0.9], size: [0.3, 0.5], sizeEnd: 0.2, shape: 'puff', additive: false, drag: 2.5 });
}

function iceBlock(scale: number): THREE.Mesh {
  const geo = merge([box(1.4, 2.3, 1.4, 0xbfe8ff, { y: 0 }), box(0.5, 0.8, 0.5, 0xdff6ff, { x: 0.6, y: 0.9, rz: 0.4 }), box(0.4, 0.6, 0.4, 0xdff6ff, { x: -0.6, y: -0.5, rz: -0.3 })], true);
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.55 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.scale.setScalar(scale);
  return mesh;
}

/** Encases a fighter in an ice block that follows them until the freeze ends. */
function encase(f: Fighter, target: Fighter, onShatter?: () => void): void {
  const mt = f.match;
  const block = iceBlock(1);
  mt.scene.add(block);
  let t = 0;
  mt.addEffect({
    update(dt) {
      t += dt;
      block.position.copy(target.pos);
      block.scale.setScalar(Math.min(1, t * 8));
      const frozen = target.alive && target.state === 'stun' && target.stunKind === 'frozen';
      if (!frozen) {
        frostBurst(mt.vfx, target.chest(), 1.4);
        mt.audio.play('shatter', { pos: target.pos });
        onShatter?.();
        return false;
      }
      return true;
    },
    dispose() {
      mt.scene.remove(block);
      block.geometry.dispose();
      (block.material as THREE.Material).dispose();
    },
  });
}

function fireLance(f: Fighter, dir: THREE.Vector3, from: THREE.Vector3, damage: number, extra = false): void {
  const mt = f.match;
  mt.projectiles.spawn({
    owner: f,
    pos: from,
    vel: dir.clone().multiplyScalar(S.frostLance.speed),
    radius: 0.35,
    life: 1.0,
    pierce: true,
    mesh: iceShard(0.9, 0.16),
    spec: spec(f, { name: S.frostLance.name, type: 'PROJECTILE', damage, knockback: 6, lift: 2, hitstun: 0.4, status: 'chilled', statusTime: S.frostLance.chillTime, noCounter: extra, unblockable: extra }),
    emit: trailEmitter(0xeaf8ff, ICE2, 50, [0.06, 0.12], 'tetra'),
    onExpire: (p) => frostBurst(mt.vfx, p.pos, 0.6),
  });
}

// ---------------------------------------------------------------------------
const frostLance: MoveDef = {
  id: 'frostLance',
  name: S.frostLance.name,
  type: 'PROJECTILE',
  desc: S.frostLance.desc,
  anim: 'throw',
  startup: S.frostLance.startup,
  active: S.frostLance.active,
  endlag: S.frostLance.endlag,
  cooldown: S.frostLance.cooldown,
  damage: S.frostLance.damage,
  canAir: true,
  track: true,
  ai: { min: 3, max: 22, kind: 'ranged' },
  onActiveStart(f) {
    f.match.audio.play('ice', { pos: f.pos });
    const base = f.aimVector(new THREE.Vector3());
    const from = f.chest().addScaledVector(base, 0.9).setY(f.pos.y + 0.6);
    const spreads = f.awakened ? [-0.18, 0, 0.18] : [0];
    for (const sp of spreads) fireLance(f, base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), sp), from.clone(), S.frostLance.damage);
  },
};

const iceFloor: MoveDef = {
  id: 'iceFloor',
  name: S.iceFloor.name,
  type: 'ZONE',
  desc: S.iceFloor.desc,
  anim: 'castDown',
  startup: S.iceFloor.startup,
  active: S.iceFloor.active,
  endlag: S.iceFloor.endlag,
  cooldown: S.iceFloor.cooldown,
  damage: S.iceFloor.damage,
  ai: { min: 2, max: 10, kind: 'trap', weight: 0.7 },
  onActiveStart(f) {
    const mt = f.match;
    const c = groundAhead(f, S.iceFloor.distance);
    mt.audio.play('ice', { pos: c, vol: 1.3 });
    frostBurst(mt.vfx, c.clone().setY(0.3), 1.2);
    mt.zones.spawn({
      owner: f,
      pos: c,
      radius: S.iceFloor.radius,
      life: S.iceFloor.life,
      color: 0x9fe0ff,
      fill: 0.38,
      includeOwner: true,
      height: 1.6,
      onInside: (_z, e) => {
        if (e === f) e.iceBoost = Math.max(e.iceBoost, S.iceFloor.ownerSpeedMult);
        else e.onIce = true;
      },
      onUpdate: (z, dt) => {
        if (Math.random() < dt * 12) {
          const a = Math.random() * TAU;
          const r = rand(0, z.radius);
          mt.vfx.burst(new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y + 0.08, z.pos.z + Math.sin(a) * r), { count: 1, color: 0xffffff, speed: [0, 0.3], life: [0.3, 0.6], size: [0.05, 0.1], shape: 'tetra' });
        }
      },
    });
  },
};

const glacierSpike: MoveDef = {
  id: 'glacierSpike',
  name: S.glacierSpike.name,
  type: 'STRIKE',
  desc: S.glacierSpike.desc,
  anim: 'castDown',
  startup: S.glacierSpike.startup,
  active: S.glacierSpike.active,
  endlag: S.glacierSpike.endlag,
  cooldown: S.glacierSpike.cooldown,
  damage: S.glacierSpike.damage,
  track: true,
  ai: { min: 0, max: 8, kind: 'melee' },
  onStart(f, m) {
    const tp = targetPoint(f, 8, S.glacierSpike.distance);
    m.data.pos = tp.pos;
    f.match.vfx.marker(tp.pos, S.glacierSpike.radius, ICE, m.startup + S.glacierSpike.delay);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const p = m.data.pos as THREE.Vector3;
    mt.after(S.glacierSpike.delay, () => {
      spike(f, p, 1);
      radialHit(f, p, S.glacierSpike.radius, spec(f, { name: S.glacierSpike.name, type: 'STRIKE', damage: S.glacierSpike.damage, knockback: 2, lift: S.glacierSpike.lift, ragdoll: true, heavy: true, status: 'chilled', statusTime: 2 }), { height: 2.5 });
      mt.props.breakInRadius(p.clone().setY(1), S.glacierSpike.radius, 9);
    });
  },
};

function spike(f: Fighter, p: THREE.Vector3, scale: number): void {
  const mt = f.match;
  const geo = merge([cone(0.8, 3.2, 5, 0xcfefff, { y: 1.6 }), cone(0.45, 2, 5, 0xa8dcff, { x: 0.6, y: 0.9, rz: -0.35 }), cone(0.4, 1.7, 5, 0xa8dcff, { x: -0.5, y: 0.8, z: 0.3, rz: 0.4, rx: 0.2 }), cone(0.35, 1.4, 5, 0xe8f8ff, { z: -0.55, y: 0.7, rx: -0.4 })], true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.castShadow = true;
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.position.copy(p);
  mesh.scale.set(scale, 0.01, scale);
  mt.scene.add(mesh);
  mt.audio.play('ice', { pos: p, vol: 1.4 });
  mt.audio.play('rock', { pos: p, vol: 0.6 });
  frostBurst(mt.vfx, p.clone().setY(0.5), 1.4);
  mt.vfx.shockwave(p, ICE, 3, 0.35);
  let t = 0;
  mt.addEffect({
    update(dt) {
      t += dt;
      mesh.scale.y = scale * Math.min(1, t / 0.08);
      if (t > 0.9) {
        frostBurst(mt.vfx, p.clone().setY(1.2), 1);
        mt.audio.play('shatter', { pos: p, vol: 0.6 });
        return false;
      }
      return true;
    },
    dispose() {
      mt.scene.remove(mesh);
      geo.dispose();
    },
  });
}

const hailstorm: MoveDef = {
  id: 'hailstorm',
  name: S.hailstorm.name,
  type: 'SWARM',
  desc: S.hailstorm.desc,
  anim: 'summon',
  startup: S.hailstorm.startup,
  active: S.hailstorm.active,
  endlag: S.hailstorm.endlag,
  cooldown: S.hailstorm.cooldown,
  damage: S.hailstorm.damage,
  ai: { min: 3, max: 12, kind: 'area' },
  onActiveStart(f) {
    const mt = f.match;
    const tp = targetPoint(f, 12, S.hailstorm.distance);
    const c = tp.pos;
    mt.vfx.marker(c, S.hailstorm.radius, ICE, S.hailstorm.duration + 0.3);
    mt.audio.play('wind', { pos: c, vol: 0.8 });
    const n = S.hailstorm.count + (f.awakened ? 8 : 0);
    for (let i = 0; i < n; i++) {
      mt.after((i / n) * S.hailstorm.duration, () => {
        const a = Math.random() * TAU;
        const r = Math.sqrt(Math.random()) * S.hailstorm.radius;
        const target = new THREE.Vector3(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
        const from = target.clone().add(new THREE.Vector3(rand(-1.5, 1.5), 12, rand(-1.5, 1.5)));
        const vel = target.clone().sub(from).normalize().multiplyScalar(24);
        mt.projectiles.spawn({
          owner: f,
          pos: from,
          vel,
          radius: 0.45,
          life: 1.2,
          mesh: iceShard(0.5, 0.2, 0xdff6ff),
          spec: spec(f, { name: S.hailstorm.name, type: 'SWARM', damage: S.hailstorm.damage, knockback: 1, hitstun: 0.28, hitstop: 0.02, status: 'chilled', statusTime: 1.5 }),
          onExpire: (p) => {
            frostBurst(mt.vfx, p.pos, 0.4);
            if (Math.random() < 0.4) mt.audio.play('ice', { pos: p.pos, vol: 0.4 });
          },
        });
      });
    }
  },
};

const MIRROR_BURST: MoveDef = {
  id: 'mirrorBurst',
  name: C.special.name,
  type: 'ZONE',
  desc: '',
  anim: 'counter',
  startup: Math.round(C.special.encase * 60),
  active: 2,
  endlag: 14,
  cooldown: 0,
  invuln: true,
  moveMult: 0,
  canAir: true,
  onStart(f, m) {
    const block = iceBlock(1.05);
    block.position.copy(f.pos);
    f.match.scene.add(block);
    m.data.block = block;
    f.match.audio.play('ice', { pos: f.pos, vol: 1.3 });
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const block = m.data.block as THREE.Mesh;
    mt.scene.remove(block);
    block.geometry.dispose();
    (block.material as THREE.Material).dispose();
    m.data.block = null;
    const c = f.chest();
    frostBurst(mt.vfx, c, 2.2);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY), ICE, C.special.radius * 1.4, 0.45);
    mt.vfx.blastSphere(c, ICE, C.special.radius * 0.8, 0.3);
    mt.audio.play('shatter', { pos: f.pos, vol: 1.4 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      mt.vfx.burst(c, { count: 1, color: 0xffffff, color2: ICE2, speed: [14, 18], dir: new THREE.Vector3(Math.cos(a), 0.1, Math.sin(a)), spread: 0.05, life: [0.25, 0.35], size: [0.12, 0.2], shape: 'spark', stretch: 2 });
    }
    const s = spec(f, { name: C.special.name, type: 'ZONE', damage: C.special.damage, knockback: C.special.knockback, lift: C.special.lift, ragdoll: true, heavy: true, noCounter: true, unblockable: true, status: 'chilled' });
    const hits = radialHit(f, f.pos, C.special.radius, s);
    const att = m.data.attacker as Fighter | undefined;
    if (att && att.alive && !hits.includes(att)) {
      const dir = att.chest().sub(c).normalize();
      fireLance(f, dir, c.clone().addScaledVector(dir, 0.8), C.special.damage, true);
    }
  },
  onCancel(f, m) {
    const block = m.data.block as THREE.Mesh | null;
    if (block) {
      f.match.scene.remove(block);
      block.geometry.dispose();
    }
  },
};

const frozenMirror = makeCounter(C.special, 'frost', (f, att) => {
  f.startMove(MIRROR_BURST, null, { free: true });
  if (f.move) f.move.data.attacker = att;
});

const U = C.ultimate;
const deepFreeze: MoveDef = {
  id: 'deepFreeze',
  name: U.name,
  type: 'ZONE',
  desc: U.desc,
  anim: 'summon',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  isUltimate: true,
  ai: { min: 0, max: 11, kind: 'area' },
  onStart(f) {
    const mt = f.match;
    mt.audio.play('ultimate', { pos: f.pos });
    mt.hud.ultimateBanner(f, U.name);
    mt.vfx.marker(f.pos.clone().setY(f.groundY), U.radius, ICE, U.startup / 60);
  },
  onUpdate(f, m) {
    if (m.phase === 'startup') f.match.vfx.burst(f.chest(), { count: 3, color: 0xffffff, color2: ICE2, speed: [-6, -3], radius: 3, life: [0.3, 0.45], size: [0.05, 0.1], shape: 'spark' });
  },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.pos.clone().setY(f.groundY);
    mt.vfx.shockwave(c, 0xffffff, U.radius * 1.2, 0.6);
    mt.vfx.shockwave(c, ICE, U.radius, 0.5);
    mt.vfx.flash(f.chest(), 0xffffff, 10, 0.35);
    mt.vfx.light(f.chest(), 0x9fe0ff, 140, 0.6);
    mt.audio.play('shatter', { pos: c, vol: 1.6 });
    mt.audio.play('wind', { pos: c, vol: 1.2 });
    mt.camRig.addTrauma(f.isPlayer ? 0.6 : 0.2);
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * TAU;
      const r = rand(1, U.radius);
      mt.vfx.burst(new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 0.3, c.z + Math.sin(a) * r), { count: 1, color: 0xffffff, color2: ICE2, speed: [1, 3], up: 3, life: [0.6, 1.1], size: [0.15, 0.3], shape: 'tetra', additive: false, gravity: 4 });
    }
    for (const e of f.enemies()) {
      if (e.pos.distanceTo(f.pos) > U.radius) continue;
      const res = mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'ZONE', damage: U.damage, hitstun: U.freeze, stunKind: 'frozen', unblockable: true, noCounter: true, armorPierce: true, heavy: true }), c);
      if (res === 'hit' && e.alive && e.stunKind === 'frozen') {
        encase(f, e, () => {
          if (e.alive) mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'ZONE', damage: U.shatterDamage, knockback: 6, lift: 8, noCounter: true, unblockable: true, armorPierce: true }), e.pos.clone().setY(e.pos.y - 1));
        });
      }
    }
  },
};

// ---------------------------------------------------------------------------
export const HALVARD: CharacterDef = {
  id: 'halvard',
  name: 'Halvard Rime',
  title: 'The Stillpoint',
  element: 'frost',
  playstyle: 'Zoner',
  blurb: 'A calm, methodical zoner who controls space with ice. Rush him and you will find the floor turning against you.',
  color: 0x7cc8ff,
  ratings: { power: 3, speed: 2, range: 5, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildHalvardRig,
  m1: makeM1Moves(C, 'frost'),
  skills: [frostLance, iceFloor, glacierSpike, hailstorm],
  special: frozenMirror,
  ultimate: deepFreeze,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    onStart(f) {
      const A = C.awakening;
      f.match.zones.spawn({
        owner: f,
        pos: f.pos,
        radius: A.radius,
        life: 20,
        color: 0x9fe0ff,
        fill: 0.12,
        follow: true,
        onInside: (_z, e) => {
          e.slowMult = Math.min(e.slowMult, A.slow);
        },
        onUpdate: (z, dt) => {
          if (!f.awakened) z.life = 0;
          if (Math.random() < dt * 20) {
            const a = Math.random() * TAU;
            const r = rand(1, A.radius);
            f.match.vfx.burst(new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y + rand(0.2, 2.5), z.pos.z + Math.sin(a) * r), { count: 1, color: 0xffffff, speed: [0.2, 0.6], gravity: 1.5, life: [0.6, 1.0], size: [0.05, 0.09], shape: 'tetra' });
          }
        },
      });
    },
  },
  onUpdate(f, dt) {
    emitFrom(f, 'handL', dt, f.awakened ? 12 : 3, { count: 1, color: 0xeaf8ff, color2: ICE2, speed: [0.1, 0.5], gravity: 1, life: [0.4, 0.7], size: [0.05, 0.09], shape: 'tetra' });
    emitFrom(f, 'handR', dt, f.awakened ? 12 : 3, { count: 1, color: 0xeaf8ff, color2: ICE2, speed: [0.1, 0.5], gravity: 1, life: [0.4, 0.7], size: [0.05, 0.09], shape: 'tetra' });
  },
  ai: { preferredRange: 8, style: 'zoner' },
};
