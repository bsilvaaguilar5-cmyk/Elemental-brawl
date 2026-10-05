import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec } from '../../combat/actions';
import { rush, launcher, grab, counter, counterHit, animSeg, type Flavor } from '../../combat/melee';
import { merge, cone, cyl, dodeca, SHARED } from '../../render/toon';
import { rand, TAU } from '../../core/math';
import { emitFrom } from '../shared';
import { buildBriarRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { ActiveMove, HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.briar;
const S = C.skills;
const GREEN = 0x6cc24a;
const LEAF = 0xb8f29a;
const PINK = 0xff8ac8;
const _v = new THREE.Vector3();

function leaves(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(12 * scale), color: 0x7ad65a, color2: 0x3a9a3a, speed: [2, 6 * scale], up: 2.5, gravity: 4, drag: 2, life: [0.6, 1.2], size: [0.1, 0.2], shape: 'tetra', additive: false, spin: 8 });
  vfx.burst(p, { count: Math.round(4 * scale), color: 0xffa8d8, color2: 0xffd8ec, speed: [1, 3 * scale], up: 2, gravity: 3, life: [0.6, 1.1], size: [0.08, 0.14], shape: 'tetra', additive: false, spin: 6 });
  vfx.burst(p, { count: Math.round(6 * scale), color: LEAF, color2: GREEN, speed: [2, 5 * scale], life: [0.2, 0.4], size: [0.04, 0.08], shape: 'spark' });
}

const nature = (rootTime?: number): Flavor => ({ element: 'nature', status: rootTime ? 'rooted' : undefined, statusTime: rootTime, fx: (f, at, power) => leaves(f.match.vfx, at, 0.4 + power * 0.6) });

/** Thorny vine wrapped around Briar's fist, grown for the length of a move. */
function vineGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    parts.push(cone(0.06, 0.28, 4, i % 2 ? 0x5a3a1e : 0x6e4a26, { x: Math.cos(a) * 0.2, y: -0.15, z: Math.sin(a) * 0.2, rx: Math.sin(a) * 1.4, rz: -Math.cos(a) * 1.4 }));
  }
  parts.push(dodeca(0.09, PINK, { y: 0.05, z: 0.18 }));
  return merge(parts, true);
}

function attachVine(f: Fighter, m: ActiveMove): void {
  if (m.data.vine) return;
  const geo = vineGeo();
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.position.y = -0.2;
  f.rig.joints.handR.add(mesh);
  m.data.vine = mesh;
}

function detachVine(m: ActiveMove): void {
  const mesh = m.data.vine as THREE.Mesh | undefined;
  if (!mesh) return;
  mesh.removeFromParent();
  mesh.geometry.dispose();
  m.data.vine = undefined;
}

/** Giant roots that coil around a held target (owned by the move, removed when it ends). */
function rootCage(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const h = rand(2.0, 2.8);
    parts.push(cyl(0.12, 0.3, h * 0.6, 6, 0x5a3e24, { x: Math.cos(a) * 1.1, y: h * 0.3, z: Math.sin(a) * 1.1, rx: -Math.sin(a) * 0.35, rz: Math.cos(a) * 0.35 }));
    parts.push(cone(0.13, h * 0.55, 6, 0x6e4a2a, { x: Math.cos(a) * 0.7, y: h * 0.8, z: Math.sin(a) * 0.7, rx: -Math.sin(a) * 0.9, rz: Math.cos(a) * 0.9 }));
    if (i % 2 === 0) parts.push(dodeca(0.13, i % 4 ? 0x6ac24a : PINK, { x: Math.cos(a) * 1.0, y: h * 0.62, z: Math.sin(a) * 1.0 }));
  }
  const geo = merge(parts, true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.castShadow = true;
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  return mesh;
}

// ---------------------------------------------------------------------------
const baseRush = rush('briarRush', S.briarRush, nature(S.briarRush.rootTime), {
  anim: 'shoulder',
  armor: true,
  canAir: false,
  trail: (f) => {
    if (Math.random() < 0.6) leaves(f.match.vfx, f.chest(), 0.15);
  },
});

const brambleUppercut = launcher('brambleUppercut', S.brambleUppercut, nature(), {
  anim: 'uppercut',
  trail: (f) => f.match.vfx.burst(f.rig.worldPos('handR', _v), { count: 2, color: 0x7ad65a, color2: 0x3a9a3a, speed: [0.5, 2], life: [0.3, 0.5], size: [0.08, 0.14], shape: 'tetra', additive: false }),
});
const upStart = brambleUppercut.onStart;
brambleUppercut.onStart = (f, m) => {
  upStart?.(f, m);
  attachVine(f, m);
};
brambleUppercut.onEnd = (_f, m) => detachVine(m);
brambleUppercut.onCancel = (_f, m) => detachVine(m);

const strangleVine = grab('strangleVine', S.strangleVine, nature(S.strangleVine.rootTime), {
  finish: 'slam',
  reach: 9,
  hold: 0.36,
  anim: 'whip',
  finishAnim: 'hammerFist',
  holding: (f, e) => {
    // Vine particles along the tether
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    f.match.vfx.burst(hand.lerp(e.chest(), Math.random()), { count: 1, color: 0x6e4a26, color2: 0x7ad65a, speed: [0.1, 0.4], life: [0.2, 0.35], size: [0.1, 0.16], shape: 'tetra', additive: false });
  },
  onFinish: (f, e) => leaves(f.match.vfx, e.pos, 1.5),
});

const thornskin = counter('thornskin', S.thornskin, nature(S.thornskin.rootTime), (f, att) => {
  const mt = f.match;
  leaves(mt.vfx, f.chest(), 1.6);
  mt.audio.play('vine', { pos: f.pos, vol: 1.3 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    mt.vfx.burst(f.chest(), { count: 1, color: 0x8a5a32, color2: 0x7ad65a, speed: [10, 14], dir: new THREE.Vector3(Math.cos(a), 0.1, Math.sin(a)), spread: 0.05, life: [0.2, 0.3], size: [0.1, 0.16], shape: 'tetra', additive: false, stretch: 3 });
  }
  if (!att.alive) return;
  const dir = att.pos.clone().sub(f.pos).setY(0).normalize();
  mt.combat.applyHit(f, att, { ...counterHit(f, S.thornskin, nature(S.thornskin.rootTime), dir), ragdoll: false, hitstun: 0.6 }, f.pos);
});

// ---------------------------------------------------------------------------
// Worldroot Crush: roots burst up around the target, wrap them and slam them repeatedly.
const U = C.ultimate;
const worldrootCrush: MoveDef = {
  id: 'worldrootCrush',
  name: U.name,
  type: 'GRAB',
  desc: U.desc,
  anim: 'summon',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  moveMult: 0,
  isUltimate: true,
  noCancel: true,
  ai: { min: 0, max: 7, kind: 'melee' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActive(f, m) {
    if (m.data.held) return;
    const e = f.match.combat.aimTarget(f, U.range, 1.0) ?? f.match.combat.nearestEnemy(f, U.range);
    if (!e) return;
    const r = f.match.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: 2, hitstun: 1.8, stunKind: 'grabbed', unblockable: true, noCounter: true, armorPierce: true }), e.pos);
    if (r !== 'hit') return;
    m.data.held = e;
    m.data.base = e.pos.clone().setY(Math.max(0, e.groundY));
    m.t = m.startup + m.active;
    const cage = rootCage();
    cage.position.copy(m.data.base as THREE.Vector3);
    cage.scale.set(1, 0.01, 1);
    f.match.scene.add(cage);
    m.data.cage = cage;
    leaves(f.match.vfx, e.pos, 2);
    f.match.audio.play('vine', { pos: e.pos, vol: 1.5 });
  },
  onUpdate(f, m) {
    const e = m.data.held as Fighter | undefined;
    const cage = m.data.cage as THREE.Mesh | undefined;
    if (!e || m.phase !== 'endlag') return;
    const mt = f.match;
    const base = m.data.base as THREE.Vector3;
    const ht = m.t - m.startup - m.active;
    const slams = [0.35, 0.75, 1.15];
    animSeg(m, 'summon', 'active', 0.7);
    if (cage) cage.scale.y = Math.min(1, ht * 6);
    const n = (m.data.n as number) ?? 0;
    // Lift between slams, then drive them down.
    const phase = ht - (n > 0 ? slams[n - 1] : 0);
    if (n < slams.length) {
      const lift = Math.min(1, phase / 0.25) * 2.4;
      e.teleport(base.clone().setY(base.y + 1 + lift));
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      if (ht >= slams[n]) {
        m.data.n = n + 1;
        e.teleport(base.clone().setY(base.y + 1));
        const last = n === slams.length - 1;
        leaves(mt.vfx, base.clone().setY(base.y + 0.3), last ? 2.5 : 1.2);
        mt.vfx.shockwave(base.clone().setY(base.y + 0.05), GREEN, last ? 7 : 4, 0.4);
        mt.vfx.burst(base, { count: 18, color: 0x8a6a48, color2: 0x5a4a38, speed: [3, 8], up: 6, gravity: 20, life: [0.4, 0.8], size: [0.12, 0.26], shape: 'tetra', additive: false });
        mt.audio.play('stomp', { pos: base, vol: last ? 1.5 : 0.9 });
        mt.camRig.addTrauma(f.isPlayer || e.isPlayer ? (last ? 0.8 : 0.35) : 0.15);
        if (last) {
          if (cage) {
            cage.removeFromParent();
            cage.geometry.dispose();
            m.data.cage = undefined;
          }
          mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: U.finalDamage, knockback: 10, lift: 18, ragdoll: true, ragdollTime: 1.3, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'rooted', statusTime: 1.2 }), f.pos);
          f.health = Math.min(f.maxHealth, f.health + U.heal);
          mt.vfx.burst(f.chest(), { count: 30, color: 0xc8ffa8, color2: LEAF, speed: [1, 3], up: 3, life: [0.5, 1], size: [0.08, 0.16], shape: 'spark' });
          mt.audio.play('bloom', { pos: f.pos });
        } else {
          mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: U.damage, knockback: 0, hitstun: 0.8, stunKind: 'grabbed', unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.06, silent: true }), f.pos);
        }
      }
    }
  },
  onEnd(_f, m) {
    const cage = m.data.cage as THREE.Mesh | undefined;
    cage?.removeFromParent();
    cage?.geometry.dispose();
  },
  onCancel(_f, m) {
    const cage = m.data.cage as THREE.Mesh | undefined;
    cage?.removeFromParent();
    cage?.geometry.dispose();
    const e = m.data.held as Fighter | undefined;
    if (e && e.state === 'stun' && e.stunKind === 'grabbed') e.stunTime = Math.min(e.stunTime, 0.1);
  },
};

// ---------------------------------------------------------------------------
export const BRIAR: CharacterDef = {
  id: 'briar',
  name: 'Briar Thornwood',
  title: 'The Overgrowth',
  element: 'nature',
  playstyle: 'Bruiser',
  blurb: 'A bark-armored warden who barrels through enemies, reels them in with thorned vines and roots them in place for a beating.',
  color: 0x6cc24a,
  ratings: { power: 4, speed: 2, range: 3, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildBriarRig,
  m1: makeM1Moves(C, 'nature'),
  skills: [baseRush, brambleUppercut, strangleVine, thornskin],
  ultimate: worldrootCrush,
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
  ai: { preferredRange: 3, style: 'tank' },
};
