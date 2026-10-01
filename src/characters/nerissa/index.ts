import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves, makeCounter } from '../../combat/common';
import { meleeSweep, radialHit, spec, lunge } from '../../combat/actions';
import { orb, bubble, beam } from '../../combat/fxmesh';
import { trailEmitter } from '../../combat/projectiles';
import { rand, TAU } from '../../core/math';
import { emitFrom } from '../shared';
import { buildNerissaRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.nerissa;
const S = C.skills;
const _v = new THREE.Vector3();

function splash(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(20 * scale), color: 0xbff6ff, color2: 0x1fb5c9, speed: [3 * scale, 9 * scale], up: 4, gravity: 20, life: [0.4, 0.8], size: [0.1, 0.22], shape: 'puff', additive: false });
  vfx.burst(p, { count: Math.round(12 * scale), color: 0xe0ffff, color2: 0x5ee8ff, speed: [4, 10 * scale], life: [0.2, 0.4], size: [0.06, 0.1], shape: 'spark' });
  vfx.shockwave(p, 0x9ff6ff, 2 * scale, 0.35);
}

function waterJet(f: Fighter, target: Fighter, damage: number): void {
  const from = f.chest();
  f.match.projectiles.spawn({
    owner: f,
    pos: from,
    vel: target.chest().sub(from).normalize().multiplyScalar(36),
    radius: 0.45,
    life: 1.4,
    homing: 8,
    target,
    mesh: orb(0x1fb5c9, 0xe0ffff, 0.45),
    spec: spec(f, { name: C.special.name, type: 'PROJECTILE', damage, knockback: 13, lift: 8, ragdoll: true, heavy: true, noCounter: true, unblockable: true, status: 'soaked' }),
    emit: trailEmitter(0xbff6ff, 0x1fb5c9, 70, [0.12, 0.22], 'puff'),
    onExpire: (p) => splash(f.match.vfx, p.pos, 0.8),
  });
}

// ---------------------------------------------------------------------------
const riptide: MoveDef = {
  id: 'riptide',
  name: S.riptide.name,
  type: 'PROJECTILE',
  desc: S.riptide.desc,
  anim: 'castForward',
  startup: S.riptide.startup,
  active: S.riptide.active,
  endlag: S.riptide.endlag,
  cooldown: S.riptide.cooldown,
  damage: S.riptide.damage,
  track: true,
  ai: { min: 4, max: 13, kind: 'ranged' },
  onActiveStart(f) {
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    const dir = f.aimVector(new THREE.Vector3());
    const tether = beam(0x5ee8ff, 0.07);
    f.match.scene.add(tether);
    f.match.audio.play('whip', { pos: f.pos });
    const p = f.match.projectiles.spawn({
      owner: f,
      pos: hand,
      vel: dir.multiplyScalar(S.riptide.speed),
      radius: 0.4,
      life: S.riptide.range / S.riptide.speed,
      mesh: orb(0x1fb5c9, 0xe0ffff, 0.32),
      spec: spec(f, { name: S.riptide.name, type: 'PROJECTILE', damage: S.riptide.damage, hitstun: S.riptide.hitstun, status: f.awakened ? 'soaked' : undefined }),
      emit: trailEmitter(0xbff6ff, 0x1fb5c9, 50, [0.08, 0.16], 'puff'),
      onUpdate: (pr) => {
        const h = f.rig.worldPos('handR', _v);
        tether.position.copy(h);
        tether.lookAt(pr.pos);
        tether.scale.z = h.distanceTo(pr.pos);
      },
      onHit: (_pr, target, res) => {
        if (res !== 'hit') return;
        // Drag the victim right up to Nerissa.
        const to = f.pos.clone().addScaledVector(f.forward(new THREE.Vector3()), 1.6).sub(target.pos);
        to.y = 0;
        const d = to.length();
        const sp = Math.min(S.riptide.pullSpeed, d / 0.3);
        target.setVel(to.normalize().multiplyScalar(sp).setY(3.5));
        splash(f.match.vfx, target.chest(), 0.7);
        f.match.audio.play('splash', { pos: target.pos });
      },
      onExpire: () => {
        f.match.after(0.08, () => {
          f.match.scene.remove(tether);
        });
      },
    });
    void p;
  },
};

const tideLash: MoveDef = {
  id: 'tideLash',
  name: S.tideLash.name,
  type: 'STRIKE',
  desc: S.tideLash.desc,
  anim: 'whip',
  startup: S.tideLash.startup,
  active: S.tideLash.active,
  endlag: S.tideLash.endlag,
  cooldown: S.tideLash.cooldown,
  damage: S.tideLash.damage,
  track: true,
  ai: { min: 1.5, max: 5.6, kind: 'melee' },
  onStart(f) {
    f.match.audio.play('whip', { pos: f.pos });
  },
  onActive(f, m) {
    const k = (m.t - m.startup) / m.active;
    const fwd = f.forward(new THREE.Vector3());
    const ang = (0.5 - k) * ((S.tideLash.arc * Math.PI) / 180);
    const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
    const base = f.chest();
    for (let i = 1; i <= 6; i++) {
      const p = base.clone().addScaledVector(dir, (i / 6) * S.tideLash.range);
      f.match.vfx.burst(p, { count: 2, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.5, 2], life: [0.2, 0.35], size: [0.14, 0.24], shape: 'puff' });
    }
    meleeSweep(f, m, {
      range: S.tideLash.range,
      arc: S.tideLash.arc,
      spec: spec(f, { name: S.tideLash.name, type: 'STRIKE', damage: S.tideLash.damage, knockback: S.tideLash.knockback, lift: S.tideLash.lift, hitstun: 0.45, heavy: true, status: f.awakened ? 'soaked' : undefined }),
    });
  },
};

const bubblePrison: MoveDef = {
  id: 'bubblePrison',
  name: S.bubblePrison.name,
  type: 'PROJECTILE',
  desc: S.bubblePrison.desc,
  anim: 'castTwo',
  startup: S.bubblePrison.startup,
  active: S.bubblePrison.active,
  endlag: S.bubblePrison.endlag,
  cooldown: S.bubblePrison.cooldown,
  damage: S.bubblePrison.damage,
  canAir: true,
  track: true,
  ai: { min: 3, max: 14, kind: 'trap' },
  onActiveStart(f) {
    f.match.audio.play('bubble', { pos: f.pos });
    const target = f.match.combat.aimTarget(f, 20, 0.5);
    f.match.projectiles.spawn({
      owner: f,
      pos: f.chest().addScaledVector(f.forward(_v), 0.8),
      vel: f.aimVector(new THREE.Vector3()).multiplyScalar(S.bubblePrison.speed),
      radius: 0.6,
      life: 1.6,
      homing: target ? 1.2 : 0,
      target,
      mesh: bubble(0.55),
      orient: false,
      spec: spec(f, { name: S.bubblePrison.name, type: 'PROJECTILE', damage: S.bubblePrison.damage, status: 'soaked', statusTime: S.bubblePrison.soakTime, stunKind: 'trapped', hitstun: S.bubblePrison.trapTime }),
      emit: trailEmitter(0xe0ffff, 0x5ee8ff, 20, [0.05, 0.1], 'puff'),
      onHit: (_p, target, res) => {
        if (res !== 'hit') return;
        trapInBubble(f, target);
      },
      onExpire: (p, reason) => {
        if (reason !== 'hit') splash(f.match.vfx, p.pos, 0.5);
      },
    });
  },
};

function trapInBubble(f: Fighter, target: Fighter): void {
  const m = f.match;
  const mesh = bubble(1.25);
  m.scene.add(mesh);
  m.audio.play('bubble', { pos: target.pos });
  // Float the victim up a little inside the bubble.
  target.nudge(0, 0.6, 0);
  let t = 0;
  const T = S.bubblePrison.trapTime;
  m.addEffect({
    update(dt) {
      t += dt;
      mesh.position.copy(target.pos);
      mesh.scale.setScalar(1 + Math.sin(t * 9) * 0.04);
      mesh.rotation.y += dt;
      const trapped = target.alive && target.state === 'stun' && target.stunKind === 'trapped';
      if (t >= T || !trapped) {
        splash(m.vfx, target.chest(), 1.2);
        m.audio.play('splash', { pos: target.pos });
        if (target.alive && t >= T) {
          m.combat.applyHit(f, target, spec(f, { name: 'Bubble Pop', type: 'PROJECTILE', damage: S.bubblePrison.popDamage, lift: 6, knockback: 3, noCounter: true, unblockable: true }), target.pos.clone().setY(target.pos.y - 1));
        }
        return false;
      }
      return true;
    },
    dispose() {
      m.scene.remove(mesh);
    },
  });
}

const crashingWave: MoveDef = {
  id: 'crashingWave',
  name: S.crashingWave.name,
  type: 'ZONE',
  desc: S.crashingWave.desc,
  anim: 'castDown',
  startup: S.crashingWave.startup,
  active: S.crashingWave.active,
  endlag: S.crashingWave.endlag,
  cooldown: S.crashingWave.cooldown,
  damage: S.crashingWave.damage,
  ai: { min: 0, max: 7, kind: 'area' },
  onActiveStart(f, m) {
    m.data.center = f.pos.clone().setY(f.groundY);
    f.match.audio.play('splash', { pos: f.pos, vol: 1.3 });
    f.match.vfx.shockwave(m.data.center as THREE.Vector3, 0x9ff6ff, S.crashingWave.radius, m.active, { r0: 0.5 });
  },
  onActive(f, m) {
    const k = (m.t - m.startup) / m.active;
    const r = S.crashingWave.radius * Math.min(1, k * 1.15);
    const c = m.data.center as THREE.Vector3;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const p = new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 0.3, c.z + Math.sin(a) * r);
      f.match.vfx.burst(p, { count: 1, color: 0xe0ffff, color2: 0x1fb5c9, speed: [1, 3], up: 5, gravity: 18, dir: new THREE.Vector3(Math.cos(a), 0.6, Math.sin(a)), spread: 0.3, life: [0.4, 0.7], size: [0.18, 0.32], shape: 'puff', additive: false });
    }
    for (const e of f.enemies()) {
      if (m.hitSet.has(e)) continue;
      const d = Math.hypot(e.pos.x - c.x, e.pos.z - c.z);
      if (d > r + 0.45 || Math.abs(e.pos.y - c.y) > 3) continue;
      m.hitSet.add(e);
      f.match.combat.applyHit(f, e, spec(f, { name: S.crashingWave.name, type: 'ZONE', damage: S.crashingWave.damage, knockback: S.crashingWave.knockback, lift: S.crashingWave.lift, status: 'soaked', statusTime: S.crashingWave.soakTime, heavy: true }), c);
    }
    f.match.props.breakInRadius(c, r * 0.5, 8);
  },
};

const stillWater = makeCounter(C.special, 'water', (f, att, s) => {
  const m = f.match;
  splash(m.vfx, f.chest(), 1.6);
  m.vfx.blastSphere(f.chest(), 0x5ee8ff, 2.2, 0.3);
  m.audio.play('splash', { pos: f.pos });
  if (s.projectile && s.projectile.alive) {
    s.projectile.reflect(f, C.special.reflectMult, C.special.speed);
    m.hud.popup('REFLECT', f.pos, 0x9ff6ff, 'small');
  }
  if (att.alive) waterJet(f, att, C.special.damage);
});

const U = C.ultimate;
const geyser: MoveDef = {
  id: 'geyser',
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
  ai: { min: 0, max: 15, kind: 'area' },
  onStart(f, m) {
    const t = f.match.combat.aimTarget(f, U.range, 1.2) ?? f.match.combat.nearestEnemy(f, U.range);
    const pos = t ? t.pos.clone().setY(Math.max(0, t.groundY)) : f.pos.clone().addScaledVector(f.forward(_v), 6).setY(0);
    m.data.pos = pos;
    m.data.t = t;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActiveStart(f, m) {
    const pos = m.data.pos as THREE.Vector3;
    const t = m.data.t as Fighter | null;
    if (t && t.alive && t.grounded) pos.set(t.pos.x, Math.max(0, t.groundY), t.pos.z);
    const mt = f.match;
    mt.vfx.marker(pos, U.radius, 0x5ee8ff, U.delay);
    let el = 0;
    mt.addEffect({
      update(dt) {
        el += dt;
        mt.vfx.burst(pos, { count: 3, color: 0xe0ffff, color2: 0x1fb5c9, speed: [1, 3], up: 3, life: [0.2, 0.4], size: [0.1, 0.2], shape: 'puff', radius: U.radius * 0.8, flat: true });
        return el < U.delay;
      },
    });
    mt.after(U.delay, () => {
      mt.audio.play('bigExplosion', { pos });
      mt.audio.play('splash', { pos, vol: 1.5 });
      mt.vfx.shockwave(pos, 0x9ff6ff, U.radius * 2, 0.6);
      mt.vfx.flash(pos.clone().setY(2), 0xe0ffff, 8, 0.3);
      mt.vfx.light(pos.clone().setY(2), 0x5ee8ff, 120, 0.5);
      for (let i = 0; i < 6; i++) {
        mt.vfx.burst(pos, { count: 18, color: 0xe0ffff, color2: 0x1fb5c9, speed: [1, 4], up: 18 + i * 3, gravity: 14, life: [0.8, 1.4], size: [0.35, 0.65], shape: 'puff', additive: false, radius: U.radius * 0.6, flat: true });
      }
      mt.vfx.burst(pos, { count: 40, color: 0xffffff, color2: 0x5ee8ff, speed: [4, 10], up: 22, life: [0.5, 1.0], size: [0.08, 0.14], shape: 'spark', radius: 1.5 });
      mt.camRig.addTrauma(f.isPlayer ? 0.8 : 0.35);
      mt.props.breakInRadius(pos, U.radius, 10);
      radialHit(f, pos, U.radius, spec(f, { name: U.name, type: 'ZONE', damage: U.damage, knockback: 2, lift: U.lift, ragdoll: true, ragdollTime: 1.4, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'soaked' }), { height: 4 });
    });
  },
};

// ---------------------------------------------------------------------------
export const NERISSA: CharacterDef = {
  id: 'nerissa',
  name: 'Nerissa Vale',
  title: 'The Undertow',
  element: 'water',
  playstyle: 'Control',
  blurb: 'A patient controller who drags enemies into her reach, traps them in bubbles and turns their own projectiles against them.',
  color: 0x1fb5c9,
  ratings: { power: 3, speed: 3, range: 4, defense: 3, difficulty: 4 },
  numbers: C,
  buildRig: buildNerissaRig,
  m1: makeM1Moves(C, 'water'),
  skills: [riptide, tideLash, bubblePrison, crashingWave],
  special: stillWater,
  ultimate: geyser,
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
        color: 0x1fb5c9,
        follow: true,
        fill: 0.22,
        tick: A.tick,
        onTick: (_z, inside) => {
          for (const e of inside) {
            f.match.combat.dot(e, A.tickDamage, f, C.awakening.name, true);
            e.addStatus('soaked', 1.5, f);
          }
        },
        onInside: (z, e, dt) => {
          if (e.state === 'dead') return;
          const dx = z.pos.x - e.pos.x;
          const dz = z.pos.z - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.4) return;
          e.nudge((dx / d) * A.pull * dt, 0, (dz / d) * A.pull * dt);
        },
        onUpdate: (z) => {
          if (!f.awakened) z.life = 0;
          if (Math.random() < 0.6) {
            const a = Math.random() * TAU;
            const r = rand(1, A.radius);
            const p = new THREE.Vector3(z.pos.x + Math.cos(a) * r, z.pos.y + 0.2, z.pos.z + Math.sin(a) * r);
            const tang = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(6).addScaledVector(new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)), 2);
            f.match.vfx.burst(p, { count: 1, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0, 0.1], dir: tang, life: [0.4, 0.7], size: [0.1, 0.2], shape: 'puff' });
            if (Math.random() < 0.5) f.match.vfx.burst(p, { count: 1, color: 0x5ee8ff, speed: [5, 7], dir: tang, spread: 0, life: [0.3, 0.5], size: [0.05, 0.08], shape: 'spark' });
          }
        },
      });
    },
  },
  onUpdate(f, dt) {
    emitFrom(f, 'handL', dt, f.awakened ? 10 : 3, { count: 1, color: 0xbff6ff, speed: [0, 0.4], gravity: 8, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'puff', additive: false });
    emitFrom(f, 'handR', dt, f.awakened ? 10 : 3, { count: 1, color: 0xbff6ff, speed: [0, 0.4], gravity: 8, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'puff', additive: false });
  },
  ai: { preferredRange: 5, style: 'control' },
};

void lunge;
