import * as THREE from 'three';
import { CHARACTERS, GLOBAL as G } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, radialHit, spec, targetPoint } from '../../combat/actions';
import { grab, counter, slam, variant, type Flavor } from '../../combat/melee';
import { box, merge, SHARED } from '../../render/toon';
import { TAU } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { buildHalvardRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.halvard;
const S = C.skills;
const X = C.combos;
const ICE = 0xbff0ff;
const ICE2 = 0x7cc8ff;
const _v = new THREE.Vector3();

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

function disposeBlock(m: THREE.Mesh | undefined | null): void {
  if (!m) return;
  m.removeFromParent();
  m.geometry.dispose();
  (m.material as THREE.Material).dispose();
}

const frost = (chillTime?: number): Flavor => ({ element: 'frost', status: chillTime ? 'chilled' : undefined, statusTime: chillTime, fx: (f, at, power) => frostBurst(f.match.vfx, at, 0.4 + power * 0.5) });

function gauntletFrost(f: Fighter): void {
  f.match.vfx.burst(f.rig.worldPos('handR', _v), { count: 2, color: 0xffffff, color2: ICE2, speed: [0.3, 1.2], gravity: 2, life: [0.3, 0.5], size: [0.06, 0.12], shape: 'tetra' });
}

// ---------------------------------------------------------------------------
// Glacier Armor: while it holds (25+), his abilities have super armor. Every
// armored hit chips it; it regrows after a few seconds without being hit. If
// it shatters, the frost bursts outward.
// ---------------------------------------------------------------------------
const ARMOR_MIN = 25;
const GLACIER: ResourceDef = {
  name: 'Glacier Armor',
  max: 100,
  start: 100,
  color: 0x9fe0ff,
  onBlock: 1,
  label: (f) => (f.res >= ARMOR_MIN ? `Glacier ${Math.floor(f.res)} · skill armor` : `Glacier ${Math.floor(f.res)} · cracked`),
  barColor: (f) => (f.res >= ARMOR_MIN ? 0x9fe0ff : 0x5a7a9a),
  update(f, dt) {
    const since = f.match.time - ((f.kit.armorHit as number) ?? -99);
    if (since > 3) f.res = Math.min(100, f.res + (f.awakened ? 20 : 10) * dt);
    // Skills are armored while the glacier holds.
    if (f.state === 'move' && f.move?.slot?.startsWith('skill') && f.res >= ARMOR_MIN) f.armorTimer = Math.max(f.armorTimer, 0.05);
  },
  reset(f) {
    f.kit.armorHit = -99;
  },
};

// ---------------------------------------------------------------------------
/** Spacing push: shove everyone in front far away. */
const SB = S.shieldBash;
const shieldBash: MoveDef = {
  id: 'shieldBash',
  name: SB.name,
  type: 'RUSH',
  desc: SB.desc,
  anim: 'shoulder',
  startup: SB.startup,
  active: SB.active,
  endlag: SB.endlag,
  cooldown: SB.cooldown,
  damage: SB.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 0, max: 3.5, kind: 'melee', weight: 1.2 },
  onStart(f) {
    f.match.audio.play('ice', { pos: f.pos, pitch: 0.8 });
  },
  onActiveStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(SB.speed);
    m.keepVy = true;
  },
  onActive(f, m) {
    const mt = f.match;
    const fwd = f.forward(new THREE.Vector3());
    mt.vfx.shieldHit(f.chest().addScaledVector(fwd, 0.7), fwd, ICE, 0.5);
    mt.vfx.burst(f.pos.clone().setY(f.groundY + 0.05), { count: 2, color: 0xeaf8ff, color2: ICE, speed: [0.2, 0.8], life: [0.4, 0.7], size: [0.15, 0.25], shape: 'tetra', additive: false, flat: true, radius: 0.3 });
    const hits = meleeSweep(f, m, { range: SB.range, arc: SB.arc, height: 2.4, spec: spec(f, { name: SB.name, type: 'RUSH', damage: SB.damage * (f.awakened ? 1.25 : 1), knockback: SB.knockback, lift: SB.lift, hitstun: 0.6, heavy: true, status: 'frostbite', dir: fwd.clone() }) });
    for (const h of hits) {
      h.addStatus('chilled', SB.chillTime, f);
      frostBurst(mt.vfx, h.chest(), 0.8);
    }
    if (hits.length) mt.audio.play('shatter', { pos: f.pos, vol: 0.7, pitch: 0.9 });
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
};

/** Raise an ice spire that grows out of the floor and crumbles away. */
function raiseSpire(f: Fighter, at: THREE.Vector3): void {
  const mt = f.match;
  const pillar = iceSpire();
  pillar.position.copy(at);
  pillar.scale.set(1, 0.01, 1);
  mt.scene.add(pillar);
  let t = 0;
  mt.addEffect({
    update(dt) {
      t += dt;
      pillar.scale.set(1, Math.min(1, t / 0.1), 1);
      if (t > 0.5) pillar.scale.setScalar(Math.max(0.01, 1 - (t - 0.5) / 0.12));
      return t < 0.62;
    },
    dispose() {
      pillar.removeFromParent();
      pillar.geometry.dispose();
      frostBurst(mt.vfx, at.clone().setY(at.y + 1.5), 0.8);
    },
  });
  frostBurst(mt.vfx, at.clone().setY(at.y + 0.5), 1.4);
  mt.vfx.shockwave(at.clone().setY(at.y + 0.05), ICE, 4, 0.35);
  mt.audio.play('shatter', { pos: at, vol: 1.1 });
}

const frostbite: Flavor = { ...frost(), status: 'frostbite', statusTime: 4 };

/** Vault: a pillar launches him (and anyone beside him) into a flip onto the target. */
const PV = S.pillarVault;
const vaultBase = slam('pillarVault', PV, frostbite, {
  anim: 'axeFlip',
  leapHeight: 4.2,
  trail: (f) => gauntletFrost(f),
  onImpact: (f, at) => frostBurst(f.match.vfx, at.clone().setY(at.y + 0.4), 1.2),
});
const pillarVault: MoveDef = {
  ...vaultBase,
  onStart(f, m) {
    vaultBase.onStart!(f, m);
    const at = f.pos.clone().setY(Math.max(0, f.groundY));
    raiseSpire(f, at);
    radialHit(f, at, PV.pillarRadius, spec(f, { name: PV.name, type: 'LAUNCHER', damage: PV.pillarDamage * (f.awakened ? 1.25 : 1), knockback: 3, lift: PV.pillarLift, ragdoll: true, status: 'frostbite' }), { height: 2.6 });
  },
};

function iceSpire(): THREE.Mesh {
  const geo = merge([box(1.1, 3.4, 1.1, 0xbfe8ff, { y: 1.7, ry: 0.4 }), box(0.6, 1.6, 0.6, 0xdff6ff, { x: 0.55, y: 0.8, rz: 0.35 }), box(0.5, 1.2, 0.5, 0xdff6ff, { x: -0.5, y: 0.6, rz: -0.3 })], true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.userData.ownsGeo = true;
  return mesh;
}

/** Grab and bowl: freeze them into a block and kick it through the crowd. */
const GL = S.glacialLock;
const glacialLock = grab('glacialLock', GL, frost(), {
  finish: 'throw',
  hold: 0.45,
  throwSpeed: 6,
  finishAnim: 'kick',
  holding: (f, e, k, m) => {
    let block = m.data.block as THREE.Mesh | undefined;
    if (!block) {
      block = iceBlock(0.85);
      f.match.scene.add(block);
      m.data.block = block;
      f.match.audio.play('ice', { pos: e.pos, vol: 1.2 });
    }
    block.position.copy(e.pos);
    block.scale.setScalar(0.85 * Math.min(1, k * 4));
  },
  onFinish: (f, e, m) => {
    const block = m.data.block as THREE.Mesh | undefined;
    m.data.block = undefined;
    const mt = f.match;
    const dir = f.forward(new THREE.Vector3());
    e.stun('frozen', GL.slideTime + 0.1);
    const hit = new Set<Fighter>([e, f]);
    let t = 0;
    mt.audio.play('ice', { pos: e.pos, vol: 1.3, pitch: 0.8 });
    mt.addEffect({
      update(dt) {
        t += dt;
        if (!e.alive) return false;
        const next = e.pos.clone().addScaledVector(dir, GL.slideSpeed * dt * (1 - t / (GL.slideTime * 1.6)));
        const r = Math.hypot(next.x, next.z);
        const stop = r > 27 || t >= GL.slideTime;
        if (!stop) e.teleport(next.setY(Math.max(e.pos.y, Math.max(0, e.groundY) + 1.02)));
        if (block) block.position.copy(e.pos);
        mt.vfx.burst(e.pos.clone().setY(Math.max(0, e.groundY) + 0.05), { count: 2, color: 0xeaf8ff, color2: ICE, speed: [1, 3], up: 1, life: [0.3, 0.5], size: [0.12, 0.2], shape: 'tetra', additive: false });
        for (const o of mt.fighters) {
          if (hit.has(o) || !o.alive || o.pos.distanceTo(e.pos) > 1.7) continue;
          hit.add(o);
          mt.combat.applyHit(f, o, spec(f, { name: GL.name, type: 'GRAB', damage: GL.bowlDamage * (f.awakened ? 1.25 : 1), knockback: 16, lift: 8, ragdoll: true, heavy: true, status: 'frostbite', dir: dir.clone() }), e.pos);
          frostBurst(mt.vfx, o.chest(), 0.9);
        }
        return !stop;
      },
      dispose() {
        disposeBlock(block);
        frostBurst(mt.vfx, e.chest(), 1.6);
        mt.audio.play('shatter', { pos: e.pos, vol: 1.2 });
        if (e.alive && e.state === 'stun' && e.stunKind === 'frozen') {
          e.stunTime = 0.01;
          mt.combat.applyHit(f, e, spec(f, { name: GL.name, type: 'GRAB', damage: 3, knockback: 4, lift: 7, ragdoll: true, unblockable: true, noCounter: true, armorPierce: true, silent: true, status: 'chilled', statusTime: 3 }), e.pos);
        }
      },
    });
  },
  onRelease: (_f, m) => {
    disposeBlock(m.data.block as THREE.Mesh | undefined);
    m.data.block = undefined;
  },
});

/** Parry: a tight window that freezes the attacker solid. */
const frozenMirror = counter('frozenMirror', S.frozenMirror, frost(), (f, att) => {
  const mt = f.match;
  const c = f.chest();
  frostBurst(mt.vfx, c, 2);
  mt.vfx.shieldHit(c, att.pos.clone().sub(f.pos).setY(0).normalize(), ICE, 1.6);
  mt.vfx.blastSphere(c, ICE, 2.4, 0.25);
  mt.audio.play('shatter', { pos: f.pos, vol: 1.4 });
  if (!att.alive) return;
  mt.vfx.bolt(c, att.chest(), ICE, { width: 0.1, segments: 6, branches: 1, life: 0.2 });
  const dir = att.pos.clone().sub(f.pos).setY(0).normalize();
  mt.combat.applyHit(f, att, spec(f, { name: S.frozenMirror.name, type: 'COUNTER', damage: S.frozenMirror.damage, knockback: 1, hitstun: 0.2, unblockable: true, noCounter: true, dir }), f.pos);
  att.removeStatus('frostbite');
  att.addStatus('frostbite', 4, f, G.status.frostbite.maxStacks);
});

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Frozen solid (by Frozen Mirror or a block): the next blow shatters the ice for bonus damage. */
function shatterFrozen(f: Fighter, t: Fighter, dmg: number): void {
  if (!t.hitWhileFrozen || !t.alive) return;
  t.hitWhileFrozen = false;
  const mt = f.match;
  mt.combat.dot(t, dmg * f.damageMult(), f, 'Shatter');
  frostBurst(mt.vfx, t.chest(), 1.8);
  mt.audio.play('shatter', { pos: t.pos, vol: 1.3, pitch: 0.8 });
  mt.hud.popup('SHATTER!', t.pos, ICE, 'big');
}

/** Frozen Mirror -> Pillar Vault: vault onto the frozen attacker and shatter them. */
const MS = X.mirrorSpire;
const spireBase = slam('mirrorSpire', MS, frostbite, {
  anim: 'vaultKick',
  leapHeight: 3.6,
  ai: { min: 0, max: 10, kind: 'melee', weight: 1.4 },
  trail: (f) => gauntletFrost(f),
  onImpact: (f, at) => frostBurst(f.match.vfx, at.clone().setY(at.y + 0.4), 1.3),
});
const mirrorSpire: MoveDef = {
  ...spireBase,
  onStart(f, m) {
    spireBase.onStart!(f, m);
    raiseSpire(f, f.pos.clone().setY(Math.max(0, f.groundY)));
  },
  onHitTarget: (f, t) => shatterFrozen(f, t, MS.shatterDamage),
};

/** Pillar Vault -> Glacial Lock: catch them in the air and suplex them into the ice. */
const icebergSuplex = grab('icebergSuplex', X.icebergSuplex, frost(3), {
  finish: 'suplex',
  hold: 0.26,
  finishAnim: 'suplex',
  catchDowned: 3.5,
  ai: { min: 0, max: 3.4, kind: 'melee', weight: 1.4 },
  holding: (f, e) => frostBurst(f.match.vfx, e.chest(), 0.15),
  onFinish: (f, e) => {
    e.addStatus('frostbite', 4, f, 2);
    raiseSpire(f, e.pos.clone().setY(Math.max(0, e.groundY)));
  },
});

/** Glacial Lock -> Shield Bash: run down the sliding block and shatter it. */
const glacierRam = variant(shieldBash, {
  id: 'glacierRam',
  name: X.glacierRam.name,
  desc: X.glacierRam.desc,
  startup: X.glacierRam.startup,
  active: X.glacierRam.active,
  onActiveStart: (_f, m) => m.lunge?.multiplyScalar(1.8),
  onHitTarget: (f, t) => shatterFrozen(f, t, X.glacierRam.shatterDamage),
});

const COMBOS = linkCombos('halvard', [
  [frozenMirror, pillarVault, mirrorSpire],
  [pillarVault, glacialLock, icebergSuplex],
  [glacialLock, shieldBash, glacierRam],
]);

// ---------------------------------------------------------------------------
// Blizzard Prison: an ice dome freezes everyone around him, then shatters.
const U = C.ultimate;
const blizzardPrison: MoveDef = {
  id: 'blizzardPrison',
  name: U.name,
  type: 'SLAM',
  desc: U.desc,
  anim: 'stomp',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  moveMult: 0,
  isUltimate: true,
  noCancel: true,
  ai: { min: 0, max: U.radius * 0.85, kind: 'area' },
  onStart(f) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onUpdate(f, m) {
    if (m.phase === 'startup') {
      f.match.vfx.burst(f.pos.clone().setY(f.groundY + 0.1), { count: 3, color: 0xffffff, color2: ICE2, speed: [-8, -4], radius: U.radius, life: [0.4, 0.6], size: [0.08, 0.16], shape: 'tetra', flat: true });
    }
    const dome = m.data.dome as THREE.Mesh | undefined;
    if (dome && m.phase === 'active') {
      const k = (m.t - m.startup) / m.active;
      dome.scale.setScalar(U.radius * Math.min(1, k * 6));
      if (Math.random() < 0.5) {
        const a = Math.random() * TAU;
        f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * U.radius * 0.7, Math.random() * 4, Math.sin(a) * U.radius * 0.7)), { count: 2, color: 0xffffff, color2: ICE, speed: [2, 5], dir: new THREE.Vector3(-Math.sin(a), -0.2, Math.cos(a)), spread: 0.2, life: [0.4, 0.7], size: [0.05, 0.1], shape: 'spark', stretch: 2 });
      }
    }
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const g = f.pos.clone().setY(f.groundY);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, TAU, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
    dome.position.copy(g);
    dome.scale.setScalar(0.1);
    mt.scene.add(dome);
    m.data.dome = dome;
    frostBurst(mt.vfx, f.chest(), 2.5);
    mt.vfx.shockwave(g.clone().setY(g.y + 0.05), ICE, U.radius * 2, 0.5);
    mt.audio.play('ice', { pos: f.pos, vol: 1.6, pitch: 0.7 });
    const blocks: THREE.Mesh[] = [];
    m.data.blocks = blocks;
    for (const e of f.enemies()) {
      if (Math.hypot(e.pos.x - f.pos.x, e.pos.z - f.pos.z) > U.radius + 0.4 || Math.abs(e.pos.y - f.pos.y) > 4) continue;
      const r = mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'SLAM', damage: 4, knockback: 0, hitstun: U.freeze, stunKind: 'frozen', unblockable: true, noCounter: true, armorPierce: true }), f.pos);
      if (r !== 'hit') continue;
      const b = iceBlock(0.9);
      b.position.copy(e.pos);
      mt.scene.add(b);
      blocks.push(b);
    }
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    removeDome(f, m.data);
    const c = f.chest();
    frostBurst(mt.vfx, c, 4);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      mt.vfx.burst(c, { count: 1, color: 0xffffff, color2: ICE2, speed: [16, 22], dir: new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a)), spread: 0.05, life: [0.3, 0.45], size: [0.15, 0.25], shape: 'tetra', additive: false });
    }
    mt.vfx.flash(c, 0xffffff, 12, 0.3);
    mt.vfx.blastSphere(c, ICE, U.radius, 0.35);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), ICE, U.radius * 2.3, 0.6);
    mt.vfx.light(c, ICE2, 160, 0.5);
    mt.vfx.ripple(c, 1, 0.7);
    mt.audio.play('shatter', { pos: f.pos, vol: 1.7 });
    mt.audio.play('bigExplosion', { pos: f.pos, vol: 0.7 });
    mt.camRig.addTrauma(f.isPlayer ? 0.8 : 0.35);
    for (const e of f.enemies()) if (e.state === 'stun' && e.stunKind === 'frozen') e.stunTime = 0.01;
    radialHit(f, f.pos, U.radius + 0.5, spec(f, { name: U.name, type: 'SLAM', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, armorPierce: true, noCounter: true, unblockable: true, status: 'chilled', statusTime: 5 }), { height: 4 });
  },
  onEnd(f, m) {
    removeDome(f, m.data);
  },
  onCancel(f, m) {
    removeDome(f, m.data);
  },
};

function removeDome(_f: Fighter, data: Record<string, unknown>): void {
  const dome = data.dome as THREE.Mesh | undefined;
  if (dome) {
    dome.removeFromParent();
    dome.geometry.dispose();
    (dome.material as THREE.Material).dispose();
  }
  data.dome = undefined;
  for (const b of (data.blocks as THREE.Mesh[] | undefined) ?? []) disposeBlock(b);
  data.blocks = [];
}

// ---------------------------------------------------------------------------
export const HALVARD: CharacterDef = {
  id: 'halvard',
  name: 'Halvard Rime',
  title: 'The Stillpoint',
  element: 'frost',
  playstyle: 'Defender',
  blurb: 'A calm, methodical defender. Glacier Armor lets his abilities walk through attacks; he spaces with Shield Bash, vaults in on ice pillars and stacks Frostbite until you freeze solid.',
  color: 0x7cc8ff,
  ratings: { power: 4, speed: 2, range: 2, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildHalvardRig,
  m1: makeM1Moves(C, 'frost'),
  skills: [shieldBash, pillarVault, glacialLock, frozenMirror],
  combos: COMBOS,
  ultimate: blizzardPrison,
  resource: GLACIER,
  absorbHit(f, _att, _s, dmg) {
    // Armored skill hits chip the glacier.
    if (f.armorTimer <= 0 || f.state !== 'move' || !f.move?.slot?.startsWith('skill') || f.res < ARMOR_MIN) {
      f.kit.armorHit = f.match.time;
      return undefined;
    }
    f.kit.armorHit = f.match.time;
    f.res = Math.max(0, f.res - dmg * 3);
    frostBurst(f.match.vfx, f.chest(), 0.35);
    if (f.res < ARMOR_MIN) {
      // The glacier shatters: frost bursts outward.
      f.res = 0;
      const mt = f.match;
      mt.hud.popup('GLACIER SHATTERED', f.pos, ICE, 'small');
      frostBurst(mt.vfx, f.chest(), 2);
      mt.audio.play('shatter', { pos: f.pos, vol: 1.2 });
      for (const e of f.enemies()) if (e.pos.distanceTo(f.pos) < 3.5) e.addStatus('frostbite', 4, f);
    }
    return undefined;
  },
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    damageTakenMult: C.awakening.damageTakenMult,
  },
  onHitDealt(f, target, s) {
    if (f.awakened && s.damage > 0 && !s.silent) target.addStatus('chilled', 2.5, f);
  },
  onUpdate(f, dt) {
    emitFrom(f, 'handL', dt, f.awakened ? 12 : 3, { count: 1, color: 0xeaf8ff, color2: ICE2, speed: [0.1, 0.5], gravity: 1, life: [0.4, 0.7], size: [0.05, 0.09], shape: 'tetra' });
    emitFrom(f, 'handR', dt, f.awakened ? 12 : 3, { count: 1, color: 0xeaf8ff, color2: ICE2, speed: [0.1, 0.5], gravity: 1, life: [0.4, 0.7], size: [0.05, 0.09], shape: 'tetra' });
  },
  ai: { preferredRange: 2.5, style: 'tank' },
};
