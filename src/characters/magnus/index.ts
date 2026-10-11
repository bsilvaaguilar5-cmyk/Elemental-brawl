import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { lineHit, radialHit, spec, targetPoint } from '../../combat/actions';
import { spark } from '../../combat/fxmesh';
import { TAU } from '../../core/math';
import { emitFrom } from '../shared';
import { buildMagnusRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.magnus;
const S = C.skills;
const CYAN = 0x77fff0;
const ICE = 0xd5ffff;
const _v = new THREE.Vector3();

function crystalBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(14 * scale), color: 0xf0fbff, color2: CYAN, speed: [3, 9 * scale], gravity: 16, life: [0.4, 0.8], size: [0.1, 0.24], shape: 'tetra', additive: false, spin: 10 });
  vfx.burst(p, { count: Math.round(10 * scale), color: 0xffffff, color2: CYAN, speed: [4, 10 * scale], life: [0.12, 0.3], size: [0.04, 0.08], shape: 'spark', stretch: 2 });
}

const titan = (f: Fighter) => ((f.kit.titanUntil as number) ?? 0) > f.match.time;
const aegis = (f: Fighter) => f.state === 'move' && f.move?.def.id === 'prismAegis' && f.move.phase === 'active';

// ---------------------------------------------------------------------------
// Crystal Integrity: a crystal coat that soaks part of every physical blow
// (all of it inside Prism Aegis) and fuels Mirror Shards. It regrows when he
// is left alone for a few seconds.
// ---------------------------------------------------------------------------
const INTEGRITY: ResourceDef = {
  name: 'Integrity',
  max: 100,
  start: 100,
  color: CYAN,
  damageTakenMult: (f) => (titan(f) ? 0.6 : 1),
  label: (f) => (titan(f) ? `Titanform ${Math.ceil((f.kit.titanUntil as number) - f.match.time)}s` : `Integrity ${Math.floor(f.res)}`),
  barColor: (f) => (titan(f) ? 0xffffff : CYAN),
  update(f, dt) {
    if (f.match.time - ((f.kit.soakAt as number) ?? -99) > 3) f.res = Math.min(100, f.res + (f.awakened ? 18 : 6) * dt);
  },
  reset(f) {
    f.kit.titanUntil = 0;
    f.kit.reachMult = 1;
    f.rig.sizeMult = 1;
  },
};

// ---------------------------------------------------------------------------
/** Reflect shell: projectiles and beams bounce back, Integrity eats melee. */
const PA = S.prismAegis;
const prismAegis: MoveDef = {
  id: 'prismAegis',
  name: PA.name,
  type: 'SHIELD',
  desc: PA.desc,
  anim: 'counter',
  startup: PA.startup,
  active: PA.active,
  endlag: PA.endlag,
  cooldown: PA.cooldown,
  damage: 0,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 14, kind: 'self', weight: 1 },
  onStart(f) {
    f.match.audio.play('ice', { pos: f.pos, pitch: 1.4 });
  },
  onActiveStart(f, m) {
    f.reflecting = m.active;
  },
  onActive(f, m) {
    m.lunge = new THREE.Vector3(0, 0, 0);
    m.keepVy = !f.grounded;
    if (Math.floor(m.t * 12) !== Math.floor((m.t - 1 / 60) * 12)) {
      const a = Math.random() * TAU;
      f.match.vfx.shieldHit(f.chest(), new THREE.Vector3(Math.cos(a), 0.2, Math.sin(a)), CYAN, 0.5);
    }
  },
  onEndlagStart(f) {
    f.reflecting = 0;
  },
  onCancel(f) {
    f.reflecting = 0;
  },
};

/** Lobbed projectile: a crystal boulder arcs onto the target and shatters. */
const QC = S.quartzCatapult;
const quartzCatapult: MoveDef = {
  id: 'quartzCatapult',
  name: QC.name,
  type: 'PROJECTILE',
  desc: QC.desc,
  anim: 'throw',
  startup: QC.startup,
  active: QC.active,
  endlag: QC.endlag,
  cooldown: QC.cooldown,
  damage: QC.damage,
  canAir: false,
  track: true,
  moveMult: 0,
  ai: { min: 4, max: QC.range, kind: 'ranged', weight: 1.1, needsGround: true },
  onStart(f, m) {
    m.data.at = targetPoint(f, QC.range, 9).pos;
    f.match.audio.play('rock', { pos: f.pos, pitch: 1.3 });
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const at = m.data.at as THREE.Vector3;
    const from = f.rig.worldPos('handR', new THREE.Vector3()).setY(f.pos.y + 1.6);
    const g = 22;
    const T = QC.flight;
    const vel = new THREE.Vector3((at.x - from.x) / T, (at.y - from.y + 0.5 * g * T * T) / T, (at.z - from.z) / T);
    const mesh = spark(CYAN, 0.55);
    mt.vfx.marker(at.clone().setY(at.y + 0.05), QC.radius, CYAN, T);
    const explode = (p: THREE.Vector3) => {
      const c = p.clone().setY(Math.max(0, p.y));
      crystalBurst(mt.vfx, c.clone().setY(c.y + 0.4), 1.8);
      mt.vfx.shockwave(c.clone().setY(c.y + 0.05), CYAN, QC.radius * 2, 0.35);
      mt.audio.play('shatter', { pos: c, vol: 1.2 });
      mt.props.breakInRadius(c.clone().setY(1), QC.radius * 0.8, 10);
      radialHit(f, c, QC.radius, spec(f, { name: QC.name, type: 'PROJECTILE', damage: QC.damage * (f.awakened ? 1.25 : 1), knockback: 6, lift: QC.lift, ragdoll: true, heavy: true }), { height: 3 });
    };
    mt.projectiles.spawn({
      owner: f,
      element: 'crystal',
      pos: from,
      vel,
      gravity: g,
      radius: 0.7,
      life: T + 0.6,
      mesh,
      spec: () => spec(f, { name: QC.name, type: 'PROJECTILE', damage: 2, knockback: 2, hitstun: 0.3, silent: true }),
      onUpdate: (p) => {
        if (Math.random() < 0.5) mt.vfx.burst(p.pos, { count: 1, color: ICE, color2: CYAN, speed: [0.3, 1], life: [0.2, 0.4], size: [0.08, 0.14], shape: 'tetra', additive: false });
      },
      onExpire: (p, reason) => {
        if (reason !== 'life') explode(p.pos);
      },
    });
  },
};

/** Resource burst: spends Integrity; more spent = bigger, harder blast. */
const MS = S.mirrorShards;
const mirrorShards: MoveDef = {
  id: 'mirrorShards',
  name: MS.name,
  type: 'SLAM',
  desc: MS.desc,
  anim: 'stomp',
  startup: MS.startup,
  active: MS.active,
  endlag: MS.endlag,
  cooldown: MS.cooldown,
  damage: MS.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 3.5, kind: 'area', weight: 1 },
  canUse: (f) => f.res >= MS.minIntegrity,
  onStart(f, m) {
    m.data.spent = f.res;
    f.res = 0;
    f.kit.soakAt = f.match.time;
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const spent = m.data.spent as number;
    const r = MS.radius + spent * 0.02;
    const c = f.chest();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      mt.vfx.burst(c, { count: 1, color: 0xffffff, color2: CYAN, speed: [r * 4, r * 5], dir: new THREE.Vector3(Math.cos(a), 0.1, Math.sin(a)), spread: 0.05, life: [0.22, 0.3], size: [0.14, 0.24], shape: 'tetra', additive: false, spin: 14 });
    }
    crystalBurst(mt.vfx, c, 1 + spent / 50);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), CYAN, r * 2, 0.4);
    mt.vfx.blastSphere(c, ICE, r * 0.7, 0.25);
    mt.audio.play('shatter', { pos: f.pos, vol: 1.4, pitch: 0.8 });
    mt.camRig.addTrauma(f.isPlayer ? 0.2 + spent / 300 : 0.08);
    radialHit(f, f.pos, r, spec(f, { name: MS.name, type: 'SLAM', damage: (MS.damage + spent * MS.perIntegrity) * (f.awakened ? 1.25 : 1), knockback: 10 + spent * 0.08, lift: 7, ragdoll: spent > 50, heavy: spent > 40 }), { height: 3 });
  },
};

/** Armor-piercing pin: a long spear thrust that Crystallizes. */
const CL = S.crystalLance;
const crystalLance: MoveDef = {
  id: 'crystalLance',
  name: CL.name,
  type: 'STRIKE',
  desc: CL.desc,
  anim: 'dashPunch',
  startup: CL.startup,
  active: CL.active,
  endlag: CL.endlag,
  cooldown: CL.cooldown,
  damage: CL.damage,
  canAir: false,
  track: true,
  moveMult: 0,
  ai: { min: 1.5, max: CL.length, kind: 'melee', weight: 1.1 },
  onStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(3);
    m.keepVy = true;
    f.match.audio.play('ice', { pos: f.pos, pitch: 0.7 });
  },
  onActive(f, m) {
    const mt = f.match;
    const fwd = f.forward(new THREE.Vector3());
    const k = (m.t - m.startup) / Math.max(0.01, m.active);
    for (let i = 1; i <= 6; i++) mt.vfx.burst(f.chest().addScaledVector(fwd, (i / 6) * CL.length * Math.min(1, k * 2)), { count: 1, color: 0xffffff, color2: CYAN, speed: [0.1, 0.4], life: [0.12, 0.2], size: [0.14, 0.2], shape: 'tetra' });
    const hits = lineHit(f, m, CL.length, CL.width, spec(f, { name: CL.name, type: 'STRIKE', damage: CL.damage * (f.awakened ? 1.25 : 1), knockback: CL.knockback, lift: 1, hitstun: 0.3, heavy: true, armorPierce: true, status: 'crystallized', statusTime: 1.1, dir: fwd }));
    for (const h of hits) crystalBurst(mt.vfx, h.chest(), 0.8);
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
};

// ---------------------------------------------------------------------------
// Titanform: twice the size, unstoppable, and every punch quakes the floor.
const U = C.ultimate;
const titanform: MoveDef = {
  id: 'titanform',
  name: U.name,
  type: 'SHIELD',
  desc: U.desc,
  anim: 'awaken',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: 0,
  invuln: true,
  canAir: true,
  moveMult: 0,
  isUltimate: true,
  noCancel: true,
  ai: { min: 0, max: 6, kind: 'self' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onUpdate(f, m) {
    if (m.phase === 'startup') crystalBurst(f.match.vfx, f.pos.clone().setY(f.pos.y - 0.6), 0.3);
  },
  onActiveStart(f) {
    const mt = f.match;
    f.kit.titanUntil = mt.time + U.duration;
    f.res = 100;
    crystalBurst(mt.vfx, f.chest(), 3);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), CYAN, 9, 0.6);
    mt.vfx.ripple(f.chest(), 1, 0.7);
    mt.audio.play('stomp', { pos: f.pos, vol: 1.5, pitch: 0.6 });
    mt.camRig.addTrauma(f.isPlayer ? 0.7 : 0.25);
    radialHit(f, f.pos, 4, spec(f, { name: U.name, type: 'SHIELD', damage: 6, knockback: 16, lift: 8, ragdoll: true, unblockable: true, noCounter: true }));
  },
};

// ---------------------------------------------------------------------------
export const MAGNUS: CharacterDef = {
  id: 'magnus',
  name: 'Magnus Golem',
  title: 'The Prism Bastion',
  element: 'crystal',
  playstyle: 'Juggernaut',
  blurb: 'A walking geode. Crystal Integrity soaks every blow, Prism Aegis sends projectiles and beams back where they came from, and Titanform turns him into a living mountain.',
  color: CYAN,
  ratings: { power: 5, speed: 1, range: 3, defense: 5, difficulty: 2 },
  numbers: C,
  buildRig: buildMagnusRig,
  m1: makeM1Moves(C, 'crystal'),
  skills: [prismAegis, quartzCatapult, mirrorShards, crystalLance],
  ultimate: titanform,
  resource: INTEGRITY,
  awakening: { name: C.awakening.name, desc: C.awakening.desc },
  absorbHit(f, att, s, dmg) {
    // Prism Aegis: beams bounce back, everything else is eaten by the crystal.
    if (aegis(f)) {
      if (s.type === 'BEAM' && att !== f && att.alive) {
        f.match.combat.dot(att, dmg * 0.8, f, 'Reflected');
        f.match.vfx.bolt(f.chest(), att.chest(), CYAN, { width: 0.12, segments: 6, branches: 0, life: 0.12 });
      }
      f.match.vfx.shieldHit(f.chest(), _v.subVectors(att.pos, f.pos).setY(0).normalize(), CYAN, 1);
      f.res = Math.max(0, f.res - dmg * 0.5);
      f.kit.soakAt = f.match.time;
      return 0;
    }
    // Integrity soaks 30% of physical blows.
    if (f.res > 0 && s.type !== 'BEAM' && s.type !== 'PROJECTILE') {
      const soak = Math.min(dmg * 0.3, f.res / 2);
      f.res -= soak * 2;
      f.kit.soakAt = f.match.time;
      if (soak > 1) crystalBurst(f.match.vfx, f.chest(), 0.25);
      return dmg - soak;
    }
    f.kit.soakAt = f.match.time;
    return undefined;
  },
  onHitDealt(f, target, s) {
    // Titanform punches quake the floor around the target.
    if (!titan(f) || !s.isM1) return;
    const g = target.pos.clone().setY(Math.max(0, target.groundY) + 0.05);
    f.match.vfx.shockwave(g, CYAN, U.quakeRadius * 2, 0.3);
    crystalBurst(f.match.vfx, g, 0.6);
    radialHit(f, g, U.quakeRadius, spec(f, { name: 'Titan Quake', type: 'SLAM', damage: U.quakeDamage, knockback: 10, lift: 7, silent: true, noMeter: true }), { exclude: [target] });
  },
  onUpdate(f, dt) {
    const on = titan(f);
    const want = on ? 1.9 : 1;
    f.rig.sizeMult += (want - f.rig.sizeMult) * Math.min(1, dt * 4);
    f.kit.reachMult = on ? 1.7 : 1;
    if (on) {
      f.armorTimer = Math.max(f.armorTimer, 0.1);
      if (f.grounded && Math.hypot(f.vel.x, f.vel.z) > 3 && Math.random() < dt * 4) f.match.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), CYAN, 2.4, 0.3, { opacity: 0.5 });
    }
    emitFrom(f, 'spine', dt, on ? 16 : 3, { count: 1, color: ICE, color2: CYAN, speed: [0.2, 0.6], up: 1, life: [0.4, 0.7], size: [0.06, 0.1], shape: 'tetra', spin: 6 });
  },
  ai: { preferredRange: 2.6, style: 'tank' },
};
