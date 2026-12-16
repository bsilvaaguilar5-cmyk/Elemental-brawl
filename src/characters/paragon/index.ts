import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, radialHit, spec, targetPoint, lineHit } from '../../combat/actions';
import { beam } from '../../combat/fxmesh';
import { distPointSegment, rand, randomUnit, TAU, turnToward, yawOf } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { acrobat, type Flavor } from '../../combat/melee';
import { buildParagonRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { ActiveMove, HitSpec, MoveDef } from '../../combat/types';

const C = CHARACTERS.paragon;
const S = C.skills;
const X = C.combos;
const GOLD = 0xffc640;
const WHITE = 0xfff4c8;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

/**
 * The "this punch could move a mountain" recipe: layered sonic rings, a white
 * impact flash, gold blast sphere, debris, dust, deep boom, heavy camera kick
 * and a short slow-motion beat on finishers.
 */
function megaImpact(f: Fighter, target: Fighter, dir: THREE.Vector3, power: number): void {
  const m = f.match;
  const p = target.chest().addScaledVector(dir, -0.3);
  const n = dir.clone().setY(0);
  if (n.lengthSq() < 1e-4) n.set(0, 0, 1);
  n.normalize();
  m.vfx.flash(p, 0xffffff, 2.6 + power * 2, 0.12 + power * 0.06);
  m.vfx.shockwave(p, WHITE, 2.2 + power * 1.6, 0.22, { normal: n, r0: 0.3 });
  m.vfx.shockwave(p.clone().addScaledVector(n, 0.8), GOLD, 1.6 + power * 1.2, 0.3, { normal: n, r0: 0.2 });
  m.vfx.blastSphere(p, GOLD, 0.9 + power * 0.9, 0.16 + power * 0.06);
  m.vfx.burst(p, { count: Math.round(14 + power * 18), color: 0xffffff, color2: GOLD, speed: [8, 18 + power * 10], dir: n, spread: 0.55, life: [0.12, 0.35], size: [0.06, 0.12], shape: 'spark', stretch: 3, drag: 3 });
  m.vfx.burst(p, { count: Math.round(4 + power * 8), color: 0xfff4c8, speed: [2, 6], life: [0.3, 0.6], size: [0.3, 0.55], sizeEnd: 0.2, shape: 'puff', additive: false, drag: 3 });
  if (target.pos.y - target.groundY < 2.2) m.vfx.shockwave(target.pos.clone().setY(target.groundY), 0xe8dcc8, 2.5 + power * 2, 0.4, { opacity: 0.4 });
  m.vfx.light(p, GOLD, 50 + power * 70, 0.18 + power * 0.1);
  m.audio.play('megaPunch', { pos: target.pos, vol: 0.7 + power * 0.4 });
  const involved = f.isPlayer || target.isPlayer;
  m.camRig.addTrauma((involved ? 0.32 : 0.12) + power * (involved ? 0.4 : 0.1));
  if (f.isPlayer) m.camRig.kickFov(3 + power * 5);
  if (involved && power >= 1) {
    m.hud.flash(0xffffff, 0.18 + power * 0.08);
    m.slowmo(0.35, 0.12 + power * 0.06);
  }
}

// ---------------------------------------------------------------------------
const rocketPunch: MoveDef = {
  id: 'rocketPunch',
  name: S.rocketPunch.name,
  type: 'RUSH',
  desc: S.rocketPunch.desc,
  anim: 'corkscrew',
  startup: S.rocketPunch.startup,
  active: S.rocketPunch.active,
  endlag: S.rocketPunch.endlag,
  cooldown: S.rocketPunch.cooldown,
  damage: S.rocketPunch.damage,
  canAir: true,
  track: true,
  ai: { min: 2, max: 14, kind: 'melee', weight: 1.4 },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: 'force' });
  },
  onActiveStart(f, m) {
    const airborne = !f.grounded;
    const dir = airborne ? f.aimVector(new THREE.Vector3()) : f.forward(new THREE.Vector3());
    const tgt = f.match.combat.aimTarget(f, 16, 0.6);
    if (tgt) dir.subVectors(tgt.chest(), f.chest()).normalize();
    if (!airborne) dir.y = Math.max(0, dir.y);
    dir.normalize();
    f.facing = yawOf(dir.x, dir.z);
    m.data.dir = dir;
    m.lunge = dir.clone().multiplyScalar(S.rocketPunch.dashSpeed);
    m.keepVy = false;
    f.match.audio.play('sonicBoom', { pos: f.pos });
    f.match.vfx.shockwave(f.chest(), WHITE, 2.4, 0.3, { normal: dir, r0: 0.4 });
  },
  onActive(f, m) {
    const dir = m.data.dir as THREE.Vector3;
    const k = Math.floor((m.t - m.startup) * 60);
    if (k % 3 === 0) f.match.vfx.shockwave(f.chest().addScaledVector(dir, -0.6), WHITE, 1.3, 0.22, { normal: dir, r0: 0.5, opacity: 0.8 });
    f.match.vfx.burst(f.chest(), { count: 3, color: 0xffffff, color2: GOLD, speed: [1, 3], dir: dir.clone().negate(), spread: 0.3, life: [0.15, 0.3], size: [0.08, 0.14], shape: 'spark', stretch: 3 });
    if (m.connected) return;
    const hits = meleeSweep(f, m, {
      range: S.rocketPunch.range,
      arc: 90,
      height: 2.4,
      max: 1,
      spec: spec(f, { name: S.rocketPunch.name, type: 'RUSH', damage: S.rocketPunch.damage, knockback: S.rocketPunch.knockback, lift: S.rocketPunch.lift, ragdoll: true, heavy: true, hitstop: 0.13, dir }),
    });
    if (hits.length) {
      m.t = m.startup + m.active;
      m.lunge = dir.clone().multiplyScalar(4);
    }
  },
  onEndlagStart(f, m) {
    const dir = (m.data.dir as THREE.Vector3) ?? f.forward(_v);
    m.lunge = null;
    f.body.setLinvel({ x: dir.x * 5, y: f.grounded ? 0 : dir.y * 3, z: dir.z * 5 }, true);
  },
};

const searingGaze: MoveDef = {
  id: 'searingGaze',
  name: S.searingGaze.name,
  type: 'BEAM',
  desc: S.searingGaze.desc,
  anim: 'castForward',
  startup: S.searingGaze.startup,
  active: S.searingGaze.active,
  endlag: S.searingGaze.endlag,
  cooldown: S.searingGaze.cooldown,
  damage: S.searingGaze.damage,
  canAir: true,
  track: true,
  moveMult: 0.25,
  ai: { min: 3, max: 26, kind: 'ranged', weight: 1.1 },
  onStart(f, m) {
    const eyes = f.rig.worldPos('neck', new THREE.Vector3()).setY(f.rig.worldPos('neck', _v).y + 0.42);
    f.match.vfx.flash(eyes, 0xfff0a0, 1.6, 0.25);
    f.match.audio.play('charge', { pos: f.pos, element: 'fire' });
    const beams = [beam(0xffe890, 0.08), beam(0xffffff, 0.035), beam(0xffe890, 0.08), beam(0xffffff, 0.035), beam(0xff9a40, 0.32)];
    for (const b of beams) f.match.scene.add(b);
    m.data.beams = beams;
    m.data.tick = 0;
  },
  onActive(f, m, dt) {
    const mt = f.match;
    const G = S.searingGaze;
    f.facing = turnToward(f.facing, f.intent.aimYaw, 5 * dt);
    const head = f.rig.worldPos('neck', new THREE.Vector3());
    head.y += 0.38;
    head.addScaledVector(f.forward(_v), 0.25);
    // Aim assist: the beam bends part of the way toward the enemy closest to the crosshair
    // (within a small cone), easing there so it never snaps.
    const aim = f.aimVector(new THREE.Vector3());
    const want = aim.clone();
    const cone = ((G.assistCone as number) * Math.PI) / 180;
    let bestAng = cone;
    for (const e of f.enemies()) {
      if (!e.alive || e.hidden) continue;
      _c.subVectors(e.chest(_a), head);
      const d = _c.length();
      if (d < 0.5 || d > G.range) continue;
      _c.divideScalar(d);
      const ang = Math.acos(Math.max(-1, Math.min(1, _c.dot(aim))));
      if (ang < bestAng) {
        bestAng = ang;
        want.copy(aim).lerp(_c, (G.assistPull as number) * (1 - (ang / cone) * 0.5)).normalize();
      }
    }
    const prev = (m.data.aim as THREE.Vector3 | undefined) ?? (m.data.aim = aim.clone());
    prev.lerp(want, Math.min(1, (G.assistRate as number) * dt)).normalize();
    const dir = prev.clone();
    // First fighter or solid along the ray
    let end = S.searingGaze.range;
    const solid = mt.physics.castRay(head, dir, end, undefined, f.body);
    if (solid) end = solid.dist;
    let victim: Fighter | null = null;
    _b.copy(head).addScaledVector(dir, end);
    for (const e of f.enemies()) {
      const d = distPointSegment(e.chest(_a), head, _b);
      if (d > 0.65) continue;
      const along = _a.sub(head).dot(dir);
      if (along > 0 && along < end) {
        end = along;
        victim = e;
      }
    }
    const tip = head.clone().addScaledVector(dir, end);
    const right = new THREE.Vector3(-Math.cos(f.facing), 0, Math.sin(f.facing));
    const beams = m.data.beams as THREE.Mesh[];
    const place = (b: THREE.Mesh, from: THREE.Vector3) => {
      b.position.copy(from);
      b.lookAt(tip);
      b.scale.z = from.distanceTo(tip);
    };
    place(beams[0], head.clone().addScaledVector(right, 0.1));
    place(beams[1], head.clone().addScaledVector(right, 0.1));
    place(beams[2], head.clone().addScaledVector(right, -0.1));
    place(beams[3], head.clone().addScaledVector(right, -0.1));
    place(beams[4], head);
    (beams[4].material as THREE.MeshBasicMaterial).opacity = 0.25 + Math.random() * 0.15;
    mt.vfx.burst(tip, { count: 3, color: 0xffffff, color2: 0xff8a20, speed: [3, 8], life: [0.12, 0.3], size: [0.05, 0.1], shape: 'spark' });
    if (Math.random() < 0.5) mt.vfx.flash(tip, 0xffd060, 1.4, 0.06);
    const prop = mt.props.hitTest(tip, 0.4);
    if (prop) mt.props.break(prop, tip, dir, 6);
    m.data.tick = (m.data.tick as number) + dt;
    if (victim && (m.data.tick as number) >= S.searingGaze.tick) {
      m.data.tick = 0;
      mt.combat.applyHit(f, victim, spec(f, { name: S.searingGaze.name, type: 'BEAM', damage: S.searingGaze.damage, knockback: 2, hitstun: 0.2, hitstop: 0.01, status: 'burn', statusTime: S.searingGaze.burnTime, silent: true, element: 'fire' }), head);
      mt.audio.play('zap', { pos: tip, vol: 0.4, pitch: 0.5 });
    }
  },
  onEndlagStart(f, m) {
    cleanupBeams(f, m.data.beams as THREE.Mesh[] | undefined);
    m.data.beams = undefined;
  },
  onCancel(f, m) {
    cleanupBeams(f, m.data.beams as THREE.Mesh[] | undefined);
  },
};

function cleanupBeams(f: Fighter, beams: THREE.Mesh[] | undefined): void {
  if (!beams) return;
  for (const b of beams) f.match.scene.remove(b);
}

const pistonBarrage: MoveDef = {
  id: 'pistonBarrage',
  name: S.pistonBarrage.name,
  type: 'FLURRY',
  desc: S.pistonBarrage.desc,
  anim: 'jabR',
  startup: S.pistonBarrage.startup,
  active: S.pistonBarrage.active,
  endlag: S.pistonBarrage.endlag,
  cooldown: S.pistonBarrage.cooldown,
  damage: S.pistonBarrage.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 0, max: 3, kind: 'melee', weight: 1.4 },
  onStart(f, m) {
    m.data.next = 0;
    m.data.count = 0;
  },
  onActiveStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(3);
    f.trails.handL.emitting = f.trails.handR.emitting = true;
  },
  onActive(f, m) {
    const t = m.t - m.startup;
    if (t < (m.data.next as number)) return;
    m.data.next = t + S.pistonBarrage.hitInterval;
    const i = (m.data.count as number) + 1;
    m.data.count = i;
    m.data.anim = i % 2 ? 'jabL' : 'jabR';
    m.hitSet.clear();
    const fwd = f.forward(new THREE.Vector3());
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const p = f.chest().addScaledVector(fwd, rand(1.2, 1.9)).addScaledVector(right, rand(-0.6, 0.6));
    p.y += rand(-0.35, 0.35);
    f.match.vfx.flash(p, i % 2 ? GOLD : 0xffffff, rand(0.9, 1.4), 0.07);
    f.match.vfx.burst(p, { count: 2, color: 0xffffff, color2: GOLD, speed: [2, 5], dir: fwd, spread: 0.5, life: [0.1, 0.2], size: [0.05, 0.08], shape: 'spark' });
    if (i % 2) f.match.audio.play('swing', { pos: f.pos, vol: 0.5, pitch: 1.3 });
    meleeSweep(f, m, { range: S.pistonBarrage.range, arc: 95, height: 2.2, spec: spec(f, { name: S.pistonBarrage.name, type: 'FLURRY', damage: S.pistonBarrage.damage, knockback: 2.5, hitstun: 0.32, hitstop: 0.015, silent: true }) });
    if (m.connected) m.lunge = fwd.multiplyScalar(2);
  },
  onEndlagStart(f, m) {
    m.lunge = null;
    m.data.anim = 'dashPunch';
    m.hitSet.clear();
    const hits = meleeSweep(f, m, {
      range: S.pistonBarrage.range + 0.5,
      arc: 110,
      height: 2.4,
      spec: spec(f, { name: S.pistonBarrage.name, type: 'FLURRY', damage: S.pistonBarrage.finisherDamage, knockback: S.pistonBarrage.knockback, lift: S.pistonBarrage.lift, ragdoll: true, heavy: true, hitstop: 0.14 }),
    });
    if (!hits.length) f.match.vfx.shockwave(f.chest().addScaledVector(f.forward(_v), 1.5), WHITE, 2, 0.25, { normal: f.forward(_v) });
  },
};

const PB = S.planetBreaker;
const planetBreaker: MoveDef = {
  id: 'planetBreaker',
  name: PB.name,
  type: 'SLAM',
  desc: PB.desc,
  anim: 'slam',
  startup: PB.startup,
  active: PB.active,
  endlag: PB.endlag,
  cooldown: PB.cooldown,
  damage: PB.damage,
  canAir: true,
  armor: true,
  moveMult: 0,
  ai: { min: 0, max: 12, kind: 'area' },
  onStart(f, m) {
    const tp = targetPoint(f, PB.range, 6);
    m.data.target = tp.pos;
    m.data.tf = tp.target;
    m.data.startY = f.pos.y;
    f.match.audio.play('sonicBoom', { pos: f.pos });
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') return;
    const target = m.data.target as THREE.Vector3;
    const tf = m.data.tf as Fighter | null;
    if (tf && tf.alive && tf.grounded) target.set(tf.pos.x, 0, tf.pos.z);
    const wantY = Math.max(m.data.startY as number, target.y + 1) + 7;
    const to = _v.subVectors(target, f.pos).setY(0);
    m.lunge = new THREE.Vector3(to.x * 2, f.pos.y < wantY ? 22 : 0.5, to.z * 2);
    m.keepVy = false;
    f.match.vfx.burst(f.pos, { count: 2, color: 0xffffff, color2: GOLD, speed: [0.5, 2], life: [0.2, 0.4], size: [0.08, 0.14], shape: 'spark' });
  },
  onActiveStart(f, m) {
    const target = m.data.target as THREE.Vector3;
    const d = _v.set(target.x, target.y + 1.0, target.z).sub(f.pos);
    m.lunge = d.multiplyScalar(1 / Math.max(0.05, m.active));
    m.keepVy = false;
    f.match.audio.play('sonicBoom', { pos: f.pos, vol: 1.3 });
  },
  onActive(f) {
    f.match.vfx.shockwave(f.chest(), WHITE, 1.4, 0.2, { normal: new THREE.Vector3(0, 1, 0), opacity: 0.7 });
  },
  onEndlagStart(f, m) {
    const target = m.data.target as THREE.Vector3;
    m.lunge = null;
    f.teleport(new THREE.Vector3(target.x, target.y + 1.02, target.z));
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const mt = f.match;
    const c = target.clone().setY(target.y + 0.3);
    mt.vfx.flash(c, 0xffffff, 10, 0.3);
    mt.vfx.blastSphere(c, GOLD, PB.radius * 0.8, 0.35);
    mt.vfx.shockwave(target, WHITE, PB.radius * 1.9, 0.6);
    mt.vfx.shockwave(target, GOLD, PB.radius * 1.3, 0.45);
    mt.vfx.shockwave(target, 0xe8dcc8, PB.radius * 2.6, 0.8, { opacity: 0.6 });
    mt.vfx.burst(c, { count: 40, color: 0x9a8a78, color2: 0x6a5a48, speed: [6, 16], up: 8, gravity: 24, life: [0.6, 1.2], size: [0.15, 0.4], shape: 'tetra', additive: false });
    mt.vfx.burst(c, { count: 24, color: 0xf4ead8, speed: [3, 8], up: 2, life: [0.6, 1.2], size: [0.5, 0.9], sizeEnd: 0.3, shape: 'puff', additive: false, drag: 2, radius: 2 });
    mt.vfx.burst(c, { count: 50, color: 0xffffff, color2: GOLD, speed: [10, 24], life: [0.2, 0.5], size: [0.06, 0.12], shape: 'spark', stretch: 3 });
    mt.vfx.light(c, GOLD, 160, 0.5);
    mt.audio.play('bigExplosion', { pos: target });
    mt.audio.play('megaPunch', { pos: target, vol: 1.3 });
    mt.camRig.addTrauma(f.isPlayer ? 0.95 : 0.4);
    if (f.isPlayer) mt.hud.flash(0xffffff, 0.3);
    mt.props.breakInRadius(c, PB.radius * 0.8, 16);
    radialHit(f, target, PB.radius, spec(f, { name: PB.name, type: 'SLAM', guardBreak: true, damage: PB.damage, knockback: PB.knockback, lift: PB.lift, ragdoll: true, heavy: true, hitstop: 0.12 }), { height: 3.5 });
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
const force: Flavor = { element: 'force', fx: (f, at, power) => f.match.vfx.burst(at, { count: Math.round(8 + power * 10), color: 0xffffff, color2: GOLD, speed: [4, 10 + power * 6], life: [0.12, 0.3], size: [0.06, 0.12], shape: 'spark', stretch: 3 }) };

/** Rocket Punch -> Piston Barrage: blur after the target and pound them in mid-air. */
const mbBase = acrobat('meteorBarrage', X.meteorBarrage, force, {
  anim: 'jabL',
  anims: ['jabL', 'jabR'],
  dive: [0, 0],
  every: 0.055,
  spike: true,
  ai: { min: 0, max: 18, kind: 'melee', weight: 1.4 },
  trail: (f) => {
    for (const j of ['handL', 'handR'] as const) f.match.vfx.burst(f.rig.worldPos(j, _v), { count: 1, color: 0xffffff, color2: GOLD, speed: [0.5, 2], life: [0.1, 0.2], size: [0.06, 0.1], shape: 'spark' });
  },
  onHit: (f, t) => megaImpact(f, t, new THREE.Vector3(0, -1, 0), 1.2),
});
const meteorBarrage: MoveDef = {
  ...mbBase,
  onActiveStart(f, m) {
    mbBase.onActiveStart!(f, m);
    const t = m.data.target as Fighter | null;
    if (!t || !t.alive || t.pos.distanceTo(f.pos) > X.meteorBarrage.reach) return;
    // Super speed: arrive right in front of them.
    const from = f.pos.clone();
    const d = _v.subVectors(t.pos, f.pos);
    d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    d.normalize();
    f.teleport(t.pos.clone().addScaledVector(d, -1.4).setY(Math.max(t.pos.y, t.groundY + 1)));
    f.facing = yawOf(d.x, d.z);
    f.match.vfx.shockwave(from, WHITE, 2.4, 0.3, { normal: d.clone(), r0: 0.4 });
    f.match.vfx.shockwave(f.chest(), GOLD, 2, 0.25, { normal: d.clone(), r0: 0.3 });
    f.match.audio.play('sonicBoom', { pos: f.pos });
  },
};

/** Planet Breaker -> Rocket Punch: a homing rocket uppercut out of the crater. */
const reboundRocket = acrobat('reboundRocket', X.reboundRocket, force, {
  anim: 'corkscrew',
  dive: [44, 0],
  home: true,
  single: true,
  selfLift: 16,
  ai: { min: 0, max: 16, kind: 'melee', weight: 1.4 },
  trail: (f, m) => {
    const dir = (m.data.dir as THREE.Vector3 | undefined) ?? f.forward(_v);
    f.match.vfx.burst(f.chest(), { count: 3, color: 0xffffff, color2: GOLD, speed: [1, 3], dir: dir.clone().negate(), spread: 0.3, life: [0.15, 0.3], size: [0.08, 0.14], shape: 'spark', stretch: 3 });
  },
  onHit: (f, t) => megaImpact(f, t, new THREE.Vector3(0, 1, 0), 1.4),
});

/** Piston Barrage -> Searing Gaze: one concentrated blast of heat vision at point-blank range. */
const PG = X.pointBlankGaze;
const pgBase = acrobat('pointBlankGaze', PG, { element: 'fire', status: 'burn', statusTime: PG.burnTime, fx: force.fx }, {
  anim: 'castForward',
  arc: 30,
  single: true,
  ai: { min: 0, max: PG.range, kind: 'ranged', weight: 1.3 },
  onHit: (f, t) => {
    t.addStatus('burn', PG.burnTime, f, 3);
    megaImpact(f, t, f.forward(new THREE.Vector3()), 1.1);
  },
});
const pointBlankGaze: MoveDef = {
  ...pgBase,
  onActiveStart(f, m) {
    pgBase.onActiveStart!(f, m);
    m.lunge = null;
    // Two white-hot beams from the eyes for a moment.
    const mt = f.match;
    const head = f.rig.worldPos('neck', new THREE.Vector3());
    head.y += 0.38;
    const tip = head.clone().addScaledVector(f.forward(_v), PG.range);
    const beams = [beam(0xffe890, 0.16), beam(0xffffff, 0.07), beam(0xff9a40, 0.5)];
    for (const b of beams) {
      b.position.copy(head);
      b.lookAt(tip);
      b.scale.z = PG.range;
      mt.scene.add(b);
    }
    let t = 0;
    mt.addEffect({
      update(dt) {
        t += dt;
        for (const b of beams) (b.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - t / 0.3));
        return t < 0.3;
      },
      dispose() {
        for (const b of beams) mt.scene.remove(b);
      },
    });
    mt.vfx.flash(head, 0xfff0a0, 2.4, 0.15);
    mt.audio.play('zap', { pos: f.pos, vol: 0.9, pitch: 0.5 });
  },
};

const COMBOS = linkCombos('paragon', [
  [rocketPunch, pistonBarrage, meteorBarrage],
  [planetBreaker, rocketPunch, reboundRocket],
  [pistonBarrage, searingGaze, pointBlankGaze],
]);

const U = C.ultimate;
const worldbreaker: MoveDef = {
  id: 'worldbreaker',
  name: U.name,
  type: 'RUSH',
  desc: U.desc,
  anim: 'dashPunch',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  isUltimate: true,
  moveMult: 0,
  track: true,
  ai: { min: 0, max: 26, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.audio.play('awakenCharge', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') return;
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    const k = m.t / m.startup;
    f.match.vfx.burst(hand, { count: 3, color: 0xffffff, color2: GOLD, speed: [-9, -5], radius: 3.5 - k * 2, life: [0.25, 0.4], size: [0.06, 0.12], shape: 'spark' });
    if (Math.random() < 0.3) f.match.vfx.flash(hand, GOLD, 1 + k * 2.5, 0.1);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  },
  onActiveStart(f, m) {
    // Rocket into the target first; the shockwave fires on contact.
    const t = f.match.combat.aimTarget(f, 18, 0.7);
    const dir = t ? _v.subVectors(t.pos, f.pos).setY(0).normalize() : f.forward(_v);
    f.facing = yawOf(dir.x, dir.z);
    m.lunge = dir.clone().multiplyScalar(U.speed);
    m.keepVy = true;
    f.match.audio.play('sonicBoom', { pos: f.pos, vol: 1.3 });
  },
  onEndlagStart(f, m) {
    m.lunge = null;
    if (!m.data.fired) worldbreakerImpact(f, m);
  },
  onActive(f, m) {
    f.match.vfx.shockwave(f.chest().addScaledVector(f.forward(_v), -0.6), WHITE, 1.6, 0.2, { normal: f.forward(new THREE.Vector3()), r0: 0.5, opacity: 0.8 });
    if (m.data.fired) return;
    const hit = f.enemies().some((e) => e.pos.distanceTo(f.pos) < 2.6);
    if (hit) {
      m.lunge = null;
      worldbreakerImpact(f, m);
      m.t = Math.max(m.t, m.startup + m.active - 0.01);
    }
  },
  noCancel: true,
};

/** The punch lands: one instant shockwave line through everything in front, gone with the animation. */
function worldbreakerImpact(f: Fighter, m: ActiveMove): void {
  m.data.fired = true;
  const mt = f.match;
  const fwd = f.forward(new THREE.Vector3());
  const origin = f.chest();
  mt.audio.play('megaPunch', { pos: f.pos, vol: 1.6 });
  mt.audio.play('bigExplosion', { pos: f.pos });
  mt.vfx.flash(origin.clone().addScaledVector(fwd, 1.2), 0xffffff, 14, 0.4);
  mt.vfx.light(origin, GOLD, 200, 0.6);
  mt.camRig.addTrauma(f.isPlayer ? 1 : 0.45);
  if (f.isPlayer) {
    mt.hud.flash(0xffffff, 0.55);
    mt.camRig.kickFov(12);
  }
  mt.slowmo(0.3, 0.45);
  const steps = Math.ceil(U.length / 1.6);
  for (let i = 0; i <= steps; i++) {
    const d = (i / steps) * U.length;
    mt.after(i * 0.012, () => {
      const p = origin.clone().addScaledVector(fwd, d);
      mt.vfx.shockwave(p, i % 2 ? GOLD : WHITE, U.width * (0.9 + i * 0.02), 0.35, { normal: fwd, r0: 0.6 });
      if (i % 2 === 0) {
        const g = p.clone().setY(0.1);
        mt.vfx.burst(g, { count: 6, color: 0x9a8a78, color2: 0xf4ead8, speed: [3, 8], up: 6, gravity: 22, life: [0.5, 1], size: [0.15, 0.35], shape: 'tetra', additive: false, radius: 1.2 });
        mt.vfx.burst(p, { count: 6, color: 0xffffff, color2: GOLD, speed: [4, 12], dir: fwd, spread: 0.4, life: [0.2, 0.4], size: [0.06, 0.12], shape: 'spark', stretch: 3 });
      }
      mt.props.breakInRadius(p, U.width * 0.7, 20);
    });
  }
  lineHit(f, m, U.length, U.width / 2, spec(f, { name: U.name, type: 'RUSH', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, ragdollTime: 1.5, heavy: true, unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.14, dir: f.forward(new THREE.Vector3()) }));
}

// ---------------------------------------------------------------------------
// Solar: soaked up while airborne. Its charge powers every blow, and a full
// meter makes Rocket Punch recharge twice as fast.
// ---------------------------------------------------------------------------
const SOLAR: ResourceDef = {
  name: 'Solar',
  max: 100,
  color: 0xffd04a,
  onHit: 2,
  damageMult: (f) => 1 + 0.15 * f.resFrac,
  label: (f) => (f.res >= 100 ? 'Solar · supercharged' : `Solar ${Math.floor(f.res)}`),
  barColor: (f) => (f.res >= 100 ? 0xffffff : 0xffd04a),
  update(f, dt) {
    if (!f.grounded) f.res = Math.min(100, f.res + (f.flightFx > 0.2 ? 18 : 10) * dt);
    else if (f.match.time - f.lastAttackTime < 3) f.res = Math.max(0, f.res - 2 * dt);
    // Supercharged: Rocket Punch recharges at double speed.
    if (f.res >= 100) {
      const cd = f.cooldown('skill1');
      if (cd > 0) f.cooldowns.set('skill1', cd - dt);
    }
  },
};

// ---------------------------------------------------------------------------
export const PARAGON: CharacterDef = {
  id: 'paragon',
  name: 'Orion Vance',
  title: 'The Paragon',
  element: 'force',
  playstyle: 'Overpowered',
  blurb: 'An unstoppable flying powerhouse whose every punch lands like a falling star. Deliberately overpowered: hold Space to fly, C or Ctrl to descend, and sprint in the air to soar where you aim.',
  color: 0xffc640,
  ratings: { power: 5, speed: 5, range: 4, defense: 5, difficulty: 1 },
  numbers: C,
  buildRig: buildParagonRig,
  m1: makeM1Moves(C, 'force'),
  skills: [rocketPunch, searingGaze, pistonBarrage, planetBreaker],
  combos: COMBOS,
  ultimate: worldbreaker,
  resource: SOLAR,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    speedMult: C.awakening.speedMult,
    armor: true,
    damageTakenMult: C.awakening.damageTakenMult,
  },
  onHitDealt(f, target, s: HitSpec) {
    if (s.silent || !(s.isM1 || s.type === 'STRIKE' || s.type === 'RUSH' || s.type === 'FLURRY' || s.type === 'LAUNCHER' || s.type === 'COUNTER')) return;
    const dir = s.dir ? s.dir.clone() : target.pos.clone().sub(f.pos);
    const power = s.isM1 ? (s.m1Index === 3 ? 1.2 : 0.45) : s.heavy ? 1.3 : 0.6;
    megaImpact(f, target, dir.normalize(), power);
    // Unbound: every punch also sends out a damaging shockwave.
    if (f.awakened) {
      const A = C.awakening;
      radialHit(f, target.pos, A.shockRadius, spec(f, { name: A.name, type: 'STRIKE', damage: A.shockDamage, knockback: 14, lift: 6, silent: true }), { exclude: [target] });
      f.match.vfx.shockwave(target.pos.clone().setY(target.groundY), WHITE, A.shockRadius * 1.4, 0.35);
    }
  },
  onUpdate(f, dt) {
    const rate = f.awakened ? 16 : 5;
    const o = { count: 1, color: 0xfff4c8, color2: GOLD, speed: [0.2, 0.7] as [number, number], up: 1, life: [0.3, 0.5] as [number, number], size: [0.05, 0.1] as [number, number], shape: 'spark' as const };
    emitFrom(f, 'handL', dt, rate, o);
    emitFrom(f, 'handR', dt, rate, o);
    if (f.awakened && Math.random() < dt * 30) {
      const a = Math.random() * TAU;
      f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, rand(-0.9, 0.9), Math.sin(a) * 0.6)), { count: 1, color: 0xffffff, color2: GOLD, speed: [0.5, 1.5], up: 3, life: [0.3, 0.6], size: [0.06, 0.12], shape: 'spark', stretch: 2 });
    }
    void randomUnit;
  },
  ai: { preferredRange: 2.4, style: 'rush' },
  overpowered: true,
};
