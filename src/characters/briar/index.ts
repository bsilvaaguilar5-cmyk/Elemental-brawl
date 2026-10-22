import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec } from '../../combat/actions';
import { acrobat, animSeg, type Flavor } from '../../combat/melee';
import { Tether, dropTether, floorAhead } from '../kitfx';
import { merge, cone, cyl, dodeca, SHARED } from '../../render/toon';
import { rand, TAU } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { buildBriarRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { HitSpec, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.briar;
const X = C.combos;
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
// Growth: three stages that grow on their own and with ability hits. Each
// stage hardens her bark (less damage taken) and lengthens her roots. A
// heavy blow knocks a stage off.
// ---------------------------------------------------------------------------
const STAGES = ['Sprout', 'Bloom', 'Thicket', 'Ancient'];
const stage = (f: Fighter) => Math.floor(f.res + 1e-6);
const rootMult = (f: Fighter) => 1 + 0.25 * stage(f);
const GROWTH: ResourceDef = {
  name: 'Growth',
  max: 3,
  pips: 3,
  color: 0x7ad65a,
  onAbilityHit: 0.25,
  damageTakenMult: (f) => 1 - 0.06 * stage(f),
  label: (f) => `${STAGES[stage(f)]}`,
  update(f, dt) {
    const before = stage(f);
    f.res = Math.min(3, f.res + (f.awakened ? 0.3 : 0.12) * dt);
    if (stage(f) > before) {
      leaves(f.match.vfx, f.chest(), 0.8);
      f.match.hud.popup(STAGES[stage(f)].toUpperCase(), f.pos, LEAF, 'small');
    }
  },
};

// ---------------------------------------------------------------------------
/** Self-pull mobility: hook a target or the floor and haul herself there. */
const GV = S.grappleVine;
const grappleVine: MoveDef = {
  id: 'grappleVine',
  name: GV.name,
  type: 'RUSH',
  desc: GV.desc,
  anim: 'whip',
  startup: GV.startup,
  active: GV.active,
  endlag: GV.endlag,
  cooldown: GV.cooldown,
  damage: GV.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 4, max: GV.range, kind: 'mobility', weight: 1.1 },
  onStart(f, m) {
    const t = f.match.combat.aimTarget(f, GV.range, 0.6);
    m.data.target = t;
    m.data.anchor = t ? t.pos.clone() : floorAhead(f, GV.floorDist);
    f.match.audio.play('vine', { pos: f.pos });
  },
  onActiveStart(f, m) {
    m.data.tether = new Tether(f.match, 0x6e4a26, 0.1);
    m.data.from = f.pos.clone();
    m.data.pullT = 0;
    // Extend the pull through the endlag.
    m.endlag = Math.max(m.endlag, GV.pullTime + 0.15);
  },
  onUpdate(f, m, dt) {
    const tether = m.data.tether as Tether | undefined;
    if (!tether || m.phase === 'startup') return;
    const mt = f.match;
    const t = m.data.target as Fighter | null;
    const anchor = t && t.alive ? t.pos.clone() : (m.data.anchor as THREE.Vector3);
    const hand = f.rig.worldPos('handR', _v);
    tether.set(hand, anchor.clone().setY(anchor.y + (t ? 0.3 : 0.05)));
    if (m.phase !== 'endlag' || m.data.arrived) return;
    m.data.pullT = (m.data.pullT as number) + dt;
    const k = Math.min(1, (m.data.pullT as number) / GV.pullTime);
    const from = m.data.from as THREE.Vector3;
    const dest = t && t.alive ? anchor.clone().addScaledVector(_v.subVectors(from, anchor).setY(0).normalize(), 1.2) : anchor.clone();
    dest.y = Math.max(dest.y, (t ? t.pos.y : anchor.y) + 1);
    const p = from.clone().lerp(dest, k * k * (3 - 2 * k));
    p.y += Math.sin(k * Math.PI) * 1.4;
    f.teleport(p);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    if (Math.random() < 0.7) leaves(mt.vfx, f.chest(), 0.12);
    if (k >= 1) {
      m.data.arrived = true;
      tether.dispose();
      if (t && t.alive) {
        m.data.anim = 'kick';
        const dir = _v.subVectors(t.pos, f.pos).setY(0).normalize();
        mt.combat.applyHit(f, t, spec(f, { name: GV.name, type: 'RUSH', damage: GV.damage * (f.awakened ? 1.25 : 1), knockback: GV.knockback, lift: GV.lift, hitstun: 0.5, heavy: true, dir }), f.pos);
        leaves(mt.vfx, t.chest(), 1);
      } else {
        f.body.setLinvel({ x: 0, y: 3, z: 0 }, true);
      }
    }
  },
  onEnd(_f, m) {
    dropTether(m.data);
  },
  onCancel(_f, m) {
    dropTether(m.data);
  },
};

/** Roots from Briar's moves grow with her: re-root longer at higher Growth. */
function growRoots(f: Fighter, t: Fighter, s: HitSpec): void {
  if (s.status !== 'rooted' || !t.alive || t.state === 'ragdoll') return;
  t.addStatus('rooted', (s.statusTime ?? 1) * rootMult(f), f);
  leaves(f.match.vfx, t.pos, 0.5);
}

/** Thorned kicks flying off a windmill spin. */
function pinwheelTrail(f: Fighter, r: number): void {
  const a = Math.random() * TAU;
  f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, -0.6, Math.sin(a) * r)), { count: 2, color: 0x8a5a32, color2: 0x7ad65a, speed: [2, 4], dir: new THREE.Vector3(Math.cos(a), 0.2, Math.sin(a)), spread: 0.3, life: [0.2, 0.35], size: [0.08, 0.14], shape: 'tetra', additive: false, stretch: 2 });
}

/** Close-range control: a windmill of kicks that Roots everyone around at the end. */
const TP = S.thornPinwheel;
const thornPinwheel: MoveDef = {
  ...acrobat('thornPinwheel', TP, nature(TP.rootTime), {
    anim: 'helicopter',
    every: 0.1,
    radial: true,
    canAir: false,
    ai: { min: 0, max: 3, kind: 'melee', weight: 1.2, needsGround: true },
    trail: (f) => pinwheelTrail(f, TP.radius),
  }),
  onHitTarget: growRoots,
};

/** Leash: tether an enemy; straying too far yanks them back. */
const SV = S.strangleVine;
const strangleVine: MoveDef = {
  id: 'strangleVine',
  name: SV.name,
  type: 'GRAB',
  desc: SV.desc,
  anim: 'whip',
  startup: SV.startup,
  active: SV.active,
  endlag: SV.endlag,
  cooldown: SV.cooldown,
  damage: SV.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: SV.range, kind: 'ranged', weight: 1.1 },
  onStart(f) {
    f.match.audio.play('vine', { pos: f.pos, pitch: 0.85 });
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const t = mt.combat.aimTarget(f, SV.range, 0.6);
    if (!t) {
      const tip = f.forward(new THREE.Vector3()).multiplyScalar(SV.range).add(f.chest());
      leaves(mt.vfx, tip, 0.4);
      return;
    }
    const r = mt.combat.applyHit(f, t, spec(f, { name: SV.name, type: 'GRAB', damage: SV.damage, hitstun: 0.35, unblockable: true, status: 'rooted', statusTime: 0.4 * rootMult(f) }), f.pos);
    if (r !== 'hit' && r !== 'armored') return;
    m.connected = true;
    leash(f, t);
  },
};

function leash(f: Fighter, t: Fighter): void {
  const mt = f.match;
  const tether = new Tether(mt, 0x6e4a26, 0.11);
  let time = 0;
  let yankCd = 0;
  let tick = 0;
  mt.hud.popup('LEASHED', t.pos, LEAF, 'small');
  mt.addEffect({
    update(dt) {
      time += dt;
      if (!f.alive || !t.alive || time > SV.duration) return false;
      const hand = f.rig.worldPos('handR', new THREE.Vector3());
      const d = t.pos.distanceTo(f.pos);
      tether.set(hand, t.chest(), d > SV.leash * 0.8 ? 0.4 : 0);
      yankCd -= dt;
      tick += dt;
      if (tick >= 1) {
        tick -= 1;
        mt.combat.dot(t, SV.tick, f, SV.name, true);
      }
      if (d > SV.leash && yankCd <= 0) {
        yankCd = 0.5;
        const dir = new THREE.Vector3().subVectors(f.pos, t.pos).setY(0).normalize();
        mt.combat.applyHit(f, t, spec(f, { name: SV.name, type: 'GRAB', damage: SV.yankDamage, knockback: 14, lift: 3, hitstun: 0.4, unblockable: true, noCounter: true, dir }), f.pos);
        leaves(mt.vfx, t.chest(), 0.6);
        mt.audio.play('whip', { pos: t.pos, pitch: 0.8 });
      }
      return true;
    },
    dispose() {
      tether.dispose();
    },
  });
}

/** Retaliation buff: attackers who hit her take recoil damage and get Rooted. */
const TS = S.thornskin;
const thornsOn = (f: Fighter) => ((f.kit.thornsUntil as number) ?? 0) > f.match.time;
const thornskin: MoveDef = {
  id: 'thornskin',
  name: TS.name,
  type: 'SHIELD',
  desc: TS.desc,
  anim: 'counter',
  startup: TS.startup,
  active: TS.active,
  endlag: TS.endlag,
  cooldown: TS.cooldown,
  damage: TS.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 4, kind: 'self', weight: 0.9 },
  onStart(f) {
    f.match.audio.play('vine', { pos: f.pos, pitch: 0.7 });
  },
  onActiveStart(f) {
    f.kit.thornsUntil = f.match.time + TS.duration + 0.5 * stage(f);
    leaves(f.match.vfx, f.chest(), 1.6);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      f.match.vfx.burst(f.chest(), { count: 1, color: 0x8a5a32, color2: 0x7ad65a, speed: [4, 6], dir: new THREE.Vector3(Math.cos(a), 0.1, Math.sin(a)), spread: 0.05, life: [0.2, 0.3], size: [0.1, 0.16], shape: 'tetra', additive: false, stretch: 3 });
    }
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Grapple Vine -> Thorn Pinwheel: a wider windmill whose vines drag enemies in. */
const VC = X.vineCyclone;
const vineCyclone: MoveDef = {
  ...acrobat('vineCyclone', VC, nature(VC.rootTime), {
    anim: 'helicopter',
    every: 0.1,
    radial: true,
    canAir: false,
    ai: { min: 0, max: 5, kind: 'melee', weight: 1.3, needsGround: true },
    trail: (f, _m, dt) => {
      pinwheelTrail(f, VC.radius);
      for (const e of f.enemies()) {
        _v.subVectors(f.pos, e.pos).setY(0);
        const d = _v.length();
        if (d < 1.2 || d > VC.pullRadius || e.invuln > 0 || e.state === 'ragdoll') continue;
        const k = (VC.pull * dt) / d;
        e.nudge(_v.x * k, 0, _v.z * k);
        if (Math.random() < dt * 12) leaves(f.match.vfx, e.chest(), 0.2);
      }
    },
  }),
  onHitTarget: growRoots,
};

/** Strangle Vine -> Grapple Vine: reel in along the leash into a drop kick. */
const slingKick: MoveDef = {
  ...acrobat('slingKick', X.slingKick, nature(X.slingKick.rootTime), {
    anim: 'dropKick',
    dive: [26, 0],
    home: true,
    single: true,
    ai: { min: 2, max: 12, kind: 'melee', weight: 1.3 },
    trail: (f) => leaves(f.match.vfx, f.rig.worldPos('footR', _v), 0.15),
  }),
  onHitTarget: growRoots,
};

/** Thornskin -> Thorn Pinwheel: the armor bursts into a storm of thorns. */
const BS = X.brambleStorm;
const brambleStorm: MoveDef = {
  ...acrobat('brambleStorm', BS, nature(BS.rootTime), {
    anim: 'helicopter',
    radial: true,
    single: true,
    ai: { min: 0, max: 6, kind: 'area', weight: 1.3 },
    onRelease: (f) => {
      f.kit.thornsUntil = 0;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        f.match.vfx.burst(f.chest(), { count: 1, color: 0x8a5a32, color2: 0x7ad65a, speed: [10, 14], dir: new THREE.Vector3(Math.cos(a), 0.05, Math.sin(a)), spread: 0.05, life: [0.35, 0.45], size: [0.12, 0.18], shape: 'tetra', additive: false, stretch: 3 });
      }
      f.match.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), LEAF, BS.radius * 2, 0.4);
      f.match.audio.play('vine', { pos: f.pos, vol: 1.3 });
    },
  }),
  onHitTarget: growRoots,
};

const COMBOS = linkCombos('briar', [
  [grappleVine, thornPinwheel, vineCyclone],
  [strangleVine, grappleVine, slingKick],
  [thornskin, thornPinwheel, brambleStorm],
]);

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
  playstyle: 'Controller',
  blurb: 'A bark-armored warden who grows tougher through the fight: she grapples across the arena, windmills through crowds to Root them, leashes runners and punishes anyone who hits her thorns.',
  color: 0x6cc24a,
  ratings: { power: 4, speed: 2, range: 3, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildBriarRig,
  m1: makeM1Moves(C, 'nature'),
  skills: [grappleVine, thornPinwheel, strangleVine, thornskin],
  combos: COMBOS,
  ultimate: worldrootCrush,
  resource: GROWTH,
  absorbHit(f, att, s, dmg) {
    if (!thornsOn(f)) return undefined;
    // Thorns bite back at anyone in melee range.
    if (att !== f && att.alive && att.pos.distanceTo(f.pos) < 4 && s.type !== 'PROJECTILE' && s.type !== 'BEAM') {
      f.match.combat.dot(att, TS.damage + dmg * TS.recoil, f, TS.name);
      if (att.state !== 'ragdoll') att.addStatus('rooted', TS.rootTime * rootMult(f), f);
      f.match.vfx.burst(att.chest(), { count: 8, color: 0x8a5a32, color2: 0x7ad65a, speed: [3, 7], life: [0.2, 0.4], size: [0.08, 0.14], shape: 'tetra', additive: false, stretch: 2 });
    }
    return dmg * TS.reduce;
  },
  onHurt(f, _att, _s, dmg) {
    // A heavy blow knocks a Growth stage off.
    if (dmg >= 10 && f.res >= 1) f.res = Math.max(0, f.res - 1);
  },
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s: HitSpec) {
    if (f.awakened && s.damage > 0 && target.alive && target.state !== 'ragdoll') target.addStatus('rooted', C.awakening.rootTime, f);
  },
  onUpdate(f, dt) {
    const mt = f.match;
    if (thornsOn(f) && Math.random() < dt * 14) {
      const a = Math.random() * TAU;
      mt.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.6, rand(-0.8, 0.6), Math.sin(a) * 0.6)), { count: 1, color: 0x8a5a32, color2: 0x6ac24a, speed: [0.5, 1.2], dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), spread: 0.2, life: [0.25, 0.4], size: [0.06, 0.12], shape: 'tetra', additive: false, stretch: 2 });
    }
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
