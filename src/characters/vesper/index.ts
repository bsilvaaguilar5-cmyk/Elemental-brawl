import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { meleeSweep, radialHit, spec, targetPoint, groundAhead } from '../../combat/actions';
import { orb, glowMat, addMat } from '../../combat/fxmesh';
import { trailEmitter } from '../../combat/projectiles';
import { merge, cone, SHARED } from '../../render/toon';
import { rand, TAU, yawOf } from '../../core/math';
import { emitFrom } from '../shared';
import { buildVesperRig } from './model';
import type { CharacterDef } from '../types';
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

/** Claw-like shadow hands that burst out of the ground and sink back. */
function shadowHands(f: Fighter, p: THREE.Vector3, radius: number, hold: number): void {
  const mt = f.match;
  const parts: THREE.BufferGeometry[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.2, 0.2);
    const r = radius * rand(0.55, 0.9);
    const h = rand(1.4, 2.2);
    parts.push(cone(0.22, h, 5, i % 2 ? 0x1a0d30 : 0x2e1a52, { x: Math.cos(a) * r, y: h / 2, z: Math.sin(a) * r, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5 }));
    parts.push(cone(0.08, h * 0.45, 4, 0x9a5cff, { x: Math.cos(a) * r * 0.86, y: h * 0.9, z: Math.sin(a) * r * 0.86, rx: Math.sin(a) * 0.8, rz: -Math.cos(a) * 0.8 }));
  }
  const geo = merge(parts, true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.position.copy(p);
  mesh.scale.set(1, 0.01, 1);
  mt.scene.add(mesh);
  smoke(mt.vfx, p.clone().setY(p.y + 0.4), 1.4);
  let t = 0;
  mt.addEffect({
    update(dt) {
      t += dt;
      const rise = Math.min(1, t / 0.1);
      const sink = t > hold ? Math.max(0, 1 - (t - hold) / 0.25) : 1;
      mesh.scale.y = Math.max(0.01, rise * sink);
      mesh.rotation.y += dt * 0.6;
      return t < hold + 0.25;
    },
    dispose() {
      mt.scene.remove(mesh);
      geo.dispose();
    },
  });
}

// ---------------------------------------------------------------------------
const shadeStep: MoveDef = {
  id: 'shadeStep',
  name: S.shadeStep.name,
  type: 'STRIKE',
  desc: S.shadeStep.desc,
  anim: 'dashPunch',
  startup: S.shadeStep.startup,
  active: S.shadeStep.active,
  endlag: S.shadeStep.endlag,
  cooldown: S.shadeStep.cooldown,
  damage: S.shadeStep.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 3, max: 15, kind: 'melee', weight: 1.3 },
  onStart(f, m) {
    m.data.target = f.match.combat.aimTarget(f, S.shadeStep.range, 0.8);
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
      dest = groundAhead(f, S.shadeStep.fallback).setY(Math.max(1, f.pos.y));
    }
    f.teleport(dest);
    f.invuln = Math.max(f.invuln, 0.15);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    smoke(mt.vfx, from.setY(from.y + 0.3), 1.1);
    smoke(mt.vfx, f.chest(), 1.2);
    mt.audio.play('shade', { pos: dest, pitch: 1.3 });
  },
  onActive(f, m) {
    if (m.connected) return;
    const hits = meleeSweep(f, m, {
      range: 2.3,
      arc: 140,
      height: 2.4,
      max: 1,
      spec: spec(f, { name: S.shadeStep.name, type: 'STRIKE', damage: S.shadeStep.damage, knockback: S.shadeStep.knockback, lift: S.shadeStep.lift, hitstun: S.shadeStep.hitstun, heavy: true }),
    });
    if (hits.length) {
      const c = hits[0].chest();
      f.match.vfx.shockwave(c, PALE, 2.4, 0.22, { normal: f.forward(new THREE.Vector3()), r0: 0.3 });
      f.match.vfx.burst(c, { count: 14, color: PALE, color2: VIOLET, speed: [6, 12], dir: f.forward(new THREE.Vector3()), spread: 0.5, life: [0.12, 0.3], size: [0.05, 0.1], shape: 'spark', stretch: 3 });
    }
  },
};

const umbralVolley: MoveDef = {
  id: 'umbralVolley',
  name: S.umbralVolley.name,
  type: 'SWARM',
  desc: S.umbralVolley.desc,
  anim: 'castTwo',
  startup: S.umbralVolley.startup,
  active: S.umbralVolley.active,
  endlag: S.umbralVolley.endlag,
  cooldown: S.umbralVolley.cooldown,
  damage: S.umbralVolley.damage,
  canAir: true,
  track: true,
  ai: { min: 3, max: 20, kind: 'ranged' },
  onStart(f, m) {
    m.data.n = 0;
    m.data.target = f.match.combat.aimTarget(f, 28, 0.5) ?? f.match.combat.nearestEnemy(f, 22);
  },
  onActive(f, m) {
    const n = m.data.n as number;
    if (n >= S.umbralVolley.count || m.t - m.startup < n * 0.06) return;
    m.data.n = n + 1;
    const mt = f.match;
    const hand = f.rig.worldPos(n % 2 ? 'handL' : 'handR', new THREE.Vector3());
    const spread = (n - (S.umbralVolley.count - 1) / 2) * 0.42;
    const yaw = f.facing + spread;
    const dir = new THREE.Vector3(Math.sin(yaw), 0.15, Math.cos(yaw)).normalize();
    mt.audio.play('shade', { pos: hand, vol: 0.5, pitch: 1.5 + n * 0.15 });
    mt.projectiles.spawn({
      owner: f,
      pos: hand,
      vel: dir.multiplyScalar(S.umbralVolley.speed),
      radius: 0.4,
      life: S.umbralVolley.life,
      homing: S.umbralVolley.homing,
      target: m.data.target as Fighter | null,
      mesh: orb(VIOLET, 0x1a0d30, 0.26),
      spec: spec(f, { name: S.umbralVolley.name, type: 'SWARM', damage: S.umbralVolley.damage, knockback: 3, hitstun: 0.3, status: 'hexed', statusTime: S.umbralVolley.hexTime }),
      emit: trailEmitter(0x5a2aa0, 0x1a0d30, 50, [0.12, 0.22], 'puff'),
      onExpire: (p) => smoke(mt.vfx, p.pos, 0.5),
    });
  },
};

const NS = S.nightSnare;
const nightSnare: MoveDef = {
  id: 'nightSnare',
  name: NS.name,
  type: 'ZONE',
  desc: NS.desc,
  anim: 'castDown',
  startup: NS.startup,
  active: NS.active,
  endlag: NS.endlag,
  cooldown: NS.cooldown,
  damage: NS.damage,
  track: true,
  ai: { min: 2, max: 14, kind: 'area' },
  onStart(f, m) {
    const tp = targetPoint(f, NS.range, 7);
    m.data.pos = tp.pos.setY(Math.max(0, tp.pos.y));
    f.match.vfx.marker(tp.pos, NS.radius, VIOLET, m.startup + NS.delay);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const p = m.data.pos as THREE.Vector3;
    mt.audio.play('shade', { pos: p, pitch: 0.7 });
    mt.after(NS.delay, () => {
      shadowHands(f, p, NS.radius, NS.hold);
      mt.audio.play('rock', { pos: p, vol: 0.5 });
      radialHit(f, p, NS.radius, spec(f, { name: NS.name, type: 'ZONE', damage: NS.damage, knockback: 0, hitstun: NS.hold, stunKind: 'trapped', status: 'hexed', statusTime: NS.hexTime }), { height: 2.6 });
      mt.zones.spawn({
        owner: f,
        pos: p,
        radius: NS.radius,
        life: NS.life,
        color: VIOLET,
        fill: 0.32,
        onInside: (_z, e) => {
          e.slowMult = Math.min(e.slowMult, NS.slow);
          if (!e.hasStatus('hexed')) e.addStatus('hexed', 1.5, f);
        },
        onUpdate: (z, dt) => {
          if (Math.random() < dt * 14) {
            const a = Math.random() * TAU;
            const r = rand(0.3, z.radius);
            mt.vfx.burst(new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y + 0.1, z.pos.z + Math.sin(a) * r), { count: 1, color: 0x2a1650, color2: 0x0e0818, speed: [0.2, 0.6], up: 1.5, life: [0.6, 1], size: [0.25, 0.4], sizeEnd: 0.05, shape: 'puff', additive: false });
          }
        },
      });
    });
  },
};

const veil: MoveDef = {
  id: 'veil',
  name: S.veil.name,
  type: 'BLAST',
  desc: S.veil.desc,
  anim: 'blink',
  startup: S.veil.startup,
  active: S.veil.active,
  endlag: S.veil.endlag,
  cooldown: S.veil.cooldown,
  damage: S.veil.damage,
  canAir: true,
  moveMult: 0.6,
  ai: { min: 0, max: 30, kind: 'mobility' },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.chest();
    smoke(mt.vfx, c, 2);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.1), VIOLET, S.veil.radius * 1.6, 0.35);
    mt.audio.play('shade', { pos: f.pos, vol: 1.2, pitch: 0.8 });
    radialHit(f, f.pos, S.veil.radius, spec(f, { name: S.veil.name, type: 'BLAST', damage: S.veil.damage, knockback: S.veil.knockback, lift: S.veil.lift, hitstun: 0.4 }));
    f.cloak = S.veil.duration;
    f.invuln = Math.max(f.invuln, 0.2);
    f.kit.ambush = true;
  },
};

const fade = makeCounter(C.special, 'shadow', (f, att) => {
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
  mt.combat.applyHit(f, att, spec(f, { name: C.special.name, type: 'STRIKE', damage: C.special.damage, knockback: C.special.knockback, lift: C.special.lift, ragdoll: true, heavy: true, noCounter: true, unblockable: true, status: 'hexed', statusTime: C.special.hexTime, dir: toMe.clone() }), spot);
});

const U = C.ultimate;
const blackMoon: MoveDef = {
  id: 'blackMoon',
  name: U.name,
  type: 'ZONE',
  desc: U.desc,
  anim: 'castUp',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  isUltimate: true,
  ai: { min: 0, max: 16, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    smoke(f.match.vfx, f.chest(), 1.5);
  },
  onActiveStart(f) {
    const mt = f.match;
    const tp = targetPoint(f, U.range, 7);
    const center = tp.pos.clone().setY(Math.max(0, tp.pos.y) + 4.5);
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 2), new THREE.MeshBasicMaterial({ color: 0x050308 }));
    const rim = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 2), addMat(VIOLET, 0.45));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.14, 6, 48), glowMat(PALE));
    ring.rotation.x = Math.PI / 2.4;
    group.add(core, rim, ring);
    group.position.copy(center);
    group.scale.setScalar(0.01);
    mt.scene.add(group);
    mt.audio.play('shade', { pos: center, vol: 1.5, pitch: 0.5 });
    mt.audio.play('awakenCharge', { pos: center });
    mt.vfx.marker(center.clone().setY(Math.max(0, tp.pos.y)), U.radius, VIOLET, U.duration);
    let t = 0;
    let done = false;
    mt.addEffect({
      update(dt) {
        t += dt;
        const k = Math.min(1, t / 0.3);
        group.scale.setScalar(k * (1 + Math.sin(t * 20) * 0.03));
        ring.rotation.z += dt * 3;
        rim.rotation.y -= dt * 2;
        // Drag everyone nearby toward the moon.
        for (const e of f.enemies()) {
          if (e.state === 'dead' || e.invuln > 0) continue;
          const dx = center.x - e.pos.x;
          const dz = center.z - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > U.radius || d < 0.8) continue;
          const pull = U.pull * dt * (0.4 + 0.6 * (1 - d / U.radius));
          e.nudge((dx / d) * pull, Math.max(0, center.y - 2.2 - e.pos.y) * dt * 1.5, (dz / d) * pull);
        }
        if (Math.random() < 0.8) {
          const a = Math.random() * TAU;
          const r = rand(3, U.radius);
          const p = new THREE.Vector3(center.x + Math.cos(a) * r, rand(0.2, center.y + 2), center.z + Math.sin(a) * r);
          mt.vfx.burst(p, { count: 1, color: PALE, color2: VIOLET, speed: [6, 10], dir: center.clone().sub(p).normalize(), spread: 0, life: [0.3, 0.5], size: [0.05, 0.1], shape: 'spark', stretch: 4 });
        }
        if (t >= U.duration && !done) {
          done = true;
          const ground = center.clone().setY(Math.max(0, tp.pos.y));
          mt.vfx.flash(center, 0xffffff, 12, 0.3);
          mt.vfx.blastSphere(center, VIOLET, U.burstRadius * 1.3, 0.35);
          mt.vfx.shockwave(center, PALE, U.burstRadius * 2.4, 0.5);
          mt.vfx.shockwave(ground, VIOLET, U.burstRadius * 2, 0.6);
          smoke(mt.vfx, center, 3);
          mt.vfx.light(center, VIOLET, 160, 0.5);
          mt.audio.play('bigExplosion', { pos: center });
          mt.camRig.addTrauma(f.isPlayer ? 0.8 : 0.35);
          radialHit(f, center.clone().setY(center.y - 2.5), U.burstRadius, spec(f, { name: U.name, type: 'ZONE', damage: U.damage, knockback: 6, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'hexed', statusTime: U.hexTime }), { height: 4.5 });
          return false;
        }
        return true;
      },
      dispose() {
        mt.scene.remove(group);
        core.geometry.dispose();
        (core.material as THREE.Material).dispose();
        rim.geometry.dispose();
        ring.geometry.dispose();
      },
    });
  },
};

// ---------------------------------------------------------------------------
export const VESPER: CharacterDef = {
  id: 'vesper',
  name: 'Vesper Kade',
  title: 'The Eclipse',
  element: 'shadow',
  playstyle: 'Trickster',
  blurb: 'A hooded shadow-dancer who vanishes mid-fight and strikes from behind. Hexes slow enemy meter gain and make her blows cut deeper.',
  color: 0xa86cff,
  ratings: { power: 3, speed: 5, range: 3, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildVesperRig,
  m1: makeM1Moves(C, 'shadow'),
  skills: [shadeStep, umbralVolley, nightSnare, veil],
  special: fade,
  ultimate: blackMoon,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s: HitSpec) {
    const mt = f.match;
    // Ambush: the first hit out of the Veil cuts much deeper.
    if (f.kit.ambush && s.name !== S.veil.name && (f.cloak > 0 || mt.time <= ((f.kit.ambushUntil as number) ?? -1))) {
      f.kit.ambush = false;
      f.cloak = 0;
      mt.combat.dot(target, s.damage * S.veil.ambush, f, 'Ambush', true);
      mt.hud.popup('AMBUSH!', target.pos, PALE, 'big');
      smoke(mt.vfx, target.chest(), 1);
    }
    if (f.awakened && s.damage > 0) {
      target.addStatus('hexed', C.awakening.hexTime, f);
      f.health = Math.min(f.maxHealth, f.health + s.damage * C.awakening.lifesteal);
    }
  },
  onUpdate(f, dt) {
    const mt = f.match;
    // Attacking out of the Veil reveals Vesper; the ambush window stays open briefly.
    if (f.cloak > 0 && f.state === 'move' && f.move && f.move.def.id !== 'veil' && f.move.phase !== 'startup') {
      f.cloak = 0;
      f.kit.ambushUntil = mt.time + 0.5;
    }
    if (f.cloak > 0) {
      f.kit.wasCloaked = true;
      if (Math.hypot(f.vel.x, f.vel.z) > 1 && Math.random() < dt * 12) {
        mt.vfx.burst(f.pos.clone().setY(f.groundY + 0.15), { count: 1, color: 0x2a1650, speed: [0.1, 0.4], up: 0.6, life: [0.4, 0.7], size: [0.25, 0.4], sizeEnd: 0.05, shape: 'puff', additive: false });
      }
    } else if (f.kit.wasCloaked) {
      f.kit.wasCloaked = false;
      smoke(mt.vfx, f.chest(), 0.9);
      if (mt.time > ((f.kit.ambushUntil as number) ?? -1)) f.kit.ambush = false;
    }
    if (f.awakened) {
      const cd = f.cooldown('skill1');
      if (cd > 0) f.cooldowns.set('skill1', cd - dt);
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
