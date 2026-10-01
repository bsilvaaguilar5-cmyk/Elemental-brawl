import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { lunge, meleeSweep, radialHit, spec, groundAhead } from '../../combat/actions';
import { boulder } from '../../combat/fxmesh';
import { StoneWall } from '../../combat/zones';
import { box, cyl, cone, merge, SHARED, dodeca } from '../../render/toon';
import { rand, TAU } from '../../core/math';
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

// ---------------------------------------------------------------------------
const boulderToss: MoveDef = {
  id: 'boulderToss',
  name: S.boulderToss.name,
  type: 'PROJECTILE',
  desc: S.boulderToss.desc,
  anim: 'throw',
  startup: S.boulderToss.startup,
  active: S.boulderToss.active,
  endlag: S.boulderToss.endlag,
  cooldown: S.boulderToss.cooldown,
  damage: S.boulderToss.damage,
  track: true,
  ai: { min: 4, max: 16, kind: 'ranged' },
  onStart(f, m) {
    const held = boulder(0.6);
    held.position.set(0, 1.6, 0);
    f.visual.add(held);
    m.data.held = held;
    f.match.audio.play('rock', { pos: f.pos });
    rockBurst(f.match.vfx, f.pos.clone().setY(f.groundY + 0.2), 0.5);
  },
  onActiveStart(f, m) {
    const held = m.data.held as THREE.Object3D;
    f.visual.remove(held);
    const from = f.pos.clone().setY(f.pos.y + 1.4).addScaledVector(f.forward(_v), 0.8);
    const dir = f.aimVector(new THREE.Vector3());
    dir.y = Math.max(dir.y, 0) + 0.22;
    dir.normalize();
    f.match.projectiles.spawn({
      owner: f,
      pos: from,
      vel: dir.multiplyScalar(S.boulderToss.speed),
      radius: 0.62,
      life: 3,
      gravity: S.boulderToss.gravity,
      breaksProps: true,
      orient: false,
      spin: 6,
      mesh: boulder(0.62),
      spec: spec(f, { name: S.boulderToss.name, type: 'PROJECTILE', damage: S.boulderToss.damage, knockback: S.boulderToss.knockback, lift: S.boulderToss.lift, ragdoll: true, heavy: true }),
      emit: (p, dt) => {
        if (Math.random() < dt * 25) f.match.vfx.burst(p.pos, { count: 1, color: 0x8a8074, speed: [0.5, 1.5], gravity: 15, life: [0.4, 0.7], size: [0.1, 0.18], shape: 'tetra', additive: false });
      },
      onUpdate: (p, dt) => p.mesh.rotateX(dt * 8),
      onExpire: (p, reason) => {
        rockBurst(f.match.vfx, p.pos, 1.3);
        f.match.audio.play('rock', { pos: p.pos });
        f.match.vfx.shockwave(p.pos.clone().setY(Math.max(0, p.pos.y - 0.5)), 0xc8b8a0, 3, 0.35);
        if (reason === 'ground' || reason === 'wall' || reason === 'prop') {
          radialHit(f, p.pos, 2.2, spec(f, { name: S.boulderToss.name, type: 'PROJECTILE', damage: 5, knockback: 8, lift: 6 }));
        }
      },
    });
  },
  onCancel(f, m) {
    const held = m.data.held as THREE.Object3D | undefined;
    if (held) f.visual.remove(held);
  },
};

const quakeStomp: MoveDef = {
  id: 'quakeStomp',
  name: S.quakeStomp.name,
  type: 'ZONE',
  desc: S.quakeStomp.desc,
  anim: 'stomp',
  startup: S.quakeStomp.startup,
  active: S.quakeStomp.active,
  endlag: S.quakeStomp.endlag,
  cooldown: S.quakeStomp.cooldown,
  damage: S.quakeStomp.damage,
  ai: { min: 0, max: 5, kind: 'area' },
  onActiveStart(f) {
    const c = f.pos.clone().setY(f.groundY);
    const mt = f.match;
    mt.audio.play('stomp', { pos: c });
    mt.vfx.shockwave(c, 0xd8c8a8, S.quakeStomp.radius * 1.2, 0.45);
    mt.vfx.shockwave(c, 0x8a7a5a, S.quakeStomp.radius * 0.8, 0.35);
    groundCracks(mt.vfx, c, S.quakeStomp.radius);
    rockBurst(mt.vfx, c, 1.2);
    mt.camRig.addTrauma(f.isPlayer ? 0.5 : 0.2);
    mt.props.breakInRadius(c, 2.5, 8);
    radialHit(f, c, S.quakeStomp.radius, spec(f, { name: S.quakeStomp.name, type: 'ZONE', damage: S.quakeStomp.damage, knockback: 4, lift: S.quakeStomp.lift, status: 'cracked', statusTime: S.quakeStomp.crackTime, heavy: true, hitstun: 0.6 }), { height: 1.6 });
  },
};

const stoneWall: MoveDef = {
  id: 'stoneWall',
  name: S.stoneWall.name,
  type: 'ZONE',
  desc: S.stoneWall.desc,
  anim: 'castUp',
  startup: S.stoneWall.startup,
  active: S.stoneWall.active,
  endlag: S.stoneWall.endlag,
  cooldown: S.stoneWall.cooldown,
  damage: S.stoneWall.damage,
  ai: { min: 6, max: 18, kind: 'trap', weight: 0.6 },
  onActiveStart(f) {
    const mt = f.match;
    const c = groundAhead(f, S.stoneWall.distance);
    const half = new THREE.Vector3(S.stoneWall.width / 2, S.stoneWall.height / 2, 0.45);
    // Max two walls per Gorran.
    const mine = mt.walls.filter((w) => w.owner === f);
    if (mine.length >= 2) mine[0].crumble();
    const wall = new StoneWall(mt, c, f.facing, half, S.stoneWall.life * (f.awakened ? 1.5 : 1));
    wall.owner = f;
    mt.walls.push(wall);
    mt.audio.play('rock', { pos: c, vol: 1.3 });
    rockBurst(mt.vfx, c.clone().setY(0.4), 1.2);
    mt.vfx.shockwave(c, 0xc8b8a0, 3.5, 0.35);
    mt.props.breakInRadius(c.clone().setY(1), 2, 6);
    radialHit(f, c, 2.3, spec(f, { name: S.stoneWall.name, type: 'ZONE', damage: S.stoneWall.damage, knockback: 3, lift: S.stoneWall.lift, ragdoll: true }), { height: 1.8 });
  },
};

const landslideCharge: MoveDef = {
  id: 'landslideCharge',
  name: S.landslideCharge.name,
  type: 'STRIKE',
  desc: S.landslideCharge.desc,
  anim: 'dashPunch',
  startup: S.landslideCharge.startup,
  active: S.landslideCharge.active,
  endlag: S.landslideCharge.endlag,
  cooldown: S.landslideCharge.cooldown,
  damage: S.landslideCharge.damage,
  armor: true,
  track: true,
  ai: { min: 3, max: 12, kind: 'melee' },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: 'earth' });
  },
  onActiveStart(f, m) {
    lunge(f, m, S.landslideCharge.speed);
    m.data.bulldoze = true;
  },
  onActive(f, m) {
    if (Math.random() < 0.6) f.match.vfx.burst(f.pos.clone().setY(f.groundY + 0.2), { count: 2, color: 0xd8ccbc, speed: [1, 3], up: 1.5, life: [0.4, 0.7], size: [0.3, 0.5], sizeEnd: 0.2, shape: 'puff', additive: false });
    const hits = meleeSweep(f, m, {
      range: 1.7,
      arc: 90,
      max: 1,
      spec: spec(f, { name: S.landslideCharge.name, type: 'STRIKE', damage: S.landslideCharge.damage, knockback: S.landslideCharge.knockback, lift: S.landslideCharge.lift, ragdoll: true, heavy: true }),
    });
    if (hits.length) {
      rockBurst(f.match.vfx, hits[0].chest(), 1);
      // End the charge on impact.
      m.t = m.startup + m.active;
      m.lunge = null;
    }
  },
  onEndlagStart(f, m) {
    m.lunge = null;
    m.data.bulldoze = false;
  },
};

const bedrock = makeCounter(C.special, 'earth', (f, att) => {
  const mt = f.match;
  const c = f.pos.clone().setY(f.groundY);
  mt.audio.play('stomp', { pos: c });
  rockBurst(mt.vfx, c, 1.8);
  groundCracks(mt.vfx, c, C.special.radius);
  mt.vfx.shockwave(c, 0xd8c8a8, C.special.radius * 1.4, 0.4);
  const s = spec(f, { name: C.special.name, type: 'STRIKE', damage: C.special.damage, knockback: C.special.knockback, lift: C.special.lift, ragdoll: true, heavy: true, noCounter: true, unblockable: true, status: 'cracked' });
  const hits = radialHit(f, f.pos, C.special.radius, s);
  if (!hits.includes(att) && att.alive) {
    // Far-away attacker: a rock spire erupts beneath them.
    const p = att.pos.clone().setY(Math.max(0, att.groundY));
    mt.vfx.marker(p, 1.6, 0xc8a060, 0.25);
    mt.after(0.25, () => {
      rockSpire(f, p);
      radialHit(f, p, 1.8, s, { height: 3 });
    });
  }
});

function rockSpire(f: Fighter, p: THREE.Vector3): void {
  const mt = f.match;
  const geo = merge([cone(0.7, 2.4, 5, 0x8a8478, { y: 1.2 }), cone(0.4, 1.4, 5, 0x7a746a, { x: 0.5, y: 0.7, rz: -0.3 }), cone(0.35, 1.2, 5, 0x7a746a, { x: -0.4, y: 0.6, rz: 0.35 })], true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.position.copy(p);
  mesh.scale.y = 0.01;
  mt.scene.add(mesh);
  rockBurst(mt.vfx, p, 1);
  let t = 0;
  mt.addEffect({
    update(dt) {
      t += dt;
      mesh.scale.y = Math.min(1, t / 0.1) * (t > 1.0 ? Math.max(0.01, 1 - (t - 1.0) * 3) : 1);
      return t < 1.35;
    },
    dispose() {
      mt.scene.remove(mesh);
      geo.dispose();
    },
  });
}

const U = C.ultimate;
const pillarFall: MoveDef = {
  id: 'pillarFall',
  name: U.name,
  type: 'BLAST',
  desc: U.desc,
  anim: 'summon',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  isUltimate: true,
  ai: { min: 0, max: 15, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActiveStart(f) {
    const mt = f.match;
    mt.camRig.addTrauma(f.isPlayer ? 0.4 : 0.15);
    const targets = f.enemies().filter((e) => e.pos.distanceTo(f.pos) <= U.range);
    const points: { p: THREE.Vector3; t: Fighter | null }[] = targets.slice(0, U.count).map((t) => ({ p: t.pos.clone().setY(0), t }));
    while (points.length < U.count) {
      const a = rand(0, TAU);
      const r = rand(3, U.range * 0.7);
      points.push({ p: new THREE.Vector3(f.pos.x + Math.cos(a) * r, 0, f.pos.z + Math.sin(a) * r), t: null });
    }
    points.forEach((pt, i) => {
      const delay = U.delay + i * 0.12;
      mt.after(0.1 * i, () => {
        if (pt.t && pt.t.alive && pt.t.grounded) pt.p.set(pt.t.pos.x, 0, pt.t.pos.z);
        mt.vfx.marker(pt.p, U.radius, 0xc8a060, delay - 0.1 * i);
      });
      mt.after(delay - 0.15, () => dropPillar(f, pt.p));
    });
  },
};

function dropPillar(f: Fighter, p: THREE.Vector3): void {
  const mt = f.match;
  const geo = merge([cyl(0.8, 0.9, 6, 8, 0xb8aa94, { y: 3 }), box(2, 0.5, 2, 0x9a8a74, { y: 6 }), box(1.9, 0.4, 1.9, 0x9a8a74, { y: 0.2 }), dodeca(0.5, 0x6a9a48, { y: 6.4 })], true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.castShadow = true;
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.position.set(p.x, 16, p.z);
  mesh.rotation.set(rand(-0.15, 0.15), rand(0, TAU), rand(-0.15, 0.15));
  mt.scene.add(mesh);
  let t = 0;
  let landed = false;
  mt.addEffect({
    update(dt) {
      t += dt;
      if (!landed) {
        mesh.position.y = Math.max(p.y, 16 - (t / 0.15) * 16);
        if (t >= 0.15) {
          landed = true;
          mt.audio.play('stomp', { pos: p });
          rockBurst(mt.vfx, p.clone().setY(0.3), 1.6);
          mt.vfx.shockwave(p, 0xd8c8a8, U.radius * 1.6, 0.4);
          mt.camRig.addTrauma(f.isPlayer ? 0.35 : 0.15);
          mt.props.breakInRadius(p.clone().setY(1), U.radius, 10);
          radialHit(f, p, U.radius, spec(f, { name: U.name, type: 'BLAST', damage: U.damage, knockback: 7, lift: 14, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true }), { height: 3 });
        }
      } else if (t > 1.6) {
        mesh.scale.setScalar(Math.max(0.01, 1 - (t - 1.6) * 3));
        if (t > 1.6 && t - dt <= 1.6) rockBurst(mt.vfx, p.clone().setY(2), 1.5);
      }
      return t < 1.95;
    },
    dispose() {
      mt.scene.remove(mesh);
      geo.dispose();
    },
  });
}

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
  skills: [boulderToss, quakeStomp, stoneWall, landslideCharge],
  special: bedrock,
  ultimate: pillarFall,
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

void TAU;
