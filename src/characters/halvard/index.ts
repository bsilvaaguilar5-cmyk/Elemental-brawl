import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec } from '../../combat/actions';
import { rush, launcher, grab, counter, counterHit, animSeg, type Flavor } from '../../combat/melee';
import { box, merge, SHARED } from '../../render/toon';
import { TAU } from '../../core/math';
import { emitFrom } from '../shared';
import { buildHalvardRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.halvard;
const S = C.skills;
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
const frostRush = rush('frostRush', S.frostRush, frost(S.frostRush.chillTime), {
  anim: 'dashPunch',
  trail: (f) => {
    gauntletFrost(f);
    // Skating frost trail (pure particles, fades on its own)
    f.match.vfx.burst(f.pos.clone().setY(f.groundY + 0.05), { count: 2, color: 0xeaf8ff, color2: ICE, speed: [0.2, 0.8], life: [0.4, 0.7], size: [0.15, 0.25], shape: 'tetra', additive: false, flat: true, radius: 0.3 });
  },
});

const glacierUppercut = launcher('glacierUppercut', S.glacierUppercut, frost(S.glacierUppercut.chillTime), {
  anim: 'uppercut',
  trail: (f) => gauntletFrost(f),
  onHit: (f, t) => {
    // An ice spike bursts from his fist with the hit (attached to the hand, gone in a blink).
    frostBurst(f.match.vfx, t.chest(), 1.2);
    f.match.audio.play('ice', { pos: t.pos, vol: 1.2 });
  },
});

const frostGrip = grab('frostGrip', S.frostGrip, frost(S.frostGrip.chillTime), {
  finish: 'throw',
  hold: 0.55,
  throwSpeed: 24,
  finishAnim: 'heavyPunch',
  holding: (f, e, k, m) => {
    // Freeze the held enemy solid in his grip.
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
    disposeBlock(m.data.block as THREE.Mesh | undefined);
    m.data.block = undefined;
    frostBurst(f.match.vfx, e.chest(), 1.8);
    f.match.audio.play('shatter', { pos: e.pos, vol: 1.3 });
  },
  onRelease: (_f, m) => {
    disposeBlock(m.data.block as THREE.Mesh | undefined);
    m.data.block = undefined;
  },
});

const frozenMirror = counter('frozenMirror', S.frozenMirror, frost(S.frozenMirror.chillTime), (f, att) => {
  const mt = f.match;
  const c = f.chest();
  frostBurst(mt.vfx, c, 2.2);
  mt.vfx.shockwave(f.pos.clone().setY(f.groundY), ICE, 5, 0.45);
  mt.vfx.blastSphere(c, ICE, 3, 0.3);
  mt.audio.play('shatter', { pos: f.pos, vol: 1.4 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    mt.vfx.burst(c, { count: 1, color: 0xffffff, color2: ICE2, speed: [14, 18], dir: new THREE.Vector3(Math.cos(a), 0.1, Math.sin(a)), spread: 0.05, life: [0.25, 0.35], size: [0.12, 0.2], shape: 'spark', stretch: 2 });
  }
  if (!att.alive) return;
  const dir = att.pos.clone().sub(f.pos).setY(0).normalize();
  mt.combat.applyHit(f, att, counterHit(f, S.frozenMirror, frost(S.frozenMirror.chillTime), dir), f.pos);
});

// ---------------------------------------------------------------------------
// Glacial Execution: seize the target, freeze them in glacier ice and shatter it with one punch.
const U = C.ultimate;
const glacialExecution: MoveDef = {
  id: 'glacialExecution',
  name: U.name,
  type: 'GRAB',
  desc: U.desc,
  anim: 'grab',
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
  ai: { min: 0, max: 5, kind: 'melee' },
  onStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(U.speed);
    m.keepVy = true;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActive(f, m) {
    if (m.data.held) return;
    const e = f.match.combat.aimTarget(f, U.range + 0.5, 1.0);
    if (!e || e.pos.distanceTo(f.pos) > U.range + 0.6) return;
    const r = f.match.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: 2, hitstun: 1.4, stunKind: 'grabbed', unblockable: true, noCounter: true, armorPierce: true }), f.pos);
    if (r !== 'hit') return;
    m.data.held = e;
    m.t = m.startup + m.active;
    m.lunge = null;
    const block = iceBlock(1.25);
    f.match.scene.add(block);
    m.data.block = block;
    f.match.audio.play('ice', { pos: e.pos, vol: 1.5 });
  },
  onUpdate(f, m) {
    const e = m.data.held as Fighter | undefined;
    const block = m.data.block as THREE.Mesh | undefined;
    if (!e || m.phase !== 'endlag') return;
    const mt = f.match;
    const ht = m.t - m.startup - m.active;
    if (ht < 0.65) {
      // Freeze: the block grows over them while Halvard winds up.
      animSeg(m, 'heavyPunch', 'startup', ht / 0.65);
      e.teleport(f.forward(_v).multiplyScalar(1.6).add(f.pos));
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      if (block) {
        block.position.copy(e.pos);
        block.scale.setScalar(1.25 * Math.min(1, ht * 5));
      }
      if (Math.random() < 0.6) frostBurst(mt.vfx, e.chest(), 0.25);
    } else if (!m.data.shattered) {
      m.data.shattered = true;
      animSeg(m, 'heavyPunch', 'active', 0.7);
      disposeBlock(block);
      m.data.block = undefined;
      const c = e.chest();
      frostBurst(mt.vfx, c, 3.5);
      mt.vfx.flash(c, 0xffffff, 10, 0.3);
      mt.vfx.blastSphere(c, ICE, 3.2, 0.35);
      mt.vfx.shockwave(c, ICE, 6, 0.45, { normal: f.forward(_v) });
      mt.vfx.light(c, ICE2, 150, 0.5);
      mt.audio.play('shatter', { pos: e.pos, vol: 1.6 });
      mt.audio.play('bigExplosion', { pos: e.pos, vol: 0.7 });
      mt.camRig.addTrauma(f.isPlayer || e.isPlayer ? 0.85 : 0.35);
      mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: U.damage, knockback: 30, lift: 12, ragdoll: true, ragdollTime: 1.4, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'chilled', statusTime: 5, dir: f.forward(new THREE.Vector3()) }), f.pos);
    } else {
      animSeg(m, 'heavyPunch', 'endlag', (ht - 0.65) / Math.max(0.05, m.endlag - 0.65));
    }
  },
  onEnd(_f, m) {
    disposeBlock(m.data.block as THREE.Mesh | undefined);
  },
  onCancel(_f, m) {
    disposeBlock(m.data.block as THREE.Mesh | undefined);
    const e = m.data.held as Fighter | undefined;
    if (e && e.state === 'stun' && e.stunKind === 'grabbed') e.stunTime = Math.min(e.stunTime, 0.1);
  },
};

// ---------------------------------------------------------------------------
export const HALVARD: CharacterDef = {
  id: 'halvard',
  name: 'Halvard Rime',
  title: 'The Stillpoint',
  element: 'frost',
  playstyle: 'Grappler',
  blurb: 'A calm, methodical grappler with gauntlets of ice. He skates in, freezes you in his grip and shatters you across the arena.',
  color: 0x7cc8ff,
  ratings: { power: 4, speed: 2, range: 2, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildHalvardRig,
  m1: makeM1Moves(C, 'frost'),
  skills: [frostRush, glacierUppercut, frostGrip, frozenMirror],
  ultimate: glacialExecution,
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
