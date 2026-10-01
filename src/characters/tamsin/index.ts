import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { meleeSweep, radialHit, spec } from '../../combat/actions';
import { crescent, addMat, sharedGeo, markShared } from '../../combat/fxmesh';
import { trailEmitter } from '../../combat/projectiles';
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

function gust(vfx: VFX, p: THREE.Vector3, scale = 1, dir?: THREE.Vector3): void {
  vfx.burst(p, { count: Math.round(16 * scale), color: 0xffffff, color2: WIND2, speed: [5, 12 * scale], dir, spread: dir ? 0.5 : 1, life: [0.15, 0.35], size: [0.05, 0.09], shape: 'spark', stretch: 3 });
  vfx.burst(p, { count: Math.round(8 * scale), color: 0xf0fff4, speed: [1, 4 * scale], life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 3 });
  vfx.shockwave(p, WIND, 2 * scale, 0.3, { normal: dir });
}

/** Spinning vortex mesh (stacked additive rings around a cone). */
function vortexMesh(r: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const coneGeo = sharedGeo('vortexCone', () => {
    const c = new THREE.ConeGeometry(1, 1, 10, 1, true);
    c.rotateX(Math.PI);
    c.translate(0, 0.5, 0);
    return c;
  });
  const cone = markShared(new THREE.Mesh(coneGeo, addMat(WIND2, 0.22)));
  (cone.material as THREE.Material).side = THREE.DoubleSide;
  cone.scale.set(r, h, r);
  g.add(cone);
  const ringGeo = sharedGeo('vortexRing', () => new THREE.TorusGeometry(1, 0.05, 4, 24));
  for (let i = 0; i < 4; i++) {
    const ring = markShared(new THREE.Mesh(ringGeo, addMat(WIND, 0.6)));
    const k = (i + 0.5) / 4;
    ring.position.y = k * h;
    ring.rotation.x = Math.PI / 2;
    ring.scale.setScalar(r * (0.2 + 0.8 * k));
    g.add(ring);
  }
  return g;
}

// ---------------------------------------------------------------------------
const updraft: MoveDef = {
  id: 'updraft',
  name: S.updraft.name,
  type: 'BLAST',
  desc: S.updraft.desc,
  anim: 'castUp',
  startup: S.updraft.startup,
  active: S.updraft.active,
  endlag: S.updraft.endlag,
  cooldown: S.updraft.cooldown,
  damage: S.updraft.damage,
  canAir: true,
  ai: { min: 0, max: 3.2, kind: 'melee' },
  onActiveStart(f) {
    const mt = f.match;
    mt.audio.play('wind', { pos: f.pos, vol: 1.3 });
    const c = f.pos.clone().setY(Math.max(f.groundY, f.pos.y - 1));
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const p = new THREE.Vector3(c.x + Math.cos(a) * 1.2, c.y + 0.2, c.z + Math.sin(a) * 1.2);
      mt.vfx.burst(p, { count: 1, color: 0xffffff, color2: WIND2, speed: [2, 3], dir: new THREE.Vector3(-Math.sin(a), 3, Math.cos(a)), spread: 0.1, life: [0.35, 0.6], size: [0.06, 0.1], shape: 'spark', stretch: 3 });
    }
    mt.vfx.shockwave(c, WIND, S.updraft.radius * 1.4, 0.35);
    gust(mt.vfx, f.chest(), 1.2, new THREE.Vector3(0, 1, 0));
    f.body.setLinvel({ x: f.vel.x * 0.3, y: S.updraft.selfLift, z: f.vel.z * 0.3 }, true);
    f.vel.y = S.updraft.selfLift;
    radialHit(f, f.pos, S.updraft.radius, spec(f, { name: S.updraft.name, type: 'BLAST', damage: S.updraft.damage, knockback: 2, lift: S.updraft.lift, ragdoll: true, heavy: true }), { height: 2.5 });
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') m.lunge = null;
  },
};

const galeSlice: MoveDef = {
  id: 'galeSlice',
  name: S.galeSlice.name,
  type: 'PROJECTILE',
  desc: S.galeSlice.desc,
  anim: 'whip',
  startup: S.galeSlice.startup,
  active: S.galeSlice.active,
  endlag: S.galeSlice.endlag,
  cooldown: S.galeSlice.cooldown,
  damage: S.galeSlice.damage,
  canAir: true,
  track: true,
  ai: { min: 3, max: 18, kind: 'ranged' },
  onActiveStart(f) {
    const mt = f.match;
    mt.audio.play('wind', { pos: f.pos });
    const spreads = f.awakened ? [-0.22, 0, 0.22] : [0];
    for (const sp of spreads) {
      const dir = f.aimVector(new THREE.Vector3()).applyAxisAngle(new THREE.Vector3(0, 1, 0), sp);
      mt.projectiles.spawn({
        owner: f,
        pos: f.chest().addScaledVector(dir, 0.8),
        vel: dir.multiplyScalar(S.galeSlice.speed),
        radius: 0.5,
        life: 0.75,
        mesh: crescent(WIND, 0.7),
        spec: spec(f, { name: S.galeSlice.name, type: 'PROJECTILE', damage: S.galeSlice.damage, knockback: S.galeSlice.knockback, lift: S.galeSlice.lift, hitstun: 0.4 }),
        emit: trailEmitter(0xffffff, WIND2, 40, [0.05, 0.1], 'spark'),
        onExpire: (p) => gust(mt.vfx, p.pos, 0.6),
      });
    }
  },
};

const cyclone: MoveDef = {
  id: 'cyclone',
  name: S.cyclone.name,
  type: 'SWARM',
  desc: S.cyclone.desc,
  anim: 'spin',
  startup: S.cyclone.startup,
  active: S.cyclone.active,
  endlag: S.cyclone.endlag,
  cooldown: S.cyclone.cooldown,
  damage: S.cyclone.damage,
  track: true,
  ai: { min: 2, max: 12, kind: 'ranged' },
  onActiveStart(f) {
    const mt = f.match;
    mt.audio.play('wind', { pos: f.pos, vol: 1.2 });
    const dir = f.forward(new THREE.Vector3());
    const mesh = vortexMesh(1.3, 2.6);
    mt.projectiles.spawn({
      owner: f,
      pos: f.pos.clone().setY(Math.max(0.2, f.groundY + 0.2)).addScaledVector(dir, 1.2),
      vel: dir.multiplyScalar(S.cyclone.speed),
      radius: 1.3,
      life: S.cyclone.life,
      pierce: true,
      hitInterval: S.cyclone.hitInterval,
      orient: false,
      mesh,
      spec: spec(f, { name: S.cyclone.name, type: 'SWARM', damage: S.cyclone.damage, lift: S.cyclone.lift, knockback: 1, hitstun: 0.3, hitstop: 0.02, status: 'winded', statusTime: S.cyclone.windTime }),
      onUpdate: (p, dt) => {
        p.pos.y = Math.max(p.pos.y, 0.2);
        mesh.rotation.y += dt * 14;
        if (Math.random() < dt * 30) {
          const a = Math.random() * TAU;
          mt.vfx.burst(p.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.1, rand(0, 2.4), Math.sin(a) * 1.1)), { count: 1, color: 0xffffff, color2: WIND2, speed: [3, 5], dir: new THREE.Vector3(-Math.sin(a), 0.5, Math.cos(a)), spread: 0.1, life: [0.2, 0.35], size: [0.05, 0.08], shape: 'spark', stretch: 3 });
        }
      },
      onExpire: (p) => gust(mt.vfx, p.pos.clone().setY(p.pos.y + 1), 1),
    });
  },
};

const tailwind: MoveDef = {
  id: 'tailwind',
  name: S.tailwind.name,
  type: 'STRIKE',
  desc: S.tailwind.desc,
  anim: 'airDash',
  startup: S.tailwind.startup,
  active: S.tailwind.active,
  endlag: S.tailwind.endlag,
  cooldown: S.tailwind.cooldown,
  damage: S.tailwind.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 20, kind: 'mobility' },
  canUse: (f) => f.airCharges < S.tailwind.charges,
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
    m.lunge = dir.clone().multiplyScalar(S.tailwind.speed);
    m.lunge.y = 0.6;
    m.keepVy = false;
    f.trails.footR.emitting = true;
    gust(f.match.vfx, f.chest(), 0.7, dir.clone().negate());
  },
  onActive(f, m) {
    f.match.vfx.burst(f.chest(), { count: 2, color: 0xffffff, color2: WIND2, speed: [0.5, 1.5], life: [0.2, 0.35], size: [0.05, 0.08], shape: 'spark', stretch: 3 });
    meleeSweep(f, m, { range: 1.3, arc: 360, spec: spec(f, { name: S.tailwind.name, type: 'STRIKE', damage: S.tailwind.damage, knockback: 6, lift: 5, hitstun: 0.4 }) });
  },
  onEndlagStart(f, m) {
    const l = m.lunge;
    m.lunge = null;
    if (l) f.body.setLinvel({ x: l.x * 0.35, y: 2, z: l.z * 0.35 }, true);
  },
};

const slipstream = makeCounter(C.special, 'wind', (f, att) => {
  const mt = f.match;
  const from = f.pos.clone();
  if (att.alive && att.pos.distanceTo(f.pos) < 22) {
    const behind = att.pos.clone().addScaledVector(att.forward(new THREE.Vector3()), -1.4);
    behind.y = Math.max(behind.y, att.pos.y);
    f.teleport(behind);
    f.facing = yawOf(att.pos.x - behind.x, att.pos.z - behind.z);
    // Streak of wind along the path
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const p = from.clone().lerp(behind, i / steps);
      mt.vfx.burst(p, { count: 2, color: 0xffffff, color2: WIND2, speed: [0.5, 1.5], life: [0.25, 0.45], size: [0.08, 0.14], shape: 'spark' });
    }
    mt.audio.play('wind', { pos: behind, vol: 1.3 });
    gust(mt.vfx, att.chest(), 1.4, att.forward(new THREE.Vector3()));
    mt.vfx.flash(att.chest(), WIND, 3, 0.15);
    mt.combat.applyHit(f, att, spec(f, { name: C.special.name, type: 'STRIKE', damage: C.special.damage, knockback: C.special.knockback, lift: C.special.lift, ragdoll: true, heavy: true, noCounter: true, unblockable: true, dir: att.forward(new THREE.Vector3()) }), behind);
  }
});

const U = C.ultimate;
const tornado: MoveDef = {
  id: 'tornado',
  name: U.name,
  type: 'ZONE',
  desc: U.desc,
  anim: 'spin',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  isUltimate: true,
  ai: { min: 0, max: 8, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.pos.clone().setY(Math.max(0, f.groundY));
    const mesh = vortexMesh(U.radius * 0.7, 12);
    mesh.position.copy(c);
    mt.scene.add(mesh);
    mt.audio.play('wind', { pos: c, vol: 1.6 });
    mt.vfx.shockwave(c, WIND, U.radius * 1.5, 0.5);
    const caught = new Map<Fighter, { a: number; r: number }>();
    const tickDmg = (U.damage * 0.6) / U.ticks;
    let t = 0;
    let tickAcc = 0;
    mt.addEffect({
      update(dt) {
        t += dt;
        const k = Math.min(1, t / 0.25) * Math.min(1, (U.duration + 0.4 - t) / 0.3);
        mesh.scale.set(Math.max(0.01, k), Math.max(0.01, k), Math.max(0.01, k));
        mesh.rotation.y += dt * 9;
        if (Math.random() < dt * 60) {
          const a = Math.random() * TAU;
          const r = rand(1, U.radius);
          mt.vfx.burst(new THREE.Vector3(c.x + Math.cos(a) * r, c.y + rand(0, 9), c.z + Math.sin(a) * r), { count: 1, color: 0xffffff, color2: WIND2, speed: [6, 9], dir: new THREE.Vector3(-Math.sin(a), 0.6, Math.cos(a)), spread: 0.1, life: [0.3, 0.5], size: [0.06, 0.1], shape: 'spark', stretch: 3 });
        }
        if (t < U.duration) {
          // Catch enemies in range and spin them upward.
          for (const e of f.enemies()) {
            if (!caught.has(e) && Math.hypot(e.pos.x - c.x, e.pos.z - c.z) < U.radius && e.invuln <= 0) {
              caught.set(e, { a: Math.atan2(e.pos.z - c.z, e.pos.x - c.x), r: Math.hypot(e.pos.x - c.x, e.pos.z - c.z) });
            }
          }
          tickAcc += dt;
          const doTick = tickAcc >= U.duration / U.ticks;
          if (doTick) tickAcc = 0;
          for (const [e, st] of caught) {
            if (!e.alive) continue;
            e.stun('trapped', 0.25);
            st.a += dt * 5;
            st.r += (1.6 - st.r) * Math.min(1, dt * 2);
            const h = c.y + 1 + (t / U.duration) * 6;
            e.teleport(new THREE.Vector3(c.x + Math.cos(st.a) * st.r, h, c.z + Math.sin(st.a) * st.r));
            if (doTick) mt.combat.dot(e, tickDmg, f, U.name, true);
          }
        } else if (caught.size) {
          for (const [e, st] of caught) {
            if (!e.alive) continue;
            const out = new THREE.Vector3(Math.cos(st.a), 0, Math.sin(st.a));
            mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'ZONE', damage: U.damage * 0.4, knockback: 14, lift: U.finalLift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, dir: out }), c);
          }
          caught.clear();
          gust(mt.vfx, c.clone().setY(c.y + 4), 2.5);
          mt.camRig.addTrauma(f.isPlayer ? 0.6 : 0.2);
        }
        return t < U.duration + 0.4;
      },
      dispose() {
        mt.scene.remove(mesh);
      },
    });
  },
};

// ---------------------------------------------------------------------------
export const TAMSIN: CharacterDef = {
  id: 'tamsin',
  name: 'Tamsin Reed',
  title: 'The Crosswind',
  element: 'wind',
  playstyle: 'Aerial',
  blurb: 'An acrobat who lives above the fight, juggling enemies with updrafts and darting between them on the wind.',
  color: 0x8fe8b0,
  ratings: { power: 3, speed: 4, range: 4, defense: 2, difficulty: 5 },
  numbers: C,
  buildRig: buildTamsinRig,
  m1: makeM1Moves(C, 'wind'),
  skills: [updraft, galeSlice, cyclone, tailwind],
  special: slipstream,
  ultimate: tornado,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    hover: true,
  },
  onUpdate(f, dt) {
    const rate = f.awakened ? 25 : 4;
    if (Math.random() < dt * rate) {
      const a = Math.random() * TAU;
      f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.7, rand(-0.8, 0.6), Math.sin(a) * 0.7)), { count: 1, color: 0xffffff, color2: WIND2, speed: [1.5, 3], dir: new THREE.Vector3(-Math.sin(a), 0.4, Math.cos(a)), spread: 0.2, life: [0.25, 0.4], size: [0.04, 0.07], shape: 'spark', stretch: 3 });
    }
  },
  ai: { preferredRange: 4, style: 'aerial' },
};
