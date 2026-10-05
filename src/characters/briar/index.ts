import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { radialHit, spec, targetPoint, groundAhead } from '../../combat/actions';
import { merge, cone, cyl, dodeca, SHARED } from '../../render/toon';
import { rand, TAU } from '../../core/math';
import { emitFrom } from '../shared';
import { buildBriarRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';
import type { Match } from '../../game/match';

const C = CHARACTERS.briar;
const S = C.skills;
const GREEN = 0x6cc24a;
const LEAF = 0xb8f29a;
const PINK = 0xff8ac8;

function leaves(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(12 * scale), color: 0x7ad65a, color2: 0x3a9a3a, speed: [2, 6 * scale], up: 2.5, gravity: 4, drag: 2, life: [0.6, 1.2], size: [0.1, 0.2], shape: 'tetra', additive: false, spin: 8 });
  vfx.burst(p, { count: Math.round(4 * scale), color: 0xffa8d8, color2: 0xffd8ec, speed: [1, 3 * scale], up: 2, gravity: 3, life: [0.6, 1.1], size: [0.08, 0.14], shape: 'tetra', additive: false, spin: 6 });
  vfx.burst(p, { count: Math.round(6 * scale), color: LEAF, color2: GREEN, speed: [2, 5 * scale], life: [0.2, 0.4], size: [0.04, 0.08], shape: 'spark' });
}

/** Animated toon mesh that bursts up out of the ground, holds, then sinks away. */
function growMesh(mt: Match, geo: THREE.BufferGeometry, pos: THREE.Vector3, o: { rise?: number; hold: number; sink?: number; rotY?: number; scale?: number }): void {
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.castShadow = true;
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.position.copy(pos);
  mesh.rotation.y = o.rotY ?? rand(0, TAU);
  const s = o.scale ?? 1;
  mesh.scale.set(s, 0.01, s);
  mt.scene.add(mesh);
  const rise = o.rise ?? 0.09;
  const sink = o.sink ?? 0.3;
  let t = 0;
  mt.addEffect({
    update(dt) {
      t += dt;
      const up = Math.min(1, t / rise);
      const down = t > rise + o.hold ? Math.max(0, 1 - (t - rise - o.hold) / sink) : 1;
      mesh.scale.y = Math.max(0.01, s * up * down);
      return t < rise + o.hold + sink;
    },
    dispose() {
      mt.scene.remove(mesh);
      geo.dispose();
    },
  });
}

function thornGeo(size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const n = 4 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.3, 0.3);
    const r = rand(0.1, 0.45) * size;
    const h = rand(0.9, 1.6) * size;
    const tilt = rand(0.15, 0.5);
    parts.push(cone(0.16 * size, h, 5, i % 2 ? 0x5a3a1e : 0x6e4a26, { x: Math.cos(a) * r, y: h / 2 - 0.05, z: Math.sin(a) * r, rx: Math.sin(a) * tilt, rz: -Math.cos(a) * tilt }));
    parts.push(cone(0.06 * size, h * 0.35, 4, 0x7ad65a, { x: Math.cos(a) * (r + Math.sin(tilt) * h * 0.9), y: h * 0.95, z: Math.sin(a) * (r + Math.sin(tilt) * h * 0.9), rx: Math.sin(a) * tilt, rz: -Math.cos(a) * tilt }));
  }
  if (Math.random() < 0.5) parts.push(dodeca(0.1 * size, PINK, { y: 0.35 * size, x: 0.2 * size }));
  return merge(parts, true);
}

function rootGeo(radius: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.2, 0.2);
    const r = radius * rand(0.45, 0.95);
    const h = rand(1.6, 2.6);
    // Two-segment curling root
    parts.push(cyl(0.12, 0.26, h * 0.6, 6, 0x5a3e24, { x: Math.cos(a) * r, y: h * 0.3, z: Math.sin(a) * r, rx: -Math.sin(a) * 0.35, rz: Math.cos(a) * 0.35 }));
    parts.push(cone(0.13, h * 0.55, 6, 0x6e4a2a, { x: Math.cos(a) * (r - 0.35), y: h * 0.8, z: Math.sin(a) * (r - 0.35), rx: -Math.sin(a) * 0.9, rz: Math.cos(a) * 0.9 }));
    if (i % 3 === 0) parts.push(dodeca(0.12, 0x6ac24a, { x: Math.cos(a) * r, y: h * 0.62, z: Math.sin(a) * r }));
  }
  return merge(parts, true);
}

function treeGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(cyl(0.9, 1.6, 9, 9, 0x5a3e24, { y: 4.5 }));
  parts.push(cyl(0.5, 0.8, 3.4, 7, 0x6e4a2a, { x: 1.4, y: 7.2, rz: -0.8 }));
  parts.push(cyl(0.45, 0.75, 3.2, 7, 0x6e4a2a, { x: -1.3, y: 6.8, z: 0.4, rz: 0.85 }));
  parts.push(cyl(0.4, 0.7, 2.8, 7, 0x6e4a2a, { z: -1.2, y: 7.4, rx: -0.8 }));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    parts.push(cone(0.6, 3.2, 6, 0x5a3e24, { x: Math.cos(a) * 1.6, y: 0.5, z: Math.sin(a) * 1.6, rx: -Math.sin(a) * 1.2, rz: Math.cos(a) * 1.2 }));
  }
  const canopy = [
    [0, 10.2, 0, 3.2],
    [2.6, 9, 0.6, 2.4],
    [-2.4, 8.8, 0.8, 2.3],
    [0.4, 9.2, -2.4, 2.4],
    [-0.6, 9.4, 2.4, 2.2],
    [1.6, 11, -1.2, 1.9],
  ];
  canopy.forEach(([x, y, z, r], i) => parts.push(dodeca(r, i % 2 ? 0x4a9a36 : 0x5ab842, { x, y, z })));
  for (let i = 0; i < 14; i++) {
    const a = rand(0, TAU);
    const e = rand(-0.2, 1);
    parts.push(dodeca(rand(0.25, 0.4), i % 3 ? PINK : 0xffd8ec, { x: Math.cos(a) * 3.2 * Math.cos(e), y: 9.6 + Math.sin(e) * 2.6, z: Math.sin(a) * 3.2 * Math.cos(e) }));
  }
  return merge(parts, true);
}

// ---------------------------------------------------------------------------
const SB = S.seedBomb;
const seedBomb: MoveDef = {
  id: 'seedBomb',
  name: SB.name,
  type: 'PROJECTILE',
  desc: SB.desc,
  anim: 'throw',
  startup: SB.startup,
  active: SB.active,
  endlag: SB.endlag,
  cooldown: SB.cooldown,
  damage: SB.damage,
  canAir: true,
  track: true,
  ai: { min: 4, max: 18, kind: 'ranged' },
  onActiveStart(f) {
    const mt = f.match;
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    const t = mt.combat.aimTarget(f, 24, 0.5);
    const dir = f.aimVector(new THREE.Vector3());
    let speed = SB.speed;
    if (t) {
      // Pick a lob speed that lands near the target.
      const d = Math.hypot(t.pos.x - f.pos.x, t.pos.z - f.pos.z);
      speed = Math.min(SB.speed * 1.3, Math.max(9, Math.sqrt((d * SB.gravity) / Math.sin(2 * 0.55))));
      dir.set(Math.sin(f.facing) * Math.cos(0.55), Math.sin(0.55), Math.cos(f.facing) * Math.cos(0.55));
    } else {
      dir.y += 0.35;
      dir.normalize();
    }
    const geo = merge([dodeca(0.32, 0x7a5a2e, {}), cone(0.12, 0.34, 4, GREEN, { y: 0.34 }), cone(0.1, 0.28, 4, 0x4a9a36, { y: 0.26, x: 0.14, rz: -0.7 }), dodeca(0.1, PINK, { y: 0.06, z: 0.28 })], true);
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(geo, SHARED.toonVC);
    body.userData.sharedMat = true;
    const outline = new THREE.Mesh(geo, SHARED.outline);
    outline.userData.sharedMat = true;
    outline.userData.sharedGeo = true;
    body.add(outline);
    mesh.add(body);
    let direct: Fighter | null = null;
    mt.audio.play('vine', { pos: hand, vol: 0.7 });
    mt.projectiles.spawn({
      owner: f,
      pos: hand,
      vel: dir.multiplyScalar(speed),
      radius: 0.45,
      life: 3,
      gravity: SB.gravity,
      spin: 8,
      orient: false,
      mesh,
      spec: spec(f, { name: SB.name, type: 'PROJECTILE', damage: SB.damage, knockback: SB.knockback, lift: SB.lift, hitstun: 0.45 }),
      onHit: (_p, e) => {
        direct = e;
      },
      onUpdate: (p, dt) => {
        body.rotation.x += dt * 6;
        if (Math.random() < dt * 30) mt.vfx.burst(p.pos, { count: 1, color: LEAF, color2: GREEN, speed: [0.2, 0.8], life: [0.3, 0.5], size: [0.06, 0.1], shape: 'tetra', additive: false });
      },
      onExpire: (p) => {
        const at = p.pos.clone().setY(Math.max(0, Math.min(p.pos.y, 0.05)));
        leaves(mt.vfx, p.pos, 1.3);
        mt.vfx.shockwave(at.clone().setY(at.y + 0.1), GREEN, SB.radius * 1.5, 0.35);
        mt.audio.play('vine', { pos: at });
        mt.audio.play('explosion', { pos: at, vol: 0.4 });
        radialHit(f, p.pos, SB.radius, spec(f, { name: SB.name, type: 'PROJECTILE', damage: SB.damage * 0.6, knockback: SB.knockback, lift: SB.lift, hitstun: 0.4 }), { height: 2.5, exclude: direct ? [direct] : [] });
        if (p.pos.y > 2.5) return;
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + rand(0, 1);
          const r = rand(0.4, SB.radius * 0.8);
          growMesh(mt, thornGeo(rand(0.55, 0.8)), at.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)), { hold: SB.patchLife - 0.4, sink: 0.4 });
        }
        mt.zones.spawn({
          owner: f,
          pos: at,
          radius: SB.radius,
          life: SB.patchLife,
          color: GREEN,
          fill: 0.22,
          tick: SB.patchTick,
          onTick: (_z, inside) => {
            for (const e of inside) mt.combat.dot(e, SB.patchDamage, f, SB.name, true);
          },
          onInside: (_z, e) => {
            e.slowMult = Math.min(e.slowMult, SB.slow);
          },
        });
      },
    });
  },
};

const BL = S.brambleLine;
const brambleLine: MoveDef = {
  id: 'brambleLine',
  name: BL.name,
  type: 'STRIKE',
  desc: BL.desc,
  anim: 'castDown',
  startup: BL.startup,
  active: BL.active,
  endlag: BL.endlag,
  cooldown: BL.cooldown,
  damage: BL.damage,
  track: true,
  moveMult: 0,
  ai: { min: 1.5, max: 10, kind: 'ranged', weight: 1.2 },
  onActiveStart(f) {
    const mt = f.match;
    const fwd = f.forward(new THREE.Vector3());
    const origin = f.pos.clone().setY(Math.max(0, f.groundY));
    const hitSet = new Set<Fighter>();
    const steps = Math.ceil(BL.length / 1.15);
    mt.audio.play('vine', { pos: f.pos, vol: 1.1 });
    for (let i = 1; i <= steps; i++) {
      mt.after(i * 0.025, () => {
        const p = origin.clone().addScaledVector(fwd, i * 1.15);
        p.x += rand(-0.25, 0.25);
        p.z += rand(-0.25, 0.25);
        growMesh(mt, thornGeo(rand(0.85, 1.15)), p, { hold: 0.55 });
        mt.vfx.burst(p.clone().setY(p.y + 0.2), { count: 5, color: 0x8a6a48, color2: 0x5a4a38, speed: [2, 5], up: 4, gravity: 18, life: [0.4, 0.7], size: [0.1, 0.2], shape: 'tetra', additive: false });
        if (i % 3 === 0) mt.audio.play('rock', { pos: p, vol: 0.4 });
        mt.props.breakInRadius(p.clone().setY(1), BL.width, 8);
        radialHit(f, p, BL.width, spec(f, { name: BL.name, type: 'STRIKE', damage: BL.damage, knockback: BL.knockback, lift: BL.lift, hitstun: 0.5, heavy: true, status: 'rooted', statusTime: BL.rootTime, dir: fwd.clone() }), { height: 2.2, hitSet });
      });
    }
  },
};

const SR = S.strangleRoots;
const strangleRoots: MoveDef = {
  id: 'strangleRoots',
  name: SR.name,
  type: 'ZONE',
  desc: SR.desc,
  anim: 'summon',
  startup: SR.startup,
  active: SR.active,
  endlag: SR.endlag,
  cooldown: SR.cooldown,
  damage: SR.damage,
  track: true,
  ai: { min: 3, max: 15, kind: 'trap' },
  onStart(f, m) {
    const tp = targetPoint(f, SR.range, 8);
    m.data.pos = tp.pos.setY(Math.max(0, tp.pos.y));
    f.match.vfx.marker(tp.pos, SR.radius, GREEN, m.startup + SR.delay);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const p = m.data.pos as THREE.Vector3;
    mt.audio.play('vine', { pos: p, vol: 0.6, pitch: 0.8 });
    mt.after(SR.delay, () => {
      growMesh(mt, rootGeo(SR.radius), p, { rise: 0.12, hold: SR.rootTime - 0.2, sink: 0.35 });
      leaves(mt.vfx, p.clone().setY(p.y + 0.6), 1.5);
      mt.vfx.shockwave(p.clone().setY(p.y + 0.1), GREEN, SR.radius * 1.6, 0.4);
      mt.audio.play('vine', { pos: p, vol: 1.2 });
      mt.audio.play('stomp', { pos: p, vol: 0.5 });
      const caught = radialHit(f, p, SR.radius, spec(f, { name: SR.name, type: 'ZONE', damage: SR.damage, knockback: 0, lift: 2, hitstun: 0.35, status: 'rooted', statusTime: SR.rootTime }), { height: 2.6 });
      if (!caught.length) return;
      mt.zones.spawn({
        owner: f,
        pos: p,
        radius: SR.radius,
        life: SR.rootTime,
        color: GREEN,
        fill: 0.18,
        tick: SR.tick,
        onTick: (_z, inside) => {
          for (const e of inside) if (e.hasStatus('rooted')) mt.combat.dot(e, SR.tickDamage, f, SR.name, true);
        },
      });
    });
  },
};

const PB = S.pollenBloom;
const pollenBloom: MoveDef = {
  id: 'pollenBloom',
  name: PB.name,
  type: 'SWARM',
  desc: PB.desc,
  anim: 'summon',
  startup: PB.startup,
  active: PB.active,
  endlag: PB.endlag,
  cooldown: PB.cooldown,
  damage: PB.damage,
  canAir: true,
  ai: { min: 0, max: 4.5, kind: 'area', weight: 0.9 },
  onActiveStart(f) {
    const mt = f.match;
    mt.audio.play('bloom', { pos: f.pos });
    leaves(mt.vfx, f.chest(), 1.4);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.1), 0xffd8ec, PB.radius * 1.4, 0.45);
    mt.zones.spawn({
      owner: f,
      pos: f.pos,
      radius: PB.radius,
      life: PB.life,
      color: 0xffc8e4,
      follow: true,
      fill: 0.14,
      tick: PB.tick,
      onTick: (_z, inside) => {
        for (const e of inside) mt.combat.dot(e, PB.damage, f, PB.name, true);
        if (f.alive) {
          const before = f.health;
          f.health = Math.min(f.maxHealth, f.health + PB.heal);
          if (f.health > before + 0.5) mt.vfx.burst(f.chest(), { count: 4, color: 0xc8ffa8, color2: LEAF, speed: [0.5, 1.5], up: 2, life: [0.4, 0.7], size: [0.08, 0.14], shape: 'spark' });
        }
      },
      onUpdate: (z, dt) => {
        if (Math.random() < dt * 24) {
          const a = Math.random() * TAU;
          const r = rand(0.5, z.radius);
          mt.vfx.burst(new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y + rand(0.3, 2.4), z.pos.z + Math.sin(a) * r), { count: 1, color: 0xfff0a0, color2: 0xffb0d8, speed: [0.1, 0.4], up: 0.3, life: [0.6, 1.1], size: [0.05, 0.1], shape: 'spark' });
        }
      },
    });
  },
};

const thornskin = makeCounter(C.special, 'nature', (f, att) => {
  const mt = f.match;
  const c = f.pos.clone().setY(Math.max(0, f.groundY));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    growMesh(mt, thornGeo(rand(0.9, 1.3)), c.clone().add(new THREE.Vector3(Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3)), { hold: 0.5 });
  }
  leaves(mt.vfx, f.chest(), 1.6);
  mt.audio.play('vine', { pos: f.pos, vol: 1.3 });
  if (!att.alive) return;
  growMesh(mt, thornGeo(1.5), att.pos.clone().setY(Math.max(0, att.groundY)), { hold: 0.6 });
  mt.combat.applyHit(f, att, spec(f, { name: C.special.name, type: 'STRIKE', damage: C.special.damage, knockback: C.special.knockback, lift: C.special.lift, hitstun: 0.6, heavy: true, noCounter: true, unblockable: true, status: 'rooted', statusTime: C.special.rootTime }), f.pos);
});

const U = C.ultimate;
const worldroot: MoveDef = {
  id: 'worldroot',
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
  isUltimate: true,
  moveMult: 0,
  ai: { min: 0, max: 9, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    f.match.vfx.marker(f.pos.clone().setY(f.groundY), U.radius, GREEN, (U.startup + U.active) / 60);
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') return;
    if (Math.random() < 0.5) {
      const a = Math.random() * TAU;
      const r = rand(1, U.radius);
      f.match.vfx.burst(new THREE.Vector3(f.pos.x + Math.cos(a) * r, f.groundY + 0.1, f.pos.z + Math.sin(a) * r), { count: 2, color: 0x8a6a48, color2: LEAF, speed: [1, 3], up: 3, gravity: 10, life: [0.3, 0.6], size: [0.08, 0.16], shape: 'tetra', additive: false });
    }
  },
  onActiveStart(f) {
    const mt = f.match;
    const base = f.pos.clone().setY(Math.max(0, f.groundY));
    const treeAt = groundAhead(f, -1.8);
    growMesh(mt, treeGeo(), treeAt.setY(base.y), { rise: 0.35, hold: 2.4, sink: 0.6, scale: 1 });
    mt.audio.play('bigExplosion', { pos: base, vol: 0.8 });
    mt.audio.play('vine', { pos: base, vol: 1.6, pitch: 0.6 });
    mt.audio.play('bloom', { pos: base, vol: 1.2 });
    mt.vfx.shockwave(base.clone().setY(base.y + 0.1), GREEN, U.radius * 1.5, 0.6);
    mt.vfx.shockwave(base.clone().setY(base.y + 0.1), 0xffd8ec, U.radius * 1.1, 0.5);
    mt.vfx.light(base.clone().setY(base.y + 3), GREEN, 140, 0.6);
    mt.camRig.addTrauma(f.isPlayer ? 0.8 : 0.35);
    // Ring of roots erupting outward
    for (let ring = 1; ring <= 3; ring++) {
      const r = (ring / 3) * U.radius * 0.85;
      const n = 5 + ring * 3;
      mt.after(ring * 0.08, () => {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + ring;
          growMesh(mt, thornGeo(rand(1.2, 1.7)), base.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)), { hold: 0.8 });
        }
        leaves(mt.vfx, base.clone().setY(base.y + 1), 1.2);
      });
    }
    for (let i = 0; i < 6; i++) mt.after(0.3 + i * 0.25, () => leaves(mt.vfx, treeAt.clone().add(new THREE.Vector3(rand(-3, 3), rand(8, 11), rand(-3, 3))), 1.5));
    mt.props.breakInRadius(base.clone().setY(1), U.radius * 0.7, 14);
    radialHit(f, base, U.radius, spec(f, { name: U.name, type: 'ZONE', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true }), { height: 4 });
    f.health = Math.min(f.maxHealth, f.health + U.heal);
    mt.vfx.burst(f.chest(), { count: 30, color: 0xc8ffa8, color2: LEAF, speed: [1, 3], up: 3, life: [0.5, 1], size: [0.08, 0.16], shape: 'spark' });
  },
};

// ---------------------------------------------------------------------------
export const BRIAR: CharacterDef = {
  id: 'briar',
  name: 'Briar Thornwood',
  title: 'The Overgrowth',
  element: 'nature',
  playstyle: 'Trapper',
  blurb: 'A bark-armored warden who roots rivals in place, fills the arena with thorns and outlasts everyone with healing pollen.',
  color: 0x6cc24a,
  ratings: { power: 3, speed: 2, range: 4, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildBriarRig,
  m1: makeM1Moves(C, 'nature'),
  skills: [seedBomb, brambleLine, strangleRoots, pollenBloom],
  special: thornskin,
  ultimate: worldroot,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s: HitSpec) {
    if (f.awakened && s.damage > 0 && target.alive && target.state !== 'ragdoll') target.addStatus('rooted', C.awakening.rootTime, f);
  },
  onUpdate(f, dt) {
    const mt = f.match;
    if (f.awakened && f.alive) {
      f.health = Math.min(f.maxHealth, f.health + C.awakening.regen * dt);
      // Flowers spring up in Briar's footsteps.
      if (f.grounded && Math.hypot(f.vel.x, f.vel.z) > 2 && Math.random() < dt * 10) {
        mt.vfx.burst(f.pos.clone().setY(f.groundY + 0.05), { count: 3, color: Math.random() < 0.5 ? 0xff8ac8 : 0xfff0a0, color2: 0xffd8ec, speed: [0.2, 0.6], life: [1.2, 1.8], size: [0.1, 0.16], shape: 'tetra', additive: false, flat: true, radius: 0.3 });
      }
    }
    const rate = f.awakened ? 10 : 3;
    emitFrom(f, 'handL', dt, rate, { count: 1, color: LEAF, color2: GREEN, speed: [0.2, 0.6], up: -0.5, gravity: 2, life: [0.5, 0.8], size: [0.06, 0.1], shape: 'tetra', additive: false });
    if (f.awakened) emitFrom(f, 'spine', dt, 6, { count: 1, color: 0xffb0d8, speed: [0.3, 0.8], up: 0.5, gravity: 1.5, life: [0.8, 1.2], size: [0.06, 0.1], shape: 'tetra', additive: false, spin: 5 });
  },
  ai: { preferredRange: 6, style: 'control' },
};
